# Tasks

The slicing is contract-first, then vertical. Group 1, the SDK pin, is independent and lands as its own commit.
Group 2 adds the setting and the response fields, so the contract and the generated client are fixed before any query
changes; in it every mode still produces today's figures. Group 3 builds `root` end to end, through queries, mapper,
service and docs. Group 4 adds `root_nested` on top of it. Group 5 is for integration checks only.

Commands follow the `lean-verification` skill. Use `npm run test:file -- <path>` as the red/green loop of each task,
and `npm run verify:changed` once per finished group. Nx needs `npm exec -- nx …`. Run Nx tests with
`NX_LOAD_DOT_ENV_FILES=false`: a developer-local `apps/chat-api/.env.local` that sets `MANAGED_CONFIG_*` breaks
unrelated `app-config` specs (openspec/changes/archive/2026-11-25-bump-typescript-sdk-0-3-1/design.md, "Spike
result"). Before any code task, read `apps/chat-api/AGENTS.md` (§4 Services, §5 DTOs, §7 Environment, §11 Testing).
Relative imports stay extensionless. Tests sit in the domain's `tests/` folder, as the existing specs do.

## 1. SDK `0.4.0-dev.6` (own commit)

- [x] 1.1 Re-check freshness on the branch.
      - `apps/chat-api/package.json` still pins `"@epam/ai-dial-typescript-sdk": "0.3.1"`.
      - `git grep -n "ai-dial-typescript-sdk" -- '*package.json'` lists no other manifest.
      - No active change under `openspec/changes/` (excluding `archive/`) bumps the SDK.
      - `npm view @epam/ai-dial-typescript-sdk@0.4.0-dev.6 gitHead` is `65369449…`.

      **Verify:** if a check fails, stop and report.
- [x] 1.2 From the repository root, run
      `npm install @epam/ai-dial-typescript-sdk@0.4.0-dev.6 --save-exact --workspace apps/chat-api` (design.md D1).
      **Verify:**
      - `apps/chat-api/package.json` reads `"0.4.0-dev.6"`.
      - `git diff --stat` lists only `apps/chat-api/package.json` and `package-lock.json`.
      - `git diff package-lock.json` changes only the SDK's version, `resolved` and `integrity` (in the `apps/chat-api`
        and `node_modules/@epam/ai-dial-typescript-sdk` entries).
      - `node_modules/openapi-fetch` stays `0.17.0`.
- [x] 1.3 Prove the bump needs no code change (design.md D1: the analytics types are byte-identical, and the Core
      types chat-api reads are unchanged or widened). **Verify:**
      `npm exec -- nx run-many -t typecheck,build -p chat-api --skip-nx-cache` passes, and
      `npm run test:file -- apps/chat-api/src/dial/tests/dial-client.service.spec.ts apps/chat-api/src/dial/tests/dial-analytics-client.service.spec.ts apps/chat-api/src/usage-history/tests/usage-history.service.spec.ts`
      passes. If a type error appears, stop and report it with the SDK delta that causes it. Do not patch around it.
- [x] 1.4 Commit only the two files as `chore(chat-api): pin @epam/ai-dial-typescript-sdk 0.4.0-dev.6`. The body says
      why the bump is additive (design.md D1) and that `0.3.3` has the same `dist/`. **Verify:** `git show --stat HEAD`
      lists exactly `apps/chat-api/package.json` and `package-lock.json`.

## 2. Setting and response contract

- [x] 2.1 Add `UsageHistoryBudgetBreakdown` (`model`, `root`, `root_nested`, JSDoc per member) in
      `apps/chat-api/src/usage-history/types/usage-history-budget-breakdown.ts`. Add
      `ANALYTICS_BUDGET_BREAKDOWN` to `apps/chat-api/src/config/env/integrations.env.ts` after `ANALYTICS_TIMEOUT_MS`,
      following `SPENDING_LIMITS_MODE` (design.md D2): an empty value reads as unset, the `@IsEnum` message lists the
      three values, and the default is `model`. Add the name to `ENV_VAR_NAMES` in
      `apps/chat-api/src/config/tests/environment-composition.spec.ts`. In `apps/chat-api/src/config/validation.spec.ts`
      "validate - DIAL Analytics", cover the default `model`, each valid value, empty as `model`, and `roots` failing
      with `/ANALYTICS_BUDGET_BREAKDOWN/`. **Verify:**
      `npm run test:file -- apps/chat-api/src/config/validation.spec.ts apps/chat-api/src/config/tests/environment-composition.spec.ts`
      passes.
