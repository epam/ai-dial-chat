## MODIFIED Requirements

### Requirement: ScheduledTasks lib component renders header, toolbar, and data-driven content states

`libs/scheduled-tasks` SHALL export a presentational `ScheduledTasks` root component accepting `labels`, `onCreateClick`, `searchQuery`/`onSearchQueryChange`, `sortKey`/`onSortChange`, `items: ScheduledTaskItem[]`, `isLoading` (default `false`), `hasMore: boolean` (default `false`), `isLoadingMore?: boolean` (default `false`), `skeletonCount?: number` (default `6`), `onLoadMore?: () => void`, optional `error`/`onRetry`, and an optional `banner?: ReactNode` slot. The header's create button SHALL render only when `onCreateClick` is provided — an omitted callback renders no create button and no header action-group markup, so a host can withdraw the create affordance entirely (the limited-access gating) without the lib knowing why. It SHALL render, in order: a header (title, subtitle, and a right-side action group that renders the primary "create" button as its single header action only while `onCreateClick` is provided), a toolbar (search input, sort control with options), and a content region whose rendering depends on state:

- `isLoading` is `true` (initial load) → the content region renders `skeletonCount` `ScheduledTaskCardSkeleton` placeholder cards inside one `ScheduledTaskCardGrid` under one kit `SkeletonShimmer`, and no other content-region markup (no spinner). Timing comes from the kit's `useSkeletonTiming`: a load that ends within the kit's delay draws nothing (the cards hold the space invisibly), a drawn skeleton stays for the kit's minimum display time, and the error, empty, no-results and card-grid states below wait until it is gone. When the content is ready the skeleton crossfades into it (`useSkeletonTiming` with `crossfade`): the skeleton and the content are sibling conditionals in one `relative` content slot with no padding of its own, and the reveal class sits on the content wrapper, never on the slot. The page's always-mounted status region announces `labels.loadingAriaLabel` (default "Loading scheduled tasks"; the app passes the `scheduledTasks.list.loadingLabel` translation key) only once the skeleton is drawn, and the result once the content is shown.
- `error` is set → the content region renders an error message with a retry action that invokes `onRetry`.
- `isLoading` is `false`, `error` is unset, and `items` is empty because the source list itself is empty (no `searchQuery` in effect) → the content region renders the shared `PanelEmptyState` component (from `@epam/ai-dial-chat-shared`) with `labels.emptyStateLabel`.
- `isLoading` is `false`, `error` is unset, `items` is empty, and a non-empty `searchQuery` is in effect → the content region renders a distinct "no results" state (not `PanelEmptyState`, not the card grid) using `labels.noResultsLabel`. Because search is server-driven, this state reflects the server returning zero matches, not a client-side filter reducing a non-empty array to zero.
- `isLoading` is `false`, `error` is unset, and `items` is non-empty → the content region renders a single flat `ScheduledTaskCardGrid` of `ScheduledTaskCard`s, **in the order they were received** (no client-side reordering by `sortKey` — sort order is now applied server-side, see the "Server-driven search and sort over the full remote dataset" requirement). There is no grouping/sectioning of any kind — no section heading, no count badge — regardless of task ownership. When `isLoadingMore` is `true`, exactly `skeletonCount` `ScheduledTaskCardSkeleton` elements render as **trailing children inside that same `ScheduledTaskCardGrid`** (via its `trailingSkeletonCount` prop) — not in a separate grid container — so they continue filling the current CSS grid row (via `grid-auto-flow`) instead of unconditionally starting a new row and leaving a gap in a partially-filled last row. These trailing cards are drawn static: one `SkeletonShimmer` box cannot cover only the trailing cells of the grid without also sweeping over the loaded cards, and filling the current row is kept. The page's status region announces `labels.loadingMoreLabel` meanwhile.
- A scroll sentinel is rendered at the end of the content region's scrollable area; when it becomes visible and `hasMore && !isLoadingMore && !isLoading`, `onLoadMore` is invoked (if provided). The sentinel mounts with the card grid, which a drawn first-load skeleton holds back for its minimum display time after `isLoading` has turned `false`, so the visibility check SHALL also run when the sentinel mounts, not only when a loading flag changes.

