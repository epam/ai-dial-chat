# settings-package-tab Specification

## Purpose

Lets a signed-in user see the DIAL Core spending budgets ("packages") they hold and pick the one that pays for
their calls, from a Package tab in the Settings dialog, and shows the pick in the sidebar user menu.

## Requirements

### Requirement: Package list and pick are app state loaded at startup

The app SHALL load the caller's packages once the user is signed in. It calls `GET /api/v1/user/budgets`
(operation `getUserBudgets`, normal non-`Raw` generated method, response `UserBudgetsResponseDto`) through an
app-level wrapper in `apps/chat/src/server-api/`. The response is held by one app context,
`apps/chat/src/context/UserBudgetsContext.tsx`, whose value is memoised. That context is the only owner of:

- `budgets` — DIAL Core's entries, in Core's order, unfiltered;
- `defaultBudget` — the response's `defaultBudget` as received (`null` when Core sends `null`; tested with `== null`);
- `selectedBudget` — the **Chats budget**: `chat.budget` from the user config (owned by `UserConfigContext`,
  capability `user-config-api`) when it names an entry of `budgets`, else `defaultBudget`. It is derived, not
  stored; a stale `chat.budget` falls back to `defaultBudget`. Until the budget list has loaded,
  the Chats budget is pending and `selectedBudget` is `null`, so no call carries `X-DIAL-BUDGET` (capability
  `user-budget-header-forwarding`). `UserBudgetsProvider` mounts only after the user config has loaded, so the user
  config is always ready here;
- `budgetMandatory` — forwarded as received. The response's `autoBudgetSelection` is not held: no consumer
  reads it (see "Select-a-package state" in `conversation-input-usage-limit-banner`);
- `costObject` — the response's top-level `costObject` when DIAL Core sends it (epam/ai-dial-core#2523), and
  `undefined` otherwise;
- `hasLoaded` — `true` once any read has succeeded;
- `loadError` — the error of the latest settled read when it failed. It stays set while the next read is in flight, is cleared when a read succeeds, and is replaced by a new `Error` when a read fails.

The context SHALL reload the list:

