# Proposal

## Why

Today an assistant message can switch tools-menu toggles through the boolean properties of its `custom_content.form_schema`: `getToolConfigurationFromFormSchema` / `getFormSchemaToolSyncKey` / `getLatestToolConfiguration` (`libs/chat-hooks/src/conversation/message-utils.ts`) read them and mutate the toggles, and `Conversation.tsx` applies them live during streaming and on load. A message `form_schema` is the schema of a form the app embedded in its reply (rendered as a form, submitted via `form_value` — see the `message-form-widget` capability); it must not drive tool toggles. Per-turn app control of a toggle moves to the DIAL wire-format `custom_fields.configuration` dictionary on the assistant message.

## What Changes

- **Replace the message `form_schema` → tool-toggle coupling with `custom_fields.configuration`**: `getToolConfigurationFromFormSchema`, `getFormSchemaToolSyncKey` are deleted and replaced by `getToolConfigurationFromCustomFields`, `getCustomFieldsToolSyncKey`; `getLatestToolConfiguration` overlays assistant `custom_fields.configuration` values instead of `form_schema` values. The live-sync effect in `apps/chat/src/pages/Conversation/Conversation.tsx` is replaced by `useCustomFieldsToolSync` (restore once per conversation id + apply each new value exactly once).
- **Backend persists `custom_fields`**: `ConversationMessageDto` gains a validated `custom_fields` field (`@IsObject` + `@IsShallowObject` maxDepth 10 / maxKeys 500, OpenAPI `type: 'object'` + `additionalProperties: true`); it is a **server-owned** message field proxied through every background/foreground terminal write, and both chunk assemblers (server + client) merge `delta.custom_fields.configuration` last-wins as a content update.
- **Tools-menu fix**: toggles are no longer reset when the same deployment's configuration is refetched (reset only on deployment change / tool-id set change); a restore that lands before the schema arrives is buffered and applied once the schema loads (`pendingRestoreRef` + `forDeployment` binding).
- **New input flag**: `dial:chatMessageInputDisabled` at the top level of the last assistant message's `form_schema` disables free-text input (`isChatMessageInputDisabledByLastMessage` in `message-utils.ts`, used in `ConversationView.tsx`).
- **BREAKING (behavioral) #1**: assistant messages can no longer switch tool toggles through `form_schema`; apps that relied on this (e.g. StatGPT `deep_research`) SHALL send the value in `custom_fields.configuration` instead.
- **BREAKING (behavioral) #2**: the deployment-configuration flag `isChatMessageInputDisabled` no longer applies inside an open conversation; it governs only the welcome screen (`ConversationRoute`). Inside a conversation the input is blocked only by the message-level flag on the last assistant message.

## Capabilities

### Modified Capabilities
- `chat-input-tools-menu`: the requirement "Tool selection driven by an assistant message's form_schema" is replaced by "Tool selection driven by an assistant message's custom_fields.configuration"; the restore-on-load overlay reads `custom_fields.configuration` instead of `form_schema`; the requirement "Tool toggles survive a configuration refetch" is added.
- `chat-input-disabled-state`: `ConversationView` derives `isInputDisabled` only from the last assistant message's `form_schema['dial:chatMessageInputDisabled']`; the deployment flag governs the welcome screen only.

## Impact

- `libs/chat-shared/src/models/chat.ts` — `custom_fields` on `Message` and `StreamChunkDelta`.
- `apps/chat-api/src/conversations/dto/conversation-message.dto.ts` — validated `custom_fields` field + OpenAPI property; `libs/chat-api-client` regenerated.
- `apps/chat-api/src/conversations/generation/*` — `custom_fields` added to `SERVER_OWNED_MESSAGE_FIELDS` and proxied through terminal/release/lock writes; `apply-chunk.server.ts` merges `delta.custom_fields.configuration`.
- `libs/chat-hooks/src/conversation/message-utils.ts` — form_schema→tools functions replaced by custom_fields helpers + `isChatMessageInputDisabledByFormSchema` / `isChatMessageInputDisabledByLastMessage`.
- `libs/chat-hooks/src/useToolsMenu/useToolsMenu.ts` — toggle-reset fix on refetch, `pendingRestoreRef` + `forDeployment`.
- `apps/chat/src/hooks/conversation/useCustomFieldsToolSync.ts` (new, replaces `useFormSchemaToolSync.ts`), `useConversationLoader.ts`, `Conversation.tsx`, `ConversationView.tsx`.
- `libs/chat-hooks/README.md`, specs: `chat-input-tools-menu`, `chat-input-disabled-state`, `server-chunk-assembler`, `background-responses-generation`, `foreground-generation-lock`, `generation-resume-on-refresh`, `conversations-api`.
- **Not part of this change** (separate PR): rendering message `form_schema` as a form — see the `message-form-widget` change.
