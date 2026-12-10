# catalog-unpublish-api Specification

## Purpose
The `POST /api/v1/catalog/{entityType}/{entityId}/unpublish` endpoint in `apps/chat-api/src/publish/`: it submits a `DELETE`-action publication request to DIAL Core for one published folder of a catalog entity, validates its inputs, maps Core failures, and invalidates the publish-history cache.

## Requirements

### Requirement: Unpublish endpoint submits a DELETE-action publication to DIAL Core

The backend SHALL expose `POST /api/v1/catalog/{entityType}/{entityId}/unpublish` in the existing `apps/chat-api/src/publish/` domain (`publish.controller.ts`, `publish.service.ts`, new `dto/unpublish-catalog-entity.dto.ts` and `dto/unpublish-result.dto.ts`), following `apps/chat-api/AGENTS.md` — thin controller, `@ApiOperation` plus one `@ApiResponse` per status code, `Logger` in the service, validated DTOs, typed HTTP exceptions.

The service SHALL NOT persist anything. It calls DIAL Core's `createPublication` through `DialClientService`, exactly as the publish endpoint does, with a single resource whose `action` is `DELETE` (an application also carries one per file published next to it, see "Unpublishing an application also removes the files published with it"):

Request:
```
POST /api/v1/catalog/toolset/toolsets%2Fbucket-123%2Ftool-abc123__1.2.0/unpublish
Content-Type: application/json

{
  "folderPath": "Organization/Data Science/Published models",
  "version": "1.2.0"
}
```

Core call:
```json
{
  "name": "tool-abc123 1.2.0",
  "targetFolder": "public/Organization/Data Science/Published models/",
  "resources": [
    {
      "action": "DELETE",
      "sourceUrl": "toolsets/bucket-123/tool-abc123__1.2.0",
      "targetUrl": "toolsets/public/Organization/Data Science/Published models/tool-abc123__1.2.0"
    }
  ],
  "displayAuthor": "Test User"
}
```

`sourceUrl`, `targetFolder`, and `targetUrl` SHALL be derived server-side, never taken from the request body. `sourceUrl` and `targetFolder` use the same helpers the publish endpoint uses (`encodeDialResourcePath(entityId)`, `getPublicTargetFolder`). `targetUrl` SHALL be the target of the entity's newest live publication in that folder — preferring one whose target carries the requested `version` when the folder holds several — read from the caller's publications; only when none can be read does it fall back to `getPublishedTargetUrl` with `getVersionedTargetResourceName`, the derivation publish uses. A folder can hold a copy whose version differs from the entity's current one, since a new version is published under its own name (see `catalog-publish-api`). `name` and `displayAuthor` are built exactly as publish builds them, so a DELETE request is legible in Core's admin queue next to the ADD request it reverses.

`rules` SHALL NOT be sent. Access rules govern who may see a published resource; a removal request grants nobody anything, and forwarding a rules array would imply otherwise.

Response (200):
```json
{
  "entityId": "toolsets/bucket-123/tool-abc123__1.2.0",
  "entityType": "toolset",
  "folderPath": "Organization/Data Science/Published models",
  "version": "1.2.0",
  "requestedAt": "2026-08-13T10:00:00.000Z",
  "requestedBy": "user@example.com"
}
```

`requestedAt`/`requestedBy` are read back from Core's `Publication` response (`createdAt`, and `displayAuthor` before `author` via `readPublicationDisplayAuthor`). Only when Core returns no parseable body does `requestedAt` fall back to the current server time and `requestedBy` to the caller's session display name, exactly as publish does. The field names deliberately differ from publish's `publishedAt`/`publishedBy`: this response describes a submitted request, not a completed removal.

Generated-client impact: OpenAPI `operationId: unpublishCatalogEntity`; request DTO `UnpublishCatalogEntityDto`; response DTO `UnpublishResultDto`. Frontend caller: a thin wrapper in `apps/chat/src/server-api/publish.api.ts` using the normal (non-`Raw`) generated method.

#### Scenario: Successful unpublish request
- **WHEN** an authenticated user submits a valid unpublish request for a folder the entity is published to
- **THEN** the service calls Core's `createPublication` with one `DELETE` resource and returns 200 with `UnpublishResultDto`

#### Scenario: targetUrl matches exactly what publish sent
- **GIVEN** the entity was published to `Organization/Data Science` by the publish endpoint
- **WHEN** it is unpublished from that same `folderPath`
- **THEN** the `targetUrl` in the DELETE resource is character-for-character the `targetUrl` the publish call sent, including percent-encoding of each folder segment

#### Scenario: Unpublishing from the public root
- **WHEN** `folderPath` is empty
- **THEN** `targetFolder` sent to Core is `public/` and `targetUrl` is `{resourceTypePrefix}/public/{name}`

