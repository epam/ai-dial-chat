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

A History load-more is a source of its own too: its placeholder rows take a second
`useSkeletonTiming(isLoadingMore)` in `ScheduledTaskRunHistoryList`, mounted invisibly from the
"Show more" click and drawn only after the kit's delay. Once drawn they keep the kit's minimum
display time, so the newly loaded runs append above them for the rest of it; holding the new runs
back would need the list to track which items a page added, for no gain over the short overlap.
Nothing replaces the rows, so they leave without a crossfade. The footer's "Loading more…"
announcement stays immediate: it answers the button press, like the button's disabled state.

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

- Task: an always-mounted `LiveRegion` in the view, text set only while `showSkeleton`, then to
  `labels.errorLabel` once the page-level error is shown; the visible error `<p>` is `aria-hidden`,
  as in `ScheduledTaskRunHistoryList`, so the failure is heard once.
- Model / skills: the field shimmer's own status region, each with its own label, so two fields
  resolving in parallel are not announced as the same generic "Loading".
- Runs: the list shimmer's status region with `loadingLabel`.
- List page: the page's existing status region returns `loadingAriaLabel` while `showSkeleton`, and
  nothing during the delay; the shimmer takes no label.

### D5. Reveal fade only on the task slots (title included)

`contentClassName` goes on the Details and Configuration content wrappers, never on the mobile tab
panel, because History may already be on screen when the task arrives. A mobile tab switch remounts
the panel's children while the class stays set, so the view clears the fade after the first tab
switch (`isRevealFadeDone`, reset during render when a new load starts).

### D6. List page reuses the card skeleton, rebuilt from the kit

The first load renders the existing `ScheduledTaskCardSkeleton` through `ScheduledTaskCardGrid`
under one `SkeletonShimmer`, so the first load and load-more show the same card shape. The card
skeleton is built from kit tones and `SKELETON_*` sizes with static bars, and its former
`skeletonColor` API is removed, because the loading-skeleton spec forbids a skeleton colour prop. Load-more cards stay inside the grid to fill its last row;
one shimmer cannot cover only those cells, so they are drawn static.

### D7. Crossfade in one slot per skeleton

Every skeleton and its content are sibling conditionals in a `relative` slot with no padding of
its own, timed with `useSkeletonTiming(…, { crossfade: true })`, and the reveal class sits on the
content: the list content wrapper, each title heading, the Details and Configuration content
wrappers, the model and skill values, and the run list. The model and skill values crossfade only
when they have a name to show; otherwise the placeholder goes at once. The page-level error
replaces the whole body, so the task placeholders do not fade over it. The title slot takes the
title's 600px cap while the title is unknown, so the bar can take the kit's shortest width share
instead of a fixed 240px; a loaded title sizes the slot to its text again.

## Loading, empty and error states

Order is loading → error → empty → content in every surface; error, empty and no-results states
render only once `useSkeletonTiming` reports `showContent`.

Because the loaded list waits for `showContent`, so does the list page's scroll sentinel. It is a
callback ref kept in state, so the infinite-scroll effect runs again when it mounts — after a
drawn skeleton, `isLoading` has already turned `false` by then and no other dependency changes.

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
- Resolved by the follow-up (the visibility class now sits on the title slot, not the shimmer):
  the desktop title placeholder bar may sit at the top of the title line: the title copy's
  visibility class overrides the shimmer's `flex` at desktop. Cosmetic; to check in a browser.
