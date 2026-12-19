import type {
  DeploymentConfigurationSchema,
  StarterOption,
} from '@epam/ai-dial-chat-shared';
import { getQuickAppConversationStarters } from './quick-app-conversation-starters';

/**
 * Returns the text to populate in the input when a starter button is selected.
 * Falls back to the button title if `populateText` is empty.
 */
export const getStarterPopulateText = (starter: StarterOption): string =>
  starter['dial:widgetOptions'].populateText || starter.title;

/**
 * Extracts starter options, the schema property key (`'starter'` or `'button'`),
 * and the optional description text from a deployment configuration schema.
 *
 * - `propertyKey` — `'starter'` or `'button'`; used to build `configuration_value`.
 * - `description` — human-readable prompt shown above the buttons (only present for `button` properties).
 *
 * Returns an empty starters array and `undefined` fields when no matching property is found.
 */
export const getStartersFromSchema = (
  schema: DeploymentConfigurationSchema | null | undefined,
): {
  starters: StarterOption[];
  propertyKey: string | undefined;
  description: string | undefined;
} => {
  const properties = schema?.properties;
  if (!properties) {
    return { starters: [], propertyKey: undefined, description: undefined };
  }

  let key: string | undefined;
  if ('starter' in properties) {
    key = 'starter';
  } else if ('button' in properties) {
    key = 'button';
  }

  if (!key) {
    return { starters: [], propertyKey: undefined, description: undefined };
  }

  const property = properties[key];
  const oneOf = property?.oneOf;
  const description =
    typeof property?.description === 'string'
      ? property.description
      : undefined;

  if (!Array.isArray(oneOf)) {
    return { starters: [], propertyKey: key, description };
  }

  return { starters: oneOf as StarterOption[], propertyKey: key, description };
};

/** Starter buttons, intro text and input state of a new conversation with one deployment. */
export interface NewConversationStarters {
  /** Starter buttons shown under the composer. */
  starters: StarterOption[];
  /** Schema property a selected starter's `const` is sent under; `undefined` for Quick App starters. */
  propertyKey: string | undefined;
  /** Schema property description, the fallback text of a starter without its own; `undefined` for Quick App starters. */
  description: string | undefined;
  /** Text shown with the starters. */
  introText: string | undefined;
  /** Whether the message input is disabled, so the starters are the way to begin. */
  isChatMessageInputDisabled: boolean;
}

/** Returns the starters of a new conversation: a Quick App's own starters when it has any, otherwise the configuration schema's. */
export const resolveNewConversationStarters = (
  schema: DeploymentConfigurationSchema | null | undefined,
  conversationStarters: unknown,
): NewConversationStarters => {
  const quickApp = getQuickAppConversationStarters(conversationStarters);
  if (quickApp.starters.length > 0) {
    return {
      starters: quickApp.starters,
      propertyKey: undefined,
      description: undefined,
      introText: quickApp.introText,
      isChatMessageInputDisabled: quickApp.isChatMessageInputDisabled,
    };
  }
  const { starters, propertyKey, description } = getStartersFromSchema(schema);
  return {
    starters,
    propertyKey,
    description,
    introText: description ?? quickApp.introText,
    isChatMessageInputDisabled: !!schema?.isChatMessageInputDisabled,
  };
};
