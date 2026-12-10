# Design

## Context

See proposal.md (Why, Problem) for the motivation. Requirements are in the specs delta
(`specs/user-usage-history/spec.md`). What follows is the state on `development` at `2cd95a716` that shapes the
approach.

- **History documents** (`apps/chat-api/src/usage-history/queries/usage-history.queries.ts`):
  - Q1 `buildDailyTotalsQuery` gives the day totals.
  - Q2 `buildModelRankingQuery` ranks the models.
  - Q3 `buildDailyTopModelsQuery` takes 1–`TOP_MODEL_COUNT` (10) ranked names as an `in` list of string literals and
    asks for `DAILY_TOP_MODELS_LIMIT` (310) rows.
  - Q4 `buildClientSplitQuery` groups `CLIENT_TYPE_FIELD` as `usage_client`, sorted by numeric spend, and asks for
    `CLIENT_SPLIT_LIMIT` (100) rows.
  - Every document filters on the window bounds, `OWN_ROWS_PREDICATE` and `countedScope(budget)`, in that order. In
    user scope `countedScope` is the root span with `total_price` not null. In budget scope it is the three budget
    predicates with `deployment_price` not null.
- **History mapper** (`usage-history.mapper.ts`):
  - `selectTopDeployments` takes the top 10 when more exist, and drops a real deployment named `other` into the
    remainder.
  - `buildAvailableHistory` builds each day's `other` as `remainder(dayTotal, listed)`, which is floored at zero
    because a later query may see rows ingested after an earlier one.
  - `mapClientSplit` merges a null or empty client cell into `unknown` (`parseClientName`) and sorts by spend, then
    requests, then name.
  - A malformed row of Q3 or Q4 throws `UsageHistoryMappingError` inside `buildAvailableHistory`. The history then
    answers `unavailable`.
- **History service** (`usage-history.service.ts`): `queryClientSplit` waits for schema discovery and sends Q4 only
  when `discoverUsageSchema` reports the enrichment `exposed`. It never rejects: a query failure is a `warn` and
  `undefined`, and the history leaves `byClient` out. Step 3 (Q3, Q5, Q6) starts after Q1 and Q2.
- **Sessions documents:**
  - S3 `buildSessionDailyQuery` filters on the bounds, own rows, `pricedModelScope(budget)` and `HAS_SESSION_ID`
    (`client_session_id ne ''`), groups by `usage_day`, and counts distinct session ids, at most 31 rows.
  - S1 already reads `to_string(min(request_time))` and `to_string(max(request_time))` per session.
  - `mapSessionPage` parses those cells with `parseRequestTime`, which truncates to milliseconds and returns a `Date`,
    and checks `first ≤ last` and the window.
- **Sessions service** (`usage-sessions.service.ts`): it sends S1–S3 together and S4 after them. Every failure goes
  through `reportQueryFailure(…, ownRowsAccepted = false)`, so a `400` to any of them reads as `forbidden`.
- **ADAS** (epam/ai-dial-analytics `development` at `e19b3ce`, after 0.24.0):
  - `minus` requires numeric operands (`ExprTranslator.arithmetic` → `requireNumeric`). The function catalog
    (`QueryFunctionCatalog`) has `date_add`, `date_sub`, `date_trunc` and `date_bin`, but no epoch or difference
    function.
  - A structured query aggregates one level deep. There is no `having` and no nested aggregate.
  - An offset page has a 0-based `offset` (any non-negative value) and a `limit` of at most 1000. Each query runs on
    its own snapshot; ADAS keeps no snapshot across queries.
  - Under `join_use_nulls = 0` an unmatched enrichment column reads `''`, not NULL (sessions change, Context).

## Goals / Non-Goals

**Goals:**

- Two additive fields, each read from constant documents. Every existing document stays byte-identical: the golden
  files prove it.
- Each route keeps three sequential steps. Every new page is bounded and sized before it is sent.
- No new schema check. Q8 names only `CLIENT_TYPE_FIELD`, which Q4 already needs. S5 names only S3's columns.

**Non-Goals:**

- Folding `byClient`'s window entries to 10. The top level keeps listing up to 100 client types. Only the daily
  split folds.
- Moving the mapping of Q4 out of `buildAvailableHistory`, or changing what a malformed Q4 row does.
- Reading time in sessions anywhere but the daily series.

## Decisions

### D1. Q8, the per-day client split: one constant document over the 10 top-ranked clients

