# Spec Delta

## ADDED Requirements

### Requirement: Date range parameters

In place of `period`, `GET /api/v1/user/usage/history` SHALL accept `from` and `to`, two UTC calendar dates written
`YYYY-MM-DD`, both inclusive and always together. `from` SHALL be no earlier than the first day of the previous UTC
month and no later than `to`, `to` no later than the current UTC date, and the range at most 31 dates, as of the request
instant. Any other range SHALL be rejected with `400`, in the global validation error shape, before any call to ADAS.

#### Scenario: Seven days across a month boundary

- **GIVEN** the request instant is `2026-12-03T10:00:00.000Z`
- **WHEN** an authenticated client sends `GET /api/v1/user/usage/history?from=2026-11-27&to=2026-12-03`
- **THEN** the response status is `200`

#### Scenario: A range with a budget

- **GIVEN** the same instant
- **WHEN** the client adds `costObject=engineering&policy=policies/company/pro`, or `budget=engineering/alice`, to that
  range
- **THEN** each response status is `200`, and every query carries that budget's conditions

#### Scenario: A range together with a period

- **WHEN** an authenticated client sends `period=week&from=2026-11-27&to=2026-12-03`, or `period=week` with only one of
  `from` and `to`
- **THEN** each response status is `400` and no call to ADAS is made

#### Scenario: Only one end

- **WHEN** an authenticated client sends only `from=2026-11-27`, or only `to=2026-12-03`
- **THEN** each response status is `400` and no call to ADAS is made

#### Scenario: A malformed or impossible date

- **WHEN** an authenticated client sends, as `from` or as `to`, `2026-12-3`, `20261203`, `2026-12-03T00:00:00Z`,
  ` 2026-12-03`, `2026-02-30`, `2026-13-01`, an empty value, or two values
- **THEN** each response status is `400` and no call to ADAS is made

#### Scenario: The ends in the wrong order

- **WHEN** an authenticated client sends `from=2026-12-03&to=2026-12-02`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: An end after today

- **GIVEN** the request instant is `2026-12-03T23:59:59.999Z`
- **WHEN** an authenticated client sends `from=2026-11-28&to=2026-12-04`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: The earliest start

- **GIVEN** the request instant is `2026-12-03T10:00:00.000Z`
- **WHEN** an authenticated client sends `from=2026-11-01&to=2026-11-07`, and then `from=2026-10-31&to=2026-11-06`
- **THEN** the first response status is `200`, and the second is `400` with no call to ADAS

#### Scenario: The earliest start across a year boundary

- **GIVEN** the request instant is `2027-01-01T00:00:00.000Z`
- **WHEN** an authenticated client sends `from=2026-12-01&to=2026-12-31`, and then `from=2026-11-30&to=2026-12-06`
- **THEN** the first response status is `200`, and the second is `400` with no call to ADAS

#### Scenario: The longest range

- **GIVEN** the request instant is `2026-12-03T10:00:00.000Z`
- **WHEN** an authenticated client sends `from=2026-11-01&to=2026-12-01` (31 dates), and then
  `from=2026-11-01&to=2026-12-02` (32 dates)
- **THEN** the first response status is `200`, and the second is `400` with no call to ADAS

#### Scenario: A rejected range is told apart from a rejected budget

- **GIVEN** the request instant is `2026-12-03T10:00:00.000Z`
- **WHEN** an authenticated client sends `from=2026-12-03&to=2026-12-02&budget=engineering/alice`, and then
  `from=2026-11-27&to=2026-12-03` with an empty `budget`
- **THEN** both bodies are `{ "statusCode": 400, "message": [<one or more messages>], "error": "Bad Request" }`; every
  message of the first names `from` or `to` and none names a budget parameter, and every message of the second names
  `budget` and none names `from` or `to`

### Requirement: Date range window

With `from` and `to`, the window SHALL be half-open, from 00:00:00.000Z of `from` to 00:00:00.000Z of the date after
`to`, or to the request instant when `to` is the current UTC date. Every figure of the response SHALL cover only the
rows of that window.

#### Scenario: A range that ends today

