# Spec Delta

## REMOVED Requirements

### Requirement: Tool selection driven by an assistant message's form_schema

**Reason**: A message's `custom_content.form_schema` is the schema of a form the app embedded in its reply (rendered as a form, submitted via `form_value` — see the `message-form-widget` capability); it must not drive tool toggles. Per-turn app control moves to the DIAL wire-format `custom_fields.configuration` dictionary (see the ADDED requirement below).

**Migration (BREAKING)**: DIAL applications that switched a tool toggle through an assistant message's `form_schema` (e.g. `deep_research` on during a run, off with the final report) SHALL instead send the value in the assistant message's `custom_fields.configuration` (e.g. `{ "deep_research": false }`), which the backend persists as a server-owned message field.

## MODIFIED Requirements

### Requirement: Tool selection restored when a conversation (re)mounts

The tools menu state is owned by a `useToolsMenu` hook instance scoped to the page component it is called from. Creating a conversation from the new-chat screen navigates from that screen's component to a separate conversation-view component, mounting a new `useToolsMenu` instance whose local toggle state starts uninitialized from conversation history. To prevent the just-sent toggle from silently reverting to the schema default on that navigation, the conversation-view component SHALL restore the toggle the first time a given conversation id is loaded in that component instance — whether freshly created, opened from the sidebar, switched to from another conversation, or reloaded. The restored value SHALL be the `configuration_value` stored on the conversation's last user message (the same value it stores per user message, see "Tool choices persisted in conversation history"). Assistant messages' `custom_content.form_schema` SHALL NOT participate in the restore; the overlay reads `custom_fields.configuration` instead (see the ADDED requirement). This restore SHALL NOT be treated as a deployment-driven reset and SHALL NOT be persisted as a new user choice.

The restore SHALL run at most once per conversation id per component mount. While that conversation's generation is still in flight, the last user message's `configuration_value` reflects only the turn already sent and does not change until the user sends a new message; re-running the restore on every reload of that same in-flight turn would silently overwrite a toggle change the user made locally after sending it. A conversation id already restored in this component instance SHALL NOT be restored again unless the user navigates away to a different conversation and back.

#### Scenario: First message toggle survives the new-chat-to-conversation navigation
- **WHEN** the user toggles Deep Research on and sends the first message from the new-chat screen
- **THEN** the created conversation's user message is persisted with `configuration_value: { "deep_research": true }`
- **AND** the conversation view that the app navigates to shows the Tools toggle as selected
- **AND** the next message the user sends also includes `configuration_value: { "deep_research": true }`

#### Scenario: Opening an existing conversation restores its last toggle state
- **WHEN** the user opens a conversation whose last user message has `configuration_value: { "deep_research": true }`
- **THEN** the Tools toggle displays as selected for that conversation

#### Scenario: Assistant form_schema after the last user message does NOT win on load
- **WHEN** the user opens a conversation whose last user message has `configuration_value: { "deep_research": true }` AND the following assistant message has `form_schema.properties.deep_research.default = false`
- **THEN** the Tools toggle still displays as selected — the message `form_schema` does NOT override the restored `configuration_value` (form_schema renders as a form widget and no longer drives tool state)

#### Scenario: No configuration on the last user message — falls back to schema default
- **WHEN** the conversation's last user message has no `configuration_value` (or no value for that tool id)
- **THEN** the Tools toggle state is left at the deployment configuration schema's `default` value

#### Scenario: In-flight generation does not re-clobber a local toggle change
- **WHEN** a conversation's generation is still in flight for its last user message (`configuration_value: { "deep_research": true }`) AND the user locally toggles Deep Research off while waiting AND the component reloads that same conversation id again without the user navigating away
- **THEN** the Tools toggle stays off — the restore does not re-run for a conversation id already restored in this component instance

#### Scenario: Navigating away and back to an in-flight conversation re-derives from its persisted state
- **WHEN** the user navigates from a conversation with an in-flight generation to a different conversation and back
- **THEN** the Tools toggle for the original conversation is re-restored from its last user message's `configuration_value`, since it is a fresh load for that conversation id in this component instance

## ADDED Requirements

### Requirement: Tool selection driven by an assistant message's custom_fields.configuration

A DIAL application SHALL be able to set a tool's toggle state from an assistant message's `custom_fields.configuration` — a key-value dictionary where each key is a setting name and each value is its new value. An entry drives a toggle when its key equals a tool id (a boolean property of the selected deployment's configuration schema) AND the value is a boolean. Entries whose key the deployment schema does not declare, or whose value is not a boolean, SHALL be ignored at the application site. The backend SHALL persist `custom_fields` on the assistant message as a server-owned field (validated, bounded depth/keys) and SHALL NOT replay message-level `custom_fields` into upstream completion requests.


### Requirement: Tool toggles survive a configuration refetch of the same deployment

Refetching the selected deployment's configuration schema (new schema object, identical contents) SHALL NOT reset tool toggle state to the schema defaults. A toggle the user flipped, or one restored from the conversation's last user message `configuration_value`, SHALL keep its value until the selected deployment actually changes.

#### Scenario: Refetched schema does not wipe a user toggle
- **WHEN** the user toggles Deep Research on AND the deployment configuration is refetched with identical contents
- **THEN** the Deep Research toggle stays on

#### Scenario: Restore before the schema arrives is applied once it loads
- **WHEN** a conversation is loaded and its last user message's `configuration_value` restores `deep_research: true` BEFORE the deployment configuration fetch resolves AND the schema then arrives with `deep_research` default `false`
- **THEN** the Deep Research toggle displays as on

#### Scenario: Deployment change still resets to the new schema defaults
- **WHEN** the selected deployment changes to one whose schema defaults `deep_research` to `false`
- **THEN** the toggle resets to off
