# Spec Delta

## Purpose

Specifies that an assistant message's `custom_content.form_schema` is rendered as a form built from the whole schema — with the `dial:widget: "buttons"` property rendered independently as existing suggestions — and that submitting it sends `custom_content.form_value` on the next user turn. Also pins that message `form_schema` never drives tool toggles.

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

A `form_schema` property carrying `dial:widget: "buttons"` SHALL NOT render inside the form. Existing suggestions SHALL keep their starter submission path and error-action routing. The form SHALL also exclude legacy `starter` and `button` properties carrying `oneOf`. The remaining properties of the same schema render as the form; a schema with only a buttons property renders no form, only the buttons.

#### Scenario: Buttons widget renders below the message, outside the form
- **WHEN** `form_schema.properties.button` is `{ "dial:widget": "buttons", "oneOf": [{ "const": 1, "title": "Yes" }, { "const": 2, "title": "No" }] }` alongside a text field
- **THEN** the form renders only the text field, and two buttons "Yes" and "No" render as quick-reply buttons under the message

#### Scenario: Either structured reply locks the form and its suggestions
- **WHEN** the user submits a form or sends a suggestion from the same message
- **THEN** the form and all its suggestions SHALL stay visible and disabled, including after reload
- **AND** free-text replies and messages containing only suggestions SHALL keep existing suggestion behavior

#### Scenario: A suggestion submits zero instead of the form fields
- **WHEN** the user chooses a suggestion with `const: 0` in a message with a form
- **THEN** the user turn carries only the suggestion key and its zero value in `form_value`
- **AND** reopening the conversation shows the disabled form with defaults and disabled suggestions

#### Scenario: A free-text reply follows a form
- **WHEN** the user replies in the composer without a structured value
- **THEN** the historical form is read-only and its suggestions retain their existing behavior

#### Scenario: Button click submits through the starter path as form_value
- **WHEN** the user clicks the "No" button (`const: 2`, `submit: true`)
- **THEN** the next user turn's `custom_content.form_value` is `{ "button": 2 }` and the visible message text follows the starter rules (`populateText`/`title`)

### Requirement: Supported schema subset

The form SHALL support a flat JSON Schema subset in `form_schema.properties`: `string` (text input), `number`/`integer` (numeric input), `boolean` (toggle), and `enum`/`oneOf` with string or number `const` values (select). It SHALL honor `required`, `default`, `minLength` (strings), and `minimum` (numbers). Entries of type `array` or `object`, `dial:widget: "buttons"` properties, and any other unsupported shape SHALL be skipped without blocking the rest of the form.

#### Scenario: All supported field types render
- **WHEN** the schema contains a `string`, an `integer`, a `boolean`, and an `enum` property
- **THEN** the form renders a text input, a numeric input, a toggle, and a select respectively

#### Scenario: Unsupported property is skipped
- **WHEN** the schema contains `properties.tags` with `"type": "array"` alongside supported properties
- **THEN** no field renders for `tags` and the other fields render normally

### Requirement: Fields are seeded from defaults

Each field SHALL be seeded from its property's `default` when present.

#### Scenario: Defaults seed the fields
- **WHEN** a schema property has `"default": "Chuck"`
- **THEN** the field renders with "Chuck" as its initial value

### Requirement: Hand-rolled validation gates the submit button

The form SHALL disable Submit whenever a required value is missing or a field violates `minLength` or `minimum`. Validation SHALL use the supported constraints without an additional schema library. Only fields the user has interacted with SHALL show errors. The renderer shows required errors inline and the form announces additional constraint errors in a live region.

#### Scenario: Clear an edited field
- **WHEN** the user enters a name and clears it while another required field remains untouched
- **THEN** only the name field shows a required error

#### Scenario: Submit disabled while a required field is empty
- **WHEN** the form has a required empty text field
- **THEN** the submit button is disabled and untouched fields show no errors

#### Scenario: Submit enables when valid
- **WHEN** every required field is filled and every constraint is satisfied
- **THEN** the submit button becomes enabled

### Requirement: Form submission sends form_value

Submitting a valid form SHALL send the collected values as `custom_content.form_value` — a map of property key to field value — on the next user turn, through the same completion path a submitted starter uses. The values SHALL NOT be merged into `custom_content.configuration_value`. Only the last assistant message in a writable conversation SHALL allow submission.

#### Scenario: Submit sends form values
- **WHEN** the user fills `plan: "pro"`, `seats: 5` and submits
- **THEN** the next user turn's `custom_content.form_value` is `{ "plan": "pro", "seats": 5 }` and `configuration_value` carries no form values

#### Scenario: Tool toggles still forwarded
- **WHEN** a tool is toggled on and the user submits a form
- **THEN** `custom_content.form_value` carries the form values AND `custom_content.configuration_value` carries the tool state

### Requirement: Form state is per message and survives re-renders

The form's field state SHALL live inside the form widget, seeded once from `default` values, keyed per assistant message so streaming re-renders and unrelated conversation updates do not reset user input. A historical form SHALL be read-only and restore its known fields from the immediately following user message’s `form_value`. Unanswered fields use defaults. Draft field values are not persisted.

#### Scenario: Unrelated updates preserve input
- **WHEN** the user has typed into a form field and the conversation re-renders without changing that message
- **THEN** the typed value is preserved

#### Scenario: Reload re-renders the form with defaults
- **WHEN** the user reloads a conversation whose last message is an unanswered assistant form
- **THEN** the form renders again with `default` values applied and no user edits

#### Scenario: Reload restores a submitted answer

- **WHEN** a user reply immediately after a form carries `form_value` with submitted fields
- **THEN** the historical form displays those values in read-only controls and ignores unrelated keys

#### Scenario: Shared conversation

- **WHEN** the conversation is read-only
- **THEN** the last form is also read-only and Submit is disabled

### Requirement: Form rendering location and streaming visibility

The form an assistant message carries in its `custom_content.form_schema` SHALL render inside the assistant message bubble, below the message body text and above the message actions bar. The form SHALL occupy the available content width, capped at 640 px on desktop. While the assistant message is streaming, the form SHALL be hidden and appear when the message finishes streaming.

#### Scenario: The form fills the message column
- **WHEN** the available message width is 720 px
- **THEN** the form occupies 720 px below the desktop breakpoint and 640 px at or above it
- **AND** a narrower message column always constrains the form

#### Scenario: Form hidden while streaming
- **WHEN** the assistant message carrying a `form_schema` is still streaming
- **THEN** no form renders under it

#### Scenario: Form appears when streaming completes
- **WHEN** the streaming of the assistant message carrying a `form_schema` completes
- **THEN** the form renders inside the bubble, below the message body and above the actions bar

### Requirement: Message form_schema never drives tool toggles

No property of an assistant message's `custom_content.form_schema` SHALL influence the tools-menu toggle state — neither live during streaming nor on conversation load. Tool toggles SHALL be derived only from the selected deployment's configuration schema and restored using existing user configuration and assistant `custom_fields.configuration` overrides.

#### Scenario: Boolean form_schema property does not flip a toggle
- **WHEN** an assistant message's `form_schema` has `properties.deep_research = { "type": "boolean", "default": true }` and the deployment configuration also defines a `deep_research` tool
- **THEN** the form default leaves the Deep Research toggle unchanged during streaming and on reload. Existing `custom_fields.configuration` overrides still apply
