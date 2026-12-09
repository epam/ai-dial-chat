import {
  type DeploymentConfigurationSchema,
  type DeploymentConfigurationSchemaProperty,
  Message,
  MessageRole,
  ResponseFormat,
  StatusEvent,
  isStatusMessage,
} from '@epam/ai-dial-chat-shared';

/**
 * Returns `true` when `message` is the actively-streaming assistant response.
 * Only the last message in the list can be streaming, and only while
 * `isAssistantTyping` is `true`.
 */
export const isMessageStreaming = (
  message: Message,
  messageIndex: number,
  totalMessages: number,
  isAssistantTyping: boolean,
): boolean =>
  isAssistantTyping &&
  messageIndex === totalMessages - 1 &&
  message.role === MessageRole.Assistant;

/**
 * Returns the deployment the conversation was last running on: scanning
 * backwards, the `new_deployment_id` of a `model_changed` status message or
 * the `deploymentId` a message carries in its own right, whichever comes
 * later. `null` when neither is present.
 *
 * Reading only the status messages loses the switch whenever a regenerate or
 * an edit truncates past one: the marker is appended at the end of the
 * timeline, so truncating at an earlier message drops it, and the model the
 * user picked reverted on the next page load even though the answer had been
 * regenerated on it ([#8712](https://github.com/epam/ai-dial-chat/issues/8712)). The assistant message the backend writes
 * carries the deployment that produced it, which survives that truncation
 * because it *is* the regenerated message.
 */
export const getLastDeploymentId = (messages: Message[]): string | null => {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (
      isStatusMessage(msg) &&
      msg.custom_content?.event_type === StatusEvent.ModelChanged
    ) {
      return msg.custom_content.new_deployment_id;
    }
    if (msg.deploymentId) return msg.deploymentId;
  }
  return null;
};

/**
 * Returns, for each message, the deployment it ran on: its own `deploymentId`,
 * otherwise the model set by the latest preceding `model_changed` status
 * message, otherwise `initialModelId`.
 */
export const getEffectiveDeploymentIds = (
  messages: readonly Message[],
  initialModelId?: string,
): (string | undefined)[] => {
  // Single linear pass — copying the accumulator per message was O(n²) on long conversations.
  const result: (string | undefined)[] = [];
  let activeId = initialModelId;
  for (const msg of messages) {
    if (
      isStatusMessage(msg) &&
      msg.custom_content?.event_type === StatusEvent.ModelChanged
    ) {
      activeId = msg.custom_content.new_deployment_id;
    }
    result.push(msg.deploymentId ?? activeId);
  }
  return result;
};

/** True when `message` is an assistant message carrying at least one stage. */
export const messageHasStages = (message: Message): boolean =>
  message.role === MessageRole.Assistant &&
  (message.custom_content?.stages?.length ?? 0) > 0;

/**
 * Returns the `configuration_value` stored on the last user message, or
 * `undefined` if none exists. Used to restore the tools menu toggle state
 * when a conversation is (re-)loaded, mirroring `getLastDeploymentId`.
 */
export const getLastUserMessageToolConfiguration = (
  messages: Message[],
): Record<string, unknown> | undefined => {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === MessageRole.User) {
      return messages[i].custom_content?.configuration_value;
    }
  }
  return undefined;
};

/** Whether a schema property is boolean-typed: explicit `type: 'boolean'`, or a boolean `default` when `type` is absent. */
export const isBooleanSchemaProperty = (
  property: DeploymentConfigurationSchemaProperty,
): boolean =>
  property.type === 'boolean' ||
  (property.type == null && typeof property.default === 'boolean');

/**
 * Returns the boolean values an assistant message's `custom_fields.configuration`
 * sets, keyed by property name, restricted to keys the deployment's
 * configuration schema declares as boolean properties, or `undefined` when no
 * key matches. Lets a DIAL app switch a tools-menu toggle (e.g. `deep_research`)
 * per message — on while a run is in progress, off once its result is
 * delivered. Keys the schema does not declare, and non-boolean values, are
 * ignored.
 */
