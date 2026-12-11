import {
  type ConversationDataSource,
  shouldWatchForDisplayNameUpdate,
} from '@epam/ai-dial-chat-hooks/conversation';
import type { Conversation } from '@epam/ai-dial-chat-shared';
import {
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
  useEffect,
  useRef,
} from 'react';

interface Params {
  conversationId: string | undefined;
  conversation: Conversation | null;
  /** The page's `isOpenConversationLoaded`: the shown conversation has finished loading for this route. */
  isOpenConversationLoaded: boolean;
  /** The data source's `watchTitle`. */
  watchForDisplayNameUpdate: ConversationDataSource['watchTitle'];
  setConversation: Dispatch<SetStateAction<Conversation | null>>;
  conversationRef: MutableRefObject<Conversation | null>;
}

/**
 * Watches for the LLM-generated name of a conversation that is still waiting
 * for one and applies it to `ConversationPage`'s state and ref. One watch runs
 * per conversation id and message count, and the last one is stopped on
 * unmount. It waits for `isOpenConversationLoaded`, so a route switch stops the
 * previous conversation's watch and never starts one for the new id with the
 * previous conversation's name.
 */
export const useConversationDisplayNameWatch = ({
  conversationId,
  conversation,
  isOpenConversationLoaded,
  watchForDisplayNameUpdate,
  setConversation,
  conversationRef,
}: Params): void => {
  const displayNameWatchCleanupRef = useRef<(() => void) | null>(null);
  const displayNameWatchKeyRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      displayNameWatchCleanupRef.current?.();
    };
  }, []);

  const messageCount = conversation?.messages.length ?? 0;
  const conversationName = conversation?.name ?? '';

  useEffect(() => {
    if (
      !conversationId ||
      !conversation ||
      !isOpenConversationLoaded ||
      !shouldWatchForDisplayNameUpdate(conversation)
    ) {
      displayNameWatchKeyRef.current = null;
      displayNameWatchCleanupRef.current?.();
      displayNameWatchCleanupRef.current = null;
      return;
    }

    const watchKey = `${conversationId}:${messageCount}`;
    if (displayNameWatchKeyRef.current === watchKey) return;
    displayNameWatchKeyRef.current = watchKey;

    displayNameWatchCleanupRef.current?.();
    displayNameWatchCleanupRef.current = watchForDisplayNameUpdate(
      conversationId,
      conversationName,
      (title) => {
        setConversation((prev) =>
          prev
            ? ({ ...prev, name: title, llmNamingDone: true } as Conversation)
            : prev,
        );
        if (conversationRef.current) {
          conversationRef.current = {
            ...conversationRef.current,
            name: title,
            llmNamingDone: true,
          } as Conversation;
        }
        displayNameWatchCleanupRef.current = null;
      },
    );
  }, [
    conversation,
    conversationId,
    isOpenConversationLoaded,
    conversationName,
    messageCount,
    watchForDisplayNameUpdate,
    /* The page's `useState` setter and `useRef`: stable, so they never re-run the watch. */
    setConversation,
    conversationRef,
  ]);
};
