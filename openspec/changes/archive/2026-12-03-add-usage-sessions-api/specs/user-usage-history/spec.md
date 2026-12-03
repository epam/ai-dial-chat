# Spec Delta

## ADDED Requirements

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

The route SHALL take the parameters of the history route, validated by the same rules: a required `period` of
`today`, `week` or `month`, and optionally `costObject` with `policy`, both or neither, each non-empty and at most
1024 characters. A missing, empty, repeated or unknown value, one budget parameter alone, or any other parameter
SHALL be rejected with `400` before any call to ADAS.

#### Scenario: Missing period is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: Cost object alone is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?period=today&costObject=engineering`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: Smuggled query input is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?period=week&search=abc` (or `offset=100`)
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: A repeated period is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?period=week&period=month`
- **THEN** the response status is `400` and no call to ADAS is made

### Requirement: Usage sessions window

The route SHALL use the window of "UTC calendar windows": from the start of the current UTC day, ISO week or month
to the request instant, half-open, with one `daily` entry per UTC date from the date of `period.from` to the date of
`period.to`. Every figure SHALL cover only the rows of that window.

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

### Requirement: Usage sessions available response shape

An available body SHALL have `available: true`, `period` `{ name, from, to }`, `currency: "USD"`, `totals`,
`withoutSession`, `daily`, `sessions` and `truncated`; `budget` `{ costObject, policy }` only in budget scope.
Instants SHALL be ISO-8601 UTC with milliseconds. Each `spend` SHALL be a JSON number rounded on its own to 6 decimal
places, half away from zero; every count a non-negative integer.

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
    { "date": "2026-11-30", "sessions": 1 },
    { "date": "2026-12-01", "sessions": 0 },
    { "date": "2026-12-02", "sessions": 2 }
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
  `sessions` is `[]`, `truncated` is `false`, and every `daily` entry reads `sessions: 0`

#### Scenario: Unavailable body

- **WHEN** the sessions are unavailable for any reason
- **THEN** the body is exactly `{ "available": false, "reason": <reason> }`

### Requirement: Rows a session counts

The route SHALL count the caller's own rows of the window, at any depth of the call chain, that have a
`deployment_price` and a non-empty `usage_client_identity.client_session_id`. With a budget it SHALL also require
that budget's `budget_cost_object`, `budget_policy` and `budget_outcome = 'paid'`. It SHALL NOT select rows by
`event_kind`, so Messages and Responses calls count while ADAS labels them `''`.

#### Scenario: A Claude Code session on the Messages API is counted

- **GIVEN** a Claude Code session whose priced `/anthropic/v1/messages` rows have `event_kind` `''`
  (epam/ai-dial-analytics#12) and a non-empty session id
- **WHEN** the sessions are returned
- **THEN** the session is listed and its rows count in `requests`, `spend` and `turns`

#### Scenario: An application chain counts its model calls

- **GIVEN** a chat turn to application `my-app` (root row, no `deployment_price`) that called `gpt-4o` twice
  (`deployment_price` 0.10 and 0.05), every row with the same conversation id
- **WHEN** the sessions are returned
- **THEN** that turn adds `1` to the session's `turns`, `2` to its `requests` and `0.15` to its `spend`, while the
  history counts it as one root request

#### Scenario: Rows without a price are not counted

- **GIVEN** a session whose rows include a failed call, a refused call, an MCP call, a route call and a
  `count_tokens` call, none with a `deployment_price`
- **WHEN** the sessions are returned
- **THEN** none of them adds to `turns`, `requests`, `spend`, `firstRequestAt` or `lastRequestAt`, and a session with
  only such rows is not listed

#### Scenario: Embedding calls count in spend

- **GIVEN** a chat session in which an application made a priced embedding call (`event_kind` `embedding`,
  `deployment_price` 0.002)
- **WHEN** the sessions are returned
- **THEN** that call adds `1` to `requests` and `0.002` to `spend`

#### Scenario: Budget scope

- **WHEN** a caller requests `period=week&costObject=engineering&policy=policies/company/pro`
- **THEN** the session page, totals and daily queries filter on the window, the own-rows predicate, the three budget
  predicates, the priced-row condition on `deployment_price` and, except the totals, the non-empty session id, and
  no root-span predicate

#### Scenario: A row the enrichment has not reached

- **GIVEN** a priced row ingested seconds ago, for which `usage_client_identity` has no row yet
- **WHEN** the sessions are returned
- **THEN** the row counts in `withoutSession` and in no session until the enrichment runs

### Requirement: What a session is

A session SHALL be the counted rows of the window that share one `client_session_id`. Its `id` SHALL be that value,
its `source` the largest `client_session_source` and its `client` the largest `client_type` over those rows, as the
ADAS `sessions` rollup takes them. An empty `client_type` SHALL read `unknown`. No sensitive column SHALL be read.

#### Scenario: A chat conversation and a harness session are told apart

- **GIVEN** one session with `client_session_source` `chat_id` and one with `x-claude-code-session-id`
- **WHEN** the sessions are returned
- **THEN** their `source` values are `chat_id` and `x-claude-code-session-id`, and their `client` values are ADAS's
  labels (for example `chat` and `claudecode`)

#### Scenario: Hops labelled two ways

- **GIVEN** one session id whose rows are labelled `chat` and `claudecode`
- **WHEN** the sessions are returned
- **THEN** the session is listed once with `client` `claudecode`

#### Scenario: No personal data is read

- **WHEN** any sessions query is sent
- **THEN** it names no email, display name, preferred username, user reference or payload column

### Requirement: Session figures

Each session SHALL carry `firstRequestAt` and `lastRequestAt` (the earliest and latest `request_time` of its counted
rows in the window, truncated to milliseconds), `turns` (distinct `trace_id`), `requests` (counted rows) and `spend`
(sum of `deployment_price`). The route SHALL NOT compute a duration.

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

When the caller's schema lists `prompt_tokens`, `cached_prompt_tokens` and `event_kind`, each session SHALL carry
`promptTokens` and `cachedPromptTokens`: the sums of those columns over its counted rows other than
`event_kind = 'embedding'`, a NULL counter as zero. Otherwise both SHALL be absent on every session, with one `warn`.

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

#### Scenario: Token columns hidden by an allowlist

- **GIVEN** the caller's `*` grant on `dial_usage_log` has a `columns` allowlist without `cached_prompt_tokens`
- **WHEN** the caller requests `period=week`
- **THEN** no query names a token column, no session has `promptTokens` or `cachedPromptTokens`, every other field
  is unchanged, and one `warn` line names `cached_prompt_tokens` and the period

### Requirement: Session MCP calls

When the caller's schema lists `event_kind`, each listed session SHALL carry `mcpCalls`: the number of the caller's
own rows of the window with `event_kind = 'mcp'` and that session id, whatever their budget or price. A failed or
malformed MCP query SHALL omit `mcpCalls` on every session, with one `warn`, and change nothing else.

#### Scenario: Tool calls of a listed session

- **GIVEN** a listed session with 14 MCP rows in the window and another listed session with none
- **WHEN** the sessions are returned
- **THEN** they read `mcpCalls: 14` and `mcpCalls: 0`

#### Scenario: Tool calls in budget scope are not narrowed

- **GIVEN** a budget request, and a listed session with 3 MCP rows, which carry no budget
- **WHEN** the sessions are returned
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

- **GIVEN** the caller's schema does not list `event_kind`
- **WHEN** the sessions are returned
- **THEN** no MCP query is sent, no session has `mcpCalls`, and one `warn` line names `event_kind`

### Requirement: Session page and truncation

`sessions` SHALL hold at most the 100 sessions with the latest `lastRequestAt`, ordered by `lastRequestAt`
descending, then by `id` ascending. `truncated` SHALL be `true` exactly when the window has more sessions than the
page holds. The route SHALL take no search, sort or offset input.

#### Scenario: More sessions than the page

- **GIVEN** 140 sessions in the window
- **WHEN** the sessions are returned
- **THEN** `sessions` has the 100 with the latest `lastRequestAt`, `truncated` is `true`, and `totals.sessions` is
  `140`

#### Scenario: Exactly a page

- **GIVEN** 100 sessions in the window
- **WHEN** the sessions are returned
- **THEN** `sessions` has 100 entries and `truncated` is `false`

#### Scenario: Equal last request times

- **GIVEN** two sessions whose `lastRequestAt` is the same instant, with ids `b` and `a`
- **WHEN** the sessions are returned
- **THEN** `a` is listed before `b`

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

`daily` SHALL have exactly one entry per UTC date of the window, ascending, each `{ date, sessions }` with `date` as
`YYYY-MM-DD` and `sessions` the number of distinct session ids with a counted row on that date. A date without one
SHALL read `sessions: 0`. A session active on two dates SHALL count on both.

#### Scenario: Days without sessions are zero-filled

- **GIVEN** a `week` window from Monday to Wednesday with sessions only on Monday and Wednesday
- **WHEN** the sessions are returned
- **THEN** `daily` has three entries in date order and Tuesday reads `{ "date": <Tuesday>, "sessions": 0 }`

#### Scenario: A session across midnight

- **GIVEN** one session with counted rows at `2026-12-01T23:50:00.000Z` and `2026-12-02T00:10:00.000Z`
- **WHEN** the sessions are returned
- **THEN** both dates read `sessions: 1`, and `totals.sessions` is `1`

#### Scenario: A malformed day cell

- **GIVEN** a daily row whose day is outside the window or whose count is not a count
- **WHEN** the sessions are built
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`

