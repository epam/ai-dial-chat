## Context

The baseline is `origin/development` at `ed0d8a12a`, in worktree `C:\tmp\b14`.

`apps/chat-api/src/auth/auth.controller.ts` has 766 lines and 5 constructor dependencies: `ProviderRegistryService`, `SessionService`, `ConfigService`, `BucketService` and `AdminRoleService`.

| Member                                 | Lines (incl. decorators) | Writes `res` directly                                                       |
| -------------------------------------- | ------------------------ | --------------------------------------------------------------------------- |
| `getCurrentUserPictureUrl` (module fn) | 100–106                  | —                                                                           |
| `getPublicBaseUrls` (private)          | 121–127                  | —                                                                           |
| `isOriginAllowed` (private)            | 129–148                  | —                                                                           |
| `listProviders`                        | 150–160                  | —                                                                           |
| `login`                                | 162–257 (body 84)        | `res.cookie(tx)`, `res.redirect`                                            |
| `callback` (metrics wrapper)           | 259–294                  | —                                                                           |
| `processCallback` (private)            | 301–564 (**264**)        | `setCookieValue(res, …)`, `res.cookie(tx, '', maxAge 0)`, `res.redirect`    |
| `logout`                               | 566–678 (body **104**)   | `res.status(200).send()`, `clearCookieValue(res, …)`, `res.redirect`        |
| `getCurrentUser`                       | 680–709                  | `res.setHeader('X-CSRF-Token')` (passthrough)                               |
| `getCurrentUserPicture`                | 711–765                  | `res.setHeader` ×2, `res.send`                                              |

The existing services in `apps/chat-api/src/auth/` are `AdminRoleService`, `UserRolesService`, `BucketService`, `KeysService`, `ProviderRegistryService`, `RefreshService` and `SessionService`, plus the strategies and guards. There is no callback or logout service. The closest model for this change is `RefreshService` (`apps/chat-api/src/auth/refresh/refresh.service.ts`). It is an injectable auth-flow service that owns token exchange and metrics and never touches `res`.

### Stages of `processCallback` (today)

| #   | Stage                     | Detail                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | IdP error                 | `query.error` → `logger.warn("IdP returned error for provider=… : <error> - <error_description \| 'no description'>")`, then 400 `Authentication failed: <error_description ?? error>`.                                                                                                                                                                                                                                              |
| C2  | Required params           | Missing `code` or `state` → 400 `Missing required callback parameters (code, state)`.                                                                                                                                                                                                                                                                                                                                                 |
| C3  | Transaction cookie        | Reads `req.cookies[getTransactionCookieName(config)]`. Absent → 400 `Missing transaction cookie`.                                                                                                                                                                                                                                                                                                                                     |
| C4  | Decrypt and expiry        | `session.decrypt`. A non-safe-integer or past `at_exp` → 400 `Transaction expired`. `JSON.parse(at)`. Any other failure → 400 `Invalid transaction cookie`.                                                                                                                                                                                                                                                                         |
| C5  | State, provider           | `txData.state !== query.state` → 400 `State mismatch`. `txData.providerId !== params.providerId` → 400 `Provider mismatch`.                                                                                                                                                                                                                                                                                                          |
| C6  | Provider lookup           | `registry.getProvider(providerId)`. An unknown provider throws 404.                                                                                                                                                                                                                                                                                                                                                                   |
| C7  | Issuer (RFC 9207)         | `query.iss` set and not equal to `providerConfig.issuer` → `logger.warn("Issuer mismatch on callback: expected …, got …")`, then 400 `Issuer mismatch`.                                                                                                                                                                                                                                                                               |
| C8  | Redirects                 | `redirectUri = txData.redirectUri ?? buildAuthRedirectUri(AUTH_CALLBACK_BASE_URL, providerId)`. `callbackUrl = resolveCallbackUrl(txData.callbackUrl, …)`, which can throw 400 (the open-redirect guard re-applied on the way back).                                                                                                                                                                                                 |
| C9  | Code exchange             | `exchangeStartedAt` is taken, then `client.callback(redirectUri, client.callbackParams(req), { state, nonce, code_verifier })`. On failure: `logger.error('Token exchange failed', err)`, then 502 `Token exchange failed`.                                                                                                                                                                                                         |
| C10 | Claims                    | The allowlist of 13 keys. An unusable `job_title` or `picture` is dropped. The access token is decoded without verification (decode errors are swallowed). The `rolesClaim` value is taken from the access token first, then the ID-token claims, and stored under its flat key.                                                                                                                                                     |
| C11 | Keycloak UserInfo         | Runs only for Keycloak when the job title or picture is missing, an access token exists and `userinfo_endpoint` is advertised. It checks `sub`, copies the job title and picture, and sets `hasInlinePicture` for a `data:` picture. A different subject logs `warn('userinfo: subject mismatch; …')`. A failed request logs `warn('userinfo: lookup failed; …')`.                                                                 |
| C12 | Bucket                    | `bucketService.getUserBucket(accessToken)`. A failure logs `warn('Bucket fetch failed during callback — will retry …', err)` and continues with `''`.                                                                                                                                                                                                                                                                                 |
| C13 | Payload                   | `v:2`, a new `sid`, `providerId`, `sub`, `at`, `rt ?? ''`, `it`, `at_exp ?? now+3600`, `session_exp = now + AUTH_SESSION_MAX_AGE_SECONDS`, `rt_exp = resolveRefreshTokenExpiry(...)`, `iat`, a new `csrf`, `claims`, `bucket`, and `pic: true` when `hasInlinePicture`. The payload is encrypted.                                                                                                                                  |
| C14 | **HTTP writes**           | `setCookieValue(res, sessionCookieName, token, { ...getCookieOptions, maxAge: getSessionCookieMaxAge(payload) }, req.cookies)`, then `res.cookie(txName, '', { ...getCookieOptions, maxAge: 0 })`, then `res.redirect(callbackUrl)`.                                                                                                                                                                                                 |

