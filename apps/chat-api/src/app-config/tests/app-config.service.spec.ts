import { BadRequestException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PACKAGE_VERSION } from '../../common/utils/app-version';
import {
  CATALOG_CREATION_TYPES,
  CatalogCreationType,
  type CatalogCreationRolesConfig,
} from '../../config/catalog-creation.types';
import { AppConfigService } from '../app-config.service';
import type { AppConfigEvalContext } from '../app-config.types';
import type { CompositeConfigProvider } from '../config-registry/composite-config.provider';
import { CONFIG_DEFINITIONS } from '../config-registry/config-registry.constants';
import { AnnouncementSeverity } from '../dto/announcement-severity.enum';
import { FeatureKey } from '../feature-flags/feature-key.enum';
import { isManagedKey } from '../managed-config/key-management';
import { ManagedConfigState } from '../managed-runtime/managed-runtime.types';
import {
  buildResolutionStack,
  type RawEnvironment,
} from './config-registry/env-resolution.fixtures';
import { createInertManagedRuntime } from './managed-runtime/managed-runtime.fixtures';

const ctx: AppConfigEvalContext = { appId: 'ai-dial-chat' };

// getClientConfig resolves exactly one definition per client-visible config key.
const CLIENT_DEFINITIONS_COUNT = CONFIG_DEFINITIONS.filter(
  (def) => def.visibility === 'client',
).length;

function makeService(
  resolveImpl: (
    key: string,
    context?: AppConfigEvalContext,
  ) => Promise<unknown | undefined>,
  model?: string,
  catalogCreationRoles?: CatalogCreationRolesConfig,
  servedAppIds?: string[],
  modelCatalogApiKey?: string,
) {
  const compositeProvider = {
    resolve: vi.fn(resolveImpl),
  } as unknown as CompositeConfigProvider;
  const cacheStore = new Map<string, unknown>();
  const cacheManager = {
    get: vi.fn(async (key: string) => cacheStore.get(key)),
    set: vi.fn(async (key: string, value: unknown) => {
      cacheStore.set(key, value);
    }),
  };
  return {
    service: new AppConfigService(
      compositeProvider,
      cacheManager as never,
      new ConfigService({
        UTILITY_MODEL: model,
        CATALOG_CREATION_ROLES: catalogCreationRoles,
        CLIENT_CONFIG_APP_IDS: servedAppIds,
        MODEL_CATALOG_API_KEY: modelCatalogApiKey,
      }),
      createInertManagedRuntime(),
    ),
    cacheManager,
    compositeProvider,
  };
}

