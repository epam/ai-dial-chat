## Why

`refactor!: remove publication access rules` (#9975, commit `96430808b`) deleted the "Allow access if all match" rules end to end because org units replace them. But org units are optional: `features.orgUnitsEnabled` is off by default, and a deployment without DIAL Core org units now has no way to restrict who sees what it publishes. Rules must come back for those deployments, while deployments with org units keep today's org-unit-only panels.

## Problem

- With `features.orgUnitsEnabled` **off**, the publish surfaces (catalog Publish view, conversation and project publish panels, the resource Save panel for an Organization folder) show plain folders and no way to attach access rules. Before #9975 they did.
- With the flag **on**, the panels must stay as they are today: org units and their rights decide where a user may publish, and no rules editor is shown.

## Solution

Restore the whole access-rules feature as it was before #9975 (backend, generated client, libs, app, config, i18n, docs, specs) and make `features.orgUnitsEnabled` choose between the two models:

| `features.orgUnitsEnabled` for the user | Publish / Save panels | Rules lookup and `rules` in publish bodies |
| --- | --- | --- |
| on | org units (today's behaviour), no access-rules section | `GET /api/v1/publish/rules` and a body carrying `rules` answer 403; Core requests carry no `rules` key |
| off | plain folders + access-rules section, pre-filled from the folder | allowed, as before #9975 |

The flag is already per user (`FeatureGuard`, `useFeatureFlag`); the same evaluated value drives both models, so the UI and the BFF never disagree. While the client config is not `Ready`, `useFeatureFlag` returns `false`. The app therefore shows rules only when the config is `Ready` and the flag is off, so a slow or failed config never shows the editor to an org-units user.

## What Changes

- **Backend (`apps/chat-api`)**: restore `GET /api/v1/publish/rules` (`PublishRulesController`, `PublishRulesService`, `GetPublishRulesQueryDto`, `PublishRulesResultDto`), `PublishRuleDto`/`PublishRuleFunction`, and the optional `rules` field on `POST /api/v1/catalog/{entityType}/{entityId}/publish` and `POST /api/v1/conversations/publish`. New: both reject rules with 403 while `features.orgUnitsEnabled` is on for the caller. A request without `rules` still sends Core no `rules` key (unlike pre-#9975 `rules ?? []`), so the flag-on path keeps today's request to Core and never wipes stored folder rules.
- **Config**: restore `PUBLICATION_FILTER_SOURCES` → `publish.publicationFilterSources` (local-only `capability` key) → `config.publicationFilterSources` on `GET /api/v1/client-config` and `AppConfigContext`.
- **Generated client**: regenerate `@epam/ai-dial-chat-api-client` (`getPublishRules`, rule DTOs, `publicationFilterSources`).
- **`@epam/ai-dial-publish-panel`**: restore `PublishAccessRules`, `PublishAccessRuleEditor`, `PublicationRule`, `PublicationRuleFunction` and their `*Props`/`*Labels`/`*Colors`/`*Styles`, `PublishPanelProps.rules`/`onRulesChange`/`ruleSourceOptions`/`isRulesLoading`/`hasRulesLoadError`/`accessRulesLabels`/`styles.accessRules`, `StandaloneSaveToFolderPanel.accessRules`, `FolderDestinationRoot.hasAccessRules`, and the rules state of `usePublishFlow`. Unlike pre-#9975, `onPublish` gets `rules` as an **appended** fifth argument (`PublicationRule[] | undefined`), so today's four-argument callers stay source-compatible.
- **`@epam/ai-dial-catalog`**: restore `CatalogProps.ruleSourceOptions` and `onFetchExistingRules` and their threading to `DetailsPublishContent`. The rules section renders only when the host supplies `onFetchExistingRules`. `hidePublishAccessRules` is **not** restored: leaving out `onFetchExistingRules` hides the section.
- **`@epam/ai-dial-chat-hooks`**: `createPublishApi` gets `getPublishRules` back. `useResourceSavePanel` and `runResourceSave` get rules back behind a new host-supplied `areAccessRulesEnabled` option (default `false`), because the hook cannot read feature flags. The e2e fixture gets the rules route back.
- **`apps/chat`**: a new app hook `usePublishAccessRulesEnabled()` (`status === Ready && !orgUnitsEnabled`) gates the rules wiring in `CatalogView`/`useCatalogPublishing`, `PublishConversationPanelContainer`, `PublishProjectPanelContainer` and `ResourceSavePanelContainer`. It also brings back `server-api/publish-rules.api.ts`, `getAccessRulesLabels` and `PublishAccessRulesI18nKeys`.
- **i18n**: restore the `publishAccessRules.*` strings in `en.json` (the same keys and English text as before #9975). No other new strings.
- **Docs/specs**: restore the `publish-access-rules-editor` and `publish-rules-lookup-api` capabilities. Update the publish, Save-panel and config specs, the READMEs (`publish-panel`, `catalog`, `chat-hooks`, `apps/chat-api`), `docs/architecture.md` and `docs/legacy-chat-migration-guide.md`.

## Alternatives considered

1. **`git revert 96430808b` and then add the flag (conservative baseline).** Rejected as the delivery method: 122 commits since then, including the drill-in and visible folder picker, the Save panel, direct org-unit writes and `split-publish-service`, touched the same files, so the revert conflicts almost everywhere. We use the pre-#9975 sources as the reference, port them onto today's code, and keep the specs as the spec of record.
2. **A separate flag (`features.publishAccessRulesEnabled`).** Rejected per the product decision. The two models are mutually exclusive (Core stores no rules inside units), so one flag removes an invalid combination.
3. **Hide the UI only and keep the backend permissive.** Rejected: a stale tab or a hand-made request could still overwrite a folder's rules on an org-units deployment. The BFF enforces the same flag.
4. **Restore `onPublish(item, folderPath, rules, author, publishCredentials)` exactly.** Rejected: it would break every current four-argument caller again. Appending is source-compatible.

## Non-goals

- Changing org-unit behaviour, folder visibility (`org-units-folder-visibility`), direct writes, or the approval flow when the flag is on.
- Migrating, deleting or showing rules already stored on DIAL Core folders when the flag is on.
- Rules for unpublish (`catalog-unpublish-api` keeps sending no `rules`).
- A separate rules flag or a per-host override.

## Capabilities

### New Capabilities

- `publish-access-rules-editor`: the shared rules editor in `libs/publish-panel` (model, add/remove/clear, EQUAL/CONTAIN/REGEX validation, limits, reset, folder pre-fill, a11y, responsive/RTL, searchable sources), restored, with the host deciding whether it renders.
- `publish-rules-lookup-api`: `GET /api/v1/publish/rules`, restored and answering 403 while `features.orgUnitsEnabled` is on.

### Modified Capabilities

- `catalog-publish-api`: the publish DTO takes optional validated `rules` again. They are forwarded only when present, and refused with 403 while the flag is on.
- `conversation-publish-api`: the same for the conversation publish endpoint.
- `catalog-publish-flow`: the catalog Publish view wires the rules editor and folder pre-fill only while rules are enabled.
- `conversation-publish-flow`: the conversation publish panel wires the rules editor and folder pre-fill only while rules are enabled.
- `project-view-ui`: the project publish panel wires rules only while rules are enabled.
- `publish-panel-library`: the public surface exports the rules symbols again, `usePublishFlow` owns rules when the host supplies `onFetchExistingRules`, `onPublish` gains the appended `rules` argument, and the Save-to-folder panel takes `accessRules` again.
- `resource-save-panel`: Organization destinations show the pre-filled rules and send them only while rules are enabled. The rules-loading Save gate comes back for that case only.
- `client-config-endpoint`: `config.publicationFilterSources` and the `AppConfigContext` default come back.
- `config-registry-and-env-provider`: the `publish.publicationFilterSources` registry key comes back.
- `managed-config-contract`: `publish.publicationFilterSources` is listed as local-only (`capability`) again.

## Acceptance criteria

- Flag **off**, config `Ready`: every publish surface (catalog Publish for application/toolset/prompt/skill, conversation, project, Save panel with an Organization folder) shows the "Allow access if all match" section, pre-filled from the selected folder. Publishing sends the edited rules, and Core receives them.
- Flag **on**: no surface renders the section or calls `GET /api/v1/publish/rules`, publish bodies carry no `rules`, and the org-unit behaviour matches today's specs exactly.
- Config `Loading` or `Error`: no rules section renders.
- The BFF answers 403 on `GET /api/v1/publish/rules` and on a publish body with `rules` while the flag is on for the caller. A body without `rules` never makes Core receive a `rules` key.
- If the folder-rules lookup fails and the user does not edit the rules, the publish request carries no `rules`, so stored Core rules are never wiped by a failed pre-fill.
- `npm run openapi:check`, `npm run validate:docs`, `npm run validate:specs`, lint (module boundaries included), and `npm run verify:full` pass.

## Impact

- **Backend**: `apps/chat-api/src/publish/` (rules controller/service/DTOs, publish DTO, controller/service), `src/conversations/` (publish DTO/service/controller), `src/app-config/` (registry, env provider, admission, mapper, response DTO, feature guard or decorator), `src/config/env/client-ui.env.ts`, plus tests and the OpenAPI document.
- **Libs (scope note: shared libs)**: `publish-panel`, `catalog`, `chat-hooks`, and `chat-api-client` (regenerated only). **Isolation**: no lib reads the flag. The host decides by supplying or leaving out `onFetchExistingRules`/`onRulesChange`/`ruleSourceOptions` (publish panel, catalog) or by passing `areAccessRulesEnabled` (`chat-hooks`). The source list and the lookup call come from `apps/chat` (`AppConfigContext`, `server-api/publish-rules.api.ts`). `chat-hooks` keeps calling the generated client only through the instance it is given.
- **Global provider (scope note)**: `AppConfigContext` gains `publicationFilterSources` again. No new context is needed: the flag already lives in `AppConfigContext`, and `usePublishAccessRulesEnabled` is a thin hook next to `useFeatureFlag` (`apps/chat/src/context/AppConfigContext.tsx`, `useFeatureFlag`).
- **i18n**: restores the `publishAccessRules.*` keys (heading, folder hints, chip labels, function labels, live-region text, editor fields and errors). They are English-only like every other key in `en.json`.
- **Bundle**: `PublishAccessRules` was rendered eagerly inside `PublishPanel`. Now that it is conditional, it is `React.lazy`-loaded (`.claude/rules/bundle-performance.md`), so org-units deployments do not download the editor.
- **Compatibility / rollback**: additive for the HTTP API (optional `rules`), the lib APIs (optional props, appended argument) and config (a new optional env var). For deployments with the flag on, nothing visible changes. Rollback is reverting the PR; no data migration is needed, and flag-on deployments never send `rules`.
