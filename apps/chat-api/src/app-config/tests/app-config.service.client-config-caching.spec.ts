import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppConfigEvalContext } from '../app-config.types';
import { CONFIG_DEFINITIONS } from '../config-registry/config-registry.constants';
import {
  CLIENT_DEFINITIONS_COUNT,
  ctx,
  makeService,
} from './app-config-service.fixtures';

describe('AppConfigService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getClientConfig', () => {
    it('caches resolved config for the same user and roles', async () => {
      const { service, cacheManager, compositeProvider } = makeService(
        async () => undefined,
      );

      const first = await service.getClientConfig({
        appId: 'ai-dial-chat',
        userId: 'user-1',
        roles: ['viewer', 'admin'],
      });
      const second = await service.getClientConfig({
        appId: 'ai-dial-chat',
        userId: 'user-1',
        roles: ['admin', 'viewer'],
      });

      expect(second).toEqual(first);
      expect(cacheManager.set).toHaveBeenCalledWith(
        'app-config:client:ai-dial-chat:user:user-1:roles:admin,viewer',
        first,
        60_000,
      );
      expect(compositeProvider.resolve).toHaveBeenCalledTimes(
        CLIENT_DEFINITIONS_COUNT,
      );
    });

    it('does not share cached config across role sets', async () => {
      const { service, compositeProvider } = makeService(async () => undefined);

      await service.getClientConfig({
        appId: 'ai-dial-chat',
        userId: 'user-1',
        roles: ['admin'],
      });
      await service.getClientConfig({
        appId: 'ai-dial-chat',
        userId: 'user-1',
        roles: ['viewer'],
      });

      expect(compositeProvider.resolve).toHaveBeenCalledTimes(
        CLIENT_DEFINITIONS_COUNT * 2,
      );
    });

    it('serves a cache hit without re-resolving providers or emitting new enabledUiFeatures warnings', async () => {
      const { service, compositeProvider } = makeService(async (key: string) =>
        key === 'uiFeatures.enabledUiFeatures'
          ? ['likes', 'not-a-real-feature']
          : undefined,
      );
      const warnSpy = vi
        .spyOn(
          (service as never as { logger: { warn: () => void } }).logger,
          'warn',
        )
        .mockImplementation(() => undefined);

      const first = await service.getClientConfig(ctx);
      warnSpy.mockClear();
      const resolveCallsAfterFirst = (
        compositeProvider.resolve as never as {
          mock: { calls: unknown[] };
        }
      ).mock.calls.length;

      const second = await service.getClientConfig(ctx);

      expect(second).toEqual(first);
      expect(second.config.enabledUiFeatures).toEqual(['likes']);
      expect(compositeProvider.resolve).toHaveBeenCalledTimes(
        resolveCallsAfterFirst,
      );
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('serves a cache hit without re-resolving providers or emitting new announcement warnings', async () => {
      const { service, compositeProvider } = makeService(async (key: string) =>
        key === 'announcement.items'
          ? [{ title: 'Good' }, { title: '   ' }]
          : undefined,
      );
      const warnSpy = vi
        .spyOn(
          (service as never as { logger: { warn: () => void } }).logger,
          'warn',
        )
        .mockImplementation(() => undefined);

      const first = await service.getClientConfig(ctx);
      warnSpy.mockClear();
      const resolveCallsAfterFirst = (
        compositeProvider.resolve as never as {
          mock: { calls: unknown[] };
        }
      ).mock.calls.length;

      const second = await service.getClientConfig(ctx);

      expect(second).toEqual(first);
      expect(second.config.announcements).toHaveLength(1);
      expect(compositeProvider.resolve).toHaveBeenCalledTimes(
        resolveCallsAfterFirst,
      );
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it.each([
      ['mcpApps.sandboxUrl', 'mcpAppSandboxUrl'],
      ['mcpApps.userAgent', 'mcpAppUserAgent'],
      ['mcpApps.hostName', 'mcpAppHostName'],
    ] as const)(
      'surfaces a configured %s string and nulls a non-string value',
      async (key, field) => {
        const configured = makeService(async (k) =>
          k === key ? 'configured-value' : undefined,
        );
        expect(
          (await configured.service.getClientConfig(ctx)).config[field],
        ).toBe('configured-value');

        const wrongShape = makeService(async (k) =>
          k === key ? 42 : undefined,
        );
        expect(
          (await wrongShape.service.getClientConfig(ctx)).config[field],
        ).toBeNull();

        const unset = makeService(async () => undefined);
        expect(
          (await unset.service.getClientConfig(ctx)).config[field],
        ).toBeNull();
      },
    );

    it.each([
      ['light', 'light'],
      ['dark', 'dark'],
      ['blue', null],
      ['', null],
      [true, null],
      [undefined, null],
    ])('maps an mcpApps.theme value of %j to %j', async (value, expected) => {
      const { service } = makeService(async (key) =>
        key === 'mcpApps.theme' ? value : undefined,
      );
      expect((await service.getClientConfig(ctx)).config.mcpAppTheme).toBe(
        expected,
      );
    });

    it.each([
      ['  Start a <b>new</b> chat  ', 'Start a <b>new</b> chat'],
      ['   ', null],
      ['', null],
      [5, null],
      [undefined, null],
    ])(
      'maps a welcomeScreen.description value of %j to %j as plain text',
      async (value, expected) => {
        const { service } = makeService(async (key) =>
          key === 'welcomeScreen.description' ? value : undefined,
        );
        expect(
          (await service.getClientConfig(ctx)).config.welcomeScreenDescription,
        ).toBe(expected);
      },
    );

    it.each([
      ['asr.transcribeSizeLimitBytes', 'transcribeSizeLimitBytes', 0, 0],
      [
        'asr.transcribeSizeLimitBytes',
        'transcribeSizeLimitBytes',
        '5',
        5 * 1024 * 1024,
      ],
      ['attachments.maxFileSizeBytes', 'maxAttachmentFileSizeBytes', 0, 0],
      [
        'projects.contextFileMaxBytes',
        'projectContextFileMaxBytes',
        0,
        5_242_880,
      ],
      [
        'projects.contextTotalMaxBytes',
        'projectContextTotalMaxBytes',
        '5',
        66_060_288,
      ],
      [
        'projects.contextAllowedExtensions',
        'projectContextAllowedExtensions',
        [],
        ['csv', 'pdf', 'xlsx'],
      ],
      [
        'projects.contextAllowedExtensions',
        'projectContextAllowedExtensions',
        [42],
        ['csv', 'pdf', 'xlsx'],
      ],
      [
        'attachments.maxFileSizeBytes',
        'maxAttachmentFileSizeBytes',
        '5',
        536_870_912,
      ],
      ['ui.activeEventId', 'activeEventId', 42, null],
      ['asr.modelId', 'asrModelId', 42, null],
      ['deployments.defaultDeploymentId', 'defaultDeploymentId', 42, null],
      ['dialCore.externalUrl', 'dialCoreExternalUrl', 42, null],
      [
        'fileManager.availableTabs',
        'fileManagerTabs',
        'x',
        ['all', 'my_files', 'shared', 'organization'],
      ],
      [
        'fileManager.availableTabs',
        'fileManagerTabs',
        null,
        ['all', 'my_files', 'shared', 'organization'],
      ],
      [
        'fileManager.availableTabs',
        'fileManagerTabs',
        [1, null],
        ['all', 'my_files', 'shared', 'organization'],
      ],
      [
        'publish.publicationFilterSources',
        'publicationFilterSources',
        'x',
        ['title', 'role', 'dial_roles'],
      ],
      [
        'publish.publicationFilterSources',
        'publicationFilterSources',
        [1, null],
        [1, null],
      ],
      ['content.additionalLocales', 'additionalContentLocales', 'de', []],
      ['overlay.allowedOrigins', 'overlayAllowedOrigins', {}, []],
      ['documents.allowedConnectOrigins', 'allowedConnectOrigins', {}, []],
      ['markdown.allowedImageOrigins', 'markdownImageAllowedOrigins', {}, []],
      ['customVisualizers', 'customVisualizers', {}, []],
      ['overlay.enabled', 'overlayEnabled', 'true', false],
      ['overlay.enabled', 'overlayEnabled', 1, false],
      ['announcement.html', 'announcementHtml', '', ''],
      ['announcement.html', 'announcementHtml', 5, null],
      ['footer.html', 'footerHtmlMessage', 5, ''],
    ] as const)(
      'maps %s resolved as %j to the current %s policy',
      async (key, field, value, expected) => {
        const { service } = makeService(async (k) =>
          k === key ? value : undefined,
        );
        expect((await service.getClientConfig(ctx)).config[field]).toEqual(
          expected,
        );
      },
    );

    it('resolves app.version first, then every other client key once in registry order with the full context', async () => {
      const fullCtx: AppConfigEvalContext = {
        appId: 'ai-dial-chat',
        userId: 'user-1',
        roles: ['viewer'],
      };
      const { service, compositeProvider } = makeService(async () => undefined);

      await service.getClientConfig(fullCtx);

      const calls = (
        compositeProvider.resolve as never as {
          mock: { calls: [string, AppConfigEvalContext][] };
        }
      ).mock.calls;
      expect(calls.map(([key]) => key)).toEqual([
        'app.version',
        ...CONFIG_DEFINITIONS.filter(
          (def) => def.visibility === 'client' && def.key !== 'app.version',
        ).map((def) => def.key),
      ]);
      /* One context, captured once with its managed view, serves every key. */
      const [, firstContext] = calls[0];
      expect(firstContext).toEqual(expect.objectContaining(fullCtx));
      expect(firstContext.managed).toBeDefined();
      for (const [, callContext] of calls) {
        expect(callContext).toBe(firstContext);
      }
      const resolvedKeys = calls.map(([key]) => key);
      expect(resolvedKeys).not.toContain('utility.modelId');
      expect(resolvedKeys).not.toContain('features.llmConversationNaming');
      expect(resolvedKeys).not.toContain('features.responsesApiEnabled');
      expect(resolvedKeys).not.toContain('features.responsesBackgroundEnabled');
    });

    it('keeps the response, config, and features key order', async () => {
      const { service } = makeService(async () => undefined);
      const result = await service.getClientConfig(ctx);

      expect(Object.keys(result)).toEqual([
        'appId',
        'features',
        'config',
        'metadata',
      ]);
      expect(Object.keys(result.config)).toEqual([
        'aiTextRefinementAvailable',
        'iconGenerationAvailable',
        'appVersion',
        'activeEventId',
        'asrModelId',
        'transcribeSizeLimitBytes',
        'defaultDeploymentId',
        'dialCoreExternalUrl',
        'mcpAppSandboxUrl',
        'mcpAppTheme',
        'mcpAppUserAgent',
        'mcpAppHostName',
        'fileManagerTabs',
        'overlayEnabled',
        'overlayAllowedOrigins',
        'allowedConnectOrigins',
        'markdownImageAllowedOrigins',
        'announcementHtml',
        'announcementTitle',
        'announcementDescription',
        'announcements',
        'onboardingHints',
        'welcomeScreenDescription',
        'footerHtmlMessage',
        'enabledUiFeatures',
        'customVisualizers',
        'applicationVisualizers',
        'customVariables',
        'publicationFilterSources',
        'additionalContentLocales',
        'maxAttachmentFileSizeBytes',
        'usageLimitsWarningThresholdPercent',
        'spendingLimitsMode',
        'celebrationsEnabledByDefault',
        'celebrationDelivery',
        'projectContextFileMaxBytes',
        'projectContextTotalMaxBytes',
        'projectContextAllowedExtensions',
        'projectInstructionsMaxLength',
        'projectContextMaxFiles',
        'skillUploadMaxFiles',
        'skillFileUploadMaxBytes',
        'skillUploadMaxTotalBytes',
        'catalogCreationPermissions',
        'modelCatalogAvailable',
      ]);
      expect(Object.keys(result.features)).toEqual([
        'footer',
        'asrEnabled',
        'liveChatInteraction',
        'toolsetLoginAll',
        'scheduledTasksEnabled',
        'scheduledTaskBudgetsEnabled',
        'projectsEnabled',
        'defaultDeploymentPinned',
        'visualizerSendMessages',
        'inlineHtmlWidgets',
        'usageLimitsControl',
        'orgUnitsEnabled',
        'orgUnitEditPublishedEnabled',
      ]);
    });

    it('keeps values resolved for one role set out of another caller response', async () => {
      const { service } = makeService(async (key, context) => {
        const isAdmin = context?.roles?.includes('admin') ?? false;
        if (key === 'fileManager.availableTabs') {
          return isAdmin ? ['my_files'] : undefined;
        }
        if (key === 'overlay.allowedOrigins') {
          return isAdmin ? ['https://admin.example.com'] : undefined;
        }
        return undefined;
      });

      const [admin, viewer] = await Promise.all([
        service.getClientConfig({ appId: 'ai-dial-chat', roles: ['admin'] }),
        service.getClientConfig({ appId: 'ai-dial-chat', roles: ['viewer'] }),
      ]);

      expect(admin.config.fileManagerTabs).toEqual(['my_files']);
      expect(admin.config.overlayAllowedOrigins).toEqual([
        'https://admin.example.com',
      ]);
      expect(viewer.config.fileManagerTabs).toEqual([
        'all',
        'my_files',
        'shared',
        'organization',
      ]);
      expect(viewer.config.overlayAllowedOrigins).toEqual([]);
      expect(viewer.config).not.toBe(admin.config);
    });

    it('serves a cache hit with the original metadata and no provider calls', async () => {
      const { service, compositeProvider } = makeService(async () => undefined);

      const first = await service.getClientConfig(ctx);
      const callsAfterFirst = (
        compositeProvider.resolve as never as {
          mock: { calls: unknown[] };
        }
      ).mock.calls.length;
      const second = await service.getClientConfig(ctx);

      expect(second.metadata?.resolvedAt).toBe(first.metadata?.resolvedAt);
      expect(compositeProvider.resolve).toHaveBeenCalledTimes(callsAfterFirst);
    });
  });
});
