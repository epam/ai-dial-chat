# Proposal

## Why

An assistant message's `custom_content.form_schema` is the JSON Schema of a **form** the app embedded in its reply (the user answers through its controls, submit goes to `form_value`). Today the code reduces the whole schema to `properties.starter`/`properties.button` oneOf pills (`getStartersFromSchema`), and no form is rendered as such.

## What Changes

- **The whole message `form_schema` is the form**: render a form from the whole message schema (fields from `properties`, `required`, `title`/`description`), where a property with `dial:widget: "buttons"` is a separate buttons widget below the message, not a form field.
- New lib `libs/schema-form` (`@epam/ai-dial-schema-form`): parse/validate/render following `.claude/rules/libs.md` conventions.
- Dispatch in the app message-display layer, form slot in `AssistantMessageBubble`, form submit → `custom_content.form_value` of the next user message via the existing starter path in `useConversationHandlers`.
- A button with `dial:widgetOptions.submit: false` does not send; it populates the chat input (`onPopulateInput`).
- i18n: new form strings (submit, validation errors, buttons aria-label) — `en.json` + `translation-keys.ts`.

## Capabilities

### New Capabilities
- `message-form-widget`: render an assistant message with `custom_content.form_schema` as a form built from the whole schema, submit → `custom_content.form_value` of the next user turn. Covers `libs/schema-form`, dispatch in message-display, form slot in the bubble, submit path in `useConversationHandlers`.

## Impact

- New lib `libs/schema-form` + its registration (`tsconfig.base.json`, `tsconfig.json`, `apps/chat/vite.config.mts`, `docs/architecture.md`, `package-lock.json`).
- `apps/chat/src/components/ConversationView/utils/message-display.ts`, `ConversationMessageItem.tsx`, `ConversationView.tsx`, new `SchemaFormWrapper.tsx`.
- `libs/conversation-messages` — form slot in `AssistantMessageBubble`, `starters` → `buttons`.
- `libs/chat-hooks/src/conversation/form-buttons.ts` (new), `useConversationHandlers.ts` (`submitForm`, `handleFormButtonSelect`, `onPopulateInput`), `entry-points/conversation.ts`, `index.ts`.
- `apps/chat/src/pages/Conversation/Conversation.tsx` — wiring the new handlers.
- i18n keys in `en.json` + `chat.ts`.
- Specs: new `message-form-widget`, non-submit button scenario in `chat-hooks-conversation-handlers`.
- **Not part of this change** (separate PR #10077): removing the message `form_schema` → tool-toggle coupling and the toggle-restore fix — see the archived change `2026-11-30-form-schema-not-tool-config`.
- Unchanged: backend (`form_schema`/`form_value` already pass end-to-end), configuration endpoint, new-chat starters from configuration, OpenAPI client.
