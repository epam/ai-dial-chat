## ADDED Requirements

### Requirement: The OIDC login start lives in AuthLoginService

The auth domain SHALL provide `AuthLoginService` in `apps/chat-api/src/auth/login/auth-login.service.ts`, registered in the providers of `AuthModule` and not exported from it. `AuthLoginService.startLogin({ providerId, callbackUrl })` SHALL run the steps of the login start in this order:

1. resolve the provider, so that an unknown provider answers 404 before `callbackUrl` is checked;
2. generate `state`, `nonce` and the PKCE `code_verifier` with its S256 challenge;
3. validate `callbackUrl` with `resolveCallbackUrl` (400 `Invalid callbackUrl`), where a missing value resolves to `/` on the first allowed origin;
4. build the redirect URI on the public base URL whose origin matches the validated `callbackUrl`, or on `AUTH_CALLBACK_BASE_URL` for any other origin;
5. build the authorization URL with `redirect_uri`, `scope`, `state`, `nonce`, `code_challenge`, `code_challenge_method: 'S256'`, and `audience` only when the provider configures one;
6. seal the transaction with `sealAuthTransaction`.

It SHALL NOT receive or write the Express `Response`. It SHALL return `{ authorizationUrl, transactionToken, transactionCookieMaxAge }`. `AuthController.login` SHALL apply that result in this order: the transaction cookie through `res.cookie` with `getTransactionCookieName`, `getCookieOptions` and `transactionCookieMaxAge`; then one `dial.chat.auth.login.started` data point with the provider attribute; then `res.redirect(authorizationUrl)`. Because every response write and the counter come after `startLogin` resolves, a login that throws SHALL write no `Set-Cookie` header, no `Location` header and no counter point. `AuthController` SHALL NOT inject `SessionService`.

**RTL impact:** None. **i18n impact:** None (no user-visible strings). **Feature flag:** None. **Endpoint/OpenAPI impact:** None. `GET /api/v1/auth/login/{providerId}` keeps its route, `operationId`, parameters and documented 302/400/404 responses.

#### Scenario: A login start sets only the transaction cookie and redirects

- **WHEN** a browser requests `GET /api/v1/auth/login/{providerId}` for a configured provider with an allowed `callbackUrl`
- **THEN** the response is a `302` to the provider's authorization URL
- **AND** its only `Set-Cookie` is the transaction cookie with `HttpOnly`, `Path=/`, the configured `Secure`/`SameSite` and `Max-Age=600`
- **AND** `dial.chat.auth.login.started` records one data point for the provider

#### Scenario: A rejected login writes nothing

- **WHEN** the provider is unknown (404), or `callbackUrl` is unsafe (400 `Invalid callbackUrl`), or both (404)
- **THEN** the response sets no cookie and no `Location` header
- **AND** `dial.chat.auth.login.started` records no data point for it

#### Scenario: Authorization parameters

- **WHEN** the provider configures no `audience`
- **THEN** the authorization URL is built from exactly `redirect_uri`, `scope`, `state`, `nonce`, `code_challenge` and `code_challenge_method: 'S256'`
- **AND** when the provider configures an `audience`, it is passed as well

## MODIFIED Requirements

### Requirement: The OIDC callback logic lives in AuthCallbackService

The auth domain SHALL provide `AuthCallbackService` in `apps/chat-api/src/auth/callback/auth-callback.service.ts`, registered in the providers of `AuthModule` and not exported from it. `AuthCallbackService.completeCallback(input)` SHALL run the steps of the OIDC callback in this order:

1. reject an IdP `error`;
2. require `code` and `state`;
3. read the transaction cookie;
4. open it through `openAuthTransaction`, which decrypts it and checks its expiry;
5. check `state` and the provider id against the transaction;
6. resolve the provider;
7. check `iss` (RFC 9207);
8. resolve the redirect URI and the validated `callbackUrl`;
9. exchange the code with the transaction's `state`, `nonce` and PKCE `code_verifier`;
10. build the claim allowlist, the roles claim and the Keycloak UserInfo fallback;
11. look up the bucket (best effort);
12. build and encrypt the session payload.

