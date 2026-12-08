# toolset-authentication Specification

## Purpose
TBD - created by archiving change add-toolset-editor-flow. Update Purpose after archive.

## Requirements

### Requirement: Authentication type selection
The Toolset Editor's Setup section (`AuthSection` in `@epam/ai-dial-toolset-editor`) SHALL
present the authentication type as a UI-kit `SegmentedControl` with three segments — None
(labelled "Open access" by default), OAuth, and API Key, in that order — driven by a single
`authenticationType` state value so that only the selected type's content panel is rendered.
Selecting a type also resets `withLogin` to that type's default (`without-login` for None,
`with-login` otherwise).

#### Scenario: Select API Key auth
- **WHEN** a user selects the API Key segment
- **THEN** only the API Key content (login-mode radios and credential fields) is rendered, and
  `authenticationType` becomes the API Key value

#### Scenario: Select None auth
- **WHEN** a user selects the None ("Open access") segment
- **THEN** no credential sub-fields are shown; only the "Open endpoint, no credentials"
  description is rendered

### Requirement: API Key credential fields
When API Key auth is selected, the system SHALL require a key header name in both the "with
login" and "without login" modes, and SHALL additionally require an API key value when login
is enabled, with one exception: saving a toolset that was already saved with API Key and login
SHALL NOT require the API key (a new toolset, or an existing toolset being switched to API Key
with login, still does). Typing it then makes the save follow with a login; leaving it empty saves the
configuration without a login, and the toolset stays logged out until the user logs in. The
Log In action SHALL always require the key. The API key input is rendered only in the "with
login" mode.

#### Scenario: Missing key header
- **WHEN** API Key auth is selected with login and the key header name is empty
- **THEN** the system shows a required error for the key header and blocks the save

#### Scenario: Saving an existing toolset without a key
- **WHEN** a user edits an existing API Key toolset that has login enabled and is logged out, and saves without entering a key
- **THEN** the configuration is saved without a login attempt and without an API-key error

#### Scenario: Switching an existing toolset to API Key with login requires the key
- **WHEN** a user switches an existing toolset that was saved without API Key login to API Key with login and leaves the API key empty
- **THEN** the system shows a required error for the API key and blocks the save

#### Scenario: A new toolset requires the key
- **WHEN** a user creates an API Key toolset with login enabled and leaves the API key empty
- **THEN** the system shows a required error for the API key and blocks the save

