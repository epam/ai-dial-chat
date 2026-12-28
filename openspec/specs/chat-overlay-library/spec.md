# chat-overlay-library Specification

## Purpose

The publishable `chat-overlay` package: iframe lifecycle management, the v1 method surface, structured request errors, and `ChatOverlayManager`.
## Requirements
### Requirement: Publishable package metadata

`libs/chat-overlay/package.json` SHALL declare `"name": "@epam/ai-dial-chat-overlay"`, `"license": "Apache-2.0"`, and a one-sentence `"description"` (no trailing period, not equal to the package name), placed directly after `"name"`/`"version"` per this repo's lib conventions. The lib has no `project.json`: the `nx` block in `libs/chat-overlay/package.json` SHALL tag the project `"publishable"` and define a `publish` target whose command is `node tools/publish-lib.mjs {projectName} --version={args.ver} --dry={args.dry} --tag={args.tag} --development={args.development}`. The source `package.json` carries `"private": true`; `tools/publish-lib.mjs` removes it when it writes the publish-ready manifest.

#### Scenario: Package name is not the retired name

- **WHEN** `libs/chat-overlay/package.json` is inspected
- **THEN** `"name"` is `"@epam/ai-dial-chat-overlay"`
- **AND** it is NOT `"@epam/ai-dial-overlay"`

#### Scenario: Publish target is declared in package.json

- **WHEN** `npm exec nx run chat-overlay:publish -- --dry=true` is executed after a build
- **THEN** it invokes `tools/publish-lib.mjs` with the project name, writing a publish-ready `package.json` (without `"private"`) into `libs/chat-overlay/dist`

### Requirement: Self-contained Vite library-mode build

`libs/chat-overlay/vite.config.mts` SHALL build in Vite library mode (`build.lib`, entry `src/index.ts`, `formats: ['es']`, output `libs/chat-overlay/dist`) with `vite-plugin-dts` for declaration output. The lib is self-contained: it owns the overlay protocol (see Public API surface), does not import `@epam/ai-dial-chat-shared`, and declares no `dependencies` or `peerDependencies` in `package.json`, so the vite config sets no `build.rollupOptions.external`. The lib SHALL NOT depend on React, `react-dom`, or any UI-kit package.

#### Scenario: The build has no chat-shared reference

- **WHEN** `npm exec nx build chat-overlay` runs and the output in `libs/chat-overlay/dist/index.js` is inspected
- **THEN** it contains no `import` of `@epam/ai-dial-chat-shared` or any other package

#### Scenario: No React dependency

- **WHEN** `libs/chat-overlay/package.json` dependencies and peerDependencies are inspected
- **THEN** neither `react` nor `react-dom` appears

### Requirement: Public API surface

`libs/chat-overlay/src/index.ts` SHALL export `ChatOverlay`, `ChatOverlayRequestError`, `ChatOverlayManager`, `OverlayPosition`, the `ChatOverlayManagerOptions` type, and everything from the lib's own protocol module (`export * from './protocol'`, which re-exports `libs/chat-overlay/src/protocol/overlay-protocol.ts`). That protocol file owns the overlay wire protocol: the `OverlayAuthUiMode` and `OverlayRequestErrorCode` enums, `ChatOverlayOptions`, `OverlayRequestError`, the request/event type unions, the response payload types for every v1 method, and the message type guards. It SHALL NOT export the internal `Task`/`DeferredRequest`-equivalent helper classes.

#### Scenario: Internal transport helpers are not exported

- **WHEN** `libs/chat-overlay/src/index.ts` is inspected
- **THEN** no symbol named `Task` or `DeferredRequest` (or their chosen internal equivalents) appears in the export list

#### Scenario: Consumer can import everything needed from one entry point

- **WHEN** a consumer writes `import { ChatOverlay, ChatOverlayManager, ChatOverlayOptions, OverlayAuthUiMode } from '@epam/ai-dial-chat-overlay'`
- **THEN** the import resolves from that single entry point, with no other package needed

