# Tasks

The slicing is vertical. Group 1 ships `latestRequestAt` end to end: query, mapper, DTO, client, README. It touches
only the required Q1 path. Group 2 ships `tokens` end to end on the optional path. Each group lands its own tests,
OpenAPI regeneration and docs, so after group 1 the branch is releasable with one field. Group 3 is for integration
checks only.

Commands follow the `lean-verification` skill. `npm run test:file -- <path>` is the red/green loop of each task.
`npm run verify:changed` runs once per finished group, and `npm run verify:full` once at the end. Run Nx tests with
`NX_LOAD_DOT_ENV_FILES=false`, because a developer-local `apps/chat-api/.env.local` can break unrelated specs. Before
the first code task, read `apps/chat-api/AGENTS.md` (§3 Controllers, §4 Services, §5 DTOs, §6 Error Handling,
§11 Testing) and `.claude/rules/nestjs-best-practices.md`.

Constraints for every task:

- Relative imports stay extensionless, and tests stay in `apps/chat-api/src/usage-history/tests/`.
- Nothing under `libs/chat-api-client` is edited by hand.
- No other ADAS document changes. This is checked against the golden file.
- The work is on branch `feat/usage-history-freshness-and-tokens`. Nothing is pushed and no PR is opened without
  the user's go-ahead.

## 1. `latestRequestAt` from the daily totals (design.md D1, D5, D6, D7)

- [x] 1.1 In `apps/chat-api/src/usage-history/queries/usage-history.queries.ts`:
  - Export `LATEST_REQUEST_ALIAS = 'usage_latest_request'`.
  - Add `{ expr: to_string(max(request_time)), as: LATEST_REQUEST_ALIAS }` as the last `select` entry of
    `buildDailyTotalsQuery` only. `buildDailyUnattributedQuery` keeps three columns.
  - Update the file's header comment.

  Regenerate `user.dailyTotals` and `model.dailyTotals` in `tests/usage-history.queries.golden.json`, and add a
  sentence citing this change to its `_comment`. In `tests/usage-history.queries.spec.ts`, assert the new column of
  Q1 in user, budget and root scopes, and that Q5 has no such column.

  **Verify:** `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts` passes, and
  `git diff apps/chat-api/src/usage-history/tests/usage-history.queries.golden.json` changes only the two
  `dailyTotals` strings and `_comment`.
- [x] 1.2 In `apps/chat-api/src/usage-history/usage-history.mapper.ts`, add `LATEST_REQUEST_PATTERN` and
  `parseLatestRequest(cell, day)`:
  - The fraction is truncated to milliseconds.
  - The date must equal the row's `usage_day`.
  - An impossible time is rejected.
  - Anything else throws `UsageHistoryMappingError`.

  Add `latestRequestOf(body, dates)`, and set `latestRequestAt` in `buildAvailableHistory` only when Q1 has rows,
  placed after `period`. In `tests/usage-history.mapper.spec.ts`, cover:
  - the maximum across days;
  - an empty window with no key;
  - the `hh:mm:ss`, `.fff` and `.ffffff` renderings;
  - a null, numeric, malformed, impossible (`25:00:00`) or other-date cell, each throwing;
  - Q5 rows without the column still mapping.

  **Verify:** `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.mapper.spec.ts` passes.
- [x] 1.3 Add `usage_latest_request` to every Q1 fixture row:
  - `tests/usage-history.service.spec.ts`: `EXAMPLE_QUERIES` and the budget and root fixtures;
  - `tests/user-usage-history.controller.integration.spec.ts`;
  - `tests/user-usage-history.timing.integration.spec.ts`.

  Expect `latestRequestAt` in the bodies they assert. In the service spec, add a test that a malformed
  latest-request cell answers `{ available: false, reason: 'unavailable' }` at `error`.

  **Verify:**
  `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.service.spec.ts apps/chat-api/src/usage-history/tests/user-usage-history.controller.integration.spec.ts apps/chat-api/src/usage-history/tests/user-usage-history.timing.integration.spec.ts`
  passes.
