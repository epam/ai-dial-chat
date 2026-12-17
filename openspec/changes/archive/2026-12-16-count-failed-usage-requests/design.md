# Design

## Context

See proposal.md (Why, Problem). The facts below were checked in this repository at `28e2afddf` and in DIAL Core and
DIAL Analytics (ADAS) `development` on 2026-12-16, except where a source is named.

- **The price condition.** `isNotNull(source.paidSpendField)` is in `countedScope` (budget branch), `paidScope` (the totals,
  T1) and `pricedModelScope` (the token totals Q7, and the sessions documents S1, S2, S3 and S5). The log's user scope
  is `LOG_SOURCE.userScope`: `parent_deployment IS NULL`, `total_price IS NOT NULL`. The rollup's is
  `HOURLY_SOURCE.userScope`: `deployment <> ''`.
- **Counts.** On the log `count()`. On the rollup `sum(requests)` (top-level requests) in user scope and `sum(calls)` (calls
  at any depth) in budget scope and the totals. That `requests` and `calls` include calls without a price was seen on dev
  in epam/ai-dial-chat#10332. The rollup's pipeline definition is not in ADAS's public repository, so its exact rule for
  `requests` is not confirmed from source (task 1.1).
- **Paid and failed.** DIAL Core sets `paid` when it picks the payer, before the upstream call, and `exhausted` or
  `no_budget` when it refuses. A call that fails afterwards keeps `paid` and gets no price. Each call has one outcome.
