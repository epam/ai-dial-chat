## MODIFIED Requirements

### Requirement: v1 method surface

`ChatOverlay` SHALL implement, each returning a `Promise` resolved from the matching protocol response: `ready()`, `destroy()`, `allowFullscreen()`, `openFullscreen()`, `subscribe(eventType, callback): () => void`, `setOverlayOptions(options)`, `getMessages()`, `sendMessage(content: string)`, `setInputContent(content: string)`, `setSystemPrompt(systemPrompt: string)`, `setTemperature(temperature: number)`, `getConversations()`, `getSelectedConversations()`, `selectConversation(id: string)`, `createConversation(options?: { deploymentId?: string; firstMessage?: string })`, `createLocalConversation()`, `deleteConversation(id: string)`, `renameConversation(id: string, newName: string)`. It SHALL also implement the synchronous `getCapabilities(): OverlayCapabilities | undefined` (see "ChatOverlay reports the iframe's capabilities"). It SHALL NOT implement `createPlaybackConversation`, `stopSelectedPlaybackConversation`, `exportConversation`, or `importConversation` in this change.

`createConversation`'s option object replaces the old positional `(parentPath?, local?)` signature: `parentPath` has no replacement (this app has no folder concept for conversations), and `local` is replaced by omitting `firstMessage` — `createConversation()` with no `firstMessage` behaves identically to `createLocalConversation()`.

#### Scenario: sendMessage resolves with the response payload

- **WHEN** `overlay.sendMessage('Hello')` is called and the app responds with a `SEND_MESSAGE/RESPONSE` message carrying `{ messages: [...] }`
- **THEN** the returned promise resolves with `{ messages: [...] }`

#### Scenario: Still-deferred methods are absent from the public type

- **WHEN** the `ChatOverlay` public TypeScript type is inspected
- **THEN** it has no `createPlaybackConversation`, `stopSelectedPlaybackConversation`, `exportConversation`, or `importConversation` members

#### Scenario: Conversation-list methods are present on the public type

- **WHEN** the `ChatOverlay` public TypeScript type is inspected
- **THEN** it has `getConversations`, `getSelectedConversations`, `selectConversation`, `createConversation`, `createLocalConversation`, `deleteConversation`, and `renameConversation` members with the signatures described above

#### Scenario: createConversation with no firstMessage matches createLocalConversation

- **WHEN** `overlay.createConversation()` is called with no arguments
- **AND** `overlay.createLocalConversation()` is called separately
- **THEN** both requests are dispatched with a payload where `firstMessage` is absent, and both resolve however the app answers an omitted-`firstMessage` `CREATE_CONVERSATION`/`CREATE_LOCAL_CONVERSATION` request (`{ conversation: null }` per `chat-overlay-app-mode`)

#### Scenario: Requests wait for ready before sending

- **WHEN** `overlay.sendMessage('Hello')` is called before the handshake completes
- **THEN** no `postMessage` call is made until `ready()` resolves

#### Scenario: Requests do not timeout before ready

- **WHEN** `overlay.sendMessage('Hello')` is called before the handshake completes with `requestTimeout: 50`
- **AND** `ready()` has not resolved after 50ms
- **THEN** the promise has not rejected yet
- **AND** the request is posted only after `ready()` resolves

#### Scenario: getCapabilities is on the public type

- **WHEN** the `ChatOverlay` public TypeScript type is inspected
- **THEN** it has a `getCapabilities(): OverlayCapabilities | undefined` member

### Requirement: Structured app failures reject with ChatOverlayRequestError

When a matching response contains a top-level protocol `error`, `ChatOverlay` SHALL remove the request from its pending set and reject its promise immediately with `ChatOverlayRequestError`. The error SHALL have `name: 'ChatOverlayRequestError'`, expose the stable protocol `code`, expose the original `requestType`, expose `issues: readonly OverlayPayloadIssue[]` (the well-formed entries of `error.issues`, or `[]` when absent or malformed), and include the app-provided message in its human-readable `message`. `ChatOverlayManager` SHALL preserve this rejection unchanged when forwarding methods. This path is distinct from the existing unanswered-request timeout error.

