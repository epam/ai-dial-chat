import type {
  DeploymentConfigurationSchema,
  DeploymentConfigurationSchemaProperty,
  ToolMenuItem,
} from '@epam/ai-dial-chat-shared';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { isBooleanSchemaProperty } from '../conversation/message-utils';

/** Host-supplied inputs to {@link useToolsMenu}. */
export interface UseToolsMenuParams {
  /** Id of the currently selected deployment, or `null` when none is selected. */
  selectedItemId: string | null;
  /** JSON-schema configuration for the selected deployment, or `null` when none. */
  selectedDeploymentConfiguration: DeploymentConfigurationSchema | null;
  /** Icon element rendered on every tool menu item. Defaults to `null`. */
  toolIcon?: ReactNode;
}

/** Result returned by {@link useToolsMenu}. */
export type UseToolsMenuResult = {
  /** One item per boolean property of the deployment configuration schema, in schema order. */
  toolsMenuItems: ToolMenuItem[];
  /** Toggles the tool with the given id; ignores unknown ids. */
  onToolToggle: (id: string) => void;
  /** Stable record of tool ids to their current on/off state, for completion requests. */
  toolConfigurationValue: Record<string, boolean>;
  /**
   * Restores toggle state from a persisted tool configuration record.
   * `forDeployment` records the deployment the restore targets (defaults to
   * the current `selectedItemId`), so a deployment change batched in the same
   * update does not wipe it; restores for any other deployment are dropped on
   * deployment change.
   */
  restoreToolConfiguration: (
    configurationValue: Record<string, unknown> | undefined,
    forDeployment?: string | null,
  ) => void;
};

interface ToolDefinition {
  id: string;
  label: string;
  defaultValue: boolean;
}

