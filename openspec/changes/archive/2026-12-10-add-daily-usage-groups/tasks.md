# Tasks

The slicing is vertical. Group 1 ships `daily[].byClient` on the history route end to end (document, mapper, service,
DTO, generated client, README). Group 2 does the same for `daily[].durationMs` on the sessions route. Each group is
releasable on its own, and neither depends on the other. Group 3 is for integration checks only.

Commands follow the `lean-verification` skill. Each task's red/green loop is
`npm run test:file -- <workspace-relative-path>`. Run `npm run verify:changed` once per finished group and
`npm run verify:full` once at the end. Run Nx tests with `NX_LOAD_DOT_ENV_FILES=false`, so that a developer-local
`apps/chat-api/.env.local` cannot break unrelated specs. Before the first code task, read `apps/chat-api/AGENTS.md`
(§5 DTOs, §11 Testing) and `.claude/rules/nestjs-best-practices.md`.

Constraints for every task:

- Relative imports stay extensionless. Tests stay in `apps/chat-api/src/usage-history/tests/`, and the OpenAPI schema
  tests in `apps/chat-api/src/openapi/tests/`.
- Nothing under `libs/chat-api-client` is edited by hand.
- Every existing document stays byte-identical: Q1–Q7 and S1–S4 in user scope and every budget mode. A golden file
  gains keys, and no existing key changes.
- The own-rows predicate stays right after the window bounds in every new filter.
- Work stays on branch `feat/add-daily-usage-groups`. Nothing is pushed and no PR is opened without the user's
  go-ahead.

## 1. History: each day's spend per client (design.md D1–D3, D7)

- [x] 1.1 Add Q8 to `apps/chat-api/src/usage-history/queries/usage-history.queries.ts` (D1):
  - `DAILY_TOP_CLIENT_COUNT`, `DAILY_CLIENT_SPLIT_LIMIT` and `buildDailyClientSplitQuery(window, clients, budget)`.
  - `unknown` expands to `''` and `'unknown'` in the `in` list.
  - It throws for zero or more than 10 clients.
  - Extend the header comment to name Q8 and cite this change's design (D1).

  Add `dailyClientSplit` (clients `chat`, `unknown`, `claudecode`) to `user` and `model` in
  `tests/usage-history.queries.golden.json`, and add the root modes' document to the root-breakdown tests. In
  `tests/usage-history.queries.spec.ts`, check:
  - the spec's "The per-day client document" shape;
  - the own-rows predicate at `filter.args[2]`, then the scope and price conjuncts, then the `in` list last;
  - the same document in `model`, `root` and `root_nested`;
  - the 1–10 bound;
  - no user literal;
  - every pre-existing golden key unchanged.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts` passes.

- [x] 1.2 Add the daily client split to `apps/chat-api/src/usage-history/usage-history.mapper.ts` (D2):
  - `OTHER_CLIENT`, `selectTopClients` and `mapDailyClientSplit`.
  - `UsageHistorySources.clientSplit` becomes `clientBreakdown` (`{ clientSplit, dailyClientSplit?, listed }`).
  - `buildAvailableHistory` writes `daily[].byClient`, with the remainder `other` taken from Q1's day total, and sets
    it together with `byClient` or not at all.

  Extend `tests/usage-history.mapper.spec.ts` with:
  - a day with no usage (`{}`);
  - zero keys omitted;
  - ≤ 10 clients with no `other`, and an enrichment `other` listed by name;
  - 12 clients folding into `other`, with the enrichment `other` folded;
  - `''` and `unknown` cells summed into `unknown`;
  - an `other` floored at zero when Q8 exceeds Q1;
  - values adding up to the day's `spend`;
  - an unrequested client, a day outside the window and a malformed cell each throwing `UsageHistoryMappingError`;
  - no `byClient` anywhere when the breakdown is absent.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.mapper.spec.ts` passes.

