import {
  useAcceptShareInvitation as useAcceptShareInvitationState,
  type UseAcceptShareInvitationOptions,
} from '@epam/ai-dial-chat-hooks/sharing';
import { acceptInvitation } from '../../server-api/share.api';

/** Options of the app's `useAcceptShareInvitation`: the lib's, without the request. */
export type AcceptShareInvitationOptions = Omit<
  UseAcceptShareInvitationOptions,
  'acceptInvitation'
>;

/**
 * App-edge wrapper around the lib's `useAcceptShareInvitation`: supplies the
 * app's `acceptInvitation` request, so the invitation page never imports
 * `server-api`.
 */
export const useAcceptShareInvitation = (
  options: AcceptShareInvitationOptions,
): void => useAcceptShareInvitationState({ ...options, acceptInvitation });
