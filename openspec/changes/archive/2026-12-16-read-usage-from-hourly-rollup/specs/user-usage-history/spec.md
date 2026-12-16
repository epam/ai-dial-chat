# Spec Delta

## ADDED Requirements

### Requirement: Usage read source

Before any usage query, the history and totals routes SHALL read the caller's schema of `user_usage_hourly`. When it
lists every column the request's required documents name, the request SHALL read that rollup (the rollup path).
Otherwise the request SHALL read `dial_usage_log` (the log path), under the other requirements unchanged. The source is
chosen per request. The sessions route SHALL keep reading `dial_usage_log`.

#### Scenario: The rollup is listed

- **GIVEN** the caller's schema of `user_usage_hourly` lists every column of a user-scope history (Rollup columns)
- **WHEN** the caller requests `period=month`
- **THEN** every usage query names the entity `user_usage_hourly`, and no request reads the schema of
  `dial_usage_log` or sends a query on it

#### Scenario: The rollup is not in the caller's catalog

- **GIVEN** ADAS answers the schema read of `user_usage_hourly` with `404`, because the catalog was not imported or the
  caller has no `get` grant on it
- **WHEN** the caller requests `period=month`
- **THEN** the request continues as it would without the rollup: its ADAS calls after the rollup schema read, their
  documents and the body are those of the log path, and no `warn` or `error` line is logged for the choice

#### Scenario: A required rollup column is hidden

- **GIVEN** the caller's schema of `user_usage_hourly` is readable, but a `columns` allowlist leaves out `spend`
- **WHEN** the caller requests `period=week`
- **THEN** the request reads the log path, and one `warn` line names `user_usage_hourly`, `spend` and the period

#### Scenario: A budget history without the rollup's budget columns

- **GIVEN** the caller's schema of `user_usage_hourly` lists the user-scope columns but not `budget_policy`, because the
  caller lacks the `sensitive` clearance on it
- **WHEN** the caller requests a budget's history
- **THEN** that request reads the log path and logs one `warn` naming `budget_policy`, while the caller's whole-history
  and totals requests still read the rollup

#### Scenario: The rollup schema read is refused

- **GIVEN** ADAS answers the schema read of `user_usage_hourly` with `401` or `403`
- **WHEN** the caller requests `period=today`
- **THEN** the body is `{ "available": false, "reason": "forbidden" }`, no other ADAS call is made, and one `warn` line
  names the grant hint and contains no token

#### Scenario: The rollup schema read fails

- **GIVEN** ADAS answers the schema read of `user_usage_hourly` with `503`, or does not answer within
  `ANALYTICS_TIMEOUT_MS`
- **WHEN** the caller requests `period=today`
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, no query is sent on `dial_usage_log`, and one
  `error` line names the period and the ADAS outcome

#### Scenario: The source is logged

- **WHEN** a history or totals request has chosen its source
- **THEN** one `debug` line names the period and the entity read (`user_usage_hourly` or `dial_usage_log`), and no
  line carries the token or row values

### Requirement: Rollup columns

On the rollup path, a document SHALL read `user_usage_hourly` columns instead of the `dial_usage_log` columns that other
requirements name: `"hour"` instead of `request_time`, `client_type` instead of `usage_client_identity.client_type`,
`spend` instead of a price column, and the rollup's `prompt_tokens`, `cached_prompt_tokens` and
`cache_creation_tokens`. `user_hash`, `root_deployment`, `deployment` and the budget columns keep their names.

#### Scenario: Required columns of each request

- **WHEN** the BFF decides whether a request can read the rollup
- **THEN** it requires `user_hash` and `hour`, plus `root_deployment`, `deployment`, `spend` and `requests` for a user-scope
  history;
  `budget_cost_object`, `budget_policy`, `budget_outcome`, `spend`, `calls` and `deployment` for a budget history in
  `model`, `root_deployment` instead of `deployment` in `root`, and both in `root_nested`; and `budget_outcome`,
  `spend` and `calls` for the totals route

#### Scenario: Optional columns do not choose the source

- **GIVEN** the caller's schema of `user_usage_hourly` lists the required columns of a user-scope history but not
  `client_type` or `cache_creation_tokens`
- **WHEN** the caller requests `period=month`
- **THEN** the request reads the rollup, `byClient` is left out as when the client-identity enrichment is missing (no
  log line), and `tokens` is left out with one `warn` line naming `cache_creation_tokens`

#### Scenario: A row without a root on the rollup

- **GIVEN** usage-log rows whose `root_deployment` is null
- **WHEN** they are read from the rollup
- **THEN** their `root_deployment` is the empty string, and every rule about rows without a root (Unattributed budget
  spend, User-scope grouping on the rollup, the per-day query without a root) compares `root_deployment` with `''`
  on the rollup where it compares with a null literal on the log path

#### Scenario: No log-only column on the rollup

- **WHEN** any rollup document is inspected
- **THEN** it names none of `request_time`, `parent_deployment`, `total_price`, `deployment_price`, `event_kind` or a
  `usage_client_identity.*` field

### Requirement: Rollup figures

