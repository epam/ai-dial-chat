# Tasks

## 1. Repair endpoint

- [x] 1.1 Add `POST /api/v1/toolsets/{toolsetName}/repair` in `apps/chat-api/src/toolsets/toolsets.controller.ts` and `repairToolset` in `apps/chat-api/src/toolsets/auth/toolsets-auth.service.ts`: 400 for a toolset without a bucket, 424 passed through, caches invalidated. Regenerate `libs/chat-api-client`. Verification: the toolsets auth service, controller and facade specs.

## 2. Who may repair

- [x] 2.1 Add `canRepairToolset` to `libs/chat-hooks/src/catalog/catalog-derivations.ts` and set `credentials.isRepairable` in `mapToolsetToCatalogItem` and `mapToolsetCredentials`. Verification: `catalog-derivations.spec.ts` and both mapper specs.
- [x] 2.2 Let a user the host lets edit a public toolset in place (`canEditPublicToolset`, an org-unit editor) repair it while it is not signed in at the global level, in both mappers and in `useCatalogItemDetails`. Verification: the same specs, with org-unit editor cases for both global states.

## 3. Catalog UI

- [x] 3.1 Add the Manage-menu "Repair" entry and `DetailsConfirmationKind.Repair` in `libs/catalog`. Verification: `Header.repair.spec.tsx` and `DetailsPanel.repair.spec.tsx`.
- [x] 3.2 Refresh the details after a successful repair only, until neither level reads as signed in; `handleRepair` in `useCatalogToolsetCredentials` takes one `repair` group, rejects after notifying a failed repair and does not report a failed refetch as a failed repair. Verification: `Catalog.spec.tsx` and `useCatalogToolsetCredentials.spec.ts`.

## 4. Host wiring and copy

- [x] 4.1 Wire `repairToolset` and the `catalog.details.repair.*` copy in `apps/chat/src/components/CatalogView/CatalogView.tsx`. Verification: typecheck of `@epam/chat`.
- [x] 4.2 Describe accurately whose credentials a repair clears in the READMEs, the OpenAPI description and JSDoc. Verification: `npm run validate:docs`.
