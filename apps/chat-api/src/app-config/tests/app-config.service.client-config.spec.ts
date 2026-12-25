import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PACKAGE_VERSION } from '../../common/utils/app-version';
import { AnnouncementSeverity } from '../dto/announcement-severity.enum';
import { ctx, makeService } from './app-config-service.fixtures';
import { buildResolutionStack } from './config-registry/env-resolution.fixtures';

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

    it('exposes the configured markdown image origins', async () => {
      const origins = ['https://img.example.com', 'https://*.cdn.example.org'];
      const { service } = makeService(async (key) =>
        key === 'markdown.allowedImageOrigins' ? origins : undefined,
      );
      expect(
        (await service.getClientConfig(ctx)).config.markdownImageAllowedOrigins,
      ).toEqual(origins);
    });

    it('exposes the configured project context limits together', async () => {
      const { service } = buildResolutionStack({
        PROJECT_INSTRUCTIONS_MAX_LENGTH: '100000',
        PROJECT_CONTEXT_MAX_FILES: '500',
        PROJECT_CONTEXT_FILE_MAX_BYTES: '10485760',
        PROJECT_CONTEXT_TOTAL_MAX_BYTES: '104857600',
        PROJECT_ARCHIVE_READ_MAX_BYTES: '134217728',
      });
      expect((await service.getClientConfig(ctx)).config).toMatchObject({
        projectInstructionsMaxLength: 100000,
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
      /*
       * ConfigService resolves process.env before its constructor config, so
       * a shell (or local env file) carrying UTILITY_MODEL — set to run the
       * dev chat-api — leaks in and flips the false cases. Each case stubs
       * the env to its value so the test is hermetic.
       */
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

      it.each([
        [undefined, undefined, false, false],
        ['refinement-model', undefined, true, false],
        [undefined, 'icon-model', false, true],
        ['', 'icon-model', false, true],
        ['  ', 'icon-model', false, true],
        ['refinement-model', 'icon-model', true, true],
        ['refinement-model', '', true, false],
        ['refinement-model', '  ', true, false],
      ])(
        'exposes each availability flag on its own model: UTILITY_MODEL %j, ICON_GENERATION_MODEL %j',
        async (model, iconModel, expectedText, expectedIcon) => {
          vi.stubEnv('UTILITY_MODEL', model ?? '');
          vi.stubEnv('ICON_GENERATION_MODEL', iconModel ?? '');
          const { service } = makeService(async () => undefined, model);

          const result = await service.getClientConfig(ctx);

          expect(result.config.aiTextRefinementAvailable).toBe(expectedText);
          expect(result.config.iconGenerationAvailable).toBe(expectedIcon);
          expect(JSON.stringify(result)).not.toContain('icon-model');
          expect(JSON.stringify(result)).not.toContain('refinement-model');
        },
      );
    });

    describe('themesBaseUrl', () => {
      /*
       * ConfigService resolves process.env first, so stub the keys to each
       * case's value to keep the test hermetic.
       */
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
      /*
       * ConfigService resolves process.env first, so stub the key to each
       * case's value to keep the test hermetic.
       */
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
      expect(result.config.markdownImageAllowedOrigins).toEqual([]);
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
      expect(result.config.projectContextFileMaxBytes).toBe(5_242_880);
      expect(result.config.projectContextTotalMaxBytes).toBe(66_060_288);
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

    describe('onboarding hint extra targets', () => {
      const modelsHint = {
        id: 'tour-models',
        target: 'models',
        title: 'Available models',
      };
      const withExtraTargets = (extraTargets?: string[]) =>
        makeService(
          async (key: string) =>
            key === 'onboarding.hints'
              ? [
                  modelsHint,
                  {
                    id: 'tour-new-chat',
                    target: 'new-chat',
                    title: 'New chat',
                  },
                ]
              : undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          extraTargets,
        );

      it('keeps a hint whose target the deployment lists as an extra target', async () => {
        const { service } = withExtraTargets(['models']);
        const result = await service.getClientConfig(ctx);

        expect(result.config.onboardingHints.map((hint) => hint.id)).toEqual([
          'tour-models',
          'tour-new-chat',
        ]);
        expect(result.config.onboardingHints[0]).toMatchObject({
          target: 'models',
        });
      });

      it.each([undefined, []])(
        'drops that hint when the extra targets are %j',
        async (extraTargets) => {
          const { service } = withExtraTargets(extraTargets);
          const result = await service.getClientConfig(ctx);

          expect(result.config.onboardingHints.map((hint) => hint.id)).toEqual([
            'tour-new-chat',
          ]);
        },
      );

      it('never lists the extra targets in the response', async () => {
        const { service } = withExtraTargets(['models', 'only-server-knows']);
        const result = await service.getClientConfig(ctx);

        expect(JSON.stringify(result)).not.toContain('only-server-knows');
      });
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

    it('emits features.inlineHtmlWidgets from the resolved flag', async () => {
      const { service } = makeService(async (key: string) =>
        key === 'features.inlineHtmlWidgets' ? true : undefined,
      );
      const result = await service.getClientConfig(ctx);

      expect(result.features['inlineHtmlWidgets']).toBe(true);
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
  });
});
