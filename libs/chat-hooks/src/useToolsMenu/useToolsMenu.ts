import type {
  DeploymentConfigurationSchema,
  DeploymentConfigurationSchemaProperty,
  ToolMenuItem,
} from '@epam/ai-dial-chat-shared';
import { type ReactNode, useCallback, useMemo, useRef, useState } from 'react';

/** Whether a schema property is boolean-typed: explicit `type: 'boolean'`, or a boolean `default` when `type` is absent. */
const isBooleanSchemaProperty = (
  property: DeploymentConfigurationSchemaProperty,
): boolean =>
  property.type === 'boolean' ||
  (property.type == null && typeof property.default === 'boolean');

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
   * With `forDeployment` (the conversation-load path) the restore *replaces*
   * the overrides: schema defaults plus the given values, `undefined` meaning
   * none — so a chat without a saved configuration does not inherit the
   * previous chat's toggles. Without `forDeployment` (the live
   * `custom_fields` sync) it *merges* into the current overrides.
   * `forDeployment` also binds a restore batched with a selection change to
   * the new id, so it applies as soon as that id is current — even before its
   * schema arrives.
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
 * every boolean property becomes a toggle. Toggle state is derived during
 * render from schema defaults plus a small overrides record bound to a
 * deployment id — a deployment change resets to defaults with no effect, and
 * a restore batched with a selection change applies as soon as the new id is
 * current. Exposes a stable `toolConfigurationValue` record for inclusion in
 * completion requests. Headless: the tool icon is the host's responsibility,
 * supplied via `toolIcon`.
 */
export const useToolsMenu = (
  params: UseToolsMenuParams,
): UseToolsMenuResult => {
  const { selectedItemId, selectedDeploymentConfiguration, toolIcon } = params;

  const toolDefinitions = useMemo(
    () => buildToolDefinitions(selectedDeploymentConfiguration),
    [selectedDeploymentConfiguration],
  );

  /*
   * The page hosting this hook is not remounted between conversations, so a
   * callback created on the first render would keep a stale selectedItemId.
   * Callbacks read the current id and tool definitions through refs instead.
   */
  const selectedItemIdRef = useRef(selectedItemId);
  selectedItemIdRef.current = selectedItemId;
  const toolDefinitionsRef = useRef(toolDefinitions);
  toolDefinitionsRef.current = toolDefinitions;

  /*
   * Overrides over the schema defaults, bound to the deployment they were
   * recorded for. The derived selections read them only when the bound id
   * matches the current selectedItemId, so a deployment change resets to
   * defaults without any effect, and a restore recorded for a deployment the
   * render has not switched to yet applies once it does — even before that
   * deployment's schema arrives.
   */
  const [overrides, setOverrides] = useState<{
    deploymentId: string | null;
    values: Record<string, boolean>;
  }>({ deploymentId: null, values: {} });

  /*
   * A selection change resets to defaults: when the id changes during render,
   * drop overrides that were bound to the previous id. A load restore batched
   * with the selection change is bound to the NEW id, so it is kept and
   * applies in the same commit; a manual switch has no such restore and stays
   * at defaults — even when the user later switches back.
   */
  const prevSelectedItemIdRef = useRef(selectedItemId);
  if (selectedItemId !== prevSelectedItemIdRef.current) {
    const prevId = prevSelectedItemIdRef.current;
    prevSelectedItemIdRef.current = selectedItemId;
    if (overrides.deploymentId === prevId) {
      setOverrides({ deploymentId: selectedItemId, values: {} });
    }
  }

  const selections = useMemo(() => {
    const active =
      overrides.deploymentId === selectedItemId ? overrides.values : {};
    return Object.fromEntries(
      toolDefinitions.map(({ id, defaultValue }) => [
        id,
        active[id] ?? defaultValue,
      ]),
    );
  }, [toolDefinitions, overrides, selectedItemId]);

  const onToolToggle = useCallback((id: string) => {
    const definitions = toolDefinitionsRef.current;
    const definition = definitions.find((tool) => tool.id === id);
    if (!definition) return;
    setOverrides((prev) => {
      const currentId = selectedItemIdRef.current;
      const base = prev.deploymentId === currentId ? prev.values : {};
      const current = base[id] ?? definition.defaultValue;
      return { deploymentId: currentId, values: { ...base, [id]: !current } };
    });
  }, []);

  const restoreToolConfiguration = useCallback(
    (
      configurationValue: Record<string, unknown> | undefined,
      forDeployment?: string | null,
    ) => {
      const isLoadRestore = forDeployment !== undefined;
      const target = forDeployment ?? selectedItemIdRef.current;
      const booleans = Object.fromEntries(
        Object.entries(configurationValue ?? {}).filter(
          (entry): entry is [string, boolean] => typeof entry[1] === 'boolean',
        ),
      );
      setOverrides((prev) =>
        isLoadRestore
          ? /* Load restore replaces: defaults plus the given values. */
            { deploymentId: target, values: { ...booleans } }
          : /* Live sync merges into the current deployment's overrides. */
            {
              deploymentId: target,
              values: {
                ...(prev.deploymentId === target ? prev.values : {}),
                ...booleans,
              },
            },
      );
    },
    [],
  );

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