### Requirement: Usage sessions need the session columns

Before any usage query the route SHALL read the caller's schema of `dial_usage_log`. Unless it lists
`usage_client_identity.client_session_id`, `usage_client_identity.client_session_source`,
`usage_client_identity.client_type` and `trace_id`, the route SHALL answer `sessions_unsupported`, run no query, and
log one `warn` naming the missing columns.

#### Scenario: No recommended catalog

- **GIVEN** ADAS without the recommended catalog's `usage_client_identity` enrichment, or a caller whose view does not
  list it
- **WHEN** the client requests `period=week`
- **THEN** the body is `{ "available": false, "reason": "sessions_unsupported" }` and no query is executed

#### Scenario: trace_id hidden by an allowlist

- **GIVEN** the caller's schema lists the enrichment fields but not `trace_id`
- **WHEN** the client requests `period=week`
- **THEN** the body is `{ "available": false, "reason": "sessions_unsupported" }`, and the `warn` line names
  `trace_id`

#### Scenario: Budget without budget columns

- **GIVEN** the caller's schema lists the session columns but not `budget_cost_object`, `budget_policy` and
  `budget_outcome`
- **WHEN** the client requests a budget's sessions
- **THEN** the body is `{ "available": false, "reason": "budget_unsupported" }` and no query is executed

