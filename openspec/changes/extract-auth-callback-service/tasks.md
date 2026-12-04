Slicing strategy: **risk-first refactor slices.** Each slice is one commit, green on its own, with no behaviour change:

- Slice 1 adds the characterization tests against unchanged code, so every later slice runs on a proven safety net.
- Slice 2 extracts the shared helpers.
- Slice 3 moves the callback, which carries the highest risk: the login path, PKCE, cookies.
- Slice 4 moves logout.
- Slice 5 updates docs and specs and closes out.

After slice 1, no slice edits an assertion, a test title, a mock return value or a request in `apps/chat-api/src/auth/auth.controller.spec.ts` or `apps/chat-api/src/auth/tests/auth-metrics.spec.ts`. The only exception is the provider wiring of design D7. If a slice would need any other edit there, stop: the refactor has changed behaviour.

**Standard checks.** This worktree is junctioned: never run `nx`, `npm install` or `npm run openapi` here, and never touch `c:\projects\ai-dial-chat`. CI runs the full `nx` suite. `<scratch>` is the session scratchpad, `C:/Users/PALINA~1/AppData/Local/Temp/claude/3435ff383a8556b9/a288437a-62a5-487b-b273-e64431bdd926/scratchpad`.

- **Tests.** From `C:\tmp\b14\apps\chat-api` (upper-case `C:`):
  `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run --config vitest.config.ts <files> --reporter=json --outputFile=<scratch>/b14-<slice>.json`.
  The guard pair is `src/auth/auth.controller.spec.ts src/auth/tests/auth-metrics.spec.ts`. Compare names with `node <scratch>/compare-names.cjs <before.json> <after.json>`, which must print `SAME` with no `NON-PASSED`.
- **Typecheck.** Use the git-ignored configs `apps/chat-api/out-tsc/tsconfig.typecheck.json` and `apps/chat-api/out-tsc/tsconfig.app-typecheck.json` (design D8, declaration-emitting).
  - Run `node C:/projects/ai-dial-chat/node_modules/typescript/bin/tsc -p <config>` from `C:\tmp\b14`.
  - Baseline: 5 errors (spec program) and 4 errors (app program), all outside `src/auth/`, listed in design D8.
  - Any error under `apps/chat-api/src/auth/` is a regression.
  - For each new file, first run the TS2322 probe once: a temporary `const probe: number = 'x';`. Confirm that tsc reports it, then remove it.
- **Lint.** `node C:/projects/ai-dial-chat/node_modules/eslint/bin/eslint.js <every file the slice touched>`.
- **Environmental failures.** When a check fails, run the same command on the base commit. If base fails the same way, the failure is environmental: record it in the commit body.
- **Commits.** Commit with explicit pathspecs: `git add <new files>` first, then `git commit -m "…" -- <paths>`. Each body ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push from the apply session without the user's request.

Baseline on `origin/development` (`ed0d8a12a`):

- `auth.controller.ts` has 766 lines: `processCallback` 264, the `logout` body 104.
- The guard pair passes 120/120 (94 + 26), report `<scratch>/b14-baseline.json`.

## 1. Slice 1 — characterization tests (tests only)

- [x] 1.1 Add the callback cases K1–K15 (design D6) to `describe('GET /api/v1/auth/callback/:providerId')` in `apps/chat-api/src/auth/auth.controller.spec.ts`. For K11/K12, build the access token with `jose`'s `UnsecuredJWT`. The spec's `vi.mock('jose')` keeps the actual module. For K3/K7/K15, assert through `app.get(ProviderRegistryService).getProvider` and `MOCK_CLIENT.callback` that the provider and the exchange are not reached. Every failure case also asserts that `set-cookie` and `location` are absent.
- [x] 1.2 Add the logout cases G1–G7 (design D6) to `describe('POST /api/v1/auth/logout')`. G2 pins today's 500 for a malformed `Referer` (design OQ3). Its title says it characterizes current behaviour.
- [x] 1.3 If a case does not match the expected value in design D6 on the base code, change the test to the observed behaviour. Do not change production code. Add the discrepancy to design Open Questions and report it.
- [x] 1.4 Verification:
  - Run the guard pair. Expect 94 + 22 = 116 and 26, all passing. Save the report as `<scratch>/b14-s1.json`. This is the reference for every later slice.
  - Lint the spec.
  - `git diff --stat` shows only `apps/chat-api/src/auth/auth.controller.spec.ts`.
