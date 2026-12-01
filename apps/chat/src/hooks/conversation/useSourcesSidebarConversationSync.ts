import type { Conversation } from '@epam/ai-dial-chat-shared';
import { useEffect } from 'react';
import { useSourcesSidebar } from '../../context/SourcesSidebarContext';

interface Params {
  conversation: Conversation | null;
}

/**
 * Publishes the open conversation's messages and model id to the sources
 * sidebar, and closes and clears the sidebar only when `ConversationPage`
 * unmounts, so a message mutation never closes it.
 */
export const useSourcesSidebarConversationSync = ({
  conversation,
}: Params): void => {
  const {
    handleClose: handleCloseSourcesSidebar,
    setMessages,
    setConversationModelId,
  } = useSourcesSidebar();

  useEffect(() => {
    setMessages(conversation?.messages ?? []);
    setConversationModelId(
      conversation?.assistantModelId || conversation?.model.id,
    );
  }, [
    conversation?.messages,
    conversation?.assistantModelId,
    conversation?.model.id,
    setMessages,
    setConversationModelId,
  ]);

  /*
   * Cleanup must run only on unmount. Both callbacks are stable, so keeping
   * `conversation?.messages` out of the deps stops the sources sidebar from
   * closing on every message mutation (stream chunk, the post-stream
   * conversation refetch, send, regenerate, edit, delete, status message).
   * Resets within `/conversations/*` are owned by
   * `useCloseSourcesSidebarOnSubjectChange` (mounted in the sources panel),
   * which closes the sidebar only when its subject changes — not on every
   * conversation-id change, so switching between runs of the same task keeps
   * it open ([#8840](https://github.com/epam/ai-dial-chat/issues/8840)).
   */
  useEffect(
    () => () => {
      handleCloseSourcesSidebar();
      setMessages([]);
      setConversationModelId(undefined);
    },
    [handleCloseSourcesSidebar, setMessages, setConversationModelId],
  );
};
