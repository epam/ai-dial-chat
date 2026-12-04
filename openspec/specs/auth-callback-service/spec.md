# auth-callback-service Specification

## Purpose

Defines `AuthCallbackService` and `AuthLogoutService` in `apps/chat-api/src/auth/`: which stages of the OIDC callback and of logout they own, the boundary with `AuthController` (the controller applies cookies, status and redirects in the established order), the side effects that must not change, and the tests that guard them.

## Requirements
### Requirement: The OIDC callback logic lives in AuthCallbackService

The auth domain SHALL provide `AuthCallbackService` in `apps/chat-api/src/auth/callback/auth-callback.service.ts`, registered in the providers of `AuthModule` and not exported from it. `AuthCallbackService.completeCallback(input)` SHALL run every step of the OIDC callback that `AuthController.processCallback` ran before this change, in the same order:

1. reject an IdP `error`;
2. require `code` and `state`;
3. read the transaction cookie;
4. decrypt it and check its expiry;
5. check `state` and the provider id against the transaction;
6. resolve the provider;
7. check `iss` (RFC 9207);
8. resolve the redirect URI and the validated `callbackUrl`;
9. exchange the code with the transaction's `state`, `nonce` and PKCE `code_verifier`;
10. build the claim allowlist, the roles claim and the Keycloak UserInfo fallback;
11. look up the bucket (best effort);
12. build and encrypt the session payload.

It SHALL NOT receive or write the Express `Response`. It SHALL return `{ redirectUrl, sessionToken, sessionCookieMaxAge }`. `AuthController` SHALL apply that result in the same order as before: the session cookie through `setCookieValue` with the request's cookies, so that stale chunks are expired; then the expired transaction cookie; then `res.redirect(redirectUrl)`. Because every response write happens after `completeCallback` resolves, a callback that throws SHALL write no `Set-Cookie` header and no `Location` header, as before.

Observability: `AuthController.callback` SHALL keep recording `dial.chat.auth.callback.duration` once per request, with the provider and outcome attributes it records today, and classify failures with `classifyCallbackFailure`. No new metric is added.

**RTL impact:** None. **i18n impact:** None (no user-visible strings). **Feature flag:** None. **Endpoint/OpenAPI impact:** None. `GET /api/v1/auth/callback/{providerId}` keeps its route, `operationId`, parameters and documented 302/400/502 responses, and `libs/chat-api-client/openapi.json` stays byte-identical.

#### Scenario: Successful callback sets the same cookies and redirect

- **WHEN** a browser returns from the IdP with a valid `code` and `state` and a valid transaction cookie
- **THEN** the response is a `302` to the transaction's validated `callbackUrl`
- **AND** it sets the session cookie (chunked above 3800 bytes) with `HttpOnly`, `Path=/`, the configured `Secure`/`SameSite` and a `Max-Age` from `getSessionCookieMaxAge`
- **AND** it expires stale session-cookie chunks and expires the transaction cookie with `Max-Age=0`

#### Scenario: A rejected callback writes nothing

- **WHEN** any validation step, the provider lookup or the code exchange throws
- **THEN** the response carries the same status and message as before this change (400 `Authentication failed: …`, 400 `Missing required callback parameters (code, state)`, 400 `Missing transaction cookie`, 400 `Invalid transaction cookie`, 400 `Transaction expired`, 400 `State mismatch`, 400 `Provider mismatch`, 404 for an unknown provider, 400 `Issuer mismatch`, 400 `Invalid callbackUrl` or `Invalid callback URL configuration`, 502 `Token exchange failed`)
- **AND** the response sets no cookie and no `Location` header

#### Scenario: PKCE, nonce and state reach the code exchange unchanged

- **WHEN** the code is exchanged
- **THEN** `client.callback` receives the transaction's recorded redirect URI (or the `AUTH_CALLBACK_BASE_URL` redirect URI when the transaction recorded none), the parameters `client.callbackParams` reads from the incoming request, and `{ state, nonce, code_verifier }` taken from the decrypted transaction

#### Scenario: Session contents are built exactly as before

- **WHEN** the exchange succeeds
- **THEN** the encrypted session holds only the allowlisted claims, the provider's `rolesClaim` value (from the access token first, then the ID token) under its flat key, and the Keycloak UserInfo job title and picture under the same conditions as before
- **AND** it holds the bucket, or `''` when the bucket lookup fails, `at_exp` defaulting to now + 3600, `rt` defaulting to `''`, the ID token as `it`, `rt_exp` from `resolveRefreshTokenExpiry`, a fresh `sid` and `csrf`, and `pic: true` only for an inline UserInfo picture

