# Spec Delta

## MODIFIED Requirements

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