#### Scenario: OverlayAuthUiMode is available from the library entry point

- **WHEN** a consumer imports `OverlayAuthUiMode` from `'@epam/ai-dial-chat-overlay'`
- **THEN** it has members `External` and `SameWindow`

#### Scenario: Request errors are available from the library entry point

- **WHEN** a consumer imports `ChatOverlayRequestError` and `OverlayRequestErrorCode` from `@epam/ai-dial-chat-overlay`
- **THEN** both imports resolve without importing the shared or internal transport packages directly

### Requirement: ChatOverlay creates and manages a single iframe

`ChatOverlay`'s constructor SHALL accept `(root: HTMLElement | string, options: ChatOverlayOptions)`, resolve `root` to an element (throwing a descriptive error if a string selector matches nothing), create one `<iframe>` whose `src` is `options.domain`, and append a loader element and the iframe into `root`. The iframe SHALL set `name="overlay"`, a non-empty `aria-label`, `sandbox` tokens `allow-same-origin allow-scripts allow-modals allow-forms allow-popups allow-downloads allow-popups-to-escape-sandbox`, and an `allow` permissions-policy string that includes `clipboard-write` and additionally `microphone` only when `options.enabledFeatures` includes the voice-input feature.

#### Scenario: Constructing with a missing selector throws

- **WHEN** `new ChatOverlay('#does-not-exist', options)` is called
- **THEN** it throws an `Error` naming the selector and the library

#### Scenario: iframe has an accessible name

- **WHEN** a `ChatOverlay` is constructed
- **THEN** the created `<iframe>` element has a non-empty `aria-label` attribute

#### Scenario: Microphone permission is opt-in

- **WHEN** a `ChatOverlay` is constructed without the voice-input feature enabled
- **THEN** the iframe's `allow` attribute does NOT include `microphone`

### Requirement: Loader visibility follows configured hide event

`ChatOverlay` SHALL render a loader — the default animated SVG, or `options.loaderInnerHTML` if
provided — that stays visible until the event named by `options.loaderHideEvent` occurs; if
`loaderHideEvent` is unset, the loader hides on the app's `READY` event. Hiding SHALL be performed by
adding the `dial-overlay-loader--hidden` class, not by writing an inline `display` value, and SHALL
take effect regardless of host CSS or of a `display` entry in `options.loaderStyles`. To make that
guarantee hold against an inline declaration the host marked `!important` — the one layer an author
`!important` cannot outrank — hiding SHALL additionally remove any inline `display` property from
the loader element, leaving every other `loaderStyles` entry in place.

The loader's appearance comes from three layers, in increasing precedence: the injected
`dial-overlay-loader` defaults, then `options.loaderClass` (added alongside the default class, so it
competes with the defaults through the normal cascade rather than replacing them), then
`options.loaderStyles` (inline, always wins). Visibility is exempt from that ordering: `display` is
owned by `loaderHideEvent`, not by the styling layers.

#### Scenario: Default loader hides on READY

- **WHEN** no `loaderHideEvent` option is provided and the app sends its `READY` event
- **THEN** the loader element gains the `dial-overlay-loader--hidden` class and is hidden

#### Scenario: Custom loaderHideEvent postpones hiding

- **WHEN** `loaderHideEvent` is set to `READY_TO_INTERACT` and only `READY` has been received so far
- **THEN** the loader does NOT yet carry `dial-overlay-loader--hidden` and remains visible until
  `READY_TO_INTERACT` is received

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

### Requirement: destroy() releases all resources

`ChatOverlay.destroy()` SHALL remove the `window` `message` listener, remove the iframe and loader from `root`, and reject the internal readiness gate (so any request awaiting readiness rejects rather than hanging forever). Calling `destroy()` twice SHALL NOT throw.

#### Scenario: Listener is removed on destroy

- **WHEN** `destroy()` is called and a `message` event is subsequently dispatched matching a pending request
- **THEN** the destroyed instance's internal state is not mutated by that event

#### Scenario: Pending request rejects after destroy

