# Spec Delta

## ADDED Requirements

### Requirement: A locked in-place mode for an entity already published into an org unit
When the host opens the Save panel for an entity that lies in the public bucket inside an org unit the user may write to (see `org-unit-published-entity-editing`), the panel SHALL run in a locked in-place mode, set by a prop from `apps/chat/src/components/ResourceSavePanelContainer/ResourceSavePanelContainer.tsx`. In this mode: the destination is the entity's own folder, shown with its unit and not changeable; there is no Personal tab and no other folder is offered; the Version field is read-only and "Save as new version" is not offered; the Dependencies section, the icon notice and the folder-reference note render nothing; the save never switches to the publish rows or to a publication request, whatever the user's rights and whatever `folderReferenceNeedsRequest` would say in another mode; and the confirm button runs only the adapter's `saveInPlace`: the host passes the mode to the save orchestration as a field of the save choice, and the orchestration then calls neither the adapter's `saveIntoOrgUnit` nor the publish step, whatever the destination root is. The result is reported as the resource being edited (`EntityOperation.Edited`), not as a save into a folder or a publication request. The mode SHALL skip the "already exists" pre-check (`resourceSavePanel.targetTaken`, `resourceSavePanel.targetTakenVersion`) because the destination equals the entity's own path; the skip is decided by comparing the destination with the entity's own path and never by a feature flag. Every other mode, destination and version keeps the existing requirements of this capability, including the pre-check.

#### Scenario: Locked panel
- **WHEN** an editor saves a published prompt
- **THEN** the panel shows the entity's own folder locked, the version read-only, no Personal tab and no Dependencies section

#### Scenario: Own path does not block Save
- **WHEN** the panel opens locked on the entity's own folder with the name and version unchanged
- **THEN** Save is enabled and no `resourceSavePanel.targetTaken` reason is shown

#### Scenario: Never a publication request
- **WHEN** a user who is not a DIAL admin saves a published application that refers to a folder of files in the locked mode
- **THEN** no publication request is created and no folder-reference note is shown

#### Scenario: Other destinations keep the pre-check
- **WHEN** a regular direct-write destination holds a different entity with the typed name and version
- **THEN** Save is disabled with `resourceSavePanel.targetTaken`

## MODIFIED Requirements

### Requirement: Save opens the Save panel in every in-scope editor

In the locked in-place mode of the requirement "A locked in-place mode for an entity already published into an org unit" this requirement holds as written (validation first, Cancel persists nothing) with one exception: the panel also opens for an entity the user does not own but may write in its org unit, and the "shared resource saves in place" rule does not apply to it.

The primary Save (or Create) action of these editors SHALL open the Save panel instead of persisting immediately:

- the Quick App editor, schema-form app editor and custom app editor (`apps/chat/src/pages/ApplicationEditor/ApplicationFormEditor.tsx`);
- the toolset editor (`apps/chat/src/pages/ApplicationEditor/toolset/ToolsetApplicationEditor.tsx`);
- the prompt editor (`apps/chat/src/pages/PromptEditor/PromptEditor.tsx`);
- the skill editor (`apps/chat/src/pages/SkillEditor/SkillEditor.tsx`).

The editor's existing validation, including the creation-permission check in create mode, SHALL run first. When it fails, the panel SHALL NOT open and the existing inline errors SHALL show.

The panel opens when creating a resource (except a new Quick App, below), and when editing one the user owns (`isMy` on the loaded deployment, toolset or prompt, an application or toolset created in this session, or a skill in the user's own bucket). For a resource shared with the user, Save keeps saving in place, because moving and forking act on the caller's own bucket.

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

### Requirement: Save panel main view

In the locked in-place mode of the requirement "A locked in-place mode for an entity already published into an org unit" the panel keeps its drawer, modal behaviour, `h1`, entity summary and Cancel and Save footer, and renders no Change action, no Version section, no Dependencies section and no Versions history section; the Save to folder section shows the entity's own folder without a Change action.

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

### Requirement: Save sequencing by destination and version

In the locked in-place mode of the requirement "A locked in-place mode for an entity already published into an org unit" only the in-place write applies and no later step runs; after success the list is refreshed and the user is taken where this requirement says, controls are disabled and Save shows its loading state while saving, and a failure keeps the panel open with the assertive announcement, all as written. The success notification reports an edit (`EntityOperation.Edited`), not a save into a folder.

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
The Save panel SHALL NOT render an access-rules editor for any destination and SHALL NOT load folder rules. The publish request SHALL carry no `rules`, no `author` and no `publishCredentials`, so DIAL Core keeps the folder's existing rules. After a successful publish the orchestrator SHALL call `rememberPublishFolder(folderPath)`.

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

#### Scenario: Organization destination shows no rules editor
- **WHEN** the committed destination is Organization `EPAM`
- **THEN** no access-rules section renders in the Change folder view, no folder-rules request is made, and Save is enabled once the destination and version are valid

#### Scenario: New version keeps the old version unchanged
- **WHEN** the user saves toolset `search@1.0.0`, with unsaved edits, as new version `1.1.0` in Personal
- **THEN** `toolsets/{bucket}/search__1.1.0` holds the edits and `toolsets/{bucket}/search__1.0.0` is unchanged

#### Scenario: Organization destination saves then publishes
- **WHEN** the user keeps the version and selects Organization `EPAM/Delivery`
- **THEN** the resource is saved in place, then a publication request is created with `folderPath: "EPAM/Delivery"`, no `rules` and no author, and the `EntityOperation.PublishRequested` notification shows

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

### Requirement: A taken name in a direct-write folder is reported before Save

This requirement does not apply while the Save panel runs in the locked in-place mode of the requirement "A locked in-place mode for an entity already published into an org unit"; in every other mode it holds as written.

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

This requirement does not apply while the Save panel runs in the locked in-place mode of the requirement "A locked in-place mode for an entity already published into an org unit"; in every other mode it holds as written.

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
