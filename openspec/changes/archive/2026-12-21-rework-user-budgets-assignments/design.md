# Design

## Context

See proposal.md for the motivation. The business rules come from issues #10305 (separate Chat and scheduled-task
default budgets in the user config) and #10306 (a budget per scheduled task); the mockups give the UI. Facts that
shape the approach, verified on 2026-12-18:

- **DIAL Core** keeps one default budget per user (`GET/PUT /v1/user/budgets/default`). An unindicated call is paid
  by that default; with `spendingLimits.budgetMandatory` an unindicated call is refused
  (`budget_indication_required`). No Core change is in scope.
- **DIAL Scheduler, planned** (#10305/#10306): DIAL-specific settings move under `properties.dial` (object or
  `null`). The budget of a run is resolved per run: `properties.dial.budget` if set → the user's `scheduler.budget`
  in `.client_data/.user-config.json` → the DIAL Core default. `properties.create_conversation` stays as deprecated;
  its new home is `properties.dial.create_conversation`. `scheduler.budget` is a fixed path: the contract with the
  Scheduler.
- **DIAL Scheduler, today** (public repo `epam/ai-dial-scheduler`, `development` at 977b38e, read only):
  - a run sends `properties.extra_headers` to DIAL Core, minus auth and `User-Agent`;
  - `ScheduleProperties` ignores unknown fields, so `properties.dial` is accepted and dropped (not stored);
  - `properties` is stored as a full `model_dump` (unset optional fields are stored as `null`) and returned as the
    stored dict, so a field added later is absent from schedules stored before it;
  - `PUT` replaces all fields, including `metadata`, and re-registers the job with `replace_existing=True`, which
    drops a pause; create/update require sign-in (`403`).
- **This app today** saves the Settings pick as Core's default and sends it as `X-DIAL-BUDGET` on every BFF request
  (`apps/chat/src/server-api/budget-header.ts`); the BFF copies that header into a schedule's `extra_headers`.

The Scheduler work has no public issue, branch or PR yet. The issue author confirmed that Scheduler questions must
not block this change, so the design works with both Scheduler versions without detecting which one runs.

## Goals / Non-Goals

**Goals:**

- Three budget levels (Chats, Scheduled tasks default, per task) stored where #10305/#10306 put them.
- An explicit task budget works on both the current and the planned Scheduler.
- No BFF update changes a task's paused state.

**Non-Goals:**

- Making "Default" tasks carry a budget on the current Scheduler (known limitation, see D3).
- Detecting the Scheduler version, or any transition mode.
- Reacting to budget revocation outside a save; budgets on task cards.

## Decisions

### D1. Where each level lives

| Level | Store | Writer | Fallback when unset |
| --- | --- | --- | --- |
| Chats | `chat.budget` in `.client_data/.user-config.json` | Settings Save → `PATCH /api/v1/user-config/budgets` | DIAL Core default; no header when that is empty too |
| Scheduled tasks default | `scheduler.budget` in the same file | same `PATCH` | DIAL Core default, resolved by the Scheduler at run time |
| Per task | `properties.dial.budget` (+ `X-DIAL-BUDGET` in `extra_headers` for an explicit budget, D3) | BFF create/update and the per-task save | `null` = follows the Scheduled tasks default |

Chat no longer changes the DIAL Core default. `PUT /api/v1/user/budgets/default` stays (deprecated) for other
hosts; Settings stops calling it. `UserBudgetsContext` derives the Chats budget as `chat.budget` if still held,
else Core's `defaultBudget`, and keeps attaching it as `X-DIAL-BUDGET` to Chat's own calls; the user-menu caption
shows it. Until both the user config and the budget list have loaded, the Chats budget is pending and Chat's calls
carry no header, so an early call never goes out on the Core default while `chat.budget` names another budget (the
user config already loads at start-up, so the wait is short).

*Alternatives:* keep Chats as the Core default (the first version of this change) — rejected by #10305: other
clients would follow the Chat pick, and the Scheduler's last fallback would move with it.

### D2. User-config stays flat (no v8 nesting)

#10305 proposes moving every existing section under `chat` (v8) and lists keeping the sections flat as the
alternative. We keep them flat and add two top-level objects: `chat: { budget }` and `scheduler: { budget }`;
the version stays 7 because the change is additive (a missing object reads as unset). Reasons: the Scheduler reads
only `scheduler.budget`, so nesting buys nothing for it; a v7 BFF reading a v8 file on rollback would show empty
pins and installed lists and could lose them on its next write; and nesting changes the shape of
`GET /api/v1/user-config` for every reader.

