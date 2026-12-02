# Tasks

The slicing is risk-first, then inside-out along one vertical path. Group 1 extracts the history plumbing the totals
route shares, with no behavior change. It lands as its own `refactor(chat-api)` commit, so the history route is proven
unchanged before any totals code exists. Group 2 builds the pure core: windows, the query document and the mapping.
Group 3 adds the service. Group 4 exposes the route over HTTP, generates the client and documents it. Group 5 is for
integration checks only.

Commands follow the `lean-verification` skill. Use `npm run test:file -- <path>` as the red/green loop of each task,
and run `npm run verify:changed` once per finished group. Nx needs `npm exec -- nx …`. Run Nx tests with
`NX_LOAD_DOT_ENV_FILES=false`: a developer-local `apps/chat-api/.env.local` that sets `MANAGED_CONFIG_*` breaks
unrelated `app-config` specs. Before any code task, read `apps/chat-api/AGENTS.md` (§3 Controllers, §4 Services, §5
DTOs, §6 Error Handling, §10 Logging, §11 Testing) and `.claude/rules/nestjs-best-practices.md`. Relative imports stay
extensionless. Tests sit in `apps/chat-api/src/usage-history/tests/`, as the existing specs do. Work on branch
`openspec/add-usage-spend-totals` in the main checkout.

## 1. Shared usage plumbing, history unchanged (own commit)

- [x] 1.1 Create `apps/chat-api/src/usage-history/usage-analytics.ts` (design.md D4) and move into it, unchanged in
      behavior and log text, from `usage-history.service.ts`:
      - `FORBIDDEN_HINT`, `OWN_ROWS_HINT`, `describeError`, `isRefusal`, `schemaFieldNames`;
      - `discover` as `discoverUsageSchema`, with `SchemaDiscovery` exported;
      - `readSchema` and `runQuery` as `readUsageSchema(analytics, accessToken)` and
        `runUsageQuery(analytics, accessToken, query)`;
      - the schema-failure branch and the query-failure branch as `reportSchemaFailure(logger, subject, error)` and
        `reportQueryFailure(logger, subject, error, ownRowsAccepted)`, each logging today's line with `subject` as the
        prefix and returning the `UsageHistoryUnavailableReason`.

      Make `UsageHistoryService` call them with `subject` `Usage history (${period})`. Add
      `tests/usage-analytics.spec.ts` with the failure table: `401`/`403` schema read → `forbidden`, other schema
      failure → `unavailable`; query `401`/`403`/`404` → `forbidden`; `400` before acceptance → `forbidden` with the
      own-rows hint at `warn`; `400` after acceptance, `5xx`, timeout and `UsageHistoryMappingError` → `unavailable`
      at `error`; no line holds the token. **Verify:**
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-analytics.spec.ts apps/chat-api/src/usage-history/tests/usage-history.service.spec.ts apps/chat-api/src/usage-history/tests/user-usage-history.controller.integration.spec.ts`
      passes with `usage-history.service.spec.ts` and the integration spec unmodified.
- [x] 1.2 In `apps/chat-api/src/usage-history/queries/usage-history.queries.ts` (design.md D3), make the private
      `windowFilter(window, scope, ...extra)` take the scope conjuncts, and `spendSelect` take the price field. The
      history builders pass `scopePredicates(budget)` and `priceField(budget)`. In `usage-period.ts` add
      `UsageInterval { from; to }`, make `UsageWindow` extend it, and type `windowFilter` on `UsageInterval`.
      **Verify:**
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts apps/chat-api/src/usage-history/tests/usage-period.spec.ts`
      passes, and `git diff --exit-code apps/chat-api/src/usage-history/tests/usage-history.queries.golden.json`
      reports no change.
