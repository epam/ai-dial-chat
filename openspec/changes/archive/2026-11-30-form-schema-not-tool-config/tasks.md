# Tasks

## 1. Replace message form_schema → tool-toggle coupling with custom_fields.configuration

- [x] 1.1 In `libs/chat-hooks/src/conversation/message-utils.ts`: delete `getToolConfigurationFromFormSchema` / `getFormSchemaToolSyncKey`; add `getToolConfigurationFromCustomFields` / `getCustomFieldsToolSyncKey`; rework `getLatestToolConfiguration` to overlay assistant `custom_fields.configuration`. Verify: `message-utils.spec.ts` passes.
- [x] 1.2 Replace `useFormSchemaToolSync` with `useCustomFieldsToolSync` in `apps/chat/src/hooks/conversation/`; wire it in `Conversation.tsx` (restore once per conversation id, live-sync each new value exactly once). Verify: `useCustomFieldsToolSync.spec.ts` and `Conversation.spec.tsx` pass.
- [x] 1.3 Update `libs/chat-hooks/README.md` for the new helpers. Verify: `npm run validate:docs` passes.

## 2. Backend persists custom_fields

- [x] 2.1 `ConversationMessageDto.custom_fields` validated (`@IsObject` + `@IsShallowObject` maxDepth 10 / maxKeys 500) + OpenAPI property; regenerate `libs/chat-api-client` (`PORT=5000 npm run openapi`). Verify: `npm run openapi:check` passes; DTO spec passes.
- [x] 2.2 `custom_fields` in `SERVER_OWNED_MESSAGE_FIELDS`; proxied through background-terminal, foreground-message, foreground-generation-lock, background-generation.service writes; both chunk assemblers merge `delta.custom_fields.configuration` last-wins as a content update; adapters never replay message-level `custom_fields` upstream. Verify: generation + adapter specs pass.

## 3. Fix toggle reset on configuration refetch and late schema arrival

- [x] 3.1 In `useToolsMenu.ts`: derived state — one `{ deploymentId, values }` overrides record, selections computed during render as `values[id] ?? default`, no effects; load restore (with `forDeployment`) replaces the overrides, live sync merges; `DeploymentsContext` nulls the schema during render on selection change; callbacks read the current id via a ref. Verify: `useToolsMenu.spec.ts` passes (refetch keeps toggle, restore-before-schema applied, deployment change resets, chat without saved configuration resets to defaults).

## 4. Input-disable flag from the last message

- [x] 4.1 Add `isChatMessageInputDisabledByFormSchema` / `isChatMessageInputDisabledByLastMessage` to `message-utils.ts`; use the latter in `ConversationView.tsx` for `isInputDisabled`; remove the dead `isInputDisabled` from `useConversationDeploymentState`. Verify: `ConversationView.reply.spec.tsx` passes.

## 5. Specs and verification

- [x] 5.1 Update specs: `chat-input-tools-menu`, `chat-input-disabled-state`, `server-chunk-assembler`, `background-responses-generation`, `foreground-generation-lock`, `generation-resume-on-refresh`, `conversations-api`. Verify: `npm run validate:specs` passes with 0 errors.
- [x] 5.2 Changed-slice verification: lint + typecheck + targeted tests for chat-hooks, chat, chat-api. Verify: green.