- **GIVEN** the request instant is `2026-12-03T10:00:00.000Z`
- **WHEN** the client requests `from=2026-11-27&to=2026-12-03`
- **THEN** the window is `2026-11-27T00:00:00.000Z` to `2026-12-03T10:00:00.000Z`, and `daily` lists the seven dates
  from `2026-11-27` to `2026-12-03`

#### Scenario: A range that ended before today

- **GIVEN** the request instant is `2026-12-03T10:00:00.000Z`
- **WHEN** the client requests `from=2026-11-10&to=2026-11-12`
- **THEN** the window is `2026-11-10T00:00:00.000Z` to `2026-11-13T00:00:00.000Z`, and `daily` lists `2026-11-10`,
  `2026-11-11` and `2026-11-12`, and not `2026-11-13`

#### Scenario: A single date

- **GIVEN** the request instant is `2026-12-03T10:00:00.000Z`
- **WHEN** the client requests `from=2026-12-03&to=2026-12-03`
- **THEN** every figure and the `daily` list equal those of `period=today` at the same instant

#### Scenario: Across a year end

- **GIVEN** the request instant is `2027-01-02T08:00:00.000Z`
- **WHEN** the client requests `from=2026-12-27&to=2027-01-02`
- **THEN** `daily` lists seven dates, from `2026-12-27` through `2026-12-31` to `2027-01-01` and `2027-01-02`

#### Scenario: Across a leap day

- **GIVEN** the request instant is `2028-03-02T08:00:00.000Z`
- **WHEN** the client requests `from=2028-02-25&to=2028-03-02`
- **THEN** `daily` lists seven dates, `2028-02-29` among them

#### Scenario: A range that ends today, at midnight

- **GIVEN** the request instant is `2026-12-03T00:00:00.000Z`
- **WHEN** the client requests `from=2026-11-27&to=2026-12-03`
- **THEN** the window ends at `2026-12-03T00:00:00.000Z`, and `daily` still lists `2026-12-03`, with zeros

#### Scenario: Calls at the edges, on both sources

- **GIVEN** calls of the caller at `2026-11-09T23:59:59.999Z`, `2026-11-10T00:00:00.000Z`,
  `2026-11-12T23:59:59.999Z` and `2026-11-13T00:00:00.000Z`
- **WHEN** the client requests `from=2026-11-10&to=2026-11-12`, once from the hourly rollup and once from the usage log
- **THEN** each answer counts exactly the second and the third call

### Requirement: Date range response

An available response to a range SHALL have the shape and the rules of a `period` response, except for its `period`
object, which SHALL be `{ "kind": "range", "from", "to" }`: the bounds of the window as ISO-8601 UTC with milliseconds,
and no `name`. `kind` SHALL be absent from every `period` response. An unavailable response SHALL be the same as for a
`period`.

#### Scenario: Example range response

- **GIVEN** the request instant `2026-12-03T10:00:00.000Z`, and a caller who reads the usage log, whose schema lists
  neither the client-identity enrichment nor the token columns
- **WHEN** the client sends `GET /api/v1/user/usage/history?from=2026-11-27&to=2026-12-03`
- **THEN** the response is `200` with a body of this shape:

```json
{
  "available": true,
  "period": { "kind": "range", "from": "2026-11-27T00:00:00.000Z", "to": "2026-12-03T10:00:00.000Z" },
  "latestRequestAt": "2026-12-03T09:52:17.204Z",
  "currency": "USD",
  "totals": { "spend": 2.6, "requests": 45 },
  "daily": [
    { "date": "2026-11-27", "spend": 0.5, "requests": 10, "byModel": { "gpt-4o": 0.5 } },
    { "date": "2026-11-28", "spend": 0, "requests": 0, "byModel": {} },
    { "date": "2026-11-29", "spend": 0, "requests": 0, "byModel": {} },
    { "date": "2026-11-30", "spend": 1.25, "requests": 20, "byModel": { "gpt-4o": 1.0, "my-app": 0.25 } },
    { "date": "2026-12-01", "spend": 0, "requests": 0, "byModel": {} },
    { "date": "2026-12-02", "spend": 0.75, "requests": 12, "byModel": { "gpt-4o": 0.75 } },
    { "date": "2026-12-03", "spend": 0.1, "requests": 3, "byModel": { "my-app": 0.1 } }
  ],
  "byModel": [
    { "deployment": "gpt-4o", "spend": 2.25, "requests": 37 },
    { "deployment": "my-app", "spend": 0.35, "requests": 8 }
  ]
}
```