#### Scenario: Access rules are never forwarded
- **WHEN** any unpublish request is submitted
- **THEN** the Core request body contains no `rules` field, regardless of what rules the original publication carried

### Requirement: Unpublishing an application also removes the files published with it

Publishing an application writes its uploaded icon to `files/public/{folder}/{published name}/{icon}` (`getPublishedApplicationFilesFolderUrl`), and a republish of the same version is refused by DIAL Core while that file exists. For an `application` the service SHALL therefore list the files that exist in that folder with `FilesListingService.expandFolderContents` and add one `DELETE` resource, carrying only a `targetUrl`, for each, after the application's own `DELETE`. `{published name}` is the last segment of the application's `targetUrl`, so publish and unpublish address the same folder.

The folder is listed in two cases: the entity id is the published copy itself (`applications/public/...`, which is what the Publish panel sends), because `canUnpublish` has then limited the caller to an administrator, an approver of that folder or that copy's publisher; or the entity id is the author's own and the caller's publication of it in that folder was found, because another author's application in the same folder can share the name. In every other case, and for every other entity type, the request is unchanged.

Listing is best-effort: a folder that does not exist yields no extra resources, and any other listing failure is logged as a warning without a token and the application is removed without its files. A failure here SHALL NOT fail the unpublish.

#### Scenario: The icon is removed with the application
- **GIVEN** an application published with an uploaded icon, unpublished through its published copy
- **WHEN** the unpublish request is submitted
- **THEN** the Core request holds a `DELETE` for the application and a `DELETE` for each file in `files/public/{folder}/{published name}/`

#### Scenario: Republish after unpublish is not refused
- **GIVEN** an application with an uploaded icon was published and unpublished
- **WHEN** the same version is published to the same folder again
- **THEN** the icon target no longer exists and the publish succeeds

#### Scenario: No files were published
- **WHEN** the folder does not exist
- **THEN** the request holds the application's `DELETE` alone

#### Scenario: Files cannot be listed
- **GIVEN** listing the folder fails with an error other than not found
- **WHEN** the application is unpublished
- **THEN** the application is removed without its files and a warning is logged

#### Scenario: Own url without a publication in the folder
- **GIVEN** the entity id is the author's own and no publication of it in the folder can be found
- **WHEN** the application is unpublished
- **THEN** no file is listed or deleted

#### Scenario: Other entity types are unchanged
- **WHEN** a toolset, prompt or skill is unpublished
- **THEN** no file is listed and the request holds the entity's `DELETE` alone

### Requirement: Unpublish is a request, not a completed removal

The endpoint SHALL represent the resource as removed only when the response carries `outcome: "removed"` (see "An approver's unpublish is approved in the same call"). For `outcome: "requested"`, Core holds a `PENDING` publication that an administrator approves; until then the published copy remains visible to everyone who could already see it.

The response SHALL NOT include any other field asserting removal (no `unpublishedAt`, no `status: "removed"`); `requestedAt`/`requestedBy` keep their names for both outcomes. The log line SHALL say which outcome happened, and the `@ApiOperation` `summary`/`description` SHALL state both paths: an approver's request is approved in the same call, anyone else's takes effect only after an administrator approves it. This reaches the generated client's documentation and any consumer reading the OpenAPI spec.

#### Scenario: Response describes a request

- **WHEN** an unpublish request by a caller who may not approve succeeds
- **THEN** the response contains `requestedAt`/`requestedBy`, `outcome: "requested"`, and no field claiming the entity is no longer published

#### Scenario: Response describes a removal

- **WHEN** an approver's unpublish is approved in the same call
- **THEN** the response contains `outcome: "removed"` and keeps `requestedAt`/`requestedBy`

#### Scenario: OpenAPI documents the approval step

- **WHEN** the OpenAPI spec is generated
- **THEN** the `unpublishCatalogEntity` operation's description states that an approver's request is approved in the same call and that anyone else's removal takes effect only after an administrator approves it

### Requirement: Unpublish request DTO validates its inputs

`UnpublishCatalogEntityDto` SHALL declare `folderPath` and `version` with `class-validator` decorators and Swagger metadata, mirroring `PublishCatalogEntityDto` field for field:

- `folderPath`: string, required, `@ApiProperty`, MAY be empty (the public root), validated with `IsPublishFolderPath` (`apps/chat-api/src/common/validators/publish-folder-path.validator.ts`) so `.`/`..` segments and absolute-path escapes are rejected before the value reaches Core, while a folder name DIAL Core accepts (for example `AI & Data`) is not.
- `version`: string, **optional** (`@ApiPropertyOptional` + `@IsOptional`), matching `PublishCatalogEntityDto.version`. It is not used to address the resource — `entityId` already does that — but when present it is echoed in the response and used in Core's request `name`, so the admin queue shows which version's publication is being reversed. When it is omitted, the service SHALL recover it from `entityId`'s own `{name}__{version}` suffix through `splitEntityNameAndVersion`, exactly as publish does, and SHALL fall back to the empty version for an unversioned resource.

