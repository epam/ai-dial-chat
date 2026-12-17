# conversations-api Specification

## Purpose

Define the versioned conversation REST API, DIAL Core persistence contract, path handling, generated-client integration, and conversation lifecycle behavior used by the chat frontend.
## Requirements
### Requirement: POST /api/v1/conversations creates and persists a new conversation

The backend SHALL expose `POST /api/v1/conversations` in `apps/chat-api/src/conversations/conversation.controller.ts`. The controller MUST be versioned (`version: '1'`), annotated with `@ApiTags('conversations')`, and delegate all logic to `ConversationService`. The endpoint accepts a JSON body validated by `CreateConversationDto`. On success it returns HTTP 201 with the created `Conversation`. The service generates a UUID via `generateUUID()`, constructs a `Conversation` object using the provided `deploymentId` for `model.id` and `assistantModelId`, and persists it to DIAL Core via the SDK client.

Request body (`CreateConversationDto`):

```
{
  "firstMessage": "<string, @IsString, @MaxLength(50000)>",
  "deploymentId": "<string, @IsString, @MinLength(1), @MaxLength(256), @IsDialResourceId>",
  "custom_content"?: "<MessageCustomContentDto, optional>"
}
```

`IsDialResourceId` (`apps/chat-api/src/common/validators/dial-resource-id.validator.ts`) accepts a DIAL Core resource id in URL form: any character Core accepts in a name (`& : ; , =`, spaces, Unicode), valid `%XX` bytes, and no empty, `.` or `..` segment, `\`, `{`, `}`, `"`, `?`, `#`, control character or malformed `%` escape.

`firstMessage` may be an empty string when `custom_content` carries `attachments`, `form_value`, or `configuration_value`; at least one of `firstMessage` (non-empty) or a non-empty `custom_content` field MUST be present (enforced by `@IsMessageOrAttachmentsPresent`).

Response body (201 Created) — shape matches the `Conversation` type from `@epam/ai-dial-chat-shared`:

```
{
  "id": "<folder/path>",
  "model": { "id": "<deploymentId>" },
  "messages": [...],
  "createdAt": "<ISO-8601>"
}
```

Error codes:

- `400 Bad Request` — body fails DTO validation (both `firstMessage` and `custom_content` absent/empty, `firstMessage` exceeds 50000 chars, missing `deploymentId`, empty `deploymentId`, `deploymentId` exceeds 256 chars, `deploymentId` contains disallowed characters)
- `401 Unauthorized` — missing or invalid bearer token
- `500 Internal Server Error` — unexpected server-side failure

#### Scenario: Valid request returns 201 with conversation

- **WHEN** `POST /api/v1/conversations` is called with `{ "firstMessage": "Hello", "deploymentId": "anthropic.claude-v3-sonnet" }`
- **THEN** the response status is 201 and the body contains a `Conversation` with `model.id === "anthropic.claude-v3-sonnet"`, `messages` array with one user message, and an `id` string

#### Scenario: Empty firstMessage without custom_content returns 400

- **WHEN** `POST /api/v1/conversations` is called with `{ "firstMessage": "", "deploymentId": "dep-1" }` and no `custom_content`
- **THEN** the response status is 400 with a validation error message

#### Scenario: Empty firstMessage with attachments returns 201

- **WHEN** `POST /api/v1/conversations` is called with `{ "firstMessage": "", "deploymentId": "dep-1", "custom_content": { "attachments": [...] } }`
- **THEN** the response status is 201 (custom_content with attachments satisfies the validation)

#### Scenario: Missing firstMessage returns 400

- **WHEN** `POST /api/v1/conversations` is called with `{ "deploymentId": "dep-1" }` and no `custom_content`
- **THEN** the response status is 400

#### Scenario: firstMessage exceeding 50000 chars returns 400

- **WHEN** `POST /api/v1/conversations` is called with `firstMessage` of length 50001 and a valid `deploymentId`
- **THEN** the response status is 400

#### Scenario: Missing deploymentId returns 400

- **WHEN** `POST /api/v1/conversations` is called with `{ "firstMessage": "Hello" }` and no `deploymentId`
- **THEN** the response status is 400 with a validation error referencing `deploymentId`

#### Scenario: deploymentId with disallowed characters returns 400

- **WHEN** `POST /api/v1/conversations` is called with `deploymentId` containing characters outside `[\w.\-:@/()]` or invalid percent-encoding (e.g. `"bad id!"`)
- **THEN** the response status is 400 with a validation error referencing `deploymentId`

---

### Requirement: Shared Conversation and Message types live in libs/chat-shared

The `Conversation` and `Message` interfaces SHALL be declared in `libs/chat-shared/src/models/chat.ts` and re-exported from `libs/chat-shared/src/index.ts`. Both `apps/chat` (via `@epam/ai-dial-chat-shared`) and `apps/chat-api` (same import) MUST import these types from the shared lib. No duplicate type definitions are permitted in app-level files.

A message MAY carry an optional `custom_fields` object in the DIAL wire format (`{ annotations?: unknown[]; configuration?: Record<string, unknown> }`). On the backend `ConversationMessageDto` (`apps/chat-api/src/conversations/dto/conversation-message.dto.ts`) SHALL validate it with `@IsObject()` plus `@IsShallowObject({ maxDepth: 10, maxKeys: 500 })` and expose it in OpenAPI as `type: 'object'` with `additionalProperties: true`; `configuration` is the key-value dictionary an assistant message uses to set tools-menu toggle values (see `chat-input-tools-menu`). Message-level `custom_fields` is output-only: it is persisted on assistant messages assembled from streamed chunks and SHALL NOT be replayed into upstream completion requests.

#### Scenario: Shared types are importable in both apps

- **WHEN** `apps/chat` imports `Conversation` from `@epam/ai-dial-chat-shared`
- **THEN** TypeScript resolves the type without error

#### Scenario: Shared types are importable in chat-api

- **WHEN** `apps/chat-api` is type-checked
- **THEN** `Conversation` imported from `@epam/ai-dial-chat-shared` resolves without error

---

### Requirement: ConversationModule is registered in the root AppModule

`ConversationModule` (`apps/chat-api/src/conversations/conversation.module.ts`) SHALL be listed in the `imports` array of `apps/chat-api/src/app/app.module.ts`. It MUST import `UserConfigModule`, `ScheduledTaskUnreadModule`, `AppConfigModule`, and `DeploymentsModule`; declare `ConversationController` and `ConversationPublishController` in its `controllers` array; and provide the `ConversationService` facade plus `ConversationPersistenceService` (also bound to the `CONVERSATION_PERSISTENCE` token), `ConversationListingService`, `ConversationTitleCacheService`, `ConversationTitlesService`, `ConversationLifecycleService`, `ConversationStreamingService`, `ConversationNamingService`, `ConversationGenerationService`, `ConversationPublishService`, `ChatCompletionsAdapter`, `ResponsesAdapter`, `CoreResponsesClient`, and `BackgroundGenerationService`.

#### Scenario: Module is wired into the app

- **WHEN** the NestJS application bootstraps
- **THEN** `POST /api/v1/conversations` is reachable and returns a response (not 404)

---

### Requirement: GET /api/v1/conversations fetches a conversation from the correct DIAL Core bucket

The backend SHALL expose `GET /api/v1/conversations` accepting a `path` query parameter (`@IsString @MinLength(1)`). The `path` encodes both the DIAL Core bucket and the resource name as `{bucket}/{conversationName}`. The service MUST extract the bucket as the first `/`-delimited segment and the resource name as the remainder, for ALL paths — including those that begin with a bucket that is neither the session bucket nor the public bucket.

If `path` contains no `/`, the session bucket is used as a fallback (backward-compatible with legacy callers that strip the bucket before sending). This allows users to open their own conversations, as well as public and shared conversations whose bucket differs from the session bucket.

```
path = "userBucket/gpt-4o__title"   →  getConversation("userBucket", "gpt-4o__title")
path = "public/gpt-4o__title"       →  getConversation("public", "gpt-4o__title")
path = "otherBucket/name"           →  getConversation("otherBucket", "name")
path = "name"                       →  getConversation(sessionBucket, "name")  [legacy]
```

DIAL Core's sharing mechanism grants READ access to the resource at its original path using the requesting user's auth token, so no special headers or bucket substitution are needed for shared or public conversations.

