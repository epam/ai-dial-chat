import {
  getFormSchemaToolSyncKey,
  getLatestToolConfiguration,
  type UseToolsMenuResult,
} from '@epam/ai-dial-chat-hooks/conversation';
import type { Conversation, Message } from '@epam/ai-dial-chat-shared';
import { useCallback, useEffect, useRef } from 'react';

interface Params {
  conversationId: string | undefined;
  conversation: Conversation | null;
  /** The deployment's tool ids, memoised by value. */
  toolIds: string[];
  restoreToolConfiguration: UseToolsMenuResult['restoreToolConfiguration'];
}

/**
 * Keeps the tool toggles of `ConversationPage` in step with the open
 * conversation: restores the saved tool configuration once per loaded
 * conversation, then applies each new value an assistant `form_schema` sends
 * exactly once, so a toggle the user flips afterwards survives re-renders.
 * @returns the load-time restore step `useConversationLoader` calls for a loaded conversation
 */
export const useFormSchemaToolSync = ({
  conversationId,
  conversation,
  toolIds,
  restoreToolConfiguration,
}: Params): ((id: string, messages: Message[]) => void) => {
  const restoredToolConfigIdRef = useRef<string | null>(null);
  /* Key of the last assistant `form_schema` tool values applied to the toggles. */
  const appliedFormSchemaKeyRef = useRef<string | null>(null);
  /* Read by the load-time restore without making it depend on the tool list. */
  const toolIdsRef = useRef(toolIds);
  useEffect(() => {
    toolIdsRef.current = toolIds;
  }, [toolIds]);

  /*
   * A DIAL app can switch a tool toggle per assistant message through its
   * `form_schema` (e.g. `deep_research` on while a run streams, off with the
   * final report). Each distinct value is applied once, so a toggle the user
   * flips afterwards survives re-renders until the app sends a new value.
   * Waits for the load-time restore of this id: until then `conversation`
   * may still hold the previous conversation's messages.
   */
  useEffect(() => {
    if (!conversationId || !conversation) return;
    if (restoredToolConfigIdRef.current !== conversationId) return;
    const sync = getFormSchemaToolSyncKey(
      conversationId,
      conversation.messages,
      toolIds,
    );
    if (!sync || sync.key === appliedFormSchemaKeyRef.current) return;
    appliedFormSchemaKeyRef.current = sync.key;
    restoreToolConfiguration(sync.values);
  }, [conversation, conversationId, restoreToolConfiguration, toolIds]);

  return useCallback(
    (id: string, messages: Message[]) => {
      if (restoredToolConfigIdRef.current !== id) {
        restoredToolConfigIdRef.current = id;
        restoreToolConfiguration(getLatestToolConfiguration(messages));
        appliedFormSchemaKeyRef.current =
          getFormSchemaToolSyncKey(id, messages, toolIdsRef.current)?.key ??
          null;
      }
    },
    [restoreToolConfiguration],
  );
};
