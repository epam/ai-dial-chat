## MODIFIED Requirements

### Requirement: Available response shape

When ADAS answers, the body SHALL have `available: true`, `period` `{ name, from, to }` (ISO-8601 UTC with
milliseconds), `currency: "USD"`, `totals` `{ spend, requests }`, `daily` and `byModel`. `byClient` is optional, and
so is `budget`, present only in budget scope. `latestRequestAt` is optional (Latest counted request), and so is
`tokens` `{ prompt, cached, cacheCreation }` (Prompt token totals). Every `spend` SHALL be a JSON number rounded to 6
decimal places, half away from zero. Every `requests` and every `tokens` figure SHALL be a non-negative integer.

#### Scenario: Example available response

- **GIVEN** a session, a configured and reachable ADAS whose caller schema lists the client-identity enrichment and
  the token columns, and the request instant `2026-11-03T10:00:00.000Z`
- **WHEN** the client sends `GET /api/v1/user/usage/history?period=month`
- **THEN** the response is `200` with a body of this shape:

```json
{
  "available": true,
  "period": { "name": "month", "from": "2026-11-01T00:00:00.000Z", "to": "2026-11-03T10:00:00.000Z" },
  "latestRequestAt": "2026-11-03T09:52:17.204Z",
  "currency": "USD",
  "totals": { "spend": 1.234568, "requests": 42 },
  "tokens": { "prompt": 182400, "cached": 121600, "cacheCreation": 9800 },
  "daily": [
    { "date": "2026-11-01", "spend": 0, "requests": 0, "byModel": {} },
    { "date": "2026-11-02", "spend": 1.0, "requests": 30, "byModel": { "gpt-4o": 0.9, "my-app": 0.1 } },
    { "date": "2026-11-03", "spend": 0.234568, "requests": 12, "byModel": { "gpt-4o": 0.234568 } }
  ],
  "byModel": [
    { "deployment": "gpt-4o", "spend": 1.134568, "requests": 39 },
    { "deployment": "my-app", "spend": 0.1, "requests": 3 }
  ],
  "byClient": [
    { "client": "chat", "spend": 1.0, "requests": 35 },
    { "client": "claudecode", "spend": 0.234568, "requests": 7 }
  ]
}
```

#### Scenario: Example budget response with the models behind each root

- **GIVEN** the same instant, `ANALYTICS_BUDGET_BREAKDOWN=root_nested`, a caller's ADAS without the client-identity
  enrichment and with a `columns` allowlist that hides the token columns, and paid calls of the budget under alias
  `pro-tier` (served by `gpt-4o` and `gpt-4o-mini`), application `my-app` (served by `gpt-4o`) and two calls whose
  rows have no root
- **WHEN** the client sends `GET /api/v1/user/usage/history?period=month&costObject=engineering&policy=policies/company/pro`
- **THEN** the response is `200` with a body of this shape, with no `byClient` and no `tokens`, and with
  `latestRequestAt` taken from the latest paid model call of the budget:

```json
{
  "available": true,
  "period": { "name": "month", "from": "2026-11-01T00:00:00.000Z", "to": "2026-11-03T10:00:00.000Z" },
  "latestRequestAt": "2026-11-03T09:41:05.000Z",
  "budget": { "costObject": "engineering", "policy": "policies/company/pro", "breakdown": "root_nested" },
  "currency": "USD",
  "totals": { "spend": 1.234568, "requests": 42 },
  "daily": [
    { "date": "2026-11-01", "spend": 0, "requests": 0, "byModel": {} },
    { "date": "2026-11-02", "spend": 1.0, "requests": 30, "byModel": { "pro-tier": 0.9, "my-app": 0.1 } },
    { "date": "2026-11-03", "spend": 0.234568, "requests": 12, "byModel": { "pro-tier": 0.2, "unattributed": 0.034568 } }
  ],
  "byModel": [
    {
      "deployment": "pro-tier",
      "spend": 1.1,
      "requests": 37,
      "servedBy": [
        { "deployment": "gpt-4o", "spend": 0.8, "requests": 30 },
        { "deployment": "gpt-4o-mini", "spend": 0.3, "requests": 7 }
      ]
    },
    {
      "deployment": "my-app",
      "spend": 0.1,
      "requests": 3,
      "servedBy": [{ "deployment": "gpt-4o", "spend": 0.1, "requests": 3 }]
    },
    { "deployment": "unattributed", "spend": 0.034568, "requests": 2 }
  ]
}
```