`resolveConversationLocation` in `apps/chat-api/src/conversations/utils/conversation.utils.ts` is the single implementation point for this routing logic, called directly by `ConversationPersistenceService`, `ConversationStreamingService`, and `ShareInvitationService`; `ConversationListingService` reaches it through `ConversationPersistenceService.getStoredConversation`. `ConversationLifecycleService` does not use it (`duplicateConversation` splits the bucket off the source path inline, and create/delete use the session bucket), and `ConversationPublishService` deliberately reads from the session bucket only. It MUST NOT fall back to the session bucket when the first path segment is neither the session bucket nor `public` — it SHALL extract and use that segment as the target bucket.

**Frontend behaviour.** `GET /api/v1/conversations?path=...`'s `path` query param MUST include the bucket — unlike `saveConversation`'s/`streamCompletion`'s `path` body field, which is bucket-stripped and operates on the user's own copy only. Callers MUST apply the normalization matching the target endpoint's contract:

- For `saveConversation`, `streamCompletion`, `stopCompletion`, `deleteConversation`, `watchConversation`, `renameConversation`, `generateConversationTitle`, `duplicateConversation` (every endpoint whose contract is bucket-stripped): `getConversationPath(conversationId)` (`libs/chat-hooks/src/conversation/useConversationStream/conversation-path.ts`) strips the bucket prefix, then decodes the remainder with the shared `safeDecodeURI` (`libs/chat-hooks/src/shared/string-utils.ts` — try/catch, fall back to the original string on failure; `safeDecodeURIComponent` is an alias of it).
- For every `getConversation` call site, decode the **full** id (bucket included, no stripping), since `GET /api/v1/conversations` needs the bucket to resolve the correct DIAL Core bucket per the routing table above:
  - `useConversationStream`'s post-stream/resume refresh calls `safeDecodeURI` on the full id;
  - `useConversationExport` calls a host-supplied `normalizeConversationPath` callback, which `useConversationTransfer` (`apps/chat/src/hooks/conversation-panel/useConversationTransfer.ts`) implements as `safeDecodeURIComponent(normalizeConversationId(id))`;
  - `ConversationsContext`'s `watchForDisplayNameUpdate` and the `Conversation` page's initial load call `toConversationRequestId` (`apps/chat/src/constants/routes.ts`), which strips the `conversations/` prefix and decodes each `/`-delimited segment exactly once. The page reads its id with `getRouteConversationId(pathname)`, still encoded, rather than from the router's wildcard param, because the router's decode would turn a name that literally contains `%2F` into a different path.

**Why the decode step exists at all.** `POST /api/v1/conversations`'s `deploymentId` MUST be percent-encoded by the caller when it contains reserved characters (see `IsDialResourceId` in the `POST /api/v1/conversations` requirement); the response `id` field is built by concatenating that (possibly percent-encoded) `deploymentId` directly with an otherwise-raw message-derived name and uuid, without decoding it first — so `conversation.id` can contain a percent-encoded fragment mixed with raw text. Every caller passes the normalized result into an API client that percent-encodes the whole value exactly once. Without the decode step, an already-encoded fragment gets double-encoded on the wire (e.g. `%20` → `%2520`) and DIAL Core rejects the request with 400. The backend takes the decoded value as a plain path and encodes it exactly once with `toConversationRequestPath` when it reads or persists the conversation; it never decodes it again, so a name that literally contains `%25` survives. Passing the bucket-**stripped** `getConversationPath` result to `getConversation` is an equally invalid variant of this bug: it 400s specifically for Quick App conversations, whose deployment-id segment (`applications/{bucket}/{appName}`) itself contains a slash, so DIAL Core resolves the wrong resource once the leading session-bucket segment is missing.

#### Scenario: getConversationPath decodes an already-percent-encoded deployment-id fragment

- **WHEN** `conversation.id` is `"bucket/applications/catalog/My%20App__0.0.1__Hello there__uuid"` (the deploymentId segment was percent-encoded at create time; the message-derived segment is raw)
- **THEN** `getConversationPath` returns `"applications/catalog/My App__0.0.1__Hello there__uuid"` (fully decoded, bucket stripped), for use with `saveConversation`/`streamCompletion`/etc.

#### Scenario: getConversationPath leaves genuinely raw text with a literal "%" unchanged

- **WHEN** `conversation.id` is `"bucket/gpt-4o__50% off__uuid"` (the `%` is not part of a valid percent-encoding triple)
- **THEN** `decodeURIComponent` throws internally and `getConversationPath` falls back to returning the path unchanged: `"gpt-4o__50% off__uuid"`

#### Scenario: safeDecodeURIComponent decodes the full id for getConversation, keeping the bucket

- **WHEN** `conversation.id` is `"bucket/applications/bucket/My%20App__0.0.1__Hello there__uuid"`
- **THEN** `safeDecodeURIComponent(conversation.id)` returns `"bucket/applications/bucket/My App__0.0.1__Hello there__uuid"` (fully decoded, bucket retained), so `GET /api/v1/conversations?path=...` both resolves the correct bucket and encodes the value exactly once

**Building the `/conversations/:id` browser route.** `apps/chat/src/constants/routes.ts`'s `getConversationRoute(id)` builds the client-side navigable URL from a `conversation.id` that may contain the same mixed-encoding pattern described above. It SHALL decode each `/`-delimited segment with the same safe `decodeURIComponent` before re-encoding it once with `encodeURIComponent`, rather than encoding the raw segment directly — a raw segment can already be percent-encoded (the deployment-id fragment), and encoding it a second time produces a double-encoded URL that the router's single automatic decode-on-navigation cannot undo, so the subsequent `GET /api/v1/conversations?path=...` request 400s.

#### Scenario: getConversationRoute decodes a segment before re-encoding it once

- **WHEN** `getConversationRoute` is called with `"tenant/applications/catalog/Team%2FApp%20One__0.0.1__title"`
- **THEN** it returns `"/conversations/tenant/applications/catalog/Team%2FApp%20One__0.0.1__title"` — the segment is decoded then re-encoded exactly once, not compounded into `Team%252FApp%2520One`

#### Scenario: Own conversation is fetched from the session bucket

- **WHEN** the URL param is `"userBucket/gpt-4o__title__uuid"` and the session bucket equals `"userBucket"`
- **THEN** the service calls `client.getConversation("userBucket", "gpt-4o__title__uuid")` and returns 200

#### Scenario: Public conversation is fetched from the public bucket

- **WHEN** the path is `"public/gpt-4o__title__uuid"`
- **THEN** the service calls `client.getConversation("public", "gpt-4o__title__uuid")` and returns 200

#### Scenario: Shared conversation is fetched from the originating bucket

- **WHEN** the path is `"otherUserBucket/gpt-4o__title__uuid"` and the user has been granted access via the sharing mechanism
- **THEN** the service calls `client.getConversation("otherUserBucket", "gpt-4o__title__uuid")` and returns 200

#### Scenario: Path with no slash falls back to session bucket

- **WHEN** the path is `"some-conversation-name"` with no `/`
- **THEN** the service calls `client.getConversation(sessionBucket, "some-conversation-name")` and returns 200

---

### Requirement: Scheduler-created conversations are detected from their DIAL Core resource path

`apps/chat-api/src/conversations/utils/parse-scheduled-task-conversation-path.ts` SHALL export a pure function `parseScheduledTaskConversationPath(resourceId: string): { scheduleId: string; runId: string } | null` with no dependency injection, logging, or DIAL Core client access.

A conversation resource id matches the scheduler pattern **iff** the `/`-delimited segment immediately following the bucket segment is the literal `.scheduler`, followed by a `scheduleId` segment and, after it, one or more further segments ending in the conversation's own filename segment (`{deploymentId}__{title}__{runId}`). A scheduled run of a custom-application deployment nests the filename under an extra `applications/{applicationId}/...` path (possibly with additional subfolders) between `scheduleId` and the filename; the pattern MUST match regardless of how many such intermediate segments are present, since the filename position is not fixed relative to `scheduleId`.

