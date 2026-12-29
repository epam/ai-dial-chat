# scheduled-tasks-api Specification

## Purpose

Defines the BFF layer for DIAL Scheduler scheduled tasks: versioned, feature-gated, session-authenticated endpoints that proxy the routed deployment API, map snake_case upstream responses to camelCase DTOs, cache the list per user for 30 seconds, and expose the contract through the regenerated `@epam/ai-dial-chat-api-client` for app-level adapters.

## Requirements

### Requirement: Scheduled Tasks endpoints are versioned, feature-gated, and session-authenticated

The application SHALL expose twelve business endpoints under `apps/chat-api/src/scheduled-tasks/scheduled-tasks.controller.ts`, all tagged `@ApiTags('scheduled-tasks')` on `@Controller({ path: 'scheduled-tasks', version: '1' })`:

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
- `GET /api/v1/scheduled-tasks/budgets/tasks` — `operationId: listScheduledTaskBudgets` (see "List scheduled task budgets")
- `PUT /api/v1/scheduled-tasks/budgets` — `operationId: saveScheduledTaskBudgets` (see "Save scheduled task budget assignments")

The two `budgets` routes are declared before the `:scheduleId` routes.

The two `budgets` routes additionally require `features.scheduledTaskBudgetsEnabled` (see "Scheduled-task budgets are behind a feature flag"): they answer `403 Forbidden` when either flag is off for the caller.

The feature guard is applied once at controller level (`@UseGuards(FeatureGuard)` + `@RequireFeature(FeatureKey.ScheduledTasksEnabled)` on `ScheduledTasksController`), so it covers every route.

Every route MUST be `@UseGuards(FeatureGuard)` + `@RequireFeature(FeatureKey.ScheduledTasksEnabled)`, and MUST read the session `sub`/`at` from `req.user as SessionUser` — never accept a caller-supplied user id or token. Each route MUST provide full `@ApiResponse` coverage for every status it can return (200/201/204 as applicable, 400, 401, 403, 404 for get/update/delete/pause/resume, 429, 502, 503; 409 additionally for delete/pause/resume, see below).

Frontend impact: all twelve operations are exposed on the regenerated `@epam/ai-dial-chat-api-client` (`ScheduledTasksApi`), consumed through `apps/chat/src/server-api/scheduled-tasks.api.ts` thin wrappers (several of which delegate to `schedulerClient = createScheduledTasksApiClient(scheduledTasksApi)` from `@epam/ai-dial-chat-hooks/scheduled-tasks`) and the existing `scheduledTasksApi` singleton in `apps/chat/src/server-api/api-client.ts`, using normal (non-`Raw`) generated methods since no response requires header/status inspection beyond what the client library exposes. The create form calls `createScheduledTask` on submit; the list page calls `listScheduledTasks` on mount and refetch. `getScheduledTask` and `updateScheduledTask` are available for follow-up edit/detail flows. `pauseScheduledTask`/`resumeScheduledTask` are wired to the detail-page header's Active switch. `deleteScheduledTask` is wired to the detail-page header's Delete action and its confirmation dialog. The two budget operations are used only by the Settings Budget Assignments tab (capability `settings-package-tab`); the task form, the detail page and the list page do not call them.

#### Scenario: Feature disabled rejects every route

- **WHEN** `features.scheduledTasksEnabled` resolves to `false` for the session user and any of the twelve routes is called
- **THEN** the response is `403 Forbidden` and the DIAL Scheduler is never contacted

#### Scenario: Unauthenticated request is rejected

- **WHEN** a request to any of the twelve routes has no valid session cookie
- **THEN** the response is `401 Unauthorized`

### Requirement: List scheduled tasks

`GET /api/v1/scheduled-tasks` SHALL proxy `GET {DIAL_CORE_URL}/v1/deployments/applications/{SCHEDULER_APP_ID}/route/v1/schedules/` using the session bearer token, and return `ListScheduledTasksResponseDto` (`{ items: ScheduledTaskDto[] }`) with camelCase fields mapped from the upstream snake_case response. The upstream response is a paginated envelope (`{ count, limit, offset, results, next, previous }`); the service SHALL read schedules from the `results` field, falling back to an `items` field or a bare array only if a future Scheduler response uses one of those shapes instead.

The endpoint SHALL accept optional query parameters, validated via `ListScheduledTasksQueryDto` under the global `ValidationPipe` (`whitelist:true, forbidNonWhitelisted:true, transform:true`):

