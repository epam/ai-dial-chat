import {
  createConversation,
  renameConversation,
  saveConversation,
} from '../../server-api/conversations.api';

/** The new-conversation route's requests. */
export interface ConversationRouteRequests {
  /** Creates a conversation with its first message. */
  createConversation: typeof createConversation;
  /** Renames a conversation (the isolated view's fixed name). */
  renameConversation: typeof renameConversation;
  /** Saves a conversation with its chat settings. */
  saveConversation: typeof saveConversation;
}

/* Stateless, so one object for every render. */
const CONVERSATION_ROUTE_REQUESTS: ConversationRouteRequests = {
  createConversation,
  renameConversation,
  saveConversation,
};

/**
 * The create, rename and save requests the new-conversation route runs
 * before it navigates to the new conversation, so the route never imports
 * `server-api`. Stable.
 */
export const useConversationRouteRequests = (): ConversationRouteRequests =>
  CONVERSATION_ROUTE_REQUESTS;