#### Scenario: Missing session columns are reported first

- **GIVEN** the caller's schema lists neither the session columns nor the budget columns
- **WHEN** the client requests a budget's sessions
- **THEN** the body is `{ "available": false, "reason": "sessions_unsupported" }`

#### Scenario: A failed schema read

- **WHEN** ADAS answers the schema read with `403` or `404` (or with `502`)
- **THEN** the body is `{ "available": false, "reason": "forbidden" }`, logged at `warn` with the grant hint (or
  `{ "available": false, "reason": "unavailable" }`, logged at `error`), and no query is executed

### Requirement: Usage sessions unavailable states

The route SHALL use the reasons of "Unavailable states": `not_configured` when `ANALYTICS_URL` is unset, with no
outbound call; `forbidden` for `401`, `403` or `404` to a required query, or `400` to one (an ADAS that cannot run
the own-rows filter), never retried without it; `unavailable` for a timeout, a network error, a `5xx` or any other
unexpected response.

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

### Requirement: Usage sessions fixed queries

The route SHALL send only constant documents: the session page (with or without the two token sums, by the schema),
the window totals grouped by whether a row has a session id, the per-day distinct sessions, and the MCP count of the
listed sessions. Each carries the own-rows predicate right after the window bounds.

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

#### Scenario: The MCP count document

- **GIVEN** a page that lists sessions `a` and `b`
- **WHEN** the MCP count query is sent
- **THEN** its filter is the window bounds, the own-rows predicate, `event_kind = 'mcp'` and the session id `in`
  `['a', 'b']`, with no budget and no price conjunct; it groups by the session id, counts rows and asks for at most
  100 rows

#### Scenario: Only bound values vary

- **WHEN** the documents of two requests for different periods, or of two users at the same instant, are compared
- **THEN** they differ only in the timestamp literals, and in budget scope in the cost object and policy literals;
  the MCP document also in the session ids the page returned

