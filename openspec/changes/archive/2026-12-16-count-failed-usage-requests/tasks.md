# Tasks

Slicing: risk-first, then vertical. Group 1 checks on dev that the two sources can agree. Group 2 changes budget histories
and the totals on both sources, group 3 the whole history on the log, group 4 pins entries and days without spend. Each
group lands its own tests and docs.

Working rules:

- Read `apps/chat-api/AGENTS.md` first. Relative imports stay extensionless.
- Nothing under `libs/chat-api-client` is edited by hand.
- This is a public repository. Cite upstream work only as `owner/repo#number`. No internal links, hostnames, names or
  measured figures go into tracked files. Dev results are recorded locally.
- Branch `feat/count-failed-usage-requests`. Nothing is pushed and no PR is opened without the user's go-ahead.

## 1. Preconditions on dev (design.md Context, D2)

If a check fails, stop and report before group 2. They need a dev user token and read access to both tables.

- [x] 1.1 For one user and closed past days, compare per day the rollup's `sum(requests)` with `deployment <> ''` and the
      log's `count()` with `parent_deployment IS NULL` and `deployment <> ''`, then the log's count split by `event_kind`
      (MCP, `rate` and other feature calls apart). Verification: the daily counts are equal, and the number of root calls
      that are not model calls is recorded and reported to the user. If the rollup leaves a kind out, the log's condition
      in D2 is decided again with the user.
- [x] 1.2 For the same user and days, compare the rollup's `sum(calls)` and the log's `count()` over
      `budget_outcome = 'paid'`, and count `paid` log rows with an empty `deployment`. Verification: the counts are equal,
      and no such row exists. If one does, a budget history in `model` mode would become `unavailable` (design.md Risks).
- [x] 1.3 Save the "before" figures of one user's current month: whole history, each budget history and the totals, on
      each source available. Verification: a local table of spend, requests and `tokens` per figure, for task 5.3.

## 2. Budget histories and the totals, on both sources (design.md D1, D6)

- [x] 2.1 Add `apps/chat-api/src/usage-history/tests/usage-query-evaluator.ts` (design.md D6) with
      `tests/usage-query-evaluator.spec.ts`: a comparison with NULL matches nothing, `eq`/`ne` with a null literal test for
      NULL, `sum` and `max` skip NULL and give NULL over no value, a global aggregate over no row gives one row, and an
      unknown operator or function throws. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-query-evaluator.spec.ts` passes.
- [x] 2.2 Add to `usage-history-service.fixtures.ts` a call list type, its two projections (log rows, and rollup rows
      grouped by hour, root, deployment, client and budget) and a fake ADAS handler that answers from them through the
      evaluator. Verification: with the unchanged queries, a first case in the new `tests/usage-request-counting.spec.ts`
      returns today's figures for priced calls from both sources.
- [x] 2.3 In `queries/usage-history.queries.ts`, drop `isNotNull(source.paidSpendField)` from `countedScope` and `paidScope`,
      keep it in `pricedModelScope`, and correct the comments design.md D8 lists for them. Update the `model` section of
      `usage-history.queries.golden.json`, the `totals`, `model`, `root` and `rootNested` sections of
      `usage-hourly.queries.golden.json` and their `_comment`, exactly as design.md D7 lists. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts apps/chat-api/src/usage-history/tests/usage-hourly.queries.spec.ts apps/chat-api/src/usage-history/tests/usage-sessions.queries.spec.ts`
      passes with its inline documents updated. The diff of the golden files shows only removed price conjuncts. The
      sessions golden and every `tokenTotals` are unchanged.
- [x] 2.4 Add cases to `usage-request-counting.spec.ts`, each on both sources: a failed paid call counts in the budget's
      history and in both totals windows, and adds no spend and no tokens; calls refused with `exhausted` and
      `no_budget` count in neither; a failed call counts the same whether or not it shares an hour with a priced one;
      spend equals the sum of the priced calls; `root` and `root_nested` count failed calls, under `unattributed` too.
      Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-request-counting.spec.ts` passes.
- [x] 2.5 Replace the cases that pin the old rule for budgets and totals in `usage-history.service.totals.spec.ts`,
      `usage-history.service.budget.spec.ts`, `usage-history.service.rollup.spec.ts` and `usage-totals.service.spec.ts`, and
      rename the `priced rows` describe block to `counted rows`. Verification: `npm run test:file --` with these four files
      passes, and no case was dropped without a replacement.
- [x] 2.6 Update `COUNTED` in `dto/user-usage-totals-response.dto.ts`, and the budget and rollup parts of
      `REQUESTS_SCOPE` in `dto/user-usage-history-response.dto.ts`. In `apps/chat-api/README.md` update "Per budget
      (package)", "Spend totals" and "Calls without a price on the rollup", which no longer needs a priced count, and add
      that a budget's sessions still count only priced calls. Run `npm run openapi`. Verification:
      `npm run openapi:check` and `npm run validate:docs` pass, the `openapi.json` diff has descriptions only, and
      `npm exec nx run-many -- -t build,lint -p chat-api-client` passes.
- [x] 2.7 Run `npm run verify:changed` for the slice. Verification: it passes (see task 6.6 for the run).

## 3. The whole history on the log (design.md D2, D5)

- [x] 3.1 Set `LOG_SOURCE.userScope` to the root-span predicate and `isNotEmpty(DEPLOYMENT_FIELD)`, with its comments. Update
      the `user` section of `usage-history.queries.golden.json`, five documents. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts apps/chat-api/src/usage-history/tests/usage-analytics-columns.spec.ts`
      passes, and the README column tables did not need a change.
