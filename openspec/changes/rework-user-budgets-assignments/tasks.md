# Tasks

The first version of this change (groups 1–5, commits c05c2a296..2fab154cc) is implemented. Groups 6–9 rework it
to the model of issues #10305/#10306 (design.md D1–D10): the Scheduled tasks default and the Chats budget move to
user-config, a task stores `properties.dial` (+ the header for an explicit budget), and the BFF stops resolving
Default, rewriting Default tasks and repairing them. Group 10 puts the scheduled-task part behind a feature flag;
group 11 is the integration check.

Slicing: BFF first (6, 7), then the app (8, 9). Each group ends with its own tests; run `npm run verify:changed`
once at the end of the change and `npm run verify:full` once before the PR.

## 1–5. First version (done)

- [x] 1. BFF: task budget body field, held check, `metadata` carry-over, re-pause after `PUT` (`repauseFailed`).
- [x] 2. BFF: user-config budgets section, `mapWithConcurrency`, budgets summary/list/save endpoints, wrappers.
- [x] 3. Task form Budget field and detail Budget row (`BudgetOptionLabel`, skeletons, i18n).
- [x] 4. Settings Budget Assignments tab: read-only cards, Chats and Scheduled tasks rows, access banners.
- [x] 5. Per-task subview (`TaskBudgetList`), chunked per-task save with partial failure, list-page repair.

## 6. BFF: task budget in `properties.dial`

- [x] 6.1 `scheduled-tasks.mapper.ts`: write `properties.dial = { budget, create_conversation: true }` and keep
  `properties.create_conversation: true`; an explicit budget also sets `extra_headers["X-DIAL-BUDGET"]`, Default
  (`null`) removes it; carry the stored `metadata` over unchanged (no budget mark). Read the task budget per D3
  (`dial` object → its `budget`; `dial` absent or `null` → header explicit, none Default) into `budget` only;
  remove `budgetFollowsDefault` from `ScheduledTaskDto`. Verification: mapper spec covers explicit, Default, legacy
  header, legacy none, `dial: null`, list item, and that `metadata` round-trips untouched.