New in `usage-history.queries.ts`, beside Q4:

- `DAILY_TOP_CLIENT_COUNT = TOP_MODEL_COUNT` (10) and
  `DAILY_CLIENT_SPLIT_LIMIT = DAILY_TOTALS_LIMIT * DAILY_TOP_CLIENT_COUNT` (310).
- `buildDailyClientSplitQuery(window, clients, budget)`:
  - It throws unless `1 ≤ clients.length ≤ DAILY_TOP_CLIENT_COUNT`, as Q3 does.
  - Filter: `windowFilter(window, countedScope(budget), { op: 'in', args: [field(CLIENT_TYPE_FIELD), array] })`.
  - Select: `DAY_SELECT`, `{ expr: field(CLIENT_TYPE_FIELD), as: CLIENT_ALIAS }`, `spendSelect(priceField(budget))`
    and `REQUESTS_SELECT`.
  - `group_by: [DAY_ALIAS, CLIENT_ALIAS]`, sorted by `usage_day` asc then `usage_client` asc, with
    `page(DAILY_CLIENT_SPLIT_LIMIT)`.
- The `in` list holds one string literal per listed name, in rank order, with `unknown` sent as `''`, the value an
  unmatched row reads. The recommended catalog's `client_type` always yields a label, with `'other'` as its fallback,
  and never `'unknown'`. One literal per name keeps Q8 at one group per client and day, so 310 rows always hold a
  month. A literal `unknown` label, which only a custom catalog could produce, counts in the day's `other`, as a NULL
  would.
  - `in` never matches NULL. Under `join_use_nulls = 0` the enrichment column reads `''` on an unmatched row, so NULL
    does not occur in practice. A NULL cell would fall into the day's `other`, or out of the split when there is no
    remainder, as Q3's `in` behaves for models (Risks).
- The breakdown mode does not change Q8. It groups by client, not by `groupField`.

Alternatives:

- No `in` and no cap: 31 × up to 100 client rows can pass 1000.
- An `if(not_empty(client), client, '')` group key, to fold NULL: it changes no observable figure today, and it adds
  a function to a filter position no document uses yet.
- Every Q4 name in the `in` list: same row bound problem as no `in`.

### D2. Choosing the listed clients and folding `other`

New in `usage-history.mapper.ts`:

- `OTHER_CLIENT = 'other'`.
- `selectTopClients(entries)` works on `mapClientSplit`'s output, which is already sorted:
  - With at most 10 entries, all of them are listed and `hasOther` is false. An enrichment label `other` is listed by
    name.
  - Otherwise the first 10 entries whose `client !== OTHER_CLIENT` are listed and `hasOther` is true, so the
    enrichment's own `other` lands in the remainder.
  - This matches `selectTopDeployments` outside a root mode. The enrichment's `other` already means "another client",
    so the remainder keeps that meaning.
- `mapDailyClientSplit(body, dates, listed)`: a day outside the window, a client not requested, or a malformed spend
  or count cell throws `UsageHistoryMappingError`, as `mapDailyTopModels` does. A cell of `''` or `unknown` adds to
  `unknown`.
- In `buildAvailableHistory`, each day's `byClient` follows the `byModel` loop:
  - each listed client with non-empty usage that day;
  - then, if `hasOther`, `remainder(dayTotal, sum of the listed clients that day)` as `other` when not empty.
  - `dayTotal` is Q1's, the same rows Q4 sums, so `byClient` adds up to the day's `spend`.
- `byClient` and every `daily[].byClient` are set together, or neither is.

### D3. Service flow: Q8 rides on the client split's optional path

`queryClientSplit` becomes `queryClientBreakdown` and still never rejects:

1. Discovery and Q4 work as today. A query failure is a `warn` and `undefined`.
2. Map Q4 once with `mapClientSplit`, then rank it once with `selectTopClients`. A malformed row resolves to its
   `UsageHistoryMappingError`, without Q8. `getUsageHistory` rethrows it inside its `try`, so the history answers
   `unavailable` as it does today. The wrapper never holds a rejected promise that could go unhandled while Step 2
   fails.
3. With no listed client (Q4 returned no row), return `{ byClient: [], top }`. Every day reads `byClient: {}`.
4. Otherwise send Q8 for `top.listed`. A query failure is one `warn` (`client breakdown omitted, its per-day query
   failed with …`) and `undefined` for the whole breakdown, so the top level is left out too.

