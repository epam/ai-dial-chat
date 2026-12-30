import type { components } from '@epam/ai-dial-typescript-sdk';
import {
  type ResourceDependencyDto,
  ResourceDependencyType,
} from '../dto/resource-dependency.dto';
import {
  DependencyListingError,
  DependencyListingFailure,
} from './dependency-listing.error';
import { collectDependencies } from './publish-dependency.util';

/** The answer of DIAL Core's `list-dependencies`, as the SDK types it: every field optional. */
export type DependencyGraphBody =
  components['schemas']['DependencyGraphResponse'];

/** A resource of the graph; `url` is `null` for an entity only `aidial.config.json` defines. */
export type DependencyGraphNode = components['schemas']['DependencyNode'] & {
  id: number;
};

/** The references from one node to another, as JSON Pointers into the referring entity. */
export interface DependencyGraphEdge {
  from: number;
  to: number;
  pointers: string[];
}

/** A graph whose shape is checked: every root and every edge end is a node. */
export interface DependencyGraph {
  roots: number[];
  nodes: ReadonlyMap<number, DependencyGraphNode>;
  edges: DependencyGraphEdge[];
}

/** One first-level dependency with the pointers, under `/application_properties/`, that name it. */
export interface ListedDependency {
  /** The id of the dependency's node in the graph, to follow its own edges. */
  nodeId: number;
  dependency: ResourceDependencyDto;
  pointers: string[];
}

/** A first-level folder of a type other than `file`: never listed or published, only counted by the folder check. */
export interface ListedFolder {
  url: string;
  type: ResourceDependencyType;
  pointers: string[];
}

/** First-level dependencies of one root. */
export interface FirstLevelDependencies {
  dependencies: ListedDependency[];
  folders: ListedFolder[];
}

/** JSON Pointer prefix of the values the chat publishes, copies and shares. */
export const APPLICATION_PROPERTIES_POINTER_PREFIX = '/application_properties/';

/** The only origin of a node the chat lists: a resource in a user bucket. */
const PRIVATE_ORIGIN = 'private';

const DEPENDENCY_NODE_TYPES = new Set<string>(
  Object.values(ResourceDependencyType),
);

const malformed = (reason: string): DependencyListingError =>
  new DependencyListingError(DependencyListingFailure.MalformedBody, reason);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isNodeId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value);

/**
 * Checks that a `200` body of the listing is a graph and returns it typed:
 * `roots`, `nodes` and `edges` are present, node ids are unique, and every
 * root and edge end is a node. An empty `edges` is valid (no dependencies).
 * @param body - the parsed answer body
 * @throws {DependencyListingError} `MalformedBody`, with a reason that names no content
 */
export const parseDependencyGraph = (body: unknown): DependencyGraph => {
  if (!isRecord(body)) throw malformed('body is not an object');
  const { roots, nodes, edges } = body;
  if (!Array.isArray(roots)) throw malformed('roots is missing');
  if (!Array.isArray(nodes)) throw malformed('nodes is missing');
  if (!Array.isArray(edges)) throw malformed('edges is missing');

  const nodesById = new Map<number, DependencyGraphNode>();
  for (const node of nodes) {
    if (!isRecord(node) || !isNodeId(node.id)) {
      throw malformed('a node has no id');
    }
    if (nodesById.has(node.id)) throw malformed('a node id is repeated');
    nodesById.set(node.id, node as DependencyGraphNode);
  }

  for (const root of roots) {
    if (!isNodeId(root) || !nodesById.has(root)) {
      throw malformed('a root is not a node');
    }
  }

  const checkedEdges: DependencyGraphEdge[] = [];
  for (const edge of edges) {
    if (!isRecord(edge)) throw malformed('an edge is not an object');
    const { from, to, pointers } = edge;
    if (!isNodeId(from) || !nodesById.has(from)) {
      throw malformed('an edge starts at no node');
    }
    if (!isNodeId(to) || !nodesById.has(to)) {
      throw malformed('an edge ends at no node');
    }
    if (
      !Array.isArray(pointers) ||
      pointers.some((pointer) => typeof pointer !== 'string')
    ) {
      throw malformed('an edge has no pointers');
    }
    checkedEdges.push({ from, to, pointers: pointers as string[] });
  }

  return { roots: roots as number[], nodes: nodesById, edges: checkedEdges };
};

/**
 * Whether a node can be the target of a first-level dependency: a url, origin
 * `private` and one of the dependency types. A `public` node is readable by
 * everyone, a `platform` or `file` node is not the caller's to publish.
 * @param node - a node of the graph
 */
const isListableNode = (
  node: DependencyGraphNode,
): node is DependencyGraphNode & { url: string; type: string } =>
  typeof node.url === 'string' &&
  node.url.length > 0 &&
  node.origin === PRIVATE_ORIGIN &&
  typeof node.type === 'string' &&
  DEPENDENCY_NODE_TYPES.has(node.type);

/**
 * The first-level dependencies of `rootId` (design D1): nodes reached by an
 * edge from the root with a pointer under `/application_properties/`, that are
 * not the root itself, have a url, origin `private` and one of the types
 * application, toolset, prompt, skill or file. Each comes with the pointers of
 * its edge under `/application_properties/`.
 *
 * A node whose url ends with `/` and whose type is not `file` is a folder of
 * prompts, skills, applications or toolsets: it is returned in `folders`, not
 * in `dependencies`. A folder of files stays a dependency whose id ends with
 * `/`. A url that is not a dependency (in the public bucket, an unknown
 * prefix) is dropped, as `collectDependencies` does for any stored reference.
 * @param graph - a checked graph
 * @param rootId - the id of the node the listing was asked for
 */
export const selectFirstLevelDependencies = (
  graph: DependencyGraph,
  rootId: number,
): FirstLevelDependencies => {
  const pointersByNode = new Map<number, string[]>();
  for (const edge of graph.edges) {
    if (edge.from !== rootId || edge.to === rootId) continue;
    const pointers = edge.pointers.filter((pointer) =>
      pointer.startsWith(APPLICATION_PROPERTIES_POINTER_PREFIX),
    );
    if (pointers.length === 0) continue;
    const known = pointersByNode.get(edge.to) ?? [];
    pointersByNode.set(edge.to, [...new Set([...known, ...pointers])]);
  }

  const dependencies = new Map<string, ListedDependency>();
  const folders = new Map<string, ListedFolder>();
  for (const [nodeId, pointers] of pointersByNode) {
    const node = graph.nodes.get(nodeId);
    if (node == null || !isListableNode(node)) continue;

    if (node.url.endsWith('/') && node.type !== ResourceDependencyType.File) {
      const known = folders.get(node.url);
      folders.set(node.url, {
        url: node.url,
        type: node.type as ResourceDependencyType,
        pointers: [...new Set([...(known?.pointers ?? []), ...pointers])],
      });
      continue;
    }

    const [dependency] = collectDependencies([node.url]);
    if (dependency == null) continue;
    const known = dependencies.get(dependency.id);
    dependencies.set(dependency.id, {
      nodeId: known?.nodeId ?? nodeId,
      dependency,
      pointers: [...new Set([...(known?.pointers ?? []), ...pointers])],
    });
  }

  return {
    dependencies: [...dependencies.values()],
    folders: [...folders.values()],
  };
};