### Requirement: The logout logic lives in AuthLogoutService

The auth domain SHALL provide `AuthLogoutService` in `apps/chat-api/src/auth/logout/auth-logout.service.ts`, registered in the providers of `AuthModule` and not exported from it. It SHALL own:

- the header-auth no-op metric;
- the CSRF Origin/Referer check against the public base URLs and `CORS_ORIGIN`, which throws `ForbiddenException('Origin check failed')`;
- the end-session flow: decrypt the session, then best-effort refresh-token revocation, then the RP-initiated logout URL with the `post_logout_redirect_uri` from `resolvePostLogoutRedirectUri` and an `id_token_hint` when the session holds an ID token. The flow returns the redirect target, `'/'` when there is no end-session URL.

It SHALL NOT receive or write the Express `Response`. `AuthController.logout` SHALL keep the response writes in their current order:

1. answer `200` with an empty body for a request with an `Authorization` header;
2. otherwise, after the origin check passes, clear the session cookie and every chunk the request carries;
3. only then call the end-session flow;
4. redirect to its result.

A failure inside the end-session flow, such as a still-valid session cookie for an unconfigured provider, SHALL therefore still answer with the session cookie expired, as before this change.

Observability: `dial.chat.auth.logout` SHALL be incremented exactly once per request, with the same `result` and `revocation` attribute values as before: `header_noop`/`not_attempted`, `origin_rejected`/`not_attempted`, and `cookie_cleared` with `not_attempted`, `success` or `failed`. A `cookie_cleared` count SHALL be recorded even when the end-session flow throws.

**RTL impact:** None. **i18n impact:** None. **Feature flag:** None. **Endpoint/OpenAPI impact:** None. `POST /api/v1/auth/logout` keeps its route, `operationId` and documented 302/200 responses.

#### Scenario: Header-authenticated logout is a no-op

- **WHEN** `POST /api/v1/auth/logout` carries an `Authorization` header
- **THEN** the response is `200` with no `Set-Cookie` and no `Location`, and the counter records `header_noop`/`not_attempted`

#### Scenario: Cross-origin logout is rejected before any cookie is touched

- **WHEN** the request has neither an `Origin` nor a `Referer` header, or its origin is neither a public base URL nor a `CORS_ORIGIN` entry
- **THEN** the response is `403` `Origin check failed` with no `Set-Cookie`, and the counter records `origin_rejected`/`not_attempted`

#### Scenario: Session cookie is cleared before the provider is resolved

- **WHEN** a same-origin logout carries a session cookie that decrypts to a provider the registry does not know
- **THEN** the response is the registry's `404` and still expires the session cookie

#### Scenario: Revocation and RP-initiated logout are best effort

- **WHEN** the provider advertises `revocation_endpoint` and the session holds a refresh token
- **THEN** `client.revoke` is called with that refresh token, and a failure is logged as a warning without failing the logout
- **AND** when the provider advertises `end_session_endpoint`, the response redirects to `client.endSessionUrl(...)`; otherwise it redirects to `/`

### Requirement: Log output and errors are unchanged by the extraction

Every log line that the moved code wrote before this change SHALL keep its level, its message text and its logged arguments. Its log context SHALL be the class that now writes it, `AuthCallbackService` or `AuthLogoutService` (design D5). Every exception SHALL keep its class and message. The moved code SHALL NOT log any additional value, and in particular no token, cookie value or session payload.

#### Scenario: Token exchange failure log

- **WHEN** the code exchange throws
- **THEN** exactly one `error` entry `Token exchange failed` with the thrown error is written under the context `AuthCallbackService`, and the response is `502` `Token exchange failed`

### Requirement: The extraction is proven by the frozen controller tests and new service tests

The characterization cases added in the first slice to `apps/chat-api/src/auth/auth.controller.spec.ts`, together with that spec's existing cases and the callback and logout cases in `apps/chat-api/src/auth/tests/auth-metrics.spec.ts`, SHALL pass with identical test names before and after the extraction. After the first slice, the only permitted edits to those two files SHALL be the wiring that provides the two new services. `AuthCallbackService` and `AuthLogoutService` SHALL each have a unit spec under `apps/chat-api/src/auth/callback/tests/` and `apps/chat-api/src/auth/logout/tests/`.

#### Scenario: Guard specs unchanged

- **WHEN** the before and after Vitest JSON reports of the two guard specs are compared by full test name
- **THEN** the name lists are identical and every case passes

