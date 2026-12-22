# Proposal

## Why

Today a user picks one DIAL Core budget ("package") in Settings; that pick becomes the DIAL Core default and is
copied into every scheduled task when the task is saved. Issues #10305 and #10306 split that choice: Chat and
scheduled tasks get separate default budgets stored in the user config, and each task can have its own budget,
resolved by DIAL Scheduler at run time. The new mockups give the UI: a "Budget Assignments" tab, a per-task subview
and a Budget field on the task form and detail page. Users with several budgets (a personal one and a project one)
need this to keep project work on the project budget without moving their chats there.

## What Changes

- **Settings tab "Budget Assignments"** replaces the Package tab:
  - the budget cards stay but are read-only;
  - an Assignments block with two rows: **Chats** (`chat.budget` in the user config) and **Scheduled tasks**
    (`scheduler.budget`, the contract with DIAL Scheduler); each offers "Default (Core default)";
  - "Change for each task" opens a "Budget for each task" subview: one selector per task, "N/M changed", Reset to
    default, and a hover/focus link that opens the task in a new browser tab;
  - with one budget there are no selectors, only text; with no budgets the tab is withheld (as today);
  - Scheduler access only gates the per-task subview (read-only with the existing limited-access or login banner);
    the two defaults are user-config values and are always editable when the row is shown; "Change for each task"
    is always shown with two or more budgets.
- **One Save**: both defaults go to a new `PATCH /api/v1/user-config/budgets`; changed per-task choices go to a new
  BFF endpoint that rewrites only those tasks. Settings stops changing the DIAL Core default
  (`PUT /api/v1/user/budgets/default` stays for other hosts).
- **Chat budget**: Chat's calls carry `X-DIAL-BUDGET` from `chat.budget`, else the DIAL Core default, else none.
- **Task budget**: every saved task gets `properties.dial = { budget, create_conversation: true }`, where
  `budget: null` means "follow the Scheduled tasks default". An explicit budget is also written as `X-DIAL-BUDGET`
  in `extra_headers`, so it works on today's Scheduler too. Legacy tasks with a header are treated as explicit.
- **Task create/edit form**: a "Budget" field (Default first, then each budget); hidden with no budgets, read-only
  with one, a select otherwise. The budget travels as a body field; the BFF no longer takes it from the global
  `X-DIAL-BUDGET` request header. **BREAKING** for `POST/PUT /api/v1/scheduled-tasks` (only this app calls them).
- **Task detail page**: a "Budget" row in Details.
- **Scheduler update keeps pause**: the Scheduler drops a pause on every `PUT`; the BFF re-pauses a paused task
  after any update, including today's edit form (existing defect, fixed here).
- **User config**: stays flat (no v8 nesting); two new top-level objects; unknown top-level keys stay preserved.
- **Feature flag** `features.scheduledTaskBudgetsEnabled` (default off): with it off, scheduled tasks behave as
  today (the Chats budget is copied into each saved task) and the scheduled-task budget UI is hidden; a deployment
  turns it on together with a Scheduler that supports `properties.dial`. The Chats part is not under the flag.
- **Wording**: user-visible "package" becomes "budget", composer banner included (keys unchanged).
- **Breaking lib API**: `libs/settings-panel` replaces `PackageSelector` with budget components (README).
- `libs/chat-hooks` budgets members of 1.4.19 (`selectedBudget`, `saveDefaultBudget`, `UserBudgetsApi.putUserDefaultBudget`, `reconcilePackageDraft`, `PackageDraftState`) are kept as deprecated aliases and removed in a future release.

Alternatives considered (details in design.md): write only `properties.dial` (explicit budgets would be ignored on
today's Scheduler); keep a resolved snapshot for Default tasks with follower rewrites (unneeded once the Scheduler
resolves Default); nest the user config under `chat` (rollback risk, no gain).

## Non-goals

- No DIAL Core or DIAL Scheduler change; no Scheduler version detection.
- Default tasks carrying a budget on today's Scheduler (release dependency, see design D3).
- No budget on the task cards of the list page; no warning on revoked budgets beyond the raw id.

## Capabilities

### New Capabilities

None. The behaviour extends existing capabilities.

### Modified Capabilities

- `settings-package-tab`: "Budget Assignments" — read-only cards, Chats and Scheduled tasks defaults, per-task
  subview, one Save, access states, loading skeletons.
- `scheduled-tasks-api`: create/update take `budget` from the body and write `properties.dial` (+ the header for an
  explicit budget); GET returns the task budget; updates keep `metadata` and re-pause; new endpoints for the
  per-task list and the per-task save.
- `user-budget-header-forwarding`: the scheduled-tasks routes no longer use the incoming header; Chat's header comes
  from `chat.budget`.
- `user-config-api`: `chat.budget` and `scheduler.budget`, the budgets `PATCH`, unknown keys preserved.
- `user-budgets-api`: the default-budget `PUT` is deprecated (kept).
- `scheduled-task-create-form`, `scheduled-task-detail-page`: Budget field and row.
- `settings-panel-lib`, `settings-page-shell`: budget components and Save order.
- `conversation-input-usage-limit-banner`: "package" wording becomes "budget".

## Impact

- **BFF**: `scheduled-tasks` (mapper, service, controller, DTOs, `scheduled-task-budgets.service.ts`), `user-config`
  (DTO, migration, service, controller). OpenAPI and `@epam/ai-dial-chat-api-client` regenerated.
- **Libs**: `settings-panel`, `scheduled-tasks`, `chat-shared` (`BudgetOptionLabel`), `chat-hooks` (budget helpers).
- **App**: `SettingsModal`, `BudgetAssignmentsTab`, `UserBudgetsContext` (Chats budget from user-config),
  `UserConfigContext`, scheduled-task pages and hooks, `server-api` wrappers, i18n.
- **Release dependency**: turn the flag on only with a Scheduler that supports `properties.dial`.
- **Rollback**: revert; older code keeps but ignores the new user-config keys (both levels fall back to the Core
  default); `properties.dial` is ignored; explicit headers keep working.

## Acceptance criteria

- A user with two budgets sees "Budget Assignments" with read-only cards, a Chats selector and a Scheduled tasks
  selector; Save writes `chat.budget` / `scheduler.budget` and does not change the DIAL Core default.
- Chat requests carry `X-DIAL-BUDGET` from `chat.budget`, else the Core default, else no header.
- A task saved with a budget has `properties.dial.budget` and the same `X-DIAL-BUDGET`; a task saved with Default
  has `properties.dial.budget: null` and no `X-DIAL-BUDGET`; both have `create_conversation: true` in both places.
- Changing a default rewrites no task; the per-task save rewrites only the tasks the user changed.
- A paused task stays paused after any BFF update.
- A v7 config without the new keys reads as unset, and every unknown top-level key survives a write.
- The task form and detail page show the budget; each loading surface shows its kit skeleton.
