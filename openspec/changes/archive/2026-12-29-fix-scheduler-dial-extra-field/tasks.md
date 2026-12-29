## 1. Upstream payload

- [x] 1.1 Write only `budget` under `properties.dial` in `buildBudgetProperties` (`scheduled-tasks.mapper.ts`) and drop `create_conversation` from `UpstreamDialProperties`; keep the top-level `properties.create_conversation: true`. Update the affected chat-api specs.

  **Verification**

  `npm run test:file -- apps/chat-api/src/scheduled-tasks/tests/scheduled-tasks.mapper.spec.ts apps/chat-api/src/scheduled-tasks/tests/scheduled-tasks.service.spec.ts apps/chat-api/src/scheduled-tasks/tests/scheduled-task-budgets.service.spec.ts apps/chat-api/src/scheduled-tasks/tests/scheduled-tasks.controller.integration.spec.ts`

- [x] 1.2 Update `apps/chat-api/README.md` ("Scheduled task budgets") and verify with `npm run validate:docs` and `npm run validate:specs`.

## 2. Manual check

- [x] 2.1 Create a scheduled task from a local chat-api that points at the dev DIAL Core and Scheduler (budgets flag on) and confirm `201`.