It SHALL NOT receive or write the Express `Response`. It SHALL return `{ redirectUrl, sessionToken, sessionCookieMaxAge }`. `AuthController` SHALL apply that result in this order: the session cookie through `setCookieValue` with the request's cookies, so that stale chunks are expired; then the expired transaction cookie; then `res.redirect(redirectUrl)`. Because every response write happens after `completeCallback` resolves, a callback that throws SHALL write no `Set-Cookie` header and no `Location` header.

The transaction cookie SHALL carry an `AuthTransaction` (`apps/chat-api/src/auth/callback/auth-transaction.ts`). That file SHALL hold the only writer and the only reader of the cookie's envelope: `sealAuthTransaction`, called by `AuthLoginService`, and `openAuthTransaction`, called by `AuthCallbackService`. Both SHALL take the lifetime from `AUTH_TRANSACTION_TTL_SECONDS` (600), so the writer and the reader cannot drift apart. `sealAuthTransaction` SHALL write the envelope `{ v: 2, sid, providerId, sub: '', at: JSON.stringify(transaction), rt: '', at_exp, session_exp, iat, csrf, claims: {}, bucket: '' }` with `at_exp` and `session_exp` equal to `iat + AUTH_TRANSACTION_TTL_SECONDS`. `openAuthTransaction` SHALL read only `at`, the JSON of the transaction, and `at_exp`, a safe-integer expiry in seconds; the other fields only fill the shape of a session payload, and neither they nor the key order are read. A transaction sealed before this change still opens after it because `at` and `at_exp` keep their meaning.

Observability: `AuthController.callback` SHALL record `dial.chat.auth.callback.duration` once per request, with the provider and outcome attributes, and classify failures with `classifyCallbackFailure`.

**RTL impact:** None. **i18n impact:** None (no user-visible strings). **Feature flag:** None. **Endpoint/OpenAPI impact:** None. `GET /api/v1/auth/callback/{providerId}` keeps its route, `operationId`, parameters and documented 302/400/502 responses.

#### Scenario: Successful callback sets the session cookie and redirects

- **WHEN** a browser returns from the IdP with a valid `code` and `state` and a valid transaction cookie
- **THEN** the response is a `302` to the transaction's validated `callbackUrl`
- **AND** it sets the session cookie (chunked above 3800 bytes) with `HttpOnly`, `Path=/`, the configured `Secure`/`SameSite` and a `Max-Age` from `getSessionCookieMaxAge`
- **AND** it expires stale session-cookie chunks and expires the transaction cookie with `Max-Age=0`

#### Scenario: A login transaction completes on the callback

- **WHEN** the transaction cookie written by `GET /api/v1/auth/login/{providerId}` is sent to the callback with the `state` the login sent to the IdP
- **THEN** the callback redirects to the login's `callbackUrl`, and the code exchange receives the login's `state` and `nonce` and the `code_verifier` whose challenge the login sent

#### Scenario: A rejected callback writes nothing

- **WHEN** any validation step, the provider lookup or the code exchange throws
- **THEN** the response carries the same status and message as before this change, except the IdP-error message (see "IdP-supplied callback text is neutralised") (400 `Authentication failed: <error code>` or `Authentication failed`, 400 `Missing required callback parameters (code, state)`, 400 `Missing transaction cookie`, 400 `Invalid transaction cookie`, 400 `Transaction expired`, 400 `State mismatch`, 400 `Provider mismatch`, 404 for an unknown provider, 400 `Issuer mismatch`, 400 `Invalid callbackUrl` or `Invalid callback URL configuration`, 502 `Token exchange failed`)
- **AND** the response sets no cookie and no `Location` header

#### Scenario: PKCE, nonce and state reach the code exchange

- **WHEN** the code is exchanged
- **THEN** `client.callback` receives the transaction's recorded redirect URI (or the `AUTH_CALLBACK_BASE_URL` redirect URI when the transaction recorded none), the parameters `client.callbackParams` reads from the incoming request, and `{ state, nonce, code_verifier }` taken from the decrypted transaction