The function SHALL:
1. Split the id into `/`-delimited segments.
2. Return `null` if the segment after the bucket is not exactly `.scheduler`.
3. Return `null` unless at least two further segments follow `.scheduler`: a candidate `scheduleId` and, at the end of the path, the conversation filename. Any segments between `scheduleId` and the filename (e.g. `applications/{applicationId}/...`) are permitted and are not otherwise validated by this function.
4. Decode the candidate `scheduleId` with the existing `safeDecodeURIComponent` helper (`apps/chat-api` equivalent used elsewhere in this spec for path segments) and validate it against `^[A-Za-z0-9_-]{1,128}$` (the same allowlist used by the scheduled-tasks BFF routes — see the [scheduled-tasks-api spec](../scheduled-tasks-api/spec.md)).
5. Decode the filename segment (the last `/`-delimited segment) and extract `runId` as its trailing UUID suffix (`{deploymentId}__{title}__{runId}`), using the same UUID-suffix detection as `getConversationTitleFromName`. The segments between `scheduleId` and the filename are joined back into a folder path and passed through `isApplicationDeploymentPath` to determine whether the filename's `{deploymentId}` may carry a `{name}__{version}` suffix, exactly as `getConversationTitleFromName` requires for application-deployment filenames elsewhere in this spec.
6. Return `{ scheduleId, runId }` only when `scheduleId` passes the allowlist and the filename has a trailing UUID `runId`; return `null` in every other case (missing segments, empty segments, decode failure, validation failure, no UUID suffix). The function MUST NOT throw.

#### Scenario: Valid scheduler path returns scheduleId and runId

- **WHEN** `parseScheduledTaskConversationPath("conversations/test-bucket/.scheduler/sched_abc/gpt-4o__Morning briefing__c7aeee4c-c01f-41f2-b0db-b8a1a39943f5")` is called
- **THEN** it returns `{ scheduleId: "sched_abc", runId: "c7aeee4c-c01f-41f2-b0db-b8a1a39943f5" }`

#### Scenario: Scheduled application-deployment path with a nested applications/{applicationId} folder returns scheduleId and runId

- **WHEN** `parseScheduledTaskConversationPath("conversations/test-bucket/.scheduler/8433fe2f-2ac7-4880-9869-31ea70f2c822/applications/test-bucket/MY%20Outlook%20Agent__0.0.1__EPM-RTC%20Issue%20Tracker__73482c36-2ff1-40e6-a6bf-e38a63a83f2c")` is called
- **THEN** it returns `{ scheduleId: "8433fe2f-2ac7-4880-9869-31ea70f2c822", runId: "73482c36-2ff1-40e6-a6bf-e38a63a83f2c" }`

#### Scenario: Normal conversation path returns null

- **WHEN** `parseScheduledTaskConversationPath("conversations/test-bucket/gpt-4o__Morning briefing__uuid")` is called
- **THEN** it returns `null`

#### Scenario: Missing filename segment returns null

- **WHEN** `parseScheduledTaskConversationPath("conversations/test-bucket/.scheduler/sched_abc")` is called
- **THEN** it returns `null`

#### Scenario: scheduleId failing the allowlist returns null

- **WHEN** `parseScheduledTaskConversationPath("conversations/test-bucket/.scheduler/sched abc!/gpt-4o__title__c7aeee4c-c01f-41f2-b0db-b8a1a39943f5")` is called (scheduleId contains a space and `!`, outside `^[A-Za-z0-9_-]{1,128}$`)
- **THEN** it returns `null`

#### Scenario: URL-encoded scheduleId is decoded before validation

- **WHEN** `parseScheduledTaskConversationPath("conversations/test-bucket/.scheduler/sched%5Fabc/gpt-4o__title__c7aeee4c-c01f-41f2-b0db-b8a1a39943f5")` is called
- **THEN** it returns `{ scheduleId: "sched_abc", runId: "c7aeee4c-c01f-41f2-b0db-b8a1a39943f5" }`

#### Scenario: Filename without a trailing run UUID returns null

- **WHEN** `parseScheduledTaskConversationPath("conversations/test-bucket/.scheduler/sched_abc/gpt-4o__Morning briefing")` is called
- **THEN** it returns `null`

---

### Requirement: GET /api/v1/conversations/list returns a merged list from the user bucket, public bucket, and shared resources

The backend SHALL expose `GET /api/v1/conversations/list` in `apps/chat-api/src/conversations/conversation.controller.ts`. The endpoint is backed by DIAL Core metadata and the DIAL Core sharing API (not an in-memory store). It accepts the following query parameters validated by `ListConversationsQueryDto`:

- `limit` — integer, min 1, max 1000, **no default** (`@IsInt @Min(1) @Max(1000) @IsOptional`)
- `nextToken` — opaque pagination cursor from a previous response (`@IsString @MaxLength(4096) @IsOptional`, `ListConversationsQueryDto`)

**Two request modes.** When **both** `limit` and `nextToken` are omitted, the endpoint returns the **complete history**: the service follows DIAL Core's cursors itself, in pages of 1000 per bucket, until each bucket is exhausted, and the response carries no `nextToken`. This mirrors the file listing contract (see the [file-list spec](../file-list/spec.md)). When either parameter is present, the endpoint returns **one page per bucket** and a compound continuation cursor; the page size is `limit` when given and 100 when only `nextToken` is given.

On success the endpoint returns HTTP 200 with `ConversationListResponseDto`:

```ts
class ConversationListItemDto {
  id: string;               // Full DIAL Core resource URL (e.g. "conversations/bucket/model__title__uuid")
  title: string;            // Cached display title, or the resource-name fallback while pending
  isTitlePending?: boolean; // True when the stored title needs background resolution
  createdAt?: number;       // Core creation time in Unix epoch milliseconds; absent for shared items
  updatedAt: number;        // Unix epoch milliseconds of the last update
  sharedWithMe: boolean;    // True when the conversation was shared with the current user
  publishedWithMe: boolean; // True when this conversation is from the public bucket (organisation content)
  isPinned: boolean;        // True when the user has pinned this conversation
  isReadonly: boolean;      // User-bucket items: true when the caller lacks WRITE permission; public and shared items: always true
  isScheduledTask: boolean; // True only for a user-bucket item whose resource path matches the .scheduler reserved-segment pattern; always false for public and shared items
  scheduleId?: string;      // Present only when isScheduledTask === true; the scheduler task id from the path
  runId?: string;           // Present only when isScheduledTask === true; the scheduler run id from the path
  isUnread?: boolean;       // Scheduled-task run: always present (true until opened). Regular user-bucket chat: present, as true, only while the chat is unread (see "Regular-chat unread" below); omitted otherwise
}

class ConversationListResponseDto {
  items: ConversationListItemDto[];
  nextToken?: string; // Compound cursor for the next page; absent when no more results
}
```

**Six-way parallel fetch.** The service issues all of the following in a single `Promise.all`, always against the bucket root (recursive, no folder scoping):
1. `getConversationMetadata(bucket, '', { recursive: true, limit, permissions: true, token: userCursor })` — user's own conversations
2. `getConversationMetadata('public', '', { recursive: true, limit, token: publicCursor })` — organisation-published conversations
3. `getSharedResources({ body: { resourceTypes: ['CONVERSATION'], with: 'me' } })` — conversations shared directly with the user
4. `UserConfigService.getPinnedIds(token, bucket)` — pinned conversation IDs
5. `ScheduledTaskUnreadService.getViewedIds(token, bucket)` — viewed scheduler-created conversation IDs
6. The regular-chat read state of the user's bucket: the read-before baseline and the viewed regular-chat ids (see the `regular-conversation-read-state` spec)

**Cursor following in complete-history mode.** The personal and public bucket walks are independent — each follows its own `nextToken` chain to exhaustion, so an empty intermediate page that still carries a cursor does not end that bucket's walk. Each bucket's walk keeps the set of cursors it has already requested; if DIAL Core returns a cursor that bucket has already followed, the service throws `BadGatewayException` rather than looping forever. In paged mode no cursor following happens: exactly one request per bucket is issued.

Items from all three data sources are merged and sorted by `updatedAt` descending (a stable sort). `FOLDER` items are filtered out from bucket and shared results. The `getSharedResources` response does not include `updatedAt`; shared items default to `updatedAt: 0`. Before the merge, shared items are pre-sorted by share date descending (the latest `acceptedAt` in `sharedBy`, 0 when absent), then by `name`, then by `url`, so their order among themselves is deterministic across reloads.

**Ownership flags.** Items from the `'public'` bucket always have `publishedWithMe: true` forced, regardless of the DIAL Core flag value. Items from `getSharedResources` always have `sharedWithMe: true` and `isReadonly: true` forced (public-bucket items are also always `isReadonly: true`). User-bucket items pass through the DIAL Core `sharedWithMe`/`publishedWithMe` flags unchanged.

**No personal/public merging.** The service SHALL NOT attempt to match or merge a user-bucket item with a public-bucket item, even when a personal conversation has been published and both a personal copy and a public copy exist. Each is returned as its own independent list item with its own `id`: the personal copy keeps its user-bucket `id`, real `isReadonly` (from DIAL Core permissions), and `publishedWithMe: false` (unless DIAL Core itself reports otherwise); the public copy is a separate entry with its own `conversations/public/...` id, `isReadonly: true`, and `publishedWithMe: true`. This guarantees any link built from a returned `id` (conversation open/navigation links, and share links created via `POST /api/v1/share`) always resolves to the bucket that specific item actually represents, and that the personal copy's pin status, unread status, and permissions are never affected by publishing.

