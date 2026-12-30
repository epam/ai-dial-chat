import { BadRequestException, Logger } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CoreDependencyGraphResolver } from '../../../publish/dependencies/core-dependency-graph.resolver';
import { fakeListDependencies } from '../../../publish/tests/dependency-graph.fixtures';
import { ApplicationShareDependenciesReader } from '../../dependencies/application-share-dependencies.reader';
import { ApplicationReadStatus } from '../../types/application-read-status.enum';

const CONTEXT = { accessToken: 'secret-token', userSub: 'user-1' };
const APP_URL = 'applications/owner-bucket/My%20App__1.0.0';

const ok = (data: unknown): never =>
  ({ data, response: { status: 200 } }) as never;

/** A node of a hand-built listing, in a user bucket unless said otherwise. */
const node = (
  id: number,
  type: string,
  url: string | null,
  origin = 'private',
) => ({
  id,
  type,
  url,
  name: String(url),
  origin,
});

/** A listing with the application as node 0 and the given nodes, each named under `/application_properties/`. */
const listing = (nodes: ReturnType<typeof node>[]) => ({
  data: {
    roots: [0],
    nodes: [node(0, 'application', APP_URL), ...nodes],
    edges: nodes.map(({ id }) => ({
      from: 0,
      to: id,
      pointers: [`/application_properties/ref${id}`],
    })),
  },
  response: { status: 200 },
});

/**
 * The real reader and resolver over a faked SDK client. `listDependencies`
 * answers what Core would for the stored properties: one node per resource
 * url in them, unless a spec sets its own answer.
 */
const makeReader = () => {
  const getCustomApplication = vi.fn();
  const listDependencies = vi.fn();
  let storedProperties: unknown;
  listDependencies.mockImplementation(
    fakeListDependencies(() => storedProperties),
  );
  const dialClient = {
    client: { getCustomApplication, listDependencies },
  } as never;
  const reader = new ApplicationShareDependenciesReader(
    dialClient,
    new CoreDependencyGraphResolver(dialClient),
  );
  return {
    reader,
    getCustomApplication,
    listDependencies,
    withApplication: (data: { application_properties?: unknown }) => {
      storedProperties = data.application_properties;
      getCustomApplication.mockResolvedValue(ok(data));
    },
  };
};

const quickApp = (
  properties: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) => ({
  application_type_schema_id: 'https://schema/quick',
  application_properties: properties,
  ...extra,
});