- [x] 1.5 Commit: `test(chat-api): characterize the auth callback and logout side effects`.

## 2. Slice 2 — shared helpers

- [x] 2.1 Add `readPublicBaseUrls(config: ConfigService<EnvironmentVariables, true>): string[]` to `apps/chat-api/src/auth/utils/public-base-url.util.ts`, with the body of the controller's private `getPublicBaseUrls` (design D4). Add unit cases to `apps/chat-api/src/auth/utils/public-base-url.util.spec.ts`: the primary only, and the primary followed by the additional URLs.
- [x] 2.2 Dropped: OQ1 resolved to the service class names (design D5), so no shared log-context file or constant is added.
- [x] 2.3 In `apps/chat-api/src/auth/auth.controller.ts`, replace the private `getPublicBaseUrls` with `readPublicBaseUrls(this.config)` at every call site (`login`, `processCallback`, `isOriginAllowed`, `logout`) and delete the method. Nothing else changes.
- [x] 2.4 Verification:
  - Run the guard pair plus `src/auth/utils/public-base-url.util.spec.ts`. `compare-names` against `b14-s1.json` must print `SAME`.
  - Typecheck both programs (this slice adds no production file, so there is no probe).
  - Lint the touched files.
- [x] 2.5 Commit: `chore(chat-api): share the public base URL reader across the auth flows`.

## 3. Slice 3 — `AuthCallbackService`

- [x] 3.1 Create `apps/chat-api/src/auth/callback/auth-transaction.ts` exporting `interface AuthTransaction { state; nonce; codeVerifier; providerId; callbackUrl; redirectUri? }`, with the field types of today's `txData`.
- [x] 3.2 Create `apps/chat-api/src/auth/callback/auth-callback.service.ts` (design D1, D2):
  - It is `@Injectable()` and injects `ProviderRegistryService`, `SessionService`, `ConfigService<EnvironmentVariables, true>` and `BucketService`.
  - It uses `new Logger(AuthCallbackService.name)` and exports `AuthCallbackInput`, `AuthCallbackResult` and `ALLOWED_SESSION_CLAIM_KEYS`.
  - `completeCallback(input): Promise<AuthCallbackResult>` runs the private stages `assertCallbackParams`, `readTransaction`, `assertIssuer`, `resolveRedirects`, `exchangeCode`, `buildSessionClaims`, `resolveBucket` and `buildSessionPayload`, in the C1–C13 order of design Context.
  - Bodies, comments, log calls and exception messages move verbatim. Only the receivers change, `req.cookies` becomes `input.cookies`, and `client.callbackParams(req)` becomes `client.callbackParams(input.request)`.
  - Every exported symbol has an explicit type, and relative imports are extensionless.
  - As built: `exchangeCode` also takes `exchangeStartedAt` just before the exchange and reads `tokenSet.claims()` and `now` just after it (the same points as before), returning them together so `completeCallback` stays at 37 lines of body; `buildSessionPayload` builds the payload and `completeCallback` encrypts it.
- [x] 3.3 In `apps/chat-api/src/auth/auth.controller.ts`, inject `AuthCallbackService` and drop `BucketService`. Reduce `processCallback` to the D2 body: call the service, then `setCookieValue(…, cookies)`, `res.cookie(tx, '', maxAge 0)` and `res.redirect`, in that order. Keep `callback()` and its metrics unchanged. Remove the imports that become unused.
- [x] 3.4 Register `AuthCallbackService` in the `providers` of `apps/chat-api/src/auth/auth.module.ts` (not in `exports`).
- [x] 3.5 Make the fixture wiring edits allowed by design D7, and nothing else:
  - add `AuthCallbackService` to `buildApp()`'s `providers` in `auth.controller.spec.ts`;
  - in `auth-metrics.spec.ts` `buildController`, construct `new AuthCallbackService(registry, session, configStub, bucketStub)` and pass it.
