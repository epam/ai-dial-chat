import {
  createConversation,
  deleteConversation,
  saveConversation,
} from '../../server-api/conversations.api';

/** The app preview chat's conversation requests. */
export interface AppPreviewConversationRequests {
  /** Creates the preview conversation with its first message. */
  createConversation: typeof createConversation;
  /** Saves the preview conversation. */
  saveConversation: typeof saveConversation;
  /** Deletes the preview conversation (best-effort cleanup on exit). */
  deleteConversation: typeof deleteConversation;
}

/* Stateless, so one object for every render. */
const APP_PREVIEW_CONVERSATION_REQUESTS: AppPreviewConversationRequests = {
  createConversation,
  saveConversation,
  deleteConversation,
};

/**
 * The conversation requests the app preview chat runs around its throwaway
 * conversation, so the preview never imports `server-api`. Stable.
 */
export const useAppPreviewConversationRequests =
  (): AppPreviewConversationRequests => APP_PREVIEW_CONVERSATION_REQUESTS;
