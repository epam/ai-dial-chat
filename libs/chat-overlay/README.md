# @epam/ai-dial-chat-overlay

Embeddable `ChatOverlay`/`ChatOverlayManager` widget for hosting a DIAL Chat instance inside a third-party page.

## Overview

`@epam/ai-dial-chat-overlay` lets a host page embed a running DIAL Chat instance as an iframe and control it over a `postMessage` protocol (`@DIAL_OVERLAY`), without the host needing same-origin access. `ChatOverlay` manages a single embedded iframe: it performs the readiness handshake, exposes chat-only methods (`getMessages`, `sendMessage`, `setInputContent`, `setSystemPrompt`, `setTemperature`, `setOverlayOptions`, `getCapabilities`), and lets the host subscribe to chat/generation lifecycle events. `ChatOverlayManager` builds on top of `ChatOverlay` to create one or more fixed-position, toggle/close/(optional) fullscreen widgets — the common "chat bubble in the corner of the page" pattern — forwarding every `ChatOverlay` method keyed by an `overlayId`. Use `ChatOverlay` directly when you already own the layout and just need to mount an iframe somewhere in it; use `ChatOverlayManager` when you want the ready-made floating-widget chrome.

The library is vanilla DOM/TypeScript with no React dependency, so it can be used from any frontend stack. It has no network dependency beyond `postMessage` to the embedded app's origin — it never sends messages to `'*'` once the app's origin is known.

## Installation

```json
{
  "dependencies": {
    "@epam/ai-dial-chat-overlay": "*"
  }
}
```

## Protocol API

Protocol types, request/event enums, and validation helpers are included in this package and exported from its main entry point:

```ts
import {
  OverlayEventType,
  type OverlayMessageRequest,
} from '@epam/ai-dial-chat-overlay';
```

### Appearance types

