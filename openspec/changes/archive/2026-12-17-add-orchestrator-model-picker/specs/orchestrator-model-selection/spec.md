# Spec Delta

## Purpose

Deriving the orchestrator models a deployment offers from its configuration schema, holding the
user's per-conversation pick, and sending it with every completion request to that deployment —
mirroring how `chat-input-tools-menu` already owns tool-toggle state and persistence.

## ADDED Requirements

### Requirement: Orchestrator model options are derived from the configuration schema

A deployment configuration schema property named exactly `orchestrator_model` SHALL be interpreted
as the set of orchestrator models a deployment offers, when its value carries a `oneOf` array of
`{const: string, title: string}` entries. The entry whose `const` matches the property's `default`
SHALL be the preselected model. No vendor marker distinguishes this property; it SHALL be
recognized by this literal key alone, the same way `starter`/`button` already is.

#### Scenario: Schema exposes orchestrator_model with two or more options

- **WHEN** `selectedDeploymentConfiguration.properties.orchestrator_model` is `{"oneOf": [{"const": "gpt-4o", "title": "GPT-4o"}, {"const": "claude-sonnet-5-5", "title": "Claude Sonnet"}], "default": "gpt-4o"}`
- **THEN** two orchestrator model options are extracted, titled "GPT-4o" and "Claude Sonnet", with "GPT-4o" preselected

#### Scenario: Schema has no orchestrator_model property

- **WHEN** `selectedDeploymentConfiguration` is `null`, or its `properties` has no `orchestrator_model` key
- **THEN** no orchestrator model options are extracted and no picker is shown for that deployment

#### Scenario: Malformed orchestrator_model property is ignored

- **WHEN** `properties.orchestrator_model` exists but its `oneOf` is absent, not an array, or an entry lacks a string `const`
- **THEN** no orchestrator model options are extracted; nothing throws

#### Scenario: A single-option schema is treated like no options

- **WHEN** `properties.orchestrator_model.oneOf` has exactly one entry
- **THEN** no picker is shown for that deployment, matching the backend's own rule of advertising the property only for two or more accessible models

---

### Requirement: Shared type for an orchestrator model option

`libs/chat-shared/src/models/deployment-configuration.ts` SHALL export an `OrchestratorModelOption`
interface (JSDoc on every property): `const: string` (the deployment id to send back) and `title:
string` (the display label). It SHALL be re-exported from `libs/chat-shared/src/index.ts`.

#### Scenario: Backend oneOf entry is assignable without casting

- **WHEN** the configuration schema returns `{ const: "claude-sonnet-5-5", title: "Claude Sonnet" }` inside `orchestrator_model.oneOf`
- **THEN** it is assignable to `OrchestratorModelOption` without casting

---

### Requirement: The pick is deployment-scoped and resets with the deployment

The current pick SHALL initialize to the schema's `default` option when a deployment with
orchestrator model options becomes selected, and SHALL reinitialize whenever `selectedItemId`
changes — the same reset-on-deployment-change rule `chat-input-tools-menu` applies to tool
toggles. The pick SHALL be absent for a deployment that offers no options.

#### Scenario: Selecting a multi-model deployment starts on its default

- **WHEN** the user selects a deployment whose `orchestrator_model.default` is `"gpt-4o"`
- **THEN** the current pick is `"gpt-4o"` until the user changes it

#### Scenario: Switching deployments discards the previous pick

- **WHEN** the user has picked `"claude-sonnet-5-5"` on deployment A and then selects deployment B
- **THEN** the pick is reinitialized from deployment B's own schema default, regardless of what was picked on deployment A

---

### Requirement: The pick is restored when a conversation (re)loads

The current pick SHALL be restored, at most once per loaded conversation id, from the
`orchestrator_model` value stored in the `configuration_value` of the conversation's last user
message — the same restore timing `chat-input-tools-menu` uses for tool toggles, so a model picked
earlier is still shown as picked after navigating away and back. When that value is absent or
invalid for the deployment, the current pick SHALL reset to the deployment's schema default (or be
unset when the deployment has no options); it SHALL NOT retain a pick from another conversation.

#### Scenario: Reopening a conversation shows its last picked model

- **WHEN** a conversation's last user message carries `configuration_value: { "orchestrator_model": "claude-sonnet-5-5" }`
- **THEN** opening that conversation shows `"claude-sonnet-5-5"` as the current pick

#### Scenario: A conversation with no stored pick falls back to the deployment default

- **WHEN** the conversation's last user message has no `orchestrator_model` key in its `configuration_value`
- **THEN** the current pick is the deployment's schema default

---

### Requirement: The pick is sent with every request and persisted like a tool toggle

For a new message or starter submission, while the selected deployment offers orchestrator model
options, the completion request SHALL include the current pick as `orchestrator_model` inside
`custom_content.configuration_value`, merged with any tool/starter configuration already placed
there. On regenerate or edit, the request SHALL use the current selected deployment's model pick,
not an `orchestrator_model` value stored for a different deployment on the target message. A
deployment with no orchestrator model options SHALL NOT carry the key. The backend SHALL use
history's saved configuration only when continuing the same pending user message.

