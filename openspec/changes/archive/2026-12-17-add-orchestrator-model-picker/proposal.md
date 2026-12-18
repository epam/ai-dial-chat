# Proposal

## Why

A Quick App can now be configured with several orchestrator models
(epam/ai-dial-quickapps-backend#822, tracked for Chat in
[epam/ai-dial-chat#9115](https://github.com/epam/ai-dial-chat/issues/9115)). Today the chat
input's agent selector has no way to show or pick among them: a multi-model app always runs on
its manifest default, and an author who wants to offer the same agent on several models still has
to clone the app. The backend already advertises the choice through the existing
`/configuration` endpoint (an `orchestrator_model` property); the chat input needs to read it,
offer a second-level "Use with" menu, and keep sending the user's pick for the life of the
conversation.

## What Changes

- Recognize the deployment configuration schema's `orchestrator_model` property (a `oneOf` of
  `{const, title}` with a `default`) as the set of orchestrator models a deployment offers, next
  to the existing `starter`/`button` and boolean-tool extractions.
- Add a `useOrchestratorModelPicker`-style hook (mirroring `useToolsMenu`) that derives the option
  list for the selected deployment, holds the current pick, resets it when the deployment changes,
  restores it when a conversation (re)loads from the `orchestrator_model` key stored on the
  conversation's last user message, and exposes the pick merged into
  `custom_content.configuration_value` for every subsequent message — so the choice sticks for the
  conversation exactly the way a tool toggle does today.
- Selector pill (`ModelSelectorControl`): when the active deployment has a pick, show the picked
  model's name on a second line under the agent name/version, and extend the trigger's tooltip to
  `"Agent: <name> / Model: <model>"`. Keep the name and version on the compact `dial-tiny-text`
  scale; only a picked desktop chip uses the larger icon/caret presentation.
- Selector dropdown: a multi-model deployment's row gets a divider and a trailing chevron; clicking
  the row itself runs the deployment with the model shown; clicking (desktop) or tapping (mobile)
  the chevron opens a "Use with" list of the deployment's models, each row built from the kit's
  `EntityIdentity`, with the current pick marked `MenuItemMark.Check` and/or `MenuItemMark.Tint`
  matching each surface's existing selection styling. This applies to both selector surfaces this
  capability already spans: the production "modelPickerOverlay" panel
  (`DeploymentSelectorPanel.tsx`, used by `ConversationView`/`NewConversationComposer`) and the
  built-in compact dropdown (`useModelSelector`'s `Dropdown items=` path, used by hosts with no
  overlay, e.g. project chats).
- Launching a multi-model agent from the catalog or the Browse popup runs it on its manifest
  default (never a cross-conversation "previously selected" value — that is out of scope, see
  below).

**Out of scope for this change** (tracked in
[epam/ai-dial-chat#10273](https://github.com/epam/ai-dial-chat/issues/10273)): remembering a
user's picked model per agent *across* conversations/catalog launches. Also out of scope: a
generic `oneOf`(`const`/`title`) → form-field renderer for arbitrary `/configuration` properties —
`orchestrator_model` is recognized by its literal key, the same way `starter`/`button` already is,
not through a vendor marker (none exists on the wire today — see design.md's open question).

## Capabilities

### New Capabilities

- `orchestrator-model-selection`: deriving a deployment's orchestrator model options from its
  configuration schema, holding/resetting/restoring the user's per-conversation pick, and sending
  it in every completion request — the `orchestrator_model` analogue of the existing
  `chat-input-tools-menu` capability.

### Modified Capabilities

- `deployment-configuration`: the "Shared types for deployment configuration schema" and "Frontend
  consumption of deployment configuration schema" requirements gain a third schema-property
  extraction (`orchestrator_model` → `OrchestratorModelOption[]`), alongside the existing starter
  and boolean-tool ones.
- `catalog-model-selector`: the selector pill gains a second line and an extended tooltip for an
  active pick; a multi-model row in both selector surfaces gains a divider, chevron, and "Use
  with" submenu/stacked sheet.

## Impact

- `libs/chat-shared/src/models/deployment-configuration.ts` — new `OrchestratorModelOption` type,
  re-exported from `libs/chat-shared/src/index.ts`.
- `libs/chat-hooks/src/` — new `getOrchestratorModelOptions(schema)` (parallel to
  `getStartersFromSchema`), new `useOrchestratorModelPicker` hook and
  `getLatestOrchestratorModelSelection(messages)` helper (parallel to `useToolsMenu` /
  `getLatestToolConfiguration`).
- `libs/conversation-input/src/hooks/useModelSelector.tsx`,
  `libs/conversation-input/src/components/Input/ModelSelectorControl.tsx`,
  `libs/conversation-input/src/components/ModelSelectorBottomSheet/ModelSelectorBottomSheet.tsx` —
  second pill line, tooltip, submenu wiring for the built-in dropdown.
- `libs/catalog/src/components/DeploymentSelectorPanel/DeploymentSelectorPanel.tsx`,
  `libs/catalog/src/models/catalog-item.ts` — submenu wiring for the production overlay panel; a
  new `orchestratorModelOptions` field on `CatalogItem`.
- `apps/chat/src/context/DeploymentsContext.tsx`,
  `apps/chat/src/components/DeploymentSelector/useDeploymentSelectorOverlay.tsx`,
  `apps/chat/src/utils/map-deployment-to-catalog-item.ts` — fetching and mapping per-row model
  options for the favorites list (see design.md for the fetch-cost tradeoff).
- `apps/chat/src/pages/ConversationRoute/ConversationRoute.tsx`,
  `apps/chat/src/pages/Conversation/Conversation.tsx`,
  `apps/chat/src/hooks/conversation/useFormSchemaToolSync.ts` (or a sibling sync hook) — wiring the
  new hook into both conversation surfaces, merging `orchestrator_model` into
  `configuration_value` alongside the existing tool/starter values.
- `apps/chat/src/i18n/locales/en.json` — new strings for the "Use with" section heading and the
  pill tooltip format.
- Backend (`apps/chat-api`): reuse stored `custom_fields.configuration` only when a
  `ContinueLastUser` request resumes the same pending user message without new custom content.
  New messages, regenerate and edit use only the configuration supplied for that request, so a
  prior deployment's model or other deployment-specific values are not replayed on another
  deployment. The existing passthrough still forwards the current configuration unchanged.
- i18n: yes — the "Use with" submenu heading and the pill tooltip template are new user-visible
  strings, keyed under `apps/chat/src/i18n/locales/en.json` and referenced through
  `DeploymentSelectorI18nKeys` (existing `deploymentSelector.*` namespace), matching how
  `catalog-model-selector`'s other strings are already keyed.
