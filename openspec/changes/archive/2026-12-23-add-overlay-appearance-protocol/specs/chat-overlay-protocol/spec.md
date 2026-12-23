## MODIFIED Requirements

### Requirement: Protocol types are pure and live in libs/chat-overlay

`libs/chat-overlay/src/protocol/overlay-protocol.ts` SHALL export (re-exported by `libs/chat-overlay/src/protocol.ts` and the package root `@epam/ai-dial-chat-overlay`, which `apps/chat` imports from; `libs/chat-shared` has no overlay types): the namespace constant `DIAL_OVERLAY_NAMESPACE` (`@DIAL_OVERLAY`), an `OverlayRequestType` enum covering exactly the v1 requests (`GET_MESSAGES`, `SEND_MESSAGE`, `SET_INPUT_CONTENT`, `SET_SYSTEM_PROMPT`, `SET_TEMPERATURE`, `SET_OVERLAY_OPTIONS`) plus the conversation-list requests (`GET_CONVERSATIONS`, `GET_SELECTED_CONVERSATIONS`, `SELECT_CONVERSATION`, `CREATE_CONVERSATION`, `CREATE_LOCAL_CONVERSATION`, `DELETE_CONVERSATION`, `RENAME_CONVERSATION`), an `OverlayEventType` enum covering exactly the v1 events (`INIT_READY`, `READY`, `READY_TO_INTERACT`, `SELECTED_CONVERSATION_LOADED`, `GPT_START_GENERATING`, `GPT_END_GENERATING`, `STOP_GENERATING`, `CONVERSATIONS_UPDATED`) — no new event types are introduced by this change — the `ChatOverlayOptions` interface (including the optional `auth`, `appearance` and `onAppearanceRejected` fields), the `OverlayAuthUiMode` enum, `OverlayRequestErrorCode`, `OverlayRequestError`, the appearance types (`OverlayAppearance`, `OverlayAppearancePackRef`, the `OverlayAppearanceTokenFamily` enum), the issue types (`OverlayPayloadIssue`, the `OverlayPayloadIssueReason` enum), the capability types (`OverlayCapabilities`, the constant `OVERLAY_APPEARANCE_CAPABILITY_VERSION`), and one response payload interface per implemented request. The `SetOverlayOptionsPayload` interface SHALL include the new optional `authProviderUiModes?: Record<string, string>` field. This module SHALL have no imports at all (nothing from `apps/*`, `libs/chat-api-client`, or any other lib/app). It contains enums, interfaces, and constants, and its only functions are the pure helpers `resolveOverlayFeature` and the type guards `isOverlayMessageRequest`, `isOverlayMessageResponse`, and `isOverlayMessageEvent`.

`libs/chat-overlay/src/protocol/overlay-appearance.ts` SHALL hold the appearance limits (`OVERLAY_APPEARANCE_LIMITS`) and the pure validator `validateOverlayAppearance`, SHALL import only from `./overlay-protocol`, SHALL touch no DOM, CSS or browser API beyond `JSON` and `TextEncoder`, and SHALL be re-exported by `libs/chat-overlay/src/protocol.ts`.

#### Scenario: Overlay types module has no runtime logic imports

- **WHEN** `libs/chat-overlay/src/protocol/overlay-protocol.ts` is inspected
- **THEN** it has no import statements

#### Scenario: The appearance module imports only the protocol module

- **WHEN** `libs/chat-overlay/src/protocol/overlay-appearance.ts` is inspected
- **THEN** its only import is from `./overlay-protocol`
- **AND** it does not call `CSS.supports`, read `document`, or import anything from `apps/*`

#### Scenario: Still-deferred request names are absent from the enum

- **WHEN** `OverlayRequestType` is inspected
- **THEN** it has no member for `CREATE_PLAYBACK_CONVERSATION`, `STOP_SELECTED_PLAYBACK_CONVERSATION`, `EXPORT_CONVERSATION`, or `IMPORT_CONVERSATION`

#### Scenario: Conversation-list request names are present in the enum

- **WHEN** `OverlayRequestType` is inspected
- **THEN** it has members `GetConversations = '@DIAL_OVERLAY/GET_CONVERSATIONS'`, `GetSelectedConversations = '@DIAL_OVERLAY/GET_SELECTED_CONVERSATIONS'`, `SelectConversation = '@DIAL_OVERLAY/SELECT_CONVERSATION'`, `CreateConversation = '@DIAL_OVERLAY/CREATE_CONVERSATION'`, `CreateLocalConversation = '@DIAL_OVERLAY/CREATE_LOCAL_CONVERSATION'`, `DeleteConversation = '@DIAL_OVERLAY/DELETE_CONVERSATION'`, `RenameConversation = '@DIAL_OVERLAY/RENAME_CONVERSATION'`

