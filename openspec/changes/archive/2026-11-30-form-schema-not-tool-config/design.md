# Design

## Context

- Tool toggles are owned by `useToolsMenu` (`libs/chat-hooks/src/useToolsMenu/useToolsMenu.ts`), seeded from the selected deployment's configuration schema defaults.
- Today an assistant message's `custom_content.form_schema` boolean properties are resolved into tool-toggle values by `getToolConfigurationFromFormSchema` / `getFormSchemaToolSyncKey` / `getLatestToolConfiguration` (`libs/chat-hooks/src/conversation/message-utils.ts`); `apps/chat/src/pages/Conversation/Conversation.tsx` applies them live during streaming (guarded by `appliedFormSchemaKeyRef`) and overlays them on load.
- The persisted per-turn state is the last user message's `custom_content.configuration_value`.

Constraints:

- Lib isolation (AGENTS.md): `libs/chat-hooks` holds pure functions only.
- Backend needs no changes.

## Goals / Non-Goals

**Goals:**
- Remove every message-`form_schema` → tool-toggle path (live sync + load restore overlay).
- Tool restore on conversation load reads only the last user message's `configuration_value`, once per conversation id per component mount.
- Tool toggles survive a refetch of the same deployment's configuration schema; a restore that lands before the schema arrives is applied once it loads.
- `dial:chatMessageInputDisabled` at the top level of the last assistant message's `form_schema` disables free-text input.

**Non-Goals:**
- Rendering `form_schema` as a form (separate change `message-form-widget`).
- Backend / OpenAPI / DIAL Core changes.

## Decisions

### D1: Delete the form_schema→tools machinery instead of gating it

Remove `getToolConfigurationFromFormSchema`, `getFormSchemaToolSyncKey`, the form_schema overlay in `getLatestToolConfiguration`, the live-sync effect and `appliedFormSchemaKeyRef` in `Conversation.tsx`. Keeping the functions returning `undefined` was rejected — dead code with a misleading name is worse than deletion.

### D2: Tool restore reads only the last user message's configuration_value

In the `Conversation.tsx` load path, `restoreToolConfiguration(getLastUserMessageToolConfiguration(result.messages))` behind the existing `restoredToolConfigIdRef` once-per-conversation-id guard; drop the `appliedFormSchemaKeyRef` seeding.

### D3: useToolsMenu resets only on a real deployment change

Reset selections on `selectedItemId` change (drop `defaultSelectionsSignature` from the reset effect deps); seed from schema defaults on tool-id-set change keyed by id signature; accumulate restores in `pendingRestoreRef` and overlay them so a restore that landed before the schema arrived wins once the schema loads.

### D4: Input-disable flag read off the last assistant message

`isChatMessageInputDisabledByFormSchema(schema)` reads `schema['dial:chatMessageInputDisabled'] === true` off the schema top level; `isChatMessageInputDisabledByLastMessage(messages)` applies it to the last message only when it is assistant. `ConversationView` derives `isInputDisabled` from it (the configuration endpoint's flag still governs the welcome screen only).

## Risks / Trade-offs

- [Apps relying on form_schema-driven toggles (StatGPT `deep_research`) silently lose per-turn control] → the spec marks it BREAKING with a migration note; the toggle still exists via deployment configuration + `configuration_value`.

## Migration Plan

Frontend-only removal; no data migration. Rollback = revert the PR; the old behavior returns. Apps that sent boolean tool properties in a message `form_schema` should move them to the deployment configuration schema.

## Open Questions

- None.
