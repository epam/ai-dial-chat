# Spec Delta

## MODIFIED Requirements

### Requirement: Scheduled Tasks endpoints are versioned, feature-gated, and session-authenticated

The application SHALL expose thirteen business endpoints under `apps/chat-api/src/scheduled-tasks/scheduled-tasks.controller.ts`, all tagged `@ApiTags('scheduled-tasks')` on `@Controller({ path: 'scheduled-tasks', version: '1' })`:

- `GET /api/v1/scheduled-tasks` — `operationId: listScheduledTasks`
- `POST /api/v1/scheduled-tasks` — `operationId: createScheduledTask`
- `GET /api/v1/scheduled-tasks/:scheduleId` — `operationId: getScheduledTask`
- `PUT /api/v1/scheduled-tasks/:scheduleId` — `operationId: updateScheduledTask`
- `DELETE /api/v1/scheduled-tasks/:scheduleId` — `operationId: deleteScheduledTask`
- `POST /api/v1/scheduled-tasks/:scheduleId/pause` — `operationId: pauseScheduledTask`
- `POST /api/v1/scheduled-tasks/:scheduleId/resume` — `operationId: resumeScheduledTask`
- `GET /api/v1/scheduled-tasks/:scheduleId/runs` — `operationId: listScheduledTaskRuns` (see "List scheduled task runs")
- `GET /api/v1/scheduled-tasks/:scheduleId/runs/:runId` — `operationId: getScheduledTaskRun` (see "Read one scheduled task run and preserve its failure stage")
- `POST /api/v1/scheduled-tasks/:scheduleId/run` — `operationId: startScheduledTask` (see "Start a saved scheduled task immediately")
- `GET /api/v1/scheduled-tasks/budgets` — `operationId: getScheduledTaskBudgetSummary` (see "Scheduled tasks budget summary")
- `GET /api/v1/scheduled-tasks/budgets/tasks` — `operationId: listScheduledTaskBudgets` (see "List scheduled task budgets")
- `PUT /api/v1/scheduled-tasks/budgets` — `operationId: saveScheduledTaskBudgets` (see "Save scheduled task budget assignments")

The three `budgets` routes are declared before the `:scheduleId` routes.

The feature guard is applied once at controller level (`@UseGuards(FeatureGuard)` + `@RequireFeature(FeatureKey.ScheduledTasksEnabled)` on `ScheduledTasksController`), so it covers every route.

Every route MUST be `@UseGuards(FeatureGuard)` + `@RequireFeature(FeatureKey.ScheduledTasksEnabled)`, and MUST read the session `sub`/`at` from `req.user as SessionUser` — never accept a caller-supplied user id or token. Each route MUST provide full `@ApiResponse` coverage for every status it can return (200/201/204 as applicable, 400, 401, 403, 404 for get/update/delete/pause/resume, 429, 502, 503; 409 additionally for delete/pause/resume, see below).

Frontend impact: all thirteen operations are exposed on the regenerated `@epam/ai-dial-chat-api-client` (`ScheduledTasksApi`), consumed through `apps/chat/src/server-api/scheduled-tasks.api.ts` thin wrappers (several of which delegate to `schedulerClient = createScheduledTasksApiClient(scheduledTasksApi)` from `@epam/ai-dial-chat-hooks/scheduled-tasks`) and the existing `scheduledTasksApi` singleton in `apps/chat/src/server-api/api-client.ts`, using normal (non-`Raw`) generated methods since no response requires header/status inspection beyond what the client library exposes. The create form calls `createScheduledTask` on submit; the list page calls `listScheduledTasks` on mount and refetch. `getScheduledTask` and `updateScheduledTask` are available for follow-up edit/detail flows. `pauseScheduledTask`/`resumeScheduledTask` are wired to the detail-page header's Active switch. `deleteScheduledTask` is wired to the detail-page header's Delete action and its confirmation dialog. The three budget operations are used by the Settings Budget Assignments tab, the task form and the Scheduled Tasks list page (capabilities `settings-package-tab`, `scheduled-task-create-form`, `scheduled-tasks-page-ui`).

#### Scenario: Feature disabled rejects every route

- **WHEN** `features.scheduledTasksEnabled` resolves to `false` for the session user and any of the thirteen routes is called
- **THEN** the response is `403 Forbidden` and the DIAL Scheduler is never contacted

#### Scenario: Unauthenticated request is rejected

- **WHEN** a request to any of the thirteen routes has no valid session cookie
- **THEN** the response is `401 Unauthorized`

### Requirement: Create scheduled task with validated chat_completion body and no upstream url

`POST /api/v1/scheduled-tasks` SHALL accept `CreateScheduledTaskBodyDto`:

```json
{
  "displayName": "Daily summary",
  "trigger": { "date": "2026-07-24T09:00:00.000Z" },
  "model": "gpt-4.1-mini-2025-04-14",
  "prompt": "Summarize my inbox",
  "description": "Summarizes unread inbox items every morning"
}
```

