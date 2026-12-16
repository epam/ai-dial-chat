# Tasks

Slicing strategy: **contract-first, then vertical.** Slice 1 lands the typed `costObject` in the BFF contract and
the generated client, which every later slice reads. Slices 2–4 each take one path end to end with its own tests
and docs: lib helpers, then the provider, then the page. Slice 5 is integration checks only.

## 1. BFF contract: optional `costObject` on `/user/budgets`

- [x] 1.1 In `apps/chat-api/src/user-budgets/dto/user-budgets-response.dto.ts` add `@ApiPropertyOptional` `costObject?: string` to `UserBudgetsResponseDto`. Describe it as the charged cost object, sent by DIAL Core from epam/ai-dial-core#2523 and omitted when spending limits are off. Follow `apps/chat-api/AGENTS.md` for DTO metadata. Make no controller or service change. Verification: `npm run test:file -- apps/chat-api/src/user-budgets/user-budgets.service.spec.ts`.
- [x] 1.2 Extend `apps/chat-api/src/user-budgets/user-budgets.controller.integration.spec.ts` (supertest) with two cases: a Core body with a top-level `costObject` is forwarded unchanged, and a body without it has no `costObject` key. Verification: `npm run test:file -- apps/chat-api/src/user-budgets/user-budgets.controller.integration.spec.ts`.
- [x] 1.3 Run `npm run openapi` and `npm run openapi:check`, then build and lint `chat-api-client` (`npm exec nx build chat-api-client`, `npm exec nx lint chat-api-client`). Do not hand-edit generated files. Verify that `libs/chat-api-client/openapi.json` and the generated `UserBudgetsResponseDto` type carry `costObject?: string`. `apps/chat/src/server-api/user-budgets.api.ts` needs no change, because it returns the generated type.

## 2. `chat-hooks` helpers read the new shape

- [x] 2.1 In `libs/chat-hooks/src/usage/spending-limits-mode.ts`:
  - reduce `SpendingLimitsEvidence` to `{ costObject?: string }`;
  - make `resolveSpendingLimitsMode` depend only on a non-blank `costObject`;
  - adjust the generic constraint of `withholdAccountCostInEnforce`;
  - add the pure `resolveChargedCostObject(budgetsCostObject, usageCostObject)`, which returns the first non-blank value, else `undefined`, and export it through the existing `usage-limits` entry point.

  Update `libs/chat-hooks/src/usage/tests/spending-limits-mode.spec.ts` with cases for: `costObject` without `budgets` → configured mode; no `costObject` → `off`; configured `off` → `off`; `undefined` → `off`; `resolveChargedCostObject` preferring budgets, falling back to usage, and treating blank as absent. Verification: `npm run test:file -- libs/chat-hooks/src/usage/tests/spending-limits-mode.spec.ts`.
- [x] 2.2 In `libs/chat-hooks/src/usage/map-usage-data-to-dashboard.ts`, change `mapBudgetsToDashboard` to take `{ budgets: UserBudgetDto[]; costObject?: string } | undefined` (design D2):
  - filter by `costObject`, keeping order;
  - one item per budget with `windows`, keyed by `budget`;
  - one item per slice for `slices`, keyed by `budget` + `slice`;
  - title is `displayName`, else `budget`;
  - coverage from `packages` (`["*"]` → all models, a list in its own order, an empty list or none → no line).

  Remove the now-unused occurrence counter and `BudgetStatsDto` import. Rewrite `libs/chat-hooks/src/usage/tests/map-budgets-to-dashboard.spec.ts` against `/user/budgets` bodies with cases for: another cost object left out, order kept, `slices` → one item per slice in order, blank `displayName` → `budget`, `["*"]`, a model list with an unknown term and a `@package` term, the unlimited sentinel, over budget, no `costObject` → `[]`, and purity. Also add a parity case: a today's-Core usage `budgets[]` fixture and its `/user/budgets` equivalent produce the same titles, card figures and order. Verification: `npm run test:file -- libs/chat-hooks/src/usage/tests/map-budgets-to-dashboard.spec.ts`.