- [x] 6.2 Remove `scheduled-task-budget-mark.ts` and `scheduled-task-budget-resolver.service.ts`; add
  `UserBudgetsService.assertBudgetsHeld(accessToken, ids)` (reads Core budgets only when `ids` is non-empty; throws
  the `scheduledTaskBudgetNotHeld`-style `400` with the caller's field). Create/update: `null`/absent on create →
  Default; absent on update → keep the stored budget (copy a legacy header into `dial`, keep the header).
  Verification: service spec covers create Default, create explicit, explicit not held, update without `budget` on a
  legacy task (header kept, `dial.budget` set, no Core call), explicit → Default (header removed), and the existing
  re-pause cases; `user-budgets.service.spec.ts` covers the helper.
- [x] 6.3 `scheduled-task-budgets.service.ts`, DTOs and controller: remove the summary route
  (`GET /scheduled-tasks/budgets`) and its DTO; list → `{ tasks: [{ id, displayName, budget }] }`; save → body
  `{ tasks }` (1–500) only — drop `defaultBudget`, follower rewrites, `syncPending`, the `{}` repair path, its consent
  special case and the `UserConfigService` dependency; rewrite body per 6.1; re-pause via `putSchedule`; response
  `{ updated, repauseFailed, failed: [{ id, code }] }` with codes `signInRequired | upstreamError` (a re-pause
  failure is in `updated` and `repauseFailed`, not in `failed`). Verification: budgets service spec and the controller
  integration spec updated (200/400/401/403, route order, re-pause failure).
- [x] 6.4 Run `npm run openapi` and `npm run openapi:check`, build and lint `chat-api-client`; update
  `apps/chat/src/server-api/scheduled-tasks.api.ts` wrappers and their spec (no summary wrapper).
- [x] 6.5 Docs: `apps/chat-api/README.md` and `docs/architecture.md` scheduled-tasks rows (no snapshot, no repair,
  no summary). Verification: `npm run validate:docs`.
- [x] 6.6 Slice check: `npm exec nx test chat-api`, `npm exec nx lint chat-api`, `npm exec nx typecheck chat`.

## 7. BFF: user-config `chat.budget` / `scheduler.budget`

- [x] 7.1 `apps/chat-api/src/user-config/dto/user-config.dto.ts`: replace the `budgets` section with top-level
  `chat` and `scheduler` objects of which Chat reads only `budget` (version stays 7; missing object or key →
  unset). `migrateConfig` keeps unknown top-level keys (it already spreads `...obj`) and keeps every other sub-key of
  `chat`/`scheduler`; a file without the objects is not given them on write. Verification: user-config specs cover
  an old file without the keys (read as unset, written back without them), an unknown top-level key and an unknown
  sub-key of `scheduler` surviving a write, and a stored `scheduler.budget`.
- [x] 7.2 `PATCH /api/v1/user-config/budgets` with `{ chat?: string | null; scheduler?: string | null }`: budget
  pattern, `assertBudgetsHeld` (`400`), a string sets `budget` by spreading the stored object, `null` removes the
  `budget` key; answers `{ chat, scheduler }`. Swagger for every status. Verification: service spec and supertest
  integration spec (set, clear, malformed, not held, other sub-keys kept).
- [x] 7.3 Mark `PUT /api/v1/user/budgets/default` deprecated in Swagger (kept for other hosts).
- [x] 7.4 Run `npm run openapi` / `openapi:check`, build and lint `chat-api-client`; add the
  `updateUserConfigBudgets` wrapper in `apps/chat/src/server-api/`; fix typed `UserConfigDto` mocks in app specs.
- [x] 7.5 Docs: `docs/architecture.md` user-config shape, `apps/chat-api/README.md`. Verification:
  `npm run validate:docs`.
- [x] 7.6 Slice check: `npm exec nx test chat-api`, `npm exec nx lint chat-api`, `npm exec nx typecheck chat`.

## 8. App: Chats budget and the Scheduled tasks default from user-config

- [x] 8.1 `UserBudgetsContext`: the Chats budget = `chat.budget` if held, else Core `defaultBudget`; pending (no
  `X-DIAL-BUDGET` on Chat's calls) until both the user config and the budget list have loaded; it drives the header,
  the usage banner and the user-menu caption. Settings no longer calls `PUT /api/v1/user/budgets/default`, and Save
  no longer reloads the budget list. Verification: context spec covers set, unset, stale `chat.budget`, and no header
  while pending.
- [x] 8.2 A pure helper in `libs/chat-hooks/src/budgets/` resolving the Scheduled tasks default for display
  (`scheduler.budget` if held → Core default if held → none) replaces `resolveTasksDefaultDraft`'s Chats fallback;
  the task form Default option, the detail Budget row and the subview use it; remove `useScheduledTaskBudgetSummary`
  and `buildTaskBudgetSavePayloads`. Verification: helper spec; form and detail page specs.
- [x] 8.3 `SettingsModal` Save: (1) one `PATCH` with changed Chats / Scheduled tasks defaults, applied to
  `UserConfigContext` from the answer; with one budget it also clears a stored value the user no longer holds; (2)
  one per-task request with the changed drafts only; `repauseFailed` ids applied and shown as a warning (new key `settings.budgets.repauseWarning`); (3)
  Preferences. Remove the follower-move flag, the `{}` repair, the pending caption and `useScheduledTaskBudgetRepair`
  (list page). Verification: `SettingsModal` spec covers change Chats only, change tasks default only (no Scheduler
  call), both, per-task changes, PATCH failure, partial per-task failure, re-pause warning, one-budget stale cleanup;
  `ScheduledTasksPage` spec no longer expects a repair.
- [x] 8.4 Access states per D7: the Assignments rows render from already loaded data (no row skeleton, no summary);
  the Scheduled tasks row is editable whenever shown and "Change for each task" is always shown (not with one
  budget); the subview loads the task list and the Scheduler access status when it opens and is read-only with
  `ScheduledTasksLimitedAccessBanner` (no consent) or `ScheduledTasksLoginBanner` (not connected). Remove the row
  skeleton and its labels from `BudgetAssignments`. Verification: `BudgetAssignmentsTab` and `TaskBudgetList` specs
  cover the D7 table and the subview skeleton (`tools/testing/skeleton.mjs` helpers).
- [x] 8.5 Slice check: tests of the touched libs and app specs, `npm exec nx typecheck chat`.

## 9. Cleanup

- [x] 9.1 Remove now-unused code, i18n keys (`settings.budgets.followersPendingCaption`, `summaryLoadError`,
  `assignmentsLoading`) and unused enum members (failure codes); `npm run validate:lib-duplicates`.
- [x] 9.2 READMEs of `libs/settings-panel`, `libs/scheduled-tasks`, `libs/chat-hooks`; `docs/scheduled-tasks-reuse.md`.
  Verification: `npm run validate:docs`.

## 10. Feature flag for scheduled-task budgets (design D11)

- [x] 10.1 BFF: add `FeatureKey.ScheduledTaskBudgetsEnabled` (`features.scheduledTaskBudgetsEnabled`, env
  `SCHEDULED_TASK_BUDGETS_ENABLED`, default off) following `ScheduledTasksEnabled` (env class, validation and
  explicit-environment specs, app-config exposure to the client). Verification: config specs.
- [x] 10.2 BFF, flag off: create/update copy the incoming `X-DIAL-BUDGET` into `extra_headers` as before this change
  (update without it keeps the stored header), ignore the body `budget`, write no `properties.dial`; per-task budgets
  routes answer `403` via `FeatureGuard`. Flag on: unchanged (D3–D6). Re-pause in both states. Verification:
  service and controller specs for both flag states.
- [x] 10.3 App: with the flag off hide the Settings Scheduled tasks row, the "Change for each task" link and the
  subview, the task form Budget field (no `budget` sent) and the detail Budget row; the Chats row is unaffected.
  Verification: `BudgetAssignmentsTab`, `SettingsModal`, create/edit/detail page specs for both states.
- [x] 10.4 Docs: `apps/chat-api/README.md` env table (turn on only with a Scheduler that supports
  `properties.dial`), `docs/architecture.md` if it lists feature flags. Verification: `npm run validate:docs`.
- [x] 10.5 Slice check: `npm exec nx test chat-api`, `npm exec nx lint chat-api`, touched app specs,
  `npm exec nx typecheck chat`, `npm exec nx lint chat`.

## 11. Integration checks

- [ ] 11.1 `npm run validate:specs` and `npm run spec:impact`; resolve any spec whose referenced files changed
  without a delta.
- [ ] 11.2 `npm run build:quiet` and `node scripts/measure-initial-bundle.mjs` compared with development.
- [ ] 11.3 `npm run verify:changed`, then `npm run verify:full` once.
