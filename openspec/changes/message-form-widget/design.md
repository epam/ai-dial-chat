# Design

## Context

- `custom_content.form_schema` of an assistant message is streamed (replace, last wins) on both client (`libs/chat-hooks/src/conversation/useConversationStream/apply-chunk.ts`) and server (`apps/chat-api/src/conversations/utils/apply-chunk.server.ts`), and persisted — available after reload.
- Today `getStartersFromSchema` (`libs/chat-hooks/src/conversation/starter-option.ts`) reduces the whole schema to `properties.starter`/`properties.button` oneOf pills, rendered by `getMessageStarterProps` (`apps/chat/src/components/ConversationView/utils/message-display.ts`) in `ConversationMessageItem.tsx`.
- The wire contract for submission already exists: `custom_content.form_value` is accepted by `MessageCustomContentDto`, persisted by `conversation-history-builder.ts`, forwarded to DIAL Core verbatim; the starter submission path in `useConversationHandlers.ts` already builds an optimistic user message with `form_value` + `configuration_value` and streams.

Constraints:

- Lib isolation (AGENTS.md): `libs/*` stay host-agnostic — labels via `*Labels` props, colors via `*Colors`/`buildCssVars`, no i18n/routing/API imports. `libs/chat-hooks` holds pure functions only.
- Starter path from the **deployment configuration** endpoint (new-chat screen) is untouched — configuration starters stay starters.
- Backend needs no changes; `form_schema`/`form_value` already pass end-to-end.

## Goals / Non-Goals

**Goals:**
- Render message `form_schema` as a form built from the whole schema, with `dial:widget: "buttons"` as a buttons widget below the message; submit → `form_value`.
- Non-submit buttons (`dial:widgetOptions.submit: false`) populate the chat input instead of sending.

**Non-Goals:**
- Backend / OpenAPI / DIAL Core changes.
- Configuration-endpoint forms on the new-chat screen.
- Arrays, nested objects, `anyOf`/`if`/`then`, custom widgets, uiSchema.
- Persisting draft form values across reloads.
- ajv or any schema-validation dependency.
- Removing the message `form_schema` → tool-toggle coupling (separate PR #10077).

## Decisions

### D1: Whole form_schema is the form

`parseFormSchema` takes the `form_schema` root itself: fields from `schema.properties`, heading from `schema.title`, caption from `schema.description`, `required` from `schema.required`. A property marked `dial:widget: "buttons"` is NOT a form field — it is a buttons widget rendered separately (`getFormButtonsFromSchema` in chat-hooks) and is skipped by the parser.

### D2: New lib `libs/schema-form` (`@epam/ai-dial-schema-form`)

`SchemaForm` component + `parse-form-schema.ts` + `validate-form-values.ts`, following `.claude/rules/libs.md`: `SchemaFormLabels`/`SchemaFormColors` props, `buildCssVars`, `dial-*` classes, README, `styles.css` export, `npm run validate:docs`, boundary tag in `eslint.config.mjs`, entry in `docs/architecture.md`.

### D3: Dispatch in the app message-display layer

`message-display.ts` gains `getMessageFormProps` (parse `msg.custom_content?.form_schema`; form hidden while streaming, disabled for every message but the last) and `getMessageButtonProps` (buttons widget from `dial:widget: "buttons"`). `ConversationMessageItem` passes the form into `AssistantMessageBubble`'s form slot via the app-level `SchemaFormWrapper` (parsing stays out of `libs/conversation-messages`).

### D4: Submission reuses the starter completion path

`useConversationHandlers` gains `submitForm(values, title)`: optimistic user message with `custom_content.form_value = values` plus active `toolConfigurationValue` as `configuration_value`, streamed exactly like a starter. Visible text: schema `title` or a localized fallback (`formSubmittedFallbackText`). A button with `submit: false` calls `onPopulateInput` with the button's `populateText` (fallback `description`) and sends nothing.

### D5: Uncontrolled form state keyed per message

Form holds its own field state seeded from `default`s; host renders with `key` per message id so streaming chunks don't reset input; reload re-applies defaults (drafts not persisted).

### D6: Hand-rolled validation, kit components, a11y

Validation subset (`required`, `minLength`, `minimum`, enum presence) as pure functions in the lib; kit `SchemaRenderer`/`Input`/`Select`/checkbox with `error`/`caption` wiring; submit disabled while invalid; per-field errors announced via kit `LiveRegion`; form root `role="group"` labelled by schema title. No new dependency.

## Risks / Trade-offs

- [LLM-generated schemas outside the supported subset] → unsupported properties skipped, zero-field schema renders nothing (graceful).
- [Form under a streaming message resetting on chunks] → per-message key + characterization test.
- [New lib overhead (manifest, docs, boundaries lint)] → follow `.claude/rules/libs.md`; `tools/module-boundaries.spec.mjs` must pass.

## Migration Plan

Frontend-only, additive change; no data migration (stored `form_schema` that used to render as starter pills now renders as a form + buttons). Rollback = revert the PR.

## Open Questions

- Exact i18n keys for the form submit label and validation messages — decided at implementation in `en.json` + `translation-keys.ts`.
