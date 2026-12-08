# chat-hooks-oauth-popup-flow Specification

## Purpose

The OAuth authorization-code popup flow published from `@epam/ai-dial-chat-hooks`'s
`oauth/` module: authorize-URL construction, opening the popup and handing the redirect
state to it, the redundant completion handshake that resolves success/failure/cancellation,
and the shared enums and models those signatures use. The module knows no application
route, context, or transport — the callback path and every other host-owned detail is
supplied by the caller.

## Requirements

### Requirement: Host-agnostic OAuth popup module

`@epam/ai-dial-chat-hooks` SHALL publish the OAuth authorization-code popup flow from a new
`libs/chat-hooks/src/oauth/` module: `buildToolsetAuthorizeUrl`, `openToolsetOAuthPopup`,
`navigateToolsetOAuthPopup`, `initiateOAuthLogin`, `waitForToolsetOAuthResult`,
`getToolsetOAuthChannelName`, `encodeToolsetId`, `decodeToolsetId`, and `isPublicToolsetId`, together
with the enums and models their signatures require (the module additionally exports
`getToolsetRedirectUri`, `normalizeToolsetId`, `resolveToolsetCredentialsLevel`,
`selectToolsetAuthStatus`, and the `useToolsetLogin` / `useOAuthCallbackCompletion` hooks), both
from the package root and from the `@epam/ai-dial-chat-hooks/oauth` subpath entry. The module SHALL NOT import routing, app
contexts, auth/session/cookies, environment variables, feature flags, i18n, or any
`apps/chat/src/server-api` module, per `AGENTS.md` §Library isolation.

#### Scenario: Module boundary holds

- **WHEN** the `oauth/` module is built
- **THEN** it imports only browser APIs, `react` (for its two hooks), `@epam/ai-dial-chat-shared`,
  `@epam/ai-dial-chat-api-client` types, and chat-hooks' own host-agnostic
  `shared/toolset-login-events` module — no host routing, context, storage-key, i18n, or
  `server-api` import appears anywhere in the module

#### Scenario: Duplicate helper is retired

- **WHEN** `isPublicToolsetId` is published from `oauth/`
- **THEN** the private duplicate in `libs/chat-hooks/src/catalog/map-entity-details-to-catalog.ts` is
  deleted and that file imports the shared one instead

### Requirement: Callback route path is supplied by the host

The lib SHALL NOT know any application route. Every function that needs the OAuth callback location
SHALL accept it as a caller-supplied `callbackPath` string: `getToolsetRedirectUri(callbackPath)`
resolves it against `window.location.origin`, and the popup-URL result reader compares the popup's
pathname against the `callbackPath` its caller passed.

#### Scenario: Redirect URI resolves against the supplied path

- **WHEN** a host calls the authorize-URL builder with its own callback path
- **THEN** the `redirect_uri` query parameter is `` `${window.location.origin}${callbackPath}` ``

#### Scenario: Result reader matches only the caller's route

- **WHEN** the opener polls the popup URL for a completion marker
- **THEN** it treats the URL as a result only when the pathname equals the `callbackPath` that flow
  was started with, and ignores same-origin URLs on any other path

#### Scenario: Host with two callback routes

- **WHEN** an application serves more than one callback route
- **THEN** each flow passes the route it actually opened, and the lib contains no knowledge that
  multiple callback routes exist

### Requirement: Authorize-URL construction

`buildToolsetAuthorizeUrl(auth, redirectUri, state)` SHALL return an authorization-code URL carrying
`response_type=code`, `client_id`, `redirect_uri`, `state`, and — when present on the supplied auth
settings — `code_challenge`, `code_challenge_method`, a space-joined `scope`, and the RFC 8707
`resource` indicator. It SHALL return
`null` rather than throw for a configuration that cannot produce a valid URL. The `state` value SHALL
be generated per flow by the caller-facing entry points and SHALL double as the flow id.