`OverlayAppearance` is the shape of the optional `appearance` option (see
[Appearance overrides](#appearance-overrides)). It carries only two things:

- `tokens`: colour-token overrides, keyed by the token name without `--`;
- `celebrationPacks`: event id → `OverlayAppearancePackRef` (`{ packId, version }`).

```ts
import {
  type OverlayAppearance,
  OverlayAppearanceTokenFamily,
} from '@epam/ai-dial-chat-overlay';

const appearance: OverlayAppearance = {
  tokens: { 'bg-layer-base': '#f7f9fc', 'text-accent': '#1d4fb8' },
  celebrationPacks: {
    'new-year': { packId: 'acme-new-year', version: '1.0.0' },
  },
};
```

A token name starts with one of the `OverlayAppearanceTokenFamily` members:
`Bg` (`bg-`), `Text` (`text-`) and `Stroke` (`stroke-`).

`OverlayCapabilities` is what an embedded app advertises in its
`SET_OVERLAY_OPTIONS` response. `appearance` holds the highest appearance
contract version the app accepts: `OVERLAY_APPEARANCE_CAPABILITY_VERSION` (`1`)
for this contract, absent when the app does not support it.

A rejected payload is reported with `OverlayRequestErrorCode.InvalidPayload`
and an `issues` list of `OverlayPayloadIssue` (`{ path, reason }`). An issue
never repeats the rejected value. `OverlayPayloadIssueReason` has these members:

| Member            | Value               | Meaning                                                                |
| ----------------- | ------------------- | ---------------------------------------------------------------------- |
| `NotAnObject`     | `NOT_AN_OBJECT`     | A value that must be a plain object is something else.                 |
| `UnknownField`    | `UNKNOWN_FIELD`     | A key the contract does not define.                                    |
| `TooLarge`        | `TOO_LARGE`         | The serialized value is over its byte limit.                           |
| `TooManyEntries`  | `TOO_MANY_ENTRIES`  | A map has more entries than its limit.                                 |
| `TokenNotAllowed` | `TOKEN_NOT_ALLOWED` | A token name outside the three families or their name grammar.         |
| `InvalidColor`    | `INVALID_COLOR`     | A token value that is not an accepted colour value.                    |
| `InvalidPackRef`  | `INVALID_PACK_REF`  | A pack reference that breaks the event id, pack id or version grammar. |

### Validating an appearance

`validateOverlayAppearance(value)` returns every issue of `value`, or `[]` for
`null` and a valid object. `ChatOverlay` runs it before it stores or sends an
appearance, and an embedded app that advertises the `appearance` capability
runs it again before applying one.

```ts
import {
  OVERLAY_APPEARANCE_LIMITS,
  validateOverlayAppearance,
} from '@epam/ai-dial-chat-overlay';

const issues = validateOverlayAppearance({
  tokens: { 'shadow-md': '#000000' },
  logoUrl: 'https://cdn.example.com/logo.svg',
});
// [
//   { path: 'appearance.tokens.shadow-md', reason: 'TOKEN_NOT_ALLOWED' },
//   { path: 'appearance.logoUrl', reason: 'UNKNOWN_FIELD' },
// ]
console.log(issues.length <= OVERLAY_APPEARANCE_LIMITS.maxIssues); // true
```

It checks:

- that the value is a plain object with no keys besides `tokens` and `celebrationPacks`;
- token names: a family prefix followed by lowercase kebab-case, for example `bg-layer-base`, at most 64 characters;
- token values: a non-empty string of at most 128 characters;
- pack references: the event id and `packId` in lowercase kebab-case, at most 64 characters, `version` in strict semver (`1.0.0`), and no other key;
- the limits in `OVERLAY_APPEARANCE_LIMITS`: 256 tokens, 16 pack references, 32,768 bytes of UTF-8 JSON, and at most 32 issues reported.

An object over the byte limit, or a section over its entry limit, is reported
once and not checked entry by entry. A path names keys from `appearance` down;
a key that does not match `^[A-Za-z0-9_-]{1,64}$` is written as its index, for
example `appearance.tokens[2]`.

The validator does not decide whether a value is a colour. An embedded app that
advertises the capability checks the colour in the browser and refuses `var()`,
`env()`, `attr()` and `url()`, so a value such as `notacolor` passes here and is
rejected by the iframe.

## Classes

### ChatOverlay

Embeds one DIAL Chat iframe into `root` and controls it over `postMessage`.

```ts
import { ChatOverlay, OverlayEventType } from '@epam/ai-dial-chat-overlay';

const overlay = new ChatOverlay('#chat-root', {
  domain: 'https://chat.example.com',
  theme: 'dark',
  modelId: 'gpt-4o',
  overlayConversationId: 'conversation-id',
});

await overlay.ready(); // resolves after the full handshake (READY_TO_INTERACT)

await overlay.sendMessage('Hello!');
const { messages } = await overlay.getMessages();

const unsubscribe = overlay.subscribe(
  OverlayEventType.GptStartGenerating,
  () => {
    console.log('generation started');
  },
);

// Later:
unsubscribe();
overlay.destroy();
```

Provider-specific authentication behavior can be configured per overlay:

```ts
import { ChatOverlay, OverlayAuthUiMode } from '@epam/ai-dial-chat-overlay';

const overlay = new ChatOverlay('#chat-root', {
  domain: 'https://chat.example.com',
  auth: {
    providerUiModes: {
      entra: OverlayAuthUiMode.External,
      keycloak: OverlayAuthUiMode.SameWindow,
    },
    /* Optional: start this provider's login with no user interaction. */
    autoSignInProvider: 'keycloak',
  },
});

/* SameWindow is an explicit opt-in. The host must verify that each provider
 * supports iframe login for its specific configuration before enabling it.
 */
```

`autoSignInProvider` names the provider whose login the embedded app starts on
its own while the session is unauthenticated. Its presence enables the
behavior; there is no separate boolean.

The provider must also be mapped to `OverlayAuthUiMode.SameWindow`, because
only that mode navigates the iframe itself: the `External` path calls
`window.open`, which a browser blocks without a user gesture. The app also
skips the automatic start when the backend does not register the id, and when
it already started one for the same URL in the last 60 seconds — a guard
against an identity provider that returns the user still unauthenticated. Every
skip logs one console warning and leaves the normal login gate in place.

The legacy `signInOptions` shape is no longer accepted. Move
`signInOptions: { autoSignIn: true, signInProvider: 'keycloak' }` to
`auth: { autoSignInProvider: 'keycloak', providerUiModes: { keycloak: OverlayAuthUiMode.SameWindow } }`
(see the [migration guide](../../docs/chat-overlay-migration-guide.md#migrating-a-legacy-signinoptions-block)).

Notes:

- `setSystemPrompt`/`setTemperature` persist onto the active conversation the same way the app's own UI does — the new value takes effect on the _next_ message sent, not retroactively on an in-flight generation.
- `setOverlayOptions` bypasses the readiness gate: it is also how the initial handshake options exchange happens (the library sends it automatically right after receiving the app's `READY` event), so it can be called at any time, including before `ready()` resolves.
- Deferred for a future change: `createPlaybackConversation`, `stopSelectedPlaybackConversation`, `exportConversation`, `importConversation`.

```ts
// Change which UI sections the embedded app shows, without reconstructing the iframe.
// enabledFeatures REPLACES (does not merge with) any previously-sent enabledFeatures.
await overlay.setOverlayOptions({
  enabledFeatures: [OverlayFeature.Header, OverlayFeature.ConversationsSharing],
});
```

#### Message shape and agent stages

`getMessages()` and `sendMessage()` return `OverlayChatMessage` — a narrow
projection of the app's own message, not the chat's internal entity:

```ts
import {
  type OverlayChatMessage,
  OverlayStageStatus,
} from '@epam/ai-dial-chat-overlay';

const { messages } = await overlay.getMessages();

const last: OverlayChatMessage | undefined = messages.at(-1);
const ranCanvasTool = last?.stages?.some(
  (stage) =>
    stage.name === 'Render canvas' &&
    stage.status === OverlayStageStatus.Completed,
);
```

`stages` carries the agent execution stages (tool calls, retrieval steps,
reasoning steps) of a message that has any, and is absent otherwise — a host
reads it to react to what an agent actually did, for example refreshing its own
view after a specific tool has run. Each stage carries `index`, `name`,
`status` (`null` while still running, otherwise an `OverlayStageStatus`), and
the optional `content` and `tag`. Stage attachments are not projected.

Stages are read on demand, not pushed: subscribe to
`OverlayEventType.GptEndGenerating` and call `getMessages()` from the handler
to inspect the finished response.

#### Conversation-list methods

```ts
const { conversations } = await overlay.getConversations();
const { conversations: selected } = await overlay.getSelectedConversations();

// Persists immediately and navigates to the new conversation.
const { conversation } = await overlay.createConversation({
  deploymentId: 'gpt-4o',
  firstMessage: 'Hello!',
});

// Opens the composer without persisting anything — identical to
// createConversation() called with no firstMessage.
await overlay.createLocalConversation();

const { conversation: selectedConversation } = await overlay.selectConversation(
  conversation!.id,
);
await overlay.renameConversation(conversation!.id, 'New title');
await overlay.deleteConversation(conversation!.id);
```

Every method reports a conversation id in one shape: the DIAL Core resource id
`conversations/{bucket}/{path}` with each path segment percent-encoded, as
`getConversations` lists it. A conversation that `createConversation` just made
has that shape too, before and after it appears in `getConversations`. Treat the
id as opaque and pass it back to `selectConversation`, `renameConversation` or
`deleteConversation` as it is. Do not compare ids with `===`. DIAL Core leaves
some characters unencoded (`:`, `@`, `,` and others), so the id of a
conversation the app has not listed yet can spell such a character differently.

`selectConversation`, `createConversation`, `deleteConversation`, and `renameConversation` responses carry an optional `error: { code: 'NOT_FOUND' | 'FORBIDDEN' | 'INVALID_ARGUMENT'; message: string }` field for invalid ids/values/forbidden actions instead of the request silently timing out. `getConversations`/`getSelectedConversations` have no error field — they are snapshot reads with no failure mode beyond the request timeout. One documented asymmetry: `selectConversation`/a persisted `createConversation` for an inaccessible id has no way to distinguish "will never load" from "still loading", so it degrades to the request's ordinary timeout rather than an explicit error.

Request-level failures reject immediately with `ChatOverlayRequestError`. Its
`code` and `requestType` fields can be used for programmatic handling. For
example, calling `getMessages()`, `sendMessage()`, `setInputContent()`,
`setSystemPrompt()`, or `setTemperature()` while the composer is open rejects
with `OverlayRequestErrorCode.ActiveConversationUnavailable` instead of waiting
for the request timeout. Other request-level codes are
`ConversationListUnavailable`, `InvalidPayload`, and `RequestExecutionFailed`.
An `InvalidPayload` rejection of an appearance lists what failed in the
error's `issues`; every other error has `issues: []`.

#### Appearance overrides

`appearance` restyles the embedded chat without a catalog theme. It holds
colour-token overrides in the `bg-`, `text-` and `stroke-` families, plus
references to registered celebration packs. It sits next to the legacy `theme`
string, and both can be sent together: the app applies the theme and paints the
overrides over it. An app that supports overrides keeps them only for the iframe document's
lifetime and never stores them as the user's preference.

```ts
import {
  ChatOverlay,
  ChatOverlayRequestError,
  OVERLAY_APPEARANCE_CAPABILITY_VERSION,
} from '@epam/ai-dial-chat-overlay';

const overlay = new ChatOverlay('#chat-root', {
  domain: 'https://chat.example.com',
  theme: 'light',
  appearance: { tokens: { 'bg-layer-base': '#f7f9fc' } },
  onAppearanceRejected: (error) => {
    // The handshake continued without the appearance.
    console.warn('appearance rejected', error.issues);
  },
});
await overlay.ready();

// Capability handshake: rely on the overrides only when the app supports them.
const supportsAppearance =
  (overlay.getCapabilities()?.appearance ?? 0) >=
  OVERLAY_APPEARANCE_CAPABILITY_VERSION;

// Set: an object replaces every current override, it never merges.
await overlay.setOverlayOptions({
  appearance: {
    tokens: { 'bg-layer-base': '#101828', 'text-primary': '#f2f4f7' },
    celebrationPacks: {
      'new-year': { packId: 'acme-new-year', version: '1.0.0' },
    },
  },
});

// Clear: null removes every override; the selected theme paints alone.
await overlay.setOverlayOptions({ appearance: null });

// Rejection: nothing in the update is applied, theme included.
try {
  await overlay.setOverlayOptions({
    theme: 'dark',
    appearance: { tokens: { 'bg-layer-base': 'notacolor' } },
  });
} catch (error) {
  if (error instanceof ChatOverlayRequestError) {
    console.warn(error.code, error.issues);
    // INVALID_PAYLOAD [{ path: 'appearance.tokens.bg-layer-base', reason: 'INVALID_COLOR' }]
  }
}
```

Update rules:

- **Omitted** `appearance` keeps the current overrides, `null` clears them, and an object replaces them all at once (`{}` leaves none).
- `ChatOverlay` keeps the last value and sends it with every `SET_OVERLAY_OPTIONS`, including the handshake, so a reloaded iframe gets it back.
- The other options keep their own rules: an omitted or `null` `theme`, `modelId`, `overlayConversationId` or `enabledFeatures` leaves the stored value unchanged.

Validation and rejection:

- `ChatOverlay` checks the shape and the limits with `validateOverlayAppearance` before it stores or sends anything (see [Validating an appearance](#validating-an-appearance)). The constructor throws, and `setOverlayOptions` rejects, with a `ChatOverlayRequestError` (`InvalidPayload`, with `issues`).
- An app that supports appearance also checks each colour, and rejects the whole update (theme, model, conversation, features, auth and appearance) when any part fails. `ChatOverlay` then restores the options that call changed, unless a newer call has started since. A timeout restores nothing.
- If the app rejects only the appearance of the handshake update, `ChatOverlay` drops the appearance, calls `onAppearanceRejected`, and sends the update once more without it, so `ready()` still resolves. It skips all of this when `setOverlayOptions` changed the options after the handshake was sent, because that newer call carries the current options.

Capabilities:

- `getCapabilities()` returns `undefined` before the first options response.
- It returns `{ appearance: 1 }` from an app that supports this contract, and `{}` from an older app.

| Host library | Embedded app | Result                                                                                  |
| ------------ | ------------ | --------------------------------------------------------------------------------------- |
| older        | older        | Unchanged.                                                                              |
| older        | newer        | `appearance` is never sent; `theme` applies; the extra `capabilities` field is ignored. |
| newer        | older        | `appearance` is ignored; `theme` applies; `getCapabilities()` returns `{}`.             |
| newer        | newer        | `theme` and `appearance` apply together, or the whole update is rejected with `issues`. |

`appearance` styles the chat inside the iframe. The `--dial-overlay-*` custom
properties in [Styling](#styling) style the loader and the
`ChatOverlayManager` chrome on the host page, outside the iframe.

**Compatibility break:** `createConversation`'s signature replaces the historical positional `(parentPath?, local?)` shape used by pre-`@epam/ai-dial-chat-overlay` overlay integrations with `createConversation(options?: { deploymentId?: string; firstMessage?: string })`. `parentPath` has no replacement — this app has no folder concept for conversations. The old `local` boolean is replaced by omitting `firstMessage`: `createConversation()` called with no `firstMessage` behaves identically to `createLocalConversation()`.

### ChatOverlayManager

Creates one or more `ChatOverlay` instances behind fixed-position toggle/close/(optional) fullscreen chrome.

```ts
import {
  ChatOverlayManager,
  OverlayPosition,
} from '@epam/ai-dial-chat-overlay';

const manager = new ChatOverlayManager();

manager.createOverlay({
  overlayId: 'support-widget',
  domain: 'https://chat.example.com',
  position: OverlayPosition.RightBottom,
  width: 380,
  height: 600,
  allowFullscreen: true,
});

await manager.sendMessage('support-widget', 'Hello!');
const { conversations } = await manager.getConversations('support-widget');
await manager.setOverlayOptions('support-widget', { appearance: null });
const capabilities = manager.getCapabilities('support-widget');
manager.showOverlay('support-widget');
manager.hideOverlay('support-widget');
manager.removeOverlay('support-widget');

// Tears down every overlay and global resize/orientationchange listeners.
manager.destroy();
```

## Options (`ChatOverlayOptions`)

| Option                  | Type                                                                                    | Description                                                                                                                                                                                                             |
| ----------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `domain`                | `string`                                                                                | Full URL of the chat app instance to embed (origin + optional path).                                                                                                                                                    |
| `requestTimeout`        | `number?`                                                                               | Milliseconds to wait for a request's response before rejecting. Defaults to `10000`.                                                                                                                                    |
| `loaderStyles`          | `Record<string, string>?`                                                               | Inline CSS properties applied to the loader element, overriding the injected defaults — except `display`, which is cleared when the loader hides (see [Styling](#styling)).                                             |
| `loaderClass`           | `string?`                                                                               | CSS class added to the loader element alongside `dial-overlay-loader`.                                                                                                                                                  |
| `loaderInnerHTML`       | `string?`                                                                               | Custom HTML rendered inside the loader, replacing the default spinner.                                                                                                                                                  |
| `loaderHideEvent`       | `OverlayEventType?`                                                                     | Event whose receipt hides the loader. Defaults to `OverlayEventType.Ready`.                                                                                                                                             |
| `enabledFeatures`       | `OverlayFeature[]?`                                                                     | Embed-time features to enable, e.g. `OverlayFeature.VoiceInput` for microphone access.                                                                                                                                  |
| `theme`                 | `string?`                                                                               | Theme name applied to the embedded app.                                                                                                                                                                                 |
| `appearance`            | `OverlayAppearance \| null?`                                                            | Colour-token and celebration-pack overrides painted over the theme by an app that supports them; `null` clears them. See [Appearance overrides](#appearance-overrides).                                                 |
| `onAppearanceRejected`  | `(error: OverlayRequestError) => void?`                                                 | Called when the app rejects the handshake's `appearance`; the overlay then continues without it.                                                                                                                        |
| `modelId`               | `string?`                                                                               | Deployment/model id to select in the embedded app.                                                                                                                                                                      |
| `overlayConversationId` | `string?`                                                                               | Conversation id the embedded app should load and display.                                                                                                                                                               |
| `auth`                  | `{ providerUiModes?: Record<string, OverlayAuthUiMode>; autoSignInProvider?: string }?` | Per-provider login UI modes; unconfigured providers default to external login. `autoSignInProvider` starts that provider's login without user interaction, and requires the same provider to be mapped to `SameWindow`. |

`ChatOverlayManagerOptions` extends `ChatOverlayOptions` with `overlayId` (required), `position` (`OverlayPosition`, default `RightBottom`), `width`/`height` (default `380`/`600`), `zIndex` (default `999999`), `allowFullscreen`, and `toggleButtonAriaLabel`/`closeButtonAriaLabel`/`fullscreenButtonAriaLabel`.

## Events (`OverlayEventType`)

| Event                        | Fires when                                                             |
| ---------------------------- | ---------------------------------------------------------------------- |
| `InitReady`                  | Immediately, before any host identity is known.                        |
| `Ready`                      | Once auth/model-load state resolves in the embedded app.               |
| `ReadyToInteract`            | Once, after the active conversation is first selected/loaded.          |
| `SelectedConversationLoaded` | Whenever a conversation finishes loading (initial load or navigation). |
| `GptStartGenerating`         | When a generation starts for the active conversation.                  |
| `GptEndGenerating`           | When a generation completes normally (not on user-initiated stop).     |
| `StopGenerating`             | When the user (or host) stops an in-flight generation.                 |
| `ConversationsUpdated`       | Whenever the app's conversation list changes.                          |

## Styling

The overlay ships no CSS file — the first `ChatOverlay` constructed appends a
`<style id="dial-overlay-styles">` element to `document.head`, once per document,
and elements carry classes instead of inline styles:

| Class                         | Applied to                                                              |
| ----------------------------- | ----------------------------------------------------------------------- |
| `dial-overlay-root`           | The host root element, only when its computed `position` is `static`.   |
| `dial-overlay-iframe`         | The embedded chat iframe.                                               |
| `dial-overlay-loader`         | The loader element.                                                     |
| `dial-overlay-loader--hidden` | The loader once `loaderHideEvent` arrives (`display: none !important`). |

Host CSS of equal or higher specificity can restyle any of these, and
`loaderStyles` is an inline-style escape hatch that wins over both — with one
exception. Visibility is not styling: `dial-overlay-loader--hidden` declares
`display: none !important`, and `hideLoader()` also clears any inline `display`
the host set through `loaderStyles`, so the loader always disappears when
`loaderHideEvent` arrives. Set every other property freely; do not use `display`
to drive loader visibility — configure `loaderHideEvent` instead.

The colors are fixed by design (this lib ships no CSS file and does not
participate in the `--cs-*` / `buildCssVars` theming channel), but each one is
read through a custom property with a literal fallback. Set these on any
ancestor of the overlay root to retheme without an `!important` override:

| Custom property                       | Default                          | Applies to                                               |
| ------------------------------------- | -------------------------------- | -------------------------------------------------------- |
| `--dial-overlay-loader-background`    | `#ffffff`                        | Loader backdrop.                                         |
| `--dial-overlay-loader-color`         | `#2764d9`                        | Loader foreground — the spinner's `currentColor` stroke. |
| `--dial-overlay-btn-background`       | `#2764d9`                        | `ChatOverlayManager` chrome buttons.                     |
| `--dial-overlay-btn-color`            | `#ffffff`                        | Chrome button icon.                                      |
| `--dial-overlay-btn-background-hover` | `#1d4fb8`                        | Chrome button on `:hover` / `:focus-visible`.            |
| `--dial-overlay-btn-outline`          | `#1d4fb8`                        | Chrome button focus outline.                             |
| `--dial-overlay-panel-background`     | `#ffffff`                        | `ChatOverlayManager` panel behind the iframe.            |
| `--dial-overlay-panel-shadow`         | `0 8px 24px rgba(0, 0, 0, 0.24)` | `ChatOverlayManager` panel `box-shadow`.                 |

```css
:root {
  --dial-overlay-loader-background: #131319;
  --dial-overlay-loader-color: #5c8dea;
}
```

`ChatOverlayManager` injects its own
`<style id="dial-overlay-manager-styles">` element for the `dial-overlay-btn`
chrome buttons.

These properties style the host page around the iframe. They do not reach
the embedded chat; restyle the chat itself with the `appearance` option (see
[Appearance overrides](#appearance-overrides)).

## Deployment prerequisites

The embedded app (`apps/chat`) must have overlay mode enabled and the host's origin allowlisted on the backend before a `ChatOverlay`/`ChatOverlayManager` pointed at it will work — see `apps/chat-api/.env.template`'s `OVERLAY_ENABLED` / `ALLOWED_IFRAME_ORIGINS` documentation. Without both, the app's CSP `frame-ancestors` denies the embed outright.

## Sandbox

`apps/chat-overlay-sandbox` (Nx app) exercises both classes against the real built package — run `npm exec nx serve chat-overlay-sandbox` after setting `VITE_CHAT_OVERLAY_HOST` in its `.env.development` to a running, overlay-enabled `apps/chat` instance.

## Building

```sh
npm exec nx build @epam/ai-dial-chat-overlay
```

## Testing

```sh
npm exec nx test @epam/ai-dial-chat-overlay
```
