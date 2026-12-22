# Spec: bff-header-token-auth

## Purpose

Lets non-browser callers (service integrations, scripts, tools holding a valid OIDC
access token) authenticate to `apps/chat-api` with a bearer token in the `Authorization`
header, as a second credential source alongside the existing encrypted-cookie session
flow. Defines the pluggable authentication-strategy chain that both `SessionGuard` and
`OptionalSessionGuard` use, the precedence and no-fallback rules between header and
cookie auth, local JWKS-backed token verification, the CSRF exemption for
header-authenticated requests, and per-request bucket resolution/caching for
header-authenticated callers — all without changing any observable behavior of the
existing cookie-session flow.

## Requirements

### Requirement: Pluggable authentication-strategy chain

The system SHALL authenticate every non-public request through an ordered, DI-injected chain of `AuthStrategy` implementations (`AuthSource.Header` before `AuthSource.Cookie`) rather than a single hardcoded credential source. `SessionGuard` SHALL iterate the chain, use the first strategy whose `supports(req)` returns `true`, set both `req.user` and `req.authSource` from that strategy's result, and throw `UnauthorizedException` with error code `AUTH_NO_CREDENTIALS` when no strategy in the chain supports the request.

#### Scenario: Header strategy takes priority when both credentials are present

- **WHEN** a request carries both a valid `Authorization: Bearer <token>` header and a valid session cookie
- **THEN** the request is authenticated via the header strategy, `req.authSource` is `AuthSource.Header`, and the session cookie is not read or refreshed

#### Scenario: Cookie strategy is used when no header is present

- **WHEN** a request carries a valid session cookie and no `Authorization` header
- **THEN** the request is authenticated via the cookie strategy exactly as before this change, and `req.authSource` is `AuthSource.Cookie`

#### Scenario: No supported credential yields 401

- **WHEN** a request carries neither a valid `Authorization` header nor a valid session cookie, on a non-public route
- **THEN** the response is `401` with error code `AUTH_NO_CREDENTIALS`

### Requirement: Cookie-session behavior is preserved unchanged

The extraction of today's cookie-decrypt, transparent-refresh, CSRF-token-stability, and lazy-bucket-resolution logic into a `CookieSessionStrategy` SHALL NOT change any observable behavior of cookie-authenticated requests.

#### Scenario: Transparent refresh still rotates the cookie within 60 seconds of expiry

- **WHEN** a cookie-authenticated request arrives with `at_exp` less than 60 seconds in the future
- **THEN** the access token is refreshed, a new session cookie is set via `Set-Cookie`, and `X-CSRF-Token` is set to the (unchanged) CSRF token from the original payload

#### Scenario: Lazy bucket resolution still happens for a cookie session with no stored bucket

- **WHEN** a cookie-authenticated request's decrypted payload has an empty `bucket`
- **THEN** the bucket is resolved via `BucketService.getUserBucket` and persisted back into the rotated session cookie, exactly as before this change

#### Scenario: DIAL Core unavailable during cookie-session bucket resolution still yields 503

- **WHEN** `BucketService.getUserBucket` fails during lazy bucket resolution for a cookie-authenticated request
- **THEN** the response is `503 Service Unavailable`

### Requirement: Header bearer token authentication

When `AUTH_HEADER_TOKEN_ENABLED` is `true`, the system SHALL authenticate requests carrying an `Authorization: Bearer <token>` header by verifying the token's signature locally against the JWKS of a registered OIDC provider matching the token's `iss` claim, and checking `iss`, `exp`, and `nbf` with the configured clock tolerance.

The `aud` claim is deliberately **not** constrained: the trust boundary here is the pair of checks that the issuer is on the operator's `AUTH_HEADER_TOKEN_ALLOWED_ISSUERS` allowlist **and** that a provider is registered for it, after which DIAL Core itself authorizes the token. Constraining `aud` would additionally require operators to enumerate every client id allowed to call the BFF.

The order of checks SHALL be: decode the token unverified to read `iss`; reject an undecodable token; reject a token with no `iss`; reject an issuer absent from `AUTH_HEADER_TOKEN_ALLOWED_ISSUERS`; reject an allowlisted issuer with no registered provider; then verify the signature and time claims; and finally reject a token whose verified claims carry no `sub`, or whose `sub` is an empty string. The `sub` claim SHALL NOT be coerced to an empty string: it is the server-verified identity that `generation-principal-ownership` derives generation ownership from, so an empty subject would collapse every such caller of one provider into a single owner. Reading `iss` before verification is safe because it is only used to select which JWKS to verify against, and the allowlist is consulted before any key is fetched. When resolving the registered provider for an Azure AD tenant, an `iss` claim in the Azure AD v1 format (`https://sts.windows.net/{tenant}/`) SHALL be treated as equivalent to the same tenant's v2 format (`https://login.microsoftonline.com/{tenant}/v2.0`) if no provider is registered under the exact issuer string presented.

