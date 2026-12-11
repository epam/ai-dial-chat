## ADDED Requirements

### Requirement: The project publish panel offers access rules while publication access rules are enabled

`PublishProjectPanelContainer` (`apps/chat/src/components/PublishProjectPanelContainer/PublishProjectPanelContainer.tsx`) SHALL wire publication access rules exactly as `PublishConversationPanelContainer` does (see `conversation-publish-flow`): while `usePublishAccessRulesEnabled()` returns `true`, it passes `onFetchExistingRules` (`getPublishRules` from `apps/chat/src/server-api/publish-rules.api.ts`) to `usePublishFlow`, passes the rules props, `ruleSourceOptions` from `useAppConfig().config.publicationFilterSources` and the memoised `getAccessRulesLabels(t)` to `StandalonePublishPanel`, and maps a defined `rules` argument through `toPublishRuleDto` into `PublishCatalogEntityDto.rules` of `publishCatalogEntity({ entityType: CatalogPublishEntityType.Project, … })`. While it returns `false`, none of these are passed and the request carries no `rules`.

**Feature gate:** `features.orgUnitsEnabled`, inverted. **RTL / i18n impact:** as in `publish-access-rules-editor`.

#### Scenario: Project published with a rule
- **GIVEN** rules are enabled and the user added the rule `{ source: 'title', function: 'EQUAL', targets: ['Delivery'] }` for folder `Organization/Projects`
- **WHEN** the user publishes the project
- **THEN** `publishCatalogEntity` is called with `publishCatalogEntityDto.rules` equal to that one rule

#### Scenario: Project publish with org units enabled
- **GIVEN** `features.orgUnitsEnabled` is on for the user
- **WHEN** the project publish panel opens and the user publishes
- **THEN** no rules section renders, no rules lookup is made, and `publishCatalogEntityDto` has no `rules`
