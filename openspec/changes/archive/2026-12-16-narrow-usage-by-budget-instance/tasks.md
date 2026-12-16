# Tasks

Slicing: vertical. Group 1 adds the condition to the documents and proves that the others did not move. Group 2 makes the
history route answer `budget` end to end, group 3 the sessions route. Each group lands its own tests and docs.

Working rules:

- Read `apps/chat-api/AGENTS.md` first. Relative imports stay extensionless.
- Nothing under `libs/chat-api-client` is edited by hand.
- `usage-history.queries.golden.json`, `usage-hourly.queries.golden.json` and `usage-sessions.queries.golden.json` are never
  touched.
- No refactoring beside the change: it has to apply to a release branch without conflicts.
- This is a public repository. Cite upstream work only as `owner/repo#number`. No internal links, hostnames, names or
  measured figures go into tracked files. Dev results are recorded locally.
- Branch `feat/narrow-usage-by-budget-instance`. Nothing is pushed and no PR is opened without the user's go-ahead.

## 1. The instance condition in the documents (design.md D1, D2, D7)

- [x] 1.1 In `apps/chat-api/src/usage-history/queries/usage-history.queries.ts`: make `UsageBudgetRequest` the union of
      `{ costObject, policy }` and `{ budget }`; add the logical filter node, `BUDGET_ASSIGNMENT_FIELD`, the list of the
      instance's budget columns and the empty-assignment condition of `LOG_SOURCE` and `HOURLY_SOURCE`; give
      `budgetPredicates` the source and the instance branch; update the header comment. Adjust existing specs only where the
      wider filter type stops them from compiling. Verification: `npm run typecheck:affected` passes, and
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts apps/chat-api/src/usage-history/tests/usage-hourly.queries.spec.ts apps/chat-api/src/usage-history/tests/usage-sessions.queries.spec.ts`
      passes with `git diff --exit-code origin/development -- 'apps/chat-api/src/usage-history/tests/*.golden.json'` clean.
- [x] 1.2 Teach `tests/usage-query-evaluator.ts` nested `and`/`or` and `count(DISTINCT …)`, with cases in
      `tests/usage-query-evaluator.spec.ts`: an `or` inside the top-level `and`, an `and` inside an `or`, a NULL comparison
      inside an `or`, distinct values with NULL skipped, and an unknown logical operator throws. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-query-evaluator.spec.ts` passes.
- [x] 1.3 Add `tests/usage-budget-instance.queries.spec.ts` and `tests/usage-budget-instance.queries.golden.json`: the log
      and rollup documents of an instance in `model`, `root` and `root_nested`, and the sessions documents S1, S2, S3 and
      S5. Assert beside the golden comparison: the conditions of the spec's JSON example written out by hand; the own-rows
      predicate third at the top level; no document names `budget_cost_object`; two instances differ only in the id
      literals; and an id with a quote stays one string literal. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-budget-instance.queries.spec.ts` passes.
- [x] 1.4 In the same spec, run documents over rows in memory: the rollup's daily totals count a self-applying policy's rows
      with a NULL and with a `''` assignment, and the sessions daily document counts the sessions of the spec scenario
      "Budget instance scope" and not those of another assignment, of another caller or without a paid outcome.
      Verification: the same command passes, and each case fails when its part of the condition is removed.

## 2. The history route (design.md D3 to D6)

- [x] 2.1 In `usage-history.queries.ts`, return the instance's columns from `hourlyHistoryFields`. In `usage-analytics.ts`,
      report the missing instance columns from `discoverUsageSchema` and `discoverSessionSchema`, and add the helper that
      builds the `budget_unsupported` text for both ways to name a budget, the existing text unchanged. Cover both in
      `tests/usage-analytics.spec.ts`. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-analytics.spec.ts` passes.
- [x] 2.2 Add `budget` to `dto/get-user-usage-history-query.dto.ts` (design.md D6), pass it from
      `user-usage-history.controller.ts`, use the helper in `usage-history.service.ts` (Step 1 and `fromHourly`), and echo it
      in `usage-history.mapper.ts`. In `dto/user-usage-history-response.dto.ts` make `costObject` and `policy` optional, add
      `budget`, and say in the descriptions when each is sent and that `budget_unsupported` covers `budget_assignment`.
      Verification: `npm run typecheck:affected` passes.
