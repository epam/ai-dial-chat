## Context

The baseline is `origin/development` at `105cbc315`.

`apps/chat-api/src/auth/auth.controller.ts` has 386 lines. Its constructor takes `ProviderRegistryService`, `SessionService`, `ConfigService`, `AdminRoleService`, `AuthCallbackService` and `AuthLogoutService`. After PR #10180, `callback` and `logout` are thin, so `login` (lines 117–212, with a 78-line body) is the only handler that still holds flow logic. `SessionService` is injected only for `login`.

The closest model is `AuthLogoutService` (`apps/chat-api/src/auth/logout/auth-logout.service.ts`). It is an injectable flow service that returns a result the controller turns into HTTP writes. `AuthCallbackService` (`apps/chat-api/src/auth/callback/auth-callback.service.ts`) follows the same rule: it never receives `res`.

### Stages of `login` (today)

| #   | Stage              | Detail                                                                                                                                                                                                                                     |
| --- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| G1  | Provider lookup    | `registry.getProvider(providerId)`. An unknown provider throws 404 before anything else, including the `callbackUrl` check.                                                                                                                |
| G2  | PKCE, state, nonce | `generators.state()`, `generators.nonce()`, `generators.codeVerifier()`, then `generators.codeChallenge(codeVerifier)`.                                                                                                                    |
| G3  | `callbackUrl`      | `resolveCallbackUrl(query.callbackUrl, { authCallbackBaseUrl, additionalCallbackBaseUrls, corsOrigin })`. An unsafe URL throws 400 `Invalid callbackUrl`. A missing URL resolves to `/` on the first allowed origin.                       |
| G4  | Redirect base      | `findPublicBaseUrl(publicBaseUrls, new URL(callbackUrl).origin) ?? AUTH_CALLBACK_BASE_URL`, then `buildAuthRedirectUri(base, providerId)`.                                                                                                 |
| G5  | Authorization URL  | `client.authorizationUrl({ redirect_uri, scope, state, nonce, code_challenge, code_challenge_method: 'S256', audience? })`. `audience` is present only when the provider configures it.                                                   |
| G6  | Seal transaction   | `session.encrypt` of the envelope `{ v: 2, sid: randomUUID(), providerId, sub: '', at: JSON.stringify(AuthTransaction), rt: '', at_exp: now+600, session_exp: now+600, iat: now, csrf: randomUUID(), claims: {}, bucket: '' }`.        |
| G7  | **HTTP: cookie**   | `res.cookie(getTransactionCookieName(config), token, { ...getCookieOptions(config), maxAge: 600 * 1000 })`.                                                                                                                                |
| G8  | Metric             | `authLoginStarted.add(1, { dial.chat.auth.provider: resolveAuthProvider(providerId) })`.                                                                                                                                                  |
| G9  | **HTTP: redirect** | `res.redirect(authUrl)`.                                                                                                                                                                                                                   |

Every throw (G1, G3, and an `encrypt` failure in G6) happens before G7, so a failed login writes no `Set-Cookie`, does not count, and does not redirect.

The callback reads the envelope back in `AuthCallbackService.readTransaction` (`auth-callback.service.ts:194-229`):

- the cookie is missing → 400 `Missing transaction cookie`;
- `at_exp` is not a safe integer or is in the past → 400 `Transaction expired`;
- decrypt fails (`SessionService.decrypt` throws `UnauthorizedException`), `JSON.parse(at)` fails, or anything else throws → 400 `Invalid transaction cookie`;
- then `state` and `providerId` are checked against the query.

### Observable side-effect inventory

