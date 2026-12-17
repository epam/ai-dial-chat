# Tasks

The slicing is risk-first, then vertical. Group 1 proves the only new logic (the calendar-date check, the bounds and
the one-day window) as pure helpers. Group 2 carries a `date` request end to end through the DTO, controller, service,
mapper and response, with its tests. Group 3 publishes the contract (OpenAPI, generated client) and the docs. Group 4
is for integration checks only. Group 2 depends on group 1, group 3 on group 2.

Commands follow the `lean-verification` skill. Each task's red/green loop is
`npm run test:file -- <workspace-relative-path>`. Run `npm run verify:changed` once per finished group and
`npm run verify:full` once at the end. Run Nx tests with `NX_LOAD_DOT_ENV_FILES=false`, so that a developer-local
`apps/chat-api/.env.local` cannot break unrelated specs. Before the first code task, read `apps/chat-api/AGENTS.md`
(DTOs, Testing) and `.claude/rules/nestjs-best-practices.md`.

Constraints for every task:

- Relative imports stay extensionless. Tests stay in `apps/chat-api/src/usage-history/tests/`, and the OpenAPI schema
  tests in `apps/chat-api/src/openapi/tests/`.
- Nothing under `libs/chat-api-client` is edited by hand.
- Every existing query document stays byte-identical: the `user` and `budget` sections of
  `tests/usage-sessions.queries.golden.json` and all of `tests/usage-history.queries.golden.json` do not change.
- A `period` request answers exactly as before; the history and totals routes, DTOs and schemas do not change.
- This is a public repository: no internal names, hostnames or links in code, comments, docs or commit messages.
- Work stays on branch `feat/usage-sessions-day`. Nothing is pushed and no PR is opened without the user's go-ahead.

## 1. Date and window helpers (design.md D2, D3)

- [x] 1.1 In `apps/chat-api/src/usage-history/usage-period.ts` add `parseUtcDate(value)`,
  `resolveUsageDateBounds(now)` and `resolveUsageDayWindow(date, now)` as D3 describes, and change the comment of
  `UsageWindow.dates` to "the dates the response's `daily` lists". `resolveUsageWindow`, `resolveUsageComparison` and
  their output do not change. In `tests/usage-period.spec.ts` add:
  - `parseUtcDate`: `2026-12-09` → its midnight; `2024-02-29` valid; `2026-02-29`, `2026-02-30`, `2026-13-01`,
    `2026-00-10`, `2026-12-9`, `2026-12-09T00:00:00Z` → `undefined`;
  - `resolveUsageDateBounds`: `2026-12-09T15:00Z` → `2026-11-01`/`2026-12-09`; `2027-01-01T00:00Z` →
    `2026-12-01`/`2027-01-01`; `2026-03-31T23:59:59.999Z` → `2026-02-01`/`2026-03-31`;
  - `resolveUsageDayWindow`: a past day (`2026-12-01` at `2026-12-02T10:00Z` → `[12-01T00:00Z, 12-02T00:00Z)`,
    `dates: ['2026-12-01']`); the current day equals `resolveUsageWindow(Today, now)`; the current day at exactly
    midnight is empty with one date; a future or malformed date throws `RangeError`.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-period.spec.ts`.

- [x] 1.2 Finish the group: `npm run verify:changed`.

## 2. A `date` request end to end (design.md D1, D4–D6, D8)

- [x] 2.1 Add `apps/chat-api/src/usage-history/dto/usage-sessions-date.validator.ts` (model:
  `apps/chat-api/src/scheduled-tasks/dto/timezone.validator.ts`) with `USAGE_DATE_PATTERN`, `isUsageSessionsDate(value,
  now)` built on `parseUtcDate` and `resolveUsageDateBounds`, `IsUsageSessionsDate()` and
  `IsNotCombinedWith(property)`, each with the D1 message. In
  `dto/get-user-usage-sessions-query.dto.ts` make `period` optional with the D1 `ValidateIf`, and add `date` after it
  with `ValidateIf`, `IsString`, `Matches(USAGE_DATE_PATTERN)`, `IsUsageSessionsDate()` and
  `IsNotCombinedWith('period')`, documented with `@ApiPropertyOptional` (`type: String`, `pattern`, example, the bounds
  and the exclusivity, no `format`). Update the class comment. Add
  `tests/get-user-usage-sessions-query.dto.spec.ts` (model:
  `apps/chat-api/src/scheduled-tasks/tests/create-scheduled-task.dto.spec.ts`) with `Date` frozen at
  `2026-12-09T15:00:00.000Z`:
  - accepted: `period` alone; `date` of `2026-12-09` (today) and of `2026-11-01` (the earliest); `date` with both
    budget parameters;
  - rejected (property named): neither; both `period` and `date`; `2026-10-31`; `2026-12-10`; `2026-02-30`;
    `2026-12-9`; `20261209`; `2026-12-09T00:00:00Z`; `' 2026-12-09'`; `''`; an array of two dates; `date` with
    `costObject` alone;
  - the year boundary with `Date` at `2027-01-01T00:00:00.000Z`: `2026-12-01` accepted, `2026-11-30` rejected.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/get-user-usage-sessions-query.dto.spec.ts`.

