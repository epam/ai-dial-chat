import {
  getCustomFieldsToolSyncKey,
  getLatestToolConfiguration,
  type UseToolsMenuResult,
} from '@epam/ai-dial-chat-hooks';
import type {
  Conversation,
  DeploymentConfigurationSchema,
  Message,
} from '@epam/ai-dial-chat-shared';
import { useCallback, useEffect, useRef } from 'react';

interface Params {
  conversationId: string | undefined;
  conversation: Conversation | null;
  /** The deployment's tool ids, memoised by value. */
  toolIds: string[];
  /** The selected deployment's configuration schema, used to validate message values. */
  deploymentConfiguration: DeploymentConfigurationSchema | null;
  restoreToolConfiguration: UseToolsMenuResult['restoreToolConfiguration'];
}

/**
 * Keeps the tool toggles of `ConversationPage` in step with the open
 * conversation: restores the saved tool configuration once per loaded
 * conversation, then applies each new value an assistant message's
 * `custom_fields.configuration` sends exactly once, so a toggle the user
 * flips afterwards survives re-renders.
 * @returns the load-time restore step `useConversationLoader` calls for a loaded conversation
 */
export const useCustomFieldsToolSync = ({
  conversationId,
  conversation,
  toolIds,
  deploymentConfiguration,
  restoreToolConfiguration,
}: Params): ((
  id: string,
  messages: Message[],
  deploymentId: string | null,
) => void) => {
  const restoredToolConfigIdRef = useRef<string | null>(null);
  /* Key of the last assistant `custom_fields.configuration` tool values applied to the toggles. */
  const appliedCustomFieldsKeyRef = useRef<string | null>(null);
  /* Read by the load-time restore without making it depend on the tool list. */
  const toolIdsRef = useRef(toolIds);
  useEffect(() => {
    toolIdsRef.current = toolIds;
  }, [toolIds]);

  /*
   * A DIAL app can switch a tool toggle per assistant message through its
   * `custom_fields.configuration` (e.g. `deep_research` on while a run
   * streams, off with the final report). Each distinct value is applied once,
   * so a toggle the user flips afterwards survives re-renders until the app
   * sends a new value. Waits for the load-time restore of this id: until then
   * `conversation` may still hold the previous conversation's messages.
   */
  useEffect(() => {
    if (!conversationId || !conversation) return;
    if (restoredToolConfigIdRef.current !== conversationId) return;
    const sync = getCustomFieldsToolSyncKey(
      conversationId,
      conversation.messages,
      toolIds,
      deploymentConfiguration,
    );
    if (!sync || sync.key === appliedCustomFieldsKeyRef.current) return;
    appliedCustomFieldsKeyRef.current = sync.key;
    restoreToolConfiguration(sync.values);
  }, [
    conversation,
    conversationId,
    restoreToolConfiguration,
    toolIds,
    deploymentConfiguration,
  ]);

  return useCallback(
    (id: string, messages: Message[], deploymentId: string | null) => {
      if (restoredToolConfigIdRef.current !== id) {
        restoredToolConfigIdRef.current = id;
        restoreToolConfiguration(
          getLatestToolConfiguration(messages, deploymentConfiguration),
          deploymentId,
        );
        appliedCustomFieldsKeyRef.current =
          getCustomFieldsToolSyncKey(
            id,
            messages,
            toolIdsRef.current,
            deploymentConfiguration,
          )?.key ?? null;
      }
    },
    [restoreToolConfiguration, deploymentConfiguration],
  );
};
