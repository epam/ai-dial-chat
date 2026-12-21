# Design

## Context

See proposal.md (Why, Problem). The relevant current state:

- **Documents.** `apps/chat-api/src/usage-history/queries/usage-history.queries.ts` builds every history, totals and
  sessions document on `USAGE_LOG_ENTITY`. The history sends Q1 `buildDailyTotalsQuery`, Q2 `buildModelRankingQuery`,
  Q3 `buildDailyTopModelsQuery`, Q5 `buildDailyUnattributedQuery`, Q4 `buildClientSplitQuery`, Q8
  `buildDailyClientSplitQuery`, Q6 `buildServedByQuery` and Q7 `buildTokenTotalsQuery`. The totals route sends T1
  `buildPaidSpendTotalsQuery` once per window. The sessions route sends S1–S5. Two golden files pin the documents
  byte for byte: `tests/usage-history.queries.golden.json` and `tests/usage-sessions.queries.golden.json`.
- **Scopes.** User scope counts priced root spans (`ROOT_SPAN_PREDICATE`, price `total_price`). Budget scope counts
  the budget's paid model rows at any depth (price `deployment_price`). Every document except S4 carries the
  priced-row conjunct (`countedScope`, `pricedModelScope`). Grouping comes from the budget: `groupField(budget)` and
  `isRootBreakdown(budget)` decide `deployment` or `root_deployment` and whether a null root is `unattributed`.
- **Discovery.** `usage-analytics.ts` reads one schema, `getEntitySchema(USAGE_LOG_ENTITY)`. `discoverUsageSchema`
  reports the client field, the budget columns, the root column and the missing token columns, and
  `missingTotalsColumns` reports the totals columns. In user scope, `UsageHistoryService.getUsageHistory` does not
  wait for discovery before Q1 and Q2. In budget scope it awaits discovery first. The totals service always awaits
  it.
- **Transport.** `DialAnalyticsClientService` creates each call's `AbortSignal.timeout(ANALYTICS_TIMEOUT_MS)` inside its
  fetch wrapper, so the timeout starts when the SDK call starts.
- **The rollup** (ADAS's reply of 2026-12-15). `user_usage_hourly` has columns `user_hash`, `hour` (UTC, a reserved
  word in ClickHouse), `root_deployment`, `deployment`, `client_type`, `budget_cost_object`, `budget_policy`
  (sensitive), `budget_outcome`, `spend` (= `sum(deployment_price)`), `requests` (top-level requests), `calls` (all
  calls, nested included), `prompt_tokens`, `cached_prompt_tokens`, `cache_creation_tokens`, `completion_tokens` and
  `reasoning_tokens`. Embedding calls are left out of the token columns. The `user_usage_rollup` pipeline refreshes it
  every 5 minutes. epam/ai-dial-analytics#131 fixes the refresh without changing the structure. Readers need `get` and
  `read` with the own-rows `rows` policy, plus `sensitive` for the budget columns.
- **Structured `fn`.** The SDK's `QueryFunctionArgConstraintsDto` example lists `day` and `hour` among the
  `date_trunc` units, and Q1 already sends `date_trunc('day', …)`. Whether ADAS quotes a field named `hour` in its
  generated SQL has not been checked on dev (Open questions, tasks 1.x).

## Goals / Non-Goals

**Goals:**

- One set of document builders for both sources. The log documents stay byte-identical (the existing goldens
  unchanged), and the rollup documents get their own golden file.
- The source is chosen per request from the caller's own schema, with no flag and no state across requests.
- Response DTOs, mapping and failure reasons are unchanged, except that `latestRequestAt` is optional on the rollup.
- At most 4 ADAS calls in flight per history or totals request.

**Non-Goals:**

- The sessions route, S1–S5 and its call pattern (a second change).
- Removing the log path, or caching the source decision across requests.
- New environment variables or metrics.

## Decisions

### D1. Read the rollup schema first, one request at a time

Each history and totals request reads `getEntitySchema('user_usage_hourly')` before anything else, through the same
`readDialAnalyticsData` / `handleDialAnalyticsFailure` path as `readUsageSchema`, then decides:

| Rollup schema read | Decision | Log line |
| --- | --- | --- |
| `200`, every required column listed (Rollup columns) | rollup path | `debug`: the source |
| `200`, a required column missing | log path | `warn`: `user_usage_hourly`, the missing columns, the period |
| `404` (`NotFoundException`): not imported, or no `get` grant | log path | `debug`: the source, and the transport's `answered 404` at `debug` (D11) |
| `401` / `403` | `forbidden`, no further call | `warn` with `FORBIDDEN_HINT` (`reportSchemaFailure`) |
| any other failure (`5xx`, timeout, network, unreadable body) | `unavailable`, no further call | `error` (`reportSchemaFailure`) |

Required columns depend on the route and the scope. The table is in the spec's "Rollup columns" requirement. Optional
columns (`client_type`, the three token columns) never choose the source. On the rollup they drop `byClient` or
`tokens` with the existing `warn` lines, now naming `user_usage_hourly`.

Alternatives:

- *Both schemas in parallel.* Rejected: one more ADAS call on every request, the rollup path included, to save one
  step only on the transitional log path.
- *`listEntities` first.* Rejected: it answers only whether the entity exists. The columns still need the schema read,
  so it would be two calls where one does.
- *Fall back to the log on any failed rollup schema read.* Rejected: a `5xx` or a timeout means ADAS is struggling, and
  the log scan is the heaviest read it has. Answering `unavailable` matches how the routes treat any other failure.
  The one behaviour change is that a user-scope history, which today survives a failed `dial_usage_log` schema read
  (dropping `byClient` and `tokens`), is unavailable when the rollup schema read fails. The log path keeps today's
  rule.
- *Cache the decision per process or per token.* Rejected: grants differ per caller, and the routes keep no
  server-side state today ("Not cached"). One schema read is cheap next to the queries.

### D2. A source descriptor in the builders

Add `UsageSource` to `usage-history.queries.ts`, with two constant instances, `LOG_SOURCE` and `HOURLY_SOURCE`. Every
history and totals builder takes a source in place of the hard-coded `USAGE_LOG_ENTITY`. The descriptor holds only
what differs:

| | `LOG_SOURCE` (today) | `HOURLY_SOURCE` |
| --- | --- | --- |
| entity | `dial_usage_log` | `user_usage_hourly` (`USAGE_HOURLY_ENTITY`) |
| window field | `request_time` | `hour` |
| user-scope conjuncts | `parent_deployment IS NULL`, `total_price IS NOT NULL` | `deployment <> ''` |
| budget-scope conjuncts | budget triple, `deployment_price IS NOT NULL` | budget triple, `spend IS NOT NULL` |
| totals conjuncts | `budget_outcome = 'paid'`, `deployment_price IS NOT NULL` | `budget_outcome = 'paid'`, `spend IS NOT NULL` |
| spend | `sum(total_price)` user, `sum(deployment_price)` budget | `sum(spend)` both |
| requests | `count()` | `sum(requests)` user, `sum(calls)` budget and totals |
| user-scope grouping | `deployment` (root spans) | `root_deployment`, root rules (D4) |
| row without a root | `root_deployment IS NULL` | `root_deployment = ''` (checked on dev, task 1.4) |
| client field | `usage_client_identity.client_type` | `client_type` |
| Q1 latest request | `to_string(max(request_time))` | none |
| Q7 sums | `sum(if(equals(event_kind,'embedding'),0,x))`, `deployment_price IS NOT NULL` | `sum(x)`, `spend IS NOT NULL` |

Aliases (`usage_day`, `usage_spend`, `usage_requests`, `usage_client`, `usage_spend_rank`, the token aliases) are the
same on both sources, so the mapper reads both without branching. The `"hour"` field is sent as
`{ "type": "field", "name": "hour" }`, and quoting is ADAS's job. If dev shows otherwise, only the descriptor changes.
The `usage_*` alias prefix keeps every alias different from a column name, so `sum(requests)` as `usage_requests` and
`sum(spend)` as `usage_spend` stay within ADAS's alias rule.

Sessions builders keep `USAGE_LOG_ENTITY` and take no source.

Alternative: a separate `usage-hourly.queries.ts` with its own eight builders. Rejected: it duplicates the top-N
guards, `in` lists, reserved-name handling and validation messages, and the two paths would drift. The descriptor
plus the unchanged log goldens catch any regression on the log path.

