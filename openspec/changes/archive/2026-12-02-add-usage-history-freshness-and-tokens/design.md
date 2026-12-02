# Design

## Context

See `proposal.md` (Why, Decisions) for the motivation and the product decisions. This document covers how.

The history route today (`apps/chat-api/src/usage-history/`):

- `UsageHistoryService.getUsageHistory` starts the schema read first. Budget scope awaits it (step 1). Step 2 sends
  Q1 (daily totals) and Q2 (ranking) together, while `queryClientSplit` sends the optional Q4 once discovery
  resolves. `queryClientSplit` never rejects. Step 3 sends Q3, and Q5/Q6 in root modes. That is at most five calls
  (six with `root`, seven with `root_nested`) in three sequential steps.
- `buildAvailableHistory` maps every response. A malformed cell throws `UsageHistoryMappingError`, which
  `reportQueryFailure` turns into `unavailable` at `error`. This includes Q4's rows, which are mapped there too.
- The golden file `tests/usage-history.queries.golden.json` pins the user and `model` documents of Q1–Q4.

Facts about the upstreams. They were read from `epam/ai-dial-analytics` and `epam/ai-dial-core` on `development`
(2026-12-02). Facts and inferences are kept apart:

- **Columns (fact).**
  - `request_time` is `DateTime64(3, 'UTC')`, not nullable.
  - `prompt_tokens`, `cached_prompt_tokens` and `cache_creation_tokens` are `Nullable(UInt32)`.
  - `event_kind` is a non-nullable `LowCardinality(String)`.
  - All of them are in ADAS's seed catalog and ingest mapping since 0.23.
- **Query grammar (fact).** `max` is an aggregate typed as its argument. `max(request_time)` is a timestamp, and
  `to_string` accepts it.
- **Cell rendering (fact).**
  - `to_string` renders ClickHouse `toString`: `YYYY-MM-DD hh:mm:ss.fff` for `DateTime64(3)`.
  - A raw timestamp cell is a Jackson ISO string (`…T…Z`) whose milliseconds appear only when they are non-zero.
  - `sum` over integers is a JSON number.
- **Sums over empty input.**
  - A global aggregate (no `group_by`) returns exactly one row (fact).
  - `sum` over only NULLs, or over no rows, of a `Nullable` column is null (inference from ClickHouse semantics).
- **Hidden columns (fact).** A column hidden from the caller is an unknown field, and ADAS answers `400`.
- **`event_kind` (fact).** It is derived from the request URI by substring. `/chat/completions` is `llm_call` for
  models, applications, assistants and interceptors alike.