**Scheduler metadata.** Only an item from the user's own bucket (data source 1) can be a scheduled task. For each such item the service SHALL call `parseScheduledTaskConversationPath(item.id)` (see the "Scheduler-created conversations are detected from their DIAL Core resource path" requirement above). When it returns a non-null result, the item SHALL have `isScheduledTask: true`, `scheduleId` and `runId` set from the result, and `isUnread` set to `true` unless the item's `id` is present in the viewed-ids set from `ScheduledTaskUnreadService.getViewedIds`, in which case `isUnread: false`. When `parseScheduledTaskConversationPath` returns `null`, the item SHALL have `isScheduledTask: false` with `scheduleId`/`runId`/`isUnread` all omitted.

**Regular-chat unread.** An item from the user's own bucket (data source 1) that is not a scheduled task SHALL have `isUnread: true` when its `updatedAt` is greater than the read-before baseline and its `id` is absent from the viewed regular-chat ids; otherwise `isUnread` SHALL be omitted. Ids are compared after the same URI-decoding the scheduler viewed set uses. When the baseline file is missing, the first list request SHALL create it with the current time and treat every chat as read; when the baseline file is malformed, or either file cannot be read (a failed download other than a missing file), the service SHALL omit `isUnread` for every regular chat, write no read-state file (so a missing baseline is not created while the viewed ids cannot be read) and log a warning. A malformed viewed-ids file is treated as an empty set, as for scheduled runs.

**Published and shared runs are ordinary conversations.** Items from the `'public'` bucket (data source 2) and from `getSharedResources` (data source 3) SHALL always have `isScheduledTask: false` with `scheduleId`/`runId`/`isUnread` all omitted, even when their path has the `.scheduler/{scheduleId}/` shape. Publishing or sharing hands the recipient one conversation, not the task: the recipient cannot open that task, its run history or its settings, and the viewed-ids file in the recipient's bucket is keyed by the recipient's own bucket. The rule is decided by data source, not by the `sharedWithMe`/`publishedWithMe` flags DIAL Core reports on a user-bucket item. This matches the "Duplicating a scheduled-task run produces an ordinary conversation" requirement of the `duplicate-conversation` spec.

**Scheduler conversation titles.** For filename-derived titles from any of the three data sources, the service SHALL recognize an application deployment path both at `applications/...` and beneath `.scheduler/{scheduleId}/applications/...`. The application version belongs to the deployment id, not the displayed conversation title: a filename `Daily%20plan__0.0.1__Todoist__{runId}` beneath `.scheduler/{scheduleId}/applications/{bucket}/` yields `title: "Todoist"` while its full `id` remains unchanged. This rule SHALL NOT treat a numeric title on a plain model deployment as an application version (for example, `model__18__{runId}` yields `title: "18"`). An authoritative stored display name remains governed by the display-name resolution requirement below.

**Compound `nextToken`.** Pagination state is tracked independently for the user bucket and public bucket (the `getSharedResources` endpoint returns all results at once and has no cursor). The response `nextToken` format is `ct1.<base64url(JSON)>` where the JSON object has optional fields `u` (user-bucket cursor) and `p` (public-bucket cursor). An incoming token without the `ct1.` prefix is treated as a legacy user-only cursor. The response `nextToken` is omitted when neither paginated source has more results.

**Resilience.** If the public bucket, shared resources, or viewed-ids call fails (throws or returns an error response), the endpoint logs a warning and continues — it still returns results from the other sources, with affected items falling back to `isUnread: true` for scheduler-created items when the viewed-ids fetch failed (fail open, so a transient error never silently hides a genuinely unread task). A failed regular-chat read-state fetch fails closed instead: no regular chat is flagged unread, so a transient error never turns the whole history unread. If the user bucket call fails, the endpoint returns the error to the client. In complete-history mode this applies to **every** page of the walk, not just the first: a failure on any personal-bucket page fails the whole request rather than returning a silently truncated history, and a failure on any public-bucket page drops the public contribution (including the pages already collected) while the request still succeeds.

`isPinned` is populated by `UserConfigService.getPinnedIds` against the user's DIAL Core bucket. See the [user-config-api spec](../user-config-api/spec.md). `isUnread` for scheduler-created items is populated by `ScheduledTaskUnreadService.getViewedIds` against the user's DIAL Core bucket (see the `scheduled-task-unread-tracking` spec) and for regular chats from the read state described above (see the `regular-conversation-read-state` spec). Pins and scheduler viewed ids fall back to `[]`/`isUnread: true` on error; the regular-chat read state falls back to no `isUnread`.

Generated-client impact:
- OpenAPI operationId: `listConversations`
- SDK method: `ConversationsApi.listConversations({ limit?, nextToken? })`
- Response type: `ConversationListResponseDto` (regenerated to include `isScheduledTask`/`scheduleId`/`runId`/`isUnread` on `ConversationListItemDto`)
- Frontend callers use the normal (non-Raw) generated method via `apps/chat/src/server-api/conversations.api.ts`

Error codes:
- `400 Bad Request` — invalid `limit` (out of range [1–1000] or non-integer) or `nextToken` exceeds 4096 chars
- `401 Unauthorized` — missing or invalid bearer token
- `502 Bad Gateway` — user bucket DIAL Core returned an error response on any page of the walk, or DIAL Core repeated a cursor already followed for a bucket

#### Scenario: Returns merged items from user bucket, public bucket, and shared resources

- **WHEN** `GET /api/v1/conversations/list` is called and each source has one conversation
- **THEN** the response is 200 with `items` containing all three entries

#### Scenario: Public bucket items always have publishedWithMe: true

- **WHEN** the public bucket returns an item with `publishedWithMe` absent or `false`
- **THEN** the response item SHALL have `publishedWithMe: true`

#### Scenario: Shared items are ordered by share date and are read-only

- **WHEN** `getSharedResources` returns two conversations, one accepted later than the other
- **THEN** both items have `isReadonly: true` and `updatedAt: 0`
- **AND** the more recently accepted share is listed before the other

#### Scenario: Shared resource items always have sharedWithMe: true

- **WHEN** `getSharedResources` returns a conversation
- **THEN** the response item SHALL have `sharedWithMe: true` and `publishedWithMe: false`

#### Scenario: Scheduled application run displays its title without the application version

- **GIVEN** DIAL Core metadata for `conversations/bucket/.scheduler/sched_abc/applications/bucket/Daily%20plan__0.0.1__Todoist__bc56151e-296d-469f-80f6-61fbb3e5a98a`
- **WHEN** `GET /api/v1/conversations/list` returns that item
- **THEN** its `title` is `"Todoist"`, its `id` retains `Daily%20plan__0.0.1__Todoist__bc56151e-296d-469f-80f6-61fbb3e5a98a`, and its `isScheduledTask` is `true`

#### Scenario: getSharedResources is called with CONVERSATION filter

- **WHEN** `GET /api/v1/conversations/list` is called
- **THEN** the service calls `getSharedResources({ body: { resourceTypes: ['CONVERSATION'], with: 'me' } })`

#### Scenario: Items are sorted by updatedAt descending

- **WHEN** items from all three sources are merged
- **THEN** the response `items` array is ordered by `updatedAt` descending (newest first)

#### Scenario: Omitting limit and nextToken returns the complete history

- **WHEN** `GET /api/v1/conversations/list` is called with neither `limit` nor `nextToken`, and the personal bucket holds more conversations than one 1000-item page
- **THEN** the service follows the personal bucket's cursors until exhausted, the response `items` contain the conversations from every page, and the response `nextToken` is absent

#### Scenario: Personal and public cursors are followed independently

- **WHEN** complete-history mode is requested and the public bucket returns an empty page that still carries a `nextToken`
- **THEN** the public walk continues to the next page rather than stopping, and the personal walk follows its own cursor chain unaffected

#### Scenario: A failed later personal page fails the request

- **WHEN** complete-history mode is requested and the personal bucket's second page returns an error
- **THEN** the endpoint returns 502 rather than a truncated list built from the first page

#### Scenario: A repeated personal-bucket cursor is rejected

- **WHEN** DIAL Core returns a `nextToken` that the personal-bucket walk has already followed
- **THEN** the service throws `BadGatewayException` instead of looping

