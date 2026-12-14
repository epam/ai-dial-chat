import {
  useConversationHandlers as useConversationHandlersState,
  type UseConversationHandlersParams,
  type UseConversationHandlersResult,
} from '@epam/ai-dial-chat-hooks/conversation';
import {
  conversationsApi as configuredConversationsApi,
  filesApi,
  rateApi,
} from '../../server-api/api-client';

/** Parameters of the app's `useConversationHandlers`: the lib's, without the files and rate clients; `conversationsApi` defaults to the app's configured client. */
export type ConversationHandlersParams = Omit<
  UseConversationHandlersParams,
  'filesApi' | 'rateApi' | 'conversationsApi'
> &
  Partial<Pick<UseConversationHandlersParams, 'conversationsApi'>>;

/**
 * App-edge wrapper around the lib's `useConversationHandlers`: supplies the
 * app's configured files and rate clients, and its conversations client
 * unless the caller passes one (a regular conversation passes its data
 * source's), so conversation views never import `server-api`.
 */
export const useConversationHandlers = ({
  conversationsApi = configuredConversationsApi,
  ...params
}: ConversationHandlersParams): UseConversationHandlersResult =>
  useConversationHandlersState({
    ...params,
    conversationsApi,
    filesApi,
    rateApi,
  });
