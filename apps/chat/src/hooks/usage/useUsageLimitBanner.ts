import {
  useUsageLimitBanner as useUsageLimitBannerState,
  type UseUsageLimitBannerOptions,
  type UseUsageLimitBannerResult,
} from '@epam/ai-dial-chat-hooks/usage-limits';
import { getDeploymentUsage } from '../../server-api/deployment-limits';
import { getUserUsage } from '../../server-api/user-limits';

/** Options of the app's `useUsageLimitBanner`: the lib's, without the two requests. */
export type UsageLimitBannerOptions = Omit<
  UseUsageLimitBannerOptions,
  'getDeploymentUsage' | 'getAccountUsage'
>;

/**
 * App-edge wrapper around the lib's `useUsageLimitBanner`: supplies the
 * deployment's own usage and the account usage, each from the endpoint that
 * scopes it, so the banner never imports `server-api`.
 */
export const useUsageLimitBanner = (
  options: UsageLimitBannerOptions,
): UseUsageLimitBannerResult =>
  useUsageLimitBannerState({
    ...options,
    getDeploymentUsage,
    getAccountUsage: getUserUsage,
  });
