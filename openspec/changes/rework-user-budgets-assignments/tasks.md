# Tasks

The first version of this change (groups 1–5, commits c05c2a296..2fab154cc) is implemented. Groups 6–9 rework it
to the model of issues #10305/#10306 (design.md D1–D10): the Scheduled tasks default and the Chats budget move to
user-config, a task stores `properties.dial` (+ the header for an explicit budget), and the BFF stops resolving
Default, rewriting Default tasks and repairing them. Group 10 is the integration check.

Slicing: BFF first (6, 7), then the app (8, 9). Each group ends with its own tests; run `npm run verify:changed`
once at the end of the change and `npm run verify:full` once before the PR.

## 1–5. First version (done)

- [x] 1. BFF: task budget body field, held check, `metadata` carry-over, re-pause after `PUT` (`repauseFailed`).
- [x] 2. BFF: user-config budgets section, `mapWithConcurrency`, budgets summary/list/save endpoints, wrappers.
- [x] 3. Task form Budget field and detail Budget row (`BudgetOptionLabel`, skeletons, i18n).
- [x] 4. Settings Budget Assignments tab: read-only cards, Chats and Scheduled tasks rows, access banners.
- [x] 5. Per-task subview (`TaskBudgetList`), chunked per-task save with partial failure, list-page repair.

## 6. BFF: task budget in `properties.dial`

- [ ] 6.1 `scheduled-tasks.mapper.ts`: write `properties.dial = { budget, create_conversation: true }` and keep
  `properties.create_conversation: true`; an explicit budget also sets `extra_headers["X-DIAL-BUDGET"]`, Default
  (`null`) removes it; carry the stored `metadata` over unchanged (no budget mark). Read the task budget per D3
  (`dial` present → its `budget`; absent → header explicit, none Default) for `budget`/`budgetFollowsDefault`.
  Verification: mapper spec covers explicit, Default, legacy header, legacy none, `dial: null`, list item, and
  that `metadata` round-trips untouched.
- [ ] 6.2 Remove `scheduled-task-budget-mark.ts` (the `metadata.dial_chat_budget` mark) and the Default resolution
  from `scheduled-task-budget-resolver.service.ts`; keep only the held check, run only when the body names an
  explicit budget. Create/update: `null`/absent on create → Default; absent on update → keep the stored budget
  (copy a legacy header into `dial`, keep the header). Verification: service spec covers create Default, create
  explicit, explicit not held (`scheduledTaskBudgetNotHeld`), update without `budget` on a legacy task (header kept,
  `dial.budget` set, no Core call), explicit → Default (header removed), and the existing re-pause cases.
- [ ] 6.3 `scheduled-task-budgets.service.ts` and DTOs: summary → `{ taskCount }` only; list → `{ tasks }` read per
  D3 (drop `effectiveDefaultBudget`); save → `{ tasks }` only (drop `defaultBudget`, follower rewrites,
  `syncPending`, the `{}` repair path and its consent special case), rewrite body per 6.1, re-pause via
  `putSchedule`; response `{ updated, failed }`. Verification: budgets service spec and the controller integration
  spec updated (200/400/401/403, route order).
- [ ] 6.4 Run `npm run openapi` and `npm run openapi:check`, build and lint `chat-api-client`; update
  `apps/chat/src/server-api/scheduled-tasks.api.ts` wrappers and their spec to the new shapes.
- [ ] 6.5 Docs: `apps/chat-api/README.md` and `docs/architecture.md` scheduled-tasks rows (no snapshot, no repair).
  Verification: `npm run validate:docs`.
- [ ] 6.6 Slice check: `npm exec nx test chat-api`, `npm exec nx lint chat-api`, `npm exec nx typecheck chat`.

## 7. BFF: user-config `chat.budget` / `scheduler.budget`

