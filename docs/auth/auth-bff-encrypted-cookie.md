# Auth Architecture: Stateless BFF with Encrypted Cookie Session

**Project:** AI DIAL Chat (React/Vite + NestJS)
**Version:** 1.0 | **Date:** 2026-05-14 | **Status:** Implemented

---

## 1. Goals and Constraints

| Requirement                                                      | Decision                                                    |
| ---------------------------------------------------------------- | ----------------------------------------------------------- |
| Strong security against XSS token theft                          | Tokens MUST NOT be readable by browser JavaScript           |
| Multiple identity providers (Keycloak, Auth0, Okta, Entra ID, …) | Provider-neutral OIDC layer on the server                   |
| No Redis or external session store available                     | Session state lives **inside an encrypted HttpOnly cookie** |
| Greenfield React/Vite SPA + NestJS API                           | NestJS is the confidential OIDC client (BFF)                |
| Compatible with IETF BCP 212 (browser-based apps)                | BFF pattern, code + PKCE, no implicit flow                  |

The chosen pattern is a **Stateless Backend-for-Frontend (BFF)**: NestJS performs the full OIDC dance, encrypts the resulting tokens with an AEAD cipher, and sends them back to the browser as `HttpOnly` cookies. No tokens are ever exposed to JavaScript, and no server-side session store is needed.

---

## 2. High-Level Architecture

![High-level architecture](./auth-diagrams/01-high-level-architecture.svg)

_Source: [`auth-diagrams/01-high-level-architecture.mmd`](./auth-diagrams/01-high-level-architecture.mmd)_

Key properties:

- The SPA never touches `access_token` or `refresh_token`.
- The cookie payload is opaque to the browser (AEAD-encrypted).
- The BFF decides which IdP to use per request via `:providerId`.
- The API tier remains stateless — every NestJS pod can decrypt the cookie with the shared key.

---

## 3. Cookie Design

![Cookie structure](./auth-diagrams/07-cookie-structure.svg)

_Source: [`auth-diagrams/07-cookie-structure.mmd`](./auth-diagrams/07-cookie-structure.mmd) — browser cookie jar → JWE on the wire → server-side plaintext._

### 3.1 Cookie Contents

The session is a JWE (`alg: dir`, `enc: A256GCM`) whose plaintext payload is:

```json
{
  "v": 2,
  "sid": "0d3e6a…",
  "providerId": "keycloak",
  "sub": "user-123",
  "at": "<access_token>",
  "rt": "<refresh_token>",
  "at_exp": 1715600000,
  "session_exp": 1718188400,
  "rt_exp": 1715686400,
  "iat": 1715596400,
  "claims": { "roles": ["admin"], "email": "u@x.io" }
}
```

### 3.2 Cookie Attributes

| Attribute  | Value                                                 | Reason                                                                                                       |
| ---------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `HttpOnly` | `true`                                                | JS cannot read or write                                                                                      |
| `Secure`   | `true` by default                                     | HTTPS only; local HTTP smoke mode disables it together with HSTS and CSP `upgrade-insecure-requests`         |
| `SameSite` | `Lax` by default; `None` for secure overlay embedding | Blocks most CSRF in the normal app; allows cross-site iframe requests only when overlay embedding is enabled |
| `Path`     | `/`                                                   | One cookie for whole app                                                                                     |
| `Max-Age`  | Remaining effective session lifetime                  | Server enforces the same deadline; see §3.5                                                                  |
| `Name`     | `__Host-chat.sess`                                    | `__Host-` prefix locks host/path; runtime drops this prefix when `AUTH_COOKIE_SECURE=false`                  |

### 3.3 Size Considerations

Browsers cap individual cookies at ~4 KB. Entra ID access tokens can be large, so the BFF writes the encrypted session as one cookie while it fits, and splits it into numbered chunks when it does not:

- `__Host-chat.sess` — single-cookie mode
- `__Host-chat.sess.0`, `__Host-chat.sess.1`, ... — chunked mode

Each chunk uses the same `HttpOnly`, `Secure`, resolved `SameSite`, `Path=/`, and `Max-Age` attributes as the single cookie. When local `AUTH_COOKIE_SECURE=false` is enabled, the runtime names are `chat.sess`, `chat.sess.0`, `chat.sess.1`, and so on.

### 3.4 Encryption Keys

