import { ConfigService } from '@nestjs/config';
import { type Mock, vi } from 'vitest';
import type { CatalogCreationRolesConfig } from '../../config/catalog-creation.types';
import { AppConfigService } from '../app-config.service';
import type { AppConfigEvalContext } from '../app-config.types';
import type { CompositeConfigProvider } from '../config-registry/composite-config.provider';
import { CONFIG_DEFINITIONS } from '../config-registry/config-registry.constants';
import { createInertManagedRuntime } from './managed-runtime/managed-runtime.fixtures';

/** The in-memory cache stub `makeService` hands to the service. */
export interface AppConfigServiceCacheStub {
  get: Mock<(key: string) => Promise<unknown>>;
  set: Mock<(key: string, value: unknown) => Promise<void>>;
}

/** A service under test together with the stubs it was built from. */
export interface AppConfigServiceHarness {
  service: AppConfigService;
  cacheManager: AppConfigServiceCacheStub;
  compositeProvider: CompositeConfigProvider;
}

export const ctx: AppConfigEvalContext = { appId: 'ai-dial-chat' };

// getClientConfig resolves exactly one definition per client-visible config key.
export const CLIENT_DEFINITIONS_COUNT = CONFIG_DEFINITIONS.filter(
  (def) => def.visibility === 'client',
).length;

export const makeService = (
  resolveImpl: (
    key: string,
    context?: AppConfigEvalContext,
  ) => Promise<unknown | undefined>,
  model?: string,
  catalogCreationRoles?: CatalogCreationRolesConfig,
  servedAppIds?: string[],
  modelCatalogApiKey?: string,
  onboardingHintExtraTargets?: string[],
): AppConfigServiceHarness => {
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
        ONBOARDING_HINT_EXTRA_TARGETS: onboardingHintExtraTargets,
      }),
      createInertManagedRuntime(),
    ),
    cacheManager,
    compositeProvider,
  };
};
