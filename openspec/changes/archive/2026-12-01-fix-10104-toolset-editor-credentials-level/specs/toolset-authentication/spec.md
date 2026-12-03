# Spec Delta

## MODIFIED Requirements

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
as manually cancelled only after focus returns to the opener and the popup reference remains
closed, or after the pending flow timeout. Therefore, a completed login cannot be mistaken for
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
