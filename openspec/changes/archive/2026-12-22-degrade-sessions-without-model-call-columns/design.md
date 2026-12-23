# Design

## Context

See proposal.md (Why, Problem). The facts the design rests on:

- **The rule today.** On the log, a user-scope sessions read counts `SESSION_MODEL_CALL`, an `or` of three branches:
  `deployment_price IS NOT NULL`, `budget_outcome <> ''`, and the failed-call branch. The failed-call branch is
  `event_kind IN ('llm_call', 'embedding') AND success = false AND starts_with(deployment, 'applications/') = false`.
  `sessionScope(budget)` puts it in the page (S1), totals (S2), daily (S3) and day-bounds (S5) documents. A budget's
  documents take the budget's conjuncts instead and name none of the four columns. The MCP count (S4) names neither
  (`apps/chat-api/src/usage-history/queries/usage-history.queries.ts`).
- **Where `sessions_unsupported` comes from.** `discoverSessionSchema` adds `SESSION_MODEL_CALL_FIELDS` to the
  required list when there is no budget (`apps/chat-api/src/usage-history/usage-analytics.ts`), so
  `getLogSessions` answers `sessions_unsupported` before any query (`apps/chat-api/src/usage-history/usage-sessions.service.ts`).
- **What `deployment_price` is.** It is already a required session column (`SESSION_FIELDS`), so the first branch is
  always available. Before epam/ai-dial-chat#10400 the user-scope documents carried exactly
  `deployment_price IS NOT NULL` (the former `pricedModelScope`).
- **Later pages.** A later page reads no schema. The cursor names the source and whether the first page had the token
  sums and the MCP count (`apps/chat-api/src/usage-history/usage-sessions-cursor.ts`). The decoder accepts exactly the
  eight keys `h`, `id`, `k`, `mcp`, `src`, `to`, `tok`, `v`.
- **The optional pattern.** The token sums and the MCP count are already optional. `warnOptionalFieldsOmitted` logs
  one `warn` per first page with the omitted fields and every missing column once.

## Goals / Non-Goals

**Goals:**

- A full schema keeps byte-identical documents, cursors and log lines.
- A reduced schema gets the documents of the widest rule its columns allow, on every page of a walk.
- One `warn` line per first page covers every optional column that is missing.

**Non-Goals:**

- No change to the rollup documents, the budget documents, the history or the totals (D5).
- No new response field and no new unavailable reason.

## Decisions

### D1. The model-call rule is a string enum chosen from the schema

A new string enum `UsageSessionsModelCall` in
`apps/chat-api/src/usage-history/types/usage-sessions-model-call.ts` has three members:

| Member            | Value               | When                                                        | Condition                                                |
| ----------------- | ------------------- | ----------------------------------------------------------- | -------------------------------------------------------- |
| `Full`            | `full`              | the schema lists all four columns, or the request has a budget | today's three-branch `or`                             |
| `PricedOrOutcome` | `priced_or_outcome` | `budget_outcome` is listed and another of the four is not   | `deployment_price IS NOT NULL OR budget_outcome <> ''`   |
| `Priced`          | `priced`            | `budget_outcome` is not listed                              | `deployment_price IS NOT NULL`, the pre-#10400 condition |

`discoverSessionSchema` moves the four columns out of `missingSessionColumns` and into a new list,
`missingModelCallColumns`. That list is always empty with a budget, because budget documents do not read the columns.
A pure function next to the builders, `sessionModelCall(missing)`, maps the list to the member. `getLogSessions`
answers `sessions_unsupported` only for `SESSION_FIELDS`, as it already does.

`Priced` emits the bare `ne null` comparison, not a one-branch `or`. ADAS accepted that document until #10400, and
it is the shape the spec quotes.

*Alternatives.* Booleans per column (`hasSuccess`, …) would leak the column set into the builders and the cursor, with
eight combinations giving three documents. A per-column condition that keeps the branches it can still evaluate is
rejected: the failed-call branch is one conjunction, and dropping one of its conjuncts would count successful
application calls or MCP rows as model calls.