or with `"trigger": { "cron": { "fields": { "minute": "0", "hour": "*" } } }` in place of `date`. `displayName`, `trigger` (exactly one of `date` or `cron.fields`), `model`, and a string `prompt` are required; `displayName` is `@MaxLength(256)` and rejects control characters (`@Matches(/^[^\p{Cc}]*$/u)`), and `prompt` is `@MaxLength(50000)` (bounds from `apps/chat-api/src/common/validators/entity-field-limits.ts`, see `entity-field-limits`); `skillUrls` is an optional string array and rejects null, and empty/whitespace-only prompt is allowed only with an effective skill; `description` is optional (`@IsOptional() @IsString() @MaxLength(500)`) and, when omitted or empty, MUST NOT be sent to DIAL Scheduler; `budget` is optional and is either `null` (the task follows Default) or a budget id (see "Scheduled task budget is a body field resolved by the BFF"). The DTO SHALL NOT accept a client-supplied `service_id` or `stream` field — both are fixed/derived server-side (see below) and are not client-controllable.

The service SHALL build the upstream body server-side with `service_id` set from `SCHEDULER_SERVICE_ID` (read once at `SchedulerUpstreamClient` construction; see the "SCHEDULER_APP_ID and SCHEDULER_SERVICE_ID environment configuration" requirement) and `properties`:

- `target_type: "chat_completion"`
- `api_version`: `DialClientService.dialApiVersion` (the same value `ChatService.sendCompletion` sends as `api-version`, backed by `DIAL_API_VERSION`, defaulting to `2024-10-21`)
- `create_conversation: true` — required for the Scheduler run to create a conversation under the reserved `.scheduler/{scheduleId}/{runId}/` path
- `extra_headers`: `{ "X-DIAL-BUDGET": "<budget>" }` with the task's effective budget, otherwise `{}` (see "Scheduled task budget is a body field resolved by the BFF"). The value comes from the request body's `budget` field, never from an incoming `X-DIAL-BUDGET` request header, which these routes ignore.
- `retry: null` — fixed
- `timeout: null` — fixed
- `payload: { stream: true, messages: [{ role: "user", content: prompt, custom_content?: { skills: [{ url }] } }], model }` (the extension is present only with an effective skill) — `stream` is fixed (not client-controllable) and appears only inside `properties.payload`

a top-level `description` field (mapped 1:1, never merged into `properties` or `properties.payload`) when provided, and a top-level `metadata` object carrying the budget mark (see "Scheduled task budget is a body field resolved by the BFF"). `properties` SHALL NOT contain a `url` field; the BFF does not choose the chat-completion target for DIAL Scheduler. On success it SHALL call `POST {DIAL_CORE_URL}/v1/deployments/applications/{SCHEDULER_APP_ID}/route/v1/schedules/`, return **201** with `CreatedScheduledTaskDto` (at least `id`, `displayName`, `trigger`), and invalidate that user's list cache.

#### Scenario: Valid create request succeeds

- **WHEN** a request with a valid `displayName`, one trigger variant, `model`, and `prompt` is submitted by an authenticated, feature-enabled user, and `SCHEDULER_SERVICE_ID` is configured with a given value
- **THEN** the response is `201 Created` with the created schedule's `id`, `displayName`, and `trigger`, and the upstream body sent included `service_id` equal to the configured `SCHEDULER_SERVICE_ID` value and `properties.target_type: "chat_completion"`

#### Scenario: Upstream properties include the fixed Scheduler call fields

- **WHEN** a valid create request is submitted by a user who holds no budget
- **THEN** the upstream request body's `properties` includes `create_conversation: true`, `extra_headers: {}`, `retry: null`, and `timeout: null`, and `properties.payload` contains `stream: true`, `messages`, and `model`; `properties` itself has no `stream` key

#### Scenario: Picked package is stored in extra_headers

- **WHEN** a valid create request carries `"budget": "PRJ/team-a"`, a budget the user holds
- **THEN** the upstream request body's `properties.extra_headers` is `{ "X-DIAL-BUDGET": "PRJ/team-a" }`, its `metadata` carries `dial_chat_budget: "explicit"`, and the Scheduler route call itself carries no `X-DIAL-BUDGET`

#### Scenario: Malformed budget header on create

- **WHEN** a create request carries the header `X-DIAL-BUDGET: ORG/personal` and the body `"budget": "PRJ/team-a"`
- **THEN** the stored `extra_headers` is `{ "X-DIAL-BUDGET": "PRJ/team-a" }`; a malformed header value such as `a/b/c` does not cause a `400` on this route

#### Scenario: Upstream properties carry no url

- **WHEN** a valid create request is submitted with either a `date` or a `cron` trigger
- **THEN** the upstream `POST` request body's `properties` has no `url` key, while `target_type`, `api_version`, `create_conversation`, `extra_headers`, `retry`, `timeout`, and `payload` are still present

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

### Requirement: Update scheduled task

`PUT /api/v1/scheduled-tasks/:scheduleId` SHALL accept the same `UpdateScheduledTaskBodyDto` shape as create (`displayName`, `trigger`, `model`, `prompt`, optional array `skillUrls?: string[]`, optional `description` (≤500 chars), optional `budget` (`null` or a budget id); no client-supplied `service_id` or `stream`), apply the same server-side `service_id` (from `SCHEDULER_SERVICE_ID`)/`target_type`/`api_version`/`create_conversation`/`extra_headers`/`retry`/`timeout`/`payload` (including `properties.payload.stream: true`)/`description`/`metadata` construction as create (except that an update whose body omits `budget` keeps the budget and the budget mark the task already holds, and that every other key of the stored `metadata` is carried over unchanged), proxy `PUT {DIAL_CORE_URL}/v1/deployments/applications/{SCHEDULER_APP_ID}/route/v1/schedules/{scheduleId}` with the session bearer token, re-pause the task when it was paused before the update (see "Updates keep a paused task paused"), return `200 OK` with the updated `ScheduledTaskDto`, and invalidate that user's list cache on success.

