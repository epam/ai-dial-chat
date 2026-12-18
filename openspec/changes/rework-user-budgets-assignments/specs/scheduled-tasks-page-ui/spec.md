# Spec Delta

## ADDED Requirements

### Requirement: List page repairs scheduled task budgets left pending

When the Scheduled Tasks list page (`apps/chat/src/pages/ScheduledTasksPage/ScheduledTasksPage.tsx`) has finished its route-scoped offline-credentials check with consent present and the user connected, and the user holds two or more budgets (`UserBudgetsContext`), it SHALL read the light budget summary (`GET /api/v1/scheduled-tasks/budgets`, capability `scheduled-tasks-api`) once per entry; when the summary reports `syncPending: true` it SHALL send `PUT /api/v1/scheduled-tasks/budgets` with `{}` once, in the background. Neither call shows any UI, blocks the list, or reports a failure; a successful repair that wrote schedules refetches the list. A successful sign-in through the page's existing login banner re-runs the check, so the repair follows the sign-in.

The behaviour adds no string, no RTL impact and no telemetry, and stays behind the existing `SCHEDULED_TASKS_ENABLED` gate.

#### Scenario: Pending repair on list entry

- **WHEN** a connected user with consent and two budgets opens the list page and the summary reports `syncPending: true`
- **THEN** the page sends `PUT /api/v1/scheduled-tasks/budgets` with `{}` once and shows nothing new

#### Scenario: Nothing pending

- **WHEN** the summary reports `syncPending: false`
- **THEN** no save request is sent

#### Scenario: Not connected

- **WHEN** the check reports the user is not connected
- **THEN** no summary or save request is sent until a sign-in succeeds