- [x] 2.2 Add the registry key `analytics.budgetBreakdown` after `analytics.timeoutMs` in
      `apps/chat-api/src/app-config/config-registry/config-registry.constants.ts` (design.md D2: server, local-only
      `Capability`, default `model`). Cover it in:
      - `app-config/tests/config-registry/env-resolution.fixtures.ts` (`typedDefault: 'model'`,
        `nonDefault: 'root_nested'`);
      - `env-resolution-characterization.spec.ts` (absent and empty → `model`);
      - the `LocalOnlyReason` table in `config-registry.constants.spec.ts`, and its registry count (54 keys,
        30 local-only), with the matching `managed-config-contract` delta in this change (found during apply);
      - the server-key list in `app-config/tests/client-config.mapper.spec.ts`, so the key is never mapped to
        client-config.

      **Verify:**
      `npm run test:file -- apps/chat-api/src/app-config/tests/config-registry/config-registry.constants.spec.ts apps/chat-api/src/app-config/tests/config-registry/env-resolution-characterization.spec.ts apps/chat-api/src/app-config/tests/client-config.mapper.spec.ts`
      passes.
- [x] 2.3 Make `UsageHistoryService` inject `ConfigService<EnvironmentVariables>` and read the mode once in its
      constructor (design.md D2). Complete the budget with it as `UsageBudget { costObject, policy, breakdown }`
      (design.md D3), and echo `breakdown` from `buildAvailableHistory`. Update the manual construction in
      `usage-history.service.spec.ts`. Add a mapper case (budget echo includes `breakdown`, user scope has no
      `budget`) and a service case (unset mode → `budget.breakdown: "model"`, query documents unchanged). **Verify:**
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.mapper.spec.ts apps/chat-api/src/usage-history/tests/usage-history.service.spec.ts apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts`
      passes, and the golden documents in `usage-history.queries.spec.ts` are unmodified.
- [x] 2.4 In `apps/chat-api/src/usage-history/dto/user-usage-history-response.dto.ts`:
      - add `UsageHistoryServedByEntryDto`;
      - add optional `servedBy` on `UsageHistoryModelEntryDto`;
      - add optional `breakdown` (`enumName: 'UsageHistoryBudgetBreakdown'`) on `UsageHistoryBudgetDto`;
      - rewrite the `deployment`, `requests`, `byModel`, `budget` and `daily[].byModel` descriptions per scope and
        mode, naming the reserved `other` and `unattributed` (design.md D8).

      Run `npm run openapi`. **Verify:** `npm run openapi:check` passes, and
      `npm exec -- nx run-many -t build,lint -p chat-api-client` passes. `git diff libs/chat-api-client` touches only
      `openapi.json` and `src/generated/src/models/index.ts`, and the `getUserUsageHistory` signature in
      `src/generated/src/apis/UserApi.ts` is unchanged.
- [x] 2.5 Confirm there is no frontend impact (design.md D8).
      `git grep -nE "getUserUsageHistory|usage/history|UserUsageHistory" -- apps/chat libs ':!libs/chat-api-client'`
      finds nothing, so `apps/chat/src/server-api/` gets no wrapper. **Verify:** the command prints no match. Record
      the result in the PR description.
- [x] 2.6 Document the variable:
      - a row after `ANALYTICS_TIMEOUT_MS` in the `apps/chat-api/README.md` environment table: values, default, empty
        as unset, server-only, needs ADAS 0.25 and Core with #2419 for the root modes, link to "Usage history (DIAL
        Analytics)";
      - a commented `# ANALYTICS_BUDGET_BREAKDOWN=model` line, with a one-line explanation, in the DIAL Analytics block
        of `apps/chat-api/.env.template`.

      **Verify:** `npm run validate:docs` passes. Then run `npm run verify:changed` for the group.

## 3. `root` mode

- [x] 3.1 Queries (design.md D3, D4) in `apps/chat-api/src/usage-history/queries/usage-history.queries.ts`:
      - add `ROOT_DEPLOYMENT_FIELD` and the grouping helper; Q2 and Q3 select, group and tie-break on it;
      - add `buildDailyUnattributedQuery(window, budget)` (filter `eq(root_deployment, null)`, group `usage_day`,
        page 31), which throws without a root-mode budget;
      - extend the file's header comment.

      Tests in `usage-history.queries.spec.ts`:
      - the golden documents for user scope and `model` stay byte-identical;
      - a golden document per root-mode builder;
      - `root_deployment` appears only in root-mode documents;
      - Q1 and Q4 are identical in every mode;
      - the null-root document compares with a null literal, holds no name and no function;
      - every new document carries the own-rows predicate and no user identifier.

      **Verify:** `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts` passes.
