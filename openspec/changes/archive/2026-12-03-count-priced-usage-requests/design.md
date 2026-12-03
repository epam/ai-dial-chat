# Design

## Context

See proposal.md (Why, Problem) for the upstream change and its effect. The state this design builds on:

- `apps/chat-api/src/usage-history/queries/usage-history.queries.ts` builds every ADAS document. `windowFilter` puts
  the conjuncts in a fixed order: the window bounds, then `OWN_ROWS_PREDICATE`, then the scope from `scopePredicates`
  (the root-span predicate, or the three budget predicates), then a per-query extra (the `in` list of Q3 and Q6, the
  root-null comparison of Q5). `priceField` picks `total_price` without a budget and `deployment_price` with one.
  `REQUESTS_SELECT` is `count()`. T1 uses `PAID_SCOPE` and sums `deployment_price`. Q7 uses `tokenScope`, which reuses
  `scopePredicates` in budget scope and has no root-span predicate.
- The local wire type `UsageComparison` allows `eq`, `ge`, `lt` and `in`. The only null comparison is `isNull`:
  `eq` against a null literal, which ADAS renders as `IS NULL`.
- The mappers (`usage-history.mapper.ts`, `usage-totals.mapper.ts`) accept any group that ADAS returns.
  `rankDeployments` lists every named row. `selectTopDeployments` folds into `other` whenever more than 10 are named.
  `mapClientSplit` and `buildServedBy` list every row. A row with a NULL spend and a zero count is valid input today.
- `tests/usage-history.queries.golden.json` holds the user-scope and model-mode documents of Q1–Q4 and Q7. The
  root-mode documents (Q2, Q3, Q5, Q6) and T1 are asserted inline in `usage-history.queries.spec.ts`.
- ADAS's structured filter translates `ne` against a null literal to `isNotNull()`
  (`FilterTranslator`, ai-dial-analytics 0.23.0 on), and `eq` against one to `isNull()`, as used today.

## Goals / Non-Goals

**Goals:**

- One rule, priced rows, for every figure except `tokens`, enforced in the documents so that the mappers need no
  new logic.
- The smallest change to the documents: one conjunct per document, in a fixed position.

**Non-Goals:**

- Mapper or service logic changes, new fields, new unavailable reasons, new ADAS calls.
- Q7 changes. Tokens keep their own scope.

## Decisions

### D1. A priced-row conjunct in the scope of Q1–Q6 and T1

Add `'ne'` to `UsageComparison['op']`, and add an `isNotNull(name)` helper next to `isNull`. It compares `ne` against
`nullValue()`.

Make the price column a name that both the sum and the conjunct read, so they cannot drift apart. `priceColumn(budget)`
returns `'deployment_price'` or `'total_price'`. `priceField(budget)` becomes `field(priceColumn(budget))`.

`countedScope(budget)` is `[...scopePredicates(budget), isNotNull(priceColumn(budget))]`. Q1, Q2, Q3, Q4, Q5 and Q6
pass it to `windowFilter` in place of `scopePredicates(budget)`. `PAID_SCOPE` becomes
`[equals(BUDGET_OUTCOME_FIELD, PAID_OUTCOME), isNotNull('deployment_price')]`. `tokenScope` keeps
`scopePredicates(budget)`.

The resulting filter order is: the window bounds, the own-rows predicate, the scope conjuncts, the priced-row
conjunct, then the per-query extra. The own-rows predicate keeps its place right after the bounds in every document,
the `in` list stays last, and `windowFilter` does not change.

`REQUESTS_SELECT` stays `count()`. Every other column, the `group_by`, the `sort` and the `page` stay the same.

Alternatives:

- **`count(<price>)` and no filter change.** It gives the same `requests`. But the other figures would still read
  failed rows:
  - `max(request_time)` would let a failed call set `latestRequestAt`, against "Latest counted request".
  - `rankDeployments`, `mapClientSplit` and `buildServedBy` would list a group whose rows are all unpriced, as
    `{ spend: 0, requests: 0 }`.
  - `selectTopDeployments` would count those groups towards the 10, so it could add an `other` of `{ 0, 0 }`.

  Fixing these needs a `max(if(...))` that ADAS cannot express without a null-test scalar, and mapper filters in four
  places. Rejected. The user chose the filter during planning.
- **The conjunct as a separate `extra` argument of each builder.** That puts it after the `in` list, so its position
  differs between documents, and every builder has to remember it. Rejected. Folding it into the scope keeps one
  rule: the scope says which rows count.
- **`success = true` in place of the price test.** Rejected in proposal.md (Decisions).

### D2. What stays exactly the same, and why

- **Spend.** A NULL price adds nothing to `sum`. A day or group whose rows were all unpriced used to answer a NULL
  sum, read as `0`. Now it answers no row. A missing day is zero-filled and a missing group is not listed. The spend
  of every listed figure is the same sum as before.
- **Ranking.** The sort keys (`usage_spend_rank` desc nulls last, `usage_requests` desc, name asc) do not change. The
  `requests` tie-break now compares priced counts. Only a group with no priced row could have a NULL spend rank.
  Those groups now leave the page, so Q2's 1000-row page can hold more priced groups.
- **Call counts and steps.** No call is added. Q3, Q5 and Q6 are skipped under the same conditions, which can now hold
  more often: no named group, no row without a root. The documented upper bounds (seven and eight calls in three
  steps) stay.