### Requirement: Usage sessions bounded work

Each ADAS call SHALL be aborted after `ANALYTICS_TIMEOUT_MS`. A sessions request SHALL make no retries and at most
five ADAS calls in three sequential steps: the schema read; the page, totals and daily queries together; then the MCP
count. Pages SHALL be bounded: 101 session rows, 2 totals rows, 31 daily rows and 100 MCP rows.

#### Scenario: Five calls in three steps

- **GIVEN** a caller's schema that lists the session, token and `event_kind` columns, and sessions in the window
- **WHEN** the client requests `period=month`
- **THEN** ADAS receives the schema read, then the page, totals and daily queries (each sent before the first is
  answered), then the MCP count, and no other request

#### Scenario: No MCP call without event_kind

- **GIVEN** a caller's schema without `event_kind`
- **WHEN** the client requests `period=month`
- **THEN** the request makes exactly four ADAS calls in two steps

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

The route SHALL have operationId `getUserUsageSessions`, tag `user`, a query DTO whose `period` uses the named enum
`UsageHistoryPeriod`, and the response DTO `UserUsageSessionsResponseDto`, in which `available` is required and
`reason` uses the new named enum `UsageSessionsUnavailableReason`. It SHALL document `200`, `400` and `401`.

#### Scenario: Generated client exposes the operation

- **WHEN** `npm run openapi` regenerates the client
- **THEN** the generated `UserApi` has `getUserUsageSessions` taking `period` and the optional `costObject` and
  `policy`, returning a typed `UserUsageSessionsResponseDto` with no `any` in the endpoint signature

#### Scenario: The other usage operations are unchanged

- **WHEN** the regenerated OpenAPI document is compared with the previous one
- **THEN** `getUserUsageHistory`, `getUserUsageTotals`, their DTO schemas and `UsageHistoryUnavailableReason` are
  byte-identical, and `UsageSessionsUnavailableReason` lists `not_configured`, `unavailable`, `forbidden`,
  `budget_unsupported` and `sessions_unsupported`

#### Scenario: No frontend caller

- **WHEN** this capability ships
- **THEN** `apps/chat` calls neither the operation nor the route; the first UI consumer adds its own server-api
  wrapper

### Requirement: Usage sessions exposure and observability

The route SHALL NOT be gated by `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES`; only `ANALYTICS_URL` enables it. It
SHALL log each unavailable outcome once: `warn` for `forbidden`, `budget_unsupported`, `sessions_unsupported` and an
omitted optional field, `error` for `unavailable`, with the period and ADAS status, never the token or row values.

#### Scenario: Unavailable outcome is logged

- **GIVEN** ADAS answers `502` to the session page query
- **WHEN** a sessions request completes
- **THEN** one `error` log line names the ADAS status and the period, and contains neither the token nor any session
  id

#### Scenario: No UI surface

- **WHEN** this capability ships
- **THEN** it adds no user-visible string, i18n key, RTL behavior, accessibility surface, metric or environment
  variable

## MODIFIED Requirements

### Requirement: Fixed server-side queries

Every ADAS query document SHALL be a constant defined in the BFF. Only the window bounds (typed timestamp literals),
for the per-day model and served-by queries the already-ranked deployment or root names, and for the sessions MCP
count the session ids the session page returned (typed string literals in an `in` list), and in budget scope the
validated `costObject` and `policy` (string literals) vary. The breakdown mode and the caller's schema only select
among the constant documents. The own-rows predicate is part of every document and SHALL NOT vary. Every document
except the token totals and the sessions MCP count SHALL carry the priced-row condition: the price column it sums
compared `ne` with a null literal. The BFF SHALL NOT build SQL, SHALL NOT use ADAS's SQL endpoint, and SHALL NOT
forward any other browser input into a query.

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

#### Scenario: The sessions documents price on deployment_price in both scopes

- **WHEN** the session page, totals and daily documents of a user-scope and a budget-scope sessions request are
  inspected
- **THEN** each filter holds, after the window bounds, the own-rows predicate and the scope conjuncts (none in user
  scope, the three budget predicates in budget scope), exactly one priced-row condition on `deployment_price`, and no
  root-span predicate; the MCP count holds `event_kind = 'mcp'` and the `in` list of session ids instead
