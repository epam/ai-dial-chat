## MODIFIED Requirements

### Requirement: Tests — backend and catalog revoke flow

`apps/chat-api/src/share/management/tests/share-management.service.spec.ts`, `apps/chat-api/src/share/tests/share.controller.spec.ts`, and `apps/chat-api/src/share/tests/catalog-resource-path.validator.spec.ts` (the `itemId` rules of `IsCatalogResourcePath` and their wiring into `RevokeSharedAccessDto`; with `share.service.spec.ts` covering only facade delegation) SHALL together cover: a successful revoke (correct Core body, both caches invalidated, `{ success: true }`); no `getSharedResources` call being made; each mapped status (400→404, 401, 403, 404, 429, 5xx→502, network→503); a 403 for an `itemId` outside the caller's bucket with no DIAL Core call; DTO rejection of a malformed, empty, over-length, traversal-containing, and wrong-resource-type `itemId`; the unauthenticated case; and, newly, a successful revoke for a `skills/{bucket}/{path}` `itemId` alongside a malformed `skills/...` `itemId` rejection.

`libs/catalog/src/components/Details/Header/tests/Header.revoke-access.spec.tsx` (entry visibility) and `libs/catalog/src/components/Details/tests/DetailsPanel.confirmation.spec.tsx` (the confirmation flow) SHALL cover: entry visibility for owned vs shared-with-me vs callback-absent items; clicking opens the confirmation without invoking the callback; confirming calls `onRevokeShare` exactly once with the panel staying open on success; a rejection returns to the details content with the panel still open; and a second rapid confirm click not double-invoking the callback. These cases are entity-type-agnostic and SHALL be exercised with a `Skill` fixture alongside the existing `Application`/`Toolset` fixtures.

`apps/chat/src/hooks/useCatalogSharing/tests/useCatalogSharing.spec.ts` SHALL cover the success path (one API call, success notification, no refetch, selection untouched) and the failure path (error notification with trace id, rejection re-thrown), for `Skill` and `Prompt` items in addition to the default case, `handleFetchRecipientsCount` resolving and propagating a failure, and `isRevokeShareVisible` returning `true`; `apps/chat/src/components/CatalogView/tests/CatalogView.spec.tsx` covers the action being offered from the rendered catalog.

Tests SHALL query by role, label, and text — no implementation-specific selectors and no `data-testid`.

#### Scenario: Test suites cover the full success and failure matrix including skills

- **WHEN** the backend, lib, and `useCatalogSharing`/`CatalogView` suites are run
- **THEN** every scenario listed above passes, including the newly added skill-specific cases