- [x] 1.4 In `apps/chat-api/src/usage-history/dto/user-usage-history-response.dto.ts`:
  - Add `latestRequestAt?: string` with `@ApiPropertyOptional({ format: 'date-time', example })`.
  - Its description says: the time of the latest counted request in the response's scope, not an ingest watermark,
    and it may lag use by minutes.
  - Extend the `available` description.

  In `apps/chat-api/src/openapi/tests/user-usage-history-response.schema.spec.ts`, assert the optional `date-time`
  string and that `available` stays the only required field. Run `npm run openapi` and `npm run openapi:check`, then
  `npm exec -- nx run-many -t build,lint -p chat-api-client`.

  **Verify:** `npm run test:file -- apps/chat-api/src/openapi/tests/user-usage-history-response.schema.spec.ts`
  passes, `openapi:check` is clean, and the generated `UserUsageHistoryResponseDto` has `latestRequestAt?: string`.
- [x] 1.5 In `apps/chat-api/README.md` "Usage history (DIAL Analytics)", describe `latestRequestAt`: what it is,
  its scope, and that it is not an ingest watermark (ingest lag of about 1–11 minutes, up to a day).

  **Verify:** `npm run validate:docs` passes. Then run `npm run verify:changed` for the group, and commit group 1
  alone as `feat(chat-api): report the latest counted request in the usage history`.

## 2. `tokens` from an optional single-row aggregate (design.md D2–D7)

- [x] 2.1 In `apps/chat-api/src/usage-history/queries/usage-history.queries.ts`:
  - Add `EVENT_KIND_FIELD`, `LLM_CALL_EVENT_KIND`, `TOKEN_FIELDS`, the three token aliases and
    `TOKEN_TOTALS_LIMIT = 1`.
  - Add the private `tokenScope(budget)` and `buildTokenTotalsQuery(window, budget?)` (Q7), and list Q7 in the
    header comment.

  Add `user.tokenTotals` and `model.tokenTotals` to the golden file. In `tests/usage-history.queries.spec.ts`, assert:
  - the own-rows predicate is a top-level conjunct right after the window bounds;
  - user scope has no root-span predicate;
  - budget scope has the three budget predicates;
  - `event_kind = 'llm_call'` is last;
  - `group_by: []`, `sort: []` and a page of 1;
  - the documents are identical across breakdown modes, and only timestamps differ between periods;
  - no user identifier appears as a literal.

  **Verify:** `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts` passes, and
  the golden diff adds only the two `tokenTotals` keys beyond group 1's lines.
- [x] 2.2 In `apps/chat-api/src/usage-history/usage-analytics.ts`, add `missingTokenColumns: string[]` to
  `SchemaDiscovery` and fill it in `discoverUsageSchema`. In `tests/usage-analytics.spec.ts`, cover all four columns
  listed, one hidden, and no `fields` list.

  **Verify:** `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-analytics.spec.ts` passes.
- [x] 2.3 In `apps/chat-api/src/usage-history/usage-history.mapper.ts`:
  - Add `UsageTokens`, `parseTokenCount` (null becomes 0, a digit string or a safe non-negative integer is accepted)
    and `mapTokenTotals(body)` (exactly one row).
  - Add `tokens?: UsageTokens` to `UsageHistorySources`, placed after `totals` in the body.

  In `tests/usage-history.mapper.spec.ts`, cover:
  - the sums;
  - NULL cache counters as 0;
  - an all-null row as zeros;
  - digit strings;
  - `-5`, `12.5`, `"abc"`, zero rows and two rows each throwing;
  - `buildAvailableHistory` with and without `tokens`.

  **Verify:** `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.mapper.spec.ts` passes.