- [x] 3.2 Mapper (design.md D6) in `apps/chat-api/src/usage-history/usage-history.mapper.ts`:
      - `rankDeployments` reads the mode's grouping field, and reports a null-root row and a full page;
      - `selectTopDeployments` returns `{ top, hasOther }` with the reserved-name rules;
      - add `UNATTRIBUTED_DEPLOYMENT`;
      - `buildAvailableHistory` takes the Q5 result and computes `unattributed`, `other` and the daily keys in the
        order top, `other`, `unattributed`.

      Tests in `usage-history.mapper.spec.ts`:
      - 12 roots plus null rows give top 10, `other`, `unattributed`, summing to `totals`;
      - only null rows;
      - the daily keys and the daily `other` when Q3 was not sent;
      - a real root `unattributed` counts in `other`, and a real `other` is folded;
      - a null cell accepted only in root modes;
      - a numeric or empty root cell is rejected;
      - user-scope and `model` cases unchanged.

      **Verify:** `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.mapper.spec.ts` passes.
- [x] 3.3 Service (design.md D7) in `apps/chat-api/src/usage-history/usage-history.service.ts`:
      - `discover` reports `rootColumn`;
      - in budget scope, step 1 adds the root-column check after `budget_unsupported`, with the `warn` line and
        `unavailable`, and with no usage query;
      - step 3 sends Q3 and Q5 together, with Q5 only on a null-root row or a full ranking page.

      In `usage-history.service.spec.ts`, extend `queryKind` to tell Q5 from Q1 by its `root_deployment` filter, add
      `SCHEMA_WITH_ROOT`, and cover:
      - the mode × scope matrix (user scope sends today's documents in every mode; `model` and `root` budget
        documents);
      - the missing column in `root` and `root_nested`: `unavailable`, one `warn` naming `root_deployment`,
        ADAS 0.25 and the mode, no query executed, no `error` line;
      - missing budget columns still answer `budget_unsupported` first;
      - schema `403`/`502` still answer `forbidden`/`unavailable`;
      - user scope without the column stays available;
      - Q5 skipped when every row has a root, and sent on a full page;
      - every query carries the own-rows filter;
      - the token is never logged.

      **Verify:** `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.service.spec.ts` passes.
- [x] 3.4 Document `root` in `apps/chat-api/README.md` "Usage history (DIAL Analytics)":
      - a "Breakdown of a budget" paragraph: `model` default, `root`, `unattributed`, the collision rules;
      - the `unavailable` row of the reason table gains the missing-column case;
      - the ADAS prerequisites gain ADAS 0.25 (`V19` and `V60` applied together, the mapping entry) and Core with
        epam/ai-dial-core#2419 (0.51 once the backport ships);
      - the transition: keep `model` until Core has written a full month window.

      Update the `GET /api/v1/user/usage/history` row in `docs/architecture.md`. Cite only epam/ai-dial-core#2419 and
      epam/ai-dial-analytics#107. **Verify:** `npm run validate:docs` passes. Then run `npm run verify:changed` for
      the group.

## 4. `root_nested` mode

