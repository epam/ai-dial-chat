# conversation-publish-api Specification

## Purpose

Conversation publish and publish-history endpoints proxying DIAL Core's Publication API.

## Requirements

### Requirement: Publish endpoint proxies DIAL Core's Publication API for conversations

The backend SHALL expose `POST /api/v1/conversations/publish` in `apps/chat-api/src/conversations/` via a dedicated `ConversationPublishController` (`conversation-publish.controller.ts`, a sibling of `ConversationController` on the same `conversations` v1 path) and `ConversationPublishService` (`conversation-publish.service.ts`), following `apps/chat-api/AGENTS.md` (thin controller, `@ApiTags`/`@ApiOperation`/`@ApiResponse` per status code, Logger + ConfigService, validated DTOs).

Unlike `PublishController`'s catalog endpoint (which takes `entityType`/`entityId` as URL path segments), this endpoint takes the conversation path as a **query parameter**, matching every existing conversation endpoint (`GET`, `PUT`, `PATCH`, `duplicate`, `DELETE` on `ConversationController` all use `ConversationPathDto { path: string }` as a query param) — a conversation path contains `/` and is not representable as a single clean URL segment the way a pre-encoded catalog `entityId` is.

The service SHALL NOT persist publish records itself — DIAL Core's Publication API (`createPublication`) is the sole source of truth, identical in this respect to `apps/chat-api/src/publish/publish.service.ts`. Shared target-folder construction logic (`public/{folderPath}/` with trailing slash, `encodePlainDialResourcePath` segment-encoding — not the idempotent, pre-decoding `encodeDialResourcePath`, so a folder name containing a literal percent escape survives — stripping the `public/` prefix back off for responses) SHALL be extracted into `apps/chat-api/src/publish/publish-target.util.ts` and imported by both the existing `PublishService` and this new service — not duplicated.