- **WHEN** `overlay.getMessages()` is called and `destroy()` is invoked before any response arrives
- **THEN** the `getMessages()` promise rejects

#### Scenario: Double destroy is safe

- **WHEN** `destroy()` is called twice in a row
- **THEN** no error is thrown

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

### Requirement: Toggle/close/fullscreen buttons are keyboard-accessible

Every button `ChatOverlayManager` creates (toggle, close, fullscreen) SHALL be a real `<button>` element with a non-empty, English-default `aria-label` describing its action (e.g. "Open chat", "Collapse", "Open full screen"), reachable and activatable via keyboard (native button semantics — no `tabIndex="-1"` or click-only handlers), with a visible `:focus-visible` treatment at least as prominent as its `:hover` treatment.

#### Scenario: Toggle button has an accessible name

- **WHEN** `ChatOverlayManager.createOverlay(...)` runs
- **THEN** the created toggle `<button>` has a non-empty `aria-label`

#### Scenario: Buttons are focusable via keyboard

- **WHEN** a user tabs through the page containing a `ChatOverlayManager` overlay
- **THEN** the toggle, close, and (if enabled) fullscreen buttons each receive focus in DOM order without any `tabindex` override

### Requirement: Conversation-list methods forward requestId'd promises like existing v1 methods