#### Scenario: Valid token from a registered, allowlisted issuer authenticates the request

- **WHEN** a request carries `Authorization: Bearer <token>` where `<token>` is signed by a registered provider whose issuer is in `AUTH_HEADER_TOKEN_ALLOWED_ISSUERS`, and the token is unexpired
- **THEN** the request is authenticated, `req.user.sub`/`req.user.providerId`/`req.user.claims` are populated from the verified token, and `req.user.at` is the raw bearer token

#### Scenario: Expired header token is rejected with no cookie fallback

- **WHEN** a request carries an `Authorization` header with an expired token, and also carries a valid session cookie
- **THEN** the response is `401` with error code `AUTH_HEADER_TOKEN_EXPIRED`, and the session cookie is never consulted

#### Scenario: Token with invalid signature is rejected

- **WHEN** a request carries an `Authorization` header whose token fails signature verification against the matched provider's JWKS
- **THEN** the response is `401` with error code `AUTH_HEADER_TOKEN_INVALID`

#### Scenario: Token from a non-allowlisted issuer is rejected

- **WHEN** a request carries an `Authorization` header whose token's `iss` claim is not present in `AUTH_HEADER_TOKEN_ALLOWED_ISSUERS`
- **THEN** the response is `401` with error code `AUTH_HEADER_TOKEN_UNTRUSTED_ISSUER`

#### Scenario: Allowlisted issuer with no matching registered provider is rejected with a distinct error code

- **WHEN** a request carries an `Authorization` header whose token's `iss` claim is present in `AUTH_HEADER_TOKEN_ALLOWED_ISSUERS`, but no registered provider's issuer matches it exactly, and (for an Azure AD v1-shaped `iss`) no registered Azure AD provider matches the corresponding v2 issuer either
- **THEN** the response is `401` with error code `AUTH_HEADER_PROVIDER_NOT_FOUND`, distinct from `AUTH_HEADER_TOKEN_UNTRUSTED_ISSUER`

#### Scenario: Azure AD v1 issuer resolves to the registered v2 Azure AD provider for the same tenant

- **WHEN** a request carries an `Authorization: Bearer <token>` header where `<token>`'s `iss` claim is `https://sts.windows.net/{tenant}/`, `https://sts.windows.net/{tenant}/` is present in `AUTH_HEADER_TOKEN_ALLOWED_ISSUERS`, no provider is registered with that exact issuer string, and an Azure AD provider is registered with issuer `https://login.microsoftonline.com/{tenant}/v2.0` for the same `{tenant}`
- **THEN** the request is authenticated using that Azure AD provider's JWKS, `req.user.providerId` is the Azure AD provider's id, and the token's signature/claims are verified with `issuer` equal to the token's own `https://sts.windows.net/{tenant}/` value

#### Scenario: Malformed Authorization header is rejected as 401, not 400

- **WHEN** a request carries an `Authorization` header using a non-`Bearer` scheme, an empty token value, or multiple `Authorization` header values
- **THEN** the response is `401` with error code `AUTH_HEADER_MALFORMED`

#### Scenario: A token that is not a decodable JWT is rejected as malformed

- **WHEN** the bearer value parses as a header but is not a decodable JWT
- **THEN** the response is `401` with error code `AUTH_HEADER_MALFORMED`

#### Scenario: A token with no `iss` claim is rejected as invalid

- **WHEN** the bearer token decodes but carries no `iss` claim
- **THEN** the response is `401` with error code `AUTH_HEADER_TOKEN_INVALID`

#### Scenario: A token for another audience is still accepted

- **WHEN** a request carries a signed, unexpired token from an allowlisted, registered issuer whose `aud` is some other client id
- **THEN** the request authenticates, because `aud` is not part of the verification contract

#### Scenario: Feature flag off ignores the header entirely

- **WHEN** `AUTH_HEADER_TOKEN_ENABLED` is `false` (the default) and a request carries an `Authorization: Bearer <token>` header along with a valid session cookie
- **THEN** the request is authenticated via the session cookie exactly as it would be with no `Authorization` header present, and the header's token is never parsed or verified


#### Scenario: A verified token with no `sub` claim is rejected as invalid

- **WHEN** a request carries a bearer token that passes issuer allowlisting, provider matching, and signature/time verification, but whose verified claims contain no `sub` (or a `sub` that is an empty string)
- **THEN** the response is `401` with error code `AUTH_HEADER_TOKEN_INVALID`, and `req.user` is never populated with an empty subject

### Requirement: JWKS caching, not per-request fetch