Request:
```
POST /api/v1/conversations/publish?path=bucket-123%2Fmy-conversation-abc
Content-Type: application/json

{
  "folderPath": "Organization/Data Science/Shared chats",
  "author": "DIAL Team"
}
```
(`author` is optional; omitting it, or sending it blank, is equivalent to the pre-existing session-derived behavior. `rules` is optional too; a deployment without org units sends the panel's rules, for example `"rules": [{ "source": "role", "function": "CONTAIN", "targets": ["engineering"] }]`.)

Core call made by the service (via `DialClientService.client.createPublication`):
```json
{
  "name": "Q3 planning notes",
  "targetFolder": "public/Organization/Data Science/Shared chats/",
  "resources": [
    {
      "action": "ADD",
      "sourceUrl": "conversations/bucket-123/my-conversation-abc",
      "targetUrl": "conversations/public/Organization/Data Science/Shared chats/my-conversation-abc"
    }
  ],
  "displayAuthor": "DIAL Team"
}
```
`name` SHALL be the conversation's current title, re-fetched server-side via `ConversationService` at publish time (not accepted from the request body) so a stale or client-forged title cannot be sent to Core — see design.md's Open Questions for the rationale. `targetUrl`'s final segment SHALL be the conversation resource path's own last segment (its resource name), not its title, so the destination path stays stable across renames. `displayAuthor` SHALL be resolved by `ConversationPublishController.publish` through `resolveDisplayAuthor(author, claims)` (`apps/chat-api/src/common/utils/user-display-name.ts`, i.e. `author?.trim() || getUserDisplayName(claims)`) and passed as the existing single `author` string parameter to `ConversationPublishService.publish`, whose signature and its `displayAuthor: author` line SHALL remain unchanged — identical in shape to catalog publish (see `catalog-publish-api`). When the request has no `rules`, the `createPublication` body SHALL NOT contain a `rules` key, so DIAL Core leaves the target folder's existing publication rules untouched (the example above). When `rules` is defined, `ConversationPublishService.publish` SHALL add it to the body unchanged.

`folderPath` is validated with `class-validator` reusing `IsDialCorePath` (blocks `.`/`..` segments and absolute-path escapes, accepts every folder name DIAL Core accepts, such as `AI & Data`) exactly as `PublishCatalogEntityDto` does. `path` (the conversation path) reuses `ConversationPathDto`'s existing validation. `PublishConversationDto` SHALL declare an optional `rules?: PublishRuleDto[]` validated exactly as `PublishCatalogEntityDto.rules` (`@IsOptional`, `@IsArray`, `@ArrayMaxSize(20)`, `@ValidateNested({ each: true })`, `@Type(() => PublishRuleDto)`; see `catalog-publish-api`). While `features.orgUnitsEnabled` is enabled for the caller, `ConversationPublishController.publish` SHALL refuse a body whose `rules` is defined with 403 `ForbiddenException` before calling DIAL Core, evaluated through `FeatureFlagsService` with the same per-user context as catalog publish. `author` is validated exactly as in `PublishCatalogEntityDto`, through the shared constants in `apps/chat-api/src/publish/dto/publish-author.ts`: `@IsOptional()`, `@IsString()`, `@MaxLength(DISPLAY_AUTHOR_MAX_LENGTH)` (200), `@Matches(NO_CONTROL_CHARACTERS)` (`/^[^\p{Cc}]*$/u`).

Before creating the publication the service SHALL reject a conversation that still has a pending background-generated message (`findPendingBackgroundMessage`) with `ConflictException` (409, `PUBLISH_WHILE_GENERATING_MESSAGE`), because Core copies the stored file and the published copy would keep a `pending` message no viewer can resolve.

`author` SHALL NOT affect authorization or the recorded actor. Core continues to derive the publication's `author` from the caller's bearer token, and `PublishConversationResultDto.publishedBy` SHALL report the publication's display author, reading `publication.displayAuthor` before `publication.author` (`readPublicationDisplayAuthor`), exactly as catalog publish does.

Response (201):
```json
{
  "path": "conversations/bucket-123/my-conversation-abc",
  "folderPath": "Organization/Data Science/Shared chats",
  "publishedAt": "2026-07-15T10:00:00.000Z",
  "publishedBy": "Test User"
}
```
(`PublishConversationResultDto` — no `version`, no `entityType`/`entityId` pair, since there is exactly one resource kind and no version dimension. The response SHALL NOT echo back `author`, matching `catalog-publish-api`'s response contract.)

Generated-client impact: OpenAPI `operationId: publishConversation`; request DTO `PublishConversationDto` (optional `author?: string` and `rules?: PublishRuleDto[]`); response DTO `PublishConversationResultDto` (unchanged). Frontend caller: `apps/chat/src/server-api/conversation-publish.api.ts` thin wrapper using the normal (non-`Raw`) generated method, whose `publishConversation` helper SHALL take the author as a fourth positional parameter and omit the field from the request body when it is empty after trimming, and take `rules?: PublicationRule[]` as the next positional parameter after the author, mapped through `toPublishRuleDto` and omitted from the body when `undefined`. Because `author` and `rules` are optional, the regenerated client SHALL stay source-compatible with request literals that omit them.

Authorization: caller SHALL be authenticated (existing session guard). The service SHALL resolve the bucket exclusively from the authenticated session and SHALL never accept a bucket from the request. Consequently, a path that exists only in another user's bucket is indistinguishable from a missing path and returns 404, avoiding disclosure of another user's resources. Write access to `folderPath`, and the stored effect of `rules`, are enforced by DIAL Core itself when `createPublication` is called. A Core 403 SHALL map to `ForbiddenException` via `handleDialSdkError`/`mapDialHttpStatus`. This is unchanged by `author`.

#### Scenario: Successful publish
- **WHEN** an authenticated user with write access to the target folder submits a valid publish request for their own conversation
- **THEN** the service calls Core's `createPublication`, returns 201 with `PublishConversationResultDto`, and the entry becomes retrievable via the publish-history endpoint

#### Scenario: Publish targets the public bucket with the conversation's resource name, not its title
- **WHEN** `path` is `bucket-123/my-conversation-abc` and `folderPath` is `Organization/Data Science`
- **THEN** `targetFolder` sent to Core is `public/Organization/Data Science/` and `targetUrl` is `conversations/public/Organization/Data Science/my-conversation-abc`

#### Scenario: Custom author is forwarded to Core as displayAuthor
- **WHEN** an authenticated user publishes a conversation with `author: "DIAL Team"`
- **THEN** the `createPublication` body sent to Core carries `displayAuthor: "DIAL Team"` instead of the session-derived display name

#### Scenario: Request omitting author behaves exactly as before this change
- **WHEN** a request body has no `author` field at all, or sends it blank or whitespace-only
- **THEN** the controller passes `getUserDisplayName(claims)` to the service and Core receives exactly the `displayAuthor` it received before this change

#### Scenario: Invalid author payload is rejected with 400
- **WHEN** `author` exceeds 200 characters or contains a control character
- **THEN** the `ValidationPipe` rejects the request with 400 before reaching the service or Core

#### Scenario: Conversation not owned by the caller
- **WHEN** `path` does not resolve to a conversation in the caller's own bucket
- **THEN** the own-bucket Core lookup returns 404 and the service throws `NotFoundException` without disclosing whether the path exists in another bucket

#### Scenario: Publish while an answer is still generating
- **WHEN** the re-fetched conversation contains a pending background message
- **THEN** the service throws `ConflictException` (409) with `PUBLISH_WHILE_GENERATING_MESSAGE` and does not call `createPublication`

#### Scenario: Unknown conversation
- **WHEN** `path` does not correspond to an existing conversation
- **THEN** Core returns 404 and the service throws `NotFoundException` (404) via `handleDialSdkError`

#### Scenario: No write access to target folder
- **WHEN** the caller lacks write access to `folderPath`
- **THEN** Core returns 403 and the service throws `ForbiddenException` (403) via `handleDialSdkError`

#### Scenario: Invalid folder path
- **WHEN** `folderPath` fails `IsDialCorePath` validation (e.g. contains a `..` segment)
- **THEN** the request is rejected at the `ValidationPipe` with 400 before reaching the service or Core

#### Scenario: Upstream failure
- **WHEN** the Core `createPublication` call throws unexpectedly (network error, timeout)
- **THEN** the service logs the failure (message and stack, without request bodies or tokens) and throws `BadGatewayException`

#### Scenario: Core rejects the request with a structured error
- **WHEN** `createPublication` resolves with a structured error response (`result.error`), e.g. a 400 for an invalid destination
- **THEN** the service calls `mapDialHttpStatus` with `result.error` as `errorBody` and `extractDialErrorMessage(result.error)` as `upstreamMessage`, so the thrown exception's `message` is Core's own reason instead of a generic placeholder — matching `catalog-publish-api`'s equivalent behavior for `PublishService.publish`

#### Scenario: Core request without rules carries no rules key
- **WHEN** a valid conversation publish request without `rules` reaches `ConversationPublishService.publish`
- **THEN** the `createPublication` body has no `rules` key, and the folder's existing Core rules are unchanged

#### Scenario: Rules are forwarded while org units are disabled
- **WHEN** `features.orgUnitsEnabled` is disabled for the caller and the body includes `rules: [{ source: 'role', function: 'CONTAIN', targets: ['engineering'] }]`
- **THEN** the `createPublication` body carries exactly that `rules` array

#### Scenario: Rules are refused while org units are enabled
- **WHEN** `features.orgUnitsEnabled` is enabled for the caller and the body includes `rules` (any array, empty included)
- **THEN** the endpoint answers 403 and neither the conversation lookup nor `createPublication` is called

#### Scenario: Invalid rules are rejected with 400
- **WHEN** the body includes a rule with `function: 'MATCHES'`, an empty `source`, an empty `targets` array, or more than 20 rules
- **THEN** the `ValidationPipe` rejects it with 400 before reaching the service or Core

### Requirement: Publish history endpoint derives history from Core publications, scoped by conversation path

The backend SHALL expose `GET /api/v1/conversations/publish-history?path=<conversation-path>` returning every publication this conversation path has ever been published to, most recent first. It SHALL call Core's `getPublications` with the caller's own-bucket list scope (`{ url: "publications/{bucket}/" }`) and narrow the response to publications whose `resources[].sourceUrl` is `"conversations/{bucket}/{normalizedPath}"`, sharing every corrected helper with `PublishService.getPublishHistory` (see `catalog-publish-api`): the response shape is read through `toPublicationList`, so Core's `{ publications: [...] }` envelope no longer surfaces as a 503; and the narrowing goes through `resolvePublicationsForSource`, which re-reads each `APPROVED` candidate through `getPublication` because Core's list response carries publication metadata only and no `resources` array. Only `APPROVED` publications (or ones with no reported status) are re-read as candidates, and an `APPROVED` `DELETE` publication for the same target folder SHALL cancel every `ADD` created at or before it (the shared cancellation rule defined in `catalog-publish-api`). Each entry's `folderPath` SHALL have the `public/` prefix and trailing slash stripped, matching the existing `stripPublicTargetFolder` behavior.

A publication whose matching resource carries `action: 'DELETE'` SHALL be excluded from the result. Such a publication is a pending removal request, not a publication — including it would list the folder twice (once for the original ADD, once for the pending DELETE) and would read as "published here again". Until an administrator approves the removal the conversation genuinely is still published to that folder, so the folder SHALL continue to appear exactly once, from its ADD publication.

Response (200):
```json
[
  {
    "path": "conversations/bucket-123/my-conversation-abc",
    "folderPath": "Organization/Data Science/Shared chats",
    "publishedAt": "2026-07-15T10:00:00.000Z",
    "publishedBy": "Test User"
  }
]
```

Generated-client impact: OpenAPI `operationId: getConversationPublishHistory`; response DTO `PublishConversationResultDto[]`. Frontend caller: `apps/chat/src/server-api/conversation-publish.api.ts`, normal generated method.

Caching: cache key `conversation-publish-history:{sourceUrl}` (where `sourceUrl` is `conversations/{bucket}/{encodedPath}`), TTL 60 seconds via `withCachedDialRequest`, invalidated synchronously immediately after a successful publish **or unpublish** for the same `path` — same pattern as the catalog publish-history cache.

#### Scenario: History returned for a conversation with a prior publish
- **WHEN** a caller requests history for a conversation path that has been published before
- **THEN** the endpoint returns 200 with entries mapped from matching Core publications, ordered by `publishedAt` descending

#### Scenario: History returned for a never-published conversation
- **WHEN** a caller requests history for a conversation path that has never been published
- **THEN** the endpoint returns 200 with an empty array

#### Scenario: A pending removal does not duplicate or drop the folder
- **GIVEN** the conversation has an approved ADD publication and a pending DELETE publication for the same folder
- **WHEN** history is requested
- **THEN** the folder appears exactly once, sourced from the ADD publication

#### Scenario: Cache invalidation on new publish
- **WHEN** a publish request for a given conversation `path` succeeds
- **THEN** the next history request for that same `path` bypasses the stale cache entry and re-reads Core

#### Scenario: Cache invalidation on unpublish
- **WHEN** an unpublish request for a given conversation `path` succeeds
- **THEN** the next history request for that same `path` bypasses the stale cache entry and re-reads Core

#### Scenario: The list response carries no resources
- **GIVEN** Core's `getPublications` returns publications with `url`, `status` and `targetFolder` but no `resources` array
- **WHEN** history is requested for the conversation
- **THEN** each `APPROVED` publication is re-read through `getPublication` and the conversation's own publications are returned, rather than an empty array

#### Scenario: Upstream failure
- **WHEN** the Core `getPublications` call fails unexpectedly
- **THEN** the service throws `BadGatewayException` or `ServiceUnavailableException` (per `handleDialSdkError`)

#### Scenario: Core rejects the history request with a structured error
- **WHEN** `getPublications` resolves with a structured error response (`result.error`)
- **THEN** the service calls `mapDialHttpStatus` with `result.error` and `extractDialErrorMessage(result.error)`, so the thrown exception's `message` is Core's own reason instead of a generic placeholder

### Requirement: Shared publish-target utilities are extracted, not duplicated, between catalog and conversation publish services

`apps/chat-api/src/publish/publish-target.util.ts` SHALL export the pure functions currently private to `publish.service.ts` — the `public/{folderPath}/` target-folder builder, its inverse (stripping the prefix/trailing-slash back off), and the resource-type-prefix/resource-name extraction from a full DIAL resource path — with no behavior change to their existing catalog-publish call sites. The new conversation publish service SHALL import and reuse these same functions rather than re-implementing equivalent logic.

It SHALL additionally export `getPublishedTargetUrl(resourceTypePrefix, folderPath, resourceName)`, returning `{resourceTypePrefix}/{publicTargetFolder}{resourceName}` — the published copy's full path under `public/`. All four call sites that need this string SHALL go through it: catalog publish, catalog unpublish, conversation publish, conversation unpublish. The string SHALL NOT be assembled inline in any service.

This matters more for unpublish than for publish. A publish whose `targetUrl` is subtly wrong fails loudly, because Core has to create the resource at that path. A `DELETE` resource whose `targetUrl` does not match an existing published copy is a request to remove nothing — it can be accepted and approved while changing nothing observable. One shared derivation, unit-tested against the folder paths that stress it (the public root, names containing spaces and non-ASCII characters, and a nested skill grouping folder), is what keeps the two operations addressing the same path.

The published `targetUrl` SHALL be reconstructed from `folderPath` rather than read back from `Publication.resources[].targetUrl`, because the publish-history DTOs deliberately do not carry Core resource urls to the client.

#### Scenario: Catalog publish behavior is unchanged after extraction
- **WHEN** the existing catalog publish and publish-history tests run after `publish-target.util.ts` is extracted
- **THEN** all existing `catalog-publish-api` test scenarios continue to pass unmodified

#### Scenario: Publish and unpublish derive the same targetUrl
- **GIVEN** any `resourceTypePrefix`, `folderPath`, and `resourceName`
- **WHEN** the publish path and the unpublish path each build their `targetUrl`
- **THEN** both call `getPublishedTargetUrl` and produce identical strings

#### Scenario: Folder names needing encoding round-trip identically
- **WHEN** `folderPath` is `"test 14.04/Ünïcode"`
- **THEN** `getPublishedTargetUrl` percent-encodes each segment, and the resulting `targetUrl` is the same one the publish call for that folder produced

### Requirement: Publish request includes the conversation's attachment files

`POST /api/v1/conversations/publish` SHALL add the conversation's attachment files to the `resources` array it sends to DIAL Core as defined by the `conversation-published-attachments` capability, after the conversation resource. The request and response DTOs, the validation rules, the `displayAuthor` and `rules` handling and the publish-history behavior SHALL be unchanged: publish history is still matched on the conversation's own `sourceUrl`, so the additional file resources do not appear as separate publications. A publish that fails because an attachment is missing SHALL fail with HTTP 422, `code: conversationAttachmentMissing`, a message naming the missing files and a `missingFiles` array, documented in the endpoint's OpenAPI responses; a conversation whose attachments expand beyond the configured file maximum SHALL fail with HTTP 413 (also documented). No cache entry is invalidated on either failure.

Generated-client impact: no new `operationId`; `publishConversation` keeps its request and response DTOs. The 422 response is added to the endpoint's OpenAPI responses.

#### Scenario: Request body for a conversation with one attachment file

- **GIVEN** `path` is `bucket-123/my-chat` and the conversation references `files/bucket-123/docs/report.pdf`
- **WHEN** it is published to `Organization/Data Science`
- **THEN** the `createPublication` body contains the conversation `ADD` resource and an `ADD` resource with `sourceUrl: files/bucket-123/docs/report.pdf` and `targetUrl: files/public/Organization/Data Science/my-chat/bucket-123/docs/report.pdf`

#### Scenario: Publish history still lists one entry per folder

- **GIVEN** a conversation with attachment files was published to `Organization/Data Science`
- **WHEN** the publish history for the conversation is requested
- **THEN** the folder appears exactly once

#### Scenario: Missing attachment aborts the publish

- **WHEN** an individually referenced attachment file does not exist
- **THEN** the endpoint answers 422 with `code: conversationAttachmentMissing` and `createPublication` is not called

### Requirement: Publish is refused while any generation holds the conversation

`ConversationPublishService` (`apps/chat-api/src/conversations/conversation-publish.service.ts`) SHALL decide "still generating" with `findActiveGeneration` (`foreground-generation-lock`) rather than with `findPendingBackgroundMessage` alone. A conversation whose re-fetched stored version holds either of these SHALL be rejected with `ConflictException` (409, `PUBLISH_WHILE_GENERATING_MESSAGE`) before `createPublication` is called:

- a `pending` background message;
- a live `foregroundGeneration` marker.

Core copies the stored file, so a published copy would keep a marker no viewer can resolve.

An expired foreground marker SHALL NOT block publishing.

The response body and status are the ones the pending-background case already returns, so the frontend's existing publish-error notification shows the same "still being generated" message. No new string, i18n key or generated-client change.

#### Scenario: Publish while a foreground answer is generating

- **WHEN** the re-fetched conversation contains a live `foregroundGeneration` marker
- **THEN** the service throws `ConflictException` (409) with `PUBLISH_WHILE_GENERATING_MESSAGE` and does not call `createPublication`

#### Scenario: An expired marker does not block publishing

- **WHEN** the only marker in the re-fetched conversation is an expired `foregroundGeneration`
- **THEN** the publication is created as for a conversation without a marker