`getConversations()`, `getSelectedConversations()`, `selectConversation(id)`, `createConversation(options?)`, `createLocalConversation()`, `deleteConversation(id)`, and `renameConversation(id, newName)` SHALL each dispatch a single request through the same `send()`/readiness-gate/timeout machinery every other `ChatOverlay` method already uses (`chat-overlay-protocol`'s request/response matching requirement) — no separate transport path is introduced for these seven methods.

#### Scenario: getConversations waits for ready

- **WHEN** `overlay.getConversations()` is called before the handshake completes
- **THEN** no `postMessage` call is made until `ready()` resolves, identically to `getMessages()`

#### Scenario: createConversation times out like any other request

- **WHEN** `overlay.createConversation({ firstMessage: 'Hi' })` is called with `requestTimeout: 50` and no response arrives within 50ms
- **THEN** the returned promise rejects with an error mentioning `CREATE_CONVERSATION` and `50`, matching the existing timeout error shape

### Requirement: README documents the seven new methods and the createConversation compatibility break

`libs/chat-overlay/README.md` SHALL document `getConversations`, `getSelectedConversations`, `selectConversation`, `createConversation`, `createLocalConversation`, `deleteConversation`, and `renameConversation` with usage examples, and SHALL call out explicitly that `createConversation`'s option-object signature replaces the historical positional `(parentPath?, local?)` shape used by pre-`@epam/ai-dial-chat-overlay` overlay integrations, including what happened to `parentPath` (dropped, no equivalent) and `local` (replaced by omitting `firstMessage`).

#### Scenario: README documents the signature change

- **WHEN** `libs/chat-overlay/README.md` is inspected
- **THEN** it contains a note that `createConversation`'s signature changed from a positional `(parentPath?, local?)` shape to `(options?: { deploymentId?; firstMessage? })`, explaining the removal of `parentPath` and the `local` → omitted-`firstMessage` mapping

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

### Requirement: README documents enabledFeatures usage on setOverlayOptions

`libs/chat-overlay/README.md` SHALL document `setOverlayOptions`'s expanded parameter shape, including an example showing `enabledFeatures` used to change which UI sections the embedded app shows without reconstructing the iframe, and SHALL note that this array replaces (not merges with) any previously-sent `enabledFeatures`.

#### Scenario: README shows a setOverlayOptions enabledFeatures example

- **WHEN** `libs/chat-overlay/README.md` is inspected
- **THEN** it contains a code example calling `setOverlayOptions({ enabledFeatures: [...] })` and a note that the array replaces the previous value rather than merging with it

### Requirement: ChatOverlay stores and transmits provider-mode option

`ChatOverlay`'s constructor SHALL accept the new optional `auth` field on `ChatOverlayOptions` and store it alongside the other options. When `sendCurrentOverlayOptions()` serializes the `SET_OVERLAY_OPTIONS` payload, it SHALL include `authProviderUiModes` in the payload if and only if `options.auth?.providerUiModes` is set and non-empty; if the map is absent or empty, the field SHALL be omitted from the payload (matching the pattern used for `theme`, `modelId`, and `overlayConversationId`).

`setOverlayOptions()` SHALL accept an updated `auth` option via the `Partial<Pick<...>>` shape: when `auth` is included in the update, the stored `options.auth` SHALL be replaced. When `auth` is absent from the update, the existing stored `auth` SHALL be preserved. The updated options are re-sent to the iframe via `sendCurrentOverlayOptions()` as before. An in-progress external login attempt (managed by the app side) is NOT affected by this update; the new map takes effect on the next login initiation.

`ChatOverlayOptions` has no `signInOptions` field: the legacy `LegacySignInOptions` shape was removed, and `sendCurrentOverlayOptions()` sends the stored `auth` unchanged.

`libs/chat-overlay` MUST NOT fetch providers, construct `/api` URL paths, read auth/session state, inspect cookies, or encode any knowledge of specific IdP brands.

#### Scenario: Constructor without auth option compiles and behaves as before

- **WHEN** `new ChatOverlay('#root', { domain: 'https://chat.example.com' })` is called
- **THEN** the instance is created without error
- **AND** the `SET_OVERLAY_OPTIONS` payload does NOT include `authProviderUiModes`

#### Scenario: Constructor with auth.providerUiModes transmits authProviderUiModes

- **WHEN** `ChatOverlay` is constructed with `auth: { providerUiModes: { 'my-id': OverlayAuthUiMode.SameWindow } }`
- **AND** `sendCurrentOverlayOptions()` is called
- **THEN** the `SET_OVERLAY_OPTIONS` payload includes `authProviderUiModes: { 'my-id': 'sameWindow' }`

#### Scenario: Empty providerUiModes omits authProviderUiModes from payload

- **WHEN** `ChatOverlay` is constructed with `auth: { providerUiModes: {} }`
- **AND** `sendCurrentOverlayOptions()` is called
- **THEN** the `SET_OVERLAY_OPTIONS` payload does NOT include `authProviderUiModes`

#### Scenario: setOverlayOptions replaces stored auth when provided

- **WHEN** `setOverlayOptions({ auth: { providerUiModes: { 'new-id': OverlayAuthUiMode.External } } })` is called
- **THEN** the stored `auth` is updated to the new value
- **AND** the next `SET_OVERLAY_OPTIONS` payload contains `authProviderUiModes: { 'new-id': 'external' }`

#### Scenario: setOverlayOptions preserves stored auth when absent from update

- **WHEN** the instance has `auth: { providerUiModes: { 'my-id': OverlayAuthUiMode.SameWindow } }` stored
- **AND** `setOverlayOptions({ theme: 'dark' })` is called (no `auth` key)
- **THEN** the stored `auth` is unchanged
- **AND** subsequent `SET_OVERLAY_OPTIONS` still includes `authProviderUiModes: { 'my-id': 'sameWindow' }`

---

### Requirement: README usage example for provider-mode option

`libs/chat-overlay/README.md` SHALL include a usage example demonstrating the `auth.providerUiModes` option. The example MUST show at least two providers with different modes and MUST include a comment stating that `SameWindow` requires the host to verify that the provider supports iframe login for their specific configuration.

#### Scenario: README example type-checks

- **WHEN** the README example TypeScript snippet is type-checked in isolation
- **THEN** it produces no TypeScript errors

#### Scenario: README example includes SameWindow disclaimer comment

- **WHEN** the README is inspected
- **THEN** the `auth.providerUiModes` example contains a comment about host responsibility for verifying iframe compatibility

### Requirement: ChatOverlay styles its own elements through an injected stylesheet, not inline styles

`ChatOverlay` SHALL NOT write inline styles onto the root element, the iframe, or the loader for its
own presentation. Instead, its constructor SHALL append a `<style id="dial-overlay-styles">` element
to `document.head` — at most once per document, guarded on that id, so any number of `ChatOverlay`
instances share one stylesheet — and SHALL apply these classes:

| Class                         | Applied to                                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------------------- |
| `dial-overlay-root`           | The host-provided root element, and only when its computed `position` is `static` or empty. |
| `dial-overlay-iframe`         | The embedded chat iframe (`display: block`, full width/height, no border).                  |
| `dial-overlay-loader`         | The loader element (absolutely positioned over the iframe, centered content).               |
| `dial-overlay-loader--hidden` | The loader once its configured hide event has arrived.                                      |

The stylesheet SHALL use `!important` only on the `dial-overlay-loader--hidden` rule's `display`
declaration, so that hiding the loader cannot be defeated by host CSS or by a `display` entry in
`options.loaderStyles`. Every other declaration SHALL be overridable by host CSS of equal or higher
specificity.

Because this package deliberately ships no CSS file and does not participate in the
`--cs-*`/`buildCssVars` theming channel, every color literal in either injected stylesheet SHALL be
read through a custom property carrying that literal as its fallback, so a host can retheme by
declaring the property on an ancestor instead of overriding the injected source order:

| Custom property                       | Fallback  | Applies to                                               |
| ------------------------------------- | --------- | -------------------------------------------------------- |
| `--dial-overlay-loader-background`    | `#ffffff` | Loader backdrop.                                          |
| `--dial-overlay-loader-color`         | `#2764d9` | Loader foreground, inherited by the spinner's stroke.     |
| `--dial-overlay-btn-background`       | `#2764d9` | `ChatOverlayManager` chrome buttons.                      |
| `--dial-overlay-btn-color`            | `#ffffff` | Chrome button icon.                                       |
| `--dial-overlay-btn-background-hover` | `#1d4fb8` | Chrome button on `:hover` / `:focus-visible`.             |
| `--dial-overlay-btn-outline`          | `#1d4fb8` | Chrome button focus outline.                              |

The four class names, the custom properties, and both `<style>` element ids SHALL be documented in
`libs/chat-overlay/README.md`, since hosts target them from their own CSS. The enum that declares
them SHALL remain internal to the package — it SHALL NOT be exported from
`libs/chat-overlay/src/index.ts`, because hosts consume these names as CSS strings, not as
TypeScript symbols.

`ChatOverlayManager` SHALL keep injecting its own separate `<style id="dial-overlay-manager-styles">`
element for its `dial-overlay-btn` chrome buttons, and both classes SHALL share one injection helper
rather than duplicating the inject-once logic.

#### Scenario: Overlay elements carry classes and no style attribute

- **WHEN** a `ChatOverlay` is constructed on a root element whose computed `position` is `static`
- **THEN** the root element has class `dial-overlay-root`, the iframe has class `dial-overlay-iframe`,
  and the loader has class `dial-overlay-loader`
- **AND** none of the three has a `style` attribute

#### Scenario: Stylesheet is injected once per document

- **WHEN** two `ChatOverlay` instances are constructed in the same document
- **THEN** `document` contains exactly one element with id `dial-overlay-styles`

#### Scenario: Root positioning class is not applied over existing positioning

- **WHEN** a `ChatOverlay` is constructed on a root element whose computed `position` is `fixed`
- **THEN** the root element does NOT get the `dial-overlay-root` class
- **AND** its existing `position` is left untouched

#### Scenario: Host loaderClass is added alongside the default loader class

- **WHEN** a `ChatOverlay` is constructed with `options.loaderClass` set to `'host-loader'`
- **THEN** the loader element carries both `dial-overlay-loader` and `host-loader`
- **AND** the default class is NOT replaced, so the loader keeps its positioning and centering

#### Scenario: loaderStyles remains the inline escape hatch

- **WHEN** a `ChatOverlay` is constructed with `options.loaderStyles`
- **THEN** those entries are applied as inline styles on the loader and therefore take precedence over
  the injected stylesheet
- **AND** they are the only inline styles the loader carries

#### Scenario: An inline display from loaderStyles does not survive hiding

- **WHEN** a `ChatOverlay` is constructed with `loaderStyles: { display: 'flex' }` and the configured
  hide event arrives
- **THEN** the loader gains the `dial-overlay-loader--hidden` class and its inline `display` is removed
- **AND** every other `loaderStyles` entry remains applied

#### Scenario: Host retheming through custom properties

- **WHEN** a host declares `--dial-overlay-loader-color` on an ancestor of the overlay root
- **THEN** the loader's spinner adopts that color without the host needing an `!important` override
- **AND** with the property unset the injected fallback `#2764d9` applies

---

### Requirement: `ChatOverlay` transmits `authAutoSignInProvider`

`libs/chat-overlay/src/lib/ChatOverlay.ts` SHALL store `options.auth.autoSignInProvider` with the rest of the `auth` object it already keeps, and `sendCurrentOverlayOptions()` SHALL include `authAutoSignInProvider` in the `SET_OVERLAY_OPTIONS` payload if and only if `options.auth?.autoSignInProvider` is a non-empty string. An absent, empty, or whitespace-only value SHALL be omitted from the payload, matching the existing treatment of `authProviderUiModes` and of `theme` / `modelId` / `overlayConversationId`.

`setOverlayOptions()` already replaces the whole `auth` object when the caller passes `auth`, so a host SHALL be able to add, change, or drop `autoSignInProvider` after construction with no new parameter: the next payload reflects the new value, and dropping it omits the field.

The iframe's `allow` permissions attribute and `sandbox` tokens SHALL be unchanged by this option.

State ownership: the value lives in `ChatOverlay`'s own `options`, the same place `auth.providerUiModes` lives. The library SHALL NOT resolve the provider, call any auth endpoint, or decide whether auto sign-in is possible — that is the app's decision, per `overlay-provider-auth-ui-mode`.

i18n: none. RTL: none — no rendered surface changes.

FEATURE GATE: not gated behind `ENABLED_FEATURES` / `ENABLED_FEATURES_ROLES`.

#### Scenario: Constructor with `auth.autoSignInProvider` transmits the field

- **WHEN** a `ChatOverlay` is constructed with `auth: { providerUiModes: { keycloak: OverlayAuthUiMode.SameWindow }, autoSignInProvider: 'keycloak' }`
- **THEN** the `SET_OVERLAY_OPTIONS` payload includes `authAutoSignInProvider: 'keycloak'`
- **AND** it still includes `authProviderUiModes: { keycloak: 'sameWindow' }`

#### Scenario: No `auth` option omits the field

- **WHEN** a `ChatOverlay` is constructed with no `auth` option
- **THEN** the `SET_OVERLAY_OPTIONS` payload does not include `authAutoSignInProvider`

#### Scenario: Empty provider id omits the field

- **WHEN** a `ChatOverlay` is constructed with `auth: { autoSignInProvider: '   ' }`
- **THEN** the `SET_OVERLAY_OPTIONS` payload does not include `authAutoSignInProvider`

#### Scenario: `setOverlayOptions` updates the transmitted provider id

- **WHEN** `setOverlayOptions({ auth: { providerUiModes: { keycloak: OverlayAuthUiMode.SameWindow }, autoSignInProvider: 'keycloak' } })` is called on an overlay constructed without `auth`
- **THEN** the resulting `SET_OVERLAY_OPTIONS` payload includes `authAutoSignInProvider: 'keycloak'`

#### Scenario: `setOverlayOptions` can drop the provider id

- **WHEN** `setOverlayOptions({ auth: { providerUiModes: { keycloak: OverlayAuthUiMode.SameWindow } } })` is called on an overlay that previously sent `authAutoSignInProvider`
- **THEN** the next `SET_OVERLAY_OPTIONS` payload does not include `authAutoSignInProvider`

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
