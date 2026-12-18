# Proposal

## Why

The sessions route still reads `dial_usage_log` for every figure, while the history and totals routes read the hourly
rollup when the caller can. A sessions page for a month makes up to ten DIAL Analytics calls in three steps, each a scan
of the call-level log. epam/ai-dial-analytics#134 added `user_sessions_daily` to the recommended catalog: one row per
user, UTC day, session, budget, session source and root client, sorted by `user_hash` first. Reading it makes the same
page a key-range read of a few hundred rows.

## Problem

- Every sessions document names `USAGE_LOG_ENTITY`
  (`apps/chat-api/src/usage-history/queries/usage-history.queries.ts:1321`, `buildSessionPageQuery`, and S2–S5 after it).
  The service reads the log's schema first (`apps/chat-api/src/usage-history/usage-sessions.service.ts:135`), then the
  page, totals and daily series together (`:184`), then the MCP count and up to five day-bounds ranges (`:215`, `:227`).
- The history and totals routes already choose their source per request from the caller's schema of the rollup
  (`apps/chat-api/src/usage-history/usage-analytics.ts:321`, `chooseUsageSource`). The sessions route has no such
  choice.
- The two sources do not count the same calls today. The log's sessions count only priced model calls
  (`pricedModelScope`, `queries/usage-history.queries.ts:1154`). The rollup's `model_calls` and `trace_ids` also count
  failed calls, and in user scope calls a budget refused. The history and totals have counted failed calls since
  epam/ai-dial-chat#10338.
- The history's `byClient` on the rollup books a nested call under the client of its own row
  (`HOURLY_SOURCE.clientField`, `queries/usage-history.queries.ts:647`). The log books it under the client that started
  the request. Both rollups now carry `root_client_type`, which removes that difference.
