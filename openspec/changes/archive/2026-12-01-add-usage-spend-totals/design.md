# Design

## Context

See proposal.md "Why" for the motivation and the specs delta for the behavior. This section lists only the state the
design builds on (`origin/development` at `869b705`, which includes epam/ai-dial-chat#10105).

- **Windows.** `apps/chat-api/src/usage-history/usage-period.ts`: `resolveUsageWindow(period, now)` returns
  `UsageWindow { from, to, dates }`, with `from` from the private `windowStart` and `to = now`. The queries read only
  `from` and `to`; `dates` feeds the daily series.
- **Queries.** `apps/chat-api/src/usage-history/queries/usage-history.queries.ts`: `windowFilter(window, budget,
  ...extra)` always emits `ge`, `lt`, `OWN_ROWS_PREDICATE`, then `scopePredicates(budget)` (root span, or the three
  budget predicates), then the extras. `spendSelect(budget)` and `priceField(budget)` choose `total_price` or
  `deployment_price` by scope. `REQUESTS_SELECT` is `count()`. All of these are private. The golden file
  `tests/usage-history.queries.golden.json` pins every history document byte for byte.
- **Mapper.** `apps/chat-api/src/usage-history/usage-history.mapper.ts` exports `readRows`, `parseSpend`
  (decimal text to picodollars, null as zero), `toRoundedSpend`, `USAGE_CURRENCY` and `UsageHistoryMappingError`.
  The request-count parser (`parseRequests`, digit strings accepted) and `parseUsage` are private.
- **Service.** `apps/chat-api/src/usage-history/usage-history.service.ts` holds, as module-private helpers,
  `FORBIDDEN_HINT`, `OWN_ROWS_HINT`, `describeError`, `isRefusal`, `schemaFieldNames` and `discover`, and as private
  methods `readSchema`, `runQuery`, `forbidden` and `unavailableAfter`. In budget scope it awaits discovery, maps a
  failed read to `forbidden` (`401`/`403`) or `unavailable`, and a schema without `BUDGET_FIELDS` to
  `budget_unsupported`. A query failure maps `401`/`403`/`404` to `forbidden`, a `400` before ADAS accepted the
  own-rows filter to `forbidden` with `OWN_ROWS_HINT`, and anything else, mapping errors included, to `unavailable`.
- **ADAS** (local checkout of epam/ai-dial-analytics at `f2abfe9`, 2026-11-28). `StructuredQueryBuilder.buildAggregate`
  reads a null `group_by` as an empty list and, for an empty one, adds no `GROUP BY` at all: "Passing an empty list to
  jOOQ would render the 'group by nothing' form GROUP BY (SELECT 1), which returns zero rows (instead of one) when the
  filter matches nothing". That code is in the repository's first public commit, so every tagged ADAS (`0.23.0` on)
  answers a global aggregate with exactly one row. An empty `sort` adds no `ORDER BY`.
- **Client publication** (npm, observed 2026-12-01). `@epam/ai-dial-chat-api-client` dist-tags: `development`
  `1.5.0-dev.42` (gitHead `951413c`, the #10105 merge, published about 30 minutes after it), `1.4-rc` `1.4.0-rc.6`,
  `latest` `1.3.9`.

## Goals / Non-Goals

**Goals:**

- Reuse the history route's ADAS plumbing (schema discovery, query execution, failure mapping, log hints) instead of
  copying it, with no change to history behavior, logs or documents.
- Keep every totals document fixed, with the own-rows predicate, and vary only the window literals.
- Two sequential ADAS steps per request, three calls in all.

**Non-Goals:**

- Any change to the history route, its DTOs or its generated method.
- Any authorization change. The route uses the global session guard, forwards the session token as the bearer, and
  carries the own-rows predicate in both queries. No permissions pre-check and no cache are added.
- Reading `ANALYTICS_BUDGET_BREAKDOWN`, `root_deployment` or the client-identity enrichment.

## Decisions

### D1. A light route beside the history route

`GET /api/v1/user/usage/totals` is a second controller, `UserUsageTotalsController`
(`apps/chat-api/src/usage-history/user-usage-totals.controller.ts`), mounted like the history controller at
`@Controller({ path: 'user', version: '1' })` with `@Get('usage/totals')`, and registered in `UsageHistoryModule`.
Its service is `UsageTotalsService` in `usage-totals.service.ts`.

| Need                                   | Two history calls                              | Totals route     |
| -------------------------------------- | ---------------------------------------------- | ---------------- |
| Scope "every budget"                   | none: root spans or one budget                 | yes              |
| Previous period, same elapsed time     | client computes dates; route takes none        | server computes  |
| ADAS calls                             | up to 10 (schema + 3–4 queries, twice)         | 3, in two steps  |
| Payload                                | daily series, ranking, clients, twice          | four numbers     |

Rejected: `from`/`to` on the history route. Its spec takes no input that shapes a query, the client would own the
month-end cut, and the history would still compute what this page discards. Rejected: a method on
`UsageHistoryService`. That service already orchestrates three steps and six documents; the brief asks for its own file,
and a separate class keeps the history file's diff to the extraction of D4.

The controller file is separate so `user-usage-history.controller.ts` stays untouched, and so the two routes'
integration specs mirror their controllers.

### D2. Comparison windows: one pure helper next to `resolveUsageWindow`

`usage-period.ts` gains `UsageInterval { from: Date; to: Date }`, which `UsageWindow` extends (no change to its
fields), and:

```ts
export const resolveUsageComparison = (
  period: UsageHistoryPeriod,
  now: Date,
): UsagePeriodComparison => { … }; // { current: UsageWindow; previous: UsageInterval }
```

- `current` is exactly `resolveUsageWindow(period, now)`.
- `previousStart`: `today` → `currentStart − 1 day`; `week` → `currentStart − 7 days`; `month` →
  `Date.UTC(year, month − 1, 1)`, which `Date.UTC` normalises to December of the previous year in January.
- `previous.to = min(previousStart + (now − currentStart), currentStart)`. Elapsed time is a duration, not a
  day-of-month, so it is exact in UTC (no DST) and the cut only fires when the previous month is shorter than the
  elapsed time (31 March → all of February; 30 November → 1–30 October 12:00, not cut).
- `previous` has no `dates`: nothing reads a daily series of it.

The service takes `now = new Date()` once, so both windows and the response share one instant. `windowFilter` is typed
on `UsageInterval`, which both window types satisfy.

Rejected: day-of-month arithmetic (`previous.to = same day and time last month, clamped`). It equals the duration rule
until the cut and needs its own clamp for every month length; the duration rule needs one `min`.

### D3. The totals document: a sibling of the history builders

`queries/usage-history.queries.ts` gains `buildPaidSpendTotalsQuery(window: UsageInterval): UsageQuery` and
`PAID_TOTALS_LIMIT = 1`. To reuse the private helpers instead of copying them:

- `windowFilter(window, scope, ...extra)` takes the scope conjuncts (`UsageComparison[]`) instead of the budget. The
  history builders pass `scopePredicates(budget)`; the totals builder passes `[equals(BUDGET_OUTCOME_FIELD,
  PAID_OUTCOME)]`. The conjunct order (`ge`, `lt`, own rows, scope, extras) is unchanged, so every history document
  stays byte-identical, which the golden test proves.
- `spendSelect` takes the price field. The history passes `priceField(budget)`; the totals pass
  `field('deployment_price')`.
- The totals document selects `spendSelect(deployment_price)` and `REQUESTS_SELECT`, with `group_by: []`, `sort: []`
  and `page(PAID_TOTALS_LIMIT)`. The full document is in the specs delta ("The document of a window").

No cost object, policy or root-span predicate is sent: one paid row is one call one budget paid for (Core charges each
call to exactly one budget, epam/ai-dial-core#2308), and application and router rows have no outcome, so the sum
counts every paid call once. `group_by: []` rather than an omitted key because `UsageQuery` requires the field and ADAS
reads both alike (Context). The file's header comment changes from "the usage history route sends" to "the usage
routes send" and lists the new document.

Rejected: a separate `queries/usage-totals.queries.ts`. It would need `field`, `fn`, `timestampValue`, `equals`,
`windowFilter` and `spendSelect` exported from the history file only for it, widening that module's public surface;
the brief asks for shared helpers, and one file remains the single list of documents the BFF can send.

### D4. Shared ADAS plumbing in `usage-analytics.ts`

The history service's module-private helpers and the bodies of `readSchema`, `runQuery`, `forbidden` and
`unavailableAfter` move to `apps/chat-api/src/usage-history/usage-analytics.ts` as plain functions:

- `readUsageSchema(analytics, accessToken)` and `runUsageQuery(analytics, accessToken, query)`: the SDK call with
  `getBearerAuthHeaders`, `readDialAnalyticsData` and `handleDialAnalyticsFailure`, unchanged.
- `discoverUsageSchema(schema)`: today's `discover` (`exposed`, `budgetColumns`, `rootColumn`), with
  `SchemaDiscovery` exported.
- `reportSchemaFailure(logger, subject, error)` and `reportQueryFailure(logger, subject, error, ownRowsAccepted)`:
  today's mapping and today's log lines, returning the `UsageHistoryUnavailableReason`. Review follow-up: a schema read answered
  `404` now maps to `forbidden` too. ADAS answers the schema read `404` when the caller lacks the `get` grant on
  `dial_usage_log` (`CatalogQueryService.getBaseSchema`), so the old `401`/`403`-only rule reported the most common
  misconfiguration as a transient `unavailable` at `error`, without the grant hint. The history's budget scope gets the
  same correction (its "Budget narrowing unsupported by DIAL Analytics" requirement is modified in this change). `subject` is the log prefix,
  `Usage history (${period})` or `Usage totals (${period})`, so the history log text does not change.
- `describeError`, `isRefusal`, `FORBIDDEN_HINT`, `OWN_ROWS_HINT`.

`UsageHistoryService` keeps its flow and calls these; its spec runs unchanged. Plain functions rather than an
injectable: they hold no state, and both services already inject `DialAnalyticsClientService`.

Rejected: an abstract base service (Nest DI plus inheritance hides which constructor arguments a subclass needs), and
copying the helpers (two failure mappings drift apart; the brief rules it out).

### D5. Mapping: one row per window, exact until the response

`usage-history.mapper.ts` exports `parseUsage` and its `Usage` type (no behavior change). A new
`usage-totals.mapper.ts` holds:

- `readPaidTotals(body): Usage`: `readRows`; no row reads as zero; one row is `parseUsage`, so a null sum is `0`, a
  digit-string count is accepted, and a malformed cell throws `UsageHistoryMappingError`; more than one row throws it
  too. Zero rows is tolerated defensively: every ADAS in Context returns one row, and an ADAS that rendered
  `GROUP BY (SELECT 1)` would also predate caller values and be refused first.
- `buildAvailableTotals({ period, current, previous, currentBody, previousBody })`: rounds each window's spend once
  with `toRoundedSpend` and writes `from`/`to` with `toISOString()`.

### D6. Service flow

1. Not configured → `debug` and `not_configured`, no call.
2. `resolveUsageComparison(period, new Date())`.
3. `await readUsageSchema`. A failure → `reportSchemaFailure`. No budget columns → one `warn` line naming
   ai-dial-analytics V18 and ai-dial-core#2308, and `budget_unsupported`.
4. `Promise.all` of the two `runUsageQuery` calls. Both are first queries, so `ownRowsAccepted` is `false` for any
   failure and a `400` to either is `forbidden`, as for history Q1 and Q2.
5. Map inside the same `try`. Any failure → `reportQueryFailure` → the unavailable body, never partial.

The queries wait for the schema read rather than racing it: on a schema without `budget_outcome` a query fails with
`400`, which the own-rows rule would misreport as `forbidden`, and the spec requires no query before
`budget_unsupported`. The cost is one ADAS round trip. When one query fails first, the other is not cancelled; it is
bounded by `ANALYTICS_TIMEOUT_MS`, and its late answer is ignored (request timing clips it at settlement).

### D7. DTOs and OpenAPI

- `dto/get-user-usage-totals-query.dto.ts`: `GetUserUsageTotalsQueryDto` with only `period`, `@IsEnum` and
  `enumName: 'UsageHistoryPeriod'`, so the generated client keeps one period enum. The global
  `forbidNonWhitelisted` pipe rejects every other parameter.
- `dto/user-usage-totals-response.dto.ts`: `UserUsageTotalsResponseDto` (required `available`; optional `reason` with
  `enumName: 'UsageHistoryUnavailableReason'`, `period`, `currency`, `current`, `previous`), and
  `UsageTotalsWindowDto` (`from`, `to`, `spend`, `requests`). One flattened schema, as the history response, because
  OpenAPI 3.0 cannot discriminate a `oneOf` on a boolean
  (openspec/changes/archive/2026-11-20-add-user-usage-history-api/design.md, D7).
- `period` is the enum value, not the history's `{ name, from, to }` object, because each window carries its own
  bounds.
- `UsageHistoryTotalsDto` is not reused: its descriptions switch on the history's budget scope.
- The handler is named `getUserUsageTotals`, which `operationIdFactory` turns into the operationId and the generated
  `UserApi.getUserUsageTotals({ period })`. `@ApiResponse` covers `200`, `400` and `401`.
- The doc comments of `types/usage-history-period.ts` and `types/usage-history-unavailable-reason.ts` name both
  routes. The enum names stay: renaming them renames generated client types.

### D8. Timing, frontend and publication

- Request timing needs no code: both services call ADAS through `DialAnalyticsClientService`, whose transport is
  attributed already. A `user-usage-totals.timing.integration.spec.ts`, modeled on the history one, proves the
  scenario added to "Overlap-safe DIAL Analytics attribution".
- No `apps/chat` wrapper, `api-client.ts` change or UI: the brief has no in-repo consumer, and the spec rule for a
  first UI consumer applies then. A `git grep` task confirms `apps/chat` and hand-authored libs name neither route.
- An external consumer reads the route from the first `1.5.0-dev.N` that `development` publishes after the merge,
  then from stable `1.5.0`; `1.4.x` and `latest` (`1.3.9`) do not carry it, because nothing is backported.

## Risks / Trade-offs

- [Rows written before DIAL Core logged the charged budget have no outcome] → `previous` reads low on a deployment that
  enabled budget logging recently. The README and the `UsageTotalsWindowDto` descriptions state it; there is no
  server-side detection.
- [Budget spend is not all spend] → calls charged to no budget, and the history's chain-inclusive `total_price`, are
  not what this route sums, so its `current.spend` can differ from the history's user-scope `totals.spend`. Documented
  in the README and the DTO descriptions.
- [Ingestion lag] → the last minutes of `current` may not be in ADAS yet, while `previous` is complete. The difference
  is the ingestion delay; not compensated.
- [Shadow spending mode] → `paid` marks what Core would have charged. Same caveat as the budget history, stated once
  in the README.
- [Extraction of D4 changes the history service] → the history service spec, the controller integration spec and the
  golden file run unchanged and must stay green; the extraction is its own task before any totals code.
- [Count cell type] → ClickHouse `count()` may arrive as a digit string; `parseUsage` already accepts both.

## Migration Plan

Deploy chat-api; no configuration, migration or ADAS change. The route answers `not_configured` without
`ANALYTICS_URL` and `budget_unsupported` on an ADAS without the budget columns. Rollback: revert the change; the
history route is unaffected because D4 preserves its behavior.

## Open Questions

- Whether a consumer also wants the change between the windows (difference or percentage) computed by the BFF. It is
  an additive optional field and changes nothing here.
