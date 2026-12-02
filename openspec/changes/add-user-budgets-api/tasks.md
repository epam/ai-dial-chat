# Tasks

Slicing strategy: risk-first, then vertical. The SDK bump is the one step that can break existing code, so it goes first (group 1). Then one thin vertical slice per route (groups 2 and 3), each landing its DTOs, service, controller and tests. Group 4 regenerates the contract, group 5 finishes docs and specs, group 6 is the single closing verification. No frontend wrapper, hook or UI is part of this change (`design.md` D8). All new relative TypeScript imports are extensionless (`apps/chat-api/AGENTS.md`).

Read `apps/chat-api/AGENTS.md` before group 2, and the user-limits files named in `design.md` as the models.

## 1. SDK bump

- [x] 1.1 In `apps/chat-api/package.json` set `@epam/ai-dial-typescript-sdk` to the newest `development` build that contains `getUserBudgets` (`0.4.0-dev.9` or later, pinned by number, not by tag) and update the lockfile with the repo's package manager. Run `npm view @epam/ai-dial-typescript-sdk dist-tags.development` first to pick the version.
  - Verification: `grep -c getUserBudgets node_modules/@epam/ai-dial-typescript-sdk/dist/index.js` is at least 1; `npm exec nx build chat-api` succeeds.
- [x] 1.2 Fix any compile or test break the new SDK types cause (for example `string | null` on `name`/`parentPath`) inside the call sites that break, and nothing else.
  - Verification: `npm exec nx test chat-api` and `npm exec nx lint chat-api` pass; `npm run test:file -- apps/chat-api/src/deployments/tests/user-limits.controller.integration.spec.ts` passes. Record every call site changed in the PR description.

## 2. `GET /api/v1/user/budgets` slice

- [x] 2.1 Create the response DTOs in `apps/chat-api/src/user-budgets/dto/user-budgets-response.dto.ts` (`UserBudgetsResponseDto`, `UserBudgetDto`, `UserBudgetCapDto`, `UserBudgetSliceDto`, `UserBudgetWindowsDto`), importing `LimitStatsDto` from `apps/chat-api/src/openapi/openapi-response.dto.ts` for windows, with `@ApiProperty`/`@ApiPropertyOptional` on every field (`budget`, `costObject`, `default` required; the rest optional), the `2^53` unlimited note and the example from the spec.
  - Verification: `npm exec nx build chat-api` compiles; the Swagger document built in task 4.1 lists every DTO with all fields.
- [x] 2.2 Create `apps/chat-api/src/user-budgets/user-budgets.service.ts` with `getUserBudgets(accessToken)` following `getUserLimits` in `apps/chat-api/src/deployments/details/deployments-details.service.ts` (`dialClient.client.getUserBudgets`, `getBearerAuthHeaders`, `mapDialHttpStatus` with `extractDialErrorMessage`, `handleDialFetchError`, `Logger`; result cast through `unknown` to the DTO; no `console.log`, no token in logs).
  - Verification: `npm run test:file -- apps/chat-api/src/user-budgets/user-budgets.service.spec.ts` covers: body returned as received (a total at or above `2^53` stays at or above `2^53`, `resetsAt` string unchanged, absent fields stay absent), the bearer header is the session token, a Core `401` and `500` map to the shared exceptions, and a thrown network error maps to `503`.
- [x] 2.3 Create `apps/chat-api/src/user-budgets/user-budgets.controller.ts` (`@ApiTags('user')`, `@Controller({ path: 'user', version: '1' })`, `@Get('budgets')`, `operationId: 'getUserBudgets'`, `@Header('Cache-Control', 'private, no-store')`, `@ApiDialCoreErrors()` above an explicit `@ApiResponse` for 200 and 500) and `apps/chat-api/src/user-budgets/user-budgets.module.ts`; register the module in `apps/chat-api/src/app/app.module.ts`.
  - Verification: `npm run test:file -- apps/chat-api/src/user-budgets/user-budgets.controller.integration.spec.ts` (supertest, modelled on `apps/chat-api/src/deployments/tests/user-limits.controller.integration.spec.ts`) covers the spec scenarios: authenticated list in Core's order with the `no-store` header, `401` without a session, empty list when Core reports spending limits off, values not rewritten, and `503` on an unreachable Core.

## 3. `PUT /api/v1/user/budgets/default` slice

