Slicing strategy: **vertical**. Each slice adds one section's loading state in `libs/usage-dashboard`
and wires it from `UsageTab` in the same slice, so the page is shippable after every slice (a section
that is not yet wired still sits behind the existing `Spinner` until slice 4 removes it).

Architecture guard for every lib task: `libs/usage-dashboard` gains no `/api` path, no
generated-client, `server-api` or `chat-hooks` import, no app context, no i18n, no env, flag, route,
storage or telemetry access. The lib never decides that data is loading — it reads `isLoading` from
props. Only kit `Skeleton`, `SkeletonShimmer`, `SkeletonTone`, `SkeletonVariant`, `SKELETON_*`,
`useSkeletonTiming` and `GridLoadingAppearance` are used; no skeleton colour prop, no hand-rolled
timer, logical properties only. Relative imports are extensionless.

Spec rules for every test task: kit mocks spread the real `Skeleton*`, `SKELETON_*`,
`useSkeletonTiming` and `LiveRegion` from `vi.importActual`; timing goes through
`tools/testing/skeleton.mjs` (`expectDrawnSkeletonLifecycle`, `expectFastLoadWithoutSkeleton`,
`getSkeletonRevealClassName`); no literal timer values; role/name/text queries only.

## 1. Shared pieces

- [x] 1.1 Add `libs/usage-dashboard/src/constants/loading-labels.ts` with the English defaults
      `'Loading cost limits'`, `'Loading spending budgets'`, `'Loading model limits'`.
- [x] 1.2 Add the internal `UsageLimitCardSkeleton` composition in
      `libs/usage-dashboard/src/components/UsageLimitCardSkeleton/UsageLimitCardSkeleton.tsx`
      (design D3): `count` card boxes in the card grid, title/amount/caption/reset bars inside
      typography-class line wrappers, no shimmer of its own; takes the card `styles` so host
      typography and card background apply. Not exported from `src/index.ts`.
- [x] 1.3 Add i18n keys to `apps/chat/src/i18n/locales/en.json` — `usage.loadingCostLimits`
      ("Loading cost limits"), `usage.loadingModelLimits` ("Loading model limits"),
      `usage.budgets.loading` ("Loading spending budgets") — and `LoadingCostLimits`,
      `LoadingModelLimits`, `BudgetsLoading` to `UsageI18nKeys` in
      `apps/chat/src/constants/i18n-keys/usage.ts`. Check `en.json` for identical strings first.

## 2. Cost cards skeleton

- [x] 2.1 Add `isLoading?` to `UsageLimitCardGroupProps` and `loadingLabel?` to
      `UsageLimitCardGroupLabels` in `libs/usage-dashboard/src/models/usage-limit-card-props.ts`,
      with JSDoc naming the defaults.
- [x] 2.2 In `libs/usage-dashboard/src/components/UsageLimitCardGroup/UsageLimitCardGroup.tsx`, call
      `useSkeletonTiming(isLoading)`; on `showPlaceholder` render one `SkeletonShimmer`
      (`-m-3 p-3` shadow allowance, `placeholderClassName`, label only on `showSkeleton`) around
      three `UsageLimitCardSkeleton` boxes; render `null` for empty `cards` only once `showContent`;
      put `contentClassName` on the card grid `div`.
- [x] 2.3 Tests in `libs/usage-dashboard/src/components/UsageLimitCardGroup/tests/UsageLimitCardGroup.spec.tsx`:
      drawn lifecycle settling to cards; drawn lifecycle settling to an empty `cards` (nothing
      rendered after the minimum time); fast load draws nothing; default English label; reveal class
      on the card grid, once; host `loadingLabel` announced.
      Verification: `npm run test:file -- libs/usage-dashboard/src/components/UsageLimitCardGroup/tests/UsageLimitCardGroup.spec.tsx`
- [x] 2.4 In `apps/chat/src/pages/SettingsPage/UsageTab/UsageTab.tsx`, add
      `loadingLabel: t(UsageI18nKeys.LoadingCostLimits)` to the card `labels` and pass
      `isLoading={isUsageInitialLoading}` to every `UsageLimitCardGroup` it renders.

## 3. Spending budgets skeleton

- [x] 3.1 Add `isLoading?` to `SpendingBudgetsSectionProps` and `loadingLabel?` to
      `SpendingBudgetsSectionLabels` in `libs/usage-dashboard/src/models/spending-budgets-props.ts`.
- [x] 3.2 In `libs/usage-dashboard/src/components/SpendingBudgetsSection/SpendingBudgetsSection.tsx`
      (design D7): run `useSkeletonTiming` before any early return; keep heading, description and
      notice real while loading when `emptyStateLabel` is set, otherwise keep them mounted but
      invisible and `aria-hidden` until `showContent` and reveal them with `contentClassName`
      (review: shadow without a charged budget, and the heading pushing the budgets down); render
      the list slot as one `SkeletonShimmer` (a `SKELETON_BAR_WIDTHS[1]` budget title bar in the
      title typography wrapper, a shorter `SKELETON_BAR_WIDTHS[0]` `SkeletonTone.Base` coverage
      bar, three `UsageLimitCardSkeleton` boxes) on
      `showPlaceholder`; render the empty text or the groups inside one wrapper with
      `contentClassName` on `showContent`; return `null` for an empty list without
      `emptyStateLabel` only once `showContent`.