#### Scenario: A past range ends at the next midnight

- **GIVEN** the request instant is `2026-12-03T10:00:00.000Z`
- **WHEN** the client requests `from=2026-11-10&to=2026-11-12`
- **THEN** `period` is
  `{ "kind": "range", "from": "2026-11-10T00:00:00.000Z", "to": "2026-11-13T00:00:00.000Z" }`: its `to` is exclusive,
  while the `to` parameter is inclusive

#### Scenario: A period response is unchanged

- **WHEN** the client requests `period=week`
- **THEN** `period` is `{ "name": "week", "from", "to" }`, with no `kind`

#### Scenario: A range with a budget

- **WHEN** the client requests a range with `budget=engineering/alice`
- **THEN** an available body holds both `period.kind` and the `budget` object of a `period` request for that budget

### Requirement: Date range queries

A range request SHALL send the constant documents of a `period` request for the same scope and source, which differ only
in the timestamp literals of the window, in the same steps and with the same number of ADAS calls at most. It SHALL
read the hourly rollup or the usage log by the rules of "Usage read source".

#### Scenario: The documents of a range

- **GIVEN** the instant `2026-11-18T14:05:09.120Z` and the range `2026-10-29` to `2026-11-04`
- **WHEN** its documents are compared with those of `period=month` at that instant, on the rollup and on the log, for the
  whole history and for a budget in every breakdown mode
- **THEN** each is the month's document with the lower bound `1793232000000` and the upper bound `1793836800000` in place
  of the month's, and is otherwise byte-identical, page limits included

#### Scenario: The own rows come right after the window

- **WHEN** any document of a range is inspected
- **THEN** the conjuncts of its filter are the two window bounds, then `user_hash` `eq` the caller value
  `caller.user_hash`, then the scope's conditions

#### Scenario: A range of 31 dates

- **GIVEN** a caller with usage on each of 31 dates, in more than ten deployments and from more than ten client types
- **WHEN** the client requests those 31 dates
- **THEN** no per-day page is cut: the daily totals have 31 rows, and the per-day model and client queries return at most
  310 rows each

#### Scenario: A range without a rollup

- **GIVEN** a caller whose catalog has no `user_usage_hourly`
- **WHEN** the client requests a range
- **THEN** every query names `dial_usage_log`, and an available body has `latestRequestAt` when a row is counted

### Requirement: Date range in the API contract

`getUserUsageHistory` SHALL document `from` and `to` as optional string parameters with the pattern
`^\d{4}-\d{2}-\d{2}$`, an example and no `format`, and `period` as optional, each with the rule that joins them.
`UsageHistoryWindowDto` SHALL have an optional `name`, an optional `kind` of the named enum `UsageHistoryWindowKind`
(`range`), and required `from` and `to`. The descriptions SHALL say that the parameter `to` is inclusive and the
response's `to` exclusive.

#### Scenario: Generated client

- **WHEN** `npm run openapi` regenerates the client
- **THEN** `getUserUsageHistory` takes optional `period`, `from`, `to` (typed `string`, not `Date`), `costObject`,
  `policy` and `budget`, and returns the same response type as before

#### Scenario: The other usage operations keep their contract

- **WHEN** the OpenAPI document is generated
- **THEN** `getUserUsageSessions` and `getUserUsageTotals` take neither `from` nor `to`, none of their DTO schemas
  references `UsageHistoryWindowKind`, and `UsageHistoryPeriod` lists exactly `today`, `week` and `month`

## MODIFIED Requirements

### Requirement: Usage history endpoint

The BFF SHALL expose `GET /api/v1/user/usage/history` behind the same session authentication as
`GET /api/v1/user/limits`. A request without a valid session SHALL be rejected with `401`. An authenticated request with
a valid `period` or a valid date range SHALL always return `200` with a JSON body. The body is either the available
variant or the unavailable variant. The route has no request body and no path parameters.

#### Scenario: Authenticated request returns 200

- **GIVEN** a valid BFF session
- **WHEN** the client sends `GET /api/v1/user/usage/history?period=week`
- **THEN** the response status is `200` and the body has a boolean `available`