On the rollup path, spend SHALL be the sum of `spend` (ADAS's sum of `deployment_price`) over the scope's rows at any
depth, in user and budget scope alike. `requests` SHALL be the sum of `requests` (top-level requests) in user scope and
the sum of `calls` (the calls the budget paid for) in budget scope and the totals.

#### Scenario: An application chain on the rollup

- **GIVEN** the user made one request to application `my-app`, whose own row has a null `total_price` and no
  `deployment_price`, and `my-app` called `gpt-4o` with `deployment_price` 0.25
- **WHEN** the history is returned from the rollup
- **THEN** `totals` is `{ "spend": 0.25, "requests": 1 }` and `byModel` holds `my-app` with spend `0.25` and no
  `gpt-4o` entry

#### Scenario: The whole history equals the sum of its budgets

- **GIVEN** every priced call of the window was paid by budget `A` (spend 1.20) or budget `B` (spend 0.80)
- **WHEN** the whole history and both budget histories are returned from the rollup
- **THEN** the whole history's `totals.spend` is `2`, the sum of the two budgets' `totals.spend`

#### Scenario: Budget scope counts the paid calls at any depth

- **GIVEN** one request to `my-app` whose two `gpt-4o` calls budget `A` paid for
- **WHEN** budget `A`'s history is returned from the rollup
- **THEN** its `totals.requests` is `2`, as on the log path

### Requirement: Priced rows on the rollup

Budget scope, the totals and the token totals SHALL count only rollup rows whose `spend` is not null. A row groups the
calls of one hour, root, deployment, client and budget, so a call without a price SHALL count there only when a priced
call shares its row. The whole history's other figures SHALL carry no such condition, because an application's own row
carries the request but no `spend`. They SHALL count only rows whose `deployment` is not empty.

#### Scenario: A paid call without a price in its own row is not counted

- **GIVEN** budget `A` paid for one priced `gpt-4o` call at 10:15, and a `gpt-4o` call it paid for at 12:40 failed
  without a price, the only one of its rollup row
- **WHEN** budget `A`'s history and the totals are returned from the rollup
- **THEN** both count `1` request, and the failed call adds to no `daily`, `byModel`, `byClient` or `tokens` figure

#### Scenario: A paid call without a price that shares a priced row

- **GIVEN** the same two calls, both between 10:00 and 11:00 with the same root, deployment, client and budget
- **WHEN** budget `A`'s history is returned from the rollup
- **THEN** its `totals.requests` is `2` and its spend is that of the priced call

#### Scenario: A request that reached no deployment is not counted

- **GIVEN** in the window one request to `gpt-4o`, and one request whose rollup row has an empty `deployment`, an empty
  `root_deployment` and a null `spend`
- **WHEN** the whole history is returned from the rollup
- **THEN** `totals.requests` is `1`, and `byModel` has no `unattributed` entry

#### Scenario: The whole history keeps an application's request

- **GIVEN** one request to `my-app`, whose own rollup row has a null `spend` and `requests` 1
- **WHEN** the whole history is returned from the rollup
- **THEN** the request is counted, because no document but the token totals compares `spend` with a null literal

### Requirement: User-scope grouping on the rollup

On the rollup path, the whole history's `byModel` and `daily[].byModel` SHALL group by `root_deployment` and follow the
rules a budget in `root` mode follows: Reserved names in a root breakdown, and the rows without a root listed as
`unattributed` (Unattributed budget spend) over the user's rows instead of a budget's paid rows.

#### Scenario: Roots are named

- **GIVEN** the user called `my-app` and `gpt-4o` directly, and `my-app` called `gpt-4o`
- **WHEN** the whole history is returned from the rollup
- **THEN** `byModel` has one entry per root the user called, `my-app` and `gpt-4o`. The `gpt-4o` entry holds only the
  direct calls, and `my-app` holds its chain's spend

#### Scenario: Rows written before Core recorded the root

- **GIVEN** rollup rows of the window whose `root_deployment` is empty (`''`)
- **WHEN** the whole history is returned from the rollup
- **THEN** `byModel` ends with `unattributed` holding their spend and requests, and no named root includes them

### Requirement: Rollup windows are whole hours

On the rollup path a window SHALL select the rows whose `"hour"` is at or after its start and before its end, so it
counts every UTC hour that starts inside it. Day buckets SHALL be the UTC day of `"hour"`. The rollup SHALL be read as
it is: calls made since its last refresh, up to about 5 minutes, are not yet counted.

#### Scenario: The current window

- **GIVEN** `now` is `2026-10-20T14:37:00.000Z` and the caller made calls at 14:05 and 14:30
- **WHEN** the history or totals of `period=today` are returned from the rollup after both are in the rollup
- **THEN** both calls are counted, in the hour `2026-10-20 14:00`

#### Scenario: The previous totals window ends inside an hour

- **GIVEN** `period=month` at `2026-10-20T14:37:00.000Z`, so the previous window ends at
  `2026-09-20T14:37:00.000Z`
- **WHEN** the totals are returned from the rollup
- **THEN** `previous` counts the calls of the whole hour `2026-09-20 14:00`, including those after 14:37, and its
  `to` is still `2026-09-20T14:37:00.000Z`

#### Scenario: A call newer than the last refresh

- **GIVEN** a call made one minute ago, after the rollup's last refresh
- **WHEN** the history is returned from the rollup
- **THEN** that call is not counted, and a later request counts it once the rollup has refreshed

### Requirement: Fixed rollup documents

Every rollup document SHALL be a constant defined in the BFF, varying only as the log documents do (Fixed server-side
queries). It SHALL filter on the window over `"hour"`, the own-rows predicate, the scope's budget conjuncts and, where
Priced rows on the rollup applies, `spend` `ne` a null literal or `deployment` `ne` `''`, in that order. It SHALL carry no root-span predicate
and no `max(request_time)` column.

#### Scenario: The daily totals document

- **WHEN** the rollup daily totals document of a user-scope request is inspected
- **THEN** it selects `to_string(date_trunc('day', "hour"))`, the decimal text of `sum(spend)` and `sum(requests)`,
  groups by the day, sorts by it ascending and asks for at most 31 rows. In budget scope it selects `sum(calls)`
  instead of `sum(requests)`

#### Scenario: The totals document of a window

- **GIVEN** the window `2026-10-01T00:00:00.000Z` to `2026-10-20T14:05:09.120Z`
- **WHEN** its rollup query is sent to `POST /v1/queries/execute`
- **THEN** the body is:

```json
{
  "entity": "user_usage_hourly",
  "mode": "aggregate",
  "filter": {
    "op": "and",
    "args": [
      { "op": "ge", "args": [{ "type": "field", "name": "hour" }, { "type": "value", "value_type": "timestamp", "value": "1790812800000" }] },
      { "op": "lt", "args": [{ "type": "field", "name": "hour" }, { "type": "value", "value_type": "timestamp", "value": "1792505109120" }] },
      { "op": "eq", "args": [{ "type": "field", "name": "user_hash" }, { "type": "param", "name": "caller.user_hash" }] },
      { "op": "eq", "args": [{ "type": "field", "name": "budget_outcome" }, { "type": "value", "value_type": "string", "value": "paid" }] },
      { "op": "ne", "args": [{ "type": "field", "name": "spend" }, { "type": "value", "value_type": "null", "value": null }] }
    ]
  },
  "select": [
    { "expr": { "type": "fn", "name": "to_string", "args": [{ "type": "fn", "name": "sum", "args": [{ "type": "field", "name": "spend" }] }] }, "as": "usage_spend" },
    { "expr": { "type": "fn", "name": "sum", "args": [{ "type": "field", "name": "calls" }] }, "as": "usage_requests" }
  ],
  "group_by": [],
  "sort": [],
  "page": { "type": "offset", "offset": 0, "limit": 1 }
}
```

#### Scenario: The same documents for every caller

- **GIVEN** two users request the same period at the same instant, and both read the rollup
- **WHEN** their ADAS query documents are compared
- **THEN** they are identical, and each carries the own-rows comparison of `user_hash` with the `param`
  `caller.user_hash` as a top-level conjunct

#### Scenario: Unknown client on the rollup

- **GIVEN** a rollup client split whose first ranked names are `chat` and `unknown`
- **WHEN** the per-day client query is sent
- **THEN** its filter compares `client_type` `in` `['chat', '']`, as the log path compares the enrichment field

### Requirement: Concurrent ADAS calls per request

A history or totals request SHALL keep at most 4 ADAS calls (schema reads and queries) in flight at once. A further
call SHALL wait until one finishes and then be sent in the order the calls were made. The cap SHALL NOT change which
calls are sent, and `ANALYTICS_TIMEOUT_MS` SHALL count from the moment a call is sent, not while it waits.

#### Scenario: A root_nested history waits for a free slot

- **GIVEN** `root_nested`, a caller schema with every optional column, and the token totals and per-day client
  queries still in flight when the daily totals and the ranking answer
- **WHEN** the per-day model, per-day without a root and served-by queries become ready
- **THEN** two of them are sent at once and the third only after one of the four calls in flight has answered, and
  at no moment are more than 4 ADAS calls of the request in flight

#### Scenario: A waiting call does not time out

- **GIVEN** `ANALYTICS_TIMEOUT_MS=25000`, and a query that waited 10 s for a slot and then took 20 s
- **WHEN** the history is built
- **THEN** that query is not aborted

#### Scenario: Requests do not share slots

- **GIVEN** two history requests of the same user in flight at once
- **WHEN** both are built
- **THEN** each has up to 4 ADAS calls in flight, independently of the other


## MODIFIED Requirements

### Requirement: Priced root-span counting

Each priced user request SHALL be counted once. On the log path (Usage read source), every figure except `tokens`
SHALL come only from priced root spans: rows whose `parent_deployment` is null and whose `total_price` is not null.
Spend SHALL be the sum of their chain-inclusive `total_price`, and `requests` their number. Child spans and root spans
without a price SHALL contribute neither. `tokens` follows Prompt token totals, and `latestRequestAt` the priced root
spans. On the rollup path, Rollup figures applies instead.

#### Scenario: An application chain counts once

- **GIVEN** the user made one request to application `my-app` (root span, `total_price` 0.30), which called `gpt-4o`
  (child span, `parent_deployment` `my-app`, `total_price` 0.25)
- **WHEN** the history is returned
- **THEN** `totals` is `{ "spend": 0.3, "requests": 1 }` and `byModel` holds `my-app` with spend `0.3` and no `gpt-4o`
  entry

#### Scenario: A root span without a price is not counted

- **GIVEN** a root span whose `total_price` is null
- **WHEN** the history is returned
- **THEN** it adds `0` to `requests` and `0` to `spend`

#### Scenario: A failed call is not counted

- **GIVEN** DIAL Core writes analytics rows for failed calls (ai-dial-core#2320), and in the window the user made one
  priced request to `gpt-4o` (`total_price` 0.10) and two that failed: one answered `503` and one stream that broke
  after its headers and kept status `200`, both with a null `total_price`
- **WHEN** the history is returned
- **THEN** `totals` is `{ "spend": 0.1, "requests": 1 }` and the `gpt-4o` entry has `requests` `1`

#### Scenario: A refused call is not counted

- **GIVEN** spending limits in `enforce` refused a root call of the user (`budget_outcome` `exhausted` or `no_budget`,
  null `total_price`)
- **WHEN** the history is returned
- **THEN** that call adds nothing to `requests`, to `spend` or to any `daily`, `byModel` or `byClient` entry

#### Scenario: A call to a model without pricing is not counted

- **GIVEN** a successful root call to a model that has no pricing configured, so its `total_price` is null
- **WHEN** the history is returned
- **THEN** that call adds nothing to `requests` or `spend`

#### Scenario: Tokens of an application chain come from its model rows

- **GIVEN** the same request to `my-app`, whose own row reports no usage, and whose `gpt-4o` child row reports
  `prompt_tokens` 1200 and `cached_prompt_tokens` 800
- **WHEN** the history is returned with `tokens`
- **THEN** `totals` is still `{ "spend": 0.3, "requests": 1 }`, and `tokens` is
  `{ "prompt": 1200, "cached": 800, "cacheCreation": 0 }`

#### Scenario: The same chain on the rollup

- **GIVEN** the same request to `my-app`, and a caller whose schema lists `user_usage_hourly`
- **WHEN** the history is returned
- **THEN** `totals.spend` is the chain's sum of `deployment_price` (`0.25` when `gpt-4o` is its only priced model
  call), not the root's `total_price`, and no document names `parent_deployment` or `total_price`

### Requirement: Latest counted request

On the log path (Usage read source), an available body SHALL include `latestRequestAt` when the window has a counted
row: the latest `request_time` among the rows its `totals` count, in the same scope, as ISO-8601 UTC with
milliseconds. A row without a price is not counted and SHALL NOT set it. It SHALL be absent when no row is counted. It
is the time of the latest counted request, not an ingest watermark: rows ingested later can move it. It SHALL add no
ADAS call. On the rollup path, which has no request times, it SHALL be absent.

#### Scenario: Latest request across days

- **GIVEN** a `week` window whose daily totals report a latest request of `2026-11-02 18:20:01.500` on Monday and
  `2026-11-03 09:52:17.204` on Tuesday
- **WHEN** the history is returned
- **THEN** `latestRequestAt` is `"2026-11-03T09:52:17.204Z"`

#### Scenario: A later failed call does not move it

- **GIVEN** the caller's latest priced root span of the window was at `2026-11-03T09:52:17.204Z`, and a root span at
  `2026-11-03T09:58:00.000Z` failed with a null `total_price`
- **WHEN** the history is returned
- **THEN** `latestRequestAt` is `"2026-11-03T09:52:17.204Z"`

#### Scenario: Empty window

- **GIVEN** the caller has no counted row in the window, for example because every call in it failed
- **WHEN** the history is returned
- **THEN** `available` is `true` and the body has no `latestRequestAt` key

#### Scenario: Budget scope

- **GIVEN** a budget whose latest paid model call with a price in the window was at `2026-11-03T09:41:05.000Z`, and a
  later call of the same user that no budget paid for
- **WHEN** the caller requests that budget's history
- **THEN** `latestRequestAt` is `"2026-11-03T09:41:05.000Z"`

#### Scenario: Every text rendering of the timestamp

- **GIVEN** ADAS renders the latest request of a day as `2026-11-03 09:52:17`, `2026-11-03 09:52:17.204` or
  `2026-11-03 09:52:17.204000`
- **WHEN** the history is returned
- **THEN** `latestRequestAt` is `"2026-11-03T09:52:17.000Z"`, `"2026-11-03T09:52:17.204Z"` and
  `"2026-11-03T09:52:17.204Z"` respectively

#### Scenario: A malformed latest-request cell is an unexpected response

- **GIVEN** a daily totals row whose latest-request cell is null, not text, not a timestamp, or on another date than
  the row's day
- **WHEN** the history is built
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, logged at `error` without the cell value

#### Scenario: No latest request on the rollup

- **GIVEN** a caller whose schema lists `user_usage_hourly`, with counted calls in the window
- **WHEN** the history is returned
- **THEN** `available` is `true`, the body has no `latestRequestAt` key, and the daily totals document selects no
  latest-request column

### Requirement: Prompt token totals

When read, an available body SHALL include `tokens` `{ prompt, cached, cacheCreation }`: the window's sums of
`prompt_tokens`, `cached_prompt_tokens` and `cache_creation_tokens` over the caller's own rows with a
`deployment_price`, at any depth and whatever their `event_kind`; in budget scope, the budget's paid ones only. An
`embedding` row and a NULL counter SHALL add `0`. `prompt` includes `cached` and `cacheCreation`. On the rollup path
(Usage read source) they SHALL be the sums of the rollup's three token columns, which already leave out embedding
calls, over the scope's rows whose `spend` is not null (Priced rows on the rollup).

#### Scenario: Model rows under an application are counted

- **GIVEN** a request to application `my-app` (own row: `prompt_tokens` 0, no `deployment_price`) that called
  `gpt-4o` (child row: `deployment_price` 0.25, `prompt_tokens` 1200, `cached_prompt_tokens` 800,
  `cache_creation_tokens` 100)
- **WHEN** the history is returned with `tokens`
- **THEN** `tokens` is `{ "prompt": 1200, "cached": 800, "cacheCreation": 100 }`

#### Scenario: An application's own usage report is not added

- **GIVEN** the same request, but `my-app` copies its model's usage into its own report, so its own row, which has
  no `deployment_price`, also has `prompt_tokens` 1200 and `cached_prompt_tokens` 800
- **WHEN** the history is returned with `tokens`
- **THEN** `tokens` is `{ "prompt": 1200, "cached": 800, "cacheCreation": 100 }`

#### Scenario: Messages and Responses calls are counted

- **GIVEN** a Claude Code call to `/anthropic/v1/messages` and a Codex call to the OpenAI Responses API, both priced, with
  `event_kind` `''`, `prompt_tokens` 5000 and 2000, `cached_prompt_tokens` 4000 and 1500, and
  `cache_creation_tokens` 600 and 0
- **WHEN** the history is returned with `tokens`
- **THEN** `tokens` is `{ "prompt": 7000, "cached": 5500, "cacheCreation": 600 }`

#### Scenario: Embedding rows are not counted

- **GIVEN** the caller's only rows in the window are priced embedding calls (`event_kind` `embedding`) with prompt
  tokens
- **WHEN** the history is returned with `tokens`
- **THEN** `tokens` is `{ "prompt": 0, "cached": 0, "cacheCreation": 0 }`, and the priced root spans that made them
  still count in `totals`

#### Scenario: Rows without a price are not counted

- **GIVEN** a call to a model without pricing, a call that failed (`503`) and a call that spending limits refused,
  each with a null `deployment_price` and non-zero `prompt_tokens`
- **WHEN** the history is returned with `tokens`
- **THEN** none of them adds to `prompt`, `cached` or `cacheCreation`

#### Scenario: A provider that reports no cache counters

- **GIVEN** two priced model rows: one with `prompt_tokens` 500 and NULL cache counters, one with `prompt_tokens` 300,
  `cached_prompt_tokens` 200 and `cache_creation_tokens` 0
- **WHEN** the history is returned with `tokens`
- **THEN** `tokens` is `{ "prompt": 800, "cached": 200, "cacheCreation": 0 }`

#### Scenario: Budget scope

- **WHEN** a caller requests `period=month&costObject=engineering&policy=policies/company/pro` and `tokens` is read
- **THEN** the token totals query filters on the window, the own-rows comparison, the three budget predicates and the
  priced-row condition on `deployment_price`, with no `event_kind` comparison and no root-span predicate

#### Scenario: A paid call that failed adds no tokens

- **GIVEN** a model call the budget's check marked `paid` whose upstream then answered `503`, so its row has outcome
  `paid`, a null `deployment_price` and `prompt_tokens` 900, and one paid call with `deployment_price` 0.25 and
  `prompt_tokens` 1200
- **WHEN** the caller requests that budget's history with `tokens`
- **THEN** `tokens.prompt` is `1200`

#### Scenario: No row in the window

- **GIVEN** ADAS answers the token totals query with one row whose sums are all null
- **WHEN** the history is returned
- **THEN** `tokens` is `{ "prompt": 0, "cached": 0, "cacheCreation": 0 }`

#### Scenario: The token totals stay confined to the caller's rows

- **WHEN** the token totals query is sent
- **THEN** its filter carries the own-rows comparison of `user_hash` with `caller.user_hash` as a top-level conjunct
  and holds no user identifier as a literal

#### Scenario: Token totals on the rollup

- **GIVEN** a caller whose schema lists `user_usage_hourly`, and rollup rows of the window with a `spend` and
  `prompt_tokens` 7000, `cached_prompt_tokens` 5500 and `cache_creation_tokens` 600 in total
- **WHEN** the history is returned with `tokens`
- **THEN** `tokens` is `{ "prompt": 7000, "cached": 5500, "cacheCreation": 600 }`, and the token totals document sums
  the three columns directly, with no `if` or `event_kind`, over the rows whose `spend` is not null

### Requirement: Token totals need the token columns

The BFF SHALL send the token totals query only when the caller's schema of the source it reads lists the columns that
query names, so that no query names a column a `columns` allowlist hides: on the log path `prompt_tokens`,
`cached_prompt_tokens`, `cache_creation_tokens`, `event_kind` and `deployment_price` of `dial_usage_log`; on the rollup
path the first three of `user_usage_hourly`, as a request reads the rollup only when `spend` is listed. Otherwise `tokens` SHALL be absent, one `warn` line SHALL name the missing
columns, and every other field SHALL be unchanged.

#### Scenario: Token columns hidden by an allowlist

- **GIVEN** the caller's `*` grant on `dial_usage_log` has a `columns` allowlist without `cache_creation_tokens`, so
  the caller's schema does not list it
- **WHEN** the caller requests `period=week`
- **THEN** no token totals query is sent, the body has `available: true` and no `tokens` key, every other field is as
  it would be with the column visible, and one `warn` line names `cache_creation_tokens` and the period

#### Scenario: The model price hidden without a budget

- **GIVEN** the caller's `*` grant on `dial_usage_log` has a `columns` allowlist that lists the four token columns and
  `total_price` but not `deployment_price`
- **WHEN** the caller requests `period=month` without a budget
- **THEN** no token totals query is sent, the body has `available: true` and no `tokens` key, `totals`, `daily`,
  `byModel` and `byClient` are as they would be with the column visible, and one `warn` line names `deployment_price`
  and the period

#### Scenario: A failed schema read without a budget

- **GIVEN** no budget, and the schema read fails while the daily totals and ranking succeed
- **WHEN** the history is returned
- **THEN** `available` is `true`, `tokens` and `byClient` are absent, and the failure is logged at `warn`

### Requirement: Fixed server-side queries

Every ADAS query document SHALL be a constant defined in the BFF. Only the window bounds (typed timestamp literals),
for the per-day model and served-by queries the already-ranked deployment or root names, for the per-day client query
the client names the client split returned, for the sessions MCP count the session ids the session page returned
(typed string literals in an `in` list), and in budget scope the
validated `costObject` and `policy` (string literals) vary. The breakdown mode, the read source (Usage read source)
and the caller's schema only select among the constant documents. The own-rows predicate is part of every document and
SHALL NOT vary. Every `dial_usage_log` document except the sessions MCP count SHALL carry the priced-row condition,
compared `ne` with a null literal: the price column it sums, or `deployment_price` for the token totals; the rollup
documents follow Fixed rollup documents. The BFF SHALL NOT build SQL, SHALL NOT use ADAS's SQL
endpoint, and SHALL NOT forward any other browser input into a query.

#### Scenario: Only bound values vary

- **WHEN** two requests for different periods are compared
- **THEN** their ADAS query documents differ only in the timestamp literal values

#### Scenario: Two users send identical documents

- **GIVEN** two different users request the same period at the same instant
- **WHEN** their ADAS query documents are compared
- **THEN** they are identical, because the caller is identified by ADAS from each request's token, not by the document

#### Scenario: The priced-row condition follows the scope

- **WHEN** the `dial_usage_log` daily totals, model ranking, per-day model, client split, per-day client, per-day
  without a root and served-by documents of a user-scope and a budget-scope request are inspected
- **THEN** each filter holds, after the window bounds, the own-rows predicate and the scope conjuncts, exactly one
  `{ "op": "ne", "args": [{ "type": "field", "name": <price> }, { "type": "value", "value_type": "null", "value": null }] }`
  whose `<price>` is `total_price` in user scope and `deployment_price` in budget scope, followed by any `in` list or
  root-null comparison

#### Scenario: The per-day client document

- **GIVEN** a client split whose first ranked names are `chat`, `unknown` and `claudecode`
- **WHEN** the per-day client query is sent
- **THEN** its filter is the client split's followed by `usage_client_identity.client_type` `in`
  `['chat', '', 'claudecode']` (`unknown` is read as the empty value of a row without one), it selects the UTC
  day, the client type, the decimal text of the summed price and `count()`, groups by the day and the client type,
  sorts by both ascending and asks for at most 310 rows

#### Scenario: Rows without a root are read by a constant query

- **GIVEN** a root mode
- **WHEN** the BFF reads the per-day spend of rows without a root
- **THEN** its document compares `root_deployment` with a null literal on the log path and with `''` on the rollup
  path, holds no name, and no query uses a function to replace a null root

#### Scenario: Only root modes name the root column

- **WHEN** the `dial_usage_log` documents of `model` and of a root mode are compared for the same budget and period
- **THEN** only the root mode's documents name `root_deployment`, and the daily totals, client split, per-day client
  and token totals documents are identical in both

#### Scenario: The latest counted request is a constant column of the daily totals

- **WHEN** the `dial_usage_log` daily totals documents of two requests for different periods, scopes or breakdown
  modes are compared
- **THEN** each selects the same `to_string(max(request_time))` column beside the day, spend and request columns, and
  they differ only as the daily totals documents did before that column existed

#### Scenario: The token totals document is constant

- **WHEN** the `dial_usage_log` token totals documents of a user-scope and a budget-scope request for the same period
  are compared
- **THEN** both select the same three sums, `sum(if(equals(event_kind, 'embedding'), 0, <counter>))` over
  `prompt_tokens`, `cached_prompt_tokens` and `cache_creation_tokens`; have no `group_by` and ask for one row; filter,
  after the window bounds, the own-rows predicate and the scope conjuncts, on exactly one priced-row condition on
  `deployment_price`; compare `event_kind` in no conjunct and carry no root-span predicate; and differ only in the
  scope conjuncts: none beside the own-rows predicate in user scope, the three budget predicates in budget scope

#### Scenario: The sessions documents price on deployment_price in both scopes

- **WHEN** the session page, totals, daily and day-bounds documents of a user-scope and a budget-scope sessions
  request are inspected
- **THEN** each filter holds, after the window bounds, the own-rows predicate and the scope conjuncts (none in user
  scope, the three budget predicates in budget scope), exactly one priced-row condition on `deployment_price`, and no
  root-span predicate; the MCP count holds `event_kind = 'mcp'`, `mcp_method = 'tools/call'` and the `in` list of
  session ids instead

### Requirement: Bounded upstream work

Each ADAS call SHALL be aborted after `ANALYTICS_TIMEOUT_MS` (default `10000`). A user request SHALL make no retries.
On the rollup path it SHALL make at most seven ADAS calls (eight in user scope or with `root`, nine with
`root_nested`) in at most three sequential steps, the rollup schema read first. On the log path the rollup schema read
SHALL be followed by at most seven calls (eight with `root`, nine with `root_nested`) in at most three further steps.
Each query SHALL request a bounded page: at most 31 daily rows, at most 310 per-day model rows, at most 1000 model rows, at
most 100 client rows, at most 310 per-day client rows, at most 31 per-day rows without a root, at most 1000 served-by
rows, one token totals row.

#### Scenario: Per-day model rows are bounded

- **GIVEN** a `month` window and a caller with 40 root deployments
- **WHEN** the history is built
- **THEN** the per-day model query asks only for the 10 top-ranked deployments, at most 310 rows

#### Scenario: Per-day client rows are bounded

- **GIVEN** a `month` window and a client split that lists 40 client types
- **WHEN** the history is built
- **THEN** the per-day client query asks only for the 10 top-ranked client types, at most 310 rows

#### Scenario: Root nested work is bounded

- **GIVEN** `root_nested`, a `month` window, a caller schema with the client-identity enrichment, and a budget with
  40 roots and rows without a root
- **WHEN** the history is built
- **THEN** on the rollup path the request makes at most nine ADAS calls in three sequential steps: the rollup schema
  read; the daily totals, ranking, client split and token totals; then the per-day split of the 10 top roots, the
  per-day rows without a root, the served-by rows of the 10 top roots and the per-day client split. On the log path
  the same steps follow the rollup schema read, with the `dial_usage_log` schema read in place of the rollup's: at
  most ten calls in four steps

#### Scenario: User scope work is bounded

- **GIVEN** a caller's schema that lists the client-identity enrichment and the token columns, and usage in the window
- **WHEN** the caller requests `period=month` without a budget
- **THEN** on the log path the request makes exactly eight ADAS calls in four sequential steps: the rollup schema
  read; the `dial_usage_log` schema read; the daily totals, ranking, client split and token totals; then the per-day
  model split and the per-day client split. The daily totals and ranking do not wait for the `dial_usage_log` schema
  read

#### Scenario: User scope work on the rollup is bounded

- **GIVEN** a caller's schema of `user_usage_hourly` that lists every column, usage in the window, and a ranking that
  lists no row without a root and returns fewer than 1000 rows
- **WHEN** the caller requests `period=month` without a budget
- **THEN** the request makes exactly seven ADAS calls in three sequential steps: the rollup schema read; the daily
  totals, ranking, client split and token totals; then the per-day model split and the per-day client split. A ranking
  that lists a row without a root adds the per-day query without a root to the third step

#### Scenario: Root work is bounded

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=root`, the same schema plus the budget and root columns, and a ranking that
  lists rows without a root
- **WHEN** the caller requests a budget's history
- **THEN** on the log path the request makes at most nine ADAS calls in four sequential steps, the rollup schema read
  first and the token totals query among those of the third step

#### Scenario: No token query without the token columns

- **GIVEN** a caller's schema of the source it reads without `cached_prompt_tokens`
- **WHEN** the caller requests `period=month` without a budget
- **THEN** no token totals query is sent, and the request makes at most seven ADAS calls on the log path, and at most
  seven on the rollup path (six when its ranking lists no row without a root)

#### Scenario: No per-day client query without client usage

- **GIVEN** a caller's schema with the client-identity enrichment and a client split that returns no row
- **WHEN** the history is built
- **THEN** the per-day client query is not sent, `byClient` is `[]` and every `daily[].byClient` is `{}`

#### Scenario: No query for rows without a root when the ranking shows none

- **GIVEN** a root mode and a ranking that lists no row without a root and returns fewer than 1000 rows
- **WHEN** the history is built
- **THEN** the per-day query for rows without a root is not sent and `byModel` has no `unattributed`

#### Scenario: A full ranking page still reads the rows without a root

- **GIVEN** a root mode and a ranking that returns its full page of 1000 rows, none without a root
- **WHEN** the history is built
- **THEN** the per-day query for rows without a root is sent, so such rows beyond the page are not counted in `other`

### Requirement: Spend across all budgets

Each window's figures SHALL cover the caller's priced model calls that any budget paid for: rows of the window whose
`budget_outcome` is `paid` and whose `deployment_price` is not null, whatever their cost object and policy, at any
depth of a call chain. `spend` SHALL be the sum of their `deployment_price`. `requests` SHALL be their number. Rows
without an outcome, with another outcome, or paid but without a price SHALL count neither. On the rollup path (Usage
read source) the same calls SHALL be read as the sums of `spend` and `calls` over the rollup rows whose
`budget_outcome` is `paid`.

#### Scenario: An application chain counts its paid model call once

- **GIVEN** in the window the user called application `my-app` (no outcome), which called `gpt-4o`, whose row has
  outcome `paid` and `deployment_price` 0.25
- **WHEN** the totals are returned
- **THEN** that window has spend `0.25` and requests `1`

#### Scenario: Calls of two budgets are summed

- **GIVEN** in the window one paid call of cost object `engineering` (0.10) and one of `research` (0.20)
- **WHEN** the totals are returned
- **THEN** that window has spend `0.3` and requests `2`

#### Scenario: Calls no budget paid for are not counted

- **GIVEN** in the window a model row whose `budget_outcome` is not `paid`, and a row written before DIAL Core logged
  the charged budget (no outcome)
- **WHEN** the totals are returned
- **THEN** neither adds to `spend` or `requests`

#### Scenario: A paid call without a price is not counted

- **GIVEN** in the current window one paid call with `deployment_price` 0.10, and one paid call whose upstream failed
  after the budget check, so its row has outcome `paid` and a null `deployment_price`
- **WHEN** the totals are returned
- **THEN** `current` has spend `0.1` and requests `1`, and `previous` follows the same rule

#### Scenario: The same calls on the rollup

- **GIVEN** a caller whose schema of `user_usage_hourly` lists `budget_outcome`, `spend` and `calls`, and the calls of
  the scenarios above
- **WHEN** the totals are returned
- **THEN** each window has the same spend and requests as on the log path, read from the rollup's paid rows

### Requirement: Spend totals fixed queries

The route SHALL send one fixed aggregate document per window. On the log path its filter SHALL be the window bounds,
the own-rows predicate, `budget_outcome = 'paid'` and `deployment_price IS NOT NULL` (`ne` against a null literal),
with no cost object, policy or root-span condition. It SHALL select the exact decimal text of `sum(deployment_price)`
and `count()`, group by nothing and ask for one row. On the rollup path it SHALL be the totals document of Fixed rollup
documents. Only the window's timestamp literals SHALL vary.

#### Scenario: The document of a window

- **GIVEN** the window `2026-10-01T00:00:00.000Z` to `2026-10-20T14:05:09.120Z`, and a caller whose schema does not
  list `user_usage_hourly`
- **WHEN** its query is sent to `POST /v1/queries/execute`
- **THEN** the body is:

```json
{
  "entity": "dial_usage_log",
  "mode": "aggregate",
  "filter": {
    "op": "and",
    "args": [
      { "op": "ge", "args": [{ "type": "field", "name": "request_time" }, { "type": "value", "value_type": "timestamp", "value": "1790812800000" }] },
      { "op": "lt", "args": [{ "type": "field", "name": "request_time" }, { "type": "value", "value_type": "timestamp", "value": "1792505109120" }] },
      { "op": "eq", "args": [{ "type": "field", "name": "user_hash" }, { "type": "param", "name": "caller.user_hash" }] },
      { "op": "eq", "args": [{ "type": "field", "name": "budget_outcome" }, { "type": "value", "value_type": "string", "value": "paid" }] },
      { "op": "ne", "args": [{ "type": "field", "name": "deployment_price" }, { "type": "value", "value_type": "null", "value": null }] }
    ]
  },
  "select": [
    { "expr": { "type": "fn", "name": "to_string", "args": [{ "type": "fn", "name": "sum", "args": [{ "type": "field", "name": "deployment_price" }] }] }, "as": "usage_spend" },
    { "expr": { "type": "fn", "name": "count", "args": [] }, "as": "usage_requests" }
  ],
  "group_by": [],
  "sort": [],
  "page": { "type": "offset", "offset": 0, "limit": 1 }
}
```

#### Scenario: Only the window varies

- **WHEN** the current and previous documents of one request, or the documents of two users at the same instant, are
  compared
- **THEN** they differ only in the two timestamp literal values, and every document carries the own-rows comparison
  and the caller's bearer token

#### Scenario: More than one row is an unexpected response

- **GIVEN** ADAS returns two rows, or a spend cell that is not decimal text, for a totals query
- **WHEN** the response is built
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`

### Requirement: Spend totals require the budget columns

Before any usage query the route SHALL choose its source (Usage read source): the rollup when the caller's schema of
`user_usage_hourly` lists `budget_outcome`, `spend` and `calls`. On the log path it SHALL then read the caller's schema
of `dial_usage_log`. When it lacks `budget_outcome` or `deployment_price`, the only columns its queries read beyond the
window and own-rows columns, it SHALL answer `budget_unsupported`, send no usage query and log one `warn` naming them.
A `dial_usage_log` schema read answered `401`, `403` or `404` SHALL answer `forbidden` with the grant hint at `warn`,
any other failed read `unavailable`, with no usage query.

#### Scenario: ADAS without budget columns

- **GIVEN** the caller's schema does not list `user_usage_hourly`, and its schema of `dial_usage_log` lists no budget
  columns
- **WHEN** the client requests `period=month`
- **THEN** the body is `{ "available": false, "reason": "budget_unsupported" }` and no query is executed

#### Scenario: The rollup needs no sensitive clearance for the totals

- **GIVEN** the caller's schema of `user_usage_hourly` lists `budget_outcome`, `spend` and `calls` but not
  `budget_policy` or `budget_cost_object`
- **WHEN** the client requests `period=month`
- **THEN** both window queries are sent on `user_usage_hourly`, each with the own-rows predicate, and the body is the
  available variant

#### Scenario: The budget policy is hidden from the caller

- **GIVEN** the caller's schema lists `budget_outcome` and `deployment_price` but not `budget_policy` (a `*` entry
  without the `sensitive` clearance) or `budget_cost_object`