- [x] 1.3 Turn `queryClientSplit` into `queryClientBreakdown` in
  `apps/chat-api/src/usage-history/usage-history.service.ts` (D3). It never rejects. It sends Q8 only when Q4 lists a
  client. A Q8 failure is one `warn` and omits the whole breakdown. A malformed Q4 row still makes the history
  `unavailable`.

  Extend `tests/usage-history.service.totals.spec.ts` (call count and order: seven in user scope, Q8 sent after Q4
  beside Q3) and `tests/usage-history.service.budget.spec.ts` (Q8 in budget scope and in each breakdown mode, nine
  calls with `root_nested`). Extend `tests/usage-history.service.availability.spec.ts`:
  - Q8 rejected with `503`, with `400` and with a timeout: `available: true`, no `byClient`, one `warn`;
  - Q4 with no row: no Q8, `byClient: []`, every day `{}`;
  - a malformed Q8 row: `unavailable`;
  - discovery without the enrichment: no Q4 and no Q8;
  - every existing error path unchanged.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.service.totals.spec.ts
  apps/chat-api/src/usage-history/tests/usage-history.service.budget.spec.ts
  apps/chat-api/src/usage-history/tests/usage-history.service.availability.spec.ts` passes.

- [x] 1.4 Document `byClient` on `UsageHistoryDailyEntryDto` in
  `apps/chat-api/src/usage-history/dto/user-usage-history-response.dto.ts` with `@ApiPropertyOptional`, as an object
  with number `additionalProperties`. The description covers the keys, `other`, and presence with the top-level
  `byClient`. Extend the `available` description. Extend
  `apps/chat-api/src/openapi/tests/user-usage-history-response.schema.spec.ts` and the history case of
  `tests/user-usage-history.controller.integration.spec.ts`: a mocked Q8 answer appears as `daily[].byClient` over
  HTTP, and Q8 carries the bearer token and the own-rows predicate.

  Verification: `npm run test:file -- apps/chat-api/src/openapi/tests/user-usage-history-response.schema.spec.ts
  apps/chat-api/src/usage-history/tests/user-usage-history.controller.integration.spec.ts` passes.

- [x] 1.5 Regenerate the client: `npm run openapi`, then `npm run openapi:check`. Build and lint `chat-api-client`
  (`npm exec nx run-many -t build,lint -p chat-api-client`). Verify that the diff of `libs/chat-api-client` adds only
  `byClient?: { [key: string]: number }` to `UsageHistoryDailyEntryDto`.

- [x] 1.6 Update the usage history notes in `apps/chat-api/README.md`: `daily[].byClient`, its top 10 plus `other`, its
  presence with `byClient`, Q8 among the step-3 queries, and the new call counts. Run `npm run validate:docs`.
  Then run `npm run verify:changed` once for the group.

## 2. Sessions: each day's time in sessions (design.md D4–D7)

- [x] 2.1 Add S5 to `apps/chat-api/src/usage-history/queries/usage-history.queries.ts` (D4):
  - `SESSION_DAY_BOUNDS_PAGE_SIZE`, `SESSION_DAY_BOUNDS_MAX_PAGES`, and a private `pageAt(offset, limit)` (leave
    `page(limit)` untouched);
  - `buildSessionDayBoundsQuery(window, budget, pageIndex)`, which throws outside `[0, 5)`;
  - the header comment extended for S5.

  Add `sessionDayBounds` (page 0) and `sessionDayBoundsPage1` to `user` and `budget` in
  `tests/usage-sessions.queries.golden.json`. In `tests/usage-sessions.queries.spec.ts`, check:
  - S5's filter equals S3's;
  - the select, group and sort of the spec's "The day-bounds document";
  - pages differ only in `offset`;
  - the page-index bounds;
  - every existing golden key unchanged.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.queries.spec.ts` passes.