- [x] 2.3 Figures, in `tests/usage-request-counting.spec.ts` on both sources: give the fixture's calls an optional assignment
      and its log and rollup rows `budget_assignment`. Cases: an assignment whose policy changed mid-month, with the same
      calls by `costObject` and the new policy; a self-applying policy; two assignments of one policy; the path of a policy
      that has assignments; another budget in the same cost object; refused calls and calls without a budget. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-request-counting.spec.ts` passes.
- [x] 2.4 Source and reasons. In `tests/usage-history.service.rollup.spec.ts`: the rollup with the column (the log's schema is
      not read); the rollup without it (every query reads the log, one `warn` names the column); and, with the column hidden
      there, the whole history and a history by `costObject` and `policy` still read the rollup without a `warn`. In
      `tests/usage-history.service.budget.spec.ts`: neither table lists it (`budget_unsupported`, no query, a `warn` with the
      column and the grant and without the id); the log without `budget_cost_object` still answers; the echo of each way to
      name a budget. Verification: `npm run test:file --` with these two files passes.
- [x] 2.5 Validation, in `tests/user-usage-history.controller.integration.spec.ts`: `budget` alone is accepted and reaches
      ADAS only as string literals; empty, 1025 characters, repeated, and with `costObject`, with `policy` and with both are
      `400` with no call to ADAS. Add to `tests/user-usage-totals.controller.integration.spec.ts` that the totals route
      refuses `budget`. Verification: `npm run test:file --` with these two files passes.
- [x] 2.6 OpenAPI: update the operation and `400` descriptions in `user-usage-history.controller.ts`, update
      `apps/chat-api/src/openapi/tests/user-usage-history-response.schema.spec.ts` (the `budget` parameter; no required field
      in `UsageHistoryBudgetDto`), and run `npm run openapi`. Verification: that spec and `npm run openapi:check` pass,
      `npm exec nx run-many -- -t build,lint -p chat-api-client` passes, and the `openapi.json` diff holds only the new
      parameter, the budget schema and descriptions.
- [x] 2.7 In `apps/chat-api/README.md`:
      "Per budget (package)" gets `budget`, what it matches and why it differs from a policy, the echo, and the limits of
      design.md Risks (an empty column, a month read from the log, old rollup hours);
      the `400` sentence and the `budget_unsupported` row cover it;
      prerequisite 4 says to add `budget_assignment` to the allowlist only for clients that use `budget`, and only after
      checking that `SYNC_SENSITIVE_COLUMNS` is unset, `*` or names it;
      prerequisite 11 says to grant it on `user_usage_hourly` only once the table has it and its past hours are rebuilt, and
      that this needs an allowlist;
      both column tables get the row "Budget named by `budget`" with `budget_assignment`, and a note that such a request does
      not read `budget_cost_object`. The "Every feature" list stays without the column and says so.
      Add the rows' cases to `tests/usage-analytics-columns.spec.ts`. Update the history row of `docs/architecture.md`.
      Verification: `npm run validate:docs` and
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-analytics-columns.spec.ts` pass.
- [x] 2.8 Run `npm run verify:changed` for the slice. Verification: it passes (see task 4.1 for the run).

## 3. The sessions route (design.md D3 to D6)

- [x] 3.1 Add `budget` to `dto/get-user-usage-sessions-query.dto.ts`, pass it from `user-usage-sessions.controller.ts`, use the
      helper in `usage-sessions.service.ts`, echo it in `usage-sessions.mapper.ts`, and update
      `dto/user-usage-sessions-response.dto.ts` as in task 2.2. Verification: `npm run typecheck:affected` passes.
