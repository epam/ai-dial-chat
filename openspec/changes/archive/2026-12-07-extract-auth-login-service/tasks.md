Slicing strategy: **risk-first refactor slices.** Each slice is one commit, green on its own, and changes no behaviour.

- Slice 1 adds the characterization tests against the unchanged code.
- Slice 2 moves the transaction envelope, the part with the highest compatibility risk because in-flight logins depend on it, to its two helpers.
- Slice 3 moves the login flow into `AuthLoginService`.
- Slice 4 updates the docs and closes out.

**The guard set** is these spec files under `apps/chat-api/src/auth/`:

- `tests/auth.controller.login.spec.ts`
- `tests/auth.controller.callback.spec.ts`
- `tests/auth.controller.logout.spec.ts`
- `tests/auth.controller.session.spec.ts`
- `tests/auth.controller.userinfo.spec.ts`
- `tests/auth-metrics.spec.ts`
- `callback/tests/auth-callback.service.spec.ts`
- `logout/tests/auth-logout.service.spec.ts`

After slice 1, no slice edits an assertion, a test title, a mock return value or a request in the guard set. The only exceptions are the wiring edits of design D5. If a slice would need any other edit there, stop: the refactor has changed behaviour.

**Standard checks.** The change was built in a git worktree whose `node_modules` is a junction to the main checkout.

- `nx`, `npm install` and `npm run openapi` are not run in that worktree: `nx` resolves to the main checkout there, and `npm run openapi` writes into it. CI runs the `nx` unit, lint and typecheck targets.
- `<scratch>` is a scratch directory outside the repository.

How to run each check:

- **Tests.** From `apps/chat-api`, run `vitest run --config vitest.config.ts <files> --reporter=json --outputFile=<scratch>/login-<slice>.json`.
  - Compare names with `node <scratch>/compare-names.cjs <before.json> <after.json>`. It must print `SAME` with no `NON-PASSED`.
- **Typecheck.** Use the git-ignored configs `apps/chat-api/out-tsc/tsconfig.typecheck.json` (spec program) and `apps/chat-api/out-tsc/tsconfig.app-typecheck.json` (app program).
  - Set their `outDir` to `<scratch>/dts-authlogin`, and add `"noEmitOnError": false` so declaration errors (TS2883/TS4023) are reported.
  - Run `tsc -p <config>` from the repository root.
  - Baseline: 5 errors (spec program) and 4 errors (app program), all outside `src/auth/`. Any error under `apps/chat-api/src/auth/` is a regression.
  - For each new file, first prove the config once: add a temporary declaration-only probe (an exported function returning an unexported class instance, TS4094-style) and a temporary `const probe: number = 'x';`. Confirm that tsc reports both, then remove them.
- **Lint.** `eslint <every file the slice touched>`.
- **Environmental failures.** When a check fails, run the same command on the base commit. If the base fails the same way, the failure is environmental: record it in the commit body.
- **Commits.** Commit with explicit pathspecs: `git add <new files>` first, then `git commit -m "…" -- <paths>`. Each body ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push from the apply session without the user's request.

Baseline on `origin/development` (`105cbc315`): `auth.controller.ts` has 386 lines, and the `login` body has 78.

## 1. Slice 1 — characterization tests (tests only)

- [x] 1.1 Record the baseline (done: 176/176 passing — metrics 27, callback 35, login 12, logout 17, session 17, userinfo 37, callback service 15, logout service 16; typecheck 5 spec / 4 app errors, all outside `src/auth/`):
  - Run the guard set and save it as `<scratch>/login-baseline.json`.
  - Record the pass counts here.
  - Record both typecheck baselines as `<scratch>/login-tsc-spec.txt` and `<scratch>/login-tsc-app.txt`.
- [x] 1.2 Add `describe('characterization: login side effects')` inside `describe('GET /api/v1/auth/login/:providerId')` in `apps/chat-api/src/auth/tests/auth.controller.login.spec.ts`, with cases K1–K7 (design inventory S2–S9):
  - **K1:** the transaction cookie is the only `Set-Cookie` and carries `Max-Age=600`.
  - **K2:** `MOCK_CLIENT.authorizationUrl` receives exactly `redirect_uri`, `scope`, `state`, `nonce`, `code_challenge` and `code_challenge_method: 'S256'`, with no `audience` key, and `Location` equals its return value.
  - **K3:** the decrypted transaction envelope (through `app.get(SessionService).decrypt`) has `v: 2`, empty `sub`/`rt`/`bucket`, `claims` `{}`, and `at_exp` and `session_exp` equal to `iat + 600`. Its `at` parses to the `AuthTransaction` fields.
  - **K4:** an unknown provider answers 404 with no `set-cookie` and no `location`.
  - **K5:** an unsafe `callbackUrl` answers 400 with no `set-cookie` and no `location`.
  - **K6:** an unknown provider with an unsafe `callbackUrl` answers 404.
  - **K7:** without `callbackUrl`, the transaction records `/` on the first allowed origin.
  - **K8** (added during apply, in `describe('login')` of `apps/chat-api/src/auth/tests/auth-metrics.spec.ts`): a login whose `callbackUrl` is rejected seals nothing, does not redirect and records no `login.started` point. No existing case pinned the no-count for a 400, which the `auth-callback-service` scenario "A rejected login writes nothing" requires.
