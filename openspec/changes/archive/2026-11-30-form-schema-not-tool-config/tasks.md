# Tasks

## 1. Remove message form_schema → tool-toggle coupling

- [ ] 1.1 Delete `getToolConfigurationFromFormSchema`, `getFormSchemaToolSyncKey`, and `getLatestToolConfiguration` from `libs/chat-hooks/src/conversation/message-utils.ts`; restore uses the existing `getLastUserMessageToolConfiguration` (last user message's `configuration_value`). Verify: `message-utils.spec.ts` passes with the old form_schema cases removed together with the functions.
- [ ] 1.2 Remove the live-sync effect, `appliedFormSchemaKeyRef`, and the form_schema seeding in `apps/chat/src/pages/Conversation/Conversation.tsx`; load restore uses only `getLastUserMessageToolConfiguration(result.messages)` behind the existing `restoredToolConfigIdRef` guard. Verify: `Conversation.spec.tsx` passes.
- [ ] 1.3 Remove the deleted-helpers section from `libs/chat-hooks/README.md` (no export changes needed — the new helpers are picked up by the existing `export * from './conversation/message-utils'`). Verify: `npm run validate:docs` passes.

## 2. Fix toggle reset on configuration refetch

- [ ] 2.1 In `libs/chat-hooks/src/useToolsMenu/useToolsMenu.ts`: reset selections only on `selectedItemId` change; seed from schema defaults on tool-id-set change (keyed by id signature) and overlay `pendingRestoreRef` values so a restore that landed before the schema arrived is applied when it loads. Verify: `useToolsMenu.spec.ts` passes (refetch keeps toggle, restore-before-schema applied, deployment change still resets).

## 3. Input-disable flag from the last message

- [ ] 3.1 Add `isChatMessageInputDisabledByFormSchema` / `isChatMessageInputDisabledByLastMessage` to `message-utils.ts`; use the latter in `apps/chat/src/components/ConversationView/ConversationView.tsx` for `isInputDisabled`. Verify: `ConversationView.reply.spec.tsx` passes.

## 4. Specs and verification

- [ ] 4.1 Run `npm run validate:specs` and `npm run spec:impact` for the `chat-input-tools-menu` delta. Verify: both pass.
- [ ] 4.2 Changed-slice verification: lint + targeted tests for chat-hooks (message-utils, useToolsMenu), Conversation page/view. Verify: green.
