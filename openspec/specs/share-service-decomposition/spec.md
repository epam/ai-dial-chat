# Spec: share-service-decomposition

## Purpose

Backend decomposition of the monolithic `ShareService` (`apps/chat-api/src/share/share.service.ts`) into focused injectable services plus a thin facade, mirroring the earlier `ConversationService`, `FilesService`, and `DeploymentsService`/`ToolsetsService` splits, so invitation issuance/acceptance and post-grant share management each live in their own testable service while the observable REST contract and cache-invalidation behavior stay unchanged.

## Requirements

### Requirement: Share domain service ownership map
The share domain SHALL be decomposed into two focused injectable services plus a facade, each owning a disjoint set of responsibilities. Collecting what an item's share link grants besides the item belongs to a third collaborator, the dependency collector, which `ShareInvitationService` calls.

- `ShareInvitationService` (`invitation/share-invitation.service.ts`) SHALL own `createShareLink`, `acceptInvitation`, and their supporting private helpers (`extractInvitationId`, `buildInvitationUrl`, `peekInvitationExpiry`, `resolveSharedItemSummary`, `throwInvitationNotFound`). It SHALL call the dependency collector (`dependencies/share-dependency-collector.service.ts`) for the related resources of an application or a conversation, and SHALL NOT itself read them.
- The dependency collector SHALL own the former `getRelatedResourceUrls`, `getConversationRelatedResourceUrls` and `getApplicationRelatedResourceUrls` behavior and return one plan: the resources to grant, the `shared` and `notShared` lists and `isComplete`.
- `ShareManagementService` (`management/share-management.service.ts`) SHALL own `discardShared`, `getRecipientsCount`, `revokeShared`, and their supporting private helper (`isSharedWithCaller`).
- `ShareService` SHALL act as a facade that delegates every public method to exactly one of the two services above, and SHALL NOT contain business logic beyond delegation.
- The module-level pure helpers (exported: `resolveResourceKind`, `toShareResourceUrl`, `toPublicItemId`, `getInvitationRoutePath`, `isAlreadyOwnedError`, `isAcceptedUsersLimitError`, `getSharedConversationTitle`, `collectConversationResourceUrls`, `collectApplicationPromptResourceUrls`, `deriveExpiresInDays`, and the `CONVERSATION_RESOURCE_PREFIX`/`FILE_RESOURCE_PREFIX` constants; module-private: `collectAttachmentResourceUrls`) SHALL live in a shared `utils/share-resource.util.ts` module that depends on no injectable service (only pure utilities and SDK types) and is importable by both services and the collector.

#### Scenario: Facade delegates an invitation call
- **WHEN** `ShareController` calls `ShareService.createShareLink(...)` or `ShareService.acceptInvitation(...)`
- **THEN** the facade delegates to the matching `ShareInvitationService` method and returns its result unchanged

#### Scenario: Facade delegates a management call
- **WHEN** `ShareController` calls `ShareService.discardShared(...)`, `ShareService.getRecipientsCount(...)`, or `ShareService.revokeShared(...)`
- **THEN** the facade delegates to the matching `ShareManagementService` method and returns its result unchanged

#### Scenario: Shared resource helpers have no service dependency
- **WHEN** `ShareInvitationService` or `ShareManagementService` needs `resolveResourceKind` or `toShareResourceUrl`
- **THEN** it imports the function from `utils/share-resource.util.ts` rather than depending on the other sub-service or duplicating the logic

#### Scenario: Related resources come from the collector
- **WHEN** `ShareInvitationService.createShareLink` handles an application or a conversation
- **THEN** it obtains the resources to grant and the dependency lists from the dependency collector and builds the DIAL Core request and the answer from that one plan

### Requirement: Behavior equivalence across the split
The decomposition SHALL NOT change any observable REST contract: request/response shapes, status codes, error mapping (including the `discardShared`/`revokeShared` `400`→`404` not-found translation and the `acceptInvitation` already-owned no-op detection), cache invalidation, and structured log fields SHALL remain identical to the pre-split `ShareService` behavior.

#### Scenario: Identical REST response after extraction
- **WHEN** a client calls `POST /api/v1/share`, `GET /api/v1/share/invitations/{invitationId}`, `POST /api/v1/share/discard`, `GET /api/v1/share/recipients`, or `POST /api/v1/share/revoke` before and after the service split
- **THEN** the response body, status code, and headers are identical for the same underlying DIAL Core state

#### Scenario: Pre-flight shared-state check preserved
- **WHEN** `ShareManagementService.discardShared` is called for a resource not shared with the caller
- **THEN** it still performs the `isSharedWithCaller` read before calling DIAL Core's `discardSharedResources`, and still throws `ForbiddenException` in the same case the pre-split `ShareService` did

#### Scenario: Post-accept cache invalidation preserved
- **WHEN** `ShareInvitationService.acceptInvitation` completes successfully
- **THEN** it still invalidates the deployments and toolsets list caches for the accepting user, exactly as the pre-split `ShareService` did

#### Scenario: Post-management cache invalidation preserved
- **WHEN** `ShareManagementService.discardShared` or `ShareManagementService.revokeShared` completes successfully
- **THEN** it still invalidates the deployments and toolsets list caches for the affected user, exactly as the pre-split `ShareService` did

### Requirement: getInvitationRoutePath routes project invitations to the project landing route

`getInvitationRoutePath(itemId)` in `apps/chat-api/src/share/utils/share-resource.util.ts` SHALL return:

- `/projects/shared` for an id starting with `projects/`;
- `/conversations/shared` for an id starting with `conversations/`;
- `/catalog/shared` otherwise.

The project route path is a module constant next to `CATALOG_SHARE_INVITATION_ROUTE_PATH` and `CONVERSATION_SHARE_INVITATION_ROUTE_PATH`. Its JSDoc names `ROUTES.ProjectSharedInvitation` as the frontend route it must match. The helper stays pure, with no injectable dependency, as this capability requires.

#### Scenario: Project share link

- **WHEN** a share link is created for `projects/a1b2c3/q4-launch`
- **THEN** the returned link's path is `/projects/shared/{invitationId}`

#### Scenario: Other kinds are unchanged

- **WHEN** a share link is created for `skills/a1b2c3/helper`
- **THEN** the link's path is `/catalog/shared/{invitationId}`

### Requirement: Share invitation service specs are organized per concern

The cases of `ShareInvitationService` SHALL live in per-concern spec files in `apps/chat-api/src/share/invitation/tests/`:

| File | Describe blocks |
| --- | --- |
| `share-invitation.create-link.spec.ts` | `createShareLink`, `createShareLink — invitation expiry` |
| `share-invitation.attached-prompts.spec.ts` | `createShareLink — application attached prompts` |
| `share-invitation.accept.spec.ts` | `acceptInvitation` |

Each file SHALL wrap its blocks in `describe('ShareInvitationService', …)` with the outer `beforeEach`, so full test names are unchanged.

`share-invitation.fixtures.ts` SHALL hold the service factory and the response helpers. Every function it exports SHALL declare its return type.

Splitting SHALL NOT drop, rename or weaken a case.

#### Scenario: Each file passes alone

- **WHEN** any one of the three files runs on its own
- **THEN** all of its cases pass
