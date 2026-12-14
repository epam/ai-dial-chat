import type { OrchestratorModelOption } from '@epam/ai-dial-chat-shared';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  DeploymentSelectorI18nKeys,
} from '../../constants/translation-keys';

interface Params {
  isLoading: boolean;
  error: unknown;
  itemCount: number;
  /** Display name of the currently selected deployment, used to build `agentModelTooltip`. */
  selectedDeploymentName?: string;
  /** The selected deployment's orchestrator model choices, when it offers two or more. */
  orchestratorModelOptions?: OrchestratorModelOption[];
  /** The orchestrator model id currently picked for the selected deployment. */
  selectedOrchestratorModelId?: string;
}

export interface ModelSelectorLabels {
  ariaLabel: string;
  loading: string | undefined;
  error: string | undefined;
  empty: string | undefined;
  searchPlaceholder: string;
  closeLabel: string;
  unavailableTooltip: string;
  /** Title of the model currently picked for the selected agent, or `undefined` when none is picked. */
  pickedModelLabel: string | undefined;
  /** Translated `"Agent: <name> / Model: <model>"` tooltip, or `undefined` when there is no pick. */
  agentModelTooltip: string | undefined;
  useWithLabel: string;
  backLabel: string;
}

export const useModelSelectorLabels = ({
  isLoading,
  error,
  itemCount,
  selectedDeploymentName,
  orchestratorModelOptions,
  selectedOrchestratorModelId,
}: Params): ModelSelectorLabels => {
  const { t } = useTranslation();

  return useMemo(() => {
    const pickedOption = orchestratorModelOptions?.find(
      (option) => option.const === selectedOrchestratorModelId,
    );

    return {
      ariaLabel: t(DeploymentSelectorI18nKeys.AriaLabel),
      loading: isLoading ? t(DeploymentSelectorI18nKeys.Loading) : undefined,
      error: error ? t(DeploymentSelectorI18nKeys.Error) : undefined,
      empty:
        !isLoading && !error && itemCount === 0
          ? t(DeploymentSelectorI18nKeys.Empty)
          : undefined,
      searchPlaceholder: t(BasicI18nKeys.SearchPlaceholder),
      closeLabel: t(DeploymentSelectorI18nKeys.CloseLabel),
      unavailableTooltip: t(DeploymentSelectorI18nKeys.UnavailableTooltip),
      pickedModelLabel: pickedOption?.title,
      agentModelTooltip:
        pickedOption && selectedDeploymentName
          ? t(DeploymentSelectorI18nKeys.AgentModelTooltip, {
              agentName: selectedDeploymentName,
              modelName: pickedOption.title,
            })
          : undefined,
      useWithLabel: t(DeploymentSelectorI18nKeys.UseWithLabel),
      backLabel: t(ButtonsI18nKeys.Back),
    };
  }, [
    t,
    isLoading,
    error,
    itemCount,
    selectedDeploymentName,
    orchestratorModelOptions,
    selectedOrchestratorModelId,
  ]);
};
