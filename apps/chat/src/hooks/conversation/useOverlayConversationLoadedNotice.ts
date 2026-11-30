import type { Conversation } from '@epam/ai-dial-chat-shared';
import { useEffect, useRef } from 'react';
import type { useOptionalOverlay } from '../../context/overlay/OverlayContext';

interface Params {
  /** The page's `useOptionalOverlay()` value; `undefined` outside overlay mode. */
  overlay: ReturnType<typeof useOptionalOverlay>;
  isFetching: boolean;
  conversation: Conversation | null;
  conversationId: string | undefined;
}

/**
 * Tells the overlay host once per conversation id that `ConversationPage` has
 * finished loading it, so the host's `conversationLoaded` event fires once and
 * not on every later re-render of the same conversation. No-op outside overlay
 * mode.
 */
export const useOverlayConversationLoadedNotice = ({
  overlay,
  isFetching,
  conversation,
  conversationId,
}: Params): void => {
  const notifiedLoadedConversationIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!overlay || isFetching || !conversation || !conversationId) return;
    if (notifiedLoadedConversationIdRef.current === conversationId) return;
    notifiedLoadedConversationIdRef.current = conversationId;
    overlay.notifyConversationLoaded();
  }, [overlay, isFetching, conversation, conversationId]);
};
