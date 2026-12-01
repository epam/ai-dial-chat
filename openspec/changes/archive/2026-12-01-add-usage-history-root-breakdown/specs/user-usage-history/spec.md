# Spec Delta

## ADDED Requirements

### Requirement: Budget breakdown mode

The server setting `ANALYTICS_BUDGET_BREAKDOWN` SHALL choose how a history narrowed to a budget groups its paid model
rows: `model` (the default) by the model that served each call, `root` by the `root_deployment` the user called, and
`root_nested` as `root` with the models that served each root. The setting SHALL NOT change the user's whole history.
An available budget response SHALL echo the mode as `budget.breakdown`.

#### Scenario: Model mode keeps today's output

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN` is unset or `model`
- **WHEN** a caller requests `period=month&costObject=engineering&policy=policies/company/pro`
- **THEN** every ADAS query document is the one sent before this setting existed, no document names
  `root_deployment`, schema discovery requires no column beyond the budget columns, and the body equals the previous
  body plus `budget.breakdown: "model"`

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
- **THEN** the queries keep the root-span predicate and `total_price`, none names `root_deployment`, schema discovery
  requires no new column, no `byModel` entry has `servedBy`, and the body has no `budget`

#### Scenario: Generated client types the new fields

- **WHEN** `npm run openapi` regenerates the client
- **THEN** `UsageHistoryBudgetDto` has an optional `breakdown` typed by the named enum `UsageHistoryBudgetBreakdown`
  (`model`, `root`, `root_nested`), `UsageHistoryModelEntryDto` has an optional `servedBy` array of
  `UsageHistoryServedByEntryDto` (`deployment`, `spend`, `requests`), and `getUserUsageHistory` is otherwise unchanged

### Requirement: Root grouping of a budget

In `root` and `root_nested`, the budget's model ranking and per-day split SHALL group the paid model rows by
`root_deployment`, still summing `deployment_price`. `byModel` SHALL hold the top 10 named roots, then `other` with
the remainder, then one entry `unattributed` for the rows without a root. Each entry's `requests` SHALL count the paid
model calls of that entry. A null root SHALL be accepted only in these modes.

#### Scenario: Twelve roots and rows without a root

- **GIVEN** a root mode, 12 named roots with paid calls in the window, and paid calls whose rows have no root
- **WHEN** the history is returned
- **THEN** `byModel` has 12 entries: the 10 highest-spend roots, then `other` with the summed spend and requests of
  the remaining two, then `unattributed`, and the entries sum to `totals` up to rounding

#### Scenario: A root can be a route

- **GIVEN** a root mode and paid calls under a config route `my-route` the user called
- **WHEN** the history is returned
- **THEN** `byModel` names `my-route` like any other root

#### Scenario: A null deployment in model mode is an unexpected response

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=model` and ADAS returns a ranking row whose `deployment` is null
- **WHEN** the history is built
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`

#### Scenario: A malformed root cell is an unexpected response

- **GIVEN** a root mode and ADAS returns a ranking or per-day row whose `root_deployment` is a number or an empty
  string
- **WHEN** the history is built
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`

### Requirement: Reserved names in a root breakdown

In `root` and `root_nested`, a real root named `other` or `unattributed` SHALL NOT be listed by name: its usage SHALL
count in `other`, which then exists. Both names SHALL therefore always mean the remainder and the rows without a root,
and a real root with either name SHALL NOT get `servedBy`. `model` mode SHALL keep its rule: a real deployment named
`other` is folded into `other` when a remainder exists, and listed by name otherwise.

#### Scenario: A real root named other

- **GIVEN** a root mode and two named roots: `other`, a deployment the user called, with the higher spend, and
  `pro-tier`
- **WHEN** the history is returned
- **THEN** `byModel` lists `pro-tier`, then `other` with the usage of the root named `other`; in `root_nested` only
  `pro-tier` has `servedBy`

#### Scenario: A real root named unattributed

- **GIVEN** a root mode and two named roots, `pro-tier` and a deployment the user called named `unattributed`
- **WHEN** the history is returned
- **THEN** `byModel` lists `pro-tier`, then `other` with the usage of the root named `unattributed`, then
  `unattributed` only when rows without a root exist

### Requirement: Unattributed budget spend

The `unattributed` entry SHALL hold every paid model row of the window whose `root_deployment` is null, and SHALL
appear only when that spend or that count is non-zero. It SHALL NOT be folded into a named root or into `other`, and
SHALL count in `totals`.

