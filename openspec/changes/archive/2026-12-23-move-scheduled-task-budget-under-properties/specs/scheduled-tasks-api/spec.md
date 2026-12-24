## MODIFIED Requirements

### Requirement: Create scheduled task with validated chat_completion body and no upstream url

`POST /api/v1/scheduled-tasks` SHALL accept `CreateScheduledTaskBodyDto`:

```json
{
  "displayName": "Daily summary",
  "trigger": { "date": "2026-07-24T09:00:00.000Z" },
  "model": "gpt-4.1-mini-2025-04-14",
  "prompt": "Summarize my inbox",
  "description": "Summarizes unread inbox items every morning",
  "properties": { "dial": { "budget": "PRJ/team-a" } }
}
```

or with `"trigger": { "cron": { "fields": { "minute": "0", "hour": "*" } } }` in place of `date`. `displayName`, `trigger` (exactly one of `date` or `cron.fields`), `model`, and a string `prompt` are required; `displayName` is `@MaxLength(256)` and rejects control characters (`@Matches(/^[^\p{Cc}]*$/u)`), and `prompt` is `@MaxLength(50000)` (bounds from `apps/chat-api/src/common/validators/entity-field-limits.ts`, see `entity-field-limits`); `skillUrls` is an optional string array and rejects null, and empty/whitespace-only prompt is allowed only with an effective skill; `description` is optional (`@IsOptional() @IsString() @MaxLength(500)`) and, when omitted or empty, MUST NOT be sent to DIAL Scheduler; `properties` is an optional object (`ScheduledTaskPropertiesBodyDto`) with an optional `dial` (`ScheduledTaskDialDto`) whose `budget`, required whenever `dial` is present, is either `null` (the task follows the Scheduled tasks default) or a budget id; a non-object `properties`, a non-object `dial` and a `dial` without `budget` (`properties: { dial: {} }`) are refused with `400`, and so are a top-level `budget` and a top-level `dial` field (the global `ValidationPipe` forbids unknown properties); `properties.dial.budget` is used only while `features.scheduledTaskBudgetsEnabled` is on and ignored otherwise (see "Scheduled task budget is a body field written to properties.dial" and "Scheduled-task budgets are behind a feature flag"). The DTO SHALL NOT accept a client-supplied `service_id` or `stream` field — both are fixed/derived server-side (see below) and are not client-controllable.

The service SHALL build the upstream body server-side with `service_id` set from `SCHEDULER_SERVICE_ID` (read once at `SchedulerUpstreamClient` construction; see the "SCHEDULER_APP_ID and SCHEDULER_SERVICE_ID environment configuration" requirement) and `properties`:

- `target_type: "chat_completion"`
- `api_version`: `DialClientService.dialApiVersion` (the same value `ChatService.sendCompletion` sends as `api-version`, backed by `DIAL_API_VERSION`, defaulting to `2024-10-21`)
- `create_conversation: true` — required for the Scheduler run to create a conversation under the reserved `.scheduler/{scheduleId}/{runId}/` path; kept for the current DIAL Scheduler although the planned one reads `dial.create_conversation`
- with `features.scheduledTaskBudgetsEnabled` on: `dial`: `{ "budget": <budget id or null>, "create_conversation": true }`, and `extra_headers`: `{ "X-DIAL-BUDGET": "<budget>" }` when the task has an explicit budget, otherwise `{}`; the value comes from the request body's `properties.dial.budget` field, never from an incoming `X-DIAL-BUDGET` request header, which the route then ignores (see "Scheduled task budget is a body field written to properties.dial")
- with `features.scheduledTaskBudgetsEnabled` off: no `dial`, and `extra_headers`: `{ "X-DIAL-BUDGET": "<budget>" }` when the create request carried a valid `X-DIAL-BUDGET` header (capability `user-budget-header-forwarding`), otherwise `{}`, as before this change: a snapshot of the Chats budget at save time
- `retry: null` — fixed
- `timeout: null` — fixed
- `payload: { stream: true, messages: [{ role: "user", content: prompt, custom_content?: { skills: [{ url }] } }], model }` (the extension is present only with an effective skill) — `stream` is fixed (not client-controllable) and appears only inside `properties.payload`

