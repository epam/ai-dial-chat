import {
  createOAuthCallbackExchange,
  useOAuthCallbackCompletion as useOAuthCallbackCompletionState,
} from '@epam/ai-dial-chat-hooks/oauth';
import { signInExternalService } from '../../server-api/external-services';
import { signInOfflineCredentials } from '../../server-api/offline-credentials';
import { loginToolset } from '../../server-api/toolsets';

/* Stateless, so built once rather than per render. */
const exchange = createOAuthCallbackExchange({
  loginToolset,
  signInExternalService,
  signInOfflineCredentials,
});

/** Options of the app's `useOAuthCallbackCompletion`: the lib's, without the code exchange. */
export type OAuthCallbackCompletionOptions = Omit<
  Parameters<typeof useOAuthCallbackCompletionState>[0],
  'exchange'
>;

/**
 * App-edge wrapper around the lib's `useOAuthCallbackCompletion`: supplies
 * the exchange that sends the authorization code to the sign-in call for the
 * stored resource kind (toolset, external service or offline credentials),
 * so the callback page never imports `server-api`.
 */
export const useOAuthCallbackCompletion = (
  options: OAuthCallbackCompletionOptions,
): ReturnType<typeof useOAuthCallbackCompletionState> =>
  useOAuthCallbackCompletionState({ ...options, exchange });
