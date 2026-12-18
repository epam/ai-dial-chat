# Spec Delta

## MODIFIED Requirements

### Requirement: GET /api/v1/user-config returns the full user configuration in the current shape

`UserConfigController` SHALL expose `GET /api/v1/user-config`, returning HTTP 200 with the current `UserConfig` object (version 7, documented as `UserConfigDto`) for the authenticated user. The handler calls `userConfigService.readConfig(at, bucket)` and returns the result directly. `UserConfigDto` gains `projects: ProjectsConfigDto` (`pinnedIds: string[]`, with `@ApiProperty`) and `budgets: BudgetsConfigDto` (`scheduledTasksDefault: string | null`, nullable `@ApiProperty`, and `scheduledTasksSyncPending: boolean`; see "User config holds the scheduled-tasks default budget").

Response body shape:

```json
{
  "version": 7,
  "conversations": { "pinnedIds": ["conversations/bucket/gpt-4__chat__uuid"] },
  "projects": { "pinnedIds": ["projects/bucket/q4-launch"] },
  "toolsets": { "installed": ["toolset-abc"] },
  "deployments": { "installed": [], "selectedId": null },
  "prompts": { "installed": [] },
  "skills": { "installed": [] },
  "budgets": { "scheduledTasksDefault": null, "scheduledTasksSyncPending": false }
}
```

Error codes:

- `401 Unauthorized`: missing or invalid bearer token.

**Generated-client impact:** `UserConfigDto.projects`, `ProjectsConfigDto`, `UserConfigDto.budgets` and `BudgetsConfigDto` are emitted by `npm run openapi`.

#### Scenario: Returns the stored config

- **WHEN** `GET /api/v1/user-config` is called
- **THEN** the response is 200 with body `{ "version": 7, "conversations": { "pinnedIds": [...] }, "projects": { "pinnedIds": [...] }, "toolsets": { "installed": [...] }, "deployments": { "installed": [...], "selectedId": ... }, "prompts": { "installed": [...] }, "skills": { "installed": [...] }, "budgets": { "scheduledTasksDefault": ..., "scheduledTasksSyncPending": ... } }`

## ADDED Requirements

### Requirement: User config holds the scheduled-tasks default budget

`UserConfig` SHALL carry `budgets: { scheduledTasksDefault: string | null; scheduledTasksSyncPending: boolean }`:

- `scheduledTasksDefault`: the budget id the user chose as the default for scheduled tasks, or `null` when none was chosen;
- `scheduledTasksSyncPending`: `true` while scheduled tasks that follow Default could not be moved to the current effective default because DIAL Scheduler could not be written (capability `scheduled-tasks-api`, "Save scheduled task budget assignments").

The field is additive: the config `version` stays 7. `createDefaultUserConfig`, `DEFAULT_USER_CONFIG` and `migrateConfig` in `apps/chat-api/src/user-config/dto/user-config.dto.ts` SHALL produce `{ "scheduledTasksDefault": null, "scheduledTasksSyncPending": false }` for a stored file without `budgets` or with invalid values, without rewriting the file for that alone. Both values are written only by `PUT /api/v1/scheduled-tasks/budgets`, through a `UserConfigService` method that reads the current config, changes only the `budgets` fields and writes the whole file back, as the other config mutations do. There is no `user-config` route of its own for it. The value is stored as given and MAY name a budget the user no longer holds; readers resolve it against DIAL Core's budgets.

On the client, `UserConfigContext` (`apps/chat/src/context/UserConfigContext.tsx`) is not the owner of this value: the Settings tab reads it from `GET /api/v1/scheduled-tasks/budgets`, so it always sees the value written by the last save.

#### Scenario: Old config without the field

- **WHEN** the stored `.client_data/.user-config.json` has no `budgets` key
- **THEN** `GET /api/v1/user-config` returns `"budgets": { "scheduledTasksDefault": null, "scheduledTasksSyncPending": false }` and the file is not rewritten for it

#### Scenario: Value written by a save

- **WHEN** `PUT /api/v1/scheduled-tasks/budgets` succeeds with `"defaultBudget": "PRJ/team-a"`
- **THEN** the stored config holds `"budgets": { "scheduledTasksDefault": "PRJ/team-a", "scheduledTasksSyncPending": false }` and every other field is unchanged

#### Scenario: Write failure

- **WHEN** DIAL Core fails the config write
- **THEN** the save route answers the mapped error status and the stored config is unchanged
