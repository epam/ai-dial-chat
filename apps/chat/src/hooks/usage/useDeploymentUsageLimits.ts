import {
  useDeploymentUsageLimits as useDeploymentUsageLimitsState,
  type UsageLimitsApi,
  type UseDeploymentUsageLimitsResult,
} from '@epam/ai-dial-chat-hooks/usage-limits';
import { getDeploymentUsage } from '../../server-api/deployment-limits';
import { getUserUsage } from '../../server-api/user-limits';

/*
 * The deployment's own token stats and the account's cost budget, each from
 * the endpoint that scopes it; `/limits` would count an agent's spend twice.
 */
const USAGE_LIMITS_API: UsageLimitsApi = {
  getDeploymentUsage,
  getAccountUsage: getUserUsage,
};

/**
 * App-edge wrapper around the lib's `useDeploymentUsageLimits`: supplies the
 * app's usage requests, so the limits control never imports `server-api`.
 */
export const useDeploymentUsageLimits = (
  deploymentId: string | undefined,
): UseDeploymentUsageLimitsResult =>
  useDeploymentUsageLimitsState(deploymentId, USAGE_LIMITS_API);
