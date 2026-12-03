# user-usage-history Specification

## Purpose
The authenticated BFF route that returns the signed-in user's own spend and request history for the current UTC day,
week or month. The data is read from DIAL Analytics (ADAS) with the user's own token, and every query is confined to that
user's own rows by ADAS row policies and an own-rows caller value that ADAS resolves from the token. When ADAS cannot
answer, the route reports why. A second, light route of the same domain returns only the caller's budget-paid spend
for the current period and for the same elapsed time of the previous one, under the same rules.

## Requirements

### Requirement: Usage history endpoint

The BFF SHALL expose `GET /api/v1/user/usage/history` behind the same session authentication as
`GET /api/v1/user/limits`. A request without a valid session SHALL be rejected with `401`. An authenticated request
with a valid `period` SHALL always return `200` with a JSON body. The body is either the available variant or the
unavailable variant. The route has no request body and no path parameters.

#### Scenario: Authenticated request returns 200

- **GIVEN** a valid BFF session
- **WHEN** the client sends `GET /api/v1/user/usage/history?period=week`
- **THEN** the response status is `200` and the body has a boolean `available`

#### Scenario: Request without a session is rejected

- **WHEN** a client without a BFF session cookie or accepted bearer header sends
  `GET /api/v1/user/usage/history?period=week`
- **THEN** the response status is `401` and the BFF makes no call to ADAS

### Requirement: Period parameter

The `period` query parameter SHALL be required. Its values SHALL be exactly `today`, `week` and `month`. A missing,
empty, repeated or unknown value SHALL be rejected with `400` before any call to ADAS. The BFF SHALL accept no other
query parameter (`400` for an unknown one), and no input that shapes an ADAS query.

#### Scenario: Missing period is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/history`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: Unknown period is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/history?period=year`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: Smuggled query input is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/history?period=today&filter=user_hash%3D%27x%27`
- **THEN** the response status is `400` and no call to ADAS is made

### Requirement: UTC calendar windows

The window SHALL run from the start of the current UTC calendar period to the request instant (`to`), half-open
`[from, to)`. `today` starts at today's 00:00:00.000Z. `week` starts at 00:00:00.000Z on the Monday of the current ISO
week. `month` starts at 00:00:00.000Z on the 1st of the current month. These match the windows of DIAL Core's day, week
and month stats.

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

When ADAS answers, the body SHALL have `available: true`, `period` `{ name, from, to }` (ISO-8601 UTC with
milliseconds), `currency: "USD"`, `totals` `{ spend, requests }`, `daily` and `byModel`. `byClient` is optional, and
so is `budget`, present only in budget scope, and so are `latestRequestAt` and `tokens`. Every `spend` SHALL be a
JSON number rounded to 6 decimal places, half away from zero. Every `requests` and `tokens` figure SHALL be a
non-negative integer.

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

### Requirement: Priced root-span counting

Each priced user request SHALL be counted once. Every figure except `tokens` SHALL come only from priced root spans:
rows whose `parent_deployment` is null and whose `total_price` is not null. Spend SHALL be the sum of their
chain-inclusive `total_price`, and `requests` their number. Child spans and root spans without a price SHALL
contribute neither. `tokens` follows Prompt token totals, and `latestRequestAt` the priced root spans.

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

### Requirement: Daily series

`daily` SHALL have exactly one entry per UTC calendar date from the date of `period.from` to the date of `period.to`
inclusive. Entries SHALL be in ascending date order, with `date` formatted `YYYY-MM-DD`. A date without counted usage
SHALL appear with spend `0`, requests `0` and an empty `byModel`. Each entry's `byModel` SHALL use only the keys of the
top-level `byModel`, `other` and `unattributed` included, and SHALL omit keys that have zero spend and zero requests on
that date.

#### Scenario: Days without usage are zero-filled

- **GIVEN** a `week` window from Monday to Thursday, with usage only on Tuesday
- **WHEN** the history is returned
- **THEN** `daily` has four entries in date order, and Monday, Wednesday and Thursday each read
  `{ "spend": 0, "requests": 0, "byModel": {} }`

