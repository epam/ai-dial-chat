## ADDED Requirements

### Requirement: Detail page shows a skeleton while the task loads

While `getScheduledTask` is in flight, `ScheduledTaskDetailView` (`isLoading`) SHALL replace only the task's own data with kit skeleton placeholders, each in the slot its content takes: a title bar in both title copies, four label-and-value placeholder fields in Details, and a label with paragraph lines in Configuration (`libs/scheduled-tasks/src/components/ScheduledTaskDetailSkeleton/`). The back control, section titles, the mobile/tablet tab row and the History panel SHALL stay rendered and usable, and no spinner SHALL render for this load. Timing SHALL come from the kit's `useSkeletonTiming`: a load that ends within the kit's delay draws nothing (the placeholders hold the space invisibly), a drawn skeleton stays for the kit's minimum display time, and the page-level error and the content wait until it is gone. An always-mounted polite status region SHALL announce `labels.loadingAriaLabel` only from the moment the skeleton is drawn, and `labels.errorLabel` once the page-level error is shown, whether or not a skeleton was drawn first; the visible error message SHALL be `aria-hidden`, so the error is read once. After the task arrives, while the deployments list still resolves the task's model (`isModelLoading`) or the skill metadata is still loading (`isSkillsLoading`), the matching field SHALL keep its label and show a placeholder value bar, timed the same way, instead of being hidden; each field SHALL announce its own label (`labels.modelLoadingLabel` / `labels.skillsLoadingLabel`), never the task loading label, so two fields resolving in parallel are told apart. When a drawn skeleton gives way to the content, the skeleton SHALL crossfade into it (`useSkeletonTiming` with `crossfade`): in each title slot, the Details and Configuration slots and the model and skill value slots, the skeleton and the content are sibling conditionals in a `relative` slot with no padding of its own, and the reveal class sits on the content (the title heading, the section content wrapper, the field value), never on the slot. A model or skill placeholder with no name to show once loaded is removed at once. Only the title and the Details and Configuration content SHALL fade in; the History panel, which loads on its own and may already be on screen, SHALL NOT fade, and switching a mobile tab SHALL NOT replay the fade. The title placeholder bar SHALL take the kit's shortest `SKELETON_BAR_WIDTHS` share of its slot, which the view widens to the title's 600px cap while the title is unknown; a loaded title sizes the slot to its text again, so the Deleted badge stays beside it.

The page state lives in `ScheduledTaskDetailPage` (`apps/chat/src/pages/ScheduledTaskDetailPage/ScheduledTaskDetailPage.tsx`): `isLoading` is the task fetch, `isModelLoading` is `useScheduledTaskModelPreview`'s catalog loading for a task that names a model, and `isSkillsLoading` is `useScheduledTaskSkillPreview`'s pending skill metadata. The lib only renders what it is given. Strings: the app passes `t()` values for the translation keys `scheduledTasks.detail.historyLoadingLabel` ("Loading run history"), `scheduledTasks.detail.modelLoadingLabel` ("Loading model or agent") and `scheduledTasks.detail.skillsLoadingLabel` ("Loading skills"); and the task label is the translation key `scheduledTasks.detail.loadingLabel` ("Loading scheduled task"). The lib carries the same English defaults. RTL: placeholders use logical layout only and contain no directional icon. Not gated by `ENABLED_FEATURES` beyond the existing `scheduledTasksEnabled` flag.

#### Scenario: Task loading shows placeholders, not a spinner

- **WHEN** `getScheduledTask` is still in flight and the kit's skeleton delay has passed
- **THEN** the title and the Details and Configuration fields render as placeholder bars, the section titles and tab row stay rendered, no spinner renders, and the status region announces the loading label

#### Scenario: The task skeleton crossfades into the content

- **WHEN** the task arrives after its skeleton was drawn and the minimum display time ends
- **THEN** both title copies and the Details and Configuration content are rendered while their placeholders fade out over them for `SKELETON_REVEAL_DURATION_MS`, and the placeholders are then removed

#### Scenario: A fast load draws no skeleton

- **WHEN** `getScheduledTask` resolves within the kit's skeleton delay
- **THEN** no placeholder is ever drawn and nothing is announced; the content replaces the invisible placeholders without a reveal fade

#### Scenario: A failed task load is announced

- **WHEN** `getScheduledTask` fails, after a drawn skeleton has met its minimum display time or within the kit's skeleton delay
- **THEN** the status region that was mounted before the failure announces `labels.errorLabel`, and the visible error message beside the retry action is hidden from assistive technology

#### Scenario: Model name resolving after the task arrives

- **WHEN** the task has loaded but the deployments list is still loading
- **THEN** the "Model or Agent" field keeps its label and shows a placeholder value bar until the display name resolves, announced as "Loading model or agent"

#### Scenario: Model and skills resolving together are announced apart

- **WHEN** the task has loaded and both the model display name and the skill metadata are still pending past the skeleton delay
- **THEN** the two placeholders announce "Loading model or agent" and "Loading skills", and the task loading label is not announced again

#### Scenario: History already on screen does not fade back in

- **WHEN** on mobile the History tab is open, its runs are on screen, and the task skeleton then gives way to the content
- **THEN** the History runs stay on screen without a reveal fade, and later tab switches show Details and Configuration without replaying it

## RENAMED Requirements