The system SHALL cache the remote JWK set used to verify header tokens in an in-process map keyed by provider id, recreating a provider's key resolver only once `AUTH_HEADER_TOKEN_JWKS_CACHE_TTL_SECONDS` has elapsed since it was created, and SHALL NOT fetch a provider's JWKS document on every request. The cache is per-process and not shared through the app cache, so it needs no invalidation beyond that TTL.

#### Scenario: Repeated requests reuse the cached JWK set

- **WHEN** two header-authenticated requests for the same provider arrive within `AUTH_HEADER_TOKEN_JWKS_CACHE_TTL_SECONDS` of each other
- **THEN** the provider's `jwks_uri` is fetched at most once across both requests

### Requirement: CSRF is exempt for header-authenticated requests only

`CsrfGuard` SHALL skip both the `Origin`/`Referer` check and the `X-CSRF-Token` check when `req.authSource` is `AuthSource.Header`. Cookie-authenticated requests SHALL continue to require both checks exactly as before this change.

#### Scenario: Mutating request with header auth succeeds without Origin, Referer, or CSRF token

- **WHEN** a `POST` request is authenticated via `AuthSource.Header` and carries no `Origin` header, no `Referer` header, and no `X-CSRF-Token` header
- **THEN** the request is not rejected by `CsrfGuard`

#### Scenario: Mutating request with cookie auth still requires a matching CSRF token

- **WHEN** a `POST` request is authenticated via `AuthSource.Cookie` and does not carry an `X-CSRF-Token` header matching `req.user.csrf`
- **THEN** the response is `403` with error code `CSRF_INVALID`, unchanged from before this change

### Requirement: Per-request bucket resolution with caching for header-authenticated callers

The system SHALL resolve the DIAL Core bucket for a header-authenticated request via `BucketService.getUserBucket(token)`, caching the result under a cache key derived from a hash of the token (never the raw token) with TTL `AUTH_HEADER_TOKEN_BUCKET_CACHE_TTL_SECONDS`, invalidated only by TTL expiry.

#### Scenario: Bucket cache hit avoids a DIAL Core call

- **WHEN** a header-authenticated request arrives for a token whose bucket was resolved and cached within the last `AUTH_HEADER_TOKEN_BUCKET_CACHE_TTL_SECONDS`
- **THEN** `BucketService.getUserBucket` is not called again, and the cached bucket value is used

#### Scenario: Bucket cache miss resolves and stores the bucket

- **WHEN** a header-authenticated request arrives for a token with no cached bucket entry
- **THEN** `BucketService.getUserBucket(token)` is called, its result is used for the request, and the result is stored under key `auth:bucket:<sha256(token)>` with the configured TTL

#### Scenario: DIAL Core unavailable during header-auth bucket resolution yields 503

- **WHEN** `BucketService.getUserBucket` fails for a header-authenticated request with no cached bucket entry
- **THEN** the response is `503 Service Unavailable`

### Requirement: No refresh and no cookie mutation for header-authenticated requests

The system SHALL NOT attempt token refresh for a header-authenticated request, and SHALL NOT set or modify any session cookie as a result of a header-authenticated request.

#### Scenario: Expiring header token is not refreshed

- **WHEN** a header-authenticated request's token has fewer than 60 seconds until `exp`
- **THEN** the request either succeeds using the still-valid token or fails with `401`/`AUTH_HEADER_TOKEN_EXPIRED` if already expired, and no refresh attempt or `Set-Cookie` occurs

### Requirement: OptionalSessionGuard shares the same strategy chain

`OptionalSessionGuard` SHALL use the same ordered `AuthStrategy` chain as `SessionGuard`, in no-throw mode: it SHALL populate `req.user` and `req.authSource` when any strategy in the chain authenticates the request, and SHALL leave both unset (continuing the request) when no strategy does, without duplicating extraction logic.

#### Scenario: Optional guard populates user from a header-authenticated request

- **WHEN** a public route decorated to use `OptionalSessionGuard` receives a request with a valid `Authorization` header and header auth enabled
- **THEN** `req.user` and `req.authSource` are populated from the header strategy, and the request continues

#### Scenario: Optional guard continues without a user when no credential is valid

- **WHEN** a public route decorated to use `OptionalSessionGuard` receives a request with an invalid or absent credential
- **THEN** the request continues with `req.user` unset, and no exception is thrown

### Requirement: /auth/me behavior is defined for both auth sources

`GET /api/v1/auth/me` SHALL compute `isAdmin` from `req.user.claims` and the resolved provider's `adminRoles` regardless of auth source. It SHALL set the `X-CSRF-Token` response header only when `req.authSource` is `AuthSource.Cookie`.

#### Scenario: /auth/me under header auth returns no CSRF token