#### Scenario: A day with only failed calls is zero

- **GIVEN** a `week` window in which every root span of Wednesday failed or was refused, so none has a price
- **WHEN** the history is returned
- **THEN** Wednesday reads `{ "spend": 0, "requests": 0, "byModel": {} }`

#### Scenario: Empty usage

- **GIVEN** the caller has no priced root spans in the window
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
or the roots the user called (`root`, `root_nested`). Only counted rows SHALL make an entry, so a deployment or root
whose calls in the window all lack a price SHALL NOT be listed. When more named entries have usage, or in a root mode a
real root is named `other` or `unattributed` (Reserved names in a root breakdown), one entry `deployment: "other"`
SHALL follow with the remainder of spend and requests, and in a root mode `unattributed` comes last. The entries SHALL
sum to `totals`, up to rounding.

#### Scenario: More than ten deployments are folded into other

- **GIVEN** 12 root deployments with usage in the window
- **WHEN** the history is returned
- **THEN** `byModel` has 11 entries: the 10 highest-spend deployments, then `other` with the summed spend and requests
  of the remaining two, and each `daily[].byModel` uses those same keys

#### Scenario: Ten or fewer deployments have no other entry

- **GIVEN** 3 root deployments with usage in the window
- **WHEN** the history is returned
- **THEN** `byModel` has exactly 3 entries and no `other`

#### Scenario: A deployment with only failed calls is not listed

- **GIVEN** 10 root deployments with priced calls in the window, and an 11th whose root spans all failed
- **WHEN** the history is returned
- **THEN** `byModel` has exactly the 10 priced deployments and no `other`

#### Scenario: Daily other is the day's remainder

- **GIVEN** 12 root deployments with usage, and a day on which only the two lowest-ranked deployments were used
- **WHEN** the history is returned
- **THEN** that day's `byModel` is `{ "other": <that day's spend> }`

#### Scenario: A budget in model mode names the serving model

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=model`, and the user called alias `pro-tier`, whose paid calls `gpt-4o` served
- **WHEN** the caller requests that budget's history
- **THEN** `byModel` has an entry `gpt-4o` and none for `pro-tier`

### Requirement: Client breakdown

`byClient` SHALL be present only when the caller's view of ADAS exposes the client-identity enrichment
(`usage_client_identity.client_type`). It SHALL list `{ client, spend, requests }` per client type, ordered by spend
descending, from the counted rows only. Priced root spans without an enrichment value SHALL be reported as client
`unknown`. When the enrichment is unavailable, `byClient` SHALL be absent, not an empty list.

#### Scenario: Enrichment available

- **GIVEN** ADAS exposes `usage_client_identity.client_type` to the caller
- **WHEN** the history is returned
- **THEN** `byClient` is present, and its client values are ADAS's own labels (for example `chat`, `claudecode`,
  `dialcli`, `other`) or `unknown`

#### Scenario: A client with only failed calls is not listed

- **GIVEN** ADAS exposes the enrichment, and every root span of client `dialcli` in the window failed
- **WHEN** the history is returned
- **THEN** `byClient` has no `dialcli` entry

#### Scenario: Enrichment missing

- **GIVEN** ADAS does not expose `usage_client_identity.client_type` to the caller
- **WHEN** the history is returned
- **THEN** the body has no `byClient` key and every other field is unchanged

#### Scenario: Enrichment lookup fails but the core queries succeed

- **GIVEN** the totals, daily and model queries succeed, and the client-identity check or client query fails
- **WHEN** the history is returned
- **THEN** `available` is `true`, `byClient` is absent, and the failure is logged at `warn`

### Requirement: Latest counted request

An available body SHALL include `latestRequestAt` when the window has a counted row: the latest `request_time` among
the rows its `totals` count, in the same scope, as ISO-8601 UTC with milliseconds. A row without a price is not counted
and SHALL NOT set it. It SHALL be absent when no row is counted. It is the time of the latest counted request, not an
ingest watermark: rows ingested later can move it. It SHALL add no ADAS call.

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

