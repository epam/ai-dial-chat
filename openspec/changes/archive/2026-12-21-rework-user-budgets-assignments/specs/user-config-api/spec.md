# Spec Delta

## MODIFIED Requirements

### Requirement: UserConfigService owns .client_data/.user-config.json in the user's DIAL Core bucket

`UserConfigService` in `apps/chat-api/src/user-config/user-config.service.ts` SHALL be the single owner of a JSON file called `.user-config.json`, stored at `.client_data/.user-config.json` in the user's personal DIAL Core bucket. No other service of this BFF reads or writes this file directly; DIAL Scheduler reads `scheduler.budget` from it.

The file format is versioned (`CURRENT_CONFIG_VERSION = 7`, `apps/chat-api/src/user-config/dto/user-config.dto.ts`):

```ts
interface ConversationsConfig {
  pinnedIds: string[];
}

interface ProjectsConfig {
  pinnedIds: string[]; // pinned projects/{bucket}/{path} ids
}

interface ToolsetsConfig {
  installed: string[];
}

interface DeploymentsConfig {
  installed: string[];
  selectedId: string | null;
}

interface PromptsConfig {
  installed: string[]; // favorited prompts/{bucket}/{path} ids
}

interface SkillsConfig {
  installed: string[]; // favorited skill resource URLs
}

interface ChatConfig {
  budget?: string; // budget id for Chat's own DIAL Core calls; missing = DIAL Core default
  [key: string]: unknown; // other sub-keys are kept as stored
}

interface SchedulerConfig {
  budget?: string; // Scheduled tasks default, read by DIAL Scheduler; missing = DIAL Core default
  [key: string]: unknown; // other sub-keys (for example future Scheduler keys) are kept as stored
}

interface UserConfig {
  version: number;
  conversations: ConversationsConfig;
  projects: ProjectsConfig;
  toolsets: ToolsetsConfig;
  deployments: DeploymentsConfig;
  prompts: PromptsConfig;
  skills: SkillsConfig;
  chat?: ChatConfig;
  scheduler?: SchedulerConfig;
  legacyMigrationDone?: boolean; // internal flag, see below
}
```

**Default config.** `createDefaultUserConfig()` returns a fresh object per call. It is used for a missing file (`404`), a parse error, or an empty bucket path.

Any other failed read SHALL NOT fall back to the default: a non-ok status other than `404` (5xx, `429`, `403`), or a thrown network error. `readConfig` rethrows it through `handleDialSdkError` (context `user-config.readConfig`), so neither the read nor a mutation built on it writes a default config over the user's stored file.

The default:

```json
{ "version": 7, "conversations": { "pinnedIds": [] }, "projects": { "pinnedIds": [] }, "toolsets": { "installed": [] }, "deployments": { "installed": [], "selectedId": null }, "prompts": { "installed": [] }, "skills": { "installed": [] } }
```

The default config has no `chat` and no `scheduler` object.

`migrateConfig(raw, userBucket)` upgrades any stored value to the current v7 shape:

- **Null / non-object:** the default config.
- **v1 shape** (top-level `pinnedConversationIds` present, no nested `conversations`): the default config, with `pinnedConversationIds` lifted into `conversations.pinnedIds` (filtering non-strings).
- **v2+ shape:** each section's array is read, filtering non-strings. In addition:
  - `projects.pinnedIds` is read when present, and is `[]` otherwise, so a v6 file gains an empty `projects` section;
  - `deployments.selectedId` is kept only when it is a string (else `null`);
  - a bare (non-`prompts/`-prefixed) `prompts.installed` entry is qualified as `prompts/{userBucket}/{entry}`;
  - `chat` and `scheduler` are kept when they are objects, with every sub-key unchanged except a `budget` that is not a string, which is dropped (unset); a non-object value is dropped; a missing object stays missing, so a v7 file written before these sections reads as unset and is written back without them. Chat reads only `budget` from them. `scheduler` is a fixed path that DIAL Scheduler reads, so it stays top-level (the config is not nested under `chat`);
  - `legacyMigrationDone` is kept only when `true`;
  - `version` is set to 7;
  - every other top-level key is carried through unchanged, so a section a newer BFF version wrote survives a rollback to this one and the next write-back keeps it. A key written by another component (for example DIAL Scheduler) survives every write of this BFF the same way. The known sections above always win over a stored value of the same key.