#### Scenario: Valid update succeeds and invalidates list cache

- **WHEN** an authenticated, feature-enabled user submits a valid update body for an existing `scheduleId`
- **THEN** the response is `200 OK` with the updated schedule, and a subsequent `listScheduledTasks` call for that user does not return stale cached data

#### Scenario: Update carries the same fixed Scheduler call properties as create

- **WHEN** an authenticated, feature-enabled user submits a valid update body for an existing `scheduleId`
- **THEN** the upstream `PUT` request body's `properties` includes `create_conversation: true`, `extra_headers` built as on create, `retry: null`, and `timeout: null`, with `stream: true` only inside `properties.payload`, matching the create request shape, and `service_id` equals the configured `SCHEDULER_SERVICE_ID` value

#### Scenario: Update refreshes the stored package snapshot

- **WHEN** a task holds `{ "X-DIAL-BUDGET": "ORG/personal" }` and an update body carries `"budget": "PRJ/team-a"`, a budget the user holds
- **THEN** the upstream `PUT` body's `properties.extra_headers` is `{ "X-DIAL-BUDGET": "PRJ/team-a" }` and its `metadata` carries `dial_chat_budget: "explicit"`

#### Scenario: Update without a pick keeps the stored snapshot

- **WHEN** a task holds `{ "X-DIAL-BUDGET": "PRJ/team-a" }` and `metadata` `{ "dial_chat_budget": "default", "other": "x" }`, and an update body omits `budget`
- **THEN** the upstream `PUT` body's `properties.extra_headers` is still `{ "X-DIAL-BUDGET": "PRJ/team-a" }` and its `metadata` is still `{ "dial_chat_budget": "default", "other": "x" }`, read from the schedule the BFF loads before the update; a task that holds no budget keeps `{}`

#### Scenario: Update ignores the incoming budget header

- **WHEN** an update request carries the header `X-DIAL-BUDGET: ORG/personal` and its body omits `budget`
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

### Requirement: Schedule-activating operations check the DIAL_NATIVE scheduler application consent

`createScheduledTask` (`POST /api/v1/scheduled-tasks`, operationId `createScheduledTask`), `updateScheduledTask` (`PUT /api/v1/scheduled-tasks/:scheduleId`, operationId `updateScheduledTask`), `resumeScheduledTask` (`POST /api/v1/scheduled-tasks/:scheduleId/resume`, operationId `resumeScheduledTask`) `startScheduledTask` (`POST /api/v1/scheduled-tasks/:scheduleId/run`, operationId `startScheduledTask`) and `saveScheduledTaskBudgets` (`PUT /api/v1/scheduled-tasks/budgets`, operationId `saveScheduledTaskBudgets`) SHALL, before any request to DIAL Scheduler and before model/skill validation where applicable, read the scheduler's external service `SCHEDULER_SERVICE_ID` of application `SCHEDULER_APP_ID` through `ExternalServicesService.getExternalService` (DIAL Core `GET /v1/applications/{appId}/external-services/{serviceId}`, with the application-resource fallback that method already performs) using the session bearer token. The result SHALL NOT be cached: every call re-reads it, so an administrator's revocation takes effect on the user's next operation.

When the service's `authenticationType` is `DIAL_NATIVE` and its `appLevelAuthStatus` is exactly `SIGNED_OUT`, the endpoint SHALL throw `ForbiddenException` with the typed body below (except a `saveScheduledTaskBudgets` call with an empty body, which records the pending repair instead, see "Save scheduled task budget assignments"), SHALL NOT contact DIAL Scheduler, and SHALL NOT invalidate the list cache:

```json
{
  "statusCode": 403,
  "error": "Forbidden",
  "code": "scheduledTaskAdminConsentRequired",
  "message": "A DIAL administrator must approve this application's access before you can continue."
}
```

`ScheduledTaskErrorCode` SHALL gain the member `AdminConsentRequired = 'scheduledTaskAdminConsentRequired'`, published through the existing `ScheduledTaskValidationErrorDto.code` OpenAPI enum (`enumName: 'ScheduledTaskErrorCode'`) so the generated client exposes `ScheduledTaskErrorCode.ScheduledTaskAdminConsentRequired`. No new endpoint, request DTO, or response DTO is introduced; frontend callers keep using the normal (non-`Raw`) generated methods. The `403` `@ApiResponse` of create, update, resume, start and save-budgets SHALL document this case with `type: ScheduledTaskValidationErrorDto`.

The check SHALL fail open: when the lookup throws (any HTTP or network error), or the service is not `DIAL_NATIVE`, or `appLevelAuthStatus` is absent or any value other than `SIGNED_OUT`, the BFF SHALL log a warning (lookup failure only) and continue with the operation, leaving the decision to DIAL Scheduler. `pauseScheduledTask`, `deleteScheduledTask`, and the read endpoints SHALL NOT perform the check, so a user can always stop or remove a schedule after consent is revoked. The existing `scheduledTasksEnabled` feature gate and session authentication continue to apply unchanged; no telemetry is added. A Scheduler error that still occurs after the check passes follows the "Scheduler error responses carry the upstream reason and code" requirement below.

#### Scenario: Revoked consent blocks create without contacting DIAL Scheduler

