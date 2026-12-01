# Proposal

## Why

A client page needs two numbers: what the caller's budgets paid this period, and what they paid over the same elapsed
time of the previous period (for example 1–20 October against 1–20 September on 20 October). Today the BFF has only
`GET /api/v1/user/usage/history` (`apps/chat-api/src/usage-history/user-usage-history.controller.ts:20`). It returns
one current UTC window (`resolveUsageWindow`, `apps/chat-api/src/usage-history/usage-period.ts:42`), scoped either to
the user's root spans or to one budget (`costObject` + `policy`). It has no previous period and no scope that covers
every budget. Each history call runs schema discovery plus three or four ADAS queries and returns a daily series and a
ranking that this page would throw away.

DIAL Analytics (ADAS) has no endpoint for spend over a period, but the BFF already sends the needed shape through
`POST /v1/queries/execute`: an aggregate over a window with the own-rows predicate
(`OWN_ROWS_PREDICATE`, `apps/chat-api/src/usage-history/queries/usage-history.queries.ts:239`). DIAL Core writes
`budget_outcome` on model rows (epam/ai-dial-core#2308), and `paid` marks the calls a budget paid for. "Spend across
all budgets" is therefore `budget_outcome = 'paid'` with no cost object or policy, summed over `deployment_price`.
Application and router rows carry no outcome, so nothing is counted twice, and Core charges each call to one budget,
so the per-object slices of one policy are counted once.

## What Changes

- **Route.** New `GET /api/v1/user/usage/totals?period=today|week|month`, in the `usage-history` domain beside the
  history route, behind the same session guard. `period` (the existing `UsageHistoryPeriod`) is required, and every
  other query parameter is a `400`, as on the history route. Sent with `Cache-Control: private, no-store`. Its own
  controller (`user-usage-totals.controller.ts`) and service (`usage-totals.service.ts`), both following the history
  pair (`UserUsageHistoryController`, `UsageHistoryService`).
- **Windows,** in UTC. Current: `resolveUsageWindow(period, now)`, `[start of the period, now)`. Previous:
  `[start of the previous period, min(previous start + (now − current start), current start))`, the same elapsed
  time cut at the end of the previous period. One pure, tested helper next to `resolveUsageWindow`. On 31 March the
  previous month is all of February; exactly at a period's start both windows are empty and both totals are zero.
- **Queries.** One fixed aggregate document per window, `to_string(sum(deployment_price))` and `count()`, filtered by
  the window, `OWN_ROWS_PREDICATE` and `budget_outcome = 'paid'`, with no `group_by` and a page limit of 1. Only the
  window literals vary. Both run in parallel after the budget-columns check. The builder lives beside the history
  builders and reuses their private helpers; the history documents stay byte-identical (golden file).
- **Shared plumbing, not copies.** Schema discovery, `runQuery`, the failure mapping and the two log hints move out of
  `apps/chat-api/src/usage-history/usage-history.service.ts:105` (`discover`), `:295` (`readSchema`), `:308`
  (`runQuery`) and `:55`–`:59` (`FORBIDDEN_HINT`, `OWN_ROWS_HINT`) into one module both services call. History
  behaviour, logs and tests do not change.
- **Availability.** The history route's reasons and rules: `not_configured` without `ANALYTICS_URL`;
  `budget_unsupported` when the caller's schema lacks the budget columns; `forbidden` for `401`/`403`/`404`, or `400`
  to either query (the own-rows hint); `unavailable` otherwise. Never partial: if either window fails, the answer is
  unavailable.
- **Response.** New DTOs `UserUsageTotalsResponseDto` and `UsageTotalsWindowDto`, operationId `getUserUsageTotals`:
  `{ available, period, currency, current: { from, to, spend, requests }, previous: { … } }`, or
  `{ available: false, reason }`. Money is exact in transit and rounded once to six decimals. `requests` counts the
  model calls budgets paid for. The `UsageHistoryPeriod` and `UsageHistoryUnavailableReason` enum schemas are reused.
- **OpenAPI and client.** `npm run openapi` regenerates `libs/chat-api-client`; `npm run openapi:check` guards it.
- **Docs.** `apps/chat-api/README.md` "Usage history (DIAL Analytics)" gains the route, what it counts, the older-rows
  limitation and its cost per call; `docs/architecture.md` gains its endpoint row.

### Decisions (recommendation first)

- **A light route, not `from`/`to` on the history route.** One call with three ADAS requests (schema read plus two
  single-row aggregates, in two steps) instead of two heavy history calls (up to ten requests). The BFF keeps owning
  the window rules, the client sends no dates, and the history response and its parameter contract stay unchanged.
  Rejected: `from`/`to` on history, which adds browser-chosen bounds to a route whose spec forbids query-shaping input,
  makes the client compute the cut at month end, and still returns a daily series and ranking nobody reads.
- **Previous period always, not on request.** One response shape, and the extra single-row query is cheap. Rejected:
  an optional `compare=previous`, which makes `previous` variant-dependent for a saving of one bounded query.
- **No narrowing to one budget in this change.** The route covers every budget. An optional `costObject` + `policy`
  later is backward compatible (new optional parameters, same response). Rejected: adding it now, which duplicates
  what the budget history already answers for the current window.
- **Spec placement: new requirements in `user-usage-history`.** The route shares its module, rules and reasons, and
  its requirements cite the history ones ("UTC calendar windows", "Unavailable states", "Own-rows predicate in every
  usage query"). Rejected: a new `user-usage-totals` capability, which would restate or cross-reference half of
  `user-usage-history`.

### Base

Based on `origin/development` at `869b705`, which already contains epam/ai-dial-chat#10105 (merged 2026-12-01, the
root breakdown). No rebase is pending. This change needs no SDK update and does not read `ANALYTICS_BUDGET_BREAKDOWN`:
it groups nothing.

## Non-goals

- The user's whole history (root spans, `total_price`) as a totals scope.
- Narrowing the totals to one budget.
- Per-day series, arbitrary `from`/`to`, or more than one previous period.
- Grouping by `root_deployment` or by model.
- A frontend caller, wrapper or UI in `apps/chat`.
- Portal, DIAL Core and ADAS changes.
- A `release-1.4` backport.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-usage-history`: adds the spend-totals route, its comparison windows, its fixed paid-rows query, its
  availability rules, its response shape, its bounded work, `no-store`, and its OpenAPI contract. Existing history
  requirements are unchanged.
- `request-latency-attribution`: the "Overlap-safe DIAL Analytics attribution" requirement gains a scenario for the
  totals request (schema read and two parallel queries counted once in `analytics`, `core` zero).

## Impact

- **Code** (all under `apps/chat-api/src/usage-history/`): new `user-usage-totals.controller.ts`,
  `usage-totals.service.ts`, `usage-totals.mapper.ts`, `usage-analytics.ts` (shared ADAS calls and failure mapping),
  `dto/get-user-usage-totals-query.dto.ts`, `dto/user-usage-totals-response.dto.ts`; changed `usage-period.ts`
  (previous-window helper, `UsageInterval`), `queries/usage-history.queries.ts` (totals builder, filter parameterised
  by scope), `usage-history.mapper.ts` (export the request-count parser), `usage-history.service.ts` (delegates to
  the shared module), `usage-history.module.ts`, and the two enum doc comments in `types/`.
- **API.** One new business endpoint. Nothing existing changes; not breaking.
- **Generated client.** `libs/chat-api-client` gains `UserApi.getUserUsageTotals({ period })`. `apps/chat` has no
  caller of the usage routes today (`git grep` finds `getUserUsageHistory` and `usage/history` only in
  `libs/chat-api-client`), and this change adds none, so there is no frontend impact. A consumer outside this
  repository gets the route from the published `@epam/ai-dial-chat-api-client`: the `development` dist-tag publishes
  `1.5.0-dev.N` from each `development` merge (observed 2026-12-01: `1.5.0-dev.42`, gitHead `951413c`, the #10105
  merge), so the first `1.5.0-dev.N` after this change merges carries it, then stable `1.5.0`. The `1.4.x` line
  (`1.4-rc`) and `latest` (`1.3.9`) do not.
- **Dependencies, configuration.** None. No new environment variable, no SDK change, no ADAS or Core change.
- **i18n, RTL, accessibility, feature flags.** None: no user-visible string, no UI. Not gated by `ENABLED_FEATURES`.
- **Cache.** None. Not cached server-side; `no-store` to the browser.
- **Known limitation.** Rows written before DIAL Core logged the charged budget carry no outcome and are not counted.
  On a deployment that enabled budget logging recently, `previous` reads low. Calls charged to no budget are not
  counted either: the totals are budget spend, not all spend.

## Acceptance criteria

- `GET /api/v1/user/usage/totals?period=month` at `2026-10-20T14:05:09.120Z` returns `200`, `no-store`, and
  `current` `[2026-10-01T00:00:00.000Z, 2026-10-20T14:05:09.120Z)` with `previous`
  `[2026-09-01T00:00:00.000Z, 2026-09-20T14:05:09.120Z)`.
- The window helper's tests cover month on the 31st after a 28- and a 29-day February, 31- and 30-day months, a week
  across a month boundary, today, the exact start of a period, and the cut at the end of the previous period.
- Both query documents are asserted in full: window, own-rows predicate, `budget_outcome = 'paid'`, no cost object,
  no policy, no root-span predicate, `deployment_price`, page limit 1. The history golden file is unchanged.
- Every unavailable reason, the missing budget columns, one window failing (no partial body) and the parallel queries
  are covered by service tests; `400` for an unknown or extra parameter and `401` without a session by the controller
  integration test.
- `UsageHistoryService` tests and `GET /api/v1/user/usage/history` responses are unchanged.
- `npm run openapi:check`, `npm run validate:specs`, `npm run validate:docs` and `npm run verify:full` pass.

## Rollback

Additive. Revert the commit: the route, its DTOs and the client method disappear, and the history route is untouched
because the shared-module extraction keeps its behaviour (its own tests and golden file prove it). No data,
configuration or migration to undo. An external consumer pinned to a `1.5.0-dev.N` that carries the method keeps it
until it upgrades.
