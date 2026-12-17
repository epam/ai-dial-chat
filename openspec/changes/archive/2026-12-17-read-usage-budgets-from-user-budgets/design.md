# Design

## Context

See proposal.md (Why, Problem). The current shape:

```
UsageTab --useUsageData--> GET /api/v1/user/usage --> usage { costObject, budgets[], *CostStats, deployments }
   |                                                     |
   |  resolveSpendingLimitsMode(mode, usage)  <----------+  needs budgets[] AND costObject
   |  mapBudgetsToDashboard(usage, ...)       <----------+  usage.budgets filtered by usage.costObject
   |
UserBudgetsProvider --useUserBudgets--> GET /api/v1/user/budgets --> { budgets[], defaultBudget, ... }
   (loaded at startup, after generations, when Settings opens; read by the Package tab, user menu, banner)
```

Verified on Core `f018c8eeb`: for a signed-in user `collectStats` (usage and limits) and `listHeldBudgets`
(budgets) both walk the sorted cost objects through `resolveInCostObjectForCaller`, and read slices from the
same store call. So the set and order of budgets are the same, and so are the window figures. Both routes return
nothing when spending limits are off. `BudgetInstance.packages()` is `object`'s names "as written and sorted",
and `["*"]` for every deployment. `displayName()` is never blank: it falls back to the instance id.

The BFF `UserBudgetsService.getUserBudgets` returns DIAL Core's body as is
(`apps/chat-api/src/user-budgets/user-budgets.service.ts`), so an undeclared field already reaches the browser.
Declaring it only makes the generated client type it.

## Goals / Non-Goals

**Goals:** the Usage page renders exactly as today from `/user/budgets`. The effective mode survives the removal of
`budgets[]`. The page tells a failed budgets read from an empty list. The page needs no new Core release.

**Non-Goals:** changing the banner's or the usage control's data source (they keep `sources.account`). Changing the
Package tab, the user menu or the `X-DIAL-BUDGET` header. Rendering caps or slice names.

## Decisions

### D1. Budgets come from `UserBudgetsProvider`, not a page-local request

`UsageTab` reads `budgets`, `costObject`, `hasLoaded`, `loadError` and `reload` from `useUserBudgetsContext()`.
- *Why:* one request and one state for the app. The Package tab and the page show the same spend. The provider
  already coalesces overlapping reloads.
- *Alternative:* a page-local `getUserBudgets` (duplicated request; two snapshots could disagree). Rejected.

### D2. Mappers take the new shape; their signatures change (BREAKING, documented)

- `mapBudgetsToDashboard(source, t, formatResetTime, resolveModelName)`, where `source` is
  `{ budgets: UserBudgetDto[]; costObject?: string } | undefined`. Returns `[]` when `costObject` is empty or
  `budgets` is not an array. It filters `budget.costObject === costObject` and keeps the order. A budget with
  `windows` gives one item, keyed by `budget`. A budget with `slices` gives one item per slice, in slice order,
  keyed by `` `${budget}\u0000${slice}` ``. Title: non-blank `displayName`, else `budget`. Coverage: `["*"]` →
  `allModels`; another non-empty list → `coveredModels` in `packages` order, each term through `resolveModelName`
  or as is; otherwise no line. Cards use the existing `mapStatsToCardData` and `isUsableStats`.