- [x] 3.3 Tests in `libs/usage-dashboard/src/components/SpendingBudgetsSection/tests/SpendingBudgetsSection.spec.tsx`:
      heading, description and notice visible while loading with an empty-state label and held
      but inaccessible without one, then revealed with the budgets; title and coverage bar widths
      and tones; drawn lifecycle settling to groups and
      to the empty-state text; empty list without `emptyStateLabel` renders nothing only after the
      minimum time; fast load; default label; the cards' `loadingLabel` is not announced.
      Verification: `npm run test:file -- libs/usage-dashboard/src/components/SpendingBudgetsSection/tests/SpendingBudgetsSection.spec.tsx`
- [x] 3.4 In `UsageTab.tsx` (design D5): derive `layoutMode = isUsageInitialLoading ?
      spendingLimitsMode : effectiveMode`, use it for the cost sections (one fragment with a fixed
      slot for the cards and one for the budgets, so a fallback to `off` does not remount the
      cards) and `budgetsLabels`, add
      `loadingLabel: t(UsageI18nKeys.BudgetsLoading)`, and pass
      `isLoading={isUsageInitialLoading || isDeploymentsLoading}` to `SpendingBudgetsSection`.
      Keep `effectiveMode` for `modelTableUsage`, `budgets` and `resetBoundariesMs`.

## 4. Model limits table skeleton and Spinner removal

- [x] 4.1 Add `isLoading?` to `ModelLimitsSectionProps` and `loadingLabel?` to `ModelLimitsLabels` in
      `libs/usage-dashboard/src/models/model-limits-props.ts`.
- [x] 4.2 In `libs/usage-dashboard/src/components/ModelLimitsSection/ModelLimitsSection.tsx` (design
      D4): pass `loading`, `loadingAppearance={GridLoadingAppearance.Skeleton}` and `loadingLabel` to
      `Grid`; omit the heading count and the count in `ariaLabel` while `isLoading`; apply
      `styles.emptyGrid` only when `!isLoading && rows.length === 0`.
- [x] 4.3 Tests in `libs/usage-dashboard/src/components/ModelLimitsSection/tests/ModelLimitsSection.spec.tsx`:
      heading shown without a count while loading; grid name without a count while loading; drawn
      lifecycle through the grid's skeleton settling to rows and to the empty state (no empty state
      while the skeleton is shown); fast load; default label.
      Verification: `npm run test:file -- libs/usage-dashboard/src/components/ModelLimitsSection/tests/ModelLimitsSection.spec.tsx`
- [x] 4.4 In `UsageTab.tsx`: remove the `Spinner` branch and its import; always render the cost
      sections and `ModelLimitsSection`; add `loadingLabel: t(UsageI18nKeys.LoadingModelLimits)` and
      pass `isLoading={isUsageInitialLoading || isDeploymentsLoading}`; leave the page `LiveRegion`
      empty while loading (design D6).
- [x] 4.5 Remove the now-unused `UsageI18nKeys.Loading` and `usage.loading` from
      `apps/chat/src/constants/i18n-keys/usage.ts` and `apps/chat/src/i18n/locales/en.json`.
- [x] 4.6 Update `apps/chat/src/pages/SettingsPage/UsageTab/tests/UsageTab.spec.tsx`: replace the
      spinner/loading-text tests with: no `Spinner` while loading; cards, budgets and table receive
      `isLoading` per design D2 (usage loading vs deployments loading); enforce/shadow layout while
      loading follows the configured mode (shadow draws no budgets heading or notice, and none when it
      loads into no charged budget), off mode draws no budgets section; a drawn card skeleton holds
      its minimum time when a shadow page falls back to off; page status region
      empty while loading, then `Loaded`; a refresh passes no `isLoading` (update the
      "does not re-show the full-tab spinner" test).
      Verification: `npm run test:file -- apps/chat/src/pages/SettingsPage/UsageTab/tests/UsageTab.spec.tsx`
- [ ] 4.7 Slice check: `npm run verify:changed`.

## 5. Docs and close

- [x] 5.1 Update `libs/usage-dashboard/README.md`: `isLoading` on the three sections (first load
      only, `false` while refreshing loaded data), the `loadingLabel` fields and their English
      defaults, and a loading example per section that passes `isUsageLoading && usage == null`.
- [x] 5.2 RTL: confirm the skeletons use only logical classes and the same grid as the real content
      (no directional icon is involved); covered by the existing RTL scenarios of the lib specs.
- [x] 5.3 Run `npm run validate:docs` and `npm run validate:specs`.
- [ ] 5.4 Close the change with one `npm run verify:full`.
