# Proposal

## Why

DIAL Core `development` now writes analytics rows for calls that fail or that spending limits refuse
(`analytics.collectFailedRequests`, on by default, epam/ai-dial-core#2320, not yet released), and DIAL Analytics
ingests them unchanged. Those rows have no price. The usage history and the totals route count every row in their
scope with `count()`, so once a Core with #2320 runs, failed and refused calls inflate `requests` and can surface
groups and days that cost nothing.

## Problem

The scope of every request figure is defined by row presence:

- `apps/chat-api/src/usage-history/queries/usage-history.queries.ts:288` (`scopePredicates`): without a budget, root
  spans (`parent_deployment IS NULL`); with a budget, rows whose `budget_outcome` is `paid`.
- `usage-history.queries.ts:549` (`PAID_SCOPE`): the totals route counts every `paid` row.
- `usage-history.queries.ts:346` (`REQUESTS_SELECT`): `count()` counts every row of that scope.

With #2320 the scopes gain rows that cost nothing:

- **Without a budget.** Failed root spans (`success` false, or a stream that broke after its headers and kept `200`)
  and refused root spans (`budget_outcome` `exhausted` or `no_budget` in `enforce`) now count in `totals.requests`,
  `daily[].requests`, `byModel[].requests` and `byClient[].requests`. A root, model or client that only failed in the
  window is listed with spend `0`. `latestRequestAt` can name a failed call. A client that counts "days with at least
  one request" counts days that only had failures.
- **With a budget, and in the totals route.** `paid` already excludes refusals. It does not exclude failures. Core sets
  the outcome when the budget check passes, before the upstream call, and a failure after the check writes its row
  with that outcome and a NULL price. Examples are an upstream `503` and a broken stream. The `BudgetEnforcer` and
  `ModelCostCalculator` on Core `development` show this. So `paid` rows with no price inflate the budget history and
  `current.requests` / `previous.requests`.

Spend is not affected, because a NULL price adds nothing to a sum.

## Solution

Count a row only when it carries a price. Every usage query except the token totals gains one fixed scope conjunct:
`total_price IS NOT NULL` without a budget, and `deployment_price IS NOT NULL` with a budget and in the totals route.
The conjunct uses the price column that query already sums. It is sent as `ne` against a null literal, which ADAS
renders as `IS NOT NULL`. `count()` stays. Because the rows are filtered, and not only counted differently, every
figure follows the same rule: `requests`, the groups listed in `byModel`, `byClient` and `servedBy`, and
`latestRequestAt`.

- Q1–Q6 (`buildDailyTotalsQuery`, `buildModelRankingQuery`, `buildDailyTopModelsQuery`, `buildClientSplitQuery`,
  `buildDailyUnattributedQuery`, `buildServedByQuery`) and T1 (`buildPaidSpendTotalsQuery`) carry the conjunct, right
  after their existing scope conjuncts. The window bounds come first, then the own-rows predicate, then the scope,
  then the per-query extras.
- Q7 (`buildTokenTotalsQuery`) is unchanged. Tokens keep their own scope ("Prompt token totals").
- Spend, the windows, the ranking keys, rounding, the zero-filled days, the field names and shapes, the call counts
  and steps, and the unavailable reasons are unchanged. A day with only failed calls reads
  `{ "spend": 0, "requests": 0, "byModel": {} }`.
- The `REQUESTS_SCOPE` and totals `COUNTED` DTO descriptions, the spec wording and the README now say "priced user
  requests" or "priced model calls". They also say that failed calls, refused calls and calls to a model without
  `pricing` are not counted.

### Decisions (recommendation first)

- **The rule: rows with a price.** The history is a spend view: a request counts when it cost something, whatever its
  `success` flag. That covers a refused call and a broken stream that kept `200`.
  - Alternative `success = true`: it counts a broken stream that kept `200` but has no price, and it needs a second
    rule for refusals that report success. Rejected.
  - Known cost of the rule: a successful call to a model without `pricing` has a NULL price, and it stops counting. An
    application whose chain called only such models stops counting too. On an installation without pricing, the
    user's history then reads `requests: 0`. That is consistent with its spend of `0`, and the spec and README say so.
- **The mechanism: a filter conjunct, not `count(<price>)`.** `count(total_price)` would also give the right
  `requests`. But `max(request_time)` would still see failed rows, so `latestRequestAt` would name an uncounted call,
  against "Latest counted request". It would also need mapper code to drop `{0, 0}` groups. Without that code, a root
  or client that only failed would be listed, and an empty `other` could appear. The filter fixes all three in the
  documents. Alternative `count(<price>)`: rejected for those reasons. The user chose the filter during planning.
- **A failed-requests figure: none in this change.** A separate `failedRequests` field would need its own decisions:
  root spans or every row, and whether a refusal is a failure. That belongs in its own change.
- **Release: `development` only.** The change can be cherry-picked into `release-1.4` together with a DIAL Core
  release that includes #2320. `release-1.4`'s `apps/chat-api/src/usage-history` is identical to `development`'s
  today, so it would apply cleanly. It should not go in alone: on a Core without #2320, its only effect is to stop
  counting unpriced successful calls, which changes figures without fixing anything there. No Core release branch has
  #2320 yet (checked `release-0.50` and `release-0.51`).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-usage-history`: "Root-span counting" is replaced by "Priced root-span counting". The old requirement's
  scenario "A root span without a price counts as a request" states the opposite rule, and a MODIFIED block cannot
  drop a scenario, so the delta removes the old requirement and adds the new one. "Daily series", "Model breakdown",
  "Client breakdown" and "Latest counted request" count only priced root spans. "Usage history narrowed to one budget" and "Spend across all budgets" count
  only paid rows with a price. "Fixed server-side queries", "Own-rows predicate in every usage query" and "Spend totals
  fixed queries" name the priced-row conjunct and its position.

## Non-goals

- New response fields, including a failed-requests count. Sessions, and the window start.
- Changes to the token totals (Q7). A broken `/anthropic/v1/messages` stream keeps its relayed usage with no price,
  and those tokens still count in `tokens`.
- Changes to DIAL Core or DIAL Analytics.
- Any change in `apps/chat` or `libs/*`. Neither calls the two routes today: the only users of
  `getUserUsageHistory` and `getUserUsageTotals` are external clients, through the generated client.

## Acceptance criteria

- Q1–Q6 and T1 carry exactly one priced-row conjunct on the price column they sum. It comes after the window bounds,
  the own-rows predicate and the scope conjuncts, and before any `in` or root-null extra. Q7 carries none. The golden
  file shows the new user-scope and model-mode documents, and Q7's documents are byte-identical.
- No query document differs in anything else: select, group, sort, page and literals are unchanged.
- Mapper and service tests: a window whose only root spans failed (ADAS returns no priced rows) answers zero
  `requests` and `spend`, zero-filled days, `byModel: []` and no `latestRequestAt`. Paid budget rows with a price are
  counted as before.
- Totals: `current.requests` and `previous.requests` come from the priced-paid documents, and both windows' documents
  differ only in their timestamp literals.
- The DTO descriptions, the regenerated OpenAPI document and client (`npm run openapi`, `npm run openapi:check`), the
  README section "Usage history (DIAL Analytics)" and the spec deltas say "priced", and say what is not counted.
- `chat-api` lint, test and typecheck pass through `nx`, and so do `npm run validate:specs` and
  `npm run validate:docs`.
- The report says that no live DIAL Core with #2320 was checked, unless one was.

## Impact

- Code: `apps/chat-api/src/usage-history/queries/usage-history.queries.ts`. It gains one comparison operator (`ne`) in
  the local wire types and a priced-row conjunct. Also the DTO descriptions in `dto/user-usage-history-response.dto.ts`
  and `dto/user-usage-totals-response.dto.ts`. The mappers and services are unchanged. The tests are the golden file,
  `usage-history.queries.spec.ts`, the mapper and service specs, and the totals specs.
- API: same routes, fields and status codes. The OpenAPI descriptions change, and so does the regenerated
  `libs/chat-api-client`, in its descriptions only.
- Behaviour: `requests` drops, and `latestRequestAt` can move earlier or go away. This happens for failed calls,
  refused calls and calls to unpriced models. Spend is unchanged.
- i18n: no new user-visible strings.
- Scope: no shared lib, provider or context is touched.

## Rollback / compatibility

The change is not breaking: no field, type or status changes. Only the meaning of `requests` (and so of
`latestRequestAt`) narrows. Reverting the commit brings back the old scopes. ADAS translates `ne` against a null
literal to `IS NOT NULL` in every release of its repository (0.23.0 on), so no ADAS version gate or new unavailable
reason is needed.
