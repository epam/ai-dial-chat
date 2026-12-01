# Spec Delta

## ADDED Requirements

### Requirement: Spend totals endpoint

The BFF SHALL expose `GET /api/v1/user/usage/totals` behind the same session authentication as
`GET /api/v1/user/usage/history`. A request without a valid session SHALL be rejected with `401`. An authenticated
request with a valid `period` SHALL always return `200` with a JSON body, either the available or the unavailable
variant. The route has no request body and no path parameters.

#### Scenario: Authenticated request returns 200

- **GIVEN** a valid BFF session
- **WHEN** the client sends `GET /api/v1/user/usage/totals?period=month`
- **THEN** the response status is `200` and the body has a boolean `available`

#### Scenario: Request without a session is rejected

- **WHEN** a client without a BFF session cookie or accepted bearer header sends
  `GET /api/v1/user/usage/totals?period=month`
- **THEN** the response status is `401` and the BFF makes no call to ADAS

### Requirement: Spend totals period parameter

The `period` query parameter SHALL be required, with exactly the values `today`, `week` and `month` of the history
route. A missing, empty, repeated or unknown value SHALL be rejected with `400` before any call to ADAS. The route
SHALL accept no other query parameter, `costObject` and `policy` included (`400`), and no input that shapes an ADAS
query.

#### Scenario: Missing period is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/totals`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: Unknown period is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/totals?period=year`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: Budget parameters are not accepted

