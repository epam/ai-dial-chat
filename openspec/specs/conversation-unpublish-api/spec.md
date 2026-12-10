# conversation-unpublish-api Specification

## Purpose
Backend endpoint `POST /api/v1/conversations/unpublish` that submits a DIAL Core `DELETE`-action publication request to remove an owned conversation from one published folder, pending administrator approval.

## Requirements

### Requirement: Conversation unpublish endpoint submits a DELETE-action publication

The backend SHALL expose `POST /api/v1/conversations/unpublish?path=<conversation-path>` in `apps/chat-api/src/conversations/` (`conversation-publish.controller.ts`, `conversation-publish.service.ts`, `dto/unpublish-conversation.dto.ts`, `dto/unpublish-conversation-result.dto.ts`), mirroring the existing `POST /api/v1/conversations/publish` shape: the conversation is addressed by the bucket-relative `path` query param (no `conversations/` prefix — the same convention rename/delete/duplicate use), and the body carries only `folderPath`.

The service SHALL call Core's `createPublication` through `DialClientService` with a single `DELETE` resource and persist nothing:

```json
{
  "name": "My conversation",
  "targetFolder": "public/Organization/Shared chats/",
  "resources": [
    {
      "action": "DELETE",
      "sourceUrl": "conversations/bucket-123/my-conversation-abc",
      "targetUrl": "conversations/public/Organization/Shared chats/my-conversation-abc"
    }
  ],
  "displayAuthor": "Test User"
}
```

`sourceUrl` SHALL be built from the caller's own session bucket and the encoded `path`, exactly as `ConversationPublishService.publish` builds it — never from a client-supplied resource url, and never resolved cross-bucket. Unpublish, like publish, has no shared-conversation case: the copy being removed was published from the caller's own bucket.

`name` SHALL be the conversation's current title, re-fetched server-side via `getConversation(bucket, encodedPath)` the same way publish fetches it, so the admin queue shows a readable title. When that fetch fails, the error SHALL be mapped through `handleDialSdkError` and no publication is created.

Response (200):
```json
{
  "path": "conversations/bucket-123/my-conversation-abc",
  "folderPath": "Organization/Shared chats",
  "requestedAt": "2026-08-13T10:00:00.000Z",
  "requestedBy": "Test User"
}
```

Generated-client impact: OpenAPI `operationId: unpublishConversation`; request DTO `UnpublishConversationDto`; response DTO `UnpublishConversationResultDto`. Frontend caller: a thin wrapper in `apps/chat/src/server-api/conversation-publish.api.ts`.

Authorization, error mapping, and logging discipline are identical to the catalog unpublish endpoint (see `catalog-unpublish-api`): authenticated session only, Core enforces folder write access, `mapDialHttpStatus` carries Core's own message, and no request body or token is ever logged.

Validation: `folderPath` SHALL carry `IsPublishFolderPath`, so `.`/`..` segments and absolute-path escapes are rejected before the value reaches Core. The `path` query param reuses the existing `ConversationPathDto` unchanged, which validates only `IsString` + `MinLength(1)` — it carries **no** path validator beyond that, because that DTO is shared with rename, delete, duplicate, and publish. A traversal-shaped `path` therefore reaches the service, exactly as it already does on the publish endpoint; what keeps the request own-bucket is that the service builds `sourceUrl` from the session `bucket` itself and never from a client-supplied resource url. Tightening the shared DTO is out of scope for this change — it would change five other endpoints' accepted input — and is recorded as a follow-up rather than assumed to be in place.

#### Scenario: Successful conversation unpublish request
- **WHEN** an authenticated user submits a valid unpublish request for a folder the conversation is published to
- **THEN** the service re-fetches the title, calls `createPublication` with one `DELETE` resource, and returns 200

#### Scenario: targetUrl matches what conversation publish sent
- **GIVEN** the conversation was published to `Organization/Shared chats`
- **WHEN** it is unpublished from that folder
- **THEN** the DELETE resource's `targetUrl` is character-for-character the `targetUrl` the publish call sent

#### Scenario: Title fetch failure aborts the request
- **WHEN** `getConversation` fails for the caller's own bucket and path
- **THEN** `handleDialSdkError` maps the failure, no `createPublication` call is made, and no cache entry is invalidated

