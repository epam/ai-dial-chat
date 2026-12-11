## MODIFIED Requirements

### Requirement: The Save panel shows the private dependencies of an unsaved schema app

`POST /api/v1/catalog/application-values/publish-dependencies` (`PublishDependenciesController`) SHALL accept `{ schemaId, properties }` (`ApplicationValuesDependenciesRequestDto`, `properties` a non-empty object of at most 64 KiB serialized) and return a `ResourceDependenciesResultDto` built by `ApplicationDependencyResolver.resolveFromValues` from the application type schema and the given values, without reading any application from DIAL Core. Like the entity route it SHALL answer an empty list when the schema cannot be read. The list SHALL hold the dependencies that travel with the application when it is written into an org unit: those in the caller's own bucket, and files; a resource in another user's bucket SHALL be left out, as the copy leaves it. While the caller's bucket is not resolved the list SHALL NOT be filtered. `schemaId` SHALL be accepted only when it holds URL characters (no whitespace or control character), because it reaches a DIAL Core request, a cache key and a log line; anything else SHALL answer `400`.

`useResourceSavePanel` (`libs/chat-hooks/src/catalog/useResourceSavePanel/useResourceSavePanel.ts`) SHALL accept an optional `loadDependencies` and return `panelProps.dependencies`: the loaded list while the committed destination is under the Organization root, otherwise an empty list. The list SHALL be empty while loading and after a failed read, SHALL ignore a read that finishes after the destination left the Organization root or the panel closed, and SHALL never disable Save. It SHALL apply to a public-folder save that sends a publication request and to a direct write into an org unit alike.

`apps/chat` SHALL pass `dependencyValues` to `ResourceSavePanelContainer` only for a schema-form app, from `ApplicationSavePanelConfig.getDependencyValues` of `schemaAppDefinition` (the schema id and `setup.properties`); the Quick App and custom app definitions SHALL provide none. For an application with an embedded editor (the Quick App definition sets `ApplicationSavePanelConfig.isFormStateEmbedded`) the container SHALL instead pass the neutral dependencies sentence of `resource-save-panel`, because its form state is inside the embedded editor; a custom app has no schema and so nothing to list or say. The container SHALL fill the section's copy with the `Published` variant of `getPublishDependenciesLabels` and the `publish.dependenciesPublished*` keys, since the dependencies of an application are published or copied together with it on both Save paths (a publication request and a direct write into an org unit).

#### Scenario: Schema app saved to an Organization folder through a publication request
- **WHEN** the committed destination is a public folder outside every org unit and the app has form values
- **THEN** the panel lists the private dependencies of those values

#### Scenario: Schema app saved by a direct write into an org unit
- **WHEN** the committed destination is a unit folder the user may write to, and the app has form values
- **THEN** the panel lists the private dependencies of those values and no access-rules editor renders (a direct write exists only while `features.orgUnitsEnabled` is on, when rules are never offered)

#### Scenario: Personal destination
- **WHEN** the committed destination is under the Personal root
- **THEN** no dependencies are listed and no request is made

#### Scenario: Kind without a form
- **WHEN** the Save panel opens for an application with an embedded editor (a Quick App) or a custom app
- **THEN** no dependencies are requested or listed under any root, an application with an embedded editor shows the neutral sentence for an Organization destination, and a custom app shows nothing

#### Scenario: Failed read
- **WHEN** the dependencies request rejects
- **THEN** the list is empty and Save stays enabled

#### Scenario: Resource of another user
- **GIVEN** a schema app whose values refer to a skill in another user's bucket and to a prompt in the caller's own bucket
- **WHEN** the dependencies of the values are requested
- **THEN** only the prompt is listed

#### Scenario: Schema id with a line break
- **WHEN** the request carries a `schemaId` containing a line break or a space
- **THEN** the response is `400` and nothing is resolved

#### Scenario: Empty form
- **WHEN** a schema app's form holds no values
- **THEN** the panel makes no dependencies request

#### Scenario: Project publish panel
- **WHEN** the user opens Publish for a project
- **THEN** the project container loads the list with `usePublishDependencies` and renders no section while the list is empty

## ADDED Requirements

### Requirement: Catalog publish flow wires the shared access-rules editor while publication access rules are enabled

`CatalogProps` (`libs/catalog/src/models/catalog-props.ts`) SHALL accept two optional props, threaded `Catalog` → `DetailsPanel` → `DetailsPublishContent` the same way `publishFolderItems`/`publishLabels` are:

- `ruleSourceOptions?: string[]` (default `[]`), the sources offered by the rule editor;
- `onFetchExistingRules?: (folderPath: string[]) => Promise<PublicationRule[]>`, the folder-rules lookup.