All HTTP writes happen in C14, after the last `await`, so no stage before C14 leaves a partial response behind.

### Stages of `logout` (today)

| #   | Stage                | Detail                                                                                                                                                                                                                                                                                                     |
| --- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1  | Header no-op         | A truthy `Authorization` header → `authLogout{header_noop, not_attempted}`, then **`res.status(200).send()`**.                                                                                                                                                                                             |
| L2  | CSRF origin          | `candidate = Origin ?? new URL(Referer).origin`. A missing or disallowed candidate → `authLogout{origin_rejected, not_attempted}`, then 403 `Origin check failed`. The allowed set is the origins of the public base URLs plus each `CORS_ORIGIN` entry, skipping `*` and unparseable entries.           |
| L3  | **Clear cookie**     | `readCookieValue` (chunk-aware), then **`clearCookieValue(res, …)`** for the base name and every chunk the request carries. This happens before L4, so an expired or broken session can still log out.                                                                                                   |
| L4  | End session          | Inside `try`: decrypt, where a failure is swallowed and gives a plain redirect. Then `getProvider(payload.providerId)`, which can throw 404 after L3. Then revocation when `revocation_endpoint` and `rt` are present: `revoke(rt)` → `success`, or `failed` plus `warn('Token revocation failed (non-fatal)', err)`. Then `endSessionUrl({ post_logout_redirect_uri, id_token_hint? })` when `end_session_endpoint` is advertised. |
| L5  | **Redirect, metric** | **`res.redirect(endSessionUrl ?? '/')`**. In `finally`: `authLogout{cookie_cleared, <revocation>}`.                                                                                                                                                                                                       |

### Observable side-effect inventory

The guard is the set of tests that proves each item is preserved (D6 lists the new ones).