| Id  | Side effect                                                                                       | Guard                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| S1  | Transaction cookie name and `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`                        | existing `redirects to IdP and sets tx cookie`                                                                         |
| S2  | Transaction cookie `Max-Age=600`, and it is the only `Set-Cookie`                                 | new **K1**                                                                                                             |
| S3  | `Location` equals the authorization URL; the exact authorization parameters, `S256`, no `audience` key when unset | existing audience and redirect-URI cases; new **K2**                                                   |
| S4  | Envelope contents: field set, `sub`/`rt`/`bucket` empty, `claims` `{}`, `at_exp` = `session_exp` = `iat + 600` | new **K3**                                                                                                |
| S5  | The callback completes a transaction that login sealed                                            | existing `writes a transaction cookie the callback completes the login with`                                          |
| S6  | Unknown provider: 404, no `Set-Cookie`, no count                                                   | existing `returns 404 for unknown provider` and `does not count a login for an unconfigured provider`; new **K4**     |
| S7  | Unsafe `callbackUrl`: 400, no `Set-Cookie`, no count                                               | existing `returns 400 for unsafe callbackUrl query`; new **K5**                                                       |
| S8  | Unknown provider and unsafe `callbackUrl` together: 404 wins                                       | new **K6**                                                                                                             |
| S9  | Missing `callbackUrl`: the transaction records `/` on the first allowed origin                     | new **K7**                                                                                                             |
| S10 | One `login.started` point per issued redirect, with the provider attribute                         | existing `counts a login only once the redirect to the identity provider is issued` in `auth-metrics.spec.ts`                                                           |
| S11 | Callback errors for a bad envelope: `Transaction expired`, `Invalid transaction cookie`            | existing callback cases `returns 400 when transaction cookie is expired`, `rejects a transaction cookie that does not decrypt as invalid`, `… whose payload is not JSON as invalid`, `… with a non-integer expiry as expired`                                                                  |

## Goals / Non-Goals

**Goals:**

- `AuthController.login` only translates the service result into the cookie write, the counter and the redirect.
- The transaction envelope has one writer and one reader, next to `AuthTransaction`, and the lifetime has one name.
- The login flow is unit-testable without Nest or supertest.
- Every side effect in the inventory stays byte-for-byte the same.

**Non-Goals:**

- Moving `getCurrentUser` or `getCurrentUserPicture`.
- Validating the parsed `AuthTransaction` shape. The envelope is encrypted with the server key, so it is trusted as today.
- Changing the transaction format, the lifetime, or the cookie name and options.
- The `API_PREFIX` / `AUTH_CALLBACK_PATH` mismatch, which is documented in `apps/chat-api/README.md`.
- Re-rendering `docs/auth/auth-diagrams/*.mmd`.

## Decisions

### D1 — A sibling `AuthLoginService` in `auth/login/`

`AuthLoginService.startLogin({ providerId, callbackUrl })` runs G1–G6 and returns `AuthLoginResult { authorizationUrl, transactionToken, transactionCookieMaxAge }`, where `transactionCookieMaxAge` is in milliseconds, ready for `res.cookie`. Its dependencies are `ProviderRegistryService`, `SessionService` and `ConfigService`. It does not inject a `Logger`, because the flow logs nothing today.

The input and result types live in `apps/chat-api/src/auth/login/auth-login.types.ts`, as for logout.

- *Alternative: fold `startLogin` into `AuthCallbackService`.* Both flows share the transaction, but that service already has 397 lines plus a `BucketService` dependency, and its unit spec would mix two flows. Rejected, the same as callback versus logout in B14.
- *Alternative: keep `login` in the controller and extract only the envelope helpers.* G1–G5 would stay testable only through supertest. Rejected.

### D2 — The service returns a result; the controller writes

The controller keeps G7–G9 in today's order: the cookie, then the counter, then the redirect. This matches the callback (`AuthCallbackResult`) and keeps every Express write in `AuthController`.

- *Alternative: pass `res` into the service.* Rejected for the same reason as in B14. HTTP concerns stay at the edge, and all writes already come after the last `await`.

### D3 — `dial.chat.auth.login.started` stays in the controller

`bff-auth-session-metrics` "Login starts count issued redirects, not sign-ins" counts a redirect only once it is actually issued. The controller issues it, so the counter stays next to `res.redirect`, as `callback.duration` stays in `AuthController.callback`.

- *Alternative: count at the end of `startLogin`, as logout counts in its service.* That would count before the cookie write, which can in principle throw. It would also force the metrics spec to change its subject. Rejected.

### D4 — The envelope helpers are pure functions in `auth-transaction.ts`

`apps/chat-api/src/auth/callback/auth-transaction.ts` gains three exports:

- `AUTH_TRANSACTION_TTL_SECONDS = 600`;
- `sealAuthTransaction(session: Pick<SessionService, 'encrypt'>, transaction: AuthTransaction): Promise<string>`, which builds G6 with one `now`;
- `openAuthTransaction(session: Pick<SessionService, 'decrypt'>, token: string): Promise<AuthTransaction>`, which moves the decrypt, expiry and parse block of `readTransaction` verbatim, with the same two `BadRequestException` messages.

