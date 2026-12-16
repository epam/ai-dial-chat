## MODIFIED Requirements

### Requirement: Change folder view

**Change** SHALL replace the panel body with the Change folder view. It renders:

- a header with a back button (mirrored arrow in RTL, `aria-label` from `ButtonsI18nKeys.Back`) and the title `ResourceSavePanelI18nKeys.ChangeFolderTitle`;
- the kit `Search` (`ResourceSavePanelI18nKeys.SearchFolders`), with matches rendered through `Highlight`;
- the file manager's `FolderDestinationTree` in multi-root mode with two roots, in this order:
  1. `SaveDestinationRoot.Personal` (`libs/chat-hooks/src/catalog/resource-save.ts`), labelled `ResourceSavePanelI18nKeys.PersonalRoot`. It holds the user's personal folders: the folders of that resource type merged with the user's File Manager folders (`files/{bucket}/`, the folders the File Manager My files tab lists), loaded lazily through `useResourceFolders` (`@epam/ai-dial-chat-hooks`). `ResourceSavePanelContainer` (`apps/chat/src/components/ResourceSavePanelContainer/ResourceSavePanelContainer.tsx`) builds the listing it passes to `useResourceSavePanel` with `createMergedFolderLister([listPersonalFolders, listFileFolders])` (`libs/chat-hooks/src/catalog/resource-save-adapters.ts`), where `listPersonalFolders` is the operation the editor passes and `listFileFolders` is the app wrapper of `GET /api/v1/files/folders` (`apps/chat/src/server-api/files.api.ts`, `file-list`);
  2. `SaveDestinationRoot.Organization`, labelled with the existing publish root label. It holds the public bucket folders from `apps/chat/src/hooks/publish/usePublishFolders.ts`. It renders only when the user could publish this item (own item and a publishable type).
- a footer with Cancel and Select (`ButtonsI18nKeys.Select`).

`createMergedFolderLister(listers)` SHALL return a lister that, for one plain folder path, calls every given lister with that path in parallel and resolves one `ResourceFoldersResponseDto` with:

- each `path` listed once; when two listers return the same `path`, the first lister's `name` wins;
- folders sorted by `name` with `localeCompare` using numeric collation and base sensitivity.

It SHALL reject when any lister rejects, so the failure surfaces as a listing failure of that level and Retry fetches every source again. The helper is pure: it takes already-bound listing functions and knows no endpoint, client, bucket or app context. The container SHALL build the merged lister in a `useMemo` keyed on `listPersonalFolders`, so `useResourceFolders` receives a stable listing function. Every editor's `listPersonalFolders` SHALL stay referentially stable across renders (a module constant or a `useMemo`).

A folder listed only from File Manager is a destination like any other Personal folder: the save sequencing is unchanged, so a save into it writes the resource at `{type}/{bucket}/{folder…}/…`. DIAL Core creates that folder on first write, and nothing is written under `files/{bucket}/`.

Every folder and both roots SHALL be selectable, except a row the org-unit rights disable (`org-units-folder-permissions`): while `features.orgUnitsEnabled` is on and the rights are loaded, an Organization folder inside an org unit whose owner grants no `write` on the resource type's namespace SHALL render disabled with the typed "You have no access to save your {type} to this folder." reason, and cannot be selected. A Personal folder, the Organization root and a folder outside every unit are never disabled. Inline folder creation (the trailing button and the per-row "Add child" / "Add sibling" items) SHALL work under both roots, with the same validation and local-only semantics as the Publish flow. Select commits the pending destination and returns to the main view. Back and Cancel discard it and return.

Empty and loading states:

- A Personal level whose listing is in flight SHALL show the tree's loading row (`loadingPaths` from `useResourceFolders`) until every merged source for that level has settled. The level SHALL NOT show a partial list from one source or an empty level before then.
- A listing failure from any source shows `ResourceSavePanelI18nKeys.FoldersLoadFailed` above the tree, through an assertive `LiveRegion`, with a Retry button.
- A search that matches nothing shows the tree's existing no-results state.

No new user-visible string, i18n key, icon or layout is introduced, so RTL and keyboard behavior are unchanged. The feature is not gated by a feature flag or role.

#### Scenario: User picks a Personal subfolder
- **WHEN** the user opens Change, expands Personal, selects `Design/Audit Agents` and presses Select
- **THEN** the main view shows "Personal / Design / Audit Agents" as the destination

#### Scenario: File Manager folders appear under Personal
- **GIVEN** the user has File Manager folders `Reports` and `Design`, and application folders `Design` and `Agents`
- **WHEN** they open Change for a Quick App and Personal's first level loads
- **THEN** Personal lists `Agents`, `Design` and `Reports`, each once, in that order

#### Scenario: Expanding a folder merges both sources at that path
- **GIVEN** File Manager folder `Design` holds `Mockups`, and application folder `Design` holds `Audit Agents`
- **WHEN** the user expands Personal › `Design`
- **THEN** it lists `Audit Agents` and `Mockups`

#### Scenario: Saving into a folder that exists only in File Manager
- **GIVEN** `Reports` exists in File Manager and not among the user's application folders
- **WHEN** the user keeps the version, selects Personal › `Reports`, presses Select and then Save
- **THEN** the application is saved in place and moved into `Reports`, its new id is `applications/{bucket}/Reports/{name}__{version}`, and nothing is written under `files/{bucket}/`

#### Scenario: Reserved file folders are not listed
- **WHEN** the user's files bucket holds `.client_data` and `clientdata` at its root
- **THEN** neither appears under Personal

#### Scenario: Loading waits for both sources
- **WHEN** the application folder listing for the Personal root has resolved and the File Manager listing is still in flight
- **THEN** the Personal root shows the tree's loading row and no folder rows, and the folders of both sources appear together once the second listing resolves

#### Scenario: One source fails
- **WHEN** the File Manager listing for a Personal level rejects and the type's own listing resolves
- **THEN** `FoldersLoadFailed` is announced with Retry, and Retry requests both listings for that level again

#### Scenario: Back discards the pending choice
- **WHEN** the user selects an Organization folder in the Change view and presses Back
- **THEN** the main view still shows the previously committed destination

#### Scenario: All folders are selectable
- **WHEN** the Change view lists folders under both roots and `features.orgUnitsEnabled` is off, or the rights are not loaded
- **THEN** none is rendered disabled and no "no access" tooltip appears

#### Scenario: Unit without write is disabled
- **WHEN** the rights are loaded and Organization unit `Sales` grants no `write` on `applications` for a Quick App save
- **THEN** the `Sales` row is disabled with the tooltip "You have no access to save your QuickApp to this folder." and Select stays unavailable while it is the pending choice

#### Scenario: Organization root hidden when the item cannot be published
- **WHEN** the panel opens for a resource the user does not own
- **THEN** the Change view shows only the Personal root
