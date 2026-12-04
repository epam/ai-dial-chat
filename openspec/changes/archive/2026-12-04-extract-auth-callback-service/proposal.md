## Why

`apps/chat-api/src/auth/auth.controller.ts` is 766 lines and is not a thin controller as `.claude/rules/nestjs-best-practices.md` ("Controllers are thin") requires. The private `processCallback` is 264 lines (`auth.controller.ts` lines 301–564). It validates the transaction cookie, checks the issuer, exchanges the code, builds the session claims and reads UserInfo and the bucket. It then encrypts the session and writes the cookies and the redirect. `logout` is 104 lines of method body. It runs the CSRF origin check, clears the session cookie, revokes the refresh token, builds the RP-initiated logout URL and records metrics. All of this is login-critical, security-sensitive logic that today can only be tested through supertest against the whole controller. This is refactoring-plan item B14.

## What Changes

- Add `AuthCallbackService` (`apps/chat-api/src/auth/callback/auth-callback.service.ts`). It owns the whole callback flow except the HTTP writes. It returns a result object (`redirectUrl`, `sessionToken`, `sessionCookieMaxAge`), and the controller turns that object into the same `Set-Cookie` headers and `302` in the same order as today.
- Add `AuthLogoutService` (`apps/chat-api/src/auth/logout/auth-logout.service.ts`). It owns the header-auth no-op metric, the Origin/Referer CSRF check and the end-session flow (decrypt, best-effort revocation, end-session URL, the `dial.chat.auth.logout` counter). The controller keeps the two HTTP writes and their order: it clears the session cookie before any provider lookup, and it issues the redirect.
- Move the controller's private `getPublicBaseUrls` to an exported helper in `apps/chat-api/src/auth/utils/public-base-url.util.ts`, because login, callback and logout all read it. Move the private `isOriginAllowed` to an exported pure helper next to the logout service.
- `AuthController` keeps every route, decorator, DTO, status code and the callback duration histogram. `callback`, `processCallback` and `logout` become thin.
- Before any production code moves, add characterization tests for the branches of the callback and logout that no test covers today (design D6).
- No change to the HTTP or OpenAPI contract, cookies, redirects, error bodies or metrics. Log levels, message text and arguments stay unchanged; the moved lines log under the service class names instead of `AuthController` (design D5, OQ1 resolved).

Non-goals: moving `login`, `getCurrentUser` or `getCurrentUserPicture`; fixing any of the pre-existing security observations listed in design Open Questions; changing the session payload format, cookie names or options.

Alternatives considered (details in design D1–D3):

1. Conservative baseline: split `processCallback` into private stages inside the controller. This would shorten the method, but the controller would stay above 700 lines and would still not be thin. Rejected.
2. One `AuthFlowService` for callback and logout. The two flows share only `SessionService`, `ProviderRegistryService` and config, and different metrics and tests cover them. Rejected in favour of two services.
3. Services that receive the Express `res` and write it themselves. This would be the smallest diff, but it would keep HTTP concerns in the domain layer. Every write happens at the end of the callback, so a result object keeps the behaviour exactly. Logout needs one extra call boundary to keep the clear-before-lookup order (D3). Rejected.

## Capabilities

### New Capabilities

- `auth-callback-service`: the auth domain splits the OIDC callback and logout logic out of `AuthController` into `AuthCallbackService` and `AuthLogoutService`, and keeps every side effect the same: cookies, redirects, error mapping, metrics and log lines.

### Modified Capabilities

- `job-title-header-forwarding`: the requirement names `AuthController.callback()` as the place that applies the claim allowlist. After the move, `AuthCallbackService` owns it. The behaviour does not change.
- `config-registry-and-env-provider`: the "Session roles are read through the provider's rolesClaim" requirement says the OIDC callback (`AuthController.callback`) stores the roles value and that `AuthController` imports `claims.util.ts`. After the move, `AuthCallbackService` does both.
- `auth-provider-env-config`: the "CORS origin defaults to the auth callback base URL" requirement names "`AuthController`'s origin checks". The logout origin check moves to `AuthLogoutService`, and the login callback-URL check stays in `AuthController`.

## Impact

- Code: `apps/chat-api/src/auth/auth.controller.ts`, `apps/chat-api/src/auth/auth.module.ts` (two providers), `apps/chat-api/src/auth/utils/public-base-url.util.ts`. New: `apps/chat-api/src/auth/callback/`, `apps/chat-api/src/auth/logout/`.
- Tests: `apps/chat-api/src/auth/auth.controller.spec.ts` and `apps/chat-api/src/auth/tests/auth-metrics.spec.ts` are the frozen guard. Slice 1 only adds characterization cases. After that, the only edits are the fixture wiring of the two new providers. New service unit specs go under `callback/tests/` and `logout/tests/`.
- API / OpenAPI / generated client: none. `libs/chat-api-client/openapi.json` must stay byte-identical. CI checks this.
- Docs: the module-layout tree in `docs/auth/auth-bff-encrypted-cookie.md` §6. `docs/architecture.md` does not name the controller as the owner of this logic and does not change (design D9).
- Libs, frontend, i18n, RTL, feature flags: none. No user-visible strings.
- Rollback: one revert of the branch. There is no data, cookie or contract migration, so sessions issued before and after the change stay interchangeable.

## Acceptance criteria

- `auth.controller.ts` is at most about 450 lines. `processCallback` and `logout` each have at most 25 lines of body.
- The test names and counts of the guard specs (94 + 26 today, plus the slice-1 characterization cases) are identical before and after slices 2–4, and all pass. No assertion or test title changes after slice 1.
- Each new service has its own unit spec. The pure helpers have direct tests.
- `openspec validate extract-auth-callback-service --strict` and `npm run validate:specs` pass. CI's OpenAPI check shows no diff.
