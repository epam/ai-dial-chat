# Proposal

## Why

Today a user picks one DIAL Core budget ("package") in Settings, and that pick pays for chats and is copied
into every scheduled task when the task is saved. The new mockups split that choice: chats and scheduled tasks
get separate budgets, each task can override the tasks budget, and the task editor shows and changes the
task's budget. Users with several budgets (a personal one and a project one) need this to keep project work on
the project budget without moving their chats there.

## What Changes

- **Settings tab "Budget Assignments"** replaces the Package tab (`apps/chat/src/pages/SettingsPage/PackageTab/PackageTab.tsx`):
  - the budget cards stay but are read-only (no pick on the cards);
  - an Assignments block with two rows: **Chats** (the DIAL Core default budget, as today) and **Scheduled tasks**
    (a new default for tasks);
  - "Change for each task" opens a "Budget for each task" subview: one selector per task, "N/M changed",
    Reset to default, and a hover/focus link that opens the task in a new browser tab;
  - with one budget there are no selectors, only text; with no budgets the tab is withheld (as today);
  - access states: feature off → no Scheduled tasks row; no admin consent → no row when the user has no tasks,
    else read-only with the existing `ScheduledTasksLimitedAccessBanner`; not connected → editable when the user
    has no tasks, else read-only with the existing `ScheduledTasksLoginBanner`;
  - when Default tasks cannot be moved (Scheduler not writable), the BFF records a pending repair in user-config
    and the app repairs them in the background once access returns (Settings or the Scheduled Tasks list page); a
    caption explains it while the row is read-only.
- **One Save** applies everything: the Chats pick goes to DIAL Core as today; the tasks default and the per-task
  choices go to a new BFF endpoint that writes the tasks default and rewrites the affected schedules.
- **Task budget semantics.** A task either follows "Default" (the tasks default; until the user sets one, the
  Chats pick) or holds an explicit budget. Every saved task carries an explicit `X-DIAL-BUDGET` in its
  `properties.extra_headers`; "follows Default" is a mark in the schedule's `metadata`. When the effective tasks
  default changes, the BFF rewrites the tasks that follow it.
- **Task create/edit form**: a "Budget" field (Default first, then each budget); hidden with no budgets,
  read-only with one, a select otherwise. The budget travels as a body field; the BFF no longer takes the task's
  budget from the global `X-DIAL-BUDGET` request header. **BREAKING** for the BFF contract of
  `POST/PUT /api/v1/scheduled-tasks` (header no longer read there); the only caller is this app.
- **Task detail page**: a "Budget" row in Details.
- **Scheduler update keeps pause**: DIAL Scheduler re-registers the job on every `PUT` and so drops a pause. The
  BFF re-pauses a paused task (recurring, or one-time paused before it fired) after any update, including today's
  edit form (existing defect, fixed here).
- **Wording**: user-visible "package" becomes "budget", as in the mockups, including the composer banner
  sentences (keys unchanged).
- **Breaking lib API**: `libs/settings-panel` replaces `PackageSelector` and its types/classes with budget
  components (called out in its README).

Alternatives considered (details in design.md):
- *Leave "Default" tasks without a header so DIAL Core picks its default at run time* — rejected: DIAL Core's
  default is the Chats pick, and with `budgetMandatory` DIAL Core refuses an unindicated run.
- *Make the DIAL Core default the tasks default and keep the Chats pick in the browser* — rejected: every other
  client without a header would silently pay from the tasks budget, and it still fails under `budgetMandatory`.
- *Keep the list of "Default" tasks in user-config* — rejected for the per-schedule `metadata` mark: the list goes
  stale on deletion and misses tasks created elsewhere.

## Non-goals

- No DIAL Core or DIAL Scheduler change (both are out of scope; Scheduler's public code was read to confirm
  `extra_headers` forwarding and on-behalf-of JWT runs).
- No budget on the task cards of the list page (not in the mockups).
- No warning on tasks whose budget was revoked beyond showing the raw budget id; runs keep failing with
  DIAL Core's `no_budget` until the user picks another budget.
- The composer banner logic, the user-menu caption and the `X-DIAL-BUDGET` header on chat calls stay driven by the
  Chats pick, unchanged (only the banner wording changes).

## Capabilities

### New Capabilities

None. The behaviour extends existing capabilities.

