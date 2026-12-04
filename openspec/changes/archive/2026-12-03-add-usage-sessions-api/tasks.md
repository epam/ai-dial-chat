# Tasks

The slicing is vertical. Group 1 ships the route end to end with its required figures: documents, discovery, mapper,
service, DTO, controller, client and docs. After group 1 the branch is releasable without the optional fields. Group 2
adds the per-session prompt tokens, and group 3 the MCP calls, each through the whole stack with its own tests,
OpenAPI regeneration and docs. Group 4 is for integration checks only.

Commands follow the `lean-verification` skill. `npm run test:file -- <path>` is the red/green loop of each task.
`npm run verify:changed` runs once per finished group, and `npm run verify:full` once at the end. Run Nx tests with
`NX_LOAD_DOT_ENV_FILES=false`, because a developer-local `apps/chat-api/.env.local` can break unrelated specs. Before
the first code task, read `apps/chat-api/AGENTS.md` (§5 DTOs, §11 Testing) and
`.claude/rules/nestjs-best-practices.md`.

Constraints for every task:

- Relative imports stay extensionless, and tests stay in `apps/chat-api/src/usage-history/tests/` (the OpenAPI schema
  test in `apps/chat-api/src/openapi/tests/`).
- Nothing under `libs/chat-api-client` is edited by hand.
- The history and totals documents stay byte-identical: `tests/usage-history.queries.golden.json` is not edited, and
  its test passes unchanged. `UsageHistoryService`, `UsageTotalsService`, their DTOs and `discoverUsageSchema` do not
  change.
- The own-rows predicate stays right after the window bounds in every filter. No query selects an email, display name,
  user reference or payload column.
- The work is on branch `feat/add-usage-sessions-api`. Nothing is pushed and no PR is opened without the user's
  go-ahead.

## 1. The session list end to end (design.md D1–D3, D5–D11)

- [x] 1.1 Wire types and builders in `apps/chat-api/src/usage-history/queries/usage-history.queries.ts` (D2):
  - `FnExpr` gains `distinct?: true`, written only when true. Add `countDistinct(name)`.
  - Add the session constants, the aliases and `SESSION_FIELDS`.
  - Add `sessionScope(budget)` and `HAS_SESSION_ID` (`ne ''`).
  - Add `buildSessionPageQuery(window, budget)`, without token columns for now, `buildSessionTotalsQuery` and
    `buildSessionDailyQuery`.
  - Update the header comment to list S1–S3 and cite this change's design (D2).

  Create `tests/usage-sessions.queries.golden.json` with S1–S3 in user scope and in budget scope, for the existing
  golden instant (D10), and `tests/usage-sessions.queries.spec.ts`:
  - the golden documents match byte for byte;
  - the spec's "The session page document" JSON equals the builder's output for its window;
  - the own-rows predicate is at `filter.args[2]` and the price conjunct on `deployment_price` follows the scope
    conjuncts;
  - S1 and S3 end with `HAS_SESSION_ID`, and S2 has none;
  - documents of two periods differ only in timestamp literals;
  - no document holds a user identifier or a sensitive column name;
  - no history document gained a `distinct` key.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.queries.spec.ts
  apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts` passes, with the history golden unchanged.

- [x] 1.2 Session-column discovery in `apps/chat-api/src/usage-history/usage-analytics.ts` (D3).
  `discoverSessionSchema(schema)` returns `missingSessionColumns`, `budgetColumns`, `missingTokenColumns` and
  `hasEventKind`, built on `schemaFieldNames`. Extend `tests/usage-analytics.spec.ts`: every column present, each
  session column missing on its own, `trace_id` missing, no budget columns, and a schema without a `fields` list.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-analytics.spec.ts`.

