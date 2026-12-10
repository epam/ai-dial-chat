import type { Provider } from '@nestjs/common';
import { vi } from 'vitest';
import type { ProviderRegistryService } from '../../providers/provider-registry.service';
import type { RefreshService } from '../../refresh/refresh.service';
import { GenerationCredentialsService } from '../generation-credentials.service';

/** A registry whose providers never declare reusable refresh tokens. */
const nonRenewingRegistry = (): ProviderRegistryService =>
  ({
    getProvider: vi.fn(() => ({ config: { reusableRefreshToken: false } })),
  }) as unknown as ProviderRegistryService;

/**
 * A credentials service whose sessions never renew in-stream, for tests that do not
 * exercise renewal.
 * @param refresh - refresh service the renewal would call; never called by default
 * @param registry - provider registry that decides whether a session renews
 */
export const createGenerationCredentialsService = (
  refresh: Pick<RefreshService, 'refresh'> = { refresh: vi.fn() },
  registry: ProviderRegistryService = nonRenewingRegistry(),
): GenerationCredentialsService =>
  new GenerationCredentialsService(refresh as RefreshService, registry);

/** Provides {@link createGenerationCredentialsService} to a hand-built test module. */
export const generationCredentialsTestProvider: Provider = {
  provide: GenerationCredentialsService,
  useFactory: () => createGenerationCredentialsService(),
};
