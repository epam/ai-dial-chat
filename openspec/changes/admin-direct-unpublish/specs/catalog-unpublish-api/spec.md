# Spec Delta

## ADDED Requirements

### Requirement: An approver's unpublish is approved in the same call

After `createPublication` succeeds, the service SHALL approve the new publication itself when the caller may approve publications into `folderPath`, so the removal takes effect without the Admin Panel. The same rule applies to every catalog entity type the endpoint accepts, `project` included.

The caller may approve when **any** of these holds:

1. **Chat administrator.** `AdminRoleService.isAdmin(user)` (`apps/chat-api/src/auth/admin-role.service.ts`), the rule `/auth/me` reports as `isAdmin`.
2. **DIAL Core administrator**, only while `features.orgUnitsEnabled` is on for the caller. The caller's org-unit listing reports full admin access (`OrgUnitsService`, `adminAccess === 'FULL'`, `apps/chat-api/src/org-units/org-units.service.ts`).
3. **Org-unit approver**, only while `features.orgUnitsEnabled` is on for the caller. The org unit that owns `folderPath` grants the caller both `read` and `write` on the `publications` namespace. This is the backend counterpart of `canApprovePublicationsAt` (`libs/chat-shared/src/utils/org-unit.ts`), kept in `apps/chat-api/src/org-units/org-unit-rights.util.ts` and pinned by tests that mirror the frontend cases. A parent unit's grants do not extend to a child unit, and a folder under no unit gives a non-administrator nothing.

The flag SHALL be evaluated per caller exactly as `PublishRulesGate` (`apps/chat-api/src/publish/publish-rules.gate.ts`) evaluates it. Checks 2 and 3 SHALL answer "no" while the flag is off for the caller, while Core has org units off (it answers 404), and while the listing cannot be read. Only check 1 then applies, which is the same rule the client uses to choose the copy (see `catalog-unpublish-flow`). The listing is read through the existing `org-units:list:{userSub}` cache (`OrgUnitsService.listOrgUnits`, 60 s TTL, no event invalidation); this change adds no cache.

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

- **GIVEN** `features.orgUnitsEnabled` is off for the caller, who approves publications in the folder's unit in Core and is not a chat administrator
- **WHEN** they unpublish
- **THEN** the org-unit listing is not read, `approvePublication` is not called, and the response carries `outcome: "requested"`

#### Scenario: Removal clears the caller's caches

- **WHEN** the unpublish of an application ends with `outcome: "removed"`
- **THEN** `unpublish-access:{bucket}:application:{entityId}`, the publish-history entry, the caller's applications list and `deployments:list:{userSub}` are deleted, and no other user's list cache is touched

## MODIFIED Requirements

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

### Requirement: Unpublish authorization and error mapping match publish

The caller SHALL be authenticated by the existing session guard. In addition, before any DIAL Core write, the service SHALL evaluate `PublishService.canUnpublish` (see "Unpublish access is limited to administrators and the copy's publisher") and, when it answers `false`, SHALL throw `ForbiddenException` with the generic message `You can only unpublish resources you published` and SHALL NOT call `createPublication`. The rejection is logged at `warn` naming the entity type and id only — no token, no request body, no claims.

This is a local check of *who may ask*, not a replacement for DIAL Core's own enforcement: Core still applies its folder write-access rules when `createPublication` runs, and approval stays Core's decision: chat-api approves only a caller it counts as an approver (see "An approver's unpublish is approved in the same call"), and anyone else's request still waits for an administrator in the Admin Panel. When the access check itself cannot complete (the publication list is unreadable), its mapped exception (`BadGatewayException` for a Core 5xx or a thrown SDK/network error) propagates and no publication is created.

Core failures of the `createPublication` call SHALL be mapped through the same helpers publish uses — `mapDialHttpStatus` with `extractDialErrorMessage(result.error)` whenever the response is not ok or carries `result.error`, so the client sees Core's own reason for statuses whose upstream text may be exposed (401/403/404 deliberately carry a generic message instead); a thrown SDK/network error SHALL be logged (stack only, never the request body) and surfaced as `BadGatewayException`.

| Outcome | Thrown exception |
|---|---|
| Caller is neither administrator nor publisher (local check) | `ForbiddenException` (`You can only unpublish resources you published`) |
| Access check cannot read the caller's publications | per `mapDialHttpStatus`, or `BadGatewayException` when thrown |
| Core 403 (no write access to the target folder) | `ForbiddenException` (generic message) |
| Core 404 (unknown entity or target) | `NotFoundException` (`Resource not found`) |
| other Core 4xx with a mapped status (400, 409, 413, 429, …) | per `mapDialHttpStatus`, carrying Core's message |
| Core 5xx | `BadGatewayException`, carrying Core's message |
| thrown SDK/network error (including unreachable / timeout) | `BadGatewayException` |

The controller's 403 `@ApiResponse` description SHALL read `Caller is neither an administrator nor the publisher of this copy, or lacks write access to the target folder`.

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
