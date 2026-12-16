# Proposal

## Why

Month reads of the usage history (`GET /api/v1/user/usage/history`) time out on large deployments. Every history and
totals document scans `dial_usage_log`, one row per call at every depth of a chain, so a busy user's month is a large
scan that the user-hash row policy cannot shorten. DIAL Analytics (ADAS) now offers a per-user rollup,
`user_usage_hourly`: one row per user, UTC hour, root deployment, deployment, client type and budget fields, sorted by
`user_hash` first and refreshed every 5 minutes by the `user_usage_rollup` pipeline of the recommended catalog. A
user's month is a small fraction of the rows the log scan reads. The history and totals routes should read it.

## Problem

- Every document is built on `USAGE_LOG_ENTITY`
  (`apps/chat-api/src/usage-history/queries/usage-history.queries.ts:53`): history Q1–Q8
  (`buildDailyTotalsQuery` `:435`, `buildModelRankingQuery` `:458`, `buildClientSplitQuery` `:549`,
  `buildDailyClientSplitQuery` `:583`, `buildTokenTotalsQuery` `:750`, and the per-day, unattributed and served-by
  documents) and totals T1 (`buildPaidSpendTotalsQuery` `:694`). Each filters on `request_time`, so its cost grows with
  the caller's calls, not with the hours they span.
- The portal sends one history read per listed budget (up to eight documents each) plus the whole-history read and
  the totals: 15–20 queries per page, all at once. ADAS's read pool has 10 connections, so slow scans queue behind
  each other.
- The table comes with ADAS's recommended catalog, not with a BFF release, and each environment imports it on its own
  schedule. A BFF that reads only the rollup would break every environment that has not imported it.
- User-scope spend is the sum of `total_price` over priced root spans (`priceColumn`, `usage-history.queries.ts:379`).
  ADAS reports that `total_price` is often empty on top-level requests, so it undercounts. Budget scopes already sum
  `deployment_price`, so Home's banner can be lower than the sum of its budget cards.

## What Changes

- **Source per request.** The history and totals routes read the caller's schema of `user_usage_hourly` first. When it
  answers and lists every column the request's required documents name, the route reads the rollup. Otherwise, after
  `404` (table not imported or not granted) or missing columns, it reads `dial_usage_log` with today's documents,
  byte for byte. A `401`/`403` is `forbidden`, and any other failed schema read is `unavailable`. The route never
  falls back into the log scan when ADAS is failing. This extends the existing schema discovery
  (`discoverUsageSchema`, `apps/chat-api/src/usage-history/usage-analytics.ts:114`).
- **Rollup documents.** The same structured documents (no SQL), on entity `user_usage_hourly`: the window filters on
  `"hour"`, the day bucket is `date_trunc('day', "hour")`, spend is `sum(spend)` (`spend` = `sum(deployment_price)` in
  ADAS's pipeline), and requests are `sum(requests)` (top-level requests) in user scope and `sum(calls)` (the calls
  the budget paid for, at any depth) in budget scope and the totals. The own-rows predicate and the budget conjuncts
  are unchanged. The client split groups by the rollup's `client_type`. The user scope groups `byModel` by
  `root_deployment`.
- **Behaviour changes on the rollup** (to be stated in the PR):
  - User-scope spend becomes the sum of `deployment_price` over the user's whole chain, so the figures can rise and
    Home's banner equals the sum of its budget cards.
  - `latestRequestAt` is left out. The field is optional and the portal no longer reads it.
  - The totals' previous window includes the whole UTC hour that holds its end.
  - Data lags the log by up to about 5 minutes.
  - User-scope rows without a root are listed as `unattributed`.
- **Calls without a price.** The rollup's `requests` and `calls` include refused and failed calls (seen on dev). Budget
  histories, the totals and `tokens` count only rows with a `spend`, so such a call counts only when it shares a row with
  a priced one. The whole history's `requests` cannot use that condition and is higher than on the log. ADAS is asked for
  a priced count before merge; if it declines, the higher count stays, as the spec states.
- **Concurrency cap.** A history or totals request keeps at most 4 ADAS calls in flight (a constant tuned from dev
  measurements).
- **Docs.** The `apps/chat-api/README.md` ADAS prerequisites gain the catalog import, the grant on
  `user_usage_hourly` (own-rows `rows`, `sensitive` for budget histories, the `SYNC_SENSITIVE_COLUMNS` note) and a
  rollup column table. `usage-analytics-columns.spec.ts` checks the rollup table against the documents too.

## Solution

Keep one set of document builders and give them a source descriptor (entity, time field, spend and request
expressions, client field, whether the user scope groups by root). The log descriptor reproduces today's documents,
which the existing golden files prove (`usage-history.queries.golden.json` stays unchanged). The rollup descriptor gets
its own golden file. Decide the source once per request in the service before Step 2, following the budget-column
check of `UsageHistoryService.getUsageHistory` (`apps/chat-api/src/usage-history/usage-history.service.ts:124`). The
mapper takes the request's grouping instead of re-deriving it from the budget, so the user scope on the rollup reuses
the root-breakdown path (`rankDeployments`, `needsUnattributedQuery`). A small per-request call limiter wraps
`readUsageSchema` and `runUsageQuery`. The existing `mapWithConcurrency`
(`apps/chat-api/src/content-sources/content-sources-cache.service.ts:211`) maps one list, so it cannot gate the
history's dependent steps.