### Requirement: OAuth credential fields
When OAuth auth is selected with config, the system SHALL allow entering client id, client
secret, authorization endpoint, token endpoint, scopes, and resource, and SHALL require client id, client
secret, authorization endpoint, and token endpoint before saving or triggering the login, except
that client secret is not required when the
editor was opened to edit a toolset that was already saved with OAuth-with-config credentials
(i.e. the editor's route carries an existing toolset id) — Core never returns a stored client
secret, so re-entering it is not required to log in again with the already-stored value. The
required-field indicator on the Client Secret input and the login-button gating condition SHALL
derive from this same "editing an already-saved toolset" state (`isEditMode`, i.e. a non-empty
route `toolsetId`), not from whether the toolset has merely acquired a persisted draft id during
the current create flow (e.g. from an earlier "Log in" persist).

The Resource field carries the RFC 8707 `resource` indicator (`ToolsetAuthFormData.resource` in
`libs/toolset-editor/src/models/toolset-form.ts`). It SHALL be rendered by `AuthSection` only for
OAuth with config (`WithLogin.WithConfig`), after Scopes, and SHALL NOT be rendered for "With
Login" (dynamic registration), API Key, or None — DIAL Core rejects a supplied `resource` for those.
It is optional. A non-blank value SHALL be an absolute URI (a scheme, `:` and at least one more
character; it parses with `new URL`) with no `#fragment`, no whitespace and at most 2048 characters
— the same rule chat-api's `OAUTH_RESOURCE_PATTERN` and length cap enforce, so the editor never lets
through a value the save would reject; otherwise the field shows "Enter an absolute URI without a fragment"
and blocks the save and the login, exactly like the endpoint errors. The check SHALL live in
`libs/toolset-editor/src/utils/toolsets.ts` and be used both by the `ToolsetEditor` error surfacing
and by `isToolsetAuthValid`. The field, its label, placeholder and error SHALL follow the same
`Input` wiring as the token endpoint (`labelProps`, `error`, `invalid`, `disabled` while saving), so
the error is announced through the control's `aria-describedby`; it adds no new keyboard handling.
Direction impact: none beyond the existing form column — the value is a URI and inherits the form's
logical layout.

Labels, all optional with English defaults in the lib and filled with `t()` by `apps/chat`
(`ToolsetApplicationEditor`):

| Lib prop                                      | Default                                   | i18n key                                     |
| --------------------------------------------- | ----------------------------------------- | -------------------------------------------- |
| `AuthSectionLabels.resourceLabel`             | `'Resource'`                              | `toolsetEditor.auth.resourceLabel`           |
| `AuthSectionLabels.resourcePlaceholder`       | `'Enter resource URI'`                    | `toolsetEditor.auth.resourcePlaceholder`     |
| `ToolsetEditorValidationLabels.resourceInvalid` | `'Enter an absolute URI without a fragment'` | `toolsetEditor.auth.resourceInvalid`      |

The host maps the field both ways in `apps/chat/src/utils/toolsets.ts`: `authSettingsDtoToForm`
reads `authSettings.resource` (empty string when absent), and `formToToolsetBody` sends it only for
OAuth with config — the trimmed value when non-blank; when blank, `''` on update (DIAL Core clears
the stored value) and nothing on create (DIAL Core may resolve it from the server's Protected
Resource Metadata). For every other auth type and login mode the body carries no `resource`.

#### Scenario: Missing OAuth client credentials
- **WHEN** OAuth auth with config is selected and client id or client secret is empty
- **THEN** the system shows required errors for the missing field(s) and blocks the login

#### Scenario: Missing OAuth endpoints
- **WHEN** OAuth auth with config is selected and the authorization endpoint or token endpoint is
  empty
- **THEN** both endpoint inputs are marked required, the system shows "Authorization endpoint is
  required" / "Token endpoint is required" for the missing field(s), and blocks the save and the
  login; a non-empty value that is not an `http(s)` URL shows "Enter a valid http(s) URL" instead

#### Scenario: Client secret required while creating a new toolset
- **WHEN** a user is creating a new toolset (the editor was not opened with an existing toolset
  id in its route) and selects OAuth with login & config, even after the in-progress draft has
  been persisted and acquired an id
- **THEN** the Client Secret field is marked required and the Log In button stays disabled until
  a client secret is entered

#### Scenario: Client secret optional when re-logging in on an already-saved toolset
- **WHEN** a user opens the editor to edit a toolset that was already saved with OAuth
  with-login-&-config credentials (the editor's route carries that toolset's id)
- **THEN** the Client Secret field is not marked required and the Log In button can become
  enabled without a client secret value, provided the other required fields (client id,
  authorization endpoint, token endpoint) are filled in with valid values

#### Scenario: Resource field shown only for static registration
- **WHEN** OAuth is selected with "With Login & Config"
- **THEN** a Resource input is rendered after Scopes, without a required marker
- **WHEN** OAuth is selected with "With Login", or API Key or None is selected
- **THEN** no Resource input is rendered

#### Scenario: Invalid resource blocks save and login
- **WHEN** the Resource field holds `mcp.notion.com/mcp` (relative) or
  `https://mcp.notion.com/mcp#tools` (fragment)
- **THEN** the field shows "Enter an absolute URI without a fragment", the save is blocked, and the
  Log In button stays disabled

#### Scenario: Blank resource is valid
- **WHEN** the Resource field is empty or whitespace only
- **THEN** no Resource error is shown and the remaining OAuth fields alone decide whether save and
  login are allowed

#### Scenario: Stored resource round-trips
- **WHEN** the editor opens a static OAuth toolset whose stored `authSettings.resource` is
  `https://mcp.notion.com/mcp` and the user saves without touching the field
- **THEN** the field shows `https://mcp.notion.com/mcp` and the update body carries
  `authSettings.resource: "https://mcp.notion.com/mcp"`

#### Scenario: Clearing the resource removes it
- **WHEN** the user clears the Resource field of a saved static OAuth toolset and saves
- **THEN** the update body carries `authSettings.resource: ""`, not an omitted field

#### Scenario: Blank resource on create is omitted
- **WHEN** a new static OAuth toolset is created with the Resource field empty
- **THEN** the create body's `authSettings` has no `resource` key

#### Scenario: Dynamic registration never sends resource
- **WHEN** a toolset is saved with OAuth "With Login", even if its form state carries a `resource`
  read from DIAL Core
- **THEN** the body's `authSettings` has no `resource` key

### Requirement: Login mode selection
For API Key and OAuth, the system SHALL offer login-mode radios backed by the `WithLogin` enum
(`with-login`, `without-login`, `with-config`) that determine which credential fields are
required and whether a login is triggered. API Key offers "With login" (`with-login`) and
"Without login" (`without-login`); OAuth offers "Standard login" (`with-login`, DIAL Core
dynamic client registration) and "Custom login" (`with-config`, "with login & config") and has
no without-login option. Saving the editor triggers a post-save login only for API Key in
`with-login` mode when an API key was entered (`onPostSaveLogin`); an OAuth login is started
only from the "Log in" button.

#### Scenario: Without login mode
- **WHEN** a user selects "Without login" for API Key auth
- **THEN** the configuration can be saved without submitting credentials and without
  triggering a login, and no "Log in" button is shown

#### Scenario: Switching to OAuth defaults to standard login
- **WHEN** a user switches the authentication type to OAuth
- **THEN** the login mode becomes "with login" (DIAL Core dynamic client registration), so no client
  configuration fields are required, and "with login & config" is used only when the user selects
  it explicitly

#### Scenario: Reopen an OAuth toolset with dynamic client registration
- **WHEN** the editor loads a saved OAuth toolset that Core marks as dynamically registered
- **THEN** the login mode is restored as "with login", even though the returned OAuth settings
  contain the dynamically assigned client ID and endpoints

#### Scenario: Reopen an OAuth toolset with manual client configuration
- **WHEN** the editor loads a saved OAuth toolset that Core marks as not dynamically registered
- **THEN** the login mode is restored as "with login & config"

### Requirement: Persist unsaved changes before login
Clicking "Log in" (API Key or OAuth) SHALL first persist any unsaved editor changes — creating
the toolset if it has no id yet, or updating it if the form has changed since it was last
persisted — through the editor's `persistFormIfChanged` (exposed to `AuthSection` as
`onEnsureSaved`), which uses the same host `onPersist` create/update call as the Save action
and records a newly created id as the editor's draft toolset id. If the form has
not changed since it was last persisted, no create/update request SHALL be sent. If persisting
fails, the system SHALL show an error notification and SHALL NOT proceed to submit credentials
or open the OAuth authorization popup, so login never runs against a stale endpoint or
authentication configuration. The persist step SHALL return the toolset id it just resolved
(the newly created id, the updated id, or the already-persisted id when nothing changed), and
every subsequent call in the same login attempt — initiating the OAuth popup, re-checking
sign-in status after a Cancelled OAuth result, and the API-key login request — SHALL use that
returned id rather than any toolset id value captured before the persist step ran, so the very
first login for a brand-new toolset targets the id that was just created instead of an empty or
stale id.