- [x] 1.3 (No discrepancy: K1–K8 pass on the base code.) If a case does not match design S2–S9 on the base code, change the test to the observed behaviour. Do not change production code. Add the discrepancy to design Open Questions and report it.
- [x] 1.4 Verification (done: 184/184, only additions against the baseline; lint clean):
  - Run the guard set. Expect the baseline count of `auth.controller.login.spec.ts` + 7 and of `auth-metrics.spec.ts` + 1, with everything else unchanged and all passing. Save the report as `<scratch>/login-s1.json`, the reference for every later slice.
  - Lint the spec.
  - `git diff --stat` shows only the login spec and the metrics spec.
- [x] 1.5 Commit: `test(chat-api): characterize the auth login side effects`.

## 2. Slice 2 — transaction envelope helpers

- [x] 2.1 In `apps/chat-api/src/auth/callback/auth-transaction.ts`, add `AUTH_TRANSACTION_TTL_SECONDS = 600` and the two helpers (design D4):
  - `sealAuthTransaction(session: Pick<SessionService, 'encrypt'>, transaction: AuthTransaction): Promise<string>`, with the envelope of design G6 and one `now`;
  - `openAuthTransaction(session: Pick<SessionService, 'decrypt'>, token: string): Promise<AuthTransaction>`, with the decrypt, expiry and parse block moved verbatim from `AuthCallbackService.readTransaction`, including its two `BadRequestException` messages.

  Both helpers are arrow-function exports with JSDoc.
- [x] 2.2 In `apps/chat-api/src/auth/callback/auth-callback.service.ts`, make `readTransaction` keep the missing-cookie, `state` and provider checks, and call `openAuthTransaction` in between. In `apps/chat-api/src/auth/auth.controller.ts`, make `login` call `sealAuthTransaction(this.session, txPayload)` and use `AUTH_TRANSACTION_TTL_SECONDS * 1000` for the cookie `maxAge`. Nothing else changes.
- [x] 2.3 Add `apps/chat-api/src/auth/callback/tests/auth-transaction.spec.ts`, using a real `SessionService` built as in `auth-controller.fixtures.ts`, with these cases:
  - a seal/open round trip;
  - the envelope shape and TTL;
  - a past `at_exp` gives `Transaction expired`;
  - a non-integer `at_exp` gives `Transaction expired`;
  - a token that does not decrypt gives `Invalid transaction cookie`;
  - an `at` that is not JSON gives `Invalid transaction cookie`.
- [x] 2.4 Verification (done: guard 184/184 SAME against `login-s1.json`; `auth-transaction.spec.ts` 6/6; typecheck 5 spec / 4 app, unchanged; TS4094 and TS2322 probes reported on `auth-transaction.ts` and removed; lint clean):
  - Run the guard set plus the new spec. `compare-names` against `login-s1.json` must print `SAME`.
  - Typecheck both programs: no new error, and the probes from the standard checks are proven once on `auth-transaction.ts`.
  - Lint the touched files.
- [x] 2.5 Commit: `chore(chat-api): seal and open the auth transaction cookie in one place`.

## 3. Slice 3 — `AuthLoginService`

- [x] 3.1 Add `apps/chat-api/src/auth/login/auth-login.types.ts` with `AuthLoginRequest { providerId; callbackUrl? }` and `AuthLoginResult { authorizationUrl; transactionToken; transactionCookieMaxAge }`, all with JSDoc.
- [x] 3.2 Add `apps/chat-api/src/auth/login/auth-login.service.ts`:
  - `@Injectable() AuthLoginService` with `ProviderRegistryService`, `SessionService` and `ConfigService<EnvironmentVariables, true>`.
  - `startLogin(request)` runs G1–G6 in today's order (design D1) and returns the result, with `transactionCookieMaxAge = AUTH_TRANSACTION_TTL_SECONDS * 1000`.
  - No `Logger` and no `Response`.
- [x] 3.3 Register `AuthLoginService` in the providers of `apps/chat-api/src/auth/auth.module.ts`, but not in its exports. Rewrite `AuthController.login` as `startLogin`, then `res.cookie`, then `authLoginStarted.add`, then `res.redirect` (design D2, D3). Keep its decorators, parameters and comments about the counter. Change the constructor to `(registry, config, adminRoleService, callbackService, logoutService, loginService)` and drop the imports listed in design D6.
- [x] 3.4 Wiring only (design D5):
  - Add `AuthLoginService` to the providers in `apps/chat-api/src/auth/tests/auth-controller.fixtures.ts`.
  - In `apps/chat-api/src/auth/tests/auth-metrics.spec.ts`, change `buildController` to the new constructor, passing a real `AuthLoginService` built from the same registry, session and config stubs.