- **WHEN** the client requests `period=month`
- **THEN** both window queries are sent, each with the own-rows predicate, and the body is the available variant

#### Scenario: The price column is hidden from the caller

- **GIVEN** the caller's schema lists the three budget columns but not `deployment_price`
- **WHEN** the client requests `period=month`
- **THEN** the body is `{ "available": false, "reason": "budget_unsupported" }`, no query is executed, and one `warn`
  line names `deployment_price` and contains no token

#### Scenario: A refused schema read

- **WHEN** ADAS answers the schema read with `403`
- **THEN** the body is `{ "available": false, "reason": "forbidden" }` and no query is executed

#### Scenario: A caller without a read grant

- **GIVEN** the caller has no `get` grant on `user_usage_hourly` or `dial_usage_log`, so ADAS answers both schema
  reads with `404`
- **WHEN** the client requests `period=month`
- **THEN** the body is `{ "available": false, "reason": "forbidden" }`, no query is executed, and one `warn` line names
  the read grant on `dial_usage_log` and contains no token

#### Scenario: A failed schema read

- **WHEN** ADAS answers the schema read with `502`
- **THEN** the body is `{ "available": false, "reason": "unavailable" }` and no query is executed

### Requirement: Spend totals bounded work

Each ADAS call SHALL be aborted after `ANALYTICS_TIMEOUT_MS`. A totals request SHALL make no retries. On the rollup
path it SHALL make three ADAS calls in two sequential steps: the rollup schema read, then both window queries together.
On the log path it SHALL make at most four in three steps: the rollup schema read, the `dial_usage_log` schema read,
then both window queries together. Each query SHALL ask for at most one row.

