# Design

## Context

See proposal.md for the motivation. Facts that shape the approach, all verified in code on 2026-12-18:

- **DIAL Core** keeps one default budget per user (`PUT /v1/user/budgets/default`, Core spec `default-budget`). An
  unindicated call is paid by that default; with `spendingLimits.budgetMandatory` an unindicated call is refused
  (`budget_indication_required`). There is no second default and no Core change is in scope.
- **DIAL Scheduler** (public repo `epam/ai-dial-scheduler`, read only):
  - a run sends `properties.extra_headers` to DIAL Core, minus auth and `User-Agent` headers
    (`src/worker/executors/base.py`);
  - runs use on-behalf-of credentials; for a DIAL-native service these are the owner's refreshed offline JWT
    (Core `ExternalServiceCredentialsController.getOboCredentials`), so Core treats a run as the user's own call
    and honours `X-DIAL-BUDGET`;
  - a schedule has free-form `metadata` (`src/lib/schemas/schedule.py`); list supports `metadata__<key>=<value>`
    filters; list items carry neither `properties` nor `metadata`;
  - `PUT` replaces all fields, including `metadata`, and re-registers the APScheduler job with
    `replace_existing=True` (`src/lib/services/schedule_service.py`), which drops a pause; pause/resume are
    separate calls;
  - create/update require the user to be signed in to the service (`_require_sign_in`, `403` otherwise).
- **This app today** saves the Settings pick as Core's default and sends it as `X-DIAL-BUDGET` on every BFF
  request (`apps/chat/src/server-api/budget-header.ts`); the BFF copies that header into a schedule's
  `extra_headers` on create/update (`ScheduledTasksService.updateScheduledTask`, `toUpstreamSchedulePayload`), and
  the update path rebuilds the Scheduler body without `metadata` and never re-pauses.
- `apps/chat-api` imports no workspace lib, only `@epam/ai-dial-typescript-sdk`.

## Goals / Non-Goals

**Goals:**

- Three independent budget levels (Chats, Scheduled tasks default, per task) with the rules agreed in the
  exploration, and a single source of truth per level.
- Every task run carries an explicit, valid `X-DIAL-BUDGET`, so it works under `budgetMandatory`.
- No BFF update ever changes a task's paused state.

**Non-Goals:**

- Reacting to budget revocation outside a Save (no background re-sync, no notifications).
- Showing budgets on task cards, or bulk actions beyond "Reset to default".
- Changing how chat calls choose their budget.

## Decisions

### D1. Where each level lives

| Level | Store | Writer | Readers |
| --- | --- | --- | --- |
| Chats | DIAL Core default budget | Settings Save → `PUT /api/v1/user/budgets/default` (exists) | `UserBudgetsContext`, BFF resolution |
| Scheduled tasks default | `budgets.scheduledTasksDefault` in `.client_data/.user-config.json` | `PUT /api/v1/scheduled-tasks/budgets` only | BFF (resolution, summary) |
| Per task | Schedule: `properties.extra_headers["X-DIAL-BUDGET"]` + `metadata.dial_chat_budget` | BFF create/update/save | BFF → DTO fields |

*Alternatives:* Core default = tasks default with Chats held in the browser (rejected: other clients would pay
from the tasks budget; fails under `budgetMandatory`); a separate chat-owned file for budgets (rejected:
user-config already is the per-user chat store with read/merge/write and legacy handling — `UserConfigService`).

The client does not read the tasks default from `UserConfigContext`; the Settings tab reads it from the summary
endpoint so it never sees a stale value after a save from another tab. `UserConfigDto` exposes the field only
because GET returns the whole config.

### D2. "Default" is resolved and written by the BFF, always as an explicit header

A Default task stores the resolved budget in `extra_headers`, so DIAL Core never has to guess. Resolution
(effective tasks default) = user-config value if still held → Core `defaultBudget` if held → none (`{}`). The BFF
reads the user's budgets once per request through `UserBudgetsService.getUserBudgets` (SDK `getUserBudgets`;
`UserBudgetsModule` starts exporting the service), which also serves the "budget is held" check
(`scheduledTaskBudgetNotHeld`). The read happens only when needed — every create, an update whose body carries
`budget`, the summary and the save — so a DIAL Core outage does not block an ordinary edit. Keeping the rule on the server keeps it in
one place for the form, the save endpoint and the summary.

*Alternative:* leave Default tasks with `{}` and let Core resolve at run time — no rewrites needed, but pays from
the Chats pick and fails under `budgetMandatory` (rejected with the user).

