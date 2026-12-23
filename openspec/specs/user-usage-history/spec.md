# user-usage-history Specification

## Purpose
The authenticated BFF route that returns the signed-in user's own spend and request history for the current UTC day,
week or month, or for a range of UTC dates. The data is read from DIAL Analytics (ADAS) with the user's own token, and every query is confined to that
user's own rows by ADAS row policies and an own-rows caller value that ADAS resolves from the token. When ADAS cannot
answer, the route reports why. A second, light route of the same domain returns only the caller's budget-paid spend
for the current period and for the same elapsed time of the previous one, under the same rules. A third route lists
the caller's own sessions of the period (chat conversations and coding-agent sessions, keyed by the session id of the
recommended ADAS catalog's client-identity enrichment), with window totals and a daily count, under the same rules.
## Requirements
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

### Requirement: Root request counting

Each user request SHALL be counted once, whether it succeeded or failed. On the log path (Usage read source), every
figure except `tokens` SHALL come only from root calls that reached a deployment: rows whose `parent_deployment` is
null and whose `deployment` is not empty, with or without a price. Spend SHALL be the sum of their chain-inclusive
`total_price`, a null adding `0`, and `requests` their number. On the rollup path, Rollup figures applies instead.

#### Scenario: An application chain counts once

- **GIVEN** the user made one request to application `my-app` (root span, `total_price` 0.30), which called `gpt-4o`
  (child span, `parent_deployment` `my-app`, `total_price` 0.25)
- **WHEN** the history is returned
- **THEN** `totals` is `{ "spend": 0.3, "requests": 1 }` and `byModel` holds `my-app` with spend `0.3` and no `gpt-4o`
  entry

#### Scenario: A root call without a price counts as a request

- **GIVEN** a root span of `my-app` whose `total_price` is null
- **WHEN** the history is returned
- **THEN** it adds `1` to `requests` and `0` to `spend`

#### Scenario: A failed call is counted

- **GIVEN** DIAL Core writes analytics rows for failed calls (ai-dial-core#2320), and in the window the user made one
  priced request to `gpt-4o` (`total_price` 0.10) and two that failed: one answered `503` and one stream that broke
  after its headers and kept status `200`, both with a null `total_price`
- **WHEN** the history is returned
- **THEN** `totals` is `{ "spend": 0.1, "requests": 3 }` and the `gpt-4o` entry has spend `0.1` and `requests` `3`

#### Scenario: A refused call is counted in the whole history

- **GIVEN** spending limits in `enforce` refused a root call of the user to `gpt-4o` (`budget_outcome` `exhausted` or
  `no_budget`, null `total_price`)
- **WHEN** the whole history is returned
- **THEN** that call adds `1` to `requests` of `totals`, of its date and of the `gpt-4o` entry, and adds no spend

#### Scenario: A call to a model without pricing is counted

- **GIVEN** a successful root call to a model that has no pricing configured, so its `total_price` is null
- **WHEN** the history is returned
- **THEN** that call adds `1` to `requests` and `0` to `spend`

#### Scenario: A request that reached no deployment is not counted on the log

- **GIVEN** one root call to `gpt-4o`, and one root row with an empty `deployment`, because DIAL Core answered `404` for
  an unknown deployment
- **WHEN** the history is returned from the log
- **THEN** `available` is `true`, `totals.requests` is `1`, and no `byModel` entry stands for the second request

#### Scenario: Root calls that never have a price

- **GIVEN** the user's client sent one MCP request to toolset `my-tools` (a root row with `deployment` `my-tools` and no
  price) and nothing else in the window
- **WHEN** the history is returned from the log
- **THEN** `totals` is `{ "spend": 0, "requests": 1 }` and `byModel` is
  `[{ "deployment": "my-tools", "spend": 0, "requests": 1 }]`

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

### Requirement: Model usage breakdown

`byModel` SHALL list at most 10 named entries by spend descending, then requests descending, then name ascending: the
root deployments of the user's whole history; in budget scope the models the budget paid for (`model`) or the roots
the user called (`root`, `root_nested`). Every deployment or root with a counted row SHALL make an entry, with or
without spend (Entries without spend). The entries SHALL sum to `totals`, up to rounding.

#### Scenario: A deployment with only failed calls is listed last

- **GIVEN** `gpt-4o` with spend 0.10 and 1 request, and `claude` whose 5 calls in the window all failed
- **WHEN** the history is returned
- **THEN** `byModel` is `gpt-4o` with spend `0.1` and requests `1`, then `claude` with spend `0` and requests `5`

