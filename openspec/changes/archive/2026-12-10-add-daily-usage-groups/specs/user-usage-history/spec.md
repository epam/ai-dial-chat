# Spec Delta

## ADDED Requirements

### Requirement: Daily client split

When `byClient` is present, every `daily` entry SHALL carry `byClient`: that UTC date's spend per client over the
client breakdown's rows. With at most 10 clients the keys SHALL be the `byClient` names. Otherwise they SHALL be the
first 10 names other than `other`, plus `other`: that date's spend minus the listed clients'. A key with zero spend
and zero requests on that date SHALL be omitted.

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

- **GIVEN** a session whose last row on a date has no `deployment_price`, or in budget scope was not paid by the
  budget
- **WHEN** the sessions are returned
- **THEN** that date's span of the session ends at its last counted row

### Requirement: Time in sessions is read in ranges of whole days

The BFF SHALL read each date's first and last request per session after the daily series, in consecutive ranges of
whole UTC dates packed from it, each with fewer than 1000 (date, session) pairs and read whole as one page of at most
1000 rows, never by offset; none without sessions, at most 5. It SHALL answer `unavailable`, never a partial
`durationMs`, when the pairs do not fit or a range comes back full.

#### Scenario: One range for an ordinary month

- **GIVEN** a `month` window with 600 (date, session) pairs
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

### Requirement: Generated client types the daily groups

The history's `UsageHistoryDailyEntryDto` SHALL document an optional `byClient` record of numbers. The sessions'
`UsageSessionsDailyEntryDto` SHALL document a required integer `durationMs` with minimum `0`. Both SHALL reach the
generated client, and no operation, parameter, reason enum or other schema SHALL change.

#### Scenario: Regenerated client

- **WHEN** `npm run openapi` regenerates the client
- **THEN** `UsageHistoryDailyEntryDto` has `byClient?: { [key: string]: number }`, `UsageSessionsDailyEntryDto` has
  `durationMs: number`, and `getUserUsageHistory` and `getUserUsageSessions` keep their parameters and return types

#### Scenario: Other schemas unchanged

- **WHEN** the regenerated OpenAPI document is compared with the previous one
- **THEN** the only differences are those two properties, and `getUserUsageTotals`, its DTO schemas and both reason
  enums are byte-identical

## MODIFIED Requirements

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

### Requirement: Daily series

`daily` SHALL have exactly one entry per UTC calendar date from the date of `period.from` to the date of `period.to`
inclusive. Entries SHALL be in ascending date order, with `date` formatted `YYYY-MM-DD`. A date without counted usage
SHALL appear with spend `0`, requests `0` and an empty `byModel`. Each entry's `byModel` SHALL use only the keys of the
top-level `byModel`, `other` and `unattributed` included, and SHALL omit keys that have zero spend and zero requests on
that date.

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

#### Scenario: A day with only failed calls is zero

- **GIVEN** a `week` window in which every root span of Wednesday failed or was refused, so none has a price
- **WHEN** the history is returned
- **THEN** Wednesday reads `{ "spend": 0, "requests": 0, "byModel": {} }`, and its `byClient`, when present, is `{}`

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

### Requirement: Client breakdown

`byClient` SHALL be present only when the caller's view of ADAS exposes the client-identity enrichment
(`usage_client_identity.client_type`) and the client split and per-day client split were both read. It SHALL list
`{ client, spend, requests }` per client type, ordered by spend descending, from the counted rows only. Priced root
spans without an enrichment value SHALL be reported as client `unknown`. Otherwise `byClient` SHALL be absent, not an
empty list, on the body and every `daily` entry.

#### Scenario: Enrichment available

- **GIVEN** ADAS exposes `usage_client_identity.client_type` to the caller
- **WHEN** the history is returned
- **THEN** `byClient` is present, and its client values are ADAS's own labels (for example `chat`, `claudecode`,
  `dialcli`, `other`) or `unknown`

