import type {
  DeploymentConfigurationSchema,
  StarterOption,
} from '@epam/ai-dial-chat-shared';

/**
 * Extracts a `dial:widget: "buttons"` widget from a message's `form_schema`:
 * the property's `oneOf` entries as button options, the property key (used to
 * build `form_value`), and the property's `description` as the text shown
 * above the buttons. Returns empty/undefined when the schema carries no
 * buttons widget. Unlike `getStartersFromSchema` (deployment configuration),
 * this reads any property marked `dial:widget: "buttons"`, not just
 * `starter`/`button` keys.
 *
 * The returned options reuse the `StarterOption` shape (`const`/`title`/
 * `dial:widgetOptions`) because the wire format is shared, but they are
 * message form buttons, not configuration starters.
 */
export const getFormButtonsFromSchema = (
  schema: DeploymentConfigurationSchema | null | undefined,
): {
  buttons: StarterOption[];
  propertyKey: string | undefined;
  description: string | undefined;
} => {
  const properties = schema?.properties;
  if (!properties) {
    return { buttons: [], propertyKey: undefined, description: undefined };
  }

  for (const [key, property] of Object.entries(properties)) {
    if (property?.['dial:widget'] !== 'buttons') continue;
    const oneOf = property.oneOf;
    const description =
      typeof property.description === 'string'
        ? property.description
        : undefined;
    if (!Array.isArray(oneOf)) {
      return { buttons: [], propertyKey: key, description };
    }
    return {
      buttons: oneOf as StarterOption[],
      propertyKey: key,
      description,
    };
  }

  return { buttons: [], propertyKey: undefined, description: undefined };
};
