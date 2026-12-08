## Why

`AuthController.login` (`apps/chat-api/src/auth/auth.controller.ts:129`) is the last flow that still runs its domain logic inside the controller. Its 78-line body picks the provider, generates PKCE, state and nonce, validates `callbackUrl`, chooses the redirect base and builds the authorization URL. It also seals the login transaction into a short-lived session envelope by hand (`auth.controller.ts:175-196`). The callback opens the same envelope in a different file, `AuthCallbackService.readTransaction` (`apps/chat-api/src/auth/callback/auth-callback.service.ts:194`). So the cookie's writer and its reader are split, and the 600-second lifetime is written three times as a bare number. PR #10180 (refactoring item B14) moved the callback and logout flows out of the controller and left `login` for later. This change finishes that work.

The auth endpoint table in `docs/auth/auth-bff-encrypted-cookie.md` §6 is also out of date. It lists the routes without the `/api/v1` prefix and documents a `POST /auth/refresh` endpoint that does not exist (`docs/architecture.md` "Auth" says so).

## What Changes

- Add `AuthLoginService` (`apps/chat-api/src/auth/login/auth-login.service.ts`), modelled on `AuthLogoutService` (`apps/chat-api/src/auth/logout/auth-logout.service.ts:36`). `startLogin({ providerId, callbackUrl })` does all the work before the redirect and returns `{ authorizationUrl, transactionToken, transactionCookieMaxAge }`. It never receives or writes the Express `Response`.
- Put the transaction envelope next to its type in `apps/chat-api/src/auth/callback/auth-transaction.ts`:
  - `AUTH_TRANSACTION_TTL_SECONDS`;
  - `sealAuthTransaction`, which login calls;
  - `openAuthTransaction`, which the callback calls and which throws the same `400 Transaction expired` and `400 Invalid transaction cookie` as today.
- `AuthController.login` becomes thin. It calls the service, writes the transaction cookie, counts `dial.chat.auth.login.started` and redirects, in that order as today. The controller no longer injects `SessionService`.
- Before any production code moves, add characterization tests for login side effects that no test pins today (design D5).
- Fix the endpoint table in `docs/auth/auth-bff-encrypted-cookie.md` §6: add the `/api/v1` prefix, drop `POST /auth/refresh`, add `GET /api/v1/auth/me/picture`, and add `login/` to the module tree.
- The following do not change:
  - the HTTP or OpenAPI contract, cookie name and options, `Max-Age`, redirect, and error status and message;
  - the transaction payload, so a cookie issued before the deploy still completes after it;
  - metrics and log lines. The login flow logs nothing today.

Non-goals:

- moving `getCurrentUser` or `getCurrentUserPicture`;
- moving `auth-transaction.ts` out of `callback/`;
- changing the transaction format or its lifetime;
- the `API_PREFIX` / `AUTH_CALLBACK_PATH` mismatch, which `apps/chat-api/README.md` already documents as a known limitation;
- re-rendering the auth sequence diagrams (`docs/auth/auth-diagrams/*.mmd`), which use short paths on purpose.

Alternatives considered (details in design D1–D3):

1. **Baseline: keep `login` in the controller and only extract the envelope helpers.** The controller would stay the only place where PKCE and redirect-base logic can be tested, and only through supertest. Rejected.
2. **Fold login into `AuthCallbackService`.** Both flows share the transaction, but the callback service is already 397 lines and has different dependencies (`BucketService`) and tests. Rejected in favour of a sibling service, the same choice as callback versus logout in B14.
3. **Count `login.started` inside the service.** The `bff-auth-session-metrics` spec says it counts redirects actually issued. The controller issues the redirect, so the counter stays there, just like `callback.duration`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `auth-callback-service`. The changes are internal; observable behaviour stays the same.
  - New requirement: the OIDC login start lives in `AuthLoginService`.
  - The transaction-cookie paragraph of "The OIDC callback logic lives in AuthCallbackService" now names `sealAuthTransaction`/`openAuthTransaction` as the only writer and reader.
  - "Each service has a unit spec" adds the login service and the envelope helpers.
  - "Auth controller integration specs are organized per concern" adds the login characterization block.
- `auth-provider-env-config`. "CORS origin defaults to the auth callback base URL" names "the login `callbackUrl` validation in `AuthController`". That check moves to `AuthLoginService`.

## Impact

- **Code:** `apps/chat-api/src/auth/auth.controller.ts`, `apps/chat-api/src/auth/auth.module.ts` (one provider), `apps/chat-api/src/auth/callback/auth-transaction.ts`, `apps/chat-api/src/auth/callback/auth-callback.service.ts` (`readTransaction` delegates to `openAuthTransaction`). New: `apps/chat-api/src/auth/login/`.
- **Tests:** the guard is the integration specs in `apps/chat-api/src/auth/tests/` plus `callback/tests/` and `logout/tests/`.
  - Slice 1 only adds characterization cases.
  - After that, the only edits are fixture wiring: the new provider in `auth-controller.fixtures.ts`, and the controller constructor in `auth-metrics.spec.ts`, which loses `SessionService` and gains `AuthLoginService`.
  - New unit specs go under `login/tests/` and `callback/tests/`.
- **API / OpenAPI / generated client:** none. `libs/chat-api-client/openapi.json` must stay byte-identical: the handler name `login`, its decorators and its DTOs do not change.
- **Docs:**
  - `docs/auth/auth-bff-encrypted-cookie.md` §6: the module tree and the endpoint table.
  - `docs/architecture.md` does not name the controller as the login owner, and its table is already correct, so it does not change.
- **Libs, frontend, i18n, RTL, feature flags:** none. No user-visible strings.
- **Rollback:** revert the branch. No data, cookie or contract migration is involved. Transactions sealed before and after the change are byte-compatible.

## Acceptance criteria

- `auth.controller.ts` drops from 386 lines (measured result: 340; the first estimate of about 320 under-counted the remaining imports), and `login` has at most 20 lines of body (measured: 17).
- `AuthController` no longer imports `openid-client`, `crypto`'s `randomUUID`, `callback-url.util` or `AuthTransaction`.
- Test names in the guard specs are identical before and after slices 2–4, counts included, and all of them pass. After slice 1 no assertion or title changes, except the constructor wiring named above.
- `AuthLoginService` and both envelope helpers have direct unit specs.
- `openspec validate extract-auth-login-service --strict`, `npm run validate:specs` and `npm run validate:docs` pass. The login handler keeps its decorators, parameter DTOs and name, so the OpenAPI document does not change.