### Requirement: Fixed server-side queries

Every ADAS query document SHALL be a constant defined in the BFF. Only the window bounds (typed timestamp literals),
for the per-day model and served-by queries the already-ranked deployment or root names (typed string literals in an
`in` list), and in budget scope the validated `costObject` and `policy` (string literals) vary. The breakdown mode
only selects among the constant documents. The own-rows predicate is part of every document and SHALL NOT vary. Every
document except the token totals SHALL carry the priced-row condition: the price column it sums compared `ne` with a
null literal. The BFF SHALL NOT build SQL, SHALL NOT use ADAS's SQL endpoint, and SHALL NOT forward any other browser
input into a query.

#### Scenario: Only bound values vary

- **WHEN** two requests for different periods are compared
- **THEN** their ADAS query documents differ only in the timestamp literal values

#### Scenario: Two users send identical documents

- **GIVEN** two different users request the same period at the same instant
- **WHEN** their ADAS query documents are compared
- **THEN** they are identical, because the caller is identified by ADAS from each request's token, not by the document

#### Scenario: The priced-row condition follows the scope

- **WHEN** the daily totals, model ranking, per-day model, client split, per-day without a root and served-by
  documents of a user-scope and a budget-scope request are inspected
- **THEN** each filter holds, after the window bounds, the own-rows predicate and the scope conjuncts, exactly one
  `{ "op": "ne", "args": [{ "type": "field", "name": <price> }, { "type": "value", "value_type": "null", "value": null }] }`
  whose `<price>` is `total_price` in user scope and `deployment_price` in budget scope, followed by any `in` list or
  root-null comparison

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
  `group_by` and ask for one row, carry no priced-row condition, and differ only in the scope conjuncts: none beside
  the own-rows predicate in user scope, the three budget predicates in budget scope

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
BFF SHALL log each unavailable outcome once per request: `warn` for `forbidden`, for a degraded `byClient` or
`tokens` and for a root breakdown without the `root_deployment` column, `error` for every other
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

### Requirement: Usage history narrowed to one budget

`GET /api/v1/user/usage/history` SHALL accept optional `costObject` and `policy` query parameters. When both are
present, every figure of an available response SHALL cover only the priced model calls that budget paid for: rows of
the window whose `budget_cost_object` equals `costObject`, whose `budget_policy` equals `policy`, whose
`budget_outcome` is `paid` and whose `deployment_price` is not null, at any depth of the call chain, with spend summed
from `deployment_price`. A paid row without a price, such as a call that failed after the budget check, SHALL count in
no figure except `tokens`. The response SHALL then include `budget` with the requested `costObject` and `policy` and
the configured `breakdown`, and `requests` SHALL count those model calls. Without the parameters, the queries and the
response SHALL be unchanged and SHALL NOT include `budget`. The values SHALL reach DIAL Analytics only as string
literals of the fixed structured queries.

