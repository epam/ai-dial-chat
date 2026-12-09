# @epam/ai-dial-schema-form

## Overview

The host passes an assistant message’s root `custom_content.form_schema` to `parseFormSchema`. The parser excludes buttons widgets and legacy suggestion choices. The host renders suggestions independently and sends the submitted fields as `custom_content.form_value`.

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
- `@epam/ai-dial-ui-kit` ^0.17.10
- `@epam/ai-dial-chat-shared` *

## Components

### SchemaForm

Renders the parsed form: a heading from the schema `title`, a caption from `description`, one kit control per field, and a submit button that is disabled while any field is invalid. The form fills its container up to 640 px on desktop and uses the full available width on phones and tablets. Untouched fields show no validation errors. Submit stays disabled until the entire form is valid. Field state lives inside the component, seeded once from `default` values — key it per message so streaming re-renders do not reset input.

```tsx
import { SchemaForm } from '@epam/ai-dial-schema-form';

<SchemaForm
  parsed={parsed}
  onSubmit={(values) => sendFormValue(values)}
  labels={{ submitLabel: t('Submit') }}
  colors={{ background: 'var(--bg-layer-base)' }}
  submittedValues={savedAnswer}
  disabled={isReadOnly || !isLastMessage}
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

- `SchemaFormProps` — `parsed`, `onSubmit`, optional `submittedValues`, `labels`, `colors`, `disabled`, `titleClassName`, `descriptionClassName`. Mount a new instance when switching from editing to history. Only known keys from the saved answer override defaults.
- `SchemaFormLabels` — `submitLabel`, `requiredLabel`, `minLengthLabel` (`{min}` placeholder), `minimumLabel` (`{min}` placeholder).
- `SchemaFormColors` — `background`, `border`, `text`; rendered as `--schema-form-bg`, `--schema-form-border`, `--schema-form-text`.
- `ParsedFormSchema`, `FormField`, `FormFieldOption`, `FormFieldType` — the parse output.
- `FormErrors`, `FieldError`, `FieldErrorCode` — the validation output.

## CSS classes

| Class                   | Element                              |
| ----------------------- | ------------------------------------ |
| `dial-schema-form-root` | Form root container (`role="group"`) |