#### Scenario: Active conversation is unavailable

- **WHEN** `overlay.getMessages()` receives a matching response with `error.code: 'ACTIVE_CONVERSATION_UNAVAILABLE'`
- **THEN** it rejects before `requestTimeout` with `ChatOverlayRequestError`
- **AND** the error's `code` is `OverlayRequestErrorCode.ActiveConversationUnavailable`
- **AND** its `requestType` is `OverlayRequestType.GetMessages`
- **AND** its `issues` is `[]`

#### Scenario: Manager preserves a structured rejection

- **WHEN** `manager.setTemperature(overlayId, 0.2)` is rejected by the underlying overlay with `ChatOverlayRequestError`
- **THEN** the manager promise rejects with that error rather than replacing it with a generic timeout or manager error

#### Scenario: Unanswered request still uses timeout error

- **WHEN** a posted request receives neither a success response nor an error response before `requestTimeout`
- **THEN** its promise rejects with the existing timeout error naming the request type and timeout

#### Scenario: Issues of a rejection are exposed

- **WHEN** a pending `SET_OVERLAY_OPTIONS` receives `error: { code: 'INVALID_PAYLOAD', message: 'appearance rejected: 1 issue', issues: [{ path: 'appearance.tokens.bg-layer-base', reason: 'INVALID_COLOR' }, { path: 42 }] }`
- **THEN** the promise rejects with `ChatOverlayRequestError` whose `issues` is `[{ path: 'appearance.tokens.bg-layer-base', reason: 'INVALID_COLOR' }]`

### Requirement: ChatOverlayManager provides multi-overlay placement and chrome

`ChatOverlayManager` SHALL create, per `createOverlay(options: ChatOverlayManagerOptions)` call, one fixed-position container with a toggle button, a close button, and — when `options.allowFullscreen` is true — a fullscreen button, positioned per `options.position` (`left-bottom | left-top | right-bottom | right-top`, default `right-bottom`) and sized per `options.width`/`options.height`/`options.zIndex` with documented defaults. It SHALL forward every implemented `ChatOverlay` method (`ready`, `getMessages`, `sendMessage`, `setInputContent`, `setSystemPrompt`, `setTemperature`, `setOverlayOptions`, `getCapabilities`, `subscribe`, `getConversations`, `getSelectedConversations`, `selectConversation`, `createConversation`, `createLocalConversation`, `deleteConversation`, `renameConversation`) keyed by `overlayId`, and expose `showOverlay`/`hideOverlay`/`removeOverlay`/`openFullscreen`/`destroy`. It SHALL recompute position/size on `resize` and `orientationchange` (removing its listeners via `AbortController` in `destroy()`), and SHALL switch to a full-viewport mobile layout under the same breakpoint logic as the reference implementation.

#### Scenario: Unknown overlayId throws

- **WHEN** `manager.sendMessage('missing-id', 'hi')` is called for an id that was never created
- **THEN** it throws an `Error` naming the missing id

#### Scenario: Unknown overlayId throws for conversation-list methods too

- **WHEN** `manager.deleteConversation('missing-id', 'conv-1')` is called for an overlay id that was never created
- **THEN** it throws an `Error` naming the missing id, identically to the pre-existing v1 methods

#### Scenario: removeOverlay cleans up its DOM and forwarding

- **WHEN** `manager.removeOverlay('test')` is called
- **THEN** the container and toggle button for `'test'` are removed from `document.body`
- **AND** subsequent calls referencing `'test'` throw the unknown-id error

#### Scenario: destroy removes all overlays and global listeners