- [x] 2.3 In `libs/chat-hooks/src/usage/has-configured-cost-limits.ts`, change the signature to `hasConfiguredCostLimits(usage, budgets?: UserBudgetDto[])`. Read the `windows` and every slice's `windows` of `budgets`, and stop reading `usage.budgets`. Update `libs/chat-hooks/src/usage/tests/has-configured-cost-limits.spec.ts` per the `usage-model-limits` delta scenarios: budget windows, a finite slice window, usage-body budgets ignored, no response. Verification: `npm run test:file -- libs/chat-hooks/src/usage/tests/has-configured-cost-limits.spec.ts`.
- [x] 2.4 Verify the mode change reaches the banner and the control without code changes there. Add a case to `libs/chat-hooks/src/usage/useUsageLimitBanner/tests/useUsageLimitBanner.spec.ts`: an account usage with `costObject` and no `budgets` keeps `enforce` (package rows used, role cost withheld). Add a case to `apps/chat/src/components/UsageLimitsControl/tests/UsageLimitsControl.spec.tsx`: with `costObject` and no `budgets` in `enforce`, no cost limits group. Verification: `npm run test:file -- libs/chat-hooks/src/usage/useUsageLimitBanner/tests/useUsageLimitBanner.spec.ts` and `npm run test:file -- apps/chat/src/components/UsageLimitsControl/tests/UsageLimitsControl.spec.tsx`.
- [x] 2.5 Architecture guard: confirm the changed `libs/chat-hooks/src/usage/*` files import only generated types already allowed for `chat-hooks` (`UserBudgetDto`, `UserBudgetsResponseDto`, `UserLimitStatsResponseDto`, `LimitStatsDto`). They must contain no `/api` path, client instance, `server-api`, context, env, i18n or routing. Verify with `npm exec nx lint chat-hooks`, which also enforces extensionless relative imports.
- [x] 2.6 Update `libs/chat-hooks/README.md`:
  - a "BREAKING — usage budgets read from `/user/budgets`" section with an old/new table for `mapBudgetsToDashboard`, `hasConfiguredCostLimits` and `SpendingLimitsEvidence`/`resolveSpendingLimitsMode`, and a migration example (pass the `getUserBudgets` body and the resolved `costObject`), following `libs/usage-dashboard/README.md` "BREAKING — DTO-interpreting utilities removed";
  - rewrite the `mapBudgetsToDashboard`, `hasConfiguredCostLimits` and `resolveSpendingLimitsMode` sections and the `account` bullet of the banner sources (it no longer mentions `budgets`);
  - document `resolveChargedCostObject`.

  Verification: `npm run validate:docs`.
- [x] 2.7 Run `npm run verify:changed` for slices 1–2. `UsageTab` still compiles against the new `mapBudgetsToDashboard`: pass `{ budgets: [], costObject }` temporarily only if needed. Slice 4 replaces it.

## 3. Provider reports load state and `costObject`

- [x] 3.1 In `libs/chat-hooks/src/budgets/useUserBudgets.ts`, add `hasLoaded`, `loadError` (cleared when a read starts and when one succeeds) and `costObject` (from the response) to `UseUserBudgetsResult`, with JSDoc. Keep the last value on failure and keep `isLoading` semantics. Extend `libs/chat-hooks/src/budgets/tests/useUserBudgets.spec.ts` with cases for: a failed first read (`hasLoaded` false, `loadError` set, list empty); a failed reload after success (list kept, `hasLoaded` true, `loadError` set); a new read clearing `loadError`; and `costObject` forwarded or `undefined`. Verification: `npm run test:file -- libs/chat-hooks/src/budgets/tests/useUserBudgets.spec.ts`.
- [x] 3.2 In `apps/chat/src/context/UserBudgetsContext.tsx`, add `costObject`, `hasLoaded` and `loadError` to `UserBudgetsContextValue` and to the memoised value. Extend `apps/chat/src/context/tests/UserBudgetsContext.spec.tsx` so the new fields are exposed and a startup `503` still leaves no package state. Verification: `npm run test:file -- apps/chat/src/context/tests/UserBudgetsContext.spec.tsx`.
- [x] 3.3 Update `libs/chat-hooks/README.md` `useUserBudgets` section with the new fields. Verification: `npm run validate:docs`.

## 4. Usage page reads budgets from the provider