#### Scenario: OverlayAuthUiMode enum is exported from chat-overlay

- **WHEN** `@epam/ai-dial-chat-overlay` is imported
- **THEN** `OverlayAuthUiMode` is available with members `External = 'external'` and `SameWindow = 'sameWindow'`

#### Scenario: SetOverlayOptionsPayload includes authProviderUiModes

- **WHEN** `SetOverlayOptionsPayload` is inspected
- **THEN** it has an optional `authProviderUiModes?: Record<string, string>` field

#### Scenario: ChatOverlayOptions includes auth field

- **WHEN** `ChatOverlayOptions` is inspected
- **THEN** it has an optional `auth?: { providerUiModes?: Record<string, OverlayAuthUiMode>; autoSignInProvider?: string }` field

#### Scenario: Appearance and capability symbols are exported from the package root

- **WHEN** a consumer imports `OverlayAppearance`, `OverlayAppearanceTokenFamily`, `OVERLAY_APPEARANCE_LIMITS`, `validateOverlayAppearance`, `OverlayPayloadIssue`, `OverlayPayloadIssueReason`, `OverlayCapabilities` and `OVERLAY_APPEARANCE_CAPABILITY_VERSION` from `@epam/ai-dial-chat-overlay`
- **THEN** every import resolves

### Requirement: Handshake sequencing

On overlay-mode initialization the app SHALL emit `INIT_READY` first (once), then `READY` once models/auth-required-state is resolved (once). The library, on receiving `READY`, SHALL send `SET_OVERLAY_OPTIONS` with its current options, omitting unset optional fields (`theme`, `modelId`, `overlayConversationId`, `appearance`) from the payload; when `auth.providerUiModes` is set on the `ChatOverlay` instance, `authProviderUiModes` SHALL be included in the payload (mapping string keys to their string values), otherwise it SHALL be omitted. The app, on receiving `SET_OVERLAY_OPTIONS`, SHALL treat absent, `null`, or `undefined` optional option fields as unset rather than malformed — except `appearance`, whose `null` clears the overrides (see "Appearance update semantics") — apply the options, and respond with `SET_OVERLAY_OPTIONS/RESPONSE` using the request's `requestId`. Once the app has selected/loaded its active conversation for the first time after options are applied, it SHALL emit `READY_TO_INTERACT` (once). The library's `ready()` SHALL resolve only after `READY_TO_INTERACT` is observed (not merely after `READY`).

#### Scenario: ready() does not resolve on READY alone

- **WHEN** the app has sent `INIT_READY` and `READY` but not yet `READY_TO_INTERACT`
- **THEN** `overlay.ready()` has not resolved

#### Scenario: ready() resolves after the full handshake

- **WHEN** the app sends `INIT_READY`, then `READY`, the library replies with `SET_OVERLAY_OPTIONS`, the app responds `SET_OVERLAY_OPTIONS/RESPONSE` and then emits `READY_TO_INTERACT`
- **THEN** `overlay.ready()` resolves to `true`

#### Scenario: Unset optional options do not break the handshake

- **WHEN** the library sends `SET_OVERLAY_OPTIONS` with `hostDomain` and no unset optional option keys
- **THEN** the app accepts the request and sends `SET_OVERLAY_OPTIONS/RESPONSE`
- **AND** the handshake can continue to `READY_TO_INTERACT`

#### Scenario: Explicitly unset optional options are treated as absent

- **WHEN** the app receives `SET_OVERLAY_OPTIONS` with `theme`, `modelId`, or `overlayConversationId` present as `undefined` or `null`
- **THEN** those fields are ignored as unset
- **AND** the app does not reject the payload as malformed

#### Scenario: INIT_READY and READY are each sent at most once

- **WHEN** overlay-mode initialization runs to completion
- **THEN** exactly one `INIT_READY` message and exactly one `READY` message are observed on the host side, even if the app's own initialization effects re-run (e.g. React Strict Mode double-invoke)

#### Scenario: authProviderUiModes is included when configured

- **WHEN** the `ChatOverlay` was constructed with `auth.providerUiModes` containing entries
- **AND** the app has sent `READY`
- **THEN** the library's `SET_OVERLAY_OPTIONS` payload includes `authProviderUiModes` with the configured entries

