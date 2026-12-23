import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../../config/environment.config';
import { ExplicitEnvironment } from '../../../config/explicit-environment';
import type { AppConfigEvalContext } from '../../app-config.types';
import { EnvConfigProvider } from '../../config-registry/env-config.provider';
import { CelebrationDeliveryMode } from '../../types/celebration-delivery';

const ctx: AppConfigEvalContext = { appId: 'ai-dial-chat' };

/**
 * `envOverrides` are the values ConfigService holds. By default each defined
 * one counts as explicitly set; pass `explicit` to model a typed default that
 * ConfigService holds although the operator never set the variable.
 */
function makeProvider(
  envOverrides: Partial<EnvironmentVariables> = {},
  explicit: readonly string[] = Object.keys(envOverrides).filter(
    (key) => envOverrides[key as keyof EnvironmentVariables] !== undefined,
  ),
) {
  const configService = {
    get: vi.fn(
      (key: string) => envOverrides[key as keyof EnvironmentVariables],
    ),
  } as unknown as ConfigService<EnvironmentVariables>;
  return {
    provider: new EnvConfigProvider(
      configService,
      ExplicitEnvironment.of(explicit),
    ),
    configService,
  };
}

describe('EnvConfigProvider', () => {
  it('resolves external connection origins from the existing CSP configuration', async () => {
    const origins = ['https://documents.example.com', 'https://*.example.org'];
    const { provider } = makeProvider({ ALLOWED_CONNECT_ORIGINS: origins });
    expect(
      await provider.resolve('documents.allowedConnectOrigins', ctx),
    ).toEqual(origins);
  });
  it('resolves markdown image origins from MARKDOWN_IMAGE_ALLOWED_ORIGINS', async () => {
    const origins = ['https://img.example.com', 'https://*.cdn.example.org'];
    const { provider } = makeProvider({
      MARKDOWN_IMAGE_ALLOWED_ORIGINS: origins,
    });
    expect(await provider.resolve('markdown.allowedImageOrigins', ctx)).toEqual(
      origins,
    );
  });
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('customVariables', () => {
    it('preserves arbitrary JSON values without interpreting client keys', async () => {
      const variables = {
        label: 'Example',
        count: 3,
        enabled: false,
        nested: { list: [1, null, 'x'] },
      };
      const { provider } = makeProvider({
        CUSTOM_CLIENT_VARIABLES: JSON.stringify(variables),
      });
      expect(await provider.resolve('customVariables', ctx)).toEqual(variables);
    });
    it.each([
      undefined,
      '',
      ' ',
      '{invalid',
      '[]',
      'null',
      '42',
      'true',
      '"string"',
    ])('falls back for unset or invalid JSON object %j', async (raw) => {
      const { provider } = makeProvider({ CUSTOM_CLIENT_VARIABLES: raw });
      expect(await provider.resolve('customVariables', ctx)).toBeUndefined();
    });
    it('accepts an explicitly empty object', async () => {
      const { provider } = makeProvider({ CUSTOM_CLIENT_VARIABLES: '{}' });
      expect(await provider.resolve('customVariables', ctx)).toEqual({});
    });
  });

  describe('asr.modelId', () => {
    it('returns the ASR model ID when ASR_MODEL is set', async () => {
      const { provider } = makeProvider({ ASR_MODEL: 'whisper-1' });
      expect(await provider.resolve('asr.modelId', ctx)).toBe('whisper-1');
    });

    it('returns undefined when ASR_MODEL is not set', async () => {
      const { provider } = makeProvider({ ASR_MODEL: undefined });
      expect(await provider.resolve('asr.modelId', ctx)).toBeUndefined();
    });
  });

  describe('asr.transcribeSizeLimitBytes', () => {
    it('returns the value when TRANSCRIBE_SIZE_LIMIT_BYTES is set', async () => {
      const { provider } = makeProvider({
        TRANSCRIBE_SIZE_LIMIT_BYTES: 10_485_760,
      });
      expect(await provider.resolve('asr.transcribeSizeLimitBytes', ctx)).toBe(
        10_485_760,
      );
    });

    it('returns undefined when TRANSCRIBE_SIZE_LIMIT_BYTES is not set', async () => {
      const { provider } = makeProvider({
        TRANSCRIBE_SIZE_LIMIT_BYTES: undefined,
      });
      expect(
        await provider.resolve('asr.transcribeSizeLimitBytes', ctx),
      ).toBeUndefined();
    });
  });

  describe('utility.modelId', () => {
    it('returns the utility model ID when UTILITY_MODEL is set', async () => {
      const { provider } = makeProvider({ UTILITY_MODEL: 'gpt-4o-mini' });
      expect(await provider.resolve('utility.modelId', ctx)).toBe(
        'gpt-4o-mini',
      );
    });

    it('returns undefined when UTILITY_MODEL is not set', async () => {
      const { provider } = makeProvider({ UTILITY_MODEL: undefined });
      expect(await provider.resolve('utility.modelId', ctx)).toBeUndefined();
    });
  });

  describe('features.llmConversationNaming', () => {
    it('returns true when UTILITY_MODEL is set and LLM_CONVERSATION_NAMING_ENABLED is true', async () => {
      const { provider } = makeProvider({
        UTILITY_MODEL: 'gpt-4o-mini',
        DIAL_API_KEY: 'dial-api-key',
        LLM_CONVERSATION_NAMING_ENABLED: true,
      });
      expect(
        await provider.resolve('features.llmConversationNaming', ctx),
      ).toBe(true);
    });

    it('returns false when UTILITY_MODEL is set but LLM_CONVERSATION_NAMING_ENABLED is false', async () => {
      const { provider } = makeProvider({
        UTILITY_MODEL: 'gpt-4o-mini',
        DIAL_API_KEY: 'dial-api-key',
        LLM_CONVERSATION_NAMING_ENABLED: false,
      });
      expect(
        await provider.resolve('features.llmConversationNaming', ctx),
      ).toBe(false);
    });

    it('returns undefined when UTILITY_MODEL is absent', async () => {
      const { provider } = makeProvider({
        UTILITY_MODEL: undefined,
        DIAL_API_KEY: 'dial-api-key',
        LLM_CONVERSATION_NAMING_ENABLED: true,
      });
      expect(
        await provider.resolve('features.llmConversationNaming', ctx),
      ).toBeUndefined();
    });

    it('returns undefined when DIAL_API_KEY is absent', async () => {
      const { provider } = makeProvider({
        UTILITY_MODEL: 'gpt-4o-mini',
        DIAL_API_KEY: undefined,
        LLM_CONVERSATION_NAMING_ENABLED: true,
      });
      expect(
        await provider.resolve('features.llmConversationNaming', ctx),
      ).toBeUndefined();
    });
  });

  describe('features.asrEnabled', () => {
    it('returns true when ASR_MODEL is set', async () => {
      const { provider } = makeProvider({ ASR_MODEL: 'whisper-1' });
      expect(await provider.resolve('features.asrEnabled', ctx)).toBe(true);
    });

    it('returns undefined when ASR_MODEL is absent', async () => {
      const { provider } = makeProvider({ ASR_MODEL: undefined });
      expect(
        await provider.resolve('features.asrEnabled', ctx),
      ).toBeUndefined();
    });

    describe('role gating via ASR_ENABLED_ROLES', () => {
      it('returns true when ASR_ENABLED_ROLES is empty (unrestricted)', async () => {
        const { provider } = makeProvider({
          ASR_MODEL: 'whisper-1',
          ASR_ENABLED_ROLES: [],
        });
        expect(await provider.resolve('features.asrEnabled', ctx)).toBe(true);
      });

      it('returns true when user has a matching role', async () => {
        const { provider } = makeProvider({
          ASR_MODEL: 'whisper-1',
          ASR_ENABLED_ROLES: ['admin', 'ml-team'],
        });
        const ctxWithRole: AppConfigEvalContext = {
          ...ctx,
          roles: ['ml-team'],
        };
        expect(await provider.resolve('features.asrEnabled', ctxWithRole)).toBe(
          true,
        );
      });

      it('does not gate a caller without roles; AppConfigService applies the gate', async () => {
        const { provider } = makeProvider({
          ASR_MODEL: 'whisper-1',
          ASR_ENABLED_ROLES: ['admin'],
        });
        expect(await provider.resolve('features.asrEnabled', ctx)).toBe(true);
      });

      it('does not gate non-intersecting roles; AppConfigService applies the gate', async () => {
        const { provider } = makeProvider({
          ASR_MODEL: 'whisper-1',
          ASR_ENABLED_ROLES: ['admin'],
        });
        const ctxWithRole: AppConfigEvalContext = {
          ...ctx,
          roles: ['viewer'],
        };
        expect(await provider.resolve('features.asrEnabled', ctxWithRole)).toBe(
          true,
        );
      });
    });
  });

  describe('features.liveChatInteraction', () => {
    it('returns true when LIVE_CHAT_INTERACTION_ENABLED is true', async () => {
      const { provider } = makeProvider({
        LIVE_CHAT_INTERACTION_ENABLED: true,
      });
      expect(await provider.resolve('features.liveChatInteraction', ctx)).toBe(
        true,
      );
    });

    it('returns undefined when LIVE_CHAT_INTERACTION_ENABLED is absent', async () => {
      const { provider } = makeProvider({
        LIVE_CHAT_INTERACTION_ENABLED: undefined,
      });
      expect(
        await provider.resolve('features.liveChatInteraction', ctx),
      ).toBeUndefined();
    });

    describe('role gating via LIVE_CHAT_INTERACTION_ENABLED_ROLES', () => {
      it('returns true when the roles env var is empty (unrestricted)', async () => {
        const { provider } = makeProvider({
          LIVE_CHAT_INTERACTION_ENABLED: true,
          LIVE_CHAT_INTERACTION_ENABLED_ROLES: [],
        });
        expect(
          await provider.resolve('features.liveChatInteraction', ctx),
        ).toBe(true);
      });

      it('returns true when user has a matching role', async () => {
        const { provider } = makeProvider({
          LIVE_CHAT_INTERACTION_ENABLED: true,
          LIVE_CHAT_INTERACTION_ENABLED_ROLES: ['admin'],
        });
        const ctxWithRole: AppConfigEvalContext = { ...ctx, roles: ['admin'] };
        expect(
          await provider.resolve('features.liveChatInteraction', ctxWithRole),
        ).toBe(true);
      });

      it('does not gate non-intersecting roles; AppConfigService applies the gate', async () => {
        const { provider } = makeProvider({
          LIVE_CHAT_INTERACTION_ENABLED: true,
          LIVE_CHAT_INTERACTION_ENABLED_ROLES: ['admin'],
        });
        const ctxWithRole: AppConfigEvalContext = {
          ...ctx,
          roles: ['viewer'],
        };
        expect(
          await provider.resolve('features.liveChatInteraction', ctxWithRole),
        ).toBe(true);
      });
    });
  });

  describe('features.scheduledTasksEnabled', () => {
    it('returns true when SCHEDULED_TASKS_ENABLED is true', async () => {
      const { provider } = makeProvider({
        SCHEDULED_TASKS_ENABLED: true,
      });
      expect(
        await provider.resolve('features.scheduledTasksEnabled', ctx),
      ).toBe(true);
    });

    it('returns undefined when SCHEDULED_TASKS_ENABLED is absent', async () => {
      const { provider } = makeProvider({
        SCHEDULED_TASKS_ENABLED: undefined,
      });
      expect(
        await provider.resolve('features.scheduledTasksEnabled', ctx),
      ).toBeUndefined();
    });

    describe('role gating via SCHEDULED_TASKS_ENABLED_ROLES', () => {
      it('returns true when the roles env var is empty (unrestricted)', async () => {
        const { provider } = makeProvider({
          SCHEDULED_TASKS_ENABLED: true,
          SCHEDULED_TASKS_ENABLED_ROLES: [],
        });
        expect(
          await provider.resolve('features.scheduledTasksEnabled', ctx),
        ).toBe(true);
      });

      it('returns true when user has a matching role', async () => {
        const { provider } = makeProvider({
          SCHEDULED_TASKS_ENABLED: true,
          SCHEDULED_TASKS_ENABLED_ROLES: ['admin'],
        });
        const ctxWithRole: AppConfigEvalContext = { ...ctx, roles: ['admin'] };
        expect(
          await provider.resolve('features.scheduledTasksEnabled', ctxWithRole),
        ).toBe(true);
      });

      it('does not gate non-intersecting roles; AppConfigService applies the gate', async () => {
        const { provider } = makeProvider({
          SCHEDULED_TASKS_ENABLED: true,
          SCHEDULED_TASKS_ENABLED_ROLES: ['admin'],
        });
        const ctxWithRole: AppConfigEvalContext = {
          ...ctx,
          roles: ['viewer'],
        };
        expect(
          await provider.resolve('features.scheduledTasksEnabled', ctxWithRole),
        ).toBe(true);
      });
    });
  });

  describe('features.projectsEnabled', () => {
    it('returns true when PROJECTS_ENABLED is true', async () => {
      const { provider } = makeProvider({ PROJECTS_ENABLED: true });
      expect(await provider.resolve('features.projectsEnabled', ctx)).toBe(
        true,
      );
    });

    it('returns undefined when PROJECTS_ENABLED is absent', async () => {
      const { provider } = makeProvider({ PROJECTS_ENABLED: undefined });
      expect(
        await provider.resolve('features.projectsEnabled', ctx),
      ).toBeUndefined();
    });

    it('does not gate roles outside PROJECTS_ENABLED_ROLES; AppConfigService applies the gate', async () => {
      const { provider } = makeProvider({
        PROJECTS_ENABLED: true,
        PROJECTS_ENABLED_ROLES: ['projects-beta'],
      });
      const ctxWithRole: AppConfigEvalContext = { ...ctx, roles: ['viewer'] };
      expect(
        await provider.resolve('features.projectsEnabled', ctxWithRole),
      ).toBe(true);
    });

    it('returns true when user holds a role listed in PROJECTS_ENABLED_ROLES', async () => {
      const { provider } = makeProvider({
        PROJECTS_ENABLED: true,
        PROJECTS_ENABLED_ROLES: ['projects-beta'],
      });
      const ctxWithRole: AppConfigEvalContext = {
        ...ctx,
        roles: ['projects-beta'],
      };
      expect(
        await provider.resolve('features.projectsEnabled', ctxWithRole),
      ).toBe(true);
    });
  });

  describe('projects context limits', () => {
    it('resolves the configured byte limits and extension list', async () => {
      const { provider } = makeProvider({
        PROJECT_CONTEXT_FILE_MAX_BYTES: 2_097_152,
        PROJECT_CONTEXT_TOTAL_MAX_BYTES: 4_194_304,
        PROJECT_CONTEXT_ALLOWED_EXTENSIONS: ['csv', 'pdf', 'md'],
      });

      expect(await provider.resolve('projects.contextFileMaxBytes', ctx)).toBe(
        2_097_152,
      );
      expect(await provider.resolve('projects.contextTotalMaxBytes', ctx)).toBe(
        4_194_304,
      );
      expect(
        await provider.resolve('projects.contextAllowedExtensions', ctx),
      ).toEqual(['csv', 'pdf', 'md']);
    });

    it('returns undefined when the variables are absent, so the registry default applies', async () => {
      const { provider } = makeProvider({});

      expect(
        await provider.resolve('projects.contextFileMaxBytes', ctx),
      ).toBeUndefined();
      expect(
        await provider.resolve('projects.contextAllowedExtensions', ctx),
      ).toBeUndefined();
    });
  });

  describe('features.responsesApiEnabled', () => {
    it('returns true when RESPONSES_API_ENABLED is true', async () => {
      const { provider } = makeProvider({ RESPONSES_API_ENABLED: true });
      expect(await provider.resolve('features.responsesApiEnabled', ctx)).toBe(
        true,
      );
    });

    it('returns false when RESPONSES_API_ENABLED is false', async () => {
      const { provider } = makeProvider({ RESPONSES_API_ENABLED: false });
      expect(await provider.resolve('features.responsesApiEnabled', ctx)).toBe(
        false,
      );
    });

    it('returns undefined when RESPONSES_API_ENABLED is absent (falls through to the registry default of false)', async () => {
      const { provider } = makeProvider({ RESPONSES_API_ENABLED: undefined });
      expect(
        await provider.resolve('features.responsesApiEnabled', ctx),
      ).toBeUndefined();
    });
  });

  describe('features.responsesBackgroundEnabled', () => {
    it('returns true when RESPONSES_BACKGROUND_ENABLED is true', async () => {
      const { provider } = makeProvider({ RESPONSES_BACKGROUND_ENABLED: true });
      expect(
        await provider.resolve('features.responsesBackgroundEnabled', ctx),
      ).toBe(true);
    });

    it('returns false when RESPONSES_BACKGROUND_ENABLED is false', async () => {
      const { provider } = makeProvider({
        RESPONSES_BACKGROUND_ENABLED: false,
      });
      expect(
        await provider.resolve('features.responsesBackgroundEnabled', ctx),
      ).toBe(false);
    });

    it('returns undefined when RESPONSES_BACKGROUND_ENABLED is absent (falls through to the registry default of false)', async () => {
      const { provider } = makeProvider({
        RESPONSES_BACKGROUND_ENABLED: undefined,
      });
      expect(
        await provider.resolve('features.responsesBackgroundEnabled', ctx),
      ).toBeUndefined();
    });
  });

  describe('ui.activeEventId', () => {
    it.each(['halloween', 'new-year', 'product-launch-2027'])(
      'returns the configured event ID %s without a backend allowlist',
      async (eventId) => {
        const { provider } = makeProvider({ UI_EVENT: eventId });
        expect(await provider.resolve('ui.activeEventId', ctx)).toBe(eventId);
      },
    );

    /*
     * An explicit value, so it wins over a published event; the client
     * mapping turns `none` into `null`.
     */
    it('returns an explicit UI_EVENT=none unchanged', async () => {
      const { provider } = makeProvider({ UI_EVENT: 'none' });
      expect(await provider.resolve('ui.activeEventId', ctx)).toBe('none');
    });

    it('uses the registry null default when UI_EVENT is absent', async () => {
      const { provider } = makeProvider();
      expect(await provider.resolve('ui.activeEventId', ctx)).toBeUndefined();
    });
  });

  describe('ui.celebrationDelivery', () => {
    it('returns the validated policy values', async () => {
      const { provider } = makeProvider({
        UI_EVENT_DELIVERY_MODE: CelebrationDeliveryMode.PreferExternal,
        UI_EVENT_DELIVERY_REVISION: '2026-11-15.1',
        UI_EVENT_EXTERNAL_SCENES: ['new-year/snowman-delivery'],
        UI_EVENT_EXTERNAL_EVENTS: ['company-anniversary'],
      });

      expect(await provider.resolve('ui.celebrationDelivery.mode', ctx)).toBe(
        'prefer-external',
      );
      expect(
        await provider.resolve('ui.celebrationDelivery.revision', ctx),
      ).toBe('2026-11-15.1');
      expect(
        await provider.resolve('ui.celebrationDelivery.externalScenes', ctx),
      ).toEqual(['new-year/snowman-delivery']);
      expect(
        await provider.resolve('ui.celebrationDelivery.externalEvents', ctx),
      ).toEqual(['company-anniversary']);
    });

    it('leaves the registry defaults in charge when the env vars are absent', async () => {
      const { provider } = makeProvider();
      for (const key of [
        'ui.celebrationDelivery.mode',
        'ui.celebrationDelivery.revision',
        'ui.celebrationDelivery.externalScenes',
        'ui.celebrationDelivery.externalEvents',
      ]) {
        expect(await provider.resolve(key, ctx), key).toBeUndefined();
      }
    });
  });

  describe('ui.celebrationsEnabledByDefault', () => {
    it.each([true, false])(
      'returns the parsed UI_EVENT_ENABLED_BY_DEFAULT value %s',
      async (isEnabled) => {
        const { provider } = makeProvider({
          UI_EVENT_ENABLED_BY_DEFAULT: isEnabled,
        });
        expect(
          await provider.resolve('ui.celebrationsEnabledByDefault', ctx),
        ).toBe(isEnabled);
      },
    );

    it('leaves the registry default in charge when the env var is absent', async () => {
      const { provider } = makeProvider();
      expect(
        await provider.resolve('ui.celebrationsEnabledByDefault', ctx),
      ).toBeUndefined();
    });
  });

  describe('dialCore.externalUrl', () => {
    it('returns the external URL when DIAL_CORE_EXTERNAL_URL is set', async () => {
      const { provider } = makeProvider({
        DIAL_CORE_EXTERNAL_URL: 'https://dial.example.com',
      });
      expect(await provider.resolve('dialCore.externalUrl', ctx)).toBe(
        'https://dial.example.com',
      );
    });

    it('returns undefined when DIAL_CORE_EXTERNAL_URL is not set', async () => {
      const { provider } = makeProvider({ DIAL_CORE_EXTERNAL_URL: undefined });
      expect(
        await provider.resolve('dialCore.externalUrl', ctx),
      ).toBeUndefined();
    });
  });

  describe('fileManager.availableTabs', () => {
    it('returns undefined when FILE_MANAGER_AVAILABLE_TABS is not set', async () => {
      const { provider } = makeProvider({ FILE_MANAGER_AVAILABLE_TABS: [] });
      expect(
        await provider.resolve('fileManager.availableTabs', ctx),
      ).toBeUndefined();
    });

    it('returns the valid subset when a valid subset is configured', async () => {
      const { provider } = makeProvider({
        FILE_MANAGER_AVAILABLE_TABS: ['my_files', 'organization'],
      });
      expect(await provider.resolve('fileManager.availableTabs', ctx)).toEqual([
        'my_files',
        'organization',
      ]);
    });

    it('accepts all as a recognized tab id', async () => {
      const { provider } = makeProvider({
        FILE_MANAGER_AVAILABLE_TABS: ['all', 'my_files', 'shared'],
      });
      expect(await provider.resolve('fileManager.availableTabs', ctx)).toEqual([
        'all',
        'my_files',
        'shared',
      ]);
    });

    it('drops unknown ids and keeps only recognized tabs', async () => {
      const { provider } = makeProvider({
        FILE_MANAGER_AVAILABLE_TABS: ['my_files', 'review', 'bogus'],
      });
      expect(await provider.resolve('fileManager.availableTabs', ctx)).toEqual([
        'my_files',
      ]);
    });

    it('returns undefined when every configured id is invalid', async () => {
      const { provider } = makeProvider({
        FILE_MANAGER_AVAILABLE_TABS: ['review', 'bogus'],
      });
      expect(
        await provider.resolve('fileManager.availableTabs', ctx),
      ).toBeUndefined();
    });
  });

  describe('announcement.items', () => {
    const ENTRY = {
      title: 'We have upgraded to DIAL 1.43',
      description: "Check what's new:",
      link: { label: 'Changelog', href: 'https://dialx.ai/changelog' },
    };

    it('returns undefined when ANNOUNCEMENTS is not set', async () => {
      const { provider } = makeProvider({ ANNOUNCEMENTS: undefined });
      expect(await provider.resolve('announcement.items', ctx)).toBeUndefined();
    });

    /*
     * Regression: the generic env path returns the raw string for a 'json'
     * valueType, which reached the service as a string and silently resolved
     * to an empty list.
     */
    it('parses a JSON array into an array rather than passing the string through', async () => {
      const { provider } = makeProvider({
        ANNOUNCEMENTS: JSON.stringify([ENTRY]),
      });

      const resolved = await provider.resolve('announcement.items', ctx);

      expect(Array.isArray(resolved)).toBe(true);
      expect(resolved).toEqual([ENTRY]);
    });

    it('returns undefined and logs an error when ANNOUNCEMENTS is invalid JSON', async () => {
      const { provider } = makeProvider({ ANNOUNCEMENTS: 'not-json' });
      const loggerErrorSpy = vi.spyOn(provider['logger'], 'error');

      expect(await provider.resolve('announcement.items', ctx)).toBeUndefined();
      expect(loggerErrorSpy).toHaveBeenCalled();
    });

    it('returns undefined and logs an error when ANNOUNCEMENTS is not an array', async () => {
      const { provider } = makeProvider({
        ANNOUNCEMENTS: JSON.stringify(ENTRY),
      });
      const loggerErrorSpy = vi.spyOn(provider['logger'], 'error');

      expect(await provider.resolve('announcement.items', ctx)).toBeUndefined();
      expect(loggerErrorSpy).toHaveBeenCalled();
    });
  });

  describe('customVisualizers', () => {
    it('returns undefined when CUSTOM_VISUALIZERS is not set', async () => {
      const { provider } = makeProvider({ CUSTOM_VISUALIZERS: undefined });
      expect(await provider.resolve('customVisualizers', ctx)).toBeUndefined();
    });

    it('returns [] and logs an error when CUSTOM_VISUALIZERS is invalid JSON', async () => {
      const { provider } = makeProvider({ CUSTOM_VISUALIZERS: 'not-json' });
      const loggerErrorSpy = vi.spyOn(provider['logger'], 'error');

      expect(await provider.resolve('customVisualizers', ctx)).toEqual([]);
      expect(loggerErrorSpy).toHaveBeenCalled();
    });

    it('returns [] and logs an error when CUSTOM_VISUALIZERS is valid JSON but not an array', async () => {
      const { provider } = makeProvider({
        CUSTOM_VISUALIZERS: JSON.stringify({ contentType: 'x' }),
      });
      const loggerErrorSpy = vi.spyOn(provider['logger'], 'error');

      expect(await provider.resolve('customVisualizers', ctx)).toEqual([]);
      expect(loggerErrorSpy).toHaveBeenCalled();
    });

    it('accepts a valid entry and preserves its fields verbatim', async () => {
      const { provider } = makeProvider({
        CUSTOM_VISUALIZERS: JSON.stringify([
          {
            title: 'my-viz',
            description: 'my viz description',

            contentType: 'application/x-my-viz',
            url: 'https://viz.example.com',
          },
        ]),
      });

      expect(await provider.resolve('customVisualizers', ctx)).toEqual([
        {
          title: 'my-viz',
          description: 'my viz description',

          contentType: 'application/x-my-viz',
          url: 'https://viz.example.com',
          requestTimeout: undefined,
          passAuthInfo: undefined,
          passExplicitToken: undefined,
        },
      ]);
    });

    it('keeps other valid entries when one entry fails validation', async () => {
      const { provider } = makeProvider({
        CUSTOM_VISUALIZERS: JSON.stringify([
          {
            title: 'my-viz',

            contentType: 'application/x-my-viz',
            url: 'https://viz.example.com',
          },
          { contentType: '', url: 'not-a-url', title: 'bad', icon: 'x' },
        ]),
      });
      const loggerErrorSpy = vi.spyOn(provider['logger'], 'error');

      const result = (await provider.resolve(
        'customVisualizers',
        ctx,
      )) as unknown[];

      expect(result).toHaveLength(1);
      expect(loggerErrorSpy).toHaveBeenCalled();
    });

    it('drops an entry with a missing title', async () => {
      const { provider } = makeProvider({
        CUSTOM_VISUALIZERS: JSON.stringify([
          {
            contentType: 'application/x-my-viz',
            url: 'https://viz.example.com',
          },
        ]),
      });

      expect(await provider.resolve('customVisualizers', ctx)).toEqual([]);
    });

    it('accepts a whitespace-only title (some visualizers use spaces as appName)', async () => {
      const { provider } = makeProvider({
        CUSTOM_VISUALIZERS: JSON.stringify([
          {
            contentType: 'application/x-my-viz',
            url: 'https://viz.example.com',
            title: ' ',
          },
        ]),
      });

      const result = (await provider.resolve('customVisualizers', ctx)) as {
        title: string;
      }[];
      expect(result).toHaveLength(1);
      expect(result[0].title).toBe(' ');
    });

    it('accepts a comma-separated contentType and stores it verbatim', async () => {
      const { provider } = makeProvider({
        CUSTOM_VISUALIZERS: JSON.stringify([
          {
            contentType: 'application/x-a, application/x-b',
            url: 'https://viz.example.com',
            title: 'multi',
          },
        ]),
      });

      const result = (await provider.resolve(
        'customVisualizers',
        ctx,
      )) as Array<{ contentType: string }>;
      expect(result[0].contentType).toBe('application/x-a, application/x-b');
    });

    it('keeps an entry with unrecognized fields, logging a warning listing them', async () => {
      const { provider } = makeProvider({
        CUSTOM_VISUALIZERS: JSON.stringify([
          {
            title: 'my-viz',
            contentType: 'application/x-my-viz',
            url: 'https://viz.example.com',
            width: 800,
            expanded: true,
          },
        ]),
      });
      const loggerWarnSpy = vi.spyOn(provider['logger'], 'warn');

      const result = (await provider.resolve(
        'customVisualizers',
        ctx,
      )) as Array<Record<string, unknown>>;

      expect(result).toHaveLength(1);
      expect(result[0].width).toBe(800);
      expect(result[0]).not.toHaveProperty('expanded');
      expect(loggerWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('expanded'),
      );
    });
  });

  describe('publish.publicationFilterSources', () => {
    it('returns undefined when PUBLICATION_FILTER_SOURCES is not set', async () => {
      const { provider } = makeProvider({ PUBLICATION_FILTER_SOURCES: [] });
      expect(
        await provider.resolve('publish.publicationFilterSources', ctx),
      ).toBeUndefined();
    });

    it('returns the parsed, trimmed array when PUBLICATION_FILTER_SOURCES is set', async () => {
      const { provider } = makeProvider({
        PUBLICATION_FILTER_SOURCES: ['roles', 'department', 'title'],
      });
      expect(
        await provider.resolve('publish.publicationFilterSources', ctx),
      ).toEqual(['roles', 'department', 'title']);
    });
  });

  describe('content.additionalLocales', () => {
    const KEY = 'content.additionalLocales';

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('returns canonical, de-duplicated codes keeping the first occurrence', async () => {
      const { provider } = makeProvider({
        ADDITIONAL_CONTENT_LOCALES: ['de-de', 'en', 'DE-DE', 'pt-br', 'en'],
      });
      expect(await provider.resolve(KEY, ctx)).toEqual([
        'de-DE',
        'en',
        'pt-BR',
      ]);
    });

    it('resolves to undefined when neither variable is set', async () => {
      const { provider } = makeProvider();
      expect(await provider.resolve(KEY, ctx)).toBeUndefined();
    });

    it('resolves a present but empty ADDITIONAL_CONTENT_LOCALES to []', async () => {
      const { provider } = makeProvider({ ADDITIONAL_CONTENT_LOCALES: [] });
      expect(await provider.resolve(KEY, ctx)).toEqual([]);
    });

    it('reads the legacy AVAILABLE_LOCALES when the new variable is absent', async () => {
      const { provider } = makeProvider({ AVAILABLE_LOCALES: ['ar', 'en'] });
      expect(await provider.resolve(KEY, ctx)).toEqual(['ar', 'en']);
    });

    it('lets an empty ADDITIONAL_CONTENT_LOCALES win over AVAILABLE_LOCALES without a warning', async () => {
      const warn = vi.spyOn(Logger.prototype, 'warn');
      const { provider } = makeProvider({
        ADDITIONAL_CONTENT_LOCALES: [],
        AVAILABLE_LOCALES: ['ar'],
      });

      provider.onModuleInit();

      expect(await provider.resolve(KEY, ctx)).toEqual([]);
      expect(warn).not.toHaveBeenCalled();
    });

    it('logs the deprecation warning once, naming only the variables', async () => {
      const warn = vi.spyOn(Logger.prototype, 'warn');
      const { provider } = makeProvider({ AVAILABLE_LOCALES: ['ar'] });

      provider.onModuleInit();
      await provider.resolve(KEY, ctx);
      await provider.resolve(KEY, ctx);

      expect(warn).toHaveBeenCalledOnce();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('ADDITIONAL_CONTENT_LOCALES'),
      );
      expect(String(warn.mock.calls[0]?.[0])).not.toContain('ar,');
    });
  });

  describe('explicit presence', () => {
    it.each([
      ['features.scheduledTasksEnabled', { SCHEDULED_TASKS_ENABLED: false }],
      [
        'usageLimits.warningThresholdPercent',
        { USAGE_LIMITS_WARNING_THRESHOLD_PERCENT: 75 },
      ],
      [
        'ui.celebrationsEnabledByDefault',
        { UI_EVENT_ENABLED_BY_DEFAULT: true },
      ],
      [
        'asr.transcribeSizeLimitBytes',
        { TRANSCRIBE_SIZE_LIMIT_BYTES: 5242880 },
      ],
    ] as const)(
      'returns undefined for %s when only the typed default is held',
      async (key, held) => {
        const { provider } = makeProvider(held, []);
        expect(await provider.resolve(key, ctx)).toBeUndefined();
      },
    );

    it('returns an explicit value that equals the default', async () => {
      const { provider } = makeProvider({
        USAGE_LIMITS_WARNING_THRESHOLD_PERCENT: 75,
      });
      expect(
        await provider.resolve('usageLimits.warningThresholdPercent', ctx),
      ).toBe(75);
    });

    it('ignores a role list that only holds its typed default', async () => {
      const { provider } = makeProvider(
        {
          SCHEDULED_TASKS_ENABLED: true,
          SCHEDULED_TASKS_ENABLED_ROLES: ['beta'],
        },
        ['SCHEDULED_TASKS_ENABLED'],
      );
      expect(
        await provider.resolve('features.scheduledTasksEnabled', {
          ...ctx,
          roles: ['staff'],
        }),
      ).toBe(true);
    });
  });

  describe('unknown key', () => {
    it('returns undefined for an unknown key', async () => {
      const { provider } = makeProvider();
      expect(await provider.resolve('not.a.key', ctx)).toBeUndefined();
    });
  });

  describe('type mismatch', () => {
    it('returns undefined and logs a warning when the number value is NaN', async () => {
      const configService = {
        get: vi.fn((key: string) => {
          if (key === 'TRANSCRIBE_SIZE_LIMIT_BYTES') return NaN;
          return undefined;
        }),
      } as unknown as ConfigService<EnvironmentVariables>;
      const provider = new EnvConfigProvider(
        configService,
        ExplicitEnvironment.of(['TRANSCRIBE_SIZE_LIMIT_BYTES']),
      );
      const loggerWarnSpy = vi.spyOn(provider['logger'], 'warn');

      const result = await provider.resolve(
        'asr.transcribeSizeLimitBytes',
        ctx,
      );

      expect(result).toBeUndefined();
      expect(loggerWarnSpy).toHaveBeenCalled();
    });
  });

  describe('applicationVisualizers', () => {
    const validEntry = {
      title: 'my-viz',
      url: 'https://viz.example.com',
    };

    it('returns undefined when APPLICATION_VISUALIZERS is not set', async () => {
      const { provider } = makeProvider({
        APPLICATION_VISUALIZERS: undefined,
      });
      expect(
        await provider.resolve('applicationVisualizers', ctx),
      ).toBeUndefined();
    });

    it('returns {} and logs an error when APPLICATION_VISUALIZERS is invalid JSON', async () => {
      const { provider } = makeProvider({
        APPLICATION_VISUALIZERS: 'not-json',
      });
      const loggerErrorSpy = vi.spyOn(provider['logger'], 'error');

      expect(await provider.resolve('applicationVisualizers', ctx)).toEqual({});
      expect(loggerErrorSpy).toHaveBeenCalled();
    });

    it('returns {} and logs an error when the value is a JSON array', async () => {
      const { provider } = makeProvider({
        APPLICATION_VISUALIZERS: JSON.stringify([validEntry]),
      });
      const loggerErrorSpy = vi.spyOn(provider['logger'], 'error');

      expect(await provider.resolve('applicationVisualizers', ctx)).toEqual({});
      expect(loggerErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('must be a JSON object'),
      );
    });

    it('resolves a valid entry keyed by application id', async () => {
      const { provider } = makeProvider({
        APPLICATION_VISUALIZERS: JSON.stringify({ 'app-1': validEntry }),
      });

      const result = (await provider.resolve(
        'applicationVisualizers',
        ctx,
      )) as Record<string, { title: string; url: string }>;

      expect(Object.keys(result)).toEqual(['app-1']);
      expect(result['app-1'].title).toBe('my-viz');
      expect(result['app-1'].url).toBe('https://viz.example.com');
    });

    it('accepts an entry without contentType', async () => {
      const { provider } = makeProvider({
        APPLICATION_VISUALIZERS: JSON.stringify({ 'app-1': validEntry }),
      });

      const result = (await provider.resolve(
        'applicationVisualizers',
        ctx,
      )) as Record<string, { contentType?: string }>;

      expect(result['app-1'].contentType).toBeUndefined();
    });

    it('keeps the other entries when one fails validation', async () => {
      const { provider } = makeProvider({
        APPLICATION_VISUALIZERS: JSON.stringify({
          'app-1': validEntry,
          'app-2': { title: 'bad-viz', url: 'not-a-url' },
        }),
      });
      const loggerErrorSpy = vi.spyOn(provider['logger'], 'error');

      const result = (await provider.resolve(
        'applicationVisualizers',
        ctx,
      )) as Record<string, unknown>;

      expect(Object.keys(result)).toEqual(['app-1']);
      expect(loggerErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('app-2'),
      );
    });

    it('drops an entry whose value is not an object', async () => {
      const { provider } = makeProvider({
        APPLICATION_VISUALIZERS: JSON.stringify({ 'app-1': 'nope' }),
      });
      const loggerErrorSpy = vi.spyOn(provider['logger'], 'error');

      expect(await provider.resolve('applicationVisualizers', ctx)).toEqual({});
      expect(loggerErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('is not an object'),
      );
    });

    it('drops an entry whose declared contentType has no usable MIME type', async () => {
      const { provider } = makeProvider({
        APPLICATION_VISUALIZERS: JSON.stringify({
          'app-1': { ...validEntry, contentType: ' , ' },
        }),
      });
      const loggerErrorSpy = vi.spyOn(provider['logger'], 'error');

      expect(await provider.resolve('applicationVisualizers', ctx)).toEqual({});
      expect(loggerErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('no usable MIME type'),
      );
    });

    it('accepts a whitespace-only title without trimming it', async () => {
      const { provider } = makeProvider({
        APPLICATION_VISUALIZERS: JSON.stringify({
          'app-1': { ...validEntry, title: ' ' },
        }),
      });
      const loggerErrorSpy = vi.spyOn(provider['logger'], 'error');

      const result = (await provider.resolve(
        'applicationVisualizers',
        ctx,
      )) as Record<string, { title: string }>;

      expect(result['app-1'].title).toBe(' ');
      expect(loggerErrorSpy).not.toHaveBeenCalled();
    });

    it('drops an entry with an empty-string title', async () => {
      const { provider } = makeProvider({
        APPLICATION_VISUALIZERS: JSON.stringify({
          'app-1': { ...validEntry, title: '' },
        }),
      });

      expect(await provider.resolve('applicationVisualizers', ctx)).toEqual({});
    });

    it('warns about unrecognized fields but keeps the entry', async () => {
      const { provider } = makeProvider({
        APPLICATION_VISUALIZERS: JSON.stringify({
          'app-1': { ...validEntry, expanded: true },
        }),
      });
      const loggerWarnSpy = vi.spyOn(provider['logger'], 'warn');

      const result = (await provider.resolve(
        'applicationVisualizers',
        ctx,
      )) as Record<string, unknown>;

      expect(Object.keys(result)).toEqual(['app-1']);
      expect(loggerWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('expanded'),
      );
    });

    it('passes borderless and withoutTitle through without warning', async () => {
      const { provider } = makeProvider({
        APPLICATION_VISUALIZERS: JSON.stringify({
          'app-1': { ...validEntry, borderless: true, withoutTitle: true },
        }),
      });
      const loggerWarnSpy = vi.spyOn(provider['logger'], 'warn');

      const result = (await provider.resolve(
        'applicationVisualizers',
        ctx,
      )) as Record<string, { borderless?: boolean; withoutTitle?: boolean }>;

      expect(result['app-1'].borderless).toBe(true);
      expect(result['app-1'].withoutTitle).toBe(true);
      expect(loggerWarnSpy).not.toHaveBeenCalledWith(
        expect.stringContaining('unrecognized'),
      );
    });

    it('drops an entry whose borderless flag is not a boolean', async () => {
      const { provider } = makeProvider({
        APPLICATION_VISUALIZERS: JSON.stringify({
          'app-1': { ...validEntry, borderless: 'yes' },
        }),
      });

      expect(await provider.resolve('applicationVisualizers', ctx)).toEqual({});
    });

    it('warns when the entry origin is absent from ALLOWED_IFRAME_ORIGINS', async () => {
      const { provider } = makeProvider({
        APPLICATION_VISUALIZERS: JSON.stringify({ 'app-1': validEntry }),
        ALLOWED_IFRAME_ORIGINS: ['https://other.example.com'],
      });
      const loggerWarnSpy = vi.spyOn(provider['logger'], 'warn');

      const result = (await provider.resolve(
        'applicationVisualizers',
        ctx,
      )) as Record<string, unknown>;

      expect(Object.keys(result)).toEqual(['app-1']);
      expect(loggerWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('ALLOWED_IFRAME_ORIGINS'),
      );
    });

    it('does not warn when the entry origin is allowlisted', async () => {
      const { provider } = makeProvider({
        APPLICATION_VISUALIZERS: JSON.stringify({ 'app-1': validEntry }),
        ALLOWED_IFRAME_ORIGINS: ['https://viz.example.com'],
      });
      const loggerWarnSpy = vi.spyOn(provider['logger'], 'warn');

      await provider.resolve('applicationVisualizers', ctx);

      expect(loggerWarnSpy).not.toHaveBeenCalled();
    });

    it('does not warn when a wildcard allowlist entry covers the origin', async () => {
      const { provider } = makeProvider({
        APPLICATION_VISUALIZERS: JSON.stringify({ 'app-1': validEntry }),
        ALLOWED_IFRAME_ORIGINS: ['https://*.example.com'],
      });
      const loggerWarnSpy = vi.spyOn(provider['logger'], 'warn');

      await provider.resolve('applicationVisualizers', ctx);

      expect(loggerWarnSpy).not.toHaveBeenCalled();
    });
  });
});