`version` is optional because DIAL Core's Publication API has no version concept and unversioned Prompt and Skill resources have no version to send — the same reason `PublishCatalogEntityDto` made it optional. A required `version` here would make Prompt and Skill unpublishable through a route whose publish counterpart accepts them, and would force the frontend to invent a value.

`entityType` and `entityId` reuse the existing `CatalogEntityParamsDto`, unchanged, so the unpublish route accepts exactly the entity kinds the publish route accepts.

#### Scenario: Path traversal is rejected
- **WHEN** `folderPath` contains `..`
- **THEN** the global `ValidationPipe` rejects the request with 400 before the service or Core is reached

#### Scenario: Empty folderPath is accepted
- **WHEN** `folderPath` is the empty string
- **THEN** validation passes and the request targets the public root

#### Scenario: An unversioned prompt is unpublishable
- **WHEN** an unpublish request for a Prompt omits `version`
- **THEN** validation passes, the Core request `name` is the entity name with no trailing space, and the response echoes an empty `version`

#### Scenario: An omitted version is recovered from the entity id
- **GIVEN** `entityId` ends in `tool-abc123__1.2.0` and the request body carries no `version`
- **WHEN** the request is handled
- **THEN** the Core request `name` reads `tool-abc123 1.2.0` and the response's `version` is `1.2.0`
#### Scenario: Unknown entityType is rejected
- **WHEN** `entityType` is not a `CatalogEntityType` member
- **THEN** the request is rejected with 400 by `CatalogEntityParamsDto`'s `@IsEnum` validation

### Requirement: Unpublish authorization and error mapping match publish

The caller SHALL be authenticated by the existing session guard. When `entityId` is a public copy (`{type}/public/{folder…}/{name}`), the request's `folderPath` SHALL equal the copy's own decoded folder (`getResourceIdentityFolder`), for every caller, evaluated first and before any DIAL Core call: access is granted from the folder in `entityId`, so the removal must target that same folder, or a right in one unit could file a `DELETE` into another unit's queue. Otherwise the service SHALL throw `BadRequestException` (`folderPath does not match the published copy's folder`) and SHALL NOT call `createPublication`. Ids that are not public copies carry no folder and are not checked. In addition, before any DIAL Core write, the service SHALL evaluate `PublishService.canUnpublish` (see "Unpublish access is limited to administrators, approvers of the copy's folder and the copy's publisher") and, when it answers `false`, SHALL throw `ForbiddenException` with the generic message `You can only unpublish resources you published` and SHALL NOT call `createPublication`. The rejection is logged at `warn` naming the entity type and id only — no token, no request body, no claims.

This is a local check of *who may ask*, not a replacement for DIAL Core's own enforcement: Core still applies its folder write-access rules when `createPublication` runs, and approval stays Core's decision: chat-api approves only a caller it counts as an approver (see "An approver's unpublish is approved in the same call"), and anyone else's request still waits for an administrator in the Admin Panel. When the access check itself cannot complete (the publication list is unreadable), its mapped exception (`BadGatewayException` for a Core 5xx or a thrown SDK/network error) propagates and no publication is created.

Core failures of the `createPublication` call SHALL be mapped through the same helpers publish uses — `mapDialHttpStatus` with `extractDialErrorMessage(result.error)` whenever the response is not ok or carries `result.error`, so the client sees Core's own reason for statuses whose upstream text may be exposed (401/403/404 deliberately carry a generic message instead); a thrown SDK/network error SHALL be logged (stack only, never the request body) and surfaced as `BadGatewayException`.

| Outcome | Thrown exception |
|---|---|
| `entityId` is a public copy and `folderPath` is not its folder | `BadRequestException` (`folderPath does not match the published copy's folder`) |
| Caller is neither administrator, approver of the copy's folder nor publisher (local check) | `ForbiddenException` (`You can only unpublish resources you published`) |
| Access check cannot read the caller's publications | per `mapDialHttpStatus`, or `BadGatewayException` when thrown |
| Core 403 (no write access to the target folder) | `ForbiddenException` (generic message) |
| Core 404 (unknown entity or target) | `NotFoundException` (`Resource not found`) |
| other Core 4xx with a mapped status (400, 409, 413, 429, …) | per `mapDialHttpStatus`, carrying Core's message |
| Core 5xx | `BadGatewayException`, carrying Core's message |
| thrown SDK/network error (including unreachable / timeout) | `BadGatewayException` |

The controller's 400 `@ApiResponse` description SHALL also name a `folderPath` that is not the folder the published copy sits in. The controller's 403 `@ApiResponse` description SHALL read `Caller is neither an administrator, an approver of the folder of this copy nor its publisher, or lacks write access to the target folder`.