FROM: ### Requirement: Detail page header shows back navigation and title, plus Active/Delete/Edit actions once loaded
TO: ### Requirement: Detail page header shows back navigation and title, plus Active/Delete/Edit actions

## MODIFIED Requirements

### Requirement: Detail page header shows back navigation and title, plus Active/Delete/Edit actions

The detail page header SHALL render a back-navigation control and the task's `displayName` as its title on the start side. The title SHALL ellipsize instead of stretching the header: capped at 600px on every breakpoint (phones never reach the cap and truncate at the row edge; tablets and the desktop header stop the line at 600px), shrinking below the cap on narrower viewports, and rendering its text through the kit's `EllipsisTooltip` (`@epam/ai-dial-ui-kit`) so the full name appears in a tooltip only when actually clipped and remains the heading's accessible name while clipped. Exactly one copy of the title is visible at any width — inline in the header at the desktop breakpoint, in a standalone row below it on mobile/tablet. Activating the back control SHALL navigate to `ROUTES.ScheduledTasks`. Once the task has loaded successfully and `task.isDeleted` is not `true`, the header SHALL additionally render, on the inline-end side, in this order:

1. an **Active** switch (`Switch` from `@epam/ai-dial-ui-kit`) with a visible localized "Active" label, rendered when `isActive !== undefined` on the loaded task, and rendered disabled and off while the task is still loading; once loading has ended, never an unchecked switch while the active state is unknown;
2. a destructive **Delete** action (`GhostButton` from `@epam/ai-dial-ui-kit` with `variant={ButtonVariant.Danger}`, a leading `IconTrashX` marked `aria-hidden`, and a visible localized "Delete" label). Activating Delete SHALL open the confirmation dialog described in the "Delete confirmation dialog gates the delete request" requirement — it SHALL NOT call any API directly;
3. a `NeutralButton` (`@epam/ai-dial-ui-kit`) with a pencil icon (`IconPencilMinus` from `@tabler/icons-react`) and a localized "Edit" label, rendered only when the route-scoped offline-credentials status check does not report `schedulerServiceConsent: 'signed_out'`. Activating Edit SHALL navigate to `getScheduledTaskEditRoute(scheduleId)` for the task currently being viewed;
4. a localized **Start now** button with a decorative play icon, invoking the manual-run action described above.

When `task.isDeleted` is `true`, the header SHALL render none of the Active switch, Delete action, Edit button, or Start now button — only the back control, title, and the read-only deleted-state indicator described in the "Soft-deleted task renders as a read-only deleted state" requirement. The header SHALL render a localized Start now button after Edit as specified by the manual-run requirements. While the task is loading, the Active switch (off), Delete action, Edit button, and Start now button SHALL render disabled rather than absent, instead of appearing only once the task arrives — subject to the same consent rule for Edit and Start now; once the load fails, none of them SHALL render. While a delete request is in flight (`isDeleting` is `true`), the Active switch, Delete action, Edit button, and Start now button SHALL all render disabled rather than absent. The Edit button and the Start now button SHALL also not render while `schedulerServiceConsent` is `signed_out` — an absent consent makes editing and starting pointless (the BFF rejects each with `scheduledTaskAdminConsentRequired`), and hiding the affordances matches the list page's withdrawn "New task" button. While the consent is `signed_out`, the Active switch of a paused task (`isActive: false`) SHALL render disabled with no reason label of its own — just the disabled control (the limited-access reason label is a product decision not to render), while an active task's switch stays enabled — pausing and deleting still work (the BFF checks consent on neither), so a user can always stop, remove, or inspect a schedule. A `schedulerServiceConsent` of `signed_in` or `unknown` (including a not-yet-resolved check, which the page treats as fail-open) changes nothing.

#### Scenario: Back control returns to the list

- **WHEN** the user activates the back control on the detail page
- **THEN** the app navigates to `ROUTES.ScheduledTasks`

#### Scenario: Header shows back, title, Active switch, Delete, and Edit in order once the task has loaded

- **WHEN** the detail page renders with a successfully loaded, non-deleted task whose `isActive` is defined and `schedulerServiceConsent` is `signed_in` or `unknown`
- **THEN** the header contains a back control and the task's `displayName` on the start side, and on the end side — in order — the Active switch, a destructive Delete action with a visible "Delete" label, and a `NeutralButton` with `IconPencilMinus` and a localized "Edit" label

#### Scenario: Long title ellipsizes with a tooltip instead of stretching the header

- **WHEN** the loaded task's `displayName` is longer than the title's 600px cap (or longer than the width remaining in a narrower header)
- **THEN** the title renders on one line with an ellipsis, the action buttons stay in place, and hovering the clipped title shows the full name in a tooltip — while a title that fits its line shows no tooltip

#### Scenario: Header actions are disabled while loading

- **WHEN** the detail page is still fetching the task and `schedulerServiceConsent` is `signed_in` or `unknown`
- **THEN** the header renders the Active switch (off), the Delete action, the Edit button, and the Start now button, all disabled

#### Scenario: Header actions are absent after a failed load

- **WHEN** the task fetch has failed
- **THEN** the header does not render the Edit button, the Active switch, the Delete action, or the Start now button

#### Scenario: Revoked consent hides the Edit and Start now buttons and disables a paused task's Active switch

- **WHEN** the status check reports `schedulerServiceConsent: 'signed_out'` and the loaded task is not deleted
- **THEN** the header renders the Delete action as before, no Edit button and no Start now button render, and the Active switch renders disabled with no reason label while the task is paused — while the task is active, the Active switch stays enabled for pausing

