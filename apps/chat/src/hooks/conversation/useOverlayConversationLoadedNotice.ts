import { useEffect, useRef } from 'react';
import type { useOptionalOverlay } from '../../context/overlay/OverlayContext';

interface Params {
  /** The page's `useOptionalOverlay()` value; `undefined` outside overlay mode. */
  overlay: ReturnType<typeof useOptionalOverlay>;
  /** The page's `isOpenConversationLoaded`: the shown conversation has finished loading for this route. */
  isOpenConversationLoaded: boolean;
  conversationId: string | undefined;
}

/**
 * Tells the overlay host once per conversation id that `ConversationPage` has
 * finished loading it, so the host's `conversationLoaded` event fires once and
 * not on every later re-render of the same conversation. It waits for
 * `isOpenConversationLoaded`, so the first commit after a route switch, which
 * still shows the previous conversation, does not report the new id as loaded.
 * No-op outside overlay mode.
 */
export const useOverlayConversationLoadedNotice = ({
  overlay,
  isOpenConversationLoaded,
  conversationId,
}: Params): void => {
  const notifiedLoadedConversationIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!overlay || !isOpenConversationLoaded || !conversationId) return;
    if (notifiedLoadedConversationIdRef.current === conversationId) return;
    notifiedLoadedConversationIdRef.current = conversationId;
    overlay.notifyConversationLoaded();
  }, [overlay, isOpenConversationLoaded, conversationId]);
};
