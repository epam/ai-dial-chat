## Context

`UsageTab` (`apps/chat/src/pages/SettingsPage/UsageTab/UsageTab.tsx`) computes one flag,
`isLoading = (isUsageLoading && usage == null) || isDeploymentsLoading`, and while it is true
replaces the whole scrolling content area with an `aria-hidden` kit `Spinner` and sets its
always-mounted `LiveRegion` to `usage.loading`. The three presentational sections in
`libs/usage-dashboard` know nothing about loading: `UsageLimitCardGroup` returns `null` for an empty
`cards`, `SpendingBudgetsSection` returns `null` (or its empty text) for an empty `budgets`, and
`ModelLimitsSection` hands an empty `rows` to the kit `Grid`, which shows its empty state.

Two independent sources feed the page:

| Source | Owner | Feeds |
| --- | --- | --- |
| Initial `GET /api/v1/user/usage` | `useUsageData` (`libs/chat-hooks`) | cards, budgets, table rows, period headers, effective spending mode |
| Deployment list | `useDeployments()` (`apps/chat/src/context/DeploymentsContext`) | model names/icons in table rows, budget coverage line |

`useUsageData` initialises `isLoading` to `enabled`, so the first render is already "loading" and
nothing flashes before the effect runs. Installed kit: `@epam/ai-dial-ui-kit` `^0.17.3`, which ships
`Skeleton`, `SkeletonShimmer`, `SkeletonTone`, `SkeletonVariant`, the `SKELETON_*` constants,
`useSkeletonTiming` and `GridLoadingAppearance.Skeleton` (on the `./grid` subpath used by
`ModelLimitsSection`). `SkeletonListRows` (0.18.0) is not available and does not fit cards anyway.

## Goals / Non-Goals

**Goals:**

- Each section shows a skeleton in its own slot, sized like its content, timed by the kit.
- Each section waits only for the data it displays.
- No empty state behind a skeleton; no `Spinner`; announcement only once drawn.
- Lib API change is additive and optional.

**Non-Goals:**

- Changing `useUsageData`, `useDeployments` or the adapters.
- A skeleton on boundary-triggered refresh.
- Exporting a skeleton component from the lib.

## Decisions

### D1. The loading flag lives on each lib section, set by the app

`UsageLimitCardGroup`, `SpendingBudgetsSection` and `ModelLimitsSection` each take
`isLoading?: boolean` (default `false`) and a `loadingLabel?` in their `*Labels`, following
`libs/settings-panel/src/components/ExtensionsSection/ExtensionsSection.tsx`. The lib keeps no
knowledge of where data comes from: `UsageTab` derives the flags from `useUsageData` and
`useDeployments` and fills the labels with `t()`. English defaults live in a new
`libs/usage-dashboard/src/constants/loading-labels.ts`.

`UsageLimitCard` (standalone) gets no loading prop: it renders one known card; the group owns the
unknown count. `loadingLabel` is added to `UsageLimitCardGroupLabels`, which `SpendingBudgetsSection`
also receives as `cardLabels`; the budgets section ignores it and announces its own
`labels.loadingLabel` instead, so one region announces once.

*Alternative:* a page-level skeleton in the app (rejected — copies each section's layout into the
app and leaves the lib's empty states unguarded for other hosts).

### D2. One timing per source, one shimmer per region

| Region | Flag passed by `UsageTab` | Timing owner | Label (app key) |
| --- | --- | --- | --- |
| Cost cards | `isUsageInitialLoading` | `useSkeletonTiming` in `UsageLimitCardGroup` | `usage.loadingCostLimits` |
| Spending budgets | `isUsageInitialLoading \|\| isDeploymentsLoading` | `useSkeletonTiming` in `SpendingBudgetsSection` | `usage.budgets.loading` |
| Model limits table | `isUsageInitialLoading \|\| isDeploymentsLoading` | kit `Grid` (internal `useSkeletonTiming`) | `usage.loadingModelLimits` |

`isUsageInitialLoading = isUsageLoading && usage == null` — the existing expression, so a refresh
never shows a skeleton. The budgets and table share a flag but each owns its region, as the spec's
"two parts of one screen that load separately each get their own shimmer" requires; with identical
inputs and kit defaults their timers stay in step.

*Alternative:* one flag for all three (rejected — cards would wait for deployments they do not use).

### D3. Cost card skeleton: an internal composition shared by cards and budgets

New internal `libs/usage-dashboard/src/components/UsageLimitCardSkeleton/UsageLimitCardSkeleton.tsx`
renders `count` card boxes **without** a shimmer, in the same grid classes as `UsageLimitCardGroup`
(`grid grid-cols-1 gap-4 desktop:grid-cols-[repeat(var(--uld-card-count),minmax(0,1fr))]`). Each box
reuses the real card shell (`rounded-xl px-6 py-5 shadow-md`, `styles.card` background) and stacks:

- a title bar (`SkeletonTone.Sunken`, `SKELETON_BAR_WIDTHS[i % len]`),
- an amount bar (`Sunken`),
- a caption bar (`SkeletonTone.Base`),
- a reset bar (`Base`, `SKELETON_SHORT_BAR_WIDTH`),

each a `SKELETON_BAR_HEIGHT` `Skeleton` with `SKELETON_BAR_CLASS_NAME`, placed in a wrapper carrying
the real line's typography class (the same `titleClassName`, `amountClassName`,
`secondaryAmountClassName`, `resetLabelClassName` defaults/overrides) with `flex min-h-[1lh]
items-center`, so each line is as tall as the real text line (the guide's "floor with relative
units"). The real card's 4 px progress bar has no placeholder (it is not text and only exists for
finite cards); the remaining few-pixel difference is accepted.

