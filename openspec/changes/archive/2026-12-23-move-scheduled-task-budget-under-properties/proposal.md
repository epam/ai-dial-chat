## Why

#10440 moved the scheduled-task budget to `dial: { budget }`, but DIAL Scheduler keeps it at `properties.dial.budget`. The chat API should use the full Scheduler path, so a task's budget has the same address on the wire and in the stored schedule.

## What Changes

- **BREAKING** `POST /api/v1/scheduled-tasks` and `PUT /api/v1/scheduled-tasks/:scheduleId` take `properties: { dial: { budget } }` (`ScheduledTaskPropertiesBodyDto`) instead of `dial: { budget }`. `budget` is required whenever `dial` is present, so the presence of `properties.dial` alone says whether the budget is set, and a field added to `properties` later does not make clients resend the budget. A top-level `budget` or `dial`, a non-object `properties` and `properties: { dial: {} }` are refused with `400`. A body without `properties.dial` (no `properties`, or `properties: {}`) keeps the old meaning of an omitted budget: Default on create, the stored budget on update.
- **BREAKING** `ScheduledTaskDto` (get, create and update responses) returns `properties: { dial: { budget } }` instead of `dial: { budget }`; list items still carry neither.
- A `budgetNotHeld` refusal of create or update names the field `properties.dial.budget`.
- `mapFormValuesToCreateBody` and `mapScheduledTaskDtoToFormValues` (`libs/chat-hooks`) and the detail page's Budget row read and write `properties.dial.budget`. The form value in `libs/scheduled-tasks` stays `budget`.
- The per-task budget routes, the upstream Scheduler payload and the feature flag do not change.

## Capabilities

### Modified Capabilities

- `scheduled-tasks-api`: the create and update bodies and `ScheduledTaskDto` carry the budget as `properties.dial.budget`.
- `scheduled-task-create-form`: the create and edit pages send `properties: { dial: { budget } }` and hydrate from `properties.dial.budget`.
- `scheduled-task-detail-page`: the Budget row reads `properties.dial.budget`.

## Impact

The chat app and the chat API ship together, and the `dial` shape of #10440 has not reached a release branch, so no compatibility shim is kept. No new strings, UI, RTL, accessibility or telemetry changes.