- [x] 1.3 Shared parsers and the sessions mapper (D5, D8).
  - In `apps/chat-api/src/usage-history/usage-history.mapper.ts`, export `parseRequests`, `parseTokenCount` and
    `parseDay`, and extract `parseRequestTime` from `parseLatestRequest`, with unchanged behavior.
  - Create `apps/chat-api/src/usage-history/usage-sessions.mapper.ts` with `mapSessionPage`, `mapSessionTotals`,
    `mapSessionDaily` and `buildAvailableSessions`.

  Create `tests/usage-sessions.mapper.spec.ts`:
  - sort by `lastRequestAt` desc then `id` asc;
  - 100 rows → `truncated: false`; 101 → `true` and 100 kept; more than 101 is unexpected;
  - zero-filled days, a duplicate day, a day outside the window;
  - `withoutSession` from the `false` row, a missing row as zero, `true`/`false` and `1`/`0` keys, an unknown key, a
    duplicate key, three rows;
  - an empty client read as `unknown`;
  - malformed cells: empty id, non-string source, an instant outside the window or not a timestamp, `first > last`,
    a negative or fractional count, a non-decimal spend, a duplicate id;
  - every spend rounded on its own.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.mapper.spec.ts
  apps/chat-api/src/usage-history/tests/usage-history.mapper.spec.ts` passes, with the history mapper spec unchanged.

- [x] 1.4 Reason enum and service (D6, D7).
  - Create `apps/chat-api/src/usage-history/types/usage-sessions-unavailable-reason.ts`.
  - Create `apps/chat-api/src/usage-history/usage-sessions.service.ts` (`UsageSessionsService.getUsageSessions`),
    with steps 1 and 2 and `toSessionsReason`.

  Create `tests/usage-sessions.service.spec.ts`, modeled on `usage-totals.service.spec.ts`:
  - `not_configured` with no call;
  - `sessions_unsupported` with no query and one `warn` naming the missing columns, also when the budget columns are
    missing too;
  - `budget_unsupported` with no query;
  - a schema read answered `403`/`404` → `forbidden`, `502` → `unavailable`;
  - a `400` to S1, S2 or S3 → `forbidden` with the own-rows hint, never retried;
  - `401`/`403`/`404` → `forbidden`; `503`, a timeout or a malformed row → `unavailable`, never partial;
  - exactly one schema read, then S1, S2 and S3, all sent before the first answers, so four calls in two steps;
  - every document carries the caller's bearer token and the own-rows predicate;
  - in budget scope, the three budget literals are present and no root-span predicate;
  - log lines carry no token and no session id.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.service.spec.ts`.

- [x] 1.5 DTOs, controller and module (D1, D9).
  - Create `dto/get-user-usage-sessions-query.dto.ts` and `dto/user-usage-sessions-response.dto.ts`. Import the
    already exported `BUDGET_KEY_MAX_LENGTH` from `dto/get-user-usage-history-query.dto.ts`, without changing that
    DTO.
  - Create `user-usage-sessions.controller.ts` (handler `getUserUsageSessions`, `private, no-store`,
    `@ApiResponse` for `200`, `400` and `401`).
  - Register both in `usage-history.module.ts`.

  Create `tests/user-usage-sessions.controller.integration.spec.ts` (supertest), modeled on the history one:
  - `401` without a session;
  - `400` for a missing, repeated or unknown `period`, `costObject` alone, an empty or 1025-character budget key, and
    `search`/`offset`, each with no ADAS call;
  - `200` with `Cache-Control: private, no-store` on both variants;
  - the budget reaches the service.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/user-usage-sessions.controller.integration.spec.ts`.

- [x] 1.6 OpenAPI and the generated client.
  - Run `npm run openapi`, then `npm run openapi:check`.
  - Build and lint `chat-api-client`: `NX_LOAD_DOT_ENV_FILES=false npm exec nx run-many -t build lint -p
    chat-api-client`.
  - Create `apps/chat-api/src/openapi/tests/user-usage-sessions-response.schema.spec.ts`: operationId
    `getUserUsageSessions`, tag `user`, the three query parameters, the response schema with only `available`
    required, `UsageSessionsUnavailableReason` with five values, and `UsageHistoryUnavailableReason` still with four.

  Verification: `git diff --stat libs/chat-api-client` shows only additions for the new operation and schemas. The
  history and totals schemas in `libs/chat-api-client/openapi.json` are unchanged. `npm run test:file --
  apps/chat-api/src/openapi/tests/user-usage-sessions-response.schema.spec.ts` passes.

- [x] 1.7 Docs for the route (D11).
  - `apps/chat-api/README.md`, "Usage history (DIAL Analytics)":
    - a **Sessions** paragraph: rows, session definition, difference from the history, page and `truncated`,
      `withoutSession` and the application-below-harness case, lag, unavailable reasons, and four ADAS calls in two
      steps for now;
    - prerequisite 10 (the catalog and the required columns);
    - the `ANALYTICS_URL` and `ANALYTICS_TIMEOUT_MS` rows naming all three routes.
  - `docs/architecture.md`: the route-table row for `GET /api/v1/user/usage/sessions`.
  - `openspec/specs/user-usage-history/spec.md`: the Purpose names the sessions route. This is a direct edit, because
    a delta cannot change a Purpose.

  Verification: `npm run validate:docs` and `npm run validate:specs` pass.

- [x] 1.8 Slice check: `npm run verify:changed` passes.

## 2. Per-session prompt tokens (design.md D3, D4)

- [x] 2.1 Add `IntegerValue` to `UsageExpr`, `integerValue(n)` and `SESSION_TOKEN_FIELDS`.
  `buildSessionPageQuery(window, budget, { tokens })` appends the two `sum(if(equals(event_kind, 'embedding'), 0,
  …))` columns when `tokens` is true. Add the with-tokens S1 documents (user and budget scope) to
  `tests/usage-sessions.queries.golden.json`. In `tests/usage-sessions.queries.spec.ts`, assert the with-tokens
  document equals the one without plus exactly the two columns, and matches the spec's "The page document with
  tokens".

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.queries.spec.ts`.