#### Scenario: Money is rounded to six decimals

- **GIVEN** ADAS reports a window spend of `0.123456789012`
- **WHEN** the response is built
- **THEN** `totals.spend` is `0.123457`

#### Scenario: Currency is always USD

- **WHEN** any available response is returned
- **THEN** `currency` is `"USD"`. ADAS prices carry no currency, and DIAL Core prices are configured in USD.

### Requirement: Root-span counting

Each user request SHALL be counted once. Every figure except `tokens` SHALL come only from root spans of the usage log
(`parent_deployment` is null). Spend SHALL be the sum of the root span's chain-inclusive `total_price`, and a null price
SHALL count as zero. `requests` SHALL be the number of root spans. Child spans of a call chain SHALL contribute neither
spend nor requests. `tokens` follows its own scope (Prompt token totals), and `latestRequestAt` the root spans.

#### Scenario: An application chain counts once

- **GIVEN** the user made one request to application `my-app` (root span, `total_price` 0.30), which called `gpt-4o`
  (child span, `parent_deployment` `my-app`, `total_price` 0.25)
- **WHEN** the history is returned
- **THEN** `totals` is `{ "spend": 0.3, "requests": 1 }` and `byModel` holds `my-app` with spend `0.3` and no `gpt-4o`
  entry

#### Scenario: A root span without a price counts as a request

- **GIVEN** a root span whose `total_price` is null
- **WHEN** the history is returned
- **THEN** it adds `1` to `requests` and `0` to `spend`

#### Scenario: Tokens of an application chain come from its model rows

- **GIVEN** the same request to `my-app`, whose own row reports no usage, and whose `gpt-4o` child row reports
  `prompt_tokens` 1200 and `cached_prompt_tokens` 800
- **WHEN** the history is returned with `tokens`
- **THEN** `totals` is still `{ "spend": 0.3, "requests": 1 }`, and `tokens` is
  `{ "prompt": 1200, "cached": 800, "cacheCreation": 0 }`

### Requirement: Fixed server-side queries

Every ADAS query document SHALL be a constant defined in the BFF. Only the window bounds (typed timestamp literals),
for the per-day model and served-by queries the already-ranked deployment or root names (typed string literals in an
`in` list), and in budget scope the validated `costObject` and `policy` (string literals) vary. The breakdown mode
only selects among the constant documents. The own-rows predicate is part of every document and SHALL NOT vary. The
BFF SHALL NOT build SQL, SHALL NOT use ADAS's SQL endpoint, and SHALL NOT forward any other browser input into a query.

#### Scenario: Only bound values vary

- **WHEN** two requests for different periods are compared
- **THEN** their ADAS query documents differ only in the timestamp literal values

#### Scenario: Two users send identical documents

- **GIVEN** two different users request the same period at the same instant
- **WHEN** their ADAS query documents are compared
- **THEN** they are identical, because the caller is identified by ADAS from each request's token, not by the document

#### Scenario: Rows without a root are read by a constant query

- **GIVEN** a root mode
- **WHEN** the BFF reads the per-day spend of rows without a root
- **THEN** its document compares `root_deployment` with a null literal and holds no name, and no query uses a
  function to replace a null root

#### Scenario: Only root modes name the root column

- **WHEN** the documents of `model` and of a root mode are compared for the same budget and period
- **THEN** only the root mode's documents name `root_deployment`, and the daily totals, client split and token totals
  documents are identical in both

#### Scenario: The latest counted request is a constant column of the daily totals

- **WHEN** the daily totals documents of two requests for different periods, scopes or breakdown modes are compared
- **THEN** each selects the same `to_string(max(request_time))` column beside the day, spend and request columns, and
  they differ only as the daily totals documents did before that column existed

#### Scenario: The token totals document is constant

- **WHEN** the token totals documents of a user-scope and a budget-scope request for the same period are compared
- **THEN** both select the same three token sums, compare `event_kind` with the string literal `llm_call`, have no
  `group_by` and ask for one row, and differ only in the scope conjuncts: none beside the own-rows predicate in user
  scope, the three budget predicates in budget scope

### Requirement: Bounded upstream work