`UsageLimitCardGroup` wraps three boxes in one `SkeletonShimmer`; `SpendingBudgetsSection` wraps a
budget title bar, a coverage bar and three boxes in one `SkeletonShimmer`. Three boxes because the
page shows at most the three calendar periods; one placeholder budget because the count is unknown
and one group is the common case.

`SkeletonShimmer` is `overflow-clip`, which would cut the cards' `shadow-md` at its edges. The
shimmer container takes a negative margin with equal padding (`-m-3 p-3`) so its box extends past
the cards by the shadow's reach while the layout size is unchanged. This is layout only — no
skeleton colour, radius or motion is overridden.

*Alternative:* one shimmer per card (rejected — the spec allows one shimmer per region).

### D4. Model limits table: the kit `Grid`'s built-in skeleton

`ModelLimitsSection` passes `loading={isLoading}`,
`loadingAppearance={GridLoadingAppearance.Skeleton}` and `loadingLabel` to `Grid`. The kit draws
skeleton rows at `additionalGridOptions.rowHeight` (84 px), suppresses the empty state while loading,
handles the empty auto-height body and announces the label once drawn — the guide's first choice.
The section-level `styles.emptyGrid` height floor is applied only when `!isLoading && rows.length
=== 0`, so it never fights the kit's loading height. The heading count and the count in the grid's
`ariaLabel` are omitted while `isLoading`. After loading ends the kit may hold its skeleton for the
rest of `SKELETON_MIN_DURATION_MS` while the count is already visible; accepted, since the count is
correct data and not an empty state.

### D5. Layout follows the configured mode while usage loads

`resolveSpendingLimitsMode` returns `Off` for an undefined `usage`, so with the current code an
`enforce` page would draw the cards skeleton and then swap it for budgets. `UsageTab` therefore uses
`layoutMode = isUsageInitialLoading ? spendingLimitsMode : effectiveMode` for the cost sections
and `budgetsLabels`. The cost sections are one fragment with a fixed slot for the cards (every mode
but `enforce`) and one for the budgets (every mode but `off`), so a mode change never changes the
element type at a slot: when a configured `shadow` page falls back to `off` the cards keep their
`useSkeletonTiming` state, and a drawn cards skeleton still holds for `SKELETON_MIN_DURATION_MS`.
Two jumps remain, both recorded in the `usage-spending-budgets` delta, and both move content up:

- A deployment configured for shadow/enforce whose Core reports no budgets (effective mode falls
  back to `off`): the budgets section is removed and, in `enforce`, the cards are rendered in its
  place. That is a misconfiguration path.
- `shadow` without a budget matching `costObject`, a normal state: the section is removed once
  loaded. The page must never show or announce budgets the user does not have, so while loading
  the section keeps the space of its heading, description and notice without drawing or exposing
  them (`invisible` and `aria-hidden`), and reveals them with `contentClassName` together with the
  budgets; when budgets load nothing below the heading moves. When none load, the jump is the model
  table moving up by the held space and the skeleton's height. `enforce` always renders the
  section, so it keeps its real heading and description while loading.

### D6. Announcements

Each drawn skeleton announces its label through the kit status region (`SkeletonShimmer`'s
`label`, `Grid`'s `loadingLabel`), mounted with the skeleton on `showPlaceholder` and given text
only on `showSkeleton`. The page `LiveRegion` stays always mounted but is empty while
`isUsageInitialLoading || isDeploymentsLoading`, then carries `usage.loaded` (+ empty-state text) as
today, or stays empty after an error. A cold load in `off` mode therefore announces "Loading cost
limits" and "Loading model limits" (polite, queued), then "Loaded". `usage.loading` and
`UsageI18nKeys.Loading` lose their last use and are removed.

### D7. State order inside each section

loading → (error is host-level: notification + empty data) → empty → content, with the empty /
content branches rendered only once `showContent` is true:

- `UsageLimitCardGroup`: `showPlaceholder` → skeleton; `showContent && cards.length === 0` → `null`;
  otherwise the grid with `contentClassName`. Skeleton and grid are siblings in one unpadded
  `relative` slot; `crossfade: cards.length > 0`, because with no cards there is nothing to fade over.
- `SpendingBudgetsSection`: hooks run before the early return; `showContent && budgets.length === 0
  && emptyStateLabel == null` → `null`; the section shell renders otherwise. The heading,
  description and notice are real throughout when `emptyStateLabel != null` (the section is certain
  to exist); otherwise they are mounted but hidden until `showContent` and then fade in with
  `contentClassName` (D5). The list slot shows the
  skeleton on `showPlaceholder`, then the empty text or groups inside one wrapper with
  `contentClassName`, both in one unpadded `relative` slot; `crossfade` is on whenever the
  section stays rendered (`budgets.length > 0 || emptyStateLabel != null`).

## Risks / Trade-offs

- [Up to three polite announcements on a cold load] → each names a different region; they are
  queued, not interrupting. A single announcement would need the lib to know about its siblings.
- [Skeleton card height differs from the real card by the progress bar] → typography-height line
  floors keep the difference to a few pixels; verified visually at both breakpoints during apply.
- [`min-h-[1lh]` relies on CSS `lh` units] → supported by all evergreen browsers the app targets;
  without it the line falls back to the 20 px bar height, which only loosens the match.
- [Grid skeleton timing is internal to the kit] → the count may appear before the grid's skeleton
  ends; accepted (D4).
- [jsdom cannot check geometry] → lib specs assert structure and timing through
  `tools/testing/skeleton.mjs`; the visual check is part of the `loading-skeleton` skill's finish
  step, not a task.

## Migration Plan

Additive. Ship lib and app in one PR; hosts that do not pass `isLoading` are unchanged. Rollback is a
revert.

## Open Questions

None blocking. The three-card / one-budget placeholder counts are design choices recorded in D3.
