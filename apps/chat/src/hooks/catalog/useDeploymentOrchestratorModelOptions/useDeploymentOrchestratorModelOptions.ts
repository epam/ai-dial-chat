import {
  getOrchestratorModelDefault,
  getOrchestratorModelOptions,
} from '@epam/ai-dial-chat-hooks/conversation';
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
  const [optionsByDeploymentId, setOptionsByDeploymentId] = useState<
    Record<string, OrchestratorModelEntry>
  >({});

  useEffect(() => {
    if (!isEnabled) return undefined;

    deploymentIds.forEach((deploymentId) => {
      if (
        optionsByDeploymentId[deploymentId] ||
        inFlightDeploymentIdsRef.current.has(deploymentId)
      ) {
        return;
      }

      inFlightDeploymentIdsRef.current.add(deploymentId);
      void getDeploymentConfiguration(deploymentId)
        .then((schema) => {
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
        })
        .catch(() => {
          setOptionsByDeploymentId((previous) =>
            previous[deploymentId]
              ? previous
              : {
                  ...previous,
                  [deploymentId]: EMPTY_ORCHESTRATOR_MODEL_ENTRY,
                },
          );
        })
        .finally(() => {
          inFlightDeploymentIdsRef.current.delete(deploymentId);
        });
    });
  }, [deploymentIds, isEnabled, optionsByDeploymentId]);

  return optionsByDeploymentId;
};
