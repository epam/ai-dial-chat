# scheduled-tasks-page-ui Specification

## Purpose

Defines the Scheduled Tasks list page: feature-flag gating, the presentational `ScheduledTasks` lib component's header/toolbar/content-state rendering, data fetching and DTO mapping in the app, server-driven search/sort, i18n, and RTL/accessibility requirements.
## Requirements
### Requirement: Scheduled Tasks page renders behind a feature flag

The application SHALL expose a lazy-loaded Scheduled Tasks page at `ROUTES.ScheduledTasks` (`/scheduled-tasks`), registered in `apps/chat/src/app/app.tsx` using the same `RouteErrorBoundary` + `Suspense` + `RouteFallback` wrapper pattern as other standalone pages. The route SHALL only render the Scheduled Tasks page content when `useFeatureFlag('scheduledTasksEnabled')` returns `true` for the current session; otherwise it SHALL render the same content as an unregistered path (the app's `NotFound` page).

**Feature flag:** `scheduledTasksEnabled` (registry key `features.scheduledTasksEnabled`, default `false`, optional role restriction via `SCHEDULED_TASKS_ENABLED_ROLES`). **RTL impact:** page mirrors per logical-property rules below. **i18n impact:** see i18n requirement below.

#### Scenario: Flag enabled renders the page

- **WHEN** `scheduledTasksEnabled` resolves to `true` and the user navigates to `/scheduled-tasks`
- **THEN** the lazy-loaded Scheduled Tasks page mounts inside `RouteErrorBoundary`/`Suspense`

#### Scenario: Flag disabled renders NotFound instead

- **WHEN** `scheduledTasksEnabled` resolves to `false` and the user navigates directly to `/scheduled-tasks`
- **THEN** the app renders the same `NotFound` content it renders for any unregistered path, no Scheduled Tasks UI is mounted, and no Scheduled Tasks API request is sent

#### Scenario: Page is lazy-loaded

- **WHEN** the JS bundle is evaluated without navigating to `/scheduled-tasks`
- **THEN** the Scheduled Tasks page code is NOT included in the initial bundle; it is loaded on demand via `React.lazy`

### Requirement: Scheduled Tasks page strings flow through react-i18next

Every user-visible string on the Scheduled Tasks page (title, subtitle, create button, search placeholder, search accessible label, clear-search accessible label, sort label/options, empty-state label) MUST be resolved via `useTranslation().t()` in the app-level page component and passed into the lib as plain strings. Keys MUST live under a `scheduledTasks` namespace in `apps/chat/src/i18n/locales/en.json` and be referenced through a typed `ScheduledTasksI18nKeys` enum in `apps/chat/src/constants/translation-keys.ts`. Generic action labels that already exist (e.g. a generic "Create" label) MUST reuse `ButtonsI18nKeys` rather than duplicating the string under a new key.

#### Scenario: Scheduled Tasks keys are present in en.json

- **WHEN** the change is applied
- **THEN** `en.json` contains `scheduledTasks.page.title`, `scheduledTasks.page.subtitle`, `scheduledTasks.page.navLabel`, `scheduledTasks.toolbar.createButtonLabel`, `scheduledTasks.toolbar.searchPlaceholder`, `scheduledTasks.toolbar.searchAriaLabel`, `scheduledTasks.toolbar.clearSearchLabel`, the four `scheduledTasks.toolbar.sort*` option keys, and `scheduledTasks.emptyState.label`
- **AND** the sort control's label reuses the generic `ButtonsI18nKeys.Sort` ("Sort"); no `scheduledTasks.toolbar.sortLabel` key exists

#### Scenario: Lib receives strings, not translation keys

- **WHEN** `ScheduledTasksPage` renders `<ScheduledTasks />`
- **THEN** every string-typed prop passed to it is the result of `t(SomeI18nKeys.Member)`, never a raw i18n key or hard-coded English literal

### Requirement: Scheduled Tasks page supports RTL and meets AAA accessibility defaults

All directional layout in the Scheduled Tasks header, toolbar and empty state MUST use Tailwind logical properties (`ms/me`, `ps/pe`, `text-start/end`) instead of physical ones, per `.claude/rules/rtl.md`. Any directional icon MUST be mirrored in RTL via `rtl:scale-x-[-1]` or an equivalent. The sort glyph `IconArrowsSort` is symmetric and is not mirrored. The search input MUST have an accessible label.

The sort control MUST be the icon-only `SortMenuButton` from `@epam/ai-dial-chat-shared`:

- It is named, and tooltipped, by `labels.sortLabel` (`ButtonsI18nKeys.Sort`) whichever option is applied.
- It shows no visible text.
- It exposes its expanded/collapsed state via `aria-expanded`.
- It marks the applied option `aria-checked="true"` in the opened menu.
- `ScheduledTasksProps.sortIcon` replaces the glyph. `undefined` or `null` draws the default `IconArrowsSort`, because an icon-only trigger needs a glyph.
- `ScheduledTasksColors.sortButtonText` colours the glyph through the button's `colors.icon` (fallback `--text-secondary`).

While the search is focused below 768px, the sort control stays hidden as it is today.

#### Scenario: Page mirrors under RTL

- **WHEN** `document.documentElement.dir` is `rtl`
- **THEN** the header, toolbar, and empty state lay out mirrored with no hard-coded left/right offsets breaking the mirrored layout

#### Scenario: Sort control is an icon button named "Sort"

- **WHEN** the page renders with First to run applied
- **THEN** the toolbar has a button named "Sort" with no visible text next to the search, and no button is named "First to run"

#### Scenario: Sort control exposes expanded state

- **WHEN** the user opens the sort menu
- **THEN** the sort trigger has `aria-expanded="true"` and the currently active sort option is marked `aria-checked="true"`

#### Scenario: Search input is labeled

- **WHEN** the search input renders
- **THEN** it has a localized accessible name (via `aria-label` or an associated `<label>`) distinct from its placeholder text, and its clear action has a localized accessible name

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

`libs/scheduled-tasks`'s `ScheduledTasks` component SHALL accept an optional `banner?: ReactNode` prop. When provided, the component SHALL render it between the search/sort toolbar row and the content region (the status message and card grid/placeholder/error/empty states) in the resulting layout, inside a wrapper that carries the same width cap and centering as the card grid (`mx-auto w-full min-w-0` with `maxWidth` from `gridLayout?.maxWidth` — default `SCHEDULED_TASKS_GRID_DEFAULT_MAX_WIDTH`, `'1600px'`, exported by the lib so the banner wrapper and the card grid share one fallback), so the banner never renders wider than the cards below it. When omitted, nothing renders in that position — including no empty wrapper (an empty flex child would add a gap row between the toolbar and the content region). The component SHALL treat `banner` as opaque content — it MUST NOT interpret, style beyond layout placement, or attach any auth/BFF/routing/feature-flag behavior to it, and MUST NOT import any type describing what the banner represents.

#### Scenario: Banner renders between toolbar and content

- **WHEN** `ScheduledTasks` renders with `banner={<div>Example</div>}` and a non-empty `items` array
- **THEN** the rendered "Example" content appears after the search/sort toolbar and before the task card grid in document order

#### Scenario: Banner matches the card grid width

- **WHEN** `ScheduledTasks` renders with a `banner` prop and a populated card grid
- **THEN** the banner's wrapper and the card grid carry the same `maxWidth` (the `gridLayout?.maxWidth` value, default `1600px`), so the banner never renders wider than the cards below it

#### Scenario: No banner prop renders nothing extra

- **WHEN** `ScheduledTasks` renders without a `banner` prop
- **THEN** no additional element appears between the toolbar and the content region, and the rendered output is unchanged from before this requirement was added

#### Scenario: Banner renders across every content-region state

- **WHEN** `ScheduledTasks` renders with a `banner` prop while `isLoading` is `true`, while `error` is set, and while `items` is empty
- **THEN** the banner renders in each of these states — its visibility does not depend on the content region's loading/error/empty/populated state

### Requirement: ScheduledTaskCard renders a single task with highlighted search matches

`libs/scheduled-tasks` SHALL export a `ScheduledTaskCard` component, rendered on the kit's `CardShell`, showing: a title (highlighting the current search match via the shared `Highlight` component from `@epam/ai-dial-ui-kit`, per `.claude/rules/search-results-highlight.md`), an optional "NEW" badge when `item.isNew` is set, an optional description/prompt-preview line (clamped to three lines from the desktop breakpoint up and to two lines below it, where the card also drops its fixed height and lets the title wrap to two lines; a preview value too long to break at a space — a long URL and the like — SHALL wrap inside the card via `overflow-wrap: anywhere` instead of stretching the card past its grid track, and ordinary words SHALL wrap whole; whitespace in the preview SHALL collapse — line breaks and blank lines in the raw description value do not consume the clamp budget (unlike the detail page's description, which preserves the author's line breaks — see `scheduled-task-detail-page`)), a schedule/status pill, and an optional location breadcrumb built from `locationSegments` through the kit's `FolderPath` (outermost segment first). The card has no overflow menu and no per-task action callbacks: its only callback is `onCardClick`; Edit and Delete are offered only in the detail page header (see `scheduled-task-detail-page`).

The schedule/status pill SHALL render the schedule pill showing `scheduleLabel` when `item.isActive` is `true` or `undefined`, and a "Paused" badge (with a pause icon) in that same position when `item.isActive` is explicitly `false`. The two are mutually exclusive — the card never renders both at once. This is a display-only distinction; the card issues no pause/resume request and takes no other action based on `isActive` (the mutating pause/resume switch is confined to the detail page — see `scheduled-task-detail-page`).

`ScheduledTaskCard` SHALL accept an optional `onCardClick?: (id: string) => void` prop. When supplied, the card's root SHALL be `role="button"` with `tabIndex={0}` that calls `onCardClick(id)` on click or on Enter/Space. When `onCardClick` is not supplied, the root is `role="group"` with no click or keyboard handlers. In both cases the root's accessible name is `item.displayName`.

#### Scenario: Title highlights the active search query

- **WHEN** `ScheduledTaskCard` renders with `displayName="Competitor Updates"` and `searchQuery="comp"`
- **THEN** the title is rendered through `Highlight` with the matching substring marked, not as plain unhighlighted text

#### Scenario: Schedule pill and location breadcrumb render from pre-formatted values

- **WHEN** `ScheduledTaskCard` renders with `scheduleLabel="Every Monday 12:00"`, `isActive` omitted, and `locationSegments=["Public", "Project folder"]`
- **THEN** the schedule pill renders the label verbatim and `FolderPath` renders each segment in order; the component performs no date formatting or trigger-shape parsing itself

#### Scenario: Paused badge replaces the schedule pill when isActive is false

- **WHEN** `ScheduledTaskCard` renders with `isActive: false`
- **THEN** a "Paused" badge renders in place of the schedule pill, and the schedule pill's own text (`scheduleLabel`) is not rendered anywhere on the card

#### Scenario: Schedule pill renders when isActive is true

- **WHEN** `ScheduledTaskCard` renders with `isActive: true`
- **THEN** the schedule pill renders as usual and no "Paused" badge is shown

#### Scenario: Card renders no overflow menu

- **WHEN** `ScheduledTaskCard` renders
- **THEN** no overflow-menu trigger and no Edit, Run now or Delete action is present on the card

#### Scenario: Clicking the card body invokes onCardClick

- **WHEN** `onCardClick` is supplied and the user clicks anywhere on the card
- **THEN** `onCardClick` is called exactly once with the card's `id`

#### Scenario: Keyboard activation invokes onCardClick

- **WHEN** `onCardClick` is supplied, the card has focus, and the user presses Enter or Space
- **THEN** `onCardClick` is called exactly once with the card's `id`

#### Scenario: Card without onCardClick has no added interactive semantics

- **WHEN** `ScheduledTaskCard` renders without `onCardClick`
- **THEN** the card root is `role="group"`, is not focusable, and clicking it invokes no callback

#### Scenario: Unbreakable description token wraps inside the card instead of stretching it

- **WHEN** `ScheduledTaskCard` renders with a `descriptionPreview` containing a single token longer than the card's width (a long URL)
- **THEN** the token wraps within the card's description area, the card does not stretch past its grid track, and the description still clamps at its line budget with an ellipsis

#### Scenario: Leading blank lines in the description preview do not consume the clamp budget

- **WHEN** `ScheduledTaskCard` renders with a `descriptionPreview` whose value begins with blank lines (the raw textarea description)
- **THEN** the preview collapses whitespace, so the visible clamp budget is spent on text and the card never renders as an empty description area

### Requirement: Card click navigates to the task detail route

`onCardClick` SHALL be threaded from `ScheduledTasksPage` through `ScheduledTasks` and `ScheduledTaskCardGrid` down to each rendered `ScheduledTaskCard`, without either intermediate component inspecting or transforming the id. `ScheduledTasksPage` SHALL supply an `onCardClick` implementation that calls `navigate(getScheduledTaskDetailRoute(id))` (from `apps/chat/src/constants/routes.ts`). `ScheduledTasks` and `ScheduledTaskCardGrid` remain host-agnostic: they accept and forward the callback as a prop and perform no navigation, routing import, or id transformation themselves.

#### Scenario: Clicking a card navigates to its detail route

- **WHEN** the user clicks a task card's body on `/scheduled-tasks`
- **THEN** the app navigates to `/scheduled-tasks/{id}` for that card's task id

#### Scenario: Intermediate components forward the callback without transformation

- **WHEN** `ScheduledTasks`/`ScheduledTaskCardGrid` source is statically analyzed
- **THEN** `onCardClick` is passed through as received, with no routing import, `useNavigate` call, or id transformation present in either component

### Requirement: List page fetches scheduled tasks and refreshes after create

`ScheduledTasksPage` SHALL fetch the list via the app hook `useScheduledTasks(isEnabled)` (`apps/chat/src/hooks/scheduled-tasks/useScheduledTasks.ts`), a thin adapter over the shared `useScheduledTasks(client, options)` from `@epam/ai-dial-chat-hooks/scheduled-tasks` (`libs/chat-hooks/src/scheduled-task/use-scheduled-tasks.ts`). The adapter passes the app's configured `schedulerClient` (`apps/chat/src/server-api/scheduled-tasks.api.ts`) and `initialSort: ScheduledTasksSortKey.FirstToRun`, and returns the shared result with `sortKey` typed as `ScheduledTasksSortKey` and `error` mapped from the shared hook's `initialError`; it also exposes `loadMoreError` and `retryLoadMore`.

The shared hook owns pagination, search, and sort state (page size 20). On mount, whenever the debounced `searchQuery` changes (300ms), whenever `sortKey` changes (immediately — it is a discrete toolbar selection), and on `refetch()`, it SHALL reset accumulated items and errors and call `client.listScheduledTasks({ limit, offset: 0, search, sort, signal })`, aborting the previous request through an `AbortController` and discarding any settlement from a superseded generation (a generation counter bumped on every reset and on unmount). Calling `loadMore()` SHALL, only when enabled and `hasMore && !isLoading` and no load-more is in flight, fetch the next page at the accumulated server offset with the current `search` and `sort` and append the results, deduplicated by `id`, in server order. A load-more failure sets `loadMoreError` without clearing loaded items; `retryLoadMore` is `loadMore`. `hasMore` is derived from the response's `next != null`. When the flag is disabled the hook issues no request.

The page SHALL map the hook's `ScheduledTaskDto[]` to `ScheduledTaskItem[]` with `mapScheduledTaskDtosToItems(taskDtos, t, language)` (locale-aware label formatting happens here, not in the lib) and pass `items`, `hasMore`, `isLoadingMore`, `loadMoreError`, `onLoadMore`, `onRetryLoadMore`, and `onRetry={refetch}` into `ScheduledTasks`. When the page is navigated to with `location.state.refresh === true` (as the create page does after a successful create), it SHALL call `refetch()` and clear that state, so a newly created task appears without a full page reload.

#### Scenario: List fetches page 0 on mount

- **WHEN** `ScheduledTasksPage` mounts with the feature flag enabled
- **THEN** `listScheduledTasks({ offset: 0, sort: sortKey, ... })` is called exactly once, and the resolved items are mapped and passed to `ScheduledTasks` as `items`

#### Scenario: Unmount before fetch resolves does not update state

- **WHEN** `ScheduledTasksPage` unmounts while a `listScheduledTasks()` call is still in flight
- **THEN** the in-flight request is aborted and its settlement is discarded by the generation guard

#### Scenario: Returning from create refetches page 0 with the current search and sort

- **WHEN** the user creates a task via the create flow and is navigated back to `/scheduled-tasks` with `state.refresh` set
- **THEN** `refetch()` is invoked, resetting to `offset = 0` with the current `search` and `sort`, and the newly created task is visible once the refetch resolves (if it matches the current search), without a full page reload

#### Scenario: Fetch failure surfaces an error with retry

- **WHEN** the page-0 `listScheduledTasks()` call rejects
- **THEN** the app hook exposes a non-null `error` (the shared hook's `initialError`), and `ScheduledTasksPage` passes an `onRetry` that calls `refetch()` into `ScheduledTasks`

#### Scenario: Load more appends the next page in server order without resetting existing items

- **WHEN** `loadMore()` is called while `hasMore` is `true` and no fetch is already in flight
- **THEN** `isLoadingMore` becomes `true` during the request, the previously loaded items remain rendered, the request includes the current `sort`, and the newly fetched page's items are appended (deduplicated by `id`, in server-returned order) once the request resolves, after which `isLoadingMore` returns to `false`

#### Scenario: Load more is a no-op when there is no next page or a load is already in flight

- **WHEN** `loadMore()` is called while `hasMore` is `false`, or while `isLoadingMore`/`isLoading` is already `true`
- **THEN** no additional request is made

### Requirement: Card description is populated from the BFF description field

`map-scheduled-task-dto.ts` SHALL map `ScheduledTaskDto.description` to `ScheduledTaskItem.descriptionPreview` in `mapScheduledTaskDtoToItem`, with no truncation or reformatting applied in the mapper (the 500-character BFF limit already bounds the value; `ScheduledTaskCard`'s existing line-clamp/ellipsis handling is the presentation-layer truncation boundary). When `ScheduledTaskDto.description` is `undefined`, `descriptionPreview` SHALL be `undefined`, matching the card's existing optional-description rendering and the client-side search behavior already speced against `descriptionPreview`.

#### Scenario: Description maps to descriptionPreview

- **WHEN** a `ScheduledTaskDto` with `description: "Summarizes unread inbox items every morning"` is mapped
- **THEN** the resulting `ScheduledTaskItem.descriptionPreview` equals that same string, unmodified

#### Scenario: Missing description maps to undefined

- **WHEN** a `ScheduledTaskDto` omits `description`
- **THEN** the resulting `ScheduledTaskItem.descriptionPreview` is `undefined`, and mapping does not throw

#### Scenario: Newly created task with a description is searchable by that description immediately after list refresh

- **WHEN** a task is created with a `description`, and the list is refetched afterward
- **THEN** searching by a substring of that description matches the task's card, consistent with the existing `descriptionPreview` search-matching behavior

### Requirement: Card active state is populated from the BFF isActive field

`map-scheduled-task-dto.ts` SHALL map `ScheduledTaskDto.isActive` to `ScheduledTaskItem.isActive` and `ScheduledTaskDto.isCompleted` to `ScheduledTaskItem.isCompleted` in `mapScheduledTaskDtoToItem`, with no reinterpretation of either value — the frontend SHALL NOT re-derive active/paused/completed state from `nextRunTime`, `triggerType`, run history, or any other field itself; both derivations are owned entirely by the BFF (see `scheduled-tasks-api`'s "Scheduled task active state field" and "Scheduled task completed-state field"). When `ScheduledTaskDto.isActive` is `undefined`, `ScheduledTaskItem.isActive` SHALL be `undefined`; when `ScheduledTaskDto.isCompleted` is `undefined` or `false`, the card resolves its status exactly as it does today — `isActive: true` or `undefined` renders the schedule pill, `isActive: false` renders the "Paused" badge, and only `isCompleted: true` renders the "Completed" badge.

#### Scenario: isActive false maps through to the card

- **WHEN** a `ScheduledTaskDto` with `isActive: false, isCompleted: false` is mapped and rendered
- **THEN** the resulting `ScheduledTaskItem.isActive` is `false`, and the card shows the "Paused" badge

#### Scenario: isActive true maps through to the card

- **WHEN** a `ScheduledTaskDto` with `isActive: true` is mapped and rendered
- **THEN** the resulting `ScheduledTaskItem.isActive` is `true`, and the card shows the schedule pill

#### Scenario: Missing isActive does not throw and shows the schedule pill

- **WHEN** a `ScheduledTaskDto` omits `isActive`
- **THEN** the resulting `ScheduledTaskItem.isActive` is `undefined`, mapping does not throw, and the card shows the schedule pill (not the "Paused" badge)

#### Scenario: isCompleted true maps through and renders the Completed badge

- **WHEN** a `ScheduledTaskDto` with `isCompleted: true, isActive: false` is mapped and rendered
- **THEN** the resulting `ScheduledTaskItem.isCompleted` is `true` and the card shows the "Completed" badge (not the "Paused" badge, not the schedule pill)

#### Scenario: isCompleted false or omitted leaves today's behavior untouched

- **WHEN** a `ScheduledTaskDto` with `isCompleted: false` or without `isCompleted` is mapped and rendered
- **THEN** the card renders exactly as it does before this change (schedule pill or "Paused" badge per `isActive`)

### Requirement: Server-driven search and sort over the full remote dataset

Both search and sort SHALL be server-driven and SHALL apply to the full remote dataset, not just loaded pages — the upstream DIAL Scheduler list endpoint supports `order_by`/`order_dir` in addition to pagination and the name filter (see the modified `scheduled-tasks-api` "List scheduled tasks" requirement), superseding the prior design decision that treated sort as a client-side-only, loaded-pages-only concern.

`ScheduledTasksPage` SHALL send `searchQuery` as the `search` query parameter and `sortKey` as the `sort` query parameter on every `listScheduledTasks` call (initial load, sort change, debounced search, load-more) instead of filtering or reordering the fetched array locally. `filterScheduledTaskItems` and `sortScheduledTaskItems` are both removed from `libs/scheduled-tasks/src/utils/filter-sort.ts` — `ScheduledTasks`/`ScheduledTasksPage` render `items` exactly in the order the server returned them, with no grouping of any kind. `ScheduledTasksSortKey` (the enum type) is retained: it remains the shared contract name for the toolbar's selected option and is now also the literal shape of the BFF's `sort` query parameter.

The frontend SHALL NOT reimplement "missing `nextRunAt` sorts last" logic — when `sortKey` is `firstToRun` or `lastToRun`, the upstream service already places schedules with no next run time (paused/inactive) last, and the frontend trusts the server-returned order as-is.

`buildScheduleLabel` in `apps/chat/src/utils/map-scheduled-task-dto.ts` SHALL build the card's schedule label from the shared trigger descriptor `describeScheduledTaskTrigger(task.trigger, { timeZone })` (`@epam/ai-dial-chat-hooks/scheduled-tasks`), passing the browser's timezone (`Intl.DateTimeFormat().resolvedOptions().timeZone`). The descriptor converts the stored UTC `cron.fields.hour`/`minute` (and `day_of_week`/`day`, shifting the day when the conversion crosses midnight) to that timezone, so the displayed recurring schedule time matches the wall-clock time that will actually execute. `buildScheduleLabel` then localizes the descriptor per kind (`OneTime` via `Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' })`, `EveryNMinutes`, `Hourly`, `Daily`, `Weekly` with a localized weekday name, `Monthly`, `Invalid` → `scheduledTasks.edit.invalidScheduleLabel`, otherwise `scheduledTasks.card.scheduleRecurringFallback`).

#### Scenario: Search sends a server request instead of filtering locally

- **WHEN** `searchQuery = "competitor"` is set
- **THEN** `GET /api/v1/scheduled-tasks` is called with `search=competitor`, and the rendered `items` are exactly what the server returned — no additional client-side substring filtering is applied

#### Scenario: Sort sends a server request instead of reordering locally

- **WHEN** `sortKey = "nameAZ"` is set
- **THEN** `GET /api/v1/scheduled-tasks` is called with `sort=nameAZ`, and the rendered card order is exactly the order the server returned — no client-side comparator is applied

#### Scenario: Sort change resets pagination and refetches page 0

- **WHEN** the user changes `sortKey`
- **THEN** `useScheduledTasks` resets accumulated `items`, aborts any in-flight request, and issues a new `listScheduledTasks` request at `offset = 0` with the new `sort` value

#### Scenario: Load more preserves the active sort across appended pages

- **WHEN** `loadMore()` is called after the user has changed `sortKey`
- **THEN** the request for the next page includes the current `sort` value, so appended items remain in the same server-chosen order as the already-rendered pages

#### Scenario: Sort and search compose in the same request

- **WHEN** both a non-empty `searchQuery` and a non-default `sortKey` are active
- **THEN** the single `listScheduledTasks` request includes both `search` and `sort`, and the server-returned `items` reflect both constraints applied together

#### Scenario: Recurring schedule label shows the local equivalent of the stored UTC time

- **WHEN** a task's `trigger.cron.fields` stores UTC `hour = '7'`, `minute = '0'`, and the browser's timezone is UTC+2
- **THEN** `buildScheduleLabel` renders a label showing `09:00`, not `07:00`

#### Scenario: Weekly recurring label shows the local day, not the stored UTC day

- **WHEN** a task's `trigger.cron.fields` stores UTC `day_of_week` for Tuesday with `hour = '21'`, `minute = '30'`, and the browser's timezone is UTC+2 (so the local equivalent is Monday `23:30`)
- **THEN** `buildScheduleLabel` renders a label showing Monday `23:30`, not Tuesday `21:30`

### Requirement: Scheduled Tasks card and list strings flow through react-i18next

New user-visible strings introduced for card/grid/loading/error/no-results states MUST be resolved via `useTranslation().t()` in `ScheduledTasksPage` and passed into the lib as plain strings, under new keys in the `scheduledTasks` namespace (`scheduledTasks.list.*`, `scheduledTasks.card.*`) referenced through `ScheduledTasksI18nKeys` in `apps/chat/src/constants/translation-keys.ts`. When additional locale files exist under `apps/chat/src/i18n/locales/`, the same keys MUST be added there.

#### Scenario: New keys are present in en.json

- **WHEN** the change is applied
- **THEN** `en.json` contains `scheduledTasks.list.noResultsLabel`, `scheduledTasks.list.errorLabel`, `scheduledTasks.list.loadingMoreLabel`, and the card-facing `scheduledTasks.card.newBadgeLabel`, `scheduledTasks.card.completedBadgeLabel` and `scheduledTasks.card.schedule*` label keys

#### Scenario: Lib receives strings, not translation keys

- **WHEN** `ScheduledTasksPage` renders `<ScheduledTasks />` with the new props
- **THEN** every new string-typed prop passed to it is the result of `t(ScheduledTasksI18nKeys.Member)`, never a raw i18n key or hard-coded English literal

### Requirement: Card grid and states support RTL and meet AAA accessibility defaults

All directional layout in the card, grid, loading, error, and no-results surfaces MUST use Tailwind logical properties per `.claude/rules/rtl.md`. The location breadcrumb's chevron separator MUST be mirrored in RTL via `rtl:scale-x-[-1]` or an equivalent. Each card's root MUST carry an accessible name equal to its title (`aria-label={item.displayName}`); it is `role="button"` (focusable, Enter/Space-activatable) when `onCardClick` is supplied — always the case on `ScheduledTasksPage` — and `role="group"` otherwise. The retry action in the error state MUST be a real, keyboard-activatable control (not a non-interactive element with a click handler). Dynamic transitions between loading/error/empty/no-results/grid states MUST be announced via an `aria-live="polite"` status region so screen-reader users are notified when results appear or change.

#### Scenario: Card grid mirrors under RTL

- **WHEN** `document.documentElement.dir` is `rtl`
- **THEN** cards and the grid lay out mirrored, and the breadcrumb chevron is flipped

#### Scenario: State transitions are announced

- **WHEN** the content region transitions from loading to a populated card grid
- **THEN** an `aria-live="polite"` region announces the change (e.g. a result-count summary)

#### Scenario: Card is identifiable by its title

- **WHEN** a screen reader user reaches a `ScheduledTaskCard` on `ScheduledTasksPage`
- **THEN** the card's root exposes `role="button"` with an accessible name equal to its title

#### Scenario: Non-interactive card is a named group

- **WHEN** a `ScheduledTaskCard` renders without `onCardClick`
- **THEN** the card's root exposes `role="group"` with an accessible name equal to its title

### Requirement: Server-driven search triggers refetch from page 0

Changing `searchQuery` (debounced ~300ms to avoid a request per keystroke) or `sortKey` (immediately, no debounce) in `ScheduledTasksPage` SHALL reset `useScheduledTasks`'s accumulated `items` and issue a new `listScheduledTasks` request at `offset = 0` with the new `search`/`sort` value, aborting any still-in-flight request from a superseded search or sort value so a stale response cannot overwrite a newer one.

#### Scenario: Debounced search resets and refetches

- **WHEN** the user types into the search input
- **THEN** no request is sent until ~300ms after the last keystroke, at which point `items` resets and a new page-0 request is sent with `search` set to the current input value

#### Scenario: Sort change resets and refetches immediately

- **WHEN** the user selects a different sort option
- **THEN** `items` resets and a new page-0 request is sent immediately (no debounce) with `sort` set to the newly selected value

#### Scenario: A stale in-flight request does not overwrite a newer one

- **WHEN** the user changes `searchQuery` or `sortKey` again before a previous request has resolved
- **THEN** the previous request is aborted (or its resolution is ignored), and only the response for the latest `search`/`sort` combination is applied to `items`

### Requirement: Infinite scroll loads and appends additional pages

The Scheduled Tasks list SHALL support loading beyond the first page by scrolling: when the user scrolls the card grid's scroll container to reach a sentinel positioned at the end of the currently loaded content, and more pages exist (`hasMore`), the next page SHALL be requested and its items appended to the currently displayed list, without resetting scroll position or already-rendered cards. Scroll-position detection SHALL reuse the scroll-parent detection pattern already used elsewhere in the codebase — a walk up to the nearest scrollable ancestor plus a scroll listener, as in `findScrollParent` in `libs/scheduled-tasks/src/components/ScheduledTasks/ScheduledTasks.tsx` and `getScrollParent` in `libs/catalog/src/utils/scroll-window.ts` — not a bare `IntersectionObserver` against a non-document root.

#### Scenario: Scrolling to the bottom loads the next page

- **WHEN** the user scrolls the list's scroll container so the trailing sentinel enters the visible area, and `hasMore` is `true`
- **THEN** the next page is requested and, once resolved, its items are appended below the currently rendered cards with no change to the user's current scroll position

#### Scenario: No further requests once all pages are loaded

- **WHEN** the sentinel enters the visible area but `hasMore` is `false` (the last page has already been loaded)
- **THEN** no additional request is made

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

### Requirement: Dashboard composition exposes supported card grid and icon settings

ScheduledTasks SHALL accept and forward cardStyles to grid/cards and expose className, sortIcon and typed gridLayout settings in design.md. Layout SHALL depend on available scoped inline space, not colliding host utilities. The default sort control SHALL use the real Tabler arrows-sort icon; custom and null icons SHALL be supported without affecting its name.

#### Scenario: Compact dashboard fits three columns

- **WHEN** a host configures maxColumns 3, minCardWidth 320px, maxWidth 1120px, gap 20px, cardHeight 184px
- **THEN** the grid has three columns when at least 1000px is available, two when at least 660px is available, and one below that; skeletons use the same dimensions.

#### Scenario: Nested card styles pass through the page component

- **WHEN** the host changes title/status colors through ScheduledTasks.cardStyles
- **THEN** rendered cards receive the settings without direct grid composition or private-class selectors.

#### Scenario: Custom or absent sort icon preserves accessibility

- **WHEN** sortIcon is customized or explicitly null
- **THEN** the icon changes or disappears, and the translated button name, keyboard action and sorting behavior remain intact.

### Requirement: Card status presentation is explicit and backward compatible

ScheduledTaskItem SHALL support an optional exported Active/Paused/Completed status enum. Explicit status SHALL take precedence over isActive; omission SHALL preserve existing isActive behavior. Status labels and per-status badge/title styles SHALL be host-configurable. No lifecycle SHALL be inferred from absent nextRunTime alone.

#### Scenario: Paused and completed reproduce transparent badges

- **WHEN** the host supplies Paused/Completed with transparent badge background and secondary title color
- **THEN** both render the translated status and requested styling without inspecting descendants or CSS hashes.

#### Scenario: Existing callers retain active behavior

- **WHEN** an existing host supplies only isActive
- **THEN** the card behaves as before and is not newly classified Completed.

#### Scenario: Missing next-run timestamp is not completion evidence

- **WHEN** a task lacks nextRunTime but the host has not supplied Completed
- **THEN** the library does not introduce a Completed badge.

### Requirement: Card status is derived by getScheduledTaskStatus and rendered by a status pill

`libs/scheduled-tasks` SHALL export `ScheduledTaskStatus` (`Scheduled = 'scheduled' | Paused = 'paused' | Completed = 'completed'`) and `getScheduledTaskStatus(item: ScheduledTaskItem): ScheduledTaskStatus`, which resolves visual status with fixed precedence: an explicit `item.presentationStatus` (the pre-existing override field, restored unchanged from the pre-change card) wins; else `item.isCompleted` → `Completed`; else `item.isActive === false` → `Paused`; else `Scheduled` (`isActive: true` and `undefined` both resolve to `Scheduled`). `ScheduledTaskCard` SHALL render exactly one status element via an internal `ScheduledTaskStatusPill` component taking pre-resolved `status`, `text`, and optional class props — the card SHALL NOT inline per-status branches.

#### Scenario: Completed item resolves to the completed status

- **WHEN** `getScheduledTaskStatus` is called with `{ isCompleted: true, isActive: false }`
- **THEN** it returns `ScheduledTaskStatus.Completed` (completed wins over paused)

#### Scenario: An explicit presentationStatus wins over the derived statuses

- **WHEN** `getScheduledTaskStatus` is called with `{ presentationStatus: 'active', isCompleted: true }` or `{ presentationStatus: 'paused', isCompleted: true }`
- **THEN** it returns the status matching `presentationStatus`, not the derived one

#### Scenario: Paused item resolves to the paused status

- **WHEN** `getScheduledTaskStatus` is called with `{ isCompleted: false, isActive: false }`
- **THEN** it returns `ScheduledTaskStatus.Paused`

#### Scenario: Active or undefined-active item resolves to the scheduled status

- **WHEN** `getScheduledTaskStatus` is called with `{ isCompleted: undefined, isActive: true }` or with `isActive` omitted
- **THEN** it returns `ScheduledTaskStatus.Scheduled`

### Requirement: Completed card shows a Completed badge in place of the schedule pill

When a card's status is `Completed`, `ScheduledTaskStatusPill` SHALL render a rounded-full badge (matching the Paused badge's shape and layout) containing a check icon and the `labels.completedBadgeLabel` text (English default `'Completed'`). The check icon SHALL be `aria-hidden` with `stroke={DIAL_KIT_ICON_STROKE}` and `DIAL_ICON_SIZE.SM` — the badge text is the accessible signal. The badge SHALL NOT include a date. The card's status area SHALL render exactly one element — never a badge and a schedule pill together.

#### Scenario: Completed card renders badge-only, no schedule pill

- **WHEN** a `ScheduledTaskItem` with `isCompleted: true` and a populated `scheduleLabel` is rendered
- **THEN** the "Completed" badge is shown and the schedule pill text is not rendered

#### Scenario: Completed badge icon is hidden from assistive technology

- **WHEN** the completed badge renders
- **THEN** its check icon carries `aria-hidden` and the badge's accessible name is exactly the label text

#### Scenario: Completed badge label is localized

- **WHEN** the Scheduled Tasks page renders a completed card
- **THEN** the badge text comes from `labels.completedBadgeLabel`, which `ScheduledTasksPage` populates from a new `ScheduledTasksI18nKeys` member whose value is defined in `en.json` and every other locale file, following the existing `scheduledTasks.card.*` key pattern

#### Scenario: Completed badge mirrors in RTL without code changes

- **WHEN** the page renders with `dir="rtl"` and a completed card is present
- **THEN** the badge lays out mirrored via the same logical-property cascade as the paused badge (it is a centered inline pill with a symmetric check icon, so no icon mirroring applies), with no dedicated RTL code path

### Requirement: Completed badge theming mirrors the Paused badge contract

`ScheduledTaskCardColors` SHALL gain `completedBadgeBackground`, `completedBadgeBorder`, and `completedBadgeText` (CSS vars `--stc-completed-bg` / `--stc-completed-border` / `--stc-completed-text`, set on the card root via `buildCssVars` and consumed by the status pill's stylesheet), and `ScheduledTaskCardTypography` SHALL gain `completedBadgeClassName` (default a `dial-*-text` scale class). The badge background SHALL default to transparent (both the Paused and Completed badges — only the schedule pill keeps a filled background), with the badge-text fallback chain `var(--stc-completed-text, var(--text-secondary, #57647a))` treating the badge as muted/secondary UI text (the repo's documented secondary-text exception), matching the Paused badge's treatment.

#### Scenario: Color overrides reach the completed badge

- **WHEN** a card is rendered with `styles.colors.completedBadgeText` set
- **THEN** the completed badge's text color resolves from `--stc-completed-text`

#### Scenario: Defaults apply without overrides

- **WHEN** a completed card is rendered with no `styles` prop
- **THEN** the badge renders with the stylesheet's token fallbacks and the default typography class

#### Scenario: Completed badge text uses the secondary text token by default

- **WHEN** the completed badge renders with no color overrides
- **THEN** its text and icon color resolves from `var(--text-secondary, #57647a)`, the same muted treatment as the Paused badge

### Requirement: Dashboard incremental failure does not replace loaded content

ScheduledTasks SHALL support distinct incremental error/retry props and preserve its cards while a later page fails. The app SHALL consume common trigger descriptions for schedule text, preserving next-run information as a separate product concept. Search highlighting, unread badges, banner and card navigation SHALL remain intact.

#### Scenario: Retry is shown alongside existing cards

- **WHEN** a later page fails while cards are already visible
- **THEN** cards remain, an accessible localized incremental error/retry appears, and retry delegates to the supplied callback.

#### Scenario: Metadata absence does not degrade a supported repeat label

- **WHEN** a task's trigger is supported but optional model/prompt is absent
- **THEN** its recurring description remains meaningful and does not become Custom merely because edit metadata is absent.

### Requirement: Scheduled Tasks list toolbar adapts to mobile

Below 768px (a phone-width cutoff inside the `mobile` band — tablets keep both controls), focusing the toolbar's search input SHALL hide the sort control and let the search field expand to the full toolbar width; blurring the search input SHALL restore the sort control. From 768px up, the toolbar SHALL be unchanged by search focus. When the sort control is hidden while its menu is open (e.g. focus arrives via keyboard rather than a tap, so no outside-click closes it), the menu SHALL be closed so no portaled popup lingers on screen without its trigger.

#### Scenario: Mobile search focus expands the field and hides the sort control

- **WHEN** the viewport is below 768px and the search input receives focus
- **THEN** the sort control is hidden and the search field occupies the full toolbar width

#### Scenario: Mobile search blur restores the sort control

- **WHEN** the search input loses focus
- **THEN** the sort control is visible again beside the search field

#### Scenario: Sort menu does not linger when its trigger is hidden

- **WHEN** the sort menu is open and the search input then receives focus below 768px
- **THEN** the sort menu closes together with its hidden trigger

#### Scenario: Toolbar at 768px and up is unchanged

- **WHEN** the viewport is 768px or wider (tablet band and desktop alike)
- **THEN** focusing the search input changes nothing — the sort control stays visible beside the field

### Requirement: Limited-access banner and create gating on the list page

When the route-scoped offline-credentials status check reports `schedulerServiceConsent: 'signed_out'`, the Scheduled Tasks list page (`apps/chat/src/pages/ScheduledTasksPage/ScheduledTasksPage.tsx`) SHALL render a non-blocking inline limited-access banner — the kit `Notification` (`@epam/ai-dial-ui-kit`) with `variant={NotificationVariant.Error}` and `type={NotificationType.SectionMessage}`, rendered through a thin `ScheduledTasksLimitedAccessBanner` wrapper (`apps/chat/src/components/ScheduledTasksLimitedAccessBanner/ScheduledTasksLimitedAccessBanner.tsx`) that takes the localized title/body as props and renders `ScheduledTasksLimitedAccessBanner` from `@epam/ai-dial-scheduled-tasks` — in the lib's existing `banner` slot, directly above the task cards, and SHALL NOT pass an `onCreateClick` callback to the `ScheduledTasks` lib component, so no "New task" button renders.

The banner SHALL follow the error-alert Notification design: the error variant's own container styling (radius, border, padding — nothing hand-set), the error variant's built-in assertive `role="alert"` live region, no action control, and no close button. The banner SHALL render on **one line**: a semibold localized "Limited access." title span followed by the localized description "You can't create or edit tasks. Contact your administrator for more details." (the kit stacks its `title` prop above the message, so the single line is composed inside the `message` ReactNode — the same bold-title-plus-supporting-text one-baseline-row composition the login banner uses). Strings resolve from the keys `scheduledTasks.limitedAccessBanner.title` ("Limited access.") and `scheduledTasks.limitedAccessBanner.body` ("You can't create or edit tasks. Contact your administrator for more details.") in `apps/chat/src/i18n/locales/en.json`, declared via `ScheduledTasksI18nKeys` in `apps/chat/src/constants/translation-keys.ts`.

`schedulerServiceConsent` of `signed_in` or `unknown` SHALL change nothing on the page. The list itself (search, sort, card clicks, pagination, and the detail route) SHALL stay fully usable while the limited banner shows — only creation is withdrawn.

Feature gating is unchanged: the page stays behind the existing `scheduledTasksEnabled` feature flag; no new flag or role gating is introduced, and no telemetry is added. RTL impact: none — the banner has no directional icon and uses no directional utilities; it inherits the writing direction.

#### Scenario: Revoked consent shows the limited-access banner and hides New task

- **WHEN** the list page's status check reports `schedulerServiceConsent: 'signed_out'`
- **THEN** the error-alert `Notification` renders in the banner slot directly above the task cards with the localized "Limited access." title and "You can't create or edit tasks. Contact your administrator for more details." description on one line, no action control, no close button, and no "New task" button renders in the header

#### Scenario: The limited banner shows regardless of the login state

- **WHEN** the status check reports `schedulerServiceConsent: 'signed_out'`
- **THEN** the limited-access banner renders whether `connected` is `true` or `false`, and the login-required banner never renders alongside or instead of it

#### Scenario: Consent present and connected changes nothing

- **WHEN** the status check reports `schedulerServiceConsent: 'signed_in'` and `connected: true`
- **THEN** no banner renders and the "New task" button renders as before

#### Scenario: Consent present and not connected keeps the login banner

- **WHEN** the status check reports `schedulerServiceConsent: 'signed_in'` or `unknown` and `connected: false`
- **THEN** the login-required banner and the "New task" button render exactly as before this change

#### Scenario: The list stays usable under limited access

- **WHEN** the limited-access banner is visible
- **THEN** search, sort, card clicks, and pagination remain fully usable and a card click navigates to the detail route

#### Scenario: The banner is announced assertively

- **WHEN** the limited-access banner transitions from not-rendered to rendered
- **THEN** its container is announced via the error variant's built-in `role="alert"` exactly once for that transition

### Requirement: Custom schedule label renders every-N-weeks copy

`describeScheduledTaskTrigger` (`libs/chat-hooks/src/scheduled-task/scheduled-task-description.ts`) SHALL describe a cron whose `day_of_week` is a comma-separated list of two or more plain numeric weekdays, with plain numeric `hour`/`minute` and no `day`/`week`, as the Weekly kind carrying the ordered list of display-timezone weekdays (each UTC weekday shifted by the same calendar-day offset as the time) and the display-timezone `time`. The former every-N-weeks description kind (`EveryNWeeks` with `intervalWeeks`) is removed together with the never-released every-N-weeks Custom option: any shape with a non-null `week` value now falls to the generic `Custom` kind. The generic `Custom` kind (rendered as the `scheduledTasks.card.scheduleRecurringFallback` "Recurring schedule" label) and `Invalid` remain unchanged, so display tolerance stays wider than editability.

`formatScheduledTaskScheduleLabel` (`libs/chat-hooks/src/scheduled-task/scheduled-task-display.ts`) SHALL render a Weekly kind with several days through the existing `weeklyAt(day, time)` callback of `ScheduledTaskScheduleLabels`, passing as `day` the full weekday names joined with `Intl.ListFormat` (type `conjunction`) in the `locale` option, each name formatted through the same `Intl.DateTimeFormat`-on-a-fixed-UTC-date technique the single-day Weekly case uses. The `everyNWeeks` callback is removed from `ScheduledTaskScheduleLabels`; the app (`buildScheduleLabels` in `apps/chat/src/utils/map-scheduled-task-dto.ts`) keeps mapping `weeklyAt` to `scheduledTasks.card.scheduleWeeklyAt` ("Every {{day}} at {{time}}") and drops the former `scheduledTasks.card.scheduleEveryNWeeks` key. When additional locale files exist under `apps/chat/src/i18n/locales/`, they MUST stay in sync.

#### Scenario: Every-2-weeks task shows structured copy on the card

- **WHEN** a task's `trigger.cron.fields` is `{ week: '*/2', day_of_week: '1', hour: '7', minute: '0' }` (written by the former, never released every-N-weeks Custom option)
- **THEN** the card's schedule pill shows the "Recurring schedule" fallback label (the scenario name is historical: the every-N-weeks label was removed)

#### Scenario: Every-1-week custom task reads as weekly

- **WHEN** a task's `trigger.cron.fields` is `{ week: '*/1', day_of_week: '0', hour: '7', minute: '0' }`
- **THEN** the schedule pill shows the "Recurring schedule" fallback label (the scenario name is historical: a `week` field is no longer described structurally)

#### Scenario: Several weekdays are listed

- **WHEN** a task's `trigger.cron.fields` is `{ day_of_week: '0,2,4', hour: '7', minute: '0' }` and the browser's timezone is UTC+2
- **THEN** the schedule pill shows "Every Monday, Wednesday and Friday at 9:00 AM", with the list joined by the active locale's conjunction

#### Scenario: Weekday list shifts with the time across midnight

- **WHEN** a task's `trigger.cron.fields` is `{ day_of_week: '1,6', hour: '22', minute: '30' }` and the browser's timezone is UTC+2
- **THEN** the schedule pill shows "Every Monday and Wednesday at 12:30 AM", ordered Monday first

#### Scenario: Non-editor week expressions keep the generic fallback

- **WHEN** a task's `trigger.cron.fields` includes `week: '2-40'` or `week: '*/12'`, or a `day_of_week` range such as `'0-4'`
- **THEN** the schedule pill shows the existing "Recurring schedule" fallback label

#### Scenario: Week constraints are not lost in minute-step descriptions

- **WHEN** a task's `trigger.cron.fields` is `{ week: '*/2', hour: '*', minute: '*/5' }`, or the same shape with `hour` omitted
- **THEN** the descriptor keeps the full expression as `Custom` and the schedule pill shows "Recurring schedule", not "Every 5 minutes", because the schedule does not run in every week

### Requirement: The Scheduled tasks page content shares one centred column

`ScheduledTasks` (`libs/scheduled-tasks/src/components/ScheduledTasks/ScheduledTasks.tsx`) SHALL render its heading, toolbar, banner and card grid inside one centred column capped at `gridLayout?.maxWidth` (default `SCHEDULED_TASKS_GRID_DEFAULT_MAX_WIDTH`, `'1600px'`), with its `px-4 desktop:px-8` inline padding inside that cap, as on the catalog and projects pages, so the three pages draw the same content edges; the scroll container stays full width. `ScheduledTaskCardGrid` SHALL default `minCardWidth` to `372px`, so at a 1920px viewport the grid shows three columns, and below 372px one column takes the whole width.

#### Scenario: A wide screen keeps a centred column

- **WHEN** the Scheduled tasks page renders at a 2560px viewport
- **THEN** the heading, toolbar and cards sit in a centred column at most 1600px wide
