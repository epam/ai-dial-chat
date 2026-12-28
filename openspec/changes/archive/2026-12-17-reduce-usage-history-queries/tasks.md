# Tasks

Slicing: risk-first, then vertical. Group 1 fixes the documents and makes the comparison of old and new possible. Group 2
proves the mapping on its own. Group 3 switches the history over, with its fallback and failure rules. Group 4 is the
sessions limit, which depends on nothing above. Each group lands its own tests.

Working rules:

- Read `apps/chat-api/AGENTS.md` first. Relative imports stay extensionless.
- No existing `*.golden.json` in `apps/chat-api/src/usage-history/tests/` is edited, and no DTO field, controller or
  parameter.
- The log path keeps its documents, calls, steps and log lines. A test of the log path is never edited.
- A test of the rollup path is edited only where it states which calls are sent or scripts their answers. Its expected body
  stays.
- No refactoring beside the change: it has to apply to a release branch without conflicts.
- Run tests with `NX_LOAD_DOT_ENV_FILES=false`, so that a local `apps/chat-api/.env.local` cannot break unrelated specs.
- This is a public repository. Cite upstream work only as `owner/repo#number`. No internal links, hostnames, names or
  measured prod figures go into tracked files.
- Branch `feat/reduce-usage-history-queries`. Nothing is pushed and no PR is opened without the user's go-ahead.

## 1. Documents and test tools (design.md D1, D7)

- [x] 1.1 In `apps/chat-api/src/usage-history/queries/usage-history.queries.ts` add `COMBINED_PAGE_LIMIT`,
      `UsageSource.hasCombinedReads` (`true` on `HOURLY_SOURCE` only), `buildDailyGroupsQuery`, `buildDailyClientsQuery` and
      `buildServedModelsQuery`, and describe H1-H3 in the file's header comment. Each builder throws for a source without
      combined reads, and the last one also outside `root_nested`. Add `tests/usage-combined.queries.spec.ts` and
      `tests/usage-combined.queries.golden.json`: H1-H3 for a month and for `2026-10-29` to `2026-11-04` at
      `2026-11-18T14:05:09.120Z`, for the whole history and a budget in each mode, by policy and by instance id. Assert beside
      the goldens: a range differs from the month only in the two timestamps; the own rows are the third conjunct; H3 is the
      served-by document without its `in` conjunct; no document names a token column or holds a list; each names only columns of
      `hourlyHistoryFields` and the client type. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-combined.queries.spec.ts apps/chat-api/src/usage-history/tests/usage-hourly.queries.spec.ts apps/chat-api/src/usage-history/tests/usage-range.queries.spec.ts apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts apps/chat-api/src/usage-history/tests/usage-sessions.queries.spec.ts`
      passes, and
      `git diff --exit-code --diff-filter=a origin/development -- 'apps/chat-api/src/usage-history/tests/*.golden.json'` is
      clean.
- [x] 1.2 In `tests/usage-query-evaluator.ts` let `to_string` write a small decimal without an exponent, with a case in
      `tests/usage-query-evaluator.spec.ts`, and correct the header comment, which still says that `page` is ignored. In
      `tests/usage-history-service.fixtures.ts` give `queryKind` the kinds of H1-H3 (told from Q3, Q8 and Q6 by the missing
      `in`), script their answers in `HOURLY_QUERIES`, and add a wrapper of a handler that answers chosen combined kinds with
      1000 rows. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-query-evaluator.spec.ts apps/chat-api/src/usage-history/tests/usage-history.service.rollup.spec.ts apps/chat-api/src/usage-history/tests/usage-request-counting.spec.ts`
      passes with no service code changed.

## 2. Figures from combined rows (design.md D2, D3)