#### Scenario: Log in persists unsaved endpoint/auth changes first
- **WHEN** a user edits the endpoint or authentication fields in the Setup section without
  saving, then clicks "Log in"
- **THEN** the system updates the toolset with the current form values before submitting
  credentials or opening the OAuth authorization popup

#### Scenario: Log in sends no request when nothing changed
- **WHEN** a user clicks "Log in" without having changed anything since the toolset was last
  persisted
- **THEN** the system sends no create/update request and proceeds directly to login

#### Scenario: Login is blocked when persisting fails
- **WHEN** persisting unsaved changes before login fails
- **THEN** the system shows an error notification and does not submit credentials or open the
  OAuth authorization popup

#### Scenario: First login for a brand-new toolset uses the freshly created id
- **WHEN** a user fills in a new toolset's settings and clicks "Log in" for the very first time,
  before the toolset has ever been persisted
- **THEN** the persist step creates the toolset and the login call (OAuth popup initiation or
  API-key login request) uses the id the create call just returned, not an empty or otherwise
  stale id, so the very first click succeeds

### Requirement: OAuth redirect and callback handshake

For OAuth login with config, the system SHALL save the OAuth configuration (Editor) or use the
already-configured toolset (Catalog), persist the redirect state (`toolsetId`,
`credentialsLevel`, `redirectUri`, the flow's `state`, `resourceKind`, and the optional
`offlineUsageConsent`) into the popup's own `sessionStorage` while it is still same-origin
`about:blank`, and open the provider authorization URL in a new
browser window/tab rather than navigating the current page away. `credentialsLevel` SHALL be an
explicit, caller-supplied value — for the Toolset Editor, the level resolved from the toolset's
id (`USER` for a `public`-bucket toolset, `GLOBAL` otherwise, the same rule as the Catalog's direct
login and the sign-in dialog); `USER` or `GLOBAL` for a Catalog-initiated login, as
`catalog-toolset-credentials` defines. The
authorize URL SHALL include `code_challenge`/`code_challenge_method` query parameters when the
toolset's stored OAuth configuration includes them. A shared callback route, loaded inside that
new window, SHALL read the persisted state and complete login by submitting the authorization
`code`, `redirectUri`, and the stored `credentialsLevel`, then post the outcome to the opener over
the flow's `BroadcastChannel` and write the same non-secret outcome into the callback popup's
same-origin URL. The callback SHALL remove the OAuth authorization code from its URL, repeat the
channel result until the opener acknowledges it, and close itself after acknowledgement. The
opener SHALL continue listening when cross-origin navigation makes its retained `WindowProxy`
appear closed while the opener is in the background, consume either the channel result or the
popup URL marker, and acknowledge the result before refreshing status. The opener SHALL keep the
flow's `BroadcastChannel` open long enough for that acknowledgement to be delivered, closing it no
earlier than the next macrotask after posting — closing the channel in the same tick as the post
discards the acknowledgement, which strands a callback popup whose `WindowProxy` was severed, the
one case the acknowledgement exists to cover. A popup SHALL be treated
as manually cancelled only after focus returns to the opener and the popup reference reads closed
(on that focus, or on one re-check 250 ms after it while the opener keeps focus), when the initiating
surface stops the flow, or after the pending flow timeout. Therefore, a completed login cannot be mistaken for
manual cancellation and the handoff requires no delay timer. The popup result URL SHALL NOT
contain the OAuth authorization code or credentials. The environment SHALL serve Chat with
`Cross-Origin-Opener-Policy: same-origin-allow-popups`, not Helmet's `same-origin` default, so
navigation to an external OAuth provider does not sever the opener's popup reference and make an
active login appear manually cancelled; the popup SHALL still clear its own `window.opener`
before external navigation. The page that initiated login (Toolset Editor or Catalog) SHALL
never be navigated away and, after receiving a successful result, SHALL show a success
notification and refetch the shared toolset list so the updated authentication status is visible
without a second login attempt or page reload.