- [x] 2.2 Mapper and service.
  - `mapSessionPage` reads the two token cells when the page was sent with tokens (`parseTokenCount`, NULL as `0`).
  - The service sends S1 with tokens only when `missingTokenColumns` is empty, else without them and with one
    `warn` naming them.

  Tests in `tests/usage-sessions.mapper.spec.ts` and `tests/usage-sessions.service.spec.ts`:
  - tokens present on every session when read;
  - absent on every session when a token column or `event_kind` is hidden, with no document naming a hidden column;
  - a malformed token cell → `unavailable`, because S1 is required;
  - the call count is unchanged.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.mapper.spec.ts
  apps/chat-api/src/usage-history/tests/usage-sessions.service.spec.ts`.

- [x] 2.3 Add `promptTokens` and `cachedPromptTokens` to `UsageSessionEntryDto` (optional integers, described as in
  D9). Run `npm run openapi` and `npm run openapi:check`, extend the schema test, and add the token rule and the
  allowlist columns to the README's Sessions paragraph and prerequisite 10.

  Verification: `npm run test:file -- apps/chat-api/src/openapi/tests/user-usage-sessions-response.schema.spec.ts`,
  then `npm run validate:docs` passes.

- [x] 2.4 Slice check: `npm run verify:changed` passes.

## 3. MCP calls per session (design.md D2, D6, D8)

- [x] 3.1 Add `buildSessionMcpCallsQuery(window, sessionIds)` (no budget or price conjunct; throws for 0 or more than
  100 ids) and its user-scope golden document. Assert in `tests/usage-sessions.queries.spec.ts`:
  - the filter is the bounds, the own-rows predicate, `event_kind = 'mcp'`, then the `in` list;
  - the ids are string literals;
  - a budget never adds a predicate;
  - the bounds of 0 and 101 ids throw.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.queries.spec.ts`.

- [x] 3.2 `mapMcpCalls(body, ids)` in `usage-sessions.mapper.ts`, and step 3 (`queryMcpCalls`, never rejects) in
  `usage-sessions.service.ts`.

  Mapper tests: an absent id reads `0`, an unknown or duplicate id throws, a bad count throws.

  Service tests:
  - five calls in three steps with `event_kind`;
  - four calls with an empty page or without `event_kind`, with one `warn` naming `event_kind`;
  - a `503`, `400`, timeout or malformed MCP answer omits `mcpCalls`, keeps `available: true`, logs one `warn` and
    is never `forbidden`;
  - a budget request sends no budget literal in the MCP document.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.mapper.spec.ts
  apps/chat-api/src/usage-history/tests/usage-sessions.service.spec.ts`.

- [x] 3.3 Timing. Create `tests/user-usage-sessions.timing.integration.spec.ts`, modeled on
  `user-usage-totals.timing.integration.spec.ts`. It proves the "Usage sessions request" scenario of
  request-latency-attribution: `analytics` covers the schema read, the three overlapping queries once and the MCP
  count, and `core` is zero.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/user-usage-sessions.timing.integration.spec.ts`.

