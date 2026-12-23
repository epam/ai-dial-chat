## Why

The scheduled-task create and update bodies carry the task budget as a top-level `budget`, while DIAL Scheduler keeps it under `properties.dial.budget`. The chat API contract should use the same `dial` grouping, so a task's DIAL run settings sit in one object on the wire in both directions.

## What Changes

- **BREAKING** `POST /api/v1/scheduled-tasks` and `PUT /api/v1/scheduled-tasks/:scheduleId` take `dial: { budget }` instead of a top-level `budget`. `dial.budget` is required and nullable whenever `dial` is present, so the presence of `dial` alone says whether the budget is set. A top-level `budget`, `dial: null`, `dial: {}` or a non-object `dial` is refused with `400`. Omitting `dial` keeps its meaning: Default on create, the stored budget on update.
- **BREAKING** `ScheduledTaskDto` (get, create and update responses) returns `dial: { budget }` instead of a top-level `budget`; list items still carry neither.
- A `budgetNotHeld` refusal of create or update names the field `dial.budget`.
- The generated client gains `ScheduledTaskDialDto`. `mapFormValuesToCreateBody` and `mapScheduledTaskDtoToFormValues` (`libs/chat-hooks`) and the detail page's Budget row read and write `dial.budget`. The form value in `libs/scheduled-tasks` stays `budget`.
- The per-task budget routes (`GET /api/v1/scheduled-tasks/budgets/tasks`, `PUT /api/v1/scheduled-tasks/budgets`), the upstream Scheduler payload and the feature flag do not change.

## Capabilities

### Modified Capabilities

- `scheduled-tasks-api`: the create and update bodies and `ScheduledTaskDto` carry the budget as `dial.budget`.
- `scheduled-task-create-form`: the create and edit pages send `dial: { budget }` and hydrate from `dial.budget`.
- `scheduled-task-detail-page`: the Budget row reads `dial.budget`.

## Impact

The chat app and the chat API ship together, so no compatibility shim is kept. Another client of these two routes must move its `budget` field under `dial`. No new strings, UI, RTL, accessibility or telemetry changes.
