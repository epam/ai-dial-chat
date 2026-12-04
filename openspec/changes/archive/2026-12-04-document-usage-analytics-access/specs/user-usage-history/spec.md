# Spec Delta

## MODIFIED Requirements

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
- **THEN** one `warn` log line names `root_deployment`, DIAL Analytics 0.24, `root_nested` and the period, and no
  `error` line is logged

#### Scenario: No UI surface

- **WHEN** this capability ships
- **THEN** it adds no user-visible string, i18n key, RTL behavior or accessibility surface. Those belong to the first
  UI consumer.

### Requirement: Budget narrowing unsupported by DIAL Analytics

The route SHALL answer `200` with `available: false` and reason `budget_unsupported`, run no usage query, and
log the cause at `warn`, when a budget is requested and the caller's schema of `dial_usage_log` does not list
`budget_cost_object`, `budget_policy` and `budget_outcome`. A failed schema read SHALL answer `forbidden` for
`401`/`403`/`404` (a `404` is a caller without the `get` grant on the table) and `unavailable` otherwise.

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

### Requirement: ADAS that cannot run the own-rows filter is refused

When ADAS answers `400` to the daily totals or model ranking query, the BFF SHALL answer `forbidden` and log one `warn`
line, without the token, naming both causes: an ADAS older than 0.23.3, without query caller values
(epam/ai-dial-analytics#86, #94), and a column policy hiding `user_hash` or another column the query reads. It SHALL
NOT send any usage query without the own-rows predicate, as a retry or as a fallback.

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

- **GIVEN** the daily totals and model ranking queries succeed and ADAS answers `400` to the per-day model query
- **WHEN** the history request completes
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, logged at `error`

#### Scenario: The optional client split alone is rejected

- **GIVEN** the required queries succeed and ADAS answers `400` to the client split query
- **WHEN** the history is returned
- **THEN** `available` is `true`, `byClient` is absent, and the failure is logged at `warn`

### Requirement: Spend totals require the budget columns

Before any usage query the route SHALL read the caller's schema of `dial_usage_log`. When it lacks `budget_outcome`
or `deployment_price`, the only columns its queries read beyond the window and own-rows columns, it SHALL answer
`budget_unsupported`, send no usage query and log one `warn` naming them. A schema read answered `401`, `403` or `404`
SHALL answer `forbidden` with the grant hint at `warn`, any other failed read `unavailable`, with no usage query.

#### Scenario: ADAS without budget columns

- **GIVEN** the caller's schema of `dial_usage_log` lists no budget columns
- **WHEN** the client requests `period=month`
- **THEN** the body is `{ "available": false, "reason": "budget_unsupported" }` and no query is executed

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

### Requirement: What a session is

A session SHALL be the counted rows of the window that share one `client_session_id`. Its `id` SHALL be that value,
its `source` the largest `client_session_source` and its `client` the largest `client_type` over those rows, as the
ADAS `sessions` rollup takes them. An empty `client_type` SHALL read `unknown`. No personal-data column SHALL be read.
The only sensitive column a sessions query reads SHALL be `budget_policy`, in budget scope.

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

#### Scenario: Only the budget policy is sensitive

- **WHEN** any sessions query is sent
- **THEN** the only column it names that ADAS marks sensitive is `budget_policy`, and only in budget scope