- [x] 3.2 Service cases in `tests/usage-sessions.service.spec.ts`: every query but the MCP count carries the instance's
      conditions; the column hidden gives `budget_unsupported` with no query and a `warn` that names it, also when the rollup
      would list it, which is never asked; missing session columns are still reported first; the same schema still answers
      `costObject` with `policy`; the echo. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.service.spec.ts` passes.
- [x] 3.3 Validation in `tests/get-user-usage-sessions-query.dto.spec.ts` and
      `tests/user-usage-sessions.controller.integration.spec.ts`: the cases of task 2.5, with `period` and with `date`.
      Verification: `npm run test:file --` with both files passes.
- [x] 3.4 OpenAPI as in task 2.6, for `user-usage-sessions.controller.ts` and
      `apps/chat-api/src/openapi/tests/user-usage-sessions-response.schema.spec.ts`. Verification: that spec and
      `npm run openapi:check` pass, and `npm exec nx run-many -- -t build,lint -p chat-api-client` passes.
- [x] 3.5 In `apps/chat-api/README.md` update "Sessions" and "One date", add the sessions documents of an instance to the
      cases of `tests/usage-analytics-columns.spec.ts`, and update the sessions row of `docs/architecture.md`. Verification:
      `npm run validate:docs` and the columns spec pass.
- [x] 3.6 Run `npm run verify:changed` for the slice. Verification: it passes (see task 4.1 for the run).

## 4. Integration checks

- [x] 4.1 Run `npm run verify:full` once. Verification: it passes, or a failure that also exists on `origin/development` is
      named as such.
      (2026-12-16: its three steps were run one by one, without the local env files. Every project passes typecheck, lint
      and tests except two that this change does not touch. The installed `@epam/ai-dial-ui-kit` is 0.17.7 where the
      repository asks for `^0.17.8`, so `@epam/chat` does not typecheck (missing `UserMenu` exports), which also skips its
      lint. One `AddAttachmentButton` flyout test of `@epam/ai-dial-conversation-input`, a project this change does not
      affect, fails. CI has to confirm both with a clean install.)
- [x] 4.2 Run `npm run validate:specs`, `npm run spec:impact` and
      `openspec validate narrow-usage-by-budget-instance --strict`, and repeat the golden-file check of task 1.1.
      Verification: all pass, and every spec `spec:impact` lists is covered by this change's delta or explained in the PR
      draft.
- [ ] 4.3 On dev, with a user token: check that the caller's schema of `dial_usage_log` lists `budget_assignment` and that
      paid rows of an assignment hold it. Then read one budget whose policy never changed, by `budget` and by `costObject`
      with `policy`, for a closed past date on the sessions route and for the month on the history route. Verification: the
      figures are equal, apart from calls made between the two reads; if the pair reads the rollup and `budget` the log, the
      differences are only those the README lists between the two sources. Record the time of the month read. If the column
      is not granted or not written on dev, say so and report this check as not run.
- [x] 4.4 Draft the PR description: the new parameter, the type change of the two budget schemas, the three limits for
      operators, and what was not run. Verification: the draft is shown to the user.

## 5. Review fixes (2026-12-16)

- [x] 5.1 Give the missing rollup `budget_assignment` its own advice in the source `warn`, in the README too. Verification:
      cases in `usage-history.service.rollup.spec.ts`; the line for other columns is pinned unchanged.
- [x] 5.2 Say "narrowed to a budget" in the response descriptions instead of "with `budget`". Verification:
      `npm run openapi:check`.
- [x] 5.3 Report the requested budget's missing columns as one list, and remove the echo helper. Verification:
      `usage-analytics.spec.ts` and both routes' specs pass.
- [x] 5.4 Cover a readable rollup and a log that both hide `budget_assignment`. Verification:
      `usage-history.service.rollup.spec.ts`.

## 6. Pull request review fixes (2026-12-16)

- [x] 6.1 State in the README and design.md that a missing assignment can also raise a self-applying policy's figures.
      Verification: `npm run validate:docs`.
- [x] 6.2 Say in design.md that the cost of the `or` is not measured while task 4.3 is open.
- [x] 6.3 Log a rollup that hides only `budget_assignment` at `debug`, in the spec too. Verification: cases in
      `usage-history.service.rollup.spec.ts`.
- [x] 6.4 Move `IsNotCombinedWith` out of the sessions date validators. Verification: the query DTO and controller specs.

## Workflow follow-up

- With the user's go-ahead only: push the branch and open the PR against `development`.
- After merge: archive the change, and point code comments that cite this `design.md` at the archive path. Later changes to
  the same documents start from there.
- The cherry-pick into a release branch is a separate step with its own go-ahead.