#### Scenario: authProviderUiModes is omitted when not configured

- **WHEN** the `ChatOverlay` was constructed without an `auth` option
- **AND** the app has sent `READY`
- **THEN** the library's `SET_OVERLAY_OPTIONS` payload does NOT include an `authProviderUiModes` key

#### Scenario: Older iframe ignores unknown authProviderUiModes field

- **WHEN** a newer host library sends `SET_OVERLAY_OPTIONS` with `authProviderUiModes` to an older app that does not know this field
- **THEN** the older app accepts the payload and responds with `SET_OVERLAY_OPTIONS/RESPONSE`
- **AND** the handshake completes normally with external-only login behavior

#### Scenario: Appearance is omitted from the handshake when never set

- **WHEN** the `ChatOverlay` was constructed without `appearance`
- **AND** the app has sent `READY`
- **THEN** the library's `SET_OVERLAY_OPTIONS` payload does NOT include an `appearance` key

### Requirement: Structured request-execution errors

`OverlayRequestErrorCode` SHALL define `ACTIVE_CONVERSATION_UNAVAILABLE`, `CONVERSATION_LIST_UNAVAILABLE`, `INVALID_PAYLOAD`, and `REQUEST_EXECUTION_FAILED`. `OverlayRequestError` SHALL be `{ code: OverlayRequestErrorCode; message: string; issues?: OverlayPayloadIssue[] }`, where `issues` is present only with `INVALID_PAYLOAD` and lists what failed (see "Payload issues identify a failure without its value"). After `READY_TO_INTERACT`, the app SHALL answer a trusted, unexpired request it cannot execute with a matching response carrying this error at the response-envelope level. It SHALL use `ACTIVE_CONVERSATION_UNAVAILABLE` when an active-conversation method requires a mounted conversation but the composer is open, `CONVERSATION_LIST_UNAVAILABLE` when a conversation-list bridge is unavailable, `INVALID_PAYLOAD` when the payload does not match the request contract, and `REQUEST_EXECUTION_FAILED` when the registered bridge throws or rejects. The app SHALL log the request type, code, and message to its console when emitting such an error.

#### Scenario: Empty composer fails without a timeout

- **WHEN** `READY_TO_INTERACT` has been emitted for the empty composer and the trusted host sends `GET_MESSAGES`, `SEND_MESSAGE`, `SET_INPUT_CONTENT`, `SET_SYSTEM_PROMPT`, or `SET_TEMPERATURE`
- **THEN** the app responds immediately with top-level `error.code: 'ACTIVE_CONVERSATION_UNAVAILABLE'`
- **AND** the message tells the host to open or create a conversation
- **AND** the request is not left pending until `requestTimeout`

#### Scenario: Bridge rejection is observable

- **WHEN** a registered bridge rejects while executing a valid request
- **THEN** the app responds with top-level `error.code: 'REQUEST_EXECUTION_FAILED'` and the failure message
- **AND** the app logs a warning containing the request type and error code

#### Scenario: Malformed payload is rejected explicitly

- **WHEN** a trusted host sends a request whose payload does not match that request's contract
- **THEN** the app responds with top-level `error.code: 'INVALID_PAYLOAD'` instead of silently leaving the host to time out

#### Scenario: A response error with issues is a well-formed response

- **WHEN** `isOverlayMessageResponse` receives `{ type: '@DIAL_OVERLAY/SET_OVERLAY_OPTIONS/RESPONSE', requestId: 'r-7', error: { code: 'INVALID_PAYLOAD', message: 'appearance rejected: 1 issue', issues: [{ path: 'appearance.tokens.bg-layer-base', reason: 'INVALID_COLOR' }] } }`
- **THEN** it returns `true`

#### Scenario: An older library still parses a rejection with issues

- **WHEN** a library that predates `issues` receives an `INVALID_PAYLOAD` response carrying `issues`
- **THEN** it rejects the request with its `ChatOverlayRequestError` for `INVALID_PAYLOAD` rather than dropping the response and timing out

### Requirement: Explicit error signal for conversation-list methods

