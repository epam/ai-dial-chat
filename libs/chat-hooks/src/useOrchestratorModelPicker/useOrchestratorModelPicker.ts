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

/** An orchestrator model pick handed off with a newly created conversation. */
export interface InitialOrchestratorModelSelection {
  /** Deployment the initial pick belongs to. */
  itemId: string;
  /** Orchestrator model id to use when the deployment exposes it. */
  modelId: string;
}

/** Host-supplied inputs to {@link useOrchestratorModelPicker}. */
export interface UseOrchestratorModelPickerParams {
  /** Id of the currently selected deployment, or `null` when none is selected. */
  selectedItemId: string | null;
  /** JSON-schema configuration for the selected deployment, or `null` when none. */
  selectedDeploymentConfiguration: DeploymentConfigurationSchema | null;
  /** Initial pick handed off with a newly created conversation, when it targets the active deployment. */
  initialSelection?: InitialOrchestratorModelSelection;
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
  const {
    selectedItemId,
    selectedDeploymentConfiguration,
    initialSelection,
  } = params;

  const orchestratorModelOptions = useMemo(
    () => getOrchestratorModelOptions(selectedDeploymentConfiguration),
    [selectedDeploymentConfiguration],
  );

  const defaultSelection = useMemo(
    () => getOrchestratorModelDefault(selectedDeploymentConfiguration),
    [selectedDeploymentConfiguration],
  );

  const initialSelectionForActiveItem =
    initialSelection?.itemId === selectedItemId ? initialSelection : undefined;
  const initialSelectionIsValid = orchestratorModelOptions.some(
    (option) => option.const === initialSelectionForActiveItem?.modelId,
  );
  const [selection, setSelection] = useState<string | undefined>(
    initialSelectionIsValid
      ? initialSelectionForActiveItem?.modelId
      : undefined,
  );
  const [selectionItemId, setSelectionItemId] = useState(selectedItemId);
  const previousSelectedItemIdRef = useRef(selectedItemId);

  /*
   * Set by `presetOrchestratorModelSelection` for a pick made in the same
   * action that also switches `selectedItemId` — read, not a dependency, so
   * a render between the two calls never fires this effect on a stale value.
   */
  const pendingSelectionRef = useRef<{
    itemId: string;
    modelId?: string;
  } | null>(initialSelectionForActiveItem ?? null);

  useEffect(() => {
    if (previousSelectedItemIdRef.current === selectedItemId) return;
    previousSelectedItemIdRef.current = selectedItemId;
    setSelection(undefined);
    setSelectionItemId(selectedItemId);
  }, [selectedItemId]);

  useEffect(() => {
    const pending = pendingSelectionRef.current;
    if (!pending) return;

    if (pending.itemId !== selectedItemId) {
      pendingSelectionRef.current = null;
      return;
    }

    if (pending.modelId == null) {
      setSelection(undefined);
      setSelectionItemId(selectedItemId);
      pendingSelectionRef.current = null;
      return;
    }

    if (
      orchestratorModelOptions.some(
        (option) => option.const === pending.modelId,
      )
    ) {
      setSelection(pending.modelId);
      setSelectionItemId(selectedItemId);
      pendingSelectionRef.current = null;
    } else if (orchestratorModelOptions.length > 0) {
      setSelection(undefined);
      setSelectionItemId(selectedItemId);
      pendingSelectionRef.current = null;
    }
  }, [selectedItemId, orchestratorModelOptions]);

  const onOrchestratorModelChange = useCallback(
    (modelId: string) => {
      const isValid = orchestratorModelOptions.some(
        (option) => option.const === modelId,
      );
      if (!isValid) return;
      setSelection(modelId);
      setSelectionItemId(selectedItemId);
    },
    [orchestratorModelOptions, selectedItemId],
  );

  const presetOrchestratorModelSelection = useCallback(
    (itemId: string, modelId: string) => {
      if (itemId === selectedItemId) {
        onOrchestratorModelChange(modelId);
        return;
      }
      pendingSelectionRef.current = { itemId, modelId };
    },
    [onOrchestratorModelChange, selectedItemId],
  );

  const restoreOrchestratorModelSelection = useCallback(
    (
      configurationValue: Record<string, unknown> | undefined,
      itemId = selectedItemId,
    ) => {
      const restored = configurationValue?.[ORCHESTRATOR_MODEL_PROPERTY_KEY];
      const targetItemId = itemId ?? selectedItemId;
      if (targetItemId == null) return;
      if (typeof restored !== 'string') {
        if (targetItemId !== selectedItemId) {
          pendingSelectionRef.current = { itemId: targetItemId };
        } else {
          pendingSelectionRef.current = null;
          setSelection(undefined);
          setSelectionItemId(selectedItemId);
        }
        return;
      }
      if (targetItemId !== selectedItemId) {
        /* Conversation loading can restore the deployment and this pick in
         * one turn; React has not committed the new selectedItemId yet. */
        pendingSelectionRef.current = {
          itemId: targetItemId,
          modelId: restored,
        };
        return;
      }
      if (
        orchestratorModelOptions.some((option) => option.const === restored)
      ) {
        pendingSelectionRef.current = null;
        setSelection(restored);
        setSelectionItemId(selectedItemId);
      } else if (orchestratorModelOptions.length === 0) {
        /* The conversation can load before its deployment schema. Keep the
         * persisted pick until the options arrive, then the reset effect
         * applies it instead of leaving the selector on the schema default. */
        pendingSelectionRef.current = {
          itemId: targetItemId,
          modelId: restored,
        };
      } else {
        pendingSelectionRef.current = null;
        setSelection(undefined);
        setSelectionItemId(selectedItemId);
      }
    },
    [orchestratorModelOptions, selectedItemId],
  );

  const currentSelection =
    selectionItemId === selectedItemId
      ? (selection ?? defaultSelection)
      : defaultSelection;
  const selectedOrchestratorModelId =
    orchestratorModelOptions.length === 0 ? undefined : currentSelection;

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
