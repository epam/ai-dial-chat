import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppConfigService } from '../app-config.service';
import type { AppConfigEvalContext } from '../app-config.types';
import { CONFIG_DEFINITIONS } from '../config-registry/config-registry.constants';
import { FeatureKey } from '../feature-flags/feature-key.enum';
import { isManagedKey } from '../managed-config/key-management';
import { ManagedConfigState } from '../managed-runtime/managed-runtime.types';
import { ctx } from './app-config-service.fixtures';
import {
  buildResolutionStack,
  type RawEnvironment,
} from './config-registry/env-resolution.fixtures';
import { createInertManagedRuntime } from './managed-runtime/managed-runtime.fixtures';

describe('AppConfigService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('managed classification', () => {
    const MANAGED_FIELDS = ['management'] as const;

    /*
     * Resolves every client-config field and every feature flag through the
     * real ENV chain, without the time-dependent metadata.
     */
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

        expect(CONFIG_DEFINITIONS.filter(isManagedKey)).toHaveLength(17);
        expect(stripped).toEqual(withMetadata);
      },
    );

    /*
     * The managed bounds (50 hints, title 100, description 500) apply only to
     * published values; environment admission keeps its own rules.
     */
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