- [x] 2.1 In `apps/chat-api/src/usage-history/usage-history.mapper.ts` split `buildAvailableHistory` into parsing and
      assembly, without a change in behaviour. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.mapper.spec.ts` passes unedited.
- [x] 2.2 Add the figures from H1, H2 and H3 to the mapper. In a new `tests/usage-history.mapper.combined.spec.ts` (the
      existing mapper spec is already long) map the same rows both ways and expect equal bodies, for the whole history and a budget in `model`, `root` and `root_nested`: more
      than ten groups; ten with and without `other`; rows without a root; roots and clients named `other` and `unattributed`;
      ties in spend and in requests; entries and days without spend; the two rules of design.md D3; sums below a millionth of
      a dollar; `unknown` from `''` and null; no rows at all. Also: rows of an unlisted root with a malformed model do not
      matter, and a malformed row of H1, H2 or a listed root throws. Verification: `npm run test:file --` with both mapper
      specs passes.

## 3. The history on the rollup (design.md D4, D5, D6)

- [x] 3.1 In `apps/chat-api/src/usage-history/usage-history.service.ts` read H1, H2, H3 and Q7 in one step when the source
      has combined reads, with the failure order of design.md D5. Update the class and step comments. Update the rollup
      cases that state the calls in `usage-history.service.rollup.spec.ts` (the two concurrency cases that need a third step
      move to the log path, so the limiter keeps its proof), `usage-history.service.range.spec.ts` and
      `user-usage-history.timing.integration.spec.ts`. Add `tests/usage-history.service.combined.spec.ts`, block
      `combined reads`: the calls and steps of each scenario of "Combined rollup reads", counted by what is sent before the
      first answer; no token column in a required query when one is hidden; and each scenario of "Failures of the combined
      queries", H3 refused before H1 answers included, with no unhandled rejection. Verification:
      `npm run test:file --` with these four files, `usage-history.service.availability.spec.ts`,
      `usage-history.service.budget.spec.ts`, `usage-history.service.totals.spec.ts`, `usage-request-counting.spec.ts` and
      `user-usage-history.controller.integration.spec.ts` passes.
- [x] 3.2 Add the fallback, each part on its own, with its `log` line. In the same new file, block `full combined pages`:
      1000 rows fall back and 999 do not, for each of H1, H2 and H3; 101 client types do not, and 100 are listed; H1 full with
      H3 used; every page full in `root_nested` makes twelve calls in four steps and never more than four in flight; a `400`
      or `503` of a fallback query is `unavailable`, and of a client one leaves only the clients out. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.service.combined.spec.ts` passes.
- [x] 3.3 In the block `full combined pages` compare the two ways end to end: one list of calls with the mix of "Combined and
      separate reads give the same response", through `adasWithCalls` and through the wrapper of task 1.2, for a month and for
      a range across a month boundary, for the whole history and for a budget in `model`, `root` and `root_nested`. The
      bodies are equal, and not empty. Verification: the same command passes, and the test fails when one rounding or one
      folding rule of the combined path is broken on purpose.
- [x] 3.4 Add H1-H3 to the rollup documents `tests/usage-analytics-columns.spec.ts` checks. In `apps/chat-api/README.md`,
      "Usage history (DIAL Analytics)", split "ADAS work per request" into the rollup and the log path, with the calls, the
      steps and the fallback, and check the sentences about the token query, the ranges and the 31-date limit against it.
      Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-analytics-columns.spec.ts` and
      `npm run validate:docs` pass.

## 4. The sessions route (design.md D6)

- [x] 4.1 In `apps/chat-api/src/usage-history/usage-sessions.service.ts` create one limiter per request and run the schema
      read and S1-S5 through it. Add cases to `tests/usage-sessions.service.spec.ts`: five day-bounds ranges and the MCP count
      never have more than four calls in flight; a read that waits for a slot is not timed out by its wait; two requests do not
      share slots; a failed read frees its slot. State the limit in the README's paragraph on the calls of a sessions request.
      Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.service.spec.ts apps/chat-api/src/usage-history/tests/user-usage-sessions.controller.integration.spec.ts apps/chat-api/src/usage-history/tests/user-usage-sessions.timing.integration.spec.ts`
      passes with no existing case edited, as does `npm run validate:docs`.

## 5. Integration checks