| Id  | Side effect                                                                                                    | Guard                                                                                                                        |
| --- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| S1  | Session cookie: name (`__Host-` kept or stripped by `AUTH_COOKIE_SECURE`), chunking, `Max-Age`                 | existing `splits a large session cookie into chunks`, `issues a scope-independent session…` (6); new **K10**                 |
| S2  | Session cookie attributes `HttpOnly`, `Secure`, `SameSite=Lax/None`, `Path=/`                                  | existing `sets SameSite=None…`; new **K10**                                                                                  |
| S3  | Stale session chunks expired on login                                                                          | existing chunk test (`Max-Age=0` on the base cookie)                                                                         |
| S4  | Transaction cookie expired after a successful callback                                                        | new **K10**                                                                                                                  |
| S5  | No `Set-Cookie`/`Location` on any rejected callback                                                            | new **K1–K8** assert both are absent                                                                                         |
| S6  | Callback redirect target: validated `callbackUrl`, default `/` origin root, open-redirect guard re-applied    | existing `defaults callback redirect…`, `sets session cookie and redirects…`; new **K15**                                    |
| S7  | State, provider and issuer checks; transaction expiry                                                          | existing state mismatch, issuer mismatch, expired tx; new **K3–K7**                                                          |
| S8  | PKCE `code_verifier`, `nonce`, `state` and redirect URI passed to the exchange                                 | existing redirect-URI tests; new **K9**                                                                                      |
| S9  | Session payload: allowlist, roles source order, UserInfo fallback, bucket, defaults, `pic`                     | existing allowlist test + 37 UserInfo cases; new **K11–K14**                                                                 |
| S10 | Error mapping: 400/404/502 classes and messages                                                                | existing + new **K1–K8**; `auth-metrics.spec.ts` callback cases (outcome classification)                                     |
| S11 | `dial.chat.auth.callback.duration` per outcome                                                                 | `auth-metrics.spec.ts` › callback (2)                                                                                        |
| S12 | Logout header no-op: 200, no cookie, no redirect                                                              | existing `under header auth: is a no-op…`; metrics › logout                                                                  |
| S13 | Logout CSRF: 403 without/with foreign Origin, Referer fallback, `CORS_ORIGIN` entries                         | existing 3 cases; new **G1, G2**                                                                                             |
| S14 | Session cookie and chunks cleared on logout, **before** provider lookup                                       | existing chunk test; new **G3, G6**                                                                                          |
| S15 | Revocation with `rt` only when advertised; failure non-fatal                                                  | metrics › logout (success/failed); new **G4, G7**                                                                            |
| S16 | RP-initiated logout URL, `post_logout_redirect_uri`, `id_token_hint`; else `/`                                | existing 4 cases; new **G5**                                                                                                 |
| S17 | `dial.chat.auth.logout` attributes, recorded once, also when L4 throws                                         | metrics › logout (4); new service unit test                                                                                  |
| S18 | Log lines: level, text, arguments; context becomes the owning service class (OQ1)                              | new service unit tests spy on `Logger.prototype` (D5)                                                                        |
| S19 | OpenAPI: routes, `operationId`s, responses                                                                     | decorators untouched; CI `openapi:check` (D8)                                                                                |

No session store exists. Sessions are stateless encrypted cookies, so cookie writes are the only persistence side effect. Login and `/auth/me` are not touched.

### Tests today

The baseline run used Vitest JSON, `apps/chat-api/vitest.config.ts`, and the scratch reports `b14-baseline.json`.

| Spec                                               | Lines | `it`/`it.each` literals | Executed | Exercising moved logic                                                                   |
| -------------------------------------------------- | ----- | ----------------------- | -------- | ---------------------------------------------------------------------------------------- |
| `apps/chat-api/src/auth/auth.controller.spec.ts`   | 1582  | 70                      | 94       | callback 19, Keycloak UserInfo block 37 (about 30 run the callback), logout 10            |
| `apps/chat-api/src/auth/tests/auth-metrics.spec.ts` | 774   | 26                      | 26       | callback 2, logout 4                                                                     |

Both files pass, 120/120. The controller spec is a supertest integration suite. It builds the controller through `Test.createTestingModule({ controllers: [AuthController], providers: [...] })` with an explicit provider list. The metrics spec calls `new AuthController(registry, session, config, bucket, adminRole)` positionally. **Both therefore need a fixture edit when the constructor changes.** That edit is the one allowed test edit after slice 1 (D7).

## Goals / Non-Goals

**Goals:**

