# Tasks

The slicing is vertical. Group 1 ships the history route end to end: documents, tests, DTO, client and README. Group 2
ships the totals route the same way. Each group lands its own tests, OpenAPI regeneration and docs, so after group 1
the branch is releasable with a correct history. Group 3 is for integration checks only.

Commands follow the `lean-verification` skill. `npm run test:file -- <path>` is the red/green loop of each task.
`npm run verify:changed` runs once per finished group, and `npm run verify:full` once at the end. Run Nx tests with
`NX_LOAD_DOT_ENV_FILES=false`, because a developer-local `apps/chat-api/.env.local` can break unrelated specs. Before
the first code task, read `apps/chat-api/AGENTS.md` (§5 DTOs, §11 Testing) and
`.claude/rules/nestjs-best-practices.md`.

Constraints for every task:

- Relative imports stay extensionless, and tests stay in `apps/chat-api/src/usage-history/tests/`.
- Nothing under `libs/chat-api-client` is edited by hand.
- The mappers and services do not change (design.md D2). Q7's documents stay byte-identical, and the golden file
  checks this.
- The own-rows predicate stays right after the window bounds in every filter.
- The work is on branch `feat/count-priced-usage-requests`. Nothing is pushed and no PR is opened without the
  user's go-ahead.

## 1. Priced rows in the history documents (design.md D1, D2, D4, D5)

- [x] 1.1 Change `apps/chat-api/src/usage-history/queries/usage-history.queries.ts`:
  - Add `'ne'` to `UsageComparison['op']`.
  - Add `isNotNull(name)` beside `isNull`.
  - Add `priceColumn(budget)`, and make `priceField` read it.
  - Add `countedScope(budget)` (`scopePredicates` plus the priced-row conjunct). Pass it to `windowFilter` in
    `buildDailyTotalsQuery`, `buildModelRankingQuery`, `buildDailyTopModelsQuery`, `buildClientSplitQuery`,
    `buildDailyUnattributedQuery` and `buildServedByQuery`.
  - Keep `tokenScope` on `scopePredicates` and `REQUESTS_SELECT` on `count()`.
  - Update the header comment and the `scopePredicates` comment to cite this change's design (D1).

  Then regenerate `user.dailyTotals`, `user.modelRanking`, `user.dailyTopModels`, `user.clientSplit` and the four
  `model.*` counterparts in `tests/usage-history.queries.golden.json`. Leave both `tokenTotals` entries unchanged, and
  update `_comment`.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts` passes
  with the new golden, and `git diff` of the golden file shows no change to either `tokenTotals` string.

- [x] 1.2 Add builder tests in `apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts`. They cover user
  scope, `model` and both root modes:
  - Each of Q1–Q6 carries exactly one `ne`/null conjunct, on the column its `sum` reads.
  - The conjunct is at `filter.args[4]` in user scope and at `filter.args[6]` in budget scope.
  - The `in` list of Q3/Q6 and the root-null comparison of Q5 come after it.
  - Q7 has no `ne` comparison in either scope.

  Keep the existing tests ("differs only in the timestamp literal", "holds no user identifier", "confines every
  root-breakdown document") green.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts`.

