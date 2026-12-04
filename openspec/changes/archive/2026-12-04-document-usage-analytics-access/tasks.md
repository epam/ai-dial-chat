# Tasks

The slicing is vertical. Each group is a separate path that works end to end and lands its own tests and docs:

- group 1: version and hint text;
- group 2: the totals check;
- group 3: the README grant, the column table and its drift test.

Group 4 is for integration checks only. The groups are independent, but group 3's table relies on group 2's totals
row, so do them in order.

Commands follow the `lean-verification` skill. `npm run test:file -- <path>` is the red/green loop of each task.
`npm run verify:changed` runs once after each group, and `npm run verify:full` once at the end. Run Nx tests with
`NX_LOAD_DOT_ENV_FILES=false`, because a developer-local `apps/chat-api/.env.local` can break unrelated specs. Before
the first code task, read `apps/chat-api/AGENTS.md` and `.claude/rules/nestjs-best-practices.md`.

Constraints for every task:

- The query documents do not change. `tests/usage-history.queries.golden.json`,
  `tests/usage-sessions.queries.golden.json` and the T1 assertions in `tests/usage-history.queries.spec.ts` must pass
  unedited.
- The own-rows predicate, the unavailable reasons and their mapping do not change. The history's and the sessions
  route's budget checks keep all three budget columns.
- Relative imports stay extensionless, and tests stay in `apps/chat-api/src/usage-history/tests/`.
- Nothing under `libs/chat-api-client` is edited by hand.
- Upstream work is cited only as `owner/repo#number`. No internal links or names.
- The work is on branch `docs/document-usage-analytics-access`. Nothing is pushed and no PR is opened without the
  user's go-ahead.

## 1. Versions and hints (design.md D1–D3)

- [x] 1.1 Update the hints in `apps/chat-api/src/usage-history/usage-analytics.ts`:
  - Rewrite `OWN_ROWS_HINT` as in design.md D2.
  - Add `BUDGET_COLUMNS_HINT` as in design.md D3.
  - Append `BUDGET_COLUMNS_HINT` to the `budget_unsupported` `warn` in `usage-history.service.ts` and in
    `usage-sessions.service.ts`, after the existing words.
  - In `tests/usage-history.service.spec.ts` and `tests/usage-sessions.service.spec.ts`, assert that the
    `budget_unsupported` `warn` contains `sensitive`.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-analytics.spec.ts`, then
  `usage-history.service.spec.ts` and `usage-sessions.service.spec.ts` in the same folder.
- [x] 1.2 Change 0.25 to 0.24 for the root modes:
  - the `warn` in `apps/chat-api/src/usage-history/usage-history.service.ts`, and its assertion in
    `tests/usage-history.service.spec.ts` (`'ADAS 0.25'` → `'ADAS 0.24'`);
  - the `ROOT_DEPLOYMENT_FIELD` comment in `queries/usage-history.queries.ts`;
  - the JSDoc in `types/usage-history-budget-breakdown.ts`;
  - the comment in `apps/chat-api/src/config/env/integrations.env.ts`;
  - the `ANALYTICS_BUDGET_BREAKDOWN` description in
    `apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`;
  - the `ANALYTICS_BUDGET_BREAKDOWN` block of `apps/chat-api/.env.template`.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.service.spec.ts` passes.
  `git grep -nE "(ADAS|Analytics) 0\.25|before 0\.25" -- apps docs` prints nothing outside the README, which task
  1.4 handles.
- [x] 1.3 In `apps/chat-api/src/usage-history/dto/user-usage-history-response.dto.ts`, change the `reason` description
  from "needs DIAL Analytics 0.25" to "needs DIAL Analytics 0.24". Then regenerate.

  Verification: `npm run openapi` and `npm run openapi:check` pass. `npm exec nx run-many -t build,lint -p
  chat-api-client` passes. The diff under `libs/chat-api-client` is that description only.