- **WHEN** an authenticated client sends
  `GET /api/v1/user/usage/totals?period=month&costObject=engineering&policy=policies/company/pro`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: Smuggled query input is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/totals?period=today&from=2026-01-01`
- **THEN** the response status is `400` and no call to ADAS is made

### Requirement: Spend totals comparison windows

Both windows SHALL be half-open UTC intervals. `current` SHALL be the window of "UTC calendar windows": from the start
of the current day, ISO week or month to the request instant. `previous` SHALL start at the start of the previous day,
ISO week or month, and SHALL end at that start plus the time elapsed since the current start, or at the current start
when that is earlier.

#### Scenario: Month on the 20th

- **GIVEN** the request instant is `2026-10-20T14:05:09.120Z`
- **WHEN** the client requests `period=month`
- **THEN** `current` is `2026-10-01T00:00:00.000Z` to `2026-10-20T14:05:09.120Z` and `previous` is
  `2026-09-01T00:00:00.000Z` to `2026-09-20T14:05:09.120Z`

#### Scenario: The 31st after a 28-day February

- **GIVEN** the request instant is `2027-03-31T10:00:00.000Z`
- **WHEN** the client requests `period=month`
- **THEN** `previous` is `2027-02-01T00:00:00.000Z` to `2027-03-01T00:00:00.000Z`, all of February

#### Scenario: The 31st after a 29-day February

- **GIVEN** the request instant is `2028-03-31T10:00:00.000Z`
- **WHEN** the client requests `period=month`
- **THEN** `previous` is `2028-02-01T00:00:00.000Z` to `2028-03-01T00:00:00.000Z`, all of February

#### Scenario: The 29th of March in a leap year is not cut

- **GIVEN** the request instant is `2028-03-29T10:00:00.000Z`
- **WHEN** the client requests `period=month`
- **THEN** `previous` is `2028-02-01T00:00:00.000Z` to `2028-02-29T10:00:00.000Z`

#### Scenario: The 31st after a 30-day month

- **GIVEN** the request instant is `2026-10-31T12:00:00.000Z`
- **WHEN** the client requests `period=month`
- **THEN** `previous` is `2026-09-01T00:00:00.000Z` to `2026-10-01T00:00:00.000Z`, all of September

#### Scenario: The 30th after a 31-day month

- **GIVEN** the request instant is `2026-11-30T12:00:00.000Z`
- **WHEN** the client requests `period=month`
- **THEN** `previous` is `2026-10-01T00:00:00.000Z` to `2026-10-30T12:00:00.000Z`

#### Scenario: January compares with December of the previous year

- **GIVEN** the request instant is `2026-01-15T00:00:00.000Z`
- **WHEN** the client requests `period=month`
- **THEN** `previous` is `2025-12-01T00:00:00.000Z` to `2025-12-15T00:00:00.000Z`

#### Scenario: Week across a month boundary

- **GIVEN** the request instant is `2026-12-02T10:00:00.000Z`, a Wednesday
- **WHEN** the client requests `period=week`
- **THEN** `current` is `2026-11-30T00:00:00.000Z` to `2026-12-02T10:00:00.000Z` and `previous` is
  `2026-11-23T00:00:00.000Z` to `2026-11-25T10:00:00.000Z`, the previous ISO week to the same weekday and time

#### Scenario: Today

- **GIVEN** the request instant is `2026-10-20T14:05:09.120Z`
- **WHEN** the client requests `period=today`
- **THEN** `current` is `2026-10-20T00:00:00.000Z` to `2026-10-20T14:05:09.120Z` and `previous` is
  `2026-10-19T00:00:00.000Z` to `2026-10-19T14:05:09.120Z`

#### Scenario: Exactly at the start of a period

- **GIVEN** the request instant is `2026-11-01T00:00:00.000Z`
- **WHEN** the client requests `period=month`
- **THEN** `current` is `2026-11-01T00:00:00.000Z` to `2026-11-01T00:00:00.000Z`, `previous` is
  `2026-10-01T00:00:00.000Z` to `2026-10-01T00:00:00.000Z`, and both have spend `0` and requests `0`

### Requirement: Spend across all budgets

Each window's figures SHALL cover the caller's model calls that any budget paid for: rows of the window whose
`budget_outcome` is `paid`, whatever their cost object and policy, at any depth of a call chain. `spend` SHALL be the
sum of their `deployment_price`, a null price counting as zero. `requests` SHALL be their number. Rows without an
outcome or with another outcome SHALL count neither.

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

### Requirement: Spend totals response shape

An available body SHALL have `available: true`, `period` (the requested value), `currency: "USD"`, and `current` and
`previous`, each `{ from, to, spend, requests }` with ISO-8601 UTC instants with milliseconds. Each `spend` SHALL be
exact in transit and rounded once to 6 decimal places, half away from zero; each `requests` a non-negative integer.
An unavailable body SHALL hold only `available: false` and `reason`.

#### Scenario: Example available response

- **GIVEN** a session, a configured and reachable ADAS, and the request instant `2026-10-20T14:05:09.120Z`
- **WHEN** the client sends `GET /api/v1/user/usage/totals?period=month`
- **THEN** the response is `200` with a body of this shape:

```json
{
  "available": true,
  "period": "month",
  "currency": "USD",
  "current": {
    "from": "2026-10-01T00:00:00.000Z",
    "to": "2026-10-20T14:05:09.120Z",
    "spend": 318.0,
    "requests": 412
  },
  "previous": {
    "from": "2026-09-01T00:00:00.000Z",
    "to": "2026-09-20T14:05:09.120Z",
    "spend": 265.0,
    "requests": 377
  }
}
```

#### Scenario: Money is rounded to six decimals

- **GIVEN** ADAS reports a window spend of `0.123456789012`
- **WHEN** the response is built
- **THEN** that window's `spend` is `0.123457`

#### Scenario: No paid calls

- **GIVEN** ADAS reports a null spend and a count of `0` for a window
- **WHEN** the response is built
- **THEN** that window has spend `0` and requests `0`, and `available` is `true`

#### Scenario: Unavailable body

- **WHEN** the totals are unavailable for any reason
- **THEN** the body is exactly `{ "available": false, "reason": <reason> }`, with no `period`, `currency`, `current`
  or `previous`

### Requirement: Spend totals fixed queries

The route SHALL send one fixed aggregate document per window. Its filter SHALL be the window bounds, the own-rows
predicate and `budget_outcome = 'paid'`, with no cost object, policy or root-span condition. It SHALL select the
exact decimal text of `sum(deployment_price)` and `count()`, group by nothing and ask for one row. Only the window's
timestamp literals SHALL vary.

#### Scenario: The document of a window

- **GIVEN** the window `2026-10-01T00:00:00.000Z` to `2026-10-20T14:05:09.120Z`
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
      { "op": "eq", "args": [{ "type": "field", "name": "budget_outcome" }, { "type": "value", "value_type": "string", "value": "paid" }] }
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

Before any usage query the route SHALL read the caller's schema of `dial_usage_log`. When it does not list
`budget_cost_object`, `budget_policy` and `budget_outcome`, the route SHALL answer `budget_unsupported`, send no usage
query and log the cause at `warn`. A schema read answered `401`, `403` or `404` (no `get` grant on the table) SHALL
answer `forbidden` with the grant hint at `warn`, and any other failed read `unavailable`, with no usage query.

#### Scenario: ADAS without budget columns

- **GIVEN** the caller's schema of `dial_usage_log` lists no budget columns
- **WHEN** the client requests `period=month`
- **THEN** the body is `{ "available": false, "reason": "budget_unsupported" }` and no query is executed

#### Scenario: A refused schema read

- **WHEN** ADAS answers the schema read with `403`
- **THEN** the body is `{ "available": false, "reason": "forbidden" }` and no query is executed

#### Scenario: A caller without a read grant

- **GIVEN** the caller has no `get` grant on `dial_usage_log`, so ADAS answers the schema read with `404`
- **WHEN** the client requests `period=month`
- **THEN** the body is `{ "available": false, "reason": "forbidden" }`, no query is executed, and one `warn` line names
  the read grant on `dial_usage_log` and contains no token

#### Scenario: A failed schema read

- **WHEN** ADAS answers the schema read with `502`
- **THEN** the body is `{ "available": false, "reason": "unavailable" }` and no query is executed

### Requirement: Spend totals unavailable states

The route SHALL use the reasons of "Unavailable states": `not_configured` when `ANALYTICS_URL` is unset, with no
outbound call; `forbidden` when ADAS answers `401`, `403` or `404` to a totals query, or `400` to one (an ADAS that
cannot run the own-rows filter), never retried without it; `unavailable` for a timeout, a network error, an ADAS `5xx`
or any other unexpected response.

#### Scenario: Not configured

- **GIVEN** `ANALYTICS_URL` is unset
- **WHEN** an authenticated client requests `period=today`
- **THEN** the body is `{ "available": false, "reason": "not_configured" }` and no outbound request is made

#### Scenario: ADAS rejects the own-rows filter

- **GIVEN** ADAS answers `400` to a totals query
- **WHEN** an authenticated client requests `period=week`
- **THEN** the body is `{ "available": false, "reason": "forbidden" }`, one `warn` line names query caller values
  (ADAS 0.24, ai-dial-analytics#86) and a column policy hiding `user_hash`, and no query is sent without the own-rows
  predicate

#### Scenario: ADAS refuses the token

- **GIVEN** ADAS answers `401` (or `403`, or `404`) to a totals query
- **WHEN** an authenticated client requests `period=week`
- **THEN** the body is `{ "available": false, "reason": "forbidden" }`

#### Scenario: ADAS server error

- **GIVEN** ADAS answers `503` to a totals query, or does not answer within `ANALYTICS_TIMEOUT_MS`
- **WHEN** an authenticated client requests `period=week`
- **THEN** the body is `{ "available": false, "reason": "unavailable" }` and no query is retried

### Requirement: Spend totals are never partial

The route SHALL return `current` and `previous` together or not at all. When either window's query fails, the body
SHALL be the unavailable variant for that failure.

#### Scenario: The previous window fails

- **GIVEN** the current window's query succeeds and ADAS answers the previous window's query with `503`
- **WHEN** the totals request completes
- **THEN** the body is `{ "available": false, "reason": "unavailable" }` and holds no `current`

### Requirement: Spend totals bounded work

Each ADAS call SHALL be aborted after `ANALYTICS_TIMEOUT_MS`. A totals request SHALL make no retries and at most three
ADAS calls in two sequential steps: the schema read, then both window queries together. Each query SHALL ask for at
most one row.

#### Scenario: Three calls in two steps

- **GIVEN** a configured ADAS that lists the budget columns
- **WHEN** a client requests `period=month`
- **THEN** ADAS receives exactly one schema read and then two queries, the second sent before the first is answered

### Requirement: Spend totals not cached

The response SHALL carry `Cache-Control: private, no-store` on both variants. The BFF SHALL keep no server-side cache
of totals results. No cache key, TTL or invalidation applies.

#### Scenario: No-store header

- **WHEN** any `200` response is returned from `GET /api/v1/user/usage/totals`
- **THEN** it has the header `Cache-Control: private, no-store`

#### Scenario: Every request queries ADAS

- **GIVEN** ADAS is configured
- **WHEN** the same client requests `period=today` twice in a row
- **THEN** each request makes its own ADAS calls

### Requirement: Spend totals OpenAPI and generated client contract

The route SHALL have operationId `getUserUsageTotals`, tag `user`, a query DTO whose `period` uses the named enum
`UsageHistoryPeriod`, and the response DTO `UserUsageTotalsResponseDto` in which `available` is required, `reason`
uses the named enum `UsageHistoryUnavailableReason`, and `current` and `previous` are `UsageTotalsWindowDto`. It SHALL
document `200`, `400` and `401`.

#### Scenario: Generated client exposes the operation

- **WHEN** `npm run openapi` regenerates the client
- **THEN** the generated `UserApi` has `getUserUsageTotals` taking a `period` enum and returning a typed
  `UserUsageTotalsResponseDto`, with no `any` in the endpoint signature, and `getUserUsageHistory` is unchanged

#### Scenario: No frontend caller

- **WHEN** this capability ships
- **THEN** `apps/chat` calls neither the operation nor the route; the first UI consumer adds its own server-api wrapper

### Requirement: Spend totals exposure and observability

The route SHALL NOT be gated by `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES`; only `ANALYTICS_URL` enables it. It
SHALL log each unavailable outcome once per request: `warn` for `forbidden` and `budget_unsupported`, `error` for
`unavailable`. Logs SHALL carry the period and the ADAS status, never the token or row values. No metric or
environment variable is added.

#### Scenario: Unavailable outcome is logged

- **GIVEN** ADAS answers `502` to a totals query
- **WHEN** a totals request completes
- **THEN** one `error` log line names the ADAS status and the period, and contains neither the token nor any row data

#### Scenario: No UI surface

- **WHEN** this capability ships
- **THEN** it adds no user-visible string, i18n key, RTL behavior or accessibility surface

## MODIFIED Requirements

### Requirement: Budget narrowing unsupported by DIAL Analytics

The route SHALL answer `200` with `available: false` and reason `budget_unsupported`, run no usage query, and
log the cause at `warn`, when a budget is requested and the caller's schema of `dial_usage_log` does not list
`budget_cost_object`, `budget_policy` and `budget_outcome`. A failed schema read SHALL answer `forbidden` for
`401`/`403`/`404` (a `404` is a caller without the `get` grant on the table) and `unavailable` otherwise.

#### Scenario: ADAS without budget columns

- **WHEN** a budget is requested and the schema lists no budget columns
- **THEN** the body is `{ "available": false, "reason": "budget_unsupported" }` and no query is executed

#### Scenario: A refused schema read

- **WHEN** a budget is requested and ADAS answers the schema read with `403`
- **THEN** the body is `{ "available": false, "reason": "forbidden" }` and no query is executed

#### Scenario: A schema read without the table grant

- **WHEN** a budget is requested and ADAS answers the schema read with `404`
- **THEN** the body is `{ "available": false, "reason": "forbidden" }`, logged at `warn`, and no query is executed