describe('ApplicationShareDependenciesReader', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('reads the application once, with the sharer token and an encoded path', async () => {
    const { reader, getCustomApplication, withApplication } = makeReader();
    withApplication(quickApp({}));

    await reader.read(CONTEXT, APP_URL);

    expect(getCustomApplication).toHaveBeenCalledTimes(1);
    expect(getCustomApplication).toHaveBeenCalledWith(
      'owner-bucket',
      'My%20App__1.0.0',
      { headers: { Authorization: 'Bearer secret-token' } },
    );
  });

  it('lists the prompt, toolset, skill and agent the listing names, leaving deduplication to the plan', async () => {
    const { reader, listDependencies, withApplication } = makeReader();
    withApplication(
      quickApp({
        skills: [
          { type: 'dial-prompt', url: 'prompts/owner-bucket/Greeting' },
          { type: 'dial-skill', skill_id: 'skills/owner-bucket/Docs' },
        ],
        tool_sets: [
          {
            type: 'dial-toolset',
            toolset_id: 'toolsets/owner-bucket/Search__1.0.0',
          },
          {
            type: 'dial-app',
            deployment_id: 'applications/owner-bucket/Agent__1.0.0',
          },
        ],
      }),
    );

    const result = await reader.read(CONTEXT, APP_URL);

    expect(result.isComplete).toBe(true);
    expect(result.dependencies.map(({ id, type }) => [type, id])).toEqual([
      ['prompt', 'prompts/owner-bucket/Greeting'],
      ['prompt', 'prompts/owner-bucket/Greeting'],
      ['skill', 'skills/owner-bucket/Docs'],
      ['toolset', 'toolsets/owner-bucket/Search__1.0.0'],
      ['application', 'applications/owner-bucket/Agent__1.0.0'],
    ]);
    expect(listDependencies).toHaveBeenCalledOnce();
    expect(listDependencies).toHaveBeenCalledWith({
      body: { resources: [{ url: APP_URL }] },
      headers: { Authorization: 'Bearer secret-token' },
    });
  });

  it('adds nothing for an inline tool set', async () => {
    const { reader, withApplication } = makeReader();
    withApplication(
      quickApp({ tool_sets: [{ type: 'inline', name: 'Calculator' }] }),
    );

    await expect(reader.read(CONTEXT, APP_URL)).resolves.toEqual({
      dependencies: [],
      isComplete: true,
      status: ApplicationReadStatus.Read,
    });
  });

  it('lists the files and folders the listing names', async () => {
    const { reader, withApplication } = makeReader();
    withApplication(
      quickApp({
        data_files: [
          'files/owner-bucket/report.pdf',
          'files/owner-bucket/Docs/',
        ],
      }),
    );

    const result = await reader.read(CONTEXT, APP_URL);

    expect(result.dependencies.map(({ type, id }) => [type, id])).toEqual([
      ['file', 'files/owner-bucket/report.pdf'],
      ['file', 'files/owner-bucket/Docs/'],
    ]);
  });

  it('lists the knowledge-base file and folder, as DIAL Core shares them', async () => {
    const { reader, withApplication } = makeReader();
    withApplication(
      quickApp({
        contexts: [
          { type: 'file', url: 'files/owner-bucket/uploads/docs/a%20b.pdf' },
          { type: 'folder', url: 'files/owner-bucket/uploads/docs/' },
          { type: 'file', url: 'files/public/shared.pdf' },
          { type: 'file', url: 'files/other-bucket/theirs.pdf' },
        ],
      }),
    );

    const result = await reader.read(CONTEXT, APP_URL);

    expect(result.isComplete).toBe(true);
    expect(result.dependencies.map(({ type, id }) => [type, id])).toEqual([
      ['file', 'files/owner-bucket/uploads/docs/a%20b.pdf'],
      ['file', 'files/owner-bucket/uploads/docs/'],
      ['file', 'files/other-bucket/theirs.pdf'],
    ]);
  });

  it('drops a dependency, a prompt and an icon whose url has a dot segment', async () => {
    const { reader, withApplication } = makeReader();
    withApplication(
      quickApp(
        {
          skills: [
            { type: 'dial-skill', skill_id: 'skills/owner-bucket/../../x' },
            { type: 'dial-skill', skill_id: 'skills/owner-bucket/%2e%2e/y#f' },
            { type: 'dial-skill', skill_id: 'skills/owner-bucket/Docs' },
            { type: 'dial-prompt', url: 'prompts/owner-bucket/./z' },
          ],
          data_files: ['files/owner-bucket/../../etc/passwd'],
        },
        { iconUrl: 'files/owner-bucket/%2e%2e/icon.png' },
      ),
    );

    const result = await reader.read(CONTEXT, APP_URL);

    expect(result.dependencies.map(({ id }) => id)).toEqual([
      'skills/owner-bucket/Docs',
    ]);
    expect(result).not.toHaveProperty('iconUrl');
  });

  it('keeps a dependency in another bucket and leaves out a public one', async () => {
    const { reader, withApplication } = makeReader();
    withApplication(
      quickApp({
        skills: [
          { type: 'dial-skill', skill_id: 'skills/other-bucket/Theirs' },
          { type: 'dial-skill', skill_id: 'skills/public/Shared' },
        ],
      }),
    );

    const result = await reader.read(CONTEXT, APP_URL);

    expect(result.dependencies.map(({ id }) => id)).toEqual([
      'skills/other-bucket/Theirs',
    ]);
  });

  it('puts the prompts attached as dial-prompt skills ahead of the listed references', async () => {
    const { reader, withApplication } = makeReader();
    withApplication(
      quickApp({
        tool_sets: [
          {
            type: 'dial-toolset',
            toolset_id: 'toolsets/owner-bucket/Search__1.0.0',
          },
        ],
        skills: [
          { type: 'dial-prompt', url: 'prompts/owner-bucket/My prompt' },
        ],
      }),
    );

    const result = await reader.read(CONTEXT, APP_URL);

    expect(result.dependencies.map(({ id }) => id)).toEqual([
      'prompts/owner-bucket/My%20prompt',
      'toolsets/owner-bucket/Search__1.0.0',
      'prompts/owner-bucket/My prompt',
    ]);
  });

  it('returns the uploaded icon, which is not a dependency', async () => {
    const { reader, withApplication } = makeReader();
    withApplication(
      quickApp({}, { iconUrl: 'files/owner-bucket/icons/app icon.png?v=2' }),
    );

    const result = await reader.read(CONTEXT, APP_URL);

    expect(result.iconUrl).toBe('files/owner-bucket/icons/app icon.png');
    expect(result.dependencies).toEqual([]);
  });

  it('returns no icon for a theme icon name or an absolute url', async () => {
    const { reader, withApplication } = makeReader();
    withApplication(quickApp({}, { iconUrl: 'https://example.com/icon.png' }));

    expect(await reader.read(CONTEXT, APP_URL)).not.toHaveProperty('iconUrl');
  });

  it('asks for no listing, and is complete, for an application without application_properties', async () => {
    const { reader, listDependencies, withApplication } = makeReader();
    withApplication({});

    await expect(reader.read(CONTEXT, APP_URL)).resolves.toEqual({
      dependencies: [],
      isComplete: true,
      status: ApplicationReadStatus.Read,
    });
    expect(listDependencies).not.toHaveBeenCalled();
  });

  it('asks for the listing of an application with application_properties even without a type schema', async () => {
    const { reader, listDependencies, withApplication } = makeReader();
    withApplication({ application_properties: {} });

    await expect(reader.read(CONTEXT, APP_URL)).resolves.toEqual({
      dependencies: [],
      isComplete: true,
      status: ApplicationReadStatus.Read,
    });
    expect(listDependencies).toHaveBeenCalledOnce();
  });

  it('leaves out a platform node that a short name resolved to, a node without a url and a public one', async () => {
    const { reader, listDependencies, withApplication } = makeReader();
    withApplication(quickApp({ a: 1 }));
    listDependencies.mockResolvedValue(
      listing([
        node(1, 'application', 'applications/platform/Echo__1.0.0', 'platform'),
        node(2, 'application', null, 'file'),
        node(3, 'prompt', 'prompts/public/Shared', 'public'),
        node(4, 'prompt', 'prompts/owner-bucket/Mine'),
      ]),
    );

    const result = await reader.read(CONTEXT, APP_URL);

    expect(result.dependencies.map(({ id }) => id)).toEqual([
      'prompts/owner-bucket/Mine',
    ]);
  });

  it("does not report a file Core left out of the listing, such as an unreadable one in another user's bucket", async () => {
    const { reader, listDependencies, withApplication } = makeReader();
    withApplication(
      quickApp({
        data_files: [
          'files/other-bucket/secret.pdf',
          'files/owner-bucket/a.pdf',
        ],
      }),
    );
    listDependencies.mockResolvedValue(
      listing([node(1, 'file', 'files/owner-bucket/a.pdf')]),
    );

    const result = await reader.read(CONTEXT, APP_URL);

    expect(result.dependencies.map(({ id }) => id)).toEqual([
      'files/owner-bucket/a.pdf',
    ]);
    expect(result.isComplete).toBe(true);
  });

  it('returns the icon and also lists it when a property names the same file', async () => {
    const { reader, withApplication } = makeReader();
    withApplication(
      quickApp(
        { data_files: ['files/owner-bucket/icon.png'] },
        { iconUrl: 'files/owner-bucket/icon.png' },
      ),
    );

    const result = await reader.read(CONTEXT, APP_URL);

    expect(result.iconUrl).toBe('files/owner-bucket/icon.png');
    expect(result.dependencies.map(({ id }) => id)).toEqual([
      'files/owner-bucket/icon.png',
    ]);
  });

  describe('failures', () => {
    it('gives no dependencies and isComplete false when the read throws', async () => {
      const { reader, getCustomApplication } = makeReader();
      getCustomApplication.mockRejectedValue(new TypeError('network error'));
      const warn = vi.spyOn(Logger.prototype, 'warn');

      await expect(reader.read(CONTEXT, APP_URL)).resolves.toEqual({
        dependencies: [],
        isComplete: false,
        status: ApplicationReadStatus.Failed,
      });
      expect(warn).toHaveBeenCalledOnce();
    });

    it.each([
      [
        'a 404',
        { error: {}, response: { status: 404 } },
        ApplicationReadStatus.NotFound,
      ],
      [
        'a 500',
        { error: {}, response: { status: 500 } },
        ApplicationReadStatus.Failed,
      ],
      [
        'an empty body',
        { data: null, response: { status: 200 } },
        ApplicationReadStatus.Failed,
      ],
    ])(
      'gives no dependencies, isComplete false and its own status on %s, logging no token',
      async (_name, response, status) => {
        const { reader, getCustomApplication } = makeReader();
        getCustomApplication.mockResolvedValue(response);
        const warn = vi.spyOn(Logger.prototype, 'warn');

        await expect(reader.read(CONTEXT, APP_URL)).resolves.toEqual({
          dependencies: [],
          isComplete: false,
          status,
        });
        expect(warn).toHaveBeenCalledOnce();
        expect(JSON.stringify(warn.mock.calls)).not.toContain('secret-token');
      },
    );

    it.each([
      ['a 500', { error: {}, response: { status: 500 } }],
      ['a 404', { error: {}, response: { status: 404 } }],
      ['a 400', { error: {}, response: { status: 400 } }],
      [
        'a body that is not a graph',
        { data: { roots: [0] }, response: { status: 200 } },
      ],
      ['a request that throws', new Error('network')],
    ])(
      'keeps the prompts and the icon and gives isComplete false when the listing fails with %s',
      async (_name, answer) => {
        const { reader, listDependencies, withApplication } = makeReader();
        if (answer instanceof Error) listDependencies.mockRejectedValue(answer);
        else listDependencies.mockResolvedValue(answer);
        withApplication(
          quickApp(
            {
              skills: [
                { type: 'dial-prompt', url: 'prompts/owner-bucket/Greeting' },
              ],
            },
            { iconUrl: 'files/owner-bucket/icon.png' },
          ),
        );
        const warn = vi.spyOn(Logger.prototype, 'warn');

        const result = await reader.read(CONTEXT, APP_URL);

        expect(result.isComplete).toBe(false);
        expect(result.status).toBe(ApplicationReadStatus.Read);
        expect(result.dependencies.map(({ id }) => id)).toEqual([
          'prompts/owner-bucket/Greeting',
        ]);
        expect(result.iconUrl).toBe('files/owner-bucket/icon.png');
        expect(warn).toHaveBeenCalledOnce();
        const logged = JSON.stringify(warn.mock.calls);
        expect(logged).not.toContain('secret-token');
        expect(logged).not.toContain('Bearer');
      },
    );
  });

  it('refuses an application id whose bucket is not a bucket name', async () => {
    const { reader, getCustomApplication } = makeReader();

    await expect(
      reader.read(CONTEXT, 'applications/bad bucket/App__1.0.0'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(getCustomApplication).not.toHaveBeenCalled();
  });
});