- [x] 2.2 Add `apps/chat-api/src/usage-history/types/usage-sessions-span.ts` (`UsageSessionsSpan`, D4). In
  `usage-sessions.service.ts` take `span` instead of `period`, resolve the window with `resolveUsageDayWindow` or
  `resolveUsageWindow`, and label the subject with the period or the date; update the class and method comments. In
  `usage-sessions.mapper.ts` replace `UsageSessionsSources.period` with `span` and write `period` as `{ name, from, to
  }` or `{ date, from, to }` (D5). In `user-usage-sessions.controller.ts` build the span from the DTO (D4, a
  `BadRequestException` for the unreachable neither case, no cast). Extend:
  - `tests/usage-sessions.mapper.spec.ts`: the `period` echo for a period (unchanged JSON) and for a date (no `name`);
  - `tests/usage-sessions.service.spec.ts` (frozen `NOW`): a past day sends every document with the day's bounds and
    answers `period: { date, from, to }` with one `daily` entry; a session with rows on the day before and the day
    reads only the day's `turns`, `requests`, `spend`, instants and `mcpCalls`; the current day's documents equal
    `period=today`'s; an untruncated day's list adds up to `totals` and its `durationMs` equals Σ(last − first); a
    day sends exactly one day-bounds read for the whole day (six calls with `mcp_method`), none and no MCP count
    without sessions; a day with 1000 sessions is `unavailable` with the existing `error` line; a failed query's
    `error` line names the date; the budget is applied in a day request; every existing period case passes unchanged.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.mapper.spec.ts
  apps/chat-api/src/usage-history/tests/usage-sessions.service.spec.ts`.

- [x] 2.3 Add the `day` golden section (D8): in `tests/usage-sessions.queries.spec.ts` build the user and budget
  documents for `resolveUsageDayWindow('2026-11-17', NOW)` (`sessionPage`, `sessionPageWithTokens`, `sessionTotals`,
  `sessionDaily`, `sessionDayBounds`, and `sessionMcpCalls` in user scope), store them under `day` in
  `tests/usage-sessions.queries.golden.json`, update the file's `_comment`, and assert that each equals the month
  document with only its two timestamp literals replaced (`1794873600000`, `1794960000000`).

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.queries.spec.ts`, then
  `git diff apps/chat-api/src/usage-history/tests/usage-sessions.queries.golden.json` shows only the `_comment` and the
  new `day` section.

