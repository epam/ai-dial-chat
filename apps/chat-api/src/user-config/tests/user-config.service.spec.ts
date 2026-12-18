import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleDialSdkError } from '../../common/dial/dial-error.mapper';
import type { DialClientService } from '../../dial/dial-client.service';
import {
  DEFAULT_USER_CONFIG,
  UserConfig,
  migrateConfig,
} from '../dto/user-config.dto';
import { UserConfigService } from '../user-config.service';

vi.mock('../../common/dial/dial-error.mapper', () => ({
  handleDialSdkError: vi.fn(),
}));

const makeDialClient = () =>
  ({
    client: {
      downloadFile: vi.fn(),
      uploadFile: vi.fn(),
      deleteFile: vi.fn(),
    },
    baseUrl: 'http://localhost:3000',
    dialApiVersion: '2024-10-21',
  }) as unknown as DialClientService;

const makeDownloadSpy = (
  service: UserConfigService,
  responses: Array<{
    path?: string;
    ok: boolean;
    body?: string;
    status?: number;
  }>,
) => {
  let callIndex = 0;
  return vi
    .spyOn((service['dialClient'] as DialClientService).client, 'downloadFile')
    .mockImplementation(async (_bucket: unknown, path: unknown) => {
      const pathStr = path as string;
      // Find a matching response by path, or use the current call index
      const match = responses.find((r) => r.path === pathStr);
      if (match) {
        return {
          response: {
            ok: match.ok,
            status: match.status ?? (match.ok ? 200 : 404),
            text: async () => match.body ?? '',
          },
        } as never;
      }
      const r = responses[callIndex] ?? { ok: false };
      callIndex++;
      return {
        response: {
          ok: r.ok,
          status: r.status ?? (r.ok ? 200 : 404),
          text: async () => r.body ?? '',
        },
      } as never;
    });
};

const makeSingleDownloadSpy = (
  service: UserConfigService,
  options: { ok: boolean; body?: string; status?: number },
) =>
  vi
    .spyOn((service['dialClient'] as DialClientService).client, 'downloadFile')
    .mockResolvedValue({
      response: {
        ok: options.ok,
        status: options.status ?? (options.ok ? 200 : 404),
        text: async () => options.body ?? '',
      },
    } as never);

const makeUploadSpy = (
  service: UserConfigService,
  options: { error?: unknown; status?: number } = {},
) =>
  vi
    .spyOn((service['dialClient'] as DialClientService).client, 'uploadFile')
    .mockResolvedValue({
      error: options.error,
      response: {
        status: options.status ?? 200,
        text: async () => (options.error ? 'error body' : ''),
      },
    } as never);

const makeDeleteSpy = (service: UserConfigService) =>
  vi
    .spyOn((service['dialClient'] as DialClientService).client, 'deleteFile')
    .mockResolvedValue({
      response: { ok: true },
    } as never);

const getUploadedConfig = async (uploadSpy: ReturnType<typeof vi.spyOn>) => {
  const formData = (uploadSpy.mock.calls[0] as unknown[])[2] as {
    body: FormData;
  };
  const file = formData.body.get('file') as Blob;
  return JSON.parse(await file.text()) as unknown;
};

/* Stored v2 shape — predates the `prompts`, `skills`, `projects` sections entirely. */
const v2Config = (
  overrides?: Partial<UserConfig>,
): Omit<UserConfig, 'prompts' | 'skills' | 'projects'> => ({
  version: 2,
  conversations: { pinnedIds: [] },
  toolsets: { installed: [] },
  deployments: { installed: [], selectedId: null },
  ...overrides,
});

const v7Config = (overrides?: Partial<UserConfig>): UserConfig => ({
  version: 7,
  conversations: { pinnedIds: [] },
  projects: { pinnedIds: [] },
  toolsets: { installed: [] },
  deployments: { installed: [], selectedId: null },
  prompts: { installed: [] },
  skills: { installed: [] },
  legacyMigrationDone: true,
  ...overrides,
});