`OverlayConversationError` SHALL be exported as `{ code: 'NOT_FOUND' | 'FORBIDDEN' | 'INVALID_ARGUMENT'; message: string }`. Every response payload type for `SELECT_CONVERSATION`, `CREATE_CONVERSATION`, `DELETE_CONVERSATION`, and `RENAME_CONVERSATION` SHALL carry an optional domain-level `error` field of this type; when that payload error is present, any success field (`conversation`) on the same payload SHALL be absent. `GET_CONVERSATIONS` and `GET_SELECTED_CONVERSATIONS` SHALL NOT carry a domain-level `error` field. This payload error remains distinct from the response envelope's `OverlayRequestError`, which is available for every request when the app cannot execute it. The five pre-existing active-conversation response payloads keep their existing payload shapes unchanged. The `SET_OVERLAY_OPTIONS` response payload keeps `applied` and gains only the optional `capabilities` field (see "Appearance capability is advertised in the options response"); it carries no domain-level `error` field.

#### Scenario: Invalid id produces an explicit error response, not a timeout

- **WHEN** the library sends `DELETE_CONVERSATION` for an id that does not exist or is not accessible to the current user
- **THEN** the app posts a `DELETE_CONVERSATION/RESPONSE` message whose payload is `{ error: { code: 'NOT_FOUND', message: '...' } }` within the request's normal timeout window, rather than never responding

#### Scenario: Success and error are mutually exclusive on the same response

- **WHEN** a `RENAME_CONVERSATION/RESPONSE` payload is inspected
- **THEN** it has either a `conversation` field (success) or an `error` field (failure), never both

#### Scenario: v1 payloads are unaffected by the request-error envelope

- **WHEN** `SendMessageResponse`/`SetSystemPromptResponse`/`SetTemperatureResponse`/`GetMessagesResponse` are inspected
- **THEN** none of their payload interfaces gains a domain-level `error` field
- **AND** failures are represented by the optional top-level `OverlayMessageResponse.error`

#### Scenario: The options response gains only capabilities

- **WHEN** `SetOverlayOptionsResponse` is inspected
- **THEN** its fields are `applied: boolean` and the optional `capabilities?: OverlayCapabilities`, and it has no `error` field

## ADDED Requirements

### Requirement: SET_OVERLAY_OPTIONS carries an optional appearance object

`ChatOverlayOptions` and `SetOverlayOptionsPayload` SHALL carry an optional `appearance?: OverlayAppearance | null`, separate from the legacy `theme` string. `OverlayAppearance` SHALL have only the optional keys `tokens?: Record<string, string>` (colour-token name without `--` → colour value) and `celebrationPacks?: Record<string, OverlayAppearancePackRef>` (event id → `{ packId: string; version: string }`). It carries no URL, script, or free-form CSS field.

#### Scenario: Appearance sits next to the legacy theme

- **WHEN** `SetOverlayOptionsPayload` is inspected
- **THEN** it has an optional `appearance?: OverlayAppearance | null` field alongside `theme?: string`

#### Scenario: A set message carries tokens and a pack reference

- **WHEN** a host sets an appearance together with the legacy theme
- **THEN** the posted request is `{ type: '@DIAL_OVERLAY/SET_OVERLAY_OPTIONS', requestId: 'r-1', expiresAt: 1766487600000, payload: { hostDomain: 'https://portal.example.com', theme: 'light', appearance: { tokens: { 'bg-layer-base': '#f7f9fc', 'text-accent': 'oklch(55% 0.2 260)' }, celebrationPacks: { 'new-year': { packId: 'acme-new-year', version: '1.0.0' } } } } }`

### Requirement: Appearance update semantics

In a `SET_OVERLAY_OPTIONS` payload, an absent `appearance` key SHALL mean "no change to the current overrides", `appearance: null` SHALL clear every override, and an object SHALL replace all current overrides at once (an empty object `{}` leaves none). An app SHALL never merge a new appearance object into the previous one, and SHALL NOT persist overrides beyond the iframe document's lifetime.

#### Scenario: Omitted appearance keeps the current overrides

- **GIVEN** an app that advertises appearance capability and holds overrides from an earlier update
- **WHEN** it accepts a `SET_OVERLAY_OPTIONS` payload without an `appearance` key
- **THEN** the earlier overrides remain in effect

#### Scenario: Null clears the overrides

- **GIVEN** an app that advertises appearance capability and holds overrides
- **WHEN** it accepts `{ hostDomain: 'https://portal.example.com', appearance: null }`
- **THEN** no override remains in effect, and the selected theme paints alone

#### Scenario: An object replaces rather than merges

- **GIVEN** an app holding `tokens: { 'bg-layer-base': '#f7f9fc', 'text-accent': '#2764d9' }`
- **WHEN** it accepts `appearance: { tokens: { 'text-accent': '#1d4fb8' } }`
- **THEN** only `text-accent` is overridden, and `bg-layer-base` falls back to the selected theme