#### Scenario: Returns compound nextToken when either paginated bucket has more results

- **WHEN** `GET /api/v1/conversations/list?limit=2` is called and both the user and public buckets return a next-page cursor
- **THEN** the response `nextToken` starts with `ct1.` and decodes to an object with both `u` and `p` cursor fields

#### Scenario: nextToken omitted when no paginated source has more results

- **WHEN** both the user and public buckets return fewer items than the limit
- **THEN** the response `nextToken` is absent

#### Scenario: Public bucket failure is non-fatal

- **WHEN** the public bucket call fails (network error or error response)
- **THEN** the response is 200 with user-bucket and shared items; the public bucket error is logged as a warning

#### Scenario: Shared resources failure is non-fatal

- **WHEN** the `getSharedResources` call fails
- **THEN** the response is 200 with user-bucket and public-bucket items; the error is logged as a warning

#### Scenario: FOLDER items are excluded from the response

- **WHEN** DIAL Core returns a mix of file items and items with `nodeType === 'FOLDER'` from either bucket
- **THEN** only non-FOLDER items appear in the response `items`

#### Scenario: Scheduler-created conversation not yet viewed is marked unread

- **GIVEN** a conversation whose id matches the `.scheduler/{scheduleId}/{runId}` path pattern
- **AND** that id is absent from the user's viewed-ids file
- **WHEN** `GET /api/v1/conversations/list` is called
- **THEN** that item has `isScheduledTask: true` and `isUnread: true`

#### Scenario: Scheduler-created conversation already viewed is not marked unread

- **GIVEN** a conversation whose id matches the `.scheduler/{scheduleId}/{runId}` path pattern
- **AND** that id is present in the user's viewed-ids file
- **WHEN** `GET /api/v1/conversations/list` is called
- **THEN** that item has `isScheduledTask: true` and `isUnread: false`

#### Scenario: Non-scheduler conversation omits isUnread

- **GIVEN** a conversation whose id does not match the `.scheduler/{scheduleId}/{runId}` path pattern, with `updatedAt` less than or equal to the read-before baseline (or any non-scheduler conversation from the public bucket or shared resources)
- **WHEN** `GET /api/v1/conversations/list` is called
- **THEN** that item has `isScheduledTask: false` and `isUnread` omitted

#### Scenario: Regular chat updated after the baseline and not viewed is unread

- **GIVEN** a user-bucket regular chat with `updatedAt` greater than the baseline and an id absent from the viewed regular-chat ids
- **WHEN** `GET /api/v1/conversations/list` is called
- **THEN** that item has `isScheduledTask: false` and `isUnread: true`

#### Scenario: Regular chat updated after the baseline but viewed omits isUnread

- **GIVEN** a user-bucket regular chat with `updatedAt` greater than the baseline and an id present in the viewed regular-chat ids
- **WHEN** `GET /api/v1/conversations/list` is called
- **THEN** that item has `isUnread` omitted

#### Scenario: First list request creates the baseline

- **GIVEN** the user's bucket has no read-before baseline file
- **WHEN** `GET /api/v1/conversations/list` is called
- **THEN** the file is written with the current time, and no regular chat has `isUnread`

#### Scenario: Read-state failure fails closed for regular chats

- **GIVEN** reading the baseline or the viewed regular-chat ids fails with anything other than a missing file, or the baseline file is malformed
- **WHEN** `GET /api/v1/conversations/list` is called
- **THEN** the response is still 200, a warning is logged, no regular chat has `isUnread`, and no read-state file is written

#### Scenario: Shared and published chats never carry isUnread

- **GIVEN** a chat from `getSharedResources` or the `'public'` bucket
- **WHEN** `GET /api/v1/conversations/list` is called
- **THEN** that item has `isUnread` omitted regardless of the read state

#### Scenario: Viewed-ids fetch failure falls back to unread for scheduler items

- **GIVEN** the viewed-ids bucket read fails (network error or error response)
- **WHEN** `GET /api/v1/conversations/list` is called
- **THEN** the response is still 200, a warning is logged, and every scheduler-created item from the user's own bucket has `isUnread: true`

#### Scenario: A run shared with the user is an ordinary conversation

- **GIVEN** `getSharedResources` returns `conversations/other-bucket/.scheduler/sched_shr/gpt-4o__title__a1b2c3d4-e5f6-4789-abcd-ef0123456789`
- **WHEN** `GET /api/v1/conversations/list` is called
- **THEN** that item has `sharedWithMe: true` and `isScheduledTask: false`
- **AND** `scheduleId`, `runId` and `isUnread` are omitted

#### Scenario: A published run is an ordinary conversation

- **GIVEN** the `'public'` bucket returns `conversations/public/.scheduler/sched_pub/gpt-4o__title__d8bfff5d-d883-47e8-adc3-8a6afee46411`
- **WHEN** `GET /api/v1/conversations/list` is called
- **THEN** that item has `publishedWithMe: true` and `isScheduledTask: false`
- **AND** `scheduleId`, `runId` and `isUnread` are omitted

#### Scenario: A shared run never reappears as unread

- **GIVEN** a run shared with the user from `other-bucket`, and the user's viewed-ids file holds no id for it, or holds the same path under the user's own bucket (written before this rule)
- **WHEN** `GET /api/v1/conversations/list` is called
- **THEN** that item has `isScheduledTask: false` and no `isUnread`, so the conversation panel shows no unread dot and opening it sends no mark-viewed request

---

### Requirement: ConversationController has integration tests

Integration tests SHALL cover key endpoints using supertest in `apps/chat-api/src/conversations/tests/conversation.controller.integration.spec.ts`. Tests MUST follow the established pattern (mock service via `{ provide: ConversationService, useValue: service }`) and use HTTP status codes and response body assertions rather than implementation-specific selectors.

#### Scenario: Integration test covers POST 201 and 400 paths

- **WHEN** the integration test suite for `ConversationController` runs
- **THEN** it covers: 201 with valid body, 400 with empty `firstMessage`, 400 with missing body

---

### Requirement: DELETE /api/v1/conversations cleans up pin state

When a conversation is deleted, `deleteConversation` SHALL fire a fire-and-forget call to `userConfigService.updatePin(id, false, ...)` to remove the deleted id from `user-config.json`. The cleanup is non-fatal — errors are logged but do not affect the 204 response to the client. The conversation id for cleanup is reconstructed as `conversations/${bucket}/${conversationPath}`.

See the [user-config-api spec](../user-config-api/spec.md) for `updatePin` semantics.

#### Scenario: Deleting a pinned conversation removes it from the pins list

- **WHEN** `DELETE /api/v1/conversations?path=...` is called for a pinned conversation
- **THEN** the conversation is deleted from DIAL Core and its id is removed from `user-config.json`

---

### Requirement: PATCH /api/v1/conversations renames a conversation without changing its DIAL Core path

The backend SHALL expose `PATCH /api/v1/conversations` in `apps/chat-api/src/conversations/conversation.controller.ts`. The endpoint accepts query parameter `path`, validated by the shared `ConversationPathDto` (`apps/chat-api/src/conversations/dto/conversation-path.dto.ts` — `@IsString @MinLength(1)`, no maximum length), and a JSON body `RenameConversationBodyDto` (`dto/rename-conversation.dto.ts`):

```ts
class RenameConversationBodyDto {
  @IsString()
  @MinLength(1)
  @MaxUtf8ByteLength(255)
  newTitle: string;
}
```

The service method `renameConversation(path, newTitle, at, bucket)` SHALL preserve the conversation identity — it MUST NOT change the storage path or filename, and MUST NOT call `client.moveResource`. It SHALL:
1. Sanitise `newTitle` through `prepareEntityName` to strip disallowed characters and truncate to 255 UTF-8 bytes.
2. Load the stored conversation body at the given `path` and `bucket` (404 if it does not exist).
3. Persist the conversation at the **same** `path` with `name` set to the sanitised title and `llmNamingDone: true`, leaving all other fields (including the filename-derived id) unchanged. Steps 2-3 run through `updateConversationUnlessPending` (`apps/chat-api/src/conversations/generation/background-message.ts`): the write is an `If-Match` conditional update on the read version's ETag. When conflicts persist, the latest version is read once more; if it holds no pending background message it is saved unconditionally (last writer wins), otherwise the rename fails with 503 so it never overwrites a final background answer.
4. Return `{ name: string }` — the sanitised stored display name.

Because the path is unchanged, the rename flow MUST NOT perform pin migration (`migratePin`) and MUST NOT run a post-move display-name sync (`syncStoredDisplayNameAfterPathRename`); both existed only to compensate for the previous path change and are removed from this flow.

