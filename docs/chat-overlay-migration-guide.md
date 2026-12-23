# Migrating the Overlay from the Legacy DIAL Chat

This guide is intended for teams that embedded the legacy DIAL Chat through
the `@epam/ai-dial-overlay` package and are migrating to the new chat overlay,
`@epam/ai-dial-chat-overlay`.

The new overlay preserves the core integration model—an iframe communicating
through `postMessage`—but it is not a complete drop-in replacement. Before
upgrading, you must update the deployment configuration, npm package, parts of
the API, and the set of UI feature flags.

## Migration overview

1. Deploy the new chat with overlay mode enabled and the required host origins
   allowlisted.
2. Replace `@epam/ai-dial-overlay` with `@epam/ai-dial-chat-overlay`.
3. Remove obsolete authentication options and `hostDomain`.
4. Replace raw event and feature-flag strings with the exported enums.
5. Adapt changed methods and remove calls to methods that are not supported
   yet.
6. Update every host site that reads a message or conversation field — the
   protocol now carries narrow projections, not the chat's own entities.
7. Verify authentication, the handshake, core operations, and resource
   cleanup.

## 1. Prepare the new chat deployment

In the legacy chat, overlay mode was enabled with:

```dotenv
IS_IFRAME=true
ALLOWED_IFRAME_ORIGINS=https://portal.example.com
```

In the new chat, use:

```dotenv
OVERLAY_ENABLED=true
ALLOWED_IFRAME_ORIGINS=https://portal.example.com
```

`ALLOWED_IFRAME_ORIGINS` is a comma-separated list containing the exact origins
of the host applications, for example:

```dotenv
ALLOWED_IFRAME_ORIGINS=https://portal.example.com,https://admin.example.com
```

An origin includes the scheme, hostname, and port if it is non-standard. Do
not include a path:

```text
Correct:   https://portal.example.com
Incorrect: https://portal.example.com/support
```

An entry may also use a single leading `*.` wildcard label to allow an entire
subdomain family instead of listing every host:

```dotenv
ALLOWED_IFRAME_ORIGINS=https://*.example.com
```

This matches `https://portal.example.com` and `https://a.b.example.com`, but
not the bare apex `https://example.com` — list the apex separately if it must
also be allowed. The wildcard label must be the leftmost part of the host; a
bare `*`, a wildcard elsewhere in the host, or a path/query on either form are
all rejected at boot.

Both settings are required:

- If `OVERLAY_ENABLED=false`, the application runs in normal mode.
- If the allowlist is empty, CSP prevents the application from being embedded.
- Incoming overlay messages are validated against the same allowlist.
- After the handshake, the chat accepts active requests only from the origin
  that established the trusted overlay session.

Do not use `*` in production. The new overlay intentionally requires an exact
origin and does not send data with `postMessage(..., '*')`. The only messages
posted to `'*'` are the two bootstrap events, `INIT_READY` and `READY`, which
the embedded chat emits before any host origin is known; they carry no
payload. Every message that carries data — responses and all later events —
is posted to the exact origin that completed the handshake.

### External document previews

If the embedded chat previews PDFs or Office documents hosted outside the chat
origin, configure their trusted origins separately on `chat-api`:

```dotenv
OVERLAY_ENABLED=true
ALLOWED_IFRAME_ORIGINS=https://portal.example.com
ALLOWED_CONNECT_ORIGINS=https://documents.example.com
```

`ALLOWED_IFRAME_ORIGINS` controls embedding and iframe permissions; it does not
permit the viewer's network requests. `ALLOWED_CONNECT_ORIGINS` extends CSP
`connect-src` in both the enforced and report-only policies. If the portal also
hosts the documents, list its origin in both settings. Restart `chat-api` and
reload the iframe to receive the updated policy.