### Requirement: The protocol defines the appearance shape and limits

`validateOverlayAppearance(value)` SHALL return every issue of `value` against this shape, or `[]` for `null` and valid objects: a plain object with no keys besides `tokens` and `celebrationPacks`; token names matching an `OverlayAppearanceTokenFamily` (`bg-`, `text-`, `stroke-`) then lowercase kebab-case, ≤64 chars; non-empty string values ≤128 chars; strict-semver pack refs; and `OVERLAY_APPEARANCE_LIMITS`.

#### Scenario: The limits are published constants

- **WHEN** `OVERLAY_APPEARANCE_LIMITS` is inspected
- **THEN** it is `{ maxTokens: 256, maxTokenNameLength: 64, maxTokenValueLength: 128, maxPackRefs: 16, maxSerializedBytes: 32768, maxIssues: 32 }`

#### Scenario: A valid appearance has no issues

- **WHEN** `validateOverlayAppearance({ tokens: { 'bg-layer-base': '#f7f9fc', 'stroke-accent': 'rgb(39 100 217)' }, celebrationPacks: { 'new-year': { packId: 'acme-new-year', version: '1.0.0' } } })` is called
- **THEN** it returns `[]`

#### Scenario: Null and an empty object are valid

- **WHEN** `validateOverlayAppearance(null)` or `validateOverlayAppearance({})` is called
- **THEN** it returns `[]`

#### Scenario: A token outside the colour families is refused

- **WHEN** `validateOverlayAppearance({ tokens: { 'shadow-md': '#000000', 'theme-font': 'red', 'BG-Layer': '#ffffff' } })` is called
- **THEN** it returns one `TOKEN_NOT_ALLOWED` issue for each of the three names

#### Scenario: Unknown keys are refused, including URL-shaped ones

- **WHEN** `validateOverlayAppearance({ tokens: {}, logoUrl: 'https://cdn.example.com/logo.svg' })` is called
- **THEN** it returns `[{ path: 'appearance.logoUrl', reason: 'UNKNOWN_FIELD' }]`

#### Scenario: A malformed value is refused

- **WHEN** a token value is a number, an empty string, or a 129-character string
- **THEN** the validator reports `INVALID_COLOR` at that token's path

#### Scenario: A malformed pack reference is refused

- **WHEN** `validateOverlayAppearance({ celebrationPacks: { 'new-year': { packId: 'Acme', version: '1.0' } } })` is called
- **THEN** it returns `[{ path: 'appearance.celebrationPacks.new-year', reason: 'INVALID_PACK_REF' }]`

#### Scenario: Too many entries are refused without per-entry checks

- **WHEN** `tokens` has 257 entries, or `celebrationPacks` has 17 entries
- **THEN** the validator reports one `TOO_MANY_ENTRIES` issue at `appearance.tokens` or `appearance.celebrationPacks`

#### Scenario: An oversized appearance is refused

- **WHEN** the UTF-8 JSON serialization of the appearance exceeds 32,768 bytes
- **THEN** the validator returns only `[{ path: 'appearance', reason: 'TOO_LARGE' }]`

#### Scenario: Every issue of a multi-field update is reported in one pass

- **WHEN** an appearance has an unknown key, a token outside the families and a malformed pack reference
- **THEN** the validator returns three issues, one per failure

### Requirement: Payload issues identify a failure without its value

`OverlayPayloadIssue` SHALL be `{ path: string; reason: OverlayPayloadIssueReason }`. Reasons: `NOT_AN_OBJECT`, `UNKNOWN_FIELD`, `TOO_LARGE`, `TOO_MANY_ENTRIES`, `TOKEN_NOT_ALLOWED`, `INVALID_COLOR`, `INVALID_PACK_REF`. A path names keys from `appearance` down; a key not matching `^[A-Za-z0-9_-]{1,64}$` is written as its index. No issue SHALL contain a value. At most 32 issues SHALL be listed.

#### Scenario: A rejected value is never echoed

- **WHEN** an appearance-capable app rejects the token `bg-layer-base` with the value `'</style><script>'`
- **THEN** the issue is `{ path: 'appearance.tokens.bg-layer-base', reason: 'INVALID_COLOR' }`
- **AND** no issue field contains the value

#### Scenario: An unsafe key is reported by index

- **WHEN** the third key of `tokens` is `'bg-x<img>'`
- **THEN** its issue path is `appearance.tokens[2]`

#### Scenario: The issue list is capped

