## Why

**Problem.** `apps/chat/src/components/CatalogView/CatalogView.tsx` is 1180 lines again and the largest app file: the earlier split (`openspec/changes/archive/2026-09-07-extract-catalog-view-hooks/`) moved the handlers out, but the component regrew around two things that stayed inline. The publish wiring (`publishOpenItem` state at `CatalogView.tsx:170`, the org-unit/folder guards at `:385`–`:417`, the direct-publish availability callbacks at `:523`–`:575`, `handlePublishOpenChange`/`useResourceVersionHistory` at `:576`–`:585`, and the inline `resolvePublish*Labels`/`getPublishDisabledReason`/`publishLabels` props at `:796`–`:869`) and roughly 330 lines of `t()` calls that build `titles`, `detailsTexts` and `publishLabels` inline in JSX (`:831`–`:1176`). Every catalog feature lands in this one function (the topic filter and folders added 33 lines in four days), the label objects are rebuilt on every render, and the component still imports seven `server-api` functions directly (`:77`–`:85`). Refactoring plan item F20 (P1).

**Why now.** `catalog-topic-filter-and-folders` is about to archive; it is the last in-flight change touching this file, so the window for a behaviour-neutral split is open before the next catalog feature lands.

## What Changes

**Solution** — a structural move with zero observable behaviour change:

- New app hook `useCatalogPublishController` (`apps/chat/src/hooks/catalog/`) owns everything that exists only to feed the Catalog's publish/unpublish panel: `publishOpenItem` + `handlePublishOpenChange`, the `useOrgUnitFolderGuards` and `usePublishFolders` calls, `usePublishErrorNotification`, the `useCatalogPublishing` call, `useOrgUnitsContext` + the `orgUnitsEnabled` flag, `getPublishDirectAvailabilityFor`/`canPublishDirectlyTo`/`getPublishDirectUnavailableNote`, `useResourceVersionHistory`, `useUserProfile().displayName`, and the now-inline `resolvePublishDependenciesLabels`, `resolvePublishApprovalLabels`, `getPublishDisabledReason` and `publishLabels`. It returns one memoized object of `Catalog` publish props.
- New app hook `useCatalogViewLabels` (`apps/chat/src/hooks/catalog/`) owns the `titles`, `detailsTexts` and `detailsLimitsFooterNote` objects passed to `Catalog`, memoized on `t` (and `searchPlaceholder`/`isUsagePageHidden`). Follows `useProjectViewLabels` (`apps/chat/src/hooks/projects/useProjectViewLabels.ts:15`).
- New app hook `useCatalogEditController` (`apps/chat/src/hooks/catalog/`) owns the app adapters fed to the two `libs/chat-hooks` catalog hooks: `toolsetCredentialsLabels`, `catalogEditUrls`, `catalogEditNavigationLabels`, `handleDeleteSuccess`, `useCatalogCreationPermissions`, plus the `useCatalogToolsetCredentials` and `useCatalogEditNavigation` calls. It takes over the seven direct `server-api` imports, so `CatalogView.tsx` no longer imports `server-api` (refactoring plan: container hooks own API calls).
- `CatalogView.tsx` keeps its `Props`, its data-source hooks, the `itemId` query-param handling, `folderRoots`, the load-error effects, `renderCredentials`, and the JSX, which now spreads the hooks' results. Target: under 500 lines.
- `openspec/specs/catalog-view-hook-decomposition/spec.md` gains the three hooks in its ownership map.

**Alternatives considered.** (a) Baseline — leave the file and only memoize the label objects: fixes re-renders, not size or ownership; rejected. (b) One `useCatalogViewController` that returns every `Catalog` prop: moves the god function into a god hook; rejected. (c) Push labels into `libs/catalog` defaults: libs already default to English, and app translations must stay in the app (`i18n-strings`); rejected. Picked: three cohesive app hooks, each separately testable, matching the earlier six-hook split.

**Non-goals.**

- `libs/catalog/src/components/Catalog/Catalog.tsx` (1066 lines) and `libs/publish-panel/src/components/PublishPanel/PublishPanel.tsx` (749 lines) — out of scope (design D1). No lib file changes; no change to any lib's public API.
- No change to `useCatalogPublishing`, `useCatalogItems`, `useCatalogSharing`, `useCatalogItemActions`, or the `libs/chat-hooks` catalog hooks.
- No new, renamed or removed translation keys; no prop changes on `Catalog`.
- Splitting `CatalogView.spec.tsx` (2172 lines). It stays the integration safety net; the new hooks get their own specs.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `catalog-view-hook-decomposition`: the ownership map grows from six hooks to nine (adds `useCatalogPublishController`, `useCatalogViewLabels`, `useCatalogEditController`) and the "may stay in `CatalogView`" allowance shrinks accordingly; a new requirement says `CatalogView.tsx` imports no `server-api` module and passes memoized label objects. No user-facing catalog requirement changes.

## Impact

- **Code:** `apps/chat/src/components/CatalogView/CatalogView.tsx`; new `apps/chat/src/hooks/catalog/useCatalogPublishController.ts`, `useCatalogViewLabels.tsx`, `useCatalogEditController.ts` with specs under `apps/chat/src/hooks/catalog/tests/`.
- **Tests:** `CatalogView.spec.tsx` and `CatalogView.publish.spec.tsx` stay unchanged and green; their `vi.mock` calls are by module path, so they still intercept the moved calls.
- **Libs / global providers:** none touched. No scope creep into `libs/*`.
- **i18n:** no new user-visible strings; every existing key moves verbatim.
- **Dependencies / API:** none.
- **Docs:** none — no README or `docs/` page documents `CatalogView` internals; the existing specs that say "`CatalogView` SHALL pass X" stay true because `CatalogView` still renders `Catalog` with those props.
- **Sequencing:** apply starts only after `openspec/changes/catalog-topic-filter-and-folders` is archived (task 0). It edits the same file and its task 7.4 is still open.

## Acceptance criteria

- `CatalogView.tsx` imports nothing from `apps/chat/src/server-api` and is under 500 lines.
- Every `Catalog` prop value is identical for the same inputs (same handlers, same strings); `CatalogView.spec.tsx` and `CatalogView.publish.spec.tsx` pass unmodified.
- Each new hook has its own spec covering its outputs, including the direct-publish note branches and the selector-mode `isActive` gate of the folder guards.
- `npm exec nx test chat`, `npm exec nx lint chat`, `npm run validate:specs` and `openspec validate split-catalog-view-publishing` pass.

## Rollback

Not breaking. Revert the commits: the hooks are app-internal, nothing else imports them, and no storage, API or translation contract changes.