### Alternatives considered

| Option | Verdict |
| --- | --- |
| **(a) Rollup when the caller's schema lists it, else the log (chosen, decided 2026-12-15)** | A BFF release does not depend on the order in which environments import the catalog. It costs one schema read per request, plus a code path to keep until every environment has the table. |
| (b) Rollup only, behind a configuration flag | Rejected: every environment needs a second, coordinated switch, and a wrong flag means `unavailable` for every user. |
| (c) Rollup only | Rejected: it breaks every environment that has not imported the catalog. |
| Read the two schemas in parallel | Rejected: it costs one more ADAS call on every request to save one step only on the transitional fallback path. |
| A separate rollup query file with its own builders | Rejected: it duplicates the top-N, `in`-list, reserved-name and validation logic of eight builders. A descriptor keeps both paths in step, and the goldens guard the log path. |
| Move the sessions route too (S1–S5 on `sessions`) | Deferred to a second change (decided 2026-12-15). `sessions` has no per-day spans (S5), per-day sessions (S3), source column or request and MCP counts yet. |

## Non-goals

- The sessions route (`GET /api/v1/user/usage/sessions`) and its S1–S5 documents, including the S4 batches of 20 ids.
  It stays on `dial_usage_log` until ADAS answers on the `sessions` columns. The concurrency cap reaches it in that
  change.
- Any change to the response DTOs' shape, query parameters, reasons or status codes. Only the `latestRequestAt`
  description is updated.
- Removing the log path. That is a later change, after every supported environment has the catalog.
- Lowering the portal's adapter timeouts. That is a separate portal step after the BFF release.
- Any ADAS change. Questions for ADAS are listed in the design's Open Questions.
- UI, i18n, RTL or accessibility work. The change adds no user-visible string and no loading surface.

## Acceptance criteria

- With `user_usage_hourly` in the caller's schema, every history and totals document names that entity, filters on
  `"hour"` and carries the own-rows predicate. Their shapes match a new golden file.
- Without it (`404`), or with a required column missing, the documents equal today's goldens byte for byte, and the
  responses equal today's.
- A mixed caller (the table listed but a required column hidden) falls back to the log, with one `warn` that names the
  columns.
- User and budget scopes on the rollup both sum `spend`. User-scope requests sum `requests`. Budget-scope and totals
  requests sum `calls`. `latestRequestAt` is absent on the rollup and present on the log path.
- A history or totals request never has more than 4 ADAS calls in flight (a unit test with a gated fake client).
- The response DTOs and the generated client are unchanged apart from the `latestRequestAt` description.
- `apps/chat-api/README.md` documents the catalog import, the grant and the rollup columns, and
  `npm run validate:docs` passes.
- Before merge: the old and new figures of one user and month compared on dev, timings recorded, and ADAS's answer on
  priced counts reflected in the spec.

## Rollback / compatibility

Not breaking for the API. Response shapes and the generated client are unchanged, and `latestRequestAt` was already
optional. Removing the table from an environment, or revoking its grant, puts that environment back on today's
documents with no BFF change. Reverting the commit restores today's behaviour everywhere. The cherry-pick into
`release-1.4` happens after merge, as a separate step.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `user-usage-history`: the history and totals routes choose their source per request (`user_usage_hourly` when the
  caller's schema lists it, else `dial_usage_log`). The rollup documents and figures are defined: spend is
  `deployment_price` in every scope, request counts follow the rollup columns, the user scope groups by root, there is
  no `latestRequestAt`, and windows are whole hours. Every history and totals request has at most 4 ADAS calls in
  flight. The sessions route is unchanged.
- `dial-analytics-client`: a call may name the statuses it expects. The transport logs them at `debug` instead of
  `warn`, so environments without the rollup do not log a `warn` for every request's `404` schema read.

## Impact

- **Code:** `apps/chat-api/src/usage-history/`: `queries/usage-history.queries.ts` (source descriptor and rollup
  constants), `usage-analytics.ts` (rollup schema discovery, the call limiter), `usage-history.service.ts`,
  `usage-totals.service.ts`, `usage-history.mapper.ts` (grouping passed in, latest request optional),
  `dto/user-usage-history-response.dto.ts` (`latestRequestAt` description), and their tests plus a new rollup golden
  file.
- **OpenAPI:** the `latestRequestAt` description in `libs/chat-api-client/openapi.json`, regenerated with
  `npm run openapi`. No operation or type changes.
- **Docs:** `apps/chat-api/README.md` (ADAS prerequisites, the rollup column table) and the `user-usage-history` spec.
  The repository keeps no changelog file. The behaviour change goes in the PR description and from there into the
  release notes.
- **Deployment:** each environment imports ADAS's recommended catalog with `user_usage_hourly` and the
  `user_usage_rollup` pipeline, and grants the portal's readers `get`/`read` on it with the own-rows `rows` policy
  (plus `sensitive` and a `columns` allowlist for budget histories). Until it does, it keeps today's behaviour.
- **Upstream:** the rollup refresh fix, epam/ai-dial-analytics#131 (open on 2026-12-15). The table's structure does
  not change with it.
- **Shared libs, i18n, UI:** none.
