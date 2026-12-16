# resource-save-panel Specification

## Purpose
The Save panel lets a user save an edited resource in place or as a new version and choose its destination, a Personal folder, an Organization folder (a publication request) or an org-unit folder the user may write to (a direct write), with one flow for every in-scope editor.

## Requirements

### Requirement: Save opens the Save panel in every in-scope editor

The primary Save (or Create) action of these editors SHALL open the Save panel instead of persisting immediately:

- the Quick App editor, schema-form app editor and custom app editor (`apps/chat/src/pages/ApplicationEditor/ApplicationFormEditor.tsx`);
- the toolset editor (`apps/chat/src/pages/ApplicationEditor/toolset/ToolsetApplicationEditor.tsx`);
- the prompt editor (`apps/chat/src/pages/PromptEditor/PromptEditor.tsx`);
- the skill editor (`apps/chat/src/pages/SkillEditor/SkillEditor.tsx`).

The editor's existing validation, including the creation-permission check in create mode, SHALL run first. When it fails, the panel SHALL NOT open and the existing inline errors SHALL show.

The panel opens when creating a resource (except a new Quick App, below), and when editing one the user owns (`isMy` on the loaded deployment, toolset or prompt, an application or toolset created in this session, or a skill in the user's own bucket). For a resource shared with the user, and for an entity published into an org unit that the user may write to (see `org-unit-published-entity-editing`), Save keeps saving in place, because moving and forking act on the caller's own bucket.

In create mode the editor passes a `ResourceCreateSaveAdapter` (`createIn(folderPath)`, `libs/chat-hooks/src/catalog/resource-save-adapter.ts`) and the panel offers no Version section; the version comes from the form. A new Quick App SHALL NOT open the panel on Create: that create only starts the application before its embedded editor is set up, so it is created in the Personal root and the page switches to edit mode in place, showing the embedded editor directly. Its later Saves open the panel with both roots, where it can be moved or published.

State ownership: each editor owns `isOpen` and the adapter it built when the panel opened; `useResourceSavePanel` (`libs/chat-hooks/src/catalog/useResourceSavePanel/useResourceSavePanel.ts`) owns the committed destination, the version mode, the new-version value, the version error and the submitting state.

#### Scenario: Save opens the panel without persisting
- **WHEN** a user edits an existing Quick App, toolset, custom app, schema-form app, prompt or skill they own and clicks Save with a valid form
- **THEN** the Save panel opens, and no save, update, move or publish request has been sent

#### Scenario: Create opens the panel
- **WHEN** a user fills a new prompt and clicks Create
- **THEN** the Save panel opens with no Version section, and no create request is sent until the panel's Save is confirmed

#### Scenario: New Quick App opens its editor without the panel
- **WHEN** a user clicks Create on a new Quick App with a valid form
- **THEN** the Save panel does not open, the application is created in the Personal root, and the page switches to edit mode with the embedded editor for the created application

#### Scenario: Invalid form keeps the panel closed
- **WHEN** the user clicks Save while a required metadata field is invalid
- **THEN** the panel does not open and the field shows its inline error, as today

#### Scenario: Cancel persists nothing
- **WHEN** the panel is open and the user presses Cancel, the close button or Escape
- **THEN** the panel closes, focus returns to the Save button, nothing is persisted, and the unsaved edits remain in the editor

#### Scenario: Shared resource saves in place
- **WHEN** the user edits a toolset shared with them (`isMy: false`) and clicks Save
- **THEN** the toolset is updated in place and no Save panel opens

#### Scenario: Unit entity saves in place
- **WHEN** the user edits a prompt published into an org unit where they hold `write` on prompts and clicks Save
- **THEN** the prompt is updated in place at its own URL and no Save panel opens

### Requirement: Save panel main view

The panel SHALL be `StandaloneSaveToFolderPanel` from `@epam/ai-dial-publish-panel`, an end-edge `SideDrawer` that behaves as a modal dialog. Its title is an `h1` reading "Save {resource type}". The main view SHALL render, in order:

1. the entity summary (`ResourceSummary`): icon, type badge, name, and current version for versioned resources;
2. a **Save to folder** section showing the committed destination as the kit `FolderName` — the file manager's folder icon, then the root label and folder segments joined with " / " in a secondary text color, truncated with the full path in a tooltip — followed by a small ghost **Change** action;
3. for versioned resources only (applications, toolsets), a **Version** section rendered as the kit `RadioGroup` with a visible legend:
   - "Keep version {current}", selected by default;
   - "Save as new version", which reveals a required Version input that starts empty;
4. for an application, while the committed destination is under the Organization root, a **Dependencies** section (below);
5. for versioned resources only, a **Versions history** section (`resource-version-history`), the last section of the body;
6. a footer with Cancel and Save.

Prompts and skills SHALL render no Version section and no Versions history section.

The **Dependencies** section is informational and SHALL NOT change `isSubmitDisabled` or any submit behavior. For a schema-form application it lists the private dependencies of the current form values, worded as dependencies that are saved or published together with the application (the `Published` appearance and the `publish.dependenciesPublished*` keys of the application's Publish panel). For an application with an embedded editor (for example a Quick App) it shows one neutral sentence and no list, because the current values exist only inside the editor: `resourceSavePanel.dependenciesEmbeddedNote`, "The prompts, skills, toolsets and applications this application uses will be saved to the folder together with it." For every other resource, and for a Personal destination, it renders nothing.

While the committed destination is a unit folder the user may write to, and the application has an uploaded icon, and the user lacks `write` on `files` in that unit, the panel SHALL also show a non-blocking notice under the destination: `resourceSavePanel.iconNotCopiedNotice`, "The application's icon will not be copied to this folder: you have no write access to files in it." Save stays enabled.

The initial destination SHALL be the Personal root with the resource's current folder (`parseResourceFolderPath(id)` from `@epam/ai-dial-chat-hooks`).

i18n keys:

- `ResourceSavePanelI18nKeys.Title` (with `{type}`), `SaveToFolderHeading`, `ChangeFolder`, `KeepVersion` (with `{version}`), `SaveAsNewVersion`, `NewVersionLabel`, `NewVersionPlaceholder`, `PersonalRoot`, plus the keys of the Versions history section;
- `ResourceSavePanelI18nKeys.DependenciesEmbeddedNote` (`resourceSavePanel.dependenciesEmbeddedNote`) and `ResourceSavePanelI18nKeys.IconNotCopiedNotice` (`resourceSavePanel.iconNotCopiedNotice`);
- `EditorI18nKeys.VersionLabel` for the Version heading;
- `ButtonsI18nKeys.Save`, `ButtonsI18nKeys.Cancel`.

RTL: logical properties only. Accessibility: the note and the notice are plain text in the panel's reading order; none is a live region, because both are present when the destination is chosen, not announced after it.

#### Scenario: Default state for a versioned resource

- **WHEN** the panel opens for Quick App `Design Review Agent` at version `1.0.0` in the Personal root
- **THEN** the summary shows the name with `1.0.0`, Save to folder reads "Personal", "Keep version 1.0.0" is selected, a Versions history section is the last section of the body, and no Dependencies section is rendered

#### Scenario: Default state for a prompt in a folder

- **WHEN** the panel opens for a prompt whose id is `prompts/{bucket}/Work/AI/Summarize`
- **THEN** Save to folder reads "Personal / Work / AI" and no Version section is rendered

#### Scenario: No history or dependencies

- **WHEN** the panel is open for a prompt or a skill with a Personal destination
- **THEN** no Versions history section and no Dependencies section is rendered

#### Scenario: Schema-form application to an Organization folder

- **WHEN** the destination is under the Organization root and the form values refer to a private skill
- **THEN** the Dependencies section lists that skill with the "published together" wording

#### Scenario: Quick App to an Organization folder

- **WHEN** the destination is under the Organization root and the application is a Quick App
- **THEN** the Dependencies section shows the neutral sentence and no list

#### Scenario: Icon cannot be copied

- **GIVEN** an application with an uploaded icon and a user without `write` on `files` in the unit
- **WHEN** the committed destination is a folder in that unit
- **THEN** the icon notice is shown and Save is enabled

### Requirement: New version input validation

When "Save as new version" is selected, Save SHALL stay disabled until the input holds a version that matches the shared version rule (`resource-version-pattern`) and differs from the current version. The error text SHALL be wired through the kit `Input` `error` prop (`aria-invalid` and `aria-describedby`). It shows after blur or a submit attempt.

When the backend answers 409 (the version already exists in the target folder), the input SHALL show `ResourceSavePanelI18nKeys.VersionExists`, and the panel SHALL stay open with nothing else persisted.

i18n keys: `ResourceSavePanelI18nKeys.VersionInvalid`, `VersionUnchanged`, `VersionExists`.

#### Scenario: Text version passes the format check
- **WHEN** the user selects "Save as new version" and types `beta-2`
- **THEN** no format error is shown and Save is enabled

#### Scenario: Invalid version is rejected
- **WHEN** the user types a version containing a space, ending with a dot, containing `__`, starting with `_`, or longer than 64 characters
- **THEN** the input shows "VersionInvalid" after blur and Save is disabled

#### Scenario: Unchanged version is rejected
- **WHEN** the user selects "Save as new version" and types the current version `1.0.0`
- **THEN** the input shows "VersionUnchanged" after blur and Save is disabled

#### Scenario: Existing version is rejected by the backend
- **WHEN** the user saves as new version `1.1.0` and the backend answers 409
- **THEN** the input shows "VersionExists", the panel stays open, and the old version is unchanged

### Requirement: Change folder view

**Change** SHALL replace the panel body with the Change folder view. It renders:

- a header with a back button (mirrored arrow in RTL, `aria-label` from `ButtonsI18nKeys.Back`) and the title `ResourceSavePanelI18nKeys.ChangeFolderTitle`;
- the kit `Search` (`ResourceSavePanelI18nKeys.SearchFolders`), with matches rendered through `Highlight`;
- the file manager's `FolderDestinationTree` in multi-root mode with two roots, in this order:
  1. `SaveDestinationRoot.Personal` (`libs/chat-hooks/src/catalog/resource-save.ts`), labelled `ResourceSavePanelI18nKeys.PersonalRoot`. It holds the user's personal folders: the folders of that resource type merged with the user's File Manager folders (`files/{bucket}/`, the folders the File Manager My files tab lists), loaded lazily through `useResourceFolders` (`@epam/ai-dial-chat-hooks`). `ResourceSavePanelContainer` (`apps/chat/src/components/ResourceSavePanelContainer/ResourceSavePanelContainer.tsx`) builds the listing it passes to `useResourceSavePanel` with `createMergedFolderLister([listPersonalFolders, listFileFolders])` (`libs/chat-hooks/src/catalog/resource-save-adapters.ts`) while `OverlayFeature.FileManager` is on (`useUiFeature`), and with `listPersonalFolders` alone while it is off, so a deployment without File Manager lists no folders from it, where `listPersonalFolders` is the operation the editor passes and `listFileFolders` is the app wrapper of `GET /api/v1/files/folders` (`apps/chat/src/server-api/files.api.ts`, `file-list`);
  2. `SaveDestinationRoot.Organization`, labelled with the existing publish root label. It holds the public bucket folders from `apps/chat/src/hooks/publish/usePublishFolders.ts`. It renders only when the user could publish this item (own item and a publishable type).
- a footer with Cancel and Select (`ButtonsI18nKeys.Select`).

`createMergedFolderLister(listers)` SHALL return a lister that, for one plain folder path, calls every given lister with that path in parallel and resolves one `ResourceFoldersResponseDto` with:

- each `path` listed once; when two listers return the same `path`, the first lister's `name` wins;
- folders sorted by `name` with `localeCompare` using numeric collation and base sensitivity.

It SHALL reject when any lister rejects, so the failure surfaces as a listing failure of that level and Retry fetches every source again. The helper is pure: it takes already-bound listing functions and knows no endpoint, client, bucket or app context. The container SHALL get the merged lister from `useResourceSavePersonalFolders` (`apps/chat/src/hooks/resource-save/useResourceSavePersonalFolders.ts`), which owns the `listFileFolders` call and builds the lister in a `useMemo` keyed on the File Manager UI feature and `listPersonalFolders`, so `useResourceFolders` receives a stable listing function. Every editor's `listPersonalFolders` SHALL stay referentially stable across renders (a module constant or a `useMemo`).

A folder listed only from File Manager is a destination like any other Personal folder: the save sequencing is unchanged, so a save into it writes the resource at `{type}/{bucket}/{folder…}/…`. DIAL Core creates that folder on first write, and nothing is written under `files/{bucket}/`.

Every folder and both roots SHALL be selectable, except a row the org-unit rights disable (`org-units-folder-permissions`): while `features.orgUnitsEnabled` is on and the rights are loaded, an Organization folder inside an org unit whose owner grants no `write` on the resource type's namespace SHALL render disabled with the typed "You have no access to save your {type} to this folder." reason, and cannot be selected. A Personal folder, the Organization root and a folder outside every unit are never disabled. Inline folder creation (the trailing button and the per-row "Add child" / "Add sibling" items) SHALL work under both roots, with the same validation and local-only semantics as the Publish flow. Select commits the pending destination and returns to the main view. Back and Cancel discard it and return.

Empty and loading states:

- A Personal level whose listing is in flight SHALL show the tree's loading row (`loadingPaths` from `useResourceFolders`) until every merged source for that level has settled. The level SHALL NOT show a partial list from one source or an empty level before then.
- A listing failure from any source shows `ResourceSavePanelI18nKeys.FoldersLoadFailed` above the tree, through an assertive `LiveRegion`, with a Retry button.
- A search that matches nothing shows the tree's existing no-results state.

No new user-visible string, i18n key, icon or layout is introduced, so RTL and keyboard behavior are unchanged. The merge follows the File Manager UI feature (`OverlayFeature.FileManager`), the same one that hides the File Manager route; no feature flag or role gates it.

#### Scenario: User picks a Personal subfolder
- **WHEN** the user opens Change, expands Personal, selects `Design/Audit Agents` and presses Select
- **THEN** the main view shows "Personal / Design / Audit Agents" as the destination

#### Scenario: File Manager folders appear under Personal
- **GIVEN** the user has File Manager folders `Reports` and `Design`, and application folders `Design` and `Agents`
- **WHEN** they open Change for a Quick App and Personal's first level loads
- **THEN** Personal lists `Agents`, `Design` and `Reports`, each once, in that order

#### Scenario: File Manager feature off
- **GIVEN** `OverlayFeature.FileManager` is off
- **WHEN** the user opens Change and Personal's first level loads
- **THEN** Personal lists only the resource type's own folders and `GET /api/v1/files/folders` is not called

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

### Requirement: Save sequencing by destination and version

On the panel's Save, `runResourceSave` (`libs/chat-hooks/src/catalog/resource-save.ts`) SHALL run these steps through the resource's `ResourceSaveAdapter` (`libs/chat-hooks/src/catalog/resource-save.ts`):

| Destination | Version | Steps |
| --- | --- | --- |
| Personal, same folder | Keep | `saveInPlace` |
| Personal, other folder | Keep | `saveInPlace`, then `move(savedId, folder)` |
| Personal, any folder | New | `saveAsNewVersion(version, folder)` |
| Organization folder | Keep | `saveInPlace`, then `publishCatalogEntity(type, savedId, { folderPath, version: current })` |
| Organization folder | New | `saveAsNewVersion(version, currentPersonalFolder)`, then `publishCatalogEntity(type, newId, { folderPath, version })` |
| Personal folder (create) | — | `createIn(folder)` |
| Organization folder (create) | — | `createIn([])` (the Personal root), then `publishCatalogEntity(type, newId, { folderPath, version: form version })` |
| Org-unit folder the user may write to, Keep | Keep | `saveInPlace`, then the adapter's direct write into the unit folder; no `publishCatalogEntity` |
| Org-unit folder the user may write to, New | New | `saveAsNewVersion(version, currentPersonalFolder)`, then the direct write of the new id into the unit folder; no `publishCatalogEntity` |
| Org-unit folder the user may write to (create) | — | `createIn([])`, then the direct write into the unit folder; no `publishCatalogEntity` |

An Organization destination takes a direct-write row only when it lies inside an org unit whose owner grants `write` on the resource type's namespace and the rights are loaded (`org-units-folder-permissions`), and, for an application that refers to a folder of files, only when the user is a DIAL admin; every other Organization destination keeps the publish rows. A failure of the direct write after the first step SHALL be reported like a failed publish (`ResourceSavePanelI18nKeys.SavedButPublishFailed` is replaced there by a dedicated key naming the unit folder), except the server's `folderReferenceNeedsRequest` refusal, after which the save SHALL continue with the publish step of the same row family (a publication request for the saved id) and report it as a publication request, not as a failure.
Access rules depend on the host's `areAccessRulesEnabled` option of `useResourceSavePanel` (default `false`). The chat app passes `usePublishAccessRulesEnabled()` (see `client-config-endpoint`), which is `true` only while the client config is `Ready` and `features.orgUnitsEnabled` is off for the user. The hook reads no flag itself.

- **Rules disabled** (org units enabled, or config not ready): the Save panel SHALL NOT render an access-rules editor for any destination and SHALL NOT load folder rules. The publish request SHALL carry no `rules`, so DIAL Core keeps the folder's existing rules.
- **Rules enabled**: `useResourceSavePanel` SHALL mark the Organization root `hasAccessRules: true`, pass `accessRules` to `StandaloneSaveToFolderPanel`, and load the rules of the Organization folder the user is browsing in the Change folder view (through `onPendingDestinationChange`) with `createPublishApi(client).getPublishRules` (`libs/chat-hooks/src/catalog/create-publish-api.ts`), pre-filling the editor under the tree. The rules of the committed Organization destination SHALL be sent as `PublishCatalogEntityDto.rules` by `runResourceSave`. While the committed destination is an Organization folder whose rules are still loading or failed to load, Save SHALL be disabled and `submit` SHALL do nothing, so a publish never sends empty rules over the folder's existing ones. A direct-write row never occurs in this mode (it needs org units).

In both modes the publish request SHALL carry no `author` and no `publishCredentials`. After a successful publish the orchestrator SHALL call `rememberPublishFolder(folderPath)`.

Notifications, shown on success through `useOperationNotification` / `useNotification` helpers:

- `EntityOperation.Created` for a create, `EntityOperation.Edited` for a keep-version save;
- `ResourceSavePanelI18nKeys.NewVersionSaved` for a new version;
- the existing `EntityOperation.PublishRequested` copy of `useOperationNotification` when a publish followed;
- a "saved to {folder}" copy (no "publish requested" text) when a direct write into an org-unit folder followed.

After any outcome in which the save succeeded, the editor SHALL refetch its list, allow the next navigation, and navigate to `ROUTES.Catalog` (a created skill to its catalog item; a created Quick App stays in the editor, now in edit mode). When a later step fails (move or publish), the editor SHALL show `ResourceSavePanelI18nKeys.SavedButMoveFailed` or `SavedButPublishFailed` with the backend message and trace id, and still navigate. When the first step fails, the panel SHALL stay open with its submitting state cleared and an error announced through an assertive `LiveRegion`.

While a save runs, every panel control SHALL be disabled, and the Save button SHALL show the kit loading state labelled `ButtonsI18nKeys.Saving`.

#### Scenario: Keep version, same folder equals today's Save
- **WHEN** the user keeps the version and the destination is the resource's current Personal folder
- **THEN** exactly the request today's Save sends is made, no move or publish request is sent, and the editor returns to the Catalog

#### Scenario: Keep version, different Personal folder
- **WHEN** the user keeps the version and selects Personal `Design`
- **THEN** the resource is saved in place, then moved into `Design`, and the Catalog lists it under its new id

#### Scenario: Move fails after a successful save
- **WHEN** the save succeeds and the move answers 409
- **THEN** the "SavedButMoveFailed" notification shows and the editor returns to the Catalog

#### Scenario: Move to the Personal root fails
- **WHEN** the save succeeds and the move into the Personal root fails
- **THEN** the "SavedButMoveFailed" notification names the folder "Personal" (`CatalogI18nKeys.FolderPersonal`), not "Organization"

#### Scenario: Organization destination shows no rules editor while rules are disabled
- **GIVEN** `areAccessRulesEnabled` is `false`
- **WHEN** the committed destination is Organization `EPAM`
- **THEN** no access-rules section renders in the Change folder view, no folder-rules request is made, and Save is enabled once the destination and version are valid

#### Scenario: Organization destination shows the folder's rules while rules are enabled
- **GIVEN** `areAccessRulesEnabled` is `true` and folder `EPAM` has the rule `{ source: 'role', function: 'CONTAIN', targets: ['engineering'] }`
- **WHEN** the user browses `EPAM` in the Change folder view
- **THEN** the rules section renders under the tree with that rule as a chip

#### Scenario: Organization rules not loaded
- **GIVEN** `areAccessRulesEnabled` is `true`
- **WHEN** the committed destination is Organization `EPAM` and its rules are still loading or failed to load
- **THEN** Save is disabled and no save or publish request is sent

#### Scenario: Personal destination never shows rules
- **GIVEN** `areAccessRulesEnabled` is `true`
- **WHEN** the user browses a Personal folder
- **THEN** no rules section renders and no folder-rules request is made

#### Scenario: New version keeps the old version unchanged
- **WHEN** the user saves toolset `search@1.0.0`, with unsaved edits, as new version `1.1.0` in Personal
- **THEN** `toolsets/{bucket}/search__1.1.0` holds the edits and `toolsets/{bucket}/search__1.0.0` is unchanged

#### Scenario: Organization destination saves then publishes
- **WHEN** the user keeps the version and selects Organization `EPAM/Delivery`
- **THEN** the resource is saved in place, then a publication request is created with `folderPath: "EPAM/Delivery"` and no author, carrying the folder's (possibly edited) rules while `areAccessRulesEnabled` is `true` and no `rules` otherwise, and the `EntityOperation.PublishRequested` notification shows

#### Scenario: Direct write into a unit
- **WHEN** the user holds `write` on `applications` in unit `Delivery`, keeps the version and selects `Delivery/Teams`
- **THEN** the application is saved, written into `Delivery/Teams`, no publication request is created, and the "saved to" notification shows

#### Scenario: Folder reference refused by the server, request follows
- **GIVEN** a user who is not a DIAL admin with `write` on `applications` in unit `Delivery`, and a DIAL Loop application whose dependencies the panel cannot list
- **WHEN** they keep the version, select `Delivery/Teams`, and the direct write is answered with `folderReferenceNeedsRequest`
- **THEN** the application stays saved, a publication request is created for `Delivery/Teams`, and the `EntityOperation.PublishRequested` notification shows with no error

#### Scenario: Publish fails after a successful save
- **WHEN** the save succeeds and the publish request fails
- **THEN** the "SavedButPublishFailed" notification shows with the backend message and the editor returns to the Catalog

#### Scenario: First step fails
- **WHEN** the in-place save fails
- **THEN** the panel stays open, its controls are enabled again, and the failure is announced assertively

### Requirement: Quick App new version uses fork, save, commit

For a Quick App (embedded-editor writer), `saveAsNewVersion` SHALL run:

1. `forkApplicationVersion` (`POST /api/v1/applications/:applicationName/versions`), which returns the snapshot id;
2. the existing `TriggerSave` to the current app id;
3. `commitApplicationVersion` (`POST /api/v1/applications/:applicationName/versions/commit`) with that snapshot id.

When step 2 fails or times out, the adapter SHALL delete the snapshot through the existing `deleteApplication` and rethrow. When step 3 fails, the adapter SHALL throw an error whose message is `ResourceSavePanelI18nKeys.CommitFailed`, naming both versions.

The commit SHALL write the edits into the snapshot first and restore the source second, both with `If-Match`. When restoring the source fails, it SHALL write the snapshot's pre-edit body back before answering the error, so a failed commit leaves the edits in the current version, as `CommitFailed` says. A failure SHALL never leave the edits in neither version. The fork SHALL derive the base name from the text before the last `__`, so a name that itself contains `__` keeps it.

Host-written kinds (schema-form, custom app, toolset) SHALL implement `saveAsNewVersion` as one create-only write of the edited values with `{ version, folderPath, createOnly: true }`, and SHALL NOT call fork or commit.

#### Scenario: Quick App new version holds the edits
- **WHEN** the user saves Quick App `agent@1.0.0`, with unsaved embedded-editor edits, as `1.1.0`
- **THEN** after commit, `agent__1.1.0` holds the edits and `agent__1.0.0` holds its pre-edit content

#### Scenario: Restoring the source fails during commit
- **WHEN** the commit writes the edits into `agent__1.1.0` and then restoring `agent__1.0.0` fails
- **THEN** `agent__1.1.0` gets its pre-edit body back, `agent__1.0.0` still holds the edits, and the panel shows `CommitFailed`

#### Scenario: Name containing the separator
- **WHEN** the user saves Quick App `my__app@1.0.0` (`my__app__1.0.0`) as `1.1.0`
- **THEN** the snapshot is `my__app__1.1.0`

#### Scenario: Embedded save fails after fork
- **WHEN** the fork succeeds and the embedded editor reports `SaveError`
- **THEN** the snapshot is deleted, no new version remains, and the panel shows the error

### Requirement: Resource save panel accessibility and responsiveness

The panel SHALL take focus on open, trap Tab, close on Escape, and return focus to the editor's Save button on close (the `SideDrawer` contract). Switching views SHALL move focus to the new view's heading. Every Tabler icon SHALL pass `stroke={DIAL_KIT_ICON_STROKE}` and be `aria-hidden` inside labelled controls. On phone width the panel SHALL take the full width. On tablet and desktop it uses the `SideDrawer` default width, and the main view's sections scroll above a pinned footer.

Memoisation: the container SHALL pass the labels object through `useMemo` and every callback through `useCallback`. The lib components are `memo`-wrapped.

#### Scenario: View switch moves focus
- **WHEN** the user activates Change
- **THEN** focus moves to the "Change folder" heading, and Back returns focus to the Change button

#### Scenario: Phone layout
- **WHEN** the viewport is under 768px wide
- **THEN** the panel spans the full width with the footer pinned to the bottom

### Requirement: Skill editor saves through the Save panel

`useSkillEditorSubmit` (`libs/chat-hooks/src/skill/useSkillEditorSubmit.ts`) SHALL accept an optional `onSaveRequest(adapter, values)`. When the page passes it, a submit that passes the hook's validation SHALL NOT write anything itself: it SHALL build a `ResourceSaveAdapter`, hand it to `onSaveRequest`, and show no success notification and not navigate.

- Create: `createIn(folderPath)` calls `client.createSkill(bucket, [...folderPath, normalizedName].join('/'), …)`, refetches the skills, and resolves `skills/{bucket}/{path}`.
- Edit: `saveInPlace()` calls `client.updateSkill(…, etag)` and advances the stored ETag; `move(id, folderPath)` calls `client.moveSkill(path, folderPath)` (`POST /api/v1/skills/move`). A skill has no version, so the panel offers no Version section.
- Every write failure rejects with a `ResourceSaveError` carrying the message the inline flow showed: 409 → name conflict; 412 on edit → the stale-edit message, while the page's conflict state with Reload latest still appears; 413; 503; 400 → the backend message or the path-invalid fallback; otherwise the generic save error.

The Personal tree lists the skill's grouping folders through `createSkillFolderLister(skillsApi, bucket)` (`libs/chat-hooks/src/catalog/resource-save-adapters.ts`).

#### Scenario: A new skill is created in the chosen folder
- **WHEN** the user creates skill "Good morning" and picks Personal `team-a` in the panel
- **THEN** `createSkill(bucket, 'team-a/good-morning', …)` is sent and the page navigates to the catalog item `skills/{bucket}/team-a/good-morning`

#### Scenario: A name conflict shows in the panel
- **WHEN** `createSkill` rejects with 409 during the panel's Save
- **THEN** the panel shows the name-conflict message, stays open, and the form keeps its values

#### Scenario: A skill shared with the user saves in place
- **WHEN** the user saves a writable skill in another user's bucket
- **THEN** `updateSkill` is sent directly and no Save panel opens

### Requirement: A taken name in a direct-write folder is reported before Save

While the committed destination of the Save panel is a folder that takes a direct write into an org unit, the panel SHALL ask the backend, through the existing target check of `catalog-publish-api`, whether a resource already exists at `public/{folder}/{name}` for the name this save would write, and when one does SHALL disable Save and show the reason `resourceSavePanel.targetTaken` ("“{{name}}” already exists in {{folder}}. Choose another folder or save as a new version.") for "Keep version", or `resourceSavePanel.targetTakenVersion` ("Version {{version}} of “{{name}}” already exists in {{folder}}. Choose another folder or version.") for "Save as new version". The name asked is the resource's own: for "Keep version" the stored name (the check is asked without a version), for "Save as new version" the name carrying the typed version, asked only once the typed version matches the version pattern and differs from the current one and 400 ms after the last keystroke. The check SHALL run once per change of the committed destination and once per settled change of a valid new version; an answer that arrives after the destination or version changed SHALL be discarded. It SHALL NOT run for a Personal destination, a folder created in this session, or a destination that sends a publication request. A failed check SHALL leave Save enabled: the refusal after the save remains the safety net and is reported as before. The check reads the target with the caller's own rights, so a copy the caller cannot read is reported as free. The reason SHALL be exposed through the same disabled-destination reason the panel already shows (RTL: logical properties only; accessibility: the reason is linked to the destination with `aria-describedby`).

#### Scenario: Name already taken

- **GIVEN** a unit folder that already holds the application under its stored name
- **WHEN** the user chooses that folder with "Keep version"
- **THEN** Save is disabled and the reason names the application and the folder

#### Scenario: Free folder

- **WHEN** the user chooses a unit folder that holds no such name
- **THEN** Save stays enabled

#### Scenario: New version already taken

- **GIVEN** the folder holds `{name}__2.0.0`
- **WHEN** the user chooses "Save as new version" and types `2.0.0`
- **THEN** Save is disabled with the reason; typing `2.1.0` re-enables it

#### Scenario: Invalid version is not asked

- **WHEN** the typed version does not match the version pattern
- **THEN** no check is sent

#### Scenario: Check fails

- **WHEN** the target check request rejects
- **THEN** Save stays enabled and a taken name is still reported after the save

#### Scenario: Stale answer

- **WHEN** an answer arrives after the user chose another folder
- **THEN** it is ignored

#### Scenario: No check outside a direct-write folder

- **WHEN** the destination is under Personal or sends a publication request
- **THEN** no check is sent

### Requirement: The Save panel announces a folder reference that sends the save to a request

The panel knows a folder reference when it lists the dependencies (a schema-form application): a listed `File` dependency that is a folder. For such an application and a user who is not a DIAL admin, an Organization destination inside an org unit SHALL take the publish rows of "Save sequencing by destination and version" and the folder SHALL stay selectable. For an application with an embedded editor, such as DIAL Loop opened in its editor, the panel cannot list the dependencies; the direct write is then tried as before and the sequencing requirement's `folderReferenceNeedsRequest` rule applies.

While the direct-write rows are not taken for this reason, the panel SHALL show one information note in the destination note slot saying that the application refers to a folder of files and a publication request is sent instead of a direct save (`resourceSavePanel.directUnavailableFolder`). The note SHALL NOT change which folders are enabled, and a DIAL admin and every application without a folder reference SHALL see no such note.

#### Scenario: Schema-form application with a folder reference
- **GIVEN** a user who is not a DIAL admin with `write` on applications in the unit, and a form whose dependencies include a folder
- **WHEN** they choose a folder of the unit
- **THEN** the note is shown before saving, and saving creates a publication request for that folder

#### Scenario: DIAL admin
- **WHEN** a DIAL admin saves the same application into a unit folder
- **THEN** no note is shown, the direct write is used and no publication request is created

#### Scenario: Application without a folder reference
- **WHEN** a user who is not a DIAL admin saves an application that refers to no folder into a unit folder they may write to
- **THEN** no note is shown and the direct write is used
