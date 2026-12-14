import {
  useUsageData as useUsageDataState,
  type UseUsageDataResult,
} from '@epam/ai-dial-chat-hooks/utils';
import { getUserUsage } from '../../server-api/user-limits';

/**
 * App-edge wrapper around the lib's `useUsageData`: supplies the account
 * usage request, so the Usage tab never imports `server-api`.
 */
export const useUsageData = (
  enabled = true,
  refreshToken = 0,
): UseUsageDataResult => useUsageDataState(getUserUsage, enabled, refreshToken);
