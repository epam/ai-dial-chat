# Spec Delta

## MODIFIED Requirements

### Requirement: Package tab visibility and order

`useSettingsTabConfig` (`apps/chat/src/hooks/useSettingsTabConfig.tsx`) SHALL add a `SettingsTabs.Package`
entry. It is first in the list, labelled `settings.budgetAssignments` ("Budget Assignments", replacing the former
`settings.package` "Package" label), with an outline package icon. The entry id and the `/settings/package` path
keep their names.

When the entry is present:
- Only while the context holds at least one package. With an empty list — DIAL Core limits off, or a user
  without packages — the entry SHALL be withheld, as the Extensions entry is when its feature is off.
- Only in the Settings dialog. The legacy `/settings` page (`apps/chat/src/pages/SettingsPage/SettingsPage.tsx`)
  applies changes immediately and has no Save, so the config SHALL withhold the entry there. `/settings/package`
  then redirects to the page's default tab, as for any withheld tab.

The tab is not gated by `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES` and adds no feature flag.

#### Scenario: Packages held

- **WHEN** the user holds two packages and opens Settings
- **THEN** the rail lists Budget Assignments, Preferences (and Extensions when enabled), in that order, and Budget Assignments is active

#### Scenario: No packages

- **WHEN** `budgets` is `[]`
- **THEN** the rail has no Budget Assignments entry and the dialog opens on Preferences

#### Scenario: Legacy settings page

- **WHEN** a user who holds packages opens `/settings/package` by URL
- **THEN** the page redirects to its default tab, and its rail lists no Budget Assignments entry

### Requirement: Package cards

The tab SHALL render, under the heading `settings.budgets.title` ("Budgets"), one read-only card per entry of
`budgets`, in DIAL Core's order. Cards are not selectable: no pick, no hover state, and the card itself is not a focus stop (its per-model info button stays focusable). Each card shows:

- **Icon:** an outline package icon on a tinted square. The tint pair comes from `pickAvatarColor` in
  `libs/chat-shared/src/utils/avatar-color.ts`, keyed by the entry's `budget`.
- **Title:** `displayName` when it is non-blank, otherwise the entry's `budget` (the field is optional, as in the
  Usage page precedent). One shared rule produces the title for the card, the assignment selectors and the
  user-menu caption.
- **Subtitle:** `costObject`.
- **Month line** from the entry's month window:
  - the spend, formatted with `formatCost`, as the prominent amount;
  - `settings.packages.usedOfTotal` ("used of {{total}} this month");
  - the used percent, through the existing `usage.usedPercentLabel` ("{{percent}}%"), which the Usage page cards also use;
  - a progress bar.
- **Reset line:** `settings.packages.resets` ("Resets {{date}}") from the month `resetsAt`. It is parsed as an
  instant with its own offset, shown in the viewer's locale and time zone, with the year only when it is not the current one (the
  same short date as the usage banner, `formatUsageResetDate`), and omitted when `resetsAt` is absent or
  unparseable.
- **On pace line:** see the "On pace" requirement.

The status color of the bar and percent SHALL use the thresholds of the Usage page cards: running low from 75%,
reached at 100%. The visual fill is clamped to 100%, while the accessible value states the real percent. The tab
SHALL show no day window, no caps and no other figure.

A month `total` at or above `2^53` is unlimited. Such a card SHALL show the spend with
`settings.packages.spentThisMonth` ("spent this month"), and no percent, bar or On pace line.

#### Scenario: Finite month window

- **WHEN** an entry has `displayName: "Personal"`, `costObject: "ORG"` and `windows.month: { "used": 420, "total": 500, "resetsAt": "2026-12-01T00:00:00Z" }`
- **THEN** for a viewer in UTC, its card reads "Personal", "ORG", "$420 used of $500 this month", "84%", shows a running-low bar, and "Resets Dec 1"

#### Scenario: Non-UTC reset offset

- **WHEN** `resetsAt` is `"2026-12-01T00:00:00+01:00"` and the viewer is in UTC
- **THEN** the reset date is computed from that instant (Nov 30, 23:00 UTC) and reads "Resets Nov 30", not the date part of the string

#### Scenario: Missing display name

- **WHEN** an entry has no `displayName` and `budget: "ORG/t-17"`
- **THEN** the card title, its option in the assignment selectors and the user-menu caption read "ORG/t-17"