#### Scenario: Not-yet-resolved consent keeps the Edit button

- **WHEN** the route's status check has not yet resolved (the fail-open window) and the task has loaded
- **THEN** the Edit button renders as before until the check resolves to `signed_out`

#### Scenario: Activating Edit navigates to the edit route for the current task

- **WHEN** the user activates the Edit button while viewing `/scheduled-tasks/sched_123`
- **THEN** the app navigates to `getScheduledTaskEditRoute('sched_123')`, which resolves to `/scheduled-tasks/sched_123/edit`

#### Scenario: Edit button is keyboard accessible

- **WHEN** a keyboard user tabs to the Edit button and presses Enter or Space
- **THEN** the same navigation occurs as with a pointer click, and the button exposes an accessible name of "Edit" (or the localized equivalent)

#### Scenario: Activating Delete opens the confirmation dialog without calling the API

- **WHEN** the user activates the Delete action
- **THEN** the confirmation dialog opens and no `deleteScheduledTask` call is made

#### Scenario: Header actions are disabled, not removed, while a delete is in flight

- **WHEN** `isDeleting` is `true`
- **THEN** the Active switch, Delete action, and Edit button all render in a disabled state and none of their activation handlers fire

#### Scenario: Deleted task header shows only back, title, and the deleted indicator

- **WHEN** the loaded task has `isDeleted: true`
- **THEN** the header shows the back control, the title, and the deleted-state indicator, and none of the Active switch, Delete action, or Edit button render

#### Scenario: Start now follows Edit

- **WHEN** the loaded task is not deleted, `schedulerServiceConsent` is `signed_in` or `unknown`, and the host supplies the start action
- **THEN** the header displays Start now after Edit, with eligibility and pending behavior defined by the manual-run requirements

#### Scenario: Start now is disabled while loading

- **WHEN** task details are loading
- **THEN** Start now renders disabled along with the other header actions

#### Scenario: Start now is absent on load failure or deletion

- **WHEN** task details failed to load or the task is soft-deleted
- **THEN** Start now is absent along with the other unavailable task actions

### Requirement: History rows show skeleton loading, status icon, timestamp, and duration

While the initial runs page is loading (`isLoading === true`, no items yet), the History panel SHALL render exactly 6 skeleton run rows under one kit `SkeletonShimmer`, timed by the kit's `useSkeletonTiming` (nothing drawn within its delay, a drawn skeleton kept for its minimum display time, the empty and error states held until it is gone), announcing the run list's `loadingLabel` (`scheduledTasks.detail.historyLoadingLabel` translation key, English default "Loading run history") through the shimmer's status region once drawn, and crossfading into the runs, the empty state or the error in one `relative`, unpadded slot. While a subsequent page is loading (`isLoadingMore === true`), the History panel SHALL render exactly 6 skeleton run rows appended below the already-loaded rows, as one `aria-hidden` list item holding the rows under one `SkeletonShimmer`, so the list keeps `listitem` children and the region one motion source. These rows SHALL take their own `useSkeletonTiming`: they are mounted invisibly from the start of the request, so they hold their space, are drawn only once the request outlasts the kit's delay, and once drawn stay for the kit's minimum display time while the newly loaded runs append above them; they are then removed without a crossfade, because nothing replaces them. Each skeleton row mirrors a run row's start — a status-icon circle, then a timestamp bar whose width cycles through `SKELETON_BAR_WIDTHS` — and consecutive rows SHALL alternate the bar between `SkeletonTone.Sunken` and `SkeletonTone.Base`.

Each loaded run row SHALL show:

- a human-readable relative or absolute timestamp derived from `startTime` (e.g. "today at 9:01 AM", "Jul 17 at 9:01 AM");
- a duration (e.g. `(45s)`, `(1m 39s)`, `(1h 2m 3s)`) after the timestamp, in the secondary text color, when `durationSeconds` is present or can be derived from `startTime`/`endTime`;
- a status icon at the row start: a spinner for `InProgress`, a grey check for `Success`, a red circle-X for `Error`, and a visually distinct treatment for `Missed`.

Status icons SHALL be marked `aria-hidden`. Each row's accessible name SHALL include both the status and the timestamp, so the status does not depend on icon color or shape alone.

A row is interactive when its run has a non-empty `conversationId`, the page supplies `onRunClick`, and it is not an expandable error row (see below). An interactive row SHALL render as a native `<button type="button">` nested inside the row's `<li>`, so the list keeps its `listitem` children. It SHALL be activatable by click, Enter or Space, use `cursor-pointer`, and call `onRunClick` with that run on activation.

A row whose run has no `conversationId`, and which is not an expandable error row, SHALL render as a non-interactive row whether or not `onRunClick` is supplied. It has no button, no `tabIndex` and no pointer cursor. Clicking it or pressing a key on it SHALL have no effect and SHALL NOT call `onRunClick`.

Activating an interactive row SHALL NOT navigate from within `libs/scheduled-tasks`. Only the host-supplied `onRunClick` callback fires.

**Row states.** `ScheduledTaskRunHistoryList` (`libs/scheduled-tasks/src/components/ScheduledTaskRunHistoryList/ScheduledTaskRunHistoryList.tsx`) SHALL render each row as a full-width rounded pill with the states below. Every color is read through a `var(--strhl-*, fallback)` custom property in its `.module.scss`.