For the Toolset Editor's "With Login" OAuth mode specifically (no manually configured client),
where the `clientId`/`authorizationEndpoint` are assigned by DIAL Core's dynamic client
registration during create/update rather than entered by the user, the system SHALL open the
same-origin placeholder popup synchronously in the click handler (before any asynchronous work),
then, after the persist-before-login step resolves the toolset id, fetch that toolset's current
`authSettings` and use the Core-issued `clientId`/`authorizationEndpoint` from that fetch — not
the pre-save form state, which does not carry them — to build the authorize URL and navigate the
already-open popup. If the manually configured client fields are already present in the editor's
form state (the "with login & config" mode, or an already-saved toolset being re-logged-in),
the system SHALL continue to build the authorize URL directly from that form state without an
extra fetch.

#### Scenario: Initiate OAuth login from the editor

- **WHEN** a user clicks "Log in" in the Toolset Editor's Setup section for an OAuth toolset in a
  non-public bucket (saving the editor does not start an OAuth login)
- **THEN** the system stores redirect state with `credentialsLevel: GLOBAL`, opens the provider
  authorization URL in a new window/tab, and the editor tab remains on its current page

#### Scenario: Initiate OAuth login from the editor for a public toolset

- **WHEN** a user clicks "Log in" in the Toolset Editor's Setup section for an OAuth toolset in the
  `public` bucket
- **THEN** the system stores redirect state with `credentialsLevel: USER`, and the result check
  that follows a cancelled-looking popup reads the status of that same level

#### Scenario: Initiate OAuth login from the Catalog at USER level

- **WHEN** a user clicks "Log in" for an OAuth toolset in the Catalog Details Panel in a section
  scoped to `USER`
- **THEN** the system stores redirect state with `credentialsLevel: USER`, opens the provider
  authorization URL in a new window/tab, and the Catalog tab remains on its current page

#### Scenario: Initiate OAuth login from the Catalog at GLOBAL level

- **WHEN** an admin clicks "Log in" in the "Organization credentials" row
  (`catalog.details.credentials.organizationLabel`) of an OAuth toolset in the Catalog Details
  Panel
- **THEN** the system stores redirect state with `credentialsLevel: GLOBAL`, opens the provider
  authorization URL in a new window/tab, and the Catalog tab remains on its current page

#### Scenario: Authorize URL includes PKCE parameters when configured

- **WHEN** the toolset's stored OAuth configuration includes a `code_challenge` and
  `code_challenge_method`
- **THEN** the authorize URL includes both as query parameters

#### Scenario: Complete OAuth callback and report the result

- **WHEN** the provider redirects back to the callback route inside the window opened for
  login