- Active key + 1–2 previous keys for rotation without forced logout.
- 32-byte random secrets from env — `AUTH_SESSION_SECRET` and `AUTH_SESSION_PREV_SECRET` (KMS integration is deferred; see §6).
- Implemented with [`jose`](https://github.com/panva/jose) (`CompactEncrypt` / `compactDecrypt` in `apps/chat-api/src/auth/session/session.service.ts`).

---

### 3.5 Session Lifetime Policy

All payload timestamps use Unix **seconds**. Login and successful token refresh set
`session_exp = now + AUTH_SESSION_MAX_AGE_SECONDS` (default **2592000 seconds / 30 days**).
The setting is a positive integer up to 2147483647; invalid values fail startup.
The requested `offline_access` scope does not select a session lifetime.
Configuration changes apply to new logins and successful renewals; an already-issued
cookie retains its deadline until renewal.

The effective deadline is:

| Tokens available                  | Effective deadline         |
| --------------------------------- | -------------------------- |
| Refresh token with known expiry   | `min(session_exp, rt_exp)` |
| Refresh token with unknown expiry | `session_exp`              |
| No refresh token                  | `min(session_exp, at_exp)` |

`rt_exp` is optional and contains only a supported provider-reported deadline.
For Keycloak, a positive integer `refresh_expires_in` in the token response is
added to the exchange start time, conservatively excluding network latency.
Keycloak zero denotes no advertised bound; missing or unusable metadata is
unknown. This extension is not assumed for other providers, and refresh tokens
are not decoded as JWTs. The provider can still reject or revoke a token earlier.

Required cookie authentication triggers refresh when the access token or effective
session deadline is less than 60 seconds away. A successful exchange renews
`session_exp` and `iat`, after verifying that the existing session deadline has not
already elapsed. New Keycloak expiry metadata updates `rt_exp`; a replacement
refresh token without a known expiry
clears the previous token's deadline. If the same token is retained and no new
expiry metadata is available, its known deadline is preserved. Without a refresh
token, the proactive 60-second refresh window is skipped: authorization lasts
until the earlier of access-token or session expiry.

A route marked `@RequireAccessTokenHeadroom()` — today
`POST /api/v1/conversations/completions` and
`POST /api/v1/projects/:id/conversations/completions` — also refreshes once more than half of
the access token's lifetime (`at_exp - iat`) has passed, so a long-running
generation starts with nearly a full lifetime (§5.2.3). A refresh triggered only
by this rule never rejects the request: when it fails while more than 60 seconds
of the token remain, the request is authorized with the current token and the
failure is logged.

`CookieSessionStrategy` rejects invalid, legacy, or expired sessions before any
refresh/bucket calls, then rechecks expiration after asynchronous work. Equality
with the deadline is expired. Required authentication responds with 401 and
clears base/chunked cookies. Upstream refresh failures do not clear cookies: the
frontend recovery probe must be able to observe a winning pod’s rotated cookie.
An absorbed refresh race authorizes only while the old access token and session
remain valid, without renewing or rewriting the cookie, including after lazy bucket
resolution. Bucket-only cookie rewrites also preserve the current session deadline.
Optional authentication returns no user without
refresh or cookie mutation, and also rejects expired access tokens. Cookie
`maxAge` in Express is the remaining effective lifetime in milliseconds; the
browser's `Max-Age` attribute is in seconds. `SessionService.decrypt` itself only
decodes ciphertext so legacy/expired cookies can still be processed for logout.

**Upgrade:** normal authorization requires v2 payloads. V1 sessions require login
again because they lack an explicit application session deadline and their `rt_exp`
was fabricated from scopes. Deploy auth replicas together to avoid mixed enforcement.
Existing login transaction cookies retain their original ten-minute window.
Rollback restores the old expiration behavior; coordinate session invalidation
if reverting. No server-side session data needs migration.

This is a rolling Chat session lifetime: successful renewals can keep an active
session alive beyond 30 days from login. There is no separate absolute limit from
the original login time. Renewal is driven by protected requests, not a background
timer; optional authentication never renews a session. The IdP may immediately
authenticate a new login using its
existing SSO session. Already-authorized streaming responses are not terminated
by a timer at this deadline; subsequent requests must pass authorization again.

The default and rolling policy match [NextAuth’s session configuration](https://next-auth.js.org/configuration/options#session),
which the legacy Chat used without overriding `maxAge`. The renewal trigger is
adapted to the BFF: NextAuth reissues its JWT from the session handler, whereas this
BFF renews after a successful token exchange. This avoids rewriting token-bearing
cookies on every API request. OAuth-token expiry is separate from the application
session deadline; `offline_access` never implies a specific lifetime.

---

## 4. Multi-Provider Registry

![Multi-provider registry](./auth-diagrams/02-provider-registry.svg)

_Source: [`auth-diagrams/02-provider-registry.mmd`](./auth-diagrams/02-provider-registry.mmd)_

Each provider entry is a confidential OIDC client configured through `openid-client`:

```ts
type ProviderConfig = {
  id: string;
  issuer: string;
  clientId: string;
  clientSecret: string;
  scope: string;
  audience?: string;
  rolesClaim?: string;
  adminRoles?: string[];
  postLogoutRedirectUri: string;
};
```

For providers configured with a host URL, that URL is the OIDC discovery
location. The registry replaces the provisional configured issuer with the
canonical `issuer` from the discovered provider metadata before validating
authorization callbacks or bearer tokens. Consequently, an internal cluster
discovery URL may safely resolve metadata whose canonical issuer is the
externally advertised identity, while RFC 9207 issuer matching remains exact.

Discovery, and every subsequent token, userinfo, revocation, or JWKS request `openid-client` makes,
honor `HTTP_PROXY`/`HTTPS_PROXY`/`NO_PROXY` when set, via
`apps/chat-api/src/net/proxy-agent.setup.ts` — see
`apps/chat-api/README.md` "Corporate proxy support". The registry copies the
discovery HTTP hook onto each issuer instance (JWKS) and client instance
(token exchange/refresh, userinfo, revocation), because `openid-client` v5
does not inherit it from the `Issuer` constructor. Without it, a deployment
that can only reach the internet through a corporate proxy fails to start:
discovery runs in `ProviderRegistryService.onModuleInit()`, so a hung
connection there blocks `NestFactory.create(AppModule)` and boot fails with
`ETIMEDOUT`.

Login URLs become `/auth/login/:providerId?callbackUrl=<app-url>`. The active provider is encoded in the session, so refresh and logout always use the correct IdP; the validated `callbackUrl` is encoded in the short-lived transaction cookie so the callback can return the browser to the correct SPA origin/page.

A deployment reached on more than one public URL — the internal URL plus a Microsoft Entra application proxy external URL, say — lists the others in `AUTH_ADDITIONAL_CALLBACK_BASE_URLS`. The `tx` and session cookies are host-only, so the IdP must return the browser to the host it started on: when the `callbackUrl` origin is one of these URLs, `login` builds the IdP `redirect_uri` on it and stores that `redirect_uri` in the transaction cookie, and `callback` exchanges the code with the stored value as is (the cookie is server-encrypted, so a callback that reaches an instance configured without that URL mid-rollout still succeeds). The BFF never derives the URL from `Host` or `X-Forwarded-Host`. `CsrfGuard`, the logout origin check, the post-logout redirect and the toolset sign-in `redirectUri` check accept the same origins.

---

## 5. Flow Diagrams

### 5.1 Login Flow (Authorization Code + PKCE)

![Login flow](./auth-diagrams/03-login-flow.svg)

_Source: [`auth-diagrams/03-login-flow.mmd`](./auth-diagrams/03-login-flow.mmd)_

The transient `tx` cookie holds only `{ state, nonce, code_verifier, providerId }`, lives 5–10 minutes, and is deleted immediately after callback.

The callback allowlists `job_title` from the ID token for forwarding as
`X-JOB-TITLE` on Core completion, deployments-list, rating, and transcription
requests. If Keycloak's ID token has no non-empty string value, the callback
queries the discovered UserInfo endpoint with the access token, when available.
It copies only a non-empty string `job_title`, and only when UserInfo's `sub`
matches the validated ID-token subject. This restores the legacy Keycloak
profile source; other providers keep their ID-token path. A failed lookup or
subject mismatch leaves the optional value unset and does not block login.

The same allowlist keeps the OIDC `picture` claim (the user's avatar URL) when
it is an absolute `http(s)` URL; any other value is dropped from the claims.
Keycloak realms often expose `picture` only in UserInfo, so the Keycloak lookup
above also runs when the ID token has no usable `picture`, and copies it under
the same subject check. An ID-token value is never replaced by a UserInfo one.

Some realms put the image itself in UserInfo as a base64 `data:` URL. That is
too large for the session cookie, so the callback stores only a `pic` flag on
the payload when the value is a JPEG, PNG, GIF or WebP of at most 256 KiB (SVG
is refused because it can carry script). `GET /api/v1/auth/me/picture` then
re-reads UserInfo with the session's access token, checks the subject again,
and returns the decoded bytes with their image type and
`Cache-Control: private, max-age=3600`. It answers 404 when the session has no
inline picture or UserInfo no longer supplies a usable one, and 502 when the
lookup fails.

`GET /api/v1/auth/me` returns `pictureUrl`: the `http(s)` claim, or
`/api/v1/auth/me/picture?u=<key>` for an inline picture, omitted when there is
none. `<key>` is a short SHA-256 of the provider id and subject. The path is
the same for every user and the image is cached for an hour, so without it a
second user signing in on the same browser would see the first user's picture.
The endpoint ignores the query and always serves the session's own picture.
The SPA renders it in place of the initials badge and falls back to initials
when it is absent or fails to load.
Claims are captured at login; transparent token refresh does not reload them.

#### 5.1.1 Overlay External Login

When Chat runs inside an overlay iframe and the session bootstrap resolves as unauthenticated, the SPA does not start the normal automatic redirect inside the iframe. While app config is still loading in a framed window, the protected route tree is not rendered yet, so the normal redirect cannot race ahead before overlay eligibility is known. External IdP pages can block iframe rendering with `X-Frame-Options` or `frame-ancestors`, so the overlay instead renders a login gate with a user-triggered "Log in" action.

Clicking the action opens the existing BFF login flow in a new browser tab/window:

1. The overlay opens `/login?callbackUrl=<encoded-overlay-close-url>` with `window.open(..., '_blank')`, so browser settings decide whether this is a tab or a separate window. The callback URL points to the same-origin `/overlay-close` route.
2. The provider picker still uses `GET /api/v1/auth/login/:providerId`, so the backend OIDC transaction and encrypted session cookie handling remain unchanged.
3. After `GET /api/v1/auth/callback/:providerId` sets the session cookie, the BFF redirects the external auth tab/window to `/overlay-close`; that route calls `window.close()` and renders no UI.
4. The iframe polls through `UserContext.refresh({ setLoading: false })`, whose frontend API path calls `GET /api/v1/auth/me`, until the newly established cookie is observable from the iframe context. That authenticated current-user response is the completion signal, matching the old chat's reliable overlay auth behavior. Polling starts after one full 5 second interval, each next poll is scheduled only after the previous one settles, and the successful refresh updates `UserContext` without reloading the iframe. The login attempt has no hard polling timeout: after 2 minutes the gate shows a retryable long-wait message and later polls run every 15 seconds until success, replacement by another login attempt, or unmount.

When logout is confirmed inside an overlay, the SPA clears the current user state but does not navigate the iframe to the top-level `/login` route. The existing protected route remains under `RequireAuth`, which replaces it with the same external login gate as soon as the status becomes unauthenticated. Normal, non-overlay logout continues to navigate to `/login`.

For cross-site overlay hosts, the session cookie must be sent from a third-party iframe after being set in the top-level external auth tab/window. When `OVERLAY_ENABLED=true`, `ALLOWED_IFRAME_ORIGINS` is non-empty, and secure cookies are enabled, the backend therefore emits auth cookies with `SameSite=None; Secure`. Local insecure cookies keep `SameSite=Lax`; cross-site overlay authentication should be tested over HTTPS.

The external auth window receives no token, session id, or credential material from the iframe; it receives only the same-origin `callbackUrl`. Popup/tab blocked paths leave the login gate visible with a retry option. While an attempt is waiting, the login controls remain available; selecting one clears the previous attempt's timers, best-effort closes its auth window, and starts the replacement attempt. Popup `closed` observations are not used as completion signals because IdP COOP headers can make opener-window signals unreliable after provider navigation. No backend endpoint or cookie payload change is required for this flow.

### 5.2 Authenticated API Request with Transparent Refresh

![Authenticated API request with refresh](./auth-diagrams/04-api-request-refresh.svg)

_Source: [`auth-diagrams/04-api-request-refresh.mmd`](./auth-diagrams/04-api-request-refresh.mmd)_

#### 5.2.1 Lost Refresh-Token Races Across Pods

`RefreshService`'s in-flight mutex (`inFlight: Map<sid, Promise<SessionPayload>>`) only dedupes concurrent refreshes within a single pod — there is no shared store to coordinate across replicas. When two near-simultaneous requests carrying the same not-yet-rotated cookie land on two different pods (a duplicated browser tab racing the original, or several parallel requests one tab fires on waking from idle), both independently exchange the same one-time-use refresh token; the loser gets `invalid_grant` from the IdP.

`RefreshService.doRefresh` distinguishes this from a genuine revocation using only data already in the request's own decrypted payload: if `payload.at_exp` is still in the future when `invalid_grant` is received, the access token is still valid — the session is fine, this pod just lost a race it didn't need to enter — so `doRefresh` returns the payload unchanged instead of throwing, and `SessionGuard` re-writes the same (harmless, unrotated) cookie. The next request, on any pod, reads whatever cookie the browser currently holds, which by then reflects the winning pod's `Set-Cookie`. Only when `payload.at_exp` has already passed does `invalid_grant` result in a genuine `UnauthorizedException` — no shared state is introduced.

As defense in depth for the residual window this can miss (the access token expiring at the same instant as the race), the SPA's `UserContext` performs one bounded self-heal probe — a fresh `GET /api/v1/auth/me` — before invalidating a session that was `Authenticated` a moment ago, both when any API call 401s (`onUnauthorized`) and on the focus/visibility identity-revalidation checkpoint's own 401 path. A real logout still fails the probe and invalidates exactly as before; a lost-race collision typically recovers because the winning pod's `Set-Cookie` has, in virtually all realistic timings, already landed in the browser.

#### 5.2.2 Reused Verbatim by Other Domains — Custom Core API Bridge

This flow is not auth-specific plumbing — every non-public route goes through the same global `SessionGuard`/`CsrfGuard` pair and the same `req.user.at` access token, regardless of domain. The disabled-by-default custom Core API bridge (`GET /api/v1/custom-api/:operationId`, `apps/chat-api/src/custom-api/`, see `apps/chat-api/README.md#custom-core-api-operations` and `openspec/changes/archive/2026-10-02-add-configured-core-api-operations/design.md`) is a concrete example: it introduces no new authentication mechanism, no browser-readable token endpoint, and no service/admin credential fallback. It calls Core with exactly the caller's own `req.user.at`, the same as any other authenticated BFF route, and a Core 401/403 is propagated as a sanitized error rather than retried with an elevated identity.

#### 5.2.3 Long-Running Generations and Access-Token Expiry

A foreground generation (`POST /api/v1/conversations/completions`) outlives the request that started it: the SSE headers are sent before the model answers, so that response can never carry a refreshed cookie, and the generation keeps running after the browser disconnects. DIAL Core checks the upstream completion's token once, when the request opens, but the generation also re-reads its conversation every 10 s and writes the final answer at the end — with a token that may have expired by then ([#10244](https://github.com/epam/ai-dial-chat/issues/10244)).

`GenerationCredentialsService` (`apps/chat-api/src/auth/credentials/`) closes that gap without a shared store:

- **What is remembered.** While a cookie session has a running generation on an instance, that instance keeps the latest access token and its expiry for the session's principal key (`c:<sid>`), in memory only. `CookieSessionStrategy` offers the token of every request it accepts (after any refresh); an offer replaces the known token only when it expires later. Nothing is kept for a session without a generation, and the entry, with its token, is dropped when the session's last generation settles.
- **Headroom at the start.** `POST /api/v1/conversations/completions` and `POST /api/v1/projects/:id/conversations/completions` refresh the session once half of the access token's lifetime is spent (§3.5), so the new cookie is set before the SSE headers and the generation starts with nearly a full lifetime.
- **How a generation uses it.** The generation's marker re-reads and its terminal write ask for the freshest unexpired token known for the session, falling back to the start token; the upstream completion request keeps the start token. A terminal write that DIAL Core still rejects with `401` is repeated once when a fresher token is known (`foreground-generation-lock`).
- **Deferred terminal write.** When a cookie session's terminal write is still rejected with `401`, the stream reports `conversation_save_failed` with `status: 401` as before, and the instance also keeps one deferred write (`ForegroundDeferredWrites`, `apps/chat-api/src/conversations/streaming/`). It runs once, as the same conditional update, with the first token the session presents to this instance that expires later than the rejected one — typically when the user reopens the chat — and is dropped when the generation's marker expires (about `MAX_GENERATION_DURATION_MS` after the start), on shutdown, or beyond 100 per instance. Deferred writes live in memory only, so an instance restart loses them. A client recovery save that settles the marker first (`PUT /api/v1/conversations` or `PUT /api/v1/projects/:id/conversations/:conversationName` with `settlesGenerationId`) makes the deferred write a no-op.
- **Logout.** `POST /api/v1/auth/logout` makes the instance forget the session's known token; its running generations keep only their start tokens.
- **Scope.** The registry is per instance. With one replica, or sticky sessions, the browser's own requests (`/auth/me`, usage, the conversation watch) refresh the generation's credential as a side effect. With several replicas and no affinity, the generating instance may never see a fresh token; the browser's recovery save (`chat-hooks-conversation-stream`) then stores the answer and releases the conversation. Header-token callers own their token's lifetime, so their generations keep the token they started with.
- **Opt-in in-stream renewal.** For a provider whose operator sets `AUTH_<PROVIDER>_REUSABLE_REFRESH_TOKEN=true` (see `apps/chat-api/README.md` "Reusable refresh tokens"), a generation whose known tokens all expire within 60 seconds — or whose write was just rejected with `401` — renews its access token from the session's refresh token through `RefreshService`, sharing that service's per-`sid` mutex with the browser's own requests on the instance. The renewal never sets a cookie itself. Because `RefreshService` hands one in-flight exchange to every caller with the same `sid`, a browser request that refreshes on the instance while a renewal is in flight receives that renewal's result, and `CookieSessionStrategy` writes it as the session cookie: the generation's copy of the session with the renewed tokens, the same CSRF token and a fresh `session_exp`. With a reusable refresh token that cookie is as valid as the one the browser's own exchange would have produced. Otherwise the renewed tokens stay in the instance's memory for that session's generations; the rolling `session_exp` is not extended, an identity-provider failure is retried no sooner than 30 seconds later, and the exchange is recorded by the refresh-duration metric. A refresh token the IdP rejects (`invalid_grant`, `RefreshTokenRejectedException`, or a race `RefreshService` absorbs) or a session that is no longer valid ends renewal for that session on the instance: the in-memory refresh token is dropped and never exchanged again, and a later generation of the session renews from its own request's session. This is safe only for an IdP that keeps a used refresh token valid (Keycloak with "Revoke Refresh Token" off, Entra ID, Google): the browser's cookie still holds the refresh token it had, so on an IdP that revokes a used refresh token the browser's next refresh fails and the user is signed out.
- **Deployment guidance.** Without the opt-in, long-running agents on several replicas without session affinity need either sticky sessions or an access-token lifetime above `MAX_GENERATION_DURATION_MS`; otherwise the answer is stored only by the browser's recovery save or a deferred write.
- **No new cookie path.** The registry and the opt-in renewal never set or clear a cookie and never expose a token to the browser; only the opt-in renewal uses the refresh token. Its result reaches a cookie only through the existing refresh path, when a browser refresh shares its exchange (above).

### 5.3 Logout (Federated)

![Federated logout](./auth-diagrams/05-logout-flow.svg)

_Source: [`auth-diagrams/05-logout-flow.mmd`](./auth-diagrams/05-logout-flow.mmd)_

Outside an overlay, a completed `POST /auth/logout` is followed by a full document load of `/login`. Before navigating, `useLogout` writes a short-lived marker to `sessionStorage` (`apps/chat/src/utils/signed-out-marker.ts`); the `UserContext` of the load that follows consumes it and starts `Unauthenticated` without its usual `GET /api/v1/auth/me` probe, which could only return a 401 there. The head script `apps/chat/public/boot-prefetch.js`, which otherwise sends that probe before the bundle runs, reads the same marker without consuming it and sends nothing. A failed logout request writes no marker, so a session that may still be alive is probed as usual.

### 5.4 Cross-Pod Stateless Decryption

![Cross-pod stateless decryption](./auth-diagrams/06-cross-pod-stateless.svg)

_Source: [`auth-diagrams/06-cross-pod-stateless.mmd`](./auth-diagrams/06-cross-pod-stateless.mmd)_

Any pod can decrypt any cookie because all pods share the same active key + previous keys. No session affinity is required.

### 5.5 Interactive Sign-In During a Completion (Toolsets and Application External Services)

![Toolset sign-in interrupt](./auth-diagrams/08-toolset-signin-interrupt.svg)

_Source: [`auth-diagrams/08-toolset-signin-interrupt.mmd`](./auth-diagrams/08-toolset-signin-interrupt.mmd) — the same subscribe/report/unsubscribe shape covers both event kinds described below; a dedicated diagram was not added since the only difference is the RPC `method`/payload and which BFF module handles the login step._

**This is a separate flow from application OIDC login (5.1) and does not touch the session cookie.** The user is already authenticated to Chat; this flow lets DIAL Core ask that already-authenticated user to (re)supply credentials mid-completion, via a generic client-channel RPC mechanism, for either of two distinct resource kinds:

- **Toolsets** — a `toolset/signin` event, handled by `apps/chat-api/src/toolsets/` (`POST /api/v1/toolsets/{toolsetName}/login|logout`). These authentication endpoints accept both bucket-qualified toolset references and bucketless platform deployment IDs, including applications configured as toolsets. The BFF derives the upstream `url` from the route parameter and percent-decodes it for Core's credential API without adding a bucket or resource prefix to platform IDs.
- **Application external services** — an `external-service/signin` event (`params.url` identifying an `applications/{bucket}/{app}/external_services/{serviceId}` resource), handled by `apps/chat-api/src/external-services/` (`GET /api/v1/external-services/{appId}/{serviceId}`, `POST .../signin`, `POST .../signout`), proxying DIAL Core's `GET /v1/applications/{appId}/external-services/{id}` and `POST /v1/ops/external-service/signin|signout`.

The client channel also recognizes `resource/consent` questions. Its parser keeps
the original RPC id and takes the asking application from everything before the
last slash. The provider immediately reports `denied` if that identity differs
from `params.application` or if the host disabled the live-interaction overlay.
Decline answers only the current questions: a new valid event with a different
RPC id can show the dialog immediately, with no refusal cooldown. Replayed ids
remain deduplicated on the current channel. Failed automatic denials are swallowed
without retry. Other valid questions become consent rows
in the shared interrupt dialog and pin the channel until answered.
The headless `useResourceConsentInterrupt` independently denies foreign targets
before grouping or loading, using the same self-consent policy as the provider.
It groups valid questions by application, using the row id as the single identity
for status reads and grants, loads
status through the BFF consent adapter, grants before reporting success, and
offers report-only retry for network/server failures and HTTP `408`/`429`.
Questions arriving during a denial report or its retry wait stay undecided;
after those declined reports finish, they appear as a fresh consent row with
reloaded access details. Retry reports only the ids declined by that decision.
Other consent report `4xx`
releases the provider's event and is rethrown for an expiry announcement;
sign-in report failures retain their existing pending behavior.

The consent hook suppresses resolved duplicates only while the request remains
pending. After that event leaves the pending list, a later completion can reuse
the same RPC id on the same channel and gets a fresh consent row. A late report
acknowledgement for an already-removed request does not retain its id.

The app-edge consent hook binds the BFF read and grant operations; the catalog
receives only resolved names, icon URLs, origins, rights and translated labels.
A consent row keeps its identity and Decline action real while access details
load behind an independently timed kit skeleton. Separate always-mounted live
regions announce consent outcomes and sign-in/loading progress, so unrelated
sign-in changes do not repeat the last consent outcome.
One consent has a Decline/Allow footer; mixed
lists use a request-count title and independent actions. Explicit Decline and
"Skip the rest" report denied for their current questions. Failed grants also
report denied. Pending reports can only
retry the existing decision, never grant twice or switch an allowed decision
to a refusal.

Application external-service metadata supports `DIAL_NATIVE`, but its per-service
`signin`/`signout` endpoints do not. For this type, Chat opens the existing
`offline-credentials` OAuth flow, reserves the popup synchronously before fetching
settings, and verifies `connected: true` after the callback. If the user is already
connected, their offline credentials are reused without revocation. The BFF also
forwards Core's `app_level_auth_status` as `appLevelAuthStatus`: application consent
must be `SIGNED_IN` before the flow and is checked again after OAuth. Missing or
unknown consent never reports a successful interrupt. Missing administrator consent
and unavailable offline access have separate dialog messages. The per-service
"Allow offline use" checkbox applies only to API-key/OAuth rows; DIAL-native
application consent is managed separately by an administrator.

This separation follows [Core's external-service controller](https://github.com/epam/ai-dial-core/blob/development/server/src/main/java/com/epam/aidial/core/server/controller/ExternalServiceCredentialsController.java)
and [auth-status enrichment](https://github.com/epam/ai-dial-core/blob/development/server/src/main/java/com/epam/aidial/core/server/service/ResourceAuthStatusEnricher.java).

Both kinds share the exact same channel plumbing:

- The SPA subscribes on demand: `POST /api/v1/client-channel/subscribe`, a BFF-relayed SSE stream proxying DIAL Core's own `/v1/ops/client-channel/subscribe`, is called only when a completion is actually requested (send, edit, regenerate, the automatic first-message start, or the QuickApps preview) — never merely from mounting a streaming-capable route, returning to one, or focusing the tab. One shared channel serves the whole tab; concurrent completions join the same in-flight subscribe rather than opening a second one. The BFF never exposes the session's access token to the browser — it stays server-side, same as every other BFF-proxied call.
- The assigned channel id travels with subsequent completion requests (`X-DIAL-CLIENT-CHANNEL-ID`), so Core can correlate a `toolset/signin` or `external-service/signin` event back to the specific blocked tool call.
- Either event kind surfaces as a row in the same global `SigninInterruptDialog` (the app container wires contexts, `server-api` and translations into `useSigninInterrupt` from `@epam/ai-dial-chat-hooks` and renders the presentational `SigninInterruptDialog` from `@epam/ai-dial-catalog`); the user logs in with the resource's API-key/OAuth mechanics or, for DIAL-native external services, the offline-credentials flow (toolset logins are unchanged from the Catalog/Toolset-Editor flows; the OAuth popup/callback/`BroadcastChannel` handshake is shared verbatim, parameterized by which BFF sign-in call the callback should submit to), and the result is reported back on the same channel (`POST /api/v1/client-channel/report`) so Core can resume or terminate the tool call.
- Gated behind the same `liveChatInteraction` feature flag (`apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`) for both event kinds — no separate flag; unsubscribes on logout, tab close, the flag flipping off, or (absent an unresolved sign-in event) a short idle period once nothing is generating. Returning to a streaming-capable route or focusing the tab no longer subscribes or reconnects by itself — only a new completion request does.
- OAuth (either kind) opens an external-provider popup and tracks it from the initiating Chat tab. The
  Chat response therefore uses `Cross-Origin-Opener-Policy: same-origin-allow-popups` (rather
  than Helmet's `same-origin` default), preventing provider navigation from severing the
  opener's `WindowProxy` and producing a false `popup.closed` cancellation. Before navigating
  externally, the popup still sets its own `window.opener` to `null` to prevent reverse tabnabbing.
  After completing login, the callback removes the authorization code from its address bar,
  writes a non-secret completion marker into its own same-origin URL, and repeats the result over
  `BroadcastChannel` until the initiating tab acknowledges it. The initiating tab keeps listening
  when a cross-origin navigation makes its retained `WindowProxy` appear closed, consumes either
  the channel result or URL marker, and sends the acknowledgement before refreshing toolset
  status. The callback then closes itself, which still works when the opener's stale
  `WindowProxy` cannot close it. A real manual close is treated as cancellation when focus returns
  to the initiating tab. OAuth codes and credentials are never persisted by this handoff.
- **Log in all** (behind `features.toolsetLoginAll`, `TOOLSET_LOGIN_ALL_ENABLED` /
  `TOOLSET_LOGIN_ALL_ENABLED_ROLES`, default off) signs in to every pending toolset target from one
  click: API-key targets first, then OAuth targets, one at a time. The click opens one same-origin
  window on the callback route that waits for the run's commands. For each OAuth step the
  initiating tab applies the stale-credential logout (at most once per toolset in a run), builds the
  step's `state` and authorize URL, and sends `{ runId, windowId, stepId, url, redirectState }` on a
  per-run `BroadcastChannel`; the window stores the redirect state in its own `sessionStorage` and
  navigates itself, so the run survives a provider that severs the tab's `WindowProxy`. The callback
  exchanges the code exactly as for a single login, reports on the step's flow channel, and after the
  acknowledgement waits for the next step instead of closing. Commands carry no token, key, secret or
  code. A failed step leaves its row for an individual retry; a lost window pauses the run behind a
  `Continue with <name>` action that opens a replacement from that click, and a success that arrives
  after its step looked lost still confirms the toolset. Every pending event is reported
  individually on the channel it was raised on, and a failed report is retried alone, without
  another login.

#### Proactive application credential forms

Application details in the Catalog also show these forms before any completion starts.
The Chat `ApplicationCredentials` adapter supplies configured clients to
`useApplicationCredentials` in `libs/chat-hooks`. The hook loads
`GET /api/v1/external-services/{appId}`, an uncached,
session-authenticated endpoint gated by `liveChatInteraction`. It reads DIAL Core's
single-application endpoint through the SDK, because the management listing hides
inline definitions from ordinary users. The response is an array of service identifiers,
public OAuth settings and authentication statuses through an allowlist that excludes secrets.

The reusable `ApplicationCredentials` UI in `libs/catalog` shares the credentials
row, identity icon and configured-key card with toolsets. It accepts normalized
service states, labels and callbacks. `useApplicationCredentialActions` in
`libs/chat-hooks` supplies those callbacks: it classifies the login outcome into a
localized row error and signs out only personal credentials before refreshing.
Chat owns the configured OAuth/offline login and signout operations, the copy,
feature gating and iframe integration.
Each authenticated service has its own API-key or OAuth form, current personal status,
and login/logout actions. Shared credentials are informational; logout is confirmed and
revokes only the user's credentials. DIAL-native services reuse offline access and require
administrator application consent; the form never revokes shared offline credentials.
The optional offline-use consent checkbox starts unchecked. Status is reloaded after
successful mutations, and service-load failures offer retry. Services with `NONE` auth
are omitted. Catalog forms require both backend and overlay `liveChatInteraction` support.

The Quick Apps editor advertises host support via the `applicationCredentials=true`
iframe query parameter. An authenticated agent's chip or advanced-settings action sends
`{ type: 'REQUEST_APPLICATION_CREDENTIALS', appId }`. The Chat host verifies the editor
origin and exact source window, then opens the same forms in a host dialog. API keys,
authorization codes and tokens never cross this message boundary. Both repositories
must include this contract for the action to appear. No client-channel subscription or
chat request is needed, and closing the dialog preserves unsaved Quick app settings.

An editor that already shows one service with its own Connect action can skip the dialog.
When the iframe URL carries `externalServiceLogin=true` (the same gates), it sends
`{ type: 'REQUEST_EXTERNAL_SERVICE_LOGIN', appId, serviceId, offlineUsageConsent }`. After the
same origin and source checks, the host reserves the OAuth popup during the message event,
reads the service's public metadata from `GET /api/v1/external-services/{appId}`, and signs
in through `useExternalServiceLogin` at `USER` level with the editor's offline-use choice,
which the host forwards and never sets itself. OAuth and DIAL-native services are supported;
API-key and `NONE` services are refused. The result,
`{ type: 'EXTERNAL_SERVICE_LOGIN_RESULT', appId, serviceId, success, reason? }`, echoes the
identifiers as sent; no credential crosses the frame in either direction.

### 5.6 Proactive Offline-Credentials Consent (Scheduled Tasks)

![Offline-credentials consent](./auth-diagrams/10-offline-credentials-consent.svg)

_Source: [`auth-diagrams/10-offline-credentials-consent.mmd`](./auth-diagrams/10-offline-credentials-consent.mmd)_

Scheduled Tasks run unattended on a cron trigger via the DIAL Scheduler routed deployment — there is nobody present to click through an interactive OAuth popup at execution time. DIAL Core needs the user to have pre-granted an offline-capable credential (`offline_access` scope) before a schedule can run without them. This flow solicits that one-time consent.

**This is a third, distinct pattern, different from both 5.1 and 5.5:**

- **vs. 5.1 (OIDC login):** this flow never touches the session cookie. The user is already authenticated to Chat; the OAuth round trip here only grants DIAL Core its own separate, long-lived credential for the Scheduler to use later.
- **vs. 5.5 (toolset/external-service sign-in):** the completion-interrupt variants of those flows are _reactive_ — triggered by a DIAL-Core-pushed `client-channel` event mid-completion, because a live tool call is blocked waiting for credentials. This flow is _proactive_ — triggered by the user simply navigating into the Scheduled Tasks section, with no in-flight completion to interrupt.

Mechanics:

- `apps/chat-api/src/offline-credentials/` is a new BFF domain, modeled directly on `apps/chat-api/src/external-services/`: `GET /api/v1/offline-credentials` (status), `POST /api/v1/offline-credentials/signin` (authorization-code exchange), and `POST /api/v1/offline-credentials/signout` (grant revocation), proxying DIAL Core's `GET /v1/user/offline-credentials`, `POST /v1/user/offline-credentials/signin`, and `POST /v1/user/offline-credentials/signout` via `DialClientService` using the session's bearer access token. All routes require either the existing `scheduledTasksEnabled` or `liveChatInteraction` feature flag, so reactive DIAL-native login also works when the Scheduled Tasks UI is disabled. Authentication and CSRF checks still apply. A Core `404` on signout is idempotent success — there was no grant left to revoke — mirroring `ExternalServicesService.signOut`.
- The frontend's `useOfflineCredentialsGate` hook (`apps/chat/src/hooks/offlineCredentials/`) runs this status check once per entry into each route that needs it: the Scheduled Tasks **list** route (`apps/chat/src/pages/ScheduledTasksPage/`, for the login-required banner) and the Settings **Extensions** route (`apps/chat/src/pages/SettingsPage/ExtensionsTab/`, for the service row's action state) — each route-scoped to its own mount, so no double-fetch within a route. It never runs on the create/detail/edit routes, and never on the OAuth callback route, since offline-credentials status is irrelevant to them.
- Whenever the check reports `connected: false`, a non-blocking inline `ScheduledTasksLoginBanner`, hand-composed from ui-kit primitives and design tokens to match the neutral reference surface with a warning icon, renders between the list page's toolbar and its task cards. When Core also reports `available: true` and supplies `connect`, the banner offers a "Log in" action; when Core reports `available: false`, the banner remains visible without an action because the caller's identity provider has no configured offline OAuth client. It never opens automatically as a popup or modal — the OAuth popup opens only after an explicit "Log in" click when that action is available.
- The logout affordance lives in **Settings → Extensions** (`apps/chat/src/pages/SettingsPage/ExtensionsTab/`), not on the Scheduled Tasks page: the tab renders a single external Scheduler auth service row while the deployment has the service configured (the gate reports `Available` — configured and disconnected — or `Hidden` — connected); a Spinner stands in for the whole table while the check is in flight, and no row renders while the deployment reports the service unconfigured or the check errored. The row carries a Name cell (avatar + display name), a Description cell, and an action cell that switches on the gate state — **Log out** while `connected: true`, **Log in** while a login is possible (the gate's `connect` settings present), empty when Core sent no usable `connect` settings; a warning badge marks the avatar while disconnected. Confirming the row's logout dialog calls `POST /api/v1/offline-credentials/signout`, then re-runs the same authoritative status check — only a fresh `connected: false` closes the dialog and switches the row to its Log in state with the warning badge (a signout or refetch failure keeps the dialog open); the login-required banner reappears on the Scheduled Tasks page through its own route-entry check. The Scheduled Tasks list page renders no logout affordance of any kind. The revoke does not cancel scheduled tasks: their future runs fail once they need the revoked grant, until the user logs in again.
- Scheduled-task edit and create submit failures answer the same question the other way around: Core returns a bare `403` both for a genuine permission denial and for the external Scheduler auth service being logged out (no error code distinguishes them), so the submitting flow makes exactly one fresh status check on a `403` (which also yields the `connect` settings when Core sends them) and attributes the failure to the logged-out service only when that check reports `connected: false` with `available: true`. An attributed failure shows a **login-required toast** carrying the failing request's trace id and a "Log in and retry" action — the login is invoked only from that click, whose fresh user activation is what lets the OAuth popup open (no popup is pre-reserved at Save-click time); a successful login automatically re-submits the body re-prepared from the form's current values, the login-failed toast (`scheduledTasks.autoLoginFailedNotification`) appears only when the login fails, and a user-closed popup stays silent. Every other outcome, including a failed check and a failed retried submit, keeps the generic error handling; activation and delete are not blocked by Core in this state and issue no check. The whole submit orchestration — in-flight state, failure branches, the login toast, and the retry — is one shared app-level hook (`useScheduledTaskSubmit`) used by both pages.
- The OAuth popup/callback/`BroadcastChannel` handshake is reused **verbatim** from 5.5's shared toolset OAuth infrastructure, extended with a third `OAuthResourceKind.OfflineCredentials` member on the existing discriminated union — the callback branch is additive, not a fork. `ROUTES.ToolsetSignIn` is reused as the `redirect_uri`; no dedicated callback route was introduced. That infrastructure now lives in `libs/chat-hooks/src/oauth/` and is published from `@epam/ai-dial-chat-hooks` (`openToolsetOAuthPopup` / `navigateToolsetOAuthPopup` / `waitForToolsetOAuthResult`, plus `useOAuthCallbackCompletion` for the popup side), with the callback route supplied by the host as a `callbackPath` parameter; the per-resource-kind dispatch of the sign-in call is `createOAuthCallbackExchange` in the same module, fed the host's own server-api sign-in adapters; `apps/chat/src/pages/ToolsetAuthCallback/ToolsetAuthCallback.tsx` keeps only those adapters, the fallback callback route and the translated status, and `apps/chat/src/utils/toolsets.ts` keeps only toolset-editor form mapping.
- The callback's own reported result is a hint, never authoritative: after any terminal popup outcome (including a reported success), the opener re-fetches `GET /api/v1/offline-credentials` and only hides the banner when that fresh check confirms `connected: true`. This mirrors 5.5's own "treat the backend as final authority" re-verification pattern for toolset/external-service logins.
- The banner has no dismiss action; it stays visible — with retry messaging for a blocked/cancelled/timed-out/failed popup attempt — until the backend confirms `connected: true`, and Scheduled Task list browsing/search/sort/creation stays fully usable the whole time. It is scoped to the list page only: the create/detail/edit Scheduled Task pages show no login-required UI of any kind (the shared `ScheduledTasksRouteGate` layout route that previously wrapped all four routes to show a modal has been removed along with the modal itself).

---

## 6. NestJS Module Layout (Shipped)

The auth domain keeps its public NestJS entrypoints at `auth/` root and groups internal
implementation by concern. Tests are co-located next to the source they cover (a `tests/`
subfolder inside each concern folder, or a sibling `*.spec.ts` file).

```
apps/chat-api/src/auth/
├── auth.module.ts                      # wires controllers + services; SessionGuard + CsrfGuard as APP_GUARDs
├── auth.controller.ts                  # /api/v1/auth/* endpoints; HTTP writes only for login/callback/logout
├── auth-source.enum.ts                 # AuthSource: Header | Cookie — which strategy authenticated the request
├── strategies/
│   ├── auth-strategy.interface.ts      # AuthStrategy: supports()/authenticate()/authenticateOptional()
│   ├── auth-strategies.token.ts        # AUTH_STRATEGIES DI token (ordered array, header before cookie)
│   ├── header-token.strategy.ts        # verifies Authorization: Bearer <token> against provider JWKS (jose)
│   └── cookie-session.strategy.ts      # today's cookie decrypt → refresh → lazy bucket resolution, unchanged
├── callback/
│   ├── auth-callback.service.ts        # OIDC callback: transaction checks, code exchange, session build
│   └── auth-transaction.ts             # AuthTransaction + sealAuthTransaction/openAuthTransaction: the tx cookie envelope (10 min)
├── cookies/
│   └── cookie-options.ts               # cookie names, chunking, read/write helpers
├── credentials/
│   ├── generation-credentials.service.ts # per-instance latest access token per cookie session while a generation needs it (§5.2.3)
│   └── generation-credentials.types.ts   # GenerationCredentials: the source a generation's storage calls ask for a token
├── csrf/
│   └── csrf.guard.ts                   # double-submit CSRF guard; skipped entirely for header-authenticated requests
├── dto/
│   ├── provider-id-param.dto.ts        # :providerId with @Matches allowlist
│   ├── auth-callback.query.dto.ts      # code, state, iss, session_state, error, error_description, scope, authuser, hd, prompt (Google appends these)
│   └── login-query.dto.ts              # callbackUrl for app return after login
├── keys/
│   └── keys.service.ts                 # active + previous keys from env (hex, validated on init)
├── login/
│   ├── auth-login.service.ts           # OIDC login start: PKCE/state/nonce, callbackUrl check, redirect URI, sealed transaction
│   └── auth-login.types.ts             # AuthLoginRequest / AuthLoginResult
├── logout/
│   └── auth-logout.service.ts          # CSRF origin check, best-effort revocation, RP-initiated logout
├── providers/
│   ├── provider-registry.service.ts    # per-provider env assembly + struct-validate + Issuer.discover; findByIssuer() for header-token lookup
│   └── provider.types.ts               # ProviderConfig with class-validator decorators
├── refresh/
│   └── refresh.service.ts              # server-side token refresh + per-pod sid-keyed mutex (cookie path only)
├── session/
│   ├── express.d.ts                    # Request.user / Request.authSource augmentation
│   ├── session.guard.ts                # global APP_GUARD; isPublic skip, iterates AUTH_STRATEGIES in order
│   ├── optional-session.guard.ts       # no-throw variant using authenticateOptional() where available
│   ├── session.service.ts              # JWE encrypt/decrypt (jose A256GCM)
│   ├── session.types.ts                # SessionPayload, SessionUser (sid/csrf optional — absent for header auth)
│   └── auth-error-code.enum.ts         # AUTH_HEADER_TOKEN_* / AUTH_NO_CREDENTIALS machine-readable error codes
└── utils/
    └── callback-url.util.ts            # validates and normalizes callbackUrl
```

Auth endpoints (`AuthController`):

| Method | Path                                                   | Access  | Purpose                                                                        |
| ------ | ------------------------------------------------------ | ------- | ------------------------------------------------------------------------------ |
| GET    | `/api/v1/auth/providers`                               | public  | List of available providers for the UI                                         |
| GET    | `/api/v1/auth/login/:providerId?callbackUrl=<app-url>` | public  | Start login (sets `tx` cookie with validated app return URL, redirects to IdP) |
| GET    | `/api/v1/auth/callback/:providerId`                    | public  | Exchange code, set session cookie, redirect to validated `callbackUrl`         |
| POST   | `/api/v1/auth/logout`                                  | public  | Revoke + clear cookie + federated logout                                       |
| GET    | `/api/v1/auth/me`                                      | session | Return current user profile (no tokens)                                        |
| GET    | `/api/v1/auth/me/picture`                              | session | Inline (`data:`) profile picture re-read from UserInfo; 404 when none          |

There is no refresh endpoint: `CookieSessionStrategy` refreshes an expired access token while it authenticates the request. The session guard is applied globally to `/api/*` routes; every route not marked `@Public()` requires a valid decrypted cookie or a valid header bearer token (§6.1).

---

## 6.1 Header Bearer-Token Authentication (Optional Extension)

![Header bearer-token auth strategy chain](./auth-diagrams/09-header-token-auth-chain.svg)

_Source: [`auth-diagrams/09-header-token-auth-chain.mmd`](./auth-diagrams/09-header-token-auth-chain.mmd)_

Alongside the encrypted session cookie, the BFF can authenticate a request whose
`Authorization: Bearer <token>` header carries a valid access token issued by one of the
registered OIDC providers. This is a general, pluggable authentication-source chain
(`AuthStrategy` interface, `AUTH_STRATEGIES` DI-ordered array) rather than a branch bolted
onto `SessionGuard` — `SessionGuard` iterates the chain and uses the first strategy whose
credential is present.

Key properties:

- **Off by default.** Gated behind `AUTH_HEADER_TOKEN_ENABLED` (default `false`); when off,
  any `Authorization` header is ignored entirely and only the cookie is consulted. Enabling
  it requires an explicit `AUTH_HEADER_TOKEN_ALLOWED_ISSUERS` allowlist or the app fails to
  boot — see `apps/chat-api/README.md` "Header bearer-token authentication".
- **Header wins, no silent fallback.** When both an `Authorization` header and a session
  cookie are present, the header is used. If the header token is present but
  invalid/expired/untrusted, the request is rejected with `401` and a machine-readable
  `AUTH_HEADER_TOKEN_*` error code (`session/auth-error-code.enum.ts`) — it never falls
  back to the cookie.
- **Local JWKS verification, not pass-through trust.** The token's `iss` claim is matched
  against a registered provider (`ProviderRegistryService.findByIssuer`), and its signature
  is verified against that provider's JWKS via `jose.createRemoteJWKSet` +
  `jose.jwtVerify` (cached per provider, not fetched per request). DIAL Core still
  independently validates the token when the BFF calls it downstream.
- **No refresh, no cookie mutation.** A header-authenticated request never triggers a
  refresh and never sets/rotates a session cookie — the caller owns its own token
  lifecycle.
- **Per-request bucket resolution, cached.** There is no cookie to persist a resolved
  bucket into, so `HeaderTokenStrategy` resolves it via `BucketService.getUserBucket` and
  caches the result under a key derived from a hash of the token (never the raw token),
  with a configurable TTL.
- **CSRF is exempt for header-authenticated requests only** (see the CSRF row below and
  the diagram above) — cookie-authenticated requests are completely unaffected.
- **`SessionUser.sid`/`csrf` are optional** — absent for a header-authenticated caller,
  since no session was created for it. `GET /auth/me` omits `X-CSRF-Token` for such
  callers; `POST /auth/logout` is a no-op success (no session to clear). **No endpoint may
  reject a header-authenticated caller on the grounds that `sid` (or `csrf`) is absent.**
  Server-side state that needs a stable per-caller identity derives it from verified
  identity instead: `resolvePrincipalKey`
  (`apps/chat-api/src/auth/session/principal-key.ts`) returns `c:<sid>` under cookie auth
  and `h:<providerId>:<sub>` under header auth, and that key — not `sid` — is what owns an
  in-flight generation (`generation-principal-ownership`). All three completion endpoints
  (`completions`, `completions/stop`, `completions/attach`) are therefore reachable under
  header auth.
- **A verified token with no `sub` is rejected.** After signature and time verification,
  `HeaderTokenStrategy` rejects claims carrying no `sub`, or a `sub` that is the empty
  string, with `401` / `AUTH_HEADER_TOKEN_INVALID`. The claim is never coerced to `''`: it
  is the server-verified identity generation ownership is derived from, so an empty subject
  would collapse every such caller of one provider into a single owner.

---

## 7. Security Checklist

Testing instructions for the currently implemented slices live in
[`testing-current-auth-implementation.md`](./testing-current-auth-implementation.md).

| Risk                         | Mitigation                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| XSS reads tokens             | `HttpOnly` cookie + AEAD encryption; tokens never in JS                                                                                                                                                                                                                                                                                      |
| CSRF on mutating endpoints   | Double-submit CSRF token + default `SameSite=Lax` + `Origin/Sec-Fetch-Site` checks; overlay `SameSite=None` still requires CSRF validation. Exempt only for header-authenticated requests (§6.1) — a header token is never sent ambiently by a browser, so there is no forged-request risk to mitigate there.                                |
| Header-token trust widening  | `AUTH_HEADER_TOKEN_ENABLED` off by default; enabling it requires an explicit `AUTH_HEADER_TOKEN_ALLOWED_ISSUERS` allowlist (boot fails otherwise); tokens verified locally against provider JWKS, never trusted unverified (§6.1)                                                                                                            |
| Refresh token replay         | Refresh token rotation; `sid`/`jti` in payload; reject reused token                                                                                                                                                                                                                                                                          |
| Cookie tampering             | AES-GCM authenticated tag; decryption fails on any byte change                                                                                                                                                                                                                                                                               |
| Key compromise               | Key rotation with `kid` header; previous keys for grace period                                                                                                                                                                                                                                                                               |
| Session fixation             | New `sid` generated on every login                                                                                                                                                                                                                                                                                                           |
| Open redirect on callback    | Strict IdP `redirect_uri` allow-list plus BFF-side `callbackUrl` validation against allowed application origins                                                                                                                                                                                                                              |
| Token in URL fragment        | Not used — Authorization Code only, never implicit                                                                                                                                                                                                                                                                                           |
| Tokens in server logs        | Errors are logged only as the one-line `describeErrorForLog` summary (`apps/chat-api/src/common/utils/log-safe.ts`): name, sanitized message, OP `error` code, HTTP status; the unexpected-refresh error also logs its stack through `redactStackForLog`. Never the error object: an `openid-client` `RPError` carries the ID token as `jwt` |
| IdP text in logs / response  | IdP `error`, `error_description` and `iss` pass through `sanitizeLogText` before logging (control and line-separator characters become a space, length capped). The 400 answer echoes only an OAuth-style `error` code, never `error_description`                                                                                            |
| Cookie size overflow (Entra) | Split encrypted session value across numbered cookie chunks                                                                                                                                                                                                                                                                                  |
| Multi-tab refresh race       | Per-pod in-memory mutex on `sid`; idempotent refresh; cross-pod collisions absorbed via `at_exp` check (§5.2.1) plus a frontend self-heal probe                                                                                                                                                                                              |

Mandatory transport: HTTPS everywhere, HSTS, `Secure` cookies, strict CSP (`script-src 'self'`).

---

## 8. Trade-offs vs. Other Options

| Option                                | Tokens in JS | Multi-provider | No Redis         | Refresh reliability       |
| ------------------------------------- | ------------ | -------------- | ---------------- | ------------------------- |
| Pure SPA OIDC                         | Yes (risk)   | Manual         | Yes              | Iframe broken             |
| Hybrid (SPA + JWKS in API)            | Yes (risk)   | Manual         | Yes              | Iframe broken             |
| **BFF + encrypted cookie (this doc)** | **No**       | **Native**     | **Yes**          | **Server-side**           |
| BFF + Redis session                   | No           | Native         | No (needs Redis) | Server-side               |
| Express auth adapter                  | No           | Built-in       | Yes (JWE cookie) | Server-side; experimental |

The proposed pattern is the only column that scores well on **all four** of your constraints simultaneously.

---

## 9. Open Decisions — Resolutions

1. **Cookie shape**: single encrypted cookie with both tokens while the value is ≤ 3800 bytes. Larger values are split into numbered chunks (`<name>.0`, `<name>.1`, ...). The BFF reassembles chunks before decrypting, and clears stale chunks whenever it writes a new session cookie.

2. **Audience strategy**: the SPA always calls through the BFF (`/api/*`). DIAL Core is not called directly from the browser, so the cookie domain scope is the same origin.

3. **Cookie domain**: same origin (SPA static files served by the same NestJS process via `createFrontendMiddleware` in `apps/chat-api/src/app/static-assets.ts`). `__Host-` prefix used by default — locks to host, path `/`, and requires `Secure`. For local HTTP smoke testing, `AUTH_COOKIE_SECURE=false` relaxes `Secure` and drops the `__Host-` prefix at runtime.

4. **Logout policy**: best-effort `end_session_endpoint` redirect when the provider advertises one; graceful fallback to `/` otherwise. Token revocation attempted before redirect (best-effort, non-fatal).

5. **Provider list scope for v1**: provider-neutral — any of the 9 supported OIDC providers works via its discrete `AUTH_{PROVIDER}_*` env vars (see `apps/chat-api/README.md`). Keycloak and Auth0 are smoke-tested; Okta and Entra ID work but are not yet regression-tested.

6. **Key management**: env-only for v1 (`AUTH_SESSION_SECRET` / `AUTH_SESSION_PREV_SECRET`). KMS integration deferred. Key rotation procedure: set old active key as `AUTH_SESSION_PREV_SECRET`, generate new key for `AUTH_SESSION_SECRET`, redeploy. Existing sessions decrypt via the previous key for one grace period.

7. **CSRF strategy**: double-submit pattern — CSRF token sealed inside the JWE (unreadable by JS), exposed to the SPA via the `X-CSRF-Token` response header. CORS must expose that header so cross-origin frontend deployments can read it. `CsrfGuard` validates `Origin`/`Referer` and the header token for all non-safe non-public methods. The token remains stable during transparent access-token refresh so concurrent requests and browser tabs cannot observe a new session cookie while still holding the previous CSRF header value. The SPA clears its in-memory CSRF token on logout and 401 auth invalidation. CSRF validation failures return a 403 body with `code: "CSRF_INVALID"`; on that response the SPA treats the problem as client/server CSRF desynchronisation: fetches `/auth/me` to re-prime `X-CSRF-Token`, retries the failed request once, and falls back to logout if the re-prime request returns 401, fails to provide a replacement CSRF token, or the retry still fails with an invalid CSRF response.

---

## 10. Suggested Thin Vertical Slice

Building in thin vertical slices (see the task rules in `openspec/config.yaml`):

1. **Slice 1 — single provider (Keycloak), happy path**
   `auth.module`, `provider-registry` with one entry, `/auth/login`, `/auth/callback`, `session.service` (encrypt/decrypt), `/auth/me`. Cookie holds full payload. No refresh yet.
2. **Slice 2 — protected API + transparent refresh**
   `session.guard`, refresh on near-expiry, per-pod mutex, set new cookie on refresh.
3. **Slice 3 — logout (local + federated)**
   `/auth/logout`, revoke endpoint call, `end_session_endpoint` redirect.
4. **Slice 4 — second provider (Auth0)**
   Validate the registry abstraction; per-provider audience/scopes.
5. **Slice 5 — CSRF, key rotation, CSP hardening**
   Double-submit CSRF token, `kid`-based key rotation, security headers audit.

Each slice ships with `nx test apps/chat-api` (unit) + an e2e test against the IdP container.