- **Default**: no background. The timestamp uses `typography.runTimestampClassName` (default `'dial-small-paragraph-text'`).
- **Hover**: every interactive row, navigable or expandable, SHALL tint to `rowHoverBackground` (default `--bg-control-accent-alpha-hover-subtle`). `:focus-visible` SHALL apply the same tint plus the `rowFocusOutline` outline. Static rows SHALL NOT change on hover.
- **Selected**: the row whose `id` equals `currentRunId` keeps the existing `currentRunBackground` highlight and `aria-current="true"`. Hovering it SHALL still look different from the highlight.
- **Not read**: when `isUnread` is `true`, the timestamp uses `typography.runTimestampUnreadClassName` (default `'dial-small-paragraph-semi-text'`) and the end slot shows the unread dot (see below).
- **Error**: an `Error` run shows the red circle-X status icon. When the row is expandable, the end slot shows a chevron.
- **Expanded**: an expanded error row's header SHALL use `rowExpandedBackground` (default `--bg-control-accent-alpha-active`, the same token as the Selected highlight, as in the design).

**End slot.** Every row SHALL reserve a fixed `size-3` slot at its inline end, so timestamps keep the same width across rows. The slot SHALL show, in order of precedence:

1. the chevron, on an expandable error row;
2. otherwise the unread dot, when `isUnread` is `true`: a `size-[5.33px] rounded-full` disk filled with `var(--strhl-unread-dot, var(--text-accent, #1d4ed8))`, marked `aria-hidden`;
3. otherwise nothing.

An expandable error row that is also unread SHALL keep the semibold timestamp and the unread suffix in its accessible name, but SHALL NOT draw the dot.

**Accessible name.** A row's accessible name is its status label, timestamp and duration, joined by spaces. Per the ARIA accessible-name algorithm, this name overrides all descendant text. So the unread state MUST be added by appending `unreadIndicatorLabel` (default `'Unread'`) to that name, and the current-run state by appending `currentRunLabel`, each after a ` — ` separator. A nested `sr-only` span would not be heard. When `item.isUnread` is `false` or omitted, no dot renders and the name has no unread suffix. `errorText` SHALL NOT be part of any row's accessible name.

**Expandable failed runs.** A row SHALL be expandable exactly when `status === ScheduledTaskRunStatus.Error` and `errorText` is a non-empty string. An `Error` row without `errorText` follows the interactive/non-interactive rules above and shows no chevron.