- Make `processCallback` and `logout` thin: at most 25 lines of body each, and `auth.controller.ts` at most about 450 lines.
- Make the callback and logout flows unit-testable without supertest.
- Keep behaviour identical: every item S1–S19 above.

**Non-Goals:**

- Moving `login`, `getCurrentUser` or `getCurrentUserPicture`. `login` (84-line body) is a candidate follow-up, recorded in Open Questions.
- Fixing anything in Open Questions, including the security observations.
- Changing cookie names or options, the session payload format, metric names or attributes, or OpenAPI.

## Decisions

### D1. Two services, one per flow

Add `AuthCallbackService` in `auth/callback/` and `AuthLogoutService` in `auth/logout/`. The two flows share only `SessionService`, `ProviderRegistryService` and config. They record different metrics and change for different reasons: callback changes with claims and session work, logout with IdP logout work. Concern folders follow the existing layout (`refresh/`, `session/`, `csrf/`), and tests go in a `tests/` subfolder (`apps/chat-api/AGENTS.md` §1).

- `AuthCallbackService(registry, session, config, bucketService)`
- `AuthLogoutService(registry, session, config)`
- `AuthController(registry, session, config, adminRoleService, callbackService, logoutService)`. `BucketService` leaves the controller.

Alternatives: a single `AuthFlowService` (rejected in the proposal), or private stages inside the controller (the conservative baseline, rejected because the controller stays fat).

### D2. Callback boundary: the service returns a result object, the controller writes

```ts
export interface AuthCallbackInput {
  providerId: string;
  query: AuthCallbackQueryDto;
  cookies: Record<string, string> | undefined;
  /* Only for `client.callbackParams(request)`. Never written. */
  request: IncomingMessage;
}
export interface AuthCallbackResult {
  redirectUrl: string;
  sessionToken: string;
  sessionCookieMaxAge: number;
}
```

The thin controller does this:

```ts
const cookies = req.cookies as Record<string, string> | undefined;
const result = await this.callbackService.completeCallback({ providerId: params.providerId, query, cookies, request: req });
setCookieValue(res, getSessionCookieName(this.config), result.sessionToken, { ...getCookieOptions(this.config), maxAge: result.sessionCookieMaxAge }, cookies);
res.cookie(getTransactionCookieName(this.config), '', { ...getCookieOptions(this.config), maxAge: 0 });
res.redirect(result.redirectUrl);
```

This is identical to today's behaviour because all writes already sit after the last `await` (C14). The same `req.cookies` object feeds both the transaction lookup and the stale-chunk clearing. Cookie names and options are pure functions of config. `request` stays an `IncomingMessage` because `openid-client` 5.7.1 `callbackParams` parses `req.url`/`req.method`/`req.body`. Pre-parsing the parameters in the controller would need the provider client, which the service resolves only after C5. That would reorder the 404 before the 400s, which is a behaviour change, so this design rejects it.

The `callback()` metrics wrapper and `processCallback` stay in the controller. `processCallback` keeps its comment about the single terminal observation.

The service is split into private stages that match C1–C13: `assertCallbackParams`, `readTransaction`, `assertIssuer`, `resolveRedirects`, `exchangeCode`, `buildSessionClaims` (C10 + C11), `resolveBucket` and `buildSessionPayload`. `completeCallback` is at most 40 lines. The stage bodies move verbatim. Only `this.<dep>` receivers change. `ALLOWED_CLAIM_KEYS` becomes a module constant (`ALLOWED_SESSION_CLAIM_KEYS`) with the same 13 keys in the same order. The `txData` shape becomes the exported interface `AuthTransaction` in `callback/auth-transaction.ts`. `login` keeps its inline object, so its body does not change (D10).

### D3. Logout boundary: three service calls around the controller's two writes

The cookie clear (L3) must stay **before** `getProvider` can throw (L4), so that a 404 response still expires the cookie (S14). A single "compute everything, then write" result therefore cannot work without catching and re-throwing, which this design rejects as more complex than the problem. The service exposes:

```ts
recordHeaderNoop(): void;                                    // L1 metric
resolveTrustedOrigin(headers: IncomingHttpHeaders): string;  // L2; throws 403 and records origin_rejected
endSession(sessionToken: string | undefined, origin: string): Promise<string>; // L4 + metric in finally; returns endSessionUrl ?? '/'
```

The thin controller does this:

```ts
if (req.headers['authorization']) { this.logoutService.recordHeaderNoop(); res.status(200).send(); return; }
const origin = this.logoutService.resolveTrustedOrigin(req.headers);
const cookieName = getSessionCookieName(this.config);
const cookies = req.cookies as Record<string, string> | undefined;
const sessionToken = readCookieValue(cookies, cookieName);
clearCookieValue(res, cookieName, getCookieOptions(this.config), cookies);
res.redirect(await this.logoutService.endSession(sessionToken, origin));
```

There is one ordering difference. The `cookie_cleared` counter now increments just before `res.redirect`, at the end of `endSession`, instead of in a `finally` just after it. The two are separated only by the microtask that resumes the controller after `await`, with no I/O in between, and a metrics scrape is a separate request, so no client or scraper can observe the difference. `res.redirect` with a string from `endSessionUrl` or `'/'` does not throw in practice. If it ever did, today the counter records it and the new code records it too, because the counter is already recorded. The header truthiness check stays in the controller because it decides the response shape.

`isOriginAllowed` becomes the exported pure helper `isAllowedLogoutOrigin(origin: string, publicBaseUrls: string[], corsOrigin: string | undefined): boolean` in `logout/auth-logout.service.ts`, with an explicit return type and the same body. The service passes `readPublicBaseUrls(config)` and `CORS_ORIGIN` to it.

### D4. Shared public-base-URL reader

The private `getPublicBaseUrls()` becomes `readPublicBaseUrls(config: ConfigService<EnvironmentVariables, true>): string[]` in `apps/chat-api/src/auth/utils/public-base-url.util.ts`. Its body is `listPublicBaseUrls(config.get('AUTH_CALLBACK_BASE_URL'), config.get('AUTH_ADDITIONAL_CALLBACK_BASE_URLS'))`. `login`, `AuthCallbackService` and `AuthLogoutService` call it. Config-taking helpers already exist in `cookies/cookie-options.ts`. The alternative was a duplicated private method in three classes, rejected because it would drift.

### D5. Log context follows the owning service (OQ1 resolved)

Nest prints the logger context in every line (`[AuthController] Token exchange failed`). Following the repository convention and the B13/B22 precedent, each service logs under its own class name: `new Logger(AuthCallbackService.name)` and `new Logger(AuthLogoutService.name)`. The controller keeps `new Logger(AuthController.name)` for the line that stays (`userinfo: picture lookup failed`). The 7 moved lines (6 callback, 1 logout) keep their level, message text and arguments, including the `err` objects passed today (see OQ2); only the context changes. No shared log-context constant is added. The unit specs assert level, text and the service context.

The rejected alternative was a shared `AuthController` context constant, which would have kept the context byte-identical at the cost of services logging under another class's name.

### D6. Characterization tests first (slice 1, against unchanged code)

These go into `apps/chat-api/src/auth/auth.controller.spec.ts` inside the existing `describe` blocks, as supertest cases with no change to production code. They must pass on the base commit. Expected values below come from reading the code. If the base code answers differently, record what it actually does and raise it as an open question. Do not change the code.

Callback (`GET /api/v1/auth/callback/keycloak`):

