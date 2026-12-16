import { BadRequestException, Logger } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApplicationDependencyResolver } from '../../../publish/dependencies/application-dependency.resolver';
import { ApplicationShareDependenciesReader } from '../../dependencies/application-share-dependencies.reader';
import { ApplicationReadStatus } from '../../types/application-read-status.enum';

const SCHEMA = {
  $defs: {
    PromptSkill: {
      properties: {
        type: { const: 'dial-prompt' },
        url: { 'dial:resource': true },
      },
    },
    SkillRef: {
      properties: {
        type: { const: 'dial-skill' },
        skill_id: { 'dial:resource': true },
      },
    },
    AgentTool: {
      properties: {
        type: { const: 'dial-app' },
        deployment_id: { 'dial:resource': true },
      },
    },
    ToolsetTool: {
      properties: {
        type: { const: 'dial-toolset' },
        toolset_id: { 'dial:resource': true },
      },
    },
    FileContext: {
      properties: {
        type: { const: 'file' },
        url: { 'dial:file': true, type: 'string' },
      },
    },
    FolderContext: {
      properties: {
        type: { const: 'folder' },
        url: { 'dial:file': true, type: 'string' },
      },
    },
    InlineTool: {
      properties: {
        type: { const: 'inline' },
        name: { type: 'string' },
      },
    },
  },
  properties: {
    skills: {
      items: {
        oneOf: [{ $ref: '#/$defs/PromptSkill' }, { $ref: '#/$defs/SkillRef' }],
      },
    },
    tool_sets: {
      items: {
        oneOf: [
          { $ref: '#/$defs/AgentTool' },
          { $ref: '#/$defs/ToolsetTool' },
          { $ref: '#/$defs/InlineTool' },
        ],
      },
    },
    data_files: { items: { 'dial:resource': true } },
    contexts: {
      items: {
        oneOf: [
          { $ref: '#/$defs/FileContext' },
          { $ref: '#/$defs/FolderContext' },
        ],
      },
    },
  },
};

const CONTEXT = { accessToken: 'secret-token', userSub: 'user-1' };
const APP_URL = 'applications/owner-bucket/My%20App__1.0.0';

const ok = (data: unknown): never =>
  ({ data, response: { status: 200 } }) as never;

const makeReader = () => {
  const getCustomApplication = vi.fn();
  const getApplicationSchema = vi.fn().mockResolvedValue(SCHEMA);
  const reader = new ApplicationShareDependenciesReader(
    { client: { getCustomApplication } } as never,
    new ApplicationDependencyResolver(
      { client: { getCustomApplication } } as never,
      { getApplicationSchema } as never,
    ),
  );
  return {
    reader,
    getCustomApplication,
    getApplicationSchema,
    withApplication: (data: unknown) =>
      getCustomApplication.mockResolvedValue(ok(data)),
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

  it('lists the prompt, toolset, skill and agent the schema marks as references, leaving deduplication to the plan', async () => {
    const { reader, getApplicationSchema, withApplication } = makeReader();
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
    expect(getApplicationSchema).toHaveBeenCalledWith(
      'user-1',
      'secret-token',
      'https://schema/quick',
    );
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

  it('lists the files and folders the schema marks as references', async () => {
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

  it('lists the knowledge-base file and folder marked with the deprecated dial:file, as DIAL Core shares them', async () => {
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

  it('puts the prompts attached as dial-prompt skills ahead of the schema references', async () => {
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
      'prompts/owner-bucket/My prompt',
      'toolsets/owner-bucket/Search__1.0.0',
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

  it('does not fetch a schema for an application without one', async () => {
    const { reader, getApplicationSchema, withApplication } = makeReader();
    withApplication({ application_properties: {} });

    await expect(reader.read(CONTEXT, APP_URL)).resolves.toEqual({
      dependencies: [],
      isComplete: true,
      status: ApplicationReadStatus.Read,
    });
    expect(getApplicationSchema).not.toHaveBeenCalled();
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

    it('keeps the prompts and the icon and gives isComplete false when the schema cannot be fetched', async () => {
      const { reader, getApplicationSchema, withApplication } = makeReader();
      getApplicationSchema.mockRejectedValue(new Error('schema unavailable'));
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
      expect(JSON.stringify(warn.mock.calls)).not.toContain('secret-token');
    });
  });

  it('refuses an application id whose bucket is not a bucket name', async () => {
    const { reader, getCustomApplication } = makeReader();

    await expect(
      reader.read(CONTEXT, 'applications/bad bucket/App__1.0.0'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(getCustomApplication).not.toHaveBeenCalled();
  });
});