#### Scenario: A month that started before Core recorded the root

- **GIVEN** a root mode, and the budget's paid rows from the 1st to the 10th have no `root_deployment` because DIAL
  Core wrote them before it recorded the field
- **WHEN** the caller requests `period=month`
- **THEN** `byModel` ends with `unattributed` holding the spend and calls of those rows, and each `daily` entry from
  the 1st to the 10th has only the key `unattributed`

#### Scenario: Only rows without a root

- **GIVEN** a root mode and no paid row of the window has a root
- **WHEN** the history is returned
- **THEN** `byModel` is exactly `[{ "deployment": "unattributed", "spend": <totals.spend>, "requests":
  <totals.requests> }]` and each day's `byModel` is `{ "unattributed": <that day's spend> }` or empty

#### Scenario: Every row has a root

- **GIVEN** a root mode and every paid row of the window has a root
- **WHEN** the history is returned
- **THEN** `byModel` has no `unattributed` entry and no `daily` entry has that key

### Requirement: Models that served a root

In `root_nested` every named root entry SHALL have `servedBy`: the models (`deployment`) that served that root's paid
calls in the window, each with `spend` and `requests`, ordered by spend descending, then requests descending, then name
ascending. Each `spend` SHALL be rounded on its own. `other` and `unattributed` SHALL have no `servedBy`. `servedBy`
SHALL NOT be capped per root.

#### Scenario: An alias served by two models

- **GIVEN** `root_nested`, and alias `pro-tier` whose paid calls `gpt-4o` served for 0.8 USD (30 calls) and
  `gpt-4o-mini` for 0.3 USD (7 calls)
- **WHEN** the history is returned
- **THEN** the `pro-tier` entry has spend `1.1`, requests `37` and `servedBy`
  `[{ "deployment": "gpt-4o", "spend": 0.8, "requests": 30 }, { "deployment": "gpt-4o-mini", "spend": 0.3, "requests": 7 }]`

#### Scenario: Served spend is rounded per entry

- **GIVEN** `root_nested` and a root served by two models of exactly 0.1234564 USD each
- **WHEN** the history is returned
- **THEN** the root's spend is `0.246913` and each `servedBy` spend is `0.123456`: the exact sums are equal, and the
  rounded parts differ from the rounded root by at most 0.0000005 per entry

#### Scenario: Root mode has no second level

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=root`
- **WHEN** the history is returned
- **THEN** no `byModel` entry has `servedBy`

#### Scenario: A failed served-by read returns no partial data

- **GIVEN** `root_nested`, the daily totals and ranking queries succeed, and ADAS answers the served-by query with
  `503` (or `400`)
- **WHEN** the history request completes
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, logged at `error`, and no `byModel` without
  `servedBy` is returned

### Requirement: Served-by sums and remainder

A root's `servedBy` SHALL sum exactly to the root's figures, except for paid calls ingested between the ranking and
the served-by read, which MAY make it sum above them. A `servedBy` entry `other` SHALL appear only when the served-by
read returned its limit of 1000 rows. It SHALL then hold what the listed models leave of the root's figures, and a
real model named `other` of that root SHALL be folded into it.

#### Scenario: The served-by rows reach their limit

- **GIVEN** `root_nested` and the 10 named roots have more than 1000 (root, model) pairs with paid calls in the window
- **WHEN** the history is built
- **THEN** at most 1000 of the highest-spend pairs are read, and each root whose listed models sum below its own
  spend or calls ends its `servedBy` with an entry `other` holding the difference, into which a real model named
  `other` of that root is folded

#### Scenario: Calls ingested after the ranking

- **GIVEN** `root_nested`, fewer than 1000 (root, model) pairs, and paid calls of `pro-tier` ingested after the
  ranking read and before the served-by read
- **WHEN** the history is returned
- **THEN** `pro-tier` keeps the ranking's figures, its `servedBy` lists every model with the served-by read's figures,
  which sum slightly above the root, and has no entry `other`

### Requirement: Root column required for a root breakdown

In `root` and `root_nested`, a budget request SHALL also require `root_deployment` in the caller's schema of
`dial_usage_log`, checked after the budget columns. Without it the route SHALL answer `available: false` with reason
`unavailable`, run no usage query, and log one `warn` line that names the column, DIAL Analytics 0.25 and the mode. It
SHALL NOT fall back to `model` and SHALL NOT add a reason.

