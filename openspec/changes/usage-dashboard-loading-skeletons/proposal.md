## Why

The Usage page (`apps/chat/src/pages/SettingsPage/UsageTab/UsageTab.tsx`) swaps its whole content
area for a centred kit `Spinner` while the first `GET /api/v1/user/usage` request or the deployment
list is loading. The cost cards, the spending budgets and the model limits table then pop in at
full height, so the page jumps, and the spinner appears even when the response arrives in 100 ms.
That breaks the `loading-skeletons` rules (issue #9927): a skeleton replaces only the data from the
server, has the size of the real content, waits `SKELETON_DELAY_MS` before it is drawn, stays
`SKELETON_MIN_DURATION_MS` once drawn, and announces what is loading.

## What Changes

- **`libs/usage-dashboard` takes a loading flag on each section.** `UsageLimitCardGroup`,
  `SpendingBudgetsSection` and `ModelLimitsSection` get an optional `isLoading` prop (default
  `false`) and an optional `loadingLabel` in their `*Labels`, with English defaults that name what
  loads ("Loading cost limits", "Loading spending budgets", "Loading model limits").
- **Cost cards** draw a skeleton of three card boxes (title, amount, caption and reset bars) in the
  same responsive grid slot as the real cards, timed with `useSkeletonTiming`.
- **Spending budgets** draw one placeholder budget (a title bar above a shorter, lighter coverage
  bar, three card boxes) in place of the list. With an empty-state label (`enforce`) the heading
  and description stay real; without one (`shadow`), where the section is removed when no budget
  is charged, the heading, description and notice keep their space but are neither drawn nor
  announced until the budgets load, so no heading or notice appears and then vanishes, and they
  fade in with the budgets without pushing anything down. The empty state waits for the skeleton
  to finish.
- **Model limits table** uses the kit `Grid`'s built-in skeleton
  (`loadingAppearance={GridLoadingAppearance.Skeleton}`, `loading`, `loadingLabel`). The heading
  stays real; the row count is hidden while loading, because it is data.
- **`apps/chat` drops the full-tab `Spinner`.** `UsageTab` always renders the sections and passes
  each one the loading flag of the data it shows: the cards wait for the initial usage fetch; the
  budgets and the table also wait for the deployment list, whose names they display. The flags
  cover the first load only, so a refresh never hides loaded figures. While usage loads, the layout
  follows the operator-configured spending limits mode, so enforce/shadow pages draw the budgets
  skeleton instead of jumping when the response arrives; each section keeps its own slot in every
  mode, so a fallback to `off` does not remount the cost cards.
- **Announcements move to the skeletons.** Each drawn skeleton announces its own label through the
  kit's always-mounted status region; the page's existing `LiveRegion` no longer carries
  `usage.loading` and keeps announcing only the loaded / empty result.
- **i18n:** three new keys (`usage.loadingCostLimits`, `usage.budgets.loading`,
  `usage.loadingModelLimits`); `usage.loading` and `UsageI18nKeys.Loading` become unused and are
  removed.
- A boundary-triggered refresh still keeps the figures on screen and draws no skeleton.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `usage-dashboard-lib`: adds the loading-skeleton contract of the three sections; the lib now
  renders a status region while a skeleton is drawn (through the kit), and the model limits heading
  count and grid name omit the count while loading.
- `usage-data-hook`: the Usage page replaces the `Spinner` with per-section skeletons and the status
  region stops carrying the loading text.
- `usage-model-limits`: the section is rendered with its skeleton while loading instead of omitted.
- `usage-spending-budgets`: the budgets section shows its skeleton while usage loads, and the
  skeleton's status region is the one exception to "no second live region".
- `usage-period-reset-times`: the silent refresh rule now says no skeleton instead of no spinner.

The `loading-skeletons` coverage list (`openspec/specs/loading-skeletons/spec.md`) was updated in
place to name the Usage page, so this change carries no delta for that capability.

## Impact

- **Lib API (`@epam/ai-dial-usage-dashboard`)** — additive, optional props and label fields only;
  existing hosts render exactly as before. README updated. No new dependency: `Skeleton*`,
  `useSkeletonTiming` and `GridLoadingAppearance` already ship in the installed kit (`^0.17.3`).
- **Library isolation** — the lib still never decides that data is loading: `UsageTab` derives each
  boolean from `useUsageData` and `useDeployments` and passes it in with `t()` labels. No fetching,
  i18n or app knowledge enters the lib.
- **App** — `UsageTab.tsx` and its spec; `apps/chat/src/constants/i18n-keys/usage.ts`;
  `apps/chat/src/i18n/locales/en.json`.
- **No backend, endpoint, cache, feature-flag or telemetry change.**
- **RTL** — skeletons use logical properties and the same grid as the real content; no directional
  icon.

## Non-goals

- No change to `useUsageData`, `useDeployments` or the mapping adapters in `libs/chat-hooks`.
- No skeleton for a boundary-triggered refresh (figures stay on screen, as today).
- No skeleton for the conversation-input usage popover or the catalog Limits tab — separate surfaces.
- No exported skeleton component; the compositions stay internal to the lib.

## Alternatives considered

1. **Keep one page-level skeleton in the app** (replace the `Spinner` with a hand-built page
   skeleton in `UsageTab`). Rejected: the app would copy each section's layout, the skeleton would
   drift from the components it imitates, and the lib's empty states could still flash when a host
   other than `apps/chat` renders them.
2. **One lib-level loading flag and one announcement for the whole page.** Rejected: the cost cards
   depend only on usage while the table and budgets also need the deployment list; a single flag
   holds the cards back for a load they do not need.
3. **Per-section `isLoading` in the lib, kit `Grid` skeleton for the table (chosen).** Each section
   owns its own slot, so the skeleton matches it exactly, the table uses the kit's built-in loading
   state, and each region waits only for its own data. Cost: up to three short polite
   announcements on a cold load instead of one.

Closest existing models: `libs/settings-panel/src/components/ExtensionsSection/ExtensionsSection.tsx`
(lib `isLoading` + `loadingLabel` with an internal `ExtensionsSkeletonRows`) and
`apps/chat/src/pages/SettingsPage/ExtensionsTab/ExtensionsTab.tsx` (app passing the flag and `t()`
label instead of a `Spinner`).

## Rollback

Not breaking. Reverting the commit restores the `Spinner`; hosts that never pass `isLoading` see no
difference before or after.

## Acceptance criteria

- On a cold load slower than `SKELETON_DELAY_MS`, the page header stays real, each section draws its
  skeleton in its own slot, the content fades in after at least `SKELETON_MIN_DURATION_MS`, and no
  `Spinner` is rendered.
- A load faster than `SKELETON_DELAY_MS` draws and announces nothing.
- No empty state (cards hidden, budgets empty text, grid empty state) appears while a skeleton is
  shown.
- Each drawn skeleton announces its translated label once through a status region mounted before
  the text; the page `LiveRegion` announces only the loaded / empty / error result.
- A boundary-triggered refresh draws no skeleton.
- Lib and app specs cover the scenarios with the shared helpers in `tools/testing/skeleton.mjs`;
  `npm run verify:full` and `npm run validate:docs` pass.
