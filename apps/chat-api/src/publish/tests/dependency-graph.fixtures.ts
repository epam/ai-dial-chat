import type { DependencyGraphBody } from '../dependencies/dependency-graph.util';

const RESOURCE_URL =
  /^(applications|toolsets|prompts|skills|files)\/([^/]+)\/.+/;

const NODE_TYPE_BY_PREFIX: Record<string, string> = {
  applications: 'application',
  toolsets: 'toolset',
  prompts: 'prompt',
  skills: 'skill',
  files: 'file',
};

const escapePointerSegment = (segment: string): string =>
  segment.replaceAll('~', '~0').replaceAll('/', '~1');

/**
 * What DIAL Core's listing answers for an application whose properties hold
 * resource urls: one node per distinct url (origin `public` for the public
 * bucket, `private` otherwise) and one edge from the root with the pointers of
 * every string that names it. The answer is built from the stored body, so a
 * spec that changes a stored application changes the listing with it.
 * @param rootUrl - the application url the listing was asked for
 * @param properties - the application's `application_properties`
 */
export const buildGraphFromProperties = (
  rootUrl: string,
  properties: unknown,
): DependencyGraphBody => {
  const pointersByUrl = new Map<string, string[]>();
  const visit = (value: unknown, pointer: string) => {
    if (typeof value === 'string') {
      if (RESOURCE_URL.test(value)) {
        pointersByUrl.set(value, [
          ...(pointersByUrl.get(value) ?? []),
          pointer,
        ]);
      }
    } else if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, `${pointer}/${index}`));
    } else if (value !== null && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) {
        visit(item, `${pointer}/${escapePointerSegment(key)}`);
      }
    }
  };
  visit(properties, '/application_properties');

  const nodes: NonNullable<DependencyGraphBody['nodes']> = [
    {
      id: 0,
      type: 'application',
      url: rootUrl,
      name: rootUrl,
      origin: 'private',
    },
  ];
  const edges: NonNullable<DependencyGraphBody['edges']> = [];
  for (const [url, pointers] of pointersByUrl) {
    const [, prefix, bucket] = RESOURCE_URL.exec(url) ?? [];
    const id = nodes.length;
    nodes.push({
      id,
      type: NODE_TYPE_BY_PREFIX[prefix],
      url,
      name: url,
      origin: bucket === 'public' ? 'public' : 'private',
    });
    edges.push({ from: 0, to: id, pointers });
  }
  return { roots: [0], nodes, edges };
};

/**
 * A `listDependencies` fake that answers {@link buildGraphFromProperties} for
 * the root the request names.
 * @param readProperties - the stored `application_properties` of the application at a root url
 */
export const fakeListDependencies =
  (readProperties: (rootUrl: string) => unknown) =>
  async (init: { body: { resources: { url: string }[] } }) => {
    const rootUrl = init.body.resources[0].url;
    return {
      data: buildGraphFromProperties(rootUrl, readProperties(rootUrl)),
      response: { status: 200 },
    };
  };
