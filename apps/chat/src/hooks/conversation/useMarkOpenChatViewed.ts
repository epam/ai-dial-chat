import type { ConversationListSync } from '@epam/ai-dial-chat-hooks';
import type { Conversation } from '@epam/ai-dial-chat-shared';
import { useEffect, useMemo } from 'react';
import type { useConversations } from '../../context/ConversationsContext';
import { conversationIdsMatch } from '../../utils/conversation-id-match';

interface Params {
  conversationId: string | undefined;
  /** The conversation list rows; the open chat's row says whether it is unread. */
  conversations: ReturnType<typeof useConversations>['conversations'];
  /** The data source's `listSync.shouldMarkOpenChatViewed`: marks the chat viewed even without an unread row. */
  shouldMarkOpenChatViewed: ConversationListSync['shouldMarkOpenChatViewed'];
  isFetching: boolean;
  conversation: Conversation | null;
  /** The route id the shown conversation was applied for. */
  loadedConversationId: string | undefined;
  isStreaming: boolean;
  hasConversationReloadError: boolean;
  markConversationViewed: ConversationListSync['markViewed'];
}

/**
 * Marks the chat `ConversationPage` shows as viewed once it has loaded and
 * nothing is generating for it, so leaving a chat mid-stream keeps it unread
 * and watching the answer to the end marks it read.
 */
export const useMarkOpenChatViewed = ({
  conversationId,
  conversations,
  shouldMarkOpenChatViewed,
  isFetching,
  conversation,
  loadedConversationId,
  isStreaming,
  hasConversationReloadError,
  markConversationViewed,
}: Params): void => {
  /*
   * An open regular chat is read once nothing is generating for it. The panel's
   * active-conversation sync cannot own this: it fires on every re-entry into a
   * chat and cannot tell that the answer is still being produced, so a mark
   * written then would hide the dot for good. `isStreaming` is the right
   * signal once the conversation has loaded: coming back to a generating chat
   * resumes it in the same batch that applies the loaded conversation, so
   * there is no loaded render with the stream still unflagged. The effect
   * re-runs when the stream ends, so watching it to the end marks the chat
   * read; leaving first never marks it, and the chat stays unread.
   */
  const isOpenChatUnread = useMemo(() => {
    if (shouldMarkOpenChatViewed) return true;
    const openRow = conversationId
      ? conversations.find((c) => conversationIdsMatch(c.id, conversationId))
      : undefined;
    return !!openRow && !openRow.isScheduledTask && !!openRow.isUnread;
  }, [conversations, conversationId, shouldMarkOpenChatViewed]);
  const isOpenChatLoaded =
    !isFetching && !!conversation && loadedConversationId === conversationId;
  /*
   * A recovery that failed (attach, watch and the final reload) also ends with
   * `isStreaming` false, but only the placeholder is shown: the answer was not
   * seen, so the chat stays unread until a retry succeeds and clears the error.
   *
   * A failed viewed write is not retried by this effect on its own: the context
   * keeps the chat read locally, so the effect runs again only when a later list
   * reports it unread. That is at most one request per list refresh, and a
   * backend that keeps failing this write fails the list itself as well.
   */
  const isRecoveryFailed = hasConversationReloadError;
  useEffect(() => {
    if (
      conversationId &&
      isOpenChatLoaded &&
      isOpenChatUnread &&
      !isStreaming &&
      !isRecoveryFailed
    )
      void markConversationViewed(conversationId);
  }, [
    conversationId,
    isOpenChatLoaded,
    isOpenChatUnread,
    isStreaming,
    isRecoveryFailed,
    markConversationViewed,
  ]);
};