- [x] 3.6 Add the unit tests in `apps/chat-api/src/auth/callback/tests/auth-callback.service.spec.ts` (stubbed dependencies, behaviour-named):
  - a missing transaction cookie never calls `getProvider`;
  - the issuer is checked after the provider lookup and before the exchange;
  - the exchange receives the transaction's `state`/`nonce`/`code_verifier` and `callbackParams(input.request)`;
  - the result object (`redirectUrl`, a decryptable `sessionToken`, `sessionCookieMaxAge` equal to `getSessionCookieMaxAge` of the payload);
  - `ALLOWED_SESSION_CLAIM_KEYS` holds exactly the 13 keys;
  - a failed exchange logs `error('Token exchange failed', err)` under the context `AuthCallbackService` (spy on `Logger.prototype.error`, assert that `this.context` is `AuthCallbackService`);
  - a bucket failure logs the same `warn` text and yields `bucket: ''`;
- [x] 3.7 Add a wiring test, `apps/chat-api/src/auth/tests/auth.module.spec.ts` (new): `Reflect.getMetadata('providers', AuthModule)` contains `AuthCallbackService`. Slice 4 extends it.
- [x] 3.8 Verification:
  - Run the guard pair, `src/auth/callback/tests/auth-callback.service.spec.ts` and `src/auth/tests/auth.module.spec.ts`. `compare-names` on the guard pair against `b14-s1.json` must print `SAME`.
  - `git diff <slice-2 commit> -- apps/chat-api/src/auth/auth.controller.spec.ts apps/chat-api/src/auth/tests/auth-metrics.spec.ts` shows only the D7 wiring lines.
  - Typecheck both programs, with the probe on each new file. Lint the touched files.
  - `processCallback` is at most 25 lines of body, and `completeCallback` at most 40.
- [x] 3.9 Commit: `chore(chat-api): move the OIDC callback flow into AuthCallbackService`.

## 4. Slice 4 — `AuthLogoutService`

- [x] 4.1 Create `apps/chat-api/src/auth/logout/auth-logout.service.ts` (design D1, D3):
  - It is `@Injectable()` and injects `ProviderRegistryService`, `SessionService` and `ConfigService`. It uses `new Logger(AuthLogoutService.name)`.
  - It exports `isAllowedLogoutOrigin(origin: string, publicBaseUrls: string[], corsOrigin: string | undefined): boolean`, with the body of the former `isOriginAllowed`.
  - Its methods are `recordHeaderNoop(): void`, `resolveTrustedOrigin(headers: IncomingHttpHeaders): string` (throws `ForbiddenException('Origin check failed')` after recording `origin_rejected`) and `endSession(sessionToken: string | undefined, origin: string): Promise<string>`. `endSession` keeps the `try`/`finally` that records `cookie_cleared` with the revocation outcome and returns `endSessionUrl ?? '/'`.
  - Comments and log text move verbatim.