describe('AppConfigService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getClientConfig', () => {
    it.each(['halloween', 'new-year', 'product-launch-2027', null, undefined])(
      'returns the resolved event selection %s without a legacy feature flag',
      async (eventId) => {
        const { service } = makeService(async (key) =>
          key === 'ui.activeEventId' ? eventId : undefined,
        );
        const result = await service.getClientConfig(ctx);
        expect(result.config.activeEventId).toBe(eventId ?? null);
        expect(result.features).not.toHaveProperty('halloweenEnabled');
      },
    );

    it('exposes the configured external connection origins', async () => {
      const origins = [
        'https://documents.example.com',
        'https://*.example.org',
      ];
      const { service } = makeService(async (key) =>
        key === 'documents.allowedConnectOrigins' ? origins : undefined,
      );
      expect(
        (await service.getClientConfig(ctx)).config.allowedConnectOrigins,
      ).toEqual(origins);
    });

    it('exposes the configured project context limits together', async () => {
      const { service } = buildResolutionStack({
        PROJECT_CONTEXT_MAX_FILES: '500',
        PROJECT_CONTEXT_FILE_MAX_BYTES: '10485760',
        PROJECT_CONTEXT_TOTAL_MAX_BYTES: '104857600',
        PROJECT_ARCHIVE_READ_MAX_BYTES: '134217728',
      });
      expect((await service.getClientConfig(ctx)).config).toMatchObject({
        projectContextMaxFiles: 500,
        projectContextFileMaxBytes: 10_485_760,
        projectContextTotalMaxBytes: 104_857_600,
      });
    });

    it('exposes the validated skill upload limits', async () => {
      const { service } = buildResolutionStack({
        SKILL_UPLOAD_MAX_FILES: '500',
        SKILL_FILE_UPLOAD_MAX_BYTES: '10485760',
        SKILL_UPLOAD_MAX_TOTAL_BYTES: '104857600',
      });
      expect((await service.getClientConfig(ctx)).config).toMatchObject({
        skillUploadMaxFiles: 500,
        skillFileUploadMaxBytes: 10_485_760,
        skillUploadMaxTotalBytes: 104_857_600,
      });
    });

    describe('aiTextRefinementAvailable', () => {
      /* ConfigService resolves process.env before its constructor config, so
       * a shell (or local env file) carrying UTILITY_MODEL — set to run the
       * dev chat-api — leaks in and flips the false cases. Each case stubs
       * the env to its value so the test is hermetic. */
      afterEach(() => {
        vi.unstubAllEnvs();
      });

      it.each([undefined, '', '  ', 'refinement-model', ' refinement-model '])(
        'exposes only refinement availability for model %s',
        async (model) => {
          vi.stubEnv('UTILITY_MODEL', model ?? '');
          const { service } = makeService(async () => undefined, model);
          const result = await service.getClientConfig(ctx);
          expect(result.config.aiTextRefinementAvailable).toBe(
            Boolean(model?.trim()),
          );
          expect(JSON.stringify(result)).not.toContain('refinement-model');
        },
      );
    });

    describe('themesBaseUrl', () => {
      /* ConfigService resolves process.env first, so stub the keys to each
       * case's value to keep the test hermetic. */
      afterEach(() => {
        vi.unstubAllEnvs();
      });

      it.each([
        ['https://themes.example.com', 'https://themes.example.com'],
        ['https://themes.example.com/', 'https://themes.example.com'],
        [
          ' https://themes.example.com/dial// ',
          'https://themes.example.com/dial',
        ],
      ])('exposes THEMES_PUBLIC_URL %j as %j', async (configured, expected) => {
        vi.stubEnv('THEMES_CONFIG_URL', 'http://dial-themes');
        vi.stubEnv('THEMES_PUBLIC_URL', configured);
        const { service } = makeService(async () => undefined);
        const result = await service.getClientConfig(ctx);
        expect(result.config.themesBaseUrl).toBe(expected);
      });

      it.each(['', '   '])(
        'omits the field when THEMES_PUBLIC_URL is %j',
        async (configured) => {
          vi.stubEnv('THEMES_PUBLIC_URL', configured);
          const { service } = makeService(async () => undefined);
          const result = await service.getClientConfig(ctx);
          expect(result.config).not.toHaveProperty('themesBaseUrl');
        },
      );

      it('never exposes THEMES_CONFIG_URL, which is often an in-cluster address', async () => {
        vi.stubEnv('THEMES_CONFIG_URL', 'http://dial-themes');
        vi.stubEnv('THEMES_PUBLIC_URL', '');
        const { service } = makeService(async () => undefined);
        const result = await service.getClientConfig(ctx);
        expect(result.config).not.toHaveProperty('themesBaseUrl');
        expect(JSON.stringify(result)).not.toContain('dial-themes');
      });
    });

    describe('modelCatalogAvailable', () => {
      /* ConfigService resolves process.env first, so stub the key to each
       * case's value to keep the test hermetic. */
      afterEach(() => {
        vi.unstubAllEnvs();
      });

      const withCatalogKey = (key: string | undefined) => {
        vi.stubEnv('MODEL_CATALOG_API_KEY', key ?? '');
        return makeService(
          async () => undefined,
          undefined,
          undefined,
          undefined,
          key,
        );
      };

      it('is true when MODEL_CATALOG_API_KEY is set', async () => {
        const { service } = withCatalogKey('catalog-secret-key');
        const result = await service.getClientConfig(ctx);
        expect(result.config.modelCatalogAvailable).toBe(true);
      });

      it.each([undefined, '', '   '])(
        'is false when MODEL_CATALOG_API_KEY is %j',
        async (key) => {
          const { service } = withCatalogKey(key);
          const result = await service.getClientConfig(ctx);
          expect(result.config.modelCatalogAvailable).toBe(false);
        },
      );

      it('is false when only DIAL_API_KEY is set', async () => {
        vi.stubEnv('DIAL_API_KEY', 'naming-key');
        const { service } = withCatalogKey(undefined);
        const result = await service.getClientConfig(ctx);
        expect(result.config.modelCatalogAvailable).toBe(false);
      });

      it('never carries the key in the response', async () => {
        const { service } = withCatalogKey(' catalog-secret-key ');
        const result = await service.getClientConfig(ctx);
        expect(JSON.stringify(result)).not.toContain('catalog-secret-key');
      });
    });

    it('keeps client-owned variables in their own namespace without overriding built-in config', async () => {
      const custom = {
        defaultDeploymentId: 'custom-only',
        asrEnabled: true,
        nested: { values: [null, false, 3] },
      };
      const { service } = makeService(async (key) =>
        key === 'customVariables' ? custom : undefined,
      );
      const result = await service.getClientConfig(ctx);
      expect(result.config.customVariables).toEqual(custom);
      expect(result.config.defaultDeploymentId).toBeNull();
      expect(result.features['asrEnabled']).toBe(false);
    });
    it.each([undefined, null, [], 'invalid', 4])(
      'returns empty custom variables for missing or invalid provider value %j',
      async (value) => {
        const { service } = makeService(async (key) =>
          key === 'customVariables' ? value : undefined,
        );
        expect(
          (await service.getClientConfig(ctx)).config.customVariables,
        ).toEqual({});
      },
    );
    it('filters server-only keys and only returns client-visible config', async () => {
      const { service } = makeService(async () => undefined);
      const result = await service.getClientConfig(ctx);

      // No server-only keys should appear in features or config
      expect(result).not.toHaveProperty('userId');
      expect(result).not.toHaveProperty('roles');
      expect(result).not.toHaveProperty('environment');
      expect(result.appId).toBe('ai-dial-chat');
      expect(typeof result.features).toBe('object');
      expect(typeof result.config).toBe('object');
    });

    it('returns safe defaults when all providers return undefined', async () => {
      const { service } = makeService(async () => undefined);
      const result = await service.getClientConfig(ctx);

      expect(result.features['asrEnabled']).toBe(false);
      expect(result.config.appVersion).toBe(PACKAGE_VERSION);
      expect(result.config.asrModelId).toBeNull();
      expect(result.config.transcribeSizeLimitBytes).toBe(5 * 1024 * 1024);
      expect(result.config.defaultDeploymentId).toBeNull();
      expect(result.config.dialCoreExternalUrl).toBeNull();
      expect(result.config.fileManagerTabs).toEqual([
        'all',
        'my_files',
        'shared',
        'organization',
      ]);
      expect(result.config.overlayEnabled).toBe(false);
      expect(result.config.overlayAllowedOrigins).toEqual([]);
      expect(result.config.allowedConnectOrigins).toEqual([]);
      expect(result.config.enabledUiFeatures).toBeNull();
      expect(result.config.announcementHtml).toBeNull();
      expect(result.config.footerHtmlMessage).toBe('');
      expect(result.config.customVisualizers).toEqual([]);
      expect(result.config.applicationVisualizers).toEqual({});
      expect(result.config.publicationFilterSources).toEqual([
        'title',
        'role',
        'dial_roles',
      ]);
      expect(result.config.maxAttachmentFileSizeBytes).toBe(536_870_912);
      expect(result.config.usageLimitsWarningThresholdPercent).toBe(75);
      expect(result.config.projectContextFileMaxBytes).toBe(1_048_576);
      expect(result.config.projectContextTotalMaxBytes).toBe(10_485_760);
      expect(result.config.projectContextAllowedExtensions).toEqual([
        'csv',
        'pdf',
        'xlsx',
      ]);
    });

    it('returns the bundled celebration delivery policy by default', async () => {
      const { service } = makeService(async () => undefined);
      const result = await service.getClientConfig(ctx);

      expect(result.config.celebrationDelivery).toEqual({
        mode: 'bundled',
        revision: '0',
        externalScenes: [],
        externalEvents: [],
      });
    });

    it('surfaces an operator-configured celebration delivery policy', async () => {
      const values: Record<string, unknown> = {
        'ui.celebrationDelivery.mode': 'prefer-external',
        'ui.celebrationDelivery.revision': '2026-11-15.1',
        'ui.celebrationDelivery.externalScenes': ['new-year/snowman-delivery'],
        'ui.celebrationDelivery.externalEvents': ['company-anniversary'],
      };
      const { service } = makeService(async (key: string) => values[key]);
      const result = await service.getClientConfig(ctx);

      expect(result.config.celebrationDelivery).toEqual({
        mode: 'prefer-external',
        revision: '2026-11-15.1',
        externalScenes: [{ eventId: 'new-year', sceneId: 'snowman-delivery' }],
        externalEvents: ['company-anniversary'],
      });
    });

    it('does not share the default celebration lists between responses', async () => {
      const { service } = makeService(async () => undefined);
      const first = await service.getClientConfig({ ...ctx, roles: ['a'] });
      first.config.celebrationDelivery.externalEvents.push('leaked');
      const second = await service.getClientConfig({ ...ctx, roles: ['b'] });

      expect(second.config.celebrationDelivery.externalEvents).toEqual([]);
    });

    it('surfaces operator-configured project context limits', async () => {
      const values: Record<string, unknown> = {
        'projects.contextFileMaxBytes': 2_097_152,
        'projects.contextTotalMaxBytes': 4_194_304,
        'projects.contextAllowedExtensions': ['csv', 'md'],
      };
      const { service } = makeService(async (key: string) => values[key]);
      const result = await service.getClientConfig(ctx);

      expect(result.config.projectContextFileMaxBytes).toBe(2_097_152);
      expect(result.config.projectContextTotalMaxBytes).toBe(4_194_304);
      expect(result.config.projectContextAllowedExtensions).toEqual([
        'csv',
        'md',
      ]);
    });

    it('surfaces an operator-configured maxAttachmentFileSizeBytes value', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'attachments.maxFileSizeBytes' ? 104_857_600 : undefined,
      );
      const result = await service.getClientConfig(ctx);

      expect(result.config.maxAttachmentFileSizeBytes).toBe(104_857_600);
    });

    it('surfaces an operator-configured usageLimitsWarningThresholdPercent value', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'usageLimits.warningThresholdPercent' ? 90 : undefined,
      );
      const result = await service.getClientConfig(ctx);

      expect(result.config.usageLimitsWarningThresholdPercent).toBe(90);
    });

    it('surfaces an operator-configured publicationFilterSources list verbatim', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'publish.publicationFilterSources'
          ? ['roles', 'department']
          : undefined,
      );
      const result = await service.getClientConfig(ctx);

      expect(result.config.publicationFilterSources).toEqual([
        'roles',
        'department',
      ]);
    });

    it('surfaces configured additionalContentLocales and defaults them to []', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'content.additionalLocales' ? ['de', 'fr-FR'] : undefined,
      );
      const result = await service.getClientConfig(ctx);

      expect(result.config.additionalContentLocales).toEqual(['de', 'fr-FR']);

      const { service: unset } = makeService(async () => undefined);
      expect(
        (await unset.getClientConfig(ctx)).config.additionalContentLocales,
      ).toEqual([]);
    });

    it('surfaces the resolved customVisualizers registry verbatim', async () => {
      const entry = {
        contentType: 'application/x-my-viz',
        url: 'https://viz.example.com',
        title: 'my-viz',
      };
      const { service } = makeService(async (key: string) =>
        key === 'customVisualizers' ? [entry] : undefined,
      );
      const result = await service.getClientConfig(ctx);

      expect(result.config.customVisualizers).toEqual([entry]);
    });

    it('surfaces the resolved applicationVisualizers registry verbatim', async () => {
      const registry = {
        'app-1': {
          title: 'my-viz',
          url: 'https://viz.example.com',
          passAuthInfo: true,
        },
      };
      const { service } = makeService(async (key: string) =>
        key === 'applicationVisualizers' ? registry : undefined,
      );
      const result = await service.getClientConfig(ctx);

      expect(result.config.applicationVisualizers).toEqual(registry);
    });

    it('falls back to an empty applicationVisualizers registry when the resolved value is an array', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'applicationVisualizers' ? [] : undefined,
      );
      const result = await service.getClientConfig(ctx);

      expect(result.config.applicationVisualizers).toEqual({});
    });

    it('emits features.visualizerSendMessages from the resolved flag', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'features.visualizerSendMessages' ? true : undefined,
      );
      const result = await service.getClientConfig(ctx);

      expect(result.features['visualizerSendMessages']).toBe(true);
    });

    it('returns resolved values when providers succeed', async () => {
      const { service } = makeService(async (key: string) => {
        if (key === 'asr.modelId') return 'whisper-1';
        if (key === 'features.asrEnabled') return true;
        if (key === 'asr.transcribeSizeLimitBytes') return 10_485_760;
        if (key === 'deployments.defaultDeploymentId') return 'gpt-4o';
        if (key === 'dialCore.externalUrl') return 'https://dial.example.com';
        if (key === 'fileManager.availableTabs') return ['my_files'];
        if (key === 'overlay.enabled') return true;
        if (key === 'overlay.allowedOrigins')
          return ['https://partner.example.com'];
        if (key === 'uiFeatures.enabledUiFeatures') return ['likes'];
        if (key === 'announcement.html') return 'Welcome to <b>DIAL</b>!';
        return undefined;
      });
      const result = await service.getClientConfig(ctx);

      expect(result.features['asrEnabled']).toBe(true);
      expect(result.config.asrModelId).toBe('whisper-1');
      expect(result.config.transcribeSizeLimitBytes).toBe(10_485_760);
      expect(result.config.defaultDeploymentId).toBe('gpt-4o');
      expect(result.config.dialCoreExternalUrl).toBe(
        'https://dial.example.com',
      );
      expect(result.config.fileManagerTabs).toEqual(['my_files']);
      expect(result.config.overlayEnabled).toBe(true);
      expect(result.config.overlayAllowedOrigins).toEqual([
        'https://partner.example.com',
      ]);
      expect(result.config.enabledUiFeatures).toEqual(['likes']);
    });

    it('filters unrecognized enabledUiFeatures entries, keeps known ones, and logs a warning', async () => {
      const { service } = makeService(async (key: string) => {
        if (key === 'uiFeatures.enabledUiFeatures')
          return ['likes', 'not-a-real-feature'];
        return undefined;
      });
      const warnSpy = vi
        .spyOn(
          (service as never as { logger: { warn: () => void } }).logger,
          'warn',
        )
        .mockImplementation(() => undefined);

      const result = await service.getClientConfig(ctx);

      expect(result.config.enabledUiFeatures).toEqual(['likes']);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('not-a-real-feature'),
      );
    });

    it('resolves a deprecated enabledUiFeatures alias to its replacement and logs a warning', async () => {
      const { service } = makeService(async (key: string) => {
        if (key === 'uiFeatures.enabledUiFeatures')
          return ['likes', 'custom-applications'];
        return undefined;
      });
      const warnSpy = vi
        .spyOn(
          (service as never as { logger: { warn: () => void } }).logger,
          'warn',
        )
        .mockImplementation(() => undefined);

      const result = await service.getClientConfig(ctx);

      expect(result.config.enabledUiFeatures).toEqual(['likes', 'schema-apps']);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('custom-applications'),
      );
    });

    it('does not duplicate a feature supplied both under its deprecated alias and its current name', async () => {
      const { service } = makeService(async (key: string) => {
        if (key === 'uiFeatures.enabledUiFeatures')
          return ['schema-apps', 'custom-applications'];
        return undefined;
      });

      const result = await service.getClientConfig(ctx);

      expect(result.config.enabledUiFeatures).toEqual(['schema-apps']);
    });

    it('falls back to null (use defaults) when every enabledUiFeatures entry is unrecognized', async () => {
      const { service } = makeService(async (key: string) => {
        if (key === 'uiFeatures.enabledUiFeatures') return ['totally-invalid'];
        return undefined;
      });

      const result = await service.getClientConfig(ctx);

      expect(result.config.enabledUiFeatures).toBeNull();
    });

    it.each([
      ['a non-array value', 'not-an-array'],
      ['an empty array', []],
    ])(
      'falls back to null with no warning when enabledUiFeatures resolves to %s',
      async (_label, value) => {
        const { service } = makeService(async (key: string) =>
          key === 'uiFeatures.enabledUiFeatures' ? value : undefined,
        );
        const warnSpy = vi
          .spyOn(
            (service as never as { logger: { warn: () => void } }).logger,
            'warn',
          )
          .mockImplementation(() => undefined);

        const result = await service.getClientConfig(ctx);

        expect(result.config.enabledUiFeatures).toBeNull();
        expect(warnSpy).not.toHaveBeenCalled();
      },
    );

    it('preserves the input order of multiple recognized enabledUiFeatures entries', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'uiFeatures.enabledUiFeatures'
          ? ['likes', 'header', 'prompts']
          : undefined,
      );

      const result = await service.getClientConfig(ctx);

      expect(result.config.enabledUiFeatures).toEqual([
        'likes',
        'header',
        'prompts',
      ]);
    });

    it('coerces a non-string enabledUiFeatures entry with String() before reporting it', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'uiFeatures.enabledUiFeatures' ? [42] : undefined,
      );
      const warnSpy = vi
        .spyOn(
          (service as never as { logger: { warn: () => void } }).logger,
          'warn',
        )
        .mockImplementation(() => undefined);

      const result = await service.getClientConfig(ctx);

      expect(result.config.enabledUiFeatures).toBeNull();
      expect(warnSpy).toHaveBeenNthCalledWith(
        1,
        'Ignoring unrecognized ENABLED_UI_FEATURES entry: "42"',
      );
    });

    it('logs the unrecognized-entry warning once per repeated occurrence, in order', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'uiFeatures.enabledUiFeatures'
          ? ['bogus', 'likes', 'bogus']
          : undefined,
      );
      const warnSpy = vi
        .spyOn(
          (service as never as { logger: { warn: () => void } }).logger,
          'warn',
        )
        .mockImplementation(() => undefined);

      const result = await service.getClientConfig(ctx);

      expect(result.config.enabledUiFeatures).toEqual(['likes']);
      expect(warnSpy).toHaveBeenCalledTimes(2);
      expect(warnSpy).toHaveBeenNthCalledWith(
        1,
        'Ignoring unrecognized ENABLED_UI_FEATURES entry: "bogus"',
      );
      expect(warnSpy).toHaveBeenNthCalledWith(
        2,
        'Ignoring unrecognized ENABLED_UI_FEATURES entry: "bogus"',
      );
    });

    it('logs the deprecated-alias warning once per repeated occurrence, in order', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'uiFeatures.enabledUiFeatures'
          ? ['custom-applications', 'custom-applications']
          : undefined,
      );
      const warnSpy = vi
        .spyOn(
          (service as never as { logger: { warn: () => void } }).logger,
          'warn',
        )
        .mockImplementation(() => undefined);

      const result = await service.getClientConfig(ctx);

      expect(result.config.enabledUiFeatures).toEqual(['schema-apps']);
      expect(warnSpy).toHaveBeenCalledTimes(2);
      expect(warnSpy).toHaveBeenNthCalledWith(
        1,
        'ENABLED_UI_FEATURES entry "custom-applications" is deprecated; using "schema-apps" instead',
      );
      expect(warnSpy).toHaveBeenNthCalledWith(
        2,
        'ENABLED_UI_FEATURES entry "custom-applications" is deprecated; using "schema-apps" instead',
      );
    });

    it('returns null defaultDeploymentId when DEFAULT_DEPLOYMENT is not set', async () => {
      const { service } = makeService(async () => undefined);
      const result = await service.getClientConfig(ctx);
      expect(result.config.defaultDeploymentId).toBeNull();
    });

    it('returns null dialCoreExternalUrl when DIAL_CORE_EXTERNAL_URL is not set', async () => {
      const { service } = makeService(async () => undefined);
      const result = await service.getClientConfig(ctx);
      expect(result.config.dialCoreExternalUrl).toBeNull();
    });

    it('returns null announcementHtml when ANNOUNCEMENT_HTML_MESSAGE is not set', async () => {
      const { service } = makeService(async () => undefined);
      const result = await service.getClientConfig(ctx);
      expect(result.config.announcementHtml).toBeNull();
    });

    it('returns the configured announcementHtml when ANNOUNCEMENT_HTML_MESSAGE is set', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.html' ? 'Welcome to <b>DIAL</b>!' : undefined,
      );
      const result = await service.getClientConfig(ctx);
      expect(result.config.announcementHtml).toBe('Welcome to <b>DIAL</b>!');
    });

    it('returns null announcement title and description when neither variable is set', async () => {
      const { service } = makeService(async () => undefined);
      const result = await service.getClientConfig(ctx);
      expect(result.config.announcementTitle).toBeNull();
      expect(result.config.announcementDescription).toBeNull();
    });

    it('returns the configured announcement title and description', async () => {
      const { service } = makeService(async (key: string) => {
        if (key === 'announcement.title') return '🎉 Welcome to DIAL! 🎉';
        if (key === 'announcement.description')
          return 'Explore our AI offerings with your data.';
        return undefined;
      });
      const result = await service.getClientConfig(ctx);
      expect(result.config.announcementTitle).toBe('🎉 Welcome to DIAL! 🎉');
      expect(result.config.announcementDescription).toBe(
        'Explore our AI offerings with your data.',
      );
    });

    it('treats blank and whitespace-only announcement values as unset', async () => {
      const { service } = makeService(async (key: string) => {
        if (key === 'announcement.title') return '   ';
        if (key === 'announcement.description') return '';
        return undefined;
      });
      const result = await service.getClientConfig(ctx);
      expect(result.config.announcementTitle).toBeNull();
      expect(result.config.announcementDescription).toBeNull();
    });

    it('does not treat the announcement title as markup', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.title' ? 'Release <b>3.0</b>' : undefined,
      );
      const result = await service.getClientConfig(ctx);
      expect(result.config.announcementTitle).toBe('Release <b>3.0</b>');
    });

    it('preserves safe markup in the announcement description', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.description'
          ? 'Explore our <strong>AI offerings</strong>.'
          : undefined,
      );
      const result = await service.getClientConfig(ctx);
      expect(result.config.announcementDescription).toBe(
        'Explore our <strong>AI offerings</strong>.',
      );
    });

    it('strips scripts, images, and inline handlers from the announcement description', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.description'
          ? 'Hi<script>alert(1)</script><img src=x onerror="alert(1)">'
          : undefined,
      );
      const result = await service.getClientConfig(ctx);
      const description = result.config.announcementDescription ?? '';
      expect(description).not.toContain('<script');
      expect(description).not.toContain('<img');
      expect(description).not.toContain('onerror');
      expect(description).toContain('Hi');
    });

    it('neutralizes javascript: URLs in the announcement description', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.description'
          ? '<a href="javascript:alert(1)">x</a>'
          : undefined,
      );
      const result = await service.getClientConfig(ctx);
      expect(result.config.announcementDescription).not.toContain(
        'javascript:',
      );
    });

    it('forces external announcement description links to open safely', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.description'
          ? '<a href="https://dialx.ai">docs</a>'
          : undefined,
      );
      const result = await service.getClientConfig(ctx);
      const description = result.config.announcementDescription ?? '';
      expect(description).toContain('target="_blank"');
      expect(description).toContain('rel="noopener noreferrer"');
    });

    it('returns null when the announcement description sanitizes away entirely', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.description'
          ? '<script>alert(1)</script>'
          : undefined,
      );
      const result = await service.getClientConfig(ctx);
      expect(result.config.announcementDescription).toBeNull();
    });

    it('resolves the announcement fields independently of one another', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.title' ? 'Title only' : undefined,
      );
      const result = await service.getClientConfig(ctx);
      expect(result.config.announcementTitle).toBe('Title only');
      expect(result.config.announcementDescription).toBeNull();
      expect(result.config.announcementHtml).toBeNull();
    });

    it('keeps the legacy announcement message alongside the new fields', async () => {
      const { service } = makeService(async (key: string) => {
        if (key === 'announcement.html') return 'Legacy message';
        if (key === 'announcement.title') return 'New title';
        return undefined;
      });
      const result = await service.getClientConfig(ctx);
      expect(result.config.announcementHtml).toBe('Legacy message');
      expect(result.config.announcementTitle).toBe('New title');
    });

    it('returns an empty announcements list when ANNOUNCEMENTS is not set', async () => {
      const { service } = makeService(async () => undefined);
      const result = await service.getClientConfig(ctx);
      expect(result.config.announcements).toEqual([]);
    });

    it('returns a complete announcement entry', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items'
          ? [
              {
                title: 'We have upgraded to DIAL 1.43',
                description: "Check what's <strong>new</strong>:",
                link: { label: 'Changelog', href: 'https://dialx.ai' },
              },
            ]
          : undefined,
      );
      const result = await service.getClientConfig(ctx);

      expect(result.config.announcements).toHaveLength(1);
      const [item] = result.config.announcements;
      expect(item.title).toBe('We have upgraded to DIAL 1.43');
      expect(item.description).toContain('<strong>new</strong>');
      expect(item.link).toEqual({
        label: 'Changelog',
        href: 'https://dialx.ai',
      });
    });

    it('returns each announcement with its resolved severity', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items'
          ? [
              { title: 'Upcoming maintenance', severity: 'warning' },
              { title: 'We have upgraded to DIAL 1.48' },
            ]
          : undefined,
      );
      const result = await service.getClientConfig(ctx);

      expect(result.config.announcements.map((item) => item.severity)).toEqual([
        AnnouncementSeverity.Warning,
        AnnouncementSeverity.Info,
      ]);
    });

    it('keeps an announcement that carries no link', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items'
          ? [{ title: 'Maintenance window on Friday' }]
          : undefined,
      );
      const result = await service.getClientConfig(ctx);

      expect(result.config.announcements).toHaveLength(1);
      expect(result.config.announcements[0].link).toBeNull();
      expect(result.config.announcements[0].description).toBeNull();
    });

    it.each([
      ['javascript:alert(1)'],
      ['data:text/html,x'],
      ['/settings'],
      ['not a url'],
    ])('drops an announcement whose link href is %s', async (href) => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items'
          ? [{ title: 'Bad link', link: { label: 'Go', href } }]
          : undefined,
      );
      const result = await service.getClientConfig(ctx);
      expect(result.config.announcements).toEqual([]);
    });

    it('drops an announcement whose link label is blank', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items'
          ? [
              {
                title: 'No label',
                link: { label: '  ', href: 'https://x.dev' },
              },
            ]
          : undefined,
      );
      const result = await service.getClientConfig(ctx);
      expect(result.config.announcements).toEqual([]);
    });

    it('drops an announcement with a blank or missing title', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items'
          ? [{ title: '   ' }, { description: 'orphan' }]
          : undefined,
      );
      const result = await service.getClientConfig(ctx);
      expect(result.config.announcements).toEqual([]);
    });

    it('keeps the valid announcements when one entry is rejected', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items'
          ? [
              { title: 'Good', link: { label: 'Go', href: 'https://x.dev' } },
              { title: 'Bad', link: { label: 'Go', href: 'javascript:x' } },
            ]
          : undefined,
      );
      const result = await service.getClientConfig(ctx);

      expect(result.config.announcements).toHaveLength(1);
      expect(result.config.announcements[0].title).toBe('Good');
    });

    it('preserves the configured order of announcements', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items'
          ? [{ title: 'First' }, { title: 'Second' }, { title: 'Third' }]
          : undefined,
      );
      const result = await service.getClientConfig(ctx);

      expect(result.config.announcements.map((item) => item.title)).toEqual([
        'First',
        'Second',
        'Third',
      ]);
    });

    it('sanitizes announcement descriptions', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items'
          ? [
              {
                title: 'Heads up',
                description: '<script>alert(1)</script>Hello',
              },
            ]
          : undefined,
      );
      const result = await service.getClientConfig(ctx);

      const description = result.config.announcements[0].description ?? '';
      expect(description).not.toContain('<script');
      expect(description).toContain('Hello');
    });

    it('nulls an announcement description that sanitizes away entirely', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items'
          ? [{ title: 'Heads up', description: '<script>alert(1)</script>' }]
          : undefined,
      );
      const result = await service.getClientConfig(ctx);
      expect(result.config.announcements[0].description).toBeNull();
    });

    it('does not treat an announcement title as markup', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items'
          ? [{ title: 'Release <b>3.0</b>' }]
          : undefined,
      );
      const result = await service.getClientConfig(ctx);
      expect(result.config.announcements[0].title).toBe('Release <b>3.0</b>');
    });

    it('degrades to an empty list when ANNOUNCEMENTS is not an array', async () => {
      const { service } = makeService(async (key: string) => {
        if (key === 'announcement.items') return { title: 'x' };
        if (key === 'announcement.title') return 'Banner still works';
        return undefined;
      });
      const result = await service.getClientConfig(ctx);

      expect(result.config.announcements).toEqual([]);
      expect(result.config.announcementTitle).toBe('Banner still works');
    });

    it('caps the announcements list and keeps the leading entries', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items'
          ? Array.from({ length: 15 }, (_, index) => ({
              title: `Announcement ${index}`,
            }))
          : undefined,
      );
      const result = await service.getClientConfig(ctx);

      expect(result.config.announcements).toHaveLength(10);
      expect(result.config.announcements[0].title).toBe('Announcement 0');
      expect(result.config.announcements[9].title).toBe('Announcement 9');
    });

    it('logs a single exact warning and returns an empty list when ANNOUNCEMENTS resolves to a non-array value', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items' ? { title: 'x' } : undefined,
      );
      const warnSpy = vi
        .spyOn(
          (service as never as { logger: { warn: () => void } }).logger,
          'warn',
        )
        .mockImplementation(() => undefined);

      const result = await service.getClientConfig(ctx);

      expect(result.config.announcements).toEqual([]);
      expect(warnSpy).toHaveBeenCalledOnce();
      expect(warnSpy).toHaveBeenCalledWith(
        'ANNOUNCEMENTS did not resolve to an array; ignoring it',
      );
    });

    it.each([
      ['null', null],
      ['undefined', undefined],
    ])(
      'returns an empty list with no warning when ANNOUNCEMENTS resolves to %s',
      async (_label, value) => {
        const { service } = makeService(async (key: string) =>
          key === 'announcement.items' ? value : undefined,
        );
        const warnSpy = vi
          .spyOn(
            (service as never as { logger: { warn: () => void } }).logger,
            'warn',
          )
          .mockImplementation(() => undefined);

        const result = await service.getClientConfig(ctx);

        expect(result.config.announcements).toEqual([]);
        expect(warnSpy).not.toHaveBeenCalled();
      },
    );

    it('logs the exact warning text for a non-object announcement entry', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items' ? ['not-an-object'] : undefined,
      );
      const warnSpy = vi
        .spyOn(
          (service as never as { logger: { warn: () => void } }).logger,
          'warn',
        )
        .mockImplementation(() => undefined);

      const result = await service.getClientConfig(ctx);

      expect(result.config.announcements).toEqual([]);
      expect(warnSpy).toHaveBeenCalledWith(
        'Ignoring announcement entry that is not an object',
      );
    });

    it('logs the exact warning text for a blank or missing title', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items' ? [{ title: '   ' }] : undefined,
      );
      const warnSpy = vi
        .spyOn(
          (service as never as { logger: { warn: () => void } }).logger,
          'warn',
        )
        .mockImplementation(() => undefined);

      const result = await service.getClientConfig(ctx);

      expect(result.config.announcements).toEqual([]);
      expect(warnSpy).toHaveBeenCalledWith(
        'Ignoring announcement entry with a blank or missing title',
      );
    });

    it('logs the exact warning text for a blank link label', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items'
          ? [
              {
                title: 'No label',
                link: { label: '  ', href: 'https://x.dev' },
              },
            ]
          : undefined,
      );
      const warnSpy = vi
        .spyOn(
          (service as never as { logger: { warn: () => void } }).logger,
          'warn',
        )
        .mockImplementation(() => undefined);

      const result = await service.getClientConfig(ctx);

      expect(result.config.announcements).toEqual([]);
      expect(warnSpy).toHaveBeenCalledWith(
        'Ignoring announcement "No label": link.label is blank or missing',
      );
    });

    it('logs the exact warning text for an invalid link href', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items'
          ? [{ title: 'Bad link', link: { label: 'Go', href: '/settings' } }]
          : undefined,
      );
      const warnSpy = vi
        .spyOn(
          (service as never as { logger: { warn: () => void } }).logger,
          'warn',
        )
        .mockImplementation(() => undefined);

      const result = await service.getClientConfig(ctx);

      expect(result.config.announcements).toEqual([]);
      expect(warnSpy).toHaveBeenCalledWith(
        'Ignoring announcement "Bad link": link.href is not an http(s) URL: /settings',
      );
    });

    it('preserves duplicate announcements rather than deduplicating them', async () => {
      const entry = {
        title: 'Same announcement',
        description: 'Same body',
        link: { label: 'Go', href: 'https://x.dev' },
      };
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items' ? [entry, { ...entry }] : undefined,
      );
      const result = await service.getClientConfig(ctx);

      expect(result.config.announcements).toHaveLength(2);
      expect(result.config.announcements[0]).toEqual(
        result.config.announcements[1],
      );
    });

    it('logs a rejection warning for an invalid entry positioned beyond the cap', async () => {
      const validEntries = Array.from({ length: 10 }, (_, index) => ({
        title: `Announcement ${index}`,
      }));
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items'
          ? [...validEntries, { title: '   ' }]
          : undefined,
      );
      const warnSpy = vi
        .spyOn(
          (service as never as { logger: { warn: () => void } }).logger,
          'warn',
        )
        .mockImplementation(() => undefined);

      const result = await service.getClientConfig(ctx);

      expect(result.config.announcements).toHaveLength(10);
      expect(warnSpy).toHaveBeenCalledWith(
        'Ignoring announcement entry with a blank or missing title',
      );
    });

    it('logs the cap-exceeded warning last, reporting the total number of valid entries', async () => {
      const validEntries = Array.from({ length: 12 }, (_, index) => ({
        title: `Announcement ${index}`,
      }));
      const { service } = makeService(async (key: string) =>
        key === 'announcement.items'
          ? [...validEntries, { title: '   ' }]
          : undefined,
      );
      const warnSpy = vi
        .spyOn(
          (service as never as { logger: { warn: () => void } }).logger,
          'warn',
        )
        .mockImplementation(() => undefined);

      const result = await service.getClientConfig(ctx);

      expect(result.config.announcements).toHaveLength(10);
      expect(warnSpy).toHaveBeenCalledTimes(2);
      expect(warnSpy).toHaveBeenNthCalledWith(
        1,
        'Ignoring announcement entry with a blank or missing title',
      );
      expect(warnSpy).toHaveBeenNthCalledWith(
        2,
        'ANNOUNCEMENTS carried 12 entries; keeping the first 10 and dropping the rest',
      );
    });

    it('returns empty string for footerHtmlMessage when FOOTER_HTML_MESSAGE is not set', async () => {
      const { service } = makeService(async () => undefined);
      const result = await service.getClientConfig(ctx);
      expect(result.config.footerHtmlMessage).toBe('');
    });

    it('sanitizes footerHtmlMessage and strips disallowed tags', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'footer.html'
          ? '<p>Hello <script>alert(1)</script><span>world</span></p>'
          : undefined,
      );
      const result = await service.getClientConfig(ctx);
      expect(result.config.footerHtmlMessage).not.toContain('<script>');
      expect(result.config.footerHtmlMessage).toContain('<span>world</span>');
    });

    it('strips onclick and other event-handler attributes from footerHtmlMessage', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'footer.html'
          ? '<span onclick="evil()">Click me</span>'
          : undefined,
      );
      const result = await service.getClientConfig(ctx);
      expect(result.config.footerHtmlMessage).not.toContain('onclick');
      expect(result.config.footerHtmlMessage).toContain('Click me');
    });

    it('injects target="_blank" and rel="noopener noreferrer" on anchor tags in footerHtmlMessage', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'footer.html'
          ? '<a href="https://example.com">Link</a>'
          : undefined,
      );
      const result = await service.getClientConfig(ctx);
      expect(result.config.footerHtmlMessage).toContain('target="_blank"');
      expect(result.config.footerHtmlMessage).toContain(
        'rel="noopener noreferrer"',
      );
    });

    it('strips data-dial-action attribute from anchors in footerHtmlMessage', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'footer.html'
          ? '<a href="#" data-dial-action="requestApiKey">Request</a>'
          : undefined,
      );
      const result = await service.getClientConfig(ctx);
      expect(result.config.footerHtmlMessage).not.toContain('data-dial-action');
    });

    it('substitutes %%VERSION%% token in footerHtmlMessage', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'footer.html' ? 'Version: %%VERSION%%' : undefined,
      );
      const result = await service.getClientConfig(ctx);
      expect(result.config.footerHtmlMessage).toBe(
        `Version: ${PACKAGE_VERSION}`,
      );
      expect(result.config.footerHtmlMessage).not.toContain('%%VERSION%%');
    });

    it('substitutes %%VERSION%% with the operator-configured version', async () => {
      const { service } = makeService(async (key: string) => {
        if (key === 'footer.html') return 'Version: %%VERSION%%';
        if (key === 'app.version') return '2026.08.10-a1b2c3d';
        return undefined;
      });
      const result = await service.getClientConfig(ctx);

      expect(result.config.footerHtmlMessage).toBe(
        'Version: 2026.08.10-a1b2c3d',
      );
      expect(result.config.appVersion).toBe('2026.08.10-a1b2c3d');
    });

    it('returns the operator-configured appVersion', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'app.version' ? '2026.08.10-a1b2c3d' : undefined,
      );
      const result = await service.getClientConfig(ctx);

      expect(result.config.appVersion).toBe('2026.08.10-a1b2c3d');
    });

    it('falls back to the package version when appVersion is unset', async () => {
      const { service } = makeService(async () => undefined);
      const result = await service.getClientConfig(ctx);

      expect(result.config.appVersion).toBe(PACKAGE_VERSION);
    });

    it('falls back to the package version when appVersion is blank', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'app.version' ? '   ' : undefined,
      );
      const result = await service.getClientConfig(ctx);

      expect(result.config.appVersion).toBe(PACKAGE_VERSION);
    });

    it('trims surrounding whitespace from appVersion', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'app.version' ? '  0.45.0  ' : undefined,
      );
      const result = await service.getClientConfig(ctx);

      expect(result.config.appVersion).toBe('0.45.0');
    });

    it('returns the same appVersion regardless of user roles', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'app.version' ? '0.45.0' : undefined,
      );

      const roleless = await service.getClientConfig({
        appId: 'ai-dial-chat',
        userId: 'user-1',
      });
      const admin = await service.getClientConfig({
        appId: 'ai-dial-chat',
        userId: 'user-2',
        roles: ['admin'],
      });

      expect(roleless.config.appVersion).toBe('0.45.0');
      expect(admin.config.appVersion).toBe('0.45.0');
    });

    it('never leaks the internal DIAL_CORE_URL value under any key', async () => {
      const { service } = makeService(async (key: string) => {
        if (key === 'dialCore.externalUrl') return undefined;
        return undefined;
      });
      const result = await service.getClientConfig(ctx);
      const serialized = JSON.stringify(result);

      expect(serialized).not.toContain('DIAL_CORE_URL');
    });

    it('includes metadata with resolvedAt and cacheTtlSeconds', async () => {
      const { service } = makeService(async () => undefined);
      const result = await service.getClientConfig(ctx);

      expect(result.metadata).toBeDefined();
      expect(typeof result.metadata?.resolvedAt).toBe('string');
      expect(result.metadata?.cacheTtlSeconds).toBe(60);
    });

    describe('served application identifiers', () => {
      const makeServing = (servedAppIds?: string[]) =>
        makeService(async () => undefined, undefined, undefined, servedAppIds);

      it.each([undefined, []])(
        'serves only ai-dial-chat when the list is %j',
        async (servedAppIds) => {
          const { service, cacheManager, compositeProvider } =
            makeServing(servedAppIds);

          await expect(
            service.getClientConfig({ appId: 'ai-dial-chat' }),
          ).resolves.toMatchObject({ appId: 'ai-dial-chat' });
          cacheManager.get.mockClear();
          vi.mocked(compositeProvider.resolve).mockClear();

          await expect(
            service.getClientConfig({ appId: 'launchpad' }),
          ).rejects.toThrow(new BadRequestException('Unknown appId'));
          expect(cacheManager.get).not.toHaveBeenCalled();
          expect(compositeProvider.resolve).not.toHaveBeenCalled();
        },
      );

      it('rejects an unlisted identifier before the cache lookup', async () => {
        const { service, cacheManager } = makeServing([
          'launchpad',
          'ai-dial-chat',
        ]);

        await expect(
          service.getClientConfig({ appId: 'models-garden' }),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(cacheManager.get).not.toHaveBeenCalled();
        expect(cacheManager.set).not.toHaveBeenCalled();
      });

      it('returns the same values to every served identifier, each echoing its own appId', async () => {
        const { service, cacheManager } = makeServing([
          'launchpad',
          'ai-dial-chat',
        ]);
        const context = { userId: 'user-1', roles: ['viewer'] };

        const launchpad = await service.getClientConfig({
          ...context,
          appId: 'launchpad',
        });
        const chat = await service.getClientConfig({
          ...context,
          appId: 'ai-dial-chat',
        });

        expect(launchpad.appId).toBe('launchpad');
        expect(chat.appId).toBe('ai-dial-chat');
        expect(launchpad.features).toEqual(chat.features);
        expect(launchpad.config).toEqual(chat.config);
        expect(cacheManager.set.mock.calls.map(([key]) => key)).toEqual([
          'app-config:client:launchpad:user:user-1:roles:viewer',
          'app-config:client:ai-dial-chat:user:user-1:roles:viewer',
        ]);
      });
    });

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
        1_048_576,
      ],
      [
        'projects.contextTotalMaxBytes',
        'projectContextTotalMaxBytes',
        '5',
        10_485_760,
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
        'projectsEnabled',
        'defaultDeploymentPinned',
        'visualizerSendMessages',
        'usageLimitsControl',
        'orgUnitsEnabled',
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

    describe('catalogCreationPermissions', () => {
      const POLICY: CatalogCreationRolesConfig = {
        types: { 'custom-app': ['developers'], skill: [' trainers '] },
        schemas: { 'schema-B': ['team-B'], 'schema-A': ['team-A', 'admins'] },
      };
      const WITHOUT_RESTRICTED = (...denied: CatalogCreationType[]) =>
        CATALOG_CREATION_TYPES.filter((type) => !denied.includes(type));

      it('allows every type with no restricted schemas when no policy is configured', async () => {
        const { service } = makeService(async () => undefined);

        expect(
          (await service.getClientConfig(ctx)).config
            .catalogCreationPermissions,
        ).toEqual({
          allowedTypes: [...CATALOG_CREATION_TYPES],
          restrictedSchemaIds: [],
        });
      });

      it('reports allowed types in fixed order and restricted schemas in policy order', async () => {
        const { service } = makeService(
          async () => undefined,
          undefined,
          POLICY,
        );

        const result = await service.getClientConfig({
          appId: 'ai-dial-chat',
          userId: 'user-1',
          roles: ['trainers'],
        });

        expect(result.config.catalogCreationPermissions).toEqual({
          allowedTypes: WITHOUT_RESTRICTED(CatalogCreationType.CustomApp),
          restrictedSchemaIds: ['schema-B', 'schema-A'],
        });
      });

      it('evaluates an anonymous caller with no roles', async () => {
        const { service } = makeService(
          async () => undefined,
          undefined,
          POLICY,
        );

        expect(
          (await service.getClientConfig(ctx)).config
            .catalogCreationPermissions,
        ).toEqual({
          allowedTypes: WITHOUT_RESTRICTED(
            CatalogCreationType.CustomApp,
            CatalogCreationType.Skill,
          ),
          restrictedSchemaIds: ['schema-B', 'schema-A'],
        });
      });

      it('normalizes the policy once at construction, not per request', async () => {
        const warnSpy = vi
          .spyOn(Logger.prototype, 'warn')
          .mockImplementation(() => undefined);
        const { service } = makeService(async () => undefined, undefined, {
          types: { prompt: ['  '] },
        });
        expect(warnSpy).toHaveBeenCalledOnce();
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining('CATALOG_CREATION_ROLES'),
        );

        await service.getClientConfig({ appId: 'ai-dial-chat', userId: 'a' });
        await service.getClientConfig({ appId: 'ai-dial-chat', userId: 'b' });

        expect(
          warnSpy.mock.calls.filter(([message]) =>
            String(message).includes('CATALOG_CREATION_ROLES'),
          ),
        ).toHaveLength(1);
        warnSpy.mockRestore();
      });

      it('keeps permissions evaluated for one user or role set out of another', async () => {
        const { service } = makeService(
          async () => undefined,
          undefined,
          POLICY,
        );

        const developer = await service.getClientConfig({
          appId: 'ai-dial-chat',
          userId: 'user-1',
          roles: ['developers', 'team-A'],
        });
        const sameUserOtherRoles = await service.getClientConfig({
          appId: 'ai-dial-chat',
          userId: 'user-1',
          roles: ['team-B'],
        });
        const otherUser = await service.getClientConfig({
          appId: 'ai-dial-chat',
          userId: 'user-2',
          roles: ['developers', 'team-A'],
        });

        expect(developer.config.catalogCreationPermissions).toEqual({
          allowedTypes: WITHOUT_RESTRICTED(CatalogCreationType.Skill),
          restrictedSchemaIds: ['schema-B'],
        });
        expect(sameUserOtherRoles.config.catalogCreationPermissions).toEqual({
          allowedTypes: WITHOUT_RESTRICTED(
            CatalogCreationType.CustomApp,
            CatalogCreationType.Skill,
          ),
          restrictedSchemaIds: ['schema-A'],
        });
        expect(otherUser.config.catalogCreationPermissions).toEqual(
          developer.config.catalogCreationPermissions,
        );
        expect(otherUser).not.toBe(developer);
      });

      it.each([
        ['the null default baseline', undefined, null],
        [
          'an explicit baseline',
          ['header', 'custom-apps'],
          ['header', 'custom-apps'],
        ],
      ])(
        'leaves enabledUiFeatures identical across roles for %s',
        async (_label, configured, expected) => {
          const { service } = makeService(
            async (key) =>
              key === 'uiFeatures.enabledUiFeatures' ? configured : undefined,
            undefined,
            POLICY,
          );

          const [allowed, denied] = await Promise.all([
            service.getClientConfig({
              appId: 'ai-dial-chat',
              userId: 'user-1',
              roles: ['developers'],
            }),
            service.getClientConfig({
              appId: 'ai-dial-chat',
              userId: 'user-2',
              roles: [],
            }),
          ]);

          expect(allowed.config.enabledUiFeatures).toEqual(expected);
          expect(denied.config.enabledUiFeatures).toEqual(expected);
          expect(allowed.config.catalogCreationPermissions).not.toEqual(
            denied.config.catalogCreationPermissions,
          );
        },
      );

      it('never serializes role names or the raw policy', async () => {
        const { service } = makeService(
          async () => undefined,
          undefined,
          POLICY,
        );

        const serialized = JSON.stringify(
          await service.getClientConfig({
            appId: 'ai-dial-chat',
            userId: 'user-1',
            roles: ['trainers'],
          }),
        );

        for (const role of ['developers', 'trainers', 'team-A', 'admins']) {
          expect(serialized).not.toContain(role);
        }
        expect(serialized).not.toContain('"types"');
        expect(serialized).not.toContain('"schemas"');
      });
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

  describe('isEnabled', () => {
    it('returns false when provider returns undefined (fail closed)', async () => {
      const { service } = makeService(async () => undefined);
      const result = await service.isEnabled(FeatureKey.AsrEnabled, ctx);
      expect(result).toBe(false);
    });

    it('returns true when feature is enabled', async () => {
      const { service } = makeService(async () => true);
      const result = await service.isEnabled(FeatureKey.AsrEnabled, ctx);
      expect(result).toBe(true);
    });

    it('returns false when provider throws (fail closed)', async () => {
      const { service } = makeService(async () => {
        throw new Error('provider failure');
      });
      const result = await service.isEnabled(FeatureKey.AsrEnabled, ctx);
      expect(result).toBe(false);
    });

    it('throws BadRequestException for a config-type key', async () => {
      const { service } = makeService(async () => undefined);
      await expect(
        service.isEnabled('asr.modelId' as FeatureKey, ctx),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('resolveValue', () => {
    it('delegates to CompositeConfigProvider', async () => {
      const compositeProvider = {
        resolve: vi.fn(async () => 'test-value'),
      } as unknown as CompositeConfigProvider;
      const service = new AppConfigService(
        compositeProvider,
        {
          get: vi.fn(),
          set: vi.fn(),
        } as never,
        new ConfigService(),
        createInertManagedRuntime(),
      );

      const result = await service.resolveValue('asr.modelId', ctx);

      expect(result).toBe('test-value');
      expect(compositeProvider.resolve).toHaveBeenCalledWith(
        'asr.modelId',
        expect.objectContaining(ctx),
      );
    });
  });

  describe('deployment role gate', () => {
    /* The provider chain selects `true` for every key; only the gate,
     * applied after selection, can turn a feature off. */
    const makeGatedService = (held: Record<string, unknown>) => {
      const compositeProvider = {
        resolve: vi.fn(async () => true),
      } as unknown as CompositeConfigProvider;
      const store = new Map<string, unknown>();
      return new AppConfigService(
        compositeProvider,
        {
          get: vi.fn(async (key: string) => store.get(key)),
          set: vi.fn(async (key: string, value: unknown) => {
            store.set(key, value);
          }),
        } as never,
        new ConfigService(held),
        createInertManagedRuntime(),
      );
    };
    const restricted = { SCHEDULED_TASKS_ENABLED_ROLES: ['beta'] };

    it.each([
      ['allowed', { ...ctx, userId: 'u1', roles: ['beta'] }, true],
      ['restricted', { ...ctx, userId: 'u2', roles: ['staff'] }, false],
      ['anonymous', ctx, false],
    ])(
      'applies the gate to a %s caller on every resolution path',
      async (_name, context, expected) => {
        const service = makeGatedService(restricted);

        expect(
          await service.isEnabled(FeatureKey.ScheduledTasksEnabled, context),
        ).toBe(expected);
        expect(
          await service.resolveValue('features.scheduledTasksEnabled', context),
        ).toBe(expected);
        expect(
          (await service.getClientConfig(context)).features
            .scheduledTasksEnabled,
        ).toBe(expected);
      },
    );

    it('returns the selected value for every caller when no restriction is configured', async () => {
      const service = makeGatedService({});

      expect(
        await service.isEnabled(FeatureKey.ScheduledTasksEnabled, ctx),
      ).toBe(true);
      expect(
        await service.isEnabled(FeatureKey.ScheduledTasksEnabled, {
          ...ctx,
          roles: ['staff'],
        }),
      ).toBe(true);
    });

    it('treats an empty role list as unrestricted', async () => {
      const service = makeGatedService({ SCHEDULED_TASKS_ENABLED_ROLES: [] });

      expect(
        await service.isEnabled(FeatureKey.ScheduledTasksEnabled, ctx),
      ).toBe(true);
    });

    it('gates only the feature that declares the roles variable', async () => {
      const service = makeGatedService(restricted);

      expect(await service.isEnabled(FeatureKey.ProjectsEnabled, ctx)).toBe(
        true,
      );
      expect(await service.resolveValue('asr.modelId', ctx)).toBe(true);
    });
  });

  describe('managed classification', () => {
    const MANAGED_FIELDS = ['management'] as const;

    /* Resolves every client-config field and every feature flag through the
     * real ENV chain, without the time-dependent metadata. */
    const snapshotResolution = async (env: RawEnvironment) => {
      const { service } = buildResolutionStack(env);
      const contexts = [
        ctx,
        { ...ctx, userId: 'u1', roles: ['beta'] },
        { ...ctx, userId: 'u2', roles: ['staff'] },
      ];
      const results: unknown[] = [];
      for (const context of contexts) {
        const { metadata: _metadata, ...response } =
          await service.getClientConfig(context);
        const flags: Record<string, boolean> = {};
        for (const key of Object.values(FeatureKey)) {
          flags[key] = await service.isEnabled(key, context);
        }
        results.push({ response, flags });
      }
      return results;
    };

    const withManagedFieldsStripped = async <T>(
      run: () => Promise<T>,
    ): Promise<T> => {
      const saved = CONFIG_DEFINITIONS.map((definition) =>
        MANAGED_FIELDS.map((field) => [field, definition[field]] as const),
      );
      for (const definition of CONFIG_DEFINITIONS) {
        for (const field of MANAGED_FIELDS) {
          delete definition[field];
        }
      }
      try {
        return await run();
      } finally {
        CONFIG_DEFINITIONS.forEach((definition, index) => {
          for (const [field, value] of saved[index]) {
            if (value !== undefined) {
              Object.assign(definition, { [field]: value });
            }
          }
        });
      }
    };

    it.each<[string, RawEnvironment]>([
      ['an empty environment', {}],
      [
        'managed keys set through ENV',
        {
          ONBOARDING_HINTS:
            '[{"id":"a","target":"new-chat","title":"Start"},{"id":"a","target":"catalog","title":"Again"}]',
          ANNOUNCEMENT_TITLE: 'Maintenance',
          ANNOUNCEMENT_DESCRIPTION: 'Tonight <script>x</script><b>only</b>',
          ANNOUNCEMENTS:
            '[{"title":" A ","severity":"Warning"},{"title":"B","link":{"label":"Go","href":"javascript:x"}}]',
          UI_EVENT: 'new-year',
          UI_EVENT_ENABLED_BY_DEFAULT: 'false',
          UI_EVENT_DELIVERY_MODE: 'prefer-external',
          UI_EVENT_DELIVERY_REVISION: '7',
          UI_EVENT_EXTERNAL_SCENES: 'new-year/snowman-delivery',
          UI_EVENT_EXTERNAL_EVENTS: 'company-anniversary',
          WELCOME_SCREEN_DESCRIPTION: 'Welcome',
          FILE_MANAGER_AVAILABLE_TABS: 'shared',
          USAGE_LIMITS_WARNING_THRESHOLD_PERCENT: '80',
          SPENDING_LIMITS_MODE: 'shadow',
          USAGE_LIMITS_CONTROL_ENABLED: 'true',
          SCHEDULED_TASKS_ENABLED: 'true',
          SCHEDULED_TASKS_ENABLED_ROLES: 'beta',
        },
      ],
      [
        'capability keys set through ENV',
        {
          ORG_UNITS_ENABLED: 'true',
          LIVE_CHAT_INTERACTION_ENABLED: 'true',
          LIVE_CHAT_INTERACTION_ENABLED_ROLES: 'beta',
          PUBLICATION_FILTER_SOURCES: 'title,role',
          TOOLSET_LOGIN_ALL_ENABLED: 'true',
          TOOLSET_LOGIN_ALL_ENABLED_ROLES: 'beta',
          SCHEDULED_TASKS_ENABLED: 'true',
        },
      ],
      [
        'blank texts set through ENV',
        {
          ANNOUNCEMENT_TITLE: '',
          ANNOUNCEMENT_DESCRIPTION: '   ',
          WELCOME_SCREEN_DESCRIPTION: '',
        },
      ],
      ['an explicit celebration off switch', { UI_EVENT: 'none' }],
    ])(
      'resolves identically with and without managed metadata for %s',
      async (_name, env) => {
        vi.spyOn(console, 'info').mockImplementation(() => undefined);
        const withMetadata = await snapshotResolution(env);
        const stripped = await withManagedFieldsStripped(() =>
          snapshotResolution(env),
        );

        expect(CONFIG_DEFINITIONS.filter(isManagedKey)).toHaveLength(15);
        expect(stripped).toEqual(withMetadata);
      },
    );

    /* The managed bounds (50 hints, title 100, description 500) apply only to
     * published values; environment admission keeps its own rules. */
    it('does not bound environment onboarding hints by the managed contract', async () => {
      vi.spyOn(console, 'info').mockImplementation(() => undefined);
      const hints = Array.from({ length: 60 }, (_, index) => ({
        id: `hint-${index}`,
        target: 'new-chat',
        title: 't'.repeat(300),
        description: 'd'.repeat(800),
      }));
      const { service } = buildResolutionStack({
        ONBOARDING_HINTS: JSON.stringify(hints),
      });
      const { config } = await service.getClientConfig(ctx);
      expect(config.onboardingHints).toEqual(
        hints.map((hint) => ({ ...hint, pages: [] })),
      );
    });

    it('never exposes the DIAL Analytics URL or timeout', async () => {
      const analyticsUrl = 'http://analytics-internal.example:8080';
      const { service } = buildResolutionStack({
        ANALYTICS_URL: analyticsUrl,
        ANALYTICS_TIMEOUT_MS: '4321',
      });
      const serialized = JSON.stringify(await service.getClientConfig(ctx));
      expect(serialized).not.toContain('analytics-internal.example');
      expect(serialized).not.toContain('4321');
      expect(serialized.toLowerCase()).not.toContain('analytics');
    });
  });
});

describe('AppConfigService managed view capture', () => {
  it('captures the managed view once per client-config response', async () => {
    const runtime = createInertManagedRuntime();
    const capture = vi.spyOn(runtime, 'captureView');
    const service = new AppConfigService(
      { resolve: vi.fn(async () => undefined) } as never,
      { get: vi.fn(), set: vi.fn() } as never,
      new ConfigService(),
      runtime,
    );

    await service.getClientConfig(ctx);

    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith('ai-dial-chat');
  });

  it('replaces a managed view supplied by the caller', async () => {
    const resolve = vi.fn(async () => true);
    const service = new AppConfigService(
      { resolve } as never,
      { get: vi.fn(), set: vi.fn() } as never,
      new ConfigService(),
      createInertManagedRuntime(),
    );
    const forged = {
      ...ctx,
      managed: {
        appId: 'ai-dial-chat',
        instanceId: 'chat-prod',
        state: ManagedConfigState.Fresh,
        now: 0,
      },
    };

    await service.isEnabled(FeatureKey.UsageLimitsControl, forged);

    const [, context] = resolve.mock.calls[0] as unknown as [
      string,
      AppConfigEvalContext,
    ];
    expect(context.managed).not.toBe(forged.managed);
    expect(context.managed?.instanceId).toBeUndefined();
    expect(context.managed?.state).toBe(ManagedConfigState.Unavailable);
  });
});
