# Tasks

Slicing: risk-first, then vertical. Group 1 proves on dev what design.md D1 assumes about ADAS (`having` on aliases,
string and decimal comparisons, fixed-width timestamp text) before any code. Group 2 adds `sort` and `limit` to the
first page end to end. Group 3 adds the cursor and later pages end to end. Group 4 walks whole windows on both sources.
Each group lands its own tests, Swagger, generated client and README. Group 5 is the integration check only.

Working rules:

- Read `apps/chat-api/AGENTS.md` first (DTOs §5, errors §6, testing §11, verification §12). Relative imports stay
  extensionless. String enums go in `apps/chat-api/src/usage-history/types/`.
- The existing goldens stay byte for byte: `usage-sessions.queries.golden.json`, `usage-sessions-daily.queries.golden.json`,
  the sessions section of `usage-budget-instance.queries.golden.json`, and every history golden. Default requests send
  today's documents.
- Run focused tests with `NX_LOAD_DOT_ENV_FILES=false npm run test:file -- <path>`, so a local
  `apps/chat-api/.env.local` cannot break unrelated specs. Run `npm run verify:changed` once after each group.
- This is a public repository. Cite upstream work only as `owner/repo#number`. No internal links, hostnames, names or
  measured prod figures go into tracked files, and nothing names the local planning folder.
- Branch `feat/usage-sessions-paging`, from `origin/development` at `33b150edf` (later than `f06d794af`). Nothing is
  pushed and no PR is opened without the user's go-ahead.

## 1. Facts on dev (design.md D1, Risks)

Each task records its answer in a local, untracked note, not in the repository. A failing check stops the work and is
reported before any code.

- [ ] 1.1 On dev, send the later-page documents of design.md D1 to `POST /v1/queries/execute` for one user's month, on
      `user_sessions_daily` and on `dial_usage_log`. Cover `latest_desc` (`having` on `usage_latest_request` with a
      string `lt`/`eq` and `usage_session_id` `gt`), `spend_asc` (the log's
      `sum(if(not_empty(to_string(deployment_price)), deployment_price, 0))` as `usage_spend_rank`, a `decimal` literal
      `gt`) and `requests_desc` (a `long` literal). Verification: the note has each document's status and row count. If a
      construct is refused, take the fallback of design.md Risks and update D1 before group 2.
- [ ] 1.2 On dev, read `usage_latest_request` for a few sessions on both entities and confirm the text has the same
      width on every row of a column (fraction digits included), and that ordering it as text equals ordering
      `usage_latest_request_rank`. Verification: the note has the text format of `request_time` and `last_request_at`.
- [ ] 1.3 On dev, confirm that a session whose rows are all unpriced appears with `usage_spend` NULL (or `0`) and
      `usage_spend_rank` `0` on the log. Verification: the note has one such row, or says none exists in the month.

## 2. Sort and page size on the first page

- [x] 2.1 Add `apps/chat-api/src/usage-history/types/usage-sessions-sort.ts` (string enum `UsageSessionsSort`: six
      values, design.md D5). In `dto/get-user-usage-sessions-query.dto.ts`, add `limit` (integer 1–200, default 100) and
      `sort` (`@IsEnum`, `enumName: 'UsageSessionsSort'`), with Swagger descriptions, and update the class comment that
      says there is no sort input. Verification: `tests/get-user-usage-sessions-query.dto.spec.ts` gains the "Usage
      sessions paging parameters" cases for `limit` and `sort` (out of range, non-integer, empty, repeated, unknown,
      `duration_desc`), and `npm run test:file -- apps/chat-api/src/usage-history/tests/get-user-usage-sessions-query.dto.spec.ts`
      passes.
- [x] 2.2 In `queries/usage-history.queries.ts`, replace `SessionPageOptions` with `{ tokens, sort, limit }` (defaults
      `latest_desc`, `SESSION_PAGE_SIZE`). Make `buildSessionPageQuery` and `buildDailySessionPageQuery` sort by the
      design.md D1 key, add `usage_spend_rank` for `spend_*`, and ask for `limit + 1`. Add `SESSION_PAGE_MAX = 200` and
      remove `SESSION_PAGE_LIMIT`. Make both MCP builders take the limit (design.md D4). Update the header comment for
      the sorted documents. Verification: a new `tests/usage-sessions-paging.queries.spec.ts` with
      `tests/usage-sessions-paging.queries.golden.json` covers the first-page documents of all six sorts on both
      sources, in user scope and for both budget forms. `usage-sessions.queries.spec.ts`,
      `usage-sessions-daily.queries.spec.ts` and `usage-budget-instance.queries.spec.ts` pass with their goldens
      unchanged.
