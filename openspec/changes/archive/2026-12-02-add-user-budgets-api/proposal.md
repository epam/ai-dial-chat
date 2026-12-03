# Proposal

## Why

DIAL Core's spending limits let a caller hold several budgets (`<costObject>/<id>`) and name the one that pays for a model call. The chat can only _read_ spend today: the Usage page renders `budgets[]` from `GET /v1/user/usage`, which carries no budget id, no default flag, no caps and no `autoBudgetSelection`/`budgetMandatory`. Nothing in `apps/` or `libs/` sends `X-DIAL-BUDGET` or sets a default budget, so a user with several budgets and `autoBudgetSelection` off is refused on every model call in `enforce` mode ("Indicate a budget with the X-DIAL-BUDGET header or set a default budget"). Core now ships the discovery endpoint `GET /v1/user/budgets` (epam/ai-dial-core#2370) and the SDK exposes it as `getUserBudgets` from `@epam/ai-dial-typescript-sdk@0.4.0-dev.9` (the merged epam/ai-dial-typescript-sdk#93). The chat BFF is the only way the browser reaches Core, so budget selection needs BFF endpoints first; the UI follows in a separate change.

## What Changes

- Add two BFF endpoints, URI-versioned and behind the session guard (CSRF applies to the `PUT` through the global guard):
  - `GET /api/v1/user/budgets` — operationId `getUserBudgets`; proxies `getUserBudgets`.
  - `PUT /api/v1/user/budgets/default` — operationId `putUserDefaultBudget`; proxies `putUserDefaultBudget`; body `{ "budget": string | null }`, `null` clears the default.
- New backend domain `apps/chat-api/src/user-budgets/` (controller, service, module, DTOs, tests) following the SDK-proxy pattern of `apps/chat-api/src/deployments/user-limits.controller.ts` and `getUserLimits` in `deployments-details.service.ts`.
- Response DTOs for `UserBudgets`, its budgets, caps, slices and windows, with `@ApiProperty` on every field; the window type reuses `LimitStatsDto` (`total`, `used`, `resetsAt`), including the unlimited sentinel.
- Bump `@epam/ai-dial-typescript-sdk` in `apps/chat-api` from `0.4.0-dev.6` to `0.4.0-dev.9` (or a later build that contains `getUserBudgets`).
- Regenerate the OpenAPI document and `@epam/ai-dial-chat-api-client` (`npm run openapi`, `npm run openapi:check`); the generated client gains `getUserBudgets` and `putUserDefaultBudget` on the existing `UserApi` (`userApi` in `apps/chat/src/server-api/api-client.ts`), so no new singleton is needed.
- Update docs and specs in the same change: new capability spec, `docs/architecture.md` (new backend domain), `apps/chat-api/README.md`.
- No `GET /v1/user/budgets/default` endpoint: its only field, `defaultBudget`, is already in the `GET /api/v1/user/budgets` body.

Nothing is removed or renamed. The existing `/api/v1/user/limits` and `/api/v1/user/usage` endpoints and the Usage page are untouched.

## Capabilities

### New Capabilities

- `user-budgets-api`: the authenticated budget-discovery and default-budget endpoints of the BFF — contract, auth, error mapping, no-store caching and pass-through of DIAL Core's values.

### Modified Capabilities

<!-- none: the usage-spending-budgets and user-usage-limits-api requirements do not change -->

## Impact

