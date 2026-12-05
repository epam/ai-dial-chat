Slicing strategy: **risk-first, then vertical**. The publish wiring (slice 1) has the most hook-order and dependency coupling, so it goes first; labels (slice 2) and the edit/credentials adapters (slice 3) are mechanical and independent of each other. Each slice moves code verbatim, leaves `CatalogView.spec.tsx` and `CatalogView.publish.spec.tsx` unmodified and green, and is one commit. Run every verification through the `lean-verification` skill (it wraps the Nx/Vitest commands below and keeps output small).

No new translation keys, UI, RTL surface, feature flag, endpoint or docs page are involved, so there are no i18n, RTL, feature-flag, OpenAPI or docs tasks. Out-of-scope findings go to section 5, not into the slices.

## 0. Gate

- [ ] 0.1 Confirm `openspec/changes/catalog-topic-filter-and-folders` is archived (it no longer appears under `openspec/changes/` and its folder exists under `openspec/changes/archive/`). If it is not, stop — it edits `apps/chat/src/components/CatalogView/CatalogView.tsx` too.
- [ ] 0.2 Re-read `apps/chat/src/components/CatalogView/CatalogView.tsx` and update the group table in `design.md` Context if any prop, hook or label was added since this change was written.
- [ ] 0.3 Baseline: `npm run test:file -- apps/chat/src/components/CatalogView/tests/CatalogView.spec.tsx` and `npm run test:file -- apps/chat/src/components/CatalogView/tests/CatalogView.publish.spec.tsx` pass; record the test counts.

## 1. Slice 1 — `useCatalogPublishController`

- [ ] 1.1 Create `apps/chat/src/hooks/catalog/useCatalogPublishController.ts` (JSDoc on the hook explaining why it exists). Move verbatim, in the current order: `publishOpenItem` state, `publishEntityType`, the `useOrgUnitFolderGuards` call, `usePublishFolders`, `usePublishErrorNotification`, `useCatalogPublishing`, `useOrgUnitsContext` + `useFeatureFlag('orgUnitsEnabled')`, `getPublishDirectAvailabilityFor`, `canPublishDirectlyTo`, `getPublishDirectUnavailableNote`, `handlePublishOpenChange`, `useResourceVersionHistory`, and the publish default author from `useUserProfile` (design D2).
- [ ] 1.2 In the same hook, turn the JSX-inline values into memoized ones: `resolvePublishDependenciesLabels` and `resolvePublishApprovalLabels` (`useCallback` on `[t]`), `getPublishDisabledReason` (`useMemo` over `toPublishDisabledReason(getPublishFolderReason)`), `publishLabels` (`useMemo` on `[t]`). Return one `useMemo` object typed as `Pick<CatalogProps, …>` whose keys are the `Catalog` prop names.
- [ ] 1.3 In `apps/chat/src/components/CatalogView/CatalogView.tsx`, call the hook at the same position (after `useCatalogItems`, before `useCatalogSharing`) and spread its result on `<Catalog>`. Remove the now-unused imports (`toPublishEntityType`, `getOrgUnitNamespace`, `OrgUnitFolderGuardPurpose`, `getCatalogPublishDirectAvailability`, `NO_DIRECT_AVAILABILITY`, `toPublishDisabledReason`, the `utils/publish` label helpers, `PublishDependency`, the publish hooks). Relative imports stay extensionless.
- [ ] 1.4 Unit tests in `apps/chat/src/hooks/catalog/tests/useCatalogPublishController.spec.tsx` (`renderHook`; mock the same module paths as `CatalogView.publish.spec.tsx`): the direct-unavailable note for a folder reference, for missing dependency types, and `undefined` when none are missing; `canPublishDirectlyTo` false while `orgUnitsEnabled` is off; folder guards and version history inactive in selector mode and while no item is open, active after `onPublishOpenChange(true, item)`; `publishLabels` keeps its identity across a re-render with the same `t`.
- [ ] 1.5 Verification: `npm run test:file -- apps/chat/src/hooks/catalog/tests/useCatalogPublishController.spec.tsx`, `npm run test:file -- apps/chat/src/components/CatalogView/tests/CatalogView.publish.spec.tsx`, `npm run test:file -- apps/chat/src/components/CatalogView/tests/CatalogView.spec.tsx` (counts equal the 0.3 baseline), then `npm run verify:changed` (covers `npm exec nx lint chat` and the affected `npm exec nx test chat`).

## 2. Slice 2 — `useCatalogViewLabels`