- **GIVEN** DIAL Core reports the scheduler service as `authentication_type: DIAL_NATIVE`, `app_level_auth_status: SIGNED_OUT`
- **WHEN** an authenticated, feature-enabled user calls `POST /api/v1/scheduled-tasks` with a valid body
- **THEN** the response is `403` with `code: "scheduledTaskAdminConsentRequired"`, DIAL Scheduler is never called, and the list cache is not invalidated

#### Scenario: Revoked consent blocks update, resume and start

- **GIVEN** the scheduler service consent is `SIGNED_OUT`
- **WHEN** the user calls `PUT /api/v1/scheduled-tasks/sched_123`, `POST /api/v1/scheduled-tasks/sched_123/resume` or `POST /api/v1/scheduled-tasks/sched_123/run`
- **THEN** each response is `403` with `code: "scheduledTaskAdminConsentRequired"` and no DIAL Scheduler request is made

#### Scenario: Consent is re-read on every operation

- **WHEN** a create succeeds while consent is `SIGNED_IN`, and the administrator then revokes consent before the user's next create
- **THEN** the second create reads the service again and is rejected with `scheduledTaskAdminConsentRequired`

#### Scenario: Pause and delete are not blocked

- **GIVEN** the scheduler service consent is `SIGNED_OUT`
- **WHEN** the user pauses or deletes `sched_123`
- **THEN** no consent lookup is made and the request proceeds to DIAL Scheduler as before

#### Scenario: Non-DIAL_NATIVE service or unreported status does not block

- **WHEN** the scheduler service is `OAUTH`, or is `DIAL_NATIVE` without an `app_level_auth_status`
- **THEN** create/update/resume/start proceed to DIAL Scheduler unchanged

#### Scenario: Failed consent lookup defers to DIAL Scheduler

- **WHEN** the consent lookup fails with a DIAL Core error or is unreachable
- **THEN** a warning is logged and the operation proceeds to DIAL Scheduler; its own response determines the result

#### Scenario: Revoked consent blocks a budget save with changes

- **GIVEN** the scheduler service consent is `SIGNED_OUT`
- **WHEN** the user calls `PUT /api/v1/scheduled-tasks/budgets` with `{ "defaultBudget": "ORG/personal" }`
- **THEN** the response is `403` with `code: "scheduledTaskAdminConsentRequired"` and nothing is written

### Requirement: Scheduled tasks service is a facade over single-purpose collaborators

`ScheduledTasksService` (`apps/chat-api/src/scheduled-tasks/scheduled-tasks.service.ts`) SHALL remain the only provider the controller and other modules use. It keeps its ten public methods and their signatures — `listScheduledTasks`, `createScheduledTask`, `getScheduledTask`, `listScheduledTaskRuns`, `getScheduledTaskRun`, `startScheduledTask`, `updateScheduledTask`, `pauseScheduledTask`, `resumeScheduledTask` and `deleteScheduledTask` (create and update gain the body `budget` handling) — and gains three that only delegate: `getScheduledTaskBudgetSummary`, `listScheduledTaskBudgets` and `saveScheduledTaskBudgets`. It SHALL own the order of each operation: consent check, configuration check, upstream call, then list cache invalidation. It SHALL delegate everything else to seven injectable providers in the same folder, all registered in `ScheduledTasksModule`:

- `SchedulerUpstreamClient` (`scheduler-upstream.client.ts`) owns the Scheduler configuration (`SCHEDULER_APP_ID`, `SCHEDULER_SERVICE_ID`, `SCHEDULER_SERVICE_TIMEOUT_MS`, read once at construction). It also owns every upstream URL and the `dialClient.fetchCore` request: the timeout, the status mapping, the 429 → `ScheduledTaskRateLimitException` conversion and the `upstreamMessage`/`upstreamCode` enrichment.
- `ScheduledTasksListCacheService` (`scheduled-tasks-list-cache.service.ts`) owns the per-user epoch key `scheduled-tasks:list-epoch:<sub>`, its 24h TTL, and the list cache key `scheduled-tasks:list:<sub>:<epoch>:<limit>:<offset>:<search>:<sort>[:<model>]` with its 30s TTL. Every create, update, pause, resume and delete SHALL invalidate the list cache by bumping the epoch.
- `ScheduledTaskCompletionService` (`scheduled-task-completion.service.ts`) owns the `isCompleted` derivation, including the newest-run lookup.
- `ScheduledTaskRunsService` (`scheduled-task-runs.service.ts`) owns run listing, single-run reads, and the run error-text enrichment. That enrichment is capped at 10 detail reads per list call and cached per run under `scheduled-tasks:run-error-text:<scheduleId>:<runId>` for 24h.
- `ScheduledTaskPreconditionsService` (`scheduled-task-preconditions.service.ts`) owns the DIAL_NATIVE consent check and the model/skill configuration check.
- `ScheduledTaskBudgetResolverService` (`scheduled-task-budget-resolver.service.ts`) owns the budget read, the held check and the effective tasks default.
- `ScheduledTaskBudgetsService` (`scheduled-task-budgets.service.ts`) owns the live-schedule listing, the budget summary, the task budget list, the save orchestration and the re-pause after a rewrite.

The upstream response envelope helpers (`extractScheduleListItems`, `extractScheduleListPagination`) SHALL be pure functions in `scheduled-tasks.mapper.ts`.

