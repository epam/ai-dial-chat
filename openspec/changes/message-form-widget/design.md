## Context

Chat already handles suggestions in `getMessageStarterProps` and persists `custom_content.form_value`. The same message may include editable properties.

## Goals / Non-Goals

Support flat forms, validation and submitted history. Keep existing suggestion behavior, composer policy and tool state. A mixed message accepts a single structured answer. Draft persistence and nested fields are outside this change.

## Decisions

- Parse root properties in `libs/schema-form`. Exclude buttons widgets and legacy `starter` or `button` choices. Filter the required keys and saved values with the same list. Omit the form when no controls remain.
- Use the kit's flat SchemaRenderer. Its oneOf selection can report null, so render a string enum and convert labels back to typed constants. Validate all fields immediately to gate Submit. Show required errors inline after interaction and announce additional errors for edited fields in a live region.
- Reuse the assistant bubble's afterContent slot. The form appears once streaming finishes. It fills the available width with a 640 px desktop cap. Key the editable instance by message identity and remount it as read-only when a reply follows. Seed known fields from that reply's form_value or schema defaults. A suggestion contributes no form fields. When the next user message has form_value, including an empty object or a zero-valued button choice, disable suggestions on that form. A free-text reply only locks the historical form. Messages with suggestions alone keep their previous behavior.
- Share the optimistic append and stream operation between submitForm and submitStarter. Each determines its own text and values. For a form, use the trimmed schema title or the localized fallback for both visible and completion text. Active tool choices travel in configuration_value.

## Risks / Trade-offs

A free-text reply or a suggestion can end a turn without a submitted form. The historical widget then shows defaults. Reloading an unanswered turn discards unsent edits.

## Migration Plan

Existing conversations already carry the schema and answers. No storage migration is needed.