- **THEN** the system reads the stored redirect state, calls the login endpoint with the code,
  redirect URI, and the stored `credentialsLevel`, removes the authorization code from the popup
  URL, writes the non-secret outcome into that URL, and repeats it over the flow's
  `BroadcastChannel` until the opener acknowledges consumption, after which the callback closes
  itself

#### Scenario: Callback popup shows the flow status

- **WHEN** the callback popup is exchanging the code, or has reported an outcome the opener has not
  yet acknowledged
- **THEN** the popup announces a polite in-progress status while the exchange runs, then shows
  either a success status or an error alert with a translated failure reason, each with a Close
  button that closes the popup

#### Scenario: External provider navigation preserves popup tracking

- **WHEN** the OAuth popup navigates from Chat to a cross-origin identity provider
- **THEN** Chat's `same-origin-allow-popups` COOP policy keeps the popup reference observable by
  the opener, while the popup's cleared `window.opener` prevents the provider from navigating the
  Chat tab

#### Scenario: Opener recovers a result after the channel event is missed

- **WHEN** the callback wrote its result into the popup URL, but the opener did not receive the
  first `BroadcastChannel` event
- **THEN** the callback repeats the result, while the opener can also read it from the same-origin
  popup URL; after consuming either copy, the opener acknowledges the result, resolves the login
  outcome, and refreshes the toolset status

#### Scenario: Popup reference is severed during cross-origin navigation
- **WHEN** the OAuth provider navigation makes the opener's retained popup reference report
  `closed` while the OAuth window remains open
- **THEN** the opener keeps the flow channel active, consumes and acknowledges the callback
  result, and the callback closes its own window

#### Scenario: Acknowledgement reaches a callback whose popup reference was severed

- **WHEN** the opener consumes a result and posts its acknowledgement on the flow's
  `BroadcastChannel`
- **THEN** the channel remains open past the current tick so the acknowledgement is delivered, and
  the callback popup closes itself on receiving it — even when the opener's `WindowProxy` was
  severed and it could not close the popup directly

#### Scenario: User manually closes the OAuth popup
- **WHEN** the popup is closed without a result and focus returns to the initiating tab
- **THEN** the system resolves the login flow as cancelled without showing an error notification

#### Scenario: Successful OAuth login refreshes the initiating page

- **WHEN** the opener receives a successful OAuth login result
- **THEN** it shows a success notification and refetches the shared toolset list so the updated
  authentication status is immediately available in the initiating tab

#### Scenario: Callback without stored state

- **WHEN** the callback route is reached with no valid stored redirect state
- **THEN** the system does not attempt a login, reports a `missing-redirect-state` failure
  through the popup URL (and the flow channel when a `state` is known), and closes the window

#### Scenario: First login for a brand-new dynamically-registered toolset succeeds

- **WHEN** a user creates a new toolset, selects OAuth "With Login" (no manually configured
  client), and clicks "Log in" for the very first time
- **THEN** the system opens a placeholder popup synchronously, persists the new toolset, fetches
  its Core-issued `authSettings`, builds the authorize URL from the fetched `clientId`/
  `authorizationEndpoint`, and navigates the already-open popup to it instead of showing "Failed
  to log in"

#### Scenario: Manually configured OAuth client skips the extra fetch

- **WHEN** a user logs in via OAuth "With Login & Config" (client id/secret entered manually), or
  clicks "Log in" again on an already-saved OAuth toolset
- **THEN** the system builds the authorize URL directly from the editor's current form state
  without fetching the toolset again first

### Requirement: Logged-in state and logout
When a toolset is logged in at a credentials level, the system SHALL disable the
authentication type selector and credential fields and SHALL offer a Log out action guarded
by a confirmation dialog that revokes the credentials on confirm and shows a success
notification. On a successful logout, the system SHALL also refetch the shared toolset list,
matching the refresh that already happens on a successful login, so a toolset card's credential
badge outside the editor (e.g. in the Catalog) reflects the logged-out status without requiring
an unrelated navigation or page refresh first.

"Disabling the authentication type selector" here and in the saving requirement below means
the type cannot be changed: every non-selected segment of the `SegmentedControl` is disabled,
while the selected segment stays enabled and checked so the current type remains perceivable
and focusable rather than being rendered as dimmed, disabled content.

#### Scenario: Disabled fields when logged in
- **WHEN** the loaded toolset is already logged in
- **THEN** every non-selected auth type segment and the credential fields are disabled and only
  Log out is active
- **AND** the selected auth type segment stays enabled and checked, and activating it does not
  change the authentication type

#### Scenario: Confirm logout
- **WHEN** a user clicks Log out and confirms the dialog
- **THEN** the system calls the logout endpoint to revoke the credentials, closes the confirm
  dialog, shows a success notification, and refetches the shared toolset list