#### Scenario: A client with only failed calls is not listed

- **GIVEN** ADAS exposes the enrichment, and every root span of client `dialcli` in the window failed
- **WHEN** the history is returned
- **THEN** `byClient` has no `dialcli` entry, and no `daily[].byClient` has a `dialcli` key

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

### Requirement: Fixed server-side queries

Every ADAS query document SHALL be a constant defined in the BFF. Only the window bounds (typed timestamp literals),
for the per-day model and served-by queries the already-ranked deployment or root names, for the per-day client query
the client names the client split returned, for the sessions MCP count the session ids the session page returned
(typed string literals in an `in` list), and in budget scope the
validated `costObject` and `policy` (string literals) vary. The breakdown mode and the caller's schema only select
among the constant documents. The own-rows predicate is part of every document and SHALL NOT vary. Every document
except the sessions MCP count SHALL carry the priced-row condition, compared `ne` with a null literal: the price
column it sums, or `deployment_price` for the token totals. The BFF SHALL NOT build SQL, SHALL NOT use ADAS's SQL
endpoint, and SHALL NOT forward any other browser input into a query.

#### Scenario: Only bound values vary

- **WHEN** two requests for different periods are compared
- **THEN** their ADAS query documents differ only in the timestamp literal values

#### Scenario: Two users send identical documents

- **GIVEN** two different users request the same period at the same instant
- **WHEN** their ADAS query documents are compared
- **THEN** they are identical, because the caller is identified by ADAS from each request's token, not by the document

#### Scenario: The priced-row condition follows the scope

- **WHEN** the daily totals, model ranking, per-day model, client split, per-day client, per-day without a root and
  served-by documents of a user-scope and a budget-scope request are inspected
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
- **THEN** its document compares `root_deployment` with a null literal and holds no name, and no query uses a
  function to replace a null root

#### Scenario: Only root modes name the root column

- **WHEN** the documents of `model` and of a root mode are compared for the same budget and period
- **THEN** only the root mode's documents name `root_deployment`, and the daily totals, client split, per-day client
  and token totals documents are identical in both

#### Scenario: The latest counted request is a constant column of the daily totals

- **WHEN** the daily totals documents of two requests for different periods, scopes or breakdown modes are compared
- **THEN** each selects the same `to_string(max(request_time))` column beside the day, spend and request columns, and
  they differ only as the daily totals documents did before that column existed

#### Scenario: The token totals document is constant

- **WHEN** the token totals documents of a user-scope and a budget-scope request for the same period are compared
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

Each ADAS call SHALL be aborted after `ANALYTICS_TIMEOUT_MS` (default `10000`). A user request SHALL make no retries
and at most seven ADAS calls (eight with `root`, nine with `root_nested`), in at most three sequential steps. Each
query SHALL request a bounded page: at most 31 daily rows, at most 310 per-day model rows, at most 1000 model rows, at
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
- **THEN** the request makes at most nine ADAS calls in three sequential steps: the schema read; the daily totals,
  ranking, client split and token totals; then the per-day split of the 10 top roots, the per-day rows without a
  root, the served-by rows of the 10 top roots and the per-day client split

#### Scenario: User scope work is bounded

- **GIVEN** a caller's schema that lists the client-identity enrichment and the token columns, and usage in the window
- **WHEN** the caller requests `period=month` without a budget
- **THEN** the request makes exactly seven ADAS calls in three sequential steps: the schema read; the daily totals,
  ranking, client split and token totals; then the per-day model split and the per-day client split