`ScheduledTaskCardSkeleton` (`libs/scheduled-tasks/src/components/ScheduledTaskCardSkeleton/ScheduledTaskCardSkeleton.tsx`) SHALL mirror a card: a title bar whose width cycles through `SKELETON_BAR_WIDTHS` by its `index`, a two-line description (a full bar, then the kit's middle width) and a `SKELETON_SHORT_BAR_WIDTH` status bar in the card's 28px status row, built from `Skeleton` with `SkeletonTone`, `SKELETON_BAR_HEIGHT` and `SKELETON_BAR_CLASS_NAME` and static on its own. It SHALL expose no colour prop: the former `skeletonColor` fields (`ScheduledTaskCardSkeletonColors`, `ScheduledTaskCardSkeletonStyles`, `ScheduledTaskCardGrid`'s `skeletonStyles`, `ScheduledTasksColors.skeletonColor`) are removed.

The create button SHALL collapse to an icon-only 40px circle below 1280px (the `desktop:` breakpoint mirroring `MOBILE_MAX_WIDTH_PX`), via the module's `.createButton`/`.createButtonLabel` class pair (label-span hide + circle pill).

The component MUST NOT import from `apps/chat`, `server-api`, any generated API client, routing, feature-flag context, auth, env, or analytics — all such knowledge is passed in via props. Fetching, pagination-state management, sort-state management, and DTO mapping happen in the app; the lib performs no sorting of `items` itself — `sortKey`/`onSortChange` are used only to drive the toolbar control's UI state (selected option, `aria-selected`), not to reorder rendered cards.

#### Scenario: Header and toolbar render from props

- **WHEN** `ScheduledTasks` renders with `labels.title = 'Scheduled tasks'` and `labels.createButtonLabel = 'New task'`
- **THEN** the page shows a heading with that title and a button with that accessible name

#### Scenario: Omitted create callback renders no create button

- **WHEN** `ScheduledTasks` renders without an `onCreateClick` prop
- **THEN** no create button renders in the header, and the header's action group renders no create-action markup; with a provided callback the button renders as before

#### Scenario: Loading state shows placeholder cards

- **WHEN** `ScheduledTasks` renders with `isLoading={true}`
- **THEN** the content region renders `skeletonCount` placeholder cards under one shimmer and no spinner, empty-state, no-results, or loaded-card markup, while the header, search, sort and banner stay rendered

#### Scenario: Placeholder cards crossfade into the loaded cards

- **WHEN** the first page arrives after the placeholder cards were drawn and their minimum display time ends
- **THEN** the loaded cards are rendered while the placeholder cards fade out over them for `SKELETON_REVEAL_DURATION_MS`, and the placeholders are then removed

#### Scenario: Error state shows retry

- **WHEN** `ScheduledTasks` renders with `error` set and the user activates the retry action
- **THEN** the content region renders an error message and `onRetry` is called exactly once per activation

#### Scenario: Empty source list with no active search shows PanelEmptyState

- **WHEN** `ScheduledTasks` renders with `isLoading={false}`, no `error`, `items = []`, and no `searchQuery`
- **THEN** the content region renders `PanelEmptyState` with `labels.emptyStateLabel`, and no card/grid/section markup is present

#### Scenario: Empty items with an active search shows no-results state, not empty state

- **WHEN** `ScheduledTasks` renders with `items = []` and a non-empty `searchQuery`
- **THEN** the content region renders the no-results state with `labels.noResultsLabel`, distinct from `PanelEmptyState`

#### Scenario: Non-empty items render a flat card grid in received order

- **WHEN** `ScheduledTasks` renders with `items` containing entries for tasks owned by the current user and entries for tasks created by other users, already ordered by the caller
- **THEN** the content region renders a single `ScheduledTaskCardGrid` with items in the same order they appear in `items` (no reordering by `sortKey` inside the lib), with no section heading or count badge of any kind

#### Scenario: Loading-more state appends trailing skeletons inside the same grid

- **WHEN** `ScheduledTasks` renders with non-empty `items`, `hasMore={true}`, and `isLoadingMore={true}`
- **THEN** exactly `skeletonCount` (default 6) `ScheduledTaskCardSkeleton` elements render as additional children of the same `ScheduledTaskCardGrid` — not inside a separate grid container — each marked `aria-hidden="true"`, so they continue filling the grid's current row instead of starting a new one

#### Scenario: Reaching the scroll sentinel triggers onLoadMore

- **WHEN** the scroll sentinel at the end of the content region becomes visible, `hasMore={true}`, `isLoadingMore={false}`, and `isLoading={false}`
- **THEN** `onLoadMore` is called

#### Scenario: A first page that outlasts the skeleton delay still loads the next page

- **WHEN** the first page arrives after the placeholder cards were drawn, `hasMore={true}`, and the sentinel is visible once the cards replace the skeleton
- **THEN** `onLoadMore` is called once, as soon as the sentinel mounts

#### Scenario: Scroll sentinel does not trigger onLoadMore while a load is already in flight or no more pages exist

- **WHEN** the scroll sentinel becomes visible but `isLoadingMore={true}` or `hasMore={false}`
- **THEN** `onLoadMore` is not called

#### Scenario: Create button invokes the injected callback

- **WHEN** the user activates the create button
- **THEN** `onCreateClick` is called exactly once, with no navigation or network call performed by the lib itself

#### Scenario: The header renders at most one action button

- **WHEN** `ScheduledTasks` renders with an `onCreateClick` prop
- **THEN** the header's action group contains exactly one action button (the create action); no disconnect/logout action or its markup renders, and no disconnect props exist on the component's public API

#### Scenario: The header button collapses on narrow viewports

- **WHEN** the viewport is narrower than 1280px and the create button renders
- **THEN** the create button renders as an icon-only 40px circle via the collapse class, and the header row does not overflow

#### Scenario: Lib has no host or integration imports

- **WHEN** the `libs/scheduled-tasks` source is statically analyzed
- **THEN** it contains no imports of `apps/chat/*`, `@epam/chat-api-client`, routing, feature-flag, auth, env, or analytics modules

### Requirement: ScheduledTasks lib component renders an optional banner slot

`libs/scheduled-tasks`'s `ScheduledTasks` component SHALL accept an optional `banner?: ReactNode` prop. When provided, the component SHALL render it between the search/sort toolbar row and the content region (the status message and card grid/placeholder/error/empty states) in the resulting layout, inside a wrapper that carries the same width cap and centering as the card grid (`mx-auto w-full min-w-0` with `maxWidth` from `gridLayout?.maxWidth` — default `SCHEDULED_TASKS_GRID_DEFAULT_MAX_WIDTH`, `'1180px'`, exported by the lib so the banner wrapper and the card grid share one fallback), so the banner never renders wider than the cards below it. When omitted, nothing renders in that position — including no empty wrapper (an empty flex child would add a gap row between the toolbar and the content region). The component SHALL treat `banner` as opaque content — it MUST NOT interpret, style beyond layout placement, or attach any auth/BFF/routing/feature-flag behavior to it, and MUST NOT import any type describing what the banner represents.

#### Scenario: Banner renders between toolbar and content

- **WHEN** `ScheduledTasks` renders with `banner={<div>Example</div>}` and a non-empty `items` array
- **THEN** the rendered "Example" content appears after the search/sort toolbar and before the task card grid in document order

#### Scenario: Banner matches the card grid width

- **WHEN** `ScheduledTasks` renders with a `banner` prop and a populated card grid
- **THEN** the banner's wrapper and the card grid carry the same `maxWidth` (the `gridLayout?.maxWidth` value, default `1180px`), so the banner never renders wider than the cards below it

#### Scenario: No banner prop renders nothing extra

- **WHEN** `ScheduledTasks` renders without a `banner` prop
- **THEN** no additional element appears between the toolbar and the content region, and the rendered output is unchanged from before this requirement was added

#### Scenario: Banner renders across every content-region state

- **WHEN** `ScheduledTasks` renders with a `banner` prop while `isLoading` is `true`, while `error` is set, and while `items` is empty
- **THEN** the banner renders in each of these states — its visibility does not depend on the content region's loading/error/empty/populated state

### Requirement: Load-more state shows exactly six skeleton cards

While a subsequent page is being fetched (`isLoadingMore === true`), the list SHALL render exactly `skeletonCount` (default 6) `ScheduledTaskCardSkeleton` elements as trailing children inside the same flat `ScheduledTaskCardGrid` (continuing that grid's row/column flow rather than starting a new row in a separate container), distinct from the initial-load placeholder cards (which remain reserved for `isLoading === true`). The trailing cards SHALL have their own kit `useSkeletonTiming(isLoadingMore)`: they are mounted from the start of the load with its `placeholderClassName` (passed through `ScheduledTaskCardGrid`'s `trailingSkeletonClassName`), so a page that arrives within the kit's delay draws nothing, and drawn cards stay for the kit's minimum display time. The page's status region SHALL announce `labels.loadingMoreLabel` only while the trailing cards are drawn. Each skeleton card is the `ScheduledTaskCardSkeleton` described above (kit tones, no colour prop), sized to match `ScheduledTaskCard`'s footprint, and marked `aria-hidden="true"` so screen readers do not announce placeholder content as real cards.

#### Scenario: Six skeletons render during load-more, continuing the grid's current row

- **WHEN** `isLoadingMore` becomes `true` after the user triggers a load-more via scroll
- **THEN** exactly 6 `ScheduledTaskCardSkeleton` elements render as additional children of the same grid the existing cards are in (not a new grid container), each with `aria-hidden="true"` — if the last real card left a partially-filled row, the first skeleton(s) fill that row's remaining cells before any wrap to a new row

#### Scenario: A fast next page draws and announces nothing

- **WHEN** the load-more request resolves within the kit's `SKELETON_DELAY_MS`
- **THEN** the trailing cards are never drawn and `labels.loadingMoreLabel` is never announced

#### Scenario: Drawn skeletons stay for their minimum time, then disappear

- **WHEN** the load-more request resolves after the trailing cards were drawn
- **THEN** the cards stay until the kit's `SKELETON_MIN_DURATION_MS` has passed since they were drawn, and are then removed, the newly appended real cards taking their place

#### Scenario: Initial load never shows load-more skeletons

- **WHEN** the list is in its initial load (`isLoading === true`, no items yet loaded)
- **THEN** the content region shows only the initial-load placeholder cards, not trailing load-more cards