#### Scenario: Cancel logout
- **WHEN** a user clicks Log out and cancels the dialog
- **THEN** no logout request is sent and the logged-in state is unchanged

#### Scenario: Logout failure
- **WHEN** the logout endpoint call fails
- **THEN** the system shows an error notification, the logged-in state is unchanged, and the
  shared toolset list is not refetched

#### Scenario: Catalog badge reflects a logout performed from the Editor
- **WHEN** a user logs out of a toolset from the Toolset Editor's Auth section and then navigates
  to the Catalog
- **THEN** the toolset's card badge shows the logged-out credential status without requiring a
  separate refresh action

### Requirement: Auth section disabled while saving
The authentication section SHALL be disabled while a save is in progress to prevent a race
between the saving state and authentication-type changes.

#### Scenario: Saving disables auth controls
- **WHEN** a save is in progress
- **THEN** every non-selected authentication type segment and the credential fields are
  disabled until the save completes, while the selected segment stays enabled and checked

### Requirement: QuickApps toolset login relay via postMessage

The embedded QuickApps iframe (`AppEditorIframe.tsx`, `/apps-editor`) SHALL be able to request a
toolset login by sending `window.parent.postMessage({ type: 'REQUEST_TOOLSET_LOGIN', toolsetId }, hostOrigin)`
carrying only the raw toolset id, with no OAuth client configuration. The host SHALL normalize the
id to its single-encoded form before using it in any backend call (via `normalizeToolsetId`, which
decodes then re-applies `encodeToolsetId` per `/`-separated segment, so an id the iframe already
encoded is not double-escaped), resolve the credentials level with `resolveToolsetCredentialsLevel`
(`USER` for a `public`-bucket toolset, `GLOBAL` otherwise), fetch the toolset's stored OAuth
configuration itself (`getToolset`), open the OAuth popup, drive the existing login handshake
(`navigateToolsetOAuthPopup` + `waitForToolsetOAuthResult`, the same
`sessionStorage`/`BroadcastChannel`/callback-route machinery the Toolset Editor's Log In button
already uses, unchanged), and post the outcome back to the iframe as
`{ type: 'TOOLSET_LOGIN_RESULT', toolsetId, success, credentialsLevel?, reason?, credentials? }` —
`toolsetId` in the result SHALL be the original raw id as sent by the iframe, not the encoded form.
Failure `reason` values are `popup-blocked`, `toolset-fetch-failed`, `not-oauth`,
`invalid-config`, `cancelled`, or the handshake's own failure reason. Messages from an origin
other than the iframe's own `editorUrl` origin, or whose `event.source` is not the iframe's
`contentWindow`, or that carry no non-empty string `toolsetId`, SHALL be ignored.

#### Scenario: Successful OAuth login requested from QuickApps
- **WHEN** the QuickApps iframe posts `REQUEST_TOOLSET_LOGIN` with a `toolsetId` for a toolset
  configured for OAuth
- **THEN** the host opens the OAuth popup, completes the login, and posts
  `TOOLSET_LOGIN_RESULT` with `success: true`, the resolved `credentialsLevel`, and refreshed
  `credentials` reflecting the new signed-in status

#### Scenario: Raw id with reserved characters is encoded before any backend call
- **WHEN** the requested `toolsetId` contains characters the toolsets API does not accept raw
  (e.g. a literal space)
- **THEN** the host percent-encodes each `/`-segment of the id (without double-encoding an
  already-encoded segment) before calling `getToolset` or initiating the OAuth popup, and echoes
  the original `toolsetId` exactly as received back in the result message

#### Scenario: Browser blocks the login popup
- **WHEN** the host's popup-open call is blocked by the browser
- **THEN** the host posts `TOOLSET_LOGIN_RESULT` with `success: false` and
  `reason: 'popup-blocked'` without calling `getToolset`

#### Scenario: Requested toolset does not use OAuth
- **WHEN** the resolved toolset's authentication type is not OAuth
- **THEN** the host closes the already-opened popup and posts `TOOLSET_LOGIN_RESULT` with
  `success: false` and `reason: 'not-oauth'`

#### Scenario: Toolset lookup fails
- **WHEN** fetching the toolset's stored auth configuration fails
- **THEN** the host closes the already-opened popup and posts `TOOLSET_LOGIN_RESULT` with
  `success: false` and `reason: 'toolset-fetch-failed'`

#### Scenario: Login result lost to a popup-close race is recovered
- **WHEN** the OAuth popup reports `Cancelled` (e.g. it closed before its success message was
  delivered) but a subsequent lookup of the toolset shows the user-level status as signed in
