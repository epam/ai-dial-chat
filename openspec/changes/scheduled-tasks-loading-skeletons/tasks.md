Slicing strategy: **vertical**. Each slice changes one lib surface and the `apps/chat` caller that
feeds it, and is verified on its own.

Architecture guard for every lib task: `libs/scheduled-tasks` gains no `/api` path, no generated
client or `server-api` import, no app context, no i18n, no route, no storage key and no feature
flag; loading state and strings arrive as props. Relative imports are extensionless.

## 1. Run history skeleton timing

- [x] 1.1 Add `loadingLabel?` to `ScheduledTaskRunHistoryListLabels`
      (`libs/scheduled-tasks/src/models/scheduled-task-run-history-list-props.ts`), with the
      English default `'Loading run history'` in `libs/scheduled-tasks/src/constants/loading-labels.ts`.
- [x] 1.2 In `libs/scheduled-tasks/src/components/ScheduledTaskRunHistoryList/ScheduledTaskRunHistoryList.tsx`,
      time the first-page skeleton (`isLoading` with no items) with `useSkeletonTiming`, render the
      rows under one `SkeletonShimmer` labelled only while `showSkeleton`, mirror a run row's start
      (status icon circle, then timestamp bar), use kit tones and sizes,
      and hold the error/empty states (and the polite error announcement) until it is gone.
- [x] 1.3 Thread the label: `historyLoadingLabel` in
      `libs/scheduled-tasks/src/models/scheduled-task-history-section-props.ts` and
      `ScheduledTaskHistorySection.tsx`; `loadingLabel` in
      `ScheduledTaskConversationHistorySection.tsx`.
- [x] 1.4 Tests in `ScheduledTaskRunHistoryList/tests/ScheduledTaskRunHistoryList.spec.tsx`:
      announcement after `SKELETON_DELAY_MS`, default label, empty state waits for
      `SKELETON_MIN_DURATION_MS`, no skeleton over loaded rows.
- [x] 1.5 App: `scheduledTasks.detail.historyLoadingLabel` in `apps/chat/src/i18n/locales/en.json`
      and `ScheduledTasksI18nKeys.DetailHistoryLoadingLabel`; pass it from
      `apps/chat/src/components/ConversationSourcesPanel/TaskHistorySection/TaskHistorySection.tsx`.

## 2. Detail view task skeleton

- [x] 2.1 Add `ScheduledTaskTitleSkeleton`, `ScheduledTaskFieldsSkeleton` and
      `ScheduledTaskFieldValueSkeleton` in
      `libs/scheduled-tasks/src/components/ScheduledTaskDetailSkeleton/` (kit primitives only,
      not exported from `src/index.ts`).
- [x] 2.2 In `ScheduledTaskDetailView.tsx`, replace the `Spinner` with `useSkeletonTiming(isLoading)`:
      title placeholders in both title copies, Details/Configuration placeholder slots, tabs and
      History kept, error gated on `showContent`, always-mounted `LiveRegion` announcing
      `labels.loadingAriaLabel` while `showSkeleton`.
- [x] 2.3 Header actions while loading: Delete/Edit/Start now disabled, Active switch rendered
      disabled and off while `isActive` is unknown.
- [x] 2.4 Reveal fade on the Details/Configuration content only — never the mobile tab panel —
      cleared after the first tab switch until the next load (`isRevealFadeDone`).
- [x] 2.5 Pass `labels.historyLoadingLabel` to the History section; update
      `libs/scheduled-tasks/src/models/scheduled-task-detail-view-props.ts` JSDoc.
- [x] 2.6 Tests in `ScheduledTaskDetailView/tests/ScheduledTaskDetailView.spec.tsx`: placeholders
      replace title and fields with section titles kept; announcement only after the delay through a
      region mounted before; disabled header actions; content and error wait for the minimum
      duration; mobile tabs usable; History not faded when the task arrives on the History tab;
      only task sections fade; history skeleton replaces list and empty state.
- [x] 2.7 App: in `apps/chat/src/pages/ScheduledTaskDetailPage/ScheduledTaskDetailPage.tsx`, pass
      the header callbacks while loading (`hasHeaderActions`) and the history label; update
      `ScheduledTaskDetailPage.spec.tsx` (callbacks while loading, consent rule, none on error,
      Start now clicks wait for the loaded task).

## 3. Model and skill field placeholders

- [x] 3.1 `isModelLoading` + `loadingLabel` on `ScheduledTaskDetailsSection`, `isSkillsLoading` +
      `loadingLabel` on `ScheduledTaskConfigurationSection`, each with its own timing and
      `ScheduledTaskFieldValueSkeleton`; field label stays real.
- [x] 3.2 `isModelLoading`, `isSkillsLoading`, `labels.modelLoadingLabel` and
      `labels.skillsLoadingLabel` on `ScheduledTaskDetailView`, forwarded to the sections; English
      defaults `'Loading model or agent'` / `'Loading skills'` in `constants/loading-labels.ts`.
- [x] 3.3 Tests: model placeholder announces its own label and gives way to the value; skill label
      stays while loading; model and skills announce distinct labels together.
- [x] 3.4 App: `useScheduledTaskSkillPreview` returns `isLoading`; the page passes
      `isModelLoading` (catalog loading for a task with a model) and `isSkillsLoading`, plus
      `scheduledTasks.detail.modelLoadingLabel` / `skillsLoadingLabel` (`en.json`, enum members);
      page spec asserts `isModelLoading`.