**File path migration (old → new):**

1. On `readConfig`, the service first tries to download `.client_data/.user-config.json`.
2. If DIAL Core returns `404`, or the file is not valid JSON, it falls back to downloading `.user-config.json` (the legacy path).
3. If the legacy file is found, `migrateConfig` is applied, the result is written to the new path, and the old path is deleted. The delete is best effort: a failure is logged with `logger.warn`, not thrown.
4. Migration writes are best effort too. A failed write is logged with `logger.warn`, the migrated config is still returned, and the legacy file is kept so the next read retries.
5. If neither path yields data, the default config is returned.

**Upload format:** unchanged — `multipart/form-data` via `FormData`.

**SDK error field:** unchanged — `client.uploadFile` resolves with `{ error, response }`.

#### Scenario: Missing file falls back to default config

- **WHEN** `readConfig` is called, `.client_data/.user-config.json` does not exist, and `.user-config.json` does not exist
- **THEN** `readConfig` returns the default v7 config without throwing

#### Scenario: A failed read is rethrown instead of overwriting the stored config

- **WHEN** DIAL Core answers the download of `.client_data/.user-config.json` with `503`, `429` or another non-`404` error, or the request throws
- **THEN** `readConfig` rethrows the mapped error and writes nothing, and a mutation such as `updatePin` fails without uploading a config

#### Scenario: Corrupt file falls back to default config

- **WHEN** `readConfig` is called and the stored file contains invalid JSON
- **THEN** `readConfig` returns the default v7 config without throwing

#### Scenario: Legacy v1 file is migrated to the current shape on first read

- **WHEN** `readConfig` is called, `.client_data/.user-config.json` does not exist, and `.user-config.json` exists with `{ "version": 1, "pinnedConversationIds": ["conv-1"] }`
- **THEN** the returned config is the default v7 config with `conversations.pinnedIds = ["conv-1"]` (plus `legacyMigrationDone: true` once legacy installation files have been consolidated)
- **AND** the migrated config is written to `.client_data/.user-config.json`

#### Scenario: v6 file gains an empty projects section

- **WHEN** `.client_data/.user-config.json` contains a valid v6 config without `projects`
- **THEN** the returned config has `version: 7` and `projects: { pinnedIds: [] }`, and every other section is unchanged

#### Scenario: v7 file at new path is returned as-is

- **WHEN** `readConfig` is called and `.client_data/.user-config.json` contains a valid v7 config with `legacyMigrationDone: true`
- **THEN** the stored config is returned without falling back to the legacy path

#### Scenario: A newer version's section survives a rollback

- **WHEN** the stored config is `{ "version": 8, …, "workspaces": { "pinnedIds": ["workspaces/bucket/w1"] } }` and this BFF reads it
- **THEN** the returned config has `version: 7` and keeps `workspaces` unchanged, so a later write-back does not drop it

#### Scenario: Non-string entries in any array are filtered during migration

- **WHEN** a stored file contains `{ "version": 2, "conversations": { "pinnedIds": ["valid", 42, null] }, "toolsets": { "installed": [] }, "deployments": { "installed": [] } }`
- **THEN** `conversations.pinnedIds` is `["valid"]` in the returned config

#### Scenario: v7 file without budget sections reads as unset

- **WHEN** the stored v7 config has no `chat` and no `scheduler` key
- **THEN** both budgets read as unset, the file is not rewritten for that alone, and a later pin write uploads a config that still has no `chat` and no `scheduler` key

#### Scenario: Stored Scheduled tasks default is read

- **WHEN** the stored config has `"scheduler": { "budget": "PRJ/team-a", "retries": 2 }` and `"chat": { "budget": 7 }`
- **THEN** the returned config has `scheduler` `{ "budget": "PRJ/team-a", "retries": 2 }` and `chat` without `budget`