describe('migrateConfig', () => {
  it('returns the default config for null input', () => {
    expect(migrateConfig(null, 'bucket')).toEqual(DEFAULT_USER_CONFIG);
  });

  it('returns the default config for non-object input', () => {
    expect(migrateConfig('string', 'bucket')).toEqual(DEFAULT_USER_CONFIG);
    expect(migrateConfig(42, 'bucket')).toEqual(DEFAULT_USER_CONFIG);
  });

  it('lifts v1 flat shape into v7 with selectedId null', () => {
    const v1 = { version: 1, pinnedConversationIds: ['conv-1', 'conv-2'] };
    expect(migrateConfig(v1, 'bucket')).toEqual({
      version: 7,
      conversations: { pinnedIds: ['conv-1', 'conv-2'] },
      projects: { pinnedIds: [] },
      toolsets: { installed: [] },
      deployments: { installed: [], selectedId: null },
      prompts: { installed: [] },
      skills: { installed: [] },
    });
  });

  it('lifts v1 shape without version field', () => {
    const v1 = { pinnedConversationIds: ['conv-1'] };
    expect(migrateConfig(v1, 'bucket')).toEqual({
      version: 7,
      conversations: { pinnedIds: ['conv-1'] },
      projects: { pinnedIds: [] },
      toolsets: { installed: [] },
      deployments: { installed: [], selectedId: null },
      prompts: { installed: [] },
      skills: { installed: [] },
    });
  });

  it('filters non-string entries in pinnedConversationIds during v1→v6 lift', () => {
    const v1 = { pinnedConversationIds: ['valid', 42, null, 'also-valid'] };
    const result = migrateConfig(v1, 'bucket');
    expect(result.conversations.pinnedIds).toEqual(['valid', 'also-valid']);
  });

  it('migrates v2 shape to v7 adding selectedId null and empty prompts, skills and projects', () => {
    const stored = v2Config({ conversations: { pinnedIds: ['conv-1'] } });
    expect(migrateConfig(stored, 'bucket')).toEqual({
      version: 7,
      conversations: { pinnedIds: ['conv-1'] },
      projects: { pinnedIds: [] },
      toolsets: { installed: [] },
      deployments: { installed: [], selectedId: null },
      prompts: { installed: [] },
      skills: { installed: [] },
    });
  });

  it('passes through v7 shape with selectedId preserved', () => {
    const stored = v7Config({
      conversations: { pinnedIds: ['conv-1'] },
      deployments: { installed: ['dep-a'], selectedId: 'gpt-4o' },
    });
    expect(migrateConfig(stored, 'bucket')).toEqual(stored);
  });

  it('leaves a file without chat and scheduler without them', () => {
    const migrated = migrateConfig(v7Config(), 'bucket');

    expect(migrated).not.toHaveProperty('chat');
    expect(migrated).not.toHaveProperty('scheduler');
  });

  it('keeps stored budgets and every other sub-key of chat and scheduler', () => {
    const stored = v7Config({
      chat: { budget: 'ORG/personal', other: 1 },
      scheduler: { budget: 'PRJ/team-a', retries: 2 },
    });

    const migrated = migrateConfig(stored, 'bucket');

    expect(migrated.chat).toEqual({ budget: 'ORG/personal', other: 1 });
    expect(migrated.scheduler).toEqual({ budget: 'PRJ/team-a', retries: 2 });
  });

  it('drops a budget that is not a string and keeps the other sub-keys', () => {
    const migrated = migrateConfig(
      {
        ...v7Config(),
        chat: { budget: 7 },
        scheduler: { budget: null, retries: 2 },
      },
      'bucket',
    );

    expect(migrated.chat).toEqual({});
    expect(migrated.scheduler).toEqual({ retries: 2 });
  });

  it.each([null, 'text', 7, ['a']])(
    'drops a chat or scheduler value that is not an object: %j',
    (value) => {
      const migrated = migrateConfig(
        { ...v7Config(), chat: value, scheduler: value },
        'bucket',
      );

      expect(migrated).not.toHaveProperty('chat');
      expect(migrated).not.toHaveProperty('scheduler');
    },
  );

  it('keeps top-level keys a newer version wrote, so a rollback does not drop them', () => {
    const stored = {
      ...v7Config({ projects: { pinnedIds: ['projects/bucket/q4'] } }),
      version: 8,
      workspaces: { pinnedIds: ['workspaces/bucket/w1'] },
    };

    const migrated = migrateConfig(stored, 'bucket');

    expect(migrated).toMatchObject({
      version: 7,
      projects: { pinnedIds: ['projects/bucket/q4'] },
      workspaces: { pinnedIds: ['workspaces/bucket/w1'] },
    });
  });

  it('lets the known sections win over a malformed stored value', () => {
    const stored = { ...v7Config(), projects: 'not-an-object' };

    expect(migrateConfig(stored, 'bucket').projects).toEqual({
      pinnedIds: [],
    });
  });

  it('preserves already-qualified favorited prompt ids', () => {
    const stored = v7Config({
      prompts: {
        installed: [
          'prompts/bucket/Work/AI/summarize',
          'prompts/bucket/tone of voice',
        ],
      },
    });
    expect(migrateConfig(stored, 'bucket').prompts.installed).toEqual([
      'prompts/bucket/Work/AI/summarize',
      'prompts/bucket/tone of voice',
    ]);
  });

  it('v5→v6: qualifies a bare prompts.installed path with the caller bucket', () => {
    const v5 = v7Config({
      version: 5,
      prompts: { installed: ['Work/AI/summarize'] },
    });
    expect(migrateConfig(v5, 'my-bucket').prompts.installed).toEqual([
      'prompts/my-bucket/Work/AI/summarize',
    ]);
  });

  it('v5→v6: leaves an already-qualified prompts.installed entry untouched', () => {
    const v5 = v7Config({
      version: 5,
      prompts: { installed: ['prompts/owner-bucket/Work/AI/summarize'] },
    });
    expect(migrateConfig(v5, 'my-bucket').prompts.installed).toEqual([
      'prompts/owner-bucket/Work/AI/summarize',
    ]);
  });

  it('v5→v6: qualifies a mix of bare and already-qualified prompt entries', () => {
    const v5 = v7Config({
      version: 5,
      prompts: {
        installed: ['Work/AI/summarize', 'prompts/owner-bucket/shared'],
      },
    });
    expect(migrateConfig(v5, 'my-bucket').prompts.installed).toEqual([
      'prompts/my-bucket/Work/AI/summarize',
      'prompts/owner-bucket/shared',
    ]);
  });

  it('sanitises non-string entries in prompts.installed', () => {
    const corrupt = { version: 3, prompts: { installed: ['ok', 7, null] } };
    expect(migrateConfig(corrupt, 'bucket').prompts.installed).toEqual([
      'prompts/bucket/ok',
    ]);
  });

  it('adds an empty skills section when reading a v4 document', () => {
    const v4 = {
      version: 4,
      conversations: { pinnedIds: [] },
      toolsets: { installed: [] },
      deployments: { installed: [], selectedId: null },
      prompts: { installed: ['Work/AI/summarize'] },
    };
    const result = migrateConfig(v4, 'bucket');
    expect(result.version).toBe(7);
    expect(result.skills.installed).toEqual([]);
    expect(result.prompts.installed).toEqual([
      'prompts/bucket/Work/AI/summarize',
    ]);
  });

  it('adds an empty projects section when reading a v6 document', () => {
    const v6 = {
      version: 6,
      conversations: { pinnedIds: ['conv-1'] },
      toolsets: { installed: [] },
      deployments: { installed: [], selectedId: null },
      prompts: { installed: [] },
      skills: { installed: ['skills/b/s'] },
    };
    const result = migrateConfig(v6, 'bucket');
    expect(result.version).toBe(7);
    expect(result.projects).toEqual({ pinnedIds: [] });
    expect(result.conversations.pinnedIds).toEqual(['conv-1']);
    expect(result.skills.installed).toEqual(['skills/b/s']);
  });

  it('keeps pinned project ids and drops non-string entries', () => {
    const stored = {
      version: 7,
      projects: { pinnedIds: ['projects/b/q4', 7, null] },
    };
    expect(migrateConfig(stored, 'bucket').projects.pinnedIds).toEqual([
      'projects/b/q4',
    ]);
  });

  it('preserves favorited skill resource URLs', () => {
    const stored = v7Config({
      skills: {
        installed: ['skills/my-bucket/revenue-skill', 'skills/public/shared'],
      },
    });
    expect(migrateConfig(stored, 'bucket').skills.installed).toEqual([
      'skills/my-bucket/revenue-skill',
      'skills/public/shared',
    ]);
  });

  it('sanitises non-string entries in skills.installed', () => {
    const corrupt = {
      version: 4,
      skills: { installed: ['skills/b/ok', 7, null] },
    };
    expect(migrateConfig(corrupt, 'bucket').skills.installed).toEqual([
      'skills/b/ok',
    ]);
  });

  it('sanitises non-string entries in v2 arrays and migrates to v7', () => {
    const corrupt = {
      version: 2,
      conversations: { pinnedIds: ['valid', 42, null] },
      toolsets: { installed: [] },
      deployments: { installed: [] },
    };
    const result = migrateConfig(corrupt, 'bucket');
    expect(result.conversations.pinnedIds).toEqual(['valid']);
    expect(result.version).toBe(7);
    expect(result.deployments.selectedId).toBeNull();
  });

  it('fills missing sections with empty arrays for v2+ shape', () => {
    const partial = { version: 2, conversations: { pinnedIds: ['x'] } };
    const result = migrateConfig(partial, 'bucket');
    expect(result.toolsets.installed).toEqual([]);
    expect(result.deployments.installed).toEqual([]);
    expect(result.deployments.selectedId).toBeNull();
    expect(result.prompts.installed).toEqual([]);
    expect(result.skills.installed).toEqual([]);
  });
});