- [x] 2.4 Response DTO (D5, D6): in `dto/user-usage-sessions-response.dto.ts` add `UsageSessionsWindowDto` (optional
  `name` with `enumName: 'UsageHistoryPeriod'`, optional `date` with the pattern, required `from`/`to` described for
  both modes), point `UserUsageSessionsResponseDto.period` at it, and add "(the requested date with `date`)" to the
  descriptions D6 lists. `UsageHistoryWindowDto` in `dto/user-usage-history-response.dto.ts` is not touched.
  In `user-usage-sessions.controller.ts` update the `@ApiOperation` summary and description and the `400`
  `@ApiResponse` text (D7).

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.mapper.spec.ts` (types
  still compile against the DTO).

- [x] 2.5 Integration: in `tests/user-usage-sessions.controller.integration.spec.ts` add, with `Date` frozen at
  `2026-12-09T15:00:00.000Z` where the case depends on it:
  - `400` with no upstream call for: `period` with `date`; a future, too old, impossible, malformed, empty and
    repeated `date`; `date` with `costObject` alone; and that one body is
    `{ statusCode: 400, message: [...], error: 'Bad Request' }`;
  - `200` with `private, no-store` for `date=2026-12-08` through HTTP, with `period: { date, from, to }`, one `daily`
    entry and every ADAS document bounded by that day;
  - `date` with the budget pair passes the budget to every query and echoes it.

  Verification: `npm run test:file --
  apps/chat-api/src/usage-history/tests/user-usage-sessions.controller.integration.spec.ts
  apps/chat-api/src/usage-history/tests/user-usage-sessions.timing.integration.spec.ts` (the timing spec passes
  unchanged).

- [x] 2.6 Finish the group: `npm run verify:changed`.

## 3. Contract and docs (design.md D7)

- [x] 3.1 Run `npm run openapi`, then `npm run openapi:check`. Check the regenerated `libs/chat-api-client`:
  `GetUserUsageSessionsRequest` has `period?`, `date?: string` (not `Date`), `costObject?`, `policy?`, the `period`
  `RequiredError` guard is gone, `UsageSessionsWindowDto` exists, and the diff touches no history or totals operation
  or model. Update `apps/chat-api/src/openapi/tests/user-usage-sessions-response.schema.spec.ts`: optional `period`
  and `date` (string, pattern, no `format`) plus the budget pair, and `period` referencing
  `#/components/schemas/UsageSessionsWindowDto` with `from`/`to` required. Build and lint the client:
  `npm exec nx build chat-api-client` and `npm exec nx lint chat-api-client`.

  Verification: `npm run test:file -- apps/chat-api/src/openapi/tests/user-usage-sessions-response.schema.spec.ts
  apps/chat-api/src/openapi/tests/user-usage-history-response.schema.spec.ts
  apps/chat-api/src/openapi/tests/user-usage-totals-response.schema.spec.ts` (the last two unchanged).

- [x] 3.2 Docs, in the same commit as the code: in `apps/chat-api/README.md` ("Usage history (DIAL Analytics)",
  Sessions paragraph) describe `date=YYYY-MM-DD` (exclusive with `period`, the bounds, the `400`s), the one-day window,
  the day-only figures, the `period` echo with `date`, and the at-most-six calls; in `docs/architecture.md` update the
  `GET /api/v1/user/usage/sessions` row ("for the current UTC day/week/month, or one UTC date"). No other doc lists
  the route's parameters (`grep -rn "usage/sessions" docs apps/chat-api/README.md`).

  Verification: `npm run validate:docs`.

- [x] 3.3 Finish the group: `npm run verify:changed`. (Typecheck and lint pass; `test:changed` fails only
  `apps/chat/src/components/ConversationView/tests/NegativeFeedbackModal.spec.tsx`, which fails the same way on the
  base commit with this change stashed, and which the regenerated client pulls into the affected set.)

## 4. Integration checks

- [x] 4.1 Through Nx with `NX_LOAD_DOT_ENV_FILES=false`: `npm exec nx lint chat-api`, `npm exec nx test chat-api`
  and `npm exec nx typecheck chat-api` pass; `npm run openapi:check` passes.
- [x] 4.2 `npm run validate:specs` passes (no missing path in the delta), and `openspec validate add-usage-sessions-day
  --strict` is valid; review `npm run spec:impact` for `user-usage-history`.
- [x] 4.3 Close the change with exactly one `npm run verify:full`. (Typecheck passes. `lint:check` fails only in
  `format:check` on untracked local files outside the change; every changed file passes Prettier. `test:full`: every
  `chat-api` and `chat-api-client` test passes; two UI tests fail the same way on the base commit with this change
  stashed: `apps/chat/src/components/ConversationView/tests/NegativeFeedbackModal.spec.tsx` and
  `libs/navigation-panel/src/components/UserMenu/tests/UserMenuActions.spec.tsx`; `chat-shared` passed on a rerun.)

## Follow-ups (not in this change)

- The first UI consumer of `getUserUsageSessions` adds its wrapper in `apps/chat/src/server-api/` through the generated
  client, as the spec's "No frontend caller" scenario says; this change adds no frontend code, string or loading
  surface.
- A cherry-pick to `release-1.4` is a separate decision after the merge.

## Workflow follow-up

- Archive the change after review and merge, and verify that `openspec/specs/user-usage-history/spec.md` then holds
  the modified and added requirements.