`migrateConfig` already spreads the stored object (`...obj`), so unknown top-level keys survive Chat's writes; the
change keeps that behaviour and covers it with a test. The two new objects are treated the same way: Chat reads
only their `budget` key and writes by spreading the stored object and setting only `budget`, so any other sub-key
(a future Scheduler key, say) survives. Chat never creates `chat` or `scheduler` in a file that lacks them except to
store a value, and clearing removes the `budget` key, because #10305 defines a missing key as "not set".

`PATCH /api/v1/user-config/budgets` takes `{ chat?: string | null, scheduler?: string | null }` (`null` clears),
validates `<costObject>/<id>` and refuses a budget the user does not hold (`400`), as #10305 specifies. It answers
`{ chat, scheduler }`, which `UserConfigContext` applies; nothing else reloads.

### D3. A task's budget: `properties.dial`, plus the header for an explicit budget

Every BFF write sends `properties.dial = { budget, create_conversation: true }` and keeps the deprecated
`properties.create_conversation: true`:

- **Explicit budget** → `properties.dial.budget = <id>` **and** `extra_headers["X-DIAL-BUDGET"] = <id>`. The values
  are equal, so it does not matter which one the Scheduler prefers: the current Scheduler forwards the header, the
  planned one reads `dial`.
- **Default** → `properties.dial.budget = null` and no `X-DIAL-BUDGET` header (a stale one is removed). The planned
  Scheduler resolves it per run; the current one sends no header, so Core pays from its default or, under
  `budgetMandatory`, refuses the run. This is the release dependency: Default tasks need the planned Scheduler.

Reading a task: `properties.dial` is an object → its `budget` (a string is explicit, `null` is Default);
`properties.dial` absent or `null` (a schedule stored by the current Scheduler or before this change) → a header
means explicit, none means Default. This one rule works on both
Scheduler versions, because the current Scheduler drops `dial` but keeps the header we write for explicit budgets.

*Alternatives:* write only `properties.dial`, as #10306's acceptance criterion says ("Neither writes
`X-DIAL-BUDGET` into `extra_headers`") — rejected for now: on the current Scheduler an explicit budget would be
silently ignored, and editing a legacy task would strip its working header. Keep a resolved snapshot for Default
tasks too, with a `metadata` mark, follower rewrites and a pending repair (the first version of this change) —
rejected: the planned Scheduler resolves Default itself, and the snapshot machinery costs mass `PUT`s and
re-pauses. Once the planned Scheduler runs everywhere, the explicit header can be dropped in a follow-up; keeping it
is harmless.

### D4. Legacy tasks and updates

