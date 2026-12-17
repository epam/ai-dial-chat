import {
  getLastDeploymentId,
  getLatestOrchestratorModelSelection,
  ORCHESTRATOR_MODEL_PROPERTY_KEY,
  type UseOrchestratorModelPickerResult,
} from '@epam/ai-dial-chat-hooks/conversation';
import type { Message } from '@epam/ai-dial-chat-shared';
import { useCallback, useRef } from 'react';

interface Params {
  restoreOrchestratorModelSelection: UseOrchestratorModelPickerResult['restoreOrchestratorModelSelection'];
}

/**
 * Restores the orchestrator model pick once per loaded conversation id, from
 * the `orchestrator_model` value stored on the conversation's last user
 * message, mirroring `useFormSchemaToolSync`'s load-time restore step.
 * @returns the load-time restore step `useConversationLoader` calls for a loaded conversation
 */
export const useOrchestratorModelSync = ({
  restoreOrchestratorModelSelection,
}: Params): ((
  id: string,
  messages: Message[],
  deploymentId?: string,
  orchestratorModelId?: string,
) => void) => {
  const restoredIdRef = useRef<string | null>(null);

  return useCallback(
    (
      id: string,
      messages: Message[],
      deploymentId?: string,
      orchestratorModelId?: string,
    ) => {
      if (restoredIdRef.current === id) return;
      restoredIdRef.current = id;
      const configurationValue = getLatestOrchestratorModelSelection(messages);
      restoreOrchestratorModelSelection(
        orchestratorModelId
          ? {
              ...configurationValue,
              [ORCHESTRATOR_MODEL_PROPERTY_KEY]: orchestratorModelId,
            }
          : configurationValue,
        deploymentId ?? getLastDeploymentId(messages) ?? undefined,
      );
    },
    [restoreOrchestratorModelSelection],
  );
};