Response body (200 OK):

```ts
class RenameConversationResponseDto {
  name: string;
}
```

Generated-client impact:
- OpenAPI operationId: `renameConversation`
- SDK method: `ConversationsApi.renameConversation({ path, renameConversationBodyDto })`
- Response type: `RenameConversationResponseDto` (`{ name }`)
- Frontend callers use the normal (non-Raw) generated method via `apps/chat/src/server-api/conversations.api.ts`

Error codes:
- `400 Bad Request` — `path` or `newTitle` fails DTO validation
- `401 Unauthorized` — missing or invalid bearer token
- `404 Not Found` — source conversation does not exist in DIAL Core
- `502 Bad Gateway` — DIAL Core returned an unexpected error
- `503 Service Unavailable` — DIAL Core unreachable, or the conversation kept changing while it holds a pending background answer

#### Scenario: Valid request returns 200 with name and unchanged path

- **WHEN** `PATCH /api/v1/conversations?path=model__Old+Title__uuid` is called with body `{ "newTitle": "New Title" }`
- **THEN** the response status is 200 and the body is `{ "name": "New Title" }`
- **AND** the conversation remains stored at `model__Old Title__uuid` (path/id unchanged)

#### Scenario: Rename persists name and llmNamingDone at the same path

- **WHEN** a rename succeeds
- **THEN** the stored conversation body has `name` set to the sanitised title and `llmNamingDone: true`
- **AND** no `moveResource` call is made

#### Scenario: Empty newTitle returns 400

- **WHEN** `PATCH /api/v1/conversations?path=...` is called with body `{ "newTitle": "" }`
- **THEN** the response status is 400

#### Scenario: newTitle exceeding 255 UTF-8 bytes returns 400

- **WHEN** `PATCH /api/v1/conversations?path=...` is called with `newTitle` of 256 UTF-8 bytes
- **THEN** the response status is 400

#### Scenario: Non-existent source path returns 404

- **WHEN** the conversation at `path` does not exist in DIAL Core
- **THEN** the response status is 404

#### Scenario: Rename conflicting with a pending background answer returns 503

- **GIVEN** the stored conversation holds a pending background message and keeps changing between read and conditional write
- **WHEN** `PATCH /api/v1/conversations?path=...` is called
- **THEN** the response status is 503 and the stored conversation is not overwritten

#### Scenario: Integration test covers PATCH 200 and 400 paths

- **WHEN** the integration test suite for `ConversationController` runs
- **THEN** it covers: 200 with valid path and newTitle (id unchanged), 400 with empty newTitle, 400 with missing path

---

### Requirement: POST /api/v1/conversations sets unsuffixed message-derived name

On `POST /api/v1/conversations`, `ConversationLifecycleService.createConversation` (invoked via the `ConversationService` facade) SHALL set `conversation.name` to the base name from `getConversationName('New chat', firstMessage)` without calling `resolveUniqueConversationName`.

The service SHALL always persist the conversation at `{deploymentId}__{baseName}__{uuid}`, where `{uuid}` is freshly generated for this conversation, while keeping `conversation.name` as the unsuffixed base name. The UUID segment is unconditional: creation SHALL NOT perform a path-existence check for `{deploymentId}__{baseName}`. For versioned or multi-segment deployment IDs, the invariant is the trailing UUID rather than a fixed total number of `__`-separated segments. See the [auto-index-duplicate-names spec](../auto-index-duplicate-names/spec.md).

`llmNamingDone` SHALL NOT be set on create (field absent or false).

#### Scenario: Create returns unsuffixed name when duplicate title exists

- **GIVEN** a conversation with `name: "Hello"` already exists in the user's bucket
- **WHEN** `POST /api/v1/conversations` is called with `firstMessage: "Hello"`
- **THEN** the response body has `name: "Hello"` (not `"Hello 1"`)

#### Scenario: Create always returns a fresh UUID-suffixed id

- **WHEN** `POST /api/v1/conversations` is called twice with `deploymentId: "gpt-4o"` and `firstMessage: "Hello"`
- **THEN** both response ids match `{bucket}/gpt-4o__Hello__<uuid>`
- **AND** the two response ids are different
- **AND** `getConversationMetadata` is NOT called to check the unsuffixed path

#### Scenario: Create does not invoke LLM naming

- **GIVEN** `features.llmConversationNaming` is enabled
- **WHEN** `POST /api/v1/conversations` succeeds
- **THEN** no utility-model chat completion is requested during create

---

### Requirement: PUT /api/v1/conversations saves client bodies without overwriting a pending background answer

`PUT /api/v1/conversations` (`saveConversation` handler) SHALL call `ConversationService.saveClientConversation`, bound to `ConversationStreamingService.saveClientConversation`.

That method MUST apply the client body through `BackgroundGenerationService.saveClientConversation`. It applies the body to the latest stored version through `updateConversationUnlessPending` with `If-Match`:

- it keeps the stored LLM display name (`withStoredLlmDisplayName`);
- it merges client messages with the stored marked message — a pending background message or a live `foregroundGeneration` marker (`mergeClientMessages`);
- it neutralizes every other marker in the body.

**Fallbacks and failures.**

- A conversation that does not exist yet (the read resolves `null`) is saved through `ConversationPersistenceService.saveConversation`, with every marker in the client messages neutralized.
- A read that fails SHALL make the save fail with `503 Service Unavailable` instead of falling back to an unconditional save.
- The save also fails with `503` when conflicts persist on a version that holds a marked message, or when a marked version was read without an `ETag`.

This applies to top-level and project conversations alike; the project save route reaches the same method.

#### Scenario: Client save keeps a stored background message

- **GIVEN** the stored conversation holds a pending background message written after the client loaded it
- **WHEN** the client sends `PUT /api/v1/conversations?path=...` with its older body
- **THEN** the body is saved with `If-Match` and the stored background message is kept

#### Scenario: Client save keeps another participant's running exchange

- **GIVEN** the stored conversation holds an exchange whose answer carries a live `foregroundGeneration` marker, written after the client loaded it
- **WHEN** the client sends its older body
- **THEN** the body is saved with `If-Match` and the stored exchange, with its marker, is kept

#### Scenario: Client save cannot be applied safely

- **GIVEN** the conversation keeps changing while it holds a marked message
- **WHEN** the client sends `PUT /api/v1/conversations?path=...`
- **THEN** the response status is 503

#### Scenario: The stored version cannot be read

- **WHEN** the client saves an existing conversation and reading its stored version fails with a storage error
- **THEN** the response status is 503 and no write is made

---

### Requirement: saveConversation may trigger backend-only LLM rename after first reply

`ConversationPersistenceService.saveConversation` and its `If-Match` variant `saveConversationIfMatch` (both reached from `PUT /api/v1/conversations` through the save path above) SHALL, after a successful DIAL Core persist, optionally invoke LLM conversation naming as defined in the [llm-conversation-naming spec](../llm-conversation-naming/spec.md).

The rename is fire-and-forget: the `saveConversation` response MUST return immediately with the conversation as saved, without waiting for the LLM or rename to complete.

No new HTTP endpoint is added for LLM naming.

#### Scenario: saveConversation response is not delayed by LLM

- **GIVEN** `features.llmConversationNaming` is enabled
- **WHEN** `saveConversation` persists the first assistant reply
- **THEN** the HTTP response is sent before the utility-model call completes

#### Scenario: Client discovers renamed title on subsequent fetch

- **GIVEN** LLM naming succeeds asynchronously after the first save
- **WHEN** the client fetches the conversation or resolves its pending list title through `POST /api/v1/conversations/titles`
- **THEN** the conversation response reflects the updated `name` and `llmNamingDone: true`, and the title projection reflects the updated name

---

### Requirement: saveConversation preserves LLM display name from stale client saves

Before persisting, `ConversationPersistenceService.saveConversation` SHALL call `preserveLlmDisplayName`: when the stored conversation already has `llmNamingDone: true` and a non-empty `name`, the save body MUST keep that server `name` and `llmNamingDone: true` even if the client sent a stale message-derived title.

#### Scenario: Stale client save does not overwrite LLM title

- **GIVEN** DIAL Core stores `name: "Docker networking basics"` and `llmNamingDone: true`
- **WHEN** `saveConversation` is called with `name: "How do I..."` and `llmNamingDone` unset
- **THEN** the persisted body keeps `name: "Docker networking basics"` and `llmNamingDone: true`

---