## 4. List page first-load skeleton

- [x] 4.1 In `libs/scheduled-tasks/src/components/ScheduledTasks/ScheduledTasks.tsx`, render
      `skeletonCount` `ScheduledTaskCardSkeleton` cards through `ScheduledTaskCardGrid` under one
      `SkeletonShimmer` on `useSkeletonTiming(isLoading)`; status region announces
      `loadingAriaLabel` (default from `constants/loading-labels.ts`) only while the skeleton is
      drawn; error/empty/no-results wait. (The memoised `skeletonStyles` this task first added was
      removed with the skeleton colour API in 6.3.)
- [x] 4.2 Update `libs/scheduled-tasks/src/models/scheduled-tasks-props.ts` JSDoc.
- [x] 4.3 Tests in `ScheduledTasks/tests/ScheduledTasks.spec.tsx`: placeholder cards and no spinner;
      announcement after the delay through a pre-mounted region; empty state waits; first load with
      load-more shows only the first-load cards.

## 5. Docs and verification

- [x] 5.1 Update `libs/scheduled-tasks/README.md` (`ScheduledTasks`, `ScheduledTaskDetailView`,
      `ScheduledTaskConversationHistorySection` loading behaviour and labels).
- [x] 5.2 Delta specs for `scheduled-task-detail-page` and `scheduled-tasks-page-ui` in this change;
      main specs stay unchanged until archive.
- [x] 5.3 Verification: `npm run verify:changed`, `npm run validate:docs`, `npm run validate:specs`.
      Typecheck, lint and tests pass for `@epam/ai-dial-scheduled-tasks` and `@epam/chat`; the
      affected-lint failure in `libs/conversation-panel` (`ConversationList.spec.tsx` importing
      `tools/testing/skeleton.mjs` by relative path) comes from separate, uncommitted work.

## 6. Crossfade and kit compliance

- [x] 6.1 Crossfade every skeleton into its content in a `relative`, unpadded slot, the reveal on
      the content: `ScheduledTasks` content slot, both title copies, Details and Configuration,
      the model and skill values (only with a name to show) and `ScheduledTaskRunHistoryList`.
- [x] 6.2 Title bar: `SKELETON_BAR_WIDTHS[0]` of a slot sized to the title's 600px cap while the
      title is unknown, instead of `TITLE_BAR_WIDTH = 240`.
- [x] 6.3 Rebuild `ScheduledTaskCardSkeleton` from kit tones and `SKELETON_*` sizes (static bars,
      `index` cycles the title width); remove the skeleton colour API and its README/tests.
- [x] 6.4 History load-more rows: one `aria-hidden` list item under one `SkeletonShimmer`.
- [x] 6.5 App: name the list and detail announcements (`scheduledTasks.list.loadingLabel`,
      `scheduledTasks.detail.loadingLabel`) instead of the generic loading key.
- [x] 6.6 Tests: crossfade overlap on the list, the detail view, the model value and the run list;
      one shimmer for load-more rows; card skeleton tones; app labels.

## 7. Review fixes

- [x] 7.1 `ScheduledTasks`: keep the scroll sentinel in a callback ref held in state, so the
      infinite-scroll effect runs when the sentinel mounts after a drawn first-load skeleton;
      regression test in the "scroll sentinel" describe of `ScheduledTasks.spec.tsx`.
- [x] 7.2 `ScheduledTaskDetailView`: the task status region announces `labels.errorLabel` once the
      page-level error is shown, and the visible message is `aria-hidden`; tests for a drawn and a
      fast failure, each in the region mounted before it.
- [x] 7.3 `ScheduledTaskRunHistoryList`: alternate the skeleton rows' timestamp bar between
      `SkeletonTone.Sunken` and `SkeletonTone.Base`.
- [x] 7.4 `ScheduledTaskRunHistoryList`: time the load-more rows with their own
      `useSkeletonTiming(isLoadingMore)`, mounted on `showPlaceholder` with `placeholderClassName`;
      tests for a fast and a slow load-more.
- [x] 7.5 Specs use the shared helpers in `tools/testing/skeleton.mjs`
      (`expectDrawnSkeletonLifecycle`, `expectFastLoadWithoutSkeleton`,
      `getSkeletonRevealClassName`) for the list, the detail view, the run history and the model
      field, and the real kit `Skeleton` instead of a stub.

- [x] 7.6 `ScheduledTasks`: time the load-more cards and `labels.loadingMoreLabel` with their own
      `useSkeletonTiming(isLoadingMore)`, the cards mounted with its `placeholderClassName` through
      the new `ScheduledTaskCardGrid` `trailingSkeletonClassName` and `ScheduledTaskCardSkeleton`
      `className`; tests in the "load-more timing" describe of `ScheduledTasks.spec.tsx`.
- [x] 7.7 `ScheduledTaskDetailView`: hold the shown page-level error over a retry's show delay,
      so a fast failure keeps the same error block and focused Retry, and return focus to Retry when
      a retry fails after a drawn skeleton; tests for a fast failure, a drawn failure and a fast
      success.
- [x] 7.8 `ScheduledTaskFieldsSkeleton`: a multi-line value is a paragraph that starts at the widest
      bar and narrows (`getFieldValueLineWidth` in `libs/scheduled-tasks/src/utils/skeleton.ts`),
      its lines alternating `SkeletonTone.Sunken` and `SkeletonTone.Base`.