#### Scenario: Request without a session is rejected

- **WHEN** a client without a BFF session cookie or accepted bearer header sends
  `GET /api/v1/user/usage/history?period=week`
- **THEN** the response status is `401` and the BFF makes no call to ADAS

### Requirement: Period parameter

A request SHALL name its window by exactly one of `period` and a date range (Date range parameters). The values of
`period` SHALL be exactly `today`, `week` and `month`. Neither, both, or an empty, repeated or unknown `period` SHALL be
rejected with `400` before any call to ADAS. Beside these and the budget parameters the BFF SHALL accept no query
parameter (`400` for an unknown one), and no input that shapes an ADAS query.

#### Scenario: Missing period is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/history`, with neither `period` nor a
  date range
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: Unknown period is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/history?period=year`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: Smuggled query input is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/history?period=today&filter=user_hash%3D%27x%27`
- **THEN** the response status is `400` and no call to ADAS is made

### Requirement: UTC calendar windows

With `period`, the window SHALL run from the start of the current UTC calendar period to the request instant (`to`),
half-open `[from, to)`. `today` starts at today's 00:00:00.000Z. `week` starts at 00:00:00.000Z on the Monday of the
current ISO week. `month` starts at 00:00:00.000Z on the 1st of the current month. These match the windows of DIAL
Core's day, week and month stats.

#### Scenario: Month window on a mid-month day

- **GIVEN** the request instant is `2026-11-18T14:05:09.120Z`
- **WHEN** the client requests `period=month`
- **THEN** `period.from` is `2026-11-01T00:00:00.000Z` and `period.to` is `2026-11-18T14:05:09.120Z`

#### Scenario: Week window on a Sunday

- **GIVEN** the request instant is `2026-11-22T23:59:59.999Z`, a Sunday
- **WHEN** the client requests `period=week`
- **THEN** `period.from` is `2026-11-16T00:00:00.000Z`, the Monday of that ISO week

#### Scenario: Week window on a Monday

- **GIVEN** the request instant is `2026-11-16T08:00:00.000Z`, a Monday
- **WHEN** the client requests `period=week`
- **THEN** `period.from` is `2026-11-16T00:00:00.000Z` and `daily` has exactly one entry, `2026-11-16`

#### Scenario: First day of a month

- **GIVEN** the request instant is `2026-12-01T09:30:00.000Z`
- **WHEN** the client requests `period=month`
- **THEN** `period.from` is `2026-12-01T00:00:00.000Z` and `daily` has exactly one entry, `2026-12-01`

#### Scenario: Request at midnight UTC

- **GIVEN** the request instant is `2026-11-18T00:00:00.000Z`
- **WHEN** the client requests `period=today`
- **THEN** `period.from` and `period.to` are both `2026-11-18T00:00:00.000Z`, the totals are zero, and `daily` has
  exactly one zero entry, `2026-11-18`

#### Scenario: Week that crosses a month boundary

- **GIVEN** the request instant is `2026-12-02T10:00:00.000Z`, a Wednesday
- **WHEN** the client requests `period=week`
- **THEN** `period.from` is `2026-11-30T00:00:00.000Z` and `daily` lists `2026-11-30`, `2026-12-01` and `2026-12-02`

### Requirement: Available response shape

When ADAS answers, the body SHALL have `available: true`, `period` `{ name, from, to }` (ISO-8601 UTC with milliseconds;
for a date range see Date range response), `currency: "USD"`, `totals` `{ spend, requests }`, `daily` and `byModel`.
`byClient` is optional, and so is `budget`, present only in budget scope, and so are `latestRequestAt` and `tokens`.
Every `spend` SHALL be a JSON number rounded to 6 decimal places, half away from zero. Every `requests` and `tokens`
figure SHALL be a non-negative integer.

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
    { "date": "2026-11-01", "spend": 0, "requests": 0, "byModel": {}, "byClient": {} },
    {
      "date": "2026-11-02",
      "spend": 1.0,
      "requests": 30,
      "byModel": { "gpt-4o": 0.9, "my-app": 0.1 },
      "byClient": { "chat": 0.9, "claudecode": 0.1 }
    },
    {
      "date": "2026-11-03",
      "spend": 0.234568,
      "requests": 12,
      "byModel": { "gpt-4o": 0.234568 },
      "byClient": { "chat": 0.1, "claudecode": 0.134568 }
    }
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
- **THEN** the response is `200` with a body of this shape, with no `byClient` (top-level or per day) and no
  `tokens`, and with `latestRequestAt` taken from the latest paid model call of the budget:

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