### Requirement: Conversation list uses stored display name for writable items

`ConversationListingService.listConversations` SHALL return metadata without reading conversation bodies. It SHALL substitute a recently cached stored display name when available and SHALL mark an uncached or expired title with `isTitlePending: true`. Clients SHALL resolve pending titles through the bounded title endpoint after rendering the list.

The display-name resolution (`resolveListDisplayTitle`, also used by `getConversation`) SHALL treat a non-empty stored `name` as authoritative whenever `llmNamingDone === true`. A manual rename sets this marker. Otherwise the filename-derived title remains the fallback. The rule SHALL apply consistently to owned, published and shared entries without changing resource IDs.

#### Scenario: Cold listing completes independently of body latency

- **WHEN** metadata listing succeeds but individual conversation reads would remain unresolved
- **THEN** `GET /api/v1/conversations/list` returns metadata-derived titles and pending markers without starting or waiting for those reads

#### Scenario: Cached manually or LLM renamed title

- **GIVEN** an entry has a valid cached stored name and `llmNamingDone: true`
- **WHEN** its metadata is listed
- **THEN** its title uses the stored name and does not require another body read

#### Scenario: Older title converges with opening the conversation

- **GIVEN** an older conversation has an uncached renamed title
- **WHEN** the list is displayed and its background title batch succeeds
- **THEN** the list title equals the title returned by opening the conversation, even beyond the former twenty-item limit

#### Scenario: GET reflects manually-renamed display name when filename diverges

- **GIVEN** a manually renamed conversation whose filename still has its old title
- **WHEN** `GET /api/v1/conversations?path=...` is called
- **THEN** the returned display title is the authoritative stored name

### Requirement: Conversation list items carry the DIAL Core creation time

`ConversationListItemDto` (`apps/chat-api/src/conversations/dto/conversation-list.dto.ts`) SHALL include an optional field `createdAt?: number` — Unix epoch milliseconds of the resource's creation, documented with `@ApiPropertyOptional({ example: 1779206400000, description: ... })`.

