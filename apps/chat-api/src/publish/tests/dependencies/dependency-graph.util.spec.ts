import { describe, expect, it } from 'vitest';
import {
  type DependencyGraphBody,
  parseDependencyGraph,
  selectFirstLevelDependencies,
} from '../../dependencies/dependency-graph.util';
import {
  DependencyListingError,
  DependencyListingFailure,
} from '../../dependencies/dependency-listing.error';
import { ResourceDependencyType } from '../../dto/resource-dependency.dto';

type Node = NonNullable<DependencyGraphBody['nodes']>[number];

const ROOT: Node = {
  id: 0,
  type: 'application',
  url: 'applications/b1/Root__1.0.0',
  name: 'Root',
  origin: 'private',
};

const node = (
  id: number,
  type: string,
  url: string | null,
  origin = 'private',
): Node => ({
  id,
  type,
  url,
  name: String(url),
  origin,
});

/** Parses a graph with `ROOT` as node 0 and the given nodes and edges. */
const select = (
  nodes: Node[],
  edges: { from: number; to: number; pointers: string[] }[],
) =>
  selectFirstLevelDependencies(
    parseDependencyGraph({ roots: [0], nodes: [ROOT, ...nodes], edges }),
    0,
  );

const PROP = '/application_properties/skills/0/url';

describe('selectFirstLevelDependencies', () => {
  it('lists a node named under /application_properties/ with its pointers', () => {
    const result = select(
      [node(1, 'skill', 'skills/b1/Docs%20helper')],
      [{ from: 0, to: 1, pointers: [PROP, '/application_properties/a'] }],
    );

    expect(result.dependencies).toEqual([
      {
        nodeId: 1,
        dependency: {
          id: 'skills/b1/Docs%20helper',
          name: 'Docs helper',
          type: ResourceDependencyType.Skill,
          location: '',
        },
        pointers: [PROP, '/application_properties/a'],
      },
    ]);
    expect(result.folders).toEqual([]);
  });

  it('ignores a node named only under /dependencies/0', () => {
    const result = select(
      [node(1, 'application', 'applications/b1/Other__1.0.0')],
      [{ from: 0, to: 1, pointers: ['/dependencies/0'] }],
    );

    expect(result.dependencies).toEqual([]);
  });

  it('keeps only the property pointers of a mixed edge', () => {
    const result = select(
      [node(1, 'toolset', 'toolsets/b1/Tools__1.0.0')],
      [
        {
          from: 0,
          to: 1,
          pointers: ['/dependencies/0', PROP, '/interceptors/0'],
        },
      ],
    );

    expect(result.dependencies).toHaveLength(1);
    expect(result.dependencies[0].pointers).toEqual([PROP]);
  });

  it('counts an edge that names an icon and a property by its property pointer', () => {
    const result = select(
      [node(1, 'file', 'files/b1/icon.png')],
      [
        {
          from: 0,
          to: 1,
          pointers: ['/icon_url', '/application_properties/icon'],
        },
      ],
    );

    expect(result.dependencies.map(({ pointers }) => pointers)).toEqual([
      ['/application_properties/icon'],
    ]);
  });

  it('ignores an edge that names only the icon or a schema', () => {
    const result = select(
      [
        node(1, 'file', 'files/b1/icon.png'),
        node(2, 'file', 'files/b1/schema.json'),
      ],
      [
        { from: 0, to: 1, pointers: ['/icon_url'] },
        { from: 0, to: 2, pointers: ['/application_type_schema_id'] },
      ],
    );

    expect(result.dependencies).toEqual([]);
  });

  it.each(['model', 'interceptor', 'schema', 'route'])(
    'ignores a node of type %s',
    (type) => {
      const result = select(
        [node(1, type, 'models/b1/Thing')],
        [{ from: 0, to: 1, pointers: [PROP] }],
      );

      expect(result.dependencies).toEqual([]);
      expect(result.folders).toEqual([]);
    },
  );

  it('ignores a node that only a dependency of the root reaches', () => {
    const result = select(
      [
        node(1, 'application', 'applications/b1/Child__1.0.0'),
        node(2, 'prompt', 'prompts/b1/Deep'),
      ],
      [
        { from: 0, to: 1, pointers: [PROP] },
        { from: 1, to: 2, pointers: [PROP] },
      ],
    );

    expect(result.dependencies.map(({ dependency }) => dependency.id)).toEqual([
      'applications/b1/Child__1.0.0',
    ]);
  });

  it('ignores a self-edge of the root', () => {
    const result = select([], [{ from: 0, to: 0, pointers: [PROP] }]);

    expect(result.dependencies).toEqual([]);
  });

  it('ignores a node with a null url', () => {
    const result = select(
      [node(1, 'application', null, 'file')],
      [{ from: 0, to: 1, pointers: [PROP] }],
    );

    expect(result.dependencies).toEqual([]);
  });

  it('ignores a public node', () => {
    const result = select(
      [node(1, 'prompt', 'prompts/public/Shared', 'public')],
      [{ from: 0, to: 1, pointers: [PROP] }],
    );

    expect(result.dependencies).toEqual([]);
  });

  it('ignores a platform node that a short name resolved to', () => {
    const result = select(
      [node(1, 'application', 'applications/platform/Echo__1.0.0', 'platform')],
      [{ from: 0, to: 1, pointers: [PROP] }],
    );

    expect(result.dependencies).toEqual([]);
  });

  it('ignores a node of a file-configuration entity', () => {
    const result = select(
      [node(1, 'application', 'applications/b1/Configured', 'file')],
      [{ from: 0, to: 1, pointers: [PROP] }],
    );

    expect(result.dependencies).toEqual([]);
  });

  it('lists a file as a file dependency', () => {
    const result = select(
      [node(1, 'file', 'files/b1/docs/notes.pdf')],
      [{ from: 0, to: 1, pointers: [PROP] }],
    );

    expect(result.dependencies[0].dependency).toEqual({
      id: 'files/b1/docs/notes.pdf',
      name: 'notes.pdf',
      type: ResourceDependencyType.File,
      location: 'docs',
    });
  });

  it('lists a folder of files as a file dependency whose id ends with a slash', () => {
    const result = select(
      [node(1, 'file', 'files/b1/docs/')],
      [{ from: 0, to: 1, pointers: [PROP] }],
    );

    expect(result.dependencies).toHaveLength(1);
    expect(result.dependencies[0].dependency.type).toBe(
      ResourceDependencyType.File,
    );
    expect(result.dependencies[0].dependency.id).toBe('files/b1/docs/');
    expect(result.folders).toEqual([]);
  });

  it('keeps a folder of prompts aside, never listed', () => {
    const result = select(
      [node(1, 'prompt', 'prompts/b1/Team/')],
      [{ from: 0, to: 1, pointers: [PROP] }],
    );

    expect(result.dependencies).toEqual([]);
    expect(result.folders).toEqual([
      {
        url: 'prompts/b1/Team/',
        type: ResourceDependencyType.Prompt,
        pointers: [PROP],
      },
    ]);
  });

  it('merges the pointers of two edges to one node and lists it once', () => {
    const result = select(
      [node(1, 'prompt', 'prompts/b1/Hi')],
      [
        { from: 0, to: 1, pointers: [PROP] },
        { from: 0, to: 1, pointers: [PROP, '/application_properties/x'] },
      ],
    );

    expect(result.dependencies).toHaveLength(1);
    expect(result.dependencies[0].pointers).toEqual([
      PROP,
      '/application_properties/x',
    ]);
  });

  it('keeps the order of the edges', () => {
    const result = select(
      [node(1, 'prompt', 'prompts/b1/B'), node(2, 'prompt', 'prompts/b1/A')],
      [
        { from: 0, to: 2, pointers: [PROP] },
        { from: 0, to: 1, pointers: [PROP] },
      ],
    );

    expect(
      result.dependencies.map(({ dependency }) => dependency.name),
    ).toEqual(['A', 'B']);
  });

  it('returns nothing for an empty edges list', () => {
    expect(select([], [])).toEqual({ dependencies: [], folders: [] });
  });
});

