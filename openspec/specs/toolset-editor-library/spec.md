# toolset-editor-library Specification

## Purpose
Specifies `libs/toolset-editor`'s host-agnostic `ToolsetEditor` React component (the former `GeneralForm` wrapper was removed): its public package surface, host-isolation boundary (no REST/i18n/routing knowledge, no `@epam/ai-dial-chat-api-client` import), form-state ownership with re-seeding, validation and dirty-field error surfacing, save/persist orchestration through injected callbacks, the injected auth-actions boundary for the OAuth login/logout flow, the Connect-section gating, and accessibility/RTL support.
## Requirements
### Requirement: Public package surface
`libs/toolset-editor/src/index.ts` SHALL export the composed `ToolsetEditor` component and every TypeScript type reachable through its props (`ToolsetEditorProps`/`ToolsetEditorLabels` with its nested `layout`/`general`/`settings`/`validation` label groups and their `ToolsetEditorLayoutLabels`/`ToolsetEditorValidationLabels` types, `GeneralFormLabels` (the `labels.general` group), `SettingsFormLabels`, `AuthSectionLabels`, `ConnectMcpUrlContentLabels`, the form models `ToolsetFormData`/`ToolsetAuthFormData`/`DeploymentGeneralFormData`/`ToolsetFormErrors`, the injected-auth request shapes `ToolsetLoginRequest`/`ToolsetLogoutRequest`/`ToolsetAuthActions`, the host OAuth handoff `ToolsetOAuthLoginStatus` enum with the `ToolsetOAuthLoginHandler`/`ToolsetOAuthLoginRequest`/`ToolsetOAuthLoginResult` types, the `ToolsetTransportType` enum, the `AUTH_TYPE_ICONS`/`DEFAULT_TOOLSET_VERSION` constants (`DEFAULT_TOOLSET_VERSION` is an alias of `@epam/ai-dial-builder-form`'s `DEFAULT_DEPLOYMENT_VERSION`), the `TOOLSET_EDITOR_CLASS` public class-name map, and the pure utils `getDefaultToolsetForm` (no parameters; returns an empty `name` and `version: DEFAULT_TOOLSET_VERSION`), `isValidEndpointUrl`, `normalizeReturnedEndpointUrl`, `isToolsetAuthValid`, `isToolsetFormValid`). The internal `SettingsForm`, `AuthSection`, and `ConnectMcpUrlContent` components SHALL NOT be re-exported from the barrel — only `ToolsetEditor` renders them. The barrel SHALL NOT export a default toolset name constant or a unique-name helper (the former `DEFAULT_TOOLSET_NAME` and `getStorageSafeUniqueToolsetName` were removed).

The package `libs/toolset-editor/package.json` SHALL declare `name: "@epam/ai-dial-toolset-editor"`, `description`, `license: "Apache-2.0"`, an `exports` map matching `libs/skill-editor/package.json`'s shape (`@epam/source`/types/import/default for `.`, plus `./package.json` and `./styles.css`), `dependencies` on `@epam/ai-dial-builder-form` and `@tabler/icons-react`, and peer dependencies on `react`, `@epam/ai-dial-ui-kit`, `@epam/ai-dial-chat-shared`, and `@epam/ai-dial-chat-hooks`.

#### Scenario: Consumer imports the library's public surface
- **WHEN** `apps/chat/src/pages/ApplicationEditor/toolset/ToolsetApplicationEditor.tsx` writes `import { ToolsetEditor, getDefaultToolsetForm } from '@epam/ai-dial-toolset-editor'` and `import type { ToolsetEditorLabels, ToolsetFormData, ToolsetAuthActions } from '@epam/ai-dial-toolset-editor'`
- **THEN** the import resolves successfully and every named export is defined

#### Scenario: The removed GeneralForm wrapper is not exported
- **WHEN** a consumer attempts to import `GeneralForm` or `GeneralFormProps` from `@epam/ai-dial-toolset-editor`
- **THEN** the import fails to resolve; a host that needs the metadata field set renders `MetadataForm` from `@epam/ai-dial-builder-form` directly, as the Custom App editor (`apps/chat/src/pages/ApplicationEditor/ApplicationFormEditor.tsx`) does

#### Scenario: Internal component is not part of the public surface
- **WHEN** code outside `libs/toolset-editor` attempts to import `SettingsForm`, `AuthSection`, or `ConnectMcpUrlContent` from `@epam/ai-dial-toolset-editor`
- **THEN** the import fails to resolve, since the barrel does not re-export them

#### Scenario: Default form carries no generated name
- **WHEN** a consumer calls `getDefaultToolsetForm()`
- **THEN** the result has `name: ''`, `version: '1.0.0'`, protocol `HTTP`, and auth `None` / `WithoutLogin` / not logged in

#### Scenario: Removed name helpers are not exported
- **WHEN** a consumer attempts to import `DEFAULT_TOOLSET_NAME` or `getStorageSafeUniqueToolsetName` from `@epam/ai-dial-toolset-editor`
- **THEN** the import fails to resolve

### Requirement: No host, REST, or i18n dependency
`libs/toolset-editor/src/**` SHALL NOT import `react-i18next`, `i18next`, any module under `apps/chat/src/server-api`, `@epam/ai-dial-chat-api-client`, any app-level React Context/provider, `react-router`/`react-router-dom`, or any environment/feature-flag/analytics module. All user-visible strings SHALL be supplied via nested `labels` props with English-language defaults applied at leaf read sites. Every backend call SHALL arrive through injected callbacks: persistence and post-save login through `onPersist`/`onPostSaveLogin`, API-key login/logout through the `authActions` prop (`login`, `logout`, `fetchAuthSettings`), the OAuth flow through `onOAuthLogin`, the Allowed-tools list through `listToolNames`, the Connect URL through `buildMcpUrl`, and notifications through `onNotifySuccess`/`onNotifyError`. Request bodies SHALL be typed by the lib-local `ToolsetLoginRequest`/`ToolsetLogoutRequest` structural interfaces; the host adapter maps them to its generated DTOs at the app edge.

This is the first `libs/*` (besides the `chat-hooks` exception) dependency on `@epam/ai-dial-chat-hooks`. It is justified because the helpers the lib needs (`getApiErrorDetails` and the `ToolsetAuthTypes`/`WithLogin`/`ToolsetCredentialsLevel` enums) are host-agnostic in `libs/chat-hooks` (no routes or i18n); the OAuth popup helpers stay with the host adapter (`apps/chat/src/hooks/toolsets/useToolsetEditorOAuthLogin.ts`). The lib SHALL import chat-hooks only through its scoped entries `@epam/ai-dial-chat-hooks/oauth` and `@epam/ai-dial-chat-hooks/utils`, never through the root barrel, so a host needs only the peers those two entries reach. A `no-restricted-imports` pattern in `eslint.config.mjs` SHALL reject any other chat-hooks entry in `libs/toolset-editor/src`, and `libs/toolset-editor/vite.config.mts` SHALL treat every `@epam/ai-dial-chat-hooks` subpath as external through `createIsExternalPeerImport`, so no chat-hooks code is bundled into the lib's `dist`.

#### Scenario: No i18n import
- **WHEN** `libs/toolset-editor/src/**` is searched for `react-i18next`/`i18next` imports
- **THEN** none are found; all copy is passed in via the nested `labels` props

#### Scenario: No server-api or generated-client import
- **WHEN** `libs/toolset-editor/src/**` is searched for imports of `apps/chat/src/server-api` or `@epam/ai-dial-chat-api-client`
- **THEN** none are found

#### Scenario: No routing or app-context import
- **WHEN** `libs/toolset-editor/src/**` is searched for `react-router` imports or imports of any `apps/chat/src/context` module
- **THEN** none are found; navigation is exposed only via `onBack`/`onSaveComplete` callbacks and context values arrive as plain props (`avatarPicker`, the `buildMcpUrl` resolver)

#### Scenario: Chat-hooks is imported through scoped entries only
- **WHEN** `libs/toolset-editor/src/**` is searched for imports from `@epam/ai-dial-chat-hooks`
- **THEN** every one names `@epam/ai-dial-chat-hooks/oauth` or `@epam/ai-dial-chat-hooks/utils`, and none names the bare root

### Requirement: Form state ownership and re-seeding
`ToolsetEditor` SHALL own the form state (`ToolsetFormData`, including the nested `auth` block), the field-error state, and the dirty-field set as internal state, seeded from the `initialForm` prop and re-seeded — resetting form values, the unsaved-changes baseline, errors, dirty fields, and the draft toolset id in the render that receives the new object, not in a later effect — whenever `initialForm`'s identity changes, mirroring `libs/skill-editor`'s `initialValues` pattern. The host loads the entity (route id, DTO-to-form mapping, redirect-on-missing) and passes the loaded form; the lib derives edit mode from the `toolsetId` prop (empty string = create mode) and owns the draft id created by the first persist during a create session.

While the host loads, it SHALL render `ToolsetEditor` with `isLoading` and a stable placeholder `initialForm` (`apps/chat` passes a memoized `getDefaultToolsetForm()`), not a route-level spinner, and pass the loaded form, a new identity, when it arrives. `ToolsetEditor` forwards `isLoading` to `EntityEditor` (see `builder-form` "EntityEditor — loading skeleton" and the `loading-skeletons` capability): the Metadata section draws `MetadataFormSkeleton` (with `hasLocales={false}` when `availableLocaleOptions` is empty, since `MetadataForm` then renders no Locales row for a toolset without saved locales) and the Setup section three `FormFieldSkeleton` inputs, the title, Back and Cancel stay usable, Save is disabled, and `labels.layout.loadingLabel` (default `'Loading toolset'`; `apps/chat` fills `toolsetEditor.loadingLabel`) is announced once the skeleton is drawn. The form, seeded from the loaded `initialForm`, replaces the skeleton once its minimum display time has passed.

#### Scenario: Title and Cancel stay while the toolset loads
- **WHEN** the host renders `ToolsetEditor` with `isLoading`
- **THEN** the title, Back and Cancel are rendered and call `onBack`, both sections are `aria-busy` skeletons, Save is disabled and no field is rendered

#### Scenario: Editing a field updates local state
- **WHEN** a user types into any Metadata or Setup field
- **THEN** `ToolsetEditor`'s internal form state updates immediately and the rendered input reflects the new value, with no save occurring

#### Scenario: Host-supplied initialForm re-seeds the editor
- **WHEN** the host supplies a differently-identified `initialForm` object
- **THEN** the editor resets its form values, errors, dirty fields, and draft toolset id to a fresh-edit state

#### Scenario: A loaded toolset replaces the placeholder without reading as an edit
- **GIVEN** the host rendered `ToolsetEditor` with `isLoading` and a placeholder `initialForm`
- **WHEN** it passes the loaded form, whose Setup differs from the placeholder
- **THEN** `onDirtyChange(true)` is never called, and the Setup renders the loaded endpoint from its first render, so `listToolNames` is called once

### Requirement: Validation and dirty-field error surfacing
`ToolsetEditor` SHALL validate the form through the lib's own `isToolsetFormValid`/`isValidEndpointUrl` utils (which delegate the name/version/description checks to `builder-form`'s `validateDeploymentCreationFields` with `validateVersionPattern: true` in create mode, i.e. the default `VERSION_PATTERN`, and `STORED_VERSION_PATTERN` in edit mode, the shared resource version rule (`resource-version-pattern`)), building error messages from the `labels.validation` group. That group SHALL include `nameTooLong`, `nameControlCharacters` and `descriptionTooLong`, which default to `Use 256 characters or fewer.`, `Remove line breaks, tabs and other control characters.` and `Use 2000 characters or fewer.` respectively. Field errors SHALL surface only for fields the user has touched — Metadata fields through `useMetadataForm`'s touched state (`name`/`version` are marked touched on edit, and too-long or control-character codes show at once), Setup fields (`endpoint` and the auth fields) through the editor's own dirty-field set — and SHALL be recomputed on every change, so an over-limit name or description is flagged while the user types. Patches that change `authenticationType`, `withLogin`, or `isLoggedIn` SHALL clear all auth-field errors at once. The Save action SHALL stay disabled until `isToolsetFormValid` passes.

#### Scenario: Untouched invalid fields show no error
- **WHEN** the editor opens with an empty endpoint and the user edits only the name
- **THEN** no endpoint error is shown, because the endpoint field is not dirty

#### Scenario: Over-long name shows inline while typing
- **WHEN** the user types a 257-character name
- **THEN** `labels.validation.nameTooLong` is shown under the Name field and Save is disabled, with no notification raised

#### Scenario: Save is disabled while the form is invalid
- **WHEN** any validation rule fails (missing, over-long or control-character name, over-long description, missing endpoint, invalid version or endpoint URL, incomplete auth configuration)
- **THEN** the Save/Create action is disabled until the failing fields are corrected

#### Scenario: Switching auth type clears auth errors
- **WHEN** the user has a key-header error visible and then switches the authentication type
- **THEN** all auth-field errors are cleared at once

### Requirement: Save and persist orchestration via injected callbacks
`ToolsetEditor` SHALL orchestrate saving entirely through injected callbacks, owning the saving indicator and ordering: `onPersist(form, toolsetId)` creates or updates (host owns the request mapping and failure notification, returning the new id or `null`); `onToolsetsChanged()` re-syncs the host's shared toolset list; `onSaveSuccess(form)` lets the host raise its success toast; `onPostSaveLogin(toolsetId, auth)` performs the post-save automatic API-key login (not called when an API-key toolset with login has no key to log in with); `onSaveComplete()` navigates away; `onBack()` covers Cancel and the header back action. The Log In flow's persist-before-login (`onEnsureSaved`) SHALL skip the request when the form is unchanged since the last persist, and SHALL resolve and use the id returned by the persist for every subsequent call in the same login attempt.

#### Scenario: Save persists, notifies, then navigates
- **WHEN** a user clicks Save with a valid form
- **THEN** the editor calls `onPersist`, then `onToolsetsChanged`, then `onSaveSuccess`, then `onPostSaveLogin` (when a login applies), and navigates via `onSaveComplete` only if all of them succeed

#### Scenario: Failed post-save login does not navigate
- **WHEN** `onPersist` succeeds but `onPostSaveLogin` rejects
- **THEN** the editor shows a login-failure error via `onNotifyError` and does NOT call `onSaveComplete`; the user stays in the editor with their input preserved

#### Scenario: Persist failure keeps the editor open
- **WHEN** `onPersist` resolves `null` (the host already surfaced its failure notification)
- **THEN** the editor clears the saving state, calls no further callbacks, and keeps the user's input

#### Scenario: Log In persists unsaved changes first
- **WHEN** a user edits fields without saving and then clicks Log In
- **THEN** the editor persists via `onPersist` first and every subsequent call in that login attempt uses the id the persist resolved, including the id of a toolset created by that very persist

### Requirement: Auth block operations through authActions
The internal `AuthSection` SHALL run the login/logout flows through the `authActions` prop, and SHALL delegate the entire OAuth flow to the host through the `onOAuthLogin` prop — a `ToolsetOAuthLoginHandler` the component calls synchronously from the click handler, before any `await`, so the host can open its popup inside the user gesture. The popup, the OAuth callback route, the credentials level, and the redirect/channel coordination SHALL NOT live in the library; the component SHALL consume only the returned `ToolsetOAuthLoginResult` (`status`, optional resolved `auth` fields, optional `traceId`). The double-click guard (`isAuthBusy`) SHALL remain in the component. Notifications go through `onNotifySuccess`/`onNotifyError`. `authenticationType`/`withLogin`/`ToolsetCredentialsLevel` SHALL come from `@epam/ai-dial-chat-hooks`, never re-declared locally.

#### Scenario: The OAuth flow is handed to the host synchronously
- **WHEN** a user clicks Log In on an OAuth toolset
- **THEN** `onOAuthLogin` is called before the component's first `await`, receiving the current `auth` state and an `ensureSaved` continuation, so the host can open a user-triggered popup and persist the toolset itself

#### Scenario: Each outcome selects its own notification
- **WHEN** the host resolves `onOAuthLogin` with `PopupBlocked`, `InvalidConfig`, `Failed` or `Success`
- **THEN** the component shows the matching label (`errorPopupBlocked`, `errorOAuthConfigMissing`, `errorLoginFailed` with the returned `traceId`, or `loginSuccessMessage`), and a `Cancelled` outcome shows nothing

#### Scenario: Fields resolved during the flow reach the form
- **WHEN** the host returns `auth` fields it resolved while running the flow, such as a dynamically registered `clientId`
- **THEN** the component merges them into the form regardless of the status

#### Scenario: A second click during an in-flight login is ignored
- **WHEN** the login flow is busy (`isAuthBusy`)
- **THEN** the Log In action is disabled and no second `onOAuthLogin` call starts

### Requirement: Connect section gating
The Connect toolset section SHALL render inside the Setup section only when the host supplies a `buildMcpUrl` resolver (i.e. an external core URL is configured) AND a persisted toolset id exists (edit mode, or a draft id created during the create session by Log In/Save). The composed editor resolves the URL by calling `buildMcpUrl` with the current persisted id and passes the resolved string to the internal SettingsForm; it SHALL never construct the URL itself. When either condition is absent the section SHALL NOT render.

#### Scenario: Connect section hidden in fresh create mode
- **WHEN** the editor opens in create mode before any save or login
- **THEN** no Connect section renders, since no persisted id exists

#### Scenario: Connect section appears once the draft id exists
- **WHEN** a create-mode user logs in (persisting the toolset and creating a draft id) while `buildMcpUrl` is supplied
- **THEN** the Connect section renders with the URL built from the freshly created id

#### Scenario: Connect section hidden without an external core URL
- **WHEN** the host omits `buildMcpUrl`
- **THEN** the Connect section never renders, even in edit mode

### Requirement: EditorLayout composition
`ToolsetEditor` SHALL use `EntityEditor` from `@epam/ai-dial-builder-form` as its outer shell. `EntityEditor` in turn composes `EditorLayout` with a Metadata `EditorSection` and a Setup `EditorSection`. `ToolsetEditor` passes:

- `metadata`: `MetadataForm` from `@epam/ai-dial-builder-form` with every field, the host's `avatarPicker`, and the toolset-flavoured default labels when `labels.general` is omitted.
- `setup`: the internal `SettingsForm`.
- `title` and `submitLabel`: the resolved create/edit title and Create or Save label.
- `onSubmit`, `onCancel`, `onBack`, `isSubmitting` and `isSubmitDisabled`.

The metadata values, touched state and validation codes SHALL come from `useMetadataForm` (with `validateVersionPattern: true` in create mode, i.e. the default `VERSION_PATTERN`, and `STORED_VERSION_PATTERN` in edit mode, the shared resource version rule (`resource-version-pattern`)). The endpoint and auth validation stays in `ToolsetEditor`.

On mobile the two sections SHALL stack vertically (Metadata first). The lib SHALL NOT render a footer button bar, a wizard indicator or a preview pane.

#### Scenario: Both sections visible at desktop width
- **WHEN** the editor renders at desktop width
- **THEN** the Metadata section (left) and Setup section (right) are both visible simultaneously

#### Scenario: Sections stack on mobile
- **WHEN** the editor renders at mobile width
- **THEN** Metadata renders above Setup, both reachable by scrolling, with no tab or step navigation

#### Scenario: Shell comes from EntityEditor
- **WHEN** `libs/toolset-editor/src/**` is searched for direct `EditorLayout` or `EditorSection` usage
- **THEN** none are found, and the shell renders through `EntityEditor`

### Requirement: Accessibility of the editor surface
The lib SHALL keep the existing accessible patterns: the Connect section's copy feedback announced via an `aria-live="polite"` status region separate from the button's stable label; auth segment icons `aria-hidden` with their text available to screen readers; the saving status announced through `EditorLayout`'s live region; disabled (not hidden) auth controls while logged in or saving so their state is programmatically observable.

#### Scenario: Copy feedback is announced
- **WHEN** a user copies the Connect URL
- **THEN** an `aria-live="polite"` region announces the copied confirmation, separate from the Copy button's own label

#### Scenario: Saving state is announced
- **WHEN** the editor enters the saving state
- **THEN** the saving status is announced through the header's live region, independent of the Save button's label

### Requirement: Direction inheritance without i18n
`ToolsetEditor` SHALL rely on CSS logical properties and the ambient `dir` attribute inherited from `<html>` for right-to-left layout; it SHALL NOT inspect the active application language to decide direction. Directional icons SHALL be mirrored via `rtl:` Tailwind variants or logical properties.

#### Scenario: Renders correctly under an RTL ancestor
- **WHEN** the editor is mounted under an ancestor with `dir="rtl"`
- **THEN** its layout flips via inherited CSS logical properties with no prop or i18n call telling it to do so

### Requirement: Display-only client secret hint in AuthSection

`ToolsetAuthFormData` (`libs/toolset-editor/src/models/toolset-form.ts`) SHALL gain an optional, display-only `clientSecretHint?: string` — the already-resolved hint supplied by the host. `AuthSectionLabels` (`libs/toolset-editor/src/models/auth-section-props.ts`) SHALL gain `clientSecretHintPlaceholder?: (hint: string) => string` (default `` (hint) => `******${hint}` ``) and `clientSecretKeepCaption?: string` (default `'Leave empty to keep the saved secret.'`).

`AuthSection` SHALL render the masked placeholder and the caption only when OAuth "Custom login" is selected, `isEditMode` is true, `auth.clientSecretHint` is non-empty, and `auth.clientSecret` is empty; otherwise it SHALL render the Client secret `PasswordInput` exactly as before. The caption SHALL be exposed as the input's accessible description (`aria-describedby`). `isToolsetAuthValid`, `isToolsetFormValid`, and `ToolsetEditor`'s setup validation SHALL NOT read `clientSecretHint`, and the lib SHALL NOT copy it into `clientSecret` or any request shape it hands the host (`ToolsetLoginRequest`, the `onPersist` form).

The lib keeps its isolation: it never sees the DTO, the endpoint, or DIAL Core; it receives the hint as a resolved value in form state and its copy through `labels`, with English defaults and no i18n import. No memoisation is required beyond the existing component structure. The new label fields are documented in `libs/toolset-editor/README.md`.

#### Scenario: Hint shown only for an untouched secret in edit mode

- **GIVEN** `AuthSection` renders with `isEditMode`, OAuth `with-config`, `auth.clientSecretHint: "d4c6"` and an empty `auth.clientSecret`
- **THEN** the Client secret input has placeholder `******d4c6` and is described by `Leave empty to keep the saved secret.`

#### Scenario: Host overrides the copy

- **GIVEN** `labels.clientSecretHintPlaceholder` is `(hint) => '•••• ' + hint` and `labels.clientSecretKeepCaption` is a translated string
- **WHEN** `AuthSection` shows the hint
- **THEN** it uses the host-supplied placeholder and caption

#### Scenario: Hint ignored outside edit mode

- **GIVEN** `isEditMode` is false and `auth.clientSecretHint` is set
- **THEN** the Client secret input shows the regular placeholder, no "keep" caption, and stays required

#### Scenario: Hint never becomes the secret

- **GIVEN** `auth.clientSecretHint: "d4c6"` and an empty `auth.clientSecret`
- **WHEN** the user clicks "Log in" or saves
- **THEN** the request handed to the host carries no client secret derived from the hint

### Requirement: Avatar picking is injected as one avatarPicker

`ToolsetEditorProps` SHALL take the avatar picker as a single required `avatarPicker: MetadataFormAvatarPicker` prop (the type `@epam/ai-dial-builder-form` exports for `MetadataForm`), in place of the former separate `bucket`, `FileManagerModal`, `resolveIconUrl`, `allowedMimeTypes` and `maxFileSizeBytes` props. `ToolsetEditor` SHALL pass it to `MetadataForm` unchanged. Turning a picked file into an icon URL is the host's `avatarPicker.resolveAttachedIconUrl`; `libs/toolset-editor/src` SHALL NOT call `dialFileToAttachment` or build a DIAL file path. `apps/chat` supplies the object from `apps/chat/src/hooks/application-editor/useApplicationAvatarPicker.ts`, the same one the Custom App editor uses.

Memoisation: the host passes a memoised object (`useApplicationAvatarPicker` returns one from `useMemo`), so `ToolsetEditor` adds none. i18n, RTL and accessibility are unchanged: the picker labels still arrive through `labels.general.avatarPicker`.

#### Scenario: A picked avatar resolves through the host
- **WHEN** a user picks an image in the avatar picker of `ToolsetEditor`
- **THEN** `avatarPicker.resolveAttachedIconUrl` is called with the `AttachResult`, and the URL it returns is reported through the form's `iconUrl`

#### Scenario: The lib no longer resolves DIAL files
- **WHEN** `libs/toolset-editor/src` is searched for `dialFileToAttachment`
- **THEN** nothing is found; its `@epam/ai-dial-chat-hooks` imports are `getApiErrorDetails` and the toolset-auth enums only

### Requirement: Credentials level comes from the host

`libs/toolset-editor` SHALL NOT decide the credentials level of a login or logout. `ToolsetEditor` SHALL accept an optional `resolveCredentialsLevel` callback that maps a persisted toolset id to a `ToolsetCredentialsLevel`, and the auth block SHALL put its result in `ToolsetLoginRequest.credentialsLevel` and `ToolsetLogoutRequest.credentialsLevel`. The callback SHALL be called with the persisted toolset id the login or logout acts on: for Log In the id `onEnsureSaved` resolved, for Log Out the editor's current persisted id (the loaded id or the id of a toolset the editor created). Either form of the id (percent-encoded or not) is acceptable input; the host's rule must not depend on it. A toolset created by the login is therefore resolved by its new id. When the callback is not provided, the library SHALL use `ToolsetCredentialsLevel.User`, so a host that does not pass it behaves as before. The rule that picks the level (public bucket or not) SHALL stay in the host, and the library SHALL NOT read the id's bucket itself.

#### Scenario: Login body carries the host's level
- **GIVEN** a host that passes `resolveCredentialsLevel` returning `GLOBAL`
- **WHEN** the user logs in to an API-key toolset
- **THEN** `authActions.login` receives a body with `credentialsLevel: GLOBAL`, and the callback was called with the persisted id

#### Scenario: Login for a toolset created by the login uses the new id
- **WHEN** the user clicks Log In on an unsaved toolset
- **THEN** `resolveCredentialsLevel` is called with the id that `onPersist` returned, not with an empty id

#### Scenario: Logout body carries the host's level
- **WHEN** the user confirms Log Out
- **THEN** `authActions.logout` receives a body with the level `resolveCredentialsLevel` returned for the toolset id

#### Scenario: Without the callback the level is USER
- **WHEN** the host does not pass `resolveCredentialsLevel`
- **THEN** the login and logout bodies carry `credentialsLevel: USER`

**i18n:** none. **RTL / direction:** none. **Library isolation:** the callback is the only host input; the lib adds no import of an app, REST or chat-hooks helper for this.

### Requirement: Saving a toolset already saved as API-key with login does not require the API key

For an existing toolset (edit mode) whose last saved authentication was API Key with login enabled, and which is still API Key with login enabled in the form, `ToolsetEditor` SHALL treat a missing API key as valid for saving: the Save action SHALL NOT be disabled for it, `validateSetup` SHALL NOT raise the API-key-required error, the key field SHALL NOT be marked required, and the key header SHALL stay required. In every other case the API key SHALL stay required, including a toolset being created (also one created by a Log In persist in the same editor session) and an existing toolset that is being switched to API Key with login from another authentication type or from "without login". When the key is missing in the relaxed case, after the toolset is saved, the editor SHALL NOT call `onPostSaveLogin` and SHALL complete the save as it does after any save with nothing to log in to. When a key is typed, the editor SHALL call `onPostSaveLogin` as before. The Log In action and the loading of the toolset's tool list SHALL keep requiring a logged-in state or a typed key. The exported `isToolsetFormValid` SHALL follow this save rule only when it is given the auth the toolset was last saved with; called without it, it SHALL behave as before. The check that gates Log In and the tool list SHALL NOT be relaxed.

#### Scenario: Save is enabled without a key for an existing toolset
- **GIVEN** an existing API-key toolset with login enabled, valid metadata and endpoint, a key header, and no key typed
- **THEN** `isToolsetFormValid` passes, Save is enabled and no API-key error is shown

#### Scenario: Post-save login is skipped without a key
- **WHEN** the user saves that toolset without a key
- **THEN** `onPostSaveLogin` is not called and `onSaveComplete` is called

#### Scenario: Post-save login runs with a key
- **WHEN** the user types a key and saves
- **THEN** `onPostSaveLogin` is called with the saved id and the form's auth, including the key

#### Scenario: Switching an existing toolset to API-key login still requires the key
- **GIVEN** an existing toolset last saved with OAuth, no authentication, or API Key without login
- **WHEN** the user switches it to API Key with login and leaves the key empty
- **THEN** `isToolsetFormValid` fails and Save is disabled

#### Scenario: A toolset created by Log In keeps the create-mode rule
- **GIVEN** a toolset created in this editor session by a Log In persist, then logged out with the key field cleared
- **THEN** Save is disabled until a key is typed

#### Scenario: Creating a toolset still requires the key
- **GIVEN** a toolset being created with API-key authentication and login enabled, and an empty key
- **THEN** `isToolsetFormValid` fails and Save is disabled

#### Scenario: Log In and the tool list are not relaxed
- **GIVEN** the existing toolset above, logged out, with no key typed
- **THEN** the Log In action is disabled and the tool list is not requested

**i18n:** none, no user-visible string is added. **RTL / direction:** none. **Library isolation:** the rule uses only form state the lib already holds; no host input is added for it.

### Requirement: Toolset editor accepts opt-in description and icon generation

`ToolsetEditorProps` SHALL accept two optional props. `onGenerateDescription` (`DescriptionGenerationCallback` from `@epam/ai-dial-chat-shared`): when set, an empty Description SHALL show the generate wording from `labels.refinement`, and activating it SHALL call `onGenerateDescription` with `{ name, topics }` read from the editor's current Metadata, not `onRefineDescription`. `avatarGeneration` (`MetadataFormAvatarGeneration` from `@epam/ai-dial-builder-form`) SHALL be forwarded unchanged to the `MetadataForm` the editor renders, which runs the request and applies the icon the way a file picked in the avatar picker is applied, so the form becomes changed and nothing is saved until the author saves. While the Description is in generate mode and the Name is blank the editor SHALL disable the generate action only; Refine and Restore original stay enabled. The host SHALL NOT need to read or change the editor's form state for either action. Without these props the editor behaves exactly as before. The library SHALL contain no endpoint, model, i18n or feature-flag knowledge: the host owns the requests, the labels and the availability decision, and supplies each prop only while its generation is available.

#### Scenario: Empty Description with generation on

- **WHEN** the host passes `onGenerateDescription` and the Description is empty
- **THEN** the Description action is enabled, reads the generate label, and activating it calls `onGenerateDescription` with the current Name and tags

#### Scenario: Icon generation forwarded

- **WHEN** the host passes `avatarGeneration` and the author activates "Generate icon"
- **THEN** `onGenerate` receives the current Metadata values, the icon changes, the form is marked changed, and no save request is made

#### Scenario: Blank Name in generate mode

- **WHEN** generation is on, the Description is empty and the Name is blank
- **THEN** the generate action is disabled, and with a filled Description and a blank Name Refine stays enabled

#### Scenario: No new props

- **WHEN** neither prop is passed
- **THEN** an empty Description keeps the disabled refine action and no icon action renders
