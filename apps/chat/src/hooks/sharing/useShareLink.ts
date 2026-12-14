import {
  useShareLink as useShareLinkState,
  type UseShareLinkResult,
} from '@epam/ai-dial-chat-hooks/sharing';
import { shareApi } from '../../server-api/api-client';

/**
 * App-edge wrapper around the lib's `useShareLink`: supplies the app's
 * configured share client, so share popovers never import `server-api`.
 */
export const useShareLink = (itemId: string): UseShareLinkResult =>
  useShareLinkState(shareApi, itemId);