#### Scenario: Unauthenticated caller
- **WHEN** a request arrives without a valid session cookie
- **THEN** the session guard rejects it with 401 and no Core call is made

#### Scenario: Non-owner, non-admin is rejected before Core
- **GIVEN** the caller is not an administrator, the entity is not in their bucket, and none of their publications targets it
- **WHEN** they `POST` an unpublish request for it
- **THEN** the endpoint returns 403 with `You can only unpublish resources you published` and `createPublication` is never called

#### Scenario: Owner request reaches Core
- **GIVEN** the caller published the public copy
- **WHEN** they `POST` an unpublish request for it
- **THEN** `createPublication` is called with one `DELETE` resource and the endpoint returns 200

#### Scenario: Administrator request reaches Core
- **GIVEN** the caller is an administrator who did not publish the copy
- **WHEN** they `POST` an unpublish request for it
- **THEN** `createPublication` is called and the endpoint returns 200

#### Scenario: A folder that is not the copy's own is refused
- **GIVEN** the caller approves publications in the unit owning `Delivery`
- **WHEN** they `POST` an unpublish for `toolsets/public/Delivery/Teams/tool__1.0.0` with `folderPath: "Finance"`
- **THEN** the endpoint returns 400 and neither the access check's Core reads nor `createPublication` run

#### Scenario: The copy's own folder is accepted
- **WHEN** the request's `folderPath` equals the copy's decoded folder (`Data Science` for `toolsets/public/Data%20Science/tool__1.0.0`, `''` for a copy in the public root)
- **THEN** the request proceeds as before

#### Scenario: Caller lacks write access to the folder
- **GIVEN** the caller passes the local access check
- **WHEN** Core returns 403 for the `createPublication` call
- **THEN** the service throws `ForbiddenException` with its generic message, not Core's upstream text

#### Scenario: Core returns a structured error
- **WHEN** `createPublication` resolves with `result.error`
- **THEN** `mapDialHttpStatus` is called with `result.error` and `extractDialErrorMessage(result.error)`, so the thrown exception's message is Core's reason rather than a placeholder

#### Scenario: Failure logging omits the request body
- **WHEN** the Core call throws
- **THEN** the logged message names the entity and the error stack, and contains no access token and no request body

#### Scenario: A rejected request leaves the history cache intact
- **WHEN** the local access check rejects the request
- **THEN** `publish-history:{bucket}:{entityType}:{entityId}` is not deleted

### Requirement: A successful unpublish request invalidates the publish-history cache

On success the service SHALL synchronously delete the cache entry `publish-history:{bucket}:{entityType}:{entityId}` — the same key the publish endpoint invalidates — so the next history read re-queries Core rather than serving a snapshot taken before the DELETE publication existed.

#### Scenario: Next history read bypasses the stale cache
- **WHEN** an unpublish request for `{entityType}/{entityId}` succeeds
- **THEN** the next publish-history request for the same pair re-reads Core

#### Scenario: A failed unpublish leaves the cache intact
- **WHEN** the Core call fails
- **THEN** the cache entry is not deleted, since nothing about the entity's publication state changed

### Requirement: Unpublish access is limited to administrators, approvers of the copy's folder and the copy's publisher

`apps/chat-api` SHALL decide whether the caller may request removal of a catalog entity with one rule, `PublishService.canUnpublish(user, entityType, entityId)` in `apps/chat-api/src/publish/publish.service.ts`, used by both the unpublish endpoint and the access endpoint below. The caller may unpublish when **any** of these holds, checked in this order (later checks are skipped once one passes):