### D3. Counting on the rollup

`spend` is `sum(spend)` in every scope (question 2, decided 2026-12-15). Requests are `sum(requests)` in user scope,
which counts top-level requests as the log's root spans do. In budget scope and the totals they are `sum(calls)`,
because the budget's paid calls sit at any depth, as on the log. The two count columns are named constants
(`HOURLY_USER_REQUESTS_FIELD`, `HOURLY_PAID_CALLS_FIELD`).

`requests` and `calls` include calls without a price (seen on dev, task 7.3), so a priced-row conjunct on `spend` is
added where it is safe:

- **Budget scope, the totals and Q7: `spend IS NOT NULL`** (decided 2026-12-15). Their rows are the model calls
  themselves, so a row without `spend` holds only unpriced calls. On dev this made the compared budget, totals and
  token figures equal to the log's.
  A row groups many calls, so an unpriced call that shares a row with a priced one is still counted.
- **The whole history's other documents: no conjunct.** An application's own row has no `spend` but carries the request.
  On dev the conjunct dropped most of the user's requests. They test `deployment <> ''` instead (added in review,
  2026-12-16): most unattributed requests on dev reached no deployment and had no price, so the log never counted them.
  Checked on dev with one user: only requests without a price left the count, spend and tokens did not change, and
  `unattributed` remained only on days with spend of rows without a root.

Until ADAS has a priced count, the whole history's `requests` therefore includes unpriced requests and is higher than
the log's. Question 3 (decided 2026-12-15) asks ADAS for one. If ADAS adds it, the count constants change. If ADAS
declines, the higher counts stay, as "Priced rows on the rollup" states (task 6.1).

`UsageSource` has no separate flag for this: the conjunct tests `paidSpendField` on both sources, and the log's
`total_price IS NOT NULL` is part of its `userScope`.

### D4. Grouping from the budget and the source

The grouping is `groupingOf(budget, source)`, a `UsageHistoryBudgetBreakdown` (its three members already name the
three groupings, so no second enum is added):