- [x] 3.2 Add cases to `usage-request-counting.spec.ts` for the whole history: failed, refused and unpriced root calls count
      with no spend; a root call with an empty `deployment` does not count and the history stays available; an MCP request
      counts; the "Mixed calls of one day" scenario gives equal `totals.requests` and `daily[].requests` on both sources;
      `latestRequestAt` on the log is the time of a later failed call, and is absent on the rollup. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-request-counting.spec.ts` passes.
- [x] 3.3 Replace the user-scope cases that pin the old rule in `usage-history.service.totals.spec.ts` and
      `usage-history.service.availability.spec.ts`, and remove `unpricedAdas` and `UNPRICED_ROWS` from the fixtures.
      Verification: `npm run test:file --` with both files passes, and nothing references the removed helpers.
- [x] 3.4 Finish `REQUESTS_SCOPE` and update `latestRequestAt` in `dto/user-usage-history-response.dto.ts`. In
      `apps/chat-api/README.md` update the first paragraph of "Usage history (DIAL Analytics)", "Failed and refused calls"
      (MCP requests and feature calls included) and "How far the figures reach". Run `npm run openapi`. Verification:
      `npm run openapi:check` and `npm run validate:docs` pass, and the `openapi.json` diff has descriptions only.
- [x] 3.5 Run `npm run verify:changed` for the slice. Verification: it passes (see task 6.6 for the run).

## 4. Entries and days without spend (design.md D4)

- [x] 4.1 In `usage-history.mapper.spec.ts` replace the `priced rows` block with cases over rows whose spend is null: a
      model, a client and a served-by model with only failed calls are listed last with spend `0`; ten models with spend
      and an eleventh without give `other` with spend `0` and its requests; equal zero spend is ordered by requests, then
      name; a day with only failed calls has its requests, spend `0` and keys with the value `0`. No mapper code is
      expected to change. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.mapper.spec.ts` passes.
- [x] 4.2 State in `apps/chat-api/README.md`, at `byModel` and `daily`, where entries without spend sort and that a day can
      have requests and no spend. Verification: `npm run validate:docs` passes.

## 5. Integration checks

- [x] 5.1 Run `npm run verify:full` once. Verification: it passes, or a failure that also exists on `origin/development` is
      named as such.
      (2026-12-16: typecheck and lint pass, and every test passes but `UserMenuActions.spec.tsx` in `navigation-panel`, which
      this change does not touch. The format step reports only files that are not in git. Run without the local env files.)
- [x] 5.2 Run `npm run validate:specs`, `npm run spec:impact` and `openspec validate count-failed-usage-requests --strict`,
      and check that `docs/architecture.md` does not state the old rule. Verification: the first and third pass, and every
      spec `spec:impact` lists is covered by this change's delta or explained in the PR draft.
- [ ] 5.3 On dev, read the same user's month again with the new documents and compare with task 1.3. Verification: spend and
      `tokens` are equal apart from calls made since, every difference in requests is explained by calls without a price,
      and the two sources agree. The summary goes into the PR draft without figures. Say what was not run.

## 6. Review fixes (2026-12-16)

- [x] 6.1 Never give the top-10 place of a paid entry named `other` to one without spend, in `selectTopDeployments` and
      `selectTopClients` (design.md D4). Verification: new cases in `usage-history.mapper.spec.ts` for both lists.
- [x] 6.2 Read a totals row of nulls as zero in `usage-totals.mapper.ts`, and drop the fixture's assumption that the
      rollup's counts are not nullable (design.md D6). Verification: `usage-totals.mapper.spec.ts`, and a rollup window
      without paid calls in `usage-request-counting.spec.ts`.
- [x] 6.3 Let failed calls report tokens in `usage-request-counting.spec.ts`. Verification: the token cases fail without
      the priced-row condition, and the shared rollup row has its own case.
- [x] 6.4 Add `usage-request-counting.spec.ts` to the spec's file table rule. Verification: `npm run validate:specs`.
- [x] 6.5 Remove the duplicate price assertion from `usage-totals.service.spec.ts`. Verification: the file passes.
- [x] 6.6 Run `npm run verify:changed`. The earlier run of tasks 2.7 and 3.5 failed on local `MANAGED_CONFIG_*` variables
      and was not repeated then. Verification: it passes with `NX_LOAD_DOT_ENV_FILES=false`.

## Workflow follow-up

- With the user's go-ahead only: push the branch and open the PR against `development`. Its description lists the
  behaviour changes of proposal.md, the active-days one first.
- On archive: the code comments and golden files cite this change's `design.md`; point them at the archive path.
- After merge: archive the change, then start `reduce-usage-history-queries`. A cherry-pick into a release branch needs a
  separate go-ahead.