#### Scenario: Root work is bounded

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=root`, the same schema plus the budget and root columns, and a ranking that
  lists rows without a root
- **WHEN** the caller requests a budget's history
- **THEN** the request makes at most eight ADAS calls in three sequential steps, the token totals query among those of
  the second step

#### Scenario: No token query without the token columns

- **GIVEN** a caller's schema without `cached_prompt_tokens`
- **WHEN** the caller requests `period=month` without a budget
- **THEN** no token totals query is sent, and the request makes at most six ADAS calls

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

### Requirement: Usage sessions available response shape

An available body SHALL have `available: true`, `period` `{ name, from, to }`, `currency: "USD"`, `totals`,
`withoutSession`, `daily`, `sessions` and `truncated`; `budget` `{ costObject, policy }` only in budget scope.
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

### Requirement: Usage sessions unavailable states

The route SHALL use the reasons of "Unavailable states": `not_configured` when `ANALYTICS_URL` is unset, with no
outbound call; `forbidden` for `401`, `403` or `404` to a required query, or `400` to one (an ADAS that cannot run
the own-rows filter), never retried without it; `unavailable` for a timeout, a network error, a `5xx`, a window with
more (date, session) pairs than the day-bounds reads hold, or any other unexpected response.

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

### Requirement: Usage sessions fixed queries

The route SHALL send only constant documents: the session page (with or without the two token sums, by the schema),
the window totals grouped by whether a row has a session id, the per-day distinct sessions, the per-day first and last
request of each session for ranges of whole days, and the MCP count of the listed sessions. Each carries the own-rows predicate
right after the window bounds.

#### Scenario: The session page document

- **GIVEN** the window `2026-11-30T00:00:00.000Z` to `2026-12-02T10:00:00.000Z`, no budget, and a schema without the
  token columns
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
      { "op": "ne", "args": [{ "type": "field", "name": "deployment_price" }, { "type": "value", "value_type": "null", "value": null }] },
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
  `sum(if(equals(event_kind, 'embedding'), 0, prompt_tokens))` as `usage_prompt_tokens` and the same over
  `cached_prompt_tokens` as `usage_cached_tokens`, and is otherwise identical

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

#### Scenario: The MCP count document

- **GIVEN** a page that lists sessions `a` and `b`
- **WHEN** the MCP count query is sent
- **THEN** its filter is the window bounds, the own-rows predicate, `event_kind = 'mcp'`, `mcp_method = 'tools/call'`
  and the session id `in` `['a', 'b']`, with no budget and no price conjunct; it groups by the session id, counts
  rows and asks for at most 100 rows

#### Scenario: Only bound values vary

- **WHEN** the documents of two requests for different periods, or of two users at the same instant, are compared
- **THEN** they differ only in the timestamp literals, and in budget scope in the cost object and policy literals;
  the MCP document also in the session ids the page returned

### Requirement: Usage sessions bounded work

Each ADAS call SHALL be aborted after `ANALYTICS_TIMEOUT_MS`. A sessions request SHALL make no retries and at most ten
ADAS calls in three sequential steps: the schema read; the page, totals and daily queries together; then the MCP count
and the day-bounds reads together. Pages SHALL be bounded: 101 session rows, 2 totals rows, 31 daily rows, 1000 rows
per day-bounds read with at most 5 such reads, and 100 MCP rows.

#### Scenario: Five calls in three steps

- **GIVEN** a caller's schema that lists the session, token and `event_kind` columns but not `mcp_method`, sessions in
  the window, and fewer than 1000 (date, session) pairs
- **WHEN** the client requests `period=month`
- **THEN** ADAS receives the schema read, then the page, totals and daily queries (each sent before the first is
  answered), then one day-bounds read, and no other request

#### Scenario: Six calls in three steps

- **GIVEN** a caller's schema that lists the session, token, `event_kind` and `mcp_method` columns, sessions in the
  window, and fewer than 1000 (date, session) pairs
- **WHEN** the client requests `period=month`
- **THEN** ADAS receives the schema read, then the page, totals and daily queries, then the MCP count and one
  day-bounds read (each sent before the first is answered), and no other request

#### Scenario: No MCP call without its columns

- **GIVEN** a caller's schema without `event_kind` or without `mcp_method`, and no session in the window
- **WHEN** the client requests `period=month`
- **THEN** the request makes exactly four ADAS calls in two steps
