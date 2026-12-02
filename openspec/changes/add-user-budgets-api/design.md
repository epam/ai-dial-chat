# Design

## Context

See `proposal.md` for the motivation and `specs/user-budgets-api/spec.md` for the contract.

Current state, as read on `development` (`1de05a453`) and DIAL Core `development` (`70e72a2be`):

- `apps/chat-api` already proxies Core's user-scoped limit routes: `UserLimitsController` (`@Controller({ path: 'user', version: '1' })`) exposes `limits` and `usage`, delegating through `DeploymentsService` to `DeploymentsDetailsService.getUserLimits`, which calls `DialClientService.client.getUserLimits({ headers: getBearerAuthHeaders(at) })`, branches on `result.error` into `mapDialHttpStatus`, and routes thrown errors through `handleDialFetchError`.
- `DialClientService` is provided by a `@Global()` module, so a new domain needs no extra import to reach the SDK. `CsrfGuard` and the session guard are `APP_GUARD`s, so a new controller is protected without per-route decorators.
- The Usage page reads `budgets[]` from `/user/usage` (`openspec/specs/usage-spending-budgets`). That entry has `policy` but no budget id, so it cannot name the payer.
- DIAL Core's `GET /v1/user/budgets` (`LimitController.getUserBudgets` → `BudgetEnforcer.listHeldBudgets`) lists every budget instance the caller holds across all cost objects, each with the exact `X-DIAL-BUDGET` value, a `default` flag, caps and spend, and answers an empty list when spending limits are off or the caller is an API key without a bound budget. `PUT /v1/user/budgets/default` (`DefaultBudgetController`) is JWT-only: `403` for an API key or a per-request key, `400` "You hold no budget <id>" for an unheld id, `{ "budget": null }` clears.
- Resolution of the payer in Core is: indicated `X-DIAL-BUDGET`, then the default when it lies in the call's cost object, then the priority walk when `autoBudgetSelection` is on, otherwise a refusal (`BudgetEnforcer.checkBudgets`). A refusal blocks the call only in `enforce`.
- `@epam/ai-dial-typescript-sdk@0.4.0-dev.9` exports `getUserBudgets` and `putUserDefaultBudget`; the installed `0.4.0-dev.6` has `getUserDefaultBudget`/`putUserDefaultBudget` but not `getUserBudgets`.

## Goals / Non-Goals

**Goals:**
- Two typed BFF endpoints that are faithful copies of Core's responses, with a generated-client surface ready for the UI change.
- Reuse the existing SDK-proxy and error-mapping code paths, with no new infrastructure.

**Non-Goals:**
- Any browser-side code (including `apps/chat/src/server-api` wrappers, which arrive with their first caller), any decision about how chat requests carry `X-DIAL-BUDGET`, any interpretation of `budgetMandatory` in the BFF.
- For the UI change: loading and selection logic goes in `libs/chat-hooks` with an injected fetcher (the `useUsageData(getUserUsage, …)` pattern); the generated-client call stays in `apps/chat/src/server-api`.
- Reconciling the budget id (`<costObject>/<id>`) with the `costObject` + `policy` pair used by `GET /api/v1/user/usage/history`; the UI change decides whether a mapping is needed.

## Decisions

### D1. New `user-budgets` domain folder, not an addition to `deployments`

`apps/chat-api/src/user-budgets/` holds `user-budgets.controller.ts`, `user-budgets.service.ts`, `user-budgets.module.ts`, `dto/` and co-located `*.spec.ts`, registered in `AppModule`. `UserLimitsController` borrows `DeploymentsService` only because limits are computed per deployment; budgets have no deployment dimension. The controller is `@Controller({ path: 'user', version: '1' })` with `@Get('budgets')` and `@Put('budgets/default')`; Nest allows two controllers on the same path prefix.

Alternatives: add the handlers to `UserLimitsController` (rejected: pulls an unrelated service into a budget route and grows a file that already carries two long `@ApiOperation` blocks); a path under `user-config` (rejected: that is per-user UI preferences stored by the BFF, whereas a default budget lives in Core).

### D2. Service shape mirrors `getUserLimits`