- [x] 3.1 Create `apps/chat-api/src/user-budgets/dto/update-default-budget-request.dto.ts` (`budget: string | null` with `@ApiProperty({ type: String, nullable: true })`, `@ValidateIf` for null, `@IsString`, `@Matches(DISPLAY_NAME_PATTERN, { message: DISPLAY_NAME_VALIDATION_MESSAGE })` from `apps/chat-api/src/common/validators/display-name.pattern.ts`, no new regex) and `apps/chat-api/src/user-budgets/dto/default-budget-response.dto.ts` (`budget?: string`).
  - Verification: `npm run test:file -- apps/chat-api/src/user-budgets/dto/update-default-budget-request.dto.spec.ts` accepts a normal id, `null` and a 256-character id, and rejects missing, number, empty, 257-character, control-character-containing and extra-property bodies.
- [x] 3.2 Add `putDefaultBudget(accessToken, budget)` to `apps/chat-api/src/user-budgets/user-budgets.service.ts` calling `putUserDefaultBudget({ headers, body })` with the same error handling. `null` is sent as an explicit JSON `null` through a cast, with a `/* */` comment: the SDK types `DefaultBudget` as `{ budget?: string }`, and Core answers `400` to `{}`. Pass Core's `400` message through and withhold `401`/`403` text via the shared mapper.
  - Verification: `npm run test:file -- apps/chat-api/src/user-budgets/user-budgets.service.spec.ts` gains cases: set returns `{ budget }`, `null` sends `{ budget: null }` upstream (not `{}`) and returns Core's `{ budget: null }`, Core `400` "You hold no budget ORG/other" surfaces with its message, Core `403` surfaces without upstream text.
- [x] 3.3 Add `@Put('budgets/default')` (`operationId: 'putUserDefaultBudget'`, `@Body() dto`, `@ApiBody`, `no-store`, `@ApiDialCoreErrors()` above explicit `@ApiResponse` entries for 200, 400, 403 and 500 with the route's own descriptions) to `apps/chat-api/src/user-budgets/user-budgets.controller.ts`.
  - Verification: `npm run test:file -- apps/chat-api/src/user-budgets/user-budgets.controller.integration.spec.ts` gains cases: set, clear, `400` from validation with no upstream call, Core `400` pass-through, `401` without a session. No CSRF test is added: the guard is global (`APP_GUARD`) and covered by `apps/chat-api/src/auth/csrf/csrf.guard.spec.ts`.

## 4. Contract regeneration

- [x] 4.1 Run `npm run openapi` to regenerate the OpenAPI document and `libs/chat-api-client`; do not edit generated files by hand.
  - Verification: `npm run openapi:check` reports no drift; the generated `UserApi` in `libs/chat-api-client/src/generated/` has `getUserBudgets` and `putUserDefaultBudget` with `UserBudgetsResponseDto`, `UpdateDefaultBudgetRequestDto` (its `budget` typed `string | null`) and `DefaultBudgetResponseDto`, and `apps/chat/src/server-api/api-client.ts` needs no change.
- [x] 4.2 Build and lint the generated client.
  - Verification: `npm exec nx build chat-api-client` and `npm exec nx lint chat-api-client` succeed; `git diff --stat origin/development -- libs apps/chat` lists only the regenerated client files.

## 5. Docs and specs

- [x] 5.1 Add the `user-budgets/` domain to the backend folder tree and the two routes to the route table in `docs/architecture.md`, and add a short endpoint note (routes, no-store, no `SPENDING_LIMITS_MODE` gate) to `apps/chat-api/README.md`.
  - Verification: `npm run validate:docs` passes.
- [x] 5.2 Run `openspec validate add-user-budgets-api --strict` and fix any finding; confirm the spec cites only existing repo paths and carries no line numbers.
  - Verification: `openspec validate add-user-budgets-api --strict` and `npm run validate:specs` pass.

## 6. Closing verification

- [x] 6.1 Run `npm run verify:changed` once after group 3 and `npm run verify:full` exactly once at the end; run `npm run build:quiet` because the SDK bump can affect bundling.
  - Verification: both commands exit 0; the PR description lists the commands and results, the SDK version chosen, and any call site touched in 1.2.
  - Note: `typecheck:full`, `lint:check`, `format:check` and `build:quiet` pass. `verify:full` and `verify:changed` fail only on one test in `libs/catalog` (`CreateMenuSheet.spec.tsx`, "keeps the no-results status mounted…"), a file this change does not touch and `libs/catalog` imports neither the SDK nor the generated client; the same test was already reported failing on another branch.