- [x] 3.5 Add `apps/chat-api/src/auth/login/tests/auth-login.service.spec.ts` (unit, no Nest app; registry and config stubs; a real `SessionService`), with these cases:
  - the authorization parameters with and without `audience`;
  - PKCE: the challenge is the S256 of the sealed verifier;
  - the redirect URI on the matching additional base URL, and on `AUTH_CALLBACK_BASE_URL` for a `CORS_ORIGIN` callback;
  - the default `callbackUrl`;
  - an unknown provider rejects with `NotFoundException` before the `callbackUrl` is validated;
  - an unsafe `callbackUrl` rejects with `BadRequestException('Invalid callbackUrl')` and seals nothing;
  - the returned token opens with `openAuthTransaction` to the recorded transaction.
- [x] 3.6 Verification (done: guard 184/184 SAME against `login-s1.json`; `auth-transaction.spec.ts` 6/6 and `auth-login.service.spec.ts` 8/8; typecheck 5 spec / 4 app, unchanged; TS4094 and TS2322 probes reported on `auth-login.service.ts` and removed; lint clean; `auth.controller.ts` 386 → 340 lines, `login` body 17 lines, the import grep finds nothing. The 340 misses the ~320 estimate: the estimate under-counted the remaining import block and the multi-line `res.cookie` call. Recorded rather than bent):
  - Run the guard set plus `src/auth/callback/tests/auth-transaction.spec.ts` and the new spec. `compare-names` against `login-s1.json` must print `SAME`.
  - Typecheck both programs: no new error, with the probes proven once on `auth-login.service.ts`.
  - Lint the touched files.
  - Confirm `auth.controller.ts` has at most about 320 lines, `login` has at most 20 lines of body, and `rg "openid-client|randomUUID|callback-url.util|AuthTransaction" apps/chat-api/src/auth/auth.controller.ts` finds nothing.
- [x] 3.7 Commit: `chore(chat-api): extract the auth login flow from AuthController`.

## 4. Slice 4 — docs and close-out

- [x] 4.1 In `docs/auth/auth-bff-encrypted-cookie.md` §6 (design D7):
  - add `login/` with `auth-login.service.ts` and `auth-login.types.ts` to the module tree, and the envelope helpers to the `auth-transaction.ts` comment;
  - make the `auth.controller.ts` comment say "HTTP writes only for login/callback/logout";
  - in the "Public endpoints" table, use `/api/v1/...` paths, remove `POST /auth/refresh` and add `GET /api/v1/auth/me/picture`.
  - (Added during apply.) The table was titled "Public endpoints" but listed `/auth/me`, and the sentence under it said every `/auth/*` route skips the session guard. The table is now "Auth endpoints" with an Access column, and the sentence says that every route not marked `@Public()` needs a session and that there is no refresh endpoint.
- [x] 4.2 (done: all three pass) Run `npm run validate:docs`, `npm run validate:specs` and `openspec validate extract-auth-login-service --strict` from the repository root. None of them runs `nx`.
- [x] 4.3 Final verification (done: `src/auth` 107 files, 459/459 passing with no flaky failure; typecheck unchanged since slice 3, 5 spec / 4 app; lint clean on every `.ts` file in the branch diff; the diff lists only the files named here):
  - Run the whole `apps/chat-api/src/auth/` folder once (`src/auth`) and record the counts here. Failures are allowed only for the known flaky `refresh.service.spec` timing case, confirmed on base.
  - Typecheck both programs and lint every file touched by the branch.
  - Confirm `git diff origin/development --stat` lists only the files named in this task list.
- [x] 4.4 Commit: `docs(auth): list the versioned auth endpoints and the login service`.

## 5. Follow-ups (out of scope, recorded only)

- [x] 5.1 Record in the local `refactoring-backend.md` B14 entry that `login` is extracted and that `getCurrentUserPicture` still holds provider/UserInfo logic. That is a candidate for `AuthProfileService` if the controller grows again.

## 6. Review follow-up (PR #10212)

- [x] 6.1 Once `AuthLoginService` had unit specs, keep one controller-level case per side effect. Remove the existing `returns 400 for unsafe callbackUrl query` and `returns 404 for unknown provider` (K5 and K4 cover them with their cookie and redirect checks), and K6 and K7 (`auth-login.service.spec.ts` pins the 404-before-400 order and the default `callbackUrl`). Drop the `encrypt` and `redirect` assertions from K8, which are not metrics concerns, and the `AUTH_TRANSACTION_TTL_SECONDS` literal check in `auth-transaction.spec.ts`.
- [x] 6.2 K3 compares the envelope and transaction key sets instead of their order, and the `auth-callback-service` requirement states the real compatibility surface: `openAuthTransaction` reads only `at` and `at_exp`.