The authorization endpoint SHALL use the `http:` or `https:` scheme; any other scheme (such as
`javascript:` or `data:`) SHALL yield `null` so it never reaches the popup. Plain `http:` SHALL be
accepted for any host, matching the endpoints DIAL Core stores (issue #9311).

`resource` comes from `ToolsetOAuthSettings.resource` (`ExternalServiceOAuthSettings` is an alias
of the same type), which carries DIAL Core's stored `auth_settings.resource`.
The builder SHALL add it trimmed, as one `resource` query parameter, when it is non-blank, and SHALL
omit the parameter otherwise. It SHALL NOT validate or rewrite the value — DIAL Core validated it on
save and sends the same value on the token exchange, and the two legs must match. A server that
enforces RFC 8707 on both legs rejects the exchange with `invalid_target` when the authorize leg
lacks it (issue #9682, epam/ai-dial-core#2218).

#### Scenario: Complete configuration

- **WHEN** the auth settings carry a `clientId` and an `https:` `authorizationEndpoint`
- **THEN** the returned URL carries `response_type=code`, that client id, the redirect URI, and the
  generated state

#### Scenario: Unusable configuration returns null

- **WHEN** `clientId` or `authorizationEndpoint` is absent, blank, unparseable, or uses a protocol
  other than `http:`/`https:`
- **THEN** the builder returns `null` and no exception escapes

#### Scenario: Plain-HTTP authorization endpoint is accepted

- **WHEN** the authorization endpoint uses `http:`, on any host
- **THEN** the builder returns a URL, so the OAuth flow starts as it does for `https:`

#### Scenario: PKCE and scopes forwarded when present

- **WHEN** the auth settings carry `codeChallenge`, `codeChallengeMethod`, and a non-empty scope list
- **THEN** the URL carries `code_challenge`, `code_challenge_method`, and one space-joined `scope`
  parameter; each is omitted when its source value is absent or empty

#### Scenario: Resource forwarded when present

- **WHEN** the auth settings carry `resource: "https://mcp.notion.com/mcp"`
- **THEN** the URL carries exactly one `resource` parameter whose decoded value is
  `https://mcp.notion.com/mcp`

#### Scenario: Blank resource omitted

- **WHEN** `resource` is absent, `''`, or whitespace only
- **THEN** the URL has no `resource` parameter and is otherwise identical to the URL built without it

### Requirement: Popup opening and redirect-state handoff

The popup SHALL be opened (`openToolsetOAuthPopup`, `window.open('', '_blank')`) as a blank,
same-origin window synchronously within the user-gestured path, before any `await`, so a blocked popup is detectable and the browser still treats the call as
user-triggered. Before navigating it to the provider, the flow SHALL write the redirect state into
**the popup's own** `sessionStorage` and SHALL set the popup's `opener` to `null`.

#### Scenario: Redirect state written to the popup's partition

- **WHEN** a flow is initiated
- **THEN** the redirect state is written via the popup's own `sessionStorage`, not the opener's,
  because the two contexts do not share a partition once the popup navigates cross-origin

#### Scenario: Opener severed before cross-origin navigation

- **WHEN** the popup is navigated to the provider
- **THEN** its `opener` has already been set to `null`, so the provider cannot navigate the
  application tab

#### Scenario: Synchronous config validated before the popup opens

- **WHEN** `initiateOAuthLogin` is called with auth settings that cannot produce an authorize URL
- **THEN** it returns an invalid-config initiation without opening a popup

#### Scenario: Blocked popup detected

- **WHEN** the browser blocks the popup
- **THEN** the flow reports a blocked initiation and issues no network request

#### Scenario: Deferred navigation for an asynchronously resolved config

- **WHEN** the caller must complete a network call before the provider URL is known
- **THEN** it opens the blank popup first and navigates it afterwards, and an unusable config at that
  point closes the already-open popup and reports an invalid-config initiation

### Requirement: Completion handshake

`waitForToolsetOAuthResult` SHALL resolve success, failure, or cancellation by listening on three
redundant channels: a same-origin `BroadcastChannel` named for the flow id, a poll of the popup's
same-origin URL for the completion marker, and a focus listener on the initiating window. A closed
popup SHALL be treated as cancelled **only** once the initiating window has regained focus, never
from the poll alone, because cross-origin navigation can make a retained window reference report
closed while the popup is open. Because a popup's close can reach the initiating window after that
focus event, the flow SHALL read the popup once more 250 ms after each focus and resolve
cancellation when it then reads closed while the initiating document still has focus. That is a
single re-check, never a stretch of polls, because a provider page that severs the window reference
later also reads closed while its window stays open. A
consumed result SHALL be acknowledged over the channel, and the channel SHALL remain open past the
current tick so that acknowledgement is delivered. A caller-configurable timeout SHALL close the
popup and resolve cancellation, and so SHALL aborting the caller's optional `signal`, at once when
it has already aborted. All listeners, intervals, and timeouts SHALL be torn down exactly
once, on first settle.

#### Scenario: Result over the broadcast channel

- **WHEN** the callback posts a success message on the flow channel
- **THEN** the promise resolves success, an acknowledgement is posted, and the popup is closed

#### Scenario: Result read from the popup URL

- **WHEN** no channel message arrives but the popup's same-origin URL carries the marker
- **THEN** the next poll resolves with that result

#### Scenario: Channel unavailable

- **WHEN** constructing the `BroadcastChannel` throws
- **THEN** the flow still resolves via URL polling rather than rejecting

#### Scenario: Cross-origin popup URL is unreadable

- **WHEN** reading the popup's URL throws because the provider page is cross-origin
- **THEN** the poll swallows the error and continues without settling

#### Scenario: Closed popup alone is not a cancel

- **WHEN** the popup reports closed but the initiating window has not regained focus
- **THEN** the flow does not resolve cancelled

#### Scenario: Cancellation on opener focus

- **WHEN** the initiating window regains focus, no result marker is present, and the popup is closed
- **THEN** the flow resolves cancelled

#### Scenario: Popup closes just after the opener regains focus

- **WHEN** the popup still reads open on the focus event and reads closed on the re-check 250 ms
  later while the initiating document keeps focus
- **THEN** the flow resolves cancelled; a popup that reads closed only after that re-check, or while
  the initiating document has lost focus again, does not

#### Scenario: Caller stops the wait

- **WHEN** the caller aborts the `signal` it passed, or passes one that has already aborted
- **THEN** the popup is closed, the flow resolves cancelled, and a later abort after the flow has
  settled closes nothing

#### Scenario: Result wins over cancellation

- **WHEN** the popup is closed but its URL carries a result and the opener regains focus
- **THEN** the flow resolves with that result, not cancellation

#### Scenario: Timeout

- **WHEN** no result arrives within the configured timeout
- **THEN** the popup is closed and the flow resolves cancelled

#### Scenario: Single teardown

- **WHEN** the flow settles by any path
- **THEN** the focus listener, poll interval, and timeout are cleared exactly once and no later
  event re-settles or re-closes anything

### Requirement: Shared enum and model declarations

The enums and models the flow's signatures use SHALL be declared once in the lib and imported
directly by every call site, never re-declared per host and never laundered through a host-side
re-export shim — TypeScript string enums are nominal, so a structurally identical copy would not
type-check against a lib signature.
`libs/chat-hooks` SHALL own `ToolsetAuthTypes`, `ToolsetAuthStatus`, `ToolsetCredentialsLevel`,
`WithLogin`, `OAuthResourceKind`, `ToolsetOAuthInitiationResultType`, `ToolsetOAuthResultType`,
`ToolsetOAuthFailureReason`, `ToolsetOAuthChannelControlType`, `ToolsetOAuthCallbackQuery`,
`TOOLSET_REDIRECT_STATE_KEY`, and the `ToolsetRedirectState`, `ToolsetOAuthInitiationResult`,
`ToolsetOAuthResult`, `ToolsetOAuthChannelMessage`, and `ToolsetOAuthResultAcknowledgement` shapes.

#### Scenario: Host enum member type-checks against the lib signature

- **WHEN** an application passes its imported `ToolsetCredentialsLevel.User` into a lib function
- **THEN** it type-checks, because the enum is the single shared declaration rather than a
  structurally identical copy

#### Scenario: The app keeps no copy of the moved declarations

- **WHEN** an application module needs `ToolsetTransportType` or the default-toolset constants
- **THEN** it imports them from `@epam/ai-dial-toolset-editor`, and the toolset editor route
  reads its id through the shared `EditorQuery.Id` (`apps/chat/src/types/editor-query.ts`)
  rather than an app-local toolset enum

#### Scenario: Call sites import the moved declarations from the package

- **WHEN** an application module needs a moved enum, model, or function
- **THEN** it imports it directly from `@epam/ai-dial-chat-hooks`, so no host module stands between
  the declaration and its consumers

#### Scenario: Icon mapping lives in the toolset-editor lib, labels arrive via props

- **WHEN** the toolset editor's authentication-type segment control is rendered
- **THEN** its icon mapping (`AUTH_TYPE_ICONS` in `@epam/ai-dial-toolset-editor`) maps
  `@epam/ai-dial-chat-hooks` enum members to `@tabler/icons-react` components, and the
  segment labels are host-supplied strings threaded through the lib's `labels` props —
  the lib maps icons only, never translation keys, keeping the chat-hooks lib free of
  both i18n and icon dependencies

### Requirement: Shared OAuth-settings mapper

`@epam/ai-dial-chat-hooks` SHALL export `toToolsetOAuthSettings(source)` from its root and its
`./oauth` entry point (declared in `libs/chat-hooks/src/oauth/authorize-url.ts`). It maps the public
OAuth client fields of a DIAL Core auth-settings DTO — `clientId`, `authorizationEndpoint`,
`scopesSupported`, `codeChallenge`, `codeChallengeMethod`, `resource` — onto a `ToolsetOAuthSettings`
(`scopesSupported` becomes `scopes`). Its parameter is the structural interface
`ToolsetOAuthSettingsSource` (in `libs/chat-hooks/src/oauth/models.ts`), which both the toolset
`DialToolsetAuthSettingsDto` and the external-service `GetExternalServiceResponseDto` /
`ApplicationExternalServiceDto` satisfy, so the lib does not import either DTO for it. An `undefined`
source SHALL yield an object whose fields are all `undefined`, so callers can pass
`toolset?.authSettings` directly. It is pure and non-rendering.

Every login entry point that builds `oauthSettings` from a fetched DTO SHALL use it instead of
copying fields one by one:

- `libs/chat-hooks/src/oauth/useToolsetLogin/useToolsetLogin.ts` (the settings re-read through
  `getToolset`),
- `libs/chat-hooks/src/catalog/useCatalogToolsetCredentials/useCatalogToolsetCredentials.ts`,
- `libs/chat-hooks/src/catalog/application-credentials.ts` (`buildApplicationCredentialLoginParams`),
- `libs/chat-hooks/src/signin-interrupt/signin-row-info.ts` (both the toolset and the external-service resolvers),
- `apps/chat/src/pages/ApplicationEditor/setup/AppEditorIframe.tsx` (the QuickApps
  external-service relay).

`useToolsetLogin` and `useExternalServiceLogin` SHALL hand the popup the caller's `oauthSettings`
object as is (an empty object when absent), without copying it field by field, so `resource` and
any later field reach the authorize URL unchanged.
The QuickApps toolset relay and the toolset editor already pass the editor form's auth state, which
carries `resource` once `ToolsetAuthFormData` has it.

#### Scenario: Toolset DTO maps every public field

- **WHEN** `toToolsetOAuthSettings` receives `{ clientId: 'c', authorizationEndpoint: 'https://idp/authorize', scopesSupported: ['a', 'b'], codeChallenge: 'x', codeChallengeMethod: 'S256', resource: 'https://mcp.example.com/mcp' }`
- **THEN** it returns `{ clientId: 'c', authorizationEndpoint: 'https://idp/authorize', scopes: ['a', 'b'], codeChallenge: 'x', codeChallengeMethod: 'S256', resource: 'https://mcp.example.com/mcp' }`

#### Scenario: Missing source

- **WHEN** it receives `undefined`
- **THEN** it returns settings with every field `undefined`, and `buildToolsetAuthorizeUrl` on them
  returns `null`

#### Scenario: Every entry point carries a stored resource

- **WHEN** a toolset or external service whose stored auth settings include `resource` is signed in
  to from the catalog credentials, the sign-in interrupt dialog, application credentials, or a
  QuickApps relay
- **THEN** the popup is navigated to an authorize URL carrying that `resource`

### Requirement: Redirect-state storage is owned by the module

The `sessionStorage` key `TOOLSET_REDIRECT_STATE_KEY` and the stored format of `ToolsetRedirectState` SHALL be defined only by the `oauth/` module of `@epam/ai-dial-chat-hooks`:

- `popup.ts` writes it;
- `useOAuthCallbackCompletion` reads and removes it.

No function or hook of the flow SHALL accept a storage key, a storage object or a redirect-state store from the host.

The stored state SHALL carry only flow-correlation values: the resource id, credentials level, redirect URI, `state`, resource kind and offline-usage consent. It SHALL never carry an access token, refresh token, client secret or authorization code.

This is a narrow exception to the library-isolation rule against libs owning storage keys, recorded in `.claude/rules/libs.md` "Narrow isolation exceptions". It covers this key only.

#### Scenario: Writer and reader agree without host input

- **WHEN** a flow is initiated with `initiateOAuthLogin` or `navigateToolsetOAuthPopup`, and the provider redirects back to the host's callback route in the same popup
- **THEN** `useOAuthCallbackCompletion` finds the redirect state under the same key the initiator wrote, without the host passing a key or store to either side

#### Scenario: No secret is stored

- **WHEN** the redirect state is written into the popup's `sessionStorage`
- **THEN** it contains no access token, refresh token, client secret or authorization code; the OAuth `state` it carries is the correlation value already sent in the authorize URL