#### Scenario: Unlimited month

- **WHEN** `windows.month.total` is `9223372036854776000`
- **THEN** the card shows the spend and "spent this month", and no percent, bar or On pace line

### Requirement: List changes while the dialog is open

The cards and the Chats selector come from the already loaded budgets list and have no loading state. A reload on
open SHALL keep them on screen and update them in place. When a reload changes the list while the dialog is open:

- **Budget Assignments entry appears** (for example after a failed first load): it joins the rail, and the active
  tab does not change.
- **List becomes empty while Budget Assignments is active:** the dialog SHALL switch to the first remaining tab and
  drop the Chats, Scheduled tasks and per-task drafts.
- **Drafted Chats entry disappears:** the Chats draft SHALL reset to `selectedBudget`, or to no pick.
- **`defaultBudget` changes and the Chats draft equals the old pick:** the draft SHALL follow the new pick. A draft
  the user changed SHALL be kept.
- **Drafted Scheduled tasks or per-task entry disappears:** that draft SHALL return to its stored value, and Save
  sends nothing for the withdrawn budget.

#### Scenario: Drafted package withdrawn

- **WHEN** the user drafts Team A for Chats and a reload no longer lists it
- **THEN** the Chats draft returns to the current pick, and Save sends no request for the withdrawn budget

#### Scenario: All packages withdrawn while the tab is open

- **WHEN** a reload answers `budgets: []` while Budget Assignments is active
- **THEN** the dialog shows Preferences and the Budget Assignments entry is gone

### Requirement: Package tab accessibility, direction and layout
The tab SHALL meet these accessibility, direction and layout rules.
- **Structure.** "Budgets" and "Assignments" are section headings of the tab; the card list is a list
  (`settings.budgets.listLabel`, "Budgets") of non-interactive items, each exposing title, subtitle and month line
  as text.
- **Assignment rows.** Each row's selector is named by the row label ("Chats", "Scheduled tasks"); a read-only row
  exposes its value as text, not as a disabled control. "Change for each task" is a link-styled button.