1. **Administrator** — the caller is an administrator by exactly the rule `GET /api/v1/auth/me` reports as `isAdmin`: the provider's configured `adminRoles` intersect the session's roles claim. That rule SHALL live in one provider, `AdminRoleService.isAdmin(user)` in `apps/chat-api/src/auth/admin-role.service.ts`, exported from `AuthModule`; `AuthController.getCurrentUser` SHALL call it instead of its own private copy, so the two answers cannot drift. A provider with no `adminRoles`, or an unknown `providerId`, yields `false`.
2. **Own resource** — `entityId` lives in the caller's own session bucket (`getResourceBucket(entityId) === bucket`). The bucket comes from the session only, never from the request.
3. **Approver of the copy's folder** — the entity is a public copy (`{type}/public/{folder…}/{name}`, its second segment is `public`) and the caller may approve publications into the copy's decoded folder path: `AdminRoleService.isAdmin`, or, only while `features.orgUnitsEnabled` is on for the caller, Core `hasAdminAccess` or `read` and `write` on `publications` in the org unit that owns the folder. That rule SHALL live in one public method, `UnpublishApprovalService.canApprove(user, folderPath)`, used by this check. It decides who may *ask*; whether the request is then approved in the same call is the stricter, separate rule of "An approver's unpublish is approved in the same call" (`canApproveDirectly`), which does not count the chat administrator role and needs the folder to lie inside an org unit. This check SHALL answer for **any** public copy in such a folder, not only the caller's own. A direct write into an org unit (#9952) records no publication and no author, so "own" cannot be checked for it, and DIAL Core already grants these callers the right: creating a `DELETE` needs read on the target, and approving it needs the unit's approval right. Narrowing it later is one more condition in `canUnpublish`. A rights listing that cannot be read, or org units off in Core, answers `false` here and the check falls through to the next one. A non-public id skips this check.
4. **Publisher of the public copy** — the caller's own publications (`getPublications` with `getPublicationsListScope(bucket)`, each `APPROVED` candidate re-read with `getPublication`, the same resolution publish history performs) contain a publishing (`ADD`/default-action) resource whose `targetUrl` equals `entityId` after percent-decoding, and no `APPROVED` `DELETE` for the same folder and `targetUrl` created at or after it cancels it (the cancellation rule `resolvePublicationsForSource` already applies). The matching helper SHALL live in `apps/chat-api/src/publish/publication.util.ts` as `publishesCopy(publications, copyUrl)`.

Ownership SHALL NOT be inferred from `displayAuthor`, `author`, or any other name field: `displayAuthor` is free text the publisher chooses (see `catalog-publish-api`). Group/team ownership is not modelled — DIAL Core records one publishing bucket per publication.

The decision SHALL be cached under `unpublish-access:{bucket}:{entityType}:{entityId}` for 60 seconds (only the publisher check is cached; the admin, own-resource and approver checks are always evaluated, and an approver answer is never written to or served from that cache: it rests on the org-unit listing, which `OrgUnitsService` already caches for 60 seconds per caller, so a cached refusal never hides a right the caller has since been given). There is no event-driven invalidation: an approval that changes ownership happens in DIAL Core's Admin Panel, which `chat-api` is not told about, so the TTL bounds staleness. The key carries the bucket, so one caller's answer is never served to another.

Failure is closed: when the publication list cannot be read (Core error, network error), the check SHALL throw the mapped exception (`mapDialHttpStatus` / `BadGatewayException`) rather than answer `true` or `false`, and no cache entry is written. An individual publication that cannot be re-read is dropped, as publish history already does; if that leaves no match the answer is `false`.

#### Scenario: Administrator may unpublish any copy
- **GIVEN** the session's roles claim contains one of the provider's `adminRoles`
- **WHEN** access is checked for any public copy
- **THEN** the answer is `true` and no `getPublications` call is made

#### Scenario: A unit approver may unpublish any copy in their unit
- **GIVEN** `features.orgUnitsEnabled` is on and the caller's role in the unit owning `Delivery` grants `read` and `write` on `publications`
- **WHEN** access is checked for `toolsets/public/Delivery/Teams/tool__1.0.0`, which the caller did not publish and no publication of theirs targets
- **THEN** the answer is `true`, `getPublications` is not called, and nothing is written to the `unpublish-access` cache

#### Scenario: The approver rule is off while the flag is off
- **GIVEN** `features.orgUnitsEnabled` is off for the caller, whose Core role would approve in the folder's unit
- **WHEN** access is checked for a public copy there
- **THEN** the org-unit listing is not read and the check falls through to the publisher lookup

#### Scenario: Approval rights in another unit do not count
- **GIVEN** the caller approves publications only in the unit owning `Finance`
- **WHEN** access is checked for a public copy in `Delivery/Teams`
- **THEN** the approver check answers `false` and the publisher lookup decides

#### Scenario: A parent unit does not cover a child unit with its own policy
- **GIVEN** the caller approves in the unit owning `Delivery`, and `Delivery/Teams` is a unit of its own that grants them only `read` on `publications`
- **WHEN** access is checked for a public copy in `Delivery/Teams`
- **THEN** the approver check answers `false`, while a copy in `Delivery/Other` answers `true`

#### Scenario: Core admin access approves while the flag is on
- **GIVEN** `features.orgUnitsEnabled` is on and Core reports full admin access for the caller
- **WHEN** access is checked for any public copy
- **THEN** the answer is `true`

#### Scenario: The rights cannot be read
- **GIVEN** the org-unit listing fails
- **WHEN** access is checked for a public copy
- **THEN** the approver check answers `false` and the publisher lookup decides

#### Scenario: Publisher may unpublish their own public copy
- **GIVEN** the caller's bucket holds an `APPROVED` publication whose `ADD` resource has `targetUrl: "applications/public/Org/my-app__1.0.0"`
- **WHEN** access is checked for `entityId: "applications/public/Org/my-app__1.0.0"`
- **THEN** the answer is `true`