- **WHEN** `manager.destroy()` is called with two active overlays
- **THEN** both overlays' `destroy()` is invoked and both containers are removed from `document.body`
- **AND** the manager's `resize`/`orientationchange` listeners no longer fire on subsequent window resize events

#### Scenario: getCapabilities is forwarded

- **WHEN** `manager.getCapabilities('test')` is called for an existing overlay
- **THEN** it returns what that overlay's `getCapabilities()` returns
- **AND** `manager.getCapabilities('missing-id')` throws the unknown-id error

### Requirement: setOverlayOptions and initial handshake send enabledFeatures

`ChatOverlay.setOverlayOptions` SHALL accept `Partial<Pick<ChatOverlayOptions, 'theme' | 'modelId' | 'overlayConversationId' | 'enabledFeatures' | 'auth' | 'appearance'>>`. When `enabledFeatures` is supplied, it SHALL replace (not merge with) the instance's stored `options.enabledFeatures`. `sendCurrentOverlayOptions` (the private method also used for the initial `READY`-triggered handshake send) SHALL include `enabledFeatures` in the outgoing `SetOverlayOptionsPayload` whenever `this.options.enabledFeatures` is defined, mirroring how `theme`/`modelId`/`overlayConversationId` are already conditionally included. `ChatOverlayManager.setOverlayOptions(overlayId, options)` SHALL forward the same expanded parameter shape to the underlying `ChatOverlay` instance, unchanged in every other respect. `appearance` follows its own rules (see "ChatOverlay stores and sends appearance with omitted, null and object semantics").

Enabling `enabledFeatures` after construction does not retroactively change the iframe's `allow` permissions attribute (already set at iframe creation, per the existing "Microphone permission is opt-in" requirement) — a host that wants to add `voice-input` after the fact must still request microphone access through the pre-existing construction-time mechanism; this change does not add iframe permission-attribute mutation after mount.

#### Scenario: setOverlayOptions with enabledFeatures updates and resends

- **WHEN** `overlay.setOverlayOptions({ enabledFeatures: [OverlayFeature.Header, OverlayFeature.Likes] })` is called
- **THEN** the instance's stored `enabledFeatures` becomes exactly `[Header, Likes]`, and a `SET_OVERLAY_OPTIONS` message is sent with `payload.enabledFeatures: ['header', 'likes']`

#### Scenario: Omitting enabledFeatures in a later call preserves the previous value

- **WHEN** `overlay.setOverlayOptions({ enabledFeatures: ['header'] })` is called, followed later by `overlay.setOverlayOptions({ theme: 'dark' })`
- **THEN** the second call's outgoing payload still includes `enabledFeatures: ['header']` (unchanged), alongside the updated `theme`

#### Scenario: Initial handshake send includes enabledFeatures from constructor options

- **WHEN** a `ChatOverlay` is constructed with `enabledFeatures: [OverlayFeature.VoiceInput, OverlayFeature.Header]` and the app emits `READY`
- **THEN** the library's `SET_OVERLAY_OPTIONS` response includes `payload.enabledFeatures: ['voice-input', 'header']`

#### Scenario: ChatOverlayManager forwards enabledFeatures unchanged

- **WHEN** `manager.setOverlayOptions('test', { enabledFeatures: ['header'] })` is called
- **THEN** the underlying `ChatOverlay` instance for `'test'` receives the same call arguments, identically to how `theme`/`modelId`/`overlayConversationId` are already forwarded

#### Scenario: enabledFeatures does not retroactively change iframe permissions

- **WHEN** a `ChatOverlay` is constructed without `voice-input` and later `setOverlayOptions({ enabledFeatures: ['voice-input'] })` is called
- **THEN** the iframe's `allow` attribute is unchanged (still excludes `microphone`) — only the wire payload and the app's own effective UI-feature state are affected

#### Scenario: ChatOverlayManager forwards appearance unchanged

- **WHEN** `manager.setOverlayOptions('test', { appearance: null })` is called
- **THEN** the underlying `ChatOverlay` instance for `'test'` receives `{ appearance: null }`