Each ADAS call SHALL be aborted after `ANALYTICS_TIMEOUT_MS` (default `10000`). A user request SHALL make no retries
and at most six ADAS calls (seven with `root`, eight with `root_nested`), in at most three sequential steps. Each query
SHALL request a bounded page: at most 31 daily rows, at most 310 per-day model rows, at most 1000 model rows, at most
100 client rows, at most 31 per-day rows without a root, at most 1000 served-by rows, one token totals row.

#### Scenario: Per-day model rows are bounded

- **GIVEN** a `month` window and a caller with 40 root deployments
- **WHEN** the history is built
- **THEN** the per-day model query asks only for the 10 top-ranked deployments, at most 310 rows

#### Scenario: Root nested work is bounded

- **GIVEN** `root_nested`, a `month` window and a budget with 40 roots and rows without a root
- **WHEN** the history is built
- **THEN** the request makes at most eight ADAS calls in three sequential steps: the schema read; the daily totals,
  ranking, client split and token totals; then the per-day split of the 10 top roots, the per-day rows without a root
  and the served-by rows of the 10 top roots, sent together

#### Scenario: User scope work is bounded

- **GIVEN** a caller's schema that lists the client-identity enrichment and the token columns, and usage in the window
- **WHEN** the caller requests `period=month` without a budget
- **THEN** the request makes exactly six ADAS calls in three sequential steps: the schema read; the daily totals,
  ranking, client split and token totals; then the per-day model split

#### Scenario: Root work is bounded

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=root`, the same schema plus the budget and root columns, and a ranking that
  lists rows without a root
- **WHEN** the caller requests a budget's history
- **THEN** the request makes at most seven ADAS calls in three sequential steps, the token totals query among those of
  the second step

#### Scenario: No token query without the token columns

- **GIVEN** a caller's schema without `cached_prompt_tokens`
- **WHEN** the caller requests `period=month` without a budget
- **THEN** no token totals query is sent, and the request makes at most five ADAS calls

#### Scenario: No query for rows without a root when the ranking shows none

- **GIVEN** a root mode and a ranking that lists no row without a root and returns fewer than 1000 rows
- **WHEN** the history is built
- **THEN** the per-day query for rows without a root is not sent and `byModel` has no `unattributed`

#### Scenario: A full ranking page still reads the rows without a root

- **GIVEN** a root mode and a ranking that returns its full page of 1000 rows, none without a root
- **WHEN** the history is built
- **THEN** the per-day query for rows without a root is sent, so such rows beyond the page are not counted in `other`

### Requirement: OpenAPI and generated client contract

The route SHALL have OpenAPI operationId `getUserUsageHistory`, tag `user`, a query DTO with an enum `period`, and one
response DTO in which `available` is required and the other fields are documented as variant-dependent. The reason
values SHALL be a named enum schema. The route SHALL appear in `libs/chat-api-client/openapi.json` and in the generated
`@epam/ai-dial-chat-api-client` as `getUserUsageHistory({ period })`.

#### Scenario: Generated client exposes the operation

- **WHEN** `npm run openapi` regenerates the client
- **THEN** the generated `UserApi` (or the tag's API class) has `getUserUsageHistory` taking a `period` enum and
  returning a typed `UserUsageHistoryResponseDto`, with no `any` in the endpoint signature

#### Scenario: Documented status codes

- **WHEN** the OpenAPI document is generated
- **THEN** the operation documents `200` (both variants), `400` (invalid `period`) and `401` (no session)

#### Scenario: Generated client types the freshness and token fields

- **WHEN** `npm run openapi` regenerates the client
- **THEN** `UserUsageHistoryResponseDto` has an optional string `latestRequestAt` and an optional `tokens` of a new
  `UsageHistoryTokensDto` whose `prompt`, `cached` and `cacheCreation` are required numbers, `getUserUsageHistory`
  keeps its parameters and return type, and `available` stays the only required field of the response

### Requirement: Feature exposure and observability

The route SHALL NOT be gated by `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES`. Only `ANALYTICS_URL` enables it. The
BFF SHALL log each unavailable outcome once per request: `warn` for `forbidden`, for a degraded `byClient`, for
omitted `tokens` and for a root breakdown without the `root_deployment` column, `error` for every other
`unavailable`. Logs SHALL carry the period
and ADAS status, never the token or response rows. No new metric is added. The existing HTTP metrics interceptor
covers the route.

#### Scenario: Unavailable outcome is logged

- **GIVEN** ADAS answers `502`
- **WHEN** a history request completes
- **THEN** one `error` log line names the ADAS status and the period, and contains neither the token nor any row data

#### Scenario: Missing root column is logged as a configuration warning

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=root_nested` and a caller's schema without `root_deployment`
- **WHEN** a budget history request completes
- **THEN** one `warn` log line names `root_deployment`, DIAL Analytics 0.25, `root_nested` and the period, and no
  `error` line is logged