- **Token accounting (fact).**
  - Since Core 0.47, an application row carries only the usage the application reports itself, zeros when it reports
    none. Core adds no child tokens to it.
  - `MessagesTokenUsageParser` sets `prompt_tokens = input + cache_read + cache_creation`.
  - The cache counters are NULL when Core logs no `prompt_tokens_details`.
  - `cache_write_tokens` exists since Core 0.47 (epam/ai-dial-core#1772).

## Goals / Non-Goals

**Goals:**

- Two optional fields with no change to any existing document except Q1, and no change to any existing figure.
- The token query is isolated from the required path: no outcome of it can change `available` or `reason`.

**Non-Goals:**

- Making `byClient` mapping errors non-fatal. Today a malformed Q4 row fails the history. That stays as it is and is
  recorded as a follow-up in `tasks.md`.
- Validating cross-field token consistency (for example `cached ≤ prompt`). An application can self-report any
  numbers. The BFF checks shape, not truth.

## Decisions

### D1. `latestRequestAt` is one more column of Q1

`buildDailyTotalsQuery` gains a fourth `select` entry after `usage_requests`:
`{ expr: to_string(max(field request_time)), as: 'usage_latest_request' }`, exported as `LATEST_REQUEST_ALIAS`. The
`usage_` prefix follows the alias rule in the file header. Q5 reuses the daily totals select shape but is not Q1, so
it keeps today's three columns. Q5 builds its own `select` list, so nothing is shared by accident.

- **Text through `to_string`, as `DAY_SELECT`.** The cell then has one known shape and never depends on Jackson's
  millisecond elision.
- **Rejected: the raw `max(request_time)` cell.** It is parseable, but its format is a serializer detail
  (`…:00Z` vs `…:00.123Z`), and the existing parsers already read ClickHouse text.
- **Rejected: a separate `max` query.** It costs one more call for data Q1 can carry.

The mapper parses the cell with `LATEST_REQUEST_PATTERN = /^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?$/`.

- It accepts the three renderings `toString` can give: `DateTime` with no fraction, `DateTime64(3)`, and
  `DateTime64(6/9)` if the column type ever widens.
- The fraction is truncated to milliseconds, never rounded up, so the value cannot pass the real request time.
- The date part must equal the row's own `usage_day`. A latest request outside its bucket means the response does
  not match the document.
- The cell is built as `Date.UTC(...)`, and an invalid date (for example `13:61`) is rejected by comparing the
  components after construction.
- Null, a non-string cell, a non-matching cell or a mismatched date throws `UsageHistoryMappingError`. Q1 is
  required, so this answers `unavailable` at `error`, as every other Q1 cell does.

`mapDailyTotals` keeps returning the per-day `Usage` map. A new `latestRequestOf(body, dates)` reads the same rows for
the latest instant. Two passes over at most 31 rows are cheaper to read than a widened `Usage` type, and Q5 must not
gain the column. `buildAvailableHistory` sets `latestRequestAt: latest.toISOString()` only when Q1 has a row.
`toISOString()` always writes milliseconds and `Z`.

### D2. Q7: the token totals document

`buildTokenTotalsQuery(window, budget?)` goes in `queries/usage-history.queries.ts`, a sibling of
`buildPaidSpendTotalsQuery`:

| Part | Value |
| --- | --- |
| `filter` | `windowFilter(window, tokenScope(budget), equals('event_kind', 'llm_call'))`: the window bounds, `OWN_ROWS_PREDICATE`, then without a budget nothing, with a budget the three budget predicates, then `event_kind` |
| `select` | `sum(prompt_tokens)` as `usage_prompt_tokens`, `sum(cached_prompt_tokens)` as `usage_cached_tokens`, `sum(cache_creation_tokens)` as `usage_cache_creation_tokens` |
| `group_by` / `sort` | `[]` / `[]` |
| `page` | `page(TOKEN_TOTALS_LIMIT)`, `TOKEN_TOTALS_LIMIT = 1` |

- `tokenScope(budget)` is `budget ? scopePredicates(budget) : []`. It reuses the budget conjuncts and drops the
  root-span predicate. That is the only place where a scope differs from `scopePredicates`.
- New constants: `TOKEN_FIELDS = ['prompt_tokens', 'cached_prompt_tokens', 'cache_creation_tokens', 'event_kind']`,
  `EVENT_KIND_FIELD`, `LLM_CALL_EVENT_KIND` and the three aliases. They are exported for discovery and the mapper.
- **Plain `sum`, no `to_string`.** Counts are integers that JSON numbers carry exactly up to 2^53. A month of one
  user's tokens is many orders below that. The parser still accepts a digit string, as `parseRequests` does.
- **The breakdown mode does not touch Q7.** It groups nothing, so `model`, `root` and `root_nested` send the same
  document.
- **Rejected: adding the token sums to Q1.** Q1 is required, so a hidden token column would turn every history into
  `forbidden`.
- **Rejected: a new `queries/usage-tokens.queries.ts`.** For the same reason as spend-totals D3: the private helpers
  would have to be exported only for it.

### D3. Discovery reports the missing token columns

`SchemaDiscovery` gains `missingTokenColumns: string[]`. `discoverUsageSchema` fills it with
`TOKEN_FIELDS.filter((name) => !names.has(name))`, so it is empty when every column is visible. The service's
discovery-failure fallback sets it to `[...TOKEN_FIELDS]` beside `error`. A list rather than a boolean, so the `warn`
line can name what an operator must add to the allowlist. `tests/usage-analytics.spec.ts` covers all four present,
one missing, and a schema without a `fields` list.

### D4. Service: `queryTokenTotals` beside `queryClientSplit`

The new private `queryTokenTotals(accessToken, period, window, discovery, budget): Promise<UsageTokens | undefined>`
follows `queryClientSplit`. It awaits `discovery`, then:

1. Discovery failed: one `warn`, `tokens omitted, schema discovery failed with <describeError>`, and returns
   `undefined`.
2. `missingTokenColumns` is non-empty: one `warn` naming those columns and the `columns` allowlist, and returns
   `undefined`.
3. Otherwise it runs Q7 and maps the body with `mapTokenTotals` (D5) inside the same `try`. A query failure (any
   `HttpException`, timeout or network error) or a `UsageHistoryMappingError` logs one `warn`, `tokens omitted, its
   query failed with …` or `… its response was malformed`, and returns `undefined`.

It never rejects, so the `catch` of the required path, and with it `reportQueryFailure` and `hasAcceptedOwnRows`,
never sees a token failure. A `400` to Q7 is therefore never `forbidden`. The promise starts right after
`clientSplit`, so it runs in step 2 in both scopes. It is awaited only when `buildAvailableHistory` is called, beside
`await clientSplit`. When a required query fails, its result is discarded, as Q4's is.

The token row is mapped here rather than in `buildAvailableHistory`. Only that keeps a malformed token response from
failing the history, which is the requirement. `buildAvailableHistory` receives already-mapped `tokens?: UsageTokens`
and only places it.

Call budget: schema + Q1 + Q2 + Q4 + Q7 + Q3 = six in user scope and `model`. Q5 makes seven in `root`, and Q6 makes
eight in `root_nested`. The step count stays three.

### D5. Mapper

- `UsageTokens { prompt: number; cached: number; cacheCreation: number }` and
  `mapTokenTotals(body): UsageTokens`. `readRows` must return exactly one row (`TOKEN_TOTALS_LIMIT`). Each cell goes
  through `parseTokenCount`.
- `parseTokenCount`:
  - null or undefined becomes `0`: "the provider reported no cache counters", or no row.
  - A digit string becomes a number.
  - Anything else must be a safe, non-negative integer, or it throws `UsageHistoryMappingError('A token cell is not
    a count')`.
  - It is the same rule as `parseRequests` plus the null case. `parseRequests` itself is not changed, because a null
    request count stays malformed.
- `UsageHistorySources` gains `tokens?: UsageTokens`.
- The available body places the fields as `available, period, latestRequestAt?, budget?, currency, totals, tokens?,
  daily, byModel, byClient?`. Key order is not part of the contract. It only keeps the spec examples readable.

### D6. DTOs and OpenAPI

In `dto/user-usage-history-response.dto.ts`:

- `UsageHistoryTokensDto`: `prompt`, `cached` and `cacheCreation`, each `@ApiProperty({ type: 'integer', minimum: 0 })`.
  The descriptions state:
  - the scope: own `llm_call` rows at any depth, or the budget's paid ones;
  - the OpenAI rule that `prompt` includes `cached` and `cacheCreation`, so `cached ÷ prompt` is the cache hit rate;
  - that rows whose provider reported no cache counters add only to `prompt`, so the rate is a lower bound;
  - that `cacheCreation` is `0` for rows from DIAL Core older than 0.47;
  - that, unlike `totals`, the figures include the model calls an application made, and the application's own
    self-reported usage.
- `UserUsageHistoryResponseDto` gains two properties:
  - `latestRequestAt?: string`, with `@ApiPropertyOptional({ format: 'date-time' })`. It is described as the time of
    the latest counted request in the response's scope, not an ingest watermark, that may lag real use by minutes.
    The repository's generator maps `date-time` to `string` (for example `date: string | null` in the generated
    models), so callers get the ISO text unchanged.
  - `tokens?: UsageHistoryTokensDto`, present only when read.
