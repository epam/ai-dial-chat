# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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

### Requirement: Usage sessions bounded work

Each ADAS call SHALL be aborted after `ANALYTICS_TIMEOUT_MS`. A sessions request SHALL make no retries and at most ten
ADAS calls in three sequential steps: the schema read; the page, totals and daily queries together; then the MCP count
and the day-bounds reads together, at most 4 calls in flight at once (Concurrent ADAS calls per request). Pages SHALL be
bounded: 101 session rows, 2 totals rows, 31 daily rows, 1000 rows per day-bounds read with at most 5 such reads, and
100 MCP rows.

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