- [x] 2.3 Teach `tests/usage-query-evaluator.ts` to apply `sort` (with every listed key, in order) before cutting at
      `page.limit`, and to evaluate the `if` over a decimal used by the log's spend rank. Update its header comment.
      Verification: `tests/usage-query-evaluator.spec.ts` gains sort cases (both directions, ties), and
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-query-evaluator.spec.ts` passes. The existing
      sessions and history service specs still pass.
- [x] 2.4 In `usage-sessions.mapper.ts`, make `mapSessionPage` take the sort and the limit. It re-sorts by the
      requested order with exact keys (latest by the cell text, spend by picodollars, requests by count, then id; design.md
      D1), cuts at `limit`, and rejects more than `limit + 1` rows. Keep each row's latest and spend cell text for the
      cursor of group 3. Verification: `tests/usage-sessions.mapper.spec.ts` gains a case per sort, ties on a page
      boundary, a NULL spend ranked as `0`, and latest keys that differ below a millisecond, and passes.
- [x] 2.5 In `usage-sessions.service.ts` and `user-usage-sessions.controller.ts`, pass `sort` and `limit` to both
      sources' page and MCP queries. Verification: `tests/usage-sessions.service.spec.ts` and
      `tests/usage-sessions.service.rollup.spec.ts` show the sorted document and its limit on each source.
      `tests/user-usage-sessions.controller.integration.spec.ts` shows the default request's body and documents
      unchanged and `period=month&limit=50&sort=spend_desc` answering `200`.
- [x] 2.6 Update the Swagger text in `user-usage-sessions.controller.ts` (summary of the sorts and `limit`, the `400`
      list) and the `sessions` and `truncated` descriptions in `dto/user-usage-sessions-response.dto.ts`. Run
      `npm run openapi` and `npm run openapi:check`. Verification: `openapi:check` passes, `UsageSessionsSort` appears
      once in `libs/chat-api-client/openapi.json`, and
      `apps/chat-api/src/openapi/tests/user-usage-sessions-response.schema.spec.ts` gains and passes the enum and
      parameter assertions of "Usage sessions OpenAPI and generated client contract".
- [x] 2.7 Update `apps/chat-api/README.md` "Sessions": the sorts, `limit`, ties by id, and why there is no `duration`
      sort and no title search (design.md Context). Verification: `npm run validate:docs` passes.

## 3. Cursor and later pages

- [x] 3.1 Add `apps/chat-api/src/usage-history/usage-sessions-cursor.ts` with the cursor encoder and decoder, the scope
      hash, the key parsers per sort and the scope check of design.md D2. Add
      `dto/usage-sessions-cursor.validator.ts` (`IsUsageSessionsCursor`, following `usage-date.validator.ts`), and add
      `cursor` to the query DTO. Verification: a new `tests/usage-sessions-cursor.spec.ts` covers a round trip, every
      malformed shape, every mismatch (period, date, month start, budget form and value, sort), `to` out of range, a key
      that does not parse for its sort, and a changed `limit` accepted, and passes. The DTO spec gains the malformed
      cursor cases.
- [x] 3.2 In `queries/usage-history.queries.ts`, add `after?: { key, id }` to the page options and build the `having` of
      design.md D1 for each sort on both sources, with `gt` and `le` added to `UsageComparison['op']` and a `decimal`
      and `long` literal helper. Verification: `tests/usage-sessions-paging.queries.golden.json` gains the later-page
      document of every sort, on both sources and in all three scopes. The `having` of "A later page in the default sort"
      matches the spec scenario byte for byte. The existing goldens are unchanged.
- [x] 3.3 Teach `tests/usage-query-evaluator.ts` `having` over select aliases, with `gt`, `le`, `or`/`and`, string,
      `decimal` and `long` literals. Verification: `tests/usage-query-evaluator.spec.ts` gains `having` cases (string
      text order, decimal, integer, the id tie-breaker) and passes.
- [x] 3.4 In `usage-sessions.mapper.ts`, emit `nextCursor` from the last listed row when `truncated` is `true`, and add
      the later-page body builder without `totals`, `withoutSession` and `daily`. Add the optional `nextCursor` to
      `dto/user-usage-sessions-response.dto.ts`, and update the `available`, `totals`, `withoutSession` and `daily`
      descriptions ("first page only"). Verification: `tests/usage-sessions.mapper.spec.ts` gains a first page with and
      without `nextCursor` and a later-page body, and passes.
- [x] 3.5 In `usage-sessions.service.ts`, run the scope check first, at the request instant the window is resolved
      at, before the configuration check, throwing `BadRequestException` with the message array (the controller passes
      the decoded cursor). In `usage-sessions.service.ts`, add the later-page
      path of design.md D4: no schema read, the cursor's source and optional fields, the window ending at the cursor's
      `to`, the optional MCP count, `ownRowsAccepted = true`, and one `debug` line without the cursor (design.md D7).
      Verification: `tests/usage-sessions.service.spec.ts` and `tests/usage-sessions.service.rollup.spec.ts` gain "Later
      session pages" cases (exact calls per source with and without MCP, token fields kept, a failed MCP count, a `400`
      read as `unavailable`, `404` as `forbidden`, an empty rest, and no log line containing the cursor or an id).
- [x] 3.6 Controller integration and timing. Verification: `tests/user-usage-sessions.controller.integration.spec.ts`
      covers every `400` of "Usage sessions paging parameters" and "Usage sessions cursor" with no ADAS call (and the one
      with `ANALYTICS_URL` unset), and the example later page's shape. `tests/user-usage-sessions.timing.integration.spec.ts`
      shows a later page in two steps with MCP and in one without. Both pass.
- [x] 3.7 Update the Swagger text for `cursor`, `nextCursor` and the `400` list, run `npm run openapi` and
      `npm run openapi:check`, and extend `apps/chat-api/src/openapi/tests/user-usage-sessions-response.schema.spec.ts`
      for `cursor` and `nextCursor`. Verification: `openapi:check` passes. The generated `GetUserUsageSessionsRequest` has
      `cursor`, `limit` and `sort`, and `UserUsageSessionsResponseDto` has `nextCursor?: string`.
- [x] 3.8 Update `apps/chat-api/README.md` "Sessions" and "Two sources": how to page, what the cursor covers (window,
      budget, sort, the pinned end), the cost of a later page, the walk guarantees of design.md D3 (key sessions by
      `id`), that the cursor is opaque but not secret, and that a month or week rollover ends a walk. Verification:
      `npm run validate:docs` passes.

## 4. Whole-window walks on both sources

- [x] 4.1 In `tests/usage-sessions-sources.spec.ts`, add the walks of "Walking the window" and "Equal pages on both
      sources": 250 sessions with equal keys on page boundaries and one session of unpriced calls. Walk each of the six
      sorts with `limit` 100, and once with 37 then 200, through the real service on both sources. Each id must appear
      exactly once, in order, and the pages must be equal across sources. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions-sources.spec.ts` passes.