- log path, user scope: `Model` on `deployment` (today's behaviour);
- log path, budget scope: the configured `ANALYTICS_BUDGET_BREAKDOWN`;
- rollup path, user scope: `Root`;
- rollup path, budget scope: the configured breakdown.

`groupField`, `isRootBreakdown`, `isRootNestedBreakdown`, `rankDeployments`, `selectTopDeployments`,
`needsUnattributedQuery`, the Q5/Q6 guards and `buildAvailableHistory` take the source beside the budget, as a
required argument, so a forgotten source cannot silently read the log (changed in review, 2026-12-16). The scope conjuncts still come from `budget`. On the rollup, the user scope therefore gets the root rules:
reserved names, and Q5 for rows whose `root_deployment` is null. The log path's behaviour does not change, and its
goldens prove it.

### D5. `latestRequestAt` on the rollup

`HOURLY_SOURCE` has no latest-request column. `buildAvailableHistory` sets `latestRequestAt` only when the daily
totals carry one (`latestRequestOf` runs only for the log source), so the field is left out on the rollup
(question 4, decided 2026-12-15). The DTO description in `dto/user-usage-history-response.dto.ts` adds "and when the
history is read from the hourly rollup". `npm run openapi` regenerates `libs/chat-api-client/openapi.json`. The
operation and the generated types do not change.

### D6. Windows on whole hours

The window literals are the same instants as today. Only the field changes (`hour >= from AND hour < to`). For the
current window, `to = now` is later than the start of the current hour, so the current hour's row is included. For
the previous totals window, `to` usually falls inside an hour, and that hour's row is included whole. ADAS's own SQL
(`"hour" < now() - INTERVAL '1' MONTH`) makes the same choice. Rounding `to` down instead would drop up to 59 minutes
of the previous period, which is the same size of error in the other direction, so the code stays without a rounding
step. The day bucket is `to_string(date_trunc('day', field('hour')))`. ClickHouse renders it as `DateTime`
(`YYYY-MM-DD 00:00:00`), which `DAY_PATTERN` already accepts.

### D7. A per-request call limiter

Add `createAnalyticsCallLimiter(limit)` to `usage-analytics.ts`: a FIFO semaphore of about 20 lines with no new
dependency, and `ANALYTICS_REQUEST_CONCURRENCY = 4`. `UsageHistoryService` and `UsageTotalsService` create one per
request and route every ADAS call through it: the rollup and log schema reads and every `runUsageQuery`. The limiter
wraps the whole SDK call, and the fetch wrapper creates the timeout inside that call, so `ANALYTICS_TIMEOUT_MS` starts
only after a slot is acquired. A slot is released in `finally`, whatever the outcome.

Alternatives:

- *`mapWithConcurrency`* (`apps/chat-api/src/content-sources/content-sources-cache.service.ts`). Rejected: it maps one
  known list, while the history's calls are discovered step by step (Q8 after Q4, Q3/Q5/Q6 after Q2).
- *A process-wide semaphore.* Rejected: one user's eight-budget page would delay every other user, and ADAS's pool is
  shared by all BFF replicas anyway. The per-request cap is what was decided (question 6, 2026-12-15).
- *Another value.* Kept at 4 after the dev timings (task 7.4): the rollup was about twice as fast as the log for one
  month history and for a page of requests sent at once, and no call failed.
- *An environment variable.* Deferred: a constant is enough to tune on dev before merge. A variable can follow if
  environments need different values.

The sessions route does not use the limiter yet. Its own change adds it together with the S4 batches.

### D8. Rollup schema discovery

Add `readHourlySchema` and `discoverHourlySchema(schema, required)` next to the log discovery. `required` is the
request's column list, from `HOURLY_TOTALS_FIELDS` or `hourlyHistoryFields(budget)` in the queries module, so the
columns each route and scope needs live next to the documents that read them. The result lists the missing required
columns and whether `client_type` and each token column are listed. The log discovery functions do
not change. On the log path the services call them exactly as today, after the rollup read.

### D9. Documentation and the column check

`apps/chat-api/README.md`:

- **ADAS prerequisites, a new item.** Import `user_usage_hourly` and the `user_usage_rollup` pipeline from the
  recommended catalog. Grant `*` `get`/`read` on it with `rows` `user_hash = caller.user_hash()`. For budget histories,
  add `sensitive` and a `columns` allowlist that keeps the clearance to `budget_policy`, and if ADAS sets
  `SYNC_SENSITIVE_COLUMNS`, include the budget columns. Give both tables the same grants, so one portal page does not
  mix sources (Risks). Without the table, the routes read `dial_usage_log` as before.
- **"Columns each feature reads".** A second table for `user_usage_hourly` (the spec's Rollup columns), and a note
  that `latestRequestAt` is absent on the rollup.

`tests/usage-analytics-columns.spec.ts` parses that second table and checks it against the rollup documents, as it
does for the log table. `docs/architecture.md` describes the BFF's ADAS reads at domain level only, so no change is
expected. Task 7.5 confirms this.

### D10. Authorization, caching, flags

No new route, guard or role. Every call keeps the caller's own bearer token and the own-rows predicate, on both
sources. Responses stay `Cache-Control: private, no-store`, and the BFF keeps no cache. No `ENABLED_FEATURES` gate:
the source follows the caller's ADAS grants.

### D11. An expected `404` is not a transport warning

`DialAnalyticsClientService` logs every non-2xx answer at `warn`. Until an environment imports the catalog, every
history and totals request would therefore log one `answered 404` warning for the rollup schema read, about ten per
portal page on prod. The transport gains a per-call marker, the `X-Chat-Expected-Status` request header (a
comma-separated list of statuses). The fetch wrapper reads it, removes it before the call, and logs a named status at
`debug` with the same text. Mapping, timing and every other status are unchanged. Only `readHourlySchema` sets it,
to `404`.

A header is the only channel: the SDK builds a `Request` from the operation's init, so a custom init key never reaches
the wrapper, while headers do.

Alternatives (decided 2026-12-15): keep the `warn` (one per request on every environment without the rollup), or call
`listEntities` first (no `404`, but one more ADAS call on every request, permanently).

## Risks / Trade-offs

- [User-scope spend rises on the rollup (it now includes the `deployment_price` of every chain whose root had no
  `total_price`)] → Accepted behaviour change (question 2). Compare one user's month on dev before merge (task 7.3),
  and state it in the PR.
- [`requests`/`calls` count unpriced calls, seen on dev (task 7.3)] → Budget scope and the totals leave out rows without
  `spend` (D3), which leaves only unpriced calls that share a row with a priced one. The whole history's `requests`
  stays higher than the log's until ADAS has a priced count (question 3). The PR is marked as waiting for ADAS.
- [The rollup token sums include rows without a price, which Q7 leaves out on the log] → Q7 leaves out rows without
  `spend` (D3). On dev its sums then equal the log's.
- [The whole history's `byClient` moves spend between clients. Seen on dev (task 7.3): the log books a chain to its
  root's client, the rollup books each call to the client of its own row, so a nested call can count under another
  client. The sum does not change] → Documented in the README. ADAS can be asked for the root's client type later.
- [A granted but unfilled rollup reads as no usage, `available: true` with zeros] → The README asks to grant it only
  once it holds the current and the previous month.
- [The rollup stores a missing root as `''`, not NULL (seen on dev, task 1.4), so `IS NULL` would match nothing]
  → The rollup descriptor compares `root_deployment` with `''` in Q5 and the mapper reads `''` as "no root" on the
  rollup only. No `client_type = ''` row was seen on dev; Q8 still maps `unknown` to `''`, as on the log.
- [Unmerged rollup parts could be summed twice if ADAS does not read the entity `FINAL`] → `listEntities` reports
  `supports_final`, and an absent `final` reads `FINAL` exactly when it is true. Check that it is true for
  `user_usage_hourly` and that dev figures match the log (task 1.3). Otherwise add `final` to `UsageQuery` for the
  rollup only.
- [A portal page can mix sources: the whole history on the rollup, a budget history on the log (no `sensitive` on the
  rollup)] → Its banner then differs from the sum of its cards. One `warn` per request names the missing column, and
  the README asks for the same grants on both tables.
- [The rollup lags by up to 5 minutes, more until epam/ai-dial-analytics#131 ships] → Documented. The figures are
  usage summaries, not live counters.
- [Environments without the catalog still time out on month reads] → Expected: the fallback keeps today's behaviour,
  and the deployment docs make the catalog import the fix.
- [A user-scope history now fails when the rollup schema read fails] → D1. It fails only when ADAS itself fails, and
  the log path keeps today's tolerance.
- [The cap is per request, so it does not bound a page: a page that sends several requests at once can still have more
  ADAS calls in flight than ADAS's pool of 10 (seen on dev, task 7.4)] → The calls are short on the rollup, and none
  failed on dev. A bound per page needs the client to send fewer requests at once, or a shared limit (D7 says why not).
- [Cap 4 adds latency when the steps overlap (Q8 beside Q3/Q5/Q6)] → Small queries on the rollup. Measured on dev
  (task 7.4) and the constant tuned.

## Migration Plan

1. Merge to `development`. Each environment keeps today's documents until its catalog lists `user_usage_hourly` for
   the caller.
2. Per environment: import the recommended catalog (table and `user_usage_rollup` pipeline) and add the grants (D9).
   The next request reads the rollup, with no BFF restart.
3. Cherry-pick into `release-1.4` for a `1.4.x` the portal can pin (question 7, decided 2026-12-15). This is a
   separate step that needs explicit approval.
4. After prod reads the rollup: a separate portal step pins that BFF and lowers its adapter timeouts (80 s and 60 s)
   to about 30 s.

Rollback: revoke the grant on `user_usage_hourly` (or drop the table), and the environment is back on today's
documents with no deploy. Reverting the commit restores today's behaviour everywhere.

## Open Questions

Each has a decided answer either way. None changes the approach or the task list.

- Will ADAS add a count of priced top-level requests? `requests` and `calls` count unpriced calls (seen on dev). (ADAS
  follow-up, question 3.) Either way: D3.
- Will ADAS add the root's client type? (ADAS follow-up.) Either way: the `byClient` Risks entry.
- Do the rollup token columns of a priced row also hold tokens of unpriced calls? (ADAS follow-up.) Either way: D3.
- Which ADAS or catalog version ships the table and #131 on dev and prod? (ADAS follow-up, question 7.) This affects
  only the README's version line.
