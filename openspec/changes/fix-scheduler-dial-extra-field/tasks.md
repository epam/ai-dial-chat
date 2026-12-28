## 1. Upstream payload

- [ ] 1.1 Write only `budget` under `properties.dial` in `buildBudgetProperties` (`scheduled-tasks.mapper.ts`) and drop `create_conversation` from `UpstreamDialProperties`; keep the top-level `properties.create_conversation: true`. Update the affected chat-api specs.

  **Verification**

  `npm run test:file -- apps/chat-api/src/scheduled-tasks/tests/scheduled-tasks.mapper.spec.ts apps/chat-api/src/scheduled-tasks/tests/scheduled-tasks.service.spec.ts apps/chat-api/src/scheduled-tasks/tests/scheduled-task-budgets.service.spec.ts apps/chat-api/src/scheduled-tasks/tests/scheduled-tasks.controller.integration.spec.ts`

- [ ] 1.2 Update `apps/chat-api/README.md` ("Scheduled task budgets") and verify with `npm run validate:docs` and `npm run validate:specs`.

## 2. Manual check

- [ ] 2.1 Create a scheduled task on dev (flag on) and confirm `201`; confirm the task's budget shows on its page.
