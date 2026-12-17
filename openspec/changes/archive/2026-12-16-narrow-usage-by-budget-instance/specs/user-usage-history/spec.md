# Spec Delta

## ADDED Requirements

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
`budget_cost_object`. Empty SHALL be a null comparison on `dial_usage_log`, and null or `''` on `user_usage_hourly`.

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

- **WHEN** the documents of a request without `budget` are compared with those sent before this parameter existed
- **THEN** they are byte-identical on both sources and on the sessions route, and none names `budget_assignment`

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
read source", except that a rollup hiding only `budget_assignment` is logged at `debug`, not `warn`. No request without
`budget` SHALL require `budget_assignment`.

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

- **GIVEN** the caller's schema of `dial_usage_log` lists the session columns but not `budget_assignment`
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

## MODIFIED Requirements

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

### Requirement: Fixed usage queries

Every ADAS query document SHALL be a constant defined in the BFF. Only bound values SHALL vary, as typed literals: the
window bounds; the ranked names of the per-day model and served-by queries; the client names of the per-day client
query; the session ids of the sessions MCP count; and in budget scope the validated `costObject` and `policy`, or `budget`. The
breakdown mode, the read source and the caller's schema SHALL only select among the documents.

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

#### Scenario: Two budget instances send the same documents

- **WHEN** the documents of `budget=engineering/alice` and `budget=engineering/bob` for the same period and instant are
  compared
- **THEN** they differ only in the instance id literals

### Requirement: Usage sessions parameters

The route SHALL take exactly one of `period` (`today`, `week` or `month`) and `date` (a UTC calendar date written
`YYYY-MM-DD`, from the first day of the previous UTC month through the current UTC date, both read at the request
instant), and optionally one budget, as `budget` alone or as `costObject` with `policy`, each non-empty and at most
1024 characters, the budget rules of the history route. Both or neither of `period` and `date`, a missing, empty, repeated, unknown,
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

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?period=week&search=abc` (or `offset=100`)
- **THEN** the response status is `400` and no call to ADAS is made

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

### Requirement: Usage sessions available response shape

An available body SHALL have `available: true`, `period` (`{ name, from, to }` for a `period` request, `{ date, from,
to }` for a `date` request, never both `name` and `date`), `currency: "USD"`, `totals`,
`withoutSession`, `daily`, `sessions` and `truncated`; `budget` only in budget scope, `{ costObject, policy }` or `{ budget }` as the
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

### Requirement: Rows a session counts

The route SHALL count the caller's own rows of the window, at any depth of the call chain, that have a
`deployment_price` and a non-empty `usage_client_identity.client_session_id`. With a budget it SHALL also require
`budget_outcome = 'paid'` and that budget's `budget_cost_object` and `budget_policy` or, for `budget`, the rows of that
instance (Rows of one budget instance). It SHALL NOT select rows by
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

#### Scenario: Budget instance scope

- **GIVEN** assignment `engineering/alice` paid for a priced call of session `a` under policy `policies/company/pro` and,
  after the assignment was pointed at `policies/company/max`, for a priced call of session `b`, and assignment
  `engineering/bob` paid for a priced call of session `c`
- **WHEN** the caller requests `period=month&budget=engineering/alice`
- **THEN** the counted sessions are `a` and `b`