- `hasConfiguredCostLimits(usage, budgets?: UserBudgetDto[])` reads the usage cost stats plus every `day`/`month`
  window of `budgets` (from `windows` or from each slice's `windows`). It no longer reads `usage.budgets`.
- `SpendingLimitsEvidence` becomes `{ costObject?: string }`, and `resolveSpendingLimitsMode` checks only a
  non-empty `costObject`. `withholdAccountCostInEnforce`'s generic constraint follows. Its callers pass an account
  usage, which still satisfies `{ costObject?: string }`, so they compile unchanged.
- *Why not an overload or a deprecated wrapper:* a wrapper that keeps reading `usage.budgets` keeps exactly the
  dependency DIAL Core is removing. This follows the repository's precedent for a breaking lib change: a
  "BREAKING — …" section with an old/new table in the lib README (`libs/usage-dashboard/README.md`,
  "BREAKING — DTO-interpreting utilities removed"). No compatibility shim.
- *Isolation:* every input is a parameter. `chat-hooks` imports only the generated types it may already import
  (`UserBudgetDto`, `UserBudgetSliceDto`, `UserBudgetWindowStatsDto`, `UserBudgetsResponseDto`; see
  `user-budgets-api` "Budgets API contract artifacts"). The app owns the requests, the context and `t()`. This
  stays inside the recorded DIAL Core response-adapter exception: the mapping is driven by the response shape,
  its suite is kept and extended, and per-host variance arrives as callbacks.

### D3. Charged `costObject`: `/user/budgets` first, `/user/usage` as fallback

A new pure helper in `libs/chat-hooks/src/usage/spending-limits-mode.ts` returns the first non-blank of
`budgetsCostObject` and `usageCostObject`, otherwise `undefined`. Proposed name: `resolveChargedCostObject`.
`UsageTab` memoises it from the context's `costObject` and `usage?.costObject`, and passes the result both to
`resolveSpendingLimitsMode` and to `mapBudgetsToDashboard`.
- The BFF DTO gets `@ApiPropertyOptional() costObject?: string`, described as sent by DIAL Core from
  epam/ai-dial-core#2523 and omitted when spending limits are off. `npm run openapi` regenerates the document and
  the client. No controller or service change, and no new authorization: the route stays behind `SessionGuard`
  for the session user.
- `useUserBudgets` exposes `costObject` from the response (`data?.costObject`), and the context forwards it.
- *Why prefer budgets:* the list and the cost object then come from one snapshot. And if DIAL Core later removes
  the duplicated `costObject` from usage, the page keeps working. The fallback means the page works with today's
  Core.
- **Deviation from the issue author's brief:** the brief put "typing the new Core fields in the BFF DTO" out of
  scope. We type only `costObject`, because reading it untyped from `chat-hooks` would need a cast around the
  generated type. `policy` and `priority` stay untyped, as the brief asks.
- *Alternative:* usage only, without a DTO change. Rejected: it is no hedge against a later removal, and it drops
  item 3 of epam/ai-dial-chat#10343.

### D4. `useUserBudgets` reports load state additively

New fields on `UseUserBudgetsResult`: `hasLoaded: boolean` (a read has succeeded) and `loadError: Error | undefined`
(the latest read failed; cleared when a read starts and when one succeeds). The existing behaviour stays: the last
value is kept, and `isLoading` is true on every read. `UserBudgetsContextValue` adds `costObject`, `hasLoaded`
and `loadError`.
- *Why not reuse `isLoading`:* it is true on every reload, so the page would flash the skeleton on open and at
  every reset.
- *Why clear `loadError` on read start:* the page then notifies only for a read that started while it is open.
  This avoids replaying a startup failure the moment the page opens.

### D5. UsageTab wiring

- **Open:** `useEffect(() => { reload(); }, [reload])` on mount, the same pattern as `SettingsModal`.
- **Reset:** `requestRefresh` bumps the usage `refreshToken` and calls `reload()`. The reset boundaries already
  include the budget cards, which now come from the budgets list.
- **Loading:** `isBudgetsInitialLoading = !hasLoaded && loadError == null`. The section's `isLoading` is
  `isModelDataLoading || isBudgetsInitialLoading`. The model table keeps `isModelDataLoading` and does not wait
  on budgets. `layoutMode` keeps following the usage fetch: the mode needs only `costObject`, which usage
  supplies.
- **Failure:** `isBudgetsUnavailable = !hasLoaded && loadError != null`. When it is true and the mode is not
  `off`, the page renders no `SpendingBudgetsSection` (no `enforceEmpty`). An effect on `loadError` calls
  `showErrorNotification({ message: t(UsageI18nKeys.FullLoadError) })`, the existing usage-failure key. When
  `hasLoaded` is true, a failed reload keeps the listed budgets and shows the same notification.
- **Memoisation:** `chargedCostObject`, `effectiveMode` and `budgets` are `useMemo`. `reload` from the context is
  already stable (`useCallback`), and `formatResetTime` and `resolveModelName` stay `useCallback`-stable.
- **Live region:** the page `statusMessage` keeps its current rule. It is keyed on `isModelDataLoading`, so a budgets
  read neither delays nor repeats the "loaded" announcement.

### D6. Loading skeleton

The surface is `SpendingBudgetsSection` on the Usage page. Its sources are the initial usage fetch, the provider's
first budgets read and the deployments list. `SpendingBudgetsSection` owns one timing through its `isLoading`
prop. What stays real (heading and description in `enforce`; reserved but hidden heading in `shadow`) is
unchanged. The app passes the combined flag, and the lib never fetches. Reloads never draw it (D4). The task is
implemented with the `loading-skeleton` skill, and its tests use `tools/testing/skeleton.mjs`.

## Risks / Trade-offs

- [Coverage order] → Unchanged: DIAL Core's `PolicyObjectSet` serialises the former `object` sorted, and
  `packages` is the same sorted list. Only a single `@<package>` object, formerly a bare string with no coverage
  line, now shows `Models: @<package>` (`usage-spending-budgets` "Budget item model coverage").
- [A per-object budget with `slices: []` lists no item] → DIAL Core returns no slice for a per-object budget over
  every deployment that has no spend yet; the former usage `budgets[]` had no entry for it either, so the page
  hid it before this change too. Kept for parity and pinned by a mapper test. In `enforce` such a user can see
  `usage.budgets.enforceEmpty`; showing the budget without figures is new UI and a follow-up.
- [The provider's list could be older than the usage figures (one read at startup, the other on open)] → The page
  reloads the budgets on open and at every reset (D5). The provider also reloads after each generation.
- [The banner and the control still read `costObject` from their account response] → Fine while
  epam/ai-dial-core#2523 keeps it in limits and usage. See Open questions.
- [A breaking public API for other hosts] → A README BREAKING section with an old/new table and an example. The
  generated types make a stale call site fail to compile.
- [`loadError` visible to other consumers] → Additive and unread by them. The Package tab, menu and header logic
  stay as they are.

## Migration Plan

Ship in one change: DTO plus OpenAPI regeneration, `chat-hooks` helpers, context and page. It works with today's
Core (fallback `costObject`, `budgets[]` ignored) and with a Core that has epam/ai-dial-core#2523.
Rollback = revert. This is safe until DIAL Core actually removes `budgets[]` from usage. The optional DTO field
has no effect on old consumers.

## Open Questions

- If DIAL Core ever removes the top-level `costObject` from limits and usage (not planned in
  epam/ai-dial-core#2523), the banner and the usage control need the same `/user/budgets` fallback. That is a
  follow-up, and it changes no requirement of this change.