describe('UserConfigService', () => {
  let service: UserConfigService;

  beforeEach(() => {
    service = new UserConfigService(makeDialClient());
    vi.mocked(handleDialSdkError).mockReset();
  });

  describe('readConfig', () => {
    it('returns the default config when both paths return non-ok', async () => {
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'downloadFile',
      ).mockResolvedValue({
        response: { ok: false, status: 404, text: async () => '' },
      } as never);
      makeDeleteSpy(service);
      makeUploadSpy(service);
      const result = await service.readConfig('token', 'bucket');
      expect(result).toEqual({
        ...DEFAULT_USER_CONFIG,
        legacyMigrationDone: true,
      });
    });

    it('migrates stored v2 config to v7 when reading from new path', async () => {
      const stored = v2Config({ conversations: { pinnedIds: ['conv-1'] } });
      makeDownloadSpy(service, [
        {
          path: '.client_data/.user-config.json',
          ok: true,
          body: JSON.stringify(stored),
        },
        { path: 'clientdata/installed_toolsets.json', ok: false },
        { path: 'clientdata/installed_deployments.json', ok: false },
      ]);
      makeUploadSpy(service);
      const result = await service.readConfig('token', 'bucket');
      expect(result).toEqual(
        v7Config({ conversations: { pinnedIds: ['conv-1'] } }),
      );
    });

    it('falls back to legacy path when new path returns non-ok', async () => {
      const v1 = { version: 1, pinnedConversationIds: ['conv-1'] };
      makeDownloadSpy(service, [
        { path: '.client_data/.user-config.json', ok: false },
        { path: '.user-config.json', ok: true, body: JSON.stringify(v1) },
        { path: 'clientdata/installed_toolsets.json', ok: false },
        { path: 'clientdata/installed_deployments.json', ok: false },
      ]);
      const uploadSpy = makeUploadSpy(service);
      makeDeleteSpy(service);

      const result = await service.readConfig('token', 'bucket');
      expect(result.conversations.pinnedIds).toEqual(['conv-1']);
      expect(result.version).toBe(7);
      expect(uploadSpy).toHaveBeenCalled();
    });

    it('returns default config on JSON parse error', async () => {
      makeDownloadSpy(service, [
        {
          path: '.client_data/.user-config.json',
          ok: true,
          body: 'not valid json{',
        },
        { path: 'clientdata/installed_toolsets.json', ok: false },
        { path: 'clientdata/installed_deployments.json', ok: false },
      ]);
      makeDeleteSpy(service);
      makeUploadSpy(service);
      const result = await service.readConfig('token', 'bucket');
      expect(result).toEqual({
        ...DEFAULT_USER_CONFIG,
        legacyMigrationDone: true,
      });
    });

    it('rethrows a network failure instead of falling back to the default', async () => {
      const failure = new Error('DIAL Core is unreachable');
      vi.mocked(handleDialSdkError).mockImplementation(() => {
        throw failure;
      });
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'downloadFile',
      ).mockRejectedValue(new TypeError('fetch failed'));
      const uploadSpy = makeUploadSpy(service);

      await expect(service.readConfig('token', 'bucket')).rejects.toBe(failure);
      expect(uploadSpy).not.toHaveBeenCalled();
    });

    it.each([500, 503, 429, 403])(
      'rethrows a %i read instead of overwriting the stored config with the default',
      async (status) => {
        const failure = new Error(`DIAL Core ${status}`);
        vi.mocked(handleDialSdkError).mockImplementation(() => {
          throw failure;
        });
        makeDownloadSpy(service, [
          { path: '.client_data/.user-config.json', ok: false, status },
        ]);
        const uploadSpy = makeUploadSpy(service);

        await expect(service.readConfig('token', 'bucket')).rejects.toBe(
          failure,
        );
        expect(handleDialSdkError).toHaveBeenCalledWith(
          {},
          'user-config.readConfig',
          expect.anything(),
          expect.objectContaining({ status }),
        );
        expect(uploadSpy).not.toHaveBeenCalled();
      },
    );

    it('does not toggle a pin onto the default config when the read fails', async () => {
      vi.mocked(handleDialSdkError).mockImplementation(() => {
        throw new Error('DIAL Core 503');
      });
      makeDownloadSpy(service, [
        { path: '.client_data/.user-config.json', ok: false, status: 503 },
      ]);
      const uploadSpy = makeUploadSpy(service);

      await expect(
        service.updatePin('conv-1', true, 'token', 'bucket'),
      ).rejects.toThrow('DIAL Core 503');
      expect(uploadSpy).not.toHaveBeenCalled();
    });

    it('returns the legacy config but keeps the legacy file when the migration write fails', async () => {
      const v1 = { version: 1, pinnedConversationIds: ['conv-1'] };
      makeDownloadSpy(service, [
        { path: '.client_data/.user-config.json', ok: false },
        { path: '.user-config.json', ok: true, body: JSON.stringify(v1) },
        { path: 'clientdata/installed_toolsets.json', ok: false },
        { path: 'clientdata/installed_deployments.json', ok: false },
      ]);
      vi.mocked(handleDialSdkError).mockImplementation(() => {
        throw new Error('write failed');
      });
      makeUploadSpy(service, { error: { status: 503 }, status: 503 });
      const deleteSpy = makeDeleteSpy(service);

      const result = await service.readConfig('token', 'bucket');

      expect(result.conversations.pinnedIds).toEqual(['conv-1']);
      expect(deleteSpy).not.toHaveBeenCalledWith(
        'bucket',
        '.user-config.json',
        expect.anything(),
      );
    });

    it('keeps legacy consolidation pending when a legacy file read fails transiently', async () => {
      makeDownloadSpy(service, [
        {
          path: '.client_data/.user-config.json',
          ok: true,
          body: JSON.stringify(v2Config()),
        },
        { path: 'clientdata/installed_toolsets.json', ok: false, status: 503 },
        { path: 'clientdata/installed_deployments.json', ok: false },
      ]);
      makeUploadSpy(service);

      const result = await service.readConfig('token', 'bucket');

      expect(result.legacyMigrationDone).toBeUndefined();
    });

    it('filters out non-string entries in conversations.pinnedIds during migration', async () => {
      const corrupt = {
        version: 2,
        conversations: { pinnedIds: ['valid', 42, null, 'also-valid'] },
        toolsets: { installed: [] },
        deployments: { installed: [] },
      };
      makeDownloadSpy(service, [
        {
          path: '.client_data/.user-config.json',
          ok: true,
          body: JSON.stringify(corrupt),
        },
        { path: 'clientdata/installed_toolsets.json', ok: false },
        { path: 'clientdata/installed_deployments.json', ok: false },
      ]);
      makeUploadSpy(service);
      const result = await service.readConfig('token', 'bucket');
      expect(result.conversations.pinnedIds).toEqual(['valid', 'also-valid']);
    });

    describe('legacy installation file consolidation', () => {
      it('merges legacy toolsets file into config', async () => {
        const stored = v2Config();
        makeDownloadSpy(service, [
          {
            path: '.client_data/.user-config.json',
            ok: true,
            body: JSON.stringify(stored),
          },
          {
            path: 'clientdata/installed_toolsets.json',
            ok: true,
            body: '["toolset-a","toolset-b"]',
          },
          { path: 'clientdata/installed_deployments.json', ok: false },
        ]);
        const uploadSpy = makeUploadSpy(service);
        makeDeleteSpy(service);

        const result = await service.readConfig('token', 'bucket');
        expect(result.toolsets.installed).toEqual(['toolset-a', 'toolset-b']);
        expect(uploadSpy).toHaveBeenCalled();
      });

      it('merges legacy deployments file into config', async () => {
        const stored = v2Config();
        makeDownloadSpy(service, [
          {
            path: '.client_data/.user-config.json',
            ok: true,
            body: JSON.stringify(stored),
          },
          { path: 'clientdata/installed_toolsets.json', ok: false },
          {
            path: 'clientdata/installed_deployments.json',
            ok: true,
            body: '["dep-1"]',
          },
        ]);
        const uploadSpy = makeUploadSpy(service);
        makeDeleteSpy(service);

        const result = await service.readConfig('token', 'bucket');
        expect(result.deployments.installed).toEqual(['dep-1']);
        expect(uploadSpy).toHaveBeenCalled();
      });

      it('new-config-wins: does not duplicate IDs already in base', async () => {
        const stored = v2Config({ toolsets: { installed: ['ts-a'] } });
        makeDownloadSpy(service, [
          {
            path: '.client_data/.user-config.json',
            ok: true,
            body: JSON.stringify(stored),
          },
          {
            path: 'clientdata/installed_toolsets.json',
            ok: true,
            body: '["ts-a","ts-b"]',
          },
          { path: 'clientdata/installed_deployments.json', ok: false },
        ]);
        const uploadSpy = makeUploadSpy(service);
        makeDeleteSpy(service);

        const result = await service.readConfig('token', 'bucket');
        expect(result.toolsets.installed).toEqual(['ts-a', 'ts-b']);
        expect(
          result.toolsets.installed.filter((id) => id === 'ts-a'),
        ).toHaveLength(1);
        expect(uploadSpy).toHaveBeenCalled();
      });

      it('writes config to set legacyMigrationDone even when legacy files are absent', async () => {
        const stored = v2Config({ conversations: { pinnedIds: ['conv-1'] } });
        makeDownloadSpy(service, [
          {
            path: '.client_data/.user-config.json',
            ok: true,
            body: JSON.stringify(stored),
          },
          { path: 'clientdata/installed_toolsets.json', ok: false },
          { path: 'clientdata/installed_deployments.json', ok: false },
        ]);
        const uploadSpy = makeUploadSpy(service);

        const result = await service.readConfig('token', 'bucket');
        expect(result.legacyMigrationDone).toBe(true);
        expect(uploadSpy).toHaveBeenCalledOnce();
      });

      it('writes config to set legacyMigrationDone even when legacy file is empty array', async () => {
        const stored = v2Config();
        makeDownloadSpy(service, [
          {
            path: '.client_data/.user-config.json',
            ok: true,
            body: JSON.stringify(stored),
          },
          { path: 'clientdata/installed_toolsets.json', ok: true, body: '[]' },
          { path: 'clientdata/installed_deployments.json', ok: false },
        ]);
        const uploadSpy = makeUploadSpy(service);
        makeDeleteSpy(service);

        const result = await service.readConfig('token', 'bucket');
        expect(result.legacyMigrationDone).toBe(true);
        expect(uploadSpy).toHaveBeenCalledOnce();
      });

      it('writes config to set legacyMigrationDone even when legacy IDs fully overlap with base', async () => {
        const stored = v2Config({ toolsets: { installed: ['ts-a', 'ts-b'] } });
        makeDownloadSpy(service, [
          {
            path: '.client_data/.user-config.json',
            ok: true,
            body: JSON.stringify(stored),
          },
          {
            path: 'clientdata/installed_toolsets.json',
            ok: true,
            body: '["ts-a","ts-b"]',
          },
          { path: 'clientdata/installed_deployments.json', ok: false },
        ]);
        const uploadSpy = makeUploadSpy(service);
        makeDeleteSpy(service);

        const result = await service.readConfig('token', 'bucket');
        expect(result.legacyMigrationDone).toBe(true);
        expect(
          result.toolsets.installed.filter((id) => id === 'ts-a'),
        ).toHaveLength(1);
        expect(uploadSpy).toHaveBeenCalledOnce();
      });

      it('logs warning and skips malformed legacy file', async () => {
        const stored = v2Config();
        makeDownloadSpy(service, [
          {
            path: '.client_data/.user-config.json',
            ok: true,
            body: JSON.stringify(stored),
          },
          {
            path: 'clientdata/installed_toolsets.json',
            ok: true,
            body: '{bad json',
          },
          { path: 'clientdata/installed_deployments.json', ok: false },
        ]);
        const uploadSpy = makeUploadSpy(service);
        const warnSpy = vi.spyOn(service['logger'], 'warn');

        const result = await service.readConfig('token', 'bucket');
        expect(result.toolsets.installed).toEqual([]);
        expect(result.legacyMigrationDone).toBe(true);
        expect(uploadSpy).toHaveBeenCalledOnce();
        expect(warnSpy).toHaveBeenCalled();
      });

      it('logs warning and skips legacy file that is not an array', async () => {
        const stored = v2Config();
        makeDownloadSpy(service, [
          {
            path: '.client_data/.user-config.json',
            ok: true,
            body: JSON.stringify(stored),
          },
          {
            path: 'clientdata/installed_toolsets.json',
            ok: true,
            body: '"not-an-array"',
          },
          { path: 'clientdata/installed_deployments.json', ok: false },
        ]);
        const uploadSpy = makeUploadSpy(service);
        const warnSpy = vi.spyOn(service['logger'], 'warn');

        const result = await service.readConfig('token', 'bucket');
        expect(result.toolsets.installed).toEqual([]);
        expect(result.legacyMigrationDone).toBe(true);
        expect(uploadSpy).toHaveBeenCalledOnce();
        expect(warnSpy).toHaveBeenCalled();
      });

      it('filters non-string entries in legacy file before merging', async () => {
        const stored = v2Config();
        makeDownloadSpy(service, [
          {
            path: '.client_data/.user-config.json',
            ok: true,
            body: JSON.stringify(stored),
          },
          {
            path: 'clientdata/installed_toolsets.json',
            ok: true,
            body: '["ts-valid",42,null,"ts-also-valid"]',
          },
          { path: 'clientdata/installed_deployments.json', ok: false },
        ]);
        const uploadSpy = makeUploadSpy(service);
        makeDeleteSpy(service);

        const result = await service.readConfig('token', 'bucket');
        expect(result.toolsets.installed).toEqual([
          'ts-valid',
          'ts-also-valid',
        ]);
        expect(uploadSpy).toHaveBeenCalled();
      });

      it('extracts ids from object-shaped entries like [{ id: "..." }]', async () => {
        const stored = v2Config();
        makeDownloadSpy(service, [
          {
            path: '.client_data/.user-config.json',
            ok: true,
            body: JSON.stringify(stored),
          },
          { path: 'clientdata/installed_toolsets.json', ok: false },
          {
            path: 'clientdata/installed_deployments.json',
            ok: true,
            body: JSON.stringify([
              { id: 'dep-1' },
              { id: 'dep-2' },
              42,
              null,
              { notId: 'ignored' },
            ]),
          },
        ]);
        const uploadSpy = makeUploadSpy(service);
        makeDeleteSpy(service);

        const result = await service.readConfig('token', 'bucket');
        expect(result.deployments.installed).toEqual(['dep-1', 'dep-2']);
        expect(uploadSpy).toHaveBeenCalled();
      });

      it('preserves conversations section during installation file migration', async () => {
        const stored = v2Config({ conversations: { pinnedIds: ['conv-1'] } });
        makeDownloadSpy(service, [
          {
            path: '.client_data/.user-config.json',
            ok: true,
            body: JSON.stringify(stored),
          },
          {
            path: 'clientdata/installed_toolsets.json',
            ok: true,
            body: '["ts-a"]',
          },
          { path: 'clientdata/installed_deployments.json', ok: false },
        ]);
        makeUploadSpy(service);
        makeDeleteSpy(service);

        const result = await service.readConfig('token', 'bucket');
        expect(result.conversations.pinnedIds).toEqual(['conv-1']);
        expect(result.toolsets.installed).toEqual(['ts-a']);
      });

      it('deletes legacy installation file after merging its contents', async () => {
        const stored = v2Config();
        makeDownloadSpy(service, [
          {
            path: '.client_data/.user-config.json',
            ok: true,
            body: JSON.stringify(stored),
          },
          {
            path: 'clientdata/installed_toolsets.json',
            ok: true,
            body: '["ts-new"]',
          },
          { path: 'clientdata/installed_deployments.json', ok: false },
        ]);
        makeUploadSpy(service);
        const deleteSpy = makeDeleteSpy(service);

        await service.readConfig('token', 'bucket');
        expect(deleteSpy).toHaveBeenCalledWith(
          'bucket',
          'clientdata/installed_toolsets.json',
          expect.anything(),
        );
      });

      it('is idempotent when legacy file deletion fails (thrown error)', async () => {
        const stored = v2Config({ toolsets: { installed: ['ts-a'] } });
        makeDownloadSpy(service, [
          {
            path: '.client_data/.user-config.json',
            ok: true,
            body: JSON.stringify(stored),
          },
          {
            path: 'clientdata/installed_toolsets.json',
            ok: true,
            body: '["ts-a"]',
          },
          { path: 'clientdata/installed_deployments.json', ok: false },
        ]);
        const uploadSpy = makeUploadSpy(service);
        vi.spyOn(
          (service['dialClient'] as DialClientService).client,
          'deleteFile',
        ).mockRejectedValue(new Error('delete failed'));

        /*
         * ts-a is already in base, legacy file also has ts-a → no new IDs merged,
         * but writeConfig is still called once to persist legacyMigrationDone flag
         */
        const result = await service.readConfig('token', 'bucket');
        expect(
          result.toolsets.installed.filter((id) => id === 'ts-a'),
        ).toHaveLength(1);
        expect(result.legacyMigrationDone).toBe(true);
        expect(uploadSpy).toHaveBeenCalledOnce();
      });

      it('is idempotent when legacy file deletion returns SDK error (non-throw)', async () => {
        const stored = v2Config({ toolsets: { installed: ['ts-a'] } });
        makeDownloadSpy(service, [
          {
            path: '.client_data/.user-config.json',
            ok: true,
            body: JSON.stringify(stored),
          },
          {
            path: 'clientdata/installed_toolsets.json',
            ok: true,
            body: '["ts-a"]',
          },
          { path: 'clientdata/installed_deployments.json', ok: false },
        ]);
        const uploadSpy = makeUploadSpy(service);
        vi.spyOn(
          (service['dialClient'] as DialClientService).client,
          'deleteFile',
        ).mockResolvedValue({
          error: 'Forbidden',
          response: { status: 403, ok: false },
        } as never);

        // Even when delete returns an SDK error, readConfig should complete and write legacyMigrationDone
        const result = await service.readConfig('token', 'bucket');
        expect(
          result.toolsets.installed.filter((id) => id === 'ts-a'),
        ).toHaveLength(1);
        expect(result.legacyMigrationDone).toBe(true);
        expect(uploadSpy).toHaveBeenCalledOnce();
      });

      it('merges both legacy files when both exist without existing config', async () => {
        makeDownloadSpy(service, [
          { path: '.client_data/.user-config.json', ok: false },
          { path: '.user-config.json', ok: false },
          {
            path: 'clientdata/installed_toolsets.json',
            ok: true,
            body: '["ts-1"]',
          },
          {
            path: 'clientdata/installed_deployments.json',
            ok: true,
            body: '["dep-1"]',
          },
        ]);
        makeUploadSpy(service);
        makeDeleteSpy(service);

        const result = await service.readConfig('token', 'bucket');
        expect(result.toolsets.installed).toEqual(['ts-1']);
        expect(result.deployments.installed).toEqual(['dep-1']);
      });
    });
  });

  describe('writeConfig', () => {
    it('uploads the config as multipart FormData', async () => {
      const uploadSpy = makeUploadSpy(service);
      const config = v7Config({ conversations: { pinnedIds: ['id-1'] } });
      await service.writeConfig(config, 'token', 'bucket');
      expect(uploadSpy).toHaveBeenCalledWith(
        'bucket',
        '.client_data/.user-config.json',
        expect.any(Object),
      );
      const uploaded = await getUploadedConfig(uploadSpy);
      expect(uploaded).toEqual(config);
    });

    it('calls handleDialSdkError when DIAL Core returns an error', async () => {
      makeUploadSpy(service, { error: 'bad', status: 400 });
      await service.writeConfig(DEFAULT_USER_CONFIG, 'token', 'bucket');
      expect(handleDialSdkError).toHaveBeenCalledWith(
        'bad',
        'user-config.writeConfig',
        expect.anything(),
        expect.objectContaining({ status: 400 }),
      );
    });

    it('re-throws when uploadFile itself throws', async () => {
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'uploadFile',
      ).mockRejectedValue(new Error('network'));
      await expect(
        service.writeConfig(DEFAULT_USER_CONFIG, 'token', 'bucket'),
      ).rejects.toThrow('network');
    });
  });

  describe('project pins', () => {
    it('stores a project id under projects.pinnedIds', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(
          v7Config({
            conversations: { pinnedIds: ['conversations/bucket/c'] },
          }),
        ),
      });
      const uploadSpy = makeUploadSpy(service);

      await service.updatePin('projects/bucket/q4', true, 'token', 'bucket');

      const uploaded = (await getUploadedConfig(uploadSpy)) as UserConfig;
      expect(uploaded.projects.pinnedIds).toEqual(['projects/bucket/q4']);
      expect(uploaded.conversations.pinnedIds).toEqual([
        'conversations/bucket/c',
      ]);
    });

    it('replaces a pinned project id in place after a rename', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(
          v7Config({
            projects: { pinnedIds: ['projects/b/a', 'projects/b/q4'] },
          }),
        ),
      });
      const uploadSpy = makeUploadSpy(service);

      await service.replaceProjectPin(
        'projects/b/q4',
        'projects/b/Q4 launch',
        'token',
        'bucket',
      );

      const uploaded = (await getUploadedConfig(uploadSpy)) as UserConfig;
      expect(uploaded.projects.pinnedIds).toEqual([
        'projects/b/a',
        'projects/b/Q4 launch',
      ]);
    });

    it('writes nothing when replacing an id that is not pinned', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(v7Config()),
      });
      const uploadSpy = makeUploadSpy(service);

      await service.replaceProjectPin(
        'projects/b/x',
        'projects/b/y',
        'token',
        'bucket',
      );

      expect(uploadSpy).not.toHaveBeenCalled();
    });

    it('removes a pinned project id after a delete', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(
          v7Config({
            projects: { pinnedIds: ['projects/b/a', 'projects/b/q4'] },
          }),
        ),
      });
      const uploadSpy = makeUploadSpy(service);

      await service.removeProjectPin('projects/b/q4', 'token', 'bucket');

      const uploaded = (await getUploadedConfig(uploadSpy)) as UserConfig;
      expect(uploaded.projects.pinnedIds).toEqual(['projects/b/a']);
    });

    it('writes nothing when removing an id that is not pinned', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(v7Config()),
      });
      const uploadSpy = makeUploadSpy(service);

      await service.removeProjectPin('projects/b/q4', 'token', 'bucket');

      expect(uploadSpy).not.toHaveBeenCalled();
    });
  });

  describe('updatePin', () => {
    it('adds a new id when pinning', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(v7Config()),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updatePin(
        'conversations/bucket/id',
        true,
        'token',
        'bucket',
      );
      const uploaded = await getUploadedConfig(uploadSpy);
      expect((uploaded as UserConfig).conversations.pinnedIds).toContain(
        'conversations/bucket/id',
      );
    });

    it('does not duplicate an id that is already pinned', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(
          v2Config({
            conversations: { pinnedIds: ['conversations/bucket/id'] },
          }),
        ),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updatePin(
        'conversations/bucket/id',
        true,
        'token',
        'bucket',
      );
      const uploaded = await getUploadedConfig(uploadSpy);
      const ids = (uploaded as UserConfig).conversations.pinnedIds;
      expect(ids.filter((id) => id === 'conversations/bucket/id')).toHaveLength(
        1,
      );
    });

    it('removes an id when unpinning', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(
          v7Config({
            conversations: { pinnedIds: ['conversations/bucket/id'] },
          }),
        ),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updatePin(
        'conversations/bucket/id',
        false,
        'token',
        'bucket',
      );
      const uploaded = await getUploadedConfig(uploadSpy);
      expect((uploaded as UserConfig).conversations.pinnedIds).not.toContain(
        'conversations/bucket/id',
      );
    });

    it.each([
      ['unpins an id pinned in a different encoding', false, []],
      [
        'does not pin the same id twice in a different encoding',
        true,
        ['conversations/bucket/gpt-4o__a:b__r1'],
      ],
    ])('%s', async (_name, isPinned, expected) => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(
          v7Config({
            conversations: {
              pinnedIds: ['conversations/bucket/gpt-4o__a:b__r1'],
            },
          }),
        ),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updatePin(
        'conversations/bucket/gpt-4o__a%3Ab__r1',
        isPinned,
        'token',
        'bucket',
      );
      const uploaded = await getUploadedConfig(uploadSpy);
      expect((uploaded as UserConfig).conversations.pinnedIds).toEqual(
        expected,
      );
    });

    it('is a no-op unpin when id is not in the list', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(v2Config()),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updatePin(
        'conversations/bucket/not-there',
        false,
        'token',
        'bucket',
      );
      const uploaded = await getUploadedConfig(uploadSpy);
      expect((uploaded as UserConfig).conversations.pinnedIds).toHaveLength(0);
    });
  });

  describe('updateInstalledToolset', () => {
    it('adds a toolset id when installing', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(v7Config()),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updateInstalledToolset(
        'toolset-abc',
        true,
        'token',
        'bucket',
      );
      const uploaded = await getUploadedConfig(uploadSpy);
      expect((uploaded as UserConfig).toolsets.installed).toContain(
        'toolset-abc',
      );
    });

    it('does not duplicate a toolset id when already installed', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(
          v2Config({ toolsets: { installed: ['toolset-abc'] } }),
        ),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updateInstalledToolset(
        'toolset-abc',
        true,
        'token',
        'bucket',
      );
      const uploaded = await getUploadedConfig(uploadSpy);
      const ids = (uploaded as UserConfig).toolsets.installed;
      expect(ids.filter((id) => id === 'toolset-abc')).toHaveLength(1);
    });

    it('removes a toolset id when uninstalling', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(
          v7Config({ toolsets: { installed: ['toolset-abc'] } }),
        ),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updateInstalledToolset(
        'toolset-abc',
        false,
        'token',
        'bucket',
      );
      const uploaded = await getUploadedConfig(uploadSpy);
      expect((uploaded as UserConfig).toolsets.installed).not.toContain(
        'toolset-abc',
      );
    });

    it('is a no-op when uninstalling a missing toolset id', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(v2Config()),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updateInstalledToolset(
        'toolset-missing',
        false,
        'token',
        'bucket',
      );
      const uploaded = await getUploadedConfig(uploadSpy);
      expect((uploaded as UserConfig).toolsets.installed).toHaveLength(0);
    });
  });

  describe('updateInstalledDeployment', () => {
    it('adds a deployment id when installing', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(v7Config()),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updateInstalledDeployment(
        'dep-xyz',
        true,
        'token',
        'bucket',
      );
      const uploaded = await getUploadedConfig(uploadSpy);
      expect((uploaded as UserConfig).deployments.installed).toContain(
        'dep-xyz',
      );
    });

    it('does not duplicate a deployment id when already installed', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(
          v2Config({
            deployments: { installed: ['dep-xyz'], selectedId: null },
          }),
        ),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updateInstalledDeployment(
        'dep-xyz',
        true,
        'token',
        'bucket',
      );
      const uploaded = await getUploadedConfig(uploadSpy);
      const ids = (uploaded as UserConfig).deployments.installed;
      expect(ids.filter((id) => id === 'dep-xyz')).toHaveLength(1);
    });

    it('removes a deployment id when uninstalling', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(
          v7Config({
            deployments: { installed: ['dep-xyz'], selectedId: null },
          }),
        ),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updateInstalledDeployment(
        'dep-xyz',
        false,
        'token',
        'bucket',
      );
      const uploaded = await getUploadedConfig(uploadSpy);
      expect((uploaded as UserConfig).deployments.installed).not.toContain(
        'dep-xyz',
      );
    });

    it('is a no-op when uninstalling a missing deployment id', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(v2Config()),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updateInstalledDeployment(
        'dep-missing',
        false,
        'token',
        'bucket',
      );
      const uploaded = await getUploadedConfig(uploadSpy);
      expect((uploaded as UserConfig).deployments.installed).toHaveLength(0);
    });
  });

  describe('updateInstalledPrompt', () => {
    const PROMPT_ID = 'prompts/bucket/Work/AI/summarize';

    it('adds a prompt resource id when favoriting', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(v7Config()),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updateInstalledPrompt(PROMPT_ID, true, 'token', 'bucket');
      const uploaded = await getUploadedConfig(uploadSpy);
      expect((uploaded as UserConfig).prompts.installed).toEqual([PROMPT_ID]);
    });

    it('removes a prompt resource id when unfavoriting', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(v7Config({ prompts: { installed: [PROMPT_ID] } })),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updateInstalledPrompt(PROMPT_ID, false, 'token', 'bucket');
      const uploaded = await getUploadedConfig(uploadSpy);
      expect((uploaded as UserConfig).prompts.installed).toHaveLength(0);
    });

    it('does not duplicate an already favorited prompt resource id', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(v7Config({ prompts: { installed: [PROMPT_ID] } })),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updateInstalledPrompt(PROMPT_ID, true, 'token', 'bucket');
      const uploaded = await getUploadedConfig(uploadSpy);
      expect((uploaded as UserConfig).prompts.installed).toHaveLength(1);
    });

    it('leaves other sections untouched', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(
          v7Config({
            deployments: { installed: ['dep-a'], selectedId: 'gpt-4o' },
            conversations: { pinnedIds: ['conv-1'] },
          }),
        ),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updateInstalledPrompt(PROMPT_ID, true, 'token', 'bucket');
      const uploaded = (await getUploadedConfig(uploadSpy)) as UserConfig;
      expect(uploaded.deployments).toEqual({
        installed: ['dep-a'],
        selectedId: 'gpt-4o',
      });
      expect(uploaded.conversations.pinnedIds).toEqual(['conv-1']);
    });
  });

  describe('updateInstalledSkill', () => {
    const SKILL_URL = 'skills/my-bucket/analysis/revenue-skill';

    it('adds a skill resource URL when favoriting', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(v7Config()),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updateInstalledSkill(SKILL_URL, true, 'token', 'bucket');
      const uploaded = await getUploadedConfig(uploadSpy);
      expect((uploaded as UserConfig).skills.installed).toEqual([SKILL_URL]);
    });

    it('removes a skill resource URL when unfavoriting', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(v7Config({ skills: { installed: [SKILL_URL] } })),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updateInstalledSkill(SKILL_URL, false, 'token', 'bucket');
      const uploaded = await getUploadedConfig(uploadSpy);
      expect((uploaded as UserConfig).skills.installed).toHaveLength(0);
    });

    it('does not duplicate an already favorited skill', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(v7Config({ skills: { installed: [SKILL_URL] } })),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updateInstalledSkill(SKILL_URL, true, 'token', 'bucket');
      const uploaded = await getUploadedConfig(uploadSpy);
      expect((uploaded as UserConfig).skills.installed).toHaveLength(1);
    });

    it('leaves the prompts and deployments sections untouched', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(
          v7Config({
            deployments: { installed: ['dep-a'], selectedId: 'gpt-4o' },
            prompts: { installed: ['prompts/bucket/Work/AI/summarize'] },
          }),
        ),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updateInstalledSkill(SKILL_URL, true, 'token', 'bucket');
      const uploaded = (await getUploadedConfig(uploadSpy)) as UserConfig;
      expect(uploaded.deployments).toEqual({
        installed: ['dep-a'],
        selectedId: 'gpt-4o',
      });
      expect(uploaded.prompts.installed).toEqual([
        'prompts/bucket/Work/AI/summarize',
      ]);
    });
  });

  describe('updateSelectedDeployment', () => {
    it('sets selectedId to the given id', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(v7Config()),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updateSelectedDeployment('gpt-4o', 'token', 'bucket');
      const uploaded = await getUploadedConfig(uploadSpy);
      expect((uploaded as UserConfig).deployments.selectedId).toBe('gpt-4o');
    });

    it('sets selectedId to null when id is null', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(
          v7Config({ deployments: { installed: [], selectedId: 'old-dep' } }),
        ),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updateSelectedDeployment(null, 'token', 'bucket');
      const uploaded = await getUploadedConfig(uploadSpy);
      expect((uploaded as UserConfig).deployments.selectedId).toBeNull();
    });

    it('preserves deployments.installed when updating selectedId', async () => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(
          v7Config({
            deployments: { installed: ['dep-a', 'dep-b'], selectedId: null },
          }),
        ),
      });
      const uploadSpy = makeUploadSpy(service);
      await service.updateSelectedDeployment('dep-a', 'token', 'bucket');
      const uploaded = await getUploadedConfig(uploadSpy);
      expect((uploaded as UserConfig).deployments.installed).toEqual([
        'dep-a',
        'dep-b',
      ]);
    });
  });

  describe('updateBudgets', () => {
    const arrange = (stored: unknown) => {
      makeSingleDownloadSpy(service, {
        ok: true,
        body: JSON.stringify(stored),
      });
      return makeUploadSpy(service);
    };

    it('does not rewrite a file without the objects just by reading it', async () => {
      const uploadSpy = arrange(v7Config());

      const config = await service.readConfig('token', 'bucket');

      expect(config.chat).toBeUndefined();
      expect(config.scheduler).toBeUndefined();
      expect(uploadSpy).not.toHaveBeenCalled();
    });

    it('creates the object for a value and leaves every other field unchanged', async () => {
      const stored = v7Config({
        conversations: { pinnedIds: ['conv-1'] },
        deployments: { installed: ['dep-a'], selectedId: 'gpt-4o' },
      });
      const uploadSpy = arrange(stored);

      const result = await service.updateBudgets(
        { chat: 'ORG/personal' },
        'token',
        'bucket',
      );

      expect(result).toEqual({ chat: 'ORG/personal', scheduler: null });
      const uploaded = (await getUploadedConfig(uploadSpy)) as UserConfig;
      expect(uploaded).toEqual({ ...stored, chat: { budget: 'ORG/personal' } });
      expect(uploaded).not.toHaveProperty('scheduler');
    });

    it('leaves a field that is not given unchanged', async () => {
      const uploadSpy = arrange(
        v7Config({ scheduler: { budget: 'PRJ/team-a' } }),
      );

      const result = await service.updateBudgets(
        { chat: 'ORG/personal' },
        'token',
        'bucket',
      );

      expect(result).toEqual({
        chat: 'ORG/personal',
        scheduler: 'PRJ/team-a',
      });
      const uploaded = (await getUploadedConfig(uploadSpy)) as UserConfig;
      expect(uploaded.scheduler).toEqual({ budget: 'PRJ/team-a' });
    });

    it('keeps the other sub-keys of scheduler when setting a budget', async () => {
      const uploadSpy = arrange(
        v7Config({ scheduler: { budget: 'PRJ/team-a', retries: 2 } }),
      );

      await service.updateBudgets(
        { scheduler: 'ORG/personal' },
        'token',
        'bucket',
      );

      expect(
        ((await getUploadedConfig(uploadSpy)) as UserConfig).scheduler,
      ).toEqual({ budget: 'ORG/personal', retries: 2 });
    });

    it('keeps the other sub-keys of scheduler when clearing the budget', async () => {
      const uploadSpy = arrange(
        v7Config({ scheduler: { budget: 'ORG/personal', retries: 2 } }),
      );

      const result = await service.updateBudgets(
        { scheduler: null },
        'token',
        'bucket',
      );

      expect(result.scheduler).toBeNull();
      expect(
        ((await getUploadedConfig(uploadSpy)) as UserConfig).scheduler,
      ).toEqual({ retries: 2 });
    });

    it('removes the budget key on null and does not create an object that is missing', async () => {
      const uploadSpy = arrange(v7Config({ chat: { budget: 'ORG/personal' } }));

      const result = await service.updateBudgets(
        { chat: null, scheduler: null },
        'token',
        'bucket',
      );

      expect(result).toEqual({ chat: null, scheduler: null });
      const uploaded = (await getUploadedConfig(uploadSpy)) as UserConfig;
      expect(uploaded.chat).not.toHaveProperty('budget');
      expect(uploaded).not.toHaveProperty('scheduler');
    });

    it('keeps an unknown top-level key', async () => {
      const uploadSpy = arrange({
        ...v7Config(),
        workflow: { mode: 'x' },
      });

      await service.updateBudgets({ chat: 'ORG/personal' }, 'token', 'bucket');

      expect(await getUploadedConfig(uploadSpy)).toMatchObject({
        workflow: { mode: 'x' },
      });
    });

    it('rejects with the mapped error when DIAL Core fails the write', async () => {
      arrange(v7Config());
      vi.mocked(handleDialSdkError).mockImplementation(() => {
        throw new Error('write failed');
      });
      makeUploadSpy(service, { error: { status: 503 }, status: 503 });

      await expect(
        service.updateBudgets({ chat: 'ORG/personal' }, 'token', 'bucket'),
      ).rejects.toThrow('write failed');
    });

    it('does not write when the read fails', async () => {
      vi.mocked(handleDialSdkError).mockImplementation(() => {
        throw new Error('DIAL Core 503');
      });
      makeDownloadSpy(service, [
        { path: '.client_data/.user-config.json', ok: false, status: 503 },
      ]);
      const uploadSpy = makeUploadSpy(service);

      await expect(
        service.updateBudgets({ chat: 'ORG/personal' }, 'token', 'bucket'),
      ).rejects.toThrow('DIAL Core 503');
      expect(uploadSpy).not.toHaveBeenCalled();
    });
  });
});