- [x] 4.1 Queries: add `buildServedByQuery(window, roots, budget)` (design.md D3, D5) in
      `apps/chat-api/src/usage-history/queries/usage-history.queries.ts`:
      - group `root_deployment, deployment`, sorted by numeric spend, page 1000;
      - throws for 0 or more than 10 roots and without a `root_nested` budget.

      Add its golden document and the own-rows check to `usage-history.queries.spec.ts`. **Verify:**
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts` passes.
- [x] 4.2 Mapper: build `servedBy` for every named root from the Q6 result (design.md D5, D6) in
      `apps/chat-api/src/usage-history/usage-history.mapper.ts`: ordered by spend, requests, name; each spend rounded
      on its own; the remainder `other` with the real `other` folded; none on `other` and `unattributed`; a row
      naming an unrequested root or an empty model is rejected. Tests in `usage-history.mapper.spec.ts`:
      - order and ties;
      - the exact sum equals the root's;
      - the rounding example (two × 0.1234564 → `0.123456` each, root `0.246913`);
      - a cut page gives a remainder `other`;
      - no `servedBy` in `root`.

      **Verify:** `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.mapper.spec.ts` passes.
- [x] 4.3 Service: in `root_nested`, step 3 also sends Q6 for the top roots (design.md D7). In
      `usage-history.service.spec.ts`:
      - at most seven calls in three steps;
      - Q6 `503` and `400` → `unavailable` at `error` and no partial `byModel`;
      - Q6 `403` → `forbidden`;
      - Q6 skipped when no root is listed by name;
      - discovery-failure paths unchanged.

      **Verify:** `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.service.spec.ts`
      passes.
- [x] 4.4 Controller integration: in `user-usage-history.controller.integration.spec.ts`, stub
      `ANALYTICS_BUDGET_BREAKDOWN=root_nested`, and have the fake ADAS answer with the budget and root columns. Send
      one budget request through HTTP. Assert:
      - the spec's example body (`byModel` with `servedBy`, `unattributed`, `budget.breakdown`);
      - `Cache-Control: private, no-store`;
      - every key of the body's `budget`, `byModel[]` and `servedBy[]` is a property of its schema in an OpenAPI
        document built for the controller, as `apps/chat-api/src/custom-api/tests/custom-api-openapi.spec.ts`
        builds one;
      - `breakdown` is one of the `UsageHistoryBudgetBreakdown` enum values.

      **Verify:**
      `npm run test:file -- apps/chat-api/src/usage-history/tests/user-usage-history.controller.integration.spec.ts apps/chat-api/src/usage-history/tests/user-usage-history.timing.integration.spec.ts`
      passes, with the timing spec unmodified (design.md D9).
- [x] 4.5 Document `root_nested`:
      - in `apps/chat-api/README.md` "Usage history (DIAL Analytics)": `servedBy`, its order, the rounding rule, the
        1000-row limit with the remainder `other`, and `budget.breakdown`;
      - extend the `docs/architecture.md` route row.

      **Verify:** `npm run validate:docs` passes. Then run `npm run verify:changed` for the group.

## 5. Integration checks

- [x] 5.1 Run `npm run verify:full` once. **Verify:** typecheck, lint and tests pass.
- [x] 5.2 Run `npm run openapi:check` and `npm run build:quiet` (the SDK bump and the generated client affect
      bundling). **Verify:** both pass.
- [x] 5.3 Run `npm run validate:specs`, `npm run validate:docs`, `npm run spec:impact` and
      `openspec validate add-usage-history-root-breakdown --strict`. **Verify:** the first two and the validation
      pass. `spec:impact` is advisory. Expect it to list specs that cite the shared files this change touches:
      `config-registry-and-env-provider` and the others citing `config-registry.constants.ts`; `chat-api-environment-config`
      and the others citing `apps/chat-api/.env.template` or `apps/chat-api/README.md`; `dial-core-client`,
      `observability-telemetry` and `file-manager-download` citing `apps/chat-api/package.json`. For each listed spec,
      confirm that this change does not alter its behavior, and record that in the PR description.
- [x] 5.4 Write the PR description. It covers the two commits (the SDK pin, and the breakdown), the frontend-impact
      result of 2.5, and what was not verified: a live DIAL Analytics 0.25 with DIAL Core rows that carry
      `root_deployment`. Only the fake ADAS server and the ADAS source were checked. **Verify:** the description
      states that gap explicitly and cites only public references.

## 6. Review follow-ups

- [x] 6.1 Reserved names in root modes (design.md D6): a real root named `other` is never listed by name, like a
      real `unattributed`; it counts in `other`, which then exists, and so never gets `servedBy`. `model` mode keeps
      today's rule. Update the DTO description, the README "Breakdown of a budget" and the spec delta. Tests in
      `usage-history.mapper.spec.ts`: a real `other` root with no other remainder, in `root` and in `root_nested`.
      **Verify:** `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.mapper.spec.ts` passes.
- [x] 6.2 `servedBy` and calls ingested between Q2 and Q6 (design.md D5, Risks): the remainder `other` is added
      only when Q6 returned its 1000 rows, and the spec, DTO and README say a `servedBy` may sum slightly above its
      root. Tests: the cut-page cases use a full page; below the limit no `other` is added whether the models sum
      below or above the root. **Verify:** the mapper spec passes, and `npm run openapi` regenerates only the
      descriptions in `openapi.json` and `models/index.ts`, and `npm run openapi:check` passes.
- [x] 6.3 On archive, point the code comments that cite this change's `design.md`
      (`usage-history.service.ts`, `usage-history.queries.ts`, `integrations.env.ts` and
      `usage-history.queries.golden.json`) at its archive directory. **Verify:** no file outside `openspec/` cites
      `openspec/changes/add-usage-history-root-breakdown/`.

## Workflow follow-up

- Out of scope, found during apply: `apps/chat-api/src/openapi-spec.ts` sets its default env values only after
  `AppModule` is imported, and `ConfigModule.forRoot` validates the environment at import. Without an
  `apps/chat-api/.env.local` (a fresh worktree or CI), `npm run openapi` therefore exits 1 with no message. Running it
  with those defaults already exported works. Fix this in its own change.

- No `release-1.4` backport in this change.
- After merge, a deployment switches `ANALYTICS_BUDGET_BREAKDOWN` only after DIAL Core with epam/ai-dial-core#2419 has
  written rows for a full month window (README "Usage history (DIAL Analytics)").
- Archive the change after review, then verify that `openspec/specs/user-usage-history/spec.md` carries the new and
  modified requirements and that `npm run validate:specs` still passes.
