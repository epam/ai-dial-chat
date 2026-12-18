import {
  getFormButtonsFromSchema,
  getStartersFromSchema,
  isMessageStreaming,
} from '@epam/ai-dial-chat-hooks/conversation';
import { safeDecodeURIComponent } from '@epam/ai-dial-chat-hooks/utils';
import {
  MessageRole,
  type Message,
  type StarterOption,
  type StatusMessage,
} from '@epam/ai-dial-chat-shared';

/*
 * Extracts a human-readable name from a raw deployment ID.
 *
 * IDs follow the pattern:
 *   applications/<bucket>/<url-encoded-name>__<version>
 *
 * Examples:
 *   "applications/.../My%20Agent__0.0.1" → "My Agent 0.0.1"
 *   "gpt-4o"                                    → "gpt-4o"
 */
const parseDeploymentDisplayName = (id: string): string => {
  const lastSegment = id.split('/').pop() ?? id;
  const decoded = safeDecodeURIComponent(lastSegment);
  const separatorIndex = decoded.lastIndexOf('__');
  if (separatorIndex === -1) return decoded;
  const name = decoded.slice(0, separatorIndex);
  const version = decoded.slice(separatorIndex + 2);
  return version ? `${name} ${version}` : name;
};

/**
 * Resolves display props for a `MessageRole.Status` message.
 * Returns `undefined` for non-status messages.
 * Accepts pre-translated strings so i18n stays in the caller.
 */
export const getStatusMessageProps = (
  msg: StatusMessage,
  deploymentLookup: Record<string, { displayName: string }>,
  titleText: string,
  formatBodyText: (from: string, to: string) => string,
): { statusTitleText: string; statusBodyText: string } => {
  const customContent = msg.custom_content;
  const prevName = customContent?.previous_deployment_id
    ? (deploymentLookup[customContent.previous_deployment_id]?.displayName ??
      parseDeploymentDisplayName(customContent.previous_deployment_id))
    : null;
  const newName = customContent?.new_deployment_id
    ? (deploymentLookup[customContent.new_deployment_id]?.displayName ??
      parseDeploymentDisplayName(customContent.new_deployment_id))
    : '';
  return {
    statusTitleText: titleText,
    statusBodyText: formatBodyText(prevName ?? '…', newName),
  };
};

/**
 * Returns `true` when quick-reply starters should be rendered for this message:
 * it must be an assistant message that is not currently streaming.
 */
export const shouldShowStarters = (
  msg: Message,
  index: number,
  totalCount: number,
  isAssistantTyping: boolean,
): boolean =>
  msg.role === MessageRole.Assistant &&
  !isMessageStreaming(msg, index, totalCount, isAssistantTyping);

/**
 * Derives the `starters` and `onSelectStarter` props for a `MessageBubble`
 * from the message's `form_schema` and the current streaming state.
 * Returns `undefined` for both when starters should not be shown.
 */
export const getMessageStarterProps = (
  msg: Message,
  index: number,
  totalCount: number,
  isAssistantTyping: boolean,
  onSelectStarter?: (
    starter: StarterOption,
    propertyKey?: string,
    description?: string,
  ) => void,
): {
  starters: StarterOption[] | undefined;
  errorActions: StarterOption[] | undefined;
  onSelectStarter: ((starter: StarterOption) => void) | undefined;
} => {
  const { starters, propertyKey, description } = getStartersFromSchema(
    msg.custom_content?.form_schema,
  );
  const canShow = shouldShowStarters(msg, index, totalCount, isAssistantTyping);
  /* `oneOf` comes from the app unvalidated, so an entry may lack `dial:widgetOptions`. */
  const regularStarters: StarterOption[] = [];
  const errorStarters: StarterOption[] = [];
  for (const s of starters) {
    (s['dial:widgetOptions']?.isErrorAction === true
      ? errorStarters
      : regularStarters
    ).push(s);
  }
  const activeStarters =
    canShow && regularStarters.length > 0 ? regularStarters : undefined;
  const activeErrorActions =
    canShow && errorStarters.length > 0 ? errorStarters : undefined;
  return {
    starters: activeStarters,
    errorActions: activeErrorActions,
    onSelectStarter:
      (activeStarters || activeErrorActions) && onSelectStarter
        ? (s) => onSelectStarter(s, propertyKey, description)
        : undefined,
  };
};

/**
 * Derives the form props for a message from its `custom_content.form_schema`:
 * the whole schema is the form. Returns `hasForm: false` while the message
 * streams or when the schema parses to no supported field; `isDisabled` for
 * every message but the last (older forms are read-only history).
 */
export const getMessageFormProps = (
  msg: Message,
  index: number,
  totalCount: number,
  isAssistantTyping: boolean,
): { hasForm: boolean; isDisabled: boolean } => {
  const schema = msg.custom_content?.form_schema;
  if (!schema || !schema.properties)
    return { hasForm: false, isDisabled: false };
  const isStreaming = isMessageStreaming(
    msg,
    index,
    totalCount,
    isAssistantTyping,
  );
  if (isStreaming) return { hasForm: false, isDisabled: false };
  const isDisabled = index < totalCount - 1;
  return { hasForm: true, isDisabled };
};

/**
 * Derives the `buttons`/`onSelectButton` props for a `MessageBubble` from the
 * message's `form_schema` `dial:widget: "buttons"` property — a buttons widget
 * (NOT part of the form). Returns `undefined` for both when the message
 * carries no buttons widget or is still streaming. Deployment-configuration
 * starters on the new-chat screen are a separate path.
 */
export const getMessageButtonProps = (
  msg: Message,
  index: number,
  totalCount: number,
  isAssistantTyping: boolean,
  onSelectButton?: (
    button: StarterOption,
    propertyKey?: string,
    description?: string,
  ) => void,
): {
  buttons: StarterOption[] | undefined;
  onSelectButton: ((button: StarterOption) => void) | undefined;
} => {
  const { buttons, propertyKey, description } = getFormButtonsFromSchema(
    msg.custom_content?.form_schema,
  );
  const canShow =
    msg.role === MessageRole.Assistant &&
    !isMessageStreaming(msg, index, totalCount, isAssistantTyping);
  const activeButtons = canShow && buttons.length > 0 ? buttons : undefined;
  return {
    buttons: activeButtons,
    onSelectButton:
      activeButtons && onSelectButton
        ? (b) => onSelectButton(b, propertyKey, description)
        : undefined,
  };
};

/**
 * Returns the sent user-message contents the chat input recalls with Up/Down,
 * or `undefined` when history navigation is disabled so the input has nothing
 * to recall.
 */
export const getInputMessageHistory = (
  messages: readonly Message[],
  isNavigationDisabled: boolean,
): string[] | undefined =>
  isNavigationDisabled
    ? undefined
    : messages.filter((m) => m.role === MessageRole.User).map((m) => m.content);