`AuthCallbackService.readTransaction` keeps the missing-cookie check and the `state` and provider checks, which need the query, and delegates the middle part.

The file stays in `callback/`. Moving it to a shared folder would change four imports and the spec path for no reader benefit.

- *Alternative: an injectable `AuthTransactionCookie` service.* It would hold no state and need no config. Pure functions with a narrow `Pick<>` are easier to unit-test. Rejected.
- *Compatibility:* the field set and values do not change. Today the code calls `Date.now()` four times, and one `now` gives the same seconds value in practice. The callback reads only `at` and `at_exp`, so envelopes sealed before and after the deploy open identically whatever the other fields and the key order; K3 pins the field set.

### D5 — Characterization first

Slice 1 adds K1–K7 in a `characterization: login side effects` block of `auth.controller.login.spec.ts`, inside the existing `describe('AuthController (integration)', …)`. K1–K7 must pass on the unchanged controller. After slice 1, test names and assertions in the guard specs are frozen.

The only allowed edits are wiring:

- `AuthLoginService` in the providers of `auth-controller.fixtures.ts`;
- the positional `new AuthController(...)` in `auth-metrics.spec.ts`, which drops `SessionService` and appends a real `AuthLoginService` built from the same registry, session and config stubs.

### D6 — Controller dependencies

The new constructor is `(registry, config, adminRoleService, callbackService, logoutService, loginService)`.

- `registry` stays for `listProviders` and `getCurrentUserPicture`.
- `config` stays for the cookie names and options.
- `SessionService` goes.

These imports leave the controller: `openid-client`, `randomUUID`, `callback-url.util`, `public-base-url.util` and `AuthTransaction`. None of the remaining handlers uses them.

### D7 — Docs and specs

`docs/auth/auth-bff-encrypted-cookie.md` §6 changes in two places:

- the module tree gains `login/` and its service, and the `auth.controller.ts` comment becomes "HTTP writes only for login/callback/logout";
- the endpoint table moves to `/api/v1/...` paths, drops `POST /auth/refresh` and adds `GET /api/v1/auth/me/picture`, matching `docs/architecture.md` "Auth".

`docs/architecture.md` does not change. Its auth table is already correct, and it names no owner for the login logic.

Spec deltas:

- `auth-callback-service`: a new login requirement, plus the transaction paragraph, the unit-spec requirement and the per-concern table;
- `auth-provider-env-config`: the CORS origin requirement now names `AuthLoginService`.

## Risks / Trade-offs

- **The OpenAPI document drifts if a decorator, parameter DTO or handler name moves.** Mitigation: the handler stays `login` with the same decorators, parameter DTOs and name, and the diff leaves all three untouched, so the generated document cannot change. No CI workflow regenerates or compares the OpenAPI document (`openapi:check` only scans the generated client for `any`), and `npm run openapi` is not run from the worktree, because it writes into the main checkout.
- **The order of 404 versus 400 changes when provider lookup and URL validation move.** Mitigation: G1 stays first in `startLogin`. K6 pinned it through the refactor; after review the `auth-login.service.spec.ts` case `rejects an unknown provider with 404 before it checks the callbackUrl` pins it instead.
- **Envelope drift breaks logins that are in flight during a rolling deploy.** Mitigation: K3 pins the decrypted envelope, and S5's round trip runs both helpers through the real `SessionService`.
- **The counter fires on a failed login.** Mitigation: D3 keeps the counter after the cookie write. K4 and K5 plus the existing metrics case pin no-count on failure.
- **The positional constructor edit in `auth-metrics.spec.ts` hides a wiring bug.** Mitigation: the edit is wiring only, the metrics assertions stay untouched, and the integration specs build the controller through Nest DI.

## Migration Plan

There is no migration. Deploy is a normal release. Rollback is a revert of the branch. Transaction and session cookies are unchanged in both directions.

## Open Questions

None blocking. Resolved by default:

- **OQ1:** move `auth-transaction.ts` to a shared folder? No (D4).
- **OQ2:** count `login.started` in the service? No (D3).
