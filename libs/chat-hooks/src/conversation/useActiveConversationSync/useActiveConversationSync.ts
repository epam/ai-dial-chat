import type { ConversationListItemDto } from '@epam/ai-dial-chat-api-client';
import { useEffect, useMemo, useRef } from 'react';

/** Parameters for `useActiveConversationSync`. */
export interface UseActiveConversationSyncParams {
  /**
   * The raw context id of the currently active conversation, as tracked by
   * the host app. `undefined` when no conversation is active.
   */
  activeConversationId: string | undefined;
  /** Raw conversation list from the API. */
  items: ConversationListItemDto[];
  /** Refetches the full conversation list. */
  refreshConversations: () => Promise<void>;
  /** Marks a scheduler-created conversation as viewed by raw context id. */
  markConversationViewed: (id: string) => Promise<void>;
  /**
   * Returns `true` when two raw context ids refer to the same conversation
   * despite possible encoding differences. App-specific. It is only called with
   * raw ids (list item ids and `activeConversationId`), never with the
   * panel-space id, which may already be decoded.
   */
  conversationIdsMatch: (a: string, b: string) => boolean;
  /** Converts a raw context id to the panel-space id. App-specific. */
  toPanelConversationId: (id: string) => string;
  /** Whether the active listed conversation should be marked viewed. Defaults to marking every one. */
  shouldMarkViewed?: (item: ConversationListItemDto) => boolean;
}

/**
 * Synchronises the active conversation with the conversation list and returns
 * the panel-space id of the active conversation, or `undefined` when none is active.
 *
 * Side effects:
 * 1. If the active conversation is not present in the list, requests a
 *    refresh. The list and refresh callback are intentionally excluded from
 *    the dependency array to avoid a refresh-loop on every list update.
 * 2. Marks the active conversation as viewed when its matching identity becomes
 *    available and `shouldMarkViewed` accepts it. List refreshes and persistence rollback do not retry the write.
 */
export const useActiveConversationSync = ({
  activeConversationId,
  items,
  refreshConversations,
  markConversationViewed,
  conversationIdsMatch,
  toPanelConversationId,
  shouldMarkViewed,
}: UseActiveConversationSyncParams): string | undefined => {
  const panelActiveConversationId = useMemo(
    () =>
      activeConversationId
        ? toPanelConversationId(activeConversationId)
        : undefined,
    [activeConversationId, toPanelConversationId],
  );

  /*
   * Effect 1: refresh if the active conversation is missing from the list.
   * List ids are matched against the raw active id: the panel-space id is
   * already decoded, and decoding it again would miss a name that literally
   * contains a percent escape.
   */
  useEffect(() => {
    if (!activeConversationId) return;
    const isListed = items.some((item) =>
      conversationIdsMatch(item.id, activeConversationId),
    );
    if (!isListed) void refreshConversations();
    /*
     * Intentionally not including items or refreshConversations in the
     * dependency array to avoid re-triggering on every list update.
     */
  }, [activeConversationId, conversationIdsMatch]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeItem = activeConversationId
    ? items.find((item) => conversationIdsMatch(item.id, activeConversationId))
    : undefined;
  const activeItemId = activeItem?.id;
  const isMarkable =
    activeItem != null && (shouldMarkViewed?.(activeItem) ?? true);

  /*
   * Persist once per matching active identity, including late-loaded metadata.
   * A rollback changes the list, but must not cause an automatic retry loop —
   * nor may `shouldMarkViewed` flipping back and forth for the same identity.
   */
  const markedIdentityRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!panelActiveConversationId || !activeItemId) {
      markedIdentityRef.current = undefined;
      return;
    }
    if (!isMarkable) return;
    const identity = `${panelActiveConversationId}\u0000${activeItemId}`;
    if (markedIdentityRef.current === identity) return;
    markedIdentityRef.current = identity;
    void markConversationViewed(activeItemId);
  }, [
    panelActiveConversationId,
    activeItemId,
    isMarkable,
    markConversationViewed,
  ]);

  return panelActiveConversationId;
};