- **Per-task subview.** The back control is named `settings.budgets.backToAssignments` ("Back to budget
  assignments"); each task selector is named by the task's name; the open-task link is named
  `settings.budgets.openTask` ("Open {{name}} in a new tab"), is reachable by keyboard and shows on row hover and on
  focus within the row; "N/M changed" is announced through an always-mounted kit `LiveRegion` when it changes.
- **Keyboard.** Every control is reachable with Tab in visual order; selectors open with Enter/Space and move with
  the arrow keys (kit behaviour).
- **Progress bar.** It carries the accessible label `settings.packages.progressLabel`
  ("{{used}} of {{total}} used, {{percent}}%").
- **Info button.** It is reachable by keyboard and opens its tooltip on focus.
- **Contrast.** Every text meets WCAG 2.1 AAA.
- **RTL.** Logical properties only: the bar fills from the start edge, the icons sit at the start, selectors sit at
  the end. The trending-up icon and the back arrow are mirrored; the reset, package and open-in-new-tab icons are
  not.
- **Phone.** The cards stack at full width, and the month, On pace and reset lines wrap instead of truncating; an
  assignment row and a per-task row stack the label above the selector; long task names wrap instead of truncating.
- **Lib boundary.** Cards, assignment rows and the per-task list live in `libs/settings-panel` and receive every
  string through a `*Labels` prop, every color through a `*Colors` prop with `var(--…, fallback)` defaults, and the
  prepared values (amounts, percent, dates, tint pairs, options, task rows, loading flags) as props, with typed
  callbacks for changes and for opening a task. They know nothing of DIAL Core, DIAL Scheduler, routes or the
  endpoints; the app builds the task URL and opens it.

#### Scenario: Keyboard pick

- **WHEN** focus moves with Tab into a task row
- **THEN** the open-task link of that row becomes visible and is announced with the task's name, the next Tab
  reaches the row's selector, and Enter then Arrow Down and Enter picks the next budget as the row's draft

#### Scenario: Right-to-left

- **WHEN** the UI language is Arabic
- **THEN** the card icon sits at the right edge, the bar fills from the right, selectors sit at the left edge, and
  the trending-up icon and back arrow are mirrored

## REMOVED Requirements

### Requirement: Picking and saving a package
**Reason**: The cards are read-only in the new design; the Chats pick moves to the Chats assignment selector, and
Save covers all assignments.
**Migration**: See "Chats assignment" and "Saving budget assignments". The pick is still DIAL Core's default
budget, saved with `PUT /api/v1/user/budgets/default`.

## ADDED Requirements

### Requirement: Assignments block and its draft state

Below the cards the tab SHALL show the heading `settings.budgets.assignmentsTitle` ("Assignments") and these rows:

- **Chats**, labelled `settings.budgets.chats` ("Chats"), always present;
- **Scheduled tasks**, labelled `settings.budgets.scheduledTasks` ("Scheduled tasks"), present only while the Scheduled Tasks feature is on for the user (`useFeatureFlag('scheduledTasksEnabled')`, the existing `SCHEDULED_TASKS_ENABLED` / `SCHEDULED_TASKS_ENABLED_ROLES` gate) and not hidden by the states of "Scheduled tasks assignment" (no admin consent and no tasks). No new flag is added.

`SettingsModal` (`apps/chat/src/components/SettingsModal/SettingsModal.tsx`) owns three drafts for the dialog session: the Chats draft (initially `selectedBudget` from `UserBudgetsContext`), the Scheduled tasks draft (initial value per "Scheduled tasks assignment") and the per-task drafts (initially the loaded task choices). Moving between the tab, its per-task subview and other tabs keeps the drafts; Cancel, the close button and Escape discard them. Draft callbacks passed to the memoised lib components are stable (`useCallback`), and derived option lists are memoised (`useMemo`).

Each assignment selector is a compact selector at the end of its row showing the chosen budget's tinted package icon (`pickAvatarColor` keyed by the budget id), its title and its cost object in secondary text; its options are the budgets in DIAL Core's order, shown the same way. A value that is not in the list (a revoked budget) shows its raw id with no icon. With no value, the selector shows `settings.budgets.selectBudget` ("Select budget").

#### Scenario: Both rows with two budgets

- **WHEN** the user holds `ORG/personal` ("Personal") and `PRJ/team-a` ("Team A"), the Chats pick is `PRJ/team-a`, and Scheduled Tasks is on
- **THEN** the Assignments block shows "Chats" with "Team A" and "Scheduled tasks" with its value

#### Scenario: Scheduled Tasks feature off

- **WHEN** the Scheduled Tasks feature is off for the user
- **THEN** the Assignments block shows only the Chats row, and no scheduled-tasks request is sent

#### Scenario: Nothing picked for Chats

- **WHEN** `selectedBudget` is `null`
- **THEN** the Chats selector shows "Select budget"

### Requirement: Chats assignment

The Chats row SHALL edit DIAL Core's default budget, as the former card pick did: its draft is saved with `PUT /api/v1/user/budgets/default` (operation `putUserDefaultBudget`). It offers no "Default" option and cannot be cleared. The user-menu caption, the composer banner and the `X-DIAL-BUDGET` header on chat calls keep following `selectedBudget`.

#### Scenario: Change Chats

- **WHEN** the user picks "Personal" in the Chats row and saves, and the PUT answers 200
- **THEN** `selectedBudget` is `ORG/personal`, and the next model call carries `X-DIAL-BUDGET: ORG/personal`

### Requirement: Scheduled tasks assignment

While the Scheduled Tasks feature is on and the user holds two or more budgets, the tab SHALL load in parallel, when it opens:

- the summary `GET /api/v1/scheduled-tasks/budgets?includeTaskCount=true` (capability `scheduled-tasks-api`; `defaultBudget`, `effectiveDefaultBudget`, `syncPending`, `taskCount`), through a wrapper in `apps/chat/src/server-api/scheduled-tasks.api.ts` and the loader hook `apps/chat/src/hooks/budgets/useScheduledTaskBudgetSummary.ts`;
- the offline-credentials status already used by the Scheduled Tasks pages (`useOfflineCredentialsGate`), interpreted with the existing helpers `isSchedulerConsentMissing` and `resolveScheduledTasksLoginBannerState` exactly as `apps/chat/src/pages/ScheduledTasksPage/ScheduledTasksPage.tsx` does.

**Value.** The row's value is the Scheduled tasks draft. Its initial value is the stored `defaultBudget` when the user still holds it. While nothing is stored, or the stored budget is no longer held, and the user has not changed the row, the row SHALL show and use the Chats draft: the effective tasks default follows Chats, as the BFF resolves it. Picking a budget in the row sets the draft to that budget; the row offers no "Default" option.

**States** (rows are evaluated top-down; "tasks" means `taskCount` > 0):

| State | No tasks | Tasks |
| --- | --- | --- |
| Scheduled Tasks feature off | no row (see "Assignments block and its draft state") | no row |
| No admin consent (`isSchedulerConsentMissing`) | no row, no banner | read-only text + `ScheduledTasksLimitedAccessBanner` (existing, no action, no close) above the Assignments block |
| Not connected (login banner state requires sign-in) | editable row; saving it writes only the user-config default | read-only text + `ScheduledTasksLoginBanner` (existing, same sign-in flow) above the Assignments block |
| Status unavailable/error/unknown, or connected with consent | editable row | editable row |

**"Change for each task"** (`settings.budgets.changeForEachTask`, with an edit icon) SHALL show next to the row's selector only when the row is editable and there are tasks; it opens the per-task subview.

**Pending caption.** When the row is read-only and the Chats draft differs from `selectedBudget`, the row SHALL show the caption `settings.budgets.followersPendingCaption` ("Tasks on Default switch to the new budget when scheduled tasks are available again.").

**Automatic repair.** When the summary reports `syncPending: true` and the row is editable, the tab SHALL send `PUT /api/v1/scheduled-tasks/budgets` with `{}` once, in the background, with no UI; a failure is ignored. After a successful sign-in through the login banner in the tab, the status and the summary are read again (and the repair runs when they qualify).

**Loading.** While the summary or the status loads, the row's value SHALL be a kit skeleton bar with no selector, no link and no banner, announced through `SkeletonShimmer` with `settings.budgets.assignmentsLoading` ("Loading scheduled tasks budget"), timed with `useSkeletonTiming` (see `openspec/specs/loading-skeletons/spec.md`); the Chats row and the cards stay real. While loading, the row is not editable. When the summary fails, the row SHALL show the stored-or-Chats value it can determine (the Chats draft when nothing is known) as read-only text with the caption `settings.budgets.summaryLoadError` ("Could not load scheduled tasks."), and no link.

#### Scenario: No tasks default stored follows Chats

- **WHEN** the summary answers `defaultBudget: null` and the Chats draft is "Team A"
- **THEN** the Scheduled tasks row shows "Team A"; after the user changes the Chats draft to "Personal", it shows "Personal"

#### Scenario: Stored tasks default

- **WHEN** the summary answers `defaultBudget: "ORG/personal"`, which the user holds
- **THEN** the row shows "Personal" whatever the Chats draft is

#### Scenario: Revoked stored tasks default

- **WHEN** the summary answers `defaultBudget: "PRJ/old"`, which the user no longer holds
- **THEN** the row shows the Chats draft and follows it, as the BFF does

#### Scenario: Link shown with tasks

- **WHEN** the row is editable and `taskCount` is 6
- **THEN** "Change for each task" is shown; with `taskCount` 0 it is not

#### Scenario: No admin consent and no tasks

- **WHEN** consent is missing and `taskCount` is 0
- **THEN** the Assignments block shows only the Chats row and no banner

#### Scenario: No admin consent with tasks

- **WHEN** consent is missing and `taskCount` is 3
- **THEN** the row is read-only, the limited-access banner is shown without any action, and no link is shown

#### Scenario: Not connected with tasks

- **WHEN** the user is not connected, consent is present and `taskCount` is 3
- **THEN** the login banner is shown, the row is read-only and no link is shown; after sign-in completes, the row becomes editable

#### Scenario: Not connected without tasks

- **WHEN** the user is not connected and `taskCount` is 0
- **THEN** the row is editable, no banner is shown, and saving a change writes only the user-config default

#### Scenario: Pending caption

- **WHEN** the row is read-only and the user changes the Chats draft
- **THEN** the row shows "Tasks on Default switch to the new budget when scheduled tasks are available again."

#### Scenario: Automatic repair

- **WHEN** the summary reports `syncPending: true` and the row is editable
- **THEN** the tab sends `PUT /api/v1/scheduled-tasks/budgets` with `{}` once, without showing anything

#### Scenario: Loading the row

- **WHEN** the summary has not answered yet
- **THEN** the row shows a skeleton announced as "Loading scheduled tasks budget", the Chats row is usable, and no read-only text, banner or error is shown until the load ends

### Requirement: One budget

When the user holds exactly one budget, the Assignments rows SHALL show that budget as read-only text (icon, title, cost object), with no selectors, no "Change for each task" link and no scheduled-tasks requests. The Chats draft and the Scheduled tasks draft are not editable, so Save sends no budget request.

#### Scenario: Single budget

- **WHEN** the user holds only `ORG/personal` and Scheduled Tasks is on
- **THEN** both rows read "Personal ORG" as text, and Save on the tab sends no budget request

### Requirement: Budget for each task subview

"Change for each task" SHALL replace the tab body (the dialog rail and footer stay) with the subview:

- a header with a back control (arrow icon, mirrored in RTL) that returns to the Assignments view keeping the drafts, the title `settings.budgets.budgetForEachTask` ("Budget for each task"), the counter `settings.budgets.changedCount` ("{{changed}}/{{total}} changed") and the action `settings.budgets.resetToDefault` ("Reset to default", with a reset icon);
- one row per task of `GET /api/v1/scheduled-tasks/budgets/tasks` (capability `scheduled-tasks-api`), in its order: the task name (wrapping), and a selector at the end whose options are first the Default option — a neutral outline package icon and `settings.budgets.defaultOption` ("Default ({{name}})"), where `{{name}}` renders the effective tasks default of the current drafts as in the mockup: its title followed by its cost object in secondary text, e.g. "Default (Team A PRJ)" (`settings.budgets.defaultOptionNone`, "Default", when none resolves) — then the budgets as in the assignment selectors. A task's initial draft is Default when `budgetFollowsDefault` is `true`, else its `budget`; a budget the user no longer holds shows its raw id and is not offered.
- On row hover and on focus within the row, an open-in-new-tab icon link after the task name opens the task's detail page in a new browser tab (`target="_blank"`, `rel="noopener noreferrer"`). The app passes an absolute URL built from `getScheduledTaskDetailRoute` through the router (`useHref`), so a router basename survives in the new tab; the lib only renders it. The drafts in the dialog are not affected.

`{{changed}}` counts tasks whose draft is not Default; `{{total}}` counts the listed tasks. "Reset to default" sets every task draft to Default; it is disabled while `{{changed}}` is 0. Changes are drafts until Save. The subview is reachable only when the Scheduled tasks row is editable.

The list is loaded once per dialog session, when the subview first opens; reopening it reuses the loaded list. **Loading:** the header stays real with the counter and "Reset to default" hidden and disabled; the rows are a kit skeleton list (`SkeletonListRows`) announced with `settings.budgets.tasksLoading` ("Loading scheduled tasks"), timed with `useSkeletonTiming`. **Error:** after loading ends with a failure, the body shows `settings.budgets.tasksLoadError` ("Could not load scheduled tasks.") with a Retry button (`ButtonsI18nKeys.Retry`); an empty list (all tasks finished or deleted meanwhile) shows `settings.budgets.tasksEmpty` ("No scheduled tasks to assign.").

#### Scenario: Counter and reset

- **WHEN** six tasks are listed and three have explicit budgets
- **THEN** the header reads "3/6 changed"; after "Reset to default" it reads "0/6 changed", every selector shows the Default option, and "Reset to default" is disabled

#### Scenario: Default option names the current tasks default

- **WHEN** the Scheduled tasks draft is "Personal"
- **THEN** each task's Default option reads "Default (Personal)"

#### Scenario: Open a task in a new tab

- **WHEN** the user hovers the row of "Dependency Vulnerability Scan" and activates its open-in-new-tab link
- **THEN** the task's detail page opens in a new browser tab and the dialog keeps its drafts

#### Scenario: Back keeps drafts

- **WHEN** the user changes a task's budget and activates the back control
- **THEN** the Assignments view shows, and reopening the subview shows the changed draft without a new request

#### Scenario: Loading the list

- **WHEN** the task list has not answered yet
- **THEN** a row skeleton announced as "Loading scheduled tasks" fills the body, and neither the empty text nor the error shows until loading ends

#### Scenario: Load failure

- **WHEN** the task list request fails
- **THEN** the body shows "Could not load scheduled tasks." and a Retry button that sends the request again

### Requirement: Saving budget assignments

While Budget Assignments is active the dialog footer SHALL show Cancel and Save, as for Preferences, and Save on either tab applies all drafts in this order:

1. **Chats**: when the Chats draft differs from `selectedBudget`, `PUT /api/v1/user/budgets/default`. On any error the dialog stays open on all drafts and shows `settings.budgets.saveError` ("Could not save the budget assignments. Try again.", replacing the former `settings.packages.saveError`); nothing else is applied. On success the app updates `selectedBudget` at once (so a retry does not repeat the PUT) and sets a **pending follower move** flag in `SettingsModal`.
2. **Scheduled tasks**, while the Scheduled Tasks feature is on and the user holds two or more budgets: `PUT /api/v1/scheduled-tasks/budgets` (operation `saveScheduledTaskBudgets`) when the pending follower move flag is set, the Scheduled tasks draft differs from its initial value, or a per-task draft differs from its loaded value. The body has `defaultBudget` only when the Scheduled tasks draft changed, and `tasks` only with the changed per-task drafts (`budget: null` for Default; an untouched draft holding a revoked budget is not sent). With more than 500 changed tasks the app sends several requests of at most 500 entries, the first one carrying `defaultBudget`. When the row is read-only or still loading, only the pending follower move is sent, as `{}`; the BFF then records the pending repair (capability `scheduled-tasks-api`), and a `failed` list in that case is expected and not shown.
   - A `200` with an empty `failed`: done; the pending follower move flag is cleared.
   - A `200` with a non-empty `failed` while the row is editable: the dialog stays open; the saved values become the initial ones (tasks in `updated` take their drafts as loaded values), the failed tasks keep their drafts, the pending follower move flag stays set, and the dialog shows `settings.budgets.partialSaveError` ("Could not update {{count}} scheduled tasks. Try again."). When a failure has `code: "signInRequired"`, the status and the summary are read again, so the not-connected state and its banner appear.
   - Any error status: the dialog stays open on the drafts with `settings.budgets.saveError`; the Chats change of step 1 stays saved and the pending follower move flag stays set, so Save again resends it.
3. **Preferences**: applied only when steps 1 and 2 succeeded (a read-only `{}` call counts as succeeded), then the dialog closes and `UserBudgetsContext` reloads.

When no draft changed, Save applies Preferences and closes without a budget request. DIAL Core and Scheduler texts are never shown; errors go through the existing error notification (`useNotification`). Save is disabled while a save is in flight.

#### Scenario: Change only the tasks default

- **WHEN** the user picks "Personal" in the Scheduled tasks row and saves
- **THEN** the app sends `PUT /api/v1/scheduled-tasks/budgets` with `{ "defaultBudget": "ORG/personal" }`, no Chats PUT, and closes on `200` with an empty `failed`

#### Scenario: Chats change always moves Default tasks

- **WHEN** the user changes Chats to "Personal" and saves
- **THEN** the app sends the Chats PUT, then `PUT /api/v1/scheduled-tasks/budgets` with `{}`; the BFF decides which Default tasks move

#### Scenario: Retry after a failed follower move

- **WHEN** the Chats PUT succeeded, the scheduled-tasks save answered `502`, and the user presses Save again
- **THEN** no second Chats PUT is sent and `PUT /api/v1/scheduled-tasks/budgets` with `{}` is sent again

#### Scenario: Chats change while the row is read-only

- **WHEN** the row is read-only (not connected, with tasks) and the user changes Chats and saves
- **THEN** the app sends the Chats PUT and `{}` to the save route, closes the dialog, and the BFF records the pending repair

#### Scenario: Per-task changes

- **WHEN** the user sets one task to "Personal" and resets another to Default in the subview and saves
- **THEN** the body's `tasks` holds exactly those two entries, with `"budget": "ORG/personal"` and `"budget": null`

#### Scenario: Partial failure keeps the dialog open

- **WHEN** the save answers `200` with one task in `failed`
- **THEN** the dialog stays open, shows "Could not update 1 scheduled tasks. Try again.", the failed task keeps its draft, and Save again resends only what is still changed

#### Scenario: Chats save fails

- **WHEN** the Chats PUT answers `400`
- **THEN** the dialog stays open on all drafts with the save error, and no scheduled-tasks request is sent