## ADDED Requirements

### Requirement: ChatOverlay validates appearance before storing or sending it

`ChatOverlay` SHALL run `validateOverlayAppearance` on a constructor `appearance` and on an `appearance` passed to `setOverlayOptions`, before it stores or sends anything. On any issue the constructor SHALL throw, and `setOverlayOptions` SHALL return a rejected promise, with a `ChatOverlayRequestError` (`code: INVALID_PAYLOAD`, `requestType: SET_OVERLAY_OPTIONS`, `issues`), leaving every stored option unchanged and posting nothing.

#### Scenario: An invalid multi-field update applies nothing

- **GIVEN** an overlay that has sent `theme: 'light'`
- **WHEN** `overlay.setOverlayOptions({ theme: 'dark', modelId: 'gpt-4o', appearance: { tokens: { 'shadow-md': '#000' } } })` is called
- **THEN** the promise rejects with `ChatOverlayRequestError` whose `issues` is `[{ path: 'appearance.tokens.shadow-md', reason: 'TOKEN_NOT_ALLOWED' }]`
- **AND** no `postMessage` call is made, and the next handshake or update still sends `theme: 'light'` and no `modelId`

#### Scenario: An invalid constructor appearance throws

- **WHEN** `new ChatOverlay('#root', { domain: 'https://chat.example.com', appearance: { tokens: { 'bg-layer-base': 7 } } })` is called
- **THEN** it throws `ChatOverlayRequestError` with an `INVALID_COLOR` issue, and no iframe is appended to `#root`

### Requirement: ChatOverlay stores and sends appearance with omitted, null and object semantics

`setOverlayOptions` SHALL treat an `appearance` key it does not own (checked with `Object.hasOwn`) as no change, `null` as clear, and an object as a replacement. It SHALL store a deep copy, so later mutation by the host has no effect. Every `SET_OVERLAY_OPTIONS` payload SHALL carry the stored `appearance` (object or `null`) and omit the key while it was never set.

#### Scenario: Omitted keeps the stored appearance

- **GIVEN** an overlay that stored `appearance: { tokens: { 'bg-layer-base': '#f7f9fc' } }`
- **WHEN** `overlay.setOverlayOptions({ theme: 'dark' })` is called
- **THEN** the posted payload has `theme: 'dark'` and the same `appearance`

#### Scenario: Null is sent and kept

- **WHEN** `overlay.setOverlayOptions({ appearance: null })` is called
- **THEN** the posted payload has `appearance: null`
- **AND** a later `setOverlayOptions({ theme: 'dark' })` posts `appearance: null` again

#### Scenario: An object replaces the stored appearance

- **GIVEN** a stored appearance with `bg-layer-base` and `text-accent`
- **WHEN** `overlay.setOverlayOptions({ appearance: { tokens: { 'text-accent': '#1d4fb8' } } })` is called
- **THEN** the posted `appearance` is exactly `{ tokens: { 'text-accent': '#1d4fb8' } }`

#### Scenario: Host mutation after the call changes nothing

- **WHEN** a host calls `setOverlayOptions({ appearance })` and then sets `appearance.tokens['bg-layer-base'] = 'url(x)'`
- **THEN** the next posted payload carries the value validated at call time

### Requirement: A rejected options update restores the previous options

When the iframe answers a `setOverlayOptions` call with `INVALID_PAYLOAD`, `ChatOverlay` SHALL restore every stored option that call changed to its value before the call, unless a later `setOverlayOptions` call has started since. A timeout SHALL NOT restore anything, so options set before the iframe listens are still sent on `READY`.

#### Scenario: The iframe rejects a structurally valid colour

- **GIVEN** an overlay that stored `theme: 'light'` and no appearance
- **WHEN** `setOverlayOptions({ theme: 'dark', appearance: { tokens: { 'bg-layer-base': 'notacolor' } } })` is rejected by the iframe with an `INVALID_COLOR` issue
- **THEN** the stored `theme` is `'light'` again, and the stored appearance is unset again