- [x] 5.1 Run `npm run validate:specs`, `npm run spec:impact`, `npm run openapi:check` and
      `openspec validate reduce-usage-history-queries --strict`, and repeat the golden-file check of task 1.1. Verification: all
      pass, the OpenAPI document is unchanged, and every spec `spec:impact` lists is covered by this change's delta or
      explained in the PR draft.
- [x] 5.2 Run `npm run verify:full` once. Verification: it passes, or a failure that also exists on `origin/development` is
      named as such.
      (2026-12-17: its three steps were run one by one, without the local env files. Everything that ran passes, `chat-api`
      included, except the typecheck of `@epam/ai-dial-sidebar`, which this change does not touch: the installed
      `@epam/ai-dial-ui-kit` is 0.17.7 where the repository asks for `^0.17.10`. The tasks that depend on it, 16 of the test
      step, were skipped. CI has to confirm them with a clean install.)
- [x] 5.3 On dev, with a user's token, read one user's month and a range, whole and for one budget in each breakdown mode, with
      the code before and after this change and the same window end. Verification: the bodies are equal, the number of calls is
      that of the specification, and the timings of both are recorded locally. The PR draft gets the summary without figures,
      and says what was not run.
      (2026-12-17: equal in every case, for one user who can read the rollup: a month and a range across a month boundary,
      whole, for a budget in each mode and for one named by its id, and the month's sessions with and without a budget. The
      calls and steps are those of the specification. No combined page was full there, so the fallback ran only in tests, and
      no window needed more than one day-bounds range, so the sessions limit was not reached. The timings were taken outside
      the cluster. It ran before the review fixes of group 6, which tests cover.)

## 6. Review fixes (2026-12-17)

- [x] 6.1 List the first 100 client types of H2 instead of reading them again. Verification: cases with 101 client types in
      `usage-history.mapper.combined.spec.ts` and `usage-history.service.combined.spec.ts`.
- [x] 6.2 Read `HOURLY_SOURCE` in the combined builders, take only the named entries in `selectTopDeployments`, and drop the
      runtime check and the filler fields that this makes needless. Verification: the goldens are unchanged.
- [x] 6.3 Count the steps of the twelve-call case by what arrives before the first answer, not by the clock: one answer 60 ms
      late made it count five. Verification: the case passes whatever the order of the answers.
- [x] 6.4 Log a full page at `log`, say in the mapper when H3 is read, and correct the README, the specification and this
      change's documents. State the limit in the sessions row of `docs/architecture.md`. Verification:
      `npm run validate:docs` and `npm run validate:specs` pass.
- [x] 6.5 Ignore a failed or malformed H3 when no root is listed by name: the query it replaces is not sent then, so the
      history was available before. Verification: cases for a window without calls and one with only rows without a root in
      `usage-history.service.combined.spec.ts`, which fail without the fix.
- [x] 6.6 Say in the `servedBy` description that the models can sum slightly below their root on the rollup, and run
      `npm run openapi`. Verification: `npm run openapi:check` passes, and the diff of `libs/chat-api-client` holds only that
      description.
- [x] 6.7 Cover a malformed client row and a full served-by page in the fallback. Verification: each case fails when its rule
      is removed.

## 7. PR review fixes (2026-12-18)

- [x] 7.1 Fail the history before the fallback when H1 is full and H3 failed: a full H1 always lists a root. Verification:
      a case for H3 refused with `400` and `503` in `usage-history.service.combined.spec.ts` sends no separate query, and
      fails without the fix.
- [x] 7.2 Keep the error of a defect in reading the client rows instead of relabelling it as a malformed row: the client
      breakdown's promise is settled when it is created, and both relabelling `catch` blocks are gone. Verification: a
      `TypeError` from the H2 mapping and from the Q4 mapping is logged under its own name, and the case fails without the
      fix.
- [x] 7.3 Say in the README that the rollup counts a NULL or `unknown` client type in `unknown` per day only when its
      client query fits one page. Verification: `npm run validate:docs` passes.

## Workflow follow-up

- With the user's go-ahead only: push the branch and open the PR against `development`.
- Archive the change after review and merge.
- The cherry-pick to `release-1.4` and the patch release are separate steps after the merge, each on the user's go-ahead.