- [x] 3.4 Add `mcpCalls` to `UsageSessionEntryDto` (optional integer, "not narrowed to the budget"). Run
  `npm run openapi` and `npm run openapi:check`, and extend the schema test. Update the README: the MCP rule, the
  call count (five in three steps), and `event_kind` in prerequisite 10.

  Verification: `npm run test:file -- apps/chat-api/src/openapi/tests/user-usage-sessions-response.schema.spec.ts`,
  then `npm run validate:docs` passes.

- [x] 3.5 Slice check: `npm run verify:changed` passes.

## 4. Integration checks

- [x] 4.1 `NX_LOAD_DOT_ENV_FILES=false npm exec nx run-many -t lint test typecheck -p chat-api` passes. So do
  `npm run openapi:check`, `npm run validate:specs`, `npm run validate:docs`,
  `openspec validate add-usage-sessions-api --strict` and, once, `npm run verify:full`.
  Result, accepted by the user: everything above passes. `verify:full` passed typecheck and lint but not cleanly
  overall, for two reasons outside this change: `format:check` flags 23 local files excluded through
  `.git/info/exclude`, and `test:full` hit the flaky `UserMenuActions.spec.tsx` ("dismisses with Escape…", from
  #10168), whose project passes all 99 tests when run alone.
- [x] 4.2 `git grep -n "usage/sessions\|getUserUsageSessions" -- apps/chat libs ':!libs/chat-api-client'` finds
  nothing: no frontend caller and no hand-authored lib names the route. `git diff origin/development --
  apps/chat-api/src/usage-history/tests/usage-history.queries.golden.json` is empty.
- [x] 4.3 Write the implementation report for the user:
  - the verification results;
  - whether a live ADAS with the recommended catalog was checked (otherwise say that it was not, and that the boolean
    group-key rendering, `count` with `distinct` over an enrichment field and `if(equals(…))` in `sum` are taken from
    ADAS's spec and source);
  - the status of epam/ai-dial-analytics#12 on that day.

## 5. Review fixes (design.md, "Revised after review")

- [x] 5.1 S4 counts only `mcp_method = 'tools/call'` and needs `event_kind` and `mcp_method`
  (`apps/chat-api/src/usage-history/queries/usage-history.queries.ts`, `usage-analytics.ts`); golden S4 regenerated.
  Verification: `usage-sessions.queries.spec.ts`, `usage-analytics.spec.ts`, `usage-sessions.service.spec.ts`.
- [x] 5.2 `deployment_price` joins `SESSION_FIELDS`; a hidden one answers `sessions_unsupported`. Verification: the
  `it.each` rows of `usage-analytics.spec.ts` and `usage-sessions.service.spec.ts`.
- [x] 5.3 One `warn` line for omitted optional fields, each missing column named once. Verification:
  `usage-sessions.service.spec.ts`.
- [x] 5.4 Shared `parseName`/`parseClientName`, single-pass `parseLatestRequest`, required token flags, no `budget`
  alias, `UsageSessionsWithoutSessionDto`; `npm run openapi` and `npm run openapi:check`. Verification: the
  `usage-history` and `usage-sessions` mapper specs and `user-usage-sessions-response.schema.spec.ts`.
- [x] 5.5 A service test for a truncated page feeding S4. README, main spec and this design updated; `verify:changed`,
  `validate:specs`, `validate:docs`.

## Follow-ups (out of scope, not tracked)

- History token totals (Q7) keep `event_kind = 'llm_call'` and so miss Messages and Responses rows
  (epam/ai-dial-analytics#12). If #12 is not fixed upstream, a separate change can move Q7 off `llm_call` with its own
  golden update. One option is `event_kind` other than `embedding`, `mcp` and `route`, which still admits application
  and router rows. Another is the priced non-embedding rows of design D4, which would make Q7 drop unpriced calls. Once #12 ships, new rows need no
  BFF change, and older rows need the ADAS backfill that #12 describes.
- A per-tool MCP split (`mcp_tool_call_name`) and `offset` paging, if a consumer asks for them (design, Open
  Questions).
- Cherry-pick into `release-1.4` only after epam/ai-dial-chat#10162 is there, and only with its own go-ahead.

## Workflow follow-up

- At archive, replace every `openspec/changes/add-usage-sessions-api/` reference in `apps/chat-api/src/usage-history/`
  (code comments, the sessions golden file's `_comment`) with the archived path
  `openspec/changes/archive/<date>-add-usage-sessions-api/`, as the earlier usage changes cite theirs.
- Archive the change after review, and run `npm run validate:specs` on the merged main spec.