`UsageHistorySources.clientSplit` becomes a `clientBreakdown` of `{ byClient, top, dailyClientSplit? }`: the mapper
reads the ranking the service sent Q8 for and never recomputes it. Q8 starts as soon as Q4 answers, so it runs during
Step 3 beside Q3, Q5 and Q6. The route stays at three steps and gains one call (7, 8 with `root`, 9 with
`root_nested`).

### D4. S5, the per-day session bounds: one constant document per range of whole days

New in `usage-history.queries.ts`, beside S3:

- `SESSION_DAY_BOUNDS_LIMIT = 1000` and `SESSION_DAY_BOUNDS_MAX_RANGES = 5`.
- `buildSessionDayBoundsQuery(range, budget)`:
  - Filter: S3's, `windowFilter(range, pricedModelScope(budget), HAS_SESSION_ID)`, with the range's own bounds. So
    `sessions` and `durationMs` count one set of rows.
  - Select: `DAY_SELECT`, `SESSION_ID_SELECT`, `to_string(min(request_time))` as `usage_first_request` and
    `LATEST_REQUEST_SELECT`, the same expressions S1 uses.
  - `group_by: [DAY_ALIAS, SESSION_ID_ALIAS]`, sorted by `usage_day` asc then `usage_session_id` asc.
  - `page(SESSION_DAY_BOUNDS_LIMIT)`, always at offset 0. The documents of one request differ only in timestamp
    literals, which the fixed-query rule already allows.

Why not the alternatives (proposal, Alternatives considered):

- Server-side subtraction needs a numeric timestamp or `date_diff`, and a nested aggregate. ADAS has neither.
- Summing the 100 listed sessions misses the rest.
- The `sessions_rollup` has no day.
- Offset pages over the whole window, the first implementation. Each page is a query on its own snapshot. A pair that
  appears between two parallel reads before a page boundary shifts every later offset by one. That makes a pair read
  twice, and the answer `unavailable`, or skipped, and `durationMs` silently short, if the later offset was read first.
  Ranges of whole days hold disjoint dates, so no read depends on another.

The smallest ADAS change that would remove the per-pair read is `date_diff(unit, a, b)`, or `minus` over two
timestamps, together with a two-level aggregate. That is recorded as a follow-up, not proposed here.

### D5. Ranges planned from S3, read in Step 3

- After Step 2, the daily series gives each date's (day, session) pairs: S3's count of distinct session ids for that
  date, for the same filter.
- `planSessionDayBounds(daily, window)` packs consecutive dates into a range while its pairs stay at most 999,
  starting at the first date with a session. Empty dates after it join the current range. Each range is clipped to the
  request window. Capacity 999, one below the page, means a range that comes back full has rows that arrived after S3,
  never an exact fit.
- A date with 1000 or more pairs, or more than `SESSION_DAY_BOUNDS_MAX_RANGES` ranges: the service logs one `error`
  line giving the pair count and the limit and answers `unavailable` before any range is read. The shared
  `describeError` logs only an error's name, so the count cannot travel in an error class.
- Otherwise every range is read in one `Promise.all` beside S4, which needs S1's ids. The route keeps three steps and
  makes at most 1 + 3 + 1 + 5 = 10 calls. Without a session, no range is read.
- A full range throws `UsageHistoryMappingError`.
- Errors of S5 go through `reportQueryFailure(…, ownRowsAccepted = true)`, because S1–S3 have already run the
  own-rows filter, so a `400` to S5 reads as `unavailable`, not `forbidden`. The service gives Step 3's required part
  its own `try`, keeping S4's optional handling as it is.
- S3 is mapped once into `{ date, sessions }` entries. `buildAvailableSessions` adds `durationMs` from the S5 sums, so
  the planner, the log line and the response read one parse.

Alternatives:

- Read the first range with S1–S3. It saves nothing in the common case, because Step 3 runs anyway for S4. It costs a
  query when there is no session. It also breaks the existing scenario "No MCP call without its columns" (four calls in
  two steps).
- Read ranges one after another: up to five sequential round trips.
- Answer a partial `durationMs` when the pairs do not fit: the route's rule is all or nothing.

### D6. Summing the spans

`mapSessionDayBounds(reads)` returns `Map<date, number>` from `{ range, body }` reads:

- `readRows` of each read. A full page is malformed (D5).
- `parseDay(row[DAY_ALIAS], range.dates)` and `parseName(row[SESSION_ID_ALIAS], 'session id')`, so a row of a date
  outside its range is malformed.