- A task saved before this change with `X-DIAL-BUDGET` in `extra_headers` is explicit (#10306 option a). An update
  copies its value into `properties.dial.budget` and keeps the header, so nothing it is charged to changes.
- `budget?: string | null` on create/update bodies; the incoming global `X-DIAL-BUDGET` is ignored on those routes
  (the browser keeps attaching the Chats budget to every request). Update without `budget` keeps the stored budget.
- An explicit budget must be held (`scheduledTaskBudgetNotHeld`, field `budget`). One helper,
  `UserBudgetsService.assertBudgetsHeld(accessToken, ids)`, serves create/update, the per-task save and the
  user-config `PATCH`; it reads the user's budgets only when there is an explicit id to check, so a Core outage does
  not block an ordinary edit. The first version's `ScheduledTaskBudgetResolverService` is removed.
- Every BFF `PUT` carries the stored `metadata` over unchanged (the Scheduler replaces it on `PUT`) and removes the
  legacy `properties.url`, as the update route does today.

### D5. Re-pause after every BFF `PUT`

Paused = a `cron` schedule with no `next_run_time` whose window is open, or a `date` schedule with no
`next_run_time` that has not run yet, read from the schedule loaded before the `PUT`. After a successful `PUT` of a
paused task the BFF calls the existing pause upstream (`SchedulerUpstreamClient.putSchedule`, shared by the update
route and the per-task save). When the re-pause fails, the update route answers `200` with `isActive: true` and
`repauseFailed: true`, and the edit page shows `scheduledTasks.edit.repauseFailed`. The per-task save treats it the
same way: the budget was written, so the task goes to `updated` and also to a `repauseFailed` id list that the app
shows as a warning. Reporting it as a failure would keep the draft, and a retry would then see an active task, skip
the re-pause and report success, leaving the task silently active. A fired one-time task is not paused, so editing
it with a new date activates it, as today.

### D6. Per-task budgets endpoints

New collaborator `apps/chat-api/src/scheduled-tasks/scheduled-task-budgets.service.ts` behind the facade:

- **Live schedules** = all list pages (offset paging; the upstream `next` link points at the Scheduler's own base
  path) minus deleted and finished ones (`ScheduledTaskCompletionService`, `isExpiredRecurring`).
- `GET /api/v1/scheduled-tasks/budgets/tasks` → `{ tasks: [{ id, displayName, budget }] }` (`budget: null` =
  follows Default) from a Scheduler GET per live schedule (list items carry no `properties`), at most 4 in flight
  (`mapWithConcurrency`, extracted from `files-archive-download.service.ts`).
- `PUT /api/v1/scheduled-tasks/budgets` with `{ tasks: [{ id, budget: string | null }] }` (1–500 entries; the client
  sends one request with the changed rows only) rewrites only the named tasks: held check → for each task GET → `PUT`
  with the D3 budget fields → re-pause (D5) → answer `{ updated, repauseFailed, failed: [{ id, code }] }`. Codes:
  `signInRequired` (Scheduler `403`, the one the app acts on) and `upstreamError` (anything else, including a task
  deleted meanwhile). The body is rebuilt from the stored schedule field by field, so fields the chat does not model
  survive.

The first version's summary endpoint (`GET /api/v1/scheduled-tasks/budgets`) is removed: its default, effective
default and pending flag are gone, and the task count it kept only hid the "Change for each task" link (D7). The
task DTO's `budgetFollowsDefault` is removed too: it always equals `budget === null`.

No follower rewrites, no pending flag: a change of the Scheduled tasks default needs no schedule write.

### D7. Settings: Save and access states

Save order: (1) `PATCH /api/v1/user-config/budgets` with the changed Chats and Scheduled tasks defaults; (2) one
per-task save with the changed per-task drafts, only when there are any; (3) Preferences. A failure in (1) keeps the
dialog open with every draft; a partial failure in (2) keeps it open, applies `updated` and keeps the failed drafts;
`repauseFailed` ids are applied and shown as a warning (`settings.budgets.repauseWarning`). With one budget the rows are text (designer: no selectors
and no buttons), so a stored `chat.budget` or `scheduler.budget` the user no longer holds is cleared by Save through
the same `PATCH`; otherwise the Scheduler would keep paying from a revoked budget.

The Scheduled tasks default is a user-config value, so changing it never needs the Scheduler, and the row needs no
server load of its own:

- feature off → no Scheduled tasks row; one budget → text, no link;
- otherwise the row is editable and "Change for each task" is always shown (the mockups show it; a user with no
  live tasks sees the subview's empty text);
- the subview loads the task list and the Scheduler access status when it opens; saving needs the Scheduler, so
  with no consent it is read-only with `ScheduledTasksLimitedAccessBanner`, and when not connected read-only with
  `ScheduledTasksLoginBanner`.

### D8. UI composition

- `libs/settings-panel`: read-only `BudgetCardList`/`BudgetCard`, `BudgetAssignments` (rows, compact `BudgetSelect`,
  read-only text, link), `TaskBudgetList` (back, counter via `LiveRegion`, Reset to default, banner slot, rows with
  an open-in-new-tab link from a host `taskHref`, error/empty states, `SkeletonListRows`).
- `libs/chat-shared`: `BudgetOptionLabel`, shared by `settings-panel` and `scheduled-tasks`.
- `libs/scheduled-tasks`: optional `budget` prop group on `ScheduledTaskCreateForm` (like `timezone`) and a Budget
  row in `ScheduledTaskDetailsSection` and its skeleton.
- `libs/chat-hooks` (`budgets/`): pure helpers (`mapBudgetsToOptions`, `toTaskBudgetDraft`,
  `splitDefaultOptionTemplate`, and a resolver of the Scheduled tasks default for display); the first version's
  chunking helper is removed.
- "Default (X)" on a task (form, detail page, per-task subview) names the Scheduled tasks default:
  `scheduler.budget` (the draft in Settings) if held, else Core's `defaultBudget` if held, else "Default" without a
  name. On the two Settings rows, "Default (X)" names their own fallback, the Core default. The app computes both
  from user-config and `UserBudgetsContext`; no BFF call.
- The per-task link opens a new browser tab (`useHref(getScheduledTaskDetailRoute(id))`, `target="_blank"`).

### D9. Loading and error states

| Surface | Source(s) | Skeleton | Error / empty |
| --- | --- | --- | --- |
| Assignments rows | user-config + budgets (already loaded by the app) | none of their own | — |
| Per-task subview | `GET .../budgets/tasks` + offline-credentials status | `SkeletonListRows`; header real, counter/reset hidden | error + Retry; empty text |
| Form Budget field | user-config + budgets (Default option name) | one bar in the field slot | Default option without a name |
| Detail Budget row | task GET (existing) | one more row in the existing detail skeleton | row absent |

### D10. Smaller rules

- **One budget → the task stores Default**, so it follows the Scheduled tasks default when a second budget appears.
- **Revoked budget → shown as its raw id**, not offered as an option; with several budgets a stale
  `scheduler.budget` is shown as unavailable so the user can re-pick (#10305), and a stale `chat.budget` falls back
  to the Core default; with one budget Save clears a stale value (D7).
- **Finished tasks are neither listed nor rewritten.**
- **"package" becomes "budget"** wherever the user reads it, composer banner included (keys unchanged), and in spec
  and scenario names.

### D11. Scheduled-task budgets behind a feature flag

The issue author asked to put the scheduled-task budget settings behind a feature flag, so a deployment turns them
on together with a DIAL Scheduler that supports `properties.dial` and `scheduler.budget`. New flag
`FeatureKey.ScheduledTaskBudgetsEnabled` (`features.scheduledTaskBudgetsEnabled`, env
`SCHEDULED_TASK_BUDGETS_ENABLED`), default **off**, following the existing feature-flag pattern
(`ScheduledTasksEnabled`). The flag is a deployment statement ("this Scheduler resolves task budgets"); nothing
detects the Scheduler version. Turning it on with the current Scheduler makes Default tasks run without a budget;
the README and the PR say to turn it on only with the planned Scheduler.

| | Flag off (default) | Flag on |
| --- | --- | --- |
| Task create/update | as before this change: the incoming `X-DIAL-BUDGET` (the Chats budget) is copied into `extra_headers`; an update without it keeps the stored header; the body `budget` is ignored; no `properties.dial` | D3/D4 |
| Per-task budgets routes | `403` (FeatureGuard, like other feature routes) | D6 |
| Settings Scheduled tasks row, link and subview | absent | D7 |
| Task form Budget field, detail Budget row | absent | D8 |
| Chats row, `chat.budget`, the user-config `PATCH` | unchanged — not under the flag | same |

Only the scheduled-task part is under the flag: the Chats budget does not depend on the Scheduler. With the flag off
the snapshot is the Chats budget Chat already sends on every request, so tasks keep paying as they do today.
Re-pause after `PUT` applies in both states (it fixes an existing defect).

The per-task routes need both flags. `FeatureGuard` opens a route when any listed key is on, and a handler-level key
replaces the class-level one, so the class keeps `@RequireFeature(ScheduledTasksEnabled)` and the per-task handlers
check the new flag through `FeatureFlagsService` and throw `403` when it is off. The flag has no `_ROLES` variable:
it states what the deployment's Scheduler supports, which is the same for every user.

## Risks / Trade-offs

- [Default tasks on the current Scheduler run without a budget] → the feature flag (D11) is off by default, so a
  deployment keeps today's behaviour until it turns the flag on together with the planned Scheduler. Stated in the
  README, the PR and release notes.
- [Untouched legacy tasks on the planned Scheduler] → such a task has a header and no `properties.dial`. If the
  planned Scheduler treats a missing `dial` as "no budget" and still forwards `extra_headers`, it keeps its budget,
  as the UI shows (explicit). If the Scheduler set its own `X-DIAL-BUDGET` over `extra_headers`, the run would pay
  from another budget than the UI shows. Open question for the Scheduler team (#10306 asks it too); it does not
  block this change, and saving the task once removes the ambiguity.
- [The planned Scheduler differs from #10306] → only `properties.dial` and `scheduler.budget` are relied on, both
  fixed by the issues; the explicit header keeps explicit budgets working either way.
- [Partial per-task save] → per-task `failed`, dialog stays open, idempotent retry.
- [More than 500 changed tasks in one save] → the BFF refuses with `400`; unlikely for "Reset to default" on real
  accounts, and the error is shown.
- [Scheduler `PUT` side effects beyond pause] → the body is rebuilt from the stored schedule; tests assert a
  round-trip keeps every stored field.
- [Route clash `PUT /scheduled-tasks/budgets` and `GET .../budgets/tasks` vs `/:scheduleId`] → budget routes are
  declared first.

## Migration Plan

- No data migration: existing users have neither `chat.budget` nor `scheduler.budget`, so both fall back to the
  Core default they use today. Legacy schedules follow D4 until saved.
- Rollback: revert. Older code keeps unknown user-config keys, so `chat.budget` and `scheduler.budget` survive but
  are not read (both levels fall back to the Core default until the change is back); it ignores `properties.dial`
  (the current Scheduler does not even store it) and keeps the explicit header.
