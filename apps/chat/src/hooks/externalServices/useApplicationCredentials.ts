import {
  useApplicationCredentials as useApplicationCredentialsState,
  type UseApplicationCredentialsParams,
} from '@epam/ai-dial-chat-hooks/catalog';
import {
  externalServicesApi,
  offlineCredentialsApi,
} from '../../server-api/api-client';

/**
 * App-edge wrapper around the lib's `useApplicationCredentials`: supplies the
 * app's configured external-services and offline-credentials clients, so the
 * credentials forms never import `server-api`.
 */
export const useApplicationCredentials = (
  appId: UseApplicationCredentialsParams['appId'],
): ReturnType<typeof useApplicationCredentialsState> =>
  useApplicationCredentialsState({
    appId,
    externalServicesClient: externalServicesApi,
    offlineCredentialsClient: offlineCredentialsApi,
  });