#### Scenario: Sending a message with a non-default pick

- **WHEN** the user has picked `"claude-sonnet-5-5"` and sends a message
- **THEN** the completion request's `custom_content.configuration_value` includes `{ "orchestrator_model": "claude-sonnet-5-5" }` alongside any active tool values

#### Scenario: Regenerate uses the current deployment's pick

- **WHEN** the user switches to deployment B and regenerates an answer whose user message stored deployment A's model pick
- **THEN** the completion uses deployment B's current model pick, and does not send deployment A's value

#### Scenario: Edit uses the current deployment's pick

- **WHEN** the user switches to deployment B and edits a message that stored deployment A's model pick
- **THEN** the completion uses deployment B's current model pick, and does not send deployment A's value

#### Scenario: Continuing a pending message reuses its saved configuration

- **WHEN** a completion continues the same pending user message without new `custom_content`
- **THEN** the backend reuses the configuration stored on that pending message

#### Scenario: No options means no key

- **WHEN** the selected deployment's schema has no `orchestrator_model` property
- **THEN** `custom_content.configuration_value` carries no `orchestrator_model` key at all

---

### Requirement: An invalid or inaccessible pick surfaces the existing error UX

A request rejected by the backend for an unlisted or inaccessible `orchestrator_model` value (4xx,
per epam/ai-dial-quickapps-backend#822) SHALL surface through the same completion-request error
notification path as any other rejected request. This change does NOT add pick-specific recovery
(e.g. silently retrying with the default) — resetting the stale pick is left for a future change.

#### Scenario: Backend rejects a stale pick

- **WHEN** the backend responds 4xx naming an `orchestrator_model` value the deployment no longer offers
- **THEN** the existing error notification is shown with the backend's message; the stored pick is not automatically changed by the client

---

### Requirement: Favorites-row options are fetched on demand, reusing the existing cache

Deciding whether a non-selected deployment (a favorites-list row) offers orchestrator model
options SHALL happen when the model selector opens and reuse the existing `getDeploymentConfiguration` call and its existing 60-second
`deployments:configuration:<userSub>:<deploymentName>` cache (`deployment-configuration`
capability) — no new endpoint, request shape, or cache SHALL be introduced for this.

#### Scenario: Opening the selector fetches options for every eligible favorite

- **WHEN** the selector panel opens with several favorited deployments
- **THEN** each one's configuration is requested (or served from the existing cache) to determine whether it offers orchestrator model options

#### Scenario: Closed selector does not fetch favorite configurations

- **WHEN** the model selector has not been opened
- **THEN** no configuration requests are made solely to discover favorite-row orchestrator model options

#### Scenario: A favorite whose configuration fetch fails shows no picker affordance

- **WHEN** a favorite's configuration request fails, or succeeds with no `orchestrator_model` property
- **THEN** that row renders with no divider or chevron, identical to a single-model deployment

---

### Requirement: Visibility is schema-driven, not feature-gated

Whether the picker appears SHALL be decided solely by the presence of a valid `orchestrator_model`
property with two or more options — not by `ENABLED_FEATURES`/`ENABLED_FEATURES_ROLES` or any UI
feature flag, matching the precedent `chat-input-tools-menu` sets for tool visibility.

#### Scenario: No flag check

- **WHEN** the app decides whether to show the orchestrator model picker for a deployment
- **THEN** it checks only that deployment's configuration schema, not any `features.*` flag or client-config value

---

### Requirement: No new caching or backend endpoints

This capability SHALL introduce no new backend endpoint, request shape, or cache; it SHALL read the
existing deployment-configuration endpoint and its existing cache unchanged.

#### Scenario: Cache behavior unchanged

- **WHEN** the frontend needs a deployment's orchestrator model options
- **THEN** it is served by the existing 60-second deployment-configuration cache, with no new cache key introduced

---

### Requirement: No new observability or telemetry

Picking a model, or sending a message with a pick, SHALL NOT introduce new analytics events,
metrics, or telemetry beyond the existing completion-request metrics.

#### Scenario: No new events emitted

- **WHEN** the user picks an orchestrator model or sends a message while one is picked
- **THEN** no additional analytics events are dispatched beyond existing completion-request metrics

---

### Requirement: Memoization

The options list, the current `configuration_value` fragment, and any callbacks this capability
exposes SHALL be memoized on their actual inputs (selected deployment id, schema, current pick),
so an unrelated parent re-render does not produce new object identities for consumers that memoize
on them (e.g. the selector's menu, the attachment/tools menu tree).

#### Scenario: Stable reference when inputs unchanged

- **WHEN** the parent component re-renders but the selected deployment, its schema, and the current pick are unchanged
- **THEN** the returned options array and configuration-value record keep the same object reference