This structure SHALL change no observable behavior beyond the budget requirements of this capability: endpoints, OpenAPI operations, DTOs, upstream URLs, headers and bodies, cache keys and TTLs, error bodies and status codes, log text, and the `scheduledTasksEnabled` feature gate all stay as specified by the other requirements of this capability. It introduces no user-visible strings, no UI (so no RTL or accessibility impact), and no telemetry.

#### Scenario: The facade contains no upstream, cache or derivation logic

- **WHEN** `scheduled-tasks.service.ts` is inspected
- **THEN** it has fewer than 400 lines and calls no `fetchCore`, builds no Scheduler URL or cache key, and contains no completion predicate, run error-text lookup, consent lookup, deployment lookup, budget resolution or schedule rewrite loop

#### Scenario: Consumers of the service are untouched

- **WHEN** `scheduled-tasks.controller.ts` and `apps/chat-api/src/app/app.module.ts` are inspected
- **THEN** the controller calls only `ScheduledTasksService` methods, `app.module.ts` is unchanged by this change, and `ScheduledTasksModule` still exports `ScheduledTasksService`

#### Scenario: Behavior tests survive the move unchanged

- **WHEN** the existing service tests run from their new files, `scheduled-task-completion.service.spec.ts`, `scheduled-task-preconditions.service.spec.ts`, `scheduler-upstream.client.spec.ts`, `scheduled-task-runs.service.spec.ts` and the remaining `scheduled-tasks.service.spec.ts`, through a service built by the shared `createScheduledTasksService` fixture
- **THEN** every test passes with the assertions it had before the move

#### Scenario: Mutations still invalidate the list cache through the facade

- **WHEN** a schedule is created, updated, paused, resumed or deleted, or rewritten by a budget save, successfully
- **THEN** `ScheduledTasksService` calls `ScheduledTasksListCacheService.invalidate` with the caller's `sub` before returning, so a following `listScheduledTasks` misses the old cache entries

## ADDED Requirements

### Requirement: Scheduled task budget is a body field resolved by the BFF

The create and update bodies (`CreateScheduledTaskBodyDto`, `UpdateScheduledTaskBodyDto`) SHALL accept an optional `budget` field: `null` means the task follows **Default**, a string names an explicit budget. A string SHALL match the `X-DIAL-BUDGET` value rule of capability `user-budget-header-forwarding` (one string of at most 256 characters, two path elements, no `%`), else the request is refused with `400` before any upstream call. On create an omitted `budget` SHALL mean `null`.

When the request needs budget data — every create, and an update whose body carries `budget` — the BFF SHALL read the caller's budgets from DIAL Core (`getUserBudgets` through `UserBudgetsService`, which `UserBudgetsModule` exports for this, with the session token) before writing the schedule, and:

- for an explicit budget, refuse with `400` and `code: "scheduledTaskBudgetNotHeld"` (new member of `ScheduledTaskErrorCode`) when the budget is not in the caller's `budgets`, without calling DIAL Scheduler;
- for Default, resolve the **effective tasks default**: the user-config scheduled-tasks default budget (capability `user-config-api`) when the caller still holds it, else DIAL Core's `defaultBudget` when the caller holds it, else none.

The schedule SHALL be written with `properties.extra_headers` `{ "X-DIAL-BUDGET": "<budget>" }` for the explicit or resolved budget, or `{}` when none resolves, and with `metadata.dial_chat_budget` set to `"explicit"` or `"default"`. When the DIAL Core read fails, the BFF SHALL map the error as the `user` routes do and SHALL NOT write the schedule. An update whose body omits `budget` SHALL NOT read DIAL Core budgets, so a DIAL Core outage does not block an ordinary edit.

`metadata.dial_chat_budget` is read only by this BFF. A schedule whose `metadata` has no such key (created before this change or by another client) SHALL be treated as explicit when its `extra_headers` carries `X-DIAL-BUDGET`, and as following Default otherwise.

#### Scenario: Default resolves to the tasks default

- **WHEN** the user-config scheduled-tasks default is `PRJ/team-a`, the caller holds it, and a create body has `"budget": null`
- **THEN** the schedule is written with `extra_headers` `{ "X-DIAL-BUDGET": "PRJ/team-a" }` and `metadata.dial_chat_budget: "default"`

#### Scenario: Default falls back to the Chats pick

- **WHEN** no scheduled-tasks default is stored, DIAL Core's `defaultBudget` is `ORG/personal`, and a create body omits `budget`
- **THEN** the schedule is written with `extra_headers` `{ "X-DIAL-BUDGET": "ORG/personal" }` and `metadata.dial_chat_budget: "default"`

#### Scenario: Revoked tasks default falls back

- **WHEN** the stored scheduled-tasks default is `PRJ/old`, which the caller no longer holds, and DIAL Core's `defaultBudget` is `ORG/personal`
- **THEN** a Default task is written with `ORG/personal`

#### Scenario: Nothing resolves

- **WHEN** no scheduled-tasks default is stored, DIAL Core's `defaultBudget` is `null`, and the body has `"budget": null`
- **THEN** the schedule is written with `extra_headers: {}` and `metadata.dial_chat_budget: "default"`

#### Scenario: Budget the caller does not hold

- **WHEN** a create body has `"budget": "PRJ/other"` and the caller's budgets do not include it
- **THEN** the response is `400` with `code: "scheduledTaskBudgetNotHeld"` and DIAL Scheduler is never called