/** Turns a schema property key into a readable label: `deep_research` → `Deep research`. */
const humanizePropertyKey = (key: string): string => {
  const words = key.replace(/[_-]+/g, ' ').trim();
  if (words.length === 0) return key;
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const toToolDefinition = (
  key: string,
  property: DeploymentConfigurationSchemaProperty,
): ToolDefinition => ({
  id: key,
  label:
    typeof property.title === 'string' && property.title.length > 0
      ? property.title
      : humanizePropertyKey(key),
  defaultValue: property.default === true,
});

const buildToolDefinitions = (
  configuration: DeploymentConfigurationSchema | null,
): ToolDefinition[] => {
  const properties = configuration?.properties;
  return Object.entries(properties ?? {})
    .filter(([, property]) => isBooleanSchemaProperty(property))
    .map(([key, property]) => toToolDefinition(key, property));
};

/**
 * Derives the tools submenu from the active deployment's configuration schema:
 * every boolean property becomes a toggle. Manages toggle state locally,
 * resets on deployment change, and exposes a stable `toolConfigurationValue`
 * record for inclusion in completion requests. Headless: the tool icon is the
 * host's responsibility, supplied via `toolIcon`.
 */
export const useToolsMenu = (
  params: UseToolsMenuParams,
): UseToolsMenuResult => {
  const { selectedItemId, selectedDeploymentConfiguration, toolIcon } = params;

  const toolDefinitions = useMemo(
    () => buildToolDefinitions(selectedDeploymentConfiguration),
    [selectedDeploymentConfiguration],
  );

  const defaultSelections = useMemo(
    () =>
      Object.fromEntries(
        toolDefinitions.map(({ id, defaultValue }) => [id, defaultValue]),
      ),
    [toolDefinitions],
  );

  const pendingRestoreRef = useRef<{
    values: Record<string, boolean>;
    forDeployment: string | null;
  }>({ values: {}, forDeployment: null });

  const appliedRestoreIdsRef = useRef<Set<string>>(new Set());

  const toolDefinitionsRef = useRef(toolDefinitions);
  toolDefinitionsRef.current = toolDefinitions;

  const [selections, setSelections] =
    useState<Record<string, boolean>>(defaultSelections);

  const defaultSelectionsRef = useRef(defaultSelections);
  defaultSelectionsRef.current = defaultSelections;

  const selectedItemIdRef = useRef(selectedItemId);
  const defaultsSignature = JSON.stringify(defaultSelections);
  /*
   * Defaults of the schema that was current when `selectedItemId` last
   * changed. DeploymentsContext keeps the previous deployment's schema until
   * the new fetch resolves, so the reset may seed from it; when a schema with
   * different defaults arrives for the same deployment, the toolIdsSignature
   * effect re-seeds (see defaultsChangedForDeployment).
   */
  const defaultsAtDeploymentChangeRef = useRef(defaultsSignature);

  const seedFromDefaults = useCallback(() => {
    const next = { ...defaultSelectionsRef.current };
    for (const [id, value] of Object.entries(
      pendingRestoreRef.current.values,
    )) {
      if (id in next) next[id] = value;
    }
    return next;
  }, []);

  const markRestoreApplied = useCallback((appliedIds: string[]) => {
    for (const id of appliedIds) appliedRestoreIdsRef.current.add(id);
  }, []);

  useEffect(() => {
    const pending = pendingRestoreRef.current;
    if (
      pending.forDeployment != null &&
      pending.forDeployment !== selectedItemId
    ) {
      pendingRestoreRef.current = { values: {}, forDeployment: null };
    }
    appliedRestoreIdsRef.current = new Set();
    /*
     * Remember the defaults of the schema that was current at the deployment
     * change: DeploymentsContext keeps the previous deployment's schema until
     * the new fetch resolves, so the reset above may seed from it. When a
     * schema with different defaults arrives for the same deployment, the
     * toolIdsSignature effect re-seeds (see defaultsChangedForDeployment).
     */
    defaultsAtDeploymentChangeRef.current = defaultsSignature;
    selectedItemIdRef.current = selectedItemId;
    setSelections(seedFromDefaults());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- defaultsSignature is read via defaultSelectionsRef inside seedFromDefaults
  }, [selectedItemId, seedFromDefaults]);

  const onToolToggle = useCallback(
    (id: string) => {
      setSelections((prev) => {
        if (!(id in prev)) return prev;
        return { ...prev, [id]: !prev[id] };
      });
    },
    [setSelections],
  );

  const restoreToolConfiguration = useCallback(
    (
      configurationValue: Record<string, unknown> | undefined,
      forDeployment: string | null = selectedItemId,
    ) => {
      if (configurationValue == null) return;
      const booleans = Object.fromEntries(
        Object.entries(configurationValue).filter(
          (entry): entry is [string, boolean] => typeof entry[1] === 'boolean',
        ),
      );
      /* A restore for a different deployment starts a fresh value set — the
       * previous deployment's values must not ride along. */
      const sameTarget =
        pendingRestoreRef.current.forDeployment === forDeployment;
      pendingRestoreRef.current = {
        values: sameTarget
          ? { ...pendingRestoreRef.current.values, ...booleans }
          : { ...booleans },
        forDeployment,
      };
      const declaredIds = new Set(
        toolDefinitionsRef.current.map(({ id }) => id),
      );
      const appliedIds = Object.keys(booleans).filter((id) =>
        declaredIds.has(id),
      );
      setSelections((prev) => {
        let hasChange = false;
        const restored = { ...prev };
        for (const id of Object.keys(prev)) {
          const value = booleans[id];
          if (value !== undefined && value !== prev[id]) {
            restored[id] = value;
            hasChange = true;
          }
        }
        return hasChange ? restored : prev;
      });
      markRestoreApplied(appliedIds);
    },
    [selectedItemId, setSelections, markRestoreApplied],
  );

  const toolIdsSignature = toolDefinitions.map(({ id }) => id).join(',');
  /*
   * A refetch of the same deployment produces a new schema object with
   * identical defaults — that must NOT re-seed; only a schema whose defaults
   * actually differ (the previous one belonged to another deployment, its
   * fetch resolved late) does.
   */
  const defaultsChangedForDeployment =
    defaultsSignature !== defaultsAtDeploymentChangeRef.current;
  useEffect(() => {
    const pending = pendingRestoreRef.current;
    const applies =
      pending.forDeployment == null || pending.forDeployment === selectedItemId;
    const appliedIds: string[] = [];
    setSelections((prev) => {
      const reseed = defaultsChangedForDeployment;
      const next: Record<string, boolean> = {};
      for (const { id, defaultValue } of toolDefinitionsRef.current) {
        next[id] = reseed || !(id in prev) ? defaultValue : prev[id];
      }
      if (applies) {
        for (const [id, value] of Object.entries(pending.values)) {
          if (id in next && !appliedRestoreIdsRef.current.has(id)) {
            next[id] = value;
            appliedIds.push(id);
          }
        }
      }
      return next;
    });
    markRestoreApplied(appliedIds);
    if (defaultsChangedForDeployment) {
      defaultsAtDeploymentChangeRef.current = defaultsSignature;
    }
  }, [
    toolIdsSignature,
    selectedItemId,
    defaultsChangedForDeployment,
    defaultsSignature,
    markRestoreApplied,
  ]);

  const toolsMenuItems: ToolMenuItem[] = useMemo(
    () =>
      toolDefinitions.map(({ id, label }) => ({
        id,
        label,
        icon: toolIcon ?? null,
        isSelected: selections[id] ?? false,
      })),
    [toolDefinitions, selections, toolIcon],
  );

  const toolConfigurationValue: Record<string, boolean> = useMemo(
    () =>
      Object.fromEntries(
        toolDefinitions.map(({ id }) => [id, selections[id] ?? false]),
      ),
    [toolDefinitions, selections],
  );

  return {
    toolsMenuItems,
    onToolToggle,
    toolConfigurationValue,
    restoreToolConfiguration,
  };
};