### Modified Capabilities

- `settings-package-tab`: the tab becomes "Budget Assignments" — read-only cards, Chats and Scheduled tasks
  assignments, the per-task subview, one Save, Scheduler access states, loading skeletons.
- `scheduled-tasks-api`: create/update take the budget from a body field and write `extra_headers` plus a
  `metadata` mark; GET returns the task budget; updates keep `metadata` and re-pause a paused task; new endpoints
  to read the scheduled-tasks budget summary, list task budgets and save budget assignments.
- `user-budget-header-forwarding`: the scheduled-tasks create/update routes no longer use the incoming
  `X-DIAL-BUDGET` header.
- `user-config-api`: the user config holds the scheduled-tasks default budget.
- `scheduled-task-create-form`: Budget field on create and edit; the submit body carries `budget`.
- `scheduled-task-detail-page`: Budget row in Details.
- `settings-panel-lib`: the package selector component becomes the budget card list, assignments and per-task
  components.
- `settings-page-shell`: the Settings entry point names Budget Assignments and its Save order.
- `conversation-input-usage-limit-banner`: "package" wording becomes "budget".
- `scheduled-tasks-page-ui`: the list page runs the pending budget repair.

## Impact

- **BFF** (`apps/chat-api`): `scheduled-tasks` domain (`scheduled-tasks.service.ts`, `scheduled-tasks.mapper.ts`,
  `scheduled-task-preconditions.service.ts`, controller, DTOs, a new budget-assignments collaborator),
  `user-config` DTO/service. DIAL Core budget reads go through the existing SDK client (`getUserBudgets`).
  OpenAPI and `@epam/ai-dial-chat-api-client` are regenerated.
- **Libs**: `libs/settings-panel` (assignment rows, per-task subview; the existing `PackageSelector` becomes a
  read-only card list), `libs/scheduled-tasks` (optional `budget` prop group on `ScheduledTaskCreateForm`, a
  Budget row in `ScheduledTaskDetailsSection`), `libs/chat-hooks` (pure mappers: budget select options, task
  budget display, "Default" resolution helpers). Host knowledge stays in `apps/chat`: libs receive options,
  values, labels and callbacks only.
- **App**: `SettingsModal`, `PackageTab` (renamed), `UserConfigContext` (tasks default), scheduled-task pages and
  hooks, `server-api` wrappers, i18n keys (`settings.*`, `scheduledTasks.*`).
- **i18n**: new strings (Budget Assignments, Budgets, Assignments, Chats, Scheduled tasks, Change for each task,
  Budget for each task, "{{changed}}/{{total}} changed", Reset to default, "Default ({{name}})", Open task,
  Select budget, Budget, save errors, loading label); renamed "package" strings.
- **Loading surfaces**: the Scheduled tasks assignment row (tasks default, task count and Scheduler access state
  load from the BFF), the per-task subview (task list with budgets), the Budget field of the task form (the Default
  option's name), and the Budget row of the task detail page (inside the existing detail skeleton). Each ships its
  skeleton in this change.
- **Shared libs / global providers**: touches `UserConfigContext` and the shared `libs/settings-panel`; flagged as
  scope to watch.
- **Rollback**: revert the change. Schedules written in the meantime keep a valid `X-DIAL-BUDGET` in
  `extra_headers` and an extra `metadata` key, which the previous code ignores (the previous update path drops
  `metadata` on the next edit and keeps the stored header). The user-config field is ignored by older code.

## Acceptance criteria

- A user with two budgets sees "Budget Assignments" with read-only cards, a Chats selector and a Scheduled tasks
  selector; Save writes the Chats pick to DIAL Core and the tasks default to user-config.
- A task on "Default" runs with the tasks default; after the tasks default changes and Save succeeds, its
  `extra_headers` carries the new value; a task with an explicit budget is not touched.
- A paused task stays paused after any BFF update (edit form or budget save).
- Finished one-time tasks are not listed in the per-task subview and are never rewritten.
- The Scheduled tasks row follows the access-state table (feature off, no consent, not connected × tasks/no
  tasks) with the matching banner; Default tasks left behind while access was missing are repaired automatically
  once access returns.
- The task form shows the Budget field per budget count, and the detail page shows the task's budget.
- Each loading surface above shows its kit skeleton with an announced label, and empty/error states appear only
  after loading ends.
