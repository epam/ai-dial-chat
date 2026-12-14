import type {
  DeploymentConfigurationSchema,
  OrchestratorModelOption,
} from '@epam/ai-dial-chat-shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  ) => void;
  /**
   * Presets the pick to apply once `selectedItemId` becomes `itemId` and
   * `modelId` is one of that deployment's options — for picking a model in
   * the same action that also switches the active deployment (e.g. from the
   * catalog overlay's "Use with" submenu on a favorite row), before that
   * deployment's configuration has necessarily loaded. A further deployment
   * switch to a different id abandons it.
   */
  presetOrchestratorModelSelection: (itemId: string, modelId: string) => void;
}

/**
 * Derives the orchestrator model options from the active deployment's
 * configuration schema and holds the user's current pick. Resets to the
 * schema default on deployment change, mirroring `useToolsMenu`'s
 * reset-on-deployment-change rule, and exposes a stable
 * `orchestratorModelConfigurationValue` record for inclusion in completion
 * requests.
 */
export const useOrchestratorModelPicker = (
  params: UseOrchestratorModelPickerParams,
): UseOrchestratorModelPickerResult => {
  const { selectedItemId, selectedDeploymentConfiguration } = params;

  const orchestratorModelOptions = useMemo(
    () => getOrchestratorModelOptions(selectedDeploymentConfiguration),
    [selectedDeploymentConfiguration],
  );

  const defaultSelection = useMemo(
    () => getOrchestratorModelDefault(selectedDeploymentConfiguration),
    [selectedDeploymentConfiguration],
  );

  const [selection, setSelection] = useState<string | undefined>(
    defaultSelection,
  );

  /*
   * As in `useToolsMenu`, the reset effect must key off the default's value,
   * not the schema object's identity, so a host re-render with an
   * equivalent-but-new schema object does not reset the pick.
   */
  const defaultSelectionRef = useRef(defaultSelection);
  defaultSelectionRef.current = defaultSelection;

  /*
   * Set by `presetOrchestratorModelSelection` for a pick made in the same
   * action that also switches `selectedItemId` — read, not a dependency, so
   * a render between the two calls never fires this effect on a stale value.
   */
  const pendingSelectionRef = useRef<{
    itemId: string;
    modelId: string;
  } | null>(null);

  useEffect(() => {
    const pending = pendingSelectionRef.current;
    if (pending && pending.itemId !== selectedItemId) {
      pendingSelectionRef.current = null;
    } else if (
      pending &&
      orchestratorModelOptions.some(
        (option) => option.const === pending.modelId,
      )
    ) {
      setSelection(pending.modelId);
      pendingSelectionRef.current = null;
      return;
    }
    setSelection(defaultSelectionRef.current);
  }, [selectedItemId, defaultSelection, orchestratorModelOptions]);

  const onOrchestratorModelChange = useCallback(
    (modelId: string) => {
      setSelection((prev) => {
        const isValid = orchestratorModelOptions.some(
          (option) => option.const === modelId,
        );
        return isValid ? modelId : prev;
      });
    },
    [orchestratorModelOptions],
  );

  const presetOrchestratorModelSelection = useCallback(
    (itemId: string, modelId: string) => {
      pendingSelectionRef.current = { itemId, modelId };
    },
    [],
  );

  const restoreOrchestratorModelSelection = useCallback(
    (configurationValue: Record<string, unknown> | undefined) => {
      const restored = configurationValue?.[ORCHESTRATOR_MODEL_PROPERTY_KEY];
      if (typeof restored !== 'string') return;
      setSelection((prev) =>
        orchestratorModelOptions.some((option) => option.const === restored)
          ? restored
          : prev,
      );
    },
    [orchestratorModelOptions],
  );

  const selectedOrchestratorModelId =
    orchestratorModelOptions.length === 0 ? undefined : selection;

  const orchestratorModelConfigurationValue = useMemo(
    (): Record<'orchestrator_model', string> | undefined =>
      selectedOrchestratorModelId == null
        ? undefined
        : { [ORCHESTRATOR_MODEL_PROPERTY_KEY]: selectedOrchestratorModelId },
    [selectedOrchestratorModelId],
  );

  return {
    orchestratorModelOptions,
    selectedOrchestratorModelId,
    onOrchestratorModelChange,
    orchestratorModelConfigurationValue,
    restoreOrchestratorModelSelection,
    presetOrchestratorModelSelection,
  };
};