`ConversationListingService.listConversations` SHALL populate it from DIAL Core metadata (`ResourceItemMetadata.createdAt`) for user-bucket and public-bucket items when DIAL Core returns a finite number, and SHALL omit it otherwise. Items from `getSharedResources` SHALL omit `createdAt`: their `updatedAt` stays `0` and the Shared group is ordered by share time on purpose, so the dates a newer DIAL Core sends for share-list items (epam/ai-dial-core#2210) are not used here without a separate decision. The field is purely additive: item count, the `updatedAt`-descending sort, pagination, and every other field of `GET /api/v1/conversations/list` are unchanged.

Example response item:

```json
{
  "id": "conversations/bucket/.scheduler/s1/gpt-4__Daily%20digest__7f3c...",
  "title": "Daily digest",
  "createdAt": 1779206400000,
  "updatedAt": 1779206460000,
  "sharedWithMe": false,
  "publishedWithMe": false,
  "isPinned": false,
  "isReadonly": false,
  "isScheduledTask": true,
  "scheduleId": "s1",
  "runId": "7f3c...",
  "isUnread": true
}
```

Generated-client impact:
- OpenAPI operationId: `listConversations` (unchanged)
- SDK method: `ConversationsApi.listConversations({ limit?, nextToken? })` (unchanged)
- Response type: `ConversationListResponseDto`, regenerated so `ConversationListItemDto.createdAt?: number` is available to `apps/chat` and `libs/chat-hooks`
- Frontend callers keep using the normal (non-Raw) method via `apps/chat/src/server-api/conversations.api.ts`

Authorization and error codes are unchanged (401 without a bearer token; 400 on invalid `limit`/`nextToken`; 502 on user-bucket DIAL Core failure).

#### Scenario: User-bucket item exposes createdAt

- **GIVEN** DIAL Core returns a user-bucket item with `createdAt: 1779206400000`
- **WHEN** `GET /api/v1/conversations/list` is called
- **THEN** the response item has `createdAt: 1779206400000`

#### Scenario: Public-bucket item exposes createdAt

- **GIVEN** DIAL Core returns a public-bucket item with `createdAt: 1779206400000`
- **WHEN** the list is fetched
- **THEN** that item has `createdAt: 1779206400000` and `publishedWithMe: true`

#### Scenario: Missing creation time is omitted, not zeroed

- **GIVEN** DIAL Core returns an item without `createdAt`
- **WHEN** the list is fetched
- **THEN** the response item has no `createdAt` property

#### Scenario: Shared items carry no createdAt

- **WHEN** the list includes an item from `getSharedResources`
- **THEN** that item has no `createdAt` property and `updatedAt: 0`

#### Scenario: Ordering is unchanged

- **GIVEN** two items where the one with the later `createdAt` has the earlier `updatedAt`
- **WHEN** the list is fetched
- **THEN** items are still ordered by `updatedAt` descending

### Requirement: Bounded conversation title projection endpoint

`POST /api/v1/conversations/titles` SHALL require the standard authenticated BFF session and accept a validated JSON body with 1–25 full conversation resource IDs. Its generated operation SHALL be `getConversationTitles`. It SHALL return HTTP 200 with `{ items: [{ id, title }] }` containing only successful projections and no conversation messages. Missing or inaccessible individual resources SHALL be omitted. Invalid IDs or batch sizes SHALL return 400; missing authentication SHALL return 401; upstream authentication failures SHALL not be hidden as successful titles. Batch-level upstream failures SHALL follow the existing 502/503 mapping.

#### Scenario: Exact encoded identity

- **WHEN** a permitted resource ID contains a literal percent escape represented as `%25` in its URL
- **THEN** the body request preserves that resource identity and does not decode it twice

#### Scenario: Partial missing resources

- **WHEN** one resource in a valid batch no longer exists
- **THEN** successful titles remain in the response and no title is invented for the missing item

#### Scenario: Invalid or oversized batch

- **WHEN** the request has more than 25 IDs, an empty array, a non-conversation resource, traversal, or control characters
- **THEN** validation rejects the request before any upstream reads

### Requirement: Bounded isolated title cache

Title caching SHALL store only title-resolution fields, use a 5000-entry bound and five-minute expiry, and scope `conversations:title:<token-digest>:<normalized-resource-id>` keys to a non-reversible digest of the caller's token plus exact resource identity. It SHALL coalesce concurrent equivalent reads. Successful saves, renames and LLM naming SHALL refresh or invalidate affected projections; deletion and newer listing metadata SHALL invalidate stale projections. A prior in-flight read or failure SHALL not overwrite or invalidate a later successful write or delete.

Each consumer of a coalesced read SHALL have independent cancellation ownership. The last consumer leaving SHALL remove queued work or abort the active SDK read, while a remaining consumer SHALL keep it alive. The shared operation SHALL own its abort controller and timeout. The actual read slot SHALL remain occupied until the underlying operation settles. Cancelled operations SHALL NOT populate the cache, and obsolete completion callbacks SHALL NOT delete a newer entry. The existing JSON endpoint SHALL share these rules without changing its public response/error contract.

#### Scenario: Identity isolation

- **WHEN** two different bearer tokens request the same resource ID
- **THEN** one token's cached title is not served from the other token's cache namespace

#### Scenario: Rename wins over earlier refresh

- **WHEN** a body read starts before a successful rename and completes after it
- **THEN** the cache retains the renamed title rather than the earlier fetched name

#### Scenario: Expiry or eviction

- **WHEN** a title's cache lifetime expires or capacity evicts it
- **THEN** metadata listing remains fast and marks it pending for a later bounded request

#### Scenario: One of two consumers disconnects

- **WHEN** a stream and a second JSON/stream caller share a read and only the stream disconnects
- **THEN** the second caller still receives its outcome and the upstream read is not aborted

#### Scenario: Last consumer leaves

- **WHEN** the final consumer aborts while its operation is queued or reading
- **THEN** queued work is removed or the active SDK signal is aborted
- **AND** resources release exactly once without storing a late result or exceeding the global read limit

#### Scenario: Late failure after a newer write

- **WHEN** an older cancelled/read operation fails after a successful write populated the same cache key
- **THEN** its cleanup leaves the newer summary intact

### Requirement: Finite incremental conversation title stream

`POST /api/v1/conversations/titles/stream` SHALL accept `StreamConversationTitlesBodyDto` containing 1–500 `ids`, each a full conversation resource URL validated with the parser in `apps/chat-api/src/conversations/utils/conversation-resource-id.ts`. Each ID SHALL retain the existing 4096-character limit; UTF-8 `JSON.stringify(ids)` SHALL be limited to 256 KiB. Duplicate identical IDs SHALL produce one outcome in first-occurrence order of admission. The endpoint SHALL require the ordinary authenticated session and CSRF checks, with no new role or feature flag. Resource access SHALL remain governed by Core.

The OpenAPI operation SHALL be `streamConversationTitles`. The documented success body SHALL be a `text/event-stream` string, with `ConversationTitleStreamEventDto` and its discriminated event DTOs exposed in components. `ConversationsApi.streamConversationTitlesRaw` SHALL supply the raw response body to the adapter in `apps/chat/src/server-api/conversations.api.ts`; no application component or shared UI library SHALL construct the endpoint or decode a generated ordinary JSON response as a stream.

Example request:

```json
{
  "ids": [
    "conversations/example/model__First",
    "conversations/example/model__Second"
  ]
}
```

Example successful HTTP 200 response, where the second item finishes first:

```text
: init

data: {"type":"title","id":"conversations/example/model__Second","title":"Second renamed title"}

data: {"type":"title","id":"conversations/example/model__First","title":"First renamed title"}

data: {"type":"done","reason":"complete","processed":2,"total":2}

```

Each resolved title SHALL be emitted as soon as it is ready and the response is writable. The service SHALL NOT wait for a whole batch before emission or before filling a newly available read slot. Events SHALL never contain messages. A missing/forbidden item SHALL emit `{"type":"unavailable","id":"..."}`. An individually failed upstream read SHALL emit `{"type":"item_error","id":"...","code":"upstream_error"}` or code `timeout`. Each accepted distinct ID SHALL receive at most one item outcome; `processed` counts all such outcomes. Complete streams SHALL have `processed === total`. A budget completion SHALL leave untouched IDs without item outcomes for a later request.

Validation/auth/admission errors before headers SHALL be HTTP 400 (invalid IDs/count), 401 (authentication), 403 (CSRF), 413 (input byte bound), or 503 (stream capacity); any upstream setup failure before headers SHALL map to 502/503. After headers, a fatal error SHALL emit `{"type":"error","status":503,"code":"unavailable"}` or use the paired status/code `401`/`unauthenticated` or `502`/`upstream_error`, and close without a `done` event. Core authentication rejection, 429, queue unavailability, or five consecutive upstream read failures SHALL terminate the stream. Successful Core reads SHALL reset the consecutive-failure count. An EOF without `done`/`error` SHALL be an interrupted stream, never proof of completion. Existing list and JSON title endpoint contracts SHALL remain unchanged.

#### Scenario: Fast title bypasses a slow peer

- **WHEN** one read remains unresolved and another title in the same request resolves
- **THEN** the resolved title frame reaches the HTTP client before the slow read settles
- **AND** the freed worker admits the next ID without a batch-wide wait

#### Scenario: Validation occurs before upstream work

- **WHEN** the ID array is empty, oversized, malformed, or contains encoded traversal/control characters
- **THEN** the request fails with 400 or 413 before headers are opened or Core reads begin

#### Scenario: Exact identity survives normalization

- **WHEN** a valid ID contains a literal percent escape or two requested aliases share a normalized resource
- **THEN** Core reads preserve the resource path and coalesce where appropriate
- **AND** each response outcome uses its exact requested ID

#### Scenario: Missing and successful resources coexist

- **WHEN** Core rejects one item with 403/404 and resolves another
- **THEN** the stream emits an unavailable outcome for the first and a title for the second, then completes with both counted

#### Scenario: Upstream session or capacity fails after headers

- **WHEN** Core rejects authentication or the read gate becomes unavailable after the stream starts
- **THEN** a terminal error describes 401 or 503 without changing the already-sent HTTP status
- **AND** no new work or successful terminal frame follows it

### Requirement: Bounded continuous title scheduling

The title stream SHALL keep a request-local finite queue and admit at most 25 workers through the cache's process-wide gate, shared with the JSON endpoint. Actual Core title reads SHALL never exceed 25 per process. The global queued-read limit SHALL remain 250, queue wait five seconds and per-read timeout ten seconds. No more than 16 title streams SHALL be retained per process, including setup/cleanup. Queued IDs SHALL NOT all become eagerly started promises or global admission requests.

Admission SHALL stop after 45 seconds and the stream SHALL close by 60 seconds. Admitted work SHALL drain or emit timeout item outcomes; unattempted IDs SHALL remain eligible after `done` with `reason: budget`. A zero-progress budget expiration SHALL terminate with 503 instead of creating a continuation loop. Frames SHALL be serialized through one writer with at most 25 ready item events and 64 KiB per frame. Backpressure SHALL pause further admission; a five-second drain timeout SHALL detach the request and cancel its work. Existing initial comments and 15-second keepalives SHALL be retained. Disconnect, abort, timeout and shutdown SHALL run idempotent cleanup.

An outcome-buffer permit SHALL be reserved before item admission and held through outcome delivery/discard, bounding active plus buffered items to 25 per stream. Blocked producer promises SHALL not form an additional unbounded buffer. The 60-second deadline SHALL also end drain waiting; an unwritable response SHALL close as interrupted rather than delay closure or emit inaccurate terminal counts.

#### Scenario: Multiple clients share the process cap

- **WHEN** concurrent JSON and stream callers request uncached titles
- **THEN** the total active Core reads remains at or below 25 and excess work obeys the bounded queue

#### Scenario: Slow receiver applies backpressure

- **WHEN** the HTTP writable cannot drain while title reads finish
- **THEN** event buffering and new read admission stay bounded
- **AND** a receiver that remains stalled for five seconds is disconnected and its ownership is cancelled

#### Scenario: Work continues beyond one finite request

- **WHEN** a request reaches its admission/lifetime budget with some IDs untouched
- **THEN** it emits item outcomes for admitted work and a budget terminal with truthful processed/total counts
- **AND** untouched IDs can be submitted in a later request without replaying completed outcomes

### Requirement: POST /api/v1/conversations/completions removes the conversation from the viewed regular-chat ids

When a generation is accepted on `POST /api/v1/conversations/completions` for a conversation that is not a scheduled-task run (every mode: append, regenerate and edit), the backend SHALL remove that conversation's id from the viewed regular-chat ids before the stream starts, so the chat becomes unread once its `updatedAt` passes the baseline. The removal SHALL be best effort: a failed read or write is logged as a warning and SHALL NOT fail, delay beyond the write itself, or alter the completion stream. A request rejected before generation starts (validation, authorization, an active generation conflict) SHALL NOT change the viewed ids. The write SHALL have finished before the request ends on every exit path, including a generation that fails before its first chunk, so the client's own viewed mark can never be overtaken by it. The id is built the same way as for `PATCH /api/v1/conversations/viewed`.

#### Scenario: Sending a message un-views the chat

- **GIVEN** a chat whose id is in the viewed regular-chat ids
- **WHEN** a completion is started for it
- **THEN** its id is no longer in the viewed ids and a later `GET /api/v1/conversations/list` returns `isUnread: true` for it once `updatedAt` exceeds the baseline

#### Scenario: A rejected completion leaves the viewed ids unchanged

- **GIVEN** a completion request that fails with 409 because another generation is active
- **WHEN** the request is rejected
- **THEN** the viewed regular-chat ids are not modified

#### Scenario: Un-view failure does not fail the completion

- **WHEN** removing the id from the viewed file fails
- **THEN** the completion stream still starts, and a warning is logged

### Requirement: Renaming a conversation preserves its read state

When `PATCH /api/v1/conversations` renames a regular chat that was read immediately before the rename (its `updatedAt` was less than or equal to the baseline, or its id was in the viewed regular-chat ids), the backend SHALL add its id to the viewed regular-chat ids so the rename's `updatedAt` bump does not make it unread. A chat that was unread before the rename SHALL stay unread. The read-state update SHALL be best effort and SHALL NOT fail the rename. Renaming a scheduled-task run does not touch the regular-chat read state.

#### Scenario: Renaming a read chat keeps it read

- **GIVEN** a chat updated before the baseline
- **WHEN** it is renamed
- **THEN** its id is added to the viewed regular-chat ids and the next list does not mark it unread

#### Scenario: Renaming an unread chat keeps it unread

- **GIVEN** a chat updated after the baseline whose id is not viewed
- **WHEN** it is renamed
- **THEN** its id is not added to the viewed ids and the next list still marks it unread

#### Scenario: Read-state failure does not fail the rename

- **WHEN** updating the read state fails during a rename
- **THEN** the rename still succeeds and a warning is logged
