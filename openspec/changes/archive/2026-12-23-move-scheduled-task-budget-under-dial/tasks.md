## 1. Chat API contract

- [x] 1.1 Add `ScheduledTaskDialDto` and use it as `dial` in `CreateScheduledTaskBodyDto` (and so `UpdateScheduledTaskBodyDto`) and `ScheduledTaskDto`; read `body.dial?.budget` in the service, report `dial.budget` in `budgetNotHeld`, and map the stored budget to `dial` in `fromUpstreamSchedule`.

  **Verification**

  `npm run test:file -- apps/chat-api/src/scheduled-tasks/tests/create-scheduled-task.dto.spec.ts apps/chat-api/src/scheduled-tasks/tests/scheduled-tasks.controller.integration.spec.ts apps/chat-api/src/scheduled-tasks/tests/scheduled-tasks.service.spec.ts apps/chat-api/src/scheduled-tasks/tests/scheduled-tasks.mapper.spec.ts`

- [x] 1.2 Update the Swagger descriptions, regenerate the OpenAPI document and the client, and check them with `npm run openapi:check`.

## 2. Chat app

- [x] 2.1 Send and hydrate `dial.budget` in `libs/chat-hooks` (`mapFormValuesToCreateBody`, `mapScheduledTaskDtoToFormValues`) and read it in `useScheduledTaskBudgetDisplay`.

  **Verification**

  `npm run test:file -- libs/chat-hooks/src/scheduled-task/tests/scheduled-task-trigger.spec.ts apps/chat/src/pages/ScheduledTaskCreatePage/tests/ScheduledTaskCreatePage.spec.tsx apps/chat/src/pages/ScheduledTaskEditPage/tests/ScheduledTaskEditPage.spec.tsx apps/chat/src/pages/ScheduledTaskDetailPage/tests/ScheduledTaskDetailPage.spec.tsx apps/chat/src/hooks/scheduled-tasks/tests/useScheduledTaskBudgetDisplay.spec.tsx`

- [x] 2.2 Update `docs/scheduled-tasks-reuse.md` "Task budget field" and verify with `npm run validate:docs`.