#### Scenario: Session contents

- **WHEN** the exchange succeeds
- **THEN** the encrypted session holds only the allowlisted claims, the provider's `rolesClaim` value (from the access token first, then the ID token) under its flat key, and the Keycloak UserInfo job title and picture
- **AND** it holds the bucket, or `''` when the bucket lookup fails, `at_exp` defaulting to now + 3600, `rt` defaulting to `''`, the ID token as `it`, `rt_exp` from `resolveRefreshTokenExpiry`, a fresh `sid` and `csrf`, and `pic: true` only for an inline UserInfo picture

#### Scenario: The transaction envelope has one writer and one reader

- **WHEN** `sealAuthTransaction` seals an `AuthTransaction` and `openAuthTransaction` opens the result
- **THEN** the decrypted envelope has `v: 2`, empty `sub`, `rt` and `bucket`, empty `claims`, and `at_exp` and `session_exp` equal to `iat + 600`
- **AND** `openAuthTransaction` returns the sealed `AuthTransaction` unchanged

#### Scenario: A bad envelope keeps its error

- **WHEN** `openAuthTransaction` receives a token whose `at_exp` is past or not a safe integer, or a token that does not decrypt or whose `at` is not JSON
- **THEN** it throws 400 `Transaction expired` for the expiry cases and 400 `Invalid transaction cookie` for the others, as the callback answered before this change

### Requirement: Each service has a unit spec

`AuthLoginService`, `AuthCallbackService` and `AuthLogoutService` SHALL each have a unit spec under `apps/chat-api/src/auth/login/tests/`, `apps/chat-api/src/auth/callback/tests/` and `apps/chat-api/src/auth/logout/tests/`, `sealAuthTransaction` and `openAuthTransaction` SHALL have a unit spec under `apps/chat-api/src/auth/callback/tests/`, and the controller-level behaviour above SHALL be covered in the `auth.controller.*.spec.ts` files under `apps/chat-api/src/auth/tests/`.

#### Scenario: Each service is tested directly

- **WHEN** the chat-api suite runs
- **THEN** `apps/chat-api/src/auth/login/tests/auth-login.service.spec.ts`, `apps/chat-api/src/auth/callback/tests/auth-callback.service.spec.ts` and `apps/chat-api/src/auth/logout/tests/auth-logout.service.spec.ts` exercise `AuthLoginService`, `AuthCallbackService` and `AuthLogoutService` without going through `AuthController`
- **AND** `apps/chat-api/src/auth/callback/tests/auth-transaction.spec.ts` exercises `sealAuthTransaction` and `openAuthTransaction` against a real `SessionService`

### Requirement: Auth controller integration specs are organized per concern

The `AuthController` integration cases SHALL live in per-concern spec files in `apps/chat-api/src/auth/tests/`:

| File | Describe blocks |
| --- | --- |
| `auth.controller.login.spec.ts` | `GET /api/v1/auth/providers`, `GET /api/v1/auth/login/:providerId`, including `characterization: login side effects` |
| `auth.controller.callback.spec.ts` | `GET /api/v1/auth/callback/:providerId`, including `characterization: callback side effects` |
| `auth.controller.userinfo.spec.ts` | `job title and picture from Keycloak UserInfo` |
| `auth.controller.session.spec.ts` | `GET /api/v1/auth/me`, `Global SessionGuard (Slice 2)` |
| `auth.controller.logout.spec.ts` | `POST /api/v1/auth/logout`, including `characterization: logout side effects` |

Each file SHALL wrap its blocks in `describe('AuthController (integration)', …)`, so full test names are unchanged.

`auth-controller.fixtures.ts` SHALL hold the shared constants, the module-level mocks, the Nest application builder and the cookie helpers. Every function it exports SHALL declare its return type.

The `jose` mock and the overrides that tests reassign SHALL stay in each spec file.

Splitting SHALL NOT drop, rename or weaken a case.

#### Scenario: Each file passes alone

- **WHEN** any one of the five files runs on its own
- **THEN** all of its cases pass, without relying on mock values set by a describe in another file