#### Scenario: Budget narrowing

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN` is unset
- **WHEN** a signed-in caller requests `period=month&costObject=engineering&policy=policies/company/pro` and DIAL
  Analytics lists the budget columns
- **THEN** every query except the token totals filters the window by the three budget predicates and the priced-row
  condition on `deployment_price`, without the root-span predicate, and sums `deployment_price`; the token totals keep
  the three budget predicates only; and the body includes
  `budget: { costObject: "engineering", policy: "policies/company/pro", breakdown: "model" }`

#### Scenario: A paid call that failed is not counted

- **GIVEN** a model call the budget's check marked `paid` whose upstream then answered `503`, so its row has outcome
  `paid` and a null `deployment_price`, and one paid call with `deployment_price` 0.25
- **WHEN** the caller requests that budget's history
- **THEN** `totals` is `{ "spend": 0.25, "requests": 1 }`

#### Scenario: No budget requested

- **WHEN** the caller requests only `period`
- **THEN** the queries keep the root-span predicate and `total_price`, and the body has no `budget`

### Requirement: Budget parameters are validated together

The route SHALL answer `400` without any call to DIAL Analytics when only one of `costObject` and `policy` is present,
when either is empty or longer than 1024 characters, or when either is repeated.

#### Scenario: Cost object alone

- **WHEN** the caller requests `period=today&costObject=engineering`
- **THEN** the response is `400` and no request reaches DIAL Analytics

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

### Requirement: Own-rows predicate in every usage query

Every structured query the BFF sends to ADAS SHALL carry, as a top-level conjunct of its `filter`, the comparison of
the field `user_hash` with the `param` `caller.user_hash`, in user and budget scope alike, including the per-day model
query and the client split. The predicate SHALL apply to the `dial_usage_log` rows; joined enrichment fields SHALL
NOT replace or loosen it. The BFF SHALL NOT send a usage query without it.

#### Scenario: User scope

- **WHEN** a caller requests `period=week` with no budget
- **THEN** the daily totals, model ranking, per-day model and client split queries each filter on
  `{"op": "eq", "args": [{"type": "field", "name": "user_hash"}, {"type": "param", "name": "caller.user_hash"}]}`
  beside the window bounds, the root-span condition and the priced-row condition on `total_price`

#### Scenario: Budget scope

- **WHEN** a caller requests `period=month&costObject=engineering&policy=policies/company/pro`
- **THEN** every query filters on the own-rows comparison beside the window bounds and the three budget predicates,
  and every query except the token totals also on the priced-row condition on `deployment_price`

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

When ADAS answers `400` to the daily totals or model ranking query, the BFF SHALL answer `forbidden` and log one `warn`
line, without the token, naming both causes: an ADAS without query caller values (epam/ai-dial-analytics#86), and a
column policy hiding `user_hash`. It SHALL NOT send any usage query without the own-rows predicate, as a retry or as a
fallback.

#### Scenario: ADAS older than caller values

- **GIVEN** an ADAS that answers every query holding a `param` with `400`
- **WHEN** a caller requests `period=today`
- **THEN** the body is `{ "available": false, "reason": "forbidden" }`, and one `warn` log line names query caller
  values (ADAS 0.24, ai-dial-analytics#86) and a column policy hiding `user_hash` as the causes to check

#### Scenario: user_hash hidden by a column policy

- **GIVEN** a column policy hides `user_hash` from the caller, so ADAS answers every usage query with `400`
- **WHEN** the caller requests a period
- **THEN** the body is `{ "available": false, "reason": "forbidden" }` with the same `warn` line

#### Scenario: No unfiltered retry

- **GIVEN** ADAS answers `400` to the daily totals query
- **WHEN** the history request completes
- **THEN** every query document ADAS received carries the own-rows predicate, and no query is sent twice

#### Scenario: A rejected per-day query is a BFF defect

- **GIVEN** the daily totals and model ranking queries succeed and ADAS answers `400` to the per-day model query
- **WHEN** the history request completes
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, logged at `error`

#### Scenario: The optional client split alone is rejected

- **GIVEN** the required queries succeed and ADAS answers `400` to the client split query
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

### Requirement: Spend across all budgets

Each window's figures SHALL cover the caller's priced model calls that any budget paid for: rows of the window whose
`budget_outcome` is `paid` and whose `deployment_price` is not null, whatever their cost object and policy, at any
depth of a call chain. `spend` SHALL be the sum of their `deployment_price`. `requests` SHALL be their number. Rows
without an outcome, with another outcome, or paid but without a price SHALL count neither.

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
predicate, `budget_outcome = 'paid'` and `deployment_price IS NOT NULL` (`ne` against a null literal), with no cost
object, policy or root-span condition. It SHALL select the exact decimal text of `sum(deployment_price)` and
`count()`, group by nothing and ask for one row. Only the window's timestamp literals SHALL vary.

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
