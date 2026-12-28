## ADDED Requirements

### Requirement: Usage sessions read source

Before any other ADAS call, the sessions route SHALL read the caller's schema of `user_sessions_daily`. When it lists
every column the request requires (Sessions rollup columns), the request SHALL read that rollup and never
`dial_usage_log`. Otherwise it SHALL read `dial_usage_log` as the other sessions requirements state. The source is chosen
per request.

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

On the rollup the route SHALL send only constant documents on `user_sessions_daily`: the page, the totals, the (day,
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
  and asks for at most 100 rows

#### Scenario: The rollup goldens

- **WHEN** the rollup sessions documents of a period and a date, in user scope and for both ways of naming a budget, are
  built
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

The same calls SHALL give the same sessions, totals, `withoutSession`, daily series and MCP counts on both sources, except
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

### Requirement: Root client in the rollup's client breakdown

On the rollup path, when the caller's schema of `user_usage_hourly` lists `root_client_type`, the history's `byClient` and
`daily[].byClient` SHALL group by it, so a nested call counts under the client that started the request. Otherwise they
SHALL group by `client_type`. The column SHALL NOT choose the source.

#### Scenario: A nested call counts under the root's client

- **GIVEN** a chat request whose nested model call the enrichment labels `claudecode`, and a schema of
  `user_usage_hourly` that lists `root_client_type`
- **WHEN** the whole history is returned from the rollup
- **THEN** that call's spend counts under `chat` in `byClient` and in its day's `byClient`

#### Scenario: Without the root client column

- **GIVEN** a schema of `user_usage_hourly` that lists `client_type` but not `root_client_type`
- **WHEN** the history is returned from the rollup
- **THEN** its client documents group by `client_type` and equal today's golden documents byte for byte

#### Scenario: Only the root client column

- **GIVEN** a schema of `user_usage_hourly` that lists `root_client_type` but not `client_type`
- **WHEN** the history is returned from the rollup
- **THEN** `byClient` is present, grouped by `root_client_type`

### Requirement: Usage sessions bounded calls

Each ADAS call SHALL be aborted after `ANALYTICS_TIMEOUT_MS`. A sessions request SHALL make no retries and at most eleven
ADAS calls in four sequential steps, at most 4 in flight at once (Concurrent ADAS calls per request). Pages SHALL be
bounded: 101 session rows, 2 totals rows, 31 daily rows, 1000 rows per day-bounds read with at most 5 ranges, and 100
MCP rows.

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

## MODIFIED Requirements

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

### Requirement: Rows a session counts

The route SHALL count the caller's own rows of the window, at any depth of the call chain, with a non-empty session id
that are model calls: on the log a row with a `deployment_price`, or a `budget_outcome`, or a failed `llm_call` or
`embedding` call outside `applications/`; on the rollup the rows with `model_calls` above zero. With a budget it SHALL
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
  refused (`budget_outcome` `exhausted`)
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

- **GIVEN** a budget's sessions read from the log, and a caller's schema that does not list `event_kind`
- **WHEN** the sessions are returned
- **THEN** no MCP query is sent, no session has `mcpCalls` or the token fields, and one `warn` line names
  `event_kind` once; without a budget the answer is `sessions_unsupported` (Usage sessions need the session columns)

#### Scenario: mcp_method hidden

- **GIVEN** the request reads the log, and the caller's schema lists the token columns and `event_kind` but not
  `mcp_method`
- **WHEN** the sessions are returned
- **THEN** no MCP query is sent, no session has `mcpCalls`, every session keeps `promptTokens`, and one `warn` line
  names `mcp_method`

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

On the log path, before any usage query the route SHALL read the caller's schema of `dial_usage_log`. Unless it lists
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

### Requirement: Usage sessions fixed queries

On the log the route SHALL send only constant documents: the session page (with or without the two token sums, by the
schema),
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
  rows and asks for at most 100 rows

#### Scenario: Only bound values vary

- **WHEN** the documents of two requests for different periods, or of two users at the same instant, are compared
- **THEN** they differ only in the timestamp literals, and in budget scope in the cost object and policy literals;
  the MCP document also in the session ids the page returned

### Requirement: Row conditions of the log documents

Of the `dial_usage_log` documents, only the token totals SHALL carry the priced-row condition, `deployment_price` `ne`
a null literal, as a conjunct of their own; the user-scope sessions documents other than the MCP count carry it as the
first branch of their model-call condition (Rows a session counts). The whole history's other documents SHALL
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

## REMOVED Requirements

### Requirement: Usage sessions bounded work

**Reason**: Every sessions request now reads the schema of `user_sessions_daily` first, so the log path takes four steps
and the rollup path has its own call pattern; the old three-step scenarios no longer hold.
**Migration**: Replaced by "Usage sessions bounded calls", which keeps the timeout, the no-retry rule, the cap of four
calls in flight and the page bounds.

### Requirement: Usage sessions of one day are bounded

**Reason**: Its call count assumed the log path's three steps.
**Migration**: Replaced by "Usage sessions of one day make bounded calls", which keeps the same documents and the
`unavailable` answer for a date that fills a page.