- **WHEN** an appearance has 40 invalid tokens
- **THEN** the validator returns 32 issues

### Requirement: An appearance-capable app rejects an invalid update atomically

An app that advertises appearance capability SHALL validate a whole `SET_OVERLAY_OPTIONS` payload, including `appearance`, before applying any field. If any part fails, it SHALL apply nothing (theme, model, conversation, features, auth or appearance) and SHALL answer with `error: { code: 'INVALID_PAYLOAD', message, issues }`. It SHALL NOT reply `applied: false` for a rejection.

#### Scenario: A rejection response

- **WHEN** an appearance-capable app receives `{ hostDomain: 'https://portal.example.com', theme: 'dark', appearance: { tokens: { 'bg-layer-base': 'url(x)' }, celebrationPacks: { 'new-year': { packId: 'acme-new-year', version: 'latest' } } } }`
- **THEN** it responds `{ type: '@DIAL_OVERLAY/SET_OVERLAY_OPTIONS/RESPONSE', requestId: 'r-7', error: { code: 'INVALID_PAYLOAD', message: 'appearance rejected: 2 issues', issues: [{ path: 'appearance.tokens.bg-layer-base', reason: 'INVALID_COLOR' }, { path: 'appearance.celebrationPacks.new-year', reason: 'INVALID_PACK_REF' }] } }`
- **AND** the theme stays as it was, and no override changes

### Requirement: Appearance capability is advertised in the options response

`OverlayCapabilities` SHALL be `{ appearance?: number }`, holding the highest appearance contract version the app accepts. `OVERLAY_APPEARANCE_CAPABILITY_VERSION` SHALL be `1`. An app that supports this contract SHALL include `capabilities: { appearance: 1 }` in every successful `SET_OVERLAY_OPTIONS/RESPONSE` payload. A response without `capabilities.appearance` SHALL mean the app does not support appearance.

#### Scenario: The capability handshake

- **WHEN** an appearance-capable app accepts the handshake's `SET_OVERLAY_OPTIONS`
- **THEN** it responds `{ type: '@DIAL_OVERLAY/SET_OVERLAY_OPTIONS/RESPONSE', requestId: 'r-1', payload: { applied: true, capabilities: { appearance: 1 } } }`

#### Scenario: An older app's response means no support

- **WHEN** a response payload is `{ applied: true }`
- **THEN** the host treats appearance as unsupported, and only the legacy `theme` was applied

### Requirement: Old and new hosts and iframes stay compatible

All four pairings SHALL keep working, as this matrix states.

| Host SDK | Iframe app | Result |
| --- | --- | --- |
| older | older | unchanged |
| older | newer | `appearance` is never sent; `theme` applies; the extra `capabilities` field is ignored |
| newer | older | `appearance` is ignored; `theme` applies; the host sees no capability |
| newer | newer | `appearance` and `theme` apply atomically; invalid updates reject |

#### Scenario: A newer host falls back to the legacy theme on an older iframe

- **WHEN** a newer host sends `{ hostDomain: 'https://portal.example.com', theme: 'dark', appearance: { tokens: { 'bg-layer-base': '#101828' } } }` to an app that predates `appearance`
- **THEN** the app applies `theme: 'dark'` and answers `{ applied: true }` without `capabilities`

#### Scenario: An older host works with a newer iframe

- **WHEN** a host that predates `appearance` sends `{ hostDomain: 'https://portal.example.com', theme: 'dark' }` to an appearance-capable app
- **THEN** the app applies the theme, leaves overrides unchanged, and answers `{ applied: true, capabilities: { appearance: 1 } }`

### Requirement: Appearance adds no new trust path

Appearance SHALL travel only inside `SET_OVERLAY_OPTIONS` and its response, under the existing origin rules: the iframe-source check, target origin, allowlist, `hostDomain` match and pinning. A rejection or capability SHALL be posted only to the pinned host, never to `'*'`. `INIT_READY` and `READY` SHALL stay payload-free.

#### Scenario: Capabilities are never broadcast

- **WHEN** an appearance-capable app emits `INIT_READY` and `READY`
- **THEN** neither message has a `payload`, and no message containing `capabilities` or `issues` is posted with target `'*'`

#### Scenario: A disallowed origin gets no rejection

- **WHEN** an appearance-capable app receives `SET_OVERLAY_OPTIONS` with an invalid `appearance` from an origin outside the allowlist
- **THEN** it sends no response, including no `INVALID_PAYLOAD` rejection, and changes no state