#### Scenario: Malformed body budget

- **WHEN** a create body has `"budget": "a/b/c"` or `"budget": 7`
- **THEN** the response is `400` and neither DIAL Core nor DIAL Scheduler is called

### Requirement: Scheduled task carries its budget

`ScheduledTaskDto` SHALL carry two optional fields mapped from a GET/create/update upstream response:

- `budget` (`string | null`): the `X-DIAL-BUDGET` value of `properties.extra_headers` (matched case-insensitively), or `null` when absent;
- `budgetFollowsDefault` (`boolean`): from `metadata.dial_chat_budget`, or from the fallback rule of "Scheduled task budget is a body field resolved by the BFF" when the key is absent.

List items carry neither `properties` nor `metadata`, so list responses SHALL omit both fields. The generated client types them `budget?: string | null` and `budgetFollowsDefault?: boolean`.

#### Scenario: Explicit budget on GET

- **WHEN** the upstream GET response has `properties.extra_headers` `{ "X-DIAL-BUDGET": "PRJ/team-a" }` and `metadata` `{ "dial_chat_budget": "explicit" }`
- **THEN** the DTO has `budget: "PRJ/team-a"` and `budgetFollowsDefault: false`

#### Scenario: Legacy task without a mark

- **WHEN** the upstream GET response has `extra_headers: {}` and no `metadata` key `dial_chat_budget`
- **THEN** the DTO has `budget: null` and `budgetFollowsDefault: true`

#### Scenario: List items omit the budget

- **WHEN** the list endpoint maps an upstream list item
- **THEN** the DTO has neither `budget` nor `budgetFollowsDefault`

### Requirement: Updates keep a paused task paused

DIAL Scheduler re-registers a schedule's job on every `PUT`, which drops a pause. Before any `PUT` it sends, the BFF SHALL decide from the schedule it loaded whether the task is **paused**:

- a `cron` schedule with no `next_run_time` whose activity-window `endDate` has not passed; or
- a `date` schedule with no `next_run_time` that `ScheduledTaskCompletionService` does not report as completed (no run yet: the user paused it before it fired).

A task is **finished** when it is not deleted and either `ScheduledTaskCompletionService` reports it completed (a fired one-time task) or it is a `cron` schedule whose `endDate` has passed (`isExpiredRecurring`). The BFF SHALL reuse `isCompletionCandidate`, `isExpiredRecurring` and `ScheduledTaskCompletionService.resolveIsCompleted` from `apps/chat-api/src/scheduled-tasks/scheduled-task-completion.service.ts` for both decisions rather than a second copy.

After a successful `PUT` of a paused task the BFF SHALL call `POST .../schedules/{scheduleId}/pause`. This applies to `PUT /api/v1/scheduled-tasks/:scheduleId` and to every schedule rewritten by "Save scheduled task budget assignments". When the re-pause fails after a successful `PUT`, the update is applied and the task is active: the update route SHALL answer `200` with the updated `ScheduledTaskDto` (`isActive: true`) and `repauseFailed: true` (a new optional boolean on `ScheduledTaskDto`, absent otherwise), log a warning, and still invalidate the list cache; the save route reports the task in `failed` with `code: "repauseFailed"`.

#### Scenario: Edit keeps a paused recurring task paused

- **WHEN** a `cron` task with `next_run_time: null` and no passed `endDate` is updated through `PUT /api/v1/scheduled-tasks/:scheduleId`
- **THEN** the BFF sends the Scheduler `PUT`, then the Scheduler `pause` call, and the returned DTO has `isActive: false`

#### Scenario: Edit keeps a paused pending one-time task paused

- **WHEN** a `date` task with a future date was paused before it fired (`next_run_time: null`, no runs) and is updated
- **THEN** the BFF re-pauses it after the `PUT`

#### Scenario: Fired one-time task is not paused

- **WHEN** a `date` task whose newest run has finished is updated with a new date
- **THEN** no `pause` call is sent, and the task becomes active as before this change

#### Scenario: Active task is not paused

- **WHEN** a task with a non-null `next_run_time` is updated
- **THEN** no `pause` call is sent

#### Scenario: Re-pause fails

- **WHEN** the Scheduler `PUT` succeeds and the following `pause` call answers `502`
- **THEN** the update route answers `200` with `isActive: true` and `repauseFailed: true`, and the user's list cache is invalidated

### Requirement: Scheduled tasks budget summary

The BFF SHALL expose `GET /api/v1/scheduled-tasks/budgets` (operationId `getScheduledTaskBudgetSummary`, normal generated method, response `ScheduledTaskBudgetSummaryDto`), session-authenticated and gated like the other Scheduled Tasks routes (`403` when `scheduledTasksEnabled` is off for the caller). It answers:

- `defaultBudget` (`string | null`): the stored user-config scheduled-tasks default, unchanged (it MAY name a budget the caller no longer holds);
- `effectiveDefaultBudget` (`string | null`): the effective tasks default of "Scheduled task budget is a body field resolved by the BFF" (reads DIAL Core budgets);
- `syncPending` (`boolean`): the user-config flag of capability `user-config-api` set when Default tasks could not be rewritten;
- `taskCount` (`number`), only when the query `includeTaskCount=true` is sent: the caller's live schedules (not deleted, not finished per "Updates keep a paused task paused"), counted from the list pages plus the newest-run check for one-time candidates only. Without the query the field is absent and the route makes no DIAL Scheduler call, so the task form can use it during a Scheduler outage.