- **THEN** the host posts `TOOLSET_LOGIN_RESULT` with `success: true` instead of a false failure

#### Scenario: Message from an unexpected origin is ignored
- **WHEN** a `message` event's `origin` does not match the iframe's own `editorUrl` origin
- **THEN** the host does not process it as a `REQUEST_TOOLSET_LOGIN`

### Requirement: QuickApps toolset logout relay via postMessage

The embedded QuickApps iframe SHALL be able to request a toolset logout by sending
`{ type: 'REQUEST_TOOLSET_LOGOUT', toolsetId }`. Unlike login, the host SHALL call the logout
endpoint directly (no popup, no OAuth round-trip, and no `authenticationType` in the body) using
the normalized id (`normalizeToolsetId`) and the credentials level from
`resolveToolsetCredentialsLevel` (`USER` for a `public`-bucket toolset, `GLOBAL` otherwise), then
post `{ type: 'TOOLSET_LOGOUT_RESULT', toolsetId, success, credentialsLevel?, reason?, credentials? }`
back to the iframe, with `toolsetId` again echoed as the original raw id.

#### Scenario: Successful logout requested from QuickApps
- **WHEN** the QuickApps iframe posts `REQUEST_TOOLSET_LOGOUT` with a `toolsetId`
- **THEN** the host calls the logout endpoint with the encoded id and the resolved credentials
  level, and posts `TOOLSET_LOGOUT_RESULT` with `success: true`, that `credentialsLevel`, and
  refreshed `credentials`

#### Scenario: Logout call fails
- **WHEN** the logout endpoint call rejects
- **THEN** the host posts `TOOLSET_LOGOUT_RESULT` with `success: false` and
  `reason: 'logout-failed'`

#### Scenario: Message from an unexpected origin is ignored
- **WHEN** a `message` event's `origin` does not match the iframe's own `editorUrl` origin
- **THEN** the host does not process it as a `REQUEST_TOOLSET_LOGOUT`

### Requirement: Logout resolves authentication type server-side when omitted

`POST /api/v1/toolsets/{toolsetName}/logout` SHALL accept a request body that omits
`authenticationType`. When omitted, the server SHALL resolve it by looking up the toolset's own
stored authentication type (the same lookup `GET /api/v1/toolsets/{toolsetName}` performs)
before revoking credentials, so a caller that only knows a toolset id does not need a prior
lookup call of its own. When the resolved (or explicitly supplied) authentication type is
neither `API_KEY` nor `OAUTH`, the request SHALL fail with `400 Bad Request`.

#### Scenario: Logout without authenticationType succeeds for a known toolset
- **WHEN** a logout request omits `authenticationType` for a toolset stored with OAuth
  authentication
- **THEN** the server resolves the authentication type from the stored toolset and completes
  the logout

#### Scenario: Logout without authenticationType fails for an unsupported stored type
- **WHEN** a logout request omits `authenticationType` and the stored toolset's authentication
  type is `NONE`
- **THEN** the server responds `400 Bad Request`

#### Scenario: Logout without authenticationType for a bucketless platform toolset
- **WHEN** an authenticated user requests logout for `NS_toolset_1097_test`, omits
  `authenticationType`, and the platform toolset has stored API-key authentication
- **THEN** the server resolves its authentication type through the toolset lookup and
  revokes credentials with `authenticationType: API_KEY` and
  `url: "NS_toolset_1097_test"`, without requiring a bucket

#### Scenario: Explicit authenticationType is honored without a lookup
- **WHEN** a logout request includes `authenticationType`
- **THEN** the server uses the supplied value directly and does not perform the stored-toolset
  lookup

### Requirement: API-key login success feedback and refresh

When an API-key login succeeds, the system SHALL show a success notification and refetch the
shared toolset list, matching the behavior of a successful OAuth login, regardless of whether
the login was initiated from the Toolset Editor's Auth section or the Catalog Details Panel.

#### Scenario: API-key login success notification in the Toolset Editor
- **WHEN** a user submits a valid API key in the Toolset Editor's Auth section and the login
  request succeeds
- **THEN** the system shows a success notification, marks the toolset as logged in, and refetches
  the shared toolset list

### Requirement: Saved OAuth client secret hint in edit mode