#### Scenario: Another user's public copy is refused
- **GIVEN** the caller is not an administrator and none of their publications targets the copy
- **WHEN** access is checked for a public copy someone else published
- **THEN** the answer is `false`

#### Scenario: Percent-encoding does not defeat the match
- **GIVEN** the `ADD` resource's `targetUrl` is `applications/public/New%20Folder/my-app__1.0.0`
- **WHEN** access is checked for `applications/public/New Folder/my-app__1.0.0`
- **THEN** the answer is `true`

#### Scenario: An approved removal ends ownership of that copy
- **GIVEN** the caller's `ADD` of the copy is followed by an `APPROVED` `DELETE` of the same folder and `targetUrl`, with no later `ADD`
- **WHEN** access is checked for that copy
- **THEN** the answer is `false`

#### Scenario: A pending publish confers no ownership
- **GIVEN** the caller's only publication targeting the copy is `PENDING`
- **WHEN** access is checked
- **THEN** the answer is `false`

#### Scenario: A cached refusal does not hide an approver right
- **GIVEN** a `canUnpublish: false` answer is cached for the caller and the copy, and the caller now approves in the copy's folder
- **WHEN** access is checked
- **THEN** the answer is `true`

#### Scenario: Own-bucket entity needs no lookup
- **WHEN** access is checked for `toolsets/{caller-bucket}/tool-abc__1.0.0`
- **THEN** the answer is `true` and no `getPublications` call is made

#### Scenario: Display author is ignored
- **GIVEN** a publication of the copy from another bucket whose `displayAuthor` equals the caller's display name
- **WHEN** access is checked
- **THEN** the answer is `false`

#### Scenario: The publication list cannot be read
- **WHEN** `getPublications` fails with a 5xx
- **THEN** the check throws `BadGatewayException`, nothing is cached, and no `createPublication` call follows

#### Scenario: The answer is cached per caller
- **WHEN** the same caller checks the same entity twice within 60 seconds
- **THEN** `getPublications` is called once
- **WHEN** a different caller checks the same entity
- **THEN** their own lookup runs

#### Scenario: auth/me and the unpublish check agree on admin status
- **WHEN** a session is evaluated by `GET /api/v1/auth/me` and by the unpublish check
- **THEN** both read `AdminRoleService.isAdmin` and return the same administrator answer

### Requirement: Catalog unpublish access endpoint reports whether the caller may unpublish

The backend SHALL expose `GET /api/v1/catalog/{entityType}/{entityId}/unpublish-access` on `PublishController`, returning the result of `PublishService.canUnpublish` for the session user. Path params reuse `CatalogEntityParamsDto` unchanged. The endpoint makes no write and creates no publication.

Request:
```
GET /api/v1/catalog/application/applications%2Fpublic%2FOrg%2Fmy-app__1.0.0/unpublish-access
```

Response (200):
```json
{ "canUnpublish": true }
```

| Status | When |
|---|---|
| 200 | Always when the check completes — `canUnpublish: false` is a successful answer, not a 403 |
| 400 | Invalid `entityType` / `entityId` (`CatalogEntityParamsDto`) |
| 401 | No valid session (session guard) |
| 502 | Core returned an error for the publication list, or was unreachable |
| 503 | The session bucket could not be resolved because DIAL Core is unavailable (session authentication) |

Generated-client impact: OpenAPI `operationId: getCatalogUnpublishAccess`; no request body; response DTO `UnpublishAccessDto` (`apps/chat-api/src/publish/dto/unpublish-access.dto.ts`, a class with `@ApiProperty() canUnpublish: boolean`). The controller documents every status above with `@ApiResponse`. Frontend callers use the normal (non-`Raw`) generated method through a `getCatalogUnpublishAccess(entityType, entityId)` wrapper added to `createPublishApiClient` in `libs/chat-hooks/src/catalog/create-publish-api.ts` and re-exported from `apps/chat/src/server-api/publish.api.ts`.

#### Scenario: Owner asks
- **WHEN** the publisher of a public copy calls the endpoint
- **THEN** it returns 200 `{ "canUnpublish": true }`

#### Scenario: Unrelated user asks
- **WHEN** a non-admin who did not publish the copy calls the endpoint
- **THEN** it returns 200 `{ "canUnpublish": false }`

#### Scenario: Unknown entity type
- **WHEN** `entityType` is not a `CatalogEntityType` member
- **THEN** it returns 400 and no Core call is made

### Requirement: An approver's unpublish is approved in the same call

After `createPublication` succeeds, the service SHALL approve the new publication itself when the caller may directly approve into `folderPath` (the rule below), so the removal takes effect without the Admin Panel. The same rule applies to every catalog entity type the endpoint accepts, `project` included.