#### Scenario: No UI surface

- **WHEN** this capability ships
- **THEN** it adds no user-visible string, i18n key, RTL behavior or accessibility surface. Those belong to the first
  UI consumer.

### Requirement: Budget breakdown mode

The server setting `ANALYTICS_BUDGET_BREAKDOWN` SHALL choose how a history narrowed to a budget groups its paid model
rows: `model` (the default) by the model that served each call, `root` by the `root_deployment` the user called, and
`root_nested` as `root` with the models that served each root. The setting SHALL NOT change the user's whole history.
An available budget response SHALL echo the mode as `budget.breakdown`.

#### Scenario: Model mode keeps today's output

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN` is unset or `model`
- **WHEN** a caller requests `period=month&costObject=engineering&policy=policies/company/pro`
- **THEN** every ADAS query document is the budget-scope document this specification defines without a root
  breakdown, no document names `root_deployment`, schema discovery requires no column beyond the budget columns, and
  the body is the budget history with `budget.breakdown: "model"`

#### Scenario: Root mode groups by what the user called

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=root`, and the user called alias `pro-tier`, whose paid calls `gpt-4o` served
- **WHEN** the caller requests that budget's history
- **THEN** `byModel` has an entry `pro-tier` and none for `gpt-4o`, no entry has `servedBy`, and `budget.breakdown`
  is `"root"`

#### Scenario: Root nested mode lists the models that served each root

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=root_nested` and the same calls
- **WHEN** the caller requests that budget's history
- **THEN** the `pro-tier` entry has `servedBy: [{ "deployment": "gpt-4o", "spend": <its spend>, "requests": <its
  calls> }]`, and `budget.breakdown` is `"root_nested"`

#### Scenario: The whole history ignores the mode

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=root_nested`
- **WHEN** a caller requests `period=week` without a budget
- **THEN** every query except the token totals keeps the root-span predicate and `total_price`, the token totals
  document is the one sent in `model`, none names `root_deployment`, schema discovery requires no new column, no
  `byModel` entry has `servedBy`, and the body has no `budget`

#### Scenario: Generated client types the new fields

- **WHEN** `npm run openapi` regenerates the client
- **THEN** `UsageHistoryBudgetDto` has an optional `breakdown` typed by the named enum `UsageHistoryBudgetBreakdown`
  (`model`, `root`, `root_nested`), `UsageHistoryModelEntryDto` has an optional `servedBy` array of
  `UsageHistoryServedByEntryDto` (`deployment`, `spend`, `requests`), and `getUserUsageHistory` is otherwise unchanged

## ADDED Requirements

### Requirement: Latest counted request

An available body SHALL include `latestRequestAt` when the window has a counted row: the latest `request_time` among
the rows its `totals` count, in the same scope, as ISO-8601 UTC with milliseconds. It SHALL be absent when no row is
counted. It is the time of the latest counted request, not an ingest watermark: rows ingested later can move it. It
SHALL add no ADAS call.

#### Scenario: Latest request across days

- **GIVEN** a `week` window whose daily totals report a latest request of `2026-11-02 18:20:01.500` on Monday and
  `2026-11-03 09:52:17.204` on Tuesday
- **WHEN** the history is returned
- **THEN** `latestRequestAt` is `"2026-11-03T09:52:17.204Z"`

#### Scenario: Empty window

- **GIVEN** the caller has no counted row in the window
- **WHEN** the history is returned
- **THEN** `available` is `true` and the body has no `latestRequestAt` key

#### Scenario: Budget scope

- **GIVEN** a budget whose latest paid model call in the window was at `2026-11-03T09:41:05.000Z`, and a later call
  of the same user that no budget paid for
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

### Requirement: Prompt token totals

When read, an available body SHALL include `tokens` `{ prompt, cached, cacheCreation }`: the window's sums of
`prompt_tokens`, `cached_prompt_tokens` and `cache_creation_tokens` over the caller's own `event_kind = 'llm_call'`
rows at any depth of the call chain, and in budget scope over those of the budget's paid rows. `prompt` includes
`cached` and `cacheCreation`. A NULL counter SHALL count as zero.