### D2. The four log builders require the rule

`sessionScope(budget, modelCall)` returns the budget's conjuncts with a budget, and otherwise the condition of D1.
`buildSessionPageQuery` takes `LogSessionPageOptions`, which is `SessionPageOptions` plus a required `modelCall`. The
rollup page keeps `SessionPageOptions`, because it has no such rule. `buildSessionTotalsQuery`, `buildSessionDailyQuery`
and `buildSessionDayBoundsQuery` take `budget` and `modelCall` as required parameters. A production call without the
rule then fails to compile, rather than sending hidden columns to a reduced schema. The tests pass `Full` explicitly,
and the existing goldens do not change. `buildSessionMcpCallsQuery` and the `buildDailySession*` builders do not
change.

*Alternative.* A `Full` default keeps every test call site as it is. Rejected: `buildSessionDailyQuery(window, budget)`
would still compile and send the whole rule on a reduced schema, which ADAS answers `400`.

### D3. The cursor carries a reduced rule in one optional key

A log first page with a reduced rule writes `mc: 'priced_or_outcome' | 'priced'` into its cursor. A full first page
and every rollup first page write no `mc`, so their cursors stay byte-identical. `CURSOR_VERSION` stays `1`.

The decoder accepts either the eight keys or the eight keys plus `mc`. It refuses `mc` with any other value, including
`full`, so each rule has one encoding. It also refuses `mc` together with `src: 'rollup'`. A refused cursor gets the
existing malformed-cursor `400`. `UsageSessionsCursor` gains a required `modelCall`: decoding sets `Full` when `mc` is absent, and a rollup cursor holds
`Full`. The whole rule then has one in-memory value, and the encoder tests only `modelCall !== Full`.
`getLaterSessionsPage` passes `cursor.modelCall` to `buildSessionPageQuery`. `nextCursorOf` writes it only on the
log path.

*Alternatives.* Bumping the version would invalidate every cursor in flight on deploy, full ones included. Reading the
log schema on a later page would add a call per page and break the paging design's at-most-two-calls rule.

### D4. One warn line for every optional loss

`warnOptionalFieldsOmitted` also takes `missingModelCallColumns`. The rollup discovery has none, so the field is
optional in `OptionalColumns`. The line is built from parts:

- A reduced rule adds `failed calls without a price are not counted`. `Priced` adds `, nor refused calls` to it.
- Omitted fields add `<fields> omitted`, as today.

The parts are joined with `; `, followed by the existing tail: `, the caller's DIAL Analytics schema of <entity> does
not list <columns>; add them to the columns allowlist of its \`*\` grant to read them`. The columns are the union of
the three lists in their order, each once. With no reduced rule the line is exactly today's. Later pages log nothing
about it, since they read no schema. The line never names a session id, a cursor or row values.

### D5. Rollup, history and totals checked, not changed

- **`user_sessions_daily`.** Its documents count `model_calls <> 0`, which ADAS computes with the same rule. They name
  none of the four columns except `budget_outcome` in a budget's own conjuncts. `sessionsDailyFields` does not list
  them, and the rollup path never reads the log's schema. Nothing to change.
- **History on the log.** epam/ai-dial-chat#10338 replaced `total_price IS NOT NULL` with `deployment <> ''` in the
  whole history's user scope (`LOG_SOURCE.userScope`). The history already read `deployment` to group `byModel`, so no
  column was added. `discoverUsageSchema` never required these columns, and #10400 changed only the client source
  choice of the history. Nothing to change.
- **Totals.** #10338 removed the price conjunct of T1. `TOTALS_FIELDS` (`budget_outcome`, `deployment_price`) is
  unchanged since before both PRs. Nothing to change.
- **Hourly rollup.** `HOURLY_TOTALS_FIELDS` and `hourlyHistoryFields` were not changed by either PR.