- [x] 1.3 Add service and mapper tests for the response under the rule (design.md D5).

  In `tests/usage-history.service.spec.ts`, the query fake answers by the filter it receives. With the priced-row
  conjunct it returns no rows for a window whose root spans all failed. Without it, it returns those rows with a null
  spend and a count. Assert:
  - User scope answers `totals: { spend: 0, requests: 0 }`, zero-filled `daily`, `byModel: []`, no `byClient` entry
    and no `latestRequestAt`.
  - The same holds in budget scope for `paid` rows with a null `deployment_price`.
  - A budget window with priced paid rows keeps its figures.
  - Q1–Q6 filters carry the conjunct and Q7's does not.

  In `tests/usage-history.mapper.spec.ts`:
  - Q1 and Q2 answers that omit a failed-only day and a failed-only group map to a zero day and no entry.
  - Priced budget rows map as before.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.service.spec.ts
  apps/chat-api/src/usage-history/tests/usage-history.mapper.spec.ts
  apps/chat-api/src/usage-history/tests/user-usage-history.controller.integration.spec.ts`.

- [x] 1.4 Update the descriptions in `apps/chat-api/src/usage-history/dto/user-usage-history-response.dto.ts`:
  `REQUESTS_SCOPE` and the `latestRequestAt` description, worded as in design.md D4. Run `npm run openapi`, then
  `npm run openapi:check`. Commit the regenerated `libs/chat-api-client` output and change nothing else by hand.

  Verification: `npm run openapi:check` passes. `npm run test:file --
  apps/chat-api/src/openapi/tests/user-usage-history-response.schema.spec.ts` passes. `git diff libs/chat-api-client`
  shows description changes only.

- [x] 1.5 Update the README section "Usage history (DIAL Analytics)" in `apps/chat-api/README.md`:
  - "Only root spans … are counted" becomes priced root spans (`total_price` not null).
  - In "How far the figures reach", `latestRequestAt` reads "the latest priced root span" and "the latest priced paid
    model call".
  - The budget paragraph also requires a `deployment_price`.
  - Add one short paragraph: with DIAL Core's failed-request rows (epam/ai-dial-core#2320), failed calls, refused
    calls and calls to a model without `pricing` carry no price and are counted in no figure except `tokens`.

  Verification: `npm run validate:docs` passes.

- [x] 1.6 Close the slice. Verification: `npm run verify:changed` passes.

## 2. Priced rows in the totals document (design.md D1, D3, D4, D5)

- [x] 2.1 In `apps/chat-api/src/usage-history/queries/usage-history.queries.ts`, add `isNotNull('deployment_price')`
  to `PAID_SCOPE` after the outcome conjunct, and update the `PAID_SCOPE` and `buildPaidSpendTotalsQuery` comments.
  In `tests/usage-history.queries.spec.ts`:
  - Replace the documented T1 example with the JSON of the spec scenario "The document of a window".
  - Assert the conjunct sits at `filter.args[4]`.
  - Keep the "differs between the two windows only in the timestamp literals" test.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts`.

- [x] 2.2 In `tests/usage-totals.service.spec.ts`, extend "sends … the own-rows and paid predicates in both queries"
  to require the priced-row conjunct. Add a test in which the fake drops `paid` rows with a null `deployment_price`
  under that conjunct, so `current.requests` and `previous.requests` count only the priced rows. In
  `tests/user-usage-totals.controller.integration.spec.ts`, assert that both window documents sent through HTTP carry
  the conjunct.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-totals.service.spec.ts
  apps/chat-api/src/usage-history/tests/usage-totals.mapper.spec.ts
  apps/chat-api/src/usage-history/tests/user-usage-totals.controller.integration.spec.ts`.

- [x] 2.3 Update `COUNTED` in `apps/chat-api/src/usage-history/dto/user-usage-totals-response.dto.ts` as in design.md
  D4. Update the totals paragraph of the README section: paid rows with a `deployment_price`, and failed paid calls
  are not counted. Then run `npm run openapi`.

  Verification: `npm run openapi:check` passes. `npm run test:file --
  apps/chat-api/src/openapi/tests/user-usage-totals-response.schema.spec.ts` passes. `npm run validate:docs` passes.

- [x] 2.4 Close the slice. Verification: `npm run verify:changed` passes.
  - Outcome: every `chat-api` task passes. `@epam/chat:test` (affected through the regenerated client comments) fails
    in `NegativeFeedbackModal.spec.tsx`. The same test also fails on `development` without this change.

## 3. Integration checks

- [x] 3.1 Run `NX_LOAD_DOT_ENV_FILES=false npm exec nx run chat-api:lint`, `npm exec nx run chat-api:test` and
  `npm exec nx run chat-api:typecheck`, then `npm run validate:specs`, `npm run validate:docs`, and one
  `npm run verify:full`. All of them pass.
  - Outcome: the `chat-api` targets pass: lint with 0 errors, 437 test files and 10192 tests, typecheck.
    `validate:specs` (0 errors), `validate:docs`, and `openspec validate --strict` also pass.
  - `verify:full`: typecheck and lint pass. `format:check` fails only on 23 local files that git does not track, and
    the changed files are Prettier-clean. `test:full` fails one test,
    `libs/conversation-input` `AddAttachmentButton.prompts.spec.tsx`, which also fails on `development` without this
    change.
- [x] 3.2 Write the implementation report. It lists the commands and their results, and states that no live DIAL
  Core with epam/ai-dial-core#2320 and no live ADAS was checked, unless one was. It also restates the release note
  from design.md (Migration Plan).

## Workflow follow-up

- Archive the change with `opsx:archive` after merge, so the delta lands in `openspec/specs/user-usage-history/spec.md`.
- Cherry-pick into `release-1.4` only together with a DIAL Core release that includes epam/ai-dial-core#2320.
