import type {
  DeploymentConfigurationSchema,
  OrchestratorModelOption,
} from '@epam/ai-dial-chat-shared';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  getOrchestratorModelDefault,
  getOrchestratorModelOptions,
  ORCHESTRATOR_MODEL_PROPERTY_KEY,
} from '../conversation/orchestrator-model-option';

/** Host-supplied inputs to {@link useOrchestratorModelPicker}. */
export interface UseOrchestratorModelPickerParams {
  /** Id of the currently selected deployment, or `null` when none is selected. */
  selectedItemId: string | null;
  /** JSON-schema configuration for the selected deployment, or `null` when none. */
  selectedDeploymentConfiguration: DeploymentConfigurationSchema | null;
  /** Whether the selected deployment's configuration request has settled, including failure. Defaults to whether a schema is present. */
  isSelectedDeploymentConfigurationSettled?: boolean;
}

/** Result returned by {@link useOrchestratorModelPicker}. */
export interface UseOrchestratorModelPickerResult {
  /** The deployment's orchestrator model options, empty when it offers none. */
  orchestratorModelOptions: OrchestratorModelOption[];
  /** The currently picked option id, or `undefined` when the deployment offers no options. */
  selectedOrchestratorModelId: string | undefined;
  /** Sets the current pick; ignores an id that is not one of `orchestratorModelOptions`. */
  onOrchestratorModelChange: (modelId: string) => void;
  /** `{ orchestrator_model: <pick> }` for inclusion in a completion request, `undefined` when the deployment has no options. */
  orchestratorModelConfigurationValue:
    Record<'orchestrator_model', string> | undefined;
  /** Restores the pick from a persisted configuration value record. */
  restoreOrchestratorModelSelection: (
    configurationValue: Record<string, unknown> | undefined,
    itemId?: string,
  ) => void;
  /**
   * Presets the pick to apply once `selectedItemId` becomes `itemId` — for
   * picking a model in the same action that also switches the active
   * deployment, before that deployment's configuration has necessarily loaded.
   */
  presetOrchestratorModelSelection: (itemId: string, modelId: string) => void;
}

/**
 * Derives orchestrator model options from the active deployment's schema and
 * keeps the selected id bound to that deployment. Restores and presets are
 * stored as one `{ deploymentId, modelId }` value, so a load can apply the id
 * and model in either order without an effect holding stale schema or selection
 * values. Until the configuration request settles, a known pick remains
 * available to requests; a settled schema that does not list it invalidates
 * the pick, including a settled request with no schema.
 */
export const useOrchestratorModelPicker = (
  params: UseOrchestratorModelPickerParams,
): UseOrchestratorModelPickerResult => {
  const { selectedItemId, selectedDeploymentConfiguration } = params;
  const isConfigurationSettled =
    params.isSelectedDeploymentConfigurationSettled ??
    selectedDeploymentConfiguration != null;

  const orchestratorModelOptions = useMemo(
    () => getOrchestratorModelOptions(selectedDeploymentConfiguration),
    [selectedDeploymentConfiguration],
  );
  const defaultSelection = useMemo(
    () => getOrchestratorModelDefault(selectedDeploymentConfiguration),
    [selectedDeploymentConfiguration],
  );

  const selectedItemIdRef = useRef(selectedItemId);
  selectedItemIdRef.current = selectedItemId;
  const configurationSettledRef = useRef(isConfigurationSettled);
  configurationSettledRef.current = isConfigurationSettled;
  const optionsRef = useRef(orchestratorModelOptions);
  optionsRef.current = orchestratorModelOptions;

  const [selection, setSelection] = useState<{
    deploymentId: string | null;
    modelId?: string;
  }>({ deploymentId: selectedItemId });
  const previousSelectedItemIdRef = useRef(selectedItemId);

  /*
   * A manual deployment change resets the previous pick during render. A
   * restore/preset already bound to the newly selected id survives this reset,
   * including when it was recorded before the deployment switch committed.
   */
  if (previousSelectedItemIdRef.current !== selectedItemId) {
    previousSelectedItemIdRef.current = selectedItemId;
    if (selection.deploymentId !== selectedItemId) {
      setSelection({ deploymentId: selectedItemId });
    }
  }

  const storedModelId =
    selection.deploymentId === selectedItemId ? selection.modelId : undefined;
  const storedModelIsValid =
    storedModelId != null &&
    (!isConfigurationSettled ||
      (selectedDeploymentConfiguration != null &&
        orchestratorModelOptions.some(
          (option) => option.const === storedModelId,
        )));

  /* Once configuration settles, discard a restored/preset id it does not offer. */
  if (
    selection.deploymentId === selectedItemId &&
    storedModelId != null &&
    isConfigurationSettled &&
    !storedModelIsValid
  ) {
    setSelection({ deploymentId: selectedItemId });
  }

  const selectedModelId = storedModelIsValid ? storedModelId : defaultSelection;
  const exposedSelectedOrchestratorModelId =
    isConfigurationSettled && orchestratorModelOptions.length === 0
      ? undefined
      : selectedModelId;

  const onOrchestratorModelChange = useCallback((modelId: string) => {
    const itemId = selectedItemIdRef.current;
    if (!optionsRef.current.some((option) => option.const === modelId)) return;
    setSelection({ deploymentId: itemId, modelId });
  }, []);

  const presetOrchestratorModelSelection = useCallback(
    (itemId: string, modelId: string) => {
      if (
        itemId === selectedItemIdRef.current &&
        configurationSettledRef.current &&
        !optionsRef.current.some((option) => option.const === modelId)
      ) {
        return;
      }
      setSelection({ deploymentId: itemId, modelId });
    },
    [],
  );

  const restoreOrchestratorModelSelection = useCallback(
    (
      configurationValue: Record<string, unknown> | undefined,
      itemId?: string,
    ) => {
      const targetId = itemId ?? selectedItemIdRef.current;
      if (targetId == null) return;

      const restored = configurationValue?.[ORCHESTRATOR_MODEL_PROPERTY_KEY];
      if (typeof restored !== 'string') {
        setSelection({ deploymentId: targetId });
        return;
      }

      if (
        targetId === selectedItemIdRef.current &&
        configurationSettledRef.current &&
        !optionsRef.current.some((option) => option.const === restored)
      ) {
        setSelection({ deploymentId: targetId });
        return;
      }

      setSelection({ deploymentId: targetId, modelId: restored });
    },
    [],
  );

  const orchestratorModelConfigurationValue = useMemo(
    (): Record<'orchestrator_model', string> | undefined =>
      exposedSelectedOrchestratorModelId == null
        ? undefined
        : {
            [ORCHESTRATOR_MODEL_PROPERTY_KEY]:
              exposedSelectedOrchestratorModelId,
          },
    [exposedSelectedOrchestratorModelId],
  );

  return {
    orchestratorModelOptions,
    selectedOrchestratorModelId: exposedSelectedOrchestratorModelId,
    onOrchestratorModelChange,
    orchestratorModelConfigurationValue,
    restoreOrchestratorModelSelection,
    presetOrchestratorModelSelection,
  };
};