Document requests originate from the chat iframe, so a cross-origin document
server must allow the **chat origin**, not just the parent portal origin, through
CORS. This setting does not change the document server's authorization. See the
[CSP configuration reference](../apps/chat-api/README.md#content-security-policy)
and [legacy migration notes](legacy-chat-migration-guide.md#external-document-previews).

For PDFs, matching external origins in `ALLOWED_CONNECT_ORIGINS` also enable
browser-managed credentials. The document server must allow the exact chat
origin with `Access-Control-Allow-Origin` and send
`Access-Control-Allow-Credentials: true`; `*` is not sufficient. A valid session
and browser permission to send its cookies are still required. These PDF
requests reject redirects and require a direct document response. No additional
environment variable is needed.

### Authentication in the embedded chat

External login remains the safe default. When there is no authenticated
session, the user sees a **Log in** button. The login flow opens in a new tab
or window, after which the iframe detects the new session without reloading.

For a cross-site iframe in an HTTPS deployment, use:

```dotenv
OVERLAY_ENABLED=true
ALLOWED_IFRAME_ORIGINS=https://portal.example.com
AUTH_COOKIE_SECURE=true
```

In this configuration, the authentication cookie uses
`SameSite=None; Secure`. For local HTTP development, use
`AUTH_COOKIE_SECURE=false`; the cookie remains `SameSite=Lax`, so the host and
chat must run in a compatible same-site localhost setup.

The following legacy client-side authentication options are no longer
supported:

- `signInInSameWindow`
- `signInOptions.logInHint`
- `signInOptions.validationUserEmail`
- `signInOptions.explicitToken`

If the host application relied on a login hint, a user-validation email, or an
explicit token, that flow cannot currently be migrated one-to-one. The user
completes the new chat's standard login flow instead — externally by default,
or inside the iframe for a provider mapped to same-window login.

`signInOptions.autoSignIn`, `signInOptions.signInProvider`, and
`signInOptions.signInInNewWindow` are no longer accepted either; their
successor, `auth.autoSignInProvider` plus a `providerUiModes` entry, is
described in [Start login automatically](#start-login-automatically).

`signInOptions.explicitToken` has no replacement because the new chat
authenticates through a BFF that keeps the OIDC session in an encrypted
`HttpOnly` cookie: the access token never reaches the browser, and the
embedded SPA authenticates every `/api/*` call by cookie. See
[BFF authentication with an encrypted session cookie](./auth/auth-bff-encrypted-cookie.md).

The BFF can additionally authenticate a request that carries an
`Authorization: Bearer <token>` header, verifying it against the issuing
provider's JWKS — see
[Header bearer-token authentication](./auth/auth-bff-encrypted-cookie.md#61-header-bearer-token-authentication-optional-extension).
That path is not a successor to `explicitToken` and does not restore
host-supplied token login for the overlay: the embedded SPA sends no
`Authorization` header (its API client is configured with
`credentials: 'include'` only), the overlay protocol has no field to carry a
token into the iframe, and the iframe's initial document load is a plain
browser navigation that cannot carry a header in any case. It is intended for
programmatic API callers, and enabling it widens the BFF's trust boundary from
"our SPA in a browser" to "anyone holding a valid IdP token".

### Configure per-provider overlay login modes

Hosts that have verified iframe compatibility for a specific provider
configuration may opt that provider into same-window login:

```ts
import { ChatOverlay, OverlayAuthUiMode } from '@epam/ai-dial-chat-overlay';

const overlay = new ChatOverlay('#chat-root', {
  domain: 'https://chat.example.com',
  auth: {
    providerUiModes: {
      'azure-ad': OverlayAuthUiMode.External,
      keycloak: OverlayAuthUiMode.SameWindow,
    },
  },
});
```

Map keys are exact provider IDs returned by `GET /api/v1/auth/providers`, not
the provider labels shown in the login UI. The currently supported IDs are
`auth0`, `azure-ad`, `azure-b2c`, `gitlab`, `google`, `keycloak`, `ping-id`,
`cognito`, and `okta`. A provider is returned by the endpoint only when it is
registered in the chat backend configuration.

When `providerUiModes` contains at least one entry, the embedded login gate
shows all providers registered by the backend. Providers mapped to
`SameWindow` continue login inside the iframe. Explicitly `External`, omitted,
or unrecognized entries open login in a separate browser tab or window.
During an external attempt, selecting any provider again stops the previous
session polling and replaces the current attempt with a new one.

When `providerUiModes` is absent or empty, the overlay retains the original
single **Log in** button. That button opens the standard login page externally,
where the user can choose from all registered providers.

`External` is the fallback for every omitted provider and for an unrecognized
mode. `SameWindow` is an explicit per-provider opt-in: the host is responsible
for verifying that the provider's authorization pages support iframe login
for that exact tenant and configuration.

There is no automatic recovery after a same-window attempt navigates the
iframe away from the chat. If the provider blocks framing, the chat cannot
inspect or replace the resulting cross-origin error page. Remove the
`SameWindow` entry (or change it to `External`) to roll back that provider.

The map can also be replaced or cleared at runtime:

```ts
await overlay.setOverlayOptions({
  auth: { providerUiModes: {} },
});
```

## 2. Replace the library and configuration

Legacy package:

```bash
npm install @epam/ai-dial-overlay
```

Replace it with:

```bash
npm remove @epam/ai-dial-overlay
npm install @epam/ai-dial-chat-overlay
```

A minimal migrated integration looks like this:

```ts
import {
  ChatOverlay,
  OverlayEventType,
  OverlayFeature,
} from '@epam/ai-dial-chat-overlay';

const overlay = new ChatOverlay('#chat-root', {
  domain: 'https://chat.example.com',
  theme: 'dark',
  modelId: 'gpt-4o',
  overlayConversationId: 'conversation-id',
  requestTimeout: 20_000,
  loaderHideEvent: OverlayEventType.ReadyToInteract,
  enabledFeatures: [
    OverlayFeature.Header,
    OverlayFeature.ConversationsSection,
    OverlayFeature.Likes,
  ],
});

await overlay.ready();

const unsubscribe = overlay.subscribe(OverlayEventType.GptStartGenerating, () =>
  console.log('Generation started'),
);

await overlay.sendMessage('Hello!');

// When the host component unmounts:
unsubscribe();
overlay.destroy();
```

### Changes to `ChatOverlayOptions`

| Legacy option              | New option or required action                                                                                  |
| -------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `domain`                   | Preserved. The library now derives the target origin from this URL.                                            |
| `hostDomain`               | Removed. The library automatically sends `window.location.origin`.                                             |
| `theme`                    | Preserved.                                                                                                     |
| `appearance`               | New, optional. Colour-token and celebration-pack overrides; see [Appearance overrides](#appearance-overrides). |
| `onAppearanceRejected`     | New, optional. Called when the app rejects the handshake's `appearance`.                                       |
| `modelId`                  | Preserved.                                                                                                     |
| `overlayConversationId`    | Preserved.                                                                                                     |
| `auth.providerUiModes`     | New optional per-provider login mode map; defaults to `External`.                                              |
| `requestTimeout`           | Preserved; defaults to `10000` ms.                                                                             |
| `loaderStyles`             | Preserved as `Record<string, string>`.                                                                         |
| `loaderClass`              | Preserved.                                                                                                     |
| `loaderInnerHTML`          | Preserved. Pass trusted HTML only.                                                                             |
| `loaderHideEvent`          | Preserved, but now use `OverlayEventType`.                                                                     |
| `enabledFeatures`          | Accepts only `OverlayFeature[]`.                                                                               |
| `newConversationsFolderId` | Removed because the new chat does not have conversation folders.                                               |
| `enabledFeaturesData`      | Not supported.                                                                                                 |
| `messageButtons`           | Not supported.                                                                                                 |
| `signInOptions`            | Removed. Move `autoSignIn`/`signInProvider` to `auth.autoSignInProvider` plus a `providerUiModes` entry.       |
| `signInInSameWindow`       | Removed. Map the provider to `OverlayAuthUiMode.SameWindow` in `auth.providerUiModes`.                         |

`setOverlayOptions()` now accepts only fields that can be changed dynamically:
`theme`, `modelId`, `overlayConversationId`, `enabledFeatures`, `auth`, and
`appearance`. Do not pass `domain`, `hostDomain`, the request timeout, loader
settings, or `onAppearanceRejected` to it.

`modelId` takes a deployment id or a deployment reference. It is applied to the
current selection as soon as the deployment list loads, and it stays the
default for every new chat opened in the overlay for the rest of the session.
It outranks the user's own saved selection, their "Default agent for new
chats" preference, and the operator's pinned default, so a first-time user
opens on the host's agent too. An explicit pick in the model selector still
wins for the current chat. An unknown `modelId` is ignored, and the default
agent is chosen the usual way.

### Iframe attributes and browser permissions

The library owns the `<iframe>` element and its security attributes; they are
not configurable. Check them against the host page's own CSP and
`Permissions-Policy` before rolling out:

```text
sandbox = allow-same-origin allow-scripts allow-modals allow-forms
          allow-popups allow-downloads allow-popups-to-escape-sandbox
allow    = clipboard-write
           + microphone   when `voice-input` is in `enabledFeatures`
           + fullscreen   after `allowFullscreen()` is called
```

`allow-popups` and `allow-popups-to-escape-sandbox` are what let the external
login flow open in a real browser tab, and `allow-downloads` is what lets a
user save an attachment — a host that re-frames the overlay under a stricter
sandbox breaks both. The `allow` list only delegates a permission the host
document already holds: if the host page's `Permissions-Policy` does not
grant `microphone` or `fullscreen` to the chat origin, the corresponding
feature stays blocked no matter what the overlay requests.

## 3. Account for the new handshake and error handling

The initialization sequence is now:

```text
iframe -> host: INIT_READY
iframe -> host: READY
host   -> iframe: SET_OVERLAY_OPTIONS
iframe -> host: SET_OVERLAY_OPTIONS/RESPONSE
iframe -> host: READY_TO_INTERACT
```

`overlay.ready()` resolves only after `READY_TO_INTERACT`, when the first active
conversation has been selected or the composer is ready. On the composer,
"ready" includes the deployment list having loaded, so
`createConversation({ firstMessage })` without a `deploymentId` can resolve the
default deployment straight after `ready()`. In legacy
integrations, readiness could be reached as early as `READY`.

Practical implications:

- Call the chat API after `await overlay.ready()`.
- Calls made earlier are queued by the library.
- A queued call's timeout starts when the request is actually posted to the
  iframe, not when it enters the queue.
- Every request receives a `requestId` and `expiresAt`.
- A request the embedded chat cannot execute rejects immediately with
  `ChatOverlayRequestError` instead of waiting out the request timeout;
  inspect its `code` and `requestType` fields.
- `setOverlayOptions()` may be called before `ready()` because it participates
  in the handshake.
- `destroy()` rejects pending requests and removes the iframe, loader, and
  `message` listener.

To keep the loader visible until the overlay is fully ready, set:

```ts
loaderHideEvent: OverlayEventType.ReadyToInteract;
```

The default `loaderHideEvent` is `OverlayEventType.Ready`.

### Appearance overrides

`theme` still selects a catalog theme by id and stays the way to choose one.
The optional `appearance` option is a second channel next to it. It overrides
colour tokens in the `bg-`, `text-` and `stroke-` families and names registered
celebration packs per event. It carries no URL, script or free-form CSS. Limits:
256 tokens, values of at most 128 characters, 16 pack references, 32 KiB in
all. The library checks the shape before it sends anything; the
[library README](../libs/chat-overlay/README.md#appearance-overrides) lists every
rule.

- Omitting `appearance` keeps the current overrides, `null` clears them, and an
  object replaces them all at once.
- An app that supports appearance applies `theme` and `appearance` from one
  `SET_OVERLAY_OPTIONS` together, or rejects the whole update with
  `INVALID_PAYLOAD` and `issues` (see below). It never applies part of an
  update and never stores the overrides as the user's preference.
- That app advertises its support in the options response, so the capability
  handshake looks like this:

```text
host   -> iframe: SET_OVERLAY_OPTIONS { hostDomain, theme: 'light',
                                        appearance: { tokens: { 'bg-layer-base': '#f7f9fc' } } }
iframe -> host:   SET_OVERLAY_OPTIONS/RESPONSE { applied: true, capabilities: { appearance: 1 } }
```

`overlay.getCapabilities()` returns those capabilities: `undefined` before the
first response, `{ appearance: 1 }` from an app that supports this contract,
and `{}` from an older app.

| Host library | Embedded app | Result                                                                                  |
| ------------ | ------------ | --------------------------------------------------------------------------------------- |
| older        | older        | Unchanged.                                                                              |
| older        | newer        | `appearance` is never sent; `theme` applies; the extra `capabilities` field is ignored. |
| newer        | older        | `appearance` is ignored; `theme` applies; `getCapabilities()` returns `{}`.             |
| newer        | newer        | `theme` and `appearance` apply together, or the whole update is rejected with `issues`. |

If the app rejects only the appearance of the handshake's update, the library
sends the update once more without it and calls `onAppearanceRejected`, so
`ready()` still resolves. A `setOverlayOptions()` call made while the
handshake was in flight takes precedence, and the library then does neither.
A rejected `setOverlayOptions()` call restores the
options it changed in the library, so the next update does not repeat them.

`appearance` styles the chat inside the iframe. The `--dial-overlay-*` custom
properties style the loader and the `ChatOverlayManager` chrome on the host
page, outside the iframe.

### Request-level error codes

`ChatOverlayRequestError.code` is one of the four values exported as
`OverlayRequestErrorCode`:

| Code                              | Raised when                                                                                                                             |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `ACTIVE_CONVERSATION_UNAVAILABLE` | An active-conversation method was called while the empty composer is open. Raised immediately instead of waiting out the timeout.       |
| `CONVERSATION_LIST_UNAVAILABLE`   | A conversation-list method was called on a screen that does not mount the conversation list.                                            |
| `INVALID_PAYLOAD`                 | The request payload does not match the method contract, for example a missing or non-string conversation id or a rejected `appearance`. |
| `REQUEST_EXECUTION_FAILED`        | The embedded chat accepted the request and then failed while executing it.                                                              |

An `INVALID_PAYLOAD` rejection of an appearance carries `issues` (also on
`ChatOverlayRequestError.issues`). Each issue is `{ path, reason }`, for example
`{ path: 'appearance.tokens.bg-layer-base', reason: 'INVALID_COLOR' }`. It
never repeats the rejected value. Every other error has `issues: []`.

| `reason`            | Meaning                                                                |
| ------------------- | ---------------------------------------------------------------------- |
| `NOT_AN_OBJECT`     | A value that must be a plain object is something else.                 |
| `UNKNOWN_FIELD`     | A key the contract does not define, such as a URL field.               |
| `TOO_LARGE`         | The appearance is over 32 KiB of UTF-8 JSON.                           |
| `TOO_MANY_ENTRIES`  | More than 256 tokens or 16 pack references.                            |
| `TOKEN_NOT_ALLOWED` | A token name outside the `bg-`, `text-` and `stroke-` families.        |
| `INVALID_COLOR`     | A token value that is not an accepted colour.                          |
| `INVALID_PACK_REF`  | A pack reference that breaks the event id, pack id or version grammar. |

Before `READY_TO_INTERACT`, a request whose integration is not mounted yet is
queued rather than rejected; the two `*_UNAVAILABLE` codes are only produced
after the handshake completes.

These request-level codes are distinct from the domain `error` field the
conversation-list methods return (`NOT_FOUND`, `FORBIDDEN`,
`INVALID_ARGUMENT`) — see below.

## 4. Migrate the public API

### Supported methods

The following methods are available on the new `ChatOverlay`:

| Method                                  | Important notes                                                              |
| --------------------------------------- | ---------------------------------------------------------------------------- |
| `ready()`                               | Waits for `READY_TO_INTERACT`.                                               |
| `getMessages()`                         | Returns messages from the active conversation.                               |
| `sendMessage(content)`                  | Sends a message to the active conversation.                                  |
| `setInputContent(content)`              | Changes the composer content.                                                |
| `setSystemPrompt(prompt)`               | Applies to the next message, not an in-progress generation.                  |
| `setTemperature(value)`                 | Applies to the next message.                                                 |
| `getConversations()`                    | Returns the current in-memory snapshot; it does not force a refresh.         |
| `getSelectedConversations()`            | Returns one active conversation or an empty array when the composer is open. |
| `selectConversation(id)`                | Waits for the selected conversation to load.                                 |
| `createConversation(options?)`          | Its signature has changed; see below.                                        |
| `createLocalConversation()`             | Opens the composer without immediately persisting a conversation.            |
| `deleteConversation(id)`                | Now returns a payload that may contain an error.                             |
| `renameConversation(id, newName)`       | Now returns a payload that may contain an error.                             |
| `setOverlayOptions(options)`            | Accepts only the mutable subset of options.                                  |
| `getCapabilities()`                     | New. Returns the features the embedded app advertised, such as `appearance`. |
| `subscribe(eventType, callback)`        | Uses `OverlayEventType` and returns an unsubscribe function.                 |
| `allowFullscreen()`, `openFullscreen()` | Preserved.                                                                   |
| `destroy()`                             | Idempotently releases resources.                                             |

The legacy `overlay.send(type, payload)` escape hatch is gone — the new
`send()` is private. Hosts that spoke the `@DIAL_OVERLAY` protocol directly
through it must move to the typed methods above; there is no supported way to
post an arbitrary request type.

### Changed response payloads

Several methods that resolved to `void` in the legacy overlay now resolve to a
payload, and one that resolved to a conversation now always resolves to
`null`:

| Method                      | Legacy result      | New result                            |
| --------------------------- | ------------------ | ------------------------------------- |
| `sendMessage(content)`      | `void`             | `{ messages }` after the send         |
| `setSystemPrompt(prompt)`   | `void`             | `{ systemPrompt }` that was persisted |
| `setTemperature(value)`     | `void`             | `{ temperature }` that was persisted  |
| `deleteConversation(id)`    | `void`             | `{ error? }`                          |
| `createLocalConversation()` | `{ conversation }` | `{ conversation: null }` — always     |
| `setInputContent(content)`  | `void`             | `void` (unchanged)                    |

Existing code keeps compiling — the added payloads are additive — but a host
that inferred success from "resolved with nothing" should now read the
returned payload.

### New `createConversation` signature

Legacy API:

```ts
await overlay.createConversation(parentPath, local);
```

New API:

```ts
const result = await overlay.createConversation({
  deploymentId: 'gpt-4o',
  firstMessage: 'Hello!',
});
```

- `parentPath` has no replacement because the new chat does not support
  conversation folders.
- A non-empty `firstMessage` persists the conversation immediately.
- Without `firstMessage`, the method opens a local composer and returns
  `{ conversation: null }`.
- Calling `createConversation()` without arguments is equivalent to
  `createLocalConversation()`.

### Conversation-list operation errors

Check the `error` field returned by `selectConversation`,
`createConversation`, `deleteConversation`, and `renameConversation`:

```ts
const result = await overlay.renameConversation(id, 'New title');

if (result.error) {
  switch (result.error.code) {
    case 'NOT_FOUND':
    case 'FORBIDDEN':
    case 'INVALID_ARGUMENT':
      console.error(result.error.message);
      break;
  }
} else {
  console.log(result.conversation);
}
```

`getConversations()` and `getSelectedConversations()` do not return a domain
`error` field. A request-level failure rejects with `ChatOverlayRequestError`;
a missing protocol response still appears as a timeout.

There is one known asymmetry: the overlay cannot always distinguish an
inaccessible conversation from one that is still loading. In this case,
`selectConversation()` may time out instead of returning an explicit
`NOT_FOUND` error.

### Changed message and conversation shapes

The protocol no longer carries the chat's internal entities. It carries two
narrow projections, `OverlayChatMessage` and `OverlayConversation`. A host
that imports its types from the new package gets compile errors on the
removed fields; a host that kept its own local typings, or passed the values
through `any`, gets `undefined` at runtime instead — so audit these call
sites even if the build stays green.

`getMessages()` and `sendMessage()` return `OverlayChatMessage`:

```ts
interface OverlayChatMessage {
  id: string;
  role: string;
  content: string;
  stages?: OverlayMessageStage[];
}
```

`stages` is the one part of `custom_content` the protocol projects: a message
that carries agent execution stages exposes them as `OverlayMessageStage[]`,
with `index`, `name`, `status` (`null` while running, otherwise
`OverlayStageStatus.Completed`/`Failed`), and the optional `content` and
`tag`. Stage attachments are not projected. There is no per-stage event yet:
subscribe to `GPT_END_GENERATING` and call `getMessages()` to inspect what an
agent did.

Everything else the legacy `Message` carried is gone from the protocol:
the rest of `custom_content` (attachments, state, form schema and value),
`custom_fields.annotations`, `like`, `errorMessage`, `model`, `settings`,
`responseId`, and `templateMapping`. A host that rendered attachments or read
a like state from overlay messages has no replacement. `id` is new — the
legacy `Message` had none, so messages were addressed by array index, which
is also why `deleteMessage(index)` and `updateMessage(index, fields)` have no
successor.

`getConversations()`, `getSelectedConversations()`, `selectConversation()`,
`createConversation()`, and `renameConversation()` return
`OverlayConversation`:

| Legacy field                                   | New field                                  |
| ---------------------------------------------- | ------------------------------------------ |
| `name`                                         | `title`                                    |
| `id`                                           | `id`                                       |
| `updatedAt`                                    | `updatedAt` (now required, epoch ms)       |
| `sharedWithMe`, `publishedWithMe`              | Preserved.                                 |
| —                                              | `isPinned` (new)                           |
| —                                              | `isReadonly` (new)                         |
| `folderId`, `bucket`, `parentPath`             | Removed — the new chat has no folders.     |
| `model`                                        | Removed. Select an agent with `modelId`.   |
| `isPlayback`, `isReplay`                       | Removed with the playback and replay APIs. |
| `permissions`, `author`, `status`, `createdAt` | Removed.                                   |

Grep the host for `conversation.name` first: the `name` to `title` rename is
the substitution reviewers miss most often.

### Methods not supported yet

The following methods are absent from the new overlay:

- `deleteMessage(index)`
- `updateMessage(index, fields)`
- `createPlaybackConversation(id)`
- `stopSelectedPlaybackConversation()`
- `exportConversation(id)`
- `importConversation(data)`

The following legacy events are also absent:

- `MESSAGE_CUSTOM_BUTTON`
- `EDIT_MESSAGE`
- `REGENERATE_MESSAGE`
- `DELETE_MESSAGE`
- `PREV_PLAYBACK_MESSAGE`
- `NEXT_PLAYBACK_MESSAGE`

Before switching, locate these calls in the host application and either remove
the UI that depends on them or keep affected users on the legacy overlay until
the required capability becomes available.

## 5. Migrate events

Do not pass raw event strings manually. The new package exports:

```ts
enum OverlayEventType {
  InitReady,
  Ready,
  ReadyToInteract,
  SelectedConversationLoaded,
  GptStartGenerating,
  GptEndGenerating,
  StopGenerating,
  ConversationsUpdated,
}
```

For example:

```ts
const unsubscribe = overlay.subscribe(
  OverlayEventType.ConversationsUpdated,
  () => refreshHostState(),
);
```

The same event may arrive multiple times, and subscribers are called each
time. If an action must run only once, unsubscribe inside the callback or add
your own guard.

Every new event is a bare notification: the callback receives `undefined`,
not a payload. In particular `SELECTED_CONVERSATION_LOADED` no longer carries
`{ selectedConversationIds }` — call `getSelectedConversations()` from the
callback when you need to know which conversation was loaded.

## 6. Migrate UI feature flags

In the new API, `enabledFeatures` is an `OverlayFeature` array, not a string:

```ts
enabledFeatures: [OverlayFeature.Header, OverlayFeature.ConversationsSection];
```

It uses **replace**, not merge, semantics:

- Omitting `enabledFeatures` preserves the server or default baseline.
- `enabledFeatures: []` explicitly replaces the set with an empty set.
- A later `setOverlayOptions({ enabledFeatures })` call completely replaces
  the previous set.
- Unknown strings are dropped with a warning, but the entire request is not
  rejected. A deprecated-but-recognized string (see [Renamed flags](#renamed-flags))
  resolves to its replacement instead of being dropped.
- If every supplied string is unknown, the resulting set is empty.
- `null` is not supported as a reset-to-baseline sentinel.

Do not send a partial diff. Always send the complete desired set.

`enabledFeatures` controls which UI features exist, not who may create
catalog entities. The server's per-user creation policy
([`CATALOG_CREATION_ROLES`](../apps/chat-api/README.md#catalog-creation-roles))
is a separate condition on every create action. Enabling `custom-apps`,
`schema-apps`, `toolsets`, `prompts` or `skills` from the host keeps their existing
listing and editing, but it does not let a user create a type or schema the
policy denies them. The same applies to an isolated view's feature override.

### Renamed flags

| Legacy flag                | New flag                                                    |
| -------------------------- | ----------------------------------------------------------- |
| `marketplace`              | `catalog` (`OverlayFeature.Catalog`)                        |
| `marketplace-hide-my-apps` | `catalog-hide-my-apps` (`OverlayFeature.CatalogHideMyApps`) |
| `marketplace-table-view`   | `catalog-table-view` (`OverlayFeature.CatalogTableView`)    |
| `custom-applications`      | `schema-apps` (`OverlayFeature.SchemaApps`)                 |

The `marketplace*` renames are hard renames: the legacy strings are no longer
recognized. `custom-applications` is accepted transitionally — it resolves to
`schema-apps` and logs a deprecation warning (in the browser console for an
overlay-supplied set, in the server log for `ENABLED_UI_FEATURES`) rather than
being dropped. Migrate to `schema-apps`; the alias will be removed in a later
release.

It was renamed because the name described the wrong thing: it gates the
catalog's **Create Quick App** entry, i.e. applications built on an
`applicationTypeSchemaId`. Schema-less custom applications are gated by
`custom-apps`, which also controls their editability and the custom-app editor
route. `hide-custom-app-creation` hides both create entries regardless of
either flag.

### Flags replaced by unconditional behavior

The following legacy strings are no longer recognized. Their corresponding
behavior is unconditional in the new chat, so you can normally remove them:

| Legacy flag               | New chat behavior                                                                                                                                                                             |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `custom-logo`             | The logo always comes from theme configuration; use `theme` to select the theme.                                                                                                              |
| `show-layout-dividers`    | Dividers are a permanent part of the UI.                                                                                                                                                      |
| `top-settings`            | The top settings panel is gone; the equivalent controls (temperature, system prompt, response format) live in the chat input's "+" menu. Use `chat-settings` to remove that entry everywhere. |
| `top-chat-model-settings` | The model selector is rendered; use `hide-change-agent` to remove it or `disallow-change-agent` to restrict it.                                                                               |
| `chat-header-border`      | The header bottom border is always rendered.                                                                                                                                                  |
| `chat-input-border`       | The input border is always rendered.                                                                                                                                                          |
| `user-message-align-end`  | User messages are always aligned to the inline end.                                                                                                                                           |

### UI flags not supported yet

The following legacy chat flags are not included in the new `OverlayFeature`:

| Flag                            | Status                                                                        |
| ------------------------------- | ----------------------------------------------------------------------------- |
| `code-interpreter`              | The corresponding toggle integration is absent.                               |
| `compare-mode-disabled`         | Compare mode has not been migrated as an overlay toggle.                      |
| `input-links`                   | Link attachments have not been migrated as an overlay toggle.                 |
| `message-templates`             | Message templates have not been migrated.                                     |
| `hide-top-context-menu`         | No equivalent toggle is available.                                            |
| `top-chat-info`                 | No equivalent toggle is available.                                            |
| `top-clear-conversation`        | No equivalent toggle is available.                                            |
| `chat-full-width-by-default`    | No equivalent toggle is available.                                            |
| `footer`                        | The new UI has no transferable footer section.                                |
| `prompts-panel-toggle`          | The legacy prompts UI has not been migrated.                                  |
| `prompts-section`               | The legacy prompts UI has not been migrated.                                  |
| `showPromptsSectionByDefault`   | The legacy prompts UI has not been migrated.                                  |
| `edit-all-assistant-message`    | Editing assistant messages has not been migrated as a toggle.                 |
| `edit-last-assistant-message`   | Editing assistant messages has not been migrated as a toggle.                 |
| `disabled-playback-controls`    | The playback API and UI are not supported yet.                                |
| `prompts-publishing`            | The legacy prompts UI has not been migrated.                                  |
| `prompts-sharing`               | The legacy prompts UI has not been migrated.                                  |
| `report-an-issue`               | No equivalent toggle is available.                                            |
| `request-api-key`               | No equivalent toggle is available.                                            |
| `md-sidebar-overlay-breakpoint` | Requires a sidebar overlay/backdrop mode that does not exist in the new chat. |

Pass only values exported by `OverlayFeature`. This also protects TypeScript
integrations from typos and removed keys.

### Supported flags and defaults

The new chat supports 59 flags.

Enabled by default:

```text
header
conversations-section
conversations-panel-toggle
showConversationsSectionByDefault
attachments-manager
likes
dislike-comment
input-files
live-chat-interaction
empty-chat-settings
chat-settings
removable-tools
conversations-sharing
applications-sharing
toolsets-sharing
conversations-publishing
schema-apps
code-apps
catalog
file-manager
toolsets
custom-apps
prompts
skills
voice-input
conversation-drafts
```

`chat-settings` and `empty-chat-settings` are not independent. `chat-settings`
is the master switch for the "Chat settings" entry in the chat input's "+" menu
(temperature, system prompt, response format) â turning it off removes the entry
on every screen. `empty-chat-settings` only narrows it to the empty-chat screen,
which renders the entry when both keys are on. To take these settings away from
users entirely, drop `chat-settings`; naming `empty-chat-settings` as well is not
required.

`removable-tools` controls whether the deployment tools shown in the chat input
can be taken off the input. With it on (the default) each tool chip carries a ×
that drops it from the row, and the "+" menu gains a "Tools" entry that brings a
dropped chip back. Drop the key and every chip becomes a persistent on/off
toggle: no ×, no "Tools" entry — and where tools are the only thing that menu
would hold, the "+" button disappears with it. The tools themselves are still
derived from the deployment's configuration schema either way; the key governs
only whether the user can add and remove their chips.

`conversation-drafts` keeps what the user typed into an existing conversation's
input, including skill mentions, for the browser tab session. Switching to
another conversation, opening "New Chat" or reloading the tab no longer loses
it: the text comes back when the conversation is opened again. Drafts are
removed on a successful send, when the conversation is deleted, and on logout.
Because `enabledFeatures` replaces the default set, a host that passes its own
list must include `conversation-drafts` to keep drafts. Leave it out to disable
them; drafts stored while the key was on are then discarded. The New Chat
screen never keeps a draft.

The same `conversation-drafts` key enables the main sidebar's "(draft)"
marker for inactive conversations with unsent input. Omitting the key disables
the marker too. Pinned-project trees and project page lists show no marker;
title search and highlighting never include the marker text.

Disabled by default and enabled explicitly:

```text
hide-custom-app-creation
disabled-send
skip-focus-chat-input-onload
disallow-change-agent
hide-change-agent
hide-conversations-filter
hide-new-conversation
hide-empty-chat-change-agent
catalog-hide-my-apps
catalog-table-view
hide-delete-user-message
hide-edit-user-message
hide-regenerate-assistant-message
hide-user-menu
hide-user-menu-identity
hide-user-settings
hide-keyboard-shortcuts
hide-navigation-menu
show-all-starters
starters-below-greeting
hide-greeting
hide-footer-version
show-agent-description
disable-input-history-navigation
hide-conversation-export
hide-conversation-import
hide-settings-page
hide-usage-page
show-header-logo
show-welcome-icon
hide-starter-icon
show-mobile-header-full-logo
always-show-citation-card
```

#### Navigation sidebar

The chat shows one navigation sidebar in place of the earlier navigation rail,
the conversation panel and the mobile navigation sheet. It carries the
navigation items, the conversation list and the user menu on every page. On a
desktop viewport (1280px and wider) it is a collapsible column (336px expanded,
72px collapsed); below that it is a 320px drawer opened from the header. There
is no flag for it: it replaces the earlier layout for every deployment and
host. A host that must keep the rail, the panel and the sheet keeps running the
earlier release of the chat. A host that composes the libraries itself is not
affected: `NavigationPanel`, `NavigationSheet` and `ConversationPanel` stay
exported, and `NavigationSidebar`, `ConversationList` and
`ConversationListHeader` are the new pieces.

The page headers of Catalog, File manager, Usage and Scheduled tasks (a 72px
row) and the File manager card frame change with it. Settings opens as a
dialog from the sidebar's user menu, and Usage is its own page at `/usage`;
`/settings/usage` redirects there.

Existing layout flags keep a meaning: `conversations-section` off removes the
chats block, `conversations-panel-toggle` off removes the desktop collapse
toggle, `showConversationsSectionByDefault` sets the initial desktop state
(expanded or collapsed) — it is not persisted and the page route never changes
it — `hide-conversations-filter` removes the filter, `hide-new-conversation`
removes the New chat item, `hide-user-menu` removes the user menu — the
sidebar's profile trigger and, on mobile, the same menu in the drawer (the
earlier mobile sheet ignored this key, so a host that set it still showed the
menu there) — `hide-settings-page` removes the Settings entry, and
`hide-usage-page` removes the Usage link.

`hide-user-menu-identity` is deprecated and has no effect. The user menu is the
ui-kit `UserMenu`, which always shows the user's name and email at the top of
its panel, so the key no longer hides that row. Hosts that still send it are
not rejected. To keep the identity off the screen, set `hide-user-menu`, which
removes the whole menu, Log out included.

The sidebar's elements carry their own `dial-navigation-panel-sidebar*` and
`dial-cp-list*` classes; CSS written against `dial-navigation-panel-rail` or
`dial-sb-aside` does not reach them, so review such overrides before upgrading.

`hide-navigation-menu` removes the navigation part of the mobile drawer: the
navigation items, the user menu (profile, language, keyboard shortcuts, log
out) and the Usage link. Reach for it when the host portal already owns
sign-in and sign-out, so the user menu's log-out row would only mislead. The
header's sidebar toggle stays as long as the conversation list remains
reachable through it (`conversations-section` and `conversations-panel-toggle`
on), so the drawer then carries the chats alone. It leaves the desktop sidebar
alone; the user menu is also governed by `hide-user-menu`.

`disallow-change-agent` and `hide-change-agent` both act on the in-chat
agent selector, and either one removes it: a control the user cannot open is
not rendered at all, rather than rendered greyed out. Use
`hide-change-agent` when the agent must stay hidden even though it is
otherwise changeable; use `disallow-change-agent` when the restriction itself
is the point. The empty-chat composer has its own key,
`hide-empty-chat-change-agent`.

`hide-conversations-filter` removes the conversations panel's source filter
row (All / My chats / Shared / Organization). The list keeps every group, so
nothing becomes unreachable — only the control is gone. Because the row is
today the only thing that ever moves the list off the All tab, hiding it
leaves the panel permanently showing all sources. Use it for embeds where one
source is the whole story.

`hide-keyboard-shortcuts` removes the Keyboard shortcuts entry from the user
menu of the mobile drawer. The preference it edits (Enter vs
`⌘`/`Ctrl`+Enter to send) keeps working from its stored value, defaulting to
Enter — hiding the entry pins users to whatever they last chose rather than
disabling the shortcut. `hide-user-settings` also hides this entry; use `hide-keyboard-shortcuts` when the language selector should
stay.

`show-all-starters` changes how a deployment's conversation starters are laid
out on the empty-chat screen. By default the row keeps as many starters as the
measured width allows — at most four — and collapses the rest into a "…"
dropdown; in a narrow embed that usually means one visible starter and a menu.
With the key on, every starter is rendered as its own row and the dropdown is
gone. It does not change which starters the deployment exposes, only their
layout.

`starters-below-greeting` moves the conversation starters on the empty-chat
screen, together with the starter intro text, from below the input to between
the greeting and the input, so a user sees them before starting to type. It
combines with `show-all-starters`, which still controls how the row lays the
starters out.

`hide-greeting` removes the time-of-day greeting ("Good morning, …") from the
empty-chat screen. The operator's welcome-screen description is rendered only
under that greeting, so it disappears too. Without the greeting the input keeps
the wider active-chat width. Starters placed with `starters-below-greeting`
then sit directly above the input.

`hide-footer-version` removes the application version label from the footer
(the `v0.45.0` text in its trailing corner). The label is diagnostic chrome
rather than operator copy, so the operator's `footer` capability flag does not
govern it — an embed that shows the host's own product version reaches for this
key instead. Any footer HTML the operator configured keeps rendering.

`show-agent-description` renders the selected agent's own `description` on the
empty-chat screen, above the greeting and the input, as markdown — links in it
are clickable. It reads the same text the catalog shows on the agent's card, so
an embed that pins one agent can put its scope note or disclaimer in front of
the user before the first message. Nothing renders when the agent has no
description. This is separate from the operator-wide welcome-screen
description, which renders under the greeting for every agent alike and is not
governed by this key.

`disable-input-history-navigation` turns off flipping through the
conversation's previously sent messages with the Up/Down arrow keys in the
chat input. The shell-style recall is unfamiliar to many chat users, so with
the key on the arrow keys only move the caret, as in any other textarea.

`hide-conversation-export` removes conversation export from the UI: the
Export entry (with its "with attachments" / "without attachments" submenu) on
every conversation's row menu, and "Export all" in the conversations panel
menu. Import and Delete all stay. It hides the entry points only — it does
not block the export API.

`hide-conversation-import` removes the Import entry from the conversations
panel menu. Export all and Delete all stay. Like the export key, it hides the
entry point only — it does not block the import API.

`hide-settings-page` removes Settings: the Settings entry in the sidebar's
user menu, on desktop and mobile. A direct `/settings` URL redirects to `/`.
It no longer affects Usage, which moved out of Settings into its own page. The preferences the
page edits keep their stored values. Use it when the host owns user
preferences itself; `hide-user-settings` instead keeps the page and removes
its controls — language, theme, keyboard shortcuts, and the default agent
picker.

`hide-usage-page` removes the Usage page: the Usage link in the sidebar
footer and the "Full usage" link in the usage-limits popover beside the chat
input. A direct `/usage` URL redirects to `/`. It is independent of the
backend `USAGE_LIMITS_CONTROL_ENABLED` flag, which decides whether that
popover's control renders at all.

**Upgrading:** `hide-settings-page` used to hide Usage as well. A host that
relied on it to hide Usage must add `hide-usage-page`.

`show-header-logo` renders the theme logo in the desktop top bar, centered
between the conversation-panel and new-chat buttons and the sources toggle, so
an embed that hides the navigation rail still carries the brand. It uses the
theme's full `logo` image; a theme that defines only a `favicon` shows nothing
there. Below the desktop breakpoint the logo sits in the mobile header, which
shows it whenever `header` is on; with `header` off, `show-header-logo` still
renders that header row, carrying only the logo and none of its buttons. The
mobile header shows the theme's `favicon`, or a smaller full `logo` when the
theme defines no `favicon`.

`show-welcome-icon` renders the theme's welcome icon at the top of the
empty-chat screen, above the agent description and the greeting. The image comes from the theme configuration's
`images.chat-welcome-icon` entry (an SVG or PNG served by the themes host);
nothing renders when the active theme does not define it. The icon is
decorative (`alt=""`) and is shown independently of `hide-greeting`.

`show-mobile-header-full-logo` shows the theme's full `logo` in the mobile
header instead of its `favicon`. A theme that defines no `logo` keeps the
`favicon`. The desktop top bar and the navigation sidebar are unaffected.

`always-show-citation-card` makes a click on an inline citation marker always
open the citation card (Preview, Download and source details). Without it, a
marker that cites a single file opens the preview directly, and a marker clicked
while the preview panel is open previews directly too. A marker that groups
several citations already opens the card; this key gives single-citation
markers the same behavior. Reference chips are unaffected.

`hide-starter-icon` removes the sparkles icon the UI kit renders by default on
every conversation-starter pill, leaving a label-only button. It does not
change which starters render, their order, or how `show-all-starters` /
`starters-below-greeting` lay them out — only the per-pill icon.

`voice-input` additionally adds `microphone` to the iframe's `allow`
attribute. That attribute is computed once, when `ChatOverlay` is
constructed, so `voice-input` must be present in the constructor's
`enabledFeatures`. Adding it later through `setOverlayOptions()` shows the
recording button but leaves the iframe without microphone permission, and
recording fails. The flag itself does not provide an ASR model or replace the
backend configuration required for voice input.

### Start login automatically

A host embedding the chat inside an already-authenticated portal can have the
overlay start login on its own, with no **Log in** click, by naming the
provider:

```ts
const overlay = new ChatOverlay('#chat-root', {
  domain: 'https://chat.example.com',
  auth: {
    providerUiModes: { keycloak: OverlayAuthUiMode.SameWindow },
    autoSignInProvider: 'keycloak',
  },
});
```

This replaces the legacy `signInOptions.autoSignIn` + `signInProvider` pair.
There is no separate boolean: the field's presence enables the behaviour and
its value names the provider, so the option cannot be half-specified the way
the legacy pair could.

Three conditions must hold, and the overlay falls back to the ordinary login
gate — logging one console warning — whenever one does not:

1. **The provider is mapped to `SameWindow`.** Only that mode navigates the
   iframe itself. `External` opens a separate window through `window.open`,
   which a browser blocks when no user gesture triggered it, so an automatic
   `External` attempt would wait on a window that never opened. A provider
   omitted from `providerUiModes` resolves to `External` and is therefore
   skipped too.
2. **The backend registers the provider.** The id must appear in
   `GET /api/v1/auth/providers`, so a typo never navigates the iframe to an
   unknown-provider endpoint.
3. **No attempt for the same URL was started in the last 60 seconds.** The app
   records each automatic attempt in `sessionStorage`; a provider that returns
   the user still unauthenticated — expired IdP session, a consent screen, a
   refused silent authentication — would otherwise loop the iframe. After the
   suppression the user sees the normal gate and can log in manually.

#### Migrating a legacy `signInOptions` block

`ChatOverlay` no longer accepts `signInOptions`: TypeScript rejects the block,
and a JavaScript host's block is silently ignored. A host that passed the
provider in from its own configuration — the common legacy shape — moves both
fields into `auth`:

```diff
- signInOptions: {
-   autoSignIn: true,
-   signInProvider: hostSettings.dialSignInProvider,
- },
+ auth: {
+   providerUiModes: {
+     [hostSettings.dialSignInProvider]: OverlayAuthUiMode.SameWindow,
+   },
+   autoSignInProvider: hostSettings.dialSignInProvider,
+ },
```

The provider is named twice on purpose: `autoSignInProvider` asks for the
automatic start, and the `providerUiModes` entry is the host's assertion that
this provider's login page renders inside an iframe. A legacy block without
`signInInNewWindow` was already relying on that same in-iframe navigation, so
the mapping records what the integration was doing all along.

Two things to check while migrating:

- **The id must be one the backend registers.** `GET /api/v1/auth/providers`
  is the list; a value that is not in it is skipped with a warning instead of
  navigating. Confirm the id your host configuration supplies still matches
  after the move, because the legacy value came from the old chat's own
  provider registry.
- **An empty configuration value stays safe.** An absent, empty, or
  whitespace-only id disables the automatic start and leaves the login gate,
  which is how the legacy pair behaved when `signInProvider` was unset.

As with the legacy option, this is worth enabling when the user already holds a
session with the provider: the value is the silent round-trip through the IdP,
not rendering a login form inside the frame. It does not make a provider
frameable — a provider that refuses framing (Azure sends
`X-Frame-Options: deny`) must stay on `External` and keep the button.

### Server baseline

The new chat operator can define a baseline for all clients:

```dotenv
ENABLED_UI_FEATURES=header,conversations-section,likes,input-files
```

This is also a complete replacement set, not an addition to the defaults. If
the variable is absent or empty, the built-in baseline of 27 default-on flags
out of the 52 supported is used. Entries the server does not recognize — including
the renamed and retired legacy strings listed above — are logged and dropped;
if every entry is unrecognized, the built-in baseline is used instead. An overlay host may replace the server baseline with
its own `enabledFeatures`; the server baseline is not a security ceiling.

Do not use UI flags as an authorization mechanism. The backend must restrict
access to data and operations regardless of whether a button is hidden.

## 7. Migrate `ChatOverlayManager`

Use an instance of the new manager when you need a ready-made floating widget:

```ts
import {
  ChatOverlayManager,
  OverlayPosition,
} from '@epam/ai-dial-chat-overlay';

const manager = new ChatOverlayManager();

manager.createOverlay({
  overlayId: 'support',
  domain: 'https://chat.example.com',
  position: OverlayPosition.RightBottom,
  width: 380,
  height: 600,
  allowFullscreen: true,
});

await manager.ready('support');
await manager.sendMessage('support', 'Hello!');

manager.hideOverlay('support');
manager.showOverlay('support');
manager.removeOverlay('support');
manager.destroy();
```

Key differences:

- Instantiate the manager with `new ChatOverlayManager()`.
- The identifier option is named `overlayId`, not `id`.
- Manager methods still accept `overlayId` as their first argument.
- `destroy()` releases every overlay and all global listeners.
- The unsupported methods listed above are also absent from the manager.
- `createOverlay()` throws when `overlayId` is already registered, and every
  other method throws on an unknown `overlayId`.

### Changes to `ChatOverlayManagerOptions`

| Legacy option                                                    | New option or required action                                                                                                           |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                                             | Renamed to `overlayId`.                                                                                                                 |
| `position`                                                       | Preserved; type it with the `OverlayPosition` enum instead of a raw string.                                                             |
| `allowFullscreen`                                                | Preserved.                                                                                                                              |
| `width`, `height`                                                | Now `number \| string`; a number is treated as px. Defaults changed from `'540px'` × `'540px'` to `380` × `600`.                        |
| `zIndex`                                                         | Now `number`, not a string. The default changed from `'5'` to `999999`.                                                                 |
| `iconSvg`, `iconHeight`, `iconWidth`, `iconBgColor`, `iconColor` | Removed. The toggle button's icon and colors are fixed.                                                                                 |
| —                                                                | New: `toggleButtonAriaLabel`, `closeButtonAriaLabel`, `fullscreenButtonAriaLabel` — supply translated strings, they default to English. |

The chrome is no longer assembled by the host. `createOverlayToggle()`,
`createFullscreenButton()`, `createCloseButton()`, and `updateOverlay()` are
gone; `createOverlay()` builds the panel, the toggle, the close button, and —
when `allowFullscreen` is set — the fullscreen button, and re-lays them out on
`resize` and `orientationchange`. Below a 1280px viewport the panel ignores
`position`, `width`, and `height` and covers the full screen.

`ChatOverlayManager.setOverlayOptions(overlayId, options)` accepts the same
mutable subset as `ChatOverlay.setOverlayOptions()` — `theme`, `modelId`,
`overlayConversationId`, `enabledFeatures`, `auth` and `appearance` — and
forwards it to that overlay, so per-provider login modes and appearance
overrides can be changed at runtime on a manager-created overlay too.
`ChatOverlayManager.getCapabilities(overlayId)` returns that overlay's
`getCapabilities()`.