The approval step SHALL run only when all of these hold, in this order, and `UnpublishApprovalService.canApproveDirectly` is the one place that decides it:

1. **The flag.** `features.orgUnitsEnabled` is on for the caller, evaluated per caller exactly as `PublishRulesGate` (`apps/chat-api/src/publish/publish-rules.gate.ts`) evaluates it. While it is off, nothing is approved in the same call, for every caller including a chat administrator, and the org-unit listing is not read.
2. **The scope.** `folderPath` lies inside a listed org unit (`OrgUnitsService.isInsideOrgUnit`, backed by `findOwningOrgUnit`). A plain public folder, outside every unit, is never approved in the same call, even for an administrator: nothing can be published there directly either, so the removal stays a `PENDING` request for the Admin Panel (`outcome: requested`).
3. **Core's approver rights** (`OrgUnitsService.canApprovePublications`): the caller's org-unit listing reports full admin access (`adminAccess === 'FULL'`), or the org unit that owns `folderPath` grants the caller both `read` and `write` on the `publications` namespace. This is the backend counterpart of `canApprovePublicationsAt` (`libs/chat-shared/src/utils/org-unit.ts`), kept in `apps/chat-api/src/org-units/org-unit-rights.util.ts` and pinned by tests that mirror the frontend cases. A parent unit's grants do not extend to a child unit.

The chat administrator role (`AdminRoleService.isAdmin`) is deliberately not a clause of this rule: DIAL Core is the authority on approval, so a chat administrator with no approver rights in Core would only reach a refused `approvePublication`, and the client (`canUnpublishDirectly`) could not promise a removal for them. The same table of cases runs against the server and the client rule so the two cannot drift. The rule of who may *ask* (`canUnpublish`, `UnpublishApprovalService.canApprove`) is separate and unchanged: it still counts the chat administrator.

The listing is read through the existing `org-units:list:{userSub}` cache (`OrgUnitsService.listOrgUnits`, 60 s TTL, no event invalidation); this change adds no cache. The flag, Core having org units off (it answers 404) and an unreadable listing all answer "no".

Approval SHALL call Core's `approvePublication` through `DialClientService` with body `{ "url": <the url of the publication createPublication returned> }`. DIAL Core stays the authority:

| Situation | `outcome` | Log |
| --- | --- | --- |
| `createPublication` returned a publication whose `status` is already `APPROVED` | `removed`, with no `approvePublication` call and no read, whoever the caller is | `debug` |
| Caller is not an approver | `requested`, with no `approvePublication` call and no read of the published copy | none (as today) |
| `approvePublication` returns a publication with `status: "APPROVED"` | `removed` | `debug` |
| `approvePublication` returns another status, an error status (403 when Core disagrees with the chat about admin rights, 4xx, 5xx), or throws | `requested` | `warn` naming the entity and the status; never a token, request body or claims |
| Caller is an approver, and `createPublication` returned no parseable body (no url to approve), and a read of the published copy (`targetUrl`) succeeds and finds nothing | `removed` | none |
| Caller is an approver, and `createPublication` returned no parseable body, and the copy is found, the read fails, or the type has no readable resource (`model`) | `requested` | `warn` only when the read fails |

A failed approval or a failed read SHALL NOT fail the unpublish: the endpoint still answers 200 with the `PENDING` request, exactly as before this change. A publication that is already `APPROVED` in the response needs no approval, so it is reported as `removed` without a second call. The existence read applies only to an approver: without a body nothing else tells whether Core approved the publication on its own, but for anyone else a 404 on their own token may mean "cannot see" rather than "gone", so they get `requested` without a read. A failed read SHALL count as "still there", never as "removed".

The response (`UnpublishResultDto`) SHALL gain one required field, `outcome`, typed by the string enum `UnpublishOutcome` with members `Requested = 'requested'` and `Removed = 'removed'` and exported as an OpenAPI enum schema. All existing fields stay as they are.

Response (200), approver:
```json
{
  "entityId": "toolsets/public/Organization/Data Science/Published models/tool-abc123__1.2.0",
  "entityType": "toolset",
  "folderPath": "Organization/Data Science/Published models",
  "version": "1.2.0",
  "requestedAt": "2026-12-04T10:00:00.000Z",
  "requestedBy": "Admin User",
  "outcome": "removed"
}
```

On `removed` the service SHALL also clear, for the caller only:

| Cache | Cleared for |
| --- | --- |
| `unpublish-access:{bucket}:{entityType}:{entityId}` | every type |
| the applications list key and `deployments:list:{userSub}` with its `:interface:*` keys | `application` |
| `toolsets:list:{userSub}` | `toolset` |
| `deployments:list:{userSub}` with its `:interface:*` keys, and `models:list:{userSub}` | `model` |