- [ ] 7.1 `apps/chat-api/src/user-config/dto/user-config.dto.ts`: replace the `budgets` section with top-level
  `chat: { budget: string | null }` and `scheduler: { budget: string | null }` (version stays 7; missing → `null`);
  `migrateConfig` keeps unknown top-level keys (it already spreads `...obj`; keep it). Verification: user-config specs cover an old file without the
  keys, a file with an unknown top-level key (survives read and write), and a stored `scheduler.budget`.
- [ ] 7.2 `PATCH /api/v1/user-config/budgets` with `{ chat?: string | null; scheduler?: string | null }`: budget
  pattern, held check through `UserBudgetsService` (`400` otherwise), `null` clears; returns both values. Swagger for
  every status. Verification: service spec and supertest integration spec (set, clear, malformed, not held).
- [ ] 7.3 Mark `PUT /api/v1/user/budgets/default` deprecated in Swagger (kept for other hosts).
- [ ] 7.4 Run `npm run openapi` / `openapi:check`, build and lint `chat-api-client`; add the
  `updateUserConfigBudgets` wrapper in `apps/chat/src/server-api/`; fix typed `UserConfigDto` mocks in app specs.
- [ ] 7.5 Docs: `docs/architecture.md` user-config shape, `apps/chat-api/README.md`. Verification:
  `npm run validate:docs`.
- [ ] 7.6 Slice check: `npm exec nx test chat-api`, `npm exec nx lint chat-api`, `npm exec nx typecheck chat`.

## 8. App: Chats budget and the Scheduled tasks default from user-config

- [ ] 8.1 `UserBudgetsContext`: the Chats budget = `chat.budget` if held, else Core `defaultBudget`; it drives
  `X-DIAL-BUDGET`, the usage banner and the user-menu caption. Settings no longer calls
  `PUT /api/v1/user/budgets/default`. Verification: context spec covers set, unset, stale `chat.budget`.
- [ ] 8.2 A pure helper in `libs/chat-hooks/src/budgets/` resolving the Scheduled tasks default for display
  (`scheduler.budget` if held → Core default if held → none) replaces `resolveTasksDefaultDraft`'s Chats fallback;
  the task form Default option and the detail Budget row use it (drop `useScheduledTaskBudgetSummary` from them).
  Verification: helper spec; form and detail page specs.
- [ ] 8.3 `SettingsModal` Save: (1) one `PATCH` with changed Chats / Scheduled tasks defaults; (2) per-task save
  only for changed per-task drafts; (3) Preferences. Remove the follower-move flag, the `{}` repair, the pending
  caption and `useScheduledTaskBudgetRepair` (list page). Verification: `SettingsModal` spec covers change Chats
  only, change tasks default only (no Scheduler call), both, per-task changes, PATCH failure, partial per-task
  failure; `ScheduledTasksPage` spec no longer expects a repair.
- [ ] 8.4 Access states per D7: the Scheduled tasks row is editable whenever shown; "Change for each task" shows
  when `taskCount > 0`; the subview is read-only with `ScheduledTasksLimitedAccessBanner` (no consent) or
  `ScheduledTasksLoginBanner` (not connected). Verification: `BudgetAssignmentsTab` spec covers the D7 table.
- [ ] 8.5 Slice check: tests of the touched libs and app specs, `npm exec nx typecheck chat`.

## 9. Cleanup

- [ ] 9.1 Remove now-unused code, i18n keys (`settings.budgets.followersPendingCaption`, `summaryLoadError` if
  unused) and enum members; `npm run validate:lib-duplicates`.
- [ ] 9.2 READMEs of `libs/settings-panel`, `libs/scheduled-tasks`, `libs/chat-hooks`; `docs/scheduled-tasks-reuse.md`.
  Verification: `npm run validate:docs`.

## 10. Integration checks

- [ ] 10.1 `npm run validate:specs` and `npm run spec:impact`; resolve any spec whose referenced files changed
  without a delta.
- [ ] 10.2 `npm run build:quiet` and `node scripts/measure-initial-bundle.mjs` compared with development.
- [ ] 10.3 `npm run verify:changed`, then `npm run verify:full` once.
