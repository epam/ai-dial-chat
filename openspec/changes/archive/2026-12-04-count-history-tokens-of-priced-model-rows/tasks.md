# Tasks

The slicing is vertical, in one route. Group 1 changes Q7 and its column check end to end: documents, tests, DTO,
client and docs. After group 1 the branch is releasable. Group 2 is for integration checks only.

Commands follow the `lean-verification` skill. `npm run test:file -- <path>` is the red/green loop of each task.
`npm run verify:changed` runs once after group 1, and `npm run verify:full` once at the end. Run Nx tests with
`NX_LOAD_DOT_ENV_FILES=false`, because a developer-local `apps/chat-api/.env.local` can break unrelated specs. Before
the first code task, read `apps/chat-api/AGENTS.md` (§11 Testing, §12 Verification) and
`.claude/rules/nestjs-best-practices.md`.

Constraints for every task:

- Relative imports stay extensionless, and tests stay in `apps/chat-api/src/usage-history/tests/`.
- Nothing under `libs/chat-api-client` is edited by hand.
- The mapper code and the service code do not change. Only `TOKEN_FIELDS`, which they read, changes (design.md D3).
- Every history document except Q7, the totals document and every sessions document stays byte-identical. The two
  golden files check this.
- The own-rows predicate stays right after the window bounds in every filter.
- The work is on branch `feat/count-history-tokens-of-priced-model-rows`. Nothing is pushed and no PR is opened
  without the user's go-ahead.

## 1. Q7 over priced non-embedding rows (design.md D1–D5)

- [x] 1.1 Change `apps/chat-api/src/usage-history/queries/usage-history.queries.ts`:
  - Rename `sessionScope` to `pricedModelScope`, and move it, `EMBEDDING_EVENT_KIND` and `nonEmbeddingTokenSum` above
    `buildTokenTotalsQuery`. Their bodies stay as they are.
  - `buildTokenTotalsQuery` filters on `windowFilter(window, pricedModelScope(budget))` and selects
    `nonEmbeddingTokenSum` over `PROMPT_TOKENS_FIELD`, `CACHED_PROMPT_TOKENS_FIELD` and `CACHE_CREATION_TOKENS_FIELD`
    with the existing aliases.
  - Remove `tokenScope` and `LLM_CALL_EVENT_KIND`.
  - Add `'deployment_price'` to `TOKEN_FIELDS`.
  - Rewrite the comments listed in design.md D4: the file header, the `event_kind` note, the `scopePredicates`
    comment, the Q7 JSDoc and the sessions token comment.

  Verification: `npm exec nx typecheck chat-api` passes, which proves nothing else imported the removed names.
- [x] 1.2 Update `apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts`, the `buildTokenTotalsQuery`
  block and the priced-row block:
  - Replace `tokenSum` and `LLM_CALL` with the non-embedding `if` sum and the priced-row conjunct.
  - Assert the user-scope document (window bounds, own rows, `deployment_price ne null`) and the budget-scope document
    (window bounds, own rows, three budget predicates, `deployment_price ne null`).
  - Assert that the filter compares `event_kind` nowhere and has no root-span predicate.
  - Assert that the filter equals `buildSessionTotalsQuery(window, budget).filter` in both scopes.
  - Assert that the breakdown modes send one document.
  - Replace "leaves the token totals … without a priced-row conjunct" with a test that Q7 carries exactly one `ne` on
    `deployment_price`, at the end of its filter.

  Then regenerate `user.tokenTotals` and `model.tokenTotals` in `tests/usage-history.queries.golden.json`, and add one
  `_comment` sentence citing this change (design.md D4).

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts
  apps/chat-api/src/usage-history/tests/usage-sessions.queries.spec.ts` passes. `git diff --stat` and `git diff` on
  both golden files show only those two strings and the `_comment` in the history file, and no change in the
  sessions file.
- [x] 1.3 Add mapper tests to `apps/chat-api/src/usage-history/tests/usage-history.mapper.spec.ts`, block "token
  totals". The mapper code does not change.
  - A window of embedding rows only answers integer `0` sums (not null), and maps to
    `{ prompt: 0, cached: 0, cacheCreation: 0 }`.
  - A window mixing embedding rows (`0`) with rows whose cache counters are NULL answers `0` for the cache sums, and
    maps to that `prompt` with `cached` and `cacheCreation` `0`.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.mapper.spec.ts` passes.