### D3. "Follows Default" is a `metadata` mark on the schedule

`metadata.dial_chat_budget` = `"default" | "explicit"`; absent → explicit if a header exists, else Default
(legacy rule agreed with the user). The mark lives with the schedule, survives deletion of other tasks and needs
no extra store. Every BFF `PUT` carries the stored `metadata` over and changes only this key, because Scheduler
replaces `metadata` on `PUT`.

*Alternative:* a list of follower ids in user-config — goes stale on deletion and misses tasks created elsewhere
(rejected). The `metadata__` list filter is not used: it would trust the mark over the real header and still miss
legacy tasks, so the BFF reads each schedule instead (D5).

### D4. Body field instead of the global header for task budgets

`budget?: string | null` on create/update bodies; the incoming `X-DIAL-BUDGET` is ignored on those two routes.
The browser keeps attaching the Chats pick to every request (`budget-header.ts` is unchanged), which is why the
routes must stop reading it. Update without `budget` keeps the stored budget and mark (old behaviour for a missing
header is kept for a missing field).

### D5. Reading and rewriting many schedules

New collaborator `apps/chat-api/src/scheduled-tasks/scheduled-task-budgets.service.ts` behind the existing facade
(spec "Scheduled tasks service is a facade over single-purpose collaborators"):

