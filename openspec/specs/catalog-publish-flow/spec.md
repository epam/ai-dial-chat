# catalog-publish-flow Specification

## Purpose

Publishing a catalog entity: folder-tree destination picking, inline folder creation, and submission against real backend data.

## Requirements

### Requirement: Folder selection uses the file-manager folder tree
The catalog publish panel SHALL present the destination-folder picker using the `DialFoldersTree` component from `@epam/ai-dial-react-file-manager` (a peer dependency of `libs/publish-panel`) (`showFiles={false}`, with the per-row "Add child"/"Add sibling" context menu described below) rendered by the file manager's `FolderDestinationTree` wrapper (`@epam/ai-dial-react-file-manager`, which `PublishPanel` renders through `FolderDestinationPanelBody`; `@epam/ai-dial-publish-panel` does not export it), instead of the bespoke `PublishFolderPicker` tree. Selection SHALL remain single-folder: selecting a new folder replaces the prior selection.

State ownership: `@epam/ai-dial-publish-panel`'s `usePublishFlow` hook (relocated from `libs/catalog/src/utils/use-publish-flow.ts`, now published as part of the shared publish-panel library) owns `selectedFolderPath`; `usePublishFolders` in `libs/chat-hooks/src/catalog/usePublishFolders/usePublishFolders.ts` (exported from `@epam/ai-dial-chat-hooks`) owns the folder-tree data and logic (`folderItems`, `expandedPaths`, `loadingPaths`, `loadedPaths`, lazy loading, local folder creation, remembered destinations) and is memoised with `useMemo`/`useCallback` so `PublishPanel` does not re-render on every host render. The app-level `apps/chat/src/hooks/publish/usePublishFolders.ts` is a thin wrapper that supplies `listPublicFiles` and persists remembered destinations in `localStorage` under `StorageKey.PublishDestinationFolders`.

RTL/direction impact: the tree and search input SHALL use CSS logical properties only; `DialFoldersTree` renders its own RTL-correct chevrons and indentation internally, so no app- or lib-level directional icon mirroring is added for this requirement.

#### Scenario: User selects a destination folder
- **WHEN** the user opens the folder view from the destination row, clicks a folder node in the publish folder tree and presses Select
- **THEN** that folder's path becomes `selectedFolderPath`, the tree had highlighted it as selected, and any previously selected folder is deselected

#### Scenario: Expanding a folder loads its children lazily
- **WHEN** the user expands a folder node that has not yet been loaded
- **THEN** `usePublishFolders` adds the folder to `loadingPaths`, fetches its children via `listPublicFiles`, and on success adds the path to `loadedPaths` and merges the children into `folderItems`

### Requirement: The bucket root is a selectable publish destination, represented as a tree node
`selectedFolderPath: string[] | undefined` SHALL use `undefined` to mean nothing is selected and `[]` to mean the bucket root itself (e.g. the Organization/public root) is selected as the destination — `[]` is a distinct, valid selection, not a "deselected" state. Matching the file manager's own folder-tree pattern (`useDialFileManager.ts`'s root `DialFile` node), the file manager's `FolderDestinationTree` SHALL represent the bucket root as a real top-level tree node (`rootLabel` prop, default `'Organization'`) wrapping the rest of the tree as its children, selectable and expandable the same way as any folder — not as a control rendered outside the tree.

The root node SHALL always render expanded so its children remain visible without an extra interaction.

#### Scenario: User selects the bucket root as the destination
- **WHEN** the user clicks the root node in the folder tree
- **THEN** `selectedFolderPath` becomes `[]`, the tree highlights the root node as selected, and any previously selected folder is deselected

#### Scenario: User deselects the bucket root
- **WHEN** the user clicks the already-selected root node again
- **THEN** `selectedFolderPath` becomes `undefined` and the root node shows as not selected