`onFetchExistingRules` is the single switch: when the host supplies it, `DetailsPanel` passes it to its `usePublishFlow` instance and `DetailsPublishContent` passes `rules`/`setRules`, `ruleSourceOptions`, `isRulesLoading`, `hasRulesLoadError` and `accessRulesLabels` to `PublishPanel`, so the "Allow access if all match" section renders for every catalog type the Publish view supports (application, toolset, prompt, skill). When the host omits it, no section renders, no lookup runs, and `onPublish` receives `undefined` as `rules`. The catalog library SHALL NOT read any flag or config to decide this. `CatalogProps.hidePublishAccessRules` is not restored (the switch above replaces it).

`CatalogProps.onPublish` and `DetailsPanelProps.onPublish` SHALL gain an appended, optional fifth argument `rules: PublicationRule[] | undefined`, matching `usePublishFlow` (see `publish-panel-library`), so existing four-argument callbacks stay assignable.

In `apps/chat`, `CatalogView` SHALL supply `ruleSourceOptions` (from `useAppConfig().config.publicationFilterSources`), `onFetchExistingRules` (`getPublishRules` from `apps/chat/src/server-api/publish-rules.api.ts`) and the translated `accessRulesLabels` (`getAccessRulesLabels(t)`, memoised on `t`) only while `usePublishAccessRulesEnabled()` returns `true` (see `client-config-endpoint`), and `undefined` otherwise. `handlePublish` in `apps/chat/src/hooks/useCatalogPublishing/useCatalogPublishing.ts` SHALL map a defined `rules` through `toPublishRuleDto` into `PublishCatalogEntityDto.rules` and SHALL omit the field when `rules` is `undefined`. A direct write into an org unit (`org-units-folder-permissions`) never carries rules; it is only reachable while `features.orgUnitsEnabled` is on, when the section is not offered.

**Feature gate:** the existing `features.orgUnitsEnabled` registry key (env `ORG_UNITS_ENABLED`, local-only, default `false`), not `ENABLED_FEATURES`. Rules are offered only while it is off for the user and the client config is `Ready`.

**RTL impact:** the section uses logical properties only (see `publish-access-rules-editor`). **i18n impact:** the `publishAccessRules.*` keys listed in `publish-access-rules-editor`.

#### Scenario: Rules entered in the details panel reach the publish call
- **GIVEN** rules are enabled, the user has added one rule (`source: 'title'`, `function: 'EQUAL'`, `targets: ['Internal Tools']`) and selected a destination folder for an application
- **WHEN** the user clicks Publish
- **THEN** `publishCatalogEntity` is called with a request body whose `rules` array contains exactly that one rule

#### Scenario: A folder without rules sends an empty array
- **GIVEN** rules are enabled, the selected folder has no rules and the user added none
- **WHEN** the user clicks Publish for a toolset
- **THEN** `publishCatalogEntity` is called with `rules: []`

#### Scenario: Same rules section appears for every catalog type
- **GIVEN** rules are enabled
- **WHEN** the Publish sub-view opens inside `DetailsPanel` for an application, a toolset, a prompt and a skill
- **THEN** the same access-rules section renders identically in each case

#### Scenario: Org units enabled shows no rules
- **GIVEN** `features.orgUnitsEnabled` is on for the user
- **WHEN** the Publish sub-view opens for any catalog type and the user publishes to a folder
- **THEN** no "Allow access if all match" section renders, `GET /api/v1/publish/rules` is never called, and the request body has no `rules` field

#### Scenario: Config not ready shows no rules
- **GIVEN** the client config is `Loading` or failed to load
- **WHEN** the Publish sub-view opens
- **THEN** no access-rules section renders and no rules lookup is made

#### Scenario: A host without the lookup gets no section
- **WHEN** a host renders `Catalog` without `onFetchExistingRules`
- **THEN** `DetailsPublishContent` renders `PublishPanel` without `onRulesChange` and `onPublish` receives `undefined` as `rules`

### Requirement: Selecting a destination folder pre-fills the catalog rules editor with that folder's existing rules

While rules are enabled, `DetailsPanel`'s `usePublishFlow` instance SHALL receive the host's `onFetchExistingRules`, a thin call to `getPublishRules(folderPath)` from `apps/chat/src/server-api/publish-rules.api.ts` (`GET /api/v1/publish/rules`, see `publish-rules-lookup-api`). For every catalog type, choosing a destination folder replaces the rules editor's contents with that folder's already-configured rules (or empties it if none), as specified in `publish-access-rules-editor`.

#### Scenario: Selecting a folder with prior rules pre-fills the editor for an application
- **GIVEN** rules are enabled, the user opens the Publish sub-view for an application and selects a destination folder that already has a configured rule
- **WHEN** the lookup resolves
- **THEN** the rules editor shows that existing rule as a chip, without the user having entered it

#### Scenario: A rules-lookup failure does not block the catalog publish flow
- **GIVEN** rules are enabled, the user selects a destination folder for a toolset and the rules lookup fails
- **THEN** folder selection, manual rule entry, and the Publish submit action all remain fully usable; only the pre-fill did not occur, and a publish without edits sends no `rules`
