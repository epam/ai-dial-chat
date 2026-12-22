# Spec Delta

## MODIFIED Requirements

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

### Requirement: Same sessions on both sources

The same calls SHALL give the same sessions, pages, totals, `withoutSession`, daily series and MCP counts on both
sources, except
the session times (Sessions rollup figures), a session's `client`, and priced calls the rollup does not count (Priced
calls outside the rollup's model calls).

#### Scenario: Equal bodies on both sources

- **GIVEN** one set of calls with sessions over two days and two budgets, failed and refused calls, MCP calls, calls
  without a session, a budget without an assignment and a budget whose policy changed, all ingested on ADAS 0.24.0 or
  later, and model calls at the first and last instant of each row
- **WHEN** the sessions of the month are read from the log and from the rollup, in user scope and for each budget
- **THEN** the two bodies are equal, field by field, apart from `client`

#### Scenario: A session with only MCP calls

- **GIVEN** a session whose only calls in the window are MCP tool calls
- **WHEN** the sessions are returned from either source
- **THEN** the session is not listed, and its MCP calls count in no figure

#### Scenario: Equal pages on both sources

- **GIVEN** the calls of "Equal bodies on both sources", spread over 250 sessions
- **WHEN** the client walks the month from the log and from the rollup with the same `sort` and `limit`
- **THEN** both walks list the same session ids on the same pages in the same order, for every sort

### Requirement: Usage sessions need the session columns

On the log path, before any usage query a first page (a request without `cursor`) SHALL read the caller's schema of
`dial_usage_log`; a later page SHALL read no schema and keep the first page's fields (Later session pages). Unless it lists
`usage_client_identity.client_session_id`, `usage_client_identity.client_session_source`,
`usage_client_identity.client_type`, `trace_id` and `deployment_price`, and in user scope also `event_kind`, `success`,
`deployment` and `budget_outcome`, the route SHALL answer `sessions_unsupported`, run no query, and log one `warn` naming
the missing columns.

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
- **THEN** the body is `{ "available": false, "reason": "sessions_unsupported" }`, no query is sent, and the `warn`
  line names `success`

#### Scenario: event_kind hidden

- **GIVEN** the request reads the log, and the caller's schema does not list `event_kind`
- **WHEN** the client requests `period=week`
- **THEN** the body is `{ "available": false, "reason": "sessions_unsupported" }`, and the `warn` line names
  `event_kind` once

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

## ADDED Requirements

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
optional fields and window end, and the scope it belongs to: the span, the window start, the budget as named, and the
sort. A cursor sent with another span, window start, budget or sort, or one whose key does not fit the sort, SHALL be
a `400`.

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

#### Scenario: A failed MCP count on a later page

- **GIVEN** a later page whose MCP count is answered with `503`
- **WHEN** the page is returned
- **THEN** it is available, its sessions have no `mcpCalls`, and one `warn` line says the MCP calls were omitted

#### Scenario: Pages of an empty rest

- **GIVEN** a cursor after which the window no longer holds a session in the requested order, because the sessions
  after it have since moved in front of it
- **WHEN** the client requests the next page
- **THEN** `sessions` is `[]`, `truncated` is `false`, there is no `nextCursor`, and no MCP count is sent