- [x] 1.3 In `apps/chat-api/src/usage-history/usage-history.mapper.ts`, export `parseUsage` and its `Usage` type, with
      no behavior change (design.md D5). **Verify:**
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.mapper.spec.ts` passes unmodified.
      Then run `npm run verify:changed` for the group, and commit only group 1 as
      `refactor(chat-api): share the usage history ADAS plumbing`.

## 2. Windows, query document and mapping

- [x] 2.1 Add `resolveUsageComparison(period, now)` to `apps/chat-api/src/usage-history/usage-period.ts`
      (design.md D2): `current` equal to `resolveUsageWindow`, `previous` from the previous period's start to
      `min(previousStart + (now − currentStart), currentStart)`, with JSDoc. Extend `tests/usage-period.spec.ts` with
      every window scenario of the specs delta ("Spend totals comparison windows"): month on the 20th; the 31st after
      a 28-day (2027) and a 29-day (2028) February; 29 March 2028 not cut; the 31st after a 30-day month; the 30th
      after a 31-day month; January against December; a week across a month boundary; today; the exact start of a
      period, where both windows are empty. **Verify:**
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-period.spec.ts` passes.
- [x] 2.2 Add `buildPaidSpendTotalsQuery(window)` and `PAID_TOTALS_LIMIT = 1` to
      `apps/chat-api/src/usage-history/queries/usage-history.queries.ts`, and update its header comment to name both
      routes (design.md D3). In `tests/usage-history.queries.spec.ts`, assert the whole document of the specs
      scenario "The document of a window" for the current and the previous window of `2026-10-20T14:05:09.120Z`
      (month): window literals, the own-rows comparison, `budget_outcome = 'paid'`, no `budget_cost_object`, no
      `budget_policy`, no `parent_deployment`, `deployment_price`, `count()`, `group_by: []`, `sort: []`, limit `1`.
      Assert the two documents differ only in the timestamp values. **Verify:**
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts` passes, and the
      golden file is still unchanged.
- [x] 2.3 Create `apps/chat-api/src/usage-history/usage-totals.mapper.ts` with `readPaidTotals` and
      `buildAvailableTotals` (design.md D5), and `tests/usage-totals.mapper.spec.ts`. Cover: exact money
      (`0.1` + `0.2` summed in ADAS as `"0.300000000000"` maps to `0.3`), rounding (`"0.123456789012"` → `0.123457`),
      a null sum and count `0` as zero, a digit-string count, no row as zero, two rows → `UsageHistoryMappingError`,
      a numeric (not text) or non-decimal spend cell → `UsageHistoryMappingError`, ISO `from`/`to` with
      milliseconds, `currency: "USD"` and the echoed `period`. **Verify:**
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-totals.mapper.spec.ts` passes. Then run
      `npm run verify:changed` for the group.

## 3. Service

- [x] 3.1 Create `apps/chat-api/src/usage-history/usage-totals.service.ts`, `UsageTotalsService` (design.md D6), with
      `private readonly logger = new Logger(UsageTotalsService.name)`, injecting `DialAnalyticsClientService`,
      calling the group 1 functions with `subject` `Usage totals (${period})`, and register it in
      `usage-history.module.ts`. It reads no environment variable and no `ANALYTICS_BUDGET_BREAKDOWN`.
      **Verify:** `npm exec -- nx run chat-api:typecheck` passes.
