import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CoreDependencyGraphResolver } from '../../dependencies/core-dependency-graph.resolver';
import {
  DependencyListingError,
  DependencyListingFailure,
} from '../../dependencies/dependency-listing.error';
import { ResourceDependencyType } from '../../dto/resource-dependency.dto';

const CONTEXT = { accessToken: 'secret-token', userSub: 'user-1' };
const ENTITY_ID = 'applications/bucket-1/My%20app__1.0.0';
const PROP = '/application_properties/skills/0/url';

const GRAPH = {
  roots: [0],
  nodes: [
    {
      id: 0,
      type: 'application',
      url: ENTITY_ID,
      name: 'My app',
      origin: 'private',
    },
    {
      id: 1,
      type: 'prompt',
      url: 'prompts/bucket-1/Support/Hi',
      name: 'Hi',
      origin: 'private',
    },
    {
      id: 2,
      type: 'prompt',
      url: 'prompts/bucket-1/Team/',
      name: 'Team',
      origin: 'private',
    },
  ],
  edges: [
    { from: 0, to: 1, pointers: [PROP] },
    { from: 0, to: 2, pointers: ['/application_properties/folder'] },
    { from: 1, to: 2, pointers: ['/application_properties/other'] },
  ],
};

describe('CoreDependencyGraphResolver', () => {
  let listDependencies: ReturnType<typeof vi.fn>;
  let resolver: CoreDependencyGraphResolver;

  const answer = (status: number, data?: unknown) =>
    listDependencies.mockResolvedValue(
      status === 200
        ? { data, response: { status } }
        : { error: {}, response: { status } },
    );

  /** Only the listing is on the client: any other SDK call would throw. */
  beforeEach(() => {
    listDependencies = vi.fn();
    resolver = new CoreDependencyGraphResolver({
      client: { listDependencies },
    } as never);
  });

  it('asks Core for one root, with the caller token and the encoded url', async () => {
    answer(200, GRAPH);

    await resolver.resolveGraph(CONTEXT, 'applications/bucket-1/My app__1.0.0');

    expect(listDependencies).toHaveBeenCalledOnce();
    expect(listDependencies).toHaveBeenCalledWith({
      body: { resources: [{ url: ENTITY_ID }] },
      headers: { Authorization: 'Bearer secret-token' },
    });
  });

  it('returns the first-level dependencies, the folders, the graph and the root', async () => {
    answer(200, GRAPH);

    const result = await resolver.resolveGraph(CONTEXT, ENTITY_ID);

    expect(result.dependencies).toEqual([
      {
        nodeId: 1,
        dependency: {
          id: 'prompts/bucket-1/Support/Hi',
          name: 'Hi',
          type: ResourceDependencyType.Prompt,
          location: 'Support',
        },
        pointers: [PROP],
      },
    ]);
    expect(result.folders).toEqual([
      {
        url: 'prompts/bucket-1/Team/',
        type: ResourceDependencyType.Prompt,
        pointers: ['/application_properties/folder'],
      },
    ]);
    expect(result.rootId).toBe(0);
    expect(result.graph.edges).toHaveLength(3);
    expect(result.graph.nodes.size).toBe(3);
  });

  it('resolve returns only the dependencies', async () => {
    answer(200, GRAPH);

    await expect(resolver.resolve(CONTEXT, ENTITY_ID)).resolves.toEqual([
      {
        id: 'prompts/bucket-1/Support/Hi',
        name: 'Hi',
        type: ResourceDependencyType.Prompt,
        location: 'Support',
      },
    ]);
  });

  it('answers an empty list for an application without dependencies', async () => {
    answer(200, { roots: [0], nodes: [GRAPH.nodes[0]], edges: [] });

    await expect(resolver.resolve(CONTEXT, ENTITY_ID)).resolves.toEqual([]);
  });

  it.each([400, 403, 404, 413, 500, 503])(
    'throws a typed status error for %i',
    async (status) => {
      answer(status);

      const error = await resolver.resolve(CONTEXT, ENTITY_ID).catch((e) => e);

      expect(error).toBeInstanceOf(DependencyListingError);
      expect(error.failure).toBe(DependencyListingFailure.Status);
      expect(error.detail).toBe(status);
      expect(error.message).toContain(String(status));
    },
  );

  it('throws a typed status error for a 200-class answer that is not 200', async () => {
    listDependencies.mockResolvedValue({
      data: GRAPH,
      response: { status: 204 },
    });

    await expect(resolver.resolve(CONTEXT, ENTITY_ID)).rejects.toMatchObject({
      failure: DependencyListingFailure.Status,
      detail: 204,
    });
  });

  it('throws a typed transport error when the request throws, without its message', async () => {
    listDependencies.mockRejectedValue(
      new Error('connect ECONNREFUSED Bearer secret-token'),
    );

    const error = await resolver.resolve(CONTEXT, ENTITY_ID).catch((e) => e);

    expect(error).toBeInstanceOf(DependencyListingError);
    expect(error.failure).toBe(DependencyListingFailure.Transport);
    expect(error.message).not.toContain('secret-token');
  });

  it.each([
    ['no body', undefined],
    ['a body that is not an object', 'graph'],
    ['no roots', { nodes: GRAPH.nodes, edges: GRAPH.edges }],
    ['no nodes', { roots: [0], edges: GRAPH.edges }],
    ['no edges', { roots: [0], nodes: GRAPH.nodes }],
    ['a root that is not a node', { ...GRAPH, roots: [5] }],
    [
      'an edge end that is not a node',
      { ...GRAPH, edges: [{ from: 0, to: 9, pointers: [PROP] }] },
    ],
    ['no root at all', { ...GRAPH, roots: [] }],
    ['two roots', { ...GRAPH, roots: [0, 1] }],
  ])('throws a typed malformed-body error for %s', async (_name, data) => {
    answer(200, data);

    await expect(resolver.resolve(CONTEXT, ENTITY_ID)).rejects.toMatchObject({
      failure: DependencyListingFailure.MalformedBody,
    });
  });

  it('reads no application: one listing is the only Core call', async () => {
    const getCustomApplication = vi.fn();
    answer(200, GRAPH);
    resolver = new CoreDependencyGraphResolver({
      client: { listDependencies, getCustomApplication },
    } as never);

    await resolver.resolve(CONTEXT, ENTITY_ID);

    expect(getCustomApplication).not.toHaveBeenCalled();
    expect(listDependencies).toHaveBeenCalledOnce();
  });
});