- [x] 2.4 In `apps/chat-api/src/usage-history/usage-history.service.ts`:
  - Add `queryTokenTotals` (design.md D4). It never rejects, maps inside its `try`, and logs one `warn` for a failed
    discovery, missing columns (named), a failed query or a malformed row.
  - Start it beside `clientSplit` and pass its result to `buildAvailableHistory`.
  - Add `missingTokenColumns: [...TOKEN_FIELDS]` to the discovery-failure fallback.

  In `tests/usage-history.service.spec.ts`:
  - teach `queryKind` the `tokens` kind (empty `group_by`) and add token columns to the schema fixtures that should
    read them;
  - test no token query and no `tokens` when the schema hides a column, with one `warn` naming it;
  - test a token query answering `503`, `400`, a timeout or a malformed row, each leaving the rest available with
    one `warn` and no `forbidden`;
  - test that a failed required query still answers unavailable with no `tokens`;
  - test that a failed schema read in user scope omits `tokens` and `byClient`;
  - test exact call counts and step order: six for user scope and `model`, at most seven for `root`, eight for
    `root_nested`, with Q7 after the schema read and before step 3 is answered;
  - update the existing "at most seven" test to eight.

  **Verify:** `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.service.spec.ts` passes.
- [x] 2.5 In `apps/chat-api/src/usage-history/dto/user-usage-history-response.dto.ts`:
  - Add `UsageHistoryTokensDto` with `prompt`, `cached` and `cacheCreation`, each an integer with minimum 0. The
    descriptions give the scope and depth, the OpenAI rule that `prompt` includes both, cached ÷ prompt as the hit
    rate and a lower bound, NULL counters, `cacheCreation` before Core 0.47, and the application self-report caveat.
  - Add `tokens?: UsageHistoryTokensDto` to `UserUsageHistoryResponseDto`.

  In `apps/chat-api/src/openapi/tests/user-usage-history-response.schema.spec.ts`, assert the new schema, its three
  required integers and the optional `tokens`. In `tests/user-usage-history.controller.integration.spec.ts`, cover:
  - a history with `tokens` and `latestRequestAt` in the documented shape;
  - a schema without the token columns, giving no `tokens` and no token query;
  - a token query answering `503`, giving no `tokens` and `available: true`.

  Run `npm run openapi`, `npm run openapi:check`, then `npm exec -- nx run-many -t build,lint -p chat-api-client`.

  **Verify:**
  `npm run test:file -- apps/chat-api/src/openapi/tests/user-usage-history-response.schema.spec.ts apps/chat-api/src/usage-history/tests/user-usage-history.controller.integration.spec.ts`
  passes, and `openapi:check` is clean.
- [x] 2.6 Update `apps/chat-api/README.md` "Usage history (DIAL Analytics)":
  - `tokens`: scope, depth, OpenAI rule, NULL counters, the Core 0.47 note, and how it differs from the root-span
    figures.
  - The call counts. The spend-totals paragraph reads "up to six for one whole-history request and eight for a
    `root_nested` budget history".
  - A new "ADAS prerequisites" item: a `*` entry with a `columns` allowlist adds `prompt_tokens`,
    `cached_prompt_tokens`, `cache_creation_tokens` and `event_kind`. Without them `tokens` is absent and each
    request logs one `warn`.

  Extend the `GET /api/v1/user/usage/history` row of `docs/architecture.md` with `latestRequestAt` and the optional
  `tokens`.

  **Verify:** `npm run validate:docs` passes. Then run `npm run verify:changed` for the group, and commit group 2 as
  `feat(chat-api): add prompt token totals to the usage history`.

## 3. Integration checks

- [x] 3.1 Run `npm exec -- nx run-many -t lint,test,typecheck -p chat-api` with `NX_LOAD_DOT_ENV_FILES=false`. Then
  run `npm run openapi:check`, `npm run validate:specs`, `npm run validate:docs` and `openspec validate
  add-usage-history-freshness-and-tokens --strict`. Then run one `npm run verify:full`.

  **Verify:** every command passes. Report anything not run, including that no live ADAS check was made (design.md
  Open Questions).

## Follow-up (out of scope, not tracked)

- A malformed `byClient` row still fails the whole history, because Q4 is mapped in `buildAvailableHistory`. Moving
  its mapping into `queryClientSplit`, as D4 does for tokens, would match its "never fails the history" intent. That
  is a separate change.
- A cherry-pick into `release-1.4`, as epam/ai-dial-chat#10124 did, needs its own go-ahead.

## Workflow follow-up

- Archive the change after review and merge. That syncs the `user-usage-history` delta into the main spec.
