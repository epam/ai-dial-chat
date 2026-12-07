## Why

The Scheduled Tasks list and the scheduled task detail page show a bare `Spinner` on their first
load, and the detail page hides the whole body behind it. Both surfaces render server-fed data, so
the loading-skeleton rule (`.claude/rules/loading-skeleton.md`) requires a skeleton in the slot
the data takes, with the page chrome kept usable. The detail page also hid the model and skill
fields while their display names resolved, so they popped in after the rest of the task, and its
run history skeleton was untimed (no delay, no minimum display time, no announcement).

## What Changes

- **Detail view skeleton (lib).** `ScheduledTaskDetailView` (`libs/scheduled-tasks`) replaces the
  page-level `Spinner` with placeholders in the title and the Details and Configuration slots,
  timed by the kit's `useSkeletonTiming`, announced through an always-mounted `LiveRegion`. The
  back control, section titles, mobile tabs and History stay rendered. Header actions render
  disabled while loading (the Active switch disabled and off) instead of being absent.
- **Field placeholders (lib).** New optional `isModelLoading` / `isSkillsLoading` props keep the
  model and skill field labels and show a placeholder value bar, each announced with its own label
  (`modelLoadingLabel`, `skillsLoadingLabel`).
- **Run history timing (lib).** `ScheduledTaskRunHistoryList` times its first-page skeleton with
  `useSkeletonTiming` under one `SkeletonShimmer`, with rows mirroring a run row's start (status
  icon, then timestamp), and announces a new `loadingLabel`, threaded
  through `ScheduledTaskHistorySection` (`historyLoadingLabel`), `ScheduledTaskDetailView`
  (`labels.historyLoadingLabel`) and `ScheduledTaskConversationHistorySection` (`loadingLabel`).
- **List skeleton (lib).** `ScheduledTasks` renders `skeletonCount` existing
  `ScheduledTaskCardSkeleton` cards under one shimmer on the first load instead of the `Spinner`;
  the status region announces `loadingAriaLabel` once the skeleton is drawn.
- **Crossfade and kit compliance (follow-up).** Every skeleton above crossfades into its content
  (`useSkeletonTiming` with `crossfade`) in a `relative`, unpadded slot: list cards, both title
  copies, Details and Configuration, the model and skill values, and the run history. The title
  bar takes a kit width of a slot sized to the title's 600px cap instead of a fixed 240px.
  `ScheduledTaskCardSkeleton` is rebuilt from kit tones and `SKELETON_*` sizes, and its colour API
  (`skeletonColor`, `ScheduledTaskCardSkeletonStyles`, `ScheduledTaskCardSkeletonColors`,
  `ScheduledTaskCardGrid.skeletonStyles`, `ScheduledTasksColors.skeletonColor`) is removed. History
  load-more rows sit under one shimmer. The list and detail announcements name what loads.
- **App wiring.** `ScheduledTaskDetailPage` passes the field loading flags, the new labels and the
  header callbacks while loading; `useScheduledTaskSkillPreview` exposes `isLoading`;
  `TaskHistorySection` passes the history loading label.

Every new prop and label is optional with an English default. The skeleton colour props listed
above are removed, as the loading-skeleton spec forbids a skeleton colour prop; a host that set
them drops them. The visible
behaviour change is that loading shows placeholders instead of a spinner, and the detail header
shows disabled actions while loading.

Alternatives considered: keeping the whole detail body in one skeleton until the task, model and
skills all resolve (simpler, but slower whenever the deployments list is cold — rejected after
review with the user); a spinner inside the model field (violates "one primary indicator").

## Non-goals

- `ScheduledTaskEditPage` form loading, and the conversation banner (which already has a skeleton).
- A shimmer on the list's load-more placeholder cards: they trail the loaded cards inside one grid
  to fill its last row, and one shimmer box cannot cover only those cells, so they are static.
- Removing the header shift when a loaded task turns out completed, deleted or without consent.

## Capabilities

### Modified Capabilities

- `scheduled-task-detail-page`: task loading skeleton, header actions disabled while loading,
  field placeholders, timed run-history skeleton.
- `scheduled-tasks-page-ui`: first-load placeholder cards instead of a spinner.

## Impact

- **Lib:** `libs/scheduled-tasks` — new internal `ScheduledTaskDetailSkeleton/` compositions,
  `constants/loading-labels.ts`, optional props/labels on the detail view, sections, run history
  list and list page; README. The closest existing model is `ExtensionsSection`
  (`libs/settings-panel/src/components/ExtensionsSection/ExtensionsSection.tsx`).
- **Host boundary:** loading state comes from the app (`ScheduledTaskDetailPage`, the deployments
  context, skill metadata hooks) as booleans; the lib reads no context, route or API.
- **App:** `ScheduledTaskDetailPage`, `useScheduledTaskSkillPreview`, `TaskHistorySection`, specs.
- **i18n:** five new keys — `scheduledTasks.list.loadingLabel`, `scheduledTasks.detail.loadingLabel`,
  `scheduledTasks.detail.historyLoadingLabel`,
  `scheduledTasks.detail.modelLoadingLabel`, `scheduledTasks.detail.skillsLoadingLabel`.
- **Bundle:** no new dependency; the skeleton primitives come from `@epam/ai-dial-ui-kit`, which the lib already depends on.
- **Rollback:** revert the change; no data or API contract is involved.

## Acceptance criteria

- No `Spinner` renders for the list's or the detail page's first load; placeholders render in the
  data slots, and a load faster than the kit delay draws nothing.
- Empty, error and content states wait for a drawn skeleton's minimum display time.
- Loading is announced once the skeleton is drawn, through a region mounted beforehand; the model
  and skill placeholders announce distinct labels.
- Header actions are present and disabled while loading, absent after a failed load.
- History already on screen does not fade when the task arrives.
- `npm run verify:changed`, `npm run validate:docs` and `npm run validate:specs` pass.
