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
  /** Restores toggle state from a persisted tool configuration record. */
  restoreToolConfiguration: (
    configurationValue: Record<string, unknown> | undefined,
  ) => void;
};

interface ToolDefinition {
  id: string;
  label: string;
  defaultValue: boolean;
}

const isBooleanProperty = (
  property: DeploymentConfigurationSchemaProperty,
): boolean =>
  property.type === 'boolean' ||
  (property.type == null && typeof property.default === 'boolean');

/** Turns a schema property key into a readable label: `deep_research` → `Deep research`. */
const humanizePropertyKey = (key: string): string => {
  const words = key.replace(/[_-]+/g, ' ').trim();
  if (words.length === 0) return key;
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const buildToolDefinitions = (
  configuration: DeploymentConfigurationSchema | null,
): ToolDefinition[] => {
  const properties = configuration?.properties;
  if (properties == null) return [];

  return Object.entries(properties)
    .filter(([, property]) => isBooleanProperty(property))
    .map(([key, property]) => ({
      id: key,
      label:
        typeof property.title === 'string' && property.title.length > 0
          ? property.title
          : humanizePropertyKey(key),
      defaultValue: property.default === true,
    }));
};

/**
 * Derives the tools submenu from the active deployment's configuration schema:
 * every boolean property becomes a toggle. Manages toggle state locally, resets
 * on deployment change, and exposes a stable `toolConfigurationValue` record for
 * inclusion in completion requests. Headless: the tool icon is the host's
 * responsibility, supplied via `toolIcon`.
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

  /*
   * Restores toggle state from a persisted configuration record. Values for
   * tool ids the schema does not (yet) declare are kept in a ref and applied
   * as soon as the schema arrives — the conversation load can restore before
   * the deployment configuration fetch resolves, and dropping those values
   * would lose the toggle the last user message carried.
   */
  const pendingRestoreRef = useRef<Record<string, boolean>>({});

  const [selections, setSelections] =
    useState<Record<string, boolean>>(defaultSelections);

  /*
   * Reset only on a real deployment change. A refetch of the SAME deployment's
   * configuration produces a new schema object (and thus new default values)
   * without changing selectedItemId — resetting on that would wipe a toggle
   * the user just flipped, or one restored from the conversation's last user
   * message, back to the schema default. Read the latest defaults through a
   * ref so a genuine deployment change still applies the new model's defaults.
   */
  const defaultSelectionsRef = useRef(defaultSelections);
  defaultSelectionsRef.current = defaultSelections;

  /* Seeds selections from schema defaults, overlaying any pending restore. */
  const seedFromDefaults = useCallback(() => {
    const next = { ...defaultSelectionsRef.current };
    /* A restore that landed before the schema arrived wins over defaults. */
    for (const [id, value] of Object.entries(pendingRestoreRef.current)) {
      if (id in next) next[id] = value;
    }
    return next;
  }, []);

  /*
   * A restore is a one-shot load-time application: once its values have been
   * applied to the declared ids, drop them so a later schema re-arrival for
   * the same deployment does not re-apply them over a manual toggle.
   */
  const consumePendingRestore = useCallback(() => {
    pendingRestoreRef.current = {};
  }, []);

  useEffect(() => {
    /* A deployment change is a fresh start: drop any stale restore. */
    pendingRestoreRef.current = {};
    setSelections(seedFromDefaults());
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
    (configurationValue: Record<string, unknown> | undefined) => {
      if (configurationValue == null) return;
      const booleans = Object.fromEntries(
        Object.entries(configurationValue).filter(
          (entry): entry is [string, boolean] => typeof entry[1] === 'boolean',
        ),
      );
      pendingRestoreRef.current = { ...pendingRestoreRef.current, ...booleans };
      setSelections((prev) => {
        let hasChange = false;
        const restored = { ...prev };
        for (const id of Object.keys(prev)) {
          const value = pendingRestoreRef.current[id];
          if (value !== undefined && value !== prev[id]) {
            restored[id] = value;
            hasChange = true;
          }
        }
        return hasChange ? restored : prev;
      });
    },
    [setSelections],
  );

  /*
   * Seed selections from the schema defaults whenever the tool-id set
   * changes (initial load, schema arriving after mount), then overlay any
   * pending restore. Keyed on the id signature, not the definitions array
   * identity, so a refetch of the same schema does not wipe user toggles.
   */
  const toolIdsSignature = toolDefinitions.map(({ id }) => id).join(',');
  useEffect(() => {
    setSelections(seedFromDefaults());
    consumePendingRestore();
  }, [toolIdsSignature, seedFromDefaults, consumePendingRestore]);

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