Not cached; `Cache-Control: private, no-store`. Errors map as for `listScheduledTasks` (`401`, `403`, `502`, `503`); a DIAL Core budgets failure maps as for the `user` routes.

Example: `GET /api/v1/scheduled-tasks/budgets?includeTaskCount=true` → `200 { "defaultBudget": "PRJ/team-a", "effectiveDefaultBudget": "PRJ/team-a", "syncPending": false, "taskCount": 6 }`.

#### Scenario: Summary with a stored default

- **WHEN** the user-config holds `PRJ/team-a`, the caller holds it, and has 6 live tasks and 2 fired one-time tasks, and the request sends `includeTaskCount=true`
- **THEN** the response is `200 { "defaultBudget": "PRJ/team-a", "effectiveDefaultBudget": "PRJ/team-a", "syncPending": false, "taskCount": 6 }`

#### Scenario: Revoked stored default

- **WHEN** the user-config holds `PRJ/old`, which the caller no longer holds, and DIAL Core's `defaultBudget` is `ORG/personal`
- **THEN** `defaultBudget` is `PRJ/old` and `effectiveDefaultBudget` is `ORG/personal`

#### Scenario: Light read without the task count

- **WHEN** the request has no `includeTaskCount`
- **THEN** the response has no `taskCount` and DIAL Scheduler is not called

### Requirement: List scheduled task budgets

The BFF SHALL expose `GET /api/v1/scheduled-tasks/budgets/tasks` (operationId `listScheduledTaskBudgets`, normal generated method, response `ScheduledTaskBudgetListDto`), authenticated and gated as above. It SHALL read every list page of the caller's schedules with `limit=100` and increasing `offset` until a page is short (the upstream `next` link is built from the Scheduler's own base path and is not followed), drop deleted and finished schedules (per "Updates keep a paused task paused"), read each remaining schedule with the Scheduler GET at most 4 at a time, and answer one entry per schedule in the list order:

```json
{
  "effectiveDefaultBudget": "PRJ/team-a",
  "tasks": [
    { "id": "sched_1", "displayName": "Urgent Issues Summary", "budget": "PRJ/team-a", "budgetFollowsDefault": true },
    { "id": "sched_2", "displayName": "Customer Feedback Summary", "budget": "ORG/personal", "budgetFollowsDefault": false }
  ]
}
```

`effectiveDefaultBudget` is the effective tasks default of "Scheduled task budget is a body field resolved by the BFF" (`null` when none resolves). `budget` and `budgetFollowsDefault` follow "Scheduled task carries its budget". A schedule whose GET fails SHALL make the whole request fail with the mapped status; the route SHALL NOT answer a partial list. Not cached; `Cache-Control: private, no-store`.

#### Scenario: Tasks listed with their budgets

- **WHEN** the caller has three live tasks, one following Default and two explicit
- **THEN** the response lists the three in list order with their `budget` and `budgetFollowsDefault`, and `effectiveDefaultBudget`

#### Scenario: Finished tasks are dropped

- **WHEN** a one-time task has already fired (`next_run_time` null and a finished newest run)
- **THEN** it is not in `tasks`, and the BFF sends no schedule GET for it

#### Scenario: Paused pending one-time task is listed

- **WHEN** a one-time task was paused before it fired (no runs)
- **THEN** it is in `tasks`

#### Scenario: Paused recurring tasks are listed

- **WHEN** a `cron` task is paused and its window has not ended
- **THEN** it is in `tasks`

### Requirement: Save scheduled task budget assignments

The BFF SHALL expose `PUT /api/v1/scheduled-tasks/budgets` (operationId `saveScheduledTaskBudgets`, normal generated method, request `SaveScheduledTaskBudgetsRequestDto`, response `SaveScheduledTaskBudgetsResponseDto`), authenticated, gated as above and CSRF-protected like every state-changing route. Body:

```json
{
  "defaultBudget": "PRJ/team-a",
  "tasks": [{ "id": "sched_2", "budget": "ORG/personal" }, { "id": "sched_5", "budget": null }]
}
```

- `defaultBudget` is optional: absent leaves the stored scheduled-tasks default unchanged; `null` clears it; a string sets it. A string SHALL be a budget the caller holds, else `400` with `code: "scheduledTaskBudgetNotHeld"` and nothing is written.
- `tasks` is optional (at most 500 entries); each `id` matches `^[A-Za-z0-9_-]{1,128}$`; each `budget` is `null` (follow Default) or a held budget (same `400` otherwise). Unknown properties are rejected.

The BFF SHALL:

1. check Scheduler consent as the other schedule-writing routes do. When consent is missing and the body has `defaultBudget` or a non-empty `tasks`, answer `403` with `code: "scheduledTaskAdminConsentRequired"` before any write. When consent is missing and the body is `{}`, set the user-config `scheduledTasksSyncPending` flag and answer `200` with `syncPending: true`, `updated: []`, `failed: []`, without calling DIAL Scheduler;
2. write `defaultBudget` to user-config when present; on failure answer the mapped status and write no schedule;
3. compute the effective tasks default after step 2;
4. load the caller's live schedules as "List scheduled task budgets" does, and rewrite: every schedule named in `tasks`, to its given choice; and every other schedule that follows Default whose `X-DIAL-BUDGET` differs from the effective tasks default. A rewrite reloads the schedule, sends the Scheduler `PUT` with `properties.extra_headers` and `metadata.dial_chat_budget` changed, `properties.url` removed (as the update route does), and every other stored field and `metadata` key unchanged, and re-pauses it per "Updates keep a paused task paused". Rewrites run at most 4 at a time, through a concurrency helper extracted to `apps/chat-api/src/common/utils/` from the inline pool in `apps/chat-api/src/files/archive/files-archive-download.service.ts`. An entry of `tasks` that is not a live schedule of the caller is reported as failed with `code: "notFound"`;
5. set the user-config `scheduledTasksSyncPending` flag when any Default follower could not be rewritten (`signInRequired` or `signInStateUnknown`), and clear it when step 4 finished with no failure;
6. invalidate the caller's list cache when any schedule was written;
7. answer `200` with the stored default, the flag and the per-task result:

```json
{
  "defaultBudget": "PRJ/team-a",
  "syncPending": false,
  "updated": ["sched_2", "sched_5", "sched_7"],
  "failed": [{ "id": "sched_9", "code": "signInRequired" }]
}
```

`failed[].code` is one of `signInRequired` (Scheduler `403`), `signInStateUnknown` (Scheduler `502` for an undetermined sign-in state), `notFound` (`404`, or `409` for a schedule deleted meanwhile), `repauseFailed`, `upstreamError` (anything else). A request with neither field still performs steps 4–5, so a Default follower left behind earlier is repaired. Every write sets an absolute value, so repeating a request is safe. `tasks` holds at most 500 entries; the client splits larger saves into several requests.

#### Scenario: New tasks default rewrites its followers

- **WHEN** the stored default is `PRJ/team-a`, tasks `sched_1` (Default) and `sched_2` (explicit `ORG/personal`) exist, and the body is `{ "defaultBudget": "PRJ/research" }`
- **THEN** user-config holds `PRJ/research`, `sched_1` is rewritten with `X-DIAL-BUDGET: PRJ/research`, `sched_2` is not written, and `updated` is `["sched_1"]`

#### Scenario: Chats change moves followers while no tasks default is stored

- **WHEN** no scheduled-tasks default is stored, DIAL Core's `defaultBudget` has just changed to `PRJ/team-a`, and the body is `{}`
- **THEN** every Default follower whose header is not `PRJ/team-a` is rewritten with `PRJ/team-a`

#### Scenario: Explicit change of one task

- **WHEN** the body is `{ "tasks": [{ "id": "sched_2", "budget": "PRJ/team-a" }] }`
- **THEN** `sched_2` is written with `X-DIAL-BUDGET: PRJ/team-a` and `metadata.dial_chat_budget: "explicit"`

#### Scenario: Reset a task to Default

- **WHEN** the body is `{ "tasks": [{ "id": "sched_2", "budget": null }] }` and the effective tasks default is `ORG/personal`
- **THEN** `sched_2` is written with `X-DIAL-BUDGET: ORG/personal` and `metadata.dial_chat_budget: "default"`

#### Scenario: Partial failure

- **WHEN** two schedules must be rewritten and the Scheduler `PUT` of one answers `403` because the user is not signed in
- **THEN** the response is `200` with the other in `updated` and the first in `failed` with `code: "signInRequired"`

#### Scenario: Paused task stays paused

- **WHEN** a paused `cron` task follows Default and the tasks default changes
- **THEN** it is rewritten and then paused again

#### Scenario: Finished task is never written

- **WHEN** a fired one-time task follows Default and the tasks default changes
- **THEN** no Scheduler call is sent for it

#### Scenario: Budget not held

- **WHEN** the body names `"defaultBudget": "PRJ/other"`, which the caller does not hold
- **THEN** the response is `400` with `code: "scheduledTaskBudgetNotHeld"`, user-config is unchanged and no schedule is written

#### Scenario: No admin consent

- **WHEN** the Scheduler service has no application consent
- **THEN** a body with changes is answered `403` with `code: "scheduledTaskAdminConsentRequired"` and nothing is written, and a `{}` body is answered `200` with `syncPending: true` and no Scheduler call

#### Scenario: Pending flag cleared by a successful repair

- **WHEN** `scheduledTasksSyncPending` is set and a later `{}` save rewrites every stale follower without failure
- **THEN** the flag is cleared and the response has `syncPending: false`

#### Scenario: Legacy url is stripped on rewrite

- **WHEN** a rewritten schedule still stores `properties.url`
- **THEN** the Scheduler `PUT` body has no `properties.url`

### Requirement: Budget endpoints contract artifacts

The three budget routes SHALL be declared before the `:scheduleId` routes so `budgets` is never read as a schedule id, carry `@ApiOperation` and an `@ApiResponse` for every status they return, and use response DTO classes with `@ApiProperty` on every field. `npm run openapi` and `npm run openapi:check` run in the same change, and the app calls them through wrappers in `apps/chat/src/server-api/scheduled-tasks.api.ts` with the normal generated methods. The routes add no cache, no metric and no telemetry beyond the global request metrics; the budget values are not logged beyond the existing request logging.

#### Scenario: Generated client exposes the operations

- **WHEN** `npm run openapi` has run
- **THEN** the generated `ScheduledTasksApi` has `getScheduledTaskBudgetSummary()`, `listScheduledTaskBudgets()` and `saveScheduledTaskBudgets(...)`, and `npm run openapi:check` reports no drift