### Requirement: Daily usage series

`daily` SHALL have exactly one entry per UTC calendar date, ascending, with `date` as `YYYY-MM-DD`: with `period` from
the date of `period.from` to the date of `period.to` inclusive, with a date range from the parameter `from` to the
parameter `to` inclusive. A date without counted rows SHALL read spend `0`, requests `0` and
an empty `byModel`. Each entry's `byModel` SHALL use only the keys of the top-level `byModel`, `other` and
`unattributed` included, and SHALL omit keys with zero spend and zero requests on that date.

#### Scenario: Days without usage are zero-filled

- **GIVEN** a `week` window from Monday to Thursday, with usage only on Tuesday, and a caller schema without the
  client-identity enrichment
- **WHEN** the history is returned
- **THEN** `daily` has four entries in date order, and Monday, Wednesday and Thursday each read
  `{ "spend": 0, "requests": 0, "byModel": {} }`

#### Scenario: Days without usage are zero-filled with the client split

- **GIVEN** the same window and usage, and a caller schema with the client-identity enrichment
- **WHEN** the history is returned
- **THEN** Monday, Wednesday and Thursday each read `{ "spend": 0, "requests": 0, "byModel": {}, "byClient": {} }`

#### Scenario: Days of a range without usage are zero-filled

- **GIVEN** the range `2026-11-27` to `2026-12-03`, with usage only on `2026-11-30`, and a caller schema without the
  client-identity enrichment
- **WHEN** the history is returned
- **THEN** `daily` has seven entries in date order, and each of them except `2026-11-30` reads
  `{ "spend": 0, "requests": 0, "byModel": {} }`

#### Scenario: A day with only failed calls has requests and no spend

- **GIVEN** a `week` window in which the user's only root calls of Wednesday are two calls to `gpt-4o` that failed, so
  neither has a price, made from client `chat`
- **WHEN** the history is returned
- **THEN** Wednesday reads `{ "spend": 0, "requests": 2, "byModel": { "gpt-4o": 0 } }`, and its `byClient`, when present,
  is `{ "chat": 0 }`

#### Scenario: Empty usage

- **GIVEN** the caller has no counted row in the window
- **WHEN** the history is returned
- **THEN** `available` is `true`, `totals` is `{ "spend": 0, "requests": 0 }`, `byModel` is `[]`, and every `daily`
  entry is zero

#### Scenario: Daily keys in a root mode

- **GIVEN** a budget history in a root mode with 12 named roots and rows without a root
- **WHEN** the history is returned
- **THEN** every `daily[].byModel` key is one of the 10 listed roots, `other` or `unattributed`, and never a model
  name or one of the two folded roots

### Requirement: OpenAPI and generated client contract

The route SHALL have OpenAPI operationId `getUserUsageHistory`, tag `user`, a query DTO with an optional enum `period`
beside the date range (Date range in the API contract), and one response DTO in which `available` is required and the
other fields are documented as variant-dependent. The reason values SHALL be a named enum schema. The route SHALL appear
in `libs/chat-api-client/openapi.json` and in the generated `@epam/ai-dial-chat-api-client` as
`getUserUsageHistory({ period })` and `getUserUsageHistory({ from, to })`.

#### Scenario: Generated client exposes the operation

