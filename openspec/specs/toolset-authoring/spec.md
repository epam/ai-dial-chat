# toolset-authoring Specification

## Purpose
The toolset create/edit screen: a flat, single-page `EditorLayout`-based editor for MCP toolsets (no wizard/step navigation), covering the route and load behavior, the Metadata and Setup sections, the Connect toolset section, and save behavior. The editor surface is owned by the host-agnostic `ToolsetEditor` component from `@epam/ai-dial-toolset-editor` (see the `toolset-editor-library` spec); the `/toolset-editor` app page is a thin adapter that loads the entity, builds labels, and wires the server callbacks.
## Requirements
### Requirement: Toolset editor route and entry modes
The system SHALL provide a `/toolset-editor` route that opens the toolset editor in either create mode (no `id` search param) or edit mode (`id` search param present). In create mode the system SHALL render the form immediately from `getDefaultToolsetForm()` — an empty Name and the Version `DEFAULT_TOOLSET_VERSION` (`1.0.0`, an alias of builder-form's `DEFAULT_DEPLOYMENT_VERSION`), the same create-mode Name/Version defaults every application kind uses — without first listing the user's toolsets. In edit mode the system SHALL load the toolset by id before rendering the form; if the toolset cannot be found the system SHALL redirect away from the editor rather than render an empty form.

#### Scenario: Open editor in create mode
- **WHEN** a user navigates to `/toolset-editor` with no `id` search param
- **THEN** the editor opens as a flat single-page form with all fields visible, the Name field empty, the Version field showing `1.0.0`, and no list-toolsets request issued

#### Scenario: Create is blocked until a name is entered
- **WHEN** the create-mode form is otherwise valid but the Name field is empty
- **THEN** the Create action stays disabled and no create request is sent; typing a name enables it

#### Scenario: Open editor in edit mode
- **WHEN** a user navigates to `/toolset-editor?id=<toolsetName>` for an existing toolset
- **THEN** the system loads that toolset and pre-fills the form fields with its values, resolving a `name`/`description` that DIAL Core returns as a locale map to a single string for the toolset's primary locale, and populates `otherLocales` with any remaining locale keys

#### Scenario: Edit mode for a missing toolset
- **WHEN** a user navigates to `/toolset-editor?id=<unknown>` and the toolset is not found
- **THEN** the system redirects the user out of the editor instead of rendering the form

### Requirement: Metadata section fields
The Metadata section SHALL allow editing the toolset avatar, name, version, description, and topics. The avatar SHALL be picked via the shared `AddAvatar` control (preview box plus "Add avatar" button), which opens the `AvatarPickerModal` file manager restricted to a single image up to a host-configured size, rather than a plain URL text field. The name and description fields SHALL also allow editing translations for additional locales through the shared `DeploymentLocalesField` popup, which is present only while the host supplies a non-empty `availableLocaleOptions` (see `builder-form`). These fields SHALL be rendered by the toolset-editor lib's `ToolsetEditor` through the shared `MetadataForm` component from `@epam/ai-dial-builder-form` (itself composed over `DeploymentCreationForm`), with the avatar picker the host supplies as `avatarPicker`. The Metadata section SHALL NOT contain any connection or authentication fields.

The Version field SHALL be validated against the shared `builder-form` library's default `VERSION_PATTERN` (via `validateDeploymentCreationFields` with `validateVersionPattern: true` when creating a toolset, and with `STORED_VERSION_PATTERN` when editing one, so a version stored under the earlier rules saves unchanged) — which is the shared resource version rule (`resource-version-pattern`), the same one the Quick App and Custom App editors use. A non-empty version that breaks the rule SHALL surface a version-invalid error (`toolsetEditor.general.versionInvalid`, "Version may only contain letters, digits, dots, underscores, plus signs and hyphens, up to 64 characters; it cannot end with a dot, contain two underscores in a row, or start with an underscore") under the Version field and SHALL keep the Save button disabled.

The Name field SHALL be at most 256 characters and SHALL NOT contain control characters. The Description field SHALL be at most 2000 characters (see `entity-field-limits`). The host SHALL pass the translated `editor.fieldTooLong` and `editor.nameControlCharacters` messages as `labels.validation.nameTooLong`, `nameControlCharacters` and `descriptionTooLong`, so these errors appear inline under their fields. The BFF's DTO message SHALL NOT surface as a toast for a rule the client already enforces.

#### Scenario: Version format error
- **WHEN** a user types a version that breaks the shared rule (e.g. a space, `/`, a trailing dot, `__`, a leading `_`, or more than 64 characters)
- **THEN** a version-invalid error is shown under the Version field and the Save button stays disabled

#### Scenario: Letters-only version is accepted
- **WHEN** a user types a version that follows the shared rule (e.g. `abc`, `1.0-beta` or `1.0+build5`)
- **THEN** no version error is shown

#### Scenario: Edit metadata fields
- **WHEN** a user picks an avatar image and types a name, version, description, and adds topic tags
- **THEN** those values are held in component state without saving

#### Scenario: Pick an avatar image
- **WHEN** a user clicks "Add avatar" in the Metadata section
- **THEN** the file manager opens restricted to a single allowed image type up to the configured size, and selecting one replaces the placeholder icon with that image while leaving the "Add avatar" button in place so the user can pick a different file

#### Scenario: Edit an additional-locale translation
- **WHEN** a user opens the "Add locale" popup in the Metadata section and adds a translated name and description for another language
- **THEN** that translation is held in component state until the toolset is next saved

#### Scenario: Name is required
- **WHEN** a user clears the name field and attempts to save
- **THEN** the system shows a required-field error for the name and blocks the save

#### Scenario: Name with a line break is flagged inline
- **WHEN** a user pastes a name containing a line break
- **THEN** "Remove line breaks, tabs and other control characters." is shown under the Name field, Save stays disabled, and no top-of-screen notification is raised

### Requirement: Create and update requests forward additional locales
The create and update requests issued by the Save flow SHALL compose any
translations entered through the "Add locale" popup into the request's `locales`/`primaryLocale`
fields, omitting both fields entirely when no additional locales were entered so the request
stays byte-identical to a save made before this feature existed. An update that omits `locales`
SHALL replace any existing locale map on DIAL Core with a plain string — this mirrors the
full-replacement semantics every other Metadata-section field already has on update.

#### Scenario: Save sends additional locale translations
- **WHEN** a user adds a translation via the "Add locale" popup and clicks Save
- **THEN** the create/update request body includes `locales` with that translation and a
  `primaryLocale` identifying the language the primary name/description are written in

#### Scenario: Update without locales flattens a previously configured translation
- **WHEN** a user edits an existing toolset that already has additional-locale translations,
  removes every row from the "Add locale" popup, and saves
- **THEN** the update request omits `locales`/`primaryLocale` and DIAL Core's `displayName`/
  `description` for that toolset become plain strings again

### Requirement: Form-only editor layout
The editor SHALL use the shared `EntityEditor` from `@epam/ai-dial-builder-form` (composed by the toolset-editor lib's `ToolsetEditor`), which wraps `EditorLayout` and two `EditorSection`s, to render a header row and a two-column body. The left column SHALL contain a Metadata `EditorSection` (Avatar, Name, Version, Description, Locales, Tags fields). The right column SHALL contain a Setup `EditorSection` (Endpoint, Protocol, Allowed tools, Authentication fields). On mobile, the two sections SHALL stack vertically (Metadata on top, Setup below). On desktop the Cancel and primary (Create in create mode, Save in edit mode) actions render in the header actions slot; below the `desktop` breakpoint `EditorLayout` moves the same actions into a bottom action bar outside the scrollable body. The editor SHALL NOT render a wizard step indicator or a separate live preview pane.

The `EditorLayout` root SHALL use its built-in `flex min-h-0 flex-1 flex-col` classes (`flex-1` growth, not `size-full`) — the app page (`ToolsetApplicationEditor`, rendered by `ApplicationEditorPage` with `ApplicationEditorKind.Toolset`) renders `ToolsetEditor` (and thereby `EditorLayout`) directly as its root, with no extra wrapper element, matching `AppsEditor` and `CustomAppEditor`.

#### Scenario: Both sections visible simultaneously
- **WHEN** a user opens the toolset editor (create or edit mode) at desktop width
- **THEN** the Metadata section (left) and Setup section (right) are both visible at the same time with no navigation required between them

#### Scenario: Sections stack on mobile
- **WHEN** a user opens the toolset editor at mobile width
- **THEN** Metadata renders first (top), Setup renders below it, and both are reachable by scrolling without any tab or step navigation

#### Scenario: Actions placement
- **WHEN** the toolset editor is open at desktop width
- **THEN** the Cancel and primary action buttons appear only in the header actions slot

#### Scenario: Mobile action bar
- **WHEN** the toolset editor is open below the `desktop` breakpoint
- **THEN** the header actions slot is hidden and the same Cancel and primary action buttons render in a bottom action bar that never overlaps the scrollable content

### Requirement: Setup section fields
The Setup section SHALL allow editing the endpoint URL, the transport protocol (HTTP or SSE), the allowed tools (tag input), and the authentication settings (key-header, API key, OAuth client-id/secret/endpoints). The authentication block SHALL use the same visual style as the existing Settings step authentication section. The Setup section SHALL NOT contain any name, version, description, locales, or icon fields.

#### Scenario: Valid endpoint URL
- **WHEN** a user enters a well-formed `http(s)://` endpoint URL
- **THEN** the field is accepted with no validation error

#### Scenario: Invalid endpoint URL
- **WHEN** a user enters a malformed endpoint URL
- **THEN** the system shows a URL validation error and blocks the save

#### Scenario: Endpoint using the sse:// scheme
- **WHEN** a user selects the SSE protocol and enters an `sse://` endpoint URL
- **THEN** the system shows the same URL validation error and blocks the save, because DIAL
  Core stores only `http`/`https` endpoints and the transport is carried by the Protocol
  field rather than the URL scheme

### Requirement: Settings step connection fields
The Connect toolset section SHALL render inside the Setup `EditorSection` at the bottom of the Setup content, below the authentication block, when the toolset being edited has a persisted id (edit mode, or the draft id created by a create-session Log In/Save) and the host supplies a `buildMcpUrl` resolver (the app builds it from `config.dialCoreExternalUrl`). In fresh create mode the section SHALL NOT render (no persisted id exists until Log In or Save). The section SHALL contain a title "Connect toolset", a description, and a "Copy URL" button that copies the toolset's MCP endpoint URL to the clipboard and shows transient "Copied!" feedback announced via `aria-live="polite"`.

#### Scenario: Connect section renders in edit mode with external URL configured
- **WHEN** the user opens the editor in edit mode and `config.dialCoreExternalUrl` is set
- **THEN** the "Connect toolset" section is visible at the bottom of the Setup section

#### Scenario: Connect section is hidden in create mode
- **WHEN** the user opens the editor in create mode
- **THEN** no "Connect toolset" section renders, since no toolset id exists yet

#### Scenario: Connect section is hidden when external URL is absent
- **WHEN** `config.dialCoreExternalUrl` is `null` or empty
- **THEN** no "Connect toolset" section renders, even in edit mode

#### Scenario: Copy URL copies the MCP endpoint and shows feedback
- **WHEN** the user clicks "Copy URL" in the Connect toolset section
- **THEN** the clipboard receives the toolset's MCP URL and the button shows transient copied feedback announced via `aria-live="polite"`

### Requirement: Save and exit
The editor SHALL persist the toolset via the backend write API on save and SHALL surface a saving state. Both in create mode and in edit mode of the user's own toolset, the primary action opens the Save panel (see the `resource-save-panel` capability), and the toolset is persisted only when the panel's Save is confirmed:

- in create mode the panel creates the toolset create-only in the chosen Personal folder (`createToolsetCreateAdapter`), or at the Personal root and then publishes it to an Organization folder; it offers no version choice;
- in edit mode the toolset may be saved in place, moved to another Personal folder, saved as a new version, or saved and then published to an Organization folder. In edit mode the Version field SHALL be read-only.

A toolset shared with the user saves in place without the panel. A toolset created in this session, through the panel or as the draft the editor saves before a Log In, is then edited as the user's own.

The editor passes `onPersist` a `ToolsetPersistReason`: `Save` for the primary action, `LogIn` for the draft it persists before a Log In. A `LogIn` persist SHALL NOT open the Save panel, so Log In never shows a save step or leaves the OAuth popup blank behind one. For an existing toolset it SHALL update the toolset in place. In create mode, where no toolset exists yet, it SHALL create the toolset in the Personal root with `createOnly: true`; the created toolset is then edited as the user's own, so a later Save goes through the panel, where it can be moved.

On a successful save the panel raises the success notification and the editor navigates to the return URL (the catalog, `ROUTES.Catalog`). When the save itself fails, the panel shows the error, stays open, and the editor stays put.

The success notification SHALL be raised through `useOperationNotification` with `NotifiableEntity.Toolset` and `EntityOperation.Created` (create) or `EntityOperation.Edited` (edit, keep version), passing the toolset's name. Navigation SHALL NOT be delayed to keep the notification on screen.

#### Scenario: Successful create
- **WHEN** a user with a valid form clicks the primary action (labelled "Create" in create mode) and confirms the Save panel with Personal `Search`
- **THEN** the system calls the create endpoint with `createOnly: true` and `folderPath: "Search"` and, on success, shows a success notification titled `"Toolset created successfully"` and navigates to the return URL

#### Scenario: Successful update
- **WHEN** a user with a valid form clicks Save while editing an existing toolset and confirms "Keep version" in the current folder in the Save panel
- **THEN** the system calls the update endpoint and, on success, shows a success notification titled `"Toolset edited successfully"` and navigates to the return URL

#### Scenario: Save as new version
- **WHEN** a user editing toolset `search@1.0.0` confirms "Save as new version" `1.1.0` in the Save panel
- **THEN** the system calls the create endpoint with the edited values, `version: "1.1.0"` and `createOnly: true`, makes no update request for `search__1.0.0`, and navigates to the return URL

#### Scenario: Log In on an existing toolset does not open the Save panel
- **WHEN** a user editing their own toolset with a static OAuth client changes a field and clicks Log In
- **THEN** the system updates the toolset in place, no Save panel opens, and the OAuth popup continues to the provider

#### Scenario: Log In while creating a toolset does not open the Save panel
- **WHEN** a user creating a new toolset with a static OAuth client clicks Log In
- **THEN** the system creates the toolset in the Personal root with `createOnly: true`, no Save panel opens, and the OAuth popup continues to the provider

#### Scenario: Version is read-only in edit mode
- **WHEN** a user opens an existing toolset in the editor
- **THEN** the Version field is read-only

#### Scenario: Notification survives leaving the editor
- **WHEN** the editor navigates to the return URL immediately after a successful save
- **THEN** the success notification remains visible on the destination route

#### Scenario: Save failure
- **WHEN** the backend returns an error during the panel's save
- **THEN** the editor remains open, the panel shows the error and clears its saving state, and no success notification is shown

### Requirement: Toolset editor reports unsaved changes to the host

`ToolsetEditor` from `libs/toolset-editor` SHALL accept a new optional prop `onDirtyChange?: (isDirty: boolean) => void`. It SHALL call this prop on mount and whenever the reported value changes. The value is whether the whole form — Metadata and Setup alike — differs from a baseline: the form the editor was seeded with, replaced by the last successfully persisted form.

When the user starts Log In, the editor may persist a draft first (`persistFormIfChanged`). After that persist succeeds, the editor SHALL report `onDirtyChange(false)` straight away, before the login continues, because the persisted draft is now the baseline. The OAuth login itself runs in a popup, so the editor page never unloads during it. A failed draft persist leaves the form dirty.

The lib stays free of routing and app contexts. `ToolsetApplicationEditor` (`apps/chat/src/pages/ApplicationEditor/toolset/ToolsetApplicationEditor.tsx`) SHALL:

- feed the reported value to `useBuilderLeaveGuard`;
- call `allowNextNavigation()` before its `onSaveComplete` navigation;
- keep `handleBack` as a plain navigation, which the guard intercepts.

#### Scenario: Dirty state is reported
- **WHEN** the user edits the toolset name and then reverts it
- **THEN** `onDirtyChange` is called with `true` and then with `false`

#### Scenario: Successful save exit is not intercepted
- **WHEN** a user saves a valid, dirty toolset with the primary action
- **THEN** the editor navigates to the return URL without the unsaved-changes dialog

#### Scenario: Log In draft persist clears dirtiness before the login continues
- **WHEN** a dirty toolset is persisted by Log In before the login request
- **THEN** `onDirtyChange(false)` is reported before the login continues

#### Scenario: Failed Log In draft persist keeps the form dirty
- **WHEN** Log In tries to persist a dirty toolset and the persist fails
- **THEN** `onDirtyChange(false)` is not reported and the form stays dirty