#### Scenario: A budget in model mode names the serving model

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=model`, and the user called alias `pro-tier`, whose paid calls `gpt-4o` served
- **WHEN** the caller requests that budget's history
- **THEN** `byModel` has an entry `gpt-4o` and none for `pro-tier`

### Requirement: Model remainder entry

When more than 10 named entries have usage, or in a root mode a real root is named `other` or `unattributed` (Reserved
names in a root breakdown), one `byModel` entry `deployment: "other"` SHALL follow the named ones with the remainder
of spend and requests. In a root mode `unattributed` SHALL come last.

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

### Requirement: Entries without spend

A model, root, served-by model or client whose counted calls in the window all lack a price SHALL be listed with spend `0`
and its requests, under the same ordering as every other entry. It SHALL therefore come after every entry with spend,
and SHALL NOT take one of the 10 named places from an entry with spend.

#### Scenario: Ten paid models and one with only failed calls

- **GIVEN** 10 models with spend in the window, and an 11th with 500 requests that all failed
- **WHEN** the history is returned
- **THEN** `byModel` lists the 10 models with spend, then `other` with spend `0` and requests `500`

#### Scenario: Fewer than ten paid models

- **GIVEN** 3 models with spend, and two with only failed calls: `model-a` with 2 requests and `model-b` with 7
- **WHEN** the history is returned
- **THEN** `byModel` lists the 3 models with spend, then `model-b`, then `model-a`, both with spend `0`, and no `other`

#### Scenario: A served-by model with only failed calls

- **GIVEN** `root_nested`, and root `pro-tier` whose paid calls went to `gpt-4o` (spend 0.8, 30 calls) and to
  `gpt-4o-mini` (3 calls, all failed)
- **WHEN** the budget's history is returned
- **THEN** the `pro-tier` entry has requests `33` and `servedBy`
  `[{ "deployment": "gpt-4o", "spend": 0.8, "requests": 30 }, { "deployment": "gpt-4o-mini", "spend": 0, "requests": 3 }]`

#### Scenario: A real entry named other frees a place

- **GIVEN** outside a root breakdown 10 models with spend, one of them named `other`, and an 11th whose calls all failed
- **WHEN** the history is returned
- **THEN** `byModel` lists the 9 other models with spend, then `other` with the usage of the model named `other` and of
  the 11th, and the 11th is not listed by name. The per-day client split follows the same rule for a client named
  `other`

### Requirement: Client usage breakdown

`byClient` SHALL be present only when the caller's view of ADAS exposes the client-identity enrichment
(`usage_client_identity.client_type`) and its rows were read: the client split and the per-day client split, or on the
rollup the combined query by day and client type. Otherwise it SHALL be absent, not an empty list, on the body and every
`daily` entry. It SHALL list `{ client, spend, requests }` per client type, by spend descending, from the counted rows
only. Counted rows without an enrichment value SHALL be client `unknown`.

#### Scenario: Enrichment available

- **GIVEN** ADAS exposes `usage_client_identity.client_type` to the caller
- **WHEN** the history is returned
- **THEN** `byClient` is present, and its client values are ADAS's own labels (for example `chat`, `claudecode`,
  `dialcli`, `other`) or `unknown`

#### Scenario: A client with only failed calls is listed

- **GIVEN** ADAS exposes the enrichment, and both root calls of client `dialcli` in the window failed on Tuesday
- **WHEN** the history is returned
- **THEN** `byClient` has a `dialcli` entry with spend `0` and requests `2`, after every client with spend, and
  Tuesday's `byClient` has `dialcli` with the value `0`

#### Scenario: Enrichment missing

- **GIVEN** ADAS does not expose `usage_client_identity.client_type` to the caller
- **WHEN** the history is returned
- **THEN** the body has no `byClient` key, no `daily` entry has a `byClient` key, and every other field is unchanged

#### Scenario: Enrichment lookup fails but the core queries succeed

- **GIVEN** the totals, daily and model queries succeed, and the client-identity check or client query fails
- **WHEN** the history is returned
- **THEN** `available` is `true`, `byClient` is absent from the body and from every `daily` entry, the per-day client
  query is not sent, and the failure is logged at `warn`

#### Scenario: The per-day client query fails

- **GIVEN** the client split succeeds and ADAS answers the per-day client query with an error or a timeout
- **WHEN** the history is returned
- **THEN** `available` is `true`, `byClient` is absent from the body and from every `daily` entry, and one `warn` line
  says the client breakdown was omitted and why

#### Scenario: A malformed per-day client row

- **GIVEN** a per-day client row whose day is outside the window, whose client was not requested, or whose spend or
  requests cell is malformed
- **WHEN** the history is built
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, as for a malformed client split or per-day
  model row

### Requirement: Daily client split

When `byClient` is present, every `daily` entry SHALL carry `byClient`: that UTC date's spend per client over the
client breakdown's rows. With at most 10 clients the keys SHALL be the `byClient` names. Otherwise they SHALL be the
first 10 names other than `other`, plus `other`: that date's spend minus the listed clients'. A client without spend
SHALL NOT take the place a paid `other` frees (Entries without spend). A key with zero spend and zero requests on that
date SHALL be omitted.

#### Scenario: Ten or fewer clients are listed by name

- **GIVEN** `byClient` lists `chat`, `claudecode` and `unknown`, and on one date only `chat` and `unknown` were used
- **WHEN** the history is returned
- **THEN** that date's `byClient` has exactly the keys `chat` and `unknown`, each with that date's spend of the
  client, and no date has an `other` key

#### Scenario: More than ten clients are folded into other

- **GIVEN** 12 client types with usage in the window
- **WHEN** the history is returned
- **THEN** every `daily[].byClient` key is one of the first 10 `byClient` names or `other`, and on a date when only
  the two lowest-ranked clients were used, `byClient` is `{ "other": <that date's spend> }`

#### Scenario: The enrichment's own other label

- **GIVEN** more than 10 client types with usage, one of them the enrichment's own label `other`
- **WHEN** the history is returned
- **THEN** that client is not listed per day, and its spend is part of each date's `other`

#### Scenario: The enrichment's own other label among ten clients

- **GIVEN** exactly 10 client types with usage, one of them the enrichment's own label `other`
- **WHEN** the history is returned
- **THEN** `other` is listed per day by name like the other nine, with that client's own spend

#### Scenario: Requests without an enrichment value

- **GIVEN** `byClient` lists `unknown` among its first 10 names
- **WHEN** the history is returned
- **THEN** each date's `unknown` is that date's spend of the counted rows without an enrichment value, as on the
  top-level entry

#### Scenario: The daily client split adds up to the day

- **WHEN** an available history with `byClient` is returned
- **THEN** each date's `byClient` values add up to that date's `spend`, up to rounding, and a date without usage has
  `byClient: {}`

#### Scenario: Budget scope

- **GIVEN** a budget history whose caller schema lists the enrichment
- **WHEN** the history is returned
- **THEN** each date's `byClient` counts only the model calls the budget paid for, as the top-level `byClient` does,
  whatever the breakdown mode

### Requirement: Latest request time

On the log path (Usage read source), an available body SHALL include `latestRequestAt` when the window has a counted
row: the latest `request_time` of the rows its `totals` count, failed calls included, as ISO-8601 UTC with
milliseconds. It SHALL be absent when no row is counted, and on the rollup path, which has no request times. It is not
an ingest watermark: rows ingested later can move it. It SHALL add no ADAS call.

#### Scenario: Latest request across days

- **GIVEN** a `week` window whose daily totals report a latest request of `2026-11-02 18:20:01.500` on Monday and
  `2026-11-03 09:52:17.204` on Tuesday
- **WHEN** the history is returned
- **THEN** `latestRequestAt` is `"2026-11-03T09:52:17.204Z"`

#### Scenario: A later failed call moves it

- **GIVEN** the caller's latest priced root call of the window was at `2026-11-03T09:52:17.204Z`, and a root call to
  `gpt-4o` at `2026-11-03T09:58:00.000Z` failed with a null `total_price`
- **WHEN** the history is returned from the log
- **THEN** `latestRequestAt` is `"2026-11-03T09:58:00.000Z"`

#### Scenario: Empty window

- **GIVEN** the caller has no counted row in the window
- **WHEN** the history is returned
- **THEN** `available` is `true` and the body has no `latestRequestAt` key

#### Scenario: Budget scope

- **GIVEN** a budget whose latest paid model call in the window was at `2026-11-03T09:41:05.000Z`, and a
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
calls, over the scope's rows whose `spend` is not null (Counted rows on the rollup).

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
- **THEN** `tokens` is `{ "prompt": 0, "cached": 0, "cacheCreation": 0 }`, and the root calls that made them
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
- **THEN** `tokens.prompt` is `1200`, while `totals.requests` is `2`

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

### Requirement: Token totals never fail the history

A failure of the token totals query (any ADAS status, a timeout, a network error) or a response that is not one row of non-negative integer or null sums SHALL omit `tokens` and log one `warn` line with the period and the cause, never the token or row values. It SHALL NOT change the `available` outcome, the reason, or any other field.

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

### Requirement: Unavailable states

When ADAS cannot answer, the body SHALL be `{ "available": false, "reason": <reason> }` with status `200`. The reason
SHALL be `not_configured` when `ANALYTICS_URL` is unset. It SHALL be `forbidden` when ADAS answers `401`, `403` or `404`
to a required usage query, or `400` to a first required query (an ADAS that cannot run the own-rows filter): the daily
totals or model ranking on the log path, the combined query by day and group on the rollup. It SHALL be `unavailable`
for a timeout, a network error, an ADAS `5xx`, or any other unexpected ADAS response, including a `400` to a later
query, and for a root breakdown without the `root_deployment` column.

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

- **GIVEN** ADAS answers `400` to the daily totals query on the log path, or to the combined query by day and group on
  the rollup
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

### Requirement: Caller-scoped data through ADAS row policy and an own-rows predicate

Every call to ADAS SHALL send `Authorization: Bearer <session access token>`, the token the BFF already holds for that
user. The BFF SHALL hold no ADAS credential, service account or user-hash salt, and SHALL never compute, receive or log
a user hash. Two mechanisms SHALL confine the rows to the caller: the ADAS row policies that govern the caller's read,
and the own-rows predicate every usage query carries, which ADAS resolves from that same token.

#### Scenario: Session token is forwarded

- **GIVEN** a session whose access token is `T`
- **WHEN** the history is requested
- **THEN** every outbound ADAS request carries `Authorization: Bearer T` and no other credential

#### Scenario: Token never reaches logs or the response

- **WHEN** a history request succeeds, or fails with any unavailable reason
- **THEN** no BFF log line and no response body contains the access token or a user hash

#### Scenario: A row policy still confines a regular user

- **GIVEN** ADAS grants `*` read on `dial_usage_log` with rows `user_hash = caller.user_hash`
- **WHEN** two different users without an unconfined ADAS role request the same period
- **THEN** each response contains only that user's own rows

#### Scenario: The user filter is a caller value, never an identifier

- **WHEN** the BFF sends any query to ADAS
- **THEN** the only user condition in its filter compares the field `user_hash` with the `param` `caller.user_hash`,
  and the document holds no user hash, e-mail, subject or other user identifier as a literal

### Requirement: Fixed usage queries

Every ADAS query document SHALL be a constant defined in the BFF. Only bound values SHALL vary, as typed literals: the
window bounds; the ranked names of the per-day model and served-by queries; the client names of the per-day client
query; the session ids of the sessions MCP count; and in budget scope the validated `costObject` and `policy`, or
`budget`. The breakdown mode, the read source, the caller's schema and a full combined page SHALL only select among the
documents.

#### Scenario: Only bound values vary

- **WHEN** two requests for different periods are compared
- **THEN** their ADAS query documents differ only in the timestamp literal values

#### Scenario: The per-day client document

- **GIVEN** a client split whose first ranked names are `chat`, `unknown` and `claudecode`
- **WHEN** the per-day client query is sent
- **THEN** its filter is the client split's followed by `usage_client_identity.client_type` `in`
  `['chat', '', 'claudecode']` (`unknown` is read as the empty value of a row without one), it selects the UTC
  day, the client type, the decimal text of the summed price and `count()`, groups by the day and the client type,
  sorts by both ascending and asks for at most 310 rows

#### Scenario: Rows without a root are read by a constant query

- **GIVEN** a root mode
- **WHEN** the per-day query for rows without a root is sent
- **THEN** its document compares `root_deployment` with a null literal on the log path and with `''` on the rollup
  path, and holds no name
- **AND** the combined query by day and group returns these rows as the group whose `root_deployment` is `''`, and no query
  uses a function to replace a missing root

#### Scenario: Only root modes name the root column

- **WHEN** the `dial_usage_log` documents of `model` and of a root mode are compared for the same budget and period
- **THEN** only the root mode's documents name `root_deployment`, and the daily totals, client split, per-day client
  and token totals documents are identical in both

#### Scenario: The latest counted request is a constant column of the daily totals

- **WHEN** the `dial_usage_log` daily totals documents of two requests for different periods, scopes or breakdown
  modes are compared
- **THEN** each selects the same `to_string(max(request_time))` column beside the day, spend and request columns, and
  they differ only as the daily totals documents did before that column existed

#### Scenario: Two budget instances send the same documents

- **WHEN** the documents of `budget=engineering/alice` and `budget=engineering/bob` for the same period and instant are
  compared
- **THEN** they differ only in the instance id literals

### Requirement: Usage queries carry no other input

The own-rows predicate SHALL be part of every ADAS query document and SHALL NOT vary. The BFF SHALL NOT build SQL,
SHALL NOT use ADAS's SQL endpoint, and SHALL NOT forward into a query any browser input other than the bound values of
Fixed usage queries.

#### Scenario: Two users send identical documents

- **GIVEN** two different users request the same period at the same instant
- **WHEN** their ADAS query documents are compared
- **THEN** they are identical, because the caller is identified by ADAS from each request's token, not by the document

### Requirement: Row conditions of the log documents

Of the `dial_usage_log` documents, only the token totals SHALL carry the priced-row condition, `deployment_price` `ne`
a null literal, as a conjunct of their own; the user-scope sessions documents other than the MCP count carry it as the
first branch of their model-call condition (Rows a session counts), or alone when the schema does not list
`budget_outcome` (Sessions without the model-call columns). The whole history's other documents SHALL
instead test `deployment` `ne` `''`. A budget's other documents and the spend totals SHALL carry neither. The rollup
documents follow Fixed rollup documents.

#### Scenario: The counted rows follow the scope

- **WHEN** the `dial_usage_log` daily totals, model ranking, per-day model, client split, per-day client, per-day
  without a root and served-by documents of a user-scope and a budget-scope request are inspected
- **THEN** no filter compares a price column; after the window bounds and the own-rows predicate, a user-scope filter
  holds `parent_deployment` `eq` a null literal and then
  `{ "op": "ne", "args": [{ "type": "field", "name": "deployment" }, { "type": "value", "value_type": "string", "value": "" }] }`,
  and a budget-scope filter holds the three budget predicates; any `in` list or root-null comparison comes last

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
- **THEN** each filter holds, after the window bounds and the own-rows predicate, in user scope the model-call `or`
  whose first branch is the priced-row condition on `deployment_price`, and in budget scope the three budget predicates
  with no price conjunct; none holds a root-span predicate; the MCP count holds `event_kind = 'mcp'`,
  `mcp_method = 'tools/call'` and the `in` list of session ids instead

#### Scenario: The reduced sessions documents still price on deployment_price

- **GIVEN** a user-scope sessions request on the log whose schema lists neither `success` nor `budget_outcome`
- **WHEN** its page, totals, daily and day-bounds documents are inspected
- **THEN** each holds, after the window bounds and the own-rows predicate, the priced-row condition on
  `deployment_price` as a conjunct of its own, in place of the model-call `or`

### Requirement: Bounded upstream work

Each ADAS call SHALL be aborted after `ANALYTICS_TIMEOUT_MS` (default `25000`). A user request SHALL make no retries. On
the rollup path it SHALL make at most four ADAS calls (five with `root_nested`) in two sequential steps, the rollup
schema read first, unless a combined page is full (A full combined page is never used). On the log path the rollup
schema read SHALL be followed by at most seven calls (eight with `root`, nine with `root_nested`) in at most three
further steps. Each query SHALL request a bounded page: at most 1000 rows of a combined query, at most 31 daily rows, at
most 310 per-day model rows, at most 1000 model rows, at most 100 client rows, at most 310 per-day client rows, at most
31 per-day rows without a root, at most 1000 served-by rows, one token totals row.

#### Scenario: Per-day model rows are bounded

- **GIVEN** a `month` window on the log path and a caller with 40 root deployments
- **WHEN** the history is built
- **THEN** the per-day model query asks only for the 10 top-ranked deployments, at most 310 rows

#### Scenario: Per-day client rows are bounded

- **GIVEN** a `month` window on the log path and a client split that lists 40 client types
- **WHEN** the history is built
- **THEN** the per-day client query asks only for the 10 top-ranked client types, at most 310 rows

#### Scenario: Root nested work is bounded

- **GIVEN** `root_nested`, a `month` window, a caller schema with the client-identity enrichment, and a budget with
  40 roots and rows without a root
- **WHEN** the history is built
- **THEN** on the rollup path the request makes at most five ADAS calls in two sequential steps: the rollup schema read;
  then the three combined queries and the token totals. On the log path it makes at most ten calls in four steps: the
  rollup schema read; the `dial_usage_log` schema read; the daily totals, ranking, client split and token totals; then
  the per-day split of the 10 top roots, the per-day rows without a root, the served-by rows of the 10 top roots and the
  per-day client split

#### Scenario: User scope work is bounded

- **GIVEN** a caller's schema that lists the client-identity enrichment and the token columns, and usage in the window
- **WHEN** the caller requests `period=month` without a budget
- **THEN** on the log path the request makes exactly eight ADAS calls in four sequential steps: the rollup schema
  read; the `dial_usage_log` schema read; the daily totals, ranking, client split and token totals; then the per-day
  model split and the per-day client split. The daily totals and ranking do not wait for the `dial_usage_log` schema
  read

#### Scenario: User scope work on the rollup is bounded

- **GIVEN** a caller's schema of `user_usage_hourly` that lists every column, and usage in the window that fills no
  combined page
- **WHEN** the caller requests `period=month` without a budget
- **THEN** the request makes exactly four ADAS calls in two sequential steps: the rollup schema read; then the combined
  query by day and root, the combined query by day and client type and the token totals. Rows without a root add no call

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
  three on the rollup path

#### Scenario: No per-day client query without client usage

- **GIVEN** a caller's schema with the client-identity enrichment and no counted row in the window
- **WHEN** the history is built
- **THEN** no per-day client query is sent, `byClient` is `[]` and every `daily[].byClient` is `{}`

#### Scenario: No query for rows without a root when the ranking shows none

- **GIVEN** a root mode on the log path and a ranking that lists no row without a root and returns fewer than 1000 rows
- **WHEN** the history is built
- **THEN** the per-day query for rows without a root is not sent and `byModel` has no `unattributed`

#### Scenario: A full ranking page still reads the rows without a root

- **GIVEN** a root mode on the log path and a ranking that returns its full page of 1000 rows, none without a root
- **WHEN** the history is built
- **THEN** the per-day query for rows without a root is sent, so such rows beyond the page are not counted in `other`

### Requirement: Date range queries

A range request SHALL send the constant documents of a `period` request for the same scope and source, which differ only
in the timestamp literals of the window, in the same steps and with the same number of ADAS calls at most. It SHALL
read the hourly rollup or the usage log by the rules of "Usage read source".

#### Scenario: The documents of a range

- **GIVEN** the instant `2026-11-18T14:05:09.120Z` and the range `2026-10-29` to `2026-11-04`
- **WHEN** its documents are compared with those of `period=month` at that instant, on the rollup and on the log, for
  the whole history and for a budget in every breakdown mode
- **THEN** each is the month's document with the lower bound `1793232000000` and the upper bound `1793836800000` in
  place of the month's, and is otherwise byte-identical, page limits included

#### Scenario: The own rows come right after the window

- **WHEN** any document of a range is inspected
- **THEN** the conjuncts of its filter are the two window bounds, then `user_hash` `eq` the caller value
  `caller.user_hash`, then the scope's conditions

#### Scenario: A range of 31 dates

- **GIVEN** a caller with usage on each of 31 dates, in more than ten deployments and from more than ten client types
- **WHEN** the client requests those 31 dates
- **THEN** no per-day page is cut: on the log path the daily totals have 31 rows, and the per-day model and client
  queries return at most 310 rows each; on the rollup a combined query that returns 1000 rows is replaced by the
  separate queries

#### Scenario: A range without a rollup

- **GIVEN** a caller whose catalog has no `user_usage_hourly`
- **WHEN** the client requests a range
- **THEN** every query names `dial_usage_log`, and an available body has `latestRequestAt` when a row is counted

### Requirement: Server-only analytics configuration

The BFF SHALL read `ANALYTICS_URL` (optional URL; unset turns the feature off), `ANALYTICS_TIMEOUT_MS` (optional
integer, at least 1000, default 25000) and `ANALYTICS_BUDGET_BREAKDOWN` (optional `model`, `root` or `root_nested`,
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

### Requirement: Not cached

The response SHALL carry `Cache-Control: private, no-store`, on both the available and unavailable variants. The BFF
SHALL keep no server-side cache of history results across requests. No cache key, TTL or invalidation applies.

#### Scenario: No-store header

- **WHEN** any `200` response is returned from `GET /api/v1/user/usage/history`
- **THEN** it has the header `Cache-Control: private, no-store`

#### Scenario: Every request queries ADAS

- **GIVEN** ADAS is configured
- **WHEN** the same client requests `period=today` twice in a row
- **THEN** each request makes its own ADAS calls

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

### Requirement: Usage history of one budget

`GET /api/v1/user/usage/history` SHALL accept optional `costObject` and `policy` query parameters. When both are
present, every figure of an available response SHALL cover only the model calls that budget paid for: rows of the
window whose `budget_cost_object` and `budget_policy` equal them and whose `budget_outcome` is `paid`, at any depth of
the call chain. Spend SHALL be the sum of `deployment_price` and `requests` the number of those calls.

#### Scenario: Budget narrowing

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN` is unset
- **WHEN** a signed-in caller requests `period=month&costObject=engineering&policy=policies/company/pro` and DIAL
  Analytics lists the budget columns
- **THEN** every query filters the window by the three budget predicates, without the root-span predicate, and only
  the token totals add the priced-row condition on `deployment_price`; every query except the token totals sums `deployment_price`;
  and the body includes `budget: { costObject: "engineering", policy: "policies/company/pro", breakdown: "model" }`

### Requirement: Failed and refused calls of a budget

In a budget's history, a paid call without a price, such as one that failed after the budget check, SHALL count in
`requests` and add no spend and no `tokens`. A call that spending limits refused has no `paid` outcome and SHALL count
in no figure.

#### Scenario: A paid call that failed is counted

- **GIVEN** a model call the budget's check marked `paid` whose upstream then answered `503`, so its row has outcome
  `paid` and a null `deployment_price`, and one paid call with `deployment_price` 0.25
- **WHEN** the caller requests that budget's history
- **THEN** `totals` is `{ "spend": 0.25, "requests": 2 }`, on the log path and on the rollup path

#### Scenario: A refused call is not the budget's usage

- **GIVEN** one paid call with `deployment_price` 0.25, and one call refused with outcome `exhausted` and one with
  `no_budget`
- **WHEN** the caller requests that budget's history
- **THEN** `totals` is `{ "spend": 0.25, "requests": 1 }`, and the refused calls are in no `daily`, `byModel` or
  `byClient` entry

### Requirement: Budget of the usage history response

An available response narrowed to a budget SHALL include `budget` with the configured `breakdown` and the values the
request named, and no others: `costObject` and `policy`, or the instance id as `budget`. Without the parameters, the
response SHALL NOT include `budget` and the queries SHALL be those of the whole history. The values SHALL reach DIAL Analytics only as string literals of the fixed structured queries.

#### Scenario: No budget requested

- **WHEN** the caller requests only `period`
- **THEN** the queries keep the root-span predicate and `total_price`, and the body has no `budget`

#### Scenario: A budget instance is echoed

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN` is unset
- **WHEN** the caller requests `period=month&budget=engineering/alice`
- **THEN** the body includes `budget: { "budget": "engineering/alice", "breakdown": "model" }`, with no `costObject` and
  no `policy`

#### Scenario: A cost object and policy are echoed as before

- **WHEN** the caller requests `period=month&costObject=engineering&policy=policies/company/pro`
- **THEN** the body's `budget` holds `costObject`, `policy` and `breakdown`, and no `budget` field of its own

### Requirement: Budget parameters are validated together

The route SHALL answer `400` without any call to DIAL Analytics when only one of `costObject` and `policy` is present,
when either is empty or longer than 1024 characters, or when either is repeated.

#### Scenario: Cost object alone

- **WHEN** the caller requests `period=today&costObject=engineering`
- **THEN** the response is `400` and no request reaches DIAL Analytics

### Requirement: Budget narrowing unsupported by DIAL Analytics

The route SHALL answer `200` with `available: false` and reason `budget_unsupported`, run no usage query, and
log the cause at `warn`, when a budget is requested and the caller's schema of `dial_usage_log` does not list
`budget_policy`, `budget_outcome` and `budget_cost_object` (for `budget`, `budget_assignment` instead). A failed schema
read SHALL answer `forbidden` for `401`/`403`/`404` (a `404` is a caller without the `get` grant on the table) and
`unavailable` otherwise.

#### Scenario: ADAS without budget columns

- **WHEN** a budget is requested and the schema lists no budget columns
- **THEN** the body is `{ "available": false, "reason": "budget_unsupported" }` and no query is executed

#### Scenario: A caller without the sensitive clearance

- **GIVEN** ADAS marks `budget_policy` sensitive, and the caller reads `dial_usage_log` through a `*` entry without
  `sensitive`, so its schema lists `budget_cost_object` and `budget_outcome` but not `budget_policy`
- **WHEN** a budget is requested
- **THEN** the body is `{ "available": false, "reason": "budget_unsupported" }` and no query is executed

#### Scenario: A refused schema read

- **WHEN** a budget is requested and ADAS answers the schema read with `403`
- **THEN** the body is `{ "available": false, "reason": "forbidden" }` and no query is executed

#### Scenario: A schema read without the table grant

- **WHEN** a budget is requested and ADAS answers the schema read with `404`
- **THEN** the body is `{ "available": false, "reason": "forbidden" }`, logged at `warn`, and no query is executed

#### Scenario: The assignment column is hidden

- **GIVEN** the caller's schema of `dial_usage_log` lists `budget_cost_object`, `budget_policy` and `budget_outcome` but
  not `budget_assignment`, and the rollup does not list `budget_assignment` either
- **WHEN** the caller requests `period=month&budget=engineering/alice`
- **THEN** the body is `{ "available": false, "reason": "budget_unsupported" }`, no query is executed, and the `warn` line
  of that answer names `budget_assignment` and the grant on `dial_usage_log`, not the requested id
- **AND** the same caller's request with `costObject` and `policy` is answered as before

#### Scenario: An instance does not need the cost object column

- **GIVEN** the caller's schema of `dial_usage_log` lists `budget_assignment`, `budget_policy` and `budget_outcome` but not
  `budget_cost_object`
- **WHEN** the caller requests `period=month&budget=engineering/alice`
- **THEN** the body has `available: true`

### Requirement: Rows of one budget instance

`GET /api/v1/user/usage/history` and `GET /api/v1/user/usage/sessions` SHALL accept an optional `budget`: a budget
instance id, as `budget` of a `GET /api/v1/user/budgets` entry. Every figure SHALL then cover only rows with
`budget_outcome` `paid` whose `budget_assignment` equals it, or whose `budget_assignment` is empty and whose
`budget_policy` equals it (a self-applying policy). The other rules of a budget's figures SHALL apply unchanged.

#### Scenario: The policy of an assignment changed during the month

- **GIVEN** assignment `engineering/alice` paid for a call of 0.25 under policy `policies/company/pro` on 2 November and,
  pointed at `policies/company/max`, for a call of 0.5 on 3 November
- **WHEN** the caller requests `period=month&budget=engineering/alice`
- **THEN** `totals` is `{ "spend": 0.75, "requests": 2 }` and both days have their spend
- **AND** the request `period=month&costObject=engineering&policy=policies/company/max` still gives
  `{ "spend": 0.5, "requests": 1 }`

#### Scenario: A self-applying policy

- **GIVEN** policy `engineering/personal` applies by itself and paid for a call of 0.25, whose row has `budget_policy`
  `engineering/personal` and no `budget_assignment`
- **WHEN** the caller requests `period=month&budget=engineering/personal`
- **THEN** `totals` is `{ "spend": 0.25, "requests": 1 }`

#### Scenario: Two assignments of one policy

- **GIVEN** assignments `engineering/alice` and `engineering/alice-extra` of policy `policies/company/pro` paid for calls
  of 0.25 and 0.5
- **WHEN** the caller requests `period=month&budget=engineering/alice`
- **THEN** `totals` is `{ "spend": 0.25, "requests": 1 }`

#### Scenario: A policy path is not an instance of its assignments

- **GIVEN** assignment `engineering/alice` of policy `engineering/pro` paid for a call
- **WHEN** the caller requests `period=month&budget=engineering/pro`
- **THEN** `available` is `true` and `totals` is `{ "spend": 0, "requests": 0 }`, because that row has an assignment

#### Scenario: Another budget and calls no budget paid for

- **GIVEN** assignment `engineering/alice` paid for a call of 0.25, a self-applying policy `engineering/personal` paid for
  another call, one call was refused with outcome `exhausted`, and one call has no budget
- **WHEN** the caller requests `period=month&budget=engineering/alice`
- **THEN** `totals` is `{ "spend": 0.25, "requests": 1 }`, on the log path and on the rollup path

### Requirement: Conditions of a budget instance

Where other requirements name a budget's three predicates, a document for `budget` SHALL hold two conjuncts in the same
place: first the instance condition, an `or` of `budget_assignment` `eq` the id and of an `and` of an empty
`budget_assignment` and `budget_policy` `eq` the id; then `budget_outcome` `eq` `paid`. It SHALL NOT name
`budget_cost_object`. Empty SHALL be a null comparison on `dial_usage_log`, null or `''` on `user_usage_hourly`, and
`''` on `user_sessions_daily`, whose key columns are never null.

#### Scenario: The conditions on the usage log

- **WHEN** any `dial_usage_log` document for `budget=engineering/alice` is inspected, except the sessions MCP count
- **THEN** the own-rows predicate is a top-level conjunct right after the window bounds, and the next two conjuncts are:

```json
[
  {
    "op": "or",
    "args": [
      { "op": "eq", "args": [{ "type": "field", "name": "budget_assignment" }, { "type": "value", "value_type": "string", "value": "engineering/alice" }] },
      {
        "op": "and",
        "args": [
          { "op": "eq", "args": [{ "type": "field", "name": "budget_assignment" }, { "type": "value", "value_type": "null", "value": null }] },
          { "op": "eq", "args": [{ "type": "field", "name": "budget_policy" }, { "type": "value", "value_type": "string", "value": "engineering/alice" }] }
        ]
      }
    ]
  },
  { "op": "eq", "args": [{ "type": "field", "name": "budget_outcome" }, { "type": "value", "value_type": "string", "value": "paid" }] }
]
```

#### Scenario: An empty assignment on the rollup

- **GIVEN** rollup rows of the self-applying policy `engineering/personal`, one with a null `budget_assignment` and one
  with `''`
- **WHEN** the caller requests `period=month&budget=engineering/personal` and the request reads the rollup
- **THEN** both rows count, and every other part of the documents is that of a budget named by `costObject` and `policy`

#### Scenario: Other requests keep their documents

- **WHEN** the documents of a request without `budget` are inspected, on every source and on the sessions route
- **THEN** none names `budget_assignment`

### Requirement: Budget instance parameter is validated

Both routes SHALL answer `400` without any call to ADAS when `budget` is empty, longer than 1024 characters or repeated,
or when it is present together with `costObject`, `policy` or both.

#### Scenario: The instance alone is accepted

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/history?period=today&budget=engineering/alice`
- **THEN** the response status is `200`

#### Scenario: Empty, too long or repeated

- **WHEN** an authenticated client sends `budget` as an empty value, as 1025 characters, or twice
- **THEN** each response status is `400` and no call to ADAS is made

#### Scenario: The instance with the cost object and policy

- **WHEN** an authenticated client sends `period=today&budget=engineering/alice` with `costObject=engineering`, with
  `policy=policies/company/pro`, or with both
- **THEN** each response status is `400` and no call to ADAS is made

#### Scenario: An unknown instance is not an error

- **WHEN** an authenticated client sends a `budget` that paid for none of the caller's calls in the window
- **THEN** the response status is `200`, `available` is `true` and the totals are zero

### Requirement: Read source of a budget instance

A history for `budget` SHALL require the rollup columns of a budget history (Rollup columns) with `budget_assignment` in
place of `budget_cost_object`. The choice between `user_usage_hourly` and `dial_usage_log` SHALL otherwise follow "Usage
read source", except that a rollup hiding only `budget_assignment` is logged at `debug`, not `warn`. The sessions route
SHALL choose between `user_sessions_daily` and `dial_usage_log` by "Usage sessions read source", logging a hidden
`budget_assignment` at `warn`. No request without `budget` SHALL require `budget_assignment`.

#### Scenario: The rollup lists the assignment

- **GIVEN** the caller's schema of `user_usage_hourly` lists `budget_assignment` and the other required columns
- **WHEN** the caller requests `period=month&budget=engineering/alice`
- **THEN** every query names `user_usage_hourly`, and the schema of `dial_usage_log` is not read

#### Scenario: The rollup has no assignment column

- **GIVEN** the caller's schema of `user_usage_hourly` lists every column except `budget_assignment`, and the schema of
  `dial_usage_log` lists it
- **WHEN** the caller requests `period=month&budget=engineering/alice`
- **THEN** every query names `dial_usage_log`, one `debug` line names `user_usage_hourly`, `budget_assignment` and the
  period, and no `warn` line is logged for the choice
- **AND** the same caller's whole history, totals and history by `costObject` and `policy` still read the rollup, with no
  `warn` line

#### Scenario: Another rollup column is hidden too

- **GIVEN** the caller's schema of `user_usage_hourly` lists neither `budget_assignment` nor `calls`
- **WHEN** the caller requests `period=month&budget=engineering/alice`
- **THEN** the request reads `dial_usage_log`, and one `warn` line names both columns

#### Scenario: The sessions route reads only the log

- **GIVEN** no `user_sessions_daily` for the caller, and the caller's schema of `dial_usage_log` lists the session
  columns but not `budget_assignment`
- **WHEN** the caller requests `GET /api/v1/user/usage/sessions?period=week&budget=engineering/alice`
- **THEN** the body is `{ "available": false, "reason": "budget_unsupported" }`, no query is executed, the `warn` line
  names `budget_assignment`, and no request is made about `user_usage_hourly`

### Requirement: Budget instance in the API contract

`getUserUsageHistory` and `getUserUsageSessions` SHALL document `budget` as an optional string query parameter of at most
1024 characters that cannot be combined with `costObject` or `policy`. `UsageHistoryBudgetDto` and
`UsageSessionsBudgetDto` SHALL have optional `budget`, `costObject` and `policy` strings. The descriptions SHALL say which
of them a response holds, and that `budget_unsupported` also covers a missing `budget_assignment`.

#### Scenario: Generated client

- **WHEN** `npm run openapi` regenerates the client
- **THEN** both operations take an optional `budget` string beside their existing parameters, neither budget schema has a
  required field, and the operations' names, return types and other schemas are unchanged

#### Scenario: A request with the cost object and policy

- **WHEN** a client requests a budget by `costObject` and `policy`
- **THEN** an available response always holds both, although the schema marks them optional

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

A root's `servedBy` SHALL sum exactly to the root's figures, except for paid calls ingested between the read of those
figures and the served-by read: they MAY make it sum above them, or on the rollup, which sends both reads together,
below them. A `servedBy` entry `other` SHALL appear only when the served-by read of the listed roots returned its limit
of 1000 rows. It SHALL then hold what the listed models leave of the root's figures, and a real model named `other` of
that root SHALL be folded into it.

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

#### Scenario: The rollup is refreshed between two reads of one step

- **GIVEN** `root_nested` on the rollup, and a refresh that adds paid calls of `pro-tier` after the query by root and
  deployment has read its rows and before the query by day and group has
- **WHEN** the history is returned
- **THEN** `pro-tier` has the figures of the query by day and group, its `servedBy` sums slightly below them, and it has
  no entry `other`

### Requirement: Root column required for a root breakdown

In `root` and `root_nested`, a budget request SHALL also require `root_deployment` in the caller's schema of
`dial_usage_log`, checked after the budget columns. Without it the route SHALL answer `available: false` with reason
`unavailable`, run no usage query, and log one `warn` line that names the column, DIAL Analytics 0.24 and the mode. It
SHALL NOT fall back to `model` and SHALL NOT add a reason.

#### Scenario: DIAL Analytics without the column

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=root` (or `root_nested`), and the caller's schema lists the budget columns
  but not `root_deployment`
- **WHEN** a caller requests a budget's history
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, no usage query is executed, and one `warn`
  line names `root_deployment`, DIAL Analytics 0.24 and the mode, and contains no token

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

### Requirement: Own-rows predicate in every usage query

Every structured query the BFF sends to ADAS SHALL carry, as a top-level conjunct of its `filter`, the comparison of
the field `user_hash` with the `param` `caller.user_hash`, in user and budget scope alike, including the per-day model
query and the client split. The predicate SHALL apply to the `dial_usage_log` rows; joined enrichment fields SHALL
NOT replace or loosen it. The BFF SHALL NOT send a usage query without it.

#### Scenario: User scope

- **WHEN** a caller requests `period=week` with no budget
- **THEN** the daily totals, model ranking, per-day model and client split queries each filter on
  `{"op": "eq", "args": [{"type": "field", "name": "user_hash"}, {"type": "param", "name": "caller.user_hash"}]}`
  beside the window bounds, the root-span condition and the condition that `deployment` is not empty

#### Scenario: Budget scope

- **WHEN** a caller requests `period=month&costObject=engineering&policy=policies/company/pro`
- **THEN** every query filters on the own-rows comparison beside the window bounds and the three budget
  predicates, and the token totals also on the priced-row condition on `deployment_price`

#### Scenario: Client split stays confined to the caller's rows

- **GIVEN** ADAS exposes `usage_client_identity.client_type` to the caller
- **WHEN** the client split query is sent
- **THEN** its filter carries the own-rows comparison on the `dial_usage_log` field `user_hash`, and its grouping on
  the enrichment field cannot add rows of another user

#### Scenario: Administrator sees only their own rows

- **GIVEN** the caller holds an ADAS role that reads `dial_usage_log` with no row policy, so ADAS reports
  `permissions.read: true` and `permissions.rows_restricted: false`
- **WHEN** the caller requests `period=month`
- **THEN** the usage queries run with the own-rows predicate, and the body has `available: true` with only the rows ADAS
  returns for that predicate

#### Scenario: Caller without a user hash

- **GIVEN** ADAS resolves no user hash for the caller (for example ADAS in `none` security mode, or without its
  `logging-*` settings), so every query returns no rows
- **WHEN** the caller requests `period=week`
- **THEN** the body has `available: true`, `totals` `{ "spend": 0, "requests": 0 }`, `byModel` `[]`, and a zero entry
  for every day of the window

### Requirement: No permissions pre-check

The BFF SHALL NOT read the caller's table permissions before the usage queries, and whether the caller's view is
row-restricted SHALL NOT decide the outcome, because every usage query carries the own-rows predicate. A caller who
cannot read `dial_usage_log` SHALL be refused through the queries: ADAS answering `401`, `403` or `404` to a required
usage query SHALL answer `forbidden`.

#### Scenario: No table permissions request

- **WHEN** a caller requests a period
- **THEN** the BFF sends no request to `GET /v1/tables/dial_usage_log`, and every usage query carries the own-rows
  predicate

#### Scenario: Caller who cannot read the table

- **GIVEN** ADAS answers the daily totals and model ranking queries with `403` (or `401`, or `404`)
- **WHEN** the caller requests a period
- **THEN** the body is `{ "available": false, "reason": "forbidden" }` and no per-day model query is sent

#### Scenario: Unrestricted caller proceeds

- **GIVEN** the caller's ADAS view of `dial_usage_log` is not row-restricted
- **WHEN** the caller requests a period
- **THEN** the usage queries run with the own-rows predicate and the available variant is returned

### Requirement: ADAS that cannot run the own-rows filter is refused

When ADAS answers `400` to a first required query (Unavailable states), the BFF SHALL answer `forbidden` and log one
`warn` line, without the token, naming both causes: an ADAS older than 0.23.3, without query caller values
(epam/ai-dial-analytics#86, #94), and a column policy hiding `user_hash` or another column the query reads. It SHALL NOT
send any usage query without the own-rows predicate, as a retry or as a fallback.

#### Scenario: ADAS older than caller values

- **GIVEN** an ADAS that answers every query holding a `param` with `400`
- **WHEN** a caller requests `period=today`
- **THEN** the body is `{ "available": false, "reason": "forbidden" }`, and one `warn` log line names query caller
  values (ADAS 0.23.3, ai-dial-analytics#86) and a column policy hiding `user_hash` as the causes to check

#### Scenario: user_hash hidden by a column policy

- **GIVEN** a column policy hides `user_hash` from the caller, so ADAS answers every usage query with `400`
- **WHEN** the caller requests a period
- **THEN** the body is `{ "available": false, "reason": "forbidden" }` with the same `warn` line

#### Scenario: No unfiltered retry

- **GIVEN** ADAS answers `400` to the daily totals query
- **WHEN** the history request completes
- **THEN** every query document ADAS received carries the own-rows predicate, and no query is sent twice

#### Scenario: A rejected per-day query is a BFF defect

- **GIVEN** the first required queries succeed and ADAS answers `400` to a later one, such as the per-day model query
- **WHEN** the history request completes
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, logged at `error`

#### Scenario: The optional client split alone is rejected

- **GIVEN** the required queries succeed and ADAS answers `400` to the client split query, or to the combined query by
  day and client type
- **WHEN** the history is returned
- **THEN** `available` is `true`, `byClient` is absent, and the failure is logged at `warn`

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

### Requirement: Paid usage across all budgets

Each window's figures SHALL cover the caller's model calls that any budget paid for, failed ones included: rows of the
window whose `budget_outcome` is `paid`, at any depth of a call chain. `spend` SHALL be the sum of their
`deployment_price`, a null adding `0`, and `requests` their number. Rows without an outcome or with another one SHALL
count in neither. On the rollup path (Usage read source) they SHALL be the sums of `spend` and `calls` over the `paid`
rows.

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

- **GIVEN** in the window a call that spending limits refused (`budget_outcome` `exhausted` or `no_budget`), and a row written before DIAL Core logged
  the charged budget (no outcome)
- **WHEN** the totals are returned
- **THEN** neither adds to `spend` or `requests`

#### Scenario: A paid call without a price is counted

- **GIVEN** in the current window one paid call with `deployment_price` 0.10, and one paid call whose upstream failed
  after the budget check, so its row has outcome `paid` and a null `deployment_price`
- **WHEN** the totals are returned
- **THEN** `current` has spend `0.1` and requests `2`, and `previous` follows the same rule

#### Scenario: The same calls on the rollup

- **GIVEN** a caller whose schema of `user_usage_hourly` lists `budget_outcome`, `spend` and `calls`, and the calls of
  the scenarios above
- **WHEN** the totals are returned
- **THEN** each window has the same spend and requests as on the log path, read from the rollup's paid rows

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

- **GIVEN** ADAS reports for a window a null spend with a count of `0`, or with a null count, as a sum over no rollup row
  can be
- **WHEN** the response is built
- **THEN** that window has spend `0` and requests `0`, and `available` is `true`

#### Scenario: Unavailable body

- **WHEN** the totals are unavailable for any reason
- **THEN** the body is exactly `{ "available": false, "reason": <reason> }`, with no `period`, `currency`, `current`
  or `previous`

### Requirement: Spend totals fixed queries

The route SHALL send one fixed aggregate document per window. On the log path its filter SHALL be the window bounds,
the own-rows predicate and `budget_outcome = 'paid'`, with no cost object, policy, root-span or price condition. It SHALL select the exact decimal text of `sum(deployment_price)`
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
  (ADAS 0.23.3, ai-dial-analytics#86) and a column policy hiding `user_hash`, and no query is sent without the own-rows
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
  `UserUsageTotalsResponseDto`, with no `any` in the endpoint signature

#### Scenario: No frontend caller

- **WHEN** this capability ships
- **THEN** `apps/chat` calls neither the operation nor the route; the first UI consumer adds its own server-api wrapper

### Requirement: Spend totals exposure and observability

The route SHALL NOT be gated by `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES`; only `ANALYTICS_URL` enables it. It
SHALL log each unavailable outcome once per request: `warn` for `forbidden` and `budget_unsupported`, `error` for
`unavailable`. Logs SHALL carry the period and the ADAS outcome as "Feature exposure and observability" defines it,
never the token or row values. No metric or environment variable is added.

#### Scenario: Unavailable outcome is logged

- **GIVEN** ADAS answers `502` to a totals query
- **WHEN** a totals request completes
- **THEN** one `error` log line names the ADAS status and the period, and contains neither the token nor any row data

#### Scenario: A timeout is not logged as 503

- **GIVEN** a totals query does not answer within `ANALYTICS_TIMEOUT_MS`
- **WHEN** a totals request completes as `unavailable`
- **THEN** its one `error` line says DIAL Analytics timed out, and contains neither `503` nor
  `ServiceUnavailableException`

#### Scenario: No UI surface

- **WHEN** this capability ships
- **THEN** it adds no user-visible string, i18n key, RTL behavior or accessibility surface

### Requirement: Usage sessions endpoint

The BFF SHALL expose `GET /api/v1/user/usage/sessions` behind the same session authentication as
`GET /api/v1/user/usage/history`. A request without a valid session SHALL be rejected with `401`. An authenticated
request with valid parameters SHALL always return `200` with a JSON body, either the available or the unavailable
variant. The route has no request body and no path parameters, and lists only the caller's own sessions.

#### Scenario: Authenticated request returns 200

- **GIVEN** a valid BFF session
- **WHEN** the client sends `GET /api/v1/user/usage/sessions?period=week`
- **THEN** the response status is `200` and the body has a boolean `available`

#### Scenario: Request without a session is rejected

- **WHEN** a client without a BFF session cookie or accepted bearer header sends
  `GET /api/v1/user/usage/sessions?period=week`
- **THEN** the response status is `401` and the BFF makes no call to ADAS

### Requirement: Usage sessions parameters

The route SHALL take exactly one of `period` (`today`, `week` or `month`) and `date` (a UTC calendar date written
`YYYY-MM-DD`, from the first day of the previous UTC month through the current UTC date, both read at the request
instant), and optionally one budget, as `budget` alone or as `costObject` with `policy`, each non-empty and at most
1024 characters, the budget rules of the history route, and optionally the paging parameters `cursor`, `limit` and
`sort` (Usage sessions paging parameters). Both or neither of `period` and `date`, a missing, empty, repeated, unknown,
malformed or out-of-range value, `costObject` or `policy` alone, `budget` with either of them, or any other parameter SHALL be rejected with `400`, in
the global validation error shape, before any call to ADAS.

#### Scenario: Missing period is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions`, with neither `period` nor `date`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: A past date is accepted

- **GIVEN** the request instant is `2026-12-09T15:00:00.000Z`
- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?date=2026-11-03`
- **THEN** the response status is `200`

#### Scenario: The current date is accepted

- **GIVEN** the request instant is `2026-12-09T23:59:59.999Z`
- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?date=2026-12-09`
- **THEN** the response status is `200`

#### Scenario: The first day of the previous month is the earliest date

- **GIVEN** the request instant is `2026-12-09T15:00:00.000Z`
- **WHEN** an authenticated client sends `?date=2026-11-01`, and then `?date=2026-10-31`
- **THEN** the first response status is `200`, and the second is `400` with no call to ADAS

#### Scenario: The earliest date across a year boundary

- **GIVEN** the request instant is `2027-01-01T00:00:00.000Z`
- **WHEN** an authenticated client sends `?date=2026-12-01`, and then `?date=2026-11-30`
- **THEN** the first response status is `200`, and the second is `400` with no call to ADAS

#### Scenario: A future date is rejected

- **GIVEN** the request instant is `2026-12-09T23:59:59.999Z`
- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?date=2026-12-10`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: A malformed or impossible date is rejected

- **WHEN** an authenticated client sends `date` as `2026-12-9`, `20261209`, `2026-12-09T00:00:00Z`, ` 2026-12-09`,
  `2026-02-30`, `2026-13-01`, an empty value, or twice (`?date=2026-12-08&date=2026-12-09`)
- **THEN** each response status is `400` and no call to ADAS is made

#### Scenario: Period and date together are rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?period=today&date=2026-12-09`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: A date with a budget is accepted

- **WHEN** an authenticated client sends
  `GET /api/v1/user/usage/sessions?date=2026-12-08&costObject=engineering&policy=policies/company/pro`
- **THEN** the response status is `200` and every query carries that budget's predicates

#### Scenario: A date with one budget parameter is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?date=2026-12-08&costObject=engineering`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: The rejection uses the global validation error shape

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?date=2026-02-30`
- **THEN** the body is `{ "statusCode": 400, "message": [<one or more messages>], "error": "Bad Request" }`, as for
  every other rejected parameter of the route

#### Scenario: Cost object alone is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?period=today&costObject=engineering`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: Smuggled query input is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?period=week&search=abc` (or `offset=100`, or
  `q=report`)
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: The paging parameters are accepted

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?period=month&limit=50&sort=spend_desc`
- **THEN** the response status is `200`

#### Scenario: A repeated period is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?period=week&period=month`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: A date with a budget instance is accepted

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?date=2026-12-08&budget=engineering/alice`
- **THEN** the response status is `200` and every query except the MCP count carries that instance's conditions

#### Scenario: A budget instance with a cost object and policy is rejected

- **WHEN** an authenticated client sends
  `GET /api/v1/user/usage/sessions?period=today&budget=engineering/alice&costObject=engineering&policy=policies/company/pro`
- **THEN** the response status is `400` and no call to ADAS is made

### Requirement: Usage sessions window

With `period`, the route SHALL use the window of "UTC calendar windows": from the start of the current UTC day, ISO
week or month to the request instant, half-open, with one `daily` entry per UTC date from the date of `period.from` to
the date of `period.to`. With `date`, the window SHALL run from that date's 00:00:00.000Z to the next 00:00:00.000Z, or
to the request instant when `date` is the current UTC date, half-open, with exactly one `daily` entry, that date. Every
figure SHALL cover only the rows of that window. A request with `cursor` SHALL end its window at the end the cursor
carries, the end of the first page's window, instead of at the request instant, or at the request instant when the
cursor's end is later (a replica whose clock runs a little ahead stamped it) (Usage sessions cursor).

#### Scenario: Week across a month boundary

- **GIVEN** the request instant is `2026-12-02T10:00:00.000Z`, a Wednesday
- **WHEN** the client requests `period=week`
- **THEN** `period.from` is `2026-11-30T00:00:00.000Z`, `period.to` is `2026-12-02T10:00:00.000Z`, and `daily` lists
  `2026-11-30`, `2026-12-01` and `2026-12-02`

#### Scenario: A session that started before the window

- **GIVEN** a session with counted rows on `2026-11-29` and on `2026-12-01`, and `period=week` from
  `2026-11-30T00:00:00.000Z`
- **WHEN** the sessions are returned
- **THEN** the session is listed with `firstRequestAt` on `2026-12-01`, and its figures count only the rows of the
  window

#### Scenario: A past day

- **GIVEN** the request instant is `2026-12-02T10:00:00.000Z`
- **WHEN** the client requests `date=2026-12-01`
- **THEN** `period.from` is `2026-12-01T00:00:00.000Z`, `period.to` is `2026-12-02T00:00:00.000Z`, and `daily` lists
  only `2026-12-01`

#### Scenario: The current day

- **GIVEN** the request instant is `2026-12-02T10:00:00.000Z`
- **WHEN** the client requests `date=2026-12-02`
- **THEN** `period.from` is `2026-12-02T00:00:00.000Z`, `period.to` is `2026-12-02T10:00:00.000Z`, `daily` lists only
  `2026-12-02`, and every figure equals the one `period=today` returns at the same instant

#### Scenario: The current day at midnight

- **GIVEN** the request instant is `2026-12-02T00:00:00.000Z`
- **WHEN** the client requests `date=2026-12-02`
- **THEN** `period.from` and `period.to` are both `2026-12-02T00:00:00.000Z`, the totals are zero, `sessions` is `[]`,
  and `daily` has exactly one zero entry, `2026-12-02`

#### Scenario: A session across midnight on a requested day

- **GIVEN** a session with counted rows at `2026-12-01T23:50:00.000Z` and `2026-12-02T00:10:00.000Z`
- **WHEN** the client requests `date=2026-12-02`
- **THEN** the session is listed with `firstRequestAt` and `lastRequestAt` both `2026-12-02T00:10:00.000Z`, and its
  figures count only the row of `2026-12-02`

#### Scenario: A later page keeps the first page's window

- **GIVEN** a first page of `period=month` requested at `2026-12-21T10:00:00.000Z`, whose `period.to` is
  `2026-12-21T10:00:00.000Z`
- **WHEN** the client requests the next page with its `nextCursor` at `2026-12-21T10:05:00.000Z`
- **THEN** that page's `period.to` is `2026-12-21T10:00:00.000Z`, and its documents bound the window by that instant

### Requirement: Usage sessions available response shape

An available body SHALL have `available: true`, `period` (`{ name, from, to }` for a `period` request, `{ date, from,
to }` for a `date` request, never both `name` and `date`), `currency: "USD"`, `sessions` and `truncated`;
`totals`, `withoutSession` and `daily` only on a first page (a request without `cursor`); `nextCursor` when
`truncated` is `true`, unless the last listed session's id is too long for a cursor (Usage sessions cursor); `budget`
only in budget scope, `{ costObject, policy }` or `{ budget }` as the
request named it.
Instants SHALL be ISO-8601 UTC with milliseconds. Each `spend` SHALL be a JSON number rounded on its own to 6 decimal
places, half away from zero; every count and every `durationMs` a non-negative integer.

#### Scenario: Example available response

- **GIVEN** a session, a configured and reachable ADAS whose caller schema lists the session, token and `event_kind`
  columns, and the request instant `2026-12-02T10:00:00.000Z`
- **WHEN** the client sends `GET /api/v1/user/usage/sessions?period=week`
- **THEN** the response is `200` with a body of this shape:

```json
{
  "available": true,
  "period": { "name": "week", "from": "2026-11-30T00:00:00.000Z", "to": "2026-12-02T10:00:00.000Z" },
  "currency": "USD",
  "totals": { "sessions": 3, "turns": 41, "requests": 118, "spend": 4.183201 },
  "withoutSession": { "requests": 6, "spend": 0.052 },
  "daily": [
    { "date": "2026-11-30", "sessions": 1, "durationMs": 1907250 },
    { "date": "2026-12-01", "sessions": 0, "durationMs": 0 },
    { "date": "2026-12-02", "sessions": 2, "durationMs": 8731698 }
  ],
  "sessions": [
    {
      "id": "2f6d1c3e-8a7b-4c19-9e55-0b1d2a3c4e5f",
      "source": "x-claude-code-session-id",
      "client": "claudecode",
      "firstRequestAt": "2026-12-02T08:11:03.120Z",
      "lastRequestAt": "2026-12-02T09:58:41.007Z",
      "turns": 27,
      "requests": 96,
      "spend": 3.912,
      "promptTokens": 2840000,
      "cachedPromptTokens": 2556000,
      "mcpCalls": 14
    },
    {
      "id": "5b0e7f42-1d3a-4e6b-8c9d-7a2f1e0d3c4b",
      "source": "chat_id",
      "client": "chat",
      "firstRequestAt": "2026-12-02T07:02:15.500Z",
      "lastRequestAt": "2026-12-02T07:40:09.311Z",
      "turns": 9,
      "requests": 15,
      "spend": 0.2,
      "promptTokens": 41200,
      "cachedPromptTokens": 12800,
      "mcpCalls": 2
    },
    {
      "id": "019ad3c1-7e2f-7b40-9a61-3c5d8e9f0a1b",
      "source": "thread-id",
      "client": "codex",
      "firstRequestAt": "2026-11-30T16:20:00.000Z",
      "lastRequestAt": "2026-11-30T16:51:47.250Z",
      "turns": 5,
      "requests": 7,
      "spend": 0.071201,
      "promptTokens": 88000,
      "cachedPromptTokens": 61000,
      "mcpCalls": 0
    }
  ],
  "truncated": false
}
```

#### Scenario: Example day response

- **GIVEN** the sessions of the example above and the same instant, `2026-12-02T10:00:00.000Z`, with no other counted
  row on `2026-11-30`
- **WHEN** the client sends `GET /api/v1/user/usage/sessions?date=2026-11-30`
- **THEN** the response is `200` with a body of this shape:

```json
{
  "available": true,
  "period": { "date": "2026-11-30", "from": "2026-11-30T00:00:00.000Z", "to": "2026-12-01T00:00:00.000Z" },
  "currency": "USD",
  "totals": { "sessions": 1, "turns": 5, "requests": 7, "spend": 0.071201 },
  "withoutSession": { "requests": 0, "spend": 0 },
  "daily": [{ "date": "2026-11-30", "sessions": 1, "durationMs": 1907250 }],
  "sessions": [
    {
      "id": "019ad3c1-7e2f-7b40-9a61-3c5d8e9f0a1b",
      "source": "thread-id",
      "client": "codex",
      "firstRequestAt": "2026-11-30T16:20:00.000Z",
      "lastRequestAt": "2026-11-30T16:51:47.250Z",
      "turns": 5,
      "requests": 7,
      "spend": 0.071201,
      "promptTokens": 88000,
      "cachedPromptTokens": 61000,
      "mcpCalls": 0
    }
  ],
  "truncated": false
}
```

#### Scenario: Example budget response without the optional fields

- **GIVEN** the same instant, a caller schema that lists the session and budget columns but hides
  `cached_prompt_tokens` and `event_kind`, and one session whose model calls the budget paid for
- **WHEN** the client sends
  `GET /api/v1/user/usage/sessions?period=week&costObject=engineering&policy=policies/company/pro`
- **THEN** the response is `200` with `budget: { "costObject": "engineering", "policy": "policies/company/pro" }`,
  and the session entry has no `promptTokens`, `cachedPromptTokens` or `mcpCalls`

#### Scenario: No session in the window

- **GIVEN** the caller has no counted row with a session id in the window
- **WHEN** the sessions are returned
- **THEN** `available` is `true`, `totals` is `{ "sessions": 0, "turns": 0, "requests": 0, "spend": 0 }`,
  `sessions` is `[]`, `truncated` is `false`, and every `daily` entry reads `sessions: 0` and `durationMs: 0`

#### Scenario: Unavailable body

- **WHEN** the sessions are unavailable for any reason
- **THEN** the body is exactly `{ "available": false, "reason": <reason> }`

#### Scenario: A budget instance is echoed

- **WHEN** the client sends `GET /api/v1/user/usage/sessions?period=week&budget=engineering/alice`
- **THEN** an available body has `budget: { "budget": "engineering/alice" }`, with no `costObject` and no `policy`

#### Scenario: Example later page

- **GIVEN** a first page of `period=month&limit=2` requested at `2026-12-21T10:00:00.000Z` that returned `truncated: true`
  and a `nextCursor`
- **WHEN** the client sends `GET /api/v1/user/usage/sessions?period=month&limit=2&cursor=<that nextCursor>`
- **THEN** the response is `200` with a body of this shape, with no `totals`, `withoutSession` or `daily`:

```json
{
  "available": true,
  "period": { "name": "month", "from": "2026-12-01T00:00:00.000Z", "to": "2026-12-21T10:00:00.000Z" },
  "currency": "USD",
  "sessions": [
    {
      "id": "7c1e9a20-4b3d-4f6e-8a1c-2d5e7f9a0b1c",
      "source": "chat_id",
      "client": "chat",
      "firstRequestAt": "2026-12-03T09:12:44.018Z",
      "lastRequestAt": "2026-12-03T09:40:02.731Z",
      "turns": 4,
      "requests": 6,
      "spend": 0.0841
    },
    {
      "id": "0f4b8d16-2e7a-4c95-b3d1-6a8c0e2f4b7d",
      "source": "x-claude-code-session-id",
      "client": "claudecode",
      "firstRequestAt": "2026-12-02T14:01:10.500Z",
      "lastRequestAt": "2026-12-02T16:22:57.004Z",
      "turns": 19,
      "requests": 71,
      "spend": 2.31077
    }
  ],
  "truncated": true,
  "nextCursor": "eyJ2IjoxLCJoIjoi..."
}
```

#### Scenario: The last page has no cursor

- **GIVEN** a later page after which the window has no more sessions in the requested order
- **WHEN** it is returned
- **THEN** `truncated` is `false` and the body has no `nextCursor`

### Requirement: Rows a session counts

The route SHALL count the caller's own rows of the window, at any depth of the call chain, with a non-empty session id
that are model calls: on the log a row with a `deployment_price`, or a `budget_outcome`, or a failed `llm_call` or
`embedding` call outside `applications/`, narrowed as Sessions without the model-call columns states when the caller's
schema lacks a column of that rule; on the rollup the rows with `model_calls` above zero. With a budget it SHALL
also require `budget_outcome = 'paid'` and that budget's `budget_cost_object` and `budget_policy` or, for `budget`, the
rows of that instance (Rows of one budget instance). A Messages or Responses call SHALL count whatever its `event_kind`
when it is priced or paid by a budget.

#### Scenario: A Claude Code session on the Messages API is counted

- **GIVEN** a Claude Code session whose priced `/anthropic/v1/messages` rows have `event_kind` `llm_call`, or `''`
  (epam/ai-dial-analytics#12) with a budget outcome, and a non-empty session id
- **WHEN** the sessions are returned from either source
- **THEN** the session is listed and its rows count in `requests`, `spend` and `turns`

#### Scenario: An application chain counts its model calls

- **GIVEN** a chat turn to application `my-app` (root row, no `deployment_price`) that called `gpt-4o` twice
  (`deployment_price` 0.10 and 0.05), every row with the same conversation id
- **WHEN** the sessions are returned
- **THEN** that turn adds `1` to the session's `turns`, `2` to its `requests` and `0.15` to its `spend`, while the
  history counts it as one root request

#### Scenario: Failed and refused model calls are counted

- **GIVEN** a session with a failed `gpt-4o` call (`success = false`, no price) and, in user scope, a call its budget
  refused (`budget_outcome` `exhausted`), and a caller's schema that lists `event_kind`, `success`, `deployment` and
  `budget_outcome`
- **WHEN** the user-scope sessions are returned from either source
- **THEN** both add `1` to `requests` and their traces count in `turns`, and neither adds spend

#### Scenario: Rows without a price are not counted

- **GIVEN** a session whose rows without a price and without a budget outcome include an application's own row, a failed call to an application, an MCP call, a route
  call and a `count_tokens` call, none with a `deployment_price` or a budget outcome
- **WHEN** the sessions are returned
- **THEN** none of them adds to `turns` or `requests`, and a session with only such rows is not listed

#### Scenario: Embedding calls count in spend

- **GIVEN** a chat session in which an application made a priced embedding call (`event_kind` `embedding`,
  `deployment_price` 0.002)
- **WHEN** the sessions are returned
- **THEN** that call adds `1` to `requests` and `0.002` to `spend`

#### Scenario: Budget scope

- **WHEN** a caller requests `period=week&costObject=engineering&policy=policies/company/pro` on the log path
- **THEN** the session page, totals and daily queries filter on the window, the own-rows predicate, the three budget
  predicates and, except the totals, the non-empty session id, with no price conjunct and no root-span predicate, so a
  failed call the budget paid for counts

#### Scenario: A row the enrichment has not reached

- **GIVEN** a priced row ingested seconds ago, for which `usage_client_identity` has no row yet
- **WHEN** the sessions are returned from the log
- **THEN** the row counts in `withoutSession` and in no session until the enrichment runs

#### Scenario: Budget instance scope

- **GIVEN** assignment `engineering/alice` paid for a priced call of session `a` under policy `policies/company/pro` and,
  after the assignment was pointed at `policies/company/max`, for a priced call of session `b`, and assignment
  `engineering/bob` paid for a priced call of session `c`
- **WHEN** the caller requests `period=month&budget=engineering/alice` from either source
- **THEN** the counted sessions are `a` and `b`

#### Scenario: A budget without an assignment

- **GIVEN** the self-applying policy `policies/company/pro` paid for a call of session `a`, and an assignment of that
  policy paid for a call of session `b`
- **WHEN** the caller requests `period=month&budget=policies/company/pro` from either source
- **THEN** the counted session is `a`

### Requirement: What a session is

A session SHALL be the counted rows of the window that share one session id. Its `id` SHALL be that value, its
`source` the largest session source, and its `client` the largest client type over those rows:
`usage_client_identity.client_type` on the log, `root_client_type` on the rollup. An empty client type SHALL read
`unknown`. No personal-data column SHALL be read. The only sensitive columns a sessions query reads SHALL be the budget
columns of the request, in budget scope.

#### Scenario: A chat conversation and a harness session are told apart

- **GIVEN** one session with session source `chat_id` and one with `x-claude-code-session-id`
- **WHEN** the sessions are returned
- **THEN** their `source` values are `chat_id` and `x-claude-code-session-id`, and their `client` values are ADAS's
  labels (for example `chat` and `claudecode`)

#### Scenario: Hops labelled two ways

- **GIVEN** one session id whose rows on the log are labelled `chat` and `claudecode`
- **WHEN** the sessions are returned from the log
- **THEN** the session is listed once with `client` `claudecode`

#### Scenario: No personal data is read

- **WHEN** any sessions query is sent
- **THEN** it names no email, display name, preferred username, user reference or payload column

#### Scenario: Only the budget policy is sensitive

- **WHEN** any sessions query is sent
- **THEN** every column it names that ADAS marks sensitive is a budget column of the request (`budget_policy`, and
  `budget_cost_object` or `budget_assignment` where ADAS marks them sensitive, as on `user_sessions_daily`), and only in
  budget scope

### Requirement: Session figures

Each session SHALL carry `firstRequestAt` and `lastRequestAt`, `turns` (distinct trace ids of its counted rows),
`requests` (its counted model calls) and `spend` (the sum of their prices). On the log the instants SHALL be the earliest
and latest `request_time` of its counted rows; on the rollup, of every non-MCP call of its counted rows (Sessions rollup
figures). Instants SHALL be truncated to milliseconds. The route SHALL NOT compute a duration.

#### Scenario: Figures of one session

- **GIVEN** a session whose counted rows in the window are 3 rows of trace `t1` and 2 rows of trace `t2`, priced
  0.10 each, with request times from `2026-12-02 08:00:00.123` to `2026-12-02 08:30:00.456`
- **WHEN** the sessions are returned
- **THEN** the session reads `turns: 2`, `requests: 5`, `spend: 0.5`,
  `firstRequestAt: "2026-12-02T08:00:00.123Z"` and `lastRequestAt: "2026-12-02T08:30:00.456Z"`

#### Scenario: A malformed session cell is an unexpected response

- **GIVEN** a session row whose id is empty, whose source is not a string, whose request-time cell is not a
  timestamp of the window, or whose count or spend cell is malformed
- **WHEN** the sessions are built
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, logged at `error` without the cell value

### Requirement: Session prompt tokens

When the caller's schema lists the token columns (`prompt_tokens`, `cached_prompt_tokens` and `event_kind` on the log;
`prompt_tokens` and `cached_prompt_tokens` on the rollup), each session SHALL carry `promptTokens` and
`cachedPromptTokens`: the sums over its priced calls other than `event_kind = 'embedding'`, a NULL counter as zero.
Otherwise both SHALL be absent on every session, and the one `warn` line of the omitted optional fields SHALL name each
missing column once.

#### Scenario: Cache hit rate of a harness session

- **GIVEN** a Claude Code session whose counted Messages rows report `prompt_tokens` 1000 and
  `cached_prompt_tokens` 900 in all, and one embedding row with `prompt_tokens` 5000
- **WHEN** the sessions are returned
- **THEN** the session reads `promptTokens: 1000` and `cachedPromptTokens: 900`

#### Scenario: An application's own report is not added

- **GIVEN** an application row without a price that reports `prompt_tokens` 1200, and its priced model row with
  `prompt_tokens` 1200
- **WHEN** the sessions are returned
- **THEN** the session's `promptTokens` adds `1200` once

#### Scenario: A failed call's tokens are not added

- **GIVEN** a counted failed call without a price that reports `prompt_tokens` 300
- **WHEN** the sessions are returned from either source
- **THEN** the session's `promptTokens` does not include them

#### Scenario: Token columns hidden by an allowlist

- **GIVEN** the caller's `*` grant on `dial_usage_log` has a `columns` allowlist without `cached_prompt_tokens`, and the
  request reads the log
- **WHEN** the caller requests `period=week`
- **THEN** no query names a token column, no session has `promptTokens` or `cachedPromptTokens`, every other field
  is unchanged, and one `warn` line names `cached_prompt_tokens` and the period

### Requirement: Session MCP calls

When the schema lists the MCP columns (`event_kind` and `mcp_method` on the log, `mcp_tool_calls` on the rollup), each
listed session SHALL carry `mcpCalls`: the caller's own `tools/call` MCP calls of the window with that session id,
whatever their budget or price. A failed or malformed MCP query SHALL omit `mcpCalls`, with one `warn`, and change
nothing else.

#### Scenario: Tool calls of a listed session

- **GIVEN** a listed session with 14 MCP tool calls in the window and another listed session with none
- **WHEN** the sessions are returned from either source
- **THEN** they read `mcpCalls: 14` and `mcpCalls: 0`

#### Scenario: Protocol requests are not tool calls

- **GIVEN** a listed session whose MCP rows are one `initialize`, one `notifications/initialized`, one `tools/list`
  and two `tools/call` requests
- **WHEN** the sessions are returned
- **THEN** the session reads `mcpCalls: 2`

#### Scenario: Tool calls in budget scope are not narrowed

- **GIVEN** a budget request, and a listed session with 3 MCP calls, which carry no budget
- **WHEN** the sessions are returned from either source
- **THEN** the session reads `mcpCalls: 3`, and the MCP query has no budget predicate

#### Scenario: The MCP query fails

- **GIVEN** the page, totals and daily queries succeed and ADAS answers the MCP query with `503` (or `400`)
- **WHEN** the sessions are returned
- **THEN** `available` is `true`, no session has `mcpCalls`, every other field is unchanged, and one `warn` line is
  logged, not as `forbidden`

#### Scenario: No listed session

- **GIVEN** the session page is empty
- **WHEN** the sessions are returned
- **THEN** no MCP query is sent

#### Scenario: event_kind hidden

- **GIVEN** sessions read from the log, with or without a budget, and a caller's schema that does not list
  `event_kind`
- **WHEN** the sessions are returned
- **THEN** no MCP query is sent, no session has `mcpCalls` or the token fields, and one `warn` line names
  `event_kind` once; without a budget the sessions are also counted by the reduced rule (Sessions without the
  model-call columns), and that same line says so

#### Scenario: mcp_method hidden

- **GIVEN** the request reads the log, and the caller's schema lists the token columns and `event_kind` but not
  `mcp_method`
- **WHEN** the sessions are returned
- **THEN** no MCP query is sent, no session has `mcpCalls`, every session keeps `promptTokens`, and one `warn` line
  names `mcp_method`

### Requirement: Session page and truncation

`sessions` SHALL hold at most `limit` sessions (100 by default) of the whole window in the requested sort (Usage sessions
sort), from the first session in that order, or from the first session after the cursor. Without `sort` the order SHALL
be `lastRequestAt` descending, then `id` ascending. `truncated` SHALL be `true` exactly when the window has more
sessions after the page. The route SHALL take no search, title filter or offset input.

#### Scenario: More sessions than the page

- **GIVEN** 140 sessions in the window
- **WHEN** the sessions are returned without paging parameters
- **THEN** `sessions` has the 100 with the latest `lastRequestAt`, `truncated` is `true`, `nextCursor` is present, and
  `totals.sessions` is `140`

#### Scenario: Exactly a page

- **GIVEN** 100 sessions in the window
- **WHEN** the sessions are returned
- **THEN** `sessions` has 100 entries, `truncated` is `false` and there is no `nextCursor`

#### Scenario: Equal last request times

- **GIVEN** two sessions whose `lastRequestAt` is the same instant, with ids `b` and `a`
- **WHEN** the sessions are returned
- **THEN** `a` is listed before `b`

#### Scenario: The rest of the window on the next page

- **GIVEN** 140 sessions in the window
- **WHEN** the client requests the first page and then the page of its `nextCursor`
- **THEN** the second page lists the 40 sessions with the earliest `lastRequestAt`, latest first, `truncated` is
  `false`, and no session is on both pages

#### Scenario: A smaller page

- **GIVEN** 140 sessions in the window
- **WHEN** the client requests `limit=60`
- **THEN** `sessions` has the 60 with the latest `lastRequestAt` and `truncated` is `true`

### Requirement: Usage sessions paging parameters

The sessions route SHALL take three optional parameters: `cursor`, a `nextCursor` of this route; `limit`, an integer
from 1 to 200, default 100; and `sort`, one of `latest_desc` (default), `latest_asc`, `spend_desc`, `spend_asc`,
`requests_desc` and `requests_asc`. A malformed, empty or repeated value SHALL be a `400` with a reason, in the global
validation error shape, before any call to ADAS.

#### Scenario: A limit out of range

- **WHEN** an authenticated client sends `period=week` with `limit=0`, `limit=201`, `limit=1.5`, `limit=abc`, an empty
  `limit`, or `limit=10&limit=20`
- **THEN** each response status is `400`, its `message` names `limit`, and no call to ADAS is made

#### Scenario: An unknown sort

- **WHEN** an authenticated client sends `period=week&sort=duration_desc` (or `sort=title_asc`, or `sort=` empty)
- **THEN** the response status is `400`, its `message` names `sort` and its allowed values, and no call to ADAS is made

#### Scenario: A malformed cursor

- **WHEN** an authenticated client sends `period=week` with a `cursor` that is not base64url, does not decode to a
  cursor of this route, has another version, or is longer than 8192 characters
- **THEN** the response status is `400` with the message `cursor must be a value of nextCursor from this route`, and no
  call to ADAS is made

#### Scenario: Validation comes before the configuration check

- **GIVEN** `ANALYTICS_URL` is unset
- **WHEN** an authenticated client sends `period=week&limit=500`
- **THEN** the response status is `400`, not `200` with `not_configured`

### Requirement: Usage sessions sort

`sort` SHALL order the sessions of the whole window, before the page is cut: by `lastRequestAt` (`latest_*`), by
`spend` (`spend_*`) or by `requests` (`requests_*`), descending (`*_desc`) or ascending (`*_asc`). Sessions with equal
keys SHALL be ordered by `id` ascending in every sort. A session without a priced call SHALL rank with spend `0`.

#### Scenario: Most expensive first

- **GIVEN** 150 sessions in the month, the most expensive of which has the oldest `lastRequestAt`
- **WHEN** the client requests `period=month&sort=spend_desc`
- **THEN** that session is listed first, and the page holds the 100 sessions with the highest `spend`

#### Scenario: Oldest first

- **GIVEN** a month of 130 sessions
- **WHEN** the client requests `period=month&sort=latest_asc`
- **THEN** the page starts with the session whose `lastRequestAt` is the earliest of the month

#### Scenario: Ties by id

- **GIVEN** sessions `c`, `a` and `b`, each with `requests` 7
- **WHEN** the client requests `sort=requests_desc` or `sort=requests_asc`
- **THEN** in both orders they are listed `a`, `b`, `c` among themselves

#### Scenario: A session of failed calls only

- **GIVEN** a session whose counted rows are all failed, unpriced model calls
- **WHEN** the client walks the window with `sort=spend_asc`
- **THEN** the session is listed with `spend` `0`, among the first sessions

### Requirement: Usage sessions cursor

`nextCursor` SHALL be an opaque base64url string that names the last listed session, the first page's source,
optional fields, window end and, when it was reduced, its model-call rule on the log, and the scope it belongs to: the
span, the window start, the budget as named, and the sort. A cursor sent with another span, window start, budget or
sort, or one whose key does not fit the sort, SHALL be a `400`.

#### Scenario: Another sort

- **GIVEN** a `nextCursor` from a `sort=spend_desc` page
- **WHEN** the client sends it with `sort=latest_desc`, or without `sort`
- **THEN** the response status is `400` with the message `cursor belongs to another window, budget or sort`, and no
  call to ADAS is made

#### Scenario: Another window

- **GIVEN** a `nextCursor` from a `period=month` page
- **WHEN** the client sends it with `period=week`, with a `date`, or with `period=month` after the month has rolled over
- **THEN** each response status is `400` with the message `cursor belongs to another window, budget or sort`

#### Scenario: Another budget

- **GIVEN** a `nextCursor` from a page of `budget=engineering/alice`
- **WHEN** the client sends it without a budget, with `budget=engineering/bob`, or with `costObject` and `policy`
- **THEN** each response status is `400` with the message `cursor belongs to another window, budget or sort`

#### Scenario: Another limit is allowed

- **GIVEN** a `nextCursor` from a page of `limit=100`
- **WHEN** the client sends it with `limit=50` and the same window, budget and sort
- **THEN** the response status is `200`, and the page continues after the last session of the first page

#### Scenario: A past date's cursor stays valid

- **GIVEN** a `nextCursor` from a page of `date=2026-12-03`
- **WHEN** the client sends it with `date=2026-12-03` on a later day, while that date is still accepted
- **THEN** the response status is `200`

#### Scenario: A session id too long for a cursor

- **GIVEN** a truncated page whose last listed session id would make the cursor longer than 8192 characters (about
  6000 bytes of UTF-8, fewer where JSON escapes a character)
- **WHEN** the page is returned
- **THEN** it has `truncated: true` and no `nextCursor`, rather than a cursor the route would refuse, and one `warn` line
  says that `nextCursor` was omitted without naming the id

#### Scenario: The cursor is never logged

- **WHEN** any request with `cursor` completes
- **THEN** no log line contains the cursor or the session id it names

#### Scenario: A full first page's cursor is unchanged

- **GIVEN** a log first page whose schema lists every model-call column, and a rollup first page
- **WHEN** their `nextCursor` values are decoded
- **THEN** each holds exactly the keys a cursor held before the model-call rule could be reduced, and the route
  accepts a cursor of that shape

#### Scenario: A reduced rule on a rollup cursor is refused

- **GIVEN** a cursor whose source is the rollup and which names a model-call rule
- **WHEN** the client sends it
- **THEN** the response status is `400` with the message `cursor must be a value of nextCursor from this route`, and
  no call to ADAS is made

### Requirement: Walking the window

Following `nextCursor` from a first page until a page has none SHALL list every session of an unchanging window exactly
once, in the requested order, on either source and for any `limit`. While calls are still arriving, a walk in a
descending sort SHALL NOT list a session twice.

#### Scenario: 250 sessions in every sort

- **GIVEN** 250 sessions in the month, some with equal keys on a page boundary, and no call arriving during the walk
- **WHEN** the client walks the month with `limit=100` for each of the six sorts, on each source
- **THEN** each walk has three pages of 100, 100 and 50 sessions, lists each of the 250 ids exactly once, and lists
  them in the sort's order with ties by `id`

#### Scenario: Changing the page size during a walk

- **GIVEN** 250 sessions in the month
- **WHEN** the client walks it with `limit=37` and then continues with `limit=200`
- **THEN** every id is listed exactly once, in order

#### Scenario: A session becomes active during a descending walk

- **GIVEN** a walk with `sort=latest_desc` on the rollup, and a session on its third page that receives a new call
  after the first page was read
- **WHEN** the client reads the remaining pages
- **THEN** no session is listed twice, that session is not listed on the remaining pages, and it is listed first on
  the next first page

#### Scenario: A call after the first page's end on the rollup

- **GIVEN** a walk with `sort=latest_asc`, `spend_asc` or `requests_desc` on the rollup, and a session not yet listed
  that receives a call after the first page's `period.to`
- **WHEN** the client reads the remaining pages
- **THEN** every page is available, no session is listed twice, and that session is listed later than it stood in an
  ascending sort, with figures that include the new call, or not at all in a descending sort

#### Scenario: New calls on the log do not move keys

- **GIVEN** a walk on the log, and new calls for listed and unlisted sessions after the first page was read
- **WHEN** the client reads the remaining pages
- **THEN** every page counts only rows before the first page's `period.to`, and every id is listed exactly once

### Requirement: Session page documents for a sort and a cursor

The page document SHALL vary only by `sort`, `limit` and the cursor: its `sort` keys, a spend rank for `spend_*`, the
page limit `limit` + 1 at offset `0`, and on a later page a `having` that keeps the sessions after the cursor's key and
id. Without `sort`, `limit` and `cursor` it SHALL be today's document byte for byte, on both sources.

#### Scenario: The default page is unchanged

- **WHEN** the page document is built with no `sort`, `limit` or `cursor`
- **THEN** it equals the documents of "Usage sessions fixed queries" and "Fixed sessions rollup documents" byte for byte

#### Scenario: The sort keys

- **WHEN** the page document is built for each sort
- **THEN** its `sort` is the key and then `usage_session_id` ascending, where the key is `usage_latest_request_rank`
  for `latest_*`, `usage_spend_rank` for `spend_*` and `usage_requests` for `requests_*`, in the sort's direction

#### Scenario: The spend rank on the log

- **WHEN** the log page document is built for `spend_desc` or `spend_asc`
- **THEN** it selects one more column:

```json
{ "expr": { "type": "fn", "name": "sum", "args": [{ "type": "fn", "name": "if", "args": [{ "type": "fn", "name": "not_empty", "args": [{ "type": "fn", "name": "to_string", "args": [{ "type": "field", "name": "deployment_price" }] }] }, { "type": "field", "name": "deployment_price" }, { "type": "value", "value_type": "integer", "value": "0" }] }] }, "as": "usage_spend_rank" }
```

#### Scenario: The spend rank on the rollup

- **WHEN** the rollup page document is built for `spend_desc` or `spend_asc`
- **THEN** it selects the column of the log's spend rank with `spend` in place of `deployment_price`, as the rollup's
  `spend` is NULL for a row without a priced call

#### Scenario: A later page in the default sort

- **GIVEN** a cursor whose last session has `usage_latest_request` `2026-12-03 09:40:02.731` and id
  `7c1e9a20-4b3d-4f6e-8a1c-2d5e7f9a0b1c`, and `limit=100`
- **WHEN** the next page document is built for `latest_desc`, on either source
- **THEN** it is the first page's document with `"page": { "type": "offset", "offset": 0, "limit": 101 }` and this
  `having`:

```json
{
  "op": "or",
  "args": [
    { "op": "lt", "args": [{ "type": "field", "name": "usage_latest_request" }, { "type": "value", "value_type": "string", "value": "2026-12-03 09:40:02.731" }] },
    {
      "op": "and",
      "args": [
        { "op": "eq", "args": [{ "type": "field", "name": "usage_latest_request" }, { "type": "value", "value_type": "string", "value": "2026-12-03 09:40:02.731" }] },
        { "op": "gt", "args": [{ "type": "field", "name": "usage_session_id" }, { "type": "value", "value_type": "string", "value": "7c1e9a20-4b3d-4f6e-8a1c-2d5e7f9a0b1c" }] }
      ]
    }
  ]
}
```

#### Scenario: A later page in an ascending sort

- **WHEN** the next page document is built for `spend_asc` with a cursor key `0.0841`, or for `requests_asc` with `6`
- **THEN** its `having` compares `usage_spend_rank` with the `decimal` literal `0.0841` (or `usage_requests` with the
  `long` literal `6`) by `gt`, or by `eq` together with `usage_session_id` `gt` the cursor's id

#### Scenario: The paging goldens

- **WHEN** the page documents of each sort, as a first page and as a later page, are built on both sources, in user scope
  and for both ways of naming a budget
- **THEN** each equals its entry in a golden file of its own, and the existing sessions goldens do not change

### Requirement: Later session pages

A request with `cursor` SHALL send the page query for the cursor's source, then, when the cursor says the first page
read the MCP count and the page lists sessions, the MCP count for them: at most two ADAS calls, with no schema, totals,
daily or day-bounds read. Its body SHALL leave out `totals`, `withoutSession` and `daily`.

#### Scenario: A later page on the rollup

- **GIVEN** a cursor from a rollup first page that read the MCP sum
- **WHEN** the client requests the next page
- **THEN** ADAS receives the rollup page query, then the MCP sum for the listed ids, and no other request

#### Scenario: A later page on the log without MCP columns

- **GIVEN** a cursor from a log first page whose schema did not list `mcp_method`
- **WHEN** the client requests the next page
- **THEN** ADAS receives exactly one request, the log page query, and the sessions have no `mcpCalls`

#### Scenario: Optional fields follow the first page

- **GIVEN** a first page whose schema listed the token columns
- **WHEN** the client requests the next page
- **THEN** its page document has the token sums and every session has `promptTokens` and `cachedPromptTokens`

#### Scenario: The model-call rule follows the first page

- **GIVEN** a log first page without a budget whose schema did not list `success`
- **WHEN** the client requests the next page
- **THEN** its page document filters on the reduced rule of the first page and names none of `event_kind`, `success`
  and `deployment`, and no `warn` line about the rule is logged again

#### Scenario: A failed MCP count on a later page

- **GIVEN** a later page whose MCP count is answered with `503`
- **WHEN** the page is returned
- **THEN** it is available, its sessions have no `mcpCalls`, and one `warn` line says the MCP calls were omitted

#### Scenario: Pages of an empty rest

- **GIVEN** a cursor after which the window no longer holds a session in the requested order, because the sessions
  after it have since moved in front of it
- **WHEN** the client requests the next page
- **THEN** `sessions` is `[]`, `truncated` is `false`, there is no `nextCursor`, and no MCP count is sent

### Requirement: Usage sessions window totals

`totals` SHALL hold, over every session of the window and not only the page, `sessions` (distinct session ids),
`turns` (distinct `trace_id`), `requests` and `spend`. `withoutSession` SHALL hold the `requests` and `spend` of the
window's counted rows that have no session id, in the same scope, so a client can say what the list leaves out.

#### Scenario: Totals beyond the page

- **GIVEN** 140 sessions in the window
- **WHEN** the sessions are returned
- **THEN** `totals` sums all 140 sessions, and the page's figures sum to less

#### Scenario: Calls without a session id

- **GIVEN** in the window 4 priced calls from a client that sends no conversation or session id (0.03 in all), and
  2 priced model calls an application made inside a Claude Code session, whose rows carry no harness header
  (0.022)
- **WHEN** the sessions are returned
- **THEN** `withoutSession` is `{ "requests": 6, "spend": 0.052 }`, and none of those calls adds to `totals`

#### Scenario: No call without a session id

- **GIVEN** every counted row of the window has a session id
- **WHEN** the sessions are returned
- **THEN** `withoutSession` is `{ "requests": 0, "spend": 0 }`

### Requirement: Usage sessions daily series

`daily` SHALL have exactly one entry per UTC date of the window, ascending, each `{ date, sessions, durationMs }` with
`date` as `YYYY-MM-DD`, `sessions` the number of distinct session ids with a counted row on that date, and
`durationMs` as "Time in sessions per day" defines it. A date without one SHALL read `sessions: 0` and
`durationMs: 0`. A session active on two dates SHALL count on both.

#### Scenario: Days without sessions are zero-filled

- **GIVEN** a `week` window from Monday to Wednesday with sessions only on Monday and Wednesday
- **WHEN** the sessions are returned
- **THEN** `daily` has three entries in date order and Tuesday reads
  `{ "date": <Tuesday>, "sessions": 0, "durationMs": 0 }`

#### Scenario: A session across midnight

- **GIVEN** one session with counted rows at `2026-12-01T23:50:00.000Z` and `2026-12-02T00:10:00.000Z`
- **WHEN** the sessions are returned
- **THEN** both dates read `sessions: 1` and `durationMs: 0`, and `totals.sessions` is `1`

#### Scenario: A malformed day cell

- **GIVEN** a daily row whose day is outside the window or whose count is not a count
- **WHEN** the sessions are built
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`

#### Scenario: A malformed day-bounds row

- **GIVEN** a day-bounds row whose day is outside the window, whose session id is empty, whose first or last instant
  is not on that day or not a timestamp, whose first instant is after its last, or whose (day, session) pair is
  listed twice
- **WHEN** the sessions are built
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`

### Requirement: Time in sessions per day

Each sessions `daily` entry SHALL carry `durationMs`: for each session counted on that UTC date, the milliseconds
from its first to its last counted request on that date, added up over those sessions. It SHALL count the same rows
as `sessions`, every session of the window rather than only the listed ones, and pauses inside a session count as
time in it.

#### Scenario: Spans add up over sessions

- **GIVEN** on one date session `a` with counted rows at `09:00:00.000Z` and `09:30:00.000Z`, and session `b` with
  rows at `10:00:00.000Z`, `10:05:00.000Z` and `10:20:00.500Z`
- **WHEN** the sessions are returned
- **THEN** that date reads `sessions: 2` and `durationMs: 3000500`

#### Scenario: A session with one request on a date

- **GIVEN** a session with exactly one counted row on a date and no other session that date
- **WHEN** the sessions are returned
- **THEN** that date reads `sessions: 1` and `durationMs: 0`

#### Scenario: A session across midnight

- **GIVEN** one session with counted rows at `2026-12-01T23:50:00.000Z`, `2026-12-01T23:58:00.000Z`,
  `2026-12-02T00:10:00.000Z` and `2026-12-02T00:40:00.000Z`
- **WHEN** the sessions are returned
- **THEN** `2026-12-01` reads `durationMs: 480000` and `2026-12-02` reads `durationMs: 1800000`, and the gap
  across midnight counts on neither date

#### Scenario: Sessions beyond the listed page count

- **GIVEN** 150 sessions in the window, so `truncated` is `true` and 100 are listed
- **WHEN** the sessions are returned
- **THEN** each date's `durationMs` includes the spans of the 50 unlisted sessions active on that date

#### Scenario: Rows the sessions do not count

- **GIVEN** a session whose last row on a date is not a model call (an application's own row or an MCP call), or in
  budget scope was not paid by the budget
- **WHEN** the sessions are returned from the log
- **THEN** that date's span of the session ends at its last counted row

### Requirement: Time in sessions is read in ranges of whole days

On the log, and on the rollup after a full whole-window read (Sessions rollup day reads), the BFF SHALL read each date's
first and last request per session after the daily series, in consecutive ranges of whole UTC dates packed from it, each
with fewer than 1000 (date, session) pairs and read whole as one page of at most 1000 rows, never by offset; none
without sessions, at most 5. It SHALL answer `unavailable`, never a partial `durationMs`, when the pairs do not fit or a
range comes back full.

#### Scenario: One range for an ordinary month

- **GIVEN** a `month` window with 600 (date, session) pairs, read from the log
- **WHEN** the sessions are built
- **THEN** one range from the first date with a session to the end of the window is read, sent together with the MCP
  count after the session page, totals and daily queries have answered

#### Scenario: More ranges for a busy month

- **GIVEN** a `month` window whose dates hold 700, 700 and 1 (date, session) pairs
- **WHEN** the sessions are built
- **THEN** two ranges are read together with the MCP count, the first date alone and the last two dates together,
  each by its own window bounds and asking for at most 1000 rows at offset `0`

#### Scenario: Rows ingested between the reads never move a pair

- **GIVEN** two ranges are read, and a new (date, session) pair is ingested between the two reads
- **WHEN** the sessions are built
- **THEN** every pair counted is read by exactly one range, because the ranges hold disjoint dates and no read depends
  on another's offset

#### Scenario: A date that fills a page

- **GIVEN** a date whose daily series counts 1000 or more sessions
- **WHEN** the sessions are built
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, one `error` line gives the pair count and the
  limit, and no range is read

#### Scenario: Too many ranges

- **GIVEN** a window whose dates need more than 5 ranges
- **WHEN** the sessions are built
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, one `error` line gives the pair count and the
  limit, and no range is read

#### Scenario: No range without sessions

- **GIVEN** a window whose daily series counts no session
- **WHEN** the sessions are built
- **THEN** no range is read, and every `daily` entry reads `durationMs: 0`

#### Scenario: Rows ingested between the reads fill a range

- **GIVEN** a range planned with 999 pairs comes back with 1000 rows
- **WHEN** the sessions are built
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`

### Requirement: Usage sessions need the session columns

On the log path, before any usage query a first page (a request without `cursor`) SHALL read the caller's schema of
`dial_usage_log`; a later page SHALL read no schema and keep the first page's fields (Later session pages). Unless it lists
`usage_client_identity.client_session_id`, `usage_client_identity.client_session_source`,
`usage_client_identity.client_type`, `trace_id` and `deployment_price`, the route SHALL answer `sessions_unsupported`,
run no query, and log one `warn` naming the missing columns. `event_kind`, `success`, `deployment` and
`budget_outcome` are not among them in either scope (Sessions without the model-call columns).

#### Scenario: No recommended catalog

- **GIVEN** ADAS without the recommended catalog's `usage_client_identity` enrichment, or a caller whose view does not
  list it, and no `user_sessions_daily` for the caller
- **WHEN** the client requests `period=week`
- **THEN** the body is `{ "available": false, "reason": "sessions_unsupported" }` and no query is executed

#### Scenario: trace_id hidden by an allowlist

- **GIVEN** the request reads the log, and the caller's schema lists the enrichment fields but not `trace_id`
- **WHEN** the client requests `period=week`
- **THEN** the body is `{ "available": false, "reason": "sessions_unsupported" }`, and the `warn` line names
  `trace_id`

#### Scenario: deployment_price hidden by an allowlist

- **GIVEN** the request reads the log, and the caller's schema lists the session fields but not `deployment_price`
- **WHEN** the client requests `period=week`
- **THEN** the body is `{ "available": false, "reason": "sessions_unsupported" }`, no query is sent, and the `warn`
  line names `deployment_price`, not query caller values or `user_hash`

#### Scenario: success hidden by an allowlist

- **GIVEN** the request reads the log, and the caller's schema lists every other session column but not `success`
- **WHEN** the client requests `period=week`
- **THEN** the body is available, the sessions are counted by the reduced rule, and no `sessions_unsupported` is
  answered

#### Scenario: event_kind hidden

- **GIVEN** the request reads the log, and the caller's schema does not list `event_kind`
- **WHEN** the client requests `period=week`
- **THEN** the body is available, counted by the reduced rule, without the token fields and `mcpCalls`, and the one
  `warn` line names `event_kind` once

#### Scenario: A missing session column wins over a missing model-call column

- **GIVEN** the request reads the log, and the caller's schema lists neither `trace_id` nor `success`
- **WHEN** the client requests `period=week`
- **THEN** the body is `{ "available": false, "reason": "sessions_unsupported" }`, no query is sent, and the `warn`
  line names `trace_id` and not `success`

#### Scenario: Budget without budget columns

- **GIVEN** the request reads the log, and the caller's schema lists the session columns but not `budget_cost_object`,
  `budget_policy` and `budget_outcome`
- **WHEN** the client requests a budget's sessions
- **THEN** the body is `{ "available": false, "reason": "budget_unsupported" }` and no query is executed

#### Scenario: Missing session columns are reported first

- **GIVEN** the request reads the log, and the caller's schema lists neither the session columns nor the budget columns
- **WHEN** the client requests a budget's sessions
- **THEN** the body is `{ "available": false, "reason": "sessions_unsupported" }`

#### Scenario: A failed schema read

- **WHEN** ADAS answers the schema read of `dial_usage_log` with `403` or `404` (or with `502`)
- **THEN** the body is `{ "available": false, "reason": "forbidden" }`, logged at `warn` with the grant hint (or
  `{ "available": false, "reason": "unavailable" }`, logged at `error`), and no query is executed

#### Scenario: A later page on the log reads no schema

- **GIVEN** a cursor from a log first page
- **WHEN** the client requests the next page
- **THEN** ADAS receives no schema read of `dial_usage_log` or `user_sessions_daily`, only the page query and, when the
  first page read it, the MCP count

### Requirement: Sessions without the model-call columns

On the log, a user-scope sessions read SHALL NOT need `event_kind`, `success`, `deployment` or `budget_outcome`. When
the caller's schema lacks any of them, the route SHALL count a row with a `deployment_price`, or with a non-empty
`budget_outcome` when the schema lists it, and leave out the failed-call branch. A first page SHALL then log one
`warn`. Budget reads and the rollup SHALL NOT change.

#### Scenario: success hidden

- **GIVEN** a user-scope request on the log, a caller's schema that lists every session column and `event_kind`,
  `deployment` and `budget_outcome` but not `success`, and one session with a priced call, a call its budget refused
  (`budget_outcome` `exhausted`, no price) and a failed call (`success = false`, no price, no budget outcome)
- **WHEN** the client requests `period=week`
- **THEN** the body is available, the session's `requests` counts the priced and the refused call and not the failed
  one, the body has no field it would not have with the full schema, and one `warn` line says that failed calls
  without a price are not counted and names `success`

#### Scenario: budget_outcome hidden

- **GIVEN** the calls of "success hidden", and a caller's schema that lists every session column but not
  `budget_outcome`
- **WHEN** the client requests `period=week`
- **THEN** the session's `requests` counts the priced call only, and the `warn` line names `budget_outcome`

#### Scenario: Each model-call column alone

- **GIVEN** a caller's schema that lists every session column and every model-call column but one, for each of
  `event_kind`, `success` and `deployment`
- **WHEN** the client requests `period=week`
- **THEN** each body is available, the failed call without a price is not counted, and each `warn` line names the one
  missing column

#### Scenario: Every model-call column listed

- **GIVEN** a caller's schema that lists every session column and every model-call column
- **WHEN** the client requests `period=week`
- **THEN** the documents, the body and the log lines are those of the full rule, with no `warn` about the rule

#### Scenario: One warn line for every optional column

- **GIVEN** a user-scope request on the log whose schema lists neither `event_kind` nor `mcp_method`
- **WHEN** the client requests `period=week`
- **THEN** exactly one `warn` line is logged for the optional columns: it says that failed calls without a price are
  not counted and that `promptTokens`, `cachedPromptTokens` and `mcpCalls` are omitted, and it names `event_kind` once
  and `mcp_method`

#### Scenario: A budget read is unaffected

- **GIVEN** a budget request on the log whose schema lists the session and budget columns but not `success`
- **WHEN** the client requests the budget's sessions
- **THEN** its documents are those of a schema that lists `success`, and no `warn` line about the model-call rule is
  logged

#### Scenario: The rollup path is unaffected

- **GIVEN** a request that reads `user_sessions_daily`
- **WHEN** the sessions are returned
- **THEN** no schema of `dial_usage_log` is read, and the rollup documents name none of `event_kind`, `success`,
  `deployment` and `budget_outcome` beyond the budget columns of a budget request

### Requirement: Reduced model-call documents

A reduced user-scope page, totals, daily or day-bounds document on the log SHALL be the full one with its model-call
`or` replaced: by an `or` of the priced-row condition and `budget_outcome` `ne` `''` when the schema lists
`budget_outcome`, otherwise by the priced-row condition alone. Nothing else in the document SHALL change, and the MCP
count SHALL NOT change.

#### Scenario: With budget_outcome

- **GIVEN** a user-scope request on the log whose schema lists `budget_outcome` but not `success`
- **WHEN** its session page document is sent
- **THEN** the conjunct after the own-rows predicate is:

```json
{
  "op": "or",
  "args": [
    { "op": "ne", "args": [{ "type": "field", "name": "deployment_price" }, { "type": "value", "value_type": "null", "value": null }] },
    { "op": "ne", "args": [{ "type": "field", "name": "budget_outcome" }, { "type": "value", "value_type": "string", "value": "" }] }
  ]
}
```

  and the document is otherwise the full one

#### Scenario: Without budget_outcome

- **GIVEN** a user-scope request on the log whose schema does not list `budget_outcome`
- **WHEN** its session page, totals, daily and day-bounds documents are sent
- **THEN** each has
  `{ "op": "ne", "args": [{ "type": "field", "name": "deployment_price" }, { "type": "value", "value_type": "null", "value": null }] }`
  as that conjunct, which is the user-scope condition the log documents had before failed calls were counted

#### Scenario: No hidden column is named

- **GIVEN** a reduced schema that lacks a set of the four model-call columns
- **WHEN** the documents of the first page and of a later page are inspected
- **THEN** none of them names a column of that set

### Requirement: Usage sessions unavailable states

The route SHALL use the reasons of "Unavailable states": `not_configured` when `ANALYTICS_URL` is unset, with no
outbound call; `forbidden` for `401`, `403` or `404` to a required query, or `400` to one (an ADAS that cannot run
the own-rows filter), never retried without it; `unavailable` for a timeout, a network error, a `5xx`, a window with
more (date, session) pairs than the day-bounds reads hold, or any other unexpected response. On a later page (a request
with `cursor`) a `400` to the page query SHALL be `unavailable`, not `forbidden` (Later session pages).

#### Scenario: Not configured

- **GIVEN** `ANALYTICS_URL` is unset
- **WHEN** an authenticated client requests `period=today`
- **THEN** the body is `{ "available": false, "reason": "not_configured" }` and no outbound request is made

#### Scenario: ADAS rejects the own-rows filter

- **GIVEN** ADAS answers `400` to the session page query
- **WHEN** an authenticated client requests `period=week`
- **THEN** the body is `{ "available": false, "reason": "forbidden" }`, one `warn` line names query caller values and
  a column policy hiding `user_hash`, and no query is sent without the own-rows predicate

#### Scenario: A required query fails

- **GIVEN** the session page and daily queries succeed and ADAS answers the totals query with `503`
- **WHEN** the sessions request completes
- **THEN** the body is `{ "available": false, "reason": "unavailable" }` and holds no `sessions`

#### Scenario: A day-bounds read fails

- **GIVEN** the session page, totals and daily queries succeed and ADAS answers a day-bounds read with `503`
- **WHEN** the sessions request completes
- **THEN** the body is `{ "available": false, "reason": "unavailable" }` and holds no `sessions` and no `daily`

#### Scenario: A day-bounds read is rejected after the own-rows filter ran

- **GIVEN** the session page, totals and daily queries succeed and ADAS answers a day-bounds read with `400`
- **WHEN** the sessions request completes
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, not `forbidden`, because ADAS has already
  run the own-rows filter for this caller

#### Scenario: A later page is rejected

- **GIVEN** a request with a valid `cursor`
- **WHEN** ADAS answers its page query with `400`
- **THEN** the body is `{ "available": false, "reason": "unavailable" }` and one `error` line names the ADAS status

### Requirement: Usage sessions fixed queries

On the log the route SHALL send only the documents below: the session page (with or without the two token sums, by the
schema, and varied only as "Session page documents for a sort and a cursor" states),
the window totals grouped by whether a row has a session id, the per-day distinct sessions, the per-day first and last
request of each session for ranges of whole days, and the MCP count of the listed sessions. Each carries the own-rows predicate
right after the window bounds.

#### Scenario: The session page document

- **GIVEN** the window `2026-11-30T00:00:00.000Z` to `2026-12-02T10:00:00.000Z`, no budget, the log path, and a schema
  without the token columns
- **WHEN** the session page query is sent to `POST /v1/queries/execute`
- **THEN** the body is:

```json
{
  "entity": "dial_usage_log",
  "mode": "aggregate",
  "filter": {
    "op": "and",
    "args": [
      { "op": "ge", "args": [{ "type": "field", "name": "request_time" }, { "type": "value", "value_type": "timestamp", "value": "1795996800000" }] },
      { "op": "lt", "args": [{ "type": "field", "name": "request_time" }, { "type": "value", "value_type": "timestamp", "value": "1796205600000" }] },
      { "op": "eq", "args": [{ "type": "field", "name": "user_hash" }, { "type": "param", "name": "caller.user_hash" }] },
      {
        "op": "or",
        "args": [
          { "op": "ne", "args": [{ "type": "field", "name": "deployment_price" }, { "type": "value", "value_type": "null", "value": null }] },
          { "op": "ne", "args": [{ "type": "field", "name": "budget_outcome" }, { "type": "value", "value_type": "string", "value": "" }] },
          {
            "op": "and",
            "args": [
              { "op": "in", "args": [{ "type": "field", "name": "event_kind" }, { "type": "array", "items": [{ "type": "value", "value_type": "string", "value": "llm_call" }, { "type": "value", "value_type": "string", "value": "embedding" }] }] },
              { "op": "eq", "args": [{ "type": "field", "name": "success" }, { "type": "value", "value_type": "boolean", "value": "false" }] },
              { "op": "eq", "args": [{ "type": "fn", "name": "starts_with", "args": [{ "type": "field", "name": "deployment" }, { "type": "value", "value_type": "string", "value": "applications/" }] }, { "type": "value", "value_type": "boolean", "value": "false" }] }
            ]
          }
        ]
      },
      { "op": "ne", "args": [{ "type": "field", "name": "usage_client_identity.client_session_id" }, { "type": "value", "value_type": "string", "value": "" }] }
    ]
  },
  "select": [
    { "expr": { "type": "field", "name": "usage_client_identity.client_session_id" }, "as": "usage_session_id" },
    { "expr": { "type": "fn", "name": "max", "args": [{ "type": "field", "name": "usage_client_identity.client_session_source" }] }, "as": "usage_session_source" },
    { "expr": { "type": "fn", "name": "max", "args": [{ "type": "field", "name": "usage_client_identity.client_type" }] }, "as": "usage_client" },
    { "expr": { "type": "fn", "name": "to_string", "args": [{ "type": "fn", "name": "min", "args": [{ "type": "field", "name": "request_time" }] }] }, "as": "usage_first_request" },
    { "expr": { "type": "fn", "name": "to_string", "args": [{ "type": "fn", "name": "max", "args": [{ "type": "field", "name": "request_time" }] }] }, "as": "usage_latest_request" },
    { "expr": { "type": "fn", "name": "max", "args": [{ "type": "field", "name": "request_time" }] }, "as": "usage_latest_request_rank" },
    { "expr": { "type": "fn", "name": "count", "distinct": true, "args": [{ "type": "field", "name": "trace_id" }] }, "as": "usage_turns" },
    { "expr": { "type": "fn", "name": "count", "args": [] }, "as": "usage_requests" },
    { "expr": { "type": "fn", "name": "to_string", "args": [{ "type": "fn", "name": "sum", "args": [{ "type": "field", "name": "deployment_price" }] }] }, "as": "usage_spend" }
  ],
  "group_by": ["usage_session_id"],
  "sort": [
    { "field": "usage_latest_request_rank", "dir": "desc" },
    { "field": "usage_session_id", "dir": "asc" }
  ],
  "page": { "type": "offset", "offset": 0, "limit": 101 }
}
```

#### Scenario: The page document with tokens

- **GIVEN** a schema that lists `prompt_tokens`, `cached_prompt_tokens` and `event_kind`
- **WHEN** the session page query is sent
- **THEN** it is the document above with two more columns,
  `sum(if(equals(event_kind, 'embedding'), 0, if(not_empty(to_string(deployment_price)), prompt_tokens, 0)))` as
  `usage_prompt_tokens` and the same over `cached_prompt_tokens` as `usage_cached_tokens`, and is otherwise identical

#### Scenario: The totals document

- **WHEN** the window totals query is sent
- **THEN** its filter is the page's without the session-id comparison, it selects `not_empty` of the session id as
  `usage_has_session`, the distinct count of session ids, the distinct count of `trace_id`, `count()` and the decimal
  text of `sum(deployment_price)`, groups by `usage_has_session` and asks for at most 2 rows

#### Scenario: The daily document

- **WHEN** the daily query is sent
- **THEN** its filter is the page's, it selects the UTC day and the distinct count of session ids, groups by the day,
  sorts by it ascending and asks for at most 31 rows

#### Scenario: The day-bounds document

- **WHEN** a day-bounds read is sent for a range of dates
- **THEN** its filter is the daily query's with the range's own window bounds, it selects the UTC day, the session id
  and the text of `min` and of `max` of `request_time`, groups by the day and the session id, sorts by both ascending,
  and asks for at most 1000 rows at offset `0`

#### Scenario: The budget documents

- **WHEN** the page, totals, daily or day-bounds query is sent for a budget
- **THEN** its filter has the budget's conjuncts in place of the model-call `or`, and no price conjunct

#### Scenario: The MCP count document

- **GIVEN** a page that lists sessions `a` and `b`
- **WHEN** the MCP count query is sent
- **THEN** its filter is the window bounds, the own-rows predicate, `event_kind = 'mcp'`, `mcp_method = 'tools/call'`
  and the session id `in` `['a', 'b']`, with no budget and no price conjunct; it groups by the session id, counts
  rows and asks for at most as many rows as the request's `limit` (100 by default)

#### Scenario: Only bound values vary

- **WHEN** the documents of two requests for different periods, or of two users at the same instant, with the same
  `sort`, `limit` and no `cursor`, are compared
- **THEN** they differ only in the timestamp literals, and in budget scope in the cost object and policy literals;
  the MCP document also in the session ids the page returned

### Requirement: Usage sessions bounded calls

Each ADAS call SHALL be aborted after `ANALYTICS_TIMEOUT_MS`. A sessions request SHALL make no retries and at most eleven
ADAS calls in four sequential steps, at most 4 in flight at once (Concurrent ADAS calls per request); a later page at most
two in two steps (Later session pages). Pages SHALL be bounded: `limit` + 1 session rows (at most 201), 2 totals rows, 31
daily rows, 1000 rows per day-bounds read with at most 5 ranges, and `limit` MCP rows (at most 200).

#### Scenario: The steps on the log

- **GIVEN** the request reads the log
- **WHEN** the sessions are built
- **THEN** the steps are the rollup schema read; the log schema read; the page, totals and daily queries together; then
  the MCP count and the day-bounds reads together

#### Scenario: The worst case on the rollup

- **GIVEN** the rollup path, a whole-window day-bounds read that comes back full, and five planned ranges
- **WHEN** the sessions are built
- **THEN** ADAS receives eleven calls in four steps: the schema read; the page, totals and day-bounds queries; the
  per-day distinct sessions and the MCP sum; the five ranges

#### Scenario: Six calls in four steps on the log

- **GIVEN** no `user_sessions_daily` for the caller, a log schema that lists the session, token and `event_kind` columns
  but not `mcp_method`, sessions in the window, and fewer than 1000 (date, session) pairs
- **WHEN** the client requests `period=month`
- **THEN** ADAS receives the rollup schema read, the log schema read, then the page, totals and daily queries (each sent
  before the first is answered), then one day-bounds read, and no other request

#### Scenario: Seven calls in four steps on the log

- **GIVEN** no `user_sessions_daily` for the caller, a log schema that lists the session, token, `event_kind` and
  `mcp_method` columns, sessions in the window, and fewer than 1000 (date, session) pairs
- **WHEN** the client requests `period=month`
- **THEN** ADAS receives the rollup schema read, the log schema read, then the page, totals and daily queries, then the
  MCP count and one day-bounds read (each sent before the first is answered), and no other request

#### Scenario: No MCP call without its columns

- **GIVEN** the log path, a log schema without `mcp_method`, and no session in the window
- **WHEN** the client requests `period=month`
- **THEN** the request makes exactly five ADAS calls in three steps

#### Scenario: Four calls on the rollup without a session

- **GIVEN** the rollup path and no session in the window
- **WHEN** the client requests `period=month`
- **THEN** the request makes exactly four ADAS calls in two steps: the rollup schema read, then the page, totals and
  day-bounds queries

### Requirement: Usage sessions of one day

With `date`, a session SHALL be listed when it has at least one counted row on that UTC date, and every figure of the
body (each session's instants, `turns`, `requests`, `spend`, token sums and `mcpCalls`, `totals`, `withoutSession` and
the `daily` entry) SHALL count only that date's rows, by the rules of a period request. The page, its order and
`truncated` SHALL apply unchanged.

#### Scenario: A session's figures are the day's

- **GIVEN** a session with 4 counted rows of 2 traces on `2026-12-01` and 3 counted rows of 1 trace on `2026-12-02`,
  priced 0.10 each
- **WHEN** the client requests `date=2026-12-02`
- **THEN** the session reads `turns: 1`, `requests: 3`, `spend: 0.3`, with `firstRequestAt` and `lastRequestAt` on
  `2026-12-02`

#### Scenario: The list adds up to the day

- **GIVEN** a requested date with fewer than 101 sessions
- **WHEN** the sessions are returned
- **THEN** `totals.sessions` equals the `daily` entry's `sessions` and the number of listed sessions, `totals.requests`
  and `totals.spend` equal the sums over the listed sessions (spend to rounding), and the `daily` entry's `durationMs`
  equals the sum over the listed sessions of `lastRequestAt − firstRequestAt`

#### Scenario: The page applies to a busy day

- **GIVEN** 140 sessions on the requested date
- **WHEN** the sessions are returned
- **THEN** `sessions` has the 100 with the latest `lastRequestAt`, `truncated` is `true`, `totals.sessions` and the
  `daily` entry's `sessions` are `140`, and the `daily` entry's `durationMs` includes the 40 unlisted sessions

#### Scenario: MCP calls of the day

- **GIVEN** a listed session with 5 MCP tool calls on the requested date and 9 on the day before
- **WHEN** the client requests that date
- **THEN** the session reads `mcpCalls: 5`

#### Scenario: A day in budget scope

- **GIVEN** a session whose model calls on the requested date were paid partly by budget `engineering` /
  `policies/company/pro` and partly by another budget
- **WHEN** the client requests that date with that budget
- **THEN** the session's figures count only that budget's paid calls of that date, and the body has `budget`

### Requirement: Usage sessions of one day make bounded calls

A `date` request SHALL send the same constant documents as a `period` request, differing only in the timestamp
literals of its window, read at most one day-bounds range, and so make at most seven ADAS calls on either source, in
the steps of "Usage sessions bounded calls". A requested date with 1000 or more sessions SHALL answer
`unavailable` as any date that fills a day-bounds page does.

#### Scenario: A day's documents

- **GIVEN** the request instant `2026-11-18T14:05:09.120Z` and `date=2026-11-17`
- **WHEN** the session page, totals, daily and day-bounds documents are built, in user and in budget scope, on either
  source
- **THEN** each equals the document of `period=month` at that instant with the lower bound `1794873600000` and the
  upper bound `1794960000000` in place of the month's, and is otherwise byte-identical

#### Scenario: Seven calls for a day on the log

- **GIVEN** no `user_sessions_daily` for the caller, a log schema that lists the session, token, `event_kind` and
  `mcp_method` columns, and sessions on the requested date
- **WHEN** the client requests `date=2026-12-01`
- **THEN** ADAS receives the rollup schema read, the log schema read, then the page, totals and daily queries, then the
  MCP count and exactly one day-bounds read covering `2026-12-01T00:00:00.000Z` to `2026-12-02T00:00:00.000Z`, and no
  other request

#### Scenario: Five calls for a day on the rollup

- **GIVEN** the rollup path with `mcp_tool_calls` listed, and sessions on the requested date
- **WHEN** the client requests `date=2026-12-01`
- **THEN** ADAS receives the rollup schema read, then the page, totals and one day-bounds query covering that date, then
  the MCP sum, and no other request

#### Scenario: A day without sessions

- **GIVEN** no counted row with a session id on the requested date
- **WHEN** the client requests that date
- **THEN** no range read and no MCP count is sent, and the `daily` entry reads `sessions: 0` and `durationMs: 0`

#### Scenario: A day that fills a page

- **GIVEN** 1000 sessions on the requested date
- **WHEN** the client requests that date
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, one `error` line gives the pair count and the
  limit, and no range is read

### Requirement: Usage sessions not cached

The response SHALL carry `Cache-Control: private, no-store` on both variants. The BFF SHALL keep no server-side cache
of session results. No cache key, TTL or invalidation applies.

#### Scenario: No-store header

- **WHEN** any `200` response is returned from `GET /api/v1/user/usage/sessions`
- **THEN** it has the header `Cache-Control: private, no-store`

#### Scenario: Every request queries ADAS

- **GIVEN** ADAS is configured
- **WHEN** the same client requests `period=today` twice in a row
- **THEN** each request makes its own ADAS calls

### Requirement: Usage sessions OpenAPI and generated client contract

The route SHALL have operationId `getUserUsageSessions`, tag `user`, a query DTO whose optional `period` uses the
named enum `UsageHistoryPeriod` and whose optional `date` is a string with the pattern `^\d{4}-\d{2}-\d{2}$` and no
`format`, whose optional `cursor` is a string with the pattern `^[A-Za-z0-9_-]+$` and at most 8192 characters, whose
optional `limit` is an integer from 1 to 200 with the default 100, and whose optional `sort` uses the named enum
`UsageSessionsSort`, and the response DTO `UserUsageSessionsResponseDto` with an optional string `nextCursor`, in which `available` is required, `reason` uses the
named enum `UsageSessionsUnavailableReason`, and `period` is the sessions route's own `UsageSessionsWindowDto` with an
optional `name` (`UsageHistoryPeriod`), an optional `date` and the required `from` and `to`. It SHALL document `200`,
`400` and `401`, and the `400` description SHALL name the `period`/`date` rules and the `cursor`, `limit` and `sort`
rules.

#### Scenario: Generated client exposes the operation

- **WHEN** `npm run openapi` regenerates the client
- **THEN** the generated `UserApi` has `getUserUsageSessions` taking the optional `period`, `date` (typed `string`, not
  `Date`), `costObject`, `policy`, `budget`, `cursor` (`string`), `limit` (`number`) and `sort` (`UsageSessionsSort`),
  returning a typed `UserUsageSessionsResponseDto` with an optional `nextCursor: string` and no `any` in the endpoint
  signature

#### Scenario: The sort enum

- **WHEN** the OpenAPI document is generated
- **THEN** `UsageSessionsSort` lists `latest_desc`, `latest_asc`, `spend_desc`, `spend_asc`, `requests_desc` and
  `requests_asc`, and no other operation references it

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

### Requirement: Usage sessions exposure and observability

The route SHALL NOT be gated by `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES`; only `ANALYTICS_URL` enables it. It
SHALL log each unavailable outcome once: `warn` for `forbidden`, `budget_unsupported`, `sessions_unsupported` and an
omitted optional field, `error` for `unavailable`, with the period (or the date of a `date` request) and the ADAS
outcome as "Feature exposure and observability" defines it, never the token, row values or the cursor.

#### Scenario: Unavailable outcome is logged

- **GIVEN** ADAS answers `502` to the session page query
- **WHEN** a sessions request completes
- **THEN** one `error` log line names the ADAS status and the period, and contains neither the token nor any session
  id

#### Scenario: A day request names its date

- **GIVEN** ADAS answers `502` to the session page query
- **WHEN** a request with `date=2026-12-08` completes
- **THEN** its one `error` log line names the ADAS status and `2026-12-08`

#### Scenario: A network failure is not logged as 503

- **GIVEN** the connection to ADAS is refused for the session page query
- **WHEN** a sessions request completes as `unavailable`
- **THEN** its one `error` line says DIAL Analytics was unreachable, and contains neither `503` nor
  `ServiceUnavailableException`

#### Scenario: No UI surface

- **WHEN** this capability ships
- **THEN** it adds no user-visible string, i18n key, RTL behavior, accessibility surface, metric or environment
  variable

#### Scenario: A later page never logs its cursor

- **WHEN** a request with `cursor` completes, available or not
- **THEN** no log line contains the cursor, its key or its session id, and its one `debug` line names the span, the
  source, the sort and the limit

### Requirement: Usage sessions read source

Before any other ADAS call, a request without `cursor` SHALL read the caller's schema of `user_sessions_daily`; a
request with `cursor` SHALL read the source the cursor names and SHALL read no schema (Later session pages). When it lists
every column the request requires (Sessions rollup columns), the request SHALL read that rollup and never
`dial_usage_log`. Otherwise it SHALL read `dial_usage_log` as the other sessions requirements state. The source is chosen
per first page, and every later page of that walk keeps it.

#### Scenario: The rollup is listed

- **GIVEN** the caller's schema of `user_sessions_daily` lists every required column of a user-scope request
- **WHEN** the caller requests `period=month`
- **THEN** every query names the entity `user_sessions_daily`, and the request neither reads the schema of
  `dial_usage_log` nor queries it

#### Scenario: The rollup is not in the caller's catalog

- **GIVEN** ADAS answers the schema read of `user_sessions_daily` with `404`, because the catalog was not imported or
  the caller has no grant on it
- **WHEN** the caller requests `period=month`
- **THEN** the request continues as on the log path, its documents and body are those of the log path, and no `warn` or
  `error` line is logged for the choice

#### Scenario: A required rollup column is hidden

- **GIVEN** the caller's schema of `user_sessions_daily` is readable, but a `columns` allowlist leaves out `trace_ids`
- **WHEN** the caller requests `period=week`
- **THEN** the request reads the log path, and one `warn` line names `user_sessions_daily`, `trace_ids` and the period

#### Scenario: A budget's sessions without the rollup's budget columns

- **GIVEN** the caller's schema of `user_sessions_daily` lists the user-scope columns but not `budget_assignment`
- **WHEN** the caller requests `period=month&budget=engineering/alice`
- **THEN** that request reads the log path and logs one `warn` naming `budget_assignment`, while the caller's user-scope
  sessions still read the rollup

#### Scenario: The rollup schema read is refused

- **GIVEN** ADAS answers the schema read of `user_sessions_daily` with `401` or `403`
- **WHEN** the caller requests `period=today`
- **THEN** the body is `{ "available": false, "reason": "forbidden" }`, no other ADAS call is made, and one `warn` line
  names the grant hint and contains no token

#### Scenario: The rollup schema read fails

- **GIVEN** ADAS answers the schema read of `user_sessions_daily` with `503`, or does not answer within
  `ANALYTICS_TIMEOUT_MS`
- **WHEN** the caller requests `period=today`
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, no query is sent on either table, and one
  `error` line names the period and the ADAS outcome

#### Scenario: The source is logged

- **WHEN** a sessions request has chosen its source
- **THEN** one `debug` line names the span and the entity read, and no line carries the token or a row value

### Requirement: Sessions rollup columns

On the rollup path the BFF SHALL require `user_hash`, `day`, `client_session_id`, `client_session_source`,
`root_client_type`, `first_request_at`, `last_request_at`, `model_calls`, `spend` and `trace_ids`; with a budget also
`budget_outcome` and `budget_policy`, and `budget_cost_object` for `costObject` with `policy` or `budget_assignment` for
`budget`. `prompt_tokens` with `cached_prompt_tokens`, and `mcp_tool_calls`, SHALL be optional.

#### Scenario: Token columns hidden on the rollup

- **GIVEN** the caller's schema of `user_sessions_daily` lists the required columns but not `cached_prompt_tokens`
- **WHEN** the caller requests `period=week`
- **THEN** the request reads the rollup, no session has `promptTokens` or `cachedPromptTokens`, and one `warn` line
  names `user_sessions_daily` and `cached_prompt_tokens`

#### Scenario: MCP column hidden on the rollup

- **GIVEN** the caller's schema of `user_sessions_daily` lists the required columns but not `mcp_tool_calls`
- **WHEN** the caller requests `period=week`
- **THEN** the request reads the rollup, no MCP query is sent, no session has `mcpCalls`, and one `warn` line names
  `mcp_tool_calls`

#### Scenario: No log column on the rollup

- **WHEN** any sessions document of the rollup path is inspected
- **THEN** it names none of `request_time`, `deployment_price`, `trace_id`, `event_kind`, `mcp_method` or a
  `usage_client_identity.*` field

### Requirement: Sessions rollup figures

On the rollup a session SHALL be its counted rows with one `client_session_id`: `requests` the sum of `model_calls`,
`spend` of `spend`, `turns` the distinct trace ids merged from `trace_ids`, `firstRequestAt` the earliest
`first_request_at`, `lastRequestAt` the latest `last_request_at`, `client` the largest `root_client_type`, and the token
sums those of the rollup's token columns.

#### Scenario: A session over two days and two budgets

- **GIVEN** a session whose trace `t1` has model calls on `2026-12-01` paid by budget `A` and on `2026-12-02` paid by
  budget `B`, and whose trace `t2` has one call on `2026-12-02`
- **WHEN** the user-scope sessions of the month are returned from the rollup
- **THEN** the session reads `turns: 2`, and `totals.turns` is `2`

#### Scenario: The root client names the session

- **GIVEN** a chat conversation whose root calls are labelled `chat` and whose nested calls with the conversation id are
  labelled `chat` by the rollup, although the enrichment labelled one of them `claudecode`
- **WHEN** the sessions are returned from the rollup
- **THEN** the session's `client` is `chat`

#### Scenario: Wider times on the rollup

- **GIVEN** a session row whose model call was at `09:00:10.000Z`, and the application's own call of the same row key at
  `09:00:00.000Z`
- **WHEN** the sessions are returned from the rollup
- **THEN** `firstRequestAt` is `09:00:00.000Z`, while the log path reads `09:00:10.000Z`, and that date's `durationMs`
  includes the 10 seconds

### Requirement: Fixed sessions rollup documents

On the rollup the route SHALL send only the documents below on `user_sessions_daily`: the page (varied only as "Session
page documents for a sort and a cursor" states), the totals, the (day,
session) bounds, the per-day distinct sessions and the MCP sum. Each filter SHALL start with the own-rows predicate, then
the window on `day`, then the budget's conjuncts, `model_calls <> 0` and, except the totals, a non-empty session id. The
MCP sum SHALL instead have the session `in` list and `mcp_tool_calls <> 0`.

#### Scenario: The rollup page document

- **GIVEN** the window `2026-11-30T00:00:00.000Z` to `2026-12-02T10:00:00.000Z`, no budget, and a schema without the
  token columns
- **WHEN** the session page query is sent to `POST /v1/queries/execute`
- **THEN** the body is:

```json
{
  "entity": "user_sessions_daily",
  "mode": "aggregate",
  "filter": {
    "op": "and",
    "args": [
      { "op": "eq", "args": [{ "type": "field", "name": "user_hash" }, { "type": "param", "name": "caller.user_hash" }] },
      { "op": "ge", "args": [{ "type": "field", "name": "day" }, { "type": "value", "value_type": "timestamp", "value": "1795996800000" }] },
      { "op": "lt", "args": [{ "type": "field", "name": "day" }, { "type": "value", "value_type": "timestamp", "value": "1796205600000" }] },
      { "op": "ne", "args": [{ "type": "field", "name": "model_calls" }, { "type": "value", "value_type": "integer", "value": "0" }] },
      { "op": "ne", "args": [{ "type": "field", "name": "client_session_id" }, { "type": "value", "value_type": "string", "value": "" }] }
    ]
  },
  "select": [
    { "expr": { "type": "field", "name": "client_session_id" }, "as": "usage_session_id" },
    { "expr": { "type": "fn", "name": "max", "args": [{ "type": "field", "name": "client_session_source" }] }, "as": "usage_session_source" },
    { "expr": { "type": "fn", "name": "max", "args": [{ "type": "field", "name": "root_client_type" }] }, "as": "usage_client" },
    { "expr": { "type": "fn", "name": "to_string", "args": [{ "type": "fn", "name": "min", "args": [{ "type": "field", "name": "first_request_at" }] }] }, "as": "usage_first_request" },
    { "expr": { "type": "fn", "name": "to_string", "args": [{ "type": "fn", "name": "max", "args": [{ "type": "field", "name": "last_request_at" }] }] }, "as": "usage_latest_request" },
    { "expr": { "type": "fn", "name": "max", "args": [{ "type": "field", "name": "last_request_at" }] }, "as": "usage_latest_request_rank" },
    { "expr": { "type": "fn", "name": "array_length", "args": [{ "type": "fn", "name": "groupUniqArrayArray", "args": [{ "type": "field", "name": "trace_ids" }] }] }, "as": "usage_turns" },
    { "expr": { "type": "fn", "name": "sum", "args": [{ "type": "field", "name": "model_calls" }] }, "as": "usage_requests" },
    { "expr": { "type": "fn", "name": "to_string", "args": [{ "type": "fn", "name": "sum", "args": [{ "type": "field", "name": "spend" }] }] }, "as": "usage_spend" }
  ],
  "group_by": ["usage_session_id"],
  "sort": [
    { "field": "usage_latest_request_rank", "dir": "desc" },
    { "field": "usage_session_id", "dir": "asc" }
  ],
  "page": { "type": "offset", "offset": 0, "limit": 101 }
}
```

#### Scenario: The rollup page with tokens

- **GIVEN** a schema that lists `prompt_tokens` and `cached_prompt_tokens`
- **WHEN** the rollup page query is sent
- **THEN** it is the document above with `sum(prompt_tokens)` as `usage_prompt_tokens` and `sum(cached_prompt_tokens)`
  as `usage_cached_tokens` added, and is otherwise identical

#### Scenario: A budget instance on the rollup

- **WHEN** the rollup page query is sent for `budget=engineering/alice`
- **THEN** after the window its filter has `budget_assignment = 'engineering/alice'` or (`budget_assignment = ''` and
  `budget_policy = 'engineering/alice'`), then `budget_outcome = 'paid'`, and no `IS NULL` test of `budget_assignment`

#### Scenario: The rollup MCP document

- **GIVEN** a page that lists sessions `a` and `b`
- **WHEN** the MCP query is sent
- **THEN** its filter is the own-rows predicate, the window on `day`, the session id `in` `['a', 'b']` and
  `mcp_tool_calls <> 0`, with no budget conjunct and no `model_calls` conjunct; it sums `mcp_tool_calls` per session id
  and asks for at most as many rows as the request's `limit` (100 by default)

#### Scenario: The rollup goldens

- **WHEN** the rollup sessions documents of a period and a date, in user scope and for both ways of naming a budget, are
  built with the same `sort`, `limit` and no `cursor`
- **THEN** each equals its entry in a golden file of its own, and they differ between requests only in the timestamp
  literals, the budget literals and the MCP session ids

### Requirement: Sessions rollup day reads

On the rollup the route SHALL read the (day, session) bounds over the whole window, together with the page and the
totals, and take both the daily series and `durationMs` from them. A read that returns 1000 rows SHALL NOT be used: the
route SHALL then read the per-day distinct sessions and the planned ranges of whole days from the rollup, by "Time in
sessions is read in ranges of whole days".

#### Scenario: An ordinary month in three steps

- **GIVEN** the rollup path, the MCP column listed, sessions in the window and 600 (date, session) pairs
- **WHEN** the client requests `period=month`
- **THEN** ADAS receives the schema read of `user_sessions_daily`, then the page, totals and day-bounds queries (each sent
  before the first is answered), then the MCP sum, and no other request

#### Scenario: A full day-bounds read falls back

- **GIVEN** the rollup path and a day-bounds read over the whole window that returns 1000 rows
- **WHEN** the sessions are built
- **THEN** none of its rows is used, the per-day distinct sessions query is sent beside the MCP sum, the ranges it plans
  are read, the body equals the one a smaller window read would give, and one `log` line names the full read

#### Scenario: Daily series from the day bounds

- **GIVEN** day-bounds rows for sessions `a` and `b` on `2026-12-01` and for `a` on `2026-12-03`, in a window of four dates
- **WHEN** the sessions are built
- **THEN** `daily` reads `sessions` `2`, `0`, `1` and `0`, and each `durationMs` sums that date's spans

#### Scenario: Failures of the rollup queries

- **GIVEN** the rollup path
- **WHEN** ADAS answers the page, totals or whole-window day-bounds query with `400` (or a per-day or range query after
  them with `400`)
- **THEN** the body is `{ "available": false, "reason": "forbidden" }` with the own-rows hint (or `unavailable`, not
  `forbidden`)

### Requirement: Same sessions on both sources

The same calls SHALL give the same sessions, pages, totals, `withoutSession`, daily series and MCP counts on both
sources, except
the session times (Sessions rollup figures), a session's `client`, priced calls the rollup does not count (Priced
calls outside the rollup's model calls), and, on a log read with a reduced model-call rule, the failed and refused
calls that rule leaves out (Sessions without the model-call columns).

#### Scenario: Equal bodies on both sources

- **GIVEN** one set of calls with sessions over two days and two budgets, failed and refused calls, MCP calls, calls
  without a session, a budget without an assignment and a budget whose policy changed, all ingested on ADAS 0.24.0 or
  later, and model calls at the first and last instant of each row, and a caller's schema of the log that lists every
  model-call column
- **WHEN** the sessions of the month are read from the log and from the rollup, in user scope and for each budget
- **THEN** the two bodies are equal, field by field, apart from `client`

#### Scenario: A reduced log read counts fewer failed calls

- **GIVEN** the calls of "Equal bodies on both sources", and a caller's schema of the log that does not list `success`
- **WHEN** the user-scope sessions of the month are read from the log and from the rollup
- **THEN** the log body counts no failed call without a price or a budget outcome, and differs from the rollup's only
  in the figures of those calls and in `client`

#### Scenario: A session with only MCP calls

- **GIVEN** a session whose only calls in the window are MCP tool calls
- **WHEN** the sessions are returned from either source
- **THEN** the session is not listed, and its MCP calls count in no figure

#### Scenario: Equal pages on both sources

- **GIVEN** the calls of "Equal bodies on both sources", spread over 250 sessions
- **WHEN** the client walks the month from the log and from the rollup with the same `sort` and `limit`
- **THEN** both walks list the same session ids on the same pages in the same order, for every sort

### Requirement: Priced calls outside the rollup's model calls

A priced call without a budget outcome whose `event_kind` is neither `llm_call` nor `embedding` SHALL count on the log
path and SHALL NOT add a request or a turn on the rollup, where ADAS does not count it among `model_calls`. These are
Messages and Responses calls ingested before ADAS 0.24.0.

#### Scenario: A Claude Code session ingested before the classifier

- **GIVEN** a Claude Code session in the previous month whose priced `/anthropic/v1/messages` rows have `event_kind` `''`
  and no budget outcome
- **WHEN** the sessions of that month are returned
- **THEN** the log path lists the session, and the rollup path does not

#### Scenario: Such a call in a counted row

- **GIVEN** a rollup row of a session that holds one such priced call and one counted model call
- **WHEN** the sessions are returned from the rollup
- **THEN** the row adds both calls' spend, one request and the counted call's turn

### Requirement: Usage history service specs are organized per concern

The cases of `UsageHistoryService` SHALL live in per-concern spec files in `apps/chat-api/src/usage-history/tests/`:

| File | Describe blocks |
| --- | --- |
| `usage-history.service.availability.spec.ts` | `access`, `available history`, `unavailable states`, `client breakdown` |
| `usage-history.service.budget.spec.ts` | `budget scope`, `budget breakdown modes` |
| `usage-history.service.totals.spec.ts` | `counted rows`, `token totals` |
| `usage-history.service.rollup.spec.ts` | `read source`, `rollup figures`, `call concurrency` |
| `usage-history.service.range.spec.ts` | `date range` |
| `usage-history.service.combined.spec.ts` | `combined reads`, `full combined pages` |

Each file SHALL wrap its blocks in `describe('UsageHistoryService', …)` with the outer setup, which starts a fake ADAS
server, freezes `Date` and spies on the logger. Full test names are therefore unchanged.

`usage-history-service.fixtures.ts` SHALL hold the fake ADAS schemas, queries and request helpers. Every function it
exports SHALL declare its return type.

Splitting SHALL NOT drop, rename or weaken a case.

`usage-request-counting.spec.ts` SHALL hold the cases that run one list of calls through both `UsageHistoryService` and
`UsageTotalsService`, on the rollup and on the log. As it covers two services, it SHALL be exempt from the
`describe('UsageHistoryService', …)` wrapper and SHALL name the source in its outer block.

#### Scenario: Each file passes alone

- **WHEN** any one of these seven files runs on its own
- **THEN** all of its cases pass

### Requirement: Usage read source

Before any usage query, the history and totals routes SHALL read the caller's schema of `user_usage_hourly`. When it
lists every column the request's required documents name, the request SHALL read that rollup (the rollup path).
Otherwise the request SHALL read `dial_usage_log` (the log path), under the other requirements unchanged. The source is
chosen per request. The sessions route SHALL choose its own source from `user_sessions_daily` (Usage sessions read
source).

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
requirements name: `"hour"` instead of `request_time`, `root_client_type` where the caller's schema lists it and
otherwise `client_type` instead of `usage_client_identity.client_type`, `spend` instead of a price column, and the
rollup's `prompt_tokens`, `cached_prompt_tokens` and `cache_creation_tokens`. `user_hash`, `root_deployment`,
`deployment` and the budget columns keep their names.

#### Scenario: Required columns of each request

- **WHEN** the BFF decides whether a request can read the rollup
- **THEN** it requires `user_hash` and `hour`, plus `root_deployment`, `deployment`, `spend` and `requests` for a user-scope
  history;
  `budget_cost_object`, `budget_policy`, `budget_outcome`, `spend`, `calls` and `deployment` for a budget history in
  `model`, `root_deployment` instead of `deployment` in `root`, and both in `root_nested`; and `budget_outcome`,
  `spend` and `calls` for the totals route

#### Scenario: Optional columns do not choose the source

- **GIVEN** the caller's schema of `user_usage_hourly` lists the required columns of a user-scope history but neither
  `client_type` nor `root_client_type`, and not `cache_creation_tokens`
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

### Requirement: Root client in the rollup's client breakdown

On the rollup path, when the caller's schema of `user_usage_hourly` lists `root_client_type`, the history's `byClient` and
`daily[].byClient` SHALL group by it, so a nested call counts under the client that started the request. Otherwise they
SHALL group by `client_type`. The column SHALL NOT choose the source. This holds in budget scope too, where the log
path classifies each paid call by its own client, so a budget's `byClient` can differ between the sources.

#### Scenario: A nested call counts under the root's client

- **GIVEN** a chat request whose nested model call the enrichment labels `claudecode`, and a schema of
  `user_usage_hourly` that lists `root_client_type`
- **WHEN** the whole history is returned from the rollup
- **THEN** that call's spend counts under `chat` in `byClient` and in its day's `byClient`

#### Scenario: A budget's paid nested call on both sources

- **GIVEN** a chat request to application `my-app` whose nested `gpt-4o` call budget `A` paid for, labelled
  `claudecode` by the enrichment
- **WHEN** budget `A`'s history is returned from a rollup that lists `root_client_type`, and from the log
- **THEN** the call's spend counts under `chat` on the rollup and under `claudecode` on the log, and `byClient` sums to
  the same spend on both

#### Scenario: Without the root client column

- **GIVEN** a schema of `user_usage_hourly` that lists `client_type` but not `root_client_type`
- **WHEN** the history is returned from the rollup
- **THEN** its client documents group by `client_type` and equal today's golden documents byte for byte

#### Scenario: Only the root client column

- **GIVEN** a schema of `user_usage_hourly` that lists `root_client_type` but not `client_type`
- **WHEN** the history is returned from the rollup
- **THEN** `byClient` is present, grouped by `root_client_type`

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

### Requirement: Counted rows on the rollup

Budget scope and the totals SHALL count every rollup row whose `budget_outcome` is `paid`. The whole history, the
token totals apart, SHALL count only rows whose `deployment` is not empty. Only the token totals SHALL leave out rows
whose `spend` is null. A row groups the calls of one hour, root, deployment, client and budget, so a call without a
price can add tokens it reported only when a priced call shares its row.

#### Scenario: A paid call without a price in its own row is counted

- **GIVEN** budget `A` paid for one priced `gpt-4o` call at 10:15, and a `gpt-4o` call it paid for at 12:40 failed
  without a price, the only one of its rollup row
- **WHEN** budget `A`'s history and the totals are returned from the rollup
- **THEN** both count `2` requests with the spend of the priced call, and the failed call adds to no `tokens` figure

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

#### Scenario: A refused call on the rollup

- **GIVEN** a rollup row of `gpt-4o` with `budget_outcome` `no_budget`, a null `spend`, `requests` 1 and `calls` 1
- **WHEN** the whole history, a budget's history and the totals are returned from the rollup
- **THEN** only the whole history counts it, as `1` request without spend

### Requirement: Same request counts on both sources

For the same calls, the rollup path and the log path SHALL give the same `requests` in `totals` and every `daily`
entry of the whole history and of a budget's history, and in both windows of the spend totals. Calls made since the
rollup's last refresh and windows that end inside an hour (Rollup windows are whole hours) are excepted. `byModel` and
`byClient` MAY group the requests differently.

#### Scenario: Mixed calls of one day

- **GIVEN** on one past date the user called `my-app`, which made two `gpt-4o` calls budget `A` paid for, one priced and
  one failed; called `gpt-4o` directly once with success and once with a failure, both paid by `A`; and had one direct
  call refused with `no_budget`
- **WHEN** the whole history, budget `A`'s history and the totals are returned from the log and from the rollup
- **THEN** on both sources the whole history counts `4` requests on that date, budget `A`'s history counts `4`, and the
  totals count `4`

#### Scenario: A failed call that shares an hour with a priced one

- **GIVEN** a priced and a failed `gpt-4o` call paid by budget `A`, first in the same UTC hour and then in two different
  hours
- **WHEN** budget `A`'s history is returned from either source
- **THEN** `totals.requests` is `2` in both cases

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

Every document on `user_usage_hourly` SHALL be a constant defined in the BFF, varying only as the log documents do (Fixed
usage queries); the sessions documents on `user_sessions_daily` follow Fixed sessions rollup documents. It SHALL filter on the window over `"hour"`, the own-rows predicate, the scope's budget conjuncts and, where
Counted rows on the rollup asks for it, `spend` `ne` a null literal (the token totals) or `deployment` `ne` `''` (the
whole history's other documents), in that order. It SHALL carry no root-span predicate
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
      { "op": "eq", "args": [{ "type": "field", "name": "budget_outcome" }, { "type": "value", "value_type": "string", "value": "paid" }] }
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
- **THEN** its filter compares `client_type` `in` `['chat', '']`, or `root_client_type` where the caller's schema lists
  it (Root client in the rollup's client breakdown), as the log path compares the enrichment field

### Requirement: Concurrent ADAS calls per request

A history, totals or sessions request SHALL keep at most 4 ADAS calls (schema reads and queries) in flight at once. A
further call SHALL wait until one finishes and then be sent in the order the calls were made. The cap SHALL NOT change
which calls are sent, and `ANALYTICS_TIMEOUT_MS` SHALL count from the moment a call is sent, not while it waits.

#### Scenario: A root_nested history waits for a free slot

- **GIVEN** `root_nested` on the log path, a caller schema with every optional column, and the token totals and per-day
  client queries still in flight when the daily totals and the ranking answer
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

#### Scenario: A busy sessions window waits for free slots

- **GIVEN** a sessions request for a window whose day bounds take five ranges, and a page with sessions, so that the MCP
  count and five day-bounds reads become ready at once
- **WHEN** the sessions are built
- **THEN** four of the six are sent at once and each of the others only after one of them has answered, the answer is
  the one six calls at once would give, and the time a read waited does not count towards `ANALYTICS_TIMEOUT_MS`

### Requirement: Combined rollup reads

On the rollup path a history SHALL read its rows, in one step after the schema read, with combined queries: spend and
requests by UTC day and group (the root, or the deployment for a budget in `model`); by UTC day and client type when the
schema lists `client_type`; and in `root_nested` by root and deployment. The token totals SHALL keep their own query,
sent in the same step. Every other figure SHALL be derived from those rows.

#### Scenario: The whole history in two steps

- **GIVEN** a caller's schema of `user_usage_hourly` that lists every column, and usage in the window with and without a
  root
- **WHEN** the caller requests `period=month` without a budget
- **THEN** the request makes exactly four ADAS calls in two sequential steps: the rollup schema read; then the query by
  day and root, the query by day and client type, and the token totals, each sent before the first is answered

#### Scenario: A budget in root_nested in two steps

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=root_nested` and the same schema with the budget columns
- **WHEN** the caller requests a budget's history
- **THEN** the request makes exactly five ADAS calls in two sequential steps, the query by root and deployment among
  those of the second step, and none of them names a root or a client

#### Scenario: Optional columns are hidden

- **GIVEN** a caller's schema of `user_usage_hourly` without `client_type` and without `prompt_tokens`
- **WHEN** the caller requests `period=month` without a budget
- **THEN** the request makes exactly two ADAS calls, the schema read and the query by day and root, and the body has
  neither `byClient` nor `tokens`

#### Scenario: A range

- **WHEN** the client requests a range of dates on the rollup
- **THEN** it sends the same combined documents as a `period` with only the two timestamp literals of the window
  changed, in the same two steps

#### Scenario: Served models are kept for the listed roots only

- **GIVEN** `root_nested`, and paid calls under 12 roots, under a root named `other` and without a root
- **WHEN** the history is returned from the rollup
- **THEN** only the 10 listed roots have `servedBy`, each with every model of its own, and no row of another root
  changes or fails the answer

### Requirement: Combined rollup documents

Each combined document SHALL be a fixed rollup document (Fixed rollup documents) with the filter of the separate queries
it stands for: the window over `"hour"`, the own-rows predicate, then the scope's conditions. It SHALL hold no list of
names, SHALL select no token column, and SHALL ask for at most 1000 rows at offset `0`.

#### Scenario: The query by day and group

- **WHEN** the combined query by day and group of a user-scope request is inspected
- **THEN** it selects `to_string(date_trunc('day', "hour"))`, `root_deployment`, the decimal text of `sum(spend)` and
  `sum(requests)`, groups by the day and `root_deployment`, and sorts by both ascending. In budget scope it selects
  `sum(calls)` instead of `sum(requests)`, and in `model` it reads `deployment` in place of `root_deployment`

#### Scenario: The query by day and client type

- **WHEN** the combined query by day and client type is inspected
- **THEN** it selects the UTC day, `client_type`, the decimal text of `sum(spend)` and the scope's request count, groups
  by the day and the client type, and sorts by both ascending

#### Scenario: The query by root and deployment

- **WHEN** the combined query by root and deployment is inspected
- **THEN** it is the served-by document without its condition on `root_deployment`, its order and its page limit
  included

#### Scenario: The log is never read with a combined query

- **WHEN** a history reads `dial_usage_log`
- **THEN** no combined query is sent, and its documents, calls and steps are those of the log path

### Requirement: A full combined page is never used

A combined answer of 1000 rows, its page limit, SHALL be discarded, and the separate queries it stands for SHALL be sent
instead, under the rules that apply to them on the log path. Each part SHALL fall back on its own, with one `log` line
naming the query. No figure SHALL be built from a combined page that may be cut.

#### Scenario: A full page by day and group

- **GIVEN** a user-scope history on the rollup whose query by day and root answers 1000 rows
- **WHEN** the history is built
- **THEN** the daily totals and the ranking are read next, then the per-day split of the top roots and, when the ranking
  lists a row without a root, the per-day rows without a root; the body is built from these answers, and the client rows
  and the token totals are not read again

#### Scenario: One row fewer

- **GIVEN** a combined query that answers 999 rows
- **WHEN** the history is built
- **THEN** its rows are used and no separate query is sent for them

#### Scenario: A full page by root and deployment

- **GIVEN** `root_nested`, and a query by root and deployment that answers 1000 rows
- **WHEN** the history is built
- **THEN** the served-by query of the listed roots is sent once they are known, and `servedBy` is built from its answer

#### Scenario: A full page by day and client type

- **GIVEN** a query by day and client type that answers 1000 rows
- **WHEN** the history is built
- **THEN** the client split and then the per-day client split are read, and `byClient` and every `daily[].byClient` are built
  from their answers

#### Scenario: More client types than the client split lists

- **GIVEN** a query by day and client type that answers fewer than 1000 rows, with 101 client types
- **WHEN** the history is built
- **THEN** no separate client query is sent, `byClient` lists the first 100 by its own order, as many as the client split
  returns, and each date's `other` holds the spend of every client type that is not listed for it

#### Scenario: Every page is full

- **GIVEN** `root_nested`, a caller's schema that lists every column, rows without a root, and three full combined pages
- **WHEN** the history is built
- **THEN** the request makes at most twelve ADAS calls in four sequential steps, at most 4 of them in flight at once

#### Scenario: A failed fallback returns no partial data

- **GIVEN** a full page by day and group, and ADAS answers the ranking with `503` (or `400`)
- **WHEN** the history request completes
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, logged at `error`

### Requirement: Combined and separate reads give the same response

For the same rollup rows, a history built from the combined queries SHALL equal the one built from the separate queries:
the same fields, entries, order and rounded values, for a period and for a range, for the whole history and for a budget
in every breakdown mode. A client type that is null or the text `unknown`, which the recommended catalog never stores, is
an exception: only the combined query counts it in `unknown` on its date too.

#### Scenario: A month and a range across a month boundary

- **GIVEN** rollup rows with more than ten roots and more than ten client types, rows without a root, roots and clients
  named `other`, entries of equal spend, entries without spend, and spends below a millionth of a dollar
- **WHEN** the month and a range across a month boundary are read both ways, for the whole history and for a budget in
  `model`, `root` and `root_nested`
- **THEN** both bodies are equal in every case

#### Scenario: Rounding happens once per value

- **GIVEN** a root with a spend of exactly 0.0000004 on each of three dates
- **WHEN** the history is returned from the combined queries
- **THEN** its `byModel` spend is `0.000001`, the rounded sum, and each date's spend is `0`

#### Scenario: A reserved root name frees a place for a root without spend

- **GIVEN** the whole history on the rollup, with 9 named roots with spend, a root named `other` with spend, and one
  root whose calls all failed
- **WHEN** the history is returned
- **THEN** `byModel` lists the 9 roots, then the root without spend, then `other` with the usage of the root of that
  name, as Reserved names in a root breakdown asks, whichever queries supplied the rows

### Requirement: Failures of the combined queries

A failed query by day and group SHALL make the history unavailable, and so SHALL a failed query by root and deployment when
`byModel` lists a root by name. The outcome of the query by day and group SHALL decide first: only when it succeeded SHALL a
failure of the query by root and deployment be reported. A failed query by day and client type SHALL only leave `byClient`
and `daily[].byClient` out. A malformed row that is read from a combined answer SHALL make the history unavailable.

#### Scenario: The own-rows filter is refused

- **GIVEN** `root_nested`, and ADAS answers `400` to every query, to the query by root and deployment first
- **WHEN** the history request completes
- **THEN** the body is `{ "available": false, "reason": "forbidden" }`, with the one `warn` line of an ADAS that cannot
  run the own-rows filter

#### Scenario: Only the served models are refused

- **GIVEN** `root_nested`, and ADAS answers `400` to the query by root and deployment before it answers the query by day
  and group with rows
- **WHEN** the history request completes
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, logged at `error`

#### Scenario: The served models fail when no root is listed

- **GIVEN** `root_nested`, a window without paid calls or only with calls without a root, and ADAS answers the query by root
  and deployment with `503`, `400`, `403` or a malformed body
- **WHEN** the history is returned
- **THEN** `available` is `true`, as when that query succeeds, and no entry has `servedBy`

#### Scenario: The client rows fail

- **GIVEN** ADAS answers the query by day and client type with `503`, `400` or a timeout, and the other queries succeed
- **WHEN** the history is returned
- **THEN** `available` is `true`, `byClient` is absent from the body and from every `daily` entry, no client query is
  sent after it, and one `warn` line says why

#### Scenario: A malformed client row

- **GIVEN** a row by day and client type whose day is outside the window, or whose spend or requests cell is malformed
- **WHEN** the history is built
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`