When the editor is opened to edit an already-saved toolset (`isEditMode`) with OAuth "Custom login" (`with-config`) selected, and the loaded toolset carries `authSettings.clientSecretHint`, the Client secret input SHALL stay empty and SHALL show the hint masked as six asterisks followed by the hint (e.g. `******d4c6`) as its placeholder, with the caption `Leave empty to keep the saved secret.` as the input's accessible description. The masked value SHALL be shown only while the user has typed no new secret; as soon as the field has a value, the regular placeholder and no "keep" caption apply. The hint SHALL NOT be shown in create mode, on the "Standard login" mode, or for API-key toolsets.

Saving or logging in with the field left empty SHALL send no `clientSecret` (unchanged from the existing `isEditMode` rule of "OAuth credential fields"), so DIAL Core keeps the stored secret. The hint SHALL never be sent as, or in place of, the client secret.

The host maps the hint from `DialToolsetDto.authSettings.clientSecretHint` into `ToolsetAuthFormData.clientSecretHint` in `authSettingsDtoToForm` (`apps/chat/src/utils/toolsets.ts`); `formToToolsetBody` builds `clientSecret` only from `ToolsetAuthFormData.clientSecret`. The caption is localised through the new i18n key `toolsetEditor.auth.clientSecretKeepCaption` (`ToolsetEditorI18nKeys.ClientSecretKeepCaption`), passed by `ToolsetApplicationEditor` as `labels.settings.auth.clientSecretKeepCaption`; the masked placeholder carries no translatable text. RTL impact: none — the masked value is direction-neutral and no directional icon is added. Not gated behind `ENABLED_FEATURES`.

#### Scenario: Editing a toolset with a saved secret shows the masked hint

- **GIVEN** a saved OAuth "Custom login" toolset whose `GET /api/v1/toolsets/{toolsetName}` response has `authSettings.clientSecretHint: "d4c6"`
- **WHEN** the user opens it in the toolset editor
- **THEN** the Client secret input is empty, its placeholder is `******d4c6`, and it is described by `Leave empty to keep the saved secret.`

#### Scenario: Leaving the field empty keeps the stored secret

- **GIVEN** the editor shows the masked hint
- **WHEN** the user saves without typing a client secret
- **THEN** the `PATCH /api/v1/toolsets/{toolsetName}` body has no `authSettings.clientSecret` and no `clientSecretHint`

#### Scenario: Typing a new secret replaces the hint display

- **GIVEN** the editor shows the masked hint
- **WHEN** the user types a new client secret
- **THEN** the hint placeholder and the "keep" caption are no longer shown, and saving sends the typed value as `clientSecret`

#### Scenario: No hint available

- **GIVEN** the loaded toolset has no `authSettings.clientSecretHint`
- **WHEN** the user opens it in the editor
- **THEN** the Client secret input renders with the regular `Enter client secret` placeholder and no "keep" caption, exactly as before

### Requirement: Editor OAuth login uses the stored resource
The toolset editor's OAuth login SHALL build the authorize URL with the same `resource` DIAL Core
will send on the token exchange (`apps/chat/src/hooks/toolsets/useToolsetEditorOAuthLogin.ts`).
For "With Login & Config" with a non-blank Resource field, the form value is that value and the
existing flow is unchanged. When the Resource field is blank, DIAL Core may have resolved a value
from the server's Protected Resource Metadata during the save, so the hook SHALL open the popup
synchronously first (as the dynamic-registration branch does), persist the toolset through
`ensureSaved`, read the stored auth settings through `fetchToolsetAuthSettings`, and navigate the
popup with the form's settings plus the stored `resource`. It SHALL report only `{ resource }` back
to the editor in the outcome's `auth`, so the Resource field shows the resolved value — the stored
settings carry no client secret, so merging all of them would clear the one the user typed. A failed fetch closes the popup and reports
`ToolsetOAuthLoginStatus.Failed` with the trace id, as the dynamic branch does. The dynamic
registration branch already navigates with the fetched settings and so carries the stored
`resource` through the shared authorize-URL builder.

#### Scenario: Blank field, server publishes metadata
- **WHEN** a user saves a static OAuth toolset for `https://mcp.notion.com/mcp` with the Resource
  field blank and clicks Log In, and DIAL Core stored `resource: "https://mcp.notion.com/mcp"`
- **THEN** the popup opens before any network call and is navigated to an authorize URL carrying
  `resource=https%3A%2F%2Fmcp.notion.com%2Fmcp`, and the Resource field then shows that value

#### Scenario: Filled field skips the extra read
- **WHEN** the Resource field holds a value and the user clicks Log In
- **THEN** no stored-settings read happens and the authorize URL carries the form's value

#### Scenario: Stored-settings read fails
- **WHEN** the Resource field is blank and reading the saved toolset fails
- **THEN** the popup closes and the editor reports a failed login with the request's trace id