- The `available` description adds the two optional fields. `byClient`'s text is unchanged.
- `npm run openapi` regenerates `libs/chat-api-client/openapi.json` and the client. `openapi:check` guards it.
  `getUserUsageHistory` keeps its operationId and parameters.

### D7. Golden documents

- The golden file's `user.dailyTotals` and `model.dailyTotals` are regenerated with the new column.
- New keys `user.tokenTotals` and `model.tokenTotals` hold Q7.
- `modelRanking`, `dailyTopModels` and `clientSplit` must stay byte-identical. `git diff` on the golden file shows
  only those additions and the two replaced strings.
- The `_comment` gains a sentence citing this change.
- The spend-totals documents are not in the golden file and are covered by their own spec. They do not change.

## Risks / Trade-offs

- [Applications that copy their models' usage into their own report, and rows from Core older than 0.47, count tokens
  twice] → Documented in the DTO and README. No caller-visible column separates model rows (proposal, Decisions). A
  month window clears pre-0.47 rows within a month of the upgrade.
- [`cached ÷ prompt` can read low when some providers send no cache details] → Documented as a lower bound, and the
  rejected per-counter split stays possible later as another optional field.
- [A `warn` per request on deployments whose allowlist hides the token columns] → Logging it was the brief's
  requirement, and the line names the columns to add. It stops once the allowlist is fixed. The README prerequisite
  says so.
- [`latestRequestAt` is confused with ingest freshness] → The DTO and README say "latest counted request". A day with
  no use and a day of missed ingestion look the same, and that is stated rather than hidden.
- [The null-sum behavior of a `Nullable` column is an inference] → `parseTokenCount` accepts both `null` and `0`, so
  either answer maps to `0`.

## Migration Plan

Deploy as usual. No env variable, ADAS migration or Core version is required. A deployment without the token columns
in the caller's view gets no `tokens`. Rollback: revert the commit and regenerate the client. Clients treat both
fields as optional.

Release: `development` only. `apps/chat-api/src/usage-history/` is identical on `release-1.4` today, so a later
cherry-pick, as epam/ai-dial-chat#10124 did, would apply cleanly and needs its own go-ahead.

## Open Questions

- No live ADAS check has confirmed the `to_string(max(request_time))` rendering or the null sum. Both are derived from
  ADAS source and tests. The parsers accept every rendering listed, so a live check changes no requirement.