- **K1** `?error=access_denied` without `error_description` → 400 with message `Authentication failed: access_denied`, no `set-cookie`, no `location`.
- **K2** `code` without `state` → 400 `Missing required callback parameters (code, state)`.
- **K3** valid `code` + `state` but no transaction cookie → 400 `Missing transaction cookie`. `MOCK_CLIENT.callback` and `registry.getProvider` are not called.
- **K4** transaction cookie that does not decrypt → 400 `Invalid transaction cookie`.
- **K5** transaction cookie whose `at` is not JSON → 400 `Invalid transaction cookie`.
- **K6** transaction cookie with a non-integer `at_exp` → 400 `Transaction expired`.
- **K7** transaction recorded for another provider id → 400 `Provider mismatch`. The exchange is not called.
- **K8** `client.callback` rejects → 502 `Token exchange failed`, no `set-cookie` (the transaction cookie is not cleared), no `location`.
- **K9** `client.callbackParams` receives the request, and `client.callback` receives `{ state, nonce, code_verifier }` equal to the transaction's `state`, `nonce` and `codeVerifier`.
- **K10** a successful callback expires the transaction cookie (`__Host-chat.tx=;` … `Max-Age=0`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`), and the session cookie carries `HttpOnly`, `Secure`, `SameSite=Lax` and `Path=/`.
- **K11** the roles claim from a JWT access token (built with `jose`'s `UnsecuredJWT`) is stored instead of the ID-token roles.
- **K12** a dotted `rolesClaim` (`realm_access.roles`) resolved from the access token is stored under the flat key `realm_access.roles`.
- **K13** `getUserBucket` rejects → still 302, and the session `bucket` is `''`. On success the session holds `test-bucket`.
- **K14** session defaults: no `expires_at` → `at_exp` within [now+3600−2, now+3600]; no `refresh_token` → `rt === ''`; `id_token` is stored as `it`; no `pic` key without an inline picture.
- **K15** a transaction whose `callbackUrl` is on an origin that is not configured → the 400 that `resolveCallbackUrl` throws (expected `Invalid callbackUrl`), and the exchange is not called.

Logout (`POST /api/v1/auth/logout`):

- **G1** an Origin equal to the `CORS_ORIGIN` entry (`APP_BASE`) is accepted → 302.
- **G2** no Origin and a malformed `Referer` (`not a url`) → **500** (today `new URL` throws a `TypeError`). This characterizes current behaviour. See OQ3.
- **G3** a session cookie that does not decrypt → 302 `/`, the cookie is expired, and `revoke` and `endSessionUrl` are not called.
- **G4** with `revocation_endpoint` advertised, `revoke` is called with the session's `rt`. With `rt === ''` it is not called.
- **G5** with `end_session_endpoint` advertised, `endSessionUrl` receives `id_token_hint` equal to the session's `it` when present, and no `id_token_hint` key otherwise.
- **G6** a decryptable session for an unknown provider id → 404, and the response still expires the session cookie (S14).
- **G7** `revoke` rejects → still 302 to the end-session URL.

That makes 22 new cases. Test names describe behaviour. No `data-testid` applies, since this is the backend.

### D7. Guard policy

From slice 2 on, `auth.controller.spec.ts` and `auth-metrics.spec.ts` are frozen. The only permitted edits are:

- (a) adding `AuthCallbackService, AuthLogoutService` to the `providers` of `buildApp()`, as real classes, so that the integration suite exercises them;
- (b) in the metrics spec's `buildController`, constructing both services from the same `registry`/`session`/`configStub` stubs and the existing bucket stub, then passing them to the new constructor.

No assertion, test title, mock return value or request changes. Each slice compares sorted full test names with `compare-names.cjs` against the slice-1 report.

The new unit specs are `callback/tests/auth-callback.service.spec.ts` and `logout/tests/auth-logout.service.spec.ts`. They call the services directly with stubbed dependencies and cover:

- stage order, for example that a missing transaction cookie never resolves the provider;
- the result object;
- metrics attribute values per path, including `cookie_cleared` recorded when `endSession` throws;
- logger calls: level, text and context;
- `isAllowedLogoutOrigin` (`*` skipped, unparseable entries skipped, public base URLs plus CORS entries);
- `readPublicBaseUrls`.

A wiring assertion checks that `AuthModule`'s `providers` metadata contains both services. The controller spec registers providers by hand, so it cannot catch a missing module registration.

This follows the B13 precedent (`openspec/changes/archive/2026-12-01-split-applications-service`): a test-first slice, then no assertion edits, with fixture wiring as the only test change. Slicing follows `2026-12-03-split-application-form-editor` (characterization first).

### D8. Verification in this junctioned worktree

`nx` and `npm run openapi` are not run locally, because they write into the main checkout. CI covers them.

- Tests: from `C:\tmp\b14\apps\chat-api` (upper-case `C:`), run `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run --config vitest.config.ts <files> --reporter=json --outputFile=<scratch>/<name>.json`.
- Typecheck: two git-ignored configs in `apps/chat-api/out-tsc/`.
  - `tsconfig.typecheck.json` extends `../tsconfig.spec.json`. It sets `noEmit:false`, `composite:false`, `declaration:true`, `declarationMap:false`, `emitDeclarationOnly:true`, `outDir:<scratch>/dts-b14` and `rootDir:".."`, with `include: ["../src/**/*.ts"]` and `references: []`. Declaration emit catches the TS4xxx "exported name has or is using private name" errors that `noEmit` hides. Exported helpers therefore carry explicit return types.
  - `tsconfig.app-typecheck.json` extends `../tsconfig.app.json` with the same emit options, `outDir:<scratch>/dts-b14-app`, `rootDir:"../src"` and `tsBuildInfoFile:null`.
  - Baseline at `ed0d8a12a`: the spec program reports **5** errors, all outside `src/auth/`: `net/proxy-agent.setup.ts` ×2, `prompts/tests/prompt-name.dto.spec.ts`, `telemetry/nestjs-otel-logger.ts` and `user-budgets/user-budgets.service.ts`. The app program reports **4**, the same minus the spec. Both counts are environmental.
  - **TS2322 probe**: each new file gets a temporary `const probe: number = 'x';` once, to prove that the program sees the file. Remove it afterwards.
- Lint: `node C:/projects/ai-dial-chat/node_modules/eslint/bin/eslint.js <touched files>`.
- OpenAPI byte-identity: no decorator changes. `openapi` cannot boot here and must not be run, so CI's `openapi:check` is the proof. Record this in the PR.

### D9. Specs and docs

- New capability `auth-callback-service`.
- MODIFIED deltas, where moved code changes what a spec cites:
  - `job-title-header-forwarding` names `AuthController.callback()`;
  - `config-registry-and-env-provider` names the callback and the importer of `claims.util.ts`;
  - `auth-provider-env-config` names "`AuthController`'s origin checks".
- `catalog-unpublish-api` cites only `GET /api/v1/auth/me` and stays as it is.
- `docs/auth/auth-bff-encrypted-cookie.md` §6 "NestJS Module Layout" gets `callback/` and `logout/` entries in the tree.
- `docs/architecture.md` lists `auth/` as one domain and does not name the controller as the owner of the callback or logout logic, so it does not change.
- `docs/auth/testing-current-auth-implementation.md` cites `auth.controller.spec.ts` as the integration tests. That stays true, and the doc gets one clause naming the new unit specs.

### D10. Scope guard

`login`, `getCurrentUser` and `getCurrentUserPicture` keep their bodies. The only change in `login` is `this.getPublicBaseUrls()` → `readPublicBaseUrls(this.config)` (two call sites).

## Risks / Trade-offs

- [The service reorders a check, so for example a 404 now comes before a 400] → stage bodies move verbatim in C1–C13 order. K3, K7 and K15 assert that the provider and the exchange are not reached. The unit spec asserts call order.
- [A response write is lost or reordered] → the HTTP writes stay in the controller in the same order (D2, D3). K10 and G6 pin the headers.
- [A missing provider registration in `AuthModule` passes tests, because the specs wire providers by hand] → the wiring assertion in D7. CI's `nx build chat-api` and e2e boot the real module.
- [Log context change] → accepted by the user (OQ1). Only the context of the 7 moved lines changes; the unit specs pin level, text and context.
- [Metric recorded in a different tick on logout] → not observable (D3). The metrics spec stays green.
- [Hidden coupling: the metrics spec constructs the controller positionally] → the D7(b) fixture edit, done in the same slice as the constructor change.

## Migration Plan

Nothing is deployed differently: there is no environment, cookie, session format or contract change, so mixed pods during a rollout interoperate. Rollback is a revert of the PR. The order is slice 1 (tests) → slice 2 (shared helpers) → slice 3 (callback service) → slice 4 (logout service) → slice 5 (docs, specs, close-out).

## Open Questions

- **OQ1 — log context. Resolved:** the moved code logs under the service class names (`new Logger(AuthCallbackService.name)`, `new Logger(AuthLogoutService.name)`), as in B13/B22. Message text, levels and arguments stay identical; only the context changes (D5).
- **OQ2 — possible token material in the `Token exchange failed` log (security).** `logger.error('Token exchange failed', err)` passes the raw `openid-client` 5.7.1 error. `RPError` copies its constructor arguments onto the instance (`Object.assign(this, rest)`), and its ID-token validation failures carry a `jwt` property, which is the ID token. `OPError` carries a non-enumerable `response`. Whether Nest 11's `ConsoleLogger` prints those enumerable properties has not been verified. If it does, ID tokens can reach logs, which `.claude/rules/nestjs-best-practices.md` forbids. The same pattern appears in `warn('Token revocation failed (non-fatal)', err)` and in the bucket warning. This change preserves the behaviour as it is. A separate fix should log `err.name`/`err.message` only.
  - **Resolved: kept as is here; follow-up security `fix` right after B14.** Verified against Nest 11.2.8 `ConsoleLogger` and the app's `NestOtelLogger` (`structuredParams: false`): `logger.error('Token exchange failed', err)` prints the error with `util.inspect`, so an `RPError` from ID-token validation (`openid-client` `lib/client.js` throws `new RPError({ message, jwt: idToken })` on nonce, `iat` and signature failures) prints `jwt: '<ID token>'` to stdout. The same holds for `warn('Token revocation failed (non-fatal)', err)` and the bucket warning. A side finding for the same fix: `NestOtelLogger.warn(message, contextArg)` receives the `err` as `contextArg` and drops the logger context, so the two `warn(..., err)` lines print with no `[Context]` at all, and the OTel record gets the error object as `logger.name`.
- **OQ3 — malformed `Referer` on logout answers 500 (robustness, low security impact).** `new URL(referer)` throws a `TypeError` when there is no `Origin` header, so a malformed `Referer` produces an unhandled 500 instead of a 403. It is not exploitable, because no cookie is cleared and no redirect happens, but it is noise in the error metrics. G2 pins today's behaviour. The fix (treat it as an untrusted origin → 403 + `origin_rejected`) is a separate behaviour change.
  - **Resolved: kept as is here; follow-up in the same security `fix` after B14.** That fix flips G2 to 403 and records `origin_rejected`/`not_attempted`.
- **OQ4 — reflected IdP text (security, low).** `error_description` and `iss` from the query string are interpolated unescaped into `warn` log lines, which allows log-line forging with CR/LF, and `error_description` also goes into the 400 JSON message. The JSON response is not an XSS vector, but the log line is unsanitized. The behaviour is preserved here and should get a follow-up if desired.
  - **Resolved: kept as is here; follow-up in the same security `fix` after B14.** Strip CR/LF and other control characters from `error`, `error_description` and `iss` (and cap their length) before logging, and stop reflecting raw `error_description` into the 400 message.
- **OQ5 — stale docs about the `/api/v1` literal.** `docs/architecture.md`, `apps/chat-api/README.md` and `docs/legacy-chat-migration-guide.md` say the `/api/v1` callback prefix "is fixed in `auth.controller.ts`". It actually lives in `AUTH_CALLBACK_PATH` in `apps/chat-api/src/auth/utils/public-base-url.util.ts`. This drift predates the change and is unrelated to it. Should slice 5 correct these three sentences (cheap, docs only) or leave them to a separate docs PR? The default is a separate PR (scope guard).
  - **Resolved: separate docs PR, follow-up only.** Slice 5 does not touch these sentences.
- **OQ6 — follow-up.** Extract `login` (84-line body, writes the transaction cookie that `AuthCallbackService` consumes) into the same callback concern, so that `AuthTransaction` has one producer and one consumer in one folder. Record this as a refactoring-plan item rather than widening B14.
  - **Resolved: follow-up only.** `login` stays in the controller in this change.