- **Rows without a price.** They are failed calls (epam/ai-dial-core#2320), refused calls, successful calls to a model
  without `pricing`, and calls that never have a price: an application's own row, an MCP request, `rate`, `tokenize` and
  similar feature calls. Core leaves `deployment` out when it answered before it resolved one (an unknown deployment).
- **`deployment` on the log.** It is a non-nullable string in ADAS's `dial_usage_log`, so a row without one holds `''`.
- **NULL sums.** A group without a price has `sum(...)` NULL, and `to_string` of it is NULL. `parseSpend` reads NULL as `0`.
  Q2, Q4 and Q6 sort by numeric spend descending with `nulls: 'last'`.

## Goals / Non-Goals

**Goals:**

- One counting rule per scope, the same on both sources, expressed only in the fixed documents.
- No change to the services, the columns a request needs, or the number of ADAS calls. In the mappers, only the two
  rules of D4 and D6.

**Non-Goals:**

- The same `byModel` and `byClient` on both sources. The log groups by the root call's own `deployment` and client. The
  rollup groups by `root_deployment` and books each call to its own client (epam/ai-dial-chat#10332). Only the counts of
  a window and of a day are made equal.
- Moving the sessions documents to the new rule (proposal.md, Non-goals).

## Decisions

### D1. Drop the price condition from the budget scope and the totals

`countedScope` returns `budgetPredicates(budget)` for a budget, and `paidScope` returns only `budget_outcome = 'paid'`, on
both sources. `budget_outcome = 'paid'` is what keeps refused calls out (question 2, decided 2026-12-16), so no new
condition is needed.

`paidSpendField` stays in `UsageSource`: it is still the column summed, and `pricedModelScope` still tests it.
`deployment_price` and `spend` therefore stay required columns, and the README's column tables and `TOTALS_FIELDS`,
`HOURLY_TOTALS_FIELDS` and `hourlyHistoryFields` do not change.

Alternative: keep the condition and add failed calls from a second query. Rejected: one more ADAS call per request to get
what the same query returns without the condition.

### D2. The log's whole history tests `deployment`, not the price

`LOG_SOURCE.userScope` becomes `[parent_deployment IS NULL, deployment <> '']`, the second one being the rollup's own
condition (`isNotEmpty(DEPLOYMENT_FIELD)`). Two reasons for it:

- It is the rule the rollup applies, so both sources count the same root calls.
- Without it, a request that reached no deployment would give the model ranking a row with an empty name. The mapper
  rejects an empty name on the log (`parseName`), so one such request would make the whole history `unavailable`.

Spend cannot drop because of it: a priced root row with an empty `deployment` already makes today's history
`unavailable`, so no available history contains one.

**Every kind of root call counts**, not only model calls: an MCP request to a toolset (its protocol requests, such as
`initialize` and `tools/list`, included) and feature calls such as `rate` are root calls with a `deployment`. The price
condition hid them on the log.

Alternative: leave them out on the log by `event_kind`. Rejected: the rollup has no such column, so the two sources would
count differently, which is what this change removes. If they should not count, that is a separate decision that needs
ADAS to change the rollup first. Task 1.1 checks that the rollup counts them too. If it does not, the work stops there
and the log's condition is decided again before any code is written.

### D3. The token totals keep the price condition

Q7 keeps `pricedModelScope`: the cache hit rate needs calls that were really served. The S1, S2, S3 and S5 documents
share that function and do not change either.

On the rollup the condition works per row, so a failed call that shares its row with a priced one can still add tokens it
reported (a Messages stream that broke keeps the usage relayed so far). That is today's behaviour and it stays.

### D4. Entries and days without spend

- **Order.** A model, root, served-by model or client whose calls all lack a price has spend `0`. ADAS sorts its NULL sum
  last, and the mapper sorts by spend, then requests, then name. It therefore comes after every entry with spend, and
  among its equals by requests.
- **Top 10.** It takes a named place only when fewer than ten entries have spend, so it never pushes a paid one out. The
  ranking page (1000 rows) and the served-by page also cut NULL sums first.
- **`other`.** An eleventh entry creates `other` even when it has no spend, so `other` can read spend `0` with requests
  above zero. Two existing rules then also apply: outside a root breakdown a real deployment named `other` joins the
  remainder, and the enrichment's own client label `other` joins each day's `other`. The place it frees goes to the next
  entry only when that one has spend (`topWithoutReserved`). Otherwise an entry without spend would stand in for a paid
  one, so fewer than ten can be named (found in review, 2026-12-16).
- **Days.** A day with only such calls reads spend `0` and its `requests`. Its `byModel` and `byClient` keep their keys with
  the value `0`, because a key is omitted only when both spend and requests are zero (`isEmptyUsage`). A client that
  counts active days by `requests` counts this day. This is the behaviour change to call out in the PR.

Only the `other` rule needs code. The mapper specs get cases that pin all of it.

### D5. `latestRequestAt` follows the counted rows

Q1 selects `max(request_time)` over the rows it counts, so on the log a failed call now moves `latestRequestAt`. This is
accepted: it is the latest request, and "the latest row that `totals` counts" stays true word for word. Keeping the old
meaning would need a conditional aggregate and a second definition of "counted". On the rollup the field stays absent.

### D6. Prove the rule with a small query evaluator in tests

Today's specs compare documents and return canned rows, so they cannot show that a given call counts. Add
`apps/chat-api/src/usage-history/tests/usage-query-evaluator.ts`: it runs a `UsageQuery` over in-memory rows with SQL NULL
rules. It supports only what the history and totals documents use (`and` of `eq`, `ne`, `ge`, `lt`, `in`; `count`, `sum`,
`max`, `to_string`, `date_trunc`, `if`, `equals`; `group_by`) and throws on anything else.

One list of calls feeds both sources: as log rows, and grouped into rollup rows by hour, root, deployment, client and
budget. The existing fake ADAS server of `usage-history-service.fixtures.ts` answers from it, so the cases run the real
services. A new spec, `usage-request-counting.spec.ts`, asserts the figures and that both sources give the same counts.
The evaluator replaces `unpricedAdas` and `UNPRICED_ROWS`, which imitate the condition this change removes.

The evaluator gives NULL for a sum over no row, also for the rollup's counts. ClickHouse gives `0` when the column is not
nullable, and whether `calls` is could not be confirmed. The totals mapper therefore reads a row whose spend and count
are both null as no paid call, so a user without paid calls gets zeros and not `unavailable` whichever it is.

The grouping into rollup rows is this repository's model of ADAS's pipeline, not the pipeline. Task 1.1 and task 5.3
compare with the real one.

Alternative: only update the goldens and canned rows. Rejected: a wrong condition would pass, because the canned answer
does not depend on it.

### D7. Golden documents that change

Only a conjunct changes. Selects, groups, sorts and pages stay byte for byte.

| File | Section | Documents | Change |
| --- | --- | --- | --- |
| `usage-history.queries.golden.json` | `user` | `dailyTotals`, `modelRanking`, `dailyTopModels`, `clientSplit`, `dailyClientSplit` | `total_price IS NOT NULL` becomes `deployment <> ''` |
| `usage-history.queries.golden.json` | `model` | the same five | `deployment_price IS NOT NULL` removed |
| `usage-hourly.queries.golden.json` | `totals` | `current`, `previous` | `spend IS NOT NULL` removed |
| `usage-hourly.queries.golden.json` | `model` | the same five | `spend IS NOT NULL` removed |
| `usage-hourly.queries.golden.json` | `root` | the same five, `dailyUnattributed` | `spend IS NOT NULL` removed |
| `usage-hourly.queries.golden.json` | `rootNested` | the same five, `dailyUnattributed`, `servedBy` | `spend IS NOT NULL` removed |

That is 10 of 12 log documents and 20 of 30 rollup documents. Unchanged: every `tokenTotals`, the rollup's whole `user`
section, and all of `usage-sessions.queries.golden.json`. The log's totals document and its root-mode documents are in no
golden file. `usage-history.queries.spec.ts` pins them inline and changes with them. The `_comment` of both changed
files gets a sentence that names this change.

### D8. Documentation

- `apps/chat-api/README.md`: the first paragraph of "Usage history (DIAL Analytics)", "Failed and refused calls", "How far
  the figures reach", "Per budget (package)", "Spend totals" and, for the rollup, "Calls without a price on the rollup".
- DTO descriptions: `REQUESTS_SCOPE` and `latestRequestAt` in `user-usage-history-response.dto.ts`, `COUNTED` in
  `user-usage-totals-response.dto.ts`. Then `npm run openapi`.
- Comments in `usage-history.queries.ts` that state the old rule: the header, `UsageSource.paidSpendField` and
  `userScope`, `budgetPredicates`, `HOURLY_SOURCE.userScope`, `countedScope`, `paidScope` and T1.
- `docs/architecture.md` names the sources and the budget outcome, not the price condition, for these two routes. Task 5.2
  confirms that no sentence there states the old rule.

Authorization, caching, logging and configuration do not change.

## Risks / Trade-offs

- [On the log, root calls that never have a price start to count: MCP requests to a toolset, `rate`, `tokenize`] → Same
  rule as the rollup (D2). Stated in the README and the PR. Task 1.1 measures how many there are before any code.
- [Request counts rise at once for every client, with no flag] → Intended. The PR lists the behaviour changes, and the
  dev comparison explains each difference.
- [Cost per request computed by a client drops, since failed calls add a request and no spend] → Stated in the PR.
- [A budget's sessions show fewer requests than its history until the sessions route follows] → Stated in the README.
- [An outage with many client retries raises `requests`] → Intended: each is a request. Core writes one row per request.
- [One user request can make several paid calls (an application's calls, or the candidates a router tries), and the failed
  ones with a row now count in the budget's `requests`] → A budget's `requests` is documented as model calls, not user requests. The whole history
  still counts the request once.
- [A paid row with an empty `deployment` would make a budget history in `model` mode `unavailable`, and the price
  condition no longer hides it] → Core picks the payer for a resolved model, so such a row is not expected. Task 1.2
  checks dev for one.
- [The evaluator could hide an error by being wrong itself] → It throws on anything it does not know, has its own NULL
  cases, and dev is compared at the end (task 5.3).

## Migration Plan

1. Merge to `development`, before `reduce-usage-history-queries` starts. No configuration or ADAS change is needed.
2. A cherry-pick into a release branch is a separate step that needs explicit approval.

Rollback: revert the commit. Nothing is stored, so the old figures return with the next request.