- **WHEN** `npm run openapi` regenerates the client
- **THEN** the generated `UserApi` (or the tag's API class) has `getUserUsageHistory` taking an optional
  `period` enum and returning a typed `UserUsageHistoryResponseDto`, with no `any` in the endpoint signature

#### Scenario: Documented status codes

- **WHEN** the OpenAPI document is generated
- **THEN** the operation documents `200` (both variants), `400` (an invalid `period`, date range or
  budget) and `401` (no session)

#### Scenario: Generated client types the freshness and token fields

- **WHEN** `npm run openapi` regenerates the client
- **THEN** `UserUsageHistoryResponseDto` has an optional string `latestRequestAt` and an optional `tokens` of a new
  `UsageHistoryTokensDto` whose `prompt`, `cached` and `cacheCreation` are required numbers, these fields change neither
  the parameters nor the return type of `getUserUsageHistory`, and `available` stays the only required field of the
  response

### Requirement: Feature exposure and observability

The route SHALL NOT be gated by `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES`. Only `ANALYTICS_URL` enables it. The BFF
SHALL log each unavailable outcome once per request: `warn` for `forbidden`, for a degraded `byClient` or `tokens` and
for a root breakdown without the `root_deployment` column, `error` for every other `unavailable`. Logs SHALL carry the
period (or the two dates of a date range) and the ADAS outcome, never the token or response rows. The outcome SHALL be
the raw ADAS status when ADAS answered (`DIAL Analytics answered 503`), and otherwise what happened: `timed out`,
`aborted by the caller`, `unreachable`, `an unreadable body`, or, for an answer chat-api cannot map,
`chat-api could not read the DIAL Analytics answer` with the error's class. A line SHALL NOT name a status ADAS did not
send, nor a mapped exception class or its status. No new metric is added. The existing HTTP metrics interceptor covers
the route.

#### Scenario: Unavailable outcome is logged

- **GIVEN** ADAS answers `502`
- **WHEN** a history request completes
- **THEN** one `error` log line names the ADAS status and the period, and contains neither the token nor any row data

#### Scenario: A range request names its dates

- **GIVEN** ADAS answers `502`
- **WHEN** a request with `from=2026-11-27&to=2026-12-03` completes
- **THEN** its one `error` log line names the ADAS status, `2026-11-27` and `2026-12-03`

#### Scenario: A failure without an ADAS status is not logged as 503

- **GIVEN** the connection to ADAS is reset, a call times out, or ADAS answers `200` with an HTML page
- **WHEN** a `period=month` history request completes as `unavailable`
- **THEN** its one `error` line reads `Usage history (month) unavailable: DIAL Analytics was unreachable`,
  `… DIAL Analytics timed out` or `… DIAL Analytics answered an unreadable body`, respectively, and contains neither
  `503` nor `ServiceUnavailableException`

#### Scenario: A refusal names the raw status

- **GIVEN** ADAS answers `403` to the schema read
- **WHEN** a history request completes as `forbidden`
- **THEN** its one `warn` line says `DIAL Analytics answered 403` and names the configuration hint, with no exception
  class name

#### Scenario: A degraded optional field names the outcome

- **GIVEN** the required queries succeed and the token totals query times out
- **WHEN** the history is returned
- **THEN** the one `warn` line says that `tokens` was omitted because DIAL Analytics timed out, and does not name
  `503`

#### Scenario: Missing root column is logged as a configuration warning

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=root_nested` and a caller's schema without `root_deployment`
- **WHEN** a budget history request completes
- **THEN** one `warn` log line names `root_deployment`, DIAL Analytics 0.24, `root_nested` and the period, and no
  `error` line is logged

#### Scenario: No UI surface

- **WHEN** this capability ships
- **THEN** it adds no user-visible string, i18n key, RTL behavior or accessibility surface. Those belong to the first
  UI consumer.

### Requirement: Usage sessions OpenAPI and generated client contract

The route SHALL have operationId `getUserUsageSessions`, tag `user`, a query DTO whose optional `period` uses the
named enum `UsageHistoryPeriod` and whose optional `date` is a string with the pattern `^\d{4}-\d{2}-\d{2}$` and no
`format`, and the response DTO `UserUsageSessionsResponseDto`, in which `available` is required, `reason` uses the
named enum `UsageSessionsUnavailableReason`, and `period` is the sessions route's own `UsageSessionsWindowDto` with an
optional `name` (`UsageHistoryPeriod`), an optional `date` and the required `from` and `to`. It SHALL document `200`,
`400` and `401`, and the `400` description SHALL name the `period`/`date` rules.

#### Scenario: Generated client exposes the operation

- **WHEN** `npm run openapi` regenerates the client
- **THEN** the generated `UserApi` has `getUserUsageSessions` taking the optional `period`, `date` (typed `string`, not
  `Date`), `costObject` and `policy`, returning a typed `UserUsageSessionsResponseDto` with no `any` in the endpoint
  signature

#### Scenario: The other usage operations are unchanged

- **WHEN** the OpenAPI document is generated
- **THEN** `getUserUsageHistory` and `getUserUsageTotals` reference no schema of the sessions route
  (`UsageSessionsWindowDto` and `UsageSessionsUnavailableReason` included) and take no `date`, the sessions route
  references neither `UsageHistoryWindowDto` nor `UsageHistoryUnavailableReason`, and `UsageSessionsUnavailableReason`
  lists `not_configured`, `unavailable`, `forbidden`, `budget_unsupported` and `sessions_unsupported`

#### Scenario: No frontend caller

- **WHEN** this capability ships
- **THEN** `apps/chat` calls neither the operation nor the route; the first UI consumer adds its own server-api
  wrapper

### Requirement: Usage history service specs are organized per concern

The cases of `UsageHistoryService` SHALL live in per-concern spec files in `apps/chat-api/src/usage-history/tests/`:

| File | Describe blocks |
| --- | --- |
| `usage-history.service.availability.spec.ts` | `access`, `available history`, `unavailable states`, `client breakdown` |
| `usage-history.service.budget.spec.ts` | `budget scope`, `budget breakdown modes` |
| `usage-history.service.totals.spec.ts` | `counted rows`, `token totals` |
| `usage-history.service.rollup.spec.ts` | `read source`, `rollup figures`, `call concurrency` |
| `usage-history.service.range.spec.ts` | `date range` |

Each file SHALL wrap its blocks in `describe('UsageHistoryService', …)` with the outer setup, which starts a fake ADAS server, freezes `Date` and spies on the logger. Full test names are therefore unchanged.

`usage-history-service.fixtures.ts` SHALL hold the fake ADAS schemas, queries and request helpers. Every function it exports SHALL declare its return type.

Splitting SHALL NOT drop, rename or weaken a case.

`usage-request-counting.spec.ts` SHALL hold the cases that run one list of calls through both `UsageHistoryService` and
`UsageTotalsService`, on the rollup and on the log. As it covers two services, it SHALL be exempt from the
`describe('UsageHistoryService', …)` wrapper and SHALL name the source in its outer block.

#### Scenario: Each file passes alone

- **WHEN** any one of these six files runs on its own
- **THEN** all of its cases pass

### Requirement: Generated client types the daily groups

The history's `UsageHistoryDailyEntryDto` SHALL document an optional `byClient` record of numbers. The sessions'
`UsageSessionsDailyEntryDto` SHALL document a required integer `durationMs` with minimum `0`. Both SHALL reach the
generated client, and neither property SHALL change an operation, parameter, reason enum or other schema.

#### Scenario: Regenerated client

- **WHEN** `npm run openapi` regenerates the client
- **THEN** `UsageHistoryDailyEntryDto` has `byClient?: { [key: string]: number }`, `UsageSessionsDailyEntryDto` has
  `durationMs: number`, and neither property changes the parameters or the return type of `getUserUsageHistory` and
  `getUserUsageSessions`

#### Scenario: Other schemas unchanged

- **WHEN** the regenerated OpenAPI document is compared with the previous one
- **THEN** the only differences are those two properties, and `getUserUsageTotals`, its DTO schemas and both reason
  enums are byte-identical

### Requirement: Spend totals OpenAPI and generated client contract

The route SHALL have operationId `getUserUsageTotals`, tag `user`, a query DTO whose `period` uses the named enum
`UsageHistoryPeriod`, and the response DTO `UserUsageTotalsResponseDto` in which `available` is required, `reason`
uses the named enum `UsageHistoryUnavailableReason`, and `current` and `previous` are `UsageTotalsWindowDto`. It SHALL
document `200`, `400` and `401`.

#### Scenario: Generated client exposes the operation

- **WHEN** `npm run openapi` regenerates the client
- **THEN** the generated `UserApi` has `getUserUsageTotals` taking a `period` enum and returning a typed
  `UserUsageTotalsResponseDto`, with no `any` in the endpoint signature

#### Scenario: No frontend caller

- **WHEN** this capability ships
- **THEN** `apps/chat` calls neither the operation nor the route; the first UI consumer adds its own server-api wrapper