#### Scenario: A newer call wins over a restore

- **WHEN** call A is rejected after call B has started
- **THEN** A's rejection restores nothing, and B's values stay stored

### Requirement: The handshake survives a rejected appearance

When the `READY`-triggered `SET_OVERLAY_OPTIONS` is rejected with `INVALID_PAYLOAD` and every issue path starts with `appearance`, `ChatOverlay` SHALL drop the stored appearance, resend the options once without it, and call `options.onAppearanceRejected?.(error)` with the `OverlayRequestError`, so `ready()` can still resolve. If `setOverlayOptions` changed the options after the handshake was sent, it SHALL do none of these.

#### Scenario: Handshake retry without appearance

- **GIVEN** an overlay constructed with `theme: 'dark'`, `appearance: { tokens: { 'bg-layer-base': 'notacolor' } }` and an `onAppearanceRejected` callback
- **WHEN** the app rejects the handshake update with one `INVALID_COLOR` issue
- **THEN** the overlay posts a second `SET_OVERLAY_OPTIONS` with `theme: 'dark'` and no `appearance` key
- **AND** the callback is called once with the issue
- **AND** `ready()` resolves after the app accepts the retry and emits `READY_TO_INTERACT`

#### Scenario: A newer update wins over the handshake retry

- **GIVEN** an overlay constructed with an appearance the app will reject
- **WHEN** a `READY` subscriber calls `setOverlayOptions({ appearance: { tokens: { 'bg-layer-base': '#101828' } } })` before the handshake update is rejected
- **THEN** the overlay neither resends the handshake nor calls `onAppearanceRejected`
- **AND** later updates still carry the subscriber's appearance

#### Scenario: No retry for a non-appearance rejection

- **WHEN** the handshake update is rejected with an issue whose path does not start with `appearance`
- **THEN** the overlay does not resend, and does not call `onAppearanceRejected`

### Requirement: ChatOverlay reports the iframe's capabilities

`getCapabilities()` SHALL return `undefined` until a successful `SET_OVERLAY_OPTIONS/RESPONSE` arrives from the overlay's own iframe, then the capabilities of the latest such response. Only an `appearance` that is a positive integer is kept, and a response without `capabilities` yields `{}`. Responses from any other window SHALL be ignored.

#### Scenario: A capable iframe

- **WHEN** the handshake response payload is `{ applied: true, capabilities: { appearance: 1 } }`
- **THEN** `overlay.getCapabilities()` returns `{ appearance: 1 }`

#### Scenario: An older iframe

- **WHEN** the handshake response payload is `{ applied: true }`
- **THEN** `overlay.getCapabilities()` returns `{}`, and the legacy `theme` was sent in the same payload

#### Scenario: A forged response from another window is ignored

- **WHEN** a window other than the overlay's iframe posts a matching `SET_OVERLAY_OPTIONS/RESPONSE` with `capabilities: { appearance: 1 }` or an `INVALID_PAYLOAD` error
- **THEN** `getCapabilities()` is unchanged, no pending promise settles, and no stored option is restored

### Requirement: README documents the appearance channel

`libs/chat-overlay/README.md` SHALL document `appearance`: the omitted/`null`/object semantics, the token families and limits, the rejection shape with `issues`, `getCapabilities()`, `onAppearanceRejected`, and the compatibility matrix. It SHALL include set, clear, rejection and capability-handshake examples, and SHALL state that `appearance` styles inside the iframe, unlike the host-page `--dial-overlay-panel-*` properties.

#### Scenario: README has the four examples

- **WHEN** `libs/chat-overlay/README.md` is inspected
- **THEN** it has examples that set an appearance, clear it with `null`, handle a `ChatOverlayRequestError` with `issues`, and check `getCapabilities()` before relying on the overrides
