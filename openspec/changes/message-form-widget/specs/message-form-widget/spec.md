# Spec Delta

## Purpose

Specifies that an assistant message's `custom_content.form_schema` is rendered as a form built from the whole schema — with the `dial:widget: "buttons"` property rendered as a buttons control inside the form — and that submitting it sends `custom_content.form_value` on the next user turn. Also pins that message `form_schema` never drives tool toggles.

## ADDED Requirements

### Requirement: Whole form_schema renders as a form

An assistant message's `custom_content.form_schema` SHALL be rendered as a form whose fields come from the schema's own `properties` (not from a nested `dial:widget: "form"` property — the whole `form_schema` is the form). The form's heading/caption come from the schema's top-level `title`/`description`. A message without `form_schema`, or with a schema that has no renderable properties, SHALL render no form.

#### Scenario: Schema properties render as fields
- **WHEN** an assistant message's `form_schema` is `{ "type": "object", "title": "Pick a plan", "properties": { "plan": { "type": "string", "title": "Plan" }, "seats": { "type": "integer", "title": "Seats" } } }`
- **THEN** a form titled "Pick a plan" renders under the assistant message with a "Plan" text field and a "Seats" numeric field

#### Scenario: No form_schema renders no form
- **WHEN** an assistant message has no `custom_content.form_schema`
- **THEN** no form renders under that message

#### Scenario: Schema without properties renders no form
- **WHEN** an assistant message's `form_schema` has no `properties` or an empty `properties` object
- **THEN** no form renders under that message

### Requirement: dial:widget "buttons" is a starter-like widget, not a form field

A `form_schema` property carrying `dial:widget: "buttons"` SHALL NOT render inside the form. It SHALL render as a quick-reply buttons widget below the message (the same slot and behavior as starters), and selecting a button SHALL go through the starter submission path. The remaining properties of the same schema render as the form; a schema with only a buttons property renders no form, only the buttons.

#### Scenario: Buttons widget renders below the message, outside the form
- **WHEN** `form_schema.properties.button` is `{ "dial:widget": "buttons", "oneOf": [{ "const": 1, "title": "Yes" }, { "const": 2, "title": "No" }] }` alongside a text field
- **THEN** the form renders only the text field, and two buttons "Yes" and "No" render as quick-reply buttons under the message

#### Scenario: Button click submits through the starter path as form_value
- **WHEN** the user clicks the "No" button (`const: 2`, `submit: true`)
- **THEN** the next user turn's `custom_content.form_value` is `{ "button": 2 }` and the visible message text follows the starter rules (`populateText`/`title`)

### Requirement: Supported schema subset

The form SHALL support a flat JSON Schema subset in `form_schema.properties`: `string` (text input), `number`/`integer` (numeric input), `boolean` (checkbox), and `enum`/`oneOf` with string or number `const` values (select). It SHALL honor `required`, `default`, `minLength` (strings), and `minimum` (numbers). Entries of type `array` or `object`, `dial:widget: "buttons"` properties, and any other unsupported shape SHALL be skipped without blocking the rest of the form.

#### Scenario: All supported field types render
- **WHEN** the schema contains a `string`, an `integer`, a `boolean`, and an `enum` property
- **THEN** the form renders a text input, a numeric input, a checkbox, and a select respectively

#### Scenario: Unsupported property is skipped
- **WHEN** the schema contains `properties.tags` with `"type": "array"` alongside supported properties
- **THEN** no field renders for `tags` and the other fields render normally

### Requirement: Fields are seeded from defaults

Each field SHALL be seeded from its property's `default` when present.

#### Scenario: Defaults seed the fields
- **WHEN** a schema property has `"default": "Chuck"`
- **THEN** the field renders with "Chuck" as its initial value

### Requirement: Hand-rolled validation gates the submit button

Validation SHALL be hand-rolled (no schema-validation library): a `required` field fails when empty, a string fails `minLength` when shorter, a number fails `minimum` when lower, and a `required` select fails when no option is chosen. The submit button SHALL be disabled while any field is invalid or a required field is empty. Validation feedback SHALL be visible per failing field and announced to assistive technology through a live region.

#### Scenario: Submit disabled while a required field is empty
- **WHEN** the form has a required empty text field
- **THEN** the submit button is disabled

#### Scenario: Submit enables when valid
- **WHEN** every required field is filled and every constraint is satisfied
- **THEN** the submit button becomes enabled

### Requirement: Form submission sends form_value

Submitting a valid form SHALL send the collected values as `custom_content.form_value` — a map of property key to field value — on the next user turn, through the same completion path a submitted starter uses. The values SHALL NOT be merged into `custom_content.configuration_value`. Resubmitting SHALL be allowed, matching starter-button behavior.

#### Scenario: Submit sends form values
- **WHEN** the user fills `plan: "pro"`, `seats: 5` and submits
- **THEN** the next user turn's `custom_content.form_value` is `{ "plan": "pro", "seats": 5 }` and `configuration_value` carries no form values

#### Scenario: Tool toggles still forwarded
- **WHEN** a tool is toggled on and the user submits a form
- **THEN** `custom_content.form_value` carries the form values AND `custom_content.configuration_value` carries the tool state

### Requirement: Form state is per message and survives re-renders

The form's field state SHALL live inside the form widget, seeded once from `default` values, keyed per assistant message so streaming re-renders and unrelated conversation updates do not reset user input. A reload of the conversation SHALL re-render the form from the persisted `form_schema` with defaults re-applied (draft field values are not persisted).

#### Scenario: Streaming does not reset input
- **WHEN** the user has typed into a form field and a later chunk of the same assistant message arrives
- **THEN** the typed value is preserved

#### Scenario: Reload re-renders the form with defaults
- **WHEN** the user reloads a conversation whose last assistant message carries a `form_schema`
- **THEN** the form renders again with `default` values applied and no user edits

### Requirement: Form rendering location and streaming visibility

The form an assistant message carries in its `custom_content.form_schema` SHALL render inside the assistant message bubble, below the message body text and above the message actions bar. While the assistant message is streaming, the form SHALL be hidden and appear when the message finishes streaming.

#### Scenario: Form hidden while streaming
- **WHEN** the assistant message carrying a `form_schema` is still streaming
- **THEN** no form renders under it

#### Scenario: Form appears when streaming completes
- **WHEN** the streaming of the assistant message carrying a `form_schema` completes
- **THEN** the form renders inside the bubble, below the message body and above the actions bar

### Requirement: Message form_schema never drives tool toggles

No property of an assistant message's `custom_content.form_schema` SHALL influence the tools-menu toggle state — neither live during streaming nor on conversation load. Tool toggles SHALL be derived only from the selected deployment's configuration schema and restored only from the last user message's `custom_content.configuration_value`.

#### Scenario: Boolean form_schema property does not flip a toggle
- **WHEN** an assistant message's `form_schema` has `properties.deep_research = { "type": "boolean", "default": true }` and the deployment configuration also defines a `deep_research` tool
- **THEN** the Deep Research toggle keeps its state from the deployment configuration / last user `configuration_value` and does not change when the message streams or the conversation reloads