- The README and one comment (`queries/usage-history.queries.ts:639`) still say that `budget_assignment` on the rollup is
  open (epam/ai-dial-analytics#133). #134 added it, with `''` for no assignment.

## What Changes

- **Choice of the source.** Each sessions request first reads the caller's schema of `user_sessions_daily`. When it
  lists every column the request needs, the request reads the rollup. Otherwise it reads `dial_usage_log` as today. No
  grant (`404`) is normal: one `debug` line, then the log.
- **Sessions on the rollup.** The page, totals, daily series and time in sessions are read from `user_sessions_daily`.
  The documents put the own-rows predicate first, narrow a budget by `budget_outcome = 'paid'` and its cost object and
  policy or its `budget_assignment` (`''` meaning none), and leave out rows with `model_calls = 0`, so a session with
  only MCP calls is not listed. `turns` merges `trace_ids` over rows instead of adding `turns`.
- **MCP calls.** A sum of `mcp_tool_calls` over the listed sessions, without the budget filter. It stays optional: a
  failure drops only `mcpCalls`.
- **Fewer calls.** One read of (day, session) rows gives both the daily series and the time in sessions. A month is 5
  calls in 3 steps on the rollup instead of 6 in 3 on the log. When that read fills its page of 1000 rows, it is not
  used: the daily series and the day ranges are read separately, from the rollup, as on the log today. Figures are never
  partial.
- **One counting rule (decision 1).** The log's sessions also count failed model calls, and in user scope refused ones,
  by the rollup's rule. The log's S1, S2, S3 and S5 documents change, and the log path needs `event_kind`, `success`,
  `deployment` and `budget_outcome` beside its session columns. S4 does not change.
- **Wider session times on the rollup (decision 2).** `firstRequestAt`, `lastRequestAt` and `durationMs` cover every
  non-MCP call of the rows a session counts, an application's own row included. The spec says so.
- **Root client in the history.** Where the hourly rollup's schema lists `root_client_type`, the history's `byClient`
  and `daily[].byClient` group by it, otherwise by `client_type` as today. A separate commit.
- **Docs.** The `user-usage-history` deltas and the chat-api README: the grant on `user_sessions_daily`, its columns,
  filling the table before the grant, the 5-minute lag, and the corrected `budget_assignment` notes.

### Decisions

| Question | Decision | Rejected alternative |
| --- | --- | --- |
| **1. Failed calls on the log path** | Count them there too, by the rollup's rule, so a session reads the same on both sources, as #10338 did for the history. The log keeps every priced call on top of that rule, so it never counts less than today (decision 3). | Keep the log byte for byte. No new log column, but the two sources then disagree on `requests`, `turns`, the sessions listed and `withoutSession` whenever a call failed or was refused. |
| **2. Wider session times on the rollup** | Accept them and state them in the spec. The rollup keeps no per-call time, and the difference is the calls around a model call in the same row. | A second query on the log for exact times, which defeats the change. |
| **3. Priced calls the rollup does not count** | Accept on the rollup, document, and ask DIAL Analytics to count every priced call in `model_calls` and `trace_ids`. The rollup counts a call without a budget outcome only when `event_kind` is `llm_call` or `embedding`, and Messages and Responses calls ingested before ADAS 0.24.0 (epam/ai-dial-analytics#111) have `''` there. Until the window passes them, such sessions read lower on the rollup. | Count rows with `model_calls = 0` but a `spend`: their requests and turns cannot be recovered, so a session would show spend with no requests. |
| **4. A session's `client` on the rollup** | The largest `root_client_type` over its rows, the rollup's only client column. A nested call with a conversation id reads `chat`. | Keep the log path for `client` only: a second source for one field. |
| **5. A full (day, session) page** | Read the daily series, then the planned ranges, from the rollup. | `unavailable` for a busy month, which the log path answers today. |

### Alternatives considered

| Option | Verdict |
| --- | --- |
| **Rollup when the schema lists its columns, today's flow otherwise** | **Picked.** The pattern of the history and totals routes; no flag, no state. |
| Keep the sessions on the log | Rejected: the conservative baseline. A month stays a scan of the log. |
| Read the rollup's schema and the log's schema in parallel | Rejected: one more call on every rollup request to save one step on the transitional log path. |
| A process-wide cache of the source decision | Rejected: grants differ per caller, and the routes keep no state. |

## Non-goals

- The history and totals routes beyond `byClient`'s client field, their documents, and the response shape of `byClient`.
- Any change to a response field, a parameter, an unavailable reason or the generated client's types. Only DTO
  descriptions change.
- A client change. `apps/chat` does not call these routes, so there is no new string, i18n key, loading surface, RTL or
  accessibility impact.
- Removing the log path.

## Acceptance criteria

- The same calls give the same sessions, totals, `withoutSession`, daily series and MCP counts through both sources,
  except the wider times (decision 2) and the priced calls of decision 3, which the tests pin.
- A session over two days and two budgets has each turn counted once. A session with only MCP calls is not listed, calls
  without a session count in `withoutSession`, a budget without an assignment and a budget whose policy changed are
  narrowed as on the log.
- A missing table, a hidden required column and a refused or failed schema read each take the path of the spec. A full
  (day, session) page is never used, and no figure is partial.
- On the rollup a month makes 5 calls in 3 steps, and never more than 4 calls are in flight.
- The rollup documents have a golden file of their own. The log sessions goldens change only in the conjuncts and the
  token sums of decision 1. The existing history goldens are byte-identical, and the `root_client_type` documents have a
  new golden set.
- `chat-api` lint, test and typecheck pass through `nx`.

## Compatibility and rollback

Not breaking for the contract: same route, parameters, DTOs and reasons. Behaviour changes: on the log path the session
counts grow by failed and refused calls, and an `*` grant with a `columns` allowlist without `success` (or
`event_kind`, `deployment`, `budget_outcome`) answers `sessions_unsupported` until they are added. On the rollup, the
times and the decision-3 sessions differ as stated. Rollback per environment: revoke the grant on `user_sessions_daily`.
Everywhere: revert the commits.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-usage-history`: the sessions route's read source, rows, figures, documents, columns and calls on both sources,
  and the rollup history's client field.

## Impact

- **Code (`apps/chat-api/src/usage-history/`):** `queries/usage-history.queries.ts`, `usage-analytics.ts`,
  `usage-sessions.service.ts`, `usage-sessions.mapper.ts`, `usage-history.service.ts` (client field), the sessions DTO
  descriptions, and their tests, `tests/usage-query-evaluator.ts` included.
- **Docs:** `apps/chat-api/README.md`; `docs/architecture.md` only if it names the sessions source (checked in a task).
- **DIAL Analytics:** one more schema read per sessions request, and key-range reads instead of log scans once
  `user_sessions_daily` is granted. A follow-up request to count every priced call in `model_calls` (decision 3).
- **Not affected:** `libs/*`, `apps/chat`, dependencies, feature flags, environment variables.