- [x] 3.2 Add `tests/usage-totals.service.spec.ts`, modeled on `tests/usage-history.service.spec.ts` (fake ADAS
      server, `Date` faked to `2026-10-20T14:05:09.120Z`). Cover:
      - the example response of the specs delta;
      - `not_configured` with no outbound request;
      - schema without budget columns → `budget_unsupported`, no query, one `warn`;
      - schema read `403` → `forbidden` and `502` → `unavailable`, no query;
      - a query answering `400` → `forbidden` with the own-rows `warn`, and no query sent without the own-rows
        predicate or sent twice;
      - a query answering `401`, `403` or `404` → `forbidden`;
      - the previous window's query answering `503` while the current succeeds → `unavailable` at `error`, with no
        `current` in the body;
      - a malformed cell → `unavailable`;
      - exactly one schema read, then two queries, the second received before the first is answered (delay the
        fake's answers, as `tests/user-usage-history.timing.integration.spec.ts` does);
      - the bearer token on every call, and no log line holding the token or a row value;
      - two calls in a row → two sets of ADAS requests.

      **Verify:** `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-totals.service.spec.ts` passes.
      Then run `npm run verify:changed` for the group.

## 4. HTTP route, OpenAPI, client and docs

- [x] 4.1 Add `dto/get-user-usage-totals-query.dto.ts` (`GetUserUsageTotalsQueryDto`, `period` only, `@IsEnum`,
      `enumName: 'UsageHistoryPeriod'`) and `dto/user-usage-totals-response.dto.ts` (`UserUsageTotalsResponseDto`,
      `UsageTotalsWindowDto`) per design.md D7, with `@ApiProperty` on every field. The `spend` and `requests`
      descriptions say budget-paid model calls, not all spend, and that rows without an outcome (written before Core
      logged the charged budget) are not counted. Update the doc comments of `types/usage-history-period.ts` and
      `types/usage-history-unavailable-reason.ts` to name both routes. **Verify:** `npm run verify:changed` passes
      typecheck and lint for `chat-api`.
- [x] 4.2 Add `apps/chat-api/src/usage-history/user-usage-totals.controller.ts`, `UserUsageTotalsController`
      (design.md D1), following `user-usage-history.controller.ts`: `@ApiTags('user')`,
      `@Controller({ path: 'user', version: '1' })`, `@Get('usage/totals')`,
      `@Header('Cache-Control', 'private, no-store')`, handler `getUserUsageTotals`, `@ApiOperation`, and
      `@ApiResponse` for `200` (`type: UserUsageTotalsResponseDto`), `400` and `401`. Register it in
      `usage-history.module.ts`. `user-usage-history.controller.ts` is not edited. **Verify:**
      `git diff --exit-code apps/chat-api/src/usage-history/user-usage-history.controller.ts` reports no change, and
      typecheck passes.
- [x] 4.3 Add `tests/user-usage-totals.controller.integration.spec.ts`, modeled on
      `tests/user-usage-history.controller.integration.spec.ts`:
      - a `month` response through HTTP with `Cache-Control: private, no-store` on the available and the
        unavailable variant;
      - `400` with no ADAS call for a missing, empty, repeated or unknown `period`, for `costObject` + `policy`, and
        for an extra parameter;
      - `401` with no ADAS call without a session.

      Add `apps/chat-api/src/openapi/tests/user-usage-totals-response.schema.spec.ts`, modeled on
      `user-usage-history-response.schema.spec.ts` beside it: `GET /api/v1/user/usage/totals` as
      `getUserUsageTotals` under tag `user`; a required `period` typed by the named `UsageHistoryPeriod` enum and no
      other query parameter; `200`/`400`/`401`; `UserUsageTotalsResponseDto` with `available` as its only required
      field, `reason` as the named `UsageHistoryUnavailableReason`, and `current`/`previous` as
      `UsageTotalsWindowDto` with all four fields required. **Verify:**
      `npm run test:file -- apps/chat-api/src/usage-history/tests/user-usage-totals.controller.integration.spec.ts apps/chat-api/src/openapi/tests/user-usage-totals-response.schema.spec.ts`
      passes.
- [x] 4.4 Add `tests/user-usage-totals.timing.integration.spec.ts`, modeled on
      `tests/user-usage-history.timing.integration.spec.ts`, for the scenario "Usage totals request" of the
      `request-latency-attribution` delta: four phase observations, `core` zero, `analytics` at least the delayed
      schema read plus one query delay, `chat` equal to total minus `analytics`. **Verify:**
      `npm run test:file -- apps/chat-api/src/usage-history/tests/user-usage-totals.timing.integration.spec.ts`
      passes.
- [x] 4.5 Run `npm run openapi`. If it exits 1 with no message in a fresh worktree, export the defaults of
      `apps/chat-api/src/openapi-spec.ts` (`ensureOpenApiEnv`) in the shell first; this is the known issue recorded in
      `openspec/changes/archive/2026-12-01-add-usage-history-root-breakdown/tasks.md` "Workflow follow-up". Do not
      hand-edit generated files. **Verify:** `npm run openapi:check` passes;
      `npm exec -- nx run-many -t build,lint -p chat-api-client` passes; `git diff libs/chat-api-client` adds
      `getUserUsageTotals` to `src/generated/src/apis/UserApi.ts` and the two DTO models, and leaves the
      `getUserUsageHistory` signature and its models unchanged.
- [x] 4.6 Confirm there is no frontend impact (design.md D8).
      `git grep -nE "getUserUsageTotals|getUserUsageHistory|usage/totals|usage/history" -- apps/chat libs ':!libs/chat-api-client'`
      finds nothing, so `apps/chat/src/server-api/` and `apps/chat/src/server-api/api-client.ts` get no change.
      **Verify:** the command prints no match; record the result in the PR description.
- [x] 4.7 Document the route in the same commit as the code:
      - `apps/chat-api/README.md` "Usage history (DIAL Analytics)": a **Spend totals** paragraph with the route,
        `period`, the two windows and the month-end cut (with the 20 October and 31 March examples), what it counts
        (`budget_outcome = 'paid'` across every budget, `deployment_price`, `requests` as paid model calls, budget
        spend rather than all spend, shadow mode), the older-rows limitation, the cost per call (one schema read and
        two single-row queries in two steps, against up to five calls for one whole-history request and seven for a
        `root_nested` budget), `no-store`, and that its
        unavailable reasons are those of the table;
      - `docs/architecture.md`: a row for `GET /api/v1/user/usage/totals` in the endpoint table, and the
        `usage-history/` line of the domain tree naming the spend totals.

      **Verify:** `npm run validate:docs` passes. Then run `npm run verify:changed` for the group.

## 5. Integration checks

- [x] 5.1 Run `npm run validate:specs` and `npm run spec:impact`. **Verify:** `validate:specs` passes; any
      `spec:impact` hit for `user-usage-history` or `request-latency-attribution` is covered by this change's deltas.
- [x] 5.2 Run `npm run verify:full` once, then `npm run openapi:check`. **Verify:** both pass; record the result in
      the PR description.
- [ ] 5.3 Report what was not checked in the PR description: a live ADAS with budget-paid rows in both windows (the
      exact sums, the row ADAS returns for an empty window, ingestion lag), an `oidc` ADAS with real tokens, and a
      published `1.5.0-dev.N` client carrying `getUserUsageTotals`. **Verify:** the PR description lists them.

## 6. Review follow-ups

- [x] 6.1 Map a schema read answered `404` to `forbidden` with the grant hint (design.md D4): ADAS answers it so for a
      caller without the `get` grant on `dial_usage_log`. Change `reportSchemaFailure` in
      `apps/chat-api/src/usage-history/usage-analytics.ts`; add the `404` rows to `tests/usage-analytics.spec.ts`,
      `tests/usage-totals.service.spec.ts` (with the `warn` hint) and the three budget-scope tables of
      `tests/usage-history.service.spec.ts`; update "Spend totals require the budget columns" and "Budget narrowing
      unsupported by DIAL Analytics" in the delta and the main spec, and the README `forbidden` row. **Verify:**
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-analytics.spec.ts apps/chat-api/src/usage-history/tests/usage-totals.service.spec.ts apps/chat-api/src/usage-history/tests/usage-history.service.spec.ts`
      passes, and `npm run validate:specs` and `npm run validate:docs` pass.
- [x] 6.2 Drop the wall-clock upper bound from `tests/user-usage-totals.timing.integration.spec.ts`: the overlap
      counted once is proven by the request-timing specs, and the parallel dispatch by the service spec. **Verify:**
      `npm run test:file -- apps/chat-api/src/usage-history/tests/user-usage-totals.timing.integration.spec.ts` passes.

## Workflow follow-up

- Found during apply, out of scope:
  - The main checkout's `node_modules` did not match `package-lock.json` (`@nestjs/swagger` 12.1.3 and `@nestjs/core`
    12.6.3 installed, `^11.4.1` required; `npm ls` reports them `invalid`). With them, `npm run openapi` also rewrote
    two unrelated parameters (`allOf` + `example` instead of a bare `$ref`), and three tests outside this change failed
    (`user-usage-history-response.schema.spec.ts`, two in `http-lifecycle.integration.spec.ts`). On a clean `npm ci`
    of the same commit nothing of this happens, so the generated client and the verification come from such a copy.
    `npm ci` restores the checkout.
  - The shell sets `NX_WORKSPACE_ROOT_PATH` to the main checkout, so Nx run from another directory works on the main
    checkout instead. Unset it (`env -u NX_WORKSPACE_ROOT_PATH …`) to verify in a separate copy.
  - Without `apps/chat-api/.env.local`, `openapi-spec.ts` still exits 1 with no message; exporting the defaults of
    `ensureOpenApiEnv` first works.
- No `release-1.4` backport in this change.
- After merge, confirm that the next `@epam/ai-dial-chat-api-client` `1.5.0-dev.N` on the `development` dist-tag has
  `getUserUsageTotals`, and tell the external consumer that version.
- Archive the change after review, then verify that `openspec/specs/user-usage-history/spec.md` carries the new
  requirements, that `openspec/specs/request-latency-attribution/spec.md` carries the totals scenario, and that
  `npm run validate:specs` still passes.