### Requirement: Search filters the folder tree client-side
`PublishPanel` (in `libs/publish-panel`) SHALL render the ui-kit `Search` component above the folder tree, labelled through its `searchPlaceholder` label (also used as the field's `aria-label`). Typing a query SHALL filter the currently loaded folder tree by folder name (case-insensitive, matching folder name substrings) before the filtered tree is converted to `DialFile[]` and passed to `DialFoldersTree`.

Filtering SHALL be suspended for as long as the inline create-folder row is open, and resume when creation is confirmed or cancelled. `DialFoldersTree` renders that row underneath its parent node, so a query that filters the parent out (in particular a query matching nothing at all, which renders the empty state instead of the tree) would otherwise hide the editor the user just opened.

i18n keys: `CatalogI18nKeys.PublishFolderSearchPlaceholder`, `CatalogI18nKeys.PublishFolderEmptyState`.

#### Scenario: Search query matches no folders
- **WHEN** the user types a query that matches no loaded folder name
- **THEN** the tree renders the `DialFoldersTree` empty state using `CatalogI18nKeys.PublishFolderEmptyState`

#### Scenario: User creates a folder from a search that matched nothing
- **GIVEN** the search query matches no folder, so the empty state is shown
- **WHEN** the user clicks "Create new folder"
- **THEN** the tree (with the root node) renders again with the inline create row open under the selected parent — or under the root when nothing is selected — pre-filled with the unmatched query as the new folder's name, falling back to the default name when the query is not a valid folder name

#### Scenario: User cancels folder creation started from a search that matched nothing
- **WHEN** the user cancels the inline create row
- **THEN** the filter resumes and the no-results empty state is shown again

### Requirement: Folders are displayed in name order
The file manager's `FolderDestinationTree` SHALL order folders by name at every level of the tree before converting them to `DialFile[]`, using a case-insensitive, digit-aware comparison (`localeCompare` with `sensitivity: 'base'` and `numeric: true`), so `"Report 2"` precedes `"Report 10"`. Ordering is a display concern owned by the tree: hosts MAY pass `items` in any order (backend listing order, lazily merged children, locally created folders appended at the end) and the rendered order SHALL be the same either way.

#### Scenario: Backend returns folders in an arbitrary order
- **WHEN** the host passes folder nodes in listing order
- **THEN** the tree renders them alphabetically at every level

#### Scenario: A newly created folder keeps its place in the order
- **WHEN** the user confirms a new folder name
- **THEN** the folder is rendered in its name-ordered position among its siblings, not appended to the end of the list

### Requirement: Inline folder creation via the file-manager tree
Creating a new folder SHALL use `DialFoldersTree`'s built-in inline create-folder row (`onCreateFolderSave`, `onCreateFolderCancel`, `createdFolderPath`) instead of the bespoke picker's custom create row. The file manager's `FolderDestinationTree` SHALL pass the target parent folder path through `createdFolderPath` and SHALL NOT insert a synthetic new-folder node into `items`; `DialFoldersTree` owns the temporary editable row beneath that parent. On save, the app-level `onCreatePublishFolder` callback SHALL be invoked with the parent path and new folder name; the new folder SHALL be merged into the in-memory tree and auto-selected immediately.

`onCreatePublishFolder` (`usePublishFolders` in `libs/chat-hooks`, surfaced to the app through `apps/chat/src/hooks/publish/usePublishFolders.ts`) SHALL NOT call the backend folder-creation endpoint. The folder exists only in the client-side tree until the user actually submits Publish, at which point the real publish request writes to the nested `folderPath`; DIAL Core storage creates any missing path segments implicitly, the same way writing a file to a new prefix does. This avoids leaving an orphaned empty folder on the backend when the user picks a new-folder name and then cancels or navigates away without publishing — unlike `useDialFileManager`'s "New folder" action (File Manager), which does create a real, immediately-persisted folder resource, since that flow's whole purpose is managing folders as first-class content.

Pressing the inline row's "Cancel" button SHALL discard the new folder: `onCreatePublishFolder` is not called and nothing is added to the tree or selected. `DialFoldersTree`'s inline editor (`useEditableItem` in `@epam/ai-dial-ui-kit`) commits a press outside the editor, so the press on that button, and the blur raised when the editor is then removed, reach `onCreateFolderSave` before the button's click is handled. The file manager's `FolderDestinationTree` therefore flags a pointer press on its own Cancel button with a capture-phase listener on `document` registered on mount, ahead of the editor's, and ignores `onCreateFolderSave` while the flag is set. The flag is cleared when the next creation starts. This is a host-side workaround for the editor's commit-on-outside-press behavior rather than a `DialFoldersTree` capability.

#### Scenario: User creates a new folder under the selected parent
- **WHEN** the user confirms a new folder name in the inline create row
- **THEN** `onCreatePublishFolder(parentPath, name)` is called, no backend request is sent, the new folder appears in the tree immediately, and it becomes the selected folder

#### Scenario: User cancels the inline create row with the Cancel button
- **GIVEN** the inline create row is open and the user typed a valid name
- **WHEN** the user presses the "Cancel" button next to "Create new folder"
- **THEN** `onCreatePublishFolder` is NOT called, no folder is added to the tree, and the selection is unchanged

#### Scenario: User creates a folder again after cancelling
- **GIVEN** the user cancelled an inline create row with the Cancel button
- **WHEN** the user opens the create row again and confirms a valid name
- **THEN** `onCreatePublishFolder(parentPath, name)` is called

#### Scenario: User cancels publish after creating a folder locally
- **GIVEN** the user created a new folder in the destination picker and selected it
- **WHEN** the user cancels the Publish panel instead of submitting
- **THEN** no folder was ever created on the backend — nothing to roll back or clean up

### Requirement: Destinations already published to stay available in the tree
Publishing creates a DIAL Core publication *request*, so a destination folder picked during publish is not a listable resource in the Organization/public files bucket the tree is built from (and never becomes one, since approved publications land in the resource type's own public namespace). `usePublishFolders` SHALL therefore expose `rememberPublishFolder(folderPath: string[])`, handing each used destination's path key to the host through `onRememberedFolderKeysChange`, which the app wrapper persists to `localStorage` under `StorageKey.PublishDestinationFolders` (most recent first, deduplicated, capped at 50 entries; the bucket root — an empty path — is not stored), and SHALL merge every remembered path into `folderItems` via `mergeFolderPaths`, creating any missing ancestor node and never duplicating a folder the public bucket already lists. When the host passes `canPublishTo`, a remembered destination it refuses SHALL be left out of the merge (DIAL Core no longer lists a folder the user lost access to), and SHALL return once the rule allows it again; the stored list itself is not changed. Both publish hosts (`PublishConversationPanelContainer` and `CatalogView`) SHALL call it from their `onPublishSuccess` handler, so only destinations of a publish that actually succeeded are remembered.

#### Scenario: User publishes a second item to a folder created during the first publish
- **GIVEN** the user created a folder in the publish panel and published an item to it
- **WHEN** the user opens the publish panel again for another item
- **THEN** that folder is still listed in the destination tree and can be selected

#### Scenario: Publish fails
- **WHEN** `onPublish` rejects
- **THEN** the destination is not remembered

### Requirement: No folder creation under the Organization root in the chat app
Organization folders, org units and the folders inside them included, are managed in DIAL Admin. The chat app's publish panels (catalog, conversation, project) and the Save panel SHALL pass `FolderDestinationTree` a `canCreateFolderIn` that is `false` for every Organization destination — `rootKey` `''` in a publish tree and `SaveDestinationRoot.Organization` in the Save tree — whatever the `features.orgUnitsEnabled` flag and the org-unit status. The tree then offers neither the trailing "Create new folder" button nor the "Add child"/"Add sibling" context-menu items there. The rule lives in `useOrgUnitFolderGuards` (`apps/chat/src/hooks/publish/useOrgUnitFolderGuards.ts`); the Personal root of the Save tree keeps folder creation.

#### Scenario: User opens the publish destination tree
- **GIVEN** `Acme/Risk` is an org unit
- **WHEN** the user opens the Publish panel
- **THEN** the destination tree shows no "Create new folder" button, and no folder row — the root, `Acme`, `Acme/Risk` or a folder inside it — offers "Add child" or "Add sibling"

#### Scenario: User opens the Save panel
- **WHEN** the user opens the Save panel of a resource editor
- **THEN** folder creation is offered under the Personal root only

### Requirement: Per-row "Add sibling" / "Add child" folder creation
In addition to the trailing "Create new folder" button, the file manager's `FolderDestinationTree` SHALL expose a per-row context menu (`DialFoldersTree`'s `getContextMenuItems` prop) with two actions: "Add child" (creates the new folder inside the clicked folder) and "Add sibling" (creates the new folder as a sibling of the clicked folder, one level up). This mirrors the file manager's own "Add sibling"/"Add child" folder-creation actions (`useFolderCreation`'s `startTreeSiblingFolderCreation`/`startTreeChildFolderCreation` internal to `@epam/ai-dial-react-file-manager`'s `FileManager`, not exported from the package) — reimplemented against the tree's public context-menu API rather than importing the internal hook. "Add sibling" SHALL be omitted for the root node, which has no parent to create a sibling under. Both actions resolve a unique default name and validate exactly like the trailing button (see the two requirements above) — there is no separate code path.

#### Scenario: User adds a child folder via the context menu
- **WHEN** the user opens the context menu on a folder row and selects "Add child"
- **THEN** the inline create-folder row appears nested inside that folder, pre-filled with a unique default name

#### Scenario: User adds a sibling folder via the context menu
- **WHEN** the user opens the context menu on a non-root folder row and selects "Add sibling"
- **THEN** the inline create-folder row appears at the same level as that folder (under its parent), pre-filled with a unique default name

#### Scenario: Root node has no "Add sibling" action
- **WHEN** the user opens the context menu on the bucket root node
- **THEN** only "Add child" is offered — "Add sibling" is not, since the root has no parent

### Requirement: Inline folder creation validates the name client-side
Before invoking `onCreatePublishFolder`, the file manager's `FolderDestinationTree` SHALL validate the confirmed name with its own built-in folder-name rules (`PublishPanel` passes no `onValidateFolderName`; `validateFolderName`, still exported from `@epam/ai-dial-publish-panel`, is not on this path) and reject: an empty (post-trim) name, a name containing `..` or any of the forbidden characters `/ \ : ; , = { } &  "`, a name duplicating a sibling folder (case-insensitive), and a name equal to its parent folder's name (case-insensitive; a root has no parent name, so a top-level folder may share the root label). This is the application's rule for NEW names and is deliberately stricter than the backend: the backend validates a publish target with `IsDialCorePath` and accepts any existing folder DIAL Core accepts, including names with `& : ; , =` (see `catalog-publish-api`), so a folder created outside the chat UI stays publishable while an invalid new name is rejected in the UI instead of only failing the network request. The same validator SHALL be wired as `DialFoldersTree`'s `onRenameValidate` prop, which the file-manager tree also invokes for the create-folder row, so the input shows an inline error and blocks Save while invalid.

#### Scenario: User enters a path-traversal or forbidden-character folder name
- **WHEN** the user types `../EscapeFolder` (or any name containing `..` or a forbidden character) into the inline create row and confirms
- **THEN** an inline validation error is shown, `onCreatePublishFolder` is NOT called, and no folder is added to the tree

#### Scenario: User enters an empty folder name
- **WHEN** the user confirms an empty or whitespace-only name in the inline create row
- **THEN** an inline validation error is shown and `onCreatePublishFolder` is NOT called

#### Scenario: User names a child folder like its parent
- **WHEN** the user creates a folder inside `test` and confirms the name `test` (in any letter case)
- **THEN** the inline error "A folder cannot have the same name as its parent folder." is shown and `onCreatePublishFolder` is NOT called

### Requirement: Publish visibility is scoped to editable entities
The catalog Header's Publish action SHALL only be shown (`isPublishVisible`) when the current catalog item is user-owned/editable, in addition to the entity-type gate: `isPublishVisible` (`apps/chat/src/hooks/useCatalogPublishing/useCatalogPublishing.ts`) is `item.isMyApp && toPublishEntityType(item.type) != null`, and `toPublishEntityType` (`libs/chat-hooks/src/catalog/publish.ts`) maps Model, Toolset, Agent (Application), Prompt and Skill. This is a client-side UI gate only; it does not replace server-side write-access enforcement.

#### Scenario: Non-editable entity does not show Publish
- **WHEN** the current catalog item is not user-owned/editable
- **THEN** the Header does not render the Publish action regardless of entity type

#### Scenario: Editable publishable entity shows Publish
- **WHEN** the current catalog item is user-owned/editable and its type is Model, Toolset, Application, Prompt, or Skill
- **THEN** the Header renders the Publish action

### Requirement: The submit button label never embeds the destination name
`PublishFooter`'s submit button SHALL read a fixed label (`'Publish'`, or `'Update version {version}'` when replacing an existing version is allowed) regardless of which folder or the root is selected. The destination name SHALL NOT be interpolated into the button label, since folder/entity names of arbitrary length would overflow the button.

#### Scenario: A long destination folder name is selected
- **WHEN** the user selects a destination folder or the root with an arbitrarily long name
- **THEN** the submit button still reads `'Publish'`, unaffected by the destination name's length

### Requirement: An already-published version cannot be republished to the same folder
DIAL Core cannot overwrite a published catalog resource: an `ADD` whose target exists fails with "Target resource already exists", a `DELETE` + `ADD` pair on the same target is rejected as duplicate target urls, and `ADD_IF_ABSENT` silently skips the copy. The catalog `DetailsPanel` (`libs/catalog/src/components/Details/DetailsPanel.tsx`) SHALL therefore pass `allowReplace: false` to `derivePublishState`, `PublishPanel` and `PublishFooter`, exactly as the conversation publish flow does ([GitHub issue #9427](https://github.com/epam/ai-dial-chat/issues/9427)).

#### Scenario: The selected folder already holds this version
- **WHEN** the selected folder's publish history already contains the entity's current version
- **THEN** the panel shows `PublishCalloutKind.ReplaceWarning` with the host-supplied text from the `catalog.publish.versionAlreadyPublishedWarning` translation key, the submit button is disabled, and it reads `'Publish'` rather than an `'Update version {version}'` label

### Requirement: Publish submission and history use real backend data
`CatalogView` SHALL call the real `onPublish`, `getPublishHistory`, and `hasPublishWriteAccess` implementations backed by `apps/chat/src/server-api` wrappers instead of mock data (`MOCK_PUBLISH_FOLDERS`, `MOCK_PUBLISH_HISTORY`, and the mock `handlePublish`), which SHALL be deleted once parity is confirmed.

`getPublishHistory` (defined in `apps/chat/src/hooks/useCatalogPublishing/useCatalogPublishing.ts` and supplied by `CatalogView`) SHALL call `getCatalogPublishHistory` and map the response through `mapPublishHistoryEntryDto`. For an item whose id addresses the `public` bucket (`isPublicCatalogEntityId`) it SHALL NOT call `getCatalogPublishHistory`; instead it SHALL synthesise a single entry from the id (`getPublicCatalogEntityFolderPath`) **only when the caller may unpublish that copy** — immediately when `isAdmin` is `true`, otherwise when `getCatalogUnpublishAccess(entityType, item.id)` resolves `{ canUnpublish: true }` — and SHALL resolve `[]` when it resolves `{ canUnpublish: false }`. A rejected access lookup rejects `getPublishHistory`. A non-publishable type resolves to `[]` without any request. The synthesised entry exists only to give the Unpublish action its folder (see `catalog-unpublish-flow`); the publish panel never opens for a public item. The earlier stub that always resolved to `[]` (GitHub issue [#7897](https://github.com/epam/ai-dial-chat/issues/7897)) has been removed, and no temporary exception remains; the `503` it worked around was our own `getPublications` response-shape defect — since fixed in `publish/publication.util.ts`, along with the list scope and the metadata-only list response (see `catalog-publish-api`) — not a missing endpoint and not Core being unavailable.

The fetch is load-bearing beyond the publish panel: it is the only source of the folder list the Unpublish action needs, and it is what makes that action visible at all (see `catalog-unpublish-flow`). While it returned a frozen `[]`, `Unpublish` could never appear for any catalog entity.

The publish sub-view SHALL NOT render a versions-history list: `PublishPanel` has no history section and takes no history props, so the fetched history is consumed by `usePublishFlow` (existing-publication detection) and by the Unpublish action. `PublishHistoryList` remains exported from `@epam/ai-dial-publish-panel` for custom layouts and is not rendered by the app.

Submit success: `CatalogView`'s `onPublishSuccess` SHALL raise its notification through `useOperationNotification` (see `entity-operation-notifications`) with the item's resolved `NotifiableEntity` and `EntityOperation.PublishRequested`, passing the entity name and the selected destination folder. The copy SHALL state that a publish request was submitted and appears once an admin approves it — the endpoint creates an admin-pending DIAL Core publication, exactly as the conversation publish flow already reports. The previous `CatalogI18nKeys.PublishSuccess*` pair (`"Published"` / `"\"{{name}}\" published to {{folder}}"`) SHALL be deleted, since it claimed an outcome the backend does not deliver.

Submit failure: `CatalogView` SHALL supply an `onPublishError` handler, threaded down as `CatalogProps.onPublishError` → `DetailsPanelProps.onPublishError` → `usePublishFlow` the same way `onPublishSuccess` already is, so a rejected publish produces an error notification in addition to the inline submit-error callout ([GitHub issue #7898](https://github.com/epam/ai-dial-chat/issues/7898)). It SHALL reuse the same shared `usePublishErrorNotification` hook and shared `publish.*` i18n namespace as the conversation publish flow (see `conversation-publish-flow`), including the offline branch that swaps in `publish.networkErrorMessage` and omits `requestId`. `CatalogView` SHALL also pass the translated `publishLabels.submitError` (`publish.submitErrorCallout`), so the callout no longer renders the publish-panel library's hardcoded English default.

Accessibility: the submit-error callout SHALL use `role="alert"`.

#### Scenario: Publish succeeds
- **WHEN** the user submits a publish request and the backend returns success
- **THEN** `onPublishSuccess` fires, a success notification titled `"<Entity> publish requested"` is shown through `useOperationNotification`, and its body names the entity and destination folder and states an admin must approve it

#### Scenario: Publish notification names the entity kind
- **WHEN** a toolset is published and, separately, a prompt is published
- **THEN** the first notification reads `"Toolset publish requested"` and the second `"Prompt publish requested"`, resolved from the item's `CatalogEntityType`

#### Scenario: Publish fails due to no write access
- **WHEN** the user submits a publish request and the backend returns a 403
- **THEN** `derivePublishState` surfaces the no-access callout and the submit action remains available for a different folder selection

#### Scenario: Publish fails and the panel reports it outside the panel too
- **WHEN** the user submits a publish request and it rejects (backend error or lost connection)
- **THEN** the publish sub-view stays open with the submit-error callout, `onPublishError` receives the rejection reason, and an error notification is shown

#### Scenario: History is fetched from the endpoint, not stubbed
- **WHEN** the publish sub-view or the Manage menu triggers a history lookup for an entity
- **THEN** `getCatalogPublishHistory` is called for that entity and its mapped entries are returned to the catalog, with no code path resolving to a hardcoded empty array

#### Scenario: The publish sub-view shows no versions history
- **WHEN** the user opens the publish sub-view and selects a destination folder
- **THEN** no versions-history list is rendered, whatever `history` contains

#### Scenario: Publish history fails to load
- **WHEN** `getPublishHistory` rejects
- **THEN** the `Unpublish` menu entry stays hidden (see `catalog-unpublish-flow`)

#### Scenario: A public copy's history for its publisher
- **GIVEN** `isAdmin` is `false` and `getCatalogUnpublishAccess` resolves `{ canUnpublish: true }`
- **WHEN** `getPublishHistory` runs for `applications/public/Org/my-app__1.0.0`
- **THEN** it resolves one entry with `folderPath: ['Org']` and `getCatalogPublishHistory` is not called

#### Scenario: A public copy's history for an unrelated user
- **GIVEN** `isAdmin` is `false` and `getCatalogUnpublishAccess` resolves `{ canUnpublish: false }`
- **WHEN** `getPublishHistory` runs for a public copy
- **THEN** it resolves `[]`

#### Scenario: A public copy's history for an administrator
- **GIVEN** `isAdmin` is `true`
- **WHEN** `getPublishHistory` runs for a public copy
- **THEN** it resolves the synthesised entry and neither `getCatalogUnpublishAccess` nor `getCatalogPublishHistory` is called

#### Scenario: The access lookup fails
- **GIVEN** `isAdmin` is `false` and `getCatalogUnpublishAccess` rejects
- **WHEN** `getPublishHistory` runs for a public copy
- **THEN** it rejects, so the `Unpublish` entry stays hidden and is retried on the next menu open

### Requirement: Catalog entity summary is supplied to the shared publish panel as resource metadata
`DetailsPanel` SHALL supply the publish summary to the shared `PublishPanel` (from `@epam/ai-dial-publish-panel`) as the `resource` prop — `{ title: item.name, version: item.version, type: item.type, iconUrl: item.iconUrl }`, rather than passing a `CatalogItem` or a `renderSummary` slot. `DetailsPanel` SHALL remain the only place in `libs/catalog` that maps a `CatalogItem` to that summary; `PublishPanel` SHALL NOT receive a `CatalogItem`. Because `resource.type` is set, `PublishPanel` builds the entity-header row itself (`ResourceSummary` with type, name, icon, and the version shown inline after the name rather than as a tag) and ignores any `renderSummary`, which only replaces the title-only row used when `resource.type` is absent.

#### Scenario: Catalog publish sub-view still shows the entity header and version tag
- **WHEN** the user opens the publish sub-view for a versioned catalog entity (Application, Toolset, or Model)
- **THEN** `PublishPanel` renders the entity-header summary (name, icon, version tag) from the `resource` object `DetailsPanel` passes

#### Scenario: PublishPanel has no compile-time dependency on CatalogItem
- **WHEN** `libs/catalog/src/components/Details/DetailsPanel.tsx` is inspected
- **THEN** it imports `PublishPanel` from `@epam/ai-dial-publish-panel` and passes `resource={{ title, version, type, iconUrl }}`, and no `item: CatalogItem` prop is passed to `PublishPanel`

### Requirement: Catalog publish panel offers an editable author pre-filled with the publisher's name

The catalog publish sub-view SHALL show the shared publish panel's author field, pre-filled with the signed-in user's display name, and SHALL send the submitted value with the publish request so it becomes the published entity's **Hosted by** value.

State ownership: `DetailsPanel`'s existing `usePublishFlow` instance owns `author`/`setAuthor` (see `publish-panel-library`) and supplies them to its inline `PublishPanel` render via the new required `author`/`onAuthorChange` props, threaded the same way `hidePublishAuthor` is.

A host that collects the author elsewhere MAY opt out of the field with `CatalogProps.hidePublishAuthor?: boolean` (default `false`, threaded `Catalog` → `DetailsPanel` → `DetailsPublishContent`, the same way `hideCreateButton` is). When it is set, `DetailsPublishContent` SHALL NOT pass `author`/`onAuthorChange` to `PublishPanel`, so the field is not rendered, and `onPublish` receives `publishDefaultAuthor` (or an empty string) as its author argument. An external host that sets `hidePublishAuthor` and does not pass `publishDefaultAuthor` sends publish requests that carry no `author` and the backend's session-derived fallback applies.

Prefill is host-resolved, not lib-resolved. `CatalogProps` and `DetailsPanelProps` (`libs/catalog/src/models/item-details-props.ts`) SHALL gain `publishDefaultAuthor?: string`, threaded `CatalogView` → `Catalog` → `DetailsPanel` → `usePublishFlow`'s `defaultAuthor` option, exactly as `publishFolderItems`/`publishLabels` already are. `CatalogView` SHALL resolve the value from `useUserProfile()`'s `displayName`. Neither `libs/catalog` nor `libs/publish-panel` reads `UserContext`, OIDC claims, or i18n for it, per AGENTS.md §Library isolation; `publishDefaultAuthor` is the app-level adapter contract that carries the host's session knowledge across the boundary.

Submission: `CatalogProps.onPublish` and `DetailsPanelProps.onPublish` SHALL take the author as a fourth argument, matching `usePublishFlow`'s extended `onPublish` signature. `CatalogView.handlePublish` (delegating to `useCatalogPublishing`'s `handlePublish`) SHALL accept that argument and forward it to `publishCatalogEntity`, which SHALL include it in the request body's `author` field sent to `POST /api/v1/catalog/{entityType}/{entityId}/publish` (see `catalog-publish-api`). When the value is empty after trimming, `handlePublish` SHALL omit `author` from the request body entirely rather than sending an empty string, so the backend's session-derived fallback applies.

Unpublish is unaffected: `unpublishCatalogEntity` SHALL NOT gain an author field, since a removal request's `displayAuthor` identifies the requester of that removal rather than the published entity's author.

i18n: the new user-visible strings SHALL be registered on `PublishI18nKeys` in `apps/chat/src/constants/translation-keys.ts` and added to `apps/chat/src/i18n/locales/en.json` — `publish.authorLabel` (`"Author"`), `publish.authorPlaceholder` (`"Author name"`), and `publish.authorHint` (explaining the value is shown as the publication's author in the catalog). `CatalogView` SHALL pass them through `publishLabels` as `authorLabel`, `authorPlaceholder`, and `authorHint`, alongside the labels it already supplies. The library's English defaults SHALL NOT be relied upon by the app.

RTL/direction impact: none beyond the surrounding panel. The field is a ui-kit `Input` positioned with CSS logical properties; no directional icon is introduced, so no `rtl:` mirroring applies.

Feature gating: none. The field is not behind `ENABLED_FEATURES`/`ENABLED_FEATURES_ROLES` — it is part of the publish panel, whose visibility is already governed by the existing `Publish visibility is scoped to editable entities` requirement.

#### Scenario: Author is pre-filled with the signed-in user's display name

- **GIVEN** the signed-in user's profile resolves `displayName` to `"Daniil Pavlov"`
- **WHEN** the user opens the publish sub-view for a toolset
- **THEN** the author field shows `"Daniil Pavlov"` without the user typing anything

#### Scenario: Hidden author renders no field and omits author from the request
- **GIVEN** the host sets `hidePublishAuthor` and supplies no `publishDefaultAuthor`
- **WHEN** the Publish sub-view opens in `DetailsPanel` and the user selects a folder and clicks Publish
- **THEN** no author field is rendered, `onPublish` receives `''` as its author argument, and `publishCatalogEntity` is called with no `author` key

#### Scenario: Edited author reaches the publish call

- **GIVEN** the user replaces the pre-filled author with `"DIAL Team"` and selects a destination folder
- **WHEN** the user clicks Publish
- **THEN** `publishCatalogEntity` is called with a request body whose `author` is `"DIAL Team"`

#### Scenario: Untouched pre-filled author is sent as-is

- **GIVEN** the user leaves the pre-filled author unchanged
- **WHEN** the user clicks Publish
- **THEN** `publishCatalogEntity` is called with `author` equal to the signed-in user's display name, producing the same **Hosted by** value as before this change

#### Scenario: Cleared author omits the field from the request

- **GIVEN** the user clears the author field
- **WHEN** the user clicks Publish
- **THEN** `publishCatalogEntity` is called with no `author` key in the request body, and the backend falls back to the session-derived display name

#### Scenario: Author resets when a different item is opened

- **GIVEN** the user edited the author for one catalog item without submitting
- **WHEN** the details panel switches to a different item and `publishFlow.reset()` runs
- **THEN** the author field returns to the signed-in user's display name

#### Scenario: Prefill arrives after the panel opens

- **GIVEN** the user profile has not yet resolved when the publish sub-view first renders, so the author field is empty
- **WHEN** `publishDefaultAuthor` resolves to the user's display name and the user has not typed in the field
- **THEN** the field fills with that name

#### Scenario: Labels come from the app's i18n, not the library defaults

- **WHEN** the publish sub-view renders in the catalog
- **THEN** the author field's label, placeholder, and hint are the translated `publish.authorLabel`/`publish.authorPlaceholder`/`publish.authorHint` values passed through `publishLabels`

#### Scenario: Unpublish request carries no author

- **WHEN** the user submits an unpublish request for a published catalog entity
- **THEN** `unpublishCatalogEntity` is called with the same request body shape as before this change, with no `author` field

### Requirement: Catalog publish panel offers a credentials opt-in for authenticated toolsets the publisher is signed in to

The catalog publish sub-view SHALL show the shared publish panel's credentials checkbox for a toolset that needs a login and whose publisher holds one, and SHALL send the chosen value with the publish request so DIAL Core publishes the publisher's own credential alongside the toolset.

**When the control is offered.** `DetailsPanel` SHALL offer it when all of the following hold for the item being published:

- `item.type` is `CatalogEntityType.Toolset`;
- `item.credentials?.authenticationType` is set and is not `ToolsetAuthenticationType.None`;
- `item.credentials.globalStatus` is `CredentialStatus.SignedIn`.

Both authentication types qualify — OAuth and API key. A shared team API key is the most common internal case, and nothing about the flag is OAuth-specific.

Only the global level qualifies, matching the legacy chat. Publishing always acts on the publisher's own source item (`isPublishVisible` already requires `item.isMyApp`), where `globalStatus` is the owner's own credential, and DIAL Core copies that global credential to the published copy on approval. A `userStatus` sign-in alone gives Core nothing to copy, so the copy would stay signed out and members would still be asked to authorise. Access the publisher does not hold at the global level cannot be passed on, so a toolset whose `globalStatus` is not `SignedIn` SHALL offer no control.

The owner reaches that state from the catalog itself: the details header signs a private toolset in at `GLOBAL` level (`getDirectCredentialsLevel`, see `catalog-toolset-credentials`), so an owner who clicks "Log in" or adds an API key there is offered the control. A private toolset signed in at `USER` level only — a sign-in made before that rule — offers no control until the owner logs out and signs in again.

The eligibility decision SHALL be made inside `libs/catalog` from `item.credentials`, which `DetailsPanel` already receives and already branches on for its credentials action (see `catalog-toolset-credentials`). No new fetch, no new loading state, and no new host prop are introduced for it, and `libs/publish-panel` SHALL remain unaware of toolsets and credential levels (see `publish-panel-library`).

**No role gate.** Any publisher who is signed in to the toolset may select the option; administrator status is irrelevant. DIAL Core's existing pending-approval lifecycle — every publication is `PENDING` until an administrator approves — is the control point for the act.

**Default state.** The option SHALL be cleared every time the publish sub-view is opened, including immediately after a publication submitted with it selected, and including for a destination folder whose previous publication carried shared credentials. `usePublishFlow` owns the state and `DetailsPanel` already calls `reset()` on every close path (see `publish-panel-library`).

**Submission.** `CatalogProps.onPublish` and `DetailsPanelProps.onPublish` SHALL take the flag as a fifth argument, matching `usePublishFlow`'s extended signature. `CatalogView.handlePublish` (delegating to `useCatalogPublishing`'s `handlePublish`) SHALL forward it to `publishCatalogEntity` as the request body's `publishCredentials` field (see `catalog-publish-api`), omitting the field entirely when it is `false` so a publish without shared access sends exactly the request it sends today. A non-toolset item, or a toolset that was never offered the control, SHALL never send the field.

**Unpublish is unaffected.** `unpublishCatalogEntity` SHALL NOT gain the field.

**Confidentiality.** No credential value SHALL be read, displayed, logged, or sent by any part of this flow — only the boolean.

**i18n.** The new user-visible strings SHALL be registered on `CatalogI18nKeys` in `apps/chat/src/constants/translation-keys.ts` and added to `apps/chat/src/i18n/locales/en.json` — `catalog.publish.credentialsLabel` (`"Publish with my credentials"`) and `catalog.publish.credentialsHint` (stating that members will use the toolset without authorising and that the credential itself is never shown to them). `CatalogView` SHALL pass them through `publishLabels` as `credentialsLabel` and `credentialsHint`, alongside the labels it already supplies. The library's English defaults SHALL NOT be relied upon by the app.

**RTL/direction impact:** none beyond the surrounding panel. The control is a ui-kit `Checkbox` positioned with CSS logical properties; no directional icon is introduced, so no `rtl:` mirroring applies.

**Feature gating:** none. The control is part of the publish panel, whose visibility is already governed by the existing `Publish visibility is scoped to editable entities` requirement.

#### Scenario: An OAuth toolset the publisher is signed in to offers the option

- **GIVEN** the publisher's own toolset has `authenticationType: OAuth` and `globalStatus: SignedIn`
- **WHEN** the publisher opens the publish sub-view
- **THEN** the credentials checkbox is shown, cleared

#### Scenario: An API-key toolset the publisher is signed in to offers the option

- **GIVEN** the publisher's own toolset has `authenticationType: ApiKey` and `globalStatus: SignedIn`
- **WHEN** the publisher opens the publish sub-view
- **THEN** the credentials checkbox is shown, cleared

#### Scenario: A toolset signed in at the user level only offers no option

- **GIVEN** the publisher's own toolset has `authenticationType: ApiKey`, `userStatus: SignedIn` and `globalStatus` not `SignedIn`
- **WHEN** the publisher opens the publish sub-view
- **THEN** no credentials checkbox is rendered, because DIAL Core copies only the global credential to the published copy

#### Scenario: A toolset that needs no login offers no option

- **GIVEN** the item is a toolset whose `authenticationType` is `None`, or which has no `credentials` at all
- **WHEN** the publisher opens the publish sub-view
- **THEN** no credentials checkbox is rendered

#### Scenario: A toolset the publisher is signed out of offers no option

- **GIVEN** the item is a toolset with `authenticationType: OAuth` whose `globalStatus` is absent or not `SignedIn`
- **WHEN** the publisher opens the publish sub-view
- **THEN** no credentials checkbox is rendered, because access the publisher does not hold cannot be passed on

#### Scenario: A non-toolset entity offers no option

- **GIVEN** the item is an application, prompt, skill, or model
- **WHEN** the publisher opens the publish sub-view
- **THEN** no credentials checkbox is rendered

#### Scenario: A non-administrator may select the option

- **GIVEN** the publisher is not an administrator and is signed in to their own authenticated toolset
- **WHEN** the publisher opens the publish sub-view
- **THEN** the credentials checkbox is shown and can be selected

#### Scenario: Selecting the option reaches the publish call

- **GIVEN** the publisher ticks the credentials checkbox and selects a destination folder
- **WHEN** the publisher clicks Publish
- **THEN** `publishCatalogEntity` is called with a request body whose `publishCredentials` is `true`

#### Scenario: Leaving the option clear sends the unchanged request

- **GIVEN** the publisher leaves the credentials checkbox clear
- **WHEN** the publisher clicks Publish
- **THEN** `publishCatalogEntity` is called with no `publishCredentials` field in the request body

#### Scenario: The option is cleared when the panel is reopened

- **GIVEN** the publisher published the toolset with the credentials checkbox ticked
- **WHEN** the publisher opens the publish sub-view for that toolset again
- **THEN** the checkbox is cleared

#### Scenario: The option is cleared after cancelling

- **GIVEN** the publisher ticks the checkbox and then cancels the publish sub-view
- **WHEN** the publisher reopens it
- **THEN** the checkbox is cleared

#### Scenario: A destination folder previously published to with shared credentials does not pre-select it

- **GIVEN** publish history shows the selected folder's previous publication carried shared credentials
- **WHEN** the publisher selects that folder
- **THEN** the checkbox stays cleared

### Requirement: Catalog publish history records which publications carried shared credentials

`getPublishHistory` (`useCatalogPublishing`) SHALL map the endpoint's `publishCredentials` field onto `PublishHistoryEntry` via `mapPublishHistoryEntryDto`. The app renders no history list, so no marker is shown; `PublishHistoryList` renders it through its `sharedCredentialsLabel` prop in a custom layout (see `publish-panel-library`).

The synthesised single-entry history a public copy's own id produces (`isPublicCatalogEntityId`) SHALL leave `publishCredentials` unset, since that path never calls the endpoint and has no publication record to read it from. Absent reads as `false`.

#### Scenario: A publication made with shared credentials is marked in history

- **WHEN** the history endpoint reports an entry with `publishCredentials: true`
- **THEN** `mapPublishHistoryEntryDto` carries it onto the `PublishHistoryEntry` as `true`

#### Scenario: A publication made without shared credentials is unmarked

- **WHEN** the history endpoint reports an entry with `publishCredentials: false`
- **THEN** the mapped entry is `false`

#### Scenario: A public copy's synthesised history entry carries no flag

- **GIVEN** the item's id addresses the `public` bucket, so history is synthesised from the id rather than fetched
- **WHEN** that entry is produced
- **THEN** its `publishCredentials` is unset and no marker is rendered

### Requirement: The catalog publish flow shows the entity's private dependencies

`libs/catalog` SHALL accept an optional `getPublishDependencies?: (item: CatalogItem) => Promise<PublishDependency[]>` on `CatalogProps` and on `DetailsPanelProps` (beside `getPublishHistory` in `libs/catalog/src/models/catalog-props.ts` and `libs/catalog/src/models/item-details-props.ts`), and SHALL pass the resolved list to the shared panel as `dependencies` through `DetailsPublishContent`. The details panel owns the loading state in `useDetailsPublish` (`libs/catalog/src/components/Details/hooks/useDetailsPublish.ts`), as it does for the publish history: the lookup runs each time the publish sub-view opens, a response that arrives after the panel closed or the item changed is ignored, and another item's list is never shown. A rejected read leaves the list empty and shows no error. A host that omits the prop renders today's panel. `libs/catalog` does not import `@epam/ai-dial-chat-hooks`. Both props also accept an optional `resolvePublishDependenciesLabels?: (item: CatalogItem) => PublishDependenciesLabels`, merged over `publishLabels.dependenciesLabels` for the item being published and passed through `DetailsPublishContent`; `apps/chat` supplies it from `CatalogView` with `getPublishDependenciesEntityKey(item.type)`, so the warning names an application, toolset, prompt or skill, and a model falls back to "item".

`apps/chat` SHALL supply the callback from `apps/chat/src/hooks/useCatalogPublishing/useCatalogPublishing.ts`, calling `getCatalogPublishDependencies` from `apps/chat/src/server-api/publish.api.ts` and mapping the DTO with the `libs/chat-hooks` mapper, and SHALL supply the translated text through the existing `publishLabels` (as `PublishPanelLabels.dependenciesLabels`); no separate labels prop is added to `libs/catalog`. `libs/catalog` SHALL NOT build an endpoint path, import the generated client or read app context.

The project publish panel (`apps/chat/src/components/PublishProjectPanelContainer/PublishProjectPanelContainer.tsx`) SHALL load the list with `usePublishDependencies` from `@epam/ai-dial-chat-hooks` (the app may import it) and the same entity-type route with `CatalogPublishEntityType.Project`, which resolves to an empty list, so it shows no section today and shows one without further wiring if projects gain references.

i18n keys: `publish.dependenciesTitle`, `publish.dependenciesDescription`, `publish.dependenciesAnnouncement` (i18next plural forms `_one` and `_other`, resolved by the host's `getAnnouncement(count)`), `publish.dependenciesEntityApplication`, `publish.dependenciesEntityConversation`, `publish.dependenciesEntityProject`, `publish.dependenciesEntityToolset`, `publish.dependenciesEntityPrompt`, `publish.dependenciesEntitySkill`, `publish.dependenciesEntityItem` (the lowercase noun spliced into `publish.dependenciesDescription` as `{{entity}}`), `publish.dependenciesTypeApplication`, `publish.dependenciesTypeToolset`, `publish.dependenciesTypePrompt`, `publish.dependenciesTypeSkill`, `publish.dependenciesTypeFile`; each also added to the `PublishI18nKeys` enum in `translation-keys.ts`.

#### Scenario: Application with a private prompt shows the section
- **GIVEN** the catalog host resolves one private prompt for the application being published
- **WHEN** the user opens Publish in the details panel
- **THEN** the panel lists that prompt in its dependencies section

#### Scenario: Read fails
- **GIVEN** the dependencies request rejects
- **WHEN** the publish sub-view opens
- **THEN** no section or error is shown and the user can publish as before

#### Scenario: Another item opens
- **GIVEN** dependencies were loaded for item A
- **WHEN** the user opens Publish for item B before B's list resolves
- **THEN** A's list is never shown for B

#### Scenario: Toolset shows nothing
- **WHEN** the user opens Publish for a toolset
- **THEN** no dependencies section is rendered

### Requirement: The Save panel shows the private dependencies of an unsaved schema app

`POST /api/v1/catalog/application-values/publish-dependencies` (`PublishDependenciesController`) SHALL accept `{ schemaId, properties }` (`ApplicationValuesDependenciesRequestDto`, `properties` a non-empty object of at most 64 KiB serialized) and return a `ResourceDependenciesResultDto` built by `ApplicationValuesDependencyResolver.resolveFromValues` from the application type schema and the given values, without reading any application from DIAL Core. Like the entity route it SHALL answer an empty list when the schema cannot be read. It SHALL collect the values the schema marks `dial:resource` or its synonym `dial:file`, so the list holds the same kinds of resources DIAL Core's dependency listing gives for a saved application (`publish-dependencies-api`); this route is the only reading of a schema by the backend, because unsaved values have no stored application to list. The list SHALL hold the dependencies that travel with the application when it is written into an org unit: those in the caller's own bucket, and files and folders under either marker; a resource in another user's bucket SHALL be left out, as the copy leaves it. While the caller's bucket is not resolved the list SHALL NOT be filtered. `schemaId` SHALL be accepted only when it holds URL characters (no whitespace or control character), because it reaches a DIAL Core request, a cache key and a log line; anything else SHALL answer `400`.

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

#### Scenario: Knowledge-base folder in the form values
- **GIVEN** a schema app whose values hold a folder of the caller's files under a property its schema marks `dial:file`
- **WHEN** the dependencies of the values are requested
- **THEN** the folder is listed as a `file` dependency whose `id` ends with `/`

### Requirement: The catalog Publish panel writes directly into a unit folder the user may approve
`DetailsPanel`'s publish flow SHALL receive from the host `canPublishDirectlyTo(item, folderPath, dependencies)` (backed by `useOrgUnitsContext` and the entity's namespace; `useDetailsPublish` adapts it to the flow's `canPublishDirectlyTo(folderPath)` and passes the loaded dependency list), `getPublishDirectUnavailableNote(item, folderPath, dependencies)` for the information note, and `onPublishDirectly(item, folderPath)`. When the selected folder satisfies `canPublishDirectlyTo`, submit SHALL call `onPublishDirectly`, which the host implements with the generated client's `copyCatalogEntityToOrgUnit` sending `{ folderPath, version }` with the item's version (no `version` for an unversioned type), and SHALL NOT call `onPublish`. Otherwise submit calls `onPublish` as before. The org-unit rights load and refresh when the panel becomes active, as they do today for the folder guards. `isPublishVisible` and the entity-type gate are unchanged: the panel is still offered for the user's own source item only.

For a direct destination the panel SHALL hide the author field and the credentials checkbox, and SHALL show one neutral line (`catalog.publish.directCredentialsNote`) for a toolset that would otherwise offer credentials. The item's publish-history marker is ignored for a direct destination (a direct write leaves no history), a credentials choice made on an earlier request folder is cleared on entering a direct one. The submit button keeps its label. The dependencies section keeps its source (`getPublishDependencies`, DIAL Core, no iframe special case) and its wording; when the user would otherwise write directly but lacks `write` on the namespace of a listed dependency, the folder stays usable, submit files a publication request, and the panel shows a note (`catalog.publish.directUnavailableDependencies`) naming the missing types and saying a request is sent instead of a direct save. The same holds for an application whose listed dependencies include a folder of files when the user is not a DIAL admin: the folder stays usable, submit files a publication request, and the panel shows the note `catalog.publish.directUnavailableFolder`, saying a direct save is not possible because the application uses a folder of files. A DIAL admin is unaffected by it. When both reasons apply, the folder note is shown. Either note is the host's `directUnavailableNote`, which `PublishPanel` renders as the continuation of the text of the admin-approval callout (one callout), or as a callout of its own when another callout kind is shown. The direct path is chosen only after the dependency list has settled (success or failure): the panel shows the request layout while the list loads and switches at most once, to direct, after it settles. A failed dependency read leaves an empty list, so direct is offered and the server's namespace check and folder-reference check are the backstop. The taken-name check SHALL be the existing `onCheckTargetExists` with the item's version: it asks the path the direct copy writes, and a `409` of the copy SHALL be recognised by `isTargetTakenError` so the same callout shows.

On success the host SHALL report a save into the folder (not "publish requested") with the Save panel's `resourceSavePanel.savedToFolder` text shown as a success notification, and keep the folder in the recent publish folders; like every other publish path it SHALL NOT refetch the catalog. On failure the panel SHALL stay open with the error announced assertively and submit enabled for a retry, which completes the copy and reuses what exists. The server's `folderReferenceNeedsRequest` refusal, which can reach the panel only when the dependency read failed, is such a failure: it is shown as an error and the panel does not file the request by itself; the user chooses again.

New strings: `catalog.publish.directCredentialsNote`, `catalog.publish.directUnavailableDependencies` and `catalog.publish.directUnavailableFolder`; success and failure reuse the Save panel's `resourceSavePanel.savedToFolder` and the existing publish error notification. A missing `publications` right never disables a folder: the panel falls back to the request, so it has no reason string. RTL: no new directional UI. The feature stays gated by `features.orgUnitsEnabled`; with the flag off the panel never takes the direct path.

#### Scenario: Approver publishes directly
- **WHEN** the user holds the approval right in the unit and publishes their application to `Delivery/Teams`
- **THEN** `onPublishDirectly` is called with the item's version, no publication request is created, the panel closes and a "saved to the folder" notification is shown

#### Scenario: No approval right
- **WHEN** the user lacks the approval right in the unit
- **THEN** `onPublish` is called and a publication request is created

#### Scenario: Direct destination hides publication-only controls
- **WHEN** the selected folder is a direct destination
- **THEN** the author field and the credentials checkbox are not rendered

#### Scenario: Taken name
- **WHEN** the path the copy would write already exists
- **THEN** the existing taken-target callout shows before submit, and after a racing submit the copy's `409` shows the same callout

#### Scenario: Double submit
- **WHEN** a second submit reaches the server while the first still holds the application's staging copy and the server answers `409` with the publish-in-progress code
- **THEN** the panel shows that message as an error and does not mark the target as taken

#### Scenario: Mid-copy failure
- **WHEN** a dependency copy fails
- **THEN** the panel stays open with the error and submit enabled, and submitting again completes the copy

#### Scenario: Folder reference, regular user
- **GIVEN** a user who holds the approval right in the unit but is not a DIAL admin, and an application whose dependencies include a folder of files
- **WHEN** they select `Delivery/Teams`
- **THEN** the panel shows the `directUnavailableFolder` note, submit calls `onPublish` and a publication request is created

#### Scenario: Folder reference, DIAL admin
- **WHEN** a DIAL admin publishes the same application to a unit folder
- **THEN** `onPublishDirectly` is called and no note is shown

### Requirement: The catalog and project publish panels pre-check the target in the selected folder

The catalog publish panel (applications, toolsets, prompts, skills) and the project publish panel SHALL supply `usePublishFlow` an `onCheckTargetExists` that calls the target-check endpoint of the publish API with the item's entity type and id, the selected folder and, for applications and toolsets, the item's version. The panel has no version field of its own: the version is the saved resource's, so the user resolves a collision by renaming or re-versioning the resource itself, not in the panel. When the folder is selected, the panel SHALL ask; while the request runs Publish SHALL be disabled; when the target is taken the panel SHALL show a warning callout under the destination row and keep Publish disabled; when the check fails Publish SHALL stay enabled. If the item's version changes while a folder is selected, the check SHALL run again. The conversation publish panel is not changed.

The callout text SHALL say that a resource with this name already exists in the folder and tell the user to rename it or choose another folder. For applications and toolsets it SHALL also tell the user to change the version. Prompts, skills and projects have no version, so their text SHALL NOT mention one. Each text SHALL be a translation key of its own.

#### Scenario: Another author's agent holds the name and version
- **GIVEN** another author already published an agent with the same name and version to folder `F`
- **WHEN** the user selects `F` in the publish panel
- **THEN** the callout says the agent name and version are taken and to rename it, change its version or choose another folder, and Publish is disabled

#### Scenario: Item version changes while the panel is open
- **GIVEN** the callout is shown for the item's version `1.0.0`
- **WHEN** the item's version changes to one that is free in the folder
- **THEN** the check runs again, the callout disappears and Publish is enabled

#### Scenario: A prompt or skill holds the name
- **GIVEN** another author's prompt with the same name is in the selected folder
- **WHEN** the user selects the folder
- **THEN** the callout tells the user to rename it or choose another folder and does not mention a version

#### Scenario: A project holds the name
- **GIVEN** another author's project with the same name is in the selected folder
- **WHEN** the user selects the folder in the project publish panel
- **THEN** the same callout without a version part is shown and Publish is disabled

#### Scenario: Check in flight
- **WHEN** the user selects a folder and the check has not answered yet
- **THEN** Publish is disabled until it answers

#### Scenario: Check fails
- **WHEN** the target-check request fails
- **THEN** no callout is shown and Publish stays enabled

#### Scenario: Freshly created folder is not checked
- **WHEN** the user creates a new folder in the panel and selects it
- **THEN** no check request is sent

### Requirement: A publish rejected as target-exists explains how to resolve it

When the publish endpoint answers `409` with `code: "target-exists"`, the catalog and project publish flows SHALL treat it as a taken target: the panel SHALL show the same callout as after the pre-check instead of the generic "Publishing failed. Please try again." callout, and the error notification SHALL carry the same text instead of Core's raw message. The notification text SHALL follow the same version/no-version split as the callout.

Any other publish failure SHALL keep the generic callout and the existing notification behaviour.

#### Scenario: Taken target found only on submit
- **GIVEN** the pre-check answered that the target is free (for example the copy is hidden from the user, or another publication landed in between)
- **WHEN** the user submits and the endpoint answers `409` `target-exists`
- **THEN** the panel shows the target-taken callout, the notification tells the user to rename it (or change its version) or choose another folder, and the raw Core message is not shown

#### Scenario: Other failures are unchanged
- **WHEN** the publish endpoint answers `502`
- **THEN** the generic submit-error callout and the existing notification are shown

### Requirement: The catalog Details publish panel passes the Versions history section through

For an application or a toolset, the catalog Details publish panel (`DetailsPublishContent` in `libs/catalog`, which renders `PublishPanel` inside `DetailsPanel`) SHALL accept the Versions history props as resolved data and callbacks (rows, labels, colors, loading and error flags, a retry callback) and SHALL forward them to `PublishPanel` unchanged, so the section appears at the bottom of the panel as in the mockups. The catalog lib SHALL NOT import `@epam/ai-dial-chat-hooks`, call an API client or build the rows; the host builds them with the history hook (`CatalogView` in `apps/chat`). The panel and `Catalog` also accept `onPublishOpenChange(isOpen, item)`, called with `true` and the open item when the publish sub-view opens and with `false` when it closes or the panel unmounts, so the host builds the history for that item and loads statuses only while the sub-view is open. When the host passes no history props, the panel SHALL render exactly as it does today. The section SHALL NOT add a version input to the publish panel: publishing still uses the saved version.

#### Scenario: Application publish panel shows the section
- **WHEN** the user opens Publish for an application from its catalog details and the host supplies history rows
- **THEN** a Versions history section is the last section of the publish panel

#### Scenario: Host passes no history props
- **WHEN** the host omits the history props
- **THEN** the publish panel renders as before, without the section

#### Scenario: Publishing still uses the saved version
- **WHEN** the user publishes with the section visible
- **THEN** the saved version is published and no version field is offered

### Requirement: The catalog Details publish panel can be blocked by the host after judging the dependencies

`libs/catalog` SHALL accept an optional `getPublishBlockedReason?: (item: CatalogItem, dependencies: PublishDependency[]) => PublishBlockedReason | undefined` on `CatalogProps` and on `DetailsPanelProps` (beside `getPublishDependencies`), `Catalog` forwarding it to `DetailsPanel`. `useDetailsPublish` SHALL call it only once the dependency list has settled (a failed lookup settles to the empty list), memoized on the item and the list, and `DetailsPublishContent` SHALL pass a returned reason to `PublishPanel` as `blockedReason`. The footer's submit state (`publishDerived`) SHALL be derived with the same `isBlocked`, so the pinned Publish button and the panel agree. `README.md` of `libs/catalog` SHALL describe the callback.

While the list has not settled and the host supplied `getPublishBlockedReason`, the host cannot have judged it, so Publish SHALL stay disabled: `useDetailsPublish` SHALL report the host's check as still running (`isPublishChecking`, which feeds `isTargetChecking` of both the panel and the footer's derived state) and `handleSubmitPublish` SHALL do nothing while the check is pending or a reason is returned, so no other way of submitting gets past it. A host that supplies no `getPublishBlockedReason` SHALL never wait. The library knows nothing about what blocks a publication: the host decides and words both texts.

#### Scenario: Host blocks the settled list
- **GIVEN** `getPublishBlockedReason` returns a reason for the loaded dependencies
- **WHEN** the user opens Publish and the list settles
- **THEN** the panel shows the reason as a warning, the pinned Publish button is disabled and submit calls nothing

#### Scenario: Host allows the settled list
- **GIVEN** `getPublishBlockedReason` returns `undefined` for the loaded dependencies
- **WHEN** the list settles
- **THEN** no reason is shown and Publish is enabled for a selected folder

#### Scenario: List still loading
- **GIVEN** `getPublishBlockedReason` is supplied and the dependency lookup has not resolved
- **WHEN** the user selects a folder and presses Publish
- **THEN** Publish is disabled, no publish request is sent, and once the list settles the enabled state follows the host's answer

#### Scenario: Lookup fails
- **GIVEN** the dependency lookup rejects
- **WHEN** it settles
- **THEN** the host judges the empty list, and publishing is allowed unless the host blocks it

#### Scenario: Host supplies no check
- **WHEN** `getPublishBlockedReason` is omitted while the dependency lookup is pending
- **THEN** Publish is not held back by the lookup, as before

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
