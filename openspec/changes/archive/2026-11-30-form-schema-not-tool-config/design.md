# Design

## Context

- Tool toggles are owned by `useToolsMenu` (`libs/chat-hooks/src/useToolsMenu/useToolsMenu.ts`), seeded from the selected deployment's configuration schema defaults.
- Previously an assistant message's `custom_content.form_schema` boolean properties were resolved into tool-toggle values by `getToolConfigurationFromFormSchema` / `getFormSchemaToolSyncKey` / `getLatestToolConfiguration` (`libs/chat-hooks/src/conversation/message-utils.ts`); `apps/chat/src/pages/Conversation/Conversation.tsx` applied them live during streaming and overlaid them on load.
- The persisted per-turn state is the last user message's `custom_content.configuration_value`.
- The DIAL wire format already carries `custom_fields` on messages and stream deltas (raw `annotations`); `configuration` is added as a key-value dictionary an assistant message uses to set tool-toggle values.

Constraints:

- Lib isolation (AGENTS.md): `libs/chat-hooks` holds pure functions only.
- `custom_fields` is a server-owned message field: the backend validates it (bounded depth/keys), persists it on assistant messages assembled from streamed chunks, and never replays message-level `custom_fields` into upstream completion requests.

## Goals / Non-Goals

**Goals:**
- Replace every message-`form_schema` → tool-toggle path (live sync + load restore overlay) with `custom_fields.configuration`.
- Tool restore on conversation load reads the last user message's `configuration_value` overlaid by assistant `custom_fields.configuration` values, once per conversation id per component mount.
- Tool toggles survive a refetch of the same deployment's configuration schema; a restore that lands before the schema arrives is buffered and applied once the schema loads.
- `dial:chatMessageInputDisabled` at the top level of the last assistant message's `form_schema` disables free-text input.

**Non-Goals:**
- Rendering `form_schema` as a form (separate change `message-form-widget`).
- Changes to the DIAL Core wire protocol itself (the `custom_fields` envelope already exists).

## Decisions

### D1: Delete the form_schema→tools machinery, add custom_fields helpers

Remove `getToolConfigurationFromFormSchema` and `getFormSchemaToolSyncKey`; add `getToolConfigurationFromCustomFields`, `getCustomFieldsToolSyncKey`, and rework `getLatestToolConfiguration` to overlay `custom_fields.configuration`. The helpers take no deployment schema: filtering by declared tool ids happens at the application site (`restoreToolConfiguration` / `toolIds`), so a schema that is still loading cannot drop a value. Keeping the old functions returning `undefined` was rejected — dead code with a misleading name is worse than deletion.

### D2: Backend persists custom_fields as a server-owned field

`ConversationMessageDto.custom_fields` is validated with `@IsObject()` + `@IsShallowObject({ maxDepth: 10, maxKeys: 500 })` and exposed in OpenAPI as `type: 'object'` with `additionalProperties: true`. `custom_fields` joins `SERVER_OWNED_MESSAGE_FIELDS` and is proxied through every background/foreground terminal write, so a client save cannot erase the streamed answer's fields. Both chunk assemblers merge `delta.custom_fields.configuration` last-wins and count it as a content update. Message-level `custom_fields` is output-only: adapters never replay it into upstream requests.

### D3: useToolsMenu derives toggle state instead of syncing it with effects

`DeploymentsContext` stores the schema together with its deployment id and exposes `null` during render whenever the ids mismatch, so a schema present in the hook always belongs to the current `selectedItemId`. The hook keeps no effect-synced state: it stores only an overrides record `{ deploymentId, values }` and derives the selections during render as `values[id] ?? schemaDefault`. A deployment change therefore resets to defaults with no effect, and a restore recorded for a deployment the render has not switched to yet applies as soon as that id is current — even before its schema arrives. A load restore (with `forDeployment`) replaces the overrides (schema defaults plus the given values, `undefined` meaning none); a live `custom_fields` sync (without `forDeployment`) merges. Callbacks read the current id and tool definitions through refs, since the hosting page is not remounted between conversations.

### D4: Input-disable flag read off the last assistant message

`isChatMessageInputDisabledByFormSchema(schema)` reads `schema['dial:chatMessageInputDisabled'] === true` off the schema top level; `isChatMessageInputDisabledByLastMessage(messages)` applies it to the last message only when it is assistant. `ConversationView` derives `isInputDisabled` from it; the configuration endpoint's flag governs the welcome screen only (`ConversationRoute`).

## Risks / Trade-offs

- [Apps relying on form_schema-driven toggles (StatGPT `deep_research`) must move the value to `custom_fields.configuration`] → BREAKING #1 with a migration note in the spec.
- [Apps relying on the deployment `isChatMessageInputDisabled` flag blocking input for the whole conversation] → BREAKING #2: the flag now governs only the welcome screen; per-message control is via the last assistant message's `form_schema` flag.

## Migration Plan

No data migration. Rollback = revert the PR. Apps that sent boolean tool properties in a message `form_schema` SHALL send them in `custom_fields.configuration` instead; apps that relied on the deployment-level input-disable flag inside a conversation SHALL set `dial:chatMessageInputDisabled` on their assistant messages' `form_schema`.

## Open Questions

- None.