This is in addition to the publish-history and bucket-publication caches it already clears. Prompts, skills and projects keep no list cache. Other users' list caches are not cleared and expire with their TTL, as after a revoked share.

Generated-client impact: `unpublishCatalogEntity` keeps its operationId, request DTO and normal (non-`Raw`) frontend wrapper; `UnpublishResultDto` gains `outcome` and the client gains the `UnpublishOutcome` enum. Run `npm run openapi` and `npm run openapi:check`.

#### Scenario: Administrator unpublish is approved

- **GIVEN** the caller is an administrator and `createPublication` returns a publication with a url
- **WHEN** they unpublish a toolset
- **THEN** `approvePublication` is called with that url, Core returns `status: "APPROVED"`, and the response carries `outcome: "removed"`

#### Scenario: Org-unit approver unpublish is approved

- **GIVEN** a non-administrator whose role in the unit owning `Delivery/Teams` grants `read` and `write` on `publications`
- **WHEN** they unpublish a copy from `Delivery/Teams/Agents`
- **THEN** `approvePublication` is called and the response carries `outcome: "removed"`

#### Scenario: Approval rights in another unit do not count

- **GIVEN** the caller approves publications only in the unit owning `Delivery`
- **WHEN** they unpublish a copy they published into `Finance/Reports`
- **THEN** `approvePublication` is not called and the response carries `outcome: "requested"`

#### Scenario: Publisher without approval rights gets a request

- **GIVEN** the caller published the copy and is neither an administrator nor an approver of the folder
- **WHEN** they unpublish it
- **THEN** `approvePublication` is not called and the response carries `outcome: "requested"`

#### Scenario: Core refuses the approval

- **GIVEN** the chat counts the caller as an administrator
- **WHEN** `approvePublication` answers 403
- **THEN** the endpoint answers 200 with `outcome: "requested"`, the publication stays `PENDING`, and a warning without a token or body is logged

#### Scenario: Approval throws

- **WHEN** the `approvePublication` call throws a network error
- **THEN** the endpoint answers 200 with `outcome: "requested"` and logs a warning

#### Scenario: Core already approved the publication

- **GIVEN** `createPublication` returns a publication with `status: "APPROVED"`
- **WHEN** the outcome is decided, for an approver or not
- **THEN** the response carries `outcome: "removed"`, and neither `approvePublication` nor a read of the copy is attempted

#### Scenario: No body and a non-approver

- **GIVEN** `createPublication` succeeds with no parseable body and the caller is not an approver
- **WHEN** the outcome is decided
- **THEN** no read of the published copy is attempted and the response carries `outcome: "requested"`

#### Scenario: No body and the copy is gone

- **GIVEN** `createPublication` succeeds with no parseable body and the caller is an approver
- **WHEN** the published copy no longer exists
- **THEN** the response carries `outcome: "removed"` and `approvePublication` is not called

#### Scenario: No body and the copy is still there

- **GIVEN** `createPublication` succeeds with no parseable body and the caller is an approver
- **WHEN** the published copy still exists
- **THEN** the response carries `outcome: "requested"`

#### Scenario: No body and the read fails

- **GIVEN** `createPublication` succeeds with no parseable body and the caller is an approver
- **WHEN** the read of the published copy fails with a 5xx or a network error
- **THEN** the response carries `outcome: "requested"` and a warning is logged

#### Scenario: No body for a model

- **GIVEN** `createPublication` succeeds with no parseable body for a `model`, and the caller is an approver
- **WHEN** the outcome is decided
- **THEN** no read is attempted and the response carries `outcome: "requested"`

#### Scenario: Org units are off in Core

- **GIVEN** Core answers 404 for the org-unit listing and the caller is not a chat administrator
- **WHEN** they unpublish
- **THEN** `approvePublication` is not called and the response carries `outcome: "requested"`

#### Scenario: The org-units flag is off in the chat

- **GIVEN** `features.orgUnitsEnabled` is off for the caller, who approves publications in the folder's unit in Core, or is a chat administrator, and the folder lies in a unit Core lists
- **WHEN** they unpublish
- **THEN** the org-unit listing is not read, `approvePublication` is not called, and the response carries `outcome: "requested"`

#### Scenario: A chat administrator without approver rights in Core
- **GIVEN** `features.orgUnitsEnabled` is on, the caller is a chat administrator, the folder lies inside a unit, and the caller has neither Core admin access nor `publications` read and write there
- **WHEN** they unpublish
- **THEN** `approvePublication` is not called and the response carries `outcome: "requested"`

#### Scenario: Removal clears the caller's caches

- **WHEN** the unpublish of an application ends with `outcome: "removed"`
- **THEN** `unpublish-access:{bucket}:application:{entityId}`, the publish-history entry, the caller's applications list and `deployments:list:{userSub}` are deleted, and no other user's list cache is touched
