# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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
