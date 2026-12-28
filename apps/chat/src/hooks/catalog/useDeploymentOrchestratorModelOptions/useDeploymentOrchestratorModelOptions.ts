import {
  getOrchestratorModelDefault,
  getOrchestratorModelOptions,
} from '@epam/ai-dial-chat-hooks/conversation';
import { getApiErrorStatus } from '@epam/ai-dial-chat-hooks/utils';
import type { OrchestratorModelOption } from '@epam/ai-dial-chat-shared';
import { useEffect, useRef, useState } from 'react';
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
  const inFlightDeploymentIdsRef = useRef(new Set<string>());
  const failedDeploymentIdsRef = useRef(new Set<string>());
  const wasEnabledRef = useRef(false);
  const [optionsByDeploymentId, setOptionsByDeploymentId] = useState<
    Record<string, OrchestratorModelEntry>
  >({});

  useEffect(() => {
    if (!isEnabled) {
      failedDeploymentIdsRef.current.clear();
      wasEnabledRef.current = false;
      return undefined;
    }

    if (!wasEnabledRef.current) {
      failedDeploymentIdsRef.current.clear();
      wasEnabledRef.current = true;
    }

    deploymentIds.forEach((deploymentId) => {
      if (
        optionsByDeploymentId[deploymentId] ||
        inFlightDeploymentIdsRef.current.has(deploymentId) ||
        failedDeploymentIdsRef.current.has(deploymentId)
      ) {
        return;
      }

      inFlightDeploymentIdsRef.current.add(deploymentId);
      const loadConfiguration = async () => {
        try {
          const schema = await getDeploymentConfiguration(deploymentId);
          setOptionsByDeploymentId((previous) =>
            previous[deploymentId]
              ? previous
              : {
                  ...previous,
                  [deploymentId]: {
                    options: getOrchestratorModelOptions(schema),
                    defaultId: getOrchestratorModelDefault(schema),
                  },
                },
          );
        } catch (error) {
          if (getApiErrorStatus(error) === 404) {
            setOptionsByDeploymentId((previous) =>
              previous[deploymentId]
                ? previous
                : {
                    ...previous,
                    [deploymentId]: EMPTY_ORCHESTRATOR_MODEL_ENTRY,
                  },
            );
          } else {
            failedDeploymentIdsRef.current.add(deploymentId);
          }
        } finally {
          inFlightDeploymentIdsRef.current.delete(deploymentId);
        }
      };

      void loadConfiguration();
    });
  }, [deploymentIds, isEnabled, optionsByDeploymentId]);

  return optionsByDeploymentId;
};