#### Scenario: folderPath traversal is rejected
- **WHEN** `folderPath` fails `IsPublishFolderPath` validation
- **THEN** the `ValidationPipe` rejects the request with 400 before the service runs

#### Scenario: An empty conversation path is rejected
- **WHEN** the `path` query param is empty
- **THEN** `ConversationPathDto`'s `MinLength(1)` rejects the request with 400

### Requirement: A successful conversation unpublish request invalidates the publish-history cache

On success the service SHALL synchronously delete `conversation-publish-history:{sourceUrl}` — the same key `publish` invalidates — so the next history read re-queries Core.

#### Scenario: Next history read bypasses the stale cache
- **WHEN** an unpublish request for a conversation `path` succeeds
- **THEN** the next publish-history request for that path re-reads Core

### Requirement: Unpublish request also removes the published attachment files

`POST /api/v1/conversations/unpublish` SHALL add a `DELETE` resource for every file found under the conversation's published attachment namespace (see `conversation-published-attachments`) to the removal request, after the conversation `DELETE` resource. Each file `targetUrl` SHALL be taken from the live listing, not recomputed from the conversation, so only files that exist are named (Core rejects a `DELETE` of a target that does not exist). `sourceUrl`, authorization, error mapping, request and response shapes and cache invalidation SHALL be unchanged.

#### Scenario: Removal request contains the files

- **GIVEN** the published namespace of the conversation holds `reports/a.pdf` and `reports/sub/b.pdf`
- **WHEN** the conversation is unpublished
- **THEN** the `createPublication` body contains `DELETE` resources for the conversation and for both files

#### Scenario: Listing the namespace fails

- **WHEN** listing the published namespace fails
- **THEN** the endpoint maps the error through the existing DIAL error mapper and no removal request is created

### Requirement: An approver's conversation unpublish is approved in the same call

`POST /api/v1/conversations/unpublish` SHALL apply the same approval step as the catalog endpoint (`catalog-unpublish-api`, "An approver's unpublish is approved in the same call"): the same direct-approval rule (flag on, `folderPath` inside an org unit, Core approver rights; the chat administrator role does not count, and a plain public folder is only ever requested, even for an administrator), decided for the request's `folderPath`; the same `approvePublication` call with the new publication's url; and the same fallback to a `PENDING` request when approval fails or throws, logged as a warning without a token or body. A failed approval SHALL NOT fail the unpublish. A publication that `createPublication` already returned as `APPROVED` is `removed` without an approval call. When `createPublication` returns no parseable body, the outcome SHALL be `requested` without a read, because a published conversation is not a resource type the existence check can read.

The step SHALL share its implementation with the catalog endpoint, so the two endpoints cannot disagree on who may approve. The controller SHALL pass the whole session user to the service, because the rule needs the caller's roles, `sub` and flag context; the request shape does not change.

`UnpublishConversationResultDto` SHALL gain the required `outcome` field typed by the same `UnpublishOutcome` enum (`requested` / `removed`). Its other fields are unchanged.

Response (200), approver:
```json
{
  "path": "conversations/bucket-123/my-conversation-abc",
  "folderPath": "Organization/Shared chats",
  "requestedAt": "2026-12-04T10:00:00.000Z",
  "requestedBy": "Admin User",
  "outcome": "removed"
}
```

Generated-client impact: `unpublishConversation` keeps its operationId, request DTO and normal frontend wrapper (`apps/chat/src/server-api/conversation-publish.api.ts`); `UnpublishConversationResultDto` gains `outcome`.

The attachment files the request already removes (`conversation-unpublish-api`, "Unpublish request also removes the published attachment files") are part of the same publication and are removed by the same approval.

#### Scenario: Administrator removes their published conversation

- **GIVEN** the caller is an administrator
- **WHEN** they unpublish their conversation from `Organization/Shared chats`
- **THEN** `approvePublication` is called with the new publication's url and the response carries `outcome: "removed"`

#### Scenario: A non-approver still files a request

- **GIVEN** the caller has no approval rights for the folder
- **WHEN** they unpublish their conversation
- **THEN** `approvePublication` is not called and the response carries `outcome: "requested"`

#### Scenario: Core refuses the approval

- **WHEN** `approvePublication` answers 403 for a caller the chat counts as an administrator
- **THEN** the endpoint answers 200 with `outcome: "requested"` and logs a warning