- [x] 4.2 In `apps/chat-api/src/auth/auth.controller.ts`, inject `AuthLogoutService` and reduce `logout` to the D3 body: header no-op, origin, read, then clear the cookie, then `endSession`, then redirect. Delete `isOriginAllowed`. Keep the decorators unchanged and remove the imports that become unused.
- [x] 4.3 Register `AuthLogoutService` in `apps/chat-api/src/auth/auth.module.ts` `providers`.
- [x] 4.4 Make the D7 wiring edits: add `AuthLogoutService` to `buildApp()`'s providers, and to `buildController` in `auth-metrics.spec.ts` as `new AuthLogoutService(registry, session, configStub)`.
- [x] 4.5 Add the unit tests in `apps/chat-api/src/auth/logout/tests/auth-logout.service.spec.ts`:
  - `isAllowedLogoutOrigin` accepts public base URL origins and `CORS_ORIGIN` entries, skips `*` and unparseable entries, and rejects others;
  - `resolveTrustedOrigin` prefers `Origin` over `Referer` and throws 403 with `origin_rejected` recorded;
  - `endSession` without a token returns `/` and records `cookie_cleared`/`not_attempted`;
  - an undecryptable token returns `/`;
  - revocation runs only with `revocation_endpoint` and `rt`, and a failure records `failed` and logs `warn('Token revocation failed (non-fatal)', err)` under `AuthLogoutService`;
  - `id_token_hint` is present only when the session has `it`;
  - when `getProvider` throws, `endSession` rejects and `cookie_cleared` is still recorded once.

  Extend `src/auth/tests/auth.module.spec.ts` with `AuthLogoutService`.
- [x] 4.6 Verification:
  - Run the guard pair, both service specs and the module spec. `compare-names` on the guard pair against `b14-s1.json` must print `SAME`.
  - The guard-file diff since slice 3 shows only the D7 wiring lines.
  - Typecheck both programs, with the probe on the new file. Lint the touched files.
  - `wc -l apps/chat-api/src/auth/auth.controller.ts` is at most about 450, and the `logout` body is at most 25 lines.
  - `grep -n "BucketService\|isOriginAllowed\|getPublicBaseUrls\|decodeJwt\|ALLOWED_CLAIM_KEYS" apps/chat-api/src/auth/auth.controller.ts` finds nothing.
- [x] 4.7 Commit: `chore(chat-api): move the logout flow into AuthLogoutService`.

## 5. Slice 5 — docs, specs, close-out

- [x] 5.1 In `docs/auth/auth-bff-encrypted-cookie.md` §6 "NestJS Module Layout (Shipped)", add to the tree `callback/` (`auth-callback.service.ts`: OIDC callback, code exchange, session build; `auth-transaction.ts`), `logout/` (`auth-logout.service.ts`: CSRF origin check, revocation, RP-initiated logout). Change the `auth.controller.ts` comment to "/api/v1/auth/\* endpoints; HTTP writes only for callback/logout".
- [x] 5.2 In `docs/auth/testing-current-auth-implementation.md`, where `auth.controller.spec.ts` is named as the integration tests, add one clause naming `callback/tests/auth-callback.service.spec.ts` and `logout/tests/auth-logout.service.spec.ts` as the unit specs. `docs/architecture.md` does not change (design D9). Leave the `/api/v1`-literal sentences to OQ5 unless the user decided otherwise.
- [x] 5.3 Run `npm run validate:docs` and `npm run validate:specs` from `C:\tmp\b14`. Both are read-only Node scripts with no `nx`. If either one writes outside the worktree or needs `nx`, leave it to CI and say so in the PR.
- [x] 5.4 Run `npx openspec validate extract-auth-callback-service --strict`.
- [x] 5.5 Commit: `docs(chat-api): document the auth callback and logout services`.
- [ ] 5.6 Run the five-axis review (`code-review-and-quality` skill) on the branch diff. Give the review the side-effect inventory S1–S19 from design.md and have it confirm each item. The apply session ran a focused pre-check only: every line removed from `auth.controller.ts` reappears verbatim in the services except the planned receiver/parameter renames, and no decorator or handler signature changed. The full review is still open.
- [ ] 5.7 Leave `npm run verify:full`, `nx build chat-api`, `nx lint chat-api` and `npm run openapi:check` (`libs/chat-api-client/openapi.json` byte-identical, no decorator diff) to CI. Confirm that each one is green before merging, and state in the PR that OpenAPI identity is proven by CI only.
- [ ] 5.8 Record in the PR description: the before and after line counts (controller, `processCallback`, `logout`, both services), the test counts (120 → 142 guard plus the new unit specs), and the open questions OQ1–OQ6, with OQ2–OQ4 flagged as security follow-ups.