- [x] 4.2 Add the in-flight cases of "Walking the window": on the rollup, a session that gets a new call between pages
      in `latest_desc` is listed at most once; on the log, rows after the pinned `to` are not counted. Verification: the
      same spec file passes with these cases.

## 5. Integration check

- [x] 5.1 Run `npm exec nx run-many -- -t lint,test,typecheck -p chat-api` and
      `npm exec nx run-many -- -t lint,typecheck,build -p chat-api-client` (chat-api-client has no `test` target).
      Verification: all targets pass. Record any target that could not run.
- [ ] 5.2 Run `npm run openapi:check`, `npm run validate:docs`, `npm run validate:specs`, `npm run spec:impact`, and once
      `npm run verify:full`. Verification: all pass. `spec:impact` lists only `user-usage-history`, which this change's
      delta covers.
- [ ] 5.3 On dev with the rollup, if a month with more than 100 sessions is available: walk it with the default sort and
      with `spend_desc`, and record each page's timing and call count in the local note only. Verification: the note has
      the figures, or says why the run was not possible. Nothing from it goes into tracked files.
- [ ] 5.4 Run the `code-review-and-quality` review on the branch, including its existing-spec conformance gate, and fix
      what it blocks. Verification: the review reports no blocking finding.

## Workflow follow-up

- Show the user the diff and the local dev note. Push and open a PR only after their explicit go-ahead.
- Archive the change with `/opsx:archive` after the PR is merged.
- Follow-up outside this change: ask ADAS for a timestamp-difference function, then add `duration_asc` and
  `duration_desc` as an additive sort.
- Follow-up outside this repository: the portal's "Load more" on a budget's Sessions tab.