- [x] 2.2 Add `mapSessionDayBounds(bodies, window)` and the page check in
  `apps/chat-api/src/usage-history/usage-sessions.mapper.ts` (D5, D6). Extend `mapSessionDaily` with the durations
  map. Add `sessionDayBoundsPageCount(daily)` (`n === 0 ? 0 : floor(n / 1000) + 1`).

  Extend `tests/usage-sessions.mapper.spec.ts` with:
  - spans summed over sessions (the spec's `3000500` case);
  - one request giving `0`;
  - a session across midnight counting `480000` and `1800000`, with the gap on neither day;
  - days without rows reading `0`;
  - rows spread over two pages;
  - a duplicate pair, an instant off its row's day, `first > last`, an empty session id and a full last page each
    throwing `UsageHistoryMappingError`;
  - page counts for 0, 600, 999, 1000, 2300 and 4999 pairs.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.mapper.spec.ts` passes.

- [x] 2.3 Send S5 in `apps/chat-api/src/usage-history/usage-sessions.service.ts` (D5). After S1–S3, compute the page
  count. At ≥ 5000 pairs log one `error` line with the count and the limit and answer `unavailable`, with no page
  sent. Otherwise send every page in one `Promise.all` beside S4. Report S5 failures with `ownRowsAccepted = true`.

  Extend `tests/usage-sessions.service.spec.ts`:
  - no session: no S5, every `durationMs: 0`;
  - 600 pairs: one page beside S4;
  - 2300 pairs: three pages at offsets 0, 1000 and 2000;
  - 5000 pairs: `unavailable`, no S5 sent, one `error` line;
  - a full last page: `unavailable`;
  - S5 answered `503` or `400`: `unavailable`, never `forbidden`;
  - S4's optional failure handling and every existing error path unchanged.

  Extend `tests/user-usage-sessions.timing.integration.spec.ts` with the S5 page counted in the analytics phase.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.service.spec.ts
  apps/chat-api/src/usage-history/tests/user-usage-sessions.timing.integration.spec.ts` passes.

- [x] 2.4 Document `durationMs` on `UsageSessionsDailyEntryDto` in
  `apps/chat-api/src/usage-history/dto/user-usage-sessions-response.dto.ts` with `@ApiProperty({ type: 'integer',
  minimum: 0 })`. The description says it is the first-to-last span per day, covers every session, and includes
  pauses. Extend `apps/chat-api/src/openapi/tests/user-usage-sessions-response.schema.spec.ts` and
  `tests/user-usage-sessions.controller.integration.spec.ts`: `durationMs` appears over HTTP, and the S5 page carries
  the bearer token, the own-rows predicate and the budget literals.

  Verification: `npm run test:file -- apps/chat-api/src/openapi/tests/user-usage-sessions-response.schema.spec.ts
  apps/chat-api/src/usage-history/tests/user-usage-sessions.controller.integration.spec.ts` passes.

- [x] 2.5 Regenerate the client: `npm run openapi`, then `npm run openapi:check`. Build and lint `chat-api-client`.
  Verify that the diff adds only `durationMs: number` to `UsageSessionsDailyEntryDto`.

- [x] 2.6 Update the sessions notes in `apps/chat-api/README.md`: `daily` now carries `durationMs`, it covers every
  session, and S5's paging, the 5000-pair limit and the call counts. Run `npm run validate:docs`, then
  `npm run verify:changed` once for the group.

## 3. Integration checks

- [x] 3.1 Run `npm exec nx run-many -t lint,test,typecheck -p chat-api` (with `NX_LOAD_DOT_ENV_FILES=false`), then
  `npm run validate:specs`, `npm run spec:impact`, `npm run validate:docs` and `openspec validate add-daily-usage-groups
  --strict`. Record the results.
- [x] 3.2 Run `npm run verify:full` once. In the implementation report, list what was not run: a live ADAS (row
  counts, S5 page count and query cost on a busy month, NULL client cells), the published client, and
  `release-1.4`.

## 4. Review fixes (design.md D1, D3–D6)

The review of the finished change found four issues. These tasks supersede the page-index S5 of 2.1–2.3.

- [x] 4.1 Read S5 by ranges of whole UTC days, never by offset (D4, D5). `buildSessionDayBoundsQuery(range, budget)`
  takes the range's bounds and always asks for 1000 rows at offset 0. `planSessionDayBounds` packs dates into ranges
  of at most 999 pairs from S3, at most 5. A date of 1000 pairs, or more ranges, answers `unavailable` with one
  `error` line and no read. `mapSessionDayBounds` takes `{ range, body }` reads and rejects a full read or a row
  outside its range. Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.queries.spec.ts
  apps/chat-api/src/usage-history/tests/usage-sessions.mapper.spec.ts apps/chat-api/src/usage-history/tests/usage-sessions.service.spec.ts`.
- [x] 4.2 Send one Q8 literal per listed client, `unknown` as `''`, so a month always fits 310 rows (D1).
  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts`.
- [x] 4.3 Map and rank Q4 once in `queryClientBreakdown`, and pass `{ byClient, top, dailyClientSplit? }` to the
  mapper. A malformed Q4 row resolves to its mapping error, which `getUsageHistory` rethrows (D3). Add a service test
  with 12 clients that checks Q8's `in` list. Verification: `npm run test:file --
  apps/chat-api/src/usage-history/tests/usage-history.mapper.spec.ts
  apps/chat-api/src/usage-history/tests/usage-history.service.availability.spec.ts`.
- [x] 4.4 Map S3 once into `{ date, sessions }` and let `buildAvailableSessions` add `durationMs` (D5).
  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.mapper.spec.ts`.
- [x] 4.5 Update the spec ("Time in sessions is read in ranges of whole days", the fixed queries, bounded work and
  unavailable states), the golden files, the README and design D1 and D3–D6. Then run `npm run validate:specs`,
  `npm run validate:docs`, `npm run verify:changed` and `npm run verify:full`.

## Workflow follow-up

- Show the diff and ask before any commit, push or PR. The commit carries no Claude attribution.
- After merge, decide separately whether to cherry-pick to `release-1.4`.
- Archive the change with `opsx:archive` after review.