#### Scenario: Unknown top-level key survives a write

- **WHEN** the stored config has `"workflow": { "mode": "x" }`, a key this BFF does not model, and the user pins a conversation
- **THEN** the uploaded config still has `"workflow": { "mode": "x" }` unchanged

### Requirement: GET /api/v1/user-config returns the full user configuration in the current shape

`UserConfigController` SHALL expose `GET /api/v1/user-config`, returning HTTP 200 with the current `UserConfig` object (version 7, documented as `UserConfigDto`) for the authenticated user. The handler calls `userConfigService.readConfig(at, bucket)` and returns the result directly. `UserConfigDto` gains `projects: ProjectsConfigDto` (`pinnedIds: string[]`, with `@ApiProperty`), optional `chat: ChatConfigDto` and `scheduler: SchedulerConfigDto` (each with an optional `budget: string`, `@ApiPropertyOptional`; see "User config holds the Chats and Scheduled tasks budgets"). Sub-keys other than `budget` are stored and written back but are not part of the DTOs. Top-level keys the BFF does not model are stored and written back but are not part of `UserConfigDto`.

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
  "chat": { "budget": "ORG/personal" }
}
```

Error codes:

- `401 Unauthorized`: missing or invalid bearer token.

**Generated-client impact:** `UserConfigDto.projects`, `ProjectsConfigDto`, `UserConfigDto.chat`, `ChatConfigDto`, `UserConfigDto.scheduler` and `SchedulerConfigDto` are emitted by `npm run openapi`.

#### Scenario: Returns the stored config

- **WHEN** `GET /api/v1/user-config` is called
- **THEN** the response is 200 with body `{ "version": 7, "conversations": { "pinnedIds": [...] }, "projects": { "pinnedIds": [...] }, "toolsets": { "installed": [...] }, "deployments": { "installed": [...], "selectedId": ... }, "prompts": { "installed": [...] }, "skills": { "installed": [...] } }`, plus `chat` and `scheduler` when the stored config has them

## ADDED Requirements

### Requirement: User config holds the Chats and Scheduled tasks budgets

`UserConfig` SHALL carry two optional top-level objects, of which Chat reads and writes only the `budget` key:

- `chat.budget` — the budget Chat's own DIAL Core calls are charged to (the Chats budget of capability `settings-package-tab`); missing means the DIAL Core default;
- `scheduler.budget` — the Scheduled tasks default: the budget DIAL Scheduler charges a task that follows Default; missing means DIAL Scheduler falls back to the DIAL Core default at run time. The path `scheduler.budget` is the contract with DIAL Scheduler and SHALL NOT move.

Both are additive: the config `version` stays 7, and a missing object or a missing `budget` key reads as unset. Chat SHALL write a `budget` by spreading the stored object and setting only `budget`, so any other sub-key survives; SHALL clear it by removing the `budget` key; and SHALL NOT add either object to a file that lacks it except to store a value. A stored value MAY name a budget the user no longer holds; readers resolve it against DIAL Core's budgets (see `settings-package-tab`).

On the client, `UserConfigContext` (`apps/chat/src/context/UserConfigContext.tsx`) owns both values as loaded by `GET /api/v1/user-config`, and applies the `{ chat, scheduler }` answer of "PATCH /api/v1/user-config/budgets sets the Chats and Scheduled tasks budgets" after a successful save; nothing else is reloaded.

#### Scenario: Old config without the objects

- **WHEN** the stored `.client_data/.user-config.json` has neither `chat` nor `scheduler`
- **THEN** both budgets read as unset, `GET /api/v1/user-config` returns neither key, and the file is not rewritten for it

#### Scenario: Client sees a saved value

- **WHEN** the budgets `PATCH` answers `200 { "chat": "ORG/personal", "scheduler": "PRJ/team-a" }`
- **THEN** `UserConfigContext` holds `chat.budget: "ORG/personal"` and `scheduler.budget: "PRJ/team-a"` without a new `GET /api/v1/user-config` or `GET /api/v1/user/budgets`

### Requirement: PATCH /api/v1/user-config/budgets sets the Chats and Scheduled tasks budgets

`UserConfigController` SHALL expose `PATCH /api/v1/user-config/budgets` (operationId `updateUserConfigBudgets`, normal generated method), session-authenticated and CSRF-protected like every state-changing route, not gated by `ENABLED_FEATURES`. The body is `{ "chat"?: string | null, "scheduler"?: string | null }`:

- an absent key leaves that value unchanged; `null` removes the `budget` key of that object (other sub-keys stay); a string sets `budget` by spreading the stored object (creating the object when the file lacks it);
- a string SHALL match the `X-DIAL-BUDGET` value rule of capability `user-budget-header-forwarding` (one string of at most 256 characters, `<costObject>/<id>`, no `%`); unknown properties are rejected; a violation answers `400` before any DIAL Core call;
- when the body sets a string, the BFF SHALL check the given ids with one `UserBudgetsService.assertBudgetsHeld` call (the helper shared with capability `scheduled-tasks-api`, which reads the caller's budgets with the session token) and answer `400` when one is not in the caller's `budgets`; when that read fails, the error is mapped as the `user` routes do; in both cases nothing is written. A body that only clears or omits values reads no budgets.

On success the service reads the current config, changes only `chat.budget` and/or `scheduler.budget`, writes the whole file back (every other section, every other sub-key and every unknown top-level key unchanged), and answers `200` with both stored values, `null` for an unset one:

```json
{ "chat": "ORG/personal", "scheduler": null }
```

A failed config read or write answers the mapped error status and leaves the stored config unchanged. The route does not touch DIAL Core's default budget (`PUT /api/v1/user/budgets/default`). Every status (`200`, `400`, `401`, `403` for CSRF, `502`, `503`) has an `@ApiResponse`; request and response DTOs carry `@ApiProperty` on every field. `npm run openapi` and `npm run openapi:check` run in the same change, and the app calls it through a wrapper in `apps/chat/src/server-api/`. The values are not logged beyond the existing request logging; no metric or telemetry is added.

#### Scenario: Set both values

- **WHEN** a user who holds `ORG/personal` and `PRJ/team-a` sends `{ "chat": "ORG/personal", "scheduler": "PRJ/team-a" }`
- **THEN** the response is `200 { "chat": "ORG/personal", "scheduler": "PRJ/team-a" }`, the stored config holds both values, and DIAL Core's default budget is not changed

#### Scenario: Set one value

- **WHEN** the stored config has `scheduler.budget: "PRJ/team-a"` and the body is `{ "chat": "ORG/personal" }`
- **THEN** the stored config holds `chat.budget: "ORG/personal"` and still `scheduler.budget: "PRJ/team-a"`

#### Scenario: Clear a value

- **WHEN** the body is `{ "scheduler": null }`
- **THEN** the stored `scheduler` object has no `budget` key, the response carries `"scheduler": null`, and no DIAL Core budgets read is made

#### Scenario: Malformed value

- **WHEN** the body is `{ "chat": "a/b/c" }`, `{ "scheduler": 7 }`, `{ "chat": "" }` or has an extra property
- **THEN** the response is `400`, no DIAL Core call is made and nothing is written

#### Scenario: Budget not held

- **WHEN** the body is `{ "scheduler": "PRJ/other" }` and the caller's budgets do not include `PRJ/other`
- **THEN** the response is `400` and the stored config is unchanged

#### Scenario: Unknown keys survive the write

- **WHEN** the stored config has a top-level `"workflow": { "mode": "x" }` and the body is `{ "chat": "ORG/personal" }`
- **THEN** the written config still has `"workflow": { "mode": "x" }` and every other section unchanged

#### Scenario: Other sub-keys of scheduler survive

- **WHEN** the stored config has `"scheduler": { "budget": "PRJ/team-a", "retries": 2 }` and the body is `{ "scheduler": "ORG/personal" }`, then later `{ "scheduler": null }`
- **THEN** the stored `scheduler` is first `{ "budget": "ORG/personal", "retries": 2 }`, then `{ "retries": 2 }`