- **Code:** `apps/chat-api/src/user-budgets/**` (new), `apps/chat-api/src/app` module registration, `apps/chat-api/package.json` and the lockfile (SDK bump), `libs/chat-api-client/src/generated/**` (regenerated only, never hand-edited), OpenAPI artifacts.
- **Docs/specs:** `openspec/specs/user-budgets-api/spec.md` (on archive), `docs/architecture.md`, `apps/chat-api/README.md`.
- **Dependencies:** SDK minor dev bump; `0.4.0-dev.7`–`.9` also changed other generated types (for example `nullable` on `name`/`parentPath`, which turns `string` into `string | null`), so the bump is verified by type-check and the full `chat-api` suite, not assumed.
- **Frontend / libs:** no hand-written change. `apps/chat/src/server-api` wrappers, hooks and mappers in `libs/chat-hooks` and the UI arrive in the UI change; the generated client methods are enough until then. The repo removes uncalled wrappers (the `getUserLimits` wrapper in #8804, several more in e47a9450e), so a wrapper added now would be dead code.
- **i18n:** none — the BFF adds no user-visible strings, and the contract carries only Core's `displayName` and ids.

## Problem, solution, non-goals

**Problem.** The browser has no way to learn which budgets a user holds or to set the default, so budget selection cannot be built.

**Solution.** Expose DIAL Core's two budget operations through thin, typed BFF endpoints, nothing more.

**Non-goals.**
- UI of any kind, `apps/chat/src/server-api` wrappers (added with their first caller), `libs/chat-hooks` hooks or mappers, contexts, i18n keys.
- For the UI change, recorded here so it is not lost: budget loading and selection logic goes in `libs/chat-hooks` with an injected fetcher, modelled on `useUsageData(getUserUsage, …)`; the call of the generated client stays in `apps/chat/src/server-api`.
- Sending `X-DIAL-BUDGET` on chat/model requests (a separate decision on how chat requests carry the budget).
- Merging `/user/budgets` into `/user/usage`, or changing the Usage page.
- Interpreting `budgetMandatory`/`autoBudgetSelection` in the BFF; they are forwarded.
- Gating on `SPENDING_LIMITS_MODE`: DIAL Core owns the mode, and with spending limits off it already answers an empty `budgets` list.

## Alternatives considered

| Option | Verdict |
| --- | --- |
| A. Thin proxy of both Core operations in a new `user-budgets` domain | **Chosen.** Matches the existing SDK-proxy pattern, adds no state, keeps each response a faithful copy of Core's. |
| B. Read-only first (`GET` only), `PUT` later | Rejected: without `PUT` a user cannot select anything, so the read alone solves nothing. |
| C. Merge budgets into `/api/v1/user/usage` in the BFF | Rejected: couples two upstream calls, adds latency to a polled endpoint, and changes a response the Usage page already depends on. |
| E. Also add thin `apps/chat/src/server-api` wrappers now | Rejected: nothing would call them, and the repo deletes uncalled wrappers; adding one with the UI costs a few lines. |
| D. Put the routes into the existing `UserLimitsController` | Rejected: that controller lives in the `deployments` domain and borrows `DeploymentsService`; budgets are their own concern. Both controllers still share the `user` path. |

## Acceptance criteria

- `GET /api/v1/user/budgets` returns Core's `UserBudgets` for a signed-in session with no field filtered, re-ordered or rewritten (a window total at or above `2^53` stays at or above `2^53`), `Cache-Control: private, no-store`, `401` without a session.
- `PUT /api/v1/user/budgets/default` sets, replaces and clears the default (`budget: null`); a budget the user does not hold yields `400` with Core's message; a malformed body yields `400` from validation before any upstream call.
- Upstream errors map through `mapDialHttpStatus`/`handleDialFetchError`; upstream text is hidden for 401/403/404.
- `npm run openapi:check`, `npm exec nx test chat-api`, `lint` and `build` for `chat-api` and `chat-api-client` pass; `npm run validate:docs` and `npm run validate:specs` pass.
- The spec, `docs/architecture.md` and `apps/chat-api/README.md` describe the new routes.

## Rollback and compatibility

Additive and non-breaking: two new routes and a dev-SDK bump. Revert by dropping the `user-budgets` domain and the regenerated client entries and restoring `@epam/ai-dial-typescript-sdk@0.4.0-dev.6`. The one risk is the SDK bump's type changes; it is checked at implementation time and, if it breaks existing code, handled in this change or by pinning the earliest build that contains `getUserBudgets`.

## Closest existing models

- Controller shape: `apps/chat-api/src/deployments/user-limits.controller.ts` (`@Controller({ path: 'user', version: '1' })`, `@Header('Cache-Control', 'private, no-store')`, `@ApiDialCoreErrors()`).
- Service shape and error handling: `getUserLimits` in `apps/chat-api/src/deployments/details/deployments-details.service.ts`.
- DTO conventions and `resetsAt` wording: `LimitStatsDto` and `BudgetStatsDto` in `apps/chat-api/src/openapi/openapi-response.dto.ts`.
- Write endpoint with body DTO and CSRF: `apps/chat-api/src/user-config/user-config.controller.ts`.