#### Scenario: DIAL Analytics without the column

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=root` (or `root_nested`), and the caller's schema lists the budget columns
  but not `root_deployment`
- **WHEN** a caller requests a budget's history
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, no usage query is executed, and one `warn`
  line names `root_deployment`, DIAL Analytics 0.25 and the mode, and contains no token

#### Scenario: Missing budget columns are reported first

- **GIVEN** a root mode and the caller's schema lists neither the budget columns nor `root_deployment`
- **WHEN** a caller requests a budget's history
- **THEN** the body is `{ "available": false, "reason": "budget_unsupported" }`

#### Scenario: The whole history needs no root column

- **GIVEN** a root mode and the caller's schema has no `root_deployment`
- **WHEN** a caller requests `period=today` without a budget
- **THEN** the available variant is returned as before

#### Scenario: A failed schema read in a root mode

- **GIVEN** a root mode and ADAS answers the schema read with `403` (or `502`)
- **WHEN** a caller requests a budget's history
- **THEN** the body is `{ "available": false, "reason": "forbidden" }` (or `"unavailable"`) and no usage query is
  executed

## MODIFIED Requirements

### Requirement: Available response shape

When ADAS answers, the body SHALL have `available: true`, `period` `{ name, from, to }` (ISO-8601 UTC with
milliseconds), `currency: "USD"`, `totals` `{ spend, requests }`, `daily` and `byModel`. `byClient` is optional, and
so is `budget`, present only in budget scope. Every `spend` SHALL be a JSON number rounded to 6 decimal places, half
away from zero. Every `requests` SHALL be a non-negative integer.

#### Scenario: Example available response

- **GIVEN** a session, a configured and reachable ADAS, and the request instant `2026-11-03T10:00:00.000Z`
- **WHEN** the client sends `GET /api/v1/user/usage/history?period=month`
- **THEN** the response is `200` with a body of this shape:

```json
{
  "available": true,
  "period": { "name": "month", "from": "2026-11-01T00:00:00.000Z", "to": "2026-11-03T10:00:00.000Z" },
  "currency": "USD",
  "totals": { "spend": 1.234568, "requests": 42 },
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
  enrichment, and paid calls of the budget under alias `pro-tier` (served by `gpt-4o` and `gpt-4o-mini`), application
  `my-app` (served by `gpt-4o`) and two calls whose rows have no root
- **WHEN** the client sends `GET /api/v1/user/usage/history?period=month&costObject=engineering&policy=policies/company/pro`
- **THEN** the response is `200` with a body of this shape:

```json
{
  "available": true,
  "period": { "name": "month", "from": "2026-11-01T00:00:00.000Z", "to": "2026-11-03T10:00:00.000Z" },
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

### Requirement: Daily series

`daily` SHALL have exactly one entry per UTC calendar date from the date of `period.from` to the date of `period.to`
inclusive. Entries SHALL be in ascending date order, with `date` formatted `YYYY-MM-DD`. A date without usage SHALL
appear with spend `0`, requests `0` and an empty `byModel`. Each entry's `byModel` SHALL use only the keys of the
top-level `byModel`, `other` and `unattributed` included, and SHALL omit keys that have zero spend and zero requests on
that date.

#### Scenario: Days without usage are zero-filled

- **GIVEN** a `week` window from Monday to Thursday, with usage only on Tuesday
- **WHEN** the history is returned
- **THEN** `daily` has four entries in date order, and Monday, Wednesday and Thursday each read
  `{ "spend": 0, "requests": 0, "byModel": {} }`

#### Scenario: Empty usage

- **GIVEN** the caller has no root spans in the window
- **WHEN** the history is returned
- **THEN** `available` is `true`, `totals` is `{ "spend": 0, "requests": 0 }`, `byModel` is `[]`, and every `daily`
  entry is zero

#### Scenario: Daily keys in a root mode

- **GIVEN** a budget history in a root mode with 12 named roots and rows without a root
- **WHEN** the history is returned
- **THEN** every `daily[].byModel` key is one of the 10 listed roots, `other` or `unattributed`, and never a model
  name or one of the two folded roots

### Requirement: Model breakdown

`byModel` SHALL list at most 10 named entries ordered by spend descending, then requests descending, then name
ascending: the root deployments of the user's whole history; in budget scope the models the budget paid for (`model`)
or the roots the user called (`root`, `root_nested`). When more named entries have usage, or in a root mode a real
root is named `other` or `unattributed` (Reserved names in a root breakdown), one entry `deployment: "other"` SHALL
follow with the remainder of spend and requests, and in a root mode `unattributed` comes last. The entries SHALL sum
to `totals`, up to rounding.

#### Scenario: More than ten deployments are folded into other

- **GIVEN** 12 root deployments with usage in the window
- **WHEN** the history is returned
- **THEN** `byModel` has 11 entries: the 10 highest-spend deployments, then `other` with the summed spend and requests
  of the remaining two, and each `daily[].byModel` uses those same keys

#### Scenario: Ten or fewer deployments have no other entry

- **GIVEN** 3 root deployments with usage in the window
- **WHEN** the history is returned
- **THEN** `byModel` has exactly 3 entries and no `other`

#### Scenario: Daily other is the day's remainder

- **GIVEN** 12 root deployments with usage, and a day on which only the two lowest-ranked deployments were used
- **WHEN** the history is returned
- **THEN** that day's `byModel` is `{ "other": <that day's spend> }`

#### Scenario: A budget in model mode names the serving model

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=model`, and the user called alias `pro-tier`, whose paid calls `gpt-4o` served
- **WHEN** the caller requests that budget's history
- **THEN** `byModel` has an entry `gpt-4o` and none for `pro-tier`

### Requirement: Unavailable states

When ADAS cannot answer, the body SHALL be `{ "available": false, "reason": <reason> }` with status `200`. The reason
SHALL be `not_configured` when `ANALYTICS_URL` is unset. It SHALL be `forbidden` when ADAS answers `401`, `403` or
`404` to a required usage query, or `400` to the daily totals or model ranking query (an ADAS that cannot run the
own-rows filter). It SHALL be `unavailable` for a timeout, a network error, an ADAS `5xx`, or any other unexpected ADAS
response, including a `400` to a later query, and for a root breakdown without the `root_deployment` column.

#### Scenario: Not configured

- **GIVEN** `ANALYTICS_URL` is unset
- **WHEN** an authenticated client requests `period=today`
- **THEN** the body is `{ "available": false, "reason": "not_configured" }` and no outbound request is made

#### Scenario: Timeout

- **GIVEN** ADAS does not respond within `ANALYTICS_TIMEOUT_MS`
- **WHEN** an authenticated client requests `period=today`
- **THEN** the body is `{ "available": false, "reason": "unavailable" }` and the request is not retried

#### Scenario: Network error

- **GIVEN** ADAS refuses the connection
- **WHEN** an authenticated client requests `period=today`
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`

#### Scenario: ADAS server error

- **GIVEN** ADAS answers `503` to a required query
- **WHEN** an authenticated client requests `period=today`
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`

#### Scenario: ADAS rejects the token

- **GIVEN** ADAS answers `401` (or `403`) to a required query
- **WHEN** an authenticated client requests `period=today`
- **THEN** the body is `{ "available": false, "reason": "forbidden" }`, and the BFF logs one `warn` entry that names a
  configuration problem (issuer, grants or row policy) and contains no token

#### Scenario: ADAS rejects the query

- **GIVEN** ADAS answers `400` to the daily totals query
- **WHEN** an authenticated client requests `period=today`
- **THEN** the body is `{ "available": false, "reason": "forbidden" }`

#### Scenario: Partial failure is not returned as data

- **GIVEN** one required query succeeds and another fails
- **WHEN** the history is built
- **THEN** the body is the unavailable variant for the failure, and no partial `daily` or `byModel` is returned

#### Scenario: Root breakdown on an ADAS without the column

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=root` and a caller's schema of `dial_usage_log` without `root_deployment`
- **WHEN** an authenticated client requests a budget's history
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`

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
- **THEN** only the root mode's documents name `root_deployment`, and the daily totals and client split documents are
  identical in both

### Requirement: Bounded upstream work

Each ADAS call SHALL be aborted after `ANALYTICS_TIMEOUT_MS` (default `10000`). A user request SHALL make no retries
and at most five ADAS calls (six with `root`, seven with `root_nested`), in at most three sequential steps. Each query
SHALL request a bounded page: at most 31 daily rows, at most 310 per-day model rows, at most 1000 model rows, at most
100 client rows, at most 31 per-day rows without a root, at most 1000 served-by rows.

#### Scenario: Per-day model rows are bounded

- **GIVEN** a `month` window and a caller with 40 root deployments
- **WHEN** the history is built
- **THEN** the per-day model query asks only for the 10 top-ranked deployments, at most 310 rows

#### Scenario: Root nested work is bounded

- **GIVEN** `root_nested`, a `month` window and a budget with 40 roots and rows without a root
- **WHEN** the history is built
- **THEN** the request makes at most seven ADAS calls in three sequential steps: the schema read; the daily totals,
  ranking and client split; then the per-day split of the 10 top roots, the per-day rows without a root and the
  served-by rows of the 10 top roots, sent together

#### Scenario: No query for rows without a root when the ranking shows none

- **GIVEN** a root mode and a ranking that lists no row without a root and returns fewer than 1000 rows
- **WHEN** the history is built
- **THEN** the per-day query for rows without a root is not sent and `byModel` has no `unattributed`

#### Scenario: A full ranking page still reads the rows without a root

- **GIVEN** a root mode and a ranking that returns its full page of 1000 rows, none without a root
- **WHEN** the history is built
- **THEN** the per-day query for rows without a root is sent, so such rows beyond the page are not counted in `other`

### Requirement: Server-only analytics configuration

The BFF SHALL read `ANALYTICS_URL` (optional URL; unset turns the feature off), `ANALYTICS_TIMEOUT_MS` (optional
integer, at least 1000, default 10000) and `ANALYTICS_BUDGET_BREAKDOWN` (optional `model`, `root` or `root_nested`,
default `model`; empty reads as unset). All are validated at boot. None SHALL appear in the client-config response,
in `CUSTOM_CLIENT_VARIABLES` or in any browser build variable.

#### Scenario: Invalid timeout fails startup

- **GIVEN** `ANALYTICS_TIMEOUT_MS=abc`
- **WHEN** chat-api starts
- **THEN** environment validation fails and the app does not boot

#### Scenario: Invalid breakdown fails startup

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=roots`
- **WHEN** chat-api starts
- **THEN** environment validation fails with a message that lists `model`, `root` and `root_nested`, and the app does
  not boot

#### Scenario: Breakdown defaults to model

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN` is unset or empty
- **WHEN** chat-api starts
- **THEN** the mode is `model` and the config-registry key `analytics.budgetBreakdown` resolves to `model`

#### Scenario: Analytics settings are not exposed

- **GIVEN** `ANALYTICS_URL`, `ANALYTICS_TIMEOUT_MS` and `ANALYTICS_BUDGET_BREAKDOWN` are set
- **WHEN** a client calls `GET /api/v1/client-config`
- **THEN** the response contains none of their values

### Requirement: Feature exposure and observability

The route SHALL NOT be gated by `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES`. Only `ANALYTICS_URL` enables it. The
BFF SHALL log each unavailable outcome once per request: `warn` for `forbidden`, for a degraded `byClient` and for a
root breakdown without the `root_deployment` column, `error` for every other `unavailable`. Logs SHALL carry the period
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

### Requirement: Usage history narrowed to one budget

`GET /api/v1/user/usage/history` SHALL accept optional `costObject` and `policy` query parameters. When both are
present, every figure of an available response SHALL cover only the model calls that budget paid for: rows of the
window whose `budget_cost_object` equals `costObject`, whose `budget_policy` equals `policy` and whose
`budget_outcome` is `paid`, at any depth of the call chain, with spend summed from `deployment_price`. The response
SHALL then include `budget` with the requested `costObject` and `policy` and the configured `breakdown`, and
`requests` SHALL count those model calls. Without the parameters, the queries and the response SHALL be unchanged and
SHALL NOT include `budget`. The values SHALL reach DIAL Analytics only as string literals of the fixed structured
queries.

#### Scenario: Budget narrowing

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN` is unset
- **WHEN** a signed-in caller requests `period=month&costObject=engineering&policy=policies/company/pro` and DIAL
  Analytics lists the budget columns
- **THEN** every query filters the window by the three budget predicates without the root-span predicate, sums
  `deployment_price`, and the body includes
  `budget: { costObject: "engineering", policy: "policies/company/pro", breakdown: "model" }`

#### Scenario: No budget requested

- **WHEN** the caller requests only `period`
- **THEN** the queries keep the root-span predicate and `total_price`, and the body has no `budget`
