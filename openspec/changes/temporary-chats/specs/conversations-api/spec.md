# Spec Delta

## ADDED Requirements

### Requirement: POST /api/v1/conversations creates a temporary conversation under .temporary

`CreateConversationDto` (`apps/chat-api/src/conversations/dto/create-conversation.dto.ts`) SHALL accept an optional boolean `isTemporary` (`@IsOptional() @IsBoolean()`, `@ApiPropertyOptional`). When it is `true`, the backend SHALL store the new conversation under the reserved folder segment `.temporary` (`TEMPORARY_SEGMENT`, next to `SCHEDULER_SEGMENT` in `apps/chat-api/src/conversations/constants/conversation.constants.ts`), so its id is `{bucket}/.temporary/{deploymentKey}__{name}__{uuid}`. Everything else (name derivation, message, deployment) SHALL match a regular create. The OpenAPI operation stays `createConversation`; the generated `CreateConversationDto` gains `isTemporary?: boolean`, and the frontend keeps calling the normal (non-`Raw`) method.

Example request:

```json
POST /api/v1/conversations
{ "firstMessage": "hello", "deploymentId": "gpt-4o", "isTemporary": true }
```

Example response (201, abridged):

```json
{ "id": "Users%2Fabc/.temporary/gpt-4o__hello__0b6d…", "name": "hello", "folderId": "Users%2Fabc/.temporary", "messages": [] }
```

#### Scenario: Temporary create
- **WHEN** an authenticated user posts `{ "firstMessage": "hello", "deploymentId": "gpt-4o", "isTemporary": true }`
- **THEN** the response is 201 and the conversation id contains `/.temporary/`

#### Scenario: Regular create unchanged
- **WHEN** the body omits `isTemporary`
- **THEN** the conversation is stored at the bucket root as before

### Requirement: Conversation list leaves .temporary conversations out

`GET /api/v1/conversations/list` (`apps/chat-api/src/conversations/listing/conversation-listing.service.ts`) SHALL drop every item whose path relative to its bucket starts with the `.temporary` segment, for the user's own bucket and for shared results. Because the sidebar's search filters this list on the client, search SHALL never show a temporary conversation. Title parsing for application conversations (`isApplicationDeploymentPath` in `apps/chat-api/src/conversations/utils/conversation.utils.ts`) SHALL skip a leading `.temporary` segment the same way it skips `.scheduler/{scheduleId}`.

#### Scenario: Temporary conversation hidden
- **WHEN** the user's bucket holds `.temporary/gpt-4o__hello__uuid` and `gpt-4o__other__uuid`
- **THEN** the list contains only `gpt-4o__other__uuid`

#### Scenario: Application title under .temporary
- **WHEN** a temporary conversation targets `applications/{bucket}/my-app__1.0`
- **THEN** its title is parsed without the version suffix

### Requirement: DELETE /api/v1/conversations/temporary ends one temporary chat

A new endpoint `DELETE /api/v1/conversations/temporary` (operationId `deleteTemporaryConversation`, normal generated method) SHALL take query `sessionId` (required; `@Matches(/^[A-Za-z0-9-]{8,64}$/)`) and `path` (optional; must pass the existing conversation-path validation and start with `.temporary/`). The path validation SHALL reuse the existing conversation-path validators, including the project-locator check, and the `.temporary/` test SHALL run after normalization. It SHALL, in the caller's bucket:

1. when `path` is given, first stop any generation active for that conversation, then read it and collect the files its assistant messages attached under `files/{bucket}/appdata/` (owned refs per `collectOwnedAttachmentRefs` in `apps/chat-api/src/conversations/utils/conversation-attachments.util.ts`, filtered to `appdata/`) whose Core `createdAt` is not earlier than the conversation's `createdAt`, then delete those files and the conversation;
2. delete every file under `files/{bucket}/.temporary/{sessionId}/` (with `sessionId` alone and no `path`, only this step runs).

It SHALL never delete a file outside `files/{bucket}/.temporary/` and `files/{bucket}/appdata/`, so a file the user picked from My files survives. Missing resources count as deleted. Response: 204 with no body. Errors: 400 when `sessionId` is invalid or `path` is outside `.temporary/`; 401 without a session; 502 when DIAL Core fails for a reason other than 404. Any authenticated user may call it; it acts only on their own bucket.

Example: `DELETE /api/v1/conversations/temporary?sessionId=3f2a9c1e-77b1&path=.temporary%2Fgpt-4o__hello__0b6d` → `204 No Content`.

#### Scenario: Ending a chat removes conversation and files
- **WHEN** the client deletes with a valid `path` and `sessionId`, and the session folder holds `notes.pdf` and an answer attached `files/{bucket}/appdata/my-app/chart.png`
- **THEN** the response is 204 and the conversation, `notes.pdf` and `chart.png` no longer exist

#### Scenario: Older appdata file survives
- **WHEN** an assistant message of the temporary chat references an `appdata/` file created before the chat was created
- **THEN** that file still exists after the delete

#### Scenario: Running generation stopped
- **WHEN** the delete arrives while the chat's answer is still being generated
- **THEN** the generation is stopped, the response is 204, and the conversation is not re-created by a late write

#### Scenario: Session folder only
- **WHEN** the request has `sessionId` and no `path`
- **THEN** the files under `.temporary/{sessionId}/` are deleted and no conversation is touched

#### Scenario: User's own file survives
- **WHEN** a user message of the temporary chat references `files/{bucket}/reports/q3.pdf` from My files
- **THEN** `q3.pdf` still exists after the delete

#### Scenario: Path outside .temporary rejected
- **WHEN** `path` is `gpt-4o__regular__uuid`
- **THEN** the response is 400 and nothing is deleted

#### Scenario: Already gone
- **WHEN** the conversation was already deleted
- **THEN** the response is 204

### Requirement: POST /api/v1/conversations/temporary/sweep removes stale leftovers

A new endpoint `POST /api/v1/conversations/temporary/sweep` (operationId `sweepTemporaryConversations`, normal generated method, no request body) SHALL, in the caller's bucket, sweep `conversations/{bucket}/.temporary/` and `files/{bucket}/.temporary/` as follows: it SHALL delete each conversation whose `updatedAt` is more than 24 hours old, applying the same appdata cleanup as the delete endpoint, and then every file whose `updatedAt` is more than 24 hours old and that no retained temporary conversation references. Listings are read page by page (`limit`/`token`). Response 200 with `TemporarySweepResponseDto`: `{ "deletedConversations": number, "deletedFiles": number }`. Errors: 401 without a session; 502 when listing fails. A failure on one item SHALL be logged and SHALL NOT stop the rest.

Example response: `{ "deletedConversations": 1, "deletedFiles": 3 }`.

#### Scenario: Stale items removed, fresh kept
- **WHEN** `.temporary/` holds a conversation updated 30 hours ago and one updated 10 minutes ago
- **THEN** the response reports `deletedConversations: 1` and only the fresh conversation remains

#### Scenario: Old file of a retained chat kept
- **WHEN** a conversation updated 10 minutes ago references `.temporary/3f2a9c1e/notes.pdf` uploaded 25 hours ago
- **THEN** `notes.pdf` still exists after the sweep

#### Scenario: Nothing to sweep
- **WHEN** `.temporary/` does not exist
- **THEN** the response is 200 with both counts 0