- **Live schedules** = all list pages (`limit=100`, increasing `offset` until a short page; the upstream `next`
  link is built from the Scheduler's own base path, so it is not followed) minus deleted and finished ones.
  Finished = `ScheduledTaskCompletionService` reports it completed (a `date` candidate whose newest run finished —
  one runs call per candidate) or `isExpiredRecurring`. A `date` task with no `next_run_time` and no run yet is
  *paused before it fired* and is live. The BFF reuses `isCompletionCandidate`, `isExpiredRecurring` and
  `resolveIsCompleted` from `scheduled-task-completion.service.ts`; no second copy.
- **Details** = Scheduler GET per live schedule, at most 4 in flight, through a `mapWithConcurrency` helper
  extracted to `apps/chat-api/src/common/utils/` from the inline pool in
  `apps/chat-api/src/files/archive/files-archive-download.service.ts` (that service switches to the helper).
- **Rewrite** = GET → `PUT` with only `extra_headers` and the mark changed and the legacy `properties.url` removed
  (as the update route does) → re-pause if it was paused (D6). The body is rebuilt from the stored schedule
  (`display_name`, `service_id`, `description`, `trigger`, `timezone`, `properties`, `metadata`), not from the chat
  DTO, so fields the chat does not model (retry, timeout, other headers) are preserved. Scheduler `403` →
  `signInRequired`, `502` → `signInStateUnknown`, `404`/`409` → `notFound`.
- **Save** order: consent check → validate held budgets → write user-config → resolve → plan rewrites (explicit
  entries + Default followers whose header ≠ effective default) → execute → invalidate list cache once → answer
  `{ defaultBudget, updated, failed }`. User-config first, so a schedule is never rewritten towards a default that
  was not stored.

- **Pending repair**: when Default followers cannot be rewritten (no consent with an empty body, or
  `signInRequired`/`signInStateUnknown`), the save sets `budgets.scheduledTasksSyncPending` in user-config; a save
  whose step 4 ends with no failure clears it. The summary exposes it; Settings and the Scheduled Tasks list page
  send `{}` in the background when it is set and access is back (D10).

Typical users have tens of tasks: a save costs one list pass plus 2–3 calls per rewritten task. The 500-entry cap
on `tasks` and the concurrency cap bound the worst case. No cache is added: values must reflect the last save.

### D6. Re-pause after every BFF `PUT`

Paused = a `cron` schedule with no `next_run_time` and `endDate` not passed, or a `date` schedule with no
`next_run_time` and no run yet (D5), read from the schedule loaded before the `PUT`. After a successful `PUT` of a
paused task the BFF calls the existing pause upstream. The run window between the two calls is milliseconds; a run
fires in it only if its trigger time falls exactly there. A fired one-time task is not paused, so editing it with a
new date activates it, as today. This also fixes the edit form, which today silently reactivates a paused task.

When the re-pause fails after a successful `PUT`, the update route answers `200` with `isActive: true` and
`repauseFailed: true` (not `502`): the update did apply, and a `502` would make the edit page keep the form so a
resubmit would see an active task and silently leave it active. The edit page shows the warning
`scheduledTasks.edit.repauseFailed` ("Saved. The task is active again — pause it on the task page.") and navigates
to the detail page as on success. The save route reports `repauseFailed` per task.

*Alternative:* skip paused tasks in bulk rewrites — leaves them on a stale budget when they are resumed (rejected).

### D7. Settings UI composition

- `libs/settings-panel`: `PackageSelector`/`PackageCard` become a read-only card list (rename to
  `BudgetCardList`/`BudgetCard`; the radio behaviour is removed); new `BudgetAssignments` (rows, compact selectors,
  read-only text, link, row skeleton) and `TaskBudgetList` (header with back/counter/reset, rows with open-in-new-tab
  link, list skeleton, error/empty states). All strings via `*Labels`, colors via `*Colors` + `buildCssVars`,
  typography via `*ClassName` defaults (`lib-theming` skill), values and callbacks via props. The app passes
  `taskHref` per row (built with `getScheduledTaskDetailRoute`), so the lib knows no route.
- The compact selector: kit 2.0 `Select` if it supports a borderless trigger and leading option icons, else kit
  `Dropdown` with menu items (decide with `getEntityDetails` at implementation; no hand-rolled listbox).
- The Default option text "Default (Title CostObject)" mixes plain and secondary text inside one translated
  sentence. The app splits the translated `settings.budgets.defaultOption` template around its `{{name}}`
  placeholder into prefix and suffix strings and passes them as labels; the lib renders prefix + `BudgetOptionLabel`
  + suffix. Translators keep control of the words and their order; the lib stays string-only.
- Access state: the app reuses `isSchedulerConsentMissing` and `resolveScheduledTasksLoginBannerState` (as
  `ScheduledTasksPage.tsx` does) on top of `useOfflineCredentialsGate`, and renders the existing
  `ScheduledTasksLimitedAccessBanner` / `ScheduledTasksLoginBanner` into the lib's banner slot.
- `taskHref` is absolute, built with `useHref(getScheduledTaskDetailRoute(id))`, so a basename survives in the new
  tab.
- `libs/chat-shared`: a presentational `BudgetOptionLabel` (tinted icon + title + secondary cost object, or the raw
  id) shared by `settings-panel` and `scheduled-tasks`, so both render options identically.
- `libs/chat-hooks` (`budgets/`): pure helpers built on the existing `getPackageTitle`, `findPickedPackage` and
  `reconcilePackageDraft` — `mapBudgetsToOptions`, `resolveTasksDefaultDraft` (display only: the row's draft, else
  the summary's stored value when held, else the Chats draft — the same chain as the BFF), `countChangedTaskBudgets`,
  `buildTaskBudgetSavePayloads` (chunks of 500), `toTaskBudgetDraft`.
- App: `SettingsModal` owns the drafts and the Save sequence; `apps/chat/src/pages/SettingsPage/PackageTab/` is
  renamed to `BudgetAssignmentsTab/`; loaders `useScheduledTaskBudgetSummary` and `useScheduledTaskBudgetList` in
  `apps/chat/src/hooks/budgets/` (fetch in effect with a cancelled flag, `useSkeletonTiming` in the components);
  the access state reuses `useOfflineCredentialsGate` and `ScheduledTasksLoginBanner`.
- The legacy `/settings` page keeps withholding the tab (no Save there), unchanged.

### D8. Task form and detail page

`ScheduledTaskCreateForm` gets an optional `budget` prop group (`options`, `isReadOnly`, `readOnlyDisplay`,
`labels`, `colors`), mirroring `timezone`; `ScheduledTaskFormValues` gains `budget: string | null`. The app builds
the group in a new `useScheduledTaskBudgetField` hook from `UserBudgetsContext` + the summary (for the Default
option's name). `mapFormValuesToCreateBody` sends `budget`; the edit mapper omits it when unchanged.
`ScheduledTaskDetailsSection` gets an optional prepared `budget` display; the detail skeleton gains one row.

### D9. Loading and error states (per surface)

| Surface | Source(s) | Real while loading | Skeleton | Error / empty |
| --- | --- | --- | --- | --- |
| Scheduled tasks row | summary + offline-credentials status (one timing over both) | title, cards, Chats row, footer | one bar in the value slot; link hidden | read-only Chats value + caption |
| Per-task subview | `GET .../budgets/tasks` | back, title; counter/reset hidden | `SkeletonListRows` | error + Retry; empty text |
| Form Budget field | light summary (Default option name) | label, other fields, submit | one bar in the field slot | Default option without a name |
| Detail Budget row | task GET (existing) | — | one more row in the existing detail skeleton | row absent |

The lib takes `isLoading` + `loadingLabel` (English default) and draws the skeleton; the app owns the flag and the
`t()` label.

### D10. Repair of Default tasks left behind

While the Scheduler cannot be written (no admin consent, or the user not connected), runs fail anyway: Core gives
no on-behalf-of credentials without consent, and none without offline credentials. A Chats change in that state
therefore costs nothing until access returns — and then the tasks would run on the old budget. So the app always
sends the follower move after a Chats change; the BFF records `scheduledTasksSyncPending` when it cannot write, and
the repair runs in the background as soon as access is back: on the next Settings open or Scheduled Tasks list
entry with access, and right after a sign-in through either login banner. The repair is the idempotent `{}` save.
While the row is read-only, a caption tells the user that Default tasks will follow later.

*Alternatives:* repair only on the next manual Save (may never happen); block Chats changes while tasks are not
writable (blocks an unrelated choice); silently accept the drift. Rejected with the user.

### D11. Scheduled tasks row by access state

The row exists to steer tasks, so it is shown only where that makes sense:

- **No admin consent and no tasks → no row.** Such a user can never create a task (the list page already hides
  New task), so a read-only row with a permanent banner would be noise.
- **No admin consent with tasks → read-only + `ScheduledTasksLimitedAccessBanner`, no action.** Only an
  administrator can fix it; the same banner and wording as the list page keep the message consistent.
- **Not connected and no tasks → editable.** Nothing has to be rewritten; saving writes only user-config, and tasks
  created after sign-in pick the default up.
- **Not connected with tasks → read-only + `ScheduledTasksLoginBanner`.** Rewrites would fail with `403`; the user
  can fix it with one sign-in, so the banner offers it.

*Alternatives:* always read-only without a banner when the Scheduler is not writable (the user cannot tell why);
always show the row (noise for users who will never have tasks). Rejected with the user.

### D12. Smaller rules and why

- **One budget → the task stores Default**, not that budget: the display is the same, and when a second budget
  appears later the task follows the tasks default instead of staying pinned to the old one.
- **Revoked budget → shown as its raw id, not offered as an option.** Showing it as Default would be untrue (the
  task does not pay with the default); silently moving it to Default would change the task without the user. The
  id is the existing precedent for a budget without a display name.
- **Finished tasks are neither listed nor rewritten.** Their budget no longer matters, and re-registering a fired
  one-time task with a past date has undefined Scheduler behaviour.
- **The per-task link opens a new browser tab** (designer's answer), so the dialog's unsaved drafts survive.
- **"package" becomes "budget" everywhere the user reads it**, composer banner included (user's decision), so the
  banner points at a tab that uses the same word; keys stay to keep the change small.
- **The BFF checks that an explicit budget is held** before writing a task, so a wrong id fails at save time with
  a clear field error instead of at run time with Core's `no_budget`.

## Risks / Trade-offs

- [Partial rewrites leave some Default tasks on the old budget] → per-task `failed` result, dialog stays open,
  idempotent retry; any later save repairs drift (followers whose header ≠ default are always included).
- [A task edited in another tab between load and save] → last write wins; the rewrite reloads the schedule just
  before its `PUT`, so only the budget fields are overwritten.
- [Scheduler `PUT` side effects beyond pause] → the body is rebuilt from the stored schedule field by field; tests
  assert a round-trip keeps every stored field.
- [Many tasks make Save slow] → concurrency 4, Save disabled while in flight; acceptable for tens of tasks; the
  `metadata__` filter is a later optimisation if needed.
- [Re-pause fails after a successful `PUT`] → reported (`scheduledTaskRepauseFailed` / `repauseFailed`); the user
  can pause from the detail page.
- [One runs call per one-time candidate in the summary and the list] → only `date` tasks with no next run pay
  it, the same cost `listScheduledTasks` already pays for completion enrichment.
- [Users with more than 500 changed tasks] → the client chunks the save; the BFF cap keeps each request bounded.
- [Route clash: `GET /scheduled-tasks/budgets` vs `/:scheduleId`] → declare the budget routes first; the
  `scheduleId` allowlist would otherwise accept `budgets`.

## Migration Plan

- No data migration. Legacy schedules follow the agreed rule (header → explicit, none → Default) until a save
  writes the mark. The user-config field defaults to `null`, so the tasks default follows Chats until the user
  picks one.
- Rollback: revert the change. Older code ignores `metadata` keys and the user-config field, keeps the stored
  `extra_headers`, and reads the budget header again on create/update.