and a top-level `description` field (mapped 1:1, never merged into `properties` or `properties.payload`) when provided. A create sends no `metadata`. `properties` SHALL NOT contain a `url` field; the BFF does not choose the chat-completion target for DIAL Scheduler. On success it SHALL call `POST {DIAL_CORE_URL}/v1/deployments/applications/{SCHEDULER_APP_ID}/route/v1/schedules/`, return **201** with `CreatedScheduledTaskDto` (at least `id`, `displayName`, `trigger`), and invalidate that user's list cache.

#### Scenario: Valid create request succeeds

- **WHEN** a request with a valid `displayName`, one trigger variant, `model`, and `prompt` is submitted by an authenticated, feature-enabled user, and `SCHEDULER_SERVICE_ID` is configured with a given value
- **THEN** the response is `201 Created` with the created schedule's `id`, `displayName`, and `trigger`, and the upstream body sent included `service_id` equal to the configured `SCHEDULER_SERVICE_ID` value and `properties.target_type: "chat_completion"`

#### Scenario: Upstream properties include the fixed Scheduler call fields

- **WHEN** a valid create request without `properties` and without an `X-DIAL-BUDGET` header is submitted
- **THEN** the upstream request body's `properties` includes `create_conversation: true`, `extra_headers: {}`, `retry: null`, and `timeout: null`, and `properties.payload` contains `stream: true`, `messages`, and `model`; `properties` itself has no `stream` key, and the body has no `metadata`; `properties.dial` is `{ "budget": null, "create_conversation": true }` with `features.scheduledTaskBudgetsEnabled` on and absent with it off

#### Scenario: Picked package is stored in extra_headers

- **WHEN** `features.scheduledTaskBudgetsEnabled` is off and a valid create request carries `X-DIAL-BUDGET: PRJ/team-a` and the body `"properties": { "dial": { "budget": "ORG/personal" } }`
- **THEN** the upstream request body's `properties.extra_headers` is `{ "X-DIAL-BUDGET": "PRJ/team-a" }`, `properties` has no `dial`, the body `properties.dial.budget` is ignored, and the Scheduler route call itself carries no `X-DIAL-BUDGET`

#### Scenario: Malformed budget header on create

- **WHEN** `features.scheduledTaskBudgetsEnabled` is off and a create request carries `X-DIAL-BUDGET: a/b/c`
- **THEN** the response is `400 Bad Request` and DIAL Core is never called; with the flag on the header is ignored and does not cause a `400`

#### Scenario: Body budget is stored with the flag on

- **WHEN** `features.scheduledTaskBudgetsEnabled` is on and a valid create request carries the header `X-DIAL-BUDGET: ORG/personal` and the body `"properties": { "dial": { "budget": "PRJ/team-a" } }`, a budget the user holds
- **THEN** the upstream request body's `properties.dial` is `{ "budget": "PRJ/team-a", "create_conversation": true }` and its `properties.extra_headers` is `{ "X-DIAL-BUDGET": "PRJ/team-a" }`, taken from the body

#### Scenario: Upstream properties carry no url

- **WHEN** a valid create request is submitted with either a `date` or a `cron` trigger
- **THEN** the upstream `POST` request body's `properties` has no `url` key, while `target_type`, `api_version`, `create_conversation`, `extra_headers`, `retry`, `timeout`, and `payload` are still present (and `dial` with `features.scheduledTaskBudgetsEnabled` on)

#### Scenario: Upstream api_version matches the interactive chat completion API version

- **WHEN** a valid create request is submitted and `DialClientService.dialApiVersion` resolves to a given value (from `DIAL_API_VERSION`, defaulting to `2024-10-21`)
- **THEN** the upstream request body's `properties.api_version` equals that same value

#### Scenario: A client-supplied service_id or stream field is rejected

