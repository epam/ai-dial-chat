# @epam/ai-dial-schema-form

## Overview

A schema-driven form widget for assistant messages. An assistant message's `custom_content.form_schema` IS the form: the host parses the whole schema (fields from `properties`, heading from `title`, caption from `description`) and renders an interactive form. A property marked `dial:widget: "buttons"` is NOT a form field — it is a starter-like buttons widget rendered separately by the host (see `getButtonsWidgetFromSchema` in `@epam/ai-dial-chat-hooks`) and is skipped by the parser. Submitting returns the collected values so the host can send them as `custom_content.form_value` on the next user turn.

The library is host-agnostic: no i18n, routing, API, or app-context imports. All user-visible strings come from the `labels` prop (English defaults), all colors from the `colors` prop rendered as CSS variables with fallbacks.

## Installation

```json
{
  "dependencies": {
    "@epam/ai-dial-schema-form": "^0.0.1"
  }
}
```

```ts
import '@epam/ai-dial-schema-form/styles.css';
```

## Peer Dependencies

- `react` ^19
- `@epam/ai-dial-ui-kit` ^0.17.7
- `@epam/ai-dial-chat-shared` *

## Components

### SchemaForm

Renders the parsed form: a heading from the schema `title`, a caption from `description`, one kit control per field, and a submit button that is disabled while any field is invalid. Field state lives inside the component, seeded once from `default` values — key it per message so streaming re-renders do not reset input.

```tsx
import { SchemaForm } from '@epam/ai-dial-schema-form';

<SchemaForm
  parsed={parsed}
  onSubmit={(values) => sendFormValue(values)}
  labels={{ submitLabel: t('Submit') }}
  colors={{ background: 'var(--bg-layer-base)' }}
  disabled={!isLastMessage}
/>;
```

## Utilities

### parseFormSchema

Parses a whole message `form_schema` into a `ParsedFormSchema`. Supports flat `string`, `number`, `integer`, `boolean`, `enum`/`oneOf` (select) fields, honoring `required`, `default`, `minLength`, `minimum`, `title`, and `description`. Unsupported entries are skipped; returns `undefined` when no supported field parses.

```ts
import { parseFormSchema } from '@epam/ai-dial-schema-form';

const parsed = parseFormSchema(message.custom_content?.form_schema);
if (!parsed) return null; // no supported fields — render nothing
```

### validateFormValues

Hand-rolled validation over the parsed fields. Returns per-field error descriptors (`{ code: 'required' | 'minLength' | 'minimum', min? }`) instead of formatted text, so the host language never leaks into the lib.

```ts
import { validateFormValues, isFormValid } from '@epam/ai-dial-schema-form';

const errors = validateFormValues(parsed.fields, values);
const valid = isFormValid(errors);
```

## Types

- `SchemaFormProps` — `parsed`, `onSubmit`, optional `labels`, `colors`, `disabled`.
- `SchemaFormLabels` — `submitLabel`, `requiredLabel`, `minLengthLabel` (`{min}` placeholder), `minimumLabel` (`{min}` placeholder).
- `SchemaFormColors` — `background`, `border`, `text`; rendered as `--schema-form-bg`, `--schema-form-border`, `--schema-form-text`.
- `ParsedFormSchema`, `FormField`, `FormFieldOption`, `FormFieldType` — the parse output.
- `FormErrors`, `FieldError`, `FieldErrorCode` — the validation output.

## CSS classes

| Class                   | Element                              |
| ----------------------- | ------------------------------------ |
| `dial-schema-form-root` | Form root container (`role="group"`) |
