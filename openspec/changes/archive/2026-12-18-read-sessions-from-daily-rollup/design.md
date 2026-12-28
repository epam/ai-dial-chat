# Design

## Context

See proposal.md (Why, Problem). The facts below were checked in this repository at `df301717e` and in DIAL Analytics
(ADAS) at `fe0a67989` (epam/ai-dial-analytics#134) and at the `0.24.1` tag on 2026-12-18.

- **The table.** `user_sessions_daily` (`docs/recommended-catalog/adas-catalog.json` of ADAS) is written
  `upsert_by_key`, partitioned by month, kept a year, and refreshed by `user_sessions_rollup` on a 5-minute cron. Key:
  `user_hash`, `day` (a UTC day as a timestamp), `client_session_id`, `budget_cost_object`, `budget_policy`,
  `budget_assignment`, `budget_outcome`, `client_session_source`, `root_client_type`, every one non-nullable with `''`
  for a missing value. Measures: `first_request_at`, `last_request_at`, `spend` (nullable), `model_calls`,
  `prompt_tokens`, `cached_prompt_tokens` (nullable), `turns`, `trace_ids` (an array, marked `heavy`) and
  `mcp_tool_calls`. The three budget columns other than `budget_outcome` are sensitive.
- **The pipeline's rules.** `first_request_at` and `last_request_at` are `min` and `max` of `request_time` over the row's
  calls with `event_kind <> 'mcp'`, so NULL in a row of MCP calls only. `model_calls` counts a call when it has a budget
  outcome, or when `event_kind` is `llm_call` or `embedding` and it is priced or failed outside `applications/`.
  `turns` and `trace_ids` use the same test. The token columns sum priced, non-embedding calls. `mcp_tool_calls` counts
  `mcp_method = 'tools/call'`. `root_client_type` is the row's own client on a root call, `scheduler` or `chat` for a
  nested call with such a conversation id, and its own client otherwise.
- **`event_kind`.** ADAS labels Messages and Responses calls `llm_call` since 0.24.0 (epam/ai-dial-analytics#111,
  tagged 2026-12-09). Rows ingested before keep `''`.
- **Turns over rows.** The catalog says to count them with `array_length(groupUniqArrayArray(trace_ids))`. In ADAS
  `0.24.1` the structured query catalog registers `groupUniqArrayArray` as an array-valued aggregate over an array
  operand (`QueryFunctionCatalog`), its translator accepts a declared array column (`ExprTranslator`), and
  `array_length` takes an array-valued call as its first argument (`ArrayValuedFunctions`). An integration test sends
  `groupUniqArrayArray` through the structured API. No test sends the two nested; task 1.2 runs it on dev.
- **Today's sessions route.** `UsageSessionsService.getUsageSessions` reads the log's schema, then S1–S3 together, then
  S4 and the planned S5 ranges together, every call through a per-request limiter of four (since
  epam/ai-dial-chat#10376). The history and totals choose their source with `chooseUsageSource` and the `UsageSource`
  descriptors; the sessions builders take no source.

## Goals / Non-Goals

**Goals:**

- One counting rule for a session on both sources (proposal, decision 1), with the differences of decisions 2–4 pinned
  by tests.
- The rollup path never reads `dial_usage_log`, and its ordinary month is 5 calls in 3 steps.
- Every failure keeps today's reasons; no figure is ever partial.

**Non-Goals:**

- Combining calls on the log path. Its call pattern stays today's, so it remains a tested fallback.
- Caching the source or the schema across requests.

## Decisions

### D1. Choose the source from the caller's schema of the rollup

Each sessions request reads `getEntitySchema('user_sessions_daily')` first, through the limiter, with the transport's
`X-Chat-Expected-Status: 404` marker as `readHourlySchema` does. A new `chooseSessionSource` beside `chooseUsageSource`
decides:

| Rollup schema read | Decision | Log line |
| --- | --- | --- |
| `200`, every required column listed | rollup path | `debug`: the source |
| `200`, a required column missing | log path | `warn`: `user_sessions_daily`, the missing columns, the span |
| `404` | log path | `debug`: the source (the transport's `answered 404` at `debug`) |
| `401` / `403` | `forbidden`, no further call | `warn` with the grant hint (`reportSchemaFailure`) |
| any other failure | `unavailable`, no further call | `error` (`reportSchemaFailure`) |

Required columns (`sessionsDailyFields(budget)`, next to the documents): `user_hash`, `day`, `client_session_id`,
`client_session_source`, `root_client_type`, `first_request_at`, `last_request_at`, `model_calls`, `spend`, `trace_ids`;
with a budget `budget_outcome` and `budget_policy`, plus `budget_cost_object` for a policy or `budget_assignment` for an
instance. Optional: `prompt_tokens` and `cached_prompt_tokens` (the token sums) and `mcp_tool_calls` (`mcpCalls`). A
missing optional column drops its field with today's one `warn`, now naming `user_sessions_daily`.

The `warn` for a hidden `budget_assignment` is not lowered to `debug`, unlike the hourly rollup's: #134 creates the column
with the table, so a missing one is always a grant to add.

On the log path the request continues exactly as today: the log's schema read, `discoverSessionSchema`, S1–S5.

Alternatives: both schemas in parallel (one more call on every rollup request); falling back to the log on any failed
schema read (the log scan is the heaviest read ADAS has, and a `5xx` means it is struggling). Both rejected for the
reasons of `openspec/changes/archive/2026-12-16-read-usage-from-hourly-rollup/design.md` (D1).

### D2. Rollup documents of their own

The sessions documents share no structure with the history's descriptor (`UsageSource` describes hourly measures), so
the rollup gets its own builders, which read `USAGE_SESSIONS_DAILY_ENTITY` themselves, as H1–H3 read `HOURLY_SOURCE`:

| | Reads | Stands for |
| --- | --- | --- |
| **R1** page | session id, `max(client_session_source)`, `max(root_client_type)`, text of `min(first_request_at)` and `max(last_request_at)`, `max(last_request_at)` to sort, `array_length(groupUniqArrayArray(trace_ids))`, `sum(model_calls)`, text of `sum(spend)`, optional `sum(prompt_tokens)` and `sum(cached_prompt_tokens)` | S1 |
| **R2** totals | `not_empty(client_session_id)`, distinct session ids, merged turns, `sum(model_calls)`, text of `sum(spend)` | S2 |
| **R3** day bounds | text of `day`, session id, text of `min(first_request_at)` and `max(last_request_at)` per (day, session) | S3 and S5 |
| **R4** daily | text of `day`, distinct session ids per day | S3, after a full R3 |
| **R5** MCP | session id, `sum(mcp_tool_calls)` for the listed ids | S4 |

The filter order is fixed and pinned by a golden: the own-rows predicate, the window on `day`, the budget's conjuncts,
`model_calls <> 0`, and `client_session_id <> ''` (not in R2; R5 has the `in` list and `mcp_tool_calls <> 0` instead of the
last three). The own-rows predicate comes first because the table is sorted by `user_hash`, then `day`, and the document
then reads in key order. ADAS does not depend on the order; the golden does.

- **Aliases** are today's (`usage_session_id`, `usage_client`, `usage_first_request`, `usage_latest_request`,
  `usage_turns`, `usage_requests`, `usage_spend`, the token aliases, `usage_day`, `usage_sessions`,
  `usage_mcp_calls`), so `mapSessionPage`, `mapSessionTotals`, `mapSessionDaily` and `mapMcpCalls` read both sources.
- **The window** compares `day` with today's instants. Every window and every planned range starts at a UTC midnight, so
  `day >= from` is exact, and `day < to` includes the current day's row whole, which holds no call after the last refresh.
- **`model_calls <> 0`** leaves out rows of MCP calls only, which have no times, and every row the pipeline found no
  model call in. It compares with an integer literal; there is no `gt`.
- **The budget** uses today's `budgetPredicates` with the no-assignment condition passed in: `budget_assignment = ''`
  here, the hourly rollup keeping its `IS NULL OR = ''`, so its documents do not change.
- **Turns** merge the arrays: adding `turns` would count twice a turn that spans two days or two budgets.

Alternative: extend `UsageSource` with session fields. Rejected: half of its members would be meaningless for one source,
and a session document built from the hourly descriptor would be a silent defect.

### D3. One (day, session) read for the daily series and the time in sessions

R3 is today's S5 document over the whole window, asking for 1000 rows (`SESSION_DAY_BOUNDS_LIMIT`). Its rows give both
figures: the sessions of a date are its rows, and `durationMs` sums each row's span, with `mapSessionDayBounds`' checks.

| R3 answers | Then |
| --- | --- |
| fewer than 1000 rows | `daily` and `durationMs` from them, no R4 and no range |
| 1000 rows (full) | not mapped. R4 is sent beside R5; `planSessionDayBounds` plans ranges from it; each range is R3 over its own window, as S5 is today |

A full R3 logs one line at `log`, as a full combined history page does. The calls:

| Path | Ordinary month | Worst case |
| --- | --- | --- |
| Rollup | 5 in 3 steps: schema; R1, R2, R3; R5 | 11 in 4: schema; R1, R2, R3; R4, R5; 5 ranges |
| Log | 7 in 4 steps: rollup schema; log schema; S1, S2, S3; S4, one S5 | 11 in 4 |

The limiter keeps at most four in flight; only the ranges of a full R3 ever wait.

Alternative: answer `unavailable` on a full R3. Rejected: a busy month that the log path answers today would stop working
on the rollup.

### D4. One counting rule on the log (proposal, decision 1)

The log path counts a session's row when it is a model call by the rollup's rule, plus every priced row (decision 3):

- **User scope.** `deployment_price IS NOT NULL`, or `budget_outcome <> ''`, or `event_kind IN ('llm_call',
  'embedding')` with `success = false` and `starts_with(deployment, 'applications/') = false`. One `or` conjunct in
  place of today's price conjunct.
- **Budget scope.** The budget's conjuncts alone: `budget_outcome = 'paid'` already counts by the rollup's rule, and
  this matches the history since #10338.
- **Token sums of S1.** Still priced, non-embedding calls, as on the rollup and in Q7:
  `sum(if(equals(event_kind, 'embedding'), 0, if(not_empty(to_string(deployment_price)), x, 0)))`. The DSL's `if` needs a
  boolean call as its condition and has no null test; `to_string` of NULL is NULL, which takes the `else` branch.
- **Columns.** In user scope the log path also requires `event_kind`, `success`, `deployment` and `budget_outcome`;
  without one it answers `sessions_unsupported`, naming it. In budget scope they are not named.
- **New wire shapes.** A boolean literal (`{ "type": "value", "value_type": "boolean", "value": "false" }`, the form the
  ADAS integration tests send) and a function as a comparison operand. Task 1.3 checks both on dev before any code; if
  ADAS refuses either, the work stops and decision 1 is taken again.

S4 does not change. The log goldens of S1, S2, S3 and S5 change only in these conjuncts and the token expression.

Alternative: the rollup's rule exactly, without the priced disjunct. Rejected: on rows ingested before ADAS 0.24.0 the
log would stop counting priced Messages and Responses calls it counts today.

### D5. What differs between the sources, on purpose

- **Times (decision 2).** On the rollup, `firstRequestAt`, `lastRequestAt` and `durationMs` cover every non-MCP call of
  the rows a session counts: an application's own row, a route call or a failed call that shares a row key with a model
  call. On the log they cover the counted rows only.
- **Priced calls without a model-call label (decision 3).** A priced call without a budget outcome whose `event_kind` is
  not `llm_call` or `embedding` (Messages and Responses rows ingested before ADAS 0.24.0) counts on the log and not on
  the rollup. Its row's `model_calls` is 0 unless it shares the row with a counted call, in which case its spend counts
  and its request and turn do not. A follow-up asks ADAS to count every priced call in `model_calls` and `trace_ids`.
- **`client` (decision 4).** `max(root_client_type)` on the rollup, `max(usage_client_identity.client_type)` on the log.
- **MCP.** The rollup counts `mcp_method = 'tools/call'` at any depth; the log also tests `event_kind = 'mcp'`. Equal on
  any row DIAL Core writes, since only MCP rows carry an `mcp_method`.

### D6. Failures keep their reasons

- **R1, R2, R3** are the first queries: a `400` to any of them is `forbidden` with `OWN_ROWS_HINT`, a `401`, `403` or
  `404` is `forbidden` with the grant hint naming `user_sessions_daily`, anything else `unavailable`. Any of them failing
  or malformed makes the whole answer unavailable.
- **R4 and the ranges** run after the own-rows filter was accepted: a `400` is `unavailable`.
- **R5** is optional, as S4: it never rejects, and a failure drops `mcpCalls` with one `warn`.
- A full R3 is not a failure (D3); a full range is, as today.

### D7. The root client in the history

`discoverHourlySchema` also reports `rootClientColumn`. When it is listed, `chooseUsageSource` returns
`HOURLY_ROOT_CLIENT_SOURCE`, `HOURLY_SOURCE` with `clientField: 'root_client_type'`. H2, Q4 and Q8 then group by it, and
`byClient` is available when either client column is listed. The log path and every other rollup document do not change,
and the existing goldens stay byte for byte; a new golden set holds H2, Q4 and Q8 by `root_client_type`. The services
already branch on descriptor flags, not on `source === HOURLY_SOURCE`, so a third descriptor needs no other change. It is
its own commit.

Alternative: a client-field argument on the three builders. Rejected: the descriptor is where the sources differ.

### D8. Tests

- **The evaluator** (`tests/usage-query-evaluator.ts`) learns only what the new documents use: `or` with a nested `and`,
  boolean and array cells and a boolean literal, `starts_with`, `not_empty`, `min`, `array_length` and
  `groupUniqArrayArray`. It still throws on anything else.
- **One list of calls, two sources.** A fixture groups the calls into `user_sessions_daily` rows by the pipeline's key
  and rules (the Context above), as `usage-request-counting.spec.ts` groups them into hourly rows. The real service runs
  over the existing fake ADAS for both, and a new spec, `tests/usage-sessions-sources.spec.ts`, compares the bodies.
  Cases: a session over two days and two budgets (each turn once), a session with only MCP calls, calls without a session,
  a budget without an assignment, a budget whose policy changed, failed and refused calls, the D5 differences, a missing
  table, a hidden column, a refused and a failing schema read, and a full R3.
- **Goldens.** A new `tests/usage-sessions-daily.queries.golden.json` (R1 with and without tokens, R2–R5, a policy and an
  instance budget, a period and a date). `tests/usage-sessions.queries.golden.json` changes by D4, with a `_comment`
  naming this change. A new `tests/usage-root-client.queries.golden.json` for D7. Every other golden is unchanged.
- **The README tables.** `tests/usage-analytics-columns.spec.ts` checks a third table, the `user_sessions_daily` columns,
  against the rollup documents.

### D9. Documentation

`apps/chat-api/README.md`:

- **ADAS prerequisites, a new item.** Import `user_sessions_daily` and enable `user_sessions_rollup` after
  `usage-client-identity-live`. It recomputes from the start of `dial_usage_log`, so grant it only once it has caught up
  with the current and the previous month: chat-api cannot tell an unfilled table from no sessions. Grant `*` `get` and
  `read` with the own-rows `rows`; for a budget's sessions the `sensitive` clearance with a `columns` allowlist, because
  all three budget identity columns are sensitive there. The figures lag by up to 5 minutes. Without the table, the route
  reads `dial_usage_log`.
- **"Columns each feature reads in `user_sessions_daily`"**, and the log table's sessions row gains `event_kind`,
  `success`, `deployment` and `budget_outcome` (and the "Every feature" list `success`).
- **The sessions paragraph**: the source, the counting rule, and the D5 differences.
- **`budget_assignment`.** The rollup notes and prerequisite 11 drop "open (epam/ai-dial-analytics#133)": #134 creates
  the column, `''` for none, and a table imported from it recomputes every hour. Only a table created before it needs
  rebuilding before the grant.
- **`byClient` on the rollup**: by the root's client where the table has `root_client_type`.

Code: the comment on `HOURLY_SOURCE.noAssignment` and the `hourlyGrantHint` text in `usage-analytics.ts`, which name #133.
DTO descriptions in `dto/user-usage-sessions-response.dto.ts` that say "priced", then `npm run openapi`.
`docs/architecture.md` is checked for a sentence naming the sessions source.

### D10. Authorization, caching, flags

No new route, guard, role, flag or environment variable. Every call keeps the caller's bearer token and the own-rows
predicate; ADAS's row policy on the new table is the second guard, as on the others. Responses stay
`Cache-Control: private, no-store`.

## Risks / Trade-offs

- [The own-rows confinement of a query without a user filter is not yet proven on the rollups (open since
  epam/ai-dial-chat#10332 and #10376)] → Task 1.1 runs it with two users' tokens before any code. The documents never
  rely on it: each carries the own-rows predicate.
- [Decision 3: sessions read lower on the rollup for rows ingested before ADAS 0.24.0, which the previous month can hold
  until early 2027] → Documented; task 1.4 measures it on dev; follow-up request to ADAS.
- [A row whose session id the enrichment filled after the rollup wrote it under `''` might stay as a stale `''` row, so
  a call would count in a session and in `withoutSession`] → Task 1.5 checks how ADAS refreshes a key that disappears;
  the dev comparison (task 6.2) would show it. Reported upstream if seen.
- [`upsert_by_key` duplicates before a merge if ADAS does not read the table `FINAL`] → Task 1.5 checks `supports_final`
  for the entity, as the hourly rollup's task 1.3 did.
- [`trace_ids` is `heavy`, and its merge holds a user's trace ids in memory] → One user's month is small next to ADAS's
  query budget; a refusal is `unavailable`. Timed on dev (task 6.2).
- [The log path's new columns turn an allowlist without `success` into `sessions_unsupported`] → The `warn` names them;
  the README lists them. Environments with the rollup do not read the log.
- [A sessions page on the rollup beside a history on the log, or the reverse] → The README asks for the same grants on
  the three tables.
- [`lastRequestAt` after the request instant by clock skew between DIAL Core and chat-api would be read as malformed]
  → The rollup lags the log by minutes, far more than any skew; accepted.
- [An unfilled table reads as no sessions] → README: grant after the pipeline caught up.

## Migration Plan

1. Merge to `development`. Each environment keeps the log path until its caller schema lists `user_sessions_daily`.
2. Per environment: import the catalog of ADAS #134, enable `user_sessions_rollup`, and grant the table once it has
   caught up (D9).
3. A cherry-pick into a release branch is a separate step that needs explicit approval.

Rollback: revoke the grant on `user_sessions_daily`, with no deploy. Reverting the commits restores today's counting on
the log as well.

## Open Questions

- Will ADAS count every priced call in `model_calls` and `trace_ids`? Either way: D5, and the decision-3 scenario changes
  from a difference to an equality when it does.
