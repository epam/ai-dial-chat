import {
  useApplicationCredentialActions as useApplicationCredentialActionsState,
  type UseApplicationCredentialActionsParams,
  type UseApplicationCredentialActionsResult,
} from '@epam/ai-dial-chat-hooks/catalog';
import { signOutExternalService } from '../../server-api/external-services';

/** Parameters of the app's `useApplicationCredentialActions`: the lib's, without the sign-out request. */
export type ApplicationCredentialActionsParams = Omit<
  UseApplicationCredentialActionsParams,
  'signOutExternalService'
>;

/**
 * App-edge wrapper around the lib's `useApplicationCredentialActions`:
 * supplies the app's `signOutExternalService` request, so the credentials
 * forms never import `server-api`.
 */
export const useApplicationCredentialActions = (
  params: ApplicationCredentialActionsParams,
): UseApplicationCredentialActionsResult =>
  useApplicationCredentialActionsState({ ...params, signOutExternalService });