#### Scenario: Three calls in two steps

- **GIVEN** a configured ADAS whose caller schema of `user_usage_hourly` lists the totals columns
- **WHEN** a client requests `period=month`
- **THEN** ADAS receives exactly one schema read and then two queries, the second sent before the first is answered

#### Scenario: Four calls in three steps on the log path

- **GIVEN** a configured ADAS that answers the schema read of `user_usage_hourly` with `404` and lists the budget
  columns of `dial_usage_log`
- **WHEN** a client requests `period=month`
- **THEN** ADAS receives the two schema reads one after the other and then two queries on `dial_usage_log`, the second
  sent before the first is answered

### Requirement: Usage history service specs are organized per concern

The cases of `UsageHistoryService` SHALL live in per-concern spec files in `apps/chat-api/src/usage-history/tests/`:

| File | Describe blocks |
| --- | --- |
| `usage-history.service.availability.spec.ts` | `access`, `available history`, `unavailable states`, `client breakdown` |
| `usage-history.service.budget.spec.ts` | `budget scope`, `budget breakdown modes` |
| `usage-history.service.totals.spec.ts` | `priced rows`, `token totals` |
| `usage-history.service.rollup.spec.ts` | `read source`, `rollup figures`, `call concurrency` |

Each file SHALL wrap its blocks in `describe('UsageHistoryService', …)` with the outer setup, which starts a fake ADAS server, freezes `Date` and spies on the logger. Full test names are therefore unchanged.

`usage-history-service.fixtures.ts` SHALL hold the fake ADAS schemas, queries and request helpers. Every function it exports SHALL declare its return type.

Splitting SHALL NOT drop, rename or weaken a case.

#### Scenario: Each file passes alone

- **WHEN** any one of the four files runs on its own
- **THEN** all of its cases pass