An expandable row SHALL render as a native `<button type="button">` disclosure header followed by its details region. The kit 2.0 `Accordion` is not used, because its caret glyph and content spacing cannot be set to the design (see the change's design.md, D1). `ScheduledTaskRunHistoryList` SHALL control the row from component-local state: a `Set` of expanded run ids, with no context, no host state and no persistence. Rows start collapsed.

- **Toggling.** Clicking the header, or pressing Enter or Space while it is focused, SHALL toggle the row. The header SHALL expose `aria-expanded` and an `aria-controls` that points at the details region, which is a `role="region"` element labelled by the header. The header's accessible name SHALL be the row's accessible name above, set as its `aria-label`. Its chevron SHALL point down when collapsed and up when expanded. Toggling SHALL NOT call `onRunClick`, SHALL NOT mark the run viewed, and SHALL NOT move focus.
- **Details text.** The details region SHALL show `errorText` under the header, starting at the same edge as the timestamp. It uses `typography.errorDetailsClassName` (default `'dial-tiny-text'`) and `colors.errorDetailsTextColor` (default `var(--text-secondary, #57647a)`). It SHALL keep line breaks and wrap long unbroken strings (`whitespace-pre-wrap wrap-break-word`), so it never widens the row or the History card.
- **Collapsed and animation.** While collapsed, the region SHALL stay mounted and `inert`. Its text and any control inside are then out of the tab order and the accessibility tree. Opening and closing SHALL animate the region's height, moving the rows below by no more than the region's own height. Under `prefers-reduced-motion: reduce` it SHALL open and close instantly.
- **Open conversation link.** When the expandable run also has a non-empty `conversationId` and the host supplies `onRunClick`, the region SHALL also show a kit `LinkButton` labelled `labels.openConversationLabel` (default `'Open conversation'`). Each activation SHALL call `onRunClick` with the run exactly once. Without a `conversationId`, or without `onRunClick`, no link renders.
- **Tooltip removed.** The former hover/focus `Tooltip` on the error status icon SHALL be removed. No status icon is focusable.
- **Stability.** Expanded state SHALL survive "Show more" pages and re-renders with the same run ids. When a run id leaves `items`, that row simply stops rendering.

**Label wiring.** `ScheduledTaskHistorySection`, `ScheduledTaskDetailView` and `ScheduledTaskConversationHistorySection` SHALL pass `labels.openConversationLabel` through unchanged. The chat app SHALL fill it with `t(ScheduledTasksI18nKeys.DetailHistoryOpenConversationLabel)` in both `apps/chat/src/pages/ScheduledTaskDetailPage/ScheduledTaskDetailPage.tsx` and `apps/chat/src/components/ConversationSourcesPanel/TaskHistorySection/TaskHistorySection.tsx`. The i18n key is `scheduledTasks.detail.historyOpenConversationLabel`, English "Open conversation".

**RTL, accessibility, gating.**

- RTL: the row uses logical padding and `text-start`, and the end slot follows `dir`. The chevron is a vertical expand/collapse glyph and SHALL NOT be mirrored.
- Accessibility: focus-visible SHALL match hover plus an outline (WCAG 2.4.7). Fallback colors SHALL meet the repository AAA target for the timestamp text.
- Memoisation: none required, beyond keeping row-render callbacks stable enough that toggling one row does not remount the others.
- Gating and telemetry: no `ENABLED_FEATURES` key beyond the existing Scheduled Tasks gate, and no telemetry.

**Duration format.** The host SHALL format the duration with `formatRunDuration` (`apps/chat/src/utils/map-scheduled-task-run-dto.ts`) and pass the result to `libs/scheduled-tasks` as the pre-formatted `ScheduledTaskRunItem.durationLabel`. The lib SHALL NOT format durations.

`formatRunDuration` SHALL split `durationSeconds` into whole hours (`Math.floor(s / 3600)`), minutes (`Math.floor((s % 3600) / 60)`) and seconds (`s % 60`). It SHALL render each non-zero unit, largest first, through its own translation key:

- `scheduledTasks.detail.historyDurationHours` (`{{count}}h`)
- `scheduledTasks.detail.historyDurationMinutes` (`{{count}}m`)
- `scheduledTasks.detail.historyDurationSeconds` (`{{count}}s`)

It SHALL join the rendered units with a single space and wrap them with the translation key `scheduledTasks.detail.historyDurationSuffix` (`({{duration}})`). A `durationSeconds` of `0` SHALL render `(0s)`. A duration of 24 hours or more SHALL stay in hours; there is no days unit. No unit letter SHALL be hard-coded outside `apps/chat/src/i18n/locales/en.json`.

The scheduled-task conversation banner's timestamp SHALL use the same format, because `formatRunTimestamp` builds its suffix with `formatRunDuration`. The duration is plain text in the row's existing duration slot, so it adds no RTL impact beyond the row's own. It sits behind no `ENABLED_FEATURES` gate other than the one that already guards Scheduled Tasks.

When `item.isUnread` is `true`, the row SHALL additionally render the shared unread-dot treatment (a reserved `size-3` slot immediately before the timestamp, a `size-[5.33px] rounded-full` disk filled with `var(--text-accent, #1d4ed8)` by default — overridable via an `unreadDotColor` style — marked `aria-hidden`) so timestamps stay aligned across unread and read rows. Because the row's own `aria-label` (built from the status label and timestamp per the requirement above) overrides all descendant text per the ARIA accessible-name algorithm, the unread state MUST be conveyed by appending the row's `unreadIndicatorLabel` to that same `aria-label` — not by a nested `sr-only` span, which an ancestor `aria-label` renders unreachable to assistive technology. When `item.isUnread` is `false` or omitted, no dot renders and the accessible name carries no unread suffix.

#### Scenario: Initial load shows 6 skeleton rows

- **WHEN** the History panel is in its initial load (`isLoading === true`, no items yet)
- **THEN** exactly 6 skeleton run rows render inside one `aria-busy` shimmer that hides them from assistive technology

#### Scenario: Load-more shows 6 skeleton rows below existing rows

- **WHEN** `isLoadingMore` becomes `true` after the user activates the "Show more" button and the request outlasts the kit's skeleton delay
- **THEN** exactly 6 skeleton run rows are drawn below the already-loaded rows, inside one `aria-hidden="true"` list item under one shimmer, and once the request resolves the newly appended real rows render above them while they stay for the rest of the kit's minimum display time, then disappear

#### Scenario: A fast load-more draws no skeleton rows

- **WHEN** the next runs page resolves within the kit's skeleton delay
- **THEN** the load-more rows are never drawn — they hold their space invisibly until the new runs replace them

#### Scenario: Skeleton rows alternate dark and light

- **WHEN** the History panel renders its skeleton rows
- **THEN** consecutive rows' timestamp bars alternate `SkeletonTone.Sunken` and `SkeletonTone.Base`

#### Scenario: Status icon and accessible name reflect each status value

- **WHEN** rows with `status` values `Success`, `Error`, `InProgress`, and `Missed` render
- **THEN** each shows its distinct status icon (grey check, red X, spinner, and a distinct `Missed` treatment respectively), each icon is `aria-hidden`, and each row's accessible name includes the status and the row's timestamp

#### Scenario: Duration renders when available

- **WHEN** a run has `durationSeconds: 99` (or derivable `startTime`/`endTime` values yielding the same duration)
- **THEN** the row shows a `(1m 39s)` duration after its timestamp, in the secondary text color

#### Scenario: Duration under one minute stays in seconds

- **WHEN** a run has `durationSeconds: 45`
- **THEN** the row's duration reads `(45s)`, and a run with `durationSeconds: 0` reads `(0s)`

#### Scenario: Duration over 60 seconds is shown in minutes and seconds

- **WHEN** a run has `durationSeconds: 61`
- **THEN** the row's duration reads `(1m 1s)` rather than `(61s)`

#### Scenario: Zero-valued units are omitted

- **WHEN** runs have `durationSeconds` values `60`, `3600`, and `3605`
- **THEN** their durations read `(1m)`, `(1h)`, and `(1h 5s)` respectively

#### Scenario: Duration of an hour or more includes hours

- **WHEN** a run has `durationSeconds: 3723`
- **THEN** the row's duration reads `(1h 2m 3s)`, and a run with `durationSeconds: 90180` reads `(25h 3m)`

#### Scenario: Absent duration renders nothing

- **WHEN** a run has no `durationSeconds` (for example an `InProgress` run)
- **THEN** `formatRunDuration` returns `undefined` and the row shows no duration

#### Scenario: Row with a conversation id and onRunClick is interactive and invokes the callback

- **WHEN** a `Success` row's run has `conversationId: "conversations/bucket/.scheduler/sched_123/run_9f2a"` and the panel was given `onRunClick`
- **THEN** the row renders a native button with a pointer cursor and the hover tint
- **AND** clicking it, or pressing Enter or Space while it is focused, calls `onRunClick` exactly once with that run

#### Scenario: Row without a conversation id stays static even when onRunClick is supplied

- **WHEN** a non-expandable row's run has no `conversationId` (absent or `undefined`) and the panel was given `onRunClick`
- **THEN** the row renders with no button, no `tabIndex`, no pointer cursor and no hover tint
- **AND** clicking it, or pressing Enter or Space, does not call `onRunClick`

#### Scenario: Row with a conversation id stays static when onRunClick is omitted

- **WHEN** a non-expandable row's run has `conversationId` set but the panel was not given `onRunClick`
- **THEN** the row renders as a static, non-interactive row

#### Scenario: Unread row shows the dot at the row end and folds the label into the accessible name

- **WHEN** a non-expandable row's item has `isUnread: true`
- **THEN** the row renders the unread dot (`aria-hidden`) in the reserved end slot
- **AND** its timestamp carries `dial-small-paragraph-semi-text`, at the same horizontal position as a read row's timestamp
- **AND** the row's accessible name ends with the `unreadIndicatorLabel` text (e.g. `"Succeeded today at 9:01 AM (1m 39s) — Unread"`)

#### Scenario: Read row renders no dot and no unread suffix

- **WHEN** a row's item has `isUnread: false` or `isUnread` is omitted
- **THEN** no unread dot renders, and the row's accessible name contains no unread suffix

#### Scenario: Failed run with error text renders collapsed with a chevron

- **WHEN** a row has `status: Error` and `errorText: "The scheduled task failed to complete due to a connection timeout."`
- **THEN** the row shows the red circle-X at its start and a chevron in its end slot
- **AND** its header exposes `aria-expanded="false"` and an accessible name made of status, timestamp and duration, without the error text
- **AND** the error text cannot be reached by Tab and is not in the accessibility tree

#### Scenario: Activating a failed row toggles its details

- **WHEN** the user clicks that row's header, or focuses it and presses Enter or Space
- **THEN** the header's `aria-expanded` becomes `"true"`, the chevron flips, and the error text appears under the row, starting at the same edge as the timestamp
- **AND** activating the header again collapses the region
- **AND** the header never calls `onRunClick`

#### Scenario: Expanded failed run with a conversation offers an Open conversation link

- **WHEN** an expanded `Error` row has `errorText` and `conversationId: "conversations/bucket/.scheduler/sched_123/run_9f2a"`, and the panel was given `onRunClick`
- **THEN** the region renders a `LinkButton` named by `labels.openConversationLabel` (default "Open conversation")
- **AND** activating it calls `onRunClick` exactly once with that run

#### Scenario: Expanded failed run without a conversation renders no link

- **WHEN** an expanded `Error` row has `errorText` but no `conversationId`, or the panel was not given `onRunClick`
- **THEN** the region renders only the error text

#### Scenario: Error run without error text is not expandable

- **WHEN** a row has `status: Error` and `errorText` is absent or empty
- **THEN** no chevron and no details region render
- **AND** the row is interactive or static according to its `conversationId`

#### Scenario: Error text on a non-error run is ignored

- **WHEN** a row has `status: Success` and a non-empty `errorText`
- **THEN** the row is not expandable and the text is not rendered anywhere

#### Scenario: Unread failed run keeps the chevron

- **WHEN** an expandable `Error` row also has `isUnread: true`
- **THEN** the end slot shows the chevron and no dot
- **AND** the timestamp is semibold, and the accessible name ends with the `unreadIndicatorLabel` text

#### Scenario: Long error text wraps without breaking the layout

- **WHEN** an expanded row's `errorText` is 600 characters long, includes a 120-character run with no spaces, and renders in a 360px-wide History panel
- **THEN** the text wraps inside the region, and neither the row nor the History card scrolls horizontally

#### Scenario: Expanded state survives loading more runs

- **WHEN** a failed row is expanded and the user activates "Show more", which appends new rows
- **THEN** the same row stays expanded and the appended rows render collapsed
- **AND** no other row's expanded state changes

#### Scenario: Reduced motion opens instantly

- **WHEN** `prefers-reduced-motion: reduce` is set and the user toggles a failed row
- **THEN** the region opens and closes without a height transition

#### Scenario: RTL places the status icon and chevron on logical edges

- **WHEN** the History panel renders under `dir="rtl"`
- **THEN** the status icon sits at the right (inline start), and the chevron or unread dot at the left (inline end)
- **AND** the chevron glyph is not mirrored

### Requirement: Presentational ScheduledTaskDetailView stays host-agnostic

`libs/scheduled-tasks` SHALL export a presentational `ScheduledTaskDetailView` component accepting only props: localized label strings (including Edit and Delete button labels, the Active switch's label/status announcements, a deleted-state label, and the History panel's `unreadIndicatorLabel`), detail field values (`description`, model display value, schedule label), either `instructionsMarkdown: string` or a `renderInstructions: (markdown: string) => ReactNode` callback, a runs list (each item optionally carrying `conversationId` and `isUnread`) plus `{ runsHasMore, runsIsLoadingMore, runsSkeletonCount, onRunsLoadMore, onRunClick? }`, top-level `isLoading`/`error` flags and their History-scoped counterparts, an `onBack` callback, an optional `onEdit?: () => void` callback, optional `isActive?: boolean`/`isActiveUpdating?: boolean`/`isActiveDisabled?: boolean`/`isCompleted?: boolean`/`onActiveChange?: (nextActive: boolean) => void` for the Active switch (no switch renders when `isCompleted` is `true`), an optional `onDelete?: () => void` callback, an optional `isDeleting?: boolean` flag, an optional `isDeleted?: boolean` flag, and optional `isModelLoading?: boolean` / `isSkillsLoading?: boolean` flags for the field placeholders.

When `onEdit` is supplied, the component SHALL render the Edit button; when omitted, no Edit button renders. When `onDelete` is supplied, the component SHALL render the Delete action; when omitted, no Delete action renders. When `isActive` is `undefined`, no Active switch SHALL render unless `isLoading` is `true`, in which case it renders disabled and off. While `isLoading` is `true`, the Edit button, Delete action and Start now button (whichever callbacks are supplied) SHALL also render disabled. When `isDeleted` is `true`, the component SHALL render its read-only deleted-state indicator and SHALL NOT render the Edit button, Delete action, or Active switch regardless of whether `onEdit`/`onDelete`/`isActive` are supplied — `isDeleted` takes precedence over the presence of those callbacks. When `isDeleting` is `true`, the component SHALL render the Edit button, Delete action, and Active switch (whichever are otherwise eligible to render) in a disabled state rather than omitting them. `onRunClick`, when supplied, SHALL be invoked by the History panel only for a row whose run carries a non-empty `conversationId`, per the "History rows show skeleton loading, status icon, timestamp, and duration" requirement; the component SHALL NOT itself navigate, resolve routes, or call `markConversationViewed`. The component SHALL NOT import `@epam/chat-api-client`, any routing module, i18n, or auth/env/analytics modules, and SHALL NOT render any confirmation dialog itself — activating Delete only invokes `onDelete`; the host page owns opening/closing the confirmation dialog, the API call, and all post-delete navigation.

#### Scenario: Lib has no host or integration imports

- **WHEN** `libs/scheduled-tasks`'s `ScheduledTaskDetailView` source is statically analyzed
- **THEN** it contains no imports of `apps/chat/*`, `@epam/chat-api-client`, routing, feature-flag, auth, env, or analytics modules, and no import of a confirmation-dialog component, and no import of `@epam/ai-dial-conversation-panel`

#### Scenario: Instructions rendering is delegated when a callback is supplied

- **WHEN** `ScheduledTaskDetailView` renders with a `renderInstructions` callback supplied
- **THEN** the Instructions content is produced by calling that callback with the `prompt` markdown string, rather than the lib rendering markdown itself

#### Scenario: Built-in instructions viewer uses host-supplied markdown labels

- **WHEN** `ScheduledTaskDetailView` renders `instructionsMarkdown` without a `renderInstructions` callback and `labels` carries `codeBlockCopyLabel`, `codeBlockCopiedLabel`, `codeBlockDownloadLabel`, `tableScrollRegionAriaLabel` and `mathScrollRegionAriaLabel`
- **THEN** the built-in `MDMessageViewer` names the code-block copy/download buttons, the copied announcement, a wide table's scroll region and a wide formula's scroll region with those labels, falling back to `'Copy code'` / `'Copied!'` / `'Download code'` / `'Scrollable table'` / `'Scrollable formula'` for any unset field
- **AND** the chat app's `ScheduledTaskDetailPage` passes `buttons.copy`, `buttons.copied`, `buttons.download`, `chat.scrollableTable` and `chat.scrollableFormula` through `t()`

#### Scenario: onBack is invoked without the lib performing navigation

- **WHEN** the user activates the back control rendered by `ScheduledTaskDetailView`
- **THEN** `onBack` is called exactly once, and the lib performs no `navigate`/history call itself

#### Scenario: onEdit is invoked without the lib performing navigation

- **WHEN** the user activates the Edit button rendered by `ScheduledTaskDetailView`
- **THEN** `onEdit` is called exactly once, and the lib performs no `navigate`/history call or `scheduleId` resolution itself

#### Scenario: Edit button renders only when onEdit is supplied

- **WHEN** `ScheduledTaskDetailView` renders with `onEdit` left `undefined` and `isDeleted` is not `true`
- **THEN** no Edit button is present in the header, regardless of loading state

#### Scenario: onDelete is invoked without the lib opening a dialog or calling an API

- **WHEN** the user activates the Delete action rendered by `ScheduledTaskDetailView`
- **THEN** `onDelete` is called exactly once, and the lib renders no dialog, performs no network call, and performs no `scheduleId` resolution itself

#### Scenario: Delete action renders only when onDelete is supplied and the task is not deleted

- **WHEN** `ScheduledTaskDetailView` renders with `onDelete` left `undefined`, or with `isDeleted: true` regardless of whether `onDelete` is supplied
- **THEN** no Delete action is present in the header

#### Scenario: isDeleted suppresses Edit, Delete, and Active regardless of callback presence

- **WHEN** `ScheduledTaskDetailView` renders with `isDeleted: true` and `onEdit`, `onDelete`, and `isActive` all supplied with defined values
- **THEN** none of the Edit button, Delete action, or Active switch render; only the deleted-state indicator renders in their place

#### Scenario: Active switch renders only when isActive is defined

- **WHEN** `ScheduledTaskDetailView` renders with `isActive` left `undefined` and `isLoading` not `true` (error, or an upstream response with no basis to decide)
- **THEN** no Active switch is present in the header

#### Scenario: onActiveChange is invoked with the requested value without the lib calling any API

- **WHEN** the user toggles the Active switch from checked to unchecked (or vice versa)
- **THEN** `onActiveChange` is called exactly once with the newly requested boolean value, and the lib performs no network call, optimistic update, or `scheduleId` resolution itself

#### Scenario: Active switch is disabled while updating or explicitly disabled

- **WHEN** `isActiveUpdating` or `isActiveDisabled` is `true`
- **THEN** the rendered switch exposes a disabled state and does not call `onActiveChange` when interacted with

#### Scenario: onRunClick fires only for clickable rows and never navigates from the lib

- **WHEN** `onRunClick` is supplied and the user activates a row whose run has `conversationId` set, versus a row whose run has no `conversationId`
- **THEN** `onRunClick` is called exactly once for the first row and not at all for the second, and in neither case does the lib call `navigate`, resolve a route, or call `markConversationViewed`

### Requirement: Details show independent metadata and load states

The app SHALL use trigger-only descriptions and host-resolved model display names with unavailable presentation after a successful catalog lookup and stored-id fallback only on catalog failure. It SHALL preserve explicit not-found/retry states already required by the detail specification. History initial and incremental errors SHALL be separate from task loading; later-page failure SHALL preserve runs.

#### Scenario: Model name is resolved for display

- **WHEN** a task model id resolves to a deployment with a display name
- **THEN** details show that name; while the catalog loads the field shows its label over a placeholder value bar, a confirmed missing model uses unavailable presentation, and catalog failure preserves the raw-id fallback.

#### Scenario: Task not-found never becomes a blank page

- **WHEN** getScheduledTask returns 404
- **THEN** the existing NotFound content renders.

#### Scenario: History retry does not erase task details or prior runs

- **WHEN** task details and first history page succeeded but the next runs request fails
- **THEN** details and runs remain visible and the retry targets only the failed history page.

### Requirement: Skill display covers reusable summaries and the active Configuration view

`ScheduledTaskDetailsSummary` and `ScheduledTaskConfigurationSection` SHALL accept optional localized `skillLabel` and resolved `skillDisplayNames: string[]`; `ScheduledTaskDetailView` SHALL forward its optional skill value and label to Configuration. The host SHALL pass resolved names with optional `renderSkillName` and `renderModelName` callbacks for availability presentation; it SHALL pass an empty skill array while any selected reference is resolving. Confirmed unavailable references and temporary failures SHALL be distinguished as defined by scheduled-task-resource-availability. No skill SHALL produce no Skill field. Values SHALL have no details link; unavailable values SHALL include localized tooltips. Libraries SHALL perform no lookup or navigation.

The full detail page SHALL render Skill above Instructions in Configuration on desktop and in the mobile Configuration tab, preserving Model in Details. Below 1280px the Details/Configuration/History tab bar SHALL stay pinned to the top of the tab scroller (sticky, on the page background) while the active panel scrolls beneath it, and the title row, tab bar and tab panel SHALL use 16px inline gutters. The conversation sources panel SHALL pass the same saved-task metadata to the reusable summary, ordered Model, Skill, Instructions. Skill-only tasks SHALL render without an empty Instructions block or an empty Configuration section. Lookup failure SHALL NOT replace task content with an error screen. The page root SHALL clip overflow: the active mobile tab owns the body scrollbar, while the desktop body is a non-wrapping clipped row whose Details, Configuration, and History columns scroll independently beneath the fixed header. The existing detail task state remains the source of truth; no new context is added.

#### Scenario: Present skill resolves to a readable name

- **WHEN** task detail or its conversation sources panel has a saved skill and readable metadata
- **THEN** Skill displays the name above Instructions in the relevant reusable surface

#### Scenario: Deleted unreadable or loading skill metadata

- **WHEN** the saved reference cannot be resolved because it is deleted, unreadable, loading, or lookup failed
- **THEN** pending skill metadata shows the Skill label over a placeholder value bar on the detail page and hides the Skill field in the conversation sources panel; HTTP 400/403/404 produces the unavailable presentation; other settled failures retain the full-reference fallback; other task metadata remains visible and no broken details link appears

#### Scenario: No skill preserves the established view

- **WHEN** a task has instructions and no skill
- **THEN** no Skill label or empty placeholder is rendered and existing Model/Instructions content is unchanged

#### Scenario: Skill-only task on mobile and RTL

- **WHEN** a skill-only task is viewed in a narrow RTL Configuration tab
- **THEN** the Skill field remains visible, wraps its name/reference, inherits direction, and no empty instructions field is shown
