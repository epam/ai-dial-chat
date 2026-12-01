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
  /**
   * `configuration_schema` of the conversation's last assistant message, or
   * `undefined`. Its boolean properties that the deployment schema does not
   * declare are appended to the menu as extra toggles, so a DIAL app can
   * introduce a tool mid-conversation. Properties the deployment schema also
   * declares keep the deployment's label and default.
   */
  messageConfigurationSchema?: DeploymentConfigurationSchema;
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
  messageConfigurationSchema?: DeploymentConfigurationSchema,
): ToolDefinition[] => {
  const properties = configuration?.properties;
  const definitions = Object.entries(properties ?? {})
    .filter(([, property]) => isBooleanSchemaProperty(property))
    .map(([key, property]) => toToolDefinition(key, property));

  /*
   * Boolean properties the message schema adds on top of the deployment
   * schema become extra toggles, appended after the deployment's own tools.
   */
  const messageProperties = messageConfigurationSchema?.properties;
  if (messageProperties != null) {
    const known = new Set(definitions.map(({ id }) => id));
    for (const [key, property] of Object.entries(messageProperties)) {
      if (!known.has(key) && isBooleanSchemaProperty(property)) {
        definitions.push(toToolDefinition(key, property));
      }
    }
  }
  return definitions;
};

/**
 * Derives the tools submenu from the active deployment's configuration schema:
 * every boolean property becomes a toggle. Boolean properties of the last
 * assistant message's `configuration_schema` that the deployment schema does
 * not declare are appended as extra toggles. Manages toggle state locally,
 * resets on deployment change, and exposes a stable `toolConfigurationValue`
 * record for inclusion in completion requests. Headless: the tool icon is the
 * host's responsibility, supplied via `toolIcon`.
 */
export const useToolsMenu = (
  params: UseToolsMenuParams,
): UseToolsMenuResult => {
  const {
    selectedItemId,
    selectedDeploymentConfiguration,
    messageConfigurationSchema,
    toolIcon,
  } = params;

  const toolDefinitions = useMemo(
    () =>
      buildToolDefinitions(
        selectedDeploymentConfiguration,
        messageConfigurationSchema,
      ),
    [selectedDeploymentConfiguration, messageConfigurationSchema],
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
   * would lose the toggle the last user message carried. `forDeployment`
   * records the deployment the restore targets, so a deployment change that
   * lands in the same batched update as the restore does not wipe it.
   */
  const pendingRestoreRef = useRef<{
    values: Record<string, boolean>;
    forDeployment: string | null;
  }>({ values: {}, forDeployment: null });

  /*
   * Tool ids a restore has already applied to the selections. A restore is a
   * one-shot load-time application: once an id landed, a later schema
   * re-arrival for the same deployment must not re-apply it over a manual
   * toggle. Cleared on deployment change (a fresh start).
   */
  const appliedRestoreIdsRef = useRef<Set<string>>(new Set());

  /* Latest tool definitions, readable from callbacks without adding them as deps. */
  const toolDefinitionsRef = useRef(toolDefinitions);
  toolDefinitionsRef.current = toolDefinitions;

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
    for (const [id, value] of Object.entries(
      pendingRestoreRef.current.values,
    )) {
      if (id in next) next[id] = value;
    }
    return next;
  }, []);

  /*
   * Marks restore ids as applied. The pending values themselves stay in the
   * ref — the deployment-change effect still needs them to overlay a restore
   * that landed in the same batched update as the selection change — but the
   * reconcile effect skips already-applied ids, so a schema re-arrival does
   * not re-apply them over a manual toggle. While the schema has not arrived
   * yet (`toolIdsSignature` empty) nothing is marked, so the pending restore
   * survives until the schema lands.
   */
  const markRestoreApplied = useCallback((appliedIds: string[]) => {
    for (const id of appliedIds) appliedRestoreIdsRef.current.add(id);
  }, []);

  useEffect(() => {
    /*
     * A deployment change is a fresh start — but only for restores that
     * target a DIFFERENT deployment. A restore recorded for the new
     * selectedItemId (e.g. conversation load calls restoreSelectedItemId and
     * restoreToolConfiguration in the same batched update) must survive.
     */
    const pending = pendingRestoreRef.current;
    if (
      pending.forDeployment != null &&
      pending.forDeployment !== selectedItemId
    ) {
      pendingRestoreRef.current = { values: {}, forDeployment: null };
    }
    appliedRestoreIdsRef.current = new Set();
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
      pendingRestoreRef.current = {
        values: { ...pendingRestoreRef.current.values, ...booleans },
        forDeployment,
      };
      /*
       * Ids the current tool set already declares are applied right away and
       * marked as applied, so a later schema re-arrival does not re-apply them
       * over a manual toggle. Ids the schema does not (yet) declare stay
       * pending until the schema arrives.
       */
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

  /*
   * Reconcile selections whenever the tool-id set changes (initial load, the
   * schema arriving after mount, a message `configuration_schema` adding or
   * dropping a tool): keep existing selections — a user toggle or an earlier
   * restore must survive — seed newly appeared ids from their defaults, drop
   * ids that disappeared, and overlay any pending restore. Keyed on the id
   * signature, not the definitions array identity, so a refetch of the same
   * schema does not run at all.
   */
  const toolIdsSignature = toolDefinitions.map(({ id }) => id).join(',');
  useEffect(() => {
    /*
     * Overlay a pending restore only when it targets the currently selected
     * deployment (or is unbound): a restore recorded for another deployment
     * (e.g. the conversation's model) must not leak into the toggles of the
     * deployment the user actually selected.
     */
    const pending = pendingRestoreRef.current;
    const applies =
      pending.forDeployment == null || pending.forDeployment === selectedItemId;
    const appliedIds: string[] = [];
    setSelections((prev) => {
      const next: Record<string, boolean> = {};
      for (const { id, defaultValue } of toolDefinitionsRef.current) {
        next[id] = id in prev ? prev[id] : defaultValue;
      }
      if (applies) {
        for (const [id, value] of Object.entries(pending.values)) {
          /* Skip ids a restore already applied — a manual toggle wins. */
          if (id in next && !appliedRestoreIdsRef.current.has(id)) {
            next[id] = value;
            appliedIds.push(id);
          }
        }
      }
      return next;
    });
    markRestoreApplied(appliedIds);
  }, [toolIdsSignature, selectedItemId, markRestoreApplied]);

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
