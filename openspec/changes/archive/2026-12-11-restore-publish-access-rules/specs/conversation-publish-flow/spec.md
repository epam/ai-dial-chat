## ADDED Requirements

### Requirement: Conversation publish panel wires the shared access-rules editor while publication access rules are enabled

While `usePublishAccessRulesEnabled()` returns `true` (client config `Ready` and `features.orgUnitsEnabled` off for the user; see `client-config-endpoint`), `PublishConversationPanelContainer` (`apps/chat/src/components/PublishConversationPanelContainer/PublishConversationPanelContainer.tsx`) SHALL:

- pass `onFetchExistingRules` to its `usePublishFlow` instance as a thin call to `getPublishRules(folderPath)` from `apps/chat/src/server-api/publish-rules.api.ts` (`GET /api/v1/publish/rules`, see `publish-rules-lookup-api`);
- pass `rules`/`setRules` (as `onRulesChange`), `isRulesLoading`, `hasRulesLoadError`, `ruleSourceOptions` from `useAppConfig().config.publicationFilterSources`, and the memoised `getAccessRulesLabels(t)` result as `labels.accessRulesLabels` to `StandalonePublishPanel`;
- forward the `rules` argument of its `onPublish` callback to `publishConversation` (`apps/chat/src/server-api/conversation-publish.api.ts`), which includes it in the body of `POST /api/v1/conversations/publish` (see `conversation-publish-api`).

While it returns `false`, the container SHALL pass none of these. The panel then renders no rules section, makes no lookup, and the publish body carries no `rules`. State ownership stays in `usePublishFlow`; no new context is introduced.

**Feature gate:** the existing `features.orgUnitsEnabled` key (`ORG_UNITS_ENABLED`), inverted. **RTL impact:** none beyond `publish-access-rules-editor` (logical properties, no mirrored icons). **i18n impact:** the `publishAccessRules.*` keys listed in `publish-access-rules-editor`.

#### Scenario: Rules entered in the panel reach the publish call
- **GIVEN** rules are enabled, the user has added one rule (`source: 'role'`, `function: 'CONTAIN'`, `targets: ['engineering']`) and selected a destination folder
- **WHEN** the user clicks Publish
- **THEN** `publishConversation` is called with a request body whose `rules` array contains exactly that one rule

#### Scenario: Source options come from client config, not a hardcoded list
- **GIVEN** rules are enabled
- **WHEN** the access-rules section's source control renders
- **THEN** its options equal `useAppConfig().config.publicationFilterSources`, not a value hardcoded in `PublishConversationPanelContainer` or `libs/publish-panel`

#### Scenario: Org units enabled shows no rules
- **GIVEN** `features.orgUnitsEnabled` is on for the user
- **WHEN** the conversation publish panel opens and the user publishes
- **THEN** no rules section renders, `GET /api/v1/publish/rules` is never called, and the request body has no `rules` field

### Requirement: Selecting a destination folder pre-fills the conversation rules editor with that folder's existing rules

While rules are enabled, choosing a destination folder in the conversation publish panel SHALL replace the rules editor's contents with that folder's already-configured rules (or empty it if none), overwriting whatever the user had entered for a previously selected folder, as specified in `publish-access-rules-editor`.

#### Scenario: Selecting a folder with prior rules pre-fills the editor
- **GIVEN** rules are enabled, the user opens the publish panel for a conversation and selects a destination folder that already has a configured rule
- **WHEN** the lookup resolves
- **THEN** the rules editor shows that existing rule as a chip, without the user having entered it

#### Scenario: A rules-lookup failure does not block the conversation publish flow
- **GIVEN** rules are enabled, the user selects a destination folder and the rules lookup fails
- **THEN** folder selection, manual rule entry, and the Publish submit action all remain usable; only the pre-fill did not occur, and a publish without edits sends no `rules`