- **The unavailable reasons.** Each document already sums the column it now also filters on. A caller whose ADAS view
  hides that column already fails the query today, so the conjunct adds no failure mode. No new discovery check or
  unavailable reason is needed.
- **Q7.** Its document stays byte-identical in both scopes, and the golden file proves it.

### D3. Budget scope and totals use `deployment_price`

Core sets `budget_outcome` when the budget check passes (`BudgetEnforcer` sets the `paid` check on the context).
That happens before the upstream call. An error row written after it (epam/ai-dial-core#2320) keeps the outcome and
has no cost, because `ModelCostCalculator` returns null without token usage. So `paid` alone still counts failed
calls. The test goes on the column the scope already sums: `deployment_price` for a budget history and for T1. The
refusals (`exhausted`, `no_budget`) were already excluded by `paid` and stay excluded.

### D4. DTO descriptions and OpenAPI

`dto/user-usage-history-response.dto.ts`:

- `REQUESTS_SCOPE`: "Without `budget`, priced user requests (root spans with a price); with `budget`, priced model
  calls the budget paid for. Failed and refused calls, and calls to a model without pricing, carry no price and are
  not counted."
- The `latestRequestAt` description: "the latest root span" becomes "the latest priced root span", and "the latest
  model call that budget paid for" becomes "the latest priced model call that budget paid for".

`dto/user-usage-totals-response.dto.ts`: `COUNTED` becomes "Only priced model calls a budget paid for count
(`budget_outcome` `paid` with a `deployment_price`, whatever the cost object and policy). Failed calls, calls charged
to no budget, and rows written before DIAL Core logged the charged budget are not counted."

Run `npm run openapi`. The OpenAPI document and the regenerated `libs/chat-api-client` change in their descriptions
only. `npm run openapi:check` then passes.

### D5. Tests

The counting happens in ADAS, so the BFF tests prove two things: the documents carry the rule, and the response is
right for the rows ADAS returns under it.

- **Golden.** Regenerate `user.*` and `model.*` for `dailyTotals`, `modelRanking`, `dailyTopModels` and
  `clientSplit`. `tokenTotals` must stay byte-identical. Update `_comment` to name this change and its D1.
- **Builders** (`usage-history.queries.spec.ts`):
  - Each of Q1–Q6 in user, model and root modes carries exactly one `ne`/null conjunct, on the column its `sum`
    reads. It is at index 4 of `filter.args` in user scope and at index 6 in budget scope, and any extra comes after
    it.
  - T1 carries it on `deployment_price` at index 4.
  - Q7 carries no `ne`.
  - The existing "differs only in timestamp literals" tests keep passing.
  - Replace the documented T1 example with the spec's new JSON.
- **Service** (`usage-history.service.spec.ts`):
  - Each query's fake ADAS answers as ADAS would under the filter it receives. If the filter has the priced-row
    conjunct, a window whose root spans all failed has no rows. If it lacks the conjunct, the fake returns the
    failed rows: a NULL spend and a count of `2`.
  - The response is `totals: { spend: 0, requests: 0 }`, zero-filled days, `byModel: []`, no `byClient` entry and no
    `latestRequestAt`.
  - The same test in budget scope covers `paid` rows with a NULL `deployment_price`.
  - A budget test with priced paid rows keeps its current figures.
- **Mapper** (`usage-history.mapper.spec.ts`): Q1 and Q2 answers in which ADAS omitted a failed-only day and group
  map to a zero day and no entry, with no new branch. Budget rows with a price map as before.
- **Totals** (`usage-totals.service.spec.ts`, `user-usage-totals.controller.integration.spec.ts`):
  - Both window documents carry the priced-row conjunct.
  - With a fake that drops NULL-price `paid` rows under it, `current.requests` and `previous.requests` count only the
    priced rows.

## Risks / Trade-offs

- **[Successful calls to unpriced models stop counting]** On an installation without `pricing`, the history reads
  `requests: 0` and has no `latestRequestAt`. → This is the chosen rule (proposal.md). The spec, the DTO and the
  README say it, so nobody reads `0` as a fault.
- **[`ne` against null has not run against a live ADAS from this BFF]** If an ADAS build rejected it, every history
  and totals request would answer `unavailable`, logged at `error` with the ADAS status. No partial data would be
  returned. → The translator supports it in every ADAS release. The implementation report says whether it was run
  against a live ADAS.
- **[No live DIAL Core with #2320 was checked]** The claims about the upstream rows come from Core's code and
  archived change, not from a running Core. → The report says so. The behaviour does not depend on #2320: without
  it, the conjunct only drops unpriced successful calls.
- **[Tokens of a broken Messages stream]** Such a row keeps its relayed usage with no price. It now counts in
  `tokens` but in no request. → Out of scope (proposal.md Non-goals). Q7 is unchanged.
- **[Figures drop on upgrade]** `requests` falls when the BFF ships, or when Core with #2320 starts writing error
  rows, whichever comes later. → The README notes the change. The release note says the change ships with, or after,
  a Core release that includes #2320.

## Migration Plan

- `development`: merge after review. No configuration, environment variable or ADAS change is needed.
- `release-1.4`: cherry-pick only together with a DIAL Core release that includes #2320. The `usage-history` tree of
  `release-1.4` matches `development` today, so the pick applies cleanly.
- Rollback: revert the commit, then rerun `npm run openapi`. No data or state needs migrating.
