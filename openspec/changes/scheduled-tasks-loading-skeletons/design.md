## Context

Both Scheduled Tasks surfaces showed a `Spinner` for their first load. The kit ships `Skeleton`,
`SkeletonShimmer`, `useSkeletonTiming`, `SkeletonTone` and the `SKELETON_*` constants
(`@epam/ai-dial-ui-kit` 0.17), and `ExtensionsSection` in `libs/settings-panel` is the in-repo
reference for a timed skeleton in a lib.

## Decisions

### D1. One timing per independently loaded source

The detail view has four sources that settle at different times: the task, the deployments list
(model name), skill metadata and the runs. Each gets its own `useSkeletonTiming`: the view owns the
task timing; `ScheduledTaskDetailsSection` and `ScheduledTaskConfigurationSection` own the model and
skill field timings; `ScheduledTaskRunHistoryList` owns the first-page runs timing. A slow
deployments list can therefore show the field skeleton after the task skeleton — accepted, and
within the kit rules. Folding model and skills into the task skeleton was rejected because a cold
catalog would hold the whole page.

### D2. Skeleton compositions are internal

`ScheduledTaskTitleSkeleton`, `ScheduledTaskFieldsSkeleton` and `ScheduledTaskFieldValueSkeleton`
live in `libs/scheduled-tasks/src/components/ScheduledTaskDetailSkeleton/` and are not exported:
they only mirror this view's layout. They use kit tones and sizing constants only — no colour prop.
The title placeholder takes the title's typography class so its slot is at least one title line
high (`min-h-lh`).

### D3. Header actions render disabled while loading

At the user's request, Delete, Edit and Start now render while the task loads, disabled by the
view's `isLoading`, and the Active switch renders disabled and off while `isActive` is unknown. The
app decides which callbacks exist (`hasHeaderActions` in `ScheduledTaskDetailPage`): while loading,
or once loaded for a non-deleted task; Edit and Start now additionally need the scheduler consent.
A failed load renders none.

### D4. Announcements

- Task: an always-mounted `LiveRegion` in the view, text set only while `showSkeleton`.
- Model / skills: the field shimmer's own status region, each with its own label, so two fields
  resolving in parallel are not announced as the same generic "Loading".
- Runs: the list shimmer's status region with `loadingLabel`.
- List page: the page's existing status region returns `loadingAriaLabel` while `showSkeleton`, and
  nothing during the delay; the shimmer takes no label.

### D5. Reveal fade only on the task slots

`contentClassName` goes on the Details and Configuration content wrappers, never on the mobile tab
panel, because History may already be on screen when the task arrives. A mobile tab switch remounts
the panel's children while the class stays set, so the view clears the fade after the first tab
switch (`isRevealFadeDone`, reset during render when a new load starts).

### D6. List page reuses the card skeleton

The first load renders the existing `ScheduledTaskCardSkeleton` through `ScheduledTaskCardGrid`
under one `SkeletonShimmer`, so the first load and load-more show the same card shape and keep the
public `skeletonColor` API.

## Loading, empty and error states

Order is loading → error → empty → content in every surface; error, empty and no-results states
render only once `useSkeletonTiming` reports `showContent`.

## Host boundary

The lib receives booleans and translated strings only. The app derives them:
`isTaskLoading` (task fetch), `useScheduledTaskModelPreview().isLoading` for a task with a model,
`useScheduledTaskSkillPreview().isLoading`, and the runs hook's `isLoading`.

## Risks

- Header shift remains when a loaded task is completed, deleted or lacks consent (actions vanish).
- The Active switch shows "off" while its real state is unknown. The detail-page spec previously
  required "never an unchecked switch while the active state is unknown"; this change narrows that
  rule to after loading. A placeholder for the switch would keep the old rule; it needs a product
  decision.
- The desktop title placeholder bar may sit at the top of the title line: the title copy's
  visibility class overrides the shimmer's `flex` at desktop. Cosmetic; to check in a browser.