- [x] 1.4 Update the column-check tests:
  - **`tests/usage-analytics.spec.ts`.** Lists that missed the four columns now also miss `deployment_price`. "Reports
    no missing token column" lists all five. Add one case with every column but `deployment_price`.
  - **`tests/usage-history.service.spec.ts`.** `TOKEN_COLUMNS` gains `deployment_price`. Add one test in "token
    totals": a user-scope schema with the four token columns but no `deployment_price` sends no Q7, has
    `available: true` and no `tokens`, and logs one `warn` naming `deployment_price` and `(month)`. The body without
    `tokens` must equal the body with the column visible.
  - **`tests/user-usage-history.controller.integration.spec.ts`.** The schema fixture lists `deployment_price`. The
    filter assertion that expects `"value":"llm_call"` expects the priced-row conjunct on `deployment_price` instead,
    and no `llm_call`.

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-analytics.spec.ts
  apps/chat-api/src/usage-history/tests/usage-history.service.spec.ts
  apps/chat-api/src/usage-history/tests/user-usage-history.controller.integration.spec.ts` passes.
- [x] 1.5 Update `apps/chat-api/src/usage-history/dto/user-usage-history-response.dto.ts`:
  - `TOKENS_SCOPE` becomes the priced-row scope, as in design.md D5.
  - The `tokens` property description lists the five columns. The double-count sentence becomes a sentence saying
    that application rows, failed and refused calls, and calls to a model without pricing add nothing.

  Then run `npm run openapi` and `npm run openapi:check`, and build and lint `chat-api-client`.

  Verification: `npm run openapi:check` passes. `npm exec nx build chat-api-client` and
  `npm exec nx lint chat-api-client` pass. `git diff libs/chat-api-client` shows description strings only.
- [x] 1.6 Update the docs:
  - `apps/chat-api/README.md`, "Prompt tokens": the price rule, the embedding rule, Messages and Responses counted
    (epam/ai-dial-analytics#12), no application double count, a model without pricing adds nothing. The lower-bound
    and optional-query sentences stay.
  - `apps/chat-api/README.md`, prerequisite 9: lists `deployment_price`.
  - The `GET /api/v1/user/usage/history` row of `docs/architecture.md`: "priced non-embedding model rows at any depth"
    in place of "`llm_call` rows".

  Verification: `npm run validate:docs` passes, and
  `grep -n "llm_call" apps/chat-api/README.md docs/architecture.md apps/chat-api/src/usage-history/dto` finds nothing.
- [x] 1.7 Check the specs:
  - `npm run validate:specs` passes.
  - `openspec validate count-history-tokens-of-priced-model-rows --strict` passes.
  - `npm run spec:impact` lists no spec beyond `user-usage-history`.

  Verification: the three commands' output.
- [x] 1.8 Close the slice with `npm run verify:changed` (lint, test and typecheck of `chat-api` and its affected
  dependents) and verify it passes.

## 2. Integration checks

- [x] 2.1 Run `NX_LOAD_DOT_ENV_FILES=false npm exec nx run-many -t lint test typecheck -p chat-api`, then
  `npm run openapi:check` once more, and verify that all pass.
- [x] 2.2 Run `npm run verify:full` once and verify that it passes. The implementation report states that no live ADAS
  was queried (unless one was), and names the inference it rests on: `count_tokens` rows are unpriced.
  - Result: full typecheck and lint of every project passed. Two failures are outside this change, and the user accepted
    them on 2026-12-04:
    - `format:check` flags 23 developer-local files excluded through `.git/info/exclude`; every tracked file is
      formatted.
    - The full test run passed 89 of 90 tasks. The failure is `libs/navigation-panel`
      `UserMenuActions.spec.tsx` ("dismisses with Escape without running an action"), which fails on a clean
      `development` too.
  - No live ADAS was queried.

## Follow-ups (out of scope, not tracked)

- When `deployment_price` is hidden in budget scope, the history's required queries fail. This predates this change
  (proposal.md Non-goals). A change can add `deployment_price` to `BUDGET_FIELDS`, so that budget scope answers
  `budget_unsupported`.
- `release-1.4`: cherry-pick after merge, with the user's go-ahead (design.md Migration Plan).

## Workflow follow-up

- Archive the change with `opsx:archive` after review and merge, and verify that the main `user-usage-history` spec
  then states the priced-row scope of `tokens`.
