import type {
  DeploymentConfigurationSchema,
  OrchestratorModelOption,
} from '@epam/ai-dial-chat-shared';

/** Schema property key the backend reserves for orchestrator model choices. */
export const ORCHESTRATOR_MODEL_PROPERTY_KEY = 'orchestrator_model';

const isOrchestratorModelOption = (
  value: unknown,
): value is OrchestratorModelOption =>
  typeof value === 'object' &&
  value != null &&
  typeof (value as OrchestratorModelOption).const === 'string' &&
  typeof (value as OrchestratorModelOption).title === 'string';

/**
 * Extracts the orchestrator model options a deployment offers from its
 * configuration schema's `orchestrator_model` property. Returns an empty
 * array unless the property's `oneOf` has two or more valid
 * `{ const: string, title: string }` entries — a single option (or none) is
 * treated the same as no picker, matching the backend's own visibility rule.
 */
export const getOrchestratorModelOptions = (
  schema: DeploymentConfigurationSchema | null | undefined,
): OrchestratorModelOption[] => {
  const oneOf = schema?.properties?.[ORCHESTRATOR_MODEL_PROPERTY_KEY]?.oneOf;
  if (!Array.isArray(oneOf)) return [];

  const options = (oneOf as unknown[]).filter(isOrchestratorModelOption);
  return options.length >= 2 ? options : [];
};

/**
 * Returns the `default` option id of the `orchestrator_model` property, when
 * it matches one of the extracted options. `undefined` when the deployment
 * offers no orchestrator model options or its `default` names none of them.
 */
export const getOrchestratorModelDefault = (
  schema: DeploymentConfigurationSchema | null | undefined,
): string | undefined => {
  const options = getOrchestratorModelOptions(schema);
  if (options.length === 0) return undefined;

  const defaultValue =
    schema?.properties?.[ORCHESTRATOR_MODEL_PROPERTY_KEY]?.default;
  return typeof defaultValue === 'string' &&
    options.some((option) => option.const === defaultValue)
    ? defaultValue
    : undefined;
};