- [x] 4.1 In `apps/chat/src/pages/SettingsPage/UsageTab/UsageTab.tsx`, wire the page per design D5:
  - read the context;
  - memoise `chargedCostObject` via `resolveChargedCostObject(context.costObject, usage?.costObject)`;
  - compute `effectiveMode` from it;
  - build `budgets` with `mapBudgetsToDashboard({ budgets, costObject: chargedCostObject }, …)`;
  - call `reload()` on mount;
  - make `requestRefresh` also call `reload()`.

  Update `apps/chat/src/pages/SettingsPage/UsageTab/tests/UsageTab.spec.tsx` (mock the context) with cases for:
  - budgets rendered from the context while the usage body has no `budgets`;
  - another cost object left out;
  - per-object slices as separate items;
  - `costObject` only in the budgets response;
  - limits off → role cost cards;
  - each mode;
  - reload once on mount;
  - a reset boundary that triggers one usage fetch and one reload.

  Verification: `npm run test:file -- apps/chat/src/pages/SettingsPage/UsageTab/tests/UsageTab.spec.tsx`.
- [x] 4.2 Failure state in `UsageTab.tsx`. With no successful read and `loadError` set, render no `SpendingBudgetsSection` (no `enforceEmpty`) and show `t(UsageI18nKeys.FullLoadError)` through `showErrorNotification`, an existing key, so no new string is added. A failed reload keeps the listed budgets and shows the same notification. The model table always renders. Add `UsageTab.spec.tsx` cases with role/text queries:
  - failed first read in `enforce`: no "no budgets" text, notification shown, table present;
  - failed first read in `shadow`: cards and table present, no section;
  - failed reload: budgets kept, notification shown.

  Verification: `npm run test:file -- apps/chat/src/pages/SettingsPage/UsageTab/tests/UsageTab.spec.tsx`.
- [x] 4.3 Loading skeleton: Usage page spending budgets section. Follow the `loading-skeleton` skill.
  - **Flag and label:** `SpendingBudgetsSection`'s `isLoading` becomes `isModelDataLoading || isBudgetsInitialLoading`, where `isBudgetsInitialLoading = !hasLoaded && loadError == null`. The label stays `loadingLabel` filled with `t(UsageI18nKeys.BudgetsLoading)`. The model table keeps `isModelDataLoading`.
  - **Composition:** reuse the existing section skeleton; no new `*Skeleton`.
  - **Order:** loading → error (no section) → empty (`enforceEmpty` in `enforce` only) → content.
  - **Reloads** on open and at a reset draw no skeleton.

  Verification in `UsageTab.spec.tsx`:
  - `expectDrawnSkeletonLifecycle` for a slow first budgets read in `enforce`;
  - `expectFastLoadWithoutSkeleton` for a fast one;
  - a case where the context already holds a read and a reload on open draws no skeleton;
  - a case where the model table renders while the budgets read is still in flight.

  Run `npm run test:file -- apps/chat/src/pages/SettingsPage/UsageTab/tests/UsageTab.spec.tsx`.
- [x] 4.4 RTL: this change adds no new UI and no new classes or icons. Verify the existing RTL case of `SpendingBudgetsSection` still passes: `npm run test:file -- libs/usage-dashboard/src/components/SpendingBudgetsSection/tests/SpendingBudgetsSection.spec.tsx`.
- [x] 4.5 Update `docs/architecture.md`, where it says budgets reach the tab as `budgets[]` and `costObject` on the same response. State that budgets come from `GET /api/v1/user/budgets` through `UserBudgetsContext`, that the charged `costObject` comes from that response or else from usage, and that the effective mode depends on `costObject` alone. Verification: `npm run validate:docs`.
- [x] 4.6 Run `npm run verify:changed` for slices 3–4.

## 5. Integration checks

- [x] 5.1 `npm run validate:specs` and `npm run spec:impact`. Confirm that the deltas of `usage-spending-budgets`, `usage-model-limits`, `settings-package-tab` and `user-budgets-api` cite only existing paths, and that no other spec listed by `spec:impact` needs a delta.
- [x] 5.2 `openspec validate read-usage-budgets-from-user-budgets --strict`.
- [ ] 5.3 Close with one `npm run verify:full`. Report what was not run: a browser session and a live DIAL Core.

## 6. Follow-ups (not in this change)

- [ ] 6.1 Record as a follow-up in the OpenSpec change notes: if DIAL Core ever drops the top-level `costObject` from limits and usage, give `useUsageLimitBanner` and `UsageLimitsControl` the same `/user/budgets` fallback (design.md, Open questions). No code in this change.
- [ ] 6.2 Follow-up, no code in this change: show a per-object budget that has `slices: []` (no spend yet) on the Usage page instead of hiding it, which needs a design for a budget without figures (design.md, Risks).
