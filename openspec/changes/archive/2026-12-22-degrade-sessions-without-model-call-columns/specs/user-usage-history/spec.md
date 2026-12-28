## ADDED Requirements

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

## MODIFIED Requirements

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