`UserBudgetsService.getUserBudgets(accessToken)` and `putDefaultBudget(accessToken, budget)` call `dialClient.client.getUserBudgets` / `putUserDefaultBudget` with `getBearerAuthHeaders(at)`, throw through `mapDialHttpStatus(status, context, logger, error, extractDialErrorMessage(error))` when `result.error` is set, and wrap the call in `try/catch` that delegates to `handleDialFetchError`, re-throwing an `HttpException` as it is. `ConfigService` is not needed. The `Logger` logs at `debug` the status and, for errors, the body, never the access token. Responses are returned as `result.data` cast through `unknown` to the DTO type, as `getUserLimits` does. The cast is needed because the SDK types every field optional (`budget?`, `costObject?`, `default?` …), whereas the DTO declares the always-present ones required (D3). The `PUT` body needs a second cast, because the SDK types `DefaultBudget` as `{ budget?: string }` and cannot express `null`. Sending `{}` to clear is not an option: DIAL Core's `DefaultBudgetController` answers `400` when the `budget` field is missing and clears only on an explicit JSON `null`. The service therefore sends `{ budget: null }` through a cast, with a block comment naming this reason.

Alternative: a raw `fetch` to Core (rejected: the SDK covers both operations, and `apps/chat-api/AGENTS.md` prefers it).

### D3. DTOs

The domain's own `dto/` defines `UserBudgetsResponseDto`, `UserBudgetDto`, `UserBudgetCapDto`, `UserBudgetSliceDto`, `UserBudgetWindowsDto`, `DefaultBudgetResponseDto` and `UpdateDefaultBudgetRequestDto`, as `usage-history/dto/` does. Windows import the existing `LimitStatsDto` from `apps/chat-api/src/openapi/openapi-response.dto.ts`, so the `resetsAt` and unlimited-sentinel wording stays in one place. On an entry, `budget`, `costObject` and `default` are required (Core's record always serializes them: a non-null id, a non-null cost object and a primitive boolean); `displayName`, `per`, `slices`, `windows` and `packages` are optional, matching Core's `NON_NULL` serialization. `defaultBudget` (on the response) and `budget` (on the default-budget response) are optional and nullable: a local run against DIAL Core showed Core sends an explicit `null` for both (`defaultBudget: null` when no default is held, `{ "budget": null }` after a clear), not an absent field. `windows` and `slices` are both optional on an entry; the description states they are mutually exclusive, which OpenAPI cannot express without `oneOf`, and a `oneOf` is not used so the generated client stays simple.

### D4. Request validation of the budget id

`UpdateDefaultBudgetRequestDto.budget` is `string | null`: `@ApiProperty({ type: String, nullable: true })` so the generated client types it `string | null`, `@ValidateIf((o) => o.budget !== null)` to skip the string rules for `null`, then `@IsString` and `@Matches(DISPLAY_NAME_PATTERN, { message: DISPLAY_NAME_VALIDATION_MESSAGE })` from `apps/chat-api/src/common/validators/display-name.pattern.ts` (control and surrogate characters rejected, 1 to 256 characters, the bound taken from `ENTITY_NAME_MAX_LENGTH`). No new regex and no separate `@MaxLength`.

The id is admin-defined text (`<costObject>/<instanceKey>`), so its character set cannot be enumerated and an allowlist is not possible; rejecting control characters is what closes log injection and body smuggling, which is the purpose of the repository rule. The 256 bound is the repo's convention for entity names, not a DIAL Core fact: no length limit was found in Core's budget code, so a longer id would be rejected by the BFF with `400`. That is accepted as unlikely and recorded under Risks. Core remains the authority on whether the id exists and is held.