- **WHEN** `GET /api/v1/auth/me` is called by a header-authenticated caller
- **THEN** the response body reflects `sub`, `providerId`, `claims`-derived fields, and `isAdmin`, and the response carries no `X-CSRF-Token` header

#### Scenario: /auth/me under cookie auth is unchanged

- **WHEN** `GET /api/v1/auth/me` is called by a cookie-authenticated caller
- **THEN** the response carries `X-CSRF-Token` exactly as before this change

### Requirement: /auth/logout is a no-op for header-authenticated callers

`POST /api/v1/auth/logout` SHALL respond successfully without attempting to clear a session cookie or perform RP-initiated logout when called by a header-authenticated caller, since no session was created for that caller. Because the route is `@Public()`, no strategy runs on it: the handler treats any request carrying an `Authorization` header as such a caller (regardless of `AUTH_HEADER_TOKEN_ENABLED` or token validity) and responds `200` with an empty body, skipping the Origin check and the cookie/redirect flow.

#### Scenario: Logout succeeds as a no-op under header auth

- **WHEN** `POST /api/v1/auth/logout` is called by a header-authenticated caller
- **THEN** the response is `200`, no `Set-Cookie` clearing header is emitted, and no RP-initiated logout redirect is attempted

### Requirement: OpenAPI documents both authentication schemes

`apps/chat-api`'s OpenAPI document SHALL declare a `bearer` HTTP security scheme (`scheme: bearer`, `bearerFormat: JWT`) alongside a cookie `apiKey` scheme registered under the security key `session` (`addCookieAuth(cookieName, options, 'session')` — the cookie name is the default `AUTH_SESSION_COOKIE_NAME`, `__Host-chat.sess`, not the key), both registered on the document builder in `apps/chat-api/src/openapi/openapi.config.ts`. No other security scheme key (such as the `@nestjs/swagger` default `cookie`) SHALL be emitted, so every `@ApiCookieAuth('session')` / `@ApiSecurity('bearer')` reference resolves to a declared scheme.

The document SHALL carry a document-level `security` requirement of two alternative requirement objects — `[{ session: [] }, { bearer: [] }]` — so every operation is documented as authenticated by the session cookie OR a bearer token. Every operation the global `SessionGuard` lets through unauthenticated (a handler or controller carrying `@Public()`) SHALL opt out with an operation-level `security: []`. This SHALL be derived generically: `@Public()` stamps an `x-public` vendor extension next to its `isPublic` route metadata, and `createOpenApiDocument` (shared by `bootstrap.ts` Swagger UI and `openapi-spec.ts`) rewrites that marker to `security: []` and strips it, so the marker never reaches the published spec and no controller hand-annotates its own opt-out.

#### Scenario: Generated OpenAPI document lists both schemes

- **WHEN** the OpenAPI document is generated via `npm run openapi`
- **THEN** the `components.securitySchemes` object contains exactly a cookie-based `session` scheme (`in: cookie`) and a `bearer` HTTP scheme with `scheme: bearer` and `bearerFormat: JWT`

#### Scenario: Operations default to session-or-bearer

- **WHEN** the OpenAPI document is generated
- **THEN** its top-level `security` is `[{ "session": [] }, { "bearer": [] }]` and an operation without `@Public()` carries no operation-level override

#### Scenario: Public operations opt out

- **WHEN** a handler or its controller carries `@Public()` (health, auth providers/login/callback/logout, client-config, themes)
- **THEN** its operation carries `security: []` and no `x-public` extension

### Requirement: No endpoint rejects a header-authenticated caller for lacking a session artifact

`SessionUser.sid` and `SessionUser.csrf` are absent by design for a header-authenticated caller, because no session is created for one. No endpoint SHALL therefore reject an otherwise-authorized request solely because one of those fields is absent, and no endpoint SHALL treat their absence as a reason to return `401`.

Server-side state that needs a stable per-caller identity SHALL derive it from verified identity data per `generation-principal-ownership`, not from `sid`.

#### Scenario: A business endpoint does not demand a cookie session

- **WHEN** a request authenticated as `AuthSource.Header` reaches any non-public endpoint the caller is authorized for
- **THEN** the endpoint does not respond `401` on the grounds that `SessionUser.sid` or `SessionUser.csrf` is absent

#### Scenario: The generation endpoints are reachable under header auth

- **WHEN** a header-authenticated caller posts to `POST /api/v1/conversations/completions`, `POST /api/v1/conversations/completions/stop`, or `POST /api/v1/conversations/completions/attach`
- **THEN** the request is handled on its merits — succeeding, or failing with the endpoint's own documented `404`/`409`/`5xx` — and is never rejected with `401` for the absence of a cookie-authenticated session
