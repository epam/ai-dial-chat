# Proposal

## Why

A budget's usage history groups its paid model rows by `deployment` in the model ranking and the per-day split
(`apps/chat-api/src/usage-history/queries/usage-history.queries.ts:289`, `:312`). A package's history therefore names
the model that served each call, never the tier alias, router or application the user called. DIAL Core now writes,
on every analytics row of a request, `root_deployment`: the deployment or route the client called
(epam/ai-dial-core#2419, `development`, backport to `release-0.51` pending). DIAL Analytics 0.25 stores it as the
nullable column `dial_usage_log.root_deployment` (epam/ai-dial-analytics#107). Cost per root is `sum(deployment_price)`
grouped by it. A portal client wants the history grouped by what the user called, optionally with the models that
served each root. Operators need to choose the grouping, because rows written before Core 0.51 have no root.

The same change moves chat-api to `@epam/ai-dial-typescript-sdk` `0.4.0-dev.6`, the SDK's `development` build. That
bump is independent of the breakdown.

## What Changes

- **SDK.** `apps/chat-api/package.json` pins `@epam/ai-dial-typescript-sdk` to exactly `0.4.0-dev.6`, and
  `package-lock.json` is updated with npm. This is its own task and commit. It is additive for chat-api: since `0.3.1`
  only the Core OpenAPI changed (#85, #87, #90), `src/analytics/` and `AnalyticsComponents` are unchanged, and the
  Core types chat-api reads are unchanged or only widened (design D1).
- **Mode setting.** New server-only variable `ANALYTICS_BUDGET_BREAKDOWN`: `model` (default), `root` or
  `root_nested`. It is a string enum validated at boot (an invalid value fails startup), and it has the config-registry
  key `analytics.budgetBreakdown`, shaped like `analytics.timeoutMs`. Follows the `SPENDING_LIMITS_MODE` pattern
  (`apps/chat-api/src/config/env/feature-flags.env.ts:205`).
- **Scope.** The mode applies only to a history narrowed to a budget. The user's whole history keeps counting root
  spans in every mode, has no `servedBy` and needs no new column.
- **`model`.** The same output and the same query documents as today. No query names `root_deployment`.
- **`root`.** The budget's paid model rows are grouped by `root_deployment` in the ranking and the per-day split, still
  summing `deployment_price`. `byModel` keeps the top 10 named roots and `other`. Rows without a root form one entry
  `unattributed`, which is never folded into a named root or into `other`, and counts in `totals`. `daily[].byModel`
  uses the same keys.
- **`root_nested`.** As `root`, plus `servedBy` on every named root entry: the models that served that root in the
  window, with spend and requests, highest spend first. `other` and `unattributed` have none.
- **Strict column check.** In `root` and `root_nested`, budget scope also requires `root_deployment` in the caller's
  schema of `dial_usage_log`. Without it the answer is `available: false, reason: unavailable`, with one `warn` line
  naming the column, ADAS 0.25 and the mode. There is no fallback to `model`, no new reason, and no query names the
  missing column. The check runs after the existing `budget_unsupported` check
  (`apps/chat-api/src/usage-history/usage-history.service.ts:156`), whose order does not change.
- **Response and OpenAPI.** `UsageHistoryModelEntryDto` gains optional `servedBy` (new `UsageHistoryServedByEntryDto`),
  and `UsageHistoryBudgetDto` gains optional `breakdown`. The `deployment` and `requests` descriptions state their
  meaning per scope and mode. The spec and client are regenerated with `npm run openapi`.
- **Queries.** The documents stay fixed: only bound values vary. Root modes add two fixed queries, both in the existing
  third step: a per-day query for the rows without a root, and, for `root_nested`, a served-by query for the named top
  roots (design D4, D5). A request makes at most seven ADAS calls in at most three sequential steps.

### Decisions (recommendation first)

- **Reserved identifier: `unattributed`**, in both `byModel` and `daily[].byModel`. In root modes a real root named
  `unattributed` or `other` is never listed by name: its usage counts in `other`, which then exists. Both reserved
  names then always mean the remainder and the rows without a root, and `other` never carries `servedBy`. `model` mode
  keeps today's rule for a real `other`: it is folded into `other` whenever a remainder exists, and listed by name
  otherwise.
- **Echo the mode: yes.** `budget.breakdown` (`model` | `root` | `root_nested`) is sent on every available budget
  response. A client then labels the rows and explains `unattributed` without guessing from `servedBy`. Rejected: no
  echo, which leaves a client to guess from the names: a `root` history of direct model calls reads exactly like a
  `model` one.
- **`servedBy` bound: no cap per root.** The served-by query reads at most 1000 (root, model) rows, the ranking's row
  limit, for the at most 10 named roots. At that limit the lowest-spend pairs are cut, and each root whose listed
  models sum below its own spend ends its `servedBy` with an `other` entry holding the difference. `servedBy` therefore
  always sums to its root, and no partial figure is returned.
- **Rounding of `servedBy`.** Each `spend` is rounded on its own to 6 decimals, half away from zero, like every other
  spend. The exact sums are equal, so the rounded parts may differ from the rounded root spend by at most 0.0000005
  per entry, the "up to rounding" rule `byModel` already has against `totals`.
- **NULL roots in the per-day split: a separate query (option b).** Option (a), a `coalesce` group expression, is not
  possible: ADAS's structured `fn` has no `coalesce` (its `ExprTranslator` rejects the name as an unsupported function,
  and `SqlFunctionCatalog` lists it as SQL-only, with no `dsl_function`). The new query is sent only when the ranking
  lists a row without a root or fills its page (design D4).
- **`root_nested` source: a separate served-by query.** Grouping the ranking by `[root_deployment, deployment]` and
  summing the roots in the BFF was rejected, because at the 1000-row limit a root's sum would silently miss its cut
  pairs and the top 10 could be wrong (design D5).
- **Transition: operators keep `model` until Core 0.51 (with #2419) has written rows for a full month window.** Rows
  written earlier have no root, so a deployment that switches sooner shows a month that is mostly `unattributed`.

### Non-goals

- The `release-1.4` backport.
- A second level (`servedBy`) or a root grouping for the user's whole history.
- A per-row fallback for rows without a root, or any use of `execution_path`.
- Portal, DIAL Core and DIAL Analytics changes.
- A UI in `apps/chat`. No user-visible strings, i18n keys, RTL or accessibility surface.

### Alternatives considered

- **A request parameter instead of a server setting** — rejected: the mode depends on what the deployment's Core and
  ADAS write, which an operator knows and a browser does not. It would also add browser input that shapes a query.
- **Fall back to `model` when the column is missing** — rejected: a client would show model names under a label it
  chose for roots. The strict check fails loudly instead.
- **Per-day `coalesce` / `or` branch / `case` column** — see design D4 for each.

## Acceptance criteria

- With `ANALYTICS_BUDGET_BREAKDOWN` unset or `model`, every query document and every response is byte-for-byte as
  before, except the added `budget.breakdown: "model"` on budget responses.
- In every mode, the user's whole history sends today's documents and has no `servedBy` and no `breakdown`.
- In `root`, the budget's ranking and per-day queries group by `root_deployment`; `byModel` holds at most 10 named
  roots, then `other`, then `unattributed`, and those keys are the only `daily[].byModel` keys.
- In `root_nested`, every named root entry has `servedBy`, sorted by spend, whose exact sum equals the root's.
- In a root mode, a caller's schema without `root_deployment` gives `{ "available": false, "reason": "unavailable" }`,
  one `warn` line that names `root_deployment`, ADAS 0.25 and the mode, and no query naming the column.
- An invalid `ANALYTICS_BUDGET_BREAKDOWN` fails startup. The value never reaches the client-config response.
- `npm run openapi:check` passes with the new optional fields. `apps/chat` has no caller to update.
- chat-api builds and its tests pass on `@epam/ai-dial-typescript-sdk` `0.4.0-dev.6`.

## Rollback / backward compatibility

Not breaking. `servedBy` and `breakdown` are optional response fields, and a client that does not know them ignores
them. The default `model` keeps today's output. To roll back the behavior, set `ANALYTICS_BUDGET_BREAKDOWN=model` (or
unset it) and restart. To roll back the code, revert the breakdown commits; the SDK commit reverts on its own. No data
migration.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-usage-history`: adds "Budget breakdown mode"; modifies "Available response shape", "Daily series", "Model
  breakdown", "Unavailable states", "Fixed server-side queries", "Bounded upstream work", "Server-only analytics
  configuration", "Feature exposure and observability" and "Usage history narrowed to one budget".
- `managed-config-contract`: modifies "Schema 1.2.0 managed set". The registry count rises to 54 keys (30 local-only),
  because `analytics.budgetBreakdown` is a new local-only key; the managed set does not change. Found during apply:
  `config-registry.constants.spec.ts` asserts the count.

## Impact

- `apps/chat-api/src/usage-history/`: queries, mapper, service, response DTO, a new `types/` enum, tests.
- `apps/chat-api/src/config/env/integrations.env.ts`, `config/validation.spec.ts`,
  `config/tests/environment-composition.spec.ts`.
- `apps/chat-api/src/app-config/config-registry/config-registry.constants.ts` and its tests under
  `app-config/tests/`.
- `libs/chat-api-client` regenerated (`openapi.json`, `models/index.ts`). No frontend caller: `apps/chat` does not call
  `getUserUsageHistory`.
- `apps/chat-api/package.json` and `package-lock.json` (SDK).
- Docs: `apps/chat-api/README.md` (environment table, "Usage history (DIAL Analytics)"), `apps/chat-api/.env.template`,
  the `docs/architecture.md` route row.
- No shared lib or global provider is touched. No i18n.