- [ ] 2.1 Create `apps/chat/src/hooks/catalog/useCatalogViewLabels.tsx` following `apps/chat/src/hooks/projects/useProjectViewLabels.ts`. Input `{ availableTabIds, isUsagePageHidden }`; it calls `useTranslation`, derives `searchPlaceholder` with `getCatalogSearchPlaceholder`, and returns `{ titles, detailsTexts, detailsLimitsFooterNote }`, each in its own `useMemo` (design D3). Move every key, `<Trans>` element and `ToolsetAuthenticationType`/`CredentialsLevel` branch verbatim.
- [ ] 2.2 In `CatalogView.tsx`, replace the inline `titles`, `detailsTexts` and `detailsLimitsFooterNote` with the hook's values; hoist the static `styles` object to a module constant; drop the `searchPlaceholder` memo and the imports only the labels used (`Trans`, `Link`, `CONFIRMATION_BOLD_COMPONENTS`, the `getCatalog*Title`/`Description` helpers, the label-only `*I18nKeys`).
- [ ] 2.3 Unit tests in `apps/chat/src/hooks/catalog/tests/useCatalogViewLabels.spec.tsx`: `titles`/`detailsTexts` keep identity across a re-render with unchanged inputs; a `t` change returns new objects; the search placeholder names only the available tabs; `detailsLimitsFooterNote` is `undefined` while the usage page is hidden and renders a link to the usage page otherwise (query it by role `link`); a credentials title picks the API-key text for `ToolsetAuthenticationType.ApiKey`.
- [ ] 2.4 Verification: `npm run test:file -- apps/chat/src/hooks/catalog/tests/useCatalogViewLabels.spec.tsx`, both `CatalogView` specs as in 1.5, then `npm run verify:changed`.

## 3. Slice 3 — `useCatalogEditController` (separable; see design Open question 1)

- [ ] 3.1 Create `apps/chat/src/hooks/catalog/useCatalogEditController.ts`. Move verbatim `toolsetCredentialsLabels`, the `useCatalogToolsetCredentials` call, `catalogEditUrls`, `catalogEditNavigationLabels`, `handleDeleteSuccess`, `useCatalogCreationPermissions` and the `useCatalogEditNavigation` call, together with the imports of `loginToolset`, `logoutToolset`, `getToolset` (`apps/chat/src/server-api/toolsets.ts`), `deletePrompt` (`apps/chat/src/server-api/prompts.api.ts`), `deleteSkill` (`apps/chat/src/server-api/skills.api.ts`) and `deleteApplication` (`apps/chat/src/server-api/applications.ts`) (design D4).
- [ ] 3.2 In `CatalogView.tsx`, call the hook where `useCatalogToolsetCredentials` is called today and pass its handlers to `Catalog`. Confirm `CatalogView.tsx` has no import from `../../server-api/` left.
- [ ] 3.3 Unit tests in `apps/chat/src/hooks/catalog/tests/useCatalogEditController.spec.tsx`: deleting a starred item removes it from favourites; an unstarred item calls no `toggleFavorite`; a failing favourite cleanup still reports the delete success; the edit URL for a quick app carries the schema and app id; create options respect `canCreateType`.
- [ ] 3.4 Verification: `npm run test:file -- apps/chat/src/hooks/catalog/tests/useCatalogEditController.spec.tsx`, both `CatalogView` specs as in 1.5, then `npm run verify:changed`.

## 4. Close

- [ ] 4.1 Check the acceptance criteria in `proposal.md`: `CatalogView.tsx` under 500 lines, no `server-api` import, both page specs unmodified and at the 0.3 counts.
- [ ] 4.2 Run `npm run validate:specs` and `openspec validate split-catalog-view-publishing`; run `npm run spec:impact` and confirm that only specs naming `CatalogView` as the `Catalog` host are listed (they stay true, see `proposal.md` Impact).
- [ ] 4.3 Close with exactly one `npm run verify:full` through the `lean-verification` skill. No `build:quiet`: no entry, provider or lib barrel changes.
- [ ] 4.4 Run the five-axis review (`code-review-and-quality` skill) on the diff before merge.

## 5. Follow-ups (do not implement here)

- [ ] 5.1 Record in the local refactoring plan: a separate change for `libs/catalog/src/components/Catalog/Catalog.tsx` (filter pipeline and details-panel state into lib-internal hooks), and leave `libs/publish-panel/src/components/PublishPanel/PublishPanel.tsx` unless it grows (design D1).
- [ ] 5.2 Record page-level tests in `apps/chat/src/components/CatalogView/tests/CatalogView.spec.tsx` that duplicate the new hook specs, for the `refactoring-audit` test-cleanup mode.
