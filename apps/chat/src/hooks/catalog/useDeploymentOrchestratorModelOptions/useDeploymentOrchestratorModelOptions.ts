import {
  getOrchestratorModelDefault,
  getOrchestratorModelOptions,
} from '@epam/ai-dial-chat-hooks/conversation';
import type { OrchestratorModelOption } from '@epam/ai-dial-chat-shared';
import { useEffect, useState } from 'react';
import { getDeploymentConfiguration } from '../../../server-api/deployments';

interface OrchestratorModelEntry {
  options: OrchestratorModelOption[];
  defaultId?: string;
}

const EMPTY_ORCHESTRATOR_MODEL_ENTRY: OrchestratorModelEntry = { options: [] };

/** Fetches the selector rows' schemas in an app hook so UI components stay outside the API boundary. */
export const useDeploymentOrchestratorModelOptions = (
  deploymentIds: string[],
  isEnabled: boolean,
): Record<string, OrchestratorModelEntry> => {
  const [optionsByDeploymentId, setOptionsByDeploymentId] = useState<
    Record<string, OrchestratorModelEntry>
  >({});

  useEffect(() => {
    if (!isEnabled) return undefined;

    let isCancelled = false;
    deploymentIds.forEach((deploymentId) => {
      const loadConfiguration = async () => {
        try {
          const schema = await getDeploymentConfiguration(deploymentId);
          if (isCancelled) return;
          setOptionsByDeploymentId((previous) => ({
            ...previous,
            [deploymentId]: {
              options: getOrchestratorModelOptions(schema),
              defaultId: getOrchestratorModelDefault(schema),
            },
          }));
        } catch {
          if (isCancelled) return;
          setOptionsByDeploymentId((previous) => ({
            ...previous,
            [deploymentId]: EMPTY_ORCHESTRATOR_MODEL_ENTRY,
          }));
        }
      };

      void loadConfiguration();
    });

    return () => {
      isCancelled = true;
    };
  }, [deploymentIds, isEnabled]);

  return optionsByDeploymentId;
};