- [x] 1.4 Correct the version text in `apps/chat-api/README.md` and `docs/architecture.md`:
  - **Prerequisite 1:** ADAS 0.23.3 or later (epam/ai-dial-analytics#94, the 0.23 backport of #86). 0.23.2 and older
    answer every usage query `400`.
  - **Prerequisite 8:** ADAS 0.24 (`0.24.0-rc.1` or later; 0.24.0 has no stable release as of 2026-12-04).
  - **The root-breakdown paragraphs:** the `warn` names ADAS 0.24; rows ingested before 0.24.
  - **The reason table:** `forbidden` reads "an ADAS older than 0.23.3".
  - **The `ANALYTICS_BUDGET_BREAKDOWN` row** of the environment table.
  - **`docs/architecture.md`, the `/api/v1/user/usage/history` row:** "ADAS 0.25" → 0.24, "ADAS 0.24+" → 0.23.3+.

  Verification: `npm run validate:docs` passes. `git grep -nE "(ADAS|Analytics) 0\.25|0\.24\+|older than 0\.24" --
  apps docs libs/chat-api-client/openapi.json` prints nothing. Then run `npm run verify:changed` for the group.

## 2. Totals check over the columns T1 reads (design.md D4)

- [x] 2.1 Add the totals discovery:
  - In `apps/chat-api/src/usage-history/queries/usage-history.queries.ts`, add `TOTALS_FIELDS =
    [BUDGET_OUTCOME_FIELD, DEPLOYMENT_PRICE_FIELD] as const`, with a comment that T1 reads nothing else beyond the
    window and own-rows columns.
  - In `usage-analytics.ts`, add `missingTotalsColumns`, which returns the missing columns.
  - Unit-test it in `tests/usage-analytics.spec.ts`:
    - all listed → `[]`;
    - `budget_policy` and `budget_cost_object` absent → `[]`;
    - `deployment_price` absent → `['deployment_price']`;
    - a malformed `fields` → both columns.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-analytics.spec.ts`.
- [x] 2.2 Switch Step 1 of `apps/chat-api/src/usage-history/usage-totals.service.ts` to `missingTotalsColumns`:
  - `budget_unsupported` when the list is non-empty.
  - The `warn` wording is design.md D4's, naming the missing columns.
  - Update the Step 1 comment.
  - In `tests/usage-totals.service.spec.ts`:
    - add `deployment_price` to `SCHEMA_WITH_BUDGETS`;
    - add "available without `budget_policy` and `budget_cost_object`": both windows queried, each with the own-rows
      predicate;
    - add "`budget_unsupported` without `deployment_price`": no query, and one `warn` naming `deployment_price`
      without the token;
    - keep the no-budget-columns case.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-totals.service.spec.ts`.
- [x] 2.3 Update `apps/chat-api/src/usage-history/tests/user-usage-totals.controller.integration.spec.ts`:
  - add `deployment_price` to its schema fixture;
  - add one supertest case: a schema without `budget_policy` answers `200` with `available: true` and
    `Cache-Control: private, no-store`.

  Verification: `npm run test:file --
  apps/chat-api/src/usage-history/tests/user-usage-totals.controller.integration.spec.ts`, and the totals timing spec
  in the same folder.
- [x] 2.4 In `apps/chat-api/src/usage-history/dto/user-usage-totals-response.dto.ts`, change the `budget_unsupported`
  description to "lacks `budget_outcome` or `deployment_price`". Then regenerate.

  Verification: `npm run openapi` and `npm run openapi:check` pass. `npm exec nx run-many -t build,lint -p
  chat-api-client` passes.
- [x] 2.5 Update the "Spend totals" paragraph of `apps/chat-api/README.md`:
  - its reason sentence reads "`budget_unsupported` when the caller's schema lacks `budget_outcome` or
    `deployment_price`";
  - it says that `budget_policy` (sensitive) is not needed.
  - In the reason table, the `budget_unsupported` row covers the totals route's two columns.

  Verification: `npm run validate:docs` passes. Then run `npm run verify:changed` for the group.

## 3. Grant and column table (design.md D5, D6)

- [x] 3.1 Rewrite "ADAS prerequisites" in `apps/chat-api/README.md` as in design.md D5:
  - prerequisite 4: the two `*` entries, the `sensitive` and allowlist prose, the kept `rows` warning, and the
    `SYNC_SENSITIVE_COLUMNS` note;
  - prerequisite 5: points to the table;
  - prerequisites 9 and 10: their feature sentences, pointing to the table;
  - a new `#### Columns each feature reads` heading at the end of the section (after the `SECURITY_MODE=none`
    paragraph, so the list's links have an anchor), with the table, the notes on missing columns,
    version and catalog, the role-merge caveat and the copyable list.

  Verification: `npm run validate:docs` passes, and every column in the table appears in
  `queries/usage-history.queries.ts`.
- [x] 3.2 Add `apps/chat-api/src/usage-history/tests/usage-analytics-columns.spec.ts` (design.md D6):
  - it parses the README table;
  - it builds every document variant per feature case;
  - it checks the table against the documents both ways: a document column missing from the table, and a table
    column no document reads.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-analytics-columns.spec.ts`
  passes. It goes red when one column is removed from a README row, or one is added to a row; restore the table
  afterwards. Then run `npm run verify:changed` for the group.

## 4. Integration checks

- [x] 4.1 Run `openspec validate document-usage-analytics-access --strict`, `npm run validate:specs` and `npm run
  validate:docs`. Each must pass.
- [x] 4.2 Run `npm run spec:impact`. Every spec it lists must be covered by this change's delta or need no change.
- [x] 4.3 Run `npm run verify:full` once. It must pass. If an unrelated failure comes from the environment, record it
  with its output instead of fixing it here.

## Workflow follow-up

- Commit (conventional `docs(chat-api)`/`fix(chat-api)` subject) only when the user asks; push and open the pull
  request only on the user's explicit go-ahead.
- Archive the change with `/opsx:archive` after the pull request merges.
- On archive, point the design references in `apps/chat-api/src/usage-history/usage-analytics.ts` and
  `tests/usage-analytics-columns.spec.ts` at the archived path (`openspec/changes/archive/<date>-document-usage-analytics-access/design.md`).