A guard test in `usage-sessions-daily.queries.spec.ts` asserts that `sessionsDailyFields()` and the user-scope rollup
documents name none of the four columns.

### D6. Tests

- **Goldens.** A new `tests/usage-sessions-model-call.queries.golden.json` holds the user-scope S1 (no tokens),
  S2, S3 and S5 documents for the month of the existing golden instant. They are derived from a schema through
  `discoverSessionSchema` → `sessionModelCall` → builders, once for each schema without one of the four columns. It
  also holds a later page's S1 for each reduced rule. Its spec also asserts that the full schema gives
  `GOLDEN.user` of `usage-sessions.queries.golden.json`. `usage-sessions.queries.golden.json`,
  `usage-sessions-paging.queries.golden.json` and `usage-sessions-daily.queries.golden.json` stay unchanged.
- **Counting.** The query evaluator (`tests/usage-query-evaluator.ts`) runs the reduced documents over the call set
  of "success hidden": `PricedOrOutcome` counts the priced and the refused call, and `Priced` the priced call only.
- **Discovery.** `usage-analytics.spec.ts` checks `missingSessionColumns` and `missingModelCallColumns` for each
  hidden column, with and without a budget.
- **Service.** In `usage-sessions.service.spec.ts`, the `it.each(USER_SCOPE_COLUMNS)` `sessions_unsupported` case
  narrows to the session columns. New cases:
  - without `success`, the sessions are listed with one `warn`;
  - each of the four columns yields its rule's documents;
  - without `event_kind` and `mcp_method`, one combined line;
  - a budget request without `success` is unchanged;
  - a later page from a reduced cursor sends the reduced page and no schema read.
- **Cursor.** `usage-sessions-cursor.spec.ts` round-trips `mc`, refuses `mc` with a rollup source, `mc: 'full'` and
  an unknown value, and keeps the bytes of a full cursor.
- **Integration.** One controller case answers `200` and `available: true` on a schema without `success`.
- **Column table.** `usage-analytics-columns.spec.ts` adds a reduced feature case on the existing rows.

### D7. Documentation and contract

- **chat-api README.** In "Columns each feature reads", the "Sessions without a budget" row keeps its columns, and its
  note says they are optional and what is lost without them: failed calls without a price, and refused calls too
  without `budget_outcome`, with one `warn`. The sessions section and prerequisite 10 drop the four columns from what
  `sessions_unsupported` needs.
- **Swagger.** `COUNTED_ROWS` in `dto/user-usage-sessions-response.dto.ts` gains one sentence on the reduced rule.
  `npm run openapi` regenerates `libs/chat-api-client`, which changes a description and no type, and
  `openapi:check` passes.
- **`docs/architecture.md`.** Its sessions row says `sessions_unsupported` comes "without the session columns", which
  stays true. No edit.

### D8. Authorization, caching, flags

Unchanged: the caller's own token, the own-rows predicate in every document, `no-store`, and no feature flag. A
reduced rule never widens the rows: it only drops a branch of an `or` that is itself one conjunct after the own-rows
predicate.

## Risks / Trade-offs

- [A reduced deployment's figures are lower than the rollup's or a full log read's for the same calls, and a client
  cannot tell] → The `warn` line names the columns and the fix. The spec carves the difference out of "Same sessions
  on both sources". No API field, by the request's scope.
- [During a rolling deploy an old replica refuses a reduced cursor with `400`] → The client restarts the walk without
  a cursor, as for any foreign cursor. Full cursors are byte-identical in both directions. The window is short.
- [ADAS refuses the `Priced` shape] → It is the exact document the log path sent before #10400.
- [A future fifth column joins the failed-call branch] → `SESSION_MODEL_CALL_FIELDS` stays the single list both the
  discovery and the rule read, and the D6 goldens catch a change.

## Migration Plan

Ship in one PR, with no data or configuration migration. Rollback: revert the commit. Reduced cursors in flight then
get `400` and clients restart without a cursor. Deployments with a full allowlist see no difference in either
direction.