- when the Settings dialog opens;
- when the Usage page opens, and when a window the Usage page shows resets (see "Refresh at budget window
  resets" in `usage-spending-budgets`);
- once after each model response completes. The app has no app-wide generation event, so the surfaces that own
  a stream report its end to the context: the conversation page (`apps/chat/src/pages/Conversation/Conversation.tsx`)
  and the application editor preview (`apps/chat/src/pages/ApplicationEditor/setup/AppPreviewChat.tsx`). They
  call it when their streaming flag goes from on to off. The context coalesces requests that overlap, so one
  completed response causes at most one reload. Banners do not trigger reloads.

The BFF response is `Cache-Control: private, no-store`, and the client keeps no cache beyond the context value.
A failed load SHALL keep the last value. On the first load, a failure leaves the list empty, so the feature
stays off. A save of `chat.budget` changes `selectedBudget` as soon as `UserConfigContext` holds the saved value; Save does not reload the list. `hasLoaded` and `loadError` change nothing for the Package tab, the user menu or the
`X-DIAL-BUDGET` header; only the Usage page reads them, to tell a failed read from an empty list.

#### Scenario: Pick loaded at startup

- **WHEN** a signed-in user's `GET /api/v1/user/budgets` answers `{ "defaultBudget": "PRJ/team-a", "budgets": [ ... ] }` and the user config holds no `chat.budget`
- **THEN** `selectedBudget` is `PRJ/team-a` before the user opens Settings

#### Scenario: No pick

- **WHEN** the response has `"defaultBudget": null` and the user config holds no `chat.budget`
- **THEN** `selectedBudget` is `null` and no package is shown as picked anywhere

#### Scenario: Load failure on startup

- **WHEN** the first load answers `503`
- **THEN** there is no Package tab and no package line in the user menu, no `X-DIAL-BUDGET` is sent, `hasLoaded` is `false` and `loadError` is set

#### Scenario: Failed reload keeps the list

- **WHEN** a read has succeeded with two packages and a later reload answers `502`
- **THEN** `budgets` still holds the two packages, `hasLoaded` stays `true` and `loadError` stays set until a later read succeeds

#### Scenario: Cost object forwarded

- **WHEN** the response carries `"costObject": "ORG"`
- **THEN** the context's `costObject` is `"ORG"`; when the response carries no `costObject`, it is `undefined`

#### Scenario: Usage page open reloads

- **WHEN** the Usage page mounts while the context already holds a successful read
- **THEN** the context reads `GET /api/v1/user/budgets` once more and keeps the held value until the answer arrives

#### Scenario: Chats budget from the user config

- **WHEN** the response has `"defaultBudget": "PRJ/team-a"`, lists `ORG/personal`, and the user config has `chat.budget: "ORG/personal"`
- **THEN** `selectedBudget` is `ORG/personal` and `defaultBudget` is `PRJ/team-a`

#### Scenario: Stale Chats budget

- **WHEN** the user config has `chat.budget: "PRJ/old"`, which `budgets` does not list, and the response has `"defaultBudget": "PRJ/team-a"`
- **THEN** `selectedBudget` is `PRJ/team-a`

#### Scenario: Chats budget pending

- **WHEN** `GET /api/v1/user/budgets` has not answered yet
- **THEN** `selectedBudget` is `null` and `isAssignmentsPending` is `true` until the list loads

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

### Requirement: Per-model packages

An entry that carries `slices` instead of `windows` SHALL render the same card, built from the slice whose
month window has the highest used percent. A tie goes to the first slice in Core's order, and an unlimited
slice is never picked over a finite one. Next to the title it SHALL show an info button, named
`settings.packages.perModelInfo` ("Limits per model"). Its tooltip lists every slice as
`settings.packages.sliceLine` ("{{model}}: {{used}} of {{total}}"), with the model's localized deployment display
name, or the slice id when the deployment is unknown. The reset line SHALL read
`settings.packages.resetsPerModel` ("Resets {{date}} · Per model") instead of `settings.packages.resets`.

An entry with `slices: []` has spent nothing on any model yet: DIAL Core lists only objects with spend. Its card
SHALL show `settings.packages.noSpendPerModel` ("No spend yet"), with no amount, percent, bar, On pace line or
info button.

#### Scenario: Worst slice drives the card

- **WHEN** an entry has slices `gpt-4o` at $61 of $300 and `claude` at $290 of $300
- **THEN** the card shows $290 used of $300 and 97%, and the tooltip lists both slices

#### Scenario: No slices yet

- **WHEN** an entry has `slices: []`
- **THEN** the card shows its title, cost object and "No spend yet", and no bar

### Requirement: On pace projection

The card SHALL show `settings.packages.onPace` ("On pace for about {{amount}} by {{date}}"), with a
trending-up icon, mirrored in RTL. The projection SHALL be:

- the month `used` divided by the elapsed share of the month window;
- the window ends at `resetsAt` and starts one calendar month earlier, at the same local time and offset;
- the result is formatted with `formatCost`;
- `{{date}}` is the reset date.

The line SHALL be omitted when:

- the window is unlimited;
- `resetsAt` is absent or unparseable;
- less than 24 hours of the window have elapsed.

The projection is a pure function in `libs/chat-hooks`.

#### Scenario: Mid-month projection

- **WHEN** `used` is 420, the month window runs from Nov 1 to Dec 1, and 25 of its 30 days have elapsed
- **THEN** the card reads "On pace for about $504 by Dec 1"

#### Scenario: First day of the window

- **WHEN** less than 24 hours of the month window have elapsed
- **THEN** the card shows no On pace line

### Requirement: List changes while the dialog is open

The cards and the Chats selector come from the already loaded budgets list and have no loading state. A reload on
open SHALL keep them on screen and update them in place. When a reload changes the list while the dialog is open:

- **Budget Assignments entry appears** (for example after a failed first load): it joins the rail, and the active
  tab does not change.
- **List becomes empty while Budget Assignments is active:** the dialog SHALL switch to the first remaining tab and
  drop the Chats, Scheduled tasks and per-task drafts.
- **Drafted Chats entry disappears:** the Chats draft SHALL return to its initial value (see "Chats assignment").
- **`defaultBudget` changes:** the names of the Default options follow the new value; every draft is kept.
- **Drafted Scheduled tasks or per-task entry disappears:** that draft SHALL return to its stored value, and Save
  sends nothing for the withdrawn budget.

#### Scenario: Drafted package withdrawn

- **WHEN** the user drafts Team A for Chats and a reload no longer lists it
- **THEN** the Chats draft returns to its initial value, and Save sends no request for the withdrawn budget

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
  focus within the row; "N/M changed" is announced through an always-mounted kit `LiveRegion` when it changes. In the read-only subview each task exposes its value as text, not as a disabled control, and the access banner precedes the list in reading order.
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
  assignment row and a per-task row stack the label above the selector; a long task name is cut to one line with an ellipsis, and the kit `EllipsisTooltip` shows the full name only while it is cut.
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

### Requirement: Picked package in the user menu

While `selectedBudget` names an entry of `budgets`, the sidebar's expanded user-menu trigger SHALL show that
entry's title (its non-blank `displayName`, else its `budget`) under the user's name, truncated with an ellipsis and a tooltip when it overflows. With no
pick, or a pick not in the list, the line SHALL be absent. The collapsed (avatar-only) trigger shows no package.

#### Scenario: Package line shown

- **WHEN** the pick is "Team A" and the sidebar is expanded
- **THEN** the footer trigger shows the user's name with "Team A" under it

#### Scenario: Long package name

- **WHEN** the package name does not fit the trigger width
- **THEN** it ends in an ellipsis and its full text is shown in a tooltip

### Requirement: Assignments block and its draft state

Below the cards the tab SHALL show the heading `settings.budgets.assignmentsTitle` ("Assignments") and these rows:

- **Chats**, labelled `settings.budgets.chats` ("Chats"), always present;
- **Scheduled tasks**, labelled `settings.budgets.scheduledTasks` ("Scheduled tasks"), present only while both the Scheduled Tasks feature (`useFeatureFlag('scheduledTasksEnabled')`, the existing `SCHEDULED_TASKS_ENABLED` / `SCHEDULED_TASKS_ENABLED_ROLES` gate) and the scheduled-task budgets feature (`features.scheduledTaskBudgetsEnabled`, env `SCHEDULED_TASK_BUDGETS_ENABLED`, default off, capability `scheduled-tasks-api`) are on for the user. With either off there is no Scheduled tasks row, no "Change for each task" link and no per-task subview, and no scheduled-tasks budget request is sent. The Chats row is not under `features.scheduledTaskBudgetsEnabled`.

Both rows render from data the app has already loaded (the user config and the budget list); they send no request of their own and have no loading skeleton.

`SettingsModal` (`apps/chat/src/components/SettingsModal/SettingsModal.tsx`) owns three drafts for the dialog session: the Chats draft and the Scheduled tasks draft (each a budget id or `null` for Default, initially per "Chats assignment" and "Scheduled tasks assignment", read from `UserConfigContext`) and the per-task drafts (initially the loaded task choices). Moving between the tab, its per-task subview and other tabs keeps the drafts; Cancel, the close button and Escape discard them. Draft callbacks passed to the memoised lib components are stable (`useCallback`), and derived option lists are memoised (`useMemo`).

Each assignment selector is a compact selector at the end of its row showing the chosen value. Its options are first the Default option — a neutral outline package icon and `settings.budgets.defaultOption` ("Default ({{name}})"), where `{{name}}` renders DIAL Core's `defaultBudget` (from `UserBudgetsContext`) as its title followed by its cost object in secondary text, or `settings.budgets.defaultOptionNone` ("Default") when `defaultBudget` is `null` or not held — then the budgets in DIAL Core's order, each with its tinted package icon (`pickAvatarColor` keyed by the budget id), its title and its cost object in secondary text. A value that is not in the list (a revoked budget) shows its raw id with no icon and is not offered.

#### Scenario: Both rows with two budgets

- **WHEN** the user holds `ORG/personal` ("Personal") and `PRJ/team-a` ("Team A"), the user config has `chat.budget: "PRJ/team-a"` and `scheduler.budget: null`, DIAL Core's `defaultBudget` is `ORG/personal`, and Scheduled Tasks is on
- **THEN** the Assignments block shows "Chats" with "Team A" and "Scheduled tasks" with "Default (Personal ORG)"

#### Scenario: Scheduled Tasks feature off

- **WHEN** the Scheduled Tasks feature is off for the user
- **THEN** the Assignments block shows only the Chats row, and no scheduled-tasks request is sent

#### Scenario: Scheduled-task budgets flag off

- **WHEN** the Scheduled Tasks feature is on, `features.scheduledTaskBudgetsEnabled` is off, and the user holds two budgets
- **THEN** the Assignments block shows only the Chats row, which stays editable and saves `chat.budget`, and no "Change for each task" link or subview is reachable

#### Scenario: Nothing stored for Chats

- **WHEN** the user config holds no `chat.budget` and DIAL Core's `defaultBudget` is `null`
- **THEN** the Chats selector shows "Default"

### Requirement: Chats assignment

The Chats row SHALL edit `chat.budget` in the user config (capability `user-config-api`). The Chats draft starts as the stored `chat.budget` when the user holds it, else `null` (Default). Picking a budget sets the draft to it; picking Default sets it to `null`, which clears `chat.budget` on Save so Chat's calls follow DIAL Core's default. The row never changes DIAL Core's default budget. The user-menu caption, the composer banner and the `X-DIAL-BUDGET` header on Chat's calls follow `selectedBudget`, which `UserBudgetsContext` derives from the saved `chat.budget` (see "Package list and pick are app state loaded at startup").

#### Scenario: Change Chats

- **WHEN** the user picks "Personal" in the Chats row and saves, and the `PATCH` answers `200`
- **THEN** the user config holds `chat.budget: "ORG/personal"`, `selectedBudget` is `ORG/personal`, the next model call carries `X-DIAL-BUDGET: ORG/personal`, and no `PUT /api/v1/user/budgets/default` is sent

#### Scenario: Chats back to Default

- **WHEN** the user config holds `chat.budget: "ORG/personal"`, DIAL Core's `defaultBudget` is `PRJ/team-a`, and the user picks "Default (Team A PRJ)" and saves
- **THEN** the app sends `PATCH /api/v1/user-config/budgets` with `{ "chat": null }`, and the next model call carries `X-DIAL-BUDGET: PRJ/team-a`

#### Scenario: Stale Chats budget

- **WHEN** the user config holds `chat.budget: "PRJ/old"`, which the user no longer holds
- **THEN** the Chats row shows the Default option, and Save without a change sends no budget request

### Requirement: Scheduled tasks assignment

The Scheduled tasks row SHALL edit `scheduler.budget` in the user config, the Scheduled tasks default that DIAL Scheduler applies to tasks on Default. Its draft starts as the stored `scheduler.budget`, also when the user no longer holds it (then it shows its raw id as unavailable, so the user can pick another value); an unset value shows the Default option. Saving the row writes only the user config, so it never needs DIAL Scheduler, consent or sign-in, and changes no schedule.

**States:**

| State | Row | "Change for each task" |
| --- | --- | --- |
| Scheduled Tasks feature or `features.scheduledTaskBudgetsEnabled` off | no row (see "Assignments block and its draft state") | not shown |
| One budget | read-only text (see "One budget") | not shown |
| Two or more budgets | editable | always shown |

**"Change for each task"** (`settings.budgets.changeForEachTask`, with an edit icon) opens the per-task subview; access to DIAL Scheduler only matters inside it (see "Budget for each task subview"). The link does not depend on the number of tasks: a user without live tasks sees the subview's empty text. The tab shows no access banner next to the row.

#### Scenario: Nothing stored

- **WHEN** the user config holds no `scheduler.budget` and DIAL Core's `defaultBudget` is `PRJ/team-a` ("Team A")
- **THEN** the Scheduled tasks row shows "Default (Team A PRJ)"; changing the Chats draft does not change it

#### Scenario: Stored tasks default

- **WHEN** the user config holds `scheduler.budget: "ORG/personal"`, which the user holds
- **THEN** the row shows "Personal" whatever the Chats draft is

#### Scenario: Revoked stored tasks default

- **WHEN** the user config holds `scheduler.budget: "PRJ/old"`, which the user no longer holds, and the user holds two other budgets
- **THEN** the row shows "PRJ/old" without an icon, the options do not include it, and the user can pick another value

#### Scenario: Change only the tasks default without Scheduler access

- **WHEN** the user is not connected to DIAL Scheduler, picks "Personal" in the row and saves
- **THEN** the app sends `PATCH /api/v1/user-config/budgets` with `{ "scheduler": "ORG/personal" }` and no DIAL Scheduler request

#### Scenario: Rows render without a request

- **WHEN** the user with two budgets opens the tab
- **THEN** both rows show their values at once, no scheduled-tasks request is sent, and no skeleton is shown in the rows

#### Scenario: Link shown without tasks

- **WHEN** the user holds two budgets, Scheduled Tasks is on, and the user has no scheduled task, or admin consent is missing
- **THEN** "Change for each task" is shown; opening it shows the subview's empty text or its read-only state

### Requirement: One budget

When the user holds exactly one budget, the Assignments rows SHALL show that budget as read-only text (icon, title, cost object), with no selectors, no buttons and no "Change for each task" link, as the designer specified. The drafts are not editable. Save SHALL still clear a stored `chat.budget` or `scheduler.budget` that names a budget the user no longer holds, through the same `PATCH /api/v1/user-config/budgets` (with `null` for each such key), so neither Chat nor DIAL Scheduler keeps paying from a revoked budget; otherwise Save sends no budget request.

#### Scenario: Single budget

- **WHEN** the user holds only `ORG/personal`, the user config holds neither budget, and Scheduled Tasks is on
- **THEN** both rows read "Personal ORG" as text, and Save on the tab sends no budget request

#### Scenario: Single budget clears a stale stored value

- **WHEN** the user holds only `ORG/personal` and the user config holds `scheduler.budget: "PRJ/old"` and `chat.budget: "ORG/personal"`
- **THEN** Save sends `PATCH /api/v1/user-config/budgets` with `{ "scheduler": null }` and nothing for `chat`

### Requirement: Budget for each task subview

"Change for each task" SHALL replace the tab body (the dialog rail and footer stay) with the subview:

- a header with a back control (arrow icon, mirrored in RTL) that returns to the Assignments view keeping the drafts, the title `settings.budgets.budgetForEachTask` ("Budget for each task"), the counter `settings.budgets.changedCount` ("{{changed}}/{{total}} changed") and the action `settings.budgets.resetToDefault` ("Reset to default", with a reset icon);
- one row per task of `GET /api/v1/scheduled-tasks/budgets/tasks` (capability `scheduled-tasks-api`), in its order: the task name (one line, cut with an ellipsis and a tooltip with the full name while clipped), and a selector at the end whose options are first the Default option — a neutral outline package icon and `settings.budgets.defaultOption` ("Default ({{name}})"), where `{{name}}` renders the Scheduled tasks default as in the mockup: the Scheduled tasks draft when the user holds it, else DIAL Core's `defaultBudget` when held, as its title followed by its cost object in secondary text, e.g. "Default (Team A PRJ)" (`settings.budgets.defaultOptionNone`, "Default", when neither applies). The app computes the name from `UserConfigContext`, the drafts and `UserBudgetsContext`, with no BFF call. The other options are the budgets as in the assignment selectors. A task's initial draft is its `budget` (`null` is Default); a budget the user no longer holds shows its raw id and is not offered.
- On row hover and on focus within the row, an open-in-new-tab icon link after the task name opens the task's detail page in a new browser tab (`target="_blank"`, `rel="noopener noreferrer"`). The app passes an absolute URL built from `getScheduledTaskDetailRoute` through the router (`useHref`), so a router basename survives in the new tab; the lib only renders it. The drafts in the dialog are not affected.

`{{changed}}` counts tasks whose draft is not Default; `{{total}}` counts the listed tasks. "Reset to default" sets every task draft to Default; it is disabled while `{{changed}}` is 0. Changes are drafts until Save.

**Access.** When it opens, the subview loads the task list and the offline-credentials status already used by the Scheduled Tasks pages (`useOfflineCredentialsGate`, interpreted with `isSchedulerConsentMissing` and `resolveScheduledTasksLoginBannerState` exactly as `apps/chat/src/pages/ScheduledTasksPage/ScheduledTasksPage.tsx` does). Saving per-task choices needs DIAL Scheduler, so the subview SHALL be read-only — each task's value shown as text, no selectors, "Reset to default" hidden — with the existing `ScheduledTasksLimitedAccessBanner` (no action, no close) above the list when admin consent is missing, and with the existing `ScheduledTasksLoginBanner` (same sign-in flow) above the list when the user is not connected. After a successful sign-in through that banner the status is read again and the subview becomes editable. In every other state, including a status that is unavailable or unknown, it is editable.

The list is loaded once per dialog session, when the subview first opens; reopening it reuses the loaded list. **Loading** (until both the list and the status have answered): the header stays real with the counter and "Reset to default" hidden and disabled; the rows are a kit skeleton list (`SkeletonListRows`) announced with `settings.budgets.tasksLoading` ("Loading scheduled tasks"), timed with `useSkeletonTiming`. **Error:** after loading ends with a failure, the body shows `settings.budgets.tasksLoadError` ("Could not load scheduled tasks.") with a Retry button (`ButtonsI18nKeys.Retry`); an empty list (no live tasks, for example a user who never created one) shows `settings.budgets.tasksEmpty` ("No scheduled tasks to assign.").

#### Scenario: Counter and reset

- **WHEN** six tasks are listed and three have explicit budgets
- **THEN** the header reads "3/6 changed"; after "Reset to default" it reads "0/6 changed", every selector shows the Default option, and "Reset to default" is disabled

#### Scenario: Default option names the current tasks default

- **WHEN** the Scheduled tasks draft is "Personal"
- **THEN** each task's Default option reads "Default (Personal ORG)"; when the draft is Default and DIAL Core's `defaultBudget` is `PRJ/team-a`, it reads "Default (Team A PRJ)"

#### Scenario: Open a task in a new tab

- **WHEN** the user hovers the row of "Dependency Vulnerability Scan" and activates its open-in-new-tab link
- **THEN** the task's detail page opens in a new browser tab and the dialog keeps its drafts

#### Scenario: Back keeps drafts

- **WHEN** the user changes a task's budget and activates the back control
- **THEN** the Assignments view shows, and reopening the subview shows the changed draft without a new request

#### Scenario: Read-only without admin consent

- **WHEN** consent is missing and the user opens the subview with 3 tasks
- **THEN** the limited-access banner is shown above the list, each task's budget is text, and no selector or "Reset to default" is shown

#### Scenario: Read-only when not connected

- **WHEN** the user is not connected and opens the subview
- **THEN** the login banner is shown above the list and the rows are read-only; after sign-in completes, the selectors appear

#### Scenario: Loading the list

- **WHEN** the task list has not answered yet
- **THEN** a row skeleton announced as "Loading scheduled tasks" fills the body, and neither the empty text nor the error shows until loading ends

#### Scenario: Load failure

- **WHEN** the task list request fails
- **THEN** the body shows "Could not load scheduled tasks." and a Retry button that sends the request again

### Requirement: Saving budget assignments

While Budget Assignments is active the dialog footer SHALL show Cancel and Save, as for Preferences, and Save on either tab applies all drafts in this order:

1. **Defaults**: when the Chats draft or the Scheduled tasks draft differs from its initial value (or, with one budget, a stored value is no longer held, see "One budget"), one `PATCH /api/v1/user-config/budgets` (capability `user-config-api`) carrying only those keys (`chat`, `scheduler`; `null` for Default). On any error the dialog stays open on all drafts and shows `settings.budgets.saveError` ("Could not save the budget assignments. Try again.", replacing the former `settings.packages.saveError`); nothing else is applied. On success `UserConfigContext` takes the returned `{ chat, scheduler }` at once and they become the drafts' initial values, so a retry does not repeat the `PATCH`; `selectedBudget` follows the saved `chat.budget`.
2. **Per task**, only when a per-task draft differs from its loaded value and the subview is editable: one `PUT /api/v1/scheduled-tasks/budgets` (operation `saveScheduledTaskBudgets`) with `tasks` holding only the changed drafts (`budget: null` for Default; an untouched draft holding a revoked budget is not sent). The app does not split the request.
   - Tasks in `updated` take their drafts as loaded values. When `repauseFailed` is not empty, those tasks are saved too, and the dialog shows a warning notification that they are active again.
   - An empty `failed`: done.
   - A non-empty `failed`: the dialog stays open, the failed tasks keep their drafts, and the dialog shows `settings.budgets.partialSaveError` (plural keys `_one` "Could not update {{count}} scheduled task. Try again." and `_other` "Could not update {{count}} scheduled tasks. Try again."). When a failure has `code: "signInRequired"`, the access status is read again, so the login banner of the subview appears.
   - **Read-only subview with drafts.** When the per-task view is read-only (the user must sign in, or consent is missing) and at least one task draft differs from its loaded value, Save SHALL send no per-task request. It shows `settings.budgets.signInRequiredToSave` ("Sign in to save the task budgets.") or, with limited access (consent missing), `settings.budgets.accessLimitedToSave` ("Task budgets can't be saved without access to scheduled tasks."), keeps every task draft so it can be saved after signing in, and keeps the dialog open. Step 1 has already run, so a changed default stays saved; Preferences are not applied while the dialog stays open. While the access status is still being read, the same situation shows `settings.budgets.partialSaveError` with the count of drafted tasks.
   - Any error status (including `400` for more than 500 changed tasks): the dialog stays open on the drafts with `settings.budgets.saveError`; the defaults of step 1 stay saved.
3. **Preferences**: applied only when steps 1 and 2 succeeded, then the dialog closes. `UserBudgetsContext` does not reload the budget list after Save.

Changing a default never sends a per-task request: tasks on Default follow it through DIAL Scheduler. When no draft changed and nothing stale must be cleared, Save applies Preferences and closes without a budget request. Settings SHALL NOT call `PUT /api/v1/user/budgets/default`. DIAL Core and Scheduler texts are never shown; errors go through the existing error notification (`useNotification`). Save is disabled while a save is in flight.

#### Scenario: Change only the tasks default

- **WHEN** the user picks "Personal" in the Scheduled tasks row and saves
- **THEN** the app sends `PATCH /api/v1/user-config/budgets` with `{ "scheduler": "ORG/personal" }`, no DIAL Scheduler request and no `PUT /api/v1/user/budgets/default`, and closes on `200`

#### Scenario: Change only Chats

- **WHEN** the user changes Chats to "Personal" and saves
- **THEN** the app sends `PATCH /api/v1/user-config/budgets` with `{ "chat": "ORG/personal" }`, no scheduled-tasks request, and no `GET /api/v1/user/budgets` after the save

#### Scenario: Change both defaults

- **WHEN** the user changes Chats to "Personal" and the Scheduled tasks row to "Team A" and saves
- **THEN** the app sends one `PATCH` with `{ "chat": "ORG/personal", "scheduler": "PRJ/team-a" }`

#### Scenario: Per-task changes

- **WHEN** the user sets one task to "Personal" and resets another to Default in the subview and saves
- **THEN** one `PUT /api/v1/scheduled-tasks/budgets` holds exactly those two entries, with `"budget": "ORG/personal"` and `"budget": null`, and no `PATCH` is sent when no default changed

#### Scenario: Re-pause failure shows a warning

- **WHEN** the per-task save answers `200` with `updated: ["sched_7"]`, `repauseFailed: ["sched_7"]` and an empty `failed`
- **THEN** the dialog closes, `sched_7` keeps its new budget, and a warning notification says the task is active again

#### Scenario: Partial failure keeps the dialog open

- **WHEN** the per-task save answers `200` with one task in `failed`
- **THEN** the dialog stays open, shows "Could not update 1 scheduled task. Try again.", the failed task keeps its draft, and Save again resends only what is still changed

#### Scenario: Save while the per-task view is read-only

- **WHEN** a sign-in failure turned the per-task subview read-only, its task drafts remain, and the user presses Save
- **THEN** no `PUT /api/v1/scheduled-tasks/budgets` is sent, the dialog shows "Sign in to save the task budgets." (with limited access: "Task budgets can't be saved without access to scheduled tasks."), the drafts are kept and the dialog stays open

#### Scenario: Retry after a failed per-task save

- **WHEN** the `PATCH` succeeded, the per-task save answered `502`, and the user presses Save again
- **THEN** no second `PATCH` is sent and the per-task save is sent again

#### Scenario: Defaults save fails

- **WHEN** the `PATCH` answers `400`
- **THEN** the dialog stays open on all drafts with the save error, and no scheduled-tasks request is sent