export const getToolConfigurationFromCustomFields = (
  configuration: Record<string, unknown> | undefined,
  deploymentSchema: DeploymentConfigurationSchema | null | undefined,
): Record<string, boolean> | undefined => {
  if (configuration == null) return undefined;
  const properties = deploymentSchema?.properties;
  const entries = Object.entries(configuration).flatMap(([key, value]) => {
    /*
     * Without the deployment schema (still fetching on load) every boolean
     * value is accepted; the host filters by tool id when applying, so an
     * unknown key is dropped there instead of here.
     */
    if (typeof value !== 'boolean') return [];
    if (properties == null) return [[key, value] as const];
    const property = properties[key];
    return property != null && isBooleanSchemaProperty(property)
      ? [[key, value] as const]
      : [];
  });
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
};

/**
 * Returns the tool configuration a (re-)loaded conversation should show: the
 * last user message's `configuration_value`, overlaid in order by the
 * `custom_fields.configuration` values of the assistant messages after it.
 * An app that turned a toggle off in its final response must not see it
 * re-armed on reload just because the user message that started the run had
 * it on.
 */
export const getLatestToolConfiguration = (
  messages: Message[],
  deploymentSchema?: DeploymentConfigurationSchema | null,
): Record<string, unknown> | undefined => {
  let lastUserIndex = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === MessageRole.User) {
      lastUserIndex = i;
      break;
    }
  }
  let result = messages[lastUserIndex]?.custom_content?.configuration_value;
  for (let i = lastUserIndex + 1; i < messages.length; i++) {
    const msg = messages[i];
    if (msg.role !== MessageRole.Assistant) continue;
    const values = getToolConfigurationFromCustomFields(
      msg.custom_fields?.configuration,
      deploymentSchema,
    );
    if (values) result = { ...result, ...values };
  }
  return result;
};

/**
 * Returns the tool values the conversation's last message sets through its
 * `custom_fields.configuration`, restricted to `toolIds`, plus a key
 * identifying that exact application. `undefined` when the last message is
 * not an assistant message or sets no known tool.
 *
 * Streamed chunks and reloads re-create an identical `configuration`
 * dictionary; comparing keys rather than object identity applies an app's
 * value once and leaves a later user toggle alone until the app sends a
 * different value.
 */
export const getCustomFieldsToolSyncKey = (
  conversationId: string,
  messages: Message[],
  toolIds: readonly string[],
  deploymentSchema?: DeploymentConfigurationSchema | null,
): { key: string; values: Record<string, boolean> } | undefined => {
  const messageIndex = messages.length - 1;
  const last = messages[messageIndex];
  if (last?.role !== MessageRole.Assistant) return undefined;
  const resolved = getToolConfigurationFromCustomFields(
    last.custom_fields?.configuration,
    deploymentSchema,
  );
  if (!resolved) return undefined;
  /* Sorted so a reordered deployment schema does not re-apply the same values. */
  const values = Object.fromEntries(
    toolIds
      .filter((id) => id in resolved)
      .sort()
      .map((id) => [id, resolved[id]]),
  );
  if (Object.keys(values).length === 0) return undefined;
  return {
    key: `${conversationId}|${messageIndex}|${JSON.stringify(values)}`,
    values,
  };
};

/**
 * Returns whether the message's `form_schema` disables free-text input,
 * making the form it carries the only reply path. The flag is read off the
 * schema's top level, next to `properties`, the same key the
 * deployment-configuration endpoint maps.
 */
export const isChatMessageInputDisabledByFormSchema = (
  formSchema: DeploymentConfigurationSchema | undefined,
): boolean => formSchema?.['dial:chatMessageInputDisabled'] === true;

/**
 * Returns whether the conversation's last message disables free-text input
 * through its `form_schema`. Read off the LAST assistant message: each agent
 * reply re-arms or lifts the block. A non-assistant last message (or no
 * message at all) never disables the input.
 */
export const isChatMessageInputDisabledByLastMessage = (
  messages: Message[],
): boolean => {
  const last = messages[messages.length - 1];
  if (last?.role !== MessageRole.Assistant) return false;
  return isChatMessageInputDisabledByFormSchema(
    last.custom_content?.form_schema,
  );
};

/**
 * Normalises a stored response-format string to the current enum. Legacy data
 * may contain `'Markdown'` or `'PlainText'` (capital-first) instead of the
 * current enum values `'markdown'` / `'plain_text'`.
 */
export const normalizeResponseFormat = (
  value: string | undefined,
): ResponseFormat => {
  const lower = (value ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (lower === 'plaintext') return ResponseFormat.PlainText;
  return ResponseFormat.Markdown;
};