- **WHEN** a create request body includes a `service_id` and/or `stream` field
- **THEN** the response is `400 Bad Request` (the global `ValidationPipe`'s `forbidNonWhitelisted: true` rejects the unknown property) and DIAL Core is never contacted

#### Scenario: Missing required field is rejected

- **WHEN** `displayName`, `trigger`, or `model` is missing/empty, `prompt` is missing or not a string, or both trimmed `prompt` and the effective skill are empty
- **THEN** the response is `400 Bad Request` and DIAL Core is never called

#### Scenario: Over-limit display name or instructions is rejected

- **WHEN** `displayName` is longer than 256 characters or contains a control character such as a line break, or `prompt` is longer than 50000 characters
- **THEN** the response is `400 Bad Request` and DIAL Core is never called; a printable `displayName` (including letters such as `p` or `C` and braces) is accepted

#### Scenario: Both trigger variants or neither is rejected

- **WHEN** `trigger` contains both `date` and `cron`, or neither
- **THEN** the response is `400 Bad Request`

#### Scenario: Invalid cron fields are rejected

- **WHEN** `cron.fields` is empty, contains an unsupported key or non-string value, or contains a value outside that field's valid range
- **THEN** the response is `400 Bad Request` and DIAL Core is never called

#### Scenario: Description is included in the upstream request when provided

- **WHEN** a valid create request includes `description: "Summarizes unread inbox items every morning"`
- **THEN** the upstream request body includes a top-level `description` field with that exact value, and it is absent from `properties` and `properties.payload`

#### Scenario: Description exceeding 500 characters is rejected

- **WHEN** `description` is present and longer than 500 characters
- **THEN** the response is `400 Bad Request` and DIAL Core is never called

#### Scenario: Omitted description is not sent upstream

- **WHEN** a valid create request omits `description`
- **THEN** the upstream request body has no `description` field

Skill-bearing requests SHALL additionally meet the server capability-validation and Scheduler forwarding requirements in this capability.

#### Scenario: Skill-only create is accepted

- **WHEN** a valid request includes `prompt: ""` and one valid skill reference with an explicitly supporting model/agent
- **THEN** it succeeds with 201 and persists the message-level skill extension

#### Scenario: Top-level budget is refused

- **WHEN** a create body carries `"budget": "PRJ/team-a"` at the top level, `"properties": { "dial": null }` or `"properties": { "dial": {} }`
- **THEN** the response is `400` and neither DIAL Core nor DIAL Scheduler is called

### Requirement: Update scheduled task

`PUT /api/v1/scheduled-tasks/:scheduleId` SHALL accept the same `UpdateScheduledTaskBodyDto` shape as create (`displayName`, `trigger`, `model`, `prompt`, optional array `skillUrls?: string[]`, optional `description` (≤500 chars), optional `properties` object with a required `dial.budget` (`null` or a budget id); no top-level `budget` or `dial`; no client-supplied `service_id` or `stream`), apply the same server-side `service_id` (from `SCHEDULER_SERVICE_ID`)/`target_type`/`api_version`/`create_conversation`/`dial`/`extra_headers`/`retry`/`timeout`/`payload` (including `properties.payload.stream: true`)/`description` construction as create (per the state of `features.scheduledTaskBudgetsEnabled`), with these differences:

- with the flag off, an update without an `X-DIAL-BUDGET` header keeps the `X-DIAL-BUDGET` entry the task's stored `properties.extra_headers` already holds, as before this change;
- with the flag on, an update whose body omits `properties.dial` (no `properties`, or `properties: {}`) keeps the budget the task already holds, read from the schedule the BFF loads before the update with the read rule of "Scheduled task carries its budget"; a legacy task whose only budget is an `X-DIAL-BUDGET` header gets that value copied into `properties.dial.budget` and keeps the header;
- in both states the stored `metadata` is sent back unchanged (DIAL Scheduler replaces `metadata` on `PUT`), and a schedule without `metadata` gets none.

It SHALL proxy `PUT {DIAL_CORE_URL}/v1/deployments/applications/{SCHEDULER_APP_ID}/route/v1/schedules/{scheduleId}` with the session bearer token, re-pause the task when it was paused before the update (see "Updates keep a paused task paused"), return `200 OK` with the updated `ScheduledTaskDto`, and invalidate that user's list cache on success.

#### Scenario: Valid update succeeds and invalidates list cache

- **WHEN** an authenticated, feature-enabled user submits a valid update body for an existing `scheduleId`
- **THEN** the response is `200 OK` with the updated schedule, and a subsequent `listScheduledTasks` call for that user does not return stale cached data

#### Scenario: Update carries the same fixed Scheduler call properties as create

- **WHEN** an authenticated, feature-enabled user submits a valid update body for an existing `scheduleId`
- **THEN** the upstream `PUT` request body's `properties` includes `create_conversation: true`, `dial` (flag on only) and `extra_headers` built as on create, `retry: null`, and `timeout: null`, with `stream: true` only inside `properties.payload`, matching the create request shape, and `service_id` equals the configured `SCHEDULER_SERVICE_ID` value

#### Scenario: Update refreshes the stored package snapshot

- **WHEN** `features.scheduledTaskBudgetsEnabled` is off, a task holds `{ "X-DIAL-BUDGET": "ORG/personal" }` and `metadata` `{ "other": "x" }`, and the update request carries `X-DIAL-BUDGET: PRJ/team-a`
- **THEN** the upstream `PUT` body's `properties.extra_headers` is `{ "X-DIAL-BUDGET": "PRJ/team-a" }`, `properties` has no `dial`, and its `metadata` is still `{ "other": "x" }`

#### Scenario: Update writes the body budget with the flag on

- **WHEN** `features.scheduledTaskBudgetsEnabled` is on, a task holds `properties.dial.budget: "ORG/personal"` and `{ "X-DIAL-BUDGET": "ORG/personal" }`, its `metadata` is `{ "other": "x" }`, and an update body carries `"properties": { "dial": { "budget": "PRJ/team-a" } }`, a budget the user holds
- **THEN** the upstream `PUT` body's `properties.dial.budget` is `PRJ/team-a`, its `properties.extra_headers` is `{ "X-DIAL-BUDGET": "PRJ/team-a" }`, and its `metadata` is still `{ "other": "x" }`

#### Scenario: Update without a pick keeps the stored snapshot

- **WHEN** `features.scheduledTaskBudgetsEnabled` is off, a task holds `{ "X-DIAL-BUDGET": "PRJ/team-a" }`, and an update request carries no `X-DIAL-BUDGET` (for example while the client's budget list has not loaded)
- **THEN** the upstream `PUT` body's `properties.extra_headers` is still `{ "X-DIAL-BUDGET": "PRJ/team-a" }`, read from the schedule the BFF loads before the update; a task that holds no budget keeps `{}`

#### Scenario: Update keeps a legacy header budget with the flag on

- **WHEN** `features.scheduledTaskBudgetsEnabled` is on, a legacy task has no `properties.dial`, holds `{ "X-DIAL-BUDGET": "PRJ/team-a" }` and `metadata` `{ "other": "x" }`, and an update body omits `properties`
- **THEN** the upstream `PUT` body has `properties.dial` `{ "budget": "PRJ/team-a", "create_conversation": true }`, `properties.extra_headers` still `{ "X-DIAL-BUDGET": "PRJ/team-a" }` and `metadata` still `{ "other": "x" }`, and the BFF reads no DIAL Core budgets; a task that has neither `dial` nor the header is written with `properties.dial.budget: null` and `extra_headers: {}`

#### Scenario: Update switches an explicit budget to Default

- **WHEN** `features.scheduledTaskBudgetsEnabled` is on, a task holds `{ "X-DIAL-BUDGET": "PRJ/team-a" }` and an update body carries `"properties": { "dial": { "budget": null } }`
- **THEN** the upstream `PUT` body has `properties.dial.budget: null` and no `X-DIAL-BUDGET` key in `properties.extra_headers`

#### Scenario: Update ignores the incoming budget header

- **WHEN** `features.scheduledTaskBudgetsEnabled` is on, an update request carries the header `X-DIAL-BUDGET: ORG/personal` and its body omits `properties`
- **THEN** the stored budget is kept, as if the header were absent

#### Scenario: Update body properties carry no url

- **WHEN** an authenticated, feature-enabled user submits a valid update body for an existing `scheduleId`, including one whose stored upstream schedule still has a `properties.url`
- **THEN** the upstream `PUT` request body's `properties` has no `url` key

#### Scenario: Update of unknown schedule id returns 404

- **WHEN** DIAL Core returns 404 for the given `scheduleId` on update
- **THEN** the response is `404 Not Found` and no cache invalidation occurs

#### Scenario: Invalid update body is rejected

- **WHEN** the update body fails the same validation as create (missing field, both/neither trigger variant, `description` over 500 characters, a client-supplied `service_id` and/or `stream` field, or a `target_type` other than `chat_completion` if present)
- **THEN** the response is `400 Bad Request`

Before validation the service SHALL resolve the effective skill from authoritative existing detail: omitted `skillUrls` preserves it; [] removes all skills; a nonempty array replaces the selection. Validate effective content and authoritative model support before any upstream mutation.

#### Scenario: Clearing the only content fails

- **WHEN** PUT removes a saved skill with `skillUrls: []` and leaves prompt empty/whitespace
- **THEN** the server returns typed 400 for missing instructions-or-skill and does not alter the saved task

### Requirement: Scheduled task budget is a body field written to properties.dial

This requirement applies while `features.scheduledTaskBudgetsEnabled` is on (see "Scheduled-task budgets are behind a feature flag"). The create and update bodies (`CreateScheduledTaskBodyDto`, `UpdateScheduledTaskBodyDto`) SHALL accept an optional `properties` object (`ScheduledTaskPropertiesBodyDto`, the same path as the schedule's `properties.dial` it is written to) with an optional `dial` (`ScheduledTaskDialDto`) with a `budget` field, required whenever `dial` is present: `null` means the task follows **Default** (the Scheduled tasks default, `scheduler.budget` of capability `user-config-api`, which DIAL Scheduler resolves at run time), a string names an explicit budget. A string SHALL match the `X-DIAL-BUDGET` value rule of capability `user-budget-header-forwarding` (one string of at most 256 characters, two path elements, no `%`), else the request is refused with `400` before any upstream call. A non-object `properties`, `properties: { dial: null }`, a `dial` without `budget` (`properties: { dial: {} }`) and a top-level `budget` or `dial` field SHALL be refused with `400` the same way, so the presence of `properties.dial` alone says whether a body sets the budget. A body without `properties.dial` (no `properties`, or `properties: {}`) SHALL NOT set the budget: on create it SHALL mean `null`, on update the task keeps its budget. A field added to `properties` later is keyed on its own presence, so sending it does not require resending the budget.

Only when the body names an explicit budget SHALL the BFF check it with `UserBudgetsService.assertBudgetsHeld` (exported by `UserBudgetsModule`; it reads the caller's budgets from DIAL Core with the session token, and is shared with the per-task save and `PATCH /api/v1/user-config/budgets` of capability `user-config-api`) before writing the schedule. When the budget is not in the caller's `budgets` it SHALL refuse with `400` and `code: "budgetNotHeld"` (member of `ScheduledTaskErrorCode`, field `properties.dial.budget`) without calling DIAL Scheduler. When that DIAL Core read fails, the BFF SHALL map the error as the `user` routes do and SHALL NOT write the schedule. A body with `properties.dial.budget: null` or without `properties.dial` SHALL NOT read DIAL Core budgets, so a DIAL Core outage does not block an ordinary create or edit.

Every schedule the BFF writes (create, update, per-task save) SHALL carry:

- `properties.dial`: `{ "budget": "<id>", "create_conversation": true }` for an explicit budget, `{ "budget": null, "create_conversation": true }` for Default;
- `properties.create_conversation: true` (deprecated, kept for the current DIAL Scheduler);
- for an explicit budget, `properties.extra_headers["X-DIAL-BUDGET"]` with the same id, so the current DIAL Scheduler, which ignores `properties.dial`, still charges the run to it;
- for Default, no `X-DIAL-BUDGET` entry in `properties.extra_headers`; an entry already stored under any letter case is removed.

The BFF SHALL NOT resolve the Scheduled tasks default itself, SHALL NOT write a budget mark into `metadata`, and SHALL NOT rewrite a schedule when a default changes. On a DIAL Scheduler that does not support `properties.dial` a Default task runs without a budget header, so DIAL Core charges its own default or refuses the run under `budgetMandatory`; this is a release dependency of the change, not BFF behaviour.

#### Scenario: Explicit budget written twice

- **WHEN** a create body has `"properties": { "dial": { "budget": "PRJ/team-a" } }` and the caller holds `PRJ/team-a`
- **THEN** the schedule is written with `properties.dial.budget: "PRJ/team-a"` and `properties.extra_headers` `{ "X-DIAL-BUDGET": "PRJ/team-a" }`

#### Scenario: Default written as null without a header

- **WHEN** a create body has `"properties": { "dial": { "budget": null } }`
- **THEN** the schedule is written with `properties.dial` `{ "budget": null, "create_conversation": true }`, `properties.create_conversation: true` and `properties.extra_headers: {}`, and DIAL Core budgets are not read

#### Scenario: Default does not depend on DIAL Core

- **WHEN** DIAL Core's budgets endpoint is unreachable and a create body omits `properties`
- **THEN** the task is created with `properties.dial.budget: null`

#### Scenario: Budget the caller does not hold

- **WHEN** a create body has `"properties": { "dial": { "budget": "PRJ/other" } }` and the caller's budgets do not include it
- **THEN** the response is `400` with `code: "budgetNotHeld"` and DIAL Scheduler is never called

#### Scenario: Properties without dial leave the budget unset

- **WHEN** a create body has `"properties": {}`, or an update body for a task holding `PRJ/team-a` has `"properties": {}`
- **THEN** the created task follows Default with `properties.dial.budget: null`, the updated task keeps `PRJ/team-a`, and DIAL Core budgets are not read

#### Scenario: Malformed body budget

- **WHEN** a create body has `"properties": { "dial": { "budget": "a/b/c" } }`, `"properties": { "dial": { "budget": 7 } }`, `"properties": { "dial": null }`, `"properties": { "dial": {} }` or a top-level `"budget": "PRJ/team-a"`
- **THEN** the response is `400` and neither DIAL Core nor DIAL Scheduler is called

### Requirement: Scheduled-task budgets are behind a feature flag

The scheduled-task budget behaviour SHALL be gated by the feature `FeatureKey.ScheduledTaskBudgetsEnabled` (`features.scheduledTaskBudgetsEnabled`, env `SCHEDULED_TASK_BUDGETS_ENABLED`, default **off**; capability `feature-flags-service`). The flag states that the deployed DIAL Scheduler resolves task budgets (`properties.dial`, `scheduler.budget`); nothing detects the Scheduler version. It is resolved per request for the session user, like `features.scheduledTasksEnabled`.

| | Flag off (default) | Flag on |
| --- | --- | --- |
| `POST`/`PUT /api/v1/scheduled-tasks[/:scheduleId]` | as before this change: a valid incoming `X-DIAL-BUDGET` is validated and copied into `properties.extra_headers`; an update without it keeps the stored header; the body `properties.dial.budget` is ignored; no `properties.dial` is written and no DIAL Core budgets are read | "Scheduled task budget is a body field written to properties.dial" |
| `GET /api/v1/scheduled-tasks/budgets/tasks`, `PUT /api/v1/scheduled-tasks/budgets` | `403 Forbidden` from `FeatureGuard`, before any DIAL Core or Scheduler call | "List scheduled task budgets", "Save scheduled task budget assignments" |
| Re-pause after a `PUT` ("Updates keep a paused task paused") | applies | applies |

The user-config budgets (`chat.budget`, `scheduler.budget`, `PATCH /api/v1/user-config/budgets`, capability `user-config-api`) are not under this flag. `ScheduledTaskDto.dial.budget` is mapped by the read rule of "Scheduled task carries its budget" in both states.

#### Scenario: Flag off keeps the header snapshot

- **WHEN** the flag is off and `POST /api/v1/scheduled-tasks` carries `X-DIAL-BUDGET: PRJ/team-a` and the body `"properties": { "dial": { "budget": null } }`
- **THEN** the upstream body's `properties.extra_headers` is `{ "X-DIAL-BUDGET": "PRJ/team-a" }` and `properties` has no `dial`

#### Scenario: Flag on writes properties.dial

- **WHEN** the flag is on and the same request is sent
- **THEN** the upstream body's `properties.dial` is `{ "budget": null, "create_conversation": true }` and `properties.extra_headers` is `{}`

#### Scenario: Per-task routes are closed with the flag off

- **WHEN** the flag is off and the user calls `GET /api/v1/scheduled-tasks/budgets/tasks` or `PUT /api/v1/scheduled-tasks/budgets`
- **THEN** the response is `403 Forbidden` and neither DIAL Core nor DIAL Scheduler is called

#### Scenario: Re-pause with the flag off

- **WHEN** the flag is off and a paused `cron` task is updated
- **THEN** the BFF sends the Scheduler `PUT` and then the `pause` call, as with the flag on

### Requirement: Scheduled task carries its budget

`ScheduledTaskDto` SHALL carry one optional field mapped from a GET/create/update upstream response: `properties` (`ScheduledTaskPropertiesDto`), whose `dial.budget` (`string | null`) is the task's explicit budget, or `null` when the task follows Default. When `properties` is present it always carries `dial.budget`. There is no separate "follows Default" flag; `properties.dial.budget: null` is the only Default marker. `ScheduledTaskDto` SHALL NOT carry a top-level `budget` or `dial`.

The read rule SHALL work on both DIAL Scheduler versions:

- when the schedule's `properties.dial` is an object, the DTO's `properties.dial.budget` is its `budget` (a string is explicit, `null` is Default);
- when `properties.dial` is absent or `null` (a schedule stored by a Scheduler that drops `dial`, saved before this change, or written by another client), an `X-DIAL-BUDGET` entry of `properties.extra_headers` (matched case-insensitively) is the explicit budget, and no entry means Default (`null`).

List items carry no `properties`, so list responses SHALL omit `properties`. The generated client types it `properties?: ScheduledTaskPropertiesDto` with a required `dial: ScheduledTaskDialDto` and a required `budget: string | null`.

#### Scenario: Explicit budget on GET

- **WHEN** the upstream GET response has `properties.dial` `{ "budget": "PRJ/team-a", "create_conversation": true }` and `properties.extra_headers` `{ "X-DIAL-BUDGET": "PRJ/team-a" }`
- **THEN** the DTO has `properties: { "dial": { "budget": "PRJ/team-a" } }`

#### Scenario: Default task on GET

- **WHEN** the upstream GET response has `properties.dial` `{ "budget": null, "create_conversation": true }`
- **THEN** the DTO has `properties: { "dial": { "budget": null } }`

#### Scenario: Legacy task with a header

- **WHEN** the upstream GET response has no `properties.dial` and `properties.extra_headers` `{ "x-dial-budget": "ORG/personal" }`
- **THEN** the DTO has `properties: { "dial": { "budget": "ORG/personal" } }`

#### Scenario: Null dial with a header

- **WHEN** the upstream GET response has `properties.dial: null` and `properties.extra_headers` `{ "X-DIAL-BUDGET": "ORG/personal" }`
- **THEN** the DTO has `properties: { "dial": { "budget": "ORG/personal" } }`

#### Scenario: Legacy task without a header

- **WHEN** the upstream GET response has `properties.dial: null` and `extra_headers: {}`
- **THEN** the DTO has `properties: { "dial": { "budget": null } }`

#### Scenario: List items omit the budget

- **WHEN** the list endpoint maps an upstream list item
- **THEN** the DTO has no `properties`

### Requirement: Scheduled tasks service is a facade over single-purpose collaborators

`ScheduledTasksService` (`apps/chat-api/src/scheduled-tasks/scheduled-tasks.service.ts`) SHALL remain the only provider the controller and other modules use. It keeps its ten public methods and their signatures — `listScheduledTasks`, `createScheduledTask`, `getScheduledTask`, `listScheduledTaskRuns`, `getScheduledTaskRun`, `startScheduledTask`, `updateScheduledTask`, `pauseScheduledTask`, `resumeScheduledTask` and `deleteScheduledTask` (create and update gain the body `properties.dial.budget` handling) — and gains two that only delegate: `listScheduledTaskBudgets` and `saveScheduledTaskBudgets`. It SHALL own the order of each operation: consent check, configuration check, upstream call, then list cache invalidation. It SHALL delegate everything else to six injectable providers in the same folder, all registered in `ScheduledTasksModule`, and to `UserBudgetsService.assertBudgetsHeld` (exported by `UserBudgetsModule`) for the budget held check:

- `SchedulerUpstreamClient` (`scheduler-upstream.client.ts`) owns the Scheduler configuration (`SCHEDULER_APP_ID`, `SCHEDULER_SERVICE_ID`, `SCHEDULER_SERVICE_TIMEOUT_MS`, read once at construction). It also owns every upstream URL and the `dialClient.fetchCore` request: the timeout, the status mapping, the 429 → `ScheduledTaskRateLimitException` conversion and the `upstreamMessage`/`upstreamCode` enrichment.
- `ScheduledTasksListCacheService` (`scheduled-tasks-list-cache.service.ts`) owns the per-user epoch key `scheduled-tasks:list-epoch:<sub>`, its 24h TTL, and the list cache key `scheduled-tasks:list:<sub>:<epoch>:<limit>:<offset>:<search>:<sort>[:<model>]` with its 30s TTL. Every create, update, pause, resume and delete SHALL invalidate the list cache by bumping the epoch.
- `ScheduledTaskCompletionService` (`scheduled-task-completion.service.ts`) owns the `isCompleted` derivation, including the newest-run lookup.
- `ScheduledTaskRunsService` (`scheduled-task-runs.service.ts`) owns run listing, single-run reads, and the run error-text enrichment. That enrichment is capped at 10 detail reads per list call and cached per run under `scheduled-tasks:run-error-text:<scheduleId>:<runId>` for 24h.
- `ScheduledTaskPreconditionsService` (`scheduled-task-preconditions.service.ts`) owns the DIAL_NATIVE consent check and the model/skill configuration check.
- `ScheduledTaskBudgetsService` (`scheduled-task-budgets.service.ts`) owns the live-schedule listing, the task budget list, the per-task save orchestration and the re-pause after a rewrite.

The upstream response envelope helpers (`extractScheduleListItems`, `extractScheduleListPagination`) and the reading and writing of a task's budget fields (`properties.dial`, the `X-DIAL-BUDGET` entry of `properties.extra_headers`) SHALL be pure functions in `scheduled-tasks.mapper.ts`.

This structure SHALL change no observable behavior beyond the budget requirements of this capability: endpoints, OpenAPI operations, DTOs, upstream URLs, headers and bodies, cache keys and TTLs, error bodies and status codes, log text, and the `scheduledTasksEnabled` feature gate all stay as specified by the other requirements of this capability. It introduces no user-visible strings, no UI (so no RTL or accessibility impact), and no telemetry.

#### Scenario: The facade contains no upstream, cache or derivation logic

- **WHEN** `scheduled-tasks.service.ts` is inspected
- **THEN** it has fewer than 400 lines and calls no `fetchCore`, builds no Scheduler URL or cache key, and contains no completion predicate, run error-text lookup, consent lookup, deployment lookup, budget held check or schedule rewrite loop

#### Scenario: Consumers of the service are untouched

- **WHEN** `scheduled-tasks.controller.ts` and `apps/chat-api/src/app/app.module.ts` are inspected
- **THEN** the controller calls only `ScheduledTasksService` methods, `app.module.ts` is unchanged by this change, and `ScheduledTasksModule` still exports `ScheduledTasksService`

#### Scenario: Behavior tests survive the move unchanged

- **WHEN** the existing service tests run from their new files, `scheduled-task-completion.service.spec.ts`, `scheduled-task-preconditions.service.spec.ts`, `scheduler-upstream.client.spec.ts`, `scheduled-task-runs.service.spec.ts` and the remaining `scheduled-tasks.service.spec.ts`, through a service built by the shared `createScheduledTasksService` fixture
- **THEN** every test passes with the assertions it had before the move

#### Scenario: Mutations still invalidate the list cache through the facade

- **WHEN** a schedule is created, updated, paused, resumed or deleted, or rewritten by a per-task budget save, successfully
- **THEN** `ScheduledTasksService` calls `ScheduledTasksListCacheService.invalidate` with the caller's `sub` before returning, so a following `listScheduledTasks` misses the old cache entries