- `limit` — `@IsOptional() @IsInt() @Min(1) @Max(100)`. Forwarded to upstream as `limit` unchanged (the upstream `Pagination` dependency accepts `limit: int = Query(default=DEFAULT_PAGE_LIMIT, ge=1)` with no upper bound of its own; 100 is a BFF-chosen sanity bound, not an upstream limit). Omitted → current single-page default behavior is preserved.
- `offset` — `@IsOptional() @IsInt() @Min(0)`. Forwarded to upstream as `offset` unchanged (upstream: `offset: int = Query(default=0, ge=0)`). Omitted → `0`.
- `search` — `@IsOptional() @IsString() @MaxLength(200)`, trimmed before use. Forwarded to upstream as the `name` query parameter (upstream performs a case-insensitive substring match against `display_name`). Omitted or empty after trimming → not sent upstream at all (no `name` parameter, not sent as an empty string).
- `model` — `@IsOptional() @IsString() @MaxLength(1024)`, trimmed before use. Forwarded to upstream as the `model` query parameter unchanged, so only schedules whose stored `model` equals the value are returned (the value is compared in the encoding it is stored in, for example `applications/<hash>/<deployment>`; the BFF neither decodes nor re-encodes it beyond normal query-string encoding). Omitted or empty after trimming → not sent upstream at all. Filtering, paging and `next` are all computed by upstream, so the filter composes correctly with `limit`/`offset`.
- `sort` — `@IsOptional() @IsEnum(ScheduledTasksSortKey)`, where `ScheduledTasksSortKey` is `firstToRun` | `lastToRun` | `newest` | `nameAZ` (mirroring the frontend's existing sort-option enum values exactly). Mapped to the upstream `order_by`/`order_dir` query parameters:

  | `sort` | upstream `order_by` | upstream `order_dir` |
  |---|---|---|
  | `firstToRun` | `next_run_time` | `asc` |
  | `lastToRun` | `next_run_time` | `desc` |
  | `newest` | `created_at` | `desc` |
  | `nameAZ` | `name` | `asc` |

  Omitted → the service SHALL still send an explicit `order_by=next_run_time&order_dir=asc` upstream, as if `sort=firstToRun` had been supplied — the BFF never relies on upstream's own default (`created_at desc`) so the endpoint's documented default is always the one actually observed. When ordering by `next_run_time`, schedules with no next run time (paused/inactive schedules) SHALL sort last — this is upstream behavior, not something the BFF or its callers implement.

Results MUST be cached per user and per normalized `{limit, offset, search, sort, model}` combination for 30 seconds under a key that includes the normalized query params (e.g. `` `scheduled-tasks:list:{userSub}:{normalizedParams}` ``), with defaults applied before serialization (an omitted `sort` and an explicit `sort=firstToRun` MUST normalize to the same cache key, and a list without `model` MUST keep the key it had before the filter existed while a `model` value adds a percent-encoded segment so different models never share an entry). Every cached variant for that user MUST be invalidated immediately after a successful `createScheduledTask` or `updateScheduledTask` call for that same user.

The endpoint MUST respond with `Cache-Control: private, no-store` (not a `max-age` directive). Freshness is owned entirely by the server-side cache-manager invalidation above; a `max-age` response header would let the browser's own HTTP cache serve a stale list for up to that many seconds after a create/update, bypassing server-side invalidation entirely and making a just-created task invisible until a hard reload — this was an observed bug, not a hypothetical.

Example response (with `?limit=20&offset=0&search=daily&sort=firstToRun`):

```json
{
  "items": [
    {
      "id": "sched_123",
      "displayName": "Daily summary",
      "trigger": { "date": "2026-07-24T09:00:00.000Z" },
      "nextRunTime": "2026-07-28T12:00:00.000Z",
      "createdAt": "2026-07-23T21:27:07.000Z"
    }
  ],
  "count": 4,
  "limit": 20,
  "offset": 0,
  "next": null,
  "previous": null
}
```

#### Scenario: List returns cached data within TTL for the same query params

- **WHEN** `listScheduledTasks` is called twice within 30 seconds for the same user with the same `limit`/`offset`/`search`/`sort` combination
- **THEN** the second call returns the cached response without a second upstream request

#### Scenario: Different query params bypass the cached variant for another combination

- **WHEN** `listScheduledTasks` is called for a user with `search=daily`, and then again within 30 seconds with `search=weekly` (or a different `limit`/`offset`/`sort`)
- **THEN** the second call performs a fresh upstream request rather than returning the first call's cached response

#### Scenario: List reflects a just-created schedule across all cached query variants

- **WHEN** `createScheduledTask` succeeds for a user who has multiple cached list variants (e.g. different `search`/`limit`/`offset`/`sort` combinations), and `listScheduledTasks` is called immediately after with any of those combinations for that same user
- **THEN** every cached variant for that user was invalidated on create, so each response reflects a fresh upstream fetch that includes the new schedule

#### Scenario: Response is never cached by the browser or an intermediate cache

- **WHEN** `GET /api/v1/scheduled-tasks` returns a response
- **THEN** the `Cache-Control` response header is `private, no-store`, not a `max-age` directive, so a client-side or intermediate HTTP cache cannot serve a stale list after a create/update within any time window

#### Scenario: Upstream error maps to 502/503

- **WHEN** DIAL Core returns a 5xx or is unreachable while listing schedules
- **THEN** the endpoint returns `502 Bad Gateway` (DIAL Core error response) or `503 Service Unavailable` (unreachable/timeout), never a raw upstream body

#### Scenario: Paginated envelope resolves schedules from `results`

- **WHEN** the upstream response is `{ count, limit, offset, results: [...], next, previous }` (the shape confirmed against a live DIAL Scheduler)
- **THEN** `listScheduledTasks` resolves the schedules from `results` and returns them as `items` in the response DTO, instead of resolving zero items

#### Scenario: Valid limit/offset/search are forwarded upstream, search mapped to name

- **WHEN** a request is made with `limit=12&offset=24&search=inbox`
- **THEN** the upstream request is made with `limit=12&offset=24&name=inbox`

#### Scenario: Each sort value maps to its upstream order_by/order_dir pair

- **WHEN** a request is made with each of `sort=firstToRun`, `sort=lastToRun`, `sort=newest`, `sort=nameAZ` in turn
- **THEN** the upstream request is made with, respectively, `order_by=next_run_time&order_dir=asc`, `order_by=next_run_time&order_dir=desc`, `order_by=created_at&order_dir=desc`, and `order_by=name&order_dir=asc`

#### Scenario: Omitted sort defaults to firstToRun's upstream mapping

- **WHEN** a request is made with no `sort` query parameter
- **THEN** the upstream request is made with `order_by=next_run_time&order_dir=asc`

#### Scenario: Invalid query params are rejected before any upstream call

- **WHEN** `limit` or `offset` is negative, non-integer, `limit` exceeds 100, `search` exceeds 200 characters, or `sort` is a value other than `firstToRun`/`lastToRun`/`newest`/`nameAZ`
- **THEN** the response is `400 Bad Request` and DIAL Core is never contacted

#### Scenario: Empty search is not sent upstream

- **WHEN** `search` is omitted, an empty string, or a string that trims to empty
- **THEN** the upstream request is made without a `name` parameter, equivalent to an unfiltered list request

#### Scenario: A model filter is forwarded upstream and cached per model

- **WHEN** `model=applications/hash/Daily%20plan__0.0.1` is supplied
- **THEN** the upstream request carries `model=applications%2Fhash%2FDaily%2520plan__0.0.1` (the stored value, query-encoded once) and the result is cached separately from the unfiltered list and from other models

#### Scenario: Empty model is not sent upstream

- **WHEN** `model` is omitted, an empty string, or a string that trims to empty
- **THEN** the upstream request is made without a `model` parameter

#### Scenario: Oversized model is rejected

- **WHEN** `model` exceeds 1024 characters
- **THEN** the response is `400 Bad Request` and DIAL Core is never contacted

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
- `create_conversation: true` — required for the Scheduler run to create a conversation under the reserved `.scheduler/{scheduleId}/{runId}/` path; a top-level field of `properties`, never part of `dial`: the Scheduler's `properties.dial` accepts only `budget` and refuses any other key with `422` (`extra_forbidden`)
- with `features.scheduledTaskBudgetsEnabled` on: `dial`: `{ "budget": <budget id or null> }`, and `extra_headers`: `{ "X-DIAL-BUDGET": "<budget>" }` when the task has an explicit budget, otherwise `{}`; the value comes from the request body's `properties.dial.budget` field, never from an incoming `X-DIAL-BUDGET` request header, which the route then ignores (see "Scheduled task budget is a body field written to properties.dial")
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
- **THEN** the upstream request body's `properties` includes `create_conversation: true`, `extra_headers: {}`, `retry: null`, and `timeout: null`, and `properties.payload` contains `stream: true`, `messages`, and `model`; `properties` itself has no `stream` key, and the body has no `metadata`; `properties.dial` is `{ "budget": null }` with `features.scheduledTaskBudgetsEnabled` on and absent with it off

#### Scenario: Picked package is stored in extra_headers

- **WHEN** `features.scheduledTaskBudgetsEnabled` is off and a valid create request carries `X-DIAL-BUDGET: PRJ/team-a` and the body `"properties": { "dial": { "budget": "ORG/personal" } }`
- **THEN** the upstream request body's `properties.extra_headers` is `{ "X-DIAL-BUDGET": "PRJ/team-a" }`, `properties` has no `dial`, the body `properties.dial.budget` is ignored, and the Scheduler route call itself carries no `X-DIAL-BUDGET`

#### Scenario: Malformed budget header on create

- **WHEN** `features.scheduledTaskBudgetsEnabled` is off and a create request carries `X-DIAL-BUDGET: a/b/c`
- **THEN** the response is `400 Bad Request` and DIAL Core is never called; with the flag on the header is ignored and does not cause a `400`

#### Scenario: Body budget is stored with the flag on

- **WHEN** `features.scheduledTaskBudgetsEnabled` is on and a valid create request carries the header `X-DIAL-BUDGET: ORG/personal` and the body `"properties": { "dial": { "budget": "PRJ/team-a" } }`, a budget the user holds
- **THEN** the upstream request body's `properties.dial` is `{ "budget": "PRJ/team-a" }` and its `properties.extra_headers` is `{ "X-DIAL-BUDGET": "PRJ/team-a" }`, taken from the body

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

#### Scenario: Upstream dial carries only the budget

- **WHEN** a valid create request is submitted with `features.scheduledTaskBudgetsEnabled` on
- **THEN** the keys of the upstream request body's `properties.dial` are exactly `budget`, and `create_conversation` appears only as `properties.create_conversation`

### Requirement: Get scheduled task by id

`GET /api/v1/scheduled-tasks/:scheduleId` SHALL validate `scheduleId` against the allowlist `^[A-Za-z0-9_-]{1,128}$` via `@Matches` before use, proxy `GET {DIAL_CORE_URL}/v1/deployments/applications/{SCHEDULER_APP_ID}/route/v1/schedules/{scheduleId}` with the session bearer token, and return `ScheduledTaskDto` (`id`, `displayName`, `trigger`, `description`, and any additional narrowly-typed fields confirmed against a live upstream response). This endpoint is NOT cached.

`ScheduledTaskDto` SHALL additionally include optional `model` and `prompt` string fields, mapped from the upstream schedule's top-level `model` (present on list items, which carry no `properties`) falling back to `properties.payload.model` (GET/create/update responses), and `properties.payload.messages[0].content` (the user message) respectively via `fromUpstreamSchedule` in `apps/chat-api/src/scheduled-tasks/scheduled-tasks.mapper.ts`. Both fields are additive and MUST NOT be required — mapping MUST NOT throw when `properties`, `properties.payload`, `properties.payload.model`, or `properties.payload.messages` is absent or empty (e.g. on a schedule created with a `target_type` other than `chat_completion`, or on list-endpoint responses that omit `properties.payload` entirely — `model` still comes from the top-level list field when present).

#### Scenario: Invalid scheduleId is rejected before any upstream call

- **WHEN** `scheduleId` contains characters outside `[A-Za-z0-9_-]` (e.g. `../etc/passwd` or a path-traversal payload)
- **THEN** the response is `400 Bad Request` and DIAL Core is never contacted

#### Scenario: Unknown schedule id returns 404

- **WHEN** DIAL Core returns 404 for a syntactically valid `scheduleId`
- **THEN** the response is `404 Not Found`

#### Scenario: model and prompt are mapped from properties.payload

- **WHEN** an upstream schedule response includes `properties.payload.model: "gpt-4.1-mini-2025-04-14"` and `properties.payload.messages: [{ role: "user", content: "Summarize my inbox" }]`
- **THEN** the mapped `ScheduledTaskDto` includes `model: "gpt-4.1-mini-2025-04-14"` and `prompt: "Summarize my inbox"`

#### Scenario: model is mapped from a top-level list item field

- **WHEN** an upstream list item includes a top-level `model: "gpt-4.1-mini-2025-04-14"` and no `properties`
- **THEN** the mapped `ScheduledTaskDto` includes `model: "gpt-4.1-mini-2025-04-14"`, and the top-level value takes precedence over `properties.payload.model` when both are present

#### Scenario: Missing properties.payload does not throw

- **WHEN** an upstream schedule response omits the top-level `model`, `properties`, `properties.payload`, `properties.payload.model`, and/or `properties.payload.messages`
- **THEN** the mapped `ScheduledTaskDto`'s `model`/`prompt` fields are `undefined`, and mapping does not throw

### Requirement: List scheduled task runs

`GET /api/v1/scheduled-tasks/:scheduleId/runs` SHALL be added to `apps/chat-api/src/scheduled-tasks/scheduled-tasks.controller.ts` under `@Controller({ path: 'scheduled-tasks', version: '1' })`, with `operationId: listScheduledTaskRuns`. It SHALL validate `scheduleId` against the same allowlist `^[A-Za-z0-9_-]{1,128}$` via `@Matches` before use, be `@UseGuards(FeatureGuard)` + `@RequireFeature(FeatureKey.ScheduledTasksEnabled)`, read the session `sub`/`at` from `req.user as SessionUser`, and provide full `@ApiResponse` coverage for 200, 400, 401, 403, 404, 429, 502, and 503.

The endpoint SHALL accept `limit` (`@IsOptional() @IsInt() @Min(1) @Max(100)`, default `20`) and `offset` (`@IsOptional() @IsInt() @Min(0)`, default `0`) query parameters, validated via a `ListScheduledTaskRunsQueryDto` under the global `ValidationPipe`. It SHALL proxy `GET {DIAL_CORE_URL}/v1/deployments/applications/{SCHEDULER_APP_ID}/route/v1/schedules/{scheduleId}/runs`, forwarding `limit`/`offset`, and SHALL always additionally send explicit `order_by=created_at&order_dir=desc` query parameters upstream — the BFF never relies on upstream's own default ordering, mirroring the same "always-explicit-default" decision already made for `listScheduledTasks`. This endpoint is NOT cached, since run status transitions (`in_progress` → `success`/`error`) must be observable immediately.

The upstream response is a paginated envelope (`{ count, limit, offset, results, next, previous }`); the service SHALL read runs from the `results` field, using the same envelope-unwrapping helper pattern already used by `listScheduledTasks`. Each upstream run (`{ id, status, start_time, end_time, conversation_id }`) SHALL be mapped to camelCase `ScheduledTaskRunDto`:

```ts
interface ScheduledTaskRunDto {
  id: string;
  status: ScheduledTaskRunStatus; // 'Success' | 'Error' | 'InProgress' | 'Missed'
  startTime: string; // ISO-8601, from upstream start_time
  endTime?: string | null; // from upstream end_time; null/omitted while in_progress
  durationSeconds?: number; // derived from startTime/endTime when both are present
  conversationId?: string; // from upstream conversation_id; absent/null when the run produced no conversation
}
```

with upstream `status` values mapped `success → Success`, `error → Error`, `in_progress → InProgress`, `missed → Missed`, and upstream `conversation_id` mapped to `conversationId` via `fromUpstreamRun`, normalizing an absent or `null` upstream value to `undefined` on the DTO (never an empty string, never a fabricated value). The response DTO `ListScheduledTaskRunsResponseDto` SHALL be:

```ts
interface ListScheduledTaskRunsResponseDto {
  items: ScheduledTaskRunDto[];
  count?: number;
  limit?: number;
  offset?: number;
  next?: string | null;
  previous?: string | null;
}
```

Example request: `GET /api/v1/scheduled-tasks/sched_123/runs?limit=20&offset=40`. Example response:

```json
{
  "items": [
    {
      "id": "run_9f2a",
      "status": "Success",
      "startTime": "2026-07-24T09:00:00.000Z",
      "endTime": "2026-07-24T09:01:39.000Z",
      "durationSeconds": 99,
      "conversationId": "conversations/6By4GofuFvWFzB2WZRdmGvG9Qa9heuo4E1DkiZPaeT7ApzUK2tUfMBNX6LZDG3beNY/.scheduler/57ef4647-eadf-4b84-ab60-43e366ced72e/dial-chathub-v2-gemini-3.5-flash__123123123123123__6f6ec619-7fd3-4908-9588-aeb950dcef8d"
    }
  ],
  "count": 242,
  "limit": 20,
  "offset": 40,
  "next": "/schedules/sched_123/runs?limit=20&offset=60",
  "previous": "/schedules/sched_123/runs?limit=20&offset=20"
}
```

`GET .../runs/{runId}` single-run detail is out of scope for this endpoint.

**Frontend impact:** exposed on the regenerated `@epam/ai-dial-chat-api-client` as `listScheduledTaskRuns`, consumed through a thin wrapper in `apps/chat/src/server-api/scheduled-tasks.api.ts`, using the normal (non-`Raw`) generated method. Consumed by `useScheduledTaskRuns` for the detail page's History panel, which now also drives per-row navigation via `ScheduledTaskRunItem.conversationId`.

#### Scenario: Feature disabled rejects the route

- **WHEN** `features.scheduledTasksEnabled` resolves to `false` for the session user
- **THEN** the response is `403 Forbidden` and DIAL Core is never contacted

#### Scenario: Unauthenticated request is rejected

- **WHEN** a request has no valid session cookie
- **THEN** the response is `401 Unauthorized`

#### Scenario: Invalid scheduleId is rejected before any upstream call

- **WHEN** `scheduleId` contains characters outside `[A-Za-z0-9_-]`
- **THEN** the response is `400 Bad Request` and DIAL Core is never contacted

#### Scenario: Unknown schedule id returns 404

- **WHEN** DIAL Core returns 404 for a syntactically valid `scheduleId`
- **THEN** the response is `404 Not Found`

#### Scenario: Valid limit/offset are forwarded with explicit ordering

- **WHEN** a request is made with `limit=20&offset=40`
- **THEN** the upstream request is made with `limit=20&offset=40&order_by=created_at&order_dir=desc`

#### Scenario: Omitted limit/offset default to 20/0 with explicit ordering

- **WHEN** a request is made with no `limit`/`offset` query parameters
- **THEN** the upstream request is made with `limit=20&offset=0&order_by=created_at&order_dir=desc`

#### Scenario: Invalid limit/offset are rejected before any upstream call

- **WHEN** `limit` or `offset` is negative, non-integer, or `limit` exceeds 100
- **THEN** the response is `400 Bad Request` and DIAL Core is never contacted

#### Scenario: Upstream statuses are mapped to the BFF enum

- **WHEN** the upstream `results` include runs with `status` values `success`, `error`, `in_progress`, and `missed`
- **THEN** the mapped `items` include `status` values `Success`, `Error`, `InProgress`, and `Missed` respectively

#### Scenario: Paginated envelope resolves runs from results

- **WHEN** the upstream response is `{ count, limit, offset, results: [...], next, previous }`
- **THEN** `listScheduledTaskRuns` resolves the runs from `results` and returns them as `items`, along with `count`/`limit`/`offset`/`next`/`previous`

#### Scenario: Duration is derived when both timestamps are present

- **WHEN** an upstream run has `start_time` and `end_time` 99 seconds apart
- **THEN** the mapped `ScheduledTaskRunDto.durationSeconds` is `99`

#### Scenario: In-progress run has no end time or duration

- **WHEN** an upstream run has `status: "in_progress"` and `end_time: null`
- **THEN** the mapped `ScheduledTaskRunDto.endTime` is `null`/`undefined` and `durationSeconds` is `undefined`, and mapping does not throw

#### Scenario: conversation_id present maps to conversationId

- **WHEN** an upstream run includes `conversation_id: "conversations/bucket/.scheduler/sched_123/run_9f2a"`
- **THEN** the mapped `ScheduledTaskRunDto.conversationId` equals that exact string

#### Scenario: Missing conversation_id does not throw

- **WHEN** an upstream run omits `conversation_id` entirely
- **THEN** the mapped `ScheduledTaskRunDto.conversationId` is `undefined`, and mapping does not throw

#### Scenario: Null conversation_id normalizes to undefined

- **WHEN** an upstream run includes `conversation_id: null`
- **THEN** the mapped `ScheduledTaskRunDto.conversationId` is `undefined`, not `null` and not an empty string

#### Scenario: Response is never cached

- **WHEN** `GET /api/v1/scheduled-tasks/:scheduleId/runs` returns a response
- **THEN** the `Cache-Control` response header is `private, no-store`, and no server-side cache entry is written for this endpoint

#### Scenario: Upstream error maps to 502/503

- **WHEN** DIAL Core returns a 5xx or is unreachable while listing runs
- **THEN** the endpoint returns `502 Bad Gateway` or `503 Service Unavailable`, never a raw upstream body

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
- **THEN** the upstream `PUT` body has `properties.dial` `{ "budget": "PRJ/team-a" }`, `properties.extra_headers` still `{ "X-DIAL-BUDGET": "PRJ/team-a" }` and `metadata` still `{ "other": "x" }`, and the BFF reads no DIAL Core budgets; a task that has neither `dial` nor the header is written with `properties.dial.budget: null` and `extra_headers: {}`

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

### Requirement: Scheduled task active state field

`ScheduledTaskDto` SHALL include an optional `isActive: boolean` field, computed in `fromUpstreamSchedule` (`apps/chat-api/src/scheduled-tasks/scheduled-tasks.mapper.ts`) as `upstream.next_run_time != null` whenever the upstream response carries a `trigger` or `trigger_type` (i.e., there is a basis to decide); `isActive` SHALL be `undefined` when the upstream response gives no such basis. This derivation is a documented assumption pending confirmation of an authoritative upstream active/paused field (see design.md "Decision 1" and "Open Questions") — it MUST NOT be silently replaced with a different, undocumented heuristic, and mapping MUST NOT throw regardless of which optional upstream fields are present or absent.

#### Scenario: Schedule with a future next run maps to isActive true

- **WHEN** an upstream schedule response includes a non-null `next_run_time` and a `trigger`/`trigger_type`
- **THEN** the mapped `ScheduledTaskDto.isActive` is `true`

#### Scenario: Paused recurring schedule maps to isActive false

- **WHEN** an upstream schedule response has `trigger_type: "cron"` (or a `trigger.cron` object) and `next_run_time: null`
- **THEN** the mapped `ScheduledTaskDto.isActive` is `false`

#### Scenario: Missing trigger information leaves isActive undefined

- **WHEN** an upstream schedule response omits both `trigger` and `trigger_type`
- **THEN** the mapped `ScheduledTaskDto.isActive` is `undefined`, and mapping does not throw

### Requirement: Pause a scheduled task

`POST /api/v1/scheduled-tasks/:scheduleId/pause` SHALL validate `scheduleId` against the existing allowlist `^[A-Za-z0-9_-]{1,128}$` (reusing `GetScheduledTaskDto`) before use, take no request body, and proxy `POST {DIAL_CORE_URL}/v1/deployments/applications/{SCHEDULER_APP_ID}/route/v1/schedules/{scheduleId}/pause` using the session bearer token. On a successful upstream response, the service SHALL follow up with a `GET` to the same schedule (the existing `getScheduledTask` upstream call) and return `200 OK` with the resulting `ScheduledTaskDto` (`isActive: false`), then invalidate the caller's scheduled-tasks list cache using the existing `invalidateListCache(userSub)` epoch-bump helper. If the follow-up `GET` fails after the pause action itself succeeded, the endpoint SHALL still return `200 OK` with a minimal `ScheduledTaskDto` carrying only the requested `id` and `isActive: false` (the BFF holds no other prior field values; nothing is fabricated), and the list cache invalidation SHALL still occur — a refresh failure after a confirmed mutation MUST NOT be reported as an overall failure or trigger a rollback.

#### Scenario: Valid pause request succeeds

- **WHEN** an authenticated, feature-enabled user calls pause for an existing, syntactically valid `scheduleId`
- **THEN** the upstream request is `POST {DIAL_CORE_URL}/v1/deployments/applications/{SCHEDULER_APP_ID}/route/v1/schedules/{scheduleId}/pause`, and the response is `200 OK` with a `ScheduledTaskDto` whose `isActive` is `false`

#### Scenario: Invalid scheduleId is rejected before any upstream call

- **WHEN** `scheduleId` contains characters outside `[A-Za-z0-9_-]`
- **THEN** the response is `400 Bad Request` and DIAL Core is never contacted

#### Scenario: Unauthenticated request is rejected

- **WHEN** a pause request has no valid session cookie
- **THEN** the response is `401 Unauthorized`

#### Scenario: Feature disabled rejects the request

- **WHEN** `features.scheduledTasksEnabled` resolves to `false` for the session user
- **THEN** the response is `403 Forbidden` and DIAL Core is never contacted

#### Scenario: Unknown schedule id returns 404

- **WHEN** DIAL Core returns 404 for the given `scheduleId`
- **THEN** the response is `404 Not Found` and no cache invalidation occurs

#### Scenario: Successful pause invalidates the list cache

- **WHEN** pause succeeds for a user with one or more cached `listScheduledTasks` variants
- **THEN** every cached list variant for that user is invalidated, so a subsequent `listScheduledTasks` call reflects the paused state

#### Scenario: Failed pause does not invalidate the list cache

- **WHEN** the upstream pause action itself fails (4xx/5xx from DIAL Core, or DIAL Core is unreachable)
- **THEN** the caller's list cache is not invalidated

#### Scenario: Post-mutation refresh failure does not roll back a confirmed pause

- **WHEN** the upstream pause action succeeds but the BFF's follow-up `GET` for the same schedule fails
- **THEN** the endpoint still returns `200 OK` with `isActive: false` and still invalidates the list cache, rather than returning an error or `isActive: true`

#### Scenario: Upstream error maps to 502/503

- **WHEN** DIAL Core returns a 5xx or is unreachable while pausing
- **THEN** the endpoint returns `502 Bad Gateway` or `503 Service Unavailable`, never a raw upstream body

### Requirement: Resume a scheduled task

`POST /api/v1/scheduled-tasks/:scheduleId/resume` SHALL validate `scheduleId` against the same allowlist as pause, take no request body, and proxy `POST {DIAL_CORE_URL}/v1/deployments/applications/{SCHEDULER_APP_ID}/route/v1/schedules/{scheduleId}/resume` using the session bearer token. It SHALL follow the same follow-up-`GET`, response, and cache-invalidation contract as the pause requirement above, returning `ScheduledTaskDto` with `isActive: true` and the recalculated `nextRunTime` on success (sourced from the follow-up `GET`, not fabricated by the BFF). If DIAL Scheduler documents that resuming a schedule in an invalid state (e.g. an already-active schedule, or a completed one-time schedule) is rejected, that case SHALL map to `409 Conflict`; absent such documentation, the BFF SHALL NOT invent a 409 case and instead lets the upstream's actual response map through the existing 4xx/5xx handling.

#### Scenario: Valid resume request succeeds

- **WHEN** an authenticated, feature-enabled user calls resume for an existing, syntactically valid `scheduleId`
- **THEN** the upstream request is `POST {DIAL_CORE_URL}/v1/deployments/applications/{SCHEDULER_APP_ID}/route/v1/schedules/{scheduleId}/resume`, and the response is `200 OK` with a `ScheduledTaskDto` whose `isActive` is `true` and whose `nextRunTime` reflects the follow-up `GET`

#### Scenario: Invalid scheduleId is rejected before any upstream call

- **WHEN** `scheduleId` contains characters outside `[A-Za-z0-9_-]`
- **THEN** the response is `400 Bad Request` and DIAL Core is never contacted

#### Scenario: Unauthenticated request is rejected

- **WHEN** a resume request has no valid session cookie
- **THEN** the response is `401 Unauthorized`

#### Scenario: Feature disabled rejects the request

- **WHEN** `features.scheduledTasksEnabled` resolves to `false` for the session user
- **THEN** the response is `403 Forbidden` and DIAL Core is never contacted

#### Scenario: Unknown schedule id returns 404

- **WHEN** DIAL Core returns 404 for the given `scheduleId`
- **THEN** the response is `404 Not Found` and no cache invalidation occurs

#### Scenario: Successful resume invalidates the list cache and reflects the recalculated next run

- **WHEN** resume succeeds for a user with one or more cached `listScheduledTasks` variants
- **THEN** every cached list variant for that user is invalidated, so a subsequent `listScheduledTasks` call reflects the resumed state and its recalculated `nextRunTime`

#### Scenario: Failed resume does not invalidate the list cache

- **WHEN** the upstream resume action itself fails (4xx/5xx from DIAL Core, or DIAL Core is unreachable)
- **THEN** the caller's list cache is not invalidated

#### Scenario: Post-mutation refresh failure does not roll back a confirmed resume

- **WHEN** the upstream resume action succeeds but the BFF's follow-up `GET` for the same schedule fails
- **THEN** the endpoint still returns `200 OK` with `isActive: true` and still invalidates the list cache, rather than returning an error or `isActive: false`

#### Scenario: Upstream error maps to 502/503

- **WHEN** DIAL Core returns a 5xx or is unreachable while resuming
- **THEN** the endpoint returns `502 Bad Gateway` or `503 Service Unavailable`, never a raw upstream body

### Requirement: Scheduled task deleted state field

`ScheduledTaskDto` SHALL include an optional `isDeleted: boolean` field, computed in `fromUpstreamSchedule` (`apps/chat-api/src/scheduled-tasks/scheduled-tasks.mapper.ts`) as `upstream.is_deleted ?? false`, where `is_deleted` is an explicit boolean field on the upstream schedule response (list, create, update, and get) per the DIAL Scheduler contract — this field MUST be read directly, never derived from `next_run_time`, `trigger`, or any other field that already carries a distinct meaning (a `null` `next_run_time` means paused/exhausted, not deleted). `isDeleted` is additive to the existing `id`/`displayName`/`trigger`/`isActive`/etc. fields and MUST NOT be required, mapping MUST NOT throw when `is_deleted` is absent from an upstream response, and mapping MUST default to `false` in that case (never `undefined`, since deletion is a definite yes/no once modeled, unlike `isActive`'s documented "no basis to decide" case).

#### Scenario: Upstream is_deleted true maps to isDeleted true

- **WHEN** an upstream schedule response includes `is_deleted: true`
- **THEN** the mapped `ScheduledTaskDto.isDeleted` is `true`

#### Scenario: Upstream is_deleted false maps to isDeleted false

- **WHEN** an upstream schedule response includes `is_deleted: false`
- **THEN** the mapped `ScheduledTaskDto.isDeleted` is `false`

#### Scenario: Missing is_deleted defaults to false without throwing

- **WHEN** an upstream schedule response omits `is_deleted` entirely
- **THEN** the mapped `ScheduledTaskDto.isDeleted` is `false`, and mapping does not throw

#### Scenario: Soft-deleted schedule remains readable with null next_run_time

- **WHEN** `GET /api/v1/scheduled-tasks/:scheduleId` proxies an upstream response with `is_deleted: true` and `next_run_time: null`
- **THEN** the endpoint returns `200 OK` with `ScheduledTaskDto.isDeleted: true` and `nextRunTime: undefined`, not a `404`

### Requirement: Delete a scheduled task

`DELETE /api/v1/scheduled-tasks/:scheduleId` SHALL validate `scheduleId` against the existing allowlist `^[A-Za-z0-9_-]{1,128}$` (reusing `GetScheduledTaskDto`) before use, take no request body and no query parameters, and proxy `DELETE {DIAL_CORE_URL}/v1/deployments/applications/{SCHEDULER_APP_ID}/route/v1/schedules/{scheduleId}` using the session bearer token via a dedicated `deleteScheduledTask` method on `ScheduledTasksService` (not the `performScheduleAction`/`ScheduleAction` helper used by pause/resume, since delete uses a different HTTP verb and returns no body to re-fetch). Creator isolation SHALL be delegated entirely to the upstream endpoint's own `created_by` scoping — the BFF SHALL NOT perform its own ownership check beyond what upstream already enforces via the session's access token. The BFF SHALL NOT attempt to predict or request a hard vs. soft deletion outcome; it SHALL treat both outcomes identically as a successful deletion.

On a successful upstream `204 No Content`, the endpoint SHALL respond `204 No Content` with an empty body (`@HttpCode(HttpStatus.NO_CONTENT)`), SHALL NOT attempt to parse a JSON body from the upstream response, and SHALL invalidate the caller's scheduled-tasks list cache using the existing `invalidateListCache(userSub)` epoch-bump helper before responding. The response SHALL carry cache-preventing headers consistent with the controller's other mutation endpoints (no caching of a delete response). Upstream errors SHALL map through the existing `mapDialHttpStatus`/`handleDialFetchError` mechanism, never forwarding the raw upstream body object; the upstream reason and code SHALL be exposed only through the `upstreamMessage`/`upstreamCode` fields defined by the "Scheduler error responses carry the upstream reason and code" requirement: a `404` (unknown schedule, another user's schedule, or an already hard-deleted schedule) maps to `404 Not Found` without upstream fields; a `409` (already soft-deleted) maps to `409 Conflict`; a `502` (scheduler could not unregister the job; no DB change occurred, the task remains live, and retrying is safe) maps to `502 Bad Gateway`; upstream timeout or unavailability maps to `503 Service Unavailable`.

#### Scenario: Valid delete request succeeds with an empty 204 body

- **WHEN** an authenticated request deletes a schedule the caller owns and DIAL Scheduler responds successfully (hard or soft delete)
- **THEN** the upstream request is `DELETE {DIAL_CORE_URL}/v1/deployments/applications/{SCHEDULER_APP_ID}/route/v1/schedules/{scheduleId}`, no request body is sent, and the endpoint responds `204 No Content` with an empty body

#### Scenario: Invalid scheduleId is rejected before any upstream call

- **WHEN** `scheduleId` contains characters outside `[A-Za-z0-9_-]` (e.g. a path-traversal payload)
- **THEN** the response is `400 Bad Request` and DIAL Core is never contacted

#### Scenario: Unauthenticated request is rejected

- **WHEN** a delete request has no valid session cookie
- **THEN** the response is `401 Unauthorized`

#### Scenario: Feature disabled rejects the request

- **WHEN** `features.scheduledTasksEnabled` resolves to `false` for the session user
- **THEN** the response is `403 Forbidden` and DIAL Scheduler is never contacted

#### Scenario: Unknown, foreign, or already hard-deleted schedule returns 404

- **WHEN** DIAL Scheduler returns 404 for the given `scheduleId` (unknown id, another user's schedule, or already hard-deleted)
- **THEN** the response is `404 Not Found`, and neither the upstream's bare-string error body nor `upstreamMessage`/`upstreamCode` is returned to the client

#### Scenario: Already soft-deleted schedule returns 409

- **WHEN** DIAL Scheduler returns 409 because the schedule is already soft-deleted
- **THEN** the response is `409 Conflict` with the generic `message`, and the upstream's text, when present, only as `upstreamMessage`

#### Scenario: Scheduler unregistration failure returns 502 and does not invalidate the cache

- **WHEN** DIAL Scheduler returns 502 because it could not unregister the job
- **THEN** the response is `502 Bad Gateway` (with `upstreamMessage`/`upstreamCode` when Scheduler supplied them), the list cache is NOT invalidated, and no partial deletion state is created

#### Scenario: Upstream timeout or unavailability returns 503

- **WHEN** the upstream call times out or DIAL Core is unavailable
- **THEN** the response is `503 Service Unavailable`

#### Scenario: Successful delete invalidates the list cache

- **WHEN** a delete request succeeds with `204`
- **THEN** `invalidateListCache(userSub)` is called before the response is sent, so a subsequent `listScheduledTasks` call does not return the deleted schedule from a stale cache entry

#### Scenario: Delete response is never cached

- **WHEN** any delete request completes, successfully or not
- **THEN** the response carries the same no-store cache-prevention treatment as the controller's other mutation endpoints, and no cache entry is created for the delete response itself

### Requirement: Scheduled task description field

`ScheduledTaskDto` SHALL include an optional `description` string field, mapped from the upstream schedule's top-level `description` field (exact upstream key confirmed against a live DIAL Scheduler response or its OpenAPI spec before implementation) via `fromUpstreamSchedule` in `apps/chat-api/src/scheduled-tasks/scheduled-tasks.mapper.ts`. This field is additive to the existing `id`/`displayName`/`trigger`/etc. fields and MUST NOT be required — mapping MUST NOT throw when the upstream response omits it (e.g. on list responses, or for schedules created before this change).

#### Scenario: Upstream description is mapped

- **WHEN** an upstream schedule response includes a top-level `description` field
- **THEN** the mapped `ScheduledTaskDto.description` equals that value

#### Scenario: Missing upstream description does not throw

- **WHEN** an upstream schedule response omits `description`
- **THEN** the mapped `ScheduledTaskDto.description` is `undefined`, and mapping does not throw

### Requirement: SCHEDULER_APP_ID and SCHEDULER_SERVICE_ID environment configuration

`EnvironmentVariables` (`apps/chat-api/src/config/environment.config.ts`) SHALL declare both `SCHEDULER_APP_ID` and `SCHEDULER_SERVICE_ID` as optional strings (`@IsOptional() @IsString()`), consistent with other optional-but-feature-required config such as `THEMES_CONFIG_URL`. `ScheduledTasksService` SHALL throw a `ServiceUnavailableException` with a message identifying the missing configuration on the first request that needs it if either `SCHEDULER_APP_ID` or `SCHEDULER_SERVICE_ID` is unset, rather than silently proceeding with an invalid upstream URL or an incorrect `service_id`. `SCHEDULER_SERVICE_ID` is required by the create, update, resume and start endpoints — create/update send it as `service_id`, and all four run the DIAL_NATIVE consent precheck that reads that external service; `SCHEDULER_APP_ID` is required by every endpoint. The upstream request timeout is `SCHEDULER_SERVICE_TIMEOUT_MS` (optional number, default `10000`).

#### Scenario: Missing SCHEDULER_APP_ID fails fast on first use

- **WHEN** `features.scheduledTasksEnabled` is `true` for a user but `SCHEDULER_APP_ID` is not set in the environment, and any scheduled-tasks endpoint is called
- **THEN** the response is `503 Service Unavailable` with a message indicating the scheduler application id is not configured, and no upstream request is attempted

#### Scenario: Missing SCHEDULER_SERVICE_ID fails fast on create, update, resume or start

- **WHEN** `features.scheduledTasksEnabled` is `true` for a user, `SCHEDULER_APP_ID` is set, but `SCHEDULER_SERVICE_ID` is not set in the environment, and the create, update, resume or start endpoint is called
- **THEN** the response is `503 Service Unavailable` with a message indicating the scheduler service id is not configured, and no upstream request is attempted

#### Scenario: Missing SCHEDULER_SERVICE_ID does not affect reads, pause or delete

- **WHEN** `features.scheduledTasksEnabled` is `true` for a user, `SCHEDULER_APP_ID` is set, but `SCHEDULER_SERVICE_ID` is not set, and the list, get, runs, single-run, pause or delete endpoint is called
- **THEN** the request proceeds normally, since none of them sends `service_id` or runs the consent precheck

### Requirement: Scheduled task next-run and creation timestamps

`ScheduledTaskDto` SHALL include optional `nextRunTime` and `createdAt` ISO-8601 string fields, mapped from the upstream `next_run_time` and `created_at` fields when present. These fields are additive to the existing `id`/`displayName`/`trigger` fields and MUST NOT be required, since older upstream responses or mapper test fixtures may omit them.

#### Scenario: Upstream next_run_time and created_at are mapped

- **WHEN** an upstream schedule response includes `next_run_time` and `created_at`
- **THEN** the mapped `ScheduledTaskDto` includes `nextRunTime` and `createdAt` with the same ISO-8601 values

#### Scenario: Missing next_run_time/created_at does not throw

- **WHEN** an upstream schedule response omits `next_run_time` and/or `created_at`
- **THEN** the mapped `ScheduledTaskDto` has `nextRunTime`/`createdAt` as `undefined`, and mapping does not throw

### Requirement: Scheduled task ownership and trigger-kind metadata

`ScheduledTaskDto` SHALL include optional `serviceId` (upstream `service_id`), `triggerType` (one of `cron`/`date`), `updatedAt` (upstream `updated_at`, ISO-8601), and `createdBy` (upstream `created_by`, the owning user's sub) fields, confirmed present on a live DIAL Scheduler list response. These are additive optional fields; mapping MUST NOT throw when any of them is absent. `triggerType` reflects which trigger variant the schedule uses even when the list endpoint's `trigger` object itself is absent (see the "List scheduled tasks" requirement above). Upstream GET responses (observed live) carry the nested `trigger` object but no `trigger_type` — `fromUpstreamSchedule` SHALL therefore derive `triggerType` from the nested trigger shape (`trigger.cron` present → `cron`, `trigger.date` present → `date`) whenever `trigger_type` is absent, so both response shapes name the trigger kind. The completed-state derivation and the detail page's disabled-switch fallbacks both branch on `triggerType`, so a GET response must not silently lose it.

#### Scenario: Upstream ownership/trigger-kind fields are mapped

- **WHEN** an upstream schedule includes `service_id`, `trigger_type`, `updated_at`, and `created_by`
- **THEN** the mapped `ScheduledTaskDto` includes `serviceId`, `triggerType`, `updatedAt`, and `createdBy` with the same values

#### Scenario: GET response without trigger_type derives the kind from the nested trigger

- **WHEN** an upstream GET response includes `trigger: { date: null, cron: { fields, end_date } }` and no `trigger_type` field
- **THEN** the mapped `ScheduledTaskDto.triggerType` is `cron` (derived from the nested trigger), so downstream completed-state derivation behaves identically to a list response

#### Scenario: Missing ownership/trigger-kind fields does not throw

- **WHEN** an upstream schedule omits `service_id`, `trigger_type`, `updated_at`, and/or `created_by` and its nested `trigger` names no variant
- **THEN** the corresponding `ScheduledTaskDto` fields are `undefined`, and mapping does not throw

### Requirement: List response surfaces upstream pagination metadata

`ListScheduledTasksResponseDto` SHALL include optional `count`, `limit`, `offset`, `next`, and `previous` fields mirroring the upstream paginated envelope (`{ count, limit, offset, results, next, previous }`), so a caller can detect that more schedules exist beyond the current page. The endpoint accepts client-supplied `limit`/`offset`/`search` query parameters (see the "List scheduled tasks" requirement above) and forwards them upstream, so a caller can page through the full result set using these fields — `next != null` indicates more pages remain.

#### Scenario: Pagination fields are surfaced from the upstream envelope

- **WHEN** the upstream response is `{ count: 4, limit: 20, offset: 0, results: [...], next: null, previous: null }`
- **THEN** `listScheduledTasks` returns `{ items: [...], count: 4, limit: 20, offset: 0, next: null, previous: null }`

#### Scenario: Missing pagination envelope leaves fields undefined

- **WHEN** the upstream response is a bare array or an `{ items }` shape without `count`/`limit`/`offset`/`next`/`previous`
- **THEN** `listScheduledTasks` returns those fields as `undefined` rather than throwing or fabricating values

#### Scenario: `next` indicates more pages are available

- **WHEN** the upstream response includes a non-null `next` value
- **THEN** `listScheduledTasks` returns that non-null `next`, signaling to callers that requesting the next `offset` will return additional items

### Requirement: Cron trigger activity window (startDate/endDate)

`ScheduleCronDto` (`apps/chat-api/src/scheduled-tasks/dto/schedule-trigger.dto.ts`) SHALL gain two optional fields, siblings of the existing `fields`:

```json
{
  "trigger": {
    "cron": {
      "fields": { "hour": "9", "minute": "0" },
      "startDate": "2026-08-01T00:00:00.000Z",
      "endDate": "2026-12-31T23:59:59.999Z"
    }
  }
}
```

- `startDate?: string` — `@IsOptional() @IsISO8601()`
- `endDate?: string` — `@IsOptional() @IsISO8601()`

Both fields apply only to a `cron` (recurring) trigger and are optional; when unset, the create/update behavior for `POST /api/v1/scheduled-tasks` and `PUT /api/v1/scheduled-tasks/:scheduleId` is unchanged from today.

`scheduled-tasks.mapper.ts` SHALL enforce, alongside the existing `assertExactlyOneTriggerVariant` check, in `toUpstreamTrigger` (mapper functions — `assertExactlyOneTriggerVariant` plus a sibling `assertValidCronWindow` — not a new class-validator decorator, since these are cross-field checks over optional sibling fields that class-validator's per-property decorators cannot express):

- **Ordering**: when both `startDate` and `endDate` are present and `endDate` is not strictly after `startDate` → `400 Bad Request`.
- **One-shot rejection**: when `startDate` and/or `endDate` is present on a request whose `trigger` is `date` (one-shot) rather than `cron` → `400 Bad Request`. `startDate`/`endDate` only exist on `ScheduleCronDto`, so this case only arises if a caller sends both `trigger.date` and `trigger.cron.startDate`/`endDate` in the same malformed request — and that request is rejected by the existing "exactly one trigger variant" check, which runs first; `assertValidCronWindow` itself only runs for a cron trigger and checks ordering.

`toUpstreamSchedulePayload` SHALL extend the upstream `cron` shape (`UpstreamScheduleTrigger.cron: { fields: Record<string, string>; start_date?: string; end_date?: string }`) and include `start_date`/`end_date` **only when** the corresponding camelCase value is present and non-empty — omitted entirely otherwise, matching the existing `description` omission pattern (`...(body.description ? { description: body.description } : {})`), never sent as `null`. This applies identically to create and update, since `UpdateScheduledTaskBodyDto` reuses the create body shape.

`fromUpstreamSchedule` SHALL map upstream `trigger.cron.start_date` / `trigger.cron.end_date` back to `startDate` / `endDate` on the `cron` object of the response `ScheduleTriggerDto`, defaulting to `undefined` when absent, and MUST NOT throw when the upstream `trigger` object is missing entirely (list items carry only `trigger_type`).

#### Scenario: Recurring create with a bounded window sends both upstream keys

- **WHEN** a create request has `trigger.cron.fields`, `trigger.cron.startDate: "2026-08-01T00:00:00.000Z"`, and `trigger.cron.endDate: "2026-12-31T23:59:59.999Z"`
- **THEN** the upstream request body's `trigger.cron` includes `start_date: "2026-08-01T00:00:00.000Z"` and `end_date: "2026-12-31T23:59:59.999Z"` alongside `fields`

#### Scenario: Recurring create with no window omits both upstream keys

- **WHEN** a create request has `trigger.cron.fields` and no `startDate`/`endDate`
- **THEN** the upstream request body's `trigger.cron` contains only `fields` — no `start_date` or `end_date` key, and neither is sent as `null`

#### Scenario: endDate not after startDate is rejected

- **WHEN** a create or update request has `trigger.cron.startDate` and `trigger.cron.endDate` where `endDate` is equal to or earlier than `startDate`
- **THEN** the response is `400 Bad Request` and DIAL Core is never contacted

#### Scenario: startDate/endDate on a one-shot trigger is rejected

- **WHEN** a create or update request includes `trigger.cron.startDate` and/or `trigger.cron.endDate` together with `trigger.date` set
- **THEN** the response is `400 Bad Request` and DIAL Core is never contacted

#### Scenario: Update accepts the same window fields as create

- **WHEN** an authenticated, feature-enabled user submits a valid update body with `trigger.cron.startDate`/`endDate` for an existing `scheduleId`
- **THEN** the upstream `PUT` request body's `trigger.cron` includes `start_date`/`end_date` under the same omission rule as create, and the response is `200 OK`

#### Scenario: Get response round-trips the activity window

- **WHEN** `GET /api/v1/scheduled-tasks/:scheduleId` is called for a schedule whose upstream `trigger.cron` includes `start_date`/`end_date`
- **THEN** the response `ScheduledTaskDto.trigger.cron` includes `startDate`/`endDate` mapped from those upstream values

#### Scenario: List response mapping does not throw when trigger is absent

- **WHEN** `fromUpstreamSchedule` is called with an upstream object that has no `trigger` field (as returned by the list endpoint for individual items)
- **THEN** it returns a `ScheduledTaskDto` with `trigger.cron` `undefined`, without throwing

### Requirement: Scheduled task completed-state field

`ScheduledTaskDto` SHALL include an optional `isCompleted: boolean` field, computed by `ScheduledTaskCompletionService` and returned by `ScheduledTasksService` (not by `fromUpstreamSchedule`, which cannot see run history) on both the list and get paths. `isCompleted: true` means the schedule can no longer produce a future automatic run from its trigger, via exactly two terminal shapes:

- **Expired recurring schedule:** `triggerType === 'cron'` AND `nextRunTime` is null AND `trigger.cron.endDate` is in the past. Unambiguous from the schedule fields alone — no runs call is issued. A cron schedule with no `endDate`, or with one still in the future, is merely paused, not terminal. When the response carries no `trigger.cron.endDate` (a list shape without the nested trigger), this shape is not detected and the task keeps today's Paused display.
- **Finished one-time schedule:** `triggerType === 'date'` AND (`nextRunTime` is null OR `trigger.date` is in the past) — the candidate gate, an OR so it is path-independent — AND the newest run (fetched via `GET schedules/{scheduleId}/runs?limit=1`, newest first per the endpoint's documented ordering) exists with status `Success` or `Error`. `InProgress`, `Missed`, and an empty run list all yield `isCompleted: false` for candidates.

Non-terminal schedules yield `isCompleted: false` with no runs call. Derivation SHALL use the BFF's server clock for the date comparisons. A failed runs call MUST NOT fail the parent list/get response: the affected item SHALL carry `isCompleted: undefined` (mapped by the frontend identically to `false`) and the failure SHALL be logged at warn. The field is a documented assumption alongside `isActive` (no authoritative upstream state field is confirmed); when one is confirmed, both derivations MUST be replaced where they live today — `isCompleted` in `ScheduledTaskCompletionService`, `isActive` in `scheduled-tasks.mapper.ts` — not duplicated elsewhere.

#### Scenario: One-time task whose run finished maps to isCompleted true

- **WHEN** the upstream schedule has `trigger_type: "date"`, `next_run_time: null`, and its newest run has status `success` (or `error`)
- **THEN** the mapped `ScheduledTaskDto.isCompleted` is `true`

#### Scenario: One-time task currently running maps to isCompleted false

- **WHEN** the upstream schedule has `trigger_type: "date"`, `next_run_time: null`, and its newest run has status `in_progress`
- **THEN** the mapped `ScheduledTaskDto.isCompleted` is `false`

#### Scenario: Paused one-time task that never ran maps to isCompleted false

- **WHEN** the upstream schedule has `trigger_type: "date"`, `next_run_time: null` (paused before its date arrived, or the date passed while paused), and the runs list is empty (or the newest run has status `missed`)
- **THEN** the mapped `ScheduledTaskDto.isCompleted` is `false`, and no run-record-based completion is claimed

#### Scenario: Recurring schedule whose activity window has closed maps to isCompleted true without a runs call

- **WHEN** the upstream schedule has `trigger_type: "cron"`, `next_run_time: null`, and a `trigger.cron.end_date` in the past
- **THEN** the mapped `ScheduledTaskDto.isCompleted` is `true` and no runs check is issued for it

#### Scenario: Recurring schedule with an open or unbounded window never reports completed

- **WHEN** the upstream schedule has `trigger_type: "cron"` and either no `trigger.cron.end_date`, an `end_date` in the future, or a non-null `next_run_time`
- **THEN** the mapped `ScheduledTaskDto.isCompleted` is `false` and no runs check is issued for it

#### Scenario: Future one-time task is not a candidate

- **WHEN** the upstream schedule has `trigger_type: "date"` and a non-null `next_run_time` (or, on the get path, a `trigger.date` in the future)
- **THEN** the mapped `ScheduledTaskDto.isCompleted` is `false` and no runs check is issued for it

#### Scenario: Failed runs check degrades the list item, not the list

- **WHEN** the runs check for a candidate item fails upstream during a list request
- **THEN** the list response still succeeds, that item's `isCompleted` is `undefined`, and the failure is logged at warn

#### Scenario: Get path computes the same field

- **WHEN** `GET /api/v1/scheduled-tasks/{scheduleId}` is called for a one-time schedule whose date is past and whose newest run is terminal
- **THEN** the returned `ScheduledTaskDto.isCompleted` is `true`, computed with the same rule as the list path

The completed-state enrichment SHALL NOT be used to reject manual execution. Starting a manual run SHALL NOT mutate the schedule or invalidate the list cache; later ordinary list/get requests retain the established enrichment rules.

#### Scenario: Completion does not prohibit manual execution

- **WHEN** an owned non-deleted schedule has isCompleted true and the user requests a manual run
- **THEN** the start endpoint delegates to Scheduler without rejecting on completed-state grounds or resuming the trigger

### Requirement: Completed-state list enrichment is cached and bounded

The runs checks in `listScheduledTasks` SHALL execute inside the existing `withCachedDialRequest` wrapper (30s TTL, the existing `{limit, offset, search, sort}` cache-key family, existing invalidation on create/update/pause/resume/delete), issued in parallel only for the page's candidate items — at most one `runs?limit=1` call per candidate item, so a cache miss costs no more concurrent upstream calls than the page's `limit` (hard cap 100). No separate cache SHALL be introduced for the enrichment. No concurrency limiter is required while the burst is page-bounded; when DIAL Scheduler gains an authoritative state field or a batch runs endpoint, the fan-out SHALL be replaced in this one location.

#### Scenario: Cache hit skips the runs checks

- **WHEN** `listScheduledTasks` is served from the 30s list cache
- **THEN** no upstream runs calls are issued and `isCompleted` values come from the cached response

#### Scenario: Candidate checks are parallel and limited to candidates

- **WHEN** a cache-missed list page contains 20 cron schedules and 2 date-trigger schedules with null `next_run_time`
- **THEN** exactly 2 upstream `runs?limit=1` calls are issued, in parallel, before the response is returned

### Requirement: Scheduled execution uses the ordinary completion skill contract

The scheduled completion SHALL carry one selected skill in `properties.payload.messages[0].custom_content.skills`. Scheduler SHALL preserve this message-level extension in storage and detail responses and forward it to DIAL Core during execution. A skill-only task SHALL use empty-string message content. Execution SHALL use the existing offline-credentials identity to access the skill resource, without a separate skill execution API or local worker.

#### Scenario: Execute a skill-only task

- **WHEN** a scheduled task with a skill and empty instructions runs
- **THEN** the ordinary completion includes the saved user-message skill reference and empty-string content
- **AND** the worker uses the existing offline-credentials identity to access the skill resource

### Requirement: Skill reference round-trips through existing scheduled task operations

`CreateScheduledTaskBodyDto` and `UpdateScheduledTaskBodyDto` SHALL add optional array `skillUrls?: string[]`; `ScheduledTaskDto`, `CreatedScheduledTaskDto`, `UpdatedScheduledTaskDto`, and list items SHALL expose optional string-array `skillUrls`. Several skills may be authored in selection order, with identical references deduplicated. POST absent/[] means no skills; null is rejected; PUT absent preserves the authoritative saved skill, while PUT [] explicitly removes all skills. `prompt` SHALL remain a required string and MAY be empty only when an effective skill exists. Whitespace-only instructions without a skill SHALL fail. Resource references SHALL use existing DIAL skill-path validation and reject invalid types, empty values, traversal, controls, and external HTTP URLs while supporting valid Unicode/space/encoded path segments.

The BFF SHALL serialize the effective reference to `properties.payload.messages[0].custom_content.skills: [{ url }]`, with `encodeDialResourcePath` parity to chat, and map it back on reads. It SHALL NOT put skills at completion-root `custom_content`, add hidden prompt text, or send UI metadata. Clearing a skill SHALL remove the extension in the replaced upstream payload. Sparse list summaries SHALL stay sparse; omission SHALL NOT clear a saved detail/draft. Detail/edit SHALL fetch authoritative detail before editing.

Existing operations and normal generated methods SHALL be retained:

| HTTP endpoint | operationId / SDK method | Request DTO | Response DTO |
| --- | --- | --- | --- |
| POST `/api/v1/scheduled-tasks` | `createScheduledTask` | `CreateScheduledTaskBodyDto` | `CreatedScheduledTaskDto`, 201 |
| PUT `/api/v1/scheduled-tasks/{scheduleId}` | `updateScheduledTask` | `UpdateScheduledTaskBodyDto` | `UpdatedScheduledTaskDto`, 200 |
| GET `/api/v1/scheduled-tasks/{scheduleId}` | `getScheduledTask` | `GetScheduledTaskDto` path | `ScheduledTaskDto`, 200 |
| GET `/api/v1/scheduled-tasks` | `listScheduledTasks` | `ListScheduledTasksQueryDto` query | `ListScheduledTasksResponseDto`, 200 |

Concrete POST/PUT request for a skill-only task:

```json
{
  "displayName": "Daily summary",
  "trigger": { "cron": { "fields": { "hour": "9", "minute": "0" } } },
  "model": "skills-capable-model",
  "prompt": "",
  "skillUrls": ["skills/public/daily-summary"]
}
```

Concrete success/detail response (other optional metadata can also be present):

```json
{
  "id": "sched_123",
  "displayName": "Daily summary",
  "trigger": { "cron": { "fields": { "hour": "9", "minute": "0" } } },
  "model": "skills-capable-model",
  "prompt": "",
  "skillUrls": ["skills/public/daily-summary"]
}
```

A populated list response SHALL wrap such records in `{"items":[...],"count":1,"limit":20,"offset":0,"next":null,"previous":null}`; upstream summaries without payload SHALL not invent a `skillUrls`. Removal uses the same full PUT body with nonblank `prompt` and `"skillUrls": []`.

No new endpoint, role, telemetry, or cache SHALL be introduced. Existing session/CSRF and `scheduledTasksEnabled` authorization SHALL apply. The host-only selection flag SHALL not remove saved data. Existing 400/401/403/404/502/503 behavior SHALL remain; successful writes SHALL invalidate the per-user list epoch, rejected writes SHALL not. List cache remains `scheduled-tasks:list:{userSub}:{epoch}:{normalizedQuery}`, 30s TTL; its epoch has 24h TTL, and detail is uncached. Frontend calls SHALL continue through configured `scheduledTasksApi`, `createScheduledTasksApiClient`, and app `server-api` wrappers using normal methods, not `Raw` or direct fetch.

#### Scenario: Full skill lifecycle

- **WHEN** a supported task is created with a skill, reached through the list, read, and edited
- **THEN** create/detail/update return the saved reference, edit hydrates it even with empty prompt, and the scheduler's executed completion includes the same skill extension as chat

#### Scenario: Legacy update preserves and explicit removal clears

- **WHEN** a client omits `skillUrls` on PUT
- **THEN** the BFF merges the saved skill before validation and does not erase it
- **AND WHEN** a subsequent valid PUT sends `skillUrls: []`
- **THEN** the saved extension and subsequent detail skill are absent

#### Scenario: Sparse list cannot erase a skill

- **WHEN** the upstream list omits payload but detail contains a skill
- **THEN** opening detail/edit loads that skill and does not treat the list omission as a removal

#### Scenario: Encoded reference matches chat

- **WHEN** a selected resource has spaces, Unicode, or already-encoded segments
- **THEN** the Scheduler completion reference matches chat's encoding without double encoding and resolves to the same resource after read/edit
- **AND** the 1024-character path limit is measured on the decoded path, so encoding expansion does not prevent later updates

### Requirement: Server validates the effective model and skill before persistence

For each skill-bearing create/update, including a skill preserved by PUT omission, `ScheduledTaskPreconditionsService` SHALL resolve model/agent capability using session-scoped authoritative deployment data and require `features.skillsSupported === true`. A client capability claim or feature-hidden field SHALL NOT bypass validation. A false/missing support flag SHALL raise `BadRequestException` with typed code `scheduledTaskSkillUnsupported` and field `skillUrls`. Empty effective content SHALL use `scheduledTaskInstructionsOrSkillRequired` and field `prompt`. Unknown/inaccessible deployments SHALL retain typed 404/403 semantics, with `scheduledTaskDeploymentUnavailable` distinguishing a deployment from a missing schedule. Lookup upstream failure/timeout SHALL produce 502/503; no writes occur in any failure case.

Concrete unsupported response:

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "code": "scheduledTaskSkillUnsupported",
  "field": "skillUrls",
  "message": "Selected model does not support skills. Remove the skill or select different model to proceed."
}
```

Swagger SHALL describe these typed bodies and status codes; generation via `npm run openapi` / `npm run openapi:check` SHALL update the client without hand edits. Client adapters SHALL translate stable codes rather than compare English message text, preserve draft values, and show model-lookup errors without replacing the edit page with task-not-found content.

#### Scenario: Backend rejects unsupported combinations independently of UI

- **WHEN** create/update directly submits a skill for a model or agent with false/absent support
- **THEN** the endpoint returns typed 400, sends no Scheduler mutation, and does not invalidate the list cache

#### Scenario: Omitted skill still participates in validation

- **WHEN** PUT changes a saved skill-bearing task to an unsupported model while omitting `skillUrls`
- **THEN** the server rejects the effective combination rather than dropping or overlooking the saved skill

#### Scenario: Capability changed after the client loaded

- **WHEN** the form considered the deployment supported but the server now rejects it
- **THEN** create/edit remain open with every draft field preserved and display the shared unsupported message

#### Scenario: Deployment lookup failure does not destroy an edit

- **WHEN** deployment resolution returns 404 or fails with 502/503 during save
- **THEN** no task mutation occurs and the client retains the form, distinguishes deployment-unavailable from task-not-found, and allows retry/correction

### Requirement: Schedule-activating operations check the DIAL_NATIVE scheduler application consent

`createScheduledTask` (`POST /api/v1/scheduled-tasks`, operationId `createScheduledTask`), `updateScheduledTask` (`PUT /api/v1/scheduled-tasks/:scheduleId`, operationId `updateScheduledTask`), `resumeScheduledTask` (`POST /api/v1/scheduled-tasks/:scheduleId/resume`, operationId `resumeScheduledTask`), `startScheduledTask` (`POST /api/v1/scheduled-tasks/:scheduleId/run`, operationId `startScheduledTask`) and `saveScheduledTaskBudgets` (`PUT /api/v1/scheduled-tasks/budgets`, operationId `saveScheduledTaskBudgets`) SHALL, before any request to DIAL Scheduler and before model/skill validation where applicable, read the scheduler's external service `SCHEDULER_SERVICE_ID` of application `SCHEDULER_APP_ID` through `ExternalServicesService.getExternalService` (DIAL Core `GET /v1/applications/{appId}/external-services/{serviceId}`, with the application-resource fallback that method already performs) using the session bearer token. The result SHALL NOT be cached: every call re-reads it, so an administrator's revocation takes effect on the user's next operation.

When the service's `authenticationType` is `DIAL_NATIVE` and its `appLevelAuthStatus` is exactly `SIGNED_OUT`, the endpoint SHALL throw `ForbiddenException` with the typed body below, SHALL NOT contact DIAL Scheduler, and SHALL NOT invalidate the list cache:

```json
{
  "statusCode": 403,
  "error": "Forbidden",
  "code": "scheduledTaskAdminConsentRequired",
  "message": "A DIAL administrator must approve this application's access before you can continue."
}
```

`ScheduledTaskErrorCode` SHALL gain the member `AdminConsentRequired = 'scheduledTaskAdminConsentRequired'`, published through the existing `ScheduledTaskValidationErrorDto.code` OpenAPI enum (`enumName: 'ScheduledTaskErrorCode'`) so the generated client exposes `ScheduledTaskErrorCode.ScheduledTaskAdminConsentRequired`. No new endpoint, request DTO, or response DTO is introduced for the check; frontend callers keep using the normal (non-`Raw`) generated methods. The `403` `@ApiResponse` of create, update, resume, start and save-budgets SHALL document this case with `type: ScheduledTaskValidationErrorDto`.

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

#### Scenario: Revoked consent blocks a per-task budget save

- **GIVEN** the scheduler service consent is `SIGNED_OUT`
- **WHEN** the user calls `PUT /api/v1/scheduled-tasks/budgets` with `{ "tasks": [{ "id": "sched_2", "budget": "ORG/personal" }] }`
- **THEN** the response is `403` with `code: "scheduledTaskAdminConsentRequired"` and no schedule is written

### Requirement: Scheduler error responses carry the upstream reason and code

Every endpoint that proxies DIAL Scheduler (`listScheduledTasks`, `getScheduledTask`, `listScheduledTaskRuns`, `createScheduledTask`, `updateScheduledTask`, `pauseScheduledTask`, `resumeScheduledTask`, `deleteScheduledTask`) SHALL, when DIAL Scheduler answers with a non-2xx status, keep mapping the status through `mapDialHttpStatus` exactly as today (same exception type, same status, same generic `message`, `error` and `statusCode`) and SHALL additionally add two optional string fields to the JSON error body:

- `upstreamMessage` — the reason DIAL Scheduler returned, extracted with `extractDialErrorMessage` (a bare string body, else `error.display_message`, else `error.message`, else top-level `message`), trimmed; omitted when empty; truncated to its first 1000 characters when longer.
- `upstreamCode` — `error.code`, else top-level `code`, of the upstream body when it is a string matching `^[A-Za-z0-9_.:-]{1,128}$`; omitted otherwise.

Both fields SHALL follow the shared exposure rule of `mapDialHttpStatus`: they are added for 400, 405, 409, 412, 413, 422, 429 and any status ≥ 500 (and any other unmapped status), and SHALL NEVER be added for 401, 403 or 404, so auth and resource details stay private. That rule SHALL be defined once in `apps/chat-api/src/common/dial/dial-error.mapper.ts` and reused, not re-listed in the scheduled-tasks domain. The raw upstream body object SHALL still never be forwarded — only these two extracted fields. `message` SHALL keep the BFF's own generic text (for example `DIAL Core returned a server error`), and the BFF's own typed `code` (`ScheduledTaskErrorCode`) SHALL never be taken from or overwritten by the upstream code; errors the BFF raises itself (validation, consent, configuration, timeouts, network failures) carry neither field. The full upstream body continues to be logged server-side by `mapDialHttpStatus`.

`ScheduledTaskValidationErrorDto` SHALL gain `upstreamMessage?: string` and `upstreamCode?: string` (`@ApiPropertyOptional`), and the 400, 409 and 502 `@ApiResponse` entries of the endpoints above SHALL reference `type: ScheduledTaskValidationErrorDto`, so the regenerated `@epam/ai-dial-chat-api-client` describes both fields. No endpoint, operationId, request DTO or success response DTO changes; frontend callers keep the normal (non-`Raw`) generated methods. No cache is introduced; failed mutations still do not invalidate the list cache.

Example — DIAL Scheduler answers create with `500 {"error":{"message":"Application consent revoked","code":"consent_revoked"}}`; the BFF responds:

```json
{
  "statusCode": 502,
  "error": "Bad Gateway",
  "message": "DIAL Core returned a server error",
  "upstreamMessage": "Application consent revoked",
  "upstreamCode": "consent_revoked",
  "traceparent": "00-ea5fa30918c91040b8a0837a22810c17-e2be692f315e8855-01"
}
```

#### Scenario: Scheduler 5xx carries its reason and code

- **WHEN** DIAL Scheduler answers create with `500` and body `{ "error": { "message": "Application consent revoked", "code": "consent_revoked" } }`
- **THEN** the response is `502` with `message: "DIAL Core returned a server error"`, `upstreamMessage: "Application consent revoked"`, and `upstreamCode: "consent_revoked"`

#### Scenario: Bare-string upstream body becomes upstreamMessage

- **WHEN** DIAL Scheduler answers delete with `409` and the JSON string body `"Schedule is already deleted"`
- **THEN** the response is `409 Conflict` with `upstreamMessage: "Schedule is already deleted"` and no `upstreamCode`

#### Scenario: 401, 403 and 404 never carry upstream fields

- **WHEN** DIAL Scheduler answers with `404` (or `401`/`403`) and a body containing text and a code
- **THEN** the mapped response has neither `upstreamMessage` nor `upstreamCode`

#### Scenario: Unsafe or oversized upstream values are sanitized

- **WHEN** the upstream `error.code` contains characters outside `[A-Za-z0-9_.:-]` or exceeds 128 characters, and the upstream message is 5000 characters long
- **THEN** `upstreamCode` is omitted and `upstreamMessage` holds the first 1000 characters

#### Scenario: Upstream code never overrides the BFF's typed code

- **WHEN** the consent pre-check rejects with `code: "scheduledTaskAdminConsentRequired"`
- **THEN** the body has no `upstreamCode`/`upstreamMessage`, and for upstream errors the top-level `code` is never set from the upstream body

#### Scenario: Timeouts and network failures carry no upstream fields

- **WHEN** the Scheduler request times out or DIAL Core is unreachable
- **THEN** the response is `503` with the existing generic message and neither upstream field

### Requirement: Start a saved scheduled task immediately

The BFF SHALL expose `POST /api/v1/scheduled-tasks/:scheduleId/run` with OpenAPI operationId/generated method `startScheduledTask`, `GetScheduledTaskDto` path validation and no request-body DTO. It SHALL send a bodyless POST to `{DIAL_CORE_URL}/v1/deployments/applications/{SCHEDULER_APP_ID}/route/v1/schedules/{scheduleId}/run`, forwarding the session access token, and return HTTP **202** with `ScheduledTaskRunDto`. Any received body SHALL NOT be forwarded or override the stored definition. The operation SHALL perform the application-consent precheck above, but SHALL NOT wait for completion, perform an external-service user-credential sign-in precheck, retry the POST automatically, or mutate/resume the schedule.

Concrete request: `POST /api/v1/scheduled-tasks/sched_123/run`, with the existing session cookie and CSRF header, and no body. Given the upstream response:

```json
{
  "id": "0b7548aa-7751-483f-84ad-a8392e55efbe",
  "status": "in_progress",
  "start_time": "2026-09-30T09:00:00Z",
  "end_time": null,
  "conversation_id": null
}
```

the BFF SHALL return HTTP 202:

```json
{
  "id": "0b7548aa-7751-483f-84ad-a8392e55efbe",
  "status": "InProgress",
  "startTime": "2026-09-30T09:00:00Z",
  "endTime": null
}
```

There SHALL be no fabricated conversation id or duration. Paused or completed schedules SHALL NOT be rejected on the basis of those UI states. Concurrent requests are supported by Scheduler; BFF SHALL NOT add a concurrency lock. `next_run_time`, `updated_at`, trigger and activation remain untouched. The schedules list SHALL NOT be invalidated/refetched by this operation.

Authorization SHALL use the existing SessionGuard, cookie-session CSRF and `FeatureGuard` with `FeatureKey.ScheduledTasksEnabled`; roles SHALL follow `ENABLED_FEATURES` / `ENABLED_FEATURES_ROLES` for `scheduledTasksEnabled`, with no new role. Ownership SHALL be enforced upstream using caller credentials; foreign schedules SHALL return 404. Missing external-service sign-in SHALL NOT be interpreted as an HTTP rejection: acceptance remains 202 and the failure is reported on the run.

Swagger SHALL document 202, 400 (invalid id), 401 (session), 403 (BFF feature/CSRF/access enforcement), 404 (missing/foreign schedule), 409 (soft-deleted schedule), 429 (upstream rate limiting), 502 (upstream failure), and 503 (missing scheduler configuration, timeout/unreachable upstream). Existing structured error handling and trace fields SHALL be retained. A 409 SHALL remain a 409 rather than becoming a generic 502.

New endpoints SHALL use `Cache-Control: private, no-store`; cache TTL SHALL be zero with no cache key or invalidation. Existing HTTP metrics and service error logging SHALL cover the endpoints without logging task payloads, run results or credentials. Frontend wrappers SHALL consume the normal generated methods on the existing configured `scheduledTasksApi` singleton, not raw fetch or `base.ts` business helpers.

#### Scenario: Saved task is accepted immediately

- **WHEN** a valid owned schedule is started and upstream accepts it
- **THEN** BFF sends one bodyless upstream POST and returns the mapped run with HTTP 202 without awaiting execution or invalidating the list cache

#### Scenario: Body cannot override the definition

- **WHEN** a caller includes an override body with the start request
- **THEN** none of that body is forwarded upstream and only the saved definition can execute

#### Scenario: Missing foreign or deleted schedule

- **WHEN** upstream returns 404 for an unknown/foreign schedule or 409 for a soft-deleted schedule
- **THEN** BFF returns the matching status and does not produce an accepted-run response

#### Scenario: Access and identifier validation precede upstream access

- **WHEN** the session/CSRF/feature checks fail or `scheduleId` fails `^[A-Za-z0-9_-]{1,128}$`
- **THEN** the corresponding 401/403/400 response is returned without contacting Scheduler

#### Scenario: Credential absence is reported asynchronously

- **WHEN** the owner has no usable external-service sign-in and Scheduler accepts the run
- **THEN** BFF returns 202 and does not invoke the create/resume credential precheck

#### Scenario: Upstream fails or cannot be reached

- **WHEN** Scheduler rate-limits, returns an upstream failure, or cannot be reached within the configured timeout
- **THEN** BFF returns 429, 502, or 503 as appropriate and does not repeat the POST

### Requirement: Read one scheduled task run and preserve its failure stage

The BFF SHALL expose `GET /api/v1/scheduled-tasks/:scheduleId/runs/:runId` with operationId/generated method `getScheduledTaskRun`, returning HTTP 200 and `ScheduledTaskRunDto`. A new `GetScheduledTaskRunDto` SHALL validate both path ids against `^[A-Za-z0-9_-]{1,128}$`. It SHALL proxy the matching Scheduler GET through the existing routed deployment and caller access token. Session/feature authorization, no-store behavior, error mapping, logging and normal generated-method consumption SHALL match the start operation; Swagger SHALL document 200, 400, 401, 403, 404, 429, 502 and 503. A run SHALL be read only within the given owned schedule; an unknown run or foreign schedule SHALL return 404.

`ScheduledTaskRunDto` SHALL add optional `resultStage?: string`, preserving only the string `result.stage` when supplied. List/start/single-run mapping SHALL use the same `fromUpstreamRun` normalization; arbitrary result objects SHALL NOT be forwarded. Missing/null/non-string stage SHALL omit `resultStage`, preserving compatibility. The DTO SHALL likewise add optional `errorText?: string`, preserving only a non-blank string `result.error_text`, trimmed and capped at 1000 characters; because the Scheduler run list omits `result`, the list operation SHALL re-read Error runs through the single-run route to fill it in. That fan-out SHALL be bounded: a resolved value (including the absence of error text) SHALL be cached per run so repeated list calls do not re-read it, at most 10 uncached runs SHALL be re-read per list call (newest first), and a failed re-read SHALL NOT be cached. Existing enum mapping, time/duration derivation and nullable conversation normalization SHALL remain unchanged.

For a rate-limited manual start or single-run read, BFF SHALL preserve a valid Scheduler `Retry-After` response header (delay seconds or an HTTP date), without changing the existing mapped error body or trace handling. Invalid header values SHALL be omitted.

Concrete request: `GET /api/v1/scheduled-tasks/sched_123/runs/0b7548aa-7751-483f-84ad-a8392e55efbe`.

Example HTTP 200 response for a credential-stage failure:

```json
{
  "id": "0b7548aa-7751-483f-84ad-a8392e55efbe",
  "status": "Error",
  "startTime": "2026-09-30T09:00:00Z",
  "endTime": "2026-09-30T09:00:01Z",
  "durationSeconds": 1,
  "resultStage": "credentials"
}
```

#### Scenario: A completed run has a conversation

- **WHEN** Scheduler returns a successful run with a conversation id and end time
- **THEN** the endpoint returns Success, camelCase timestamps, derived duration and the real conversation id

#### Scenario: Credential failure exposes only its stage

- **WHEN** Scheduler returns an error with `result.stage` equal to `credentials` and additional result data
- **THEN** the DTO includes `resultStage: "credentials"` and excludes the additional result data

#### Scenario: Older runs have no result stage

- **WHEN** a listed or individually retrieved run omits result or has a null/non-string stage
- **THEN** mapping succeeds without `resultStage` and all established run fields remain available

#### Scenario: A failed run exposes its error text

- **WHEN** Scheduler returns an error run whose `result.error_text` is a non-blank string
- **THEN** the DTO includes it as `errorText` and still excludes the rest of the result (e.g. `credentials_response`)

#### Scenario: Run history fills in error text for failed runs

- **WHEN** the Scheduler run list (which omits `result`) contains Error runs
- **THEN** the BFF re-reads up to 10 uncached ones through the single-run route and returns their `errorText` in the list items, and a failed re-read leaves that item without `errorText` instead of failing the list

#### Scenario: Background refreshes do not repeat error-detail reads

- **WHEN** the same History page is listed again after its failed runs were resolved
- **THEN** their `errorText` (or its absence) is served from cache without another single-run read

#### Scenario: Invalid or inaccessible run cannot be read

- **WHEN** either path id is malformed, or the valid run does not belong to the requested owned schedule
- **THEN** BFF returns 400 before upstream access for malformed ids, or the upstream 404 for inaccessible runs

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

### Requirement: Scheduled task carries an IANA time zone

`POST /api/v1/scheduled-tasks` and `PUT /api/v1/scheduled-tasks/:scheduleId` SHALL accept an optional top-level `timezone` beside `trigger` and forward it upstream. Responses SHALL return it as stored, or `UTC` when absent. The response schema marks it optional so existing clients stay valid; the server always fills it.

```json
{
  "displayName": "Morning briefing",
  "timezone": "Europe/Berlin",
  "trigger": { "cron": { "fields": { "hour": "9", "minute": "0" } } },
  "model": "gpt-4.1-mini-2025-04-14",
  "prompt": "Summarize my calendar"
}
```

Generated SDK method names do not change; the field is additive on the existing operations (`CreateScheduledTaskBodyDto`, `UpdateScheduledTaskBodyDto`, `ScheduledTaskDto`).

#### Scenario: Zone is forwarded and returned

- **WHEN** a client creates a task with `timezone: "Europe/Berlin"`
- **THEN** the upstream request carries `timezone: "Europe/Berlin"` and the `201` response contains `timezone: "Europe/Berlin"`

#### Scenario: Upstream response without a zone

- **WHEN** DIAL Scheduler returns a schedule with no `timezone`
- **THEN** the BFF response contains `timezone: "UTC"`

### Requirement: Omitted time zone is forwarded as UTC

An omitted `timezone` SHALL be forwarded upstream as `UTC` on create and on update, because DIAL Scheduler resets an omitted zone on update. Callers that want to keep a zone MUST resend it.

#### Scenario: Omitted zone on create means UTC

- **WHEN** a client creates a task without `timezone`
- **THEN** the upstream request carries `timezone: "UTC"` and the response contains `timezone: "UTC"`

#### Scenario: Update without a zone resets to UTC

- **WHEN** a client updates a task without `timezone`
- **THEN** the upstream request carries `timezone: "UTC"`

### Requirement: Unknown time zones are rejected before reaching the scheduler

The BFF SHALL validate `timezone` as a string of 1 to 64 characters matching an allowlist of IANA identifier characters (letters, digits, `/`, `_`, `+`, `-`), accepted only if `Intl.DateTimeFormat` constructs with it. An invalid value SHALL return `400 Bad Request` with the standard validation error body and no upstream call. The value SHALL be forwarded with its case unchanged.

#### Scenario: Unknown identifier

- **WHEN** a client sends `timezone: "Mars/Olympus"`
- **THEN** the response is `400` and the scheduler is not called

#### Scenario: Offset instead of identifier

- **WHEN** a client sends `timezone: "+02:00"`
- **THEN** the response is `400`

#### Scenario: Path-like input

- **WHEN** a client sends `timezone: "../../etc/passwd"`
- **THEN** the response is `400`

#### Scenario: Legacy identifier is accepted

- **WHEN** a client sends `timezone: "Asia/Calcutta"`
- **THEN** the request is accepted and forwarded unchanged

### Requirement: Wrongly cased time zones surface the scheduler's rejection

`Intl` ignores case while DIAL Scheduler is case-sensitive, so a wrongly cased identifier that passes the BFF check is rejected upstream with `422` at `body.timezone`. The BFF SHALL surface that through the existing scheduler-error mapping with the upstream reason, not as a generic `502`.

#### Scenario: Wrong case is rejected by the scheduler

- **WHEN** a client sends `timezone: "europe/berlin"` and the scheduler answers `422` at `body.timezone`
- **THEN** the BFF response carries the upstream reason and code

### Requirement: Offset-less trigger datetimes are zone-local

`trigger.date`, `trigger.cron.startDate` and `trigger.cron.endDate` SHALL accept a datetime with an offset or `Z` (an absolute instant, as today) or without one (`YYYY-MM-DDTHH:mm:ss[.SSS]`), which DIAL Scheduler reads as wall time in the task's `timezone`. Values SHALL be forwarded unchanged and cron `fields` SHALL NOT be shifted by the BFF.

#### Scenario: Local one-time date

- **WHEN** a task is created with `timezone: "Europe/Berlin"` and `trigger.date: "2027-01-01T09:00:00"`
- **THEN** the upstream request carries both values unchanged

#### Scenario: Mixed window boundaries are rejected

- **WHEN** a client sends a `startDate` without an offset and an `endDate` with one (or the reverse)
- **THEN** the BFF answers `400` and nothing is forwarded

#### Scenario: Instant values still work

- **WHEN** a client sends `startDate: "2026-07-31T22:00:00.000Z"`
- **THEN** the request is accepted exactly as before this change

### Requirement: Activity-window ordering ignores the server time zone

The BFF SHALL compare two offset-less window boundaries by wall-clock order, independent of the server's own zone, and SHALL compare a mix of offset-less and offset values as instants using the task's zone. An end that is not strictly after the start SHALL return `400`.

#### Scenario: Window order across offset-less values

- **WHEN** `startDate` is `2026-08-01T00:00:00.000` and `endDate` is `2026-07-31T23:59:59.999`
- **THEN** the response is `400` because the end is not after the start

#### Scenario: Server zone has no effect

- **WHEN** the same offset-less window is validated with the process zone set to `UTC` and to `America/Sao_Paulo`
- **THEN** both results are identical

### Requirement: Scheduled task budget is a body field written to properties.dial

This requirement applies while `features.scheduledTaskBudgetsEnabled` is on (see "Scheduled-task budgets are behind a feature flag"). The create and update bodies (`CreateScheduledTaskBodyDto`, `UpdateScheduledTaskBodyDto`) SHALL accept an optional `properties` object (`ScheduledTaskPropertiesBodyDto`, the same path as the schedule's `properties.dial` it is written to) with an optional `dial` (`ScheduledTaskDialDto`) with a `budget` field, required whenever `dial` is present: `null` means the task follows **Default** (the Scheduled tasks default, `scheduler.budget` of capability `user-config-api`, which DIAL Scheduler resolves at run time), a string names an explicit budget. A string SHALL match the `X-DIAL-BUDGET` value rule of capability `user-budget-header-forwarding` (one string of at most 256 characters, two path elements, no `%`), else the request is refused with `400` before any upstream call. A non-object `properties`, `properties: { dial: null }`, a `dial` without `budget` (`properties: { dial: {} }`) and a top-level `budget` or `dial` field SHALL be refused with `400` the same way, so the presence of `properties.dial` alone says whether a body sets the budget. A body without `properties.dial` (no `properties`, or `properties: {}`) SHALL NOT set the budget: on create it SHALL mean `null`, on update the task keeps its budget. A field added to `properties` later is keyed on its own presence, so sending it does not require resending the budget.

Only when the body names an explicit budget SHALL the BFF check it with `UserBudgetsService.assertBudgetsHeld` (exported by `UserBudgetsModule`; it reads the caller's budgets from DIAL Core with the session token, and is shared with the per-task save and `PATCH /api/v1/user-config/budgets` of capability `user-config-api`) before writing the schedule. When the budget is not in the caller's `budgets` it SHALL refuse with `400` and `code: "budgetNotHeld"` (member of `ScheduledTaskErrorCode`, field `properties.dial.budget`) without calling DIAL Scheduler. When that DIAL Core read fails, the BFF SHALL map the error as the `user` routes do and SHALL NOT write the schedule. A body with `properties.dial.budget: null` or without `properties.dial` SHALL NOT read DIAL Core budgets, so a DIAL Core outage does not block an ordinary create or edit.

Every schedule the BFF writes (create, update, per-task save) SHALL carry:

- `properties.dial`: `{ "budget": "<id>" }` for an explicit budget, `{ "budget": null }` for Default;
- `properties.create_conversation: true` (a top-level field of `properties`, never part of `dial`, which accepts only `budget`);
- for an explicit budget, `properties.extra_headers["X-DIAL-BUDGET"]` with the same id, so the current DIAL Scheduler, which ignores `properties.dial`, still charges the run to it;
- for Default, no `X-DIAL-BUDGET` entry in `properties.extra_headers`; an entry already stored under any letter case is removed.

The BFF SHALL NOT resolve the Scheduled tasks default itself, SHALL NOT write a budget mark into `metadata`, and SHALL NOT rewrite a schedule when a default changes. On a DIAL Scheduler that does not support `properties.dial` a Default task runs without a budget header, so DIAL Core charges its own default or refuses the run under `budgetMandatory`; this is a release dependency of the change, not BFF behaviour.

#### Scenario: Explicit budget written twice

- **WHEN** a create body has `"properties": { "dial": { "budget": "PRJ/team-a" } }` and the caller holds `PRJ/team-a`
- **THEN** the schedule is written with `properties.dial.budget: "PRJ/team-a"` and `properties.extra_headers` `{ "X-DIAL-BUDGET": "PRJ/team-a" }`

#### Scenario: Default written as null without a header

- **WHEN** a create body has `"properties": { "dial": { "budget": null } }`
- **THEN** the schedule is written with `properties.dial` `{ "budget": null }`, `properties.create_conversation: true` and `properties.extra_headers: {}`, and DIAL Core budgets are not read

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
- **THEN** the upstream body's `properties.dial` is `{ "budget": null }` and `properties.extra_headers` is `{}`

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

- **WHEN** the upstream GET response has `properties.dial` `{ "budget": "PRJ/team-a" }` and `properties.extra_headers` `{ "X-DIAL-BUDGET": "PRJ/team-a" }`
- **THEN** the DTO has `properties: { "dial": { "budget": "PRJ/team-a" } }`

#### Scenario: Default task on GET

- **WHEN** the upstream GET response has `properties.dial` `{ "budget": null }`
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

### Requirement: Updates keep a paused task paused

DIAL Scheduler re-registers a schedule's job on every `PUT`, which drops a pause. Before any `PUT` it sends, the BFF SHALL decide from the schedule it loaded whether the task is **paused**:

- a `cron` schedule with no `next_run_time` whose activity-window `endDate` has not passed; or
- a `date` schedule with no `next_run_time` that `ScheduledTaskCompletionService` does not report as completed (no run yet: the user paused it before it fired).

A task is **finished** when it is not deleted and either `ScheduledTaskCompletionService` reports it completed (a fired one-time task) or it is a `cron` schedule whose `endDate` has passed (`isExpiredRecurring`). The BFF SHALL reuse `isCompletionCandidate`, `isExpiredRecurring` and `ScheduledTaskCompletionService.resolveIsCompleted` from `apps/chat-api/src/scheduled-tasks/scheduled-task-completion.service.ts` for both decisions rather than a second copy.

After a successful `PUT` of a paused task the BFF SHALL call `POST .../schedules/{scheduleId}/pause` through the same upstream client call the pause route uses. This applies to `PUT /api/v1/scheduled-tasks/:scheduleId` and to every schedule rewritten by "Save scheduled task budget assignments". When the re-pause fails after a successful `PUT`, the update is applied and the task is active: the update route SHALL answer `200` with the updated `ScheduledTaskDto` (`isActive: true`) and `repauseFailed: true` (a new optional boolean on `ScheduledTaskDto`, absent otherwise), log a warning, and still invalidate the list cache; the save route reports the task in both `updated` and `repauseFailed`, not in `failed` (see "Save scheduled task budget assignments").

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

### Requirement: List scheduled task budgets

The BFF SHALL expose `GET /api/v1/scheduled-tasks/budgets/tasks` (operationId `listScheduledTaskBudgets`, normal generated method, response `ScheduledTaskBudgetListDto`), authenticated and gated as above. It SHALL read the list pages of the caller's schedules with `limit=100` and increasing `offset` (the upstream `next` link is built from the Scheduler's own base path and is not followed) and stop at the first of: a bare-array response (no paging, taken once), a response whose `next` is `null`, a response with `count` where `offset + items >= count`, a short page, or 50 pages (`MAX_LIST_PAGES`), the last logged as a warning. A schedule listed on more than one page counts once, the first entry winning. It SHALL then drop deleted and finished schedules (per "Updates keep a paused task paused"), read each remaining schedule with the Scheduler GET at most 4 at a time (through `mapWithConcurrency` in `apps/chat-api/src/common/utils/map-with-concurrency.ts`), and answer one entry per schedule in the list order:

```json
{
  "tasks": [
    { "id": "sched_1", "displayName": "Urgent Issues Summary", "budget": null },
    { "id": "sched_2", "displayName": "Customer Feedback Summary", "budget": "ORG/personal" }
  ]
}
```

`budget` follows the read rule of "Scheduled task carries its budget". A schedule whose GET answers `404` while the list is read was deleted meanwhile; it is not live and SHALL be dropped from `tasks`. A schedule whose GET fails with any other error SHALL make the whole request fail with the mapped status; the route SHALL NOT answer a partial list. Not cached; `Cache-Control: private, no-store`.

#### Scenario: Tasks listed with their budgets

- **WHEN** the caller has three live tasks: one with `properties.dial.budget: null`, one with `properties.dial.budget: "PRJ/team-a"`, and a legacy one with only `{ "X-DIAL-BUDGET": "ORG/personal" }`
- **THEN** the response lists the three in list order with `budget` `null`, `"PRJ/team-a"` and `"ORG/personal"`

#### Scenario: Finished tasks are dropped

- **WHEN** a one-time task has already fired (`next_run_time` null and a finished newest run)
- **THEN** it is not in `tasks`, and the BFF sends no schedule GET for it

#### Scenario: Paused pending one-time task is listed

- **WHEN** a one-time task was paused before it fired (no runs)
- **THEN** it is in `tasks`

#### Scenario: Paused recurring tasks are listed

- **WHEN** a `cron` task is paused and its window has not ended
- **THEN** it is in `tasks`

#### Scenario: Task deleted while the list is read

- **WHEN** the list names three schedules and the Scheduler GET of one answers `404`
- **THEN** `tasks` holds the other two, in list order, and the response is `200`

#### Scenario: Another read error still fails the request

- **WHEN** the Scheduler GET of one listed schedule answers `500`
- **THEN** the response carries the mapped error status and no partial list

#### Scenario: A bare-array list is read once

- **WHEN** the Scheduler answers the list with a bare array of 100 schedules
- **THEN** the BFF sends one list request and answers with those schedules

#### Scenario: Paging ends by count or next

- **WHEN** the list response carries `count: 200` and the second page ends at offset 100 plus 100 items, or carries `next: null`
- **THEN** no further page is requested

#### Scenario: Pages that never end are capped

- **WHEN** every page the Scheduler answers is full and none carries `count` or `next: null`
- **THEN** the BFF reads 50 pages, logs a warning and answers with what it read

#### Scenario: A schedule listed twice counts once

- **WHEN** the same schedule id appears on two pages
- **THEN** it is in `tasks` once, in the position of its first appearance

### Requirement: Save scheduled task budget assignments

The BFF SHALL expose `PUT /api/v1/scheduled-tasks/budgets` (operationId `saveScheduledTaskBudgets`, normal generated method, request `SaveScheduledTaskBudgetsRequestDto`, response `SaveScheduledTaskBudgetsResponseDto`), authenticated, gated as above and CSRF-protected like every state-changing route. Body:

```json
{
  "tasks": [{ "id": "sched_2", "budget": "ORG/personal" }, { "id": "sched_5", "budget": null }]
}
```

`tasks` is required and holds 1 to 500 entries, each task `id` at most once (a repeated `id` is `400`); each `id` matches `^[A-Za-z0-9_-]{1,128}$`; each `budget` is `null` (follow Default) or a budget id matching the `X-DIAL-BUDGET` value rule. Unknown properties (including the former `defaultBudget`) are rejected with `400`. The client sends one request with only the changed tasks; it does not split a save into several requests.

The BFF SHALL:

1. check Scheduler consent as the other schedule-writing routes do; when consent is missing, answer `403` with `code: "scheduledTaskAdminConsentRequired"` before any write;
2. check every explicit budget of the body with one `UserBudgetsService.assertBudgetsHeld` call and refuse the whole request with `400` and `code: "budgetNotHeld"` when one is not held; a body with only `null` budgets reads no DIAL Core budgets; nothing is written on refusal;
3. for each entry, at most 4 at a time, load the schedule with the Scheduler GET and, when it is live, send the Scheduler `PUT` rebuilt from the stored schedule field by field: `properties.dial`, `properties.create_conversation` and the `X-DIAL-BUDGET` entry of `properties.extra_headers` set per "Scheduled task budget is a body field written to properties.dial", `properties.url` removed (as the update route does), and every other stored field — other `extra_headers` entries, `metadata`, fields the chat does not model — unchanged; then re-pause it per "Updates keep a paused task paused". A finished schedule is not written;
4. invalidate the caller's list cache when any schedule was written;
5. answer `200` with the per-task result:

```json
{
  "updated": ["sched_2", "sched_7"],
  "repauseFailed": ["sched_7"],
  "failed": [{ "id": "sched_5", "code": "signInRequired" }]
}
```

- `updated`: every task whose budget was written, including one whose re-pause then failed;
- `repauseFailed`: the subset of `updated` that was paused before and is active now because the re-pause failed; the budget is saved, so it is not a failure;
- `failed[].code`: `signInRequired` (Scheduler `403`) or `upstreamError` (anything else, including a schedule that is missing, was deleted meanwhile, or is finished).

Only the named tasks are written: a change of the Chats or Scheduled tasks default never needs this route. Every write sets an absolute value, so repeating a request is safe.

#### Scenario: Explicit change of one task

- **WHEN** the body is `{ "tasks": [{ "id": "sched_2", "budget": "PRJ/team-a" }] }` and the caller holds `PRJ/team-a`
- **THEN** `sched_2` is written with `properties.dial.budget: "PRJ/team-a"` and `X-DIAL-BUDGET: PRJ/team-a`, and the response is `{ "updated": ["sched_2"], "repauseFailed": [], "failed": [] }`

#### Scenario: Reset a task to Default

- **WHEN** the body is `{ "tasks": [{ "id": "sched_2", "budget": null }] }` and `sched_2` stores `{ "X-DIAL-BUDGET": "ORG/personal", "X-Trace": "1" }`
- **THEN** `sched_2` is written with `properties.dial.budget: null` and `properties.extra_headers` `{ "X-Trace": "1" }`, and DIAL Core budgets are not read

#### Scenario: Only named tasks are written

- **WHEN** the caller has tasks `sched_1`, `sched_2` and `sched_3` and the body names only `sched_2`
- **THEN** the Scheduler receives a `PUT` for `sched_2` only

#### Scenario: Stored fields survive the rewrite

- **WHEN** a rewritten schedule stores `metadata` `{ "other": "x" }` and a field the chat does not model
- **THEN** the Scheduler `PUT` body carries the same `metadata` and that field unchanged

#### Scenario: Partial failure

- **WHEN** two schedules are named and the Scheduler `PUT` of one answers `403` because the user is not signed in
- **THEN** the response is `200` with the other in `updated` and the first in `failed` with `code: "signInRequired"`

#### Scenario: Paused task stays paused

- **WHEN** a named task is a paused `cron` task
- **THEN** it is rewritten and then paused again, and it is in `updated` only

#### Scenario: Re-pause failure is reported apart from failures

- **WHEN** a named task is a paused `cron` task, its Scheduler `PUT` succeeds and the following `pause` call answers `502`
- **THEN** the task is in `updated` and in `repauseFailed`, and not in `failed`

#### Scenario: Deleted or finished task

- **WHEN** a named task was deleted meanwhile (Scheduler `404` or `409`) or is a fired one-time task
- **THEN** no Scheduler `PUT` is sent for it and it is in `failed` with `code: "upstreamError"`

#### Scenario: Budget not held

- **WHEN** the body names `"budget": "PRJ/other"` for one entry, which the caller does not hold
- **THEN** the response is `400` with `code: "budgetNotHeld"` and no schedule is written

#### Scenario: Duplicate task ids are rejected

- **WHEN** the body names `sched_2` twice, with the same or with different budgets
- **THEN** the response is `400` and no schedule is written

#### Scenario: Former default field is rejected

- **WHEN** the body is `{ "defaultBudget": "ORG/personal", "tasks": [{ "id": "sched_2", "budget": null }] }`, or `tasks` is empty or has 501 entries
- **THEN** the response is `400` and no schedule is written

#### Scenario: No admin consent

- **WHEN** the Scheduler service has no application consent
- **THEN** the response is `403` with `code: "scheduledTaskAdminConsentRequired"` and nothing is written

#### Scenario: Legacy url is stripped on rewrite

- **WHEN** a rewritten schedule still stores `properties.url`
- **THEN** the Scheduler `PUT` body has no `properties.url`

### Requirement: Budget endpoints contract artifacts

The two budget routes SHALL be declared before the `:scheduleId` routes so `budgets` is never read as a schedule id, carry `@ApiOperation` and an `@ApiResponse` for every status they return, and use response DTO classes with `@ApiProperty` on every field. `npm run openapi` and `npm run openapi:check` run in the same change, and the app calls them through wrappers in `apps/chat/src/server-api/scheduled-tasks.api.ts` with the normal generated methods. The routes add no cache, no metric and no telemetry beyond the global request metrics; the budget values are not logged beyond the existing request logging.

#### Scenario: Generated client exposes the operations

- **WHEN** `npm run openapi` has run
- **THEN** the generated `ScheduledTasksApi` has `listScheduledTaskBudgets()` returning `{ tasks }` and `saveScheduledTaskBudgets(...)` taking `{ tasks }` and returning `{ updated, repauseFailed, failed }`, has no `getScheduledTaskBudgetSummary`, and `npm run openapi:check` reports no drift
