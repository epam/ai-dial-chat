# Proposal

## Why

Today an assistant message can switch tools-menu toggles through the boolean properties of its `custom_content.form_schema`: `getToolConfigurationFromFormSchema` / `getFormSchemaToolSyncKey` / `getLatestToolConfiguration` (`libs/chat-hooks/src/conversation/message-utils.ts`) read them and mutate the toggles, and `Conversation.tsx` applies them live during streaming and on load. Toggles and all other configuration must come **only from the deployment configuration** (`selectedDeploymentConfiguration`) and mutate only through user messages' `configuration_value` — a message `form_schema` has nothing to do with them.

## What Changes

- **Remove the message `form_schema` → tool-toggle coupling**: `getToolConfigurationFromFormSchema`, `getFormSchemaToolSyncKey`, and `getLatestToolConfiguration` are deleted (restore uses the existing `getLastUserMessageToolConfiguration`, i.e. only the last user message's `configuration_value`), as are the live-sync effect and `appliedFormSchemaKeyRef` in `apps/chat/src/pages/Conversation/Conversation.tsx`. Toggles are derived only from `selectedDeploymentConfiguration` (`useToolsMenu`) and restored only from the last user message's `configuration_value`.
- **Tools-menu fix**: toggles are no longer reset when the same deployment's configuration is refetched (reset only on deployment change / tool-id set change); a restore that lands before the schema arrives is buffered and applied once the schema loads (`pendingRestoreRef`).
- **New input flag**: `dial:chatMessageInputDisabled` at the top level of the last assistant message's `form_schema` disables free-text input (`isChatMessageInputDisabledByLastMessage` in `message-utils.ts`, used in `ConversationView.tsx`).
- **BREAKING (behavioral)**: assistant messages can no longer switch tool toggles through `form_schema`; apps that relied on this (e.g. StatGPT `deep_research`) must pass the state through the deployment configuration / `configuration_value`.

## Capabilities

### Modified Capabilities
- `chat-input-tools-menu`: the requirement "Tool selection driven by an assistant message's form_schema" is removed, as is the form_schema overlay in restore-on-load; toggles are derived only from the deployment configuration, restore only from the last user message's `configuration_value`; the requirement "Tool toggles survive a configuration refetch" is added.

## Impact

- `libs/chat-hooks/src/conversation/message-utils.ts` — removal of the form_schema→tools functions, addition of `isChatMessageInputDisabledByFormSchema` / `isChatMessageInputDisabledByLastMessage`.
- `libs/chat-hooks/src/useToolsMenu/useToolsMenu.ts` — toggle-reset fix on refetch, `pendingRestoreRef`.
- `apps/chat/src/pages/Conversation/Conversation.tsx` — removal of the live-sync effect and form_schema restore; load restore via `getLastUserMessageToolConfiguration`.
- `apps/chat/src/components/ConversationView/ConversationView.tsx` — `isInputDisabled` derived from the last message.
- `libs/chat-hooks/README.md` — removal of the deleted-helpers section.
- Specs: delta to `chat-input-tools-menu`.
- **Not part of this change** (separate PR): rendering message `form_schema` as a form — see the `message-form-widget` change.
- Unchanged: backend, configuration endpoint, OpenAPI client.