#### Scenario: Model rows under an application are counted

- **GIVEN** a request to application `my-app` (own row: `prompt_tokens` 0) that called `gpt-4o` (child row:
  `prompt_tokens` 1200, `cached_prompt_tokens` 800, `cache_creation_tokens` 100)
- **WHEN** the history is returned with `tokens`
- **THEN** `tokens` is `{ "prompt": 1200, "cached": 800, "cacheCreation": 100 }`

#### Scenario: Embedding rows are not counted

- **GIVEN** the caller's only rows in the window are embedding calls (`event_kind` `embedding`) with prompt tokens
- **WHEN** the history is returned with `tokens`
- **THEN** `tokens` is `{ "prompt": 0, "cached": 0, "cacheCreation": 0 }`

#### Scenario: A provider that reports no cache counters

- **GIVEN** two `llm_call` rows: one with `prompt_tokens` 500 and NULL cache counters, one with `prompt_tokens` 300,
  `cached_prompt_tokens` 200 and `cache_creation_tokens` 0
- **WHEN** the history is returned with `tokens`
- **THEN** `tokens` is `{ "prompt": 800, "cached": 200, "cacheCreation": 0 }`

#### Scenario: Budget scope

- **WHEN** a caller requests `period=month&costObject=engineering&policy=policies/company/pro` and `tokens` is read
- **THEN** the token totals query filters on the window, the own-rows comparison, the three budget predicates and
  `event_kind = 'llm_call'`, and no root-span predicate

#### Scenario: No row in the window

- **GIVEN** ADAS answers the token totals query with one row whose sums are all null
- **WHEN** the history is returned
- **THEN** `tokens` is `{ "prompt": 0, "cached": 0, "cacheCreation": 0 }`

#### Scenario: The token totals stay confined to the caller's rows

- **WHEN** the token totals query is sent
- **THEN** its filter carries the own-rows comparison of `user_hash` with `caller.user_hash` as a top-level conjunct
  and holds no user identifier as a literal

### Requirement: Token totals need the token columns

The BFF SHALL send the token totals query only when the caller's schema of `dial_usage_log` lists `prompt_tokens`,
`cached_prompt_tokens`, `cache_creation_tokens` and `event_kind`, so that no query names a column a `columns`
allowlist hides. Otherwise `tokens` SHALL be absent, one `warn` line SHALL name the missing columns, and every other
field SHALL be unchanged.

#### Scenario: Token columns hidden by an allowlist

- **GIVEN** the caller's `*` grant on `dial_usage_log` has a `columns` allowlist without `cache_creation_tokens`, so
  the caller's schema does not list it
- **WHEN** the caller requests `period=week`
- **THEN** no token totals query is sent, the body has `available: true` and no `tokens` key, every other field is as
  it would be with the column visible, and one `warn` line names `cache_creation_tokens` and the period

#### Scenario: A failed schema read without a budget

- **GIVEN** no budget, and the schema read fails while the daily totals and ranking succeed
- **WHEN** the history is returned
- **THEN** `available` is `true`, `tokens` and `byClient` are absent, and the failure is logged at `warn`

### Requirement: Token totals never fail the history

A failure of the token totals query (any ADAS status, a timeout, a network error) or a response that is not one row of
non-negative integer or null sums SHALL omit `tokens` and log one `warn` line with the period and the cause, never the
token or row values. It SHALL NOT change the `available` outcome, the reason, or any other field.

#### Scenario: The token query fails

- **GIVEN** the required queries succeed and ADAS answers the token totals query with `503`
- **WHEN** the history is returned
- **THEN** `available` is `true`, `tokens` is absent, every other field is unchanged, and one `warn` line is logged

#### Scenario: The token query alone is rejected

- **GIVEN** the required queries succeed and ADAS answers the token totals query with `400`
- **WHEN** the history is returned
- **THEN** `available` is `true`, `tokens` is absent, and the failure is logged at `warn`, not as `forbidden`

#### Scenario: A malformed token row

- **GIVEN** the token totals query answers a row whose `prompt` sum is `-5`, `12.5`, `"abc"`, or two rows
- **WHEN** the history is returned
- **THEN** `available` is `true`, `tokens` is absent, and one `warn` line names a malformed token response

#### Scenario: A required query fails while the token query succeeds

- **GIVEN** the token totals query succeeds and ADAS answers the daily totals query with `503`
- **WHEN** the history is returned
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, with no `tokens`