- `parseRequestTime` of both instants. Each must lie inside the range and on the row's own UTC date
  (`toISOString().slice(0, 10) === date`), with `first ≤ last`. A (date, session) pair seen twice is malformed.
- `durationMs += last.getTime() - first.getTime()`.
- The largest possible sum is 5 × 999 pairs × 86 400 000 ms, about 4.3 × 10¹¹, well inside `Number.MAX_SAFE_INTEGER`.

A session across midnight has one row per day, and each row's span stays inside its day, so the gap across midnight
counts on neither day.

### D7. DTOs and the generated client

- `UsageHistoryDailyEntryDto.byClient?: Record<string, number>`, documented with `@ApiPropertyOptional({ type:
  'object', additionalProperties: { type: 'number' }, … })`. The description states the key rule, the fold into
  `other`, and that it is present exactly when the top-level `byClient` is.
- `UserUsageHistoryResponseDto.available`'s description adds "`daily[].byClient` with `byClient`".
- `UsageSessionsDailyEntryDto.durationMs!: number`, documented with `@ApiProperty({ type: 'integer', minimum: 0, … })`.
  The description says it covers every session, not only the listed ones, and that it is the first-to-last span per
  day, pauses included.
- `npm run openapi` regenerates `libs/chat-api-client`. The schema specs (`apps/chat-api/src/openapi/tests/*.schema.spec.ts`)
  gain the two properties.
- Required versus optional follows each body's own rule. The sessions body is all or nothing, so `durationMs` is
  required. The history's client split is optional as a whole (enrichment, Q4 or Q8 failure), so its per-day half is
  optional the same way.

### D8. Authorization, caching, flags

Both routes are unchanged. They sit behind the global session guard and need no role. The own-rows predicate is on
every new document. They stay `private, no-store` with no server cache, and are not gated by a feature flag.

## Risks / Trade-offs

- **[S5 cost on a busy month]** Each range runs a GROUP BY over one user's priced rows of its dates. → The ranges are
  known before sending and capped at 5. In practice there is 1 (under 1000 session-days). A live ADAS check of row
  counts and timing on a busy month is an open verification item. If it is too slow, the ADAS follow-up of D4 replaces
  the ranges with one row per day.
- **[`unavailable` when the pairs do not fit]** A date with 1000 sessions, or a month that needs more than 5 ranges of
  at most 999 pairs (between about 3000 and 5000 session-days, by how the dates pack), loses the whole sessions body,
  not just `durationMs`. → The route's all-or-nothing rule, one `error` line naming the count, and a constant the
  implementation can raise after the live check.
- **[Ingestion between S3 and S5]** Rows arriving between the reads can add pairs to a range. → A range planned below
  the page absorbs them until it fills, and a full range is `unavailable`, never a silent cut. Because the ranges hold
  disjoint dates, a new pair can neither be read twice nor push another pair out of its read. A smaller skew can make
  a day's `durationMs` include a session that `sessions` does not yet count. The two can differ by the rows ingested
  in between, as Q1 and Q3 already may.
- **[Ingestion between Q1 and Q8]** A day's listed clients can exceed Q1's total. → `remainder` floors `other` at
  zero, as for models.
- **[NULL client cell]** Not produced under `join_use_nulls = 0`. If an installation produced it, those rows would
  count in `other` (or nowhere per day without a remainder), while the top level counts them in `unknown`. → Named in
  the DTO description and the README. It is checked against a live ADAS as part of the open item.
- **[Not checked against a live ADAS]** A `group_by` on an enrichment field over a range of days, and a string `in`
  list with `''`, come from ADAS's source, not from a run. → Every failure is typed (`warn` and omit for Q8, `unavailable`
  for S5). The implementation report says whether a live ADAS was used.

## Migration Plan

Deploy chat-api. No configuration, environment variable, migration or ADAS change is needed. Rollback: revert the
commit and rerun `npm run openapi`. Older generated clients ignore the new fields.

Release: `development` only. A cherry-pick to `release-1.4` is a separate decision after the merge. It would need
#10105 and #10172 there first.

## Open Questions

- Whether `SESSION_DAY_BOUNDS_MAX_RANGES = 5` holds up on a busy month under ADAS's query timeout. Changing it would
  change one constant and the number in "Time in sessions is read in ranges of whole days", not the approach or the
  tasks.