describe('parseDependencyGraph', () => {
  const VALID = {
    roots: [0],
    nodes: [ROOT, node(1, 'prompt', 'prompts/b1/Hi')],
    edges: [{ from: 0, to: 1, pointers: [PROP] }],
  };

  it('accepts a graph and indexes its nodes by id', () => {
    const graph = parseDependencyGraph(VALID);

    expect(graph.roots).toEqual([0]);
    expect(graph.nodes.get(1)?.url).toBe('prompts/b1/Hi');
    expect(graph.edges).toEqual(VALID.edges);
  });

  it('accepts an empty edges list', () => {
    expect(parseDependencyGraph({ ...VALID, edges: [] }).edges).toEqual([]);
  });

  it.each([
    ['null', null],
    ['an array', []],
    ['a string', 'graph'],
    ['no roots', { ...VALID, roots: undefined }],
    ['no nodes', { ...VALID, nodes: undefined }],
    ['no edges', { ...VALID, edges: undefined }],
    ['roots that is not a list', { ...VALID, roots: 0 }],
    ['a root that is not a node', { ...VALID, roots: [7] }],
    ['a root that is not a number', { ...VALID, roots: ['0'] }],
    ['a node without an id', { ...VALID, nodes: [{ ...ROOT, id: undefined }] }],
    ['a repeated node id', { ...VALID, nodes: [ROOT, { ...ROOT }] }],
    [
      'an edge that starts at no node',
      { ...VALID, edges: [{ from: 9, to: 1, pointers: [PROP] }] },
    ],
    [
      'an edge that ends at no node',
      { ...VALID, edges: [{ from: 0, to: 9, pointers: [PROP] }] },
    ],
    ['an edge without pointers', { ...VALID, edges: [{ from: 0, to: 1 }] }],
    [
      'an edge with a pointer that is not a string',
      { ...VALID, edges: [{ from: 0, to: 1, pointers: [1] }] },
    ],
    ['an edge that is not an object', { ...VALID, edges: ['edge'] }],
  ])('rejects %s as a malformed body', (_name, body) => {
    expect(() => parseDependencyGraph(body)).toThrow(DependencyListingError);
    try {
      parseDependencyGraph(body);
    } catch (err) {
      expect((err as DependencyListingError).failure).toBe(
        DependencyListingFailure.MalformedBody,
      );
    }
  });

  it('does not put node content into the error', () => {
    const secret = 'prompts/b1/very-secret-name';
    const body = {
      roots: [3],
      nodes: [{ ...ROOT, url: secret }],
      edges: [],
    };

    expect(() => parseDependencyGraph(body)).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining(secret),
      }),
    );
  });
});