The global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`) already rejects a missing or extra property; the spec scenarios pin this.

### D5. Errors, headers and cache

Controllers carry `@ApiDialCoreErrors()`, which already declares `400`, `401`, `403`, `404`, `409`, `413`, `422`, `429`, `502` and `503`. Explicit `@ApiResponse` entries are added only for `200`, `500` and, on the `PUT`, for `400` (validation and Core's "hold no budget") and `403`, where the route's own description is wanted; `@ApiDialCoreErrors()` is placed above them, as its own documentation requires, so it fills only the missing statuses. `Cache-Control: private, no-store` comes from `@Header`. No server-side cache: spend is real-time and per user, and a cache key would have to include the user.

For `403`: the BFF always calls Core with the session user's token, so a Core `403` ("only a signed-in user") means the token is not a user token; it is mapped by the shared mapper and its text withheld.

### D6. Authorization

Any authenticated session user may call both routes; no role is required, because Core is the authority and answers per user (an unheld budget gives `400`, other users' budgets are never listed). There is no BFF-side role or feature-flag check.

### D7. SDK bump

`apps/chat-api/package.json` moves `@epam/ai-dial-typescript-sdk` from `0.4.0-dev.6` to the latest `development` build that contains `getUserBudgets` (`0.4.0-dev.9` at the time of writing; later builds are acceptable). The bump is the first task and is verified before the new code is written: `nx build chat-api` and `nx test chat-api` must pass. The bump is not split into its own PR because the new routes cannot compile without it.

Alternative: pin the exact build that first added the method (rejected only if it is not published; the SDK `development` tag is moving, so the version is pinned in the manifest by number, never by tag).

### D8. No frontend wrappers in this change

The generated `UserApi` (already exported as `userApi`) gains both methods because the operations carry the `user` tag, so `apps/chat/src/server-api/api-client.ts` is unchanged (verified after generation; if the tag differs, the singleton is added there). A thin wrapper in `apps/chat/src/server-api/` is added by the UI change together with its first caller. The repo deletes wrappers nobody calls (the `getUserLimits` wrapper in #8804, several more in e47a9450e), so one added now would be removed as dead code, and adding it later costs a few lines.

Alternative: ship thin wrappers now with a comment that the UI follows (rejected: it invites exactly the review objection above for no gain).

### D9. Contract regeneration and docs

`npm run openapi` and `npm run openapi:check` regenerate the document and `libs/chat-api-client`; generated files are never edited by hand. `docs/architecture.md` gains the `user-budgets/` row in the backend folder tree and the two routes in its route table; `apps/chat-api/README.md` gets a short endpoint note. `npm run validate:docs` and `npm run validate:specs` are run before finishing.

## Risks / Trade-offs

- [The dev-SDK bump (`.6` → `.9`) carries other schema changes, for example `nullable` on `name`/`parentPath`, which widens `string` to `string | null`] → Run `nx build` and the full `chat-api` test suite right after the bump; fix call sites in this change; if the widening breaks code outside `chat-api`, regenerate and check `chat-api-client` consumers with `nx affected`.
- [The budget id's character set is admin-defined and the shared 256-character bound is not a Core limit, so the BFF could reject a valid but longer id] → Accepted as unlikely; Core validates holding, the BFF only blocks control and surrogate characters and over-length input; if a longer id is ever real, the bound moves in the shared pattern, not here.
- [Core's `Long.MAX_VALUE` total cannot round-trip through a JSON number in the BFF] → The spec states consumers treat a total at or above `2^53` as unlimited (as `BudgetStatsDto` already does) and no scenario compares for equality.
- [`budgetMandatory` and `autoBudgetSelection` are forwarded without BFF semantics, and their effect when the chat sends no `X-DIAL-BUDGET` is not wired here] → Recorded as a non-goal; the UI change decides, with Core's resolution order in `Context` as the reference.
- [A `PUT` of a default while spending limits are `off` in Core is a Core behavior the BFF neither checks nor documents] → Pass-through; whatever Core answers is mapped. If it needs a client-visible rule, the UI change records it.
- [`/user/budgets` is not paginated and its size grows with held budgets and per-object slices] → Core already bounds it by the caller's held budgets; if large payloads appear, that is a Core issue to raise, not something to paper over in the BFF.
- [No telemetry specific to these routes] → The global metrics interceptor already records request counts and latency per route; nothing more is promised.
- [The generated client types the `default` property of a budget as `_default` (the generator prefixes the reserved word), but `JSONApiResponse` returns the JSON unchanged, so the runtime key is `default`] → A consumer reading `_default` gets `undefined`. The UI change must read the runtime key, as existing code reads `configuration`, which the client types as `_configuration`, for example in a small mapper in `libs/chat-hooks`. The BFF keeps forwarding Core's key as is.
- [Core refuses a call to a model that carries no `X-DIAL-BUDGET` header with 400 when `budgetMandatory` is true, and a default budget does not satisfy it (`BudgetHeaders.verifyRootCall` in DIAL Core); with `budgetMandatory` false and `autoBudgetSelection` false, a default budget is enough] → This is why the UI change has to decide how a chosen budget reaches the model request; the BFF builds that request in `apps/chat-api/src/conversations/generation/responses.adapter.ts`.

## Migration Plan

1. Bump the SDK and verify the build and tests.
2. Add the domain, DTOs, controller and service with tests.
3. Regenerate the OpenAPI document and client; run `openapi:check`.
4. Update docs and the new spec; run `validate:docs`, `validate:specs`, lint, tests, build.
5. Rollback: revert the commit. The change is additive; no stored data, config key or environment variable is introduced, so there is nothing to migrate back.
