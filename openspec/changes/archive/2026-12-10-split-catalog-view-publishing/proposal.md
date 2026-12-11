## Why

**Problem.** `apps/chat/src/components/CatalogView/CatalogView.tsx` is the largest app file at 1351 lines. It was 1180 when this plan was first drafted on 2026-12-02 and grew 171 lines in eight days.

An earlier split (`openspec/changes/archive/2026-09-07-extract-catalog-view-hooks/`) moved the handlers into six hooks. The component then regrew around three things that stayed inline:

- **Publish wiring.** This covers:
  - the `publishOpenItem` state and the org-unit folder guards;
  - the publish folders and the direct-publish availability callbacks;
  - the version history and the default author;
  - the unpublish-rights loading (`getPublishHistoryAndLoadRights`, `useUnpublishDirectCheck`);
  - the access-rules options;
  - about 75 lines of inline publish props in JSX.

  Each of the last four feature PRs that touched the file (#10153, #10201, #10227, #10243) added inline wiring here or in the edit adapters.
- **Edit and credentials adapters** for the two `libs/chat-hooks` catalog hooks:
  - the credentials, repair and edit-navigation labels;
  - the editor URLs and the delete cleanup;
  - eight direct `server-api` imports.
- **Every translated string.** About 340 lines of `t()` calls build `titles`, `detailsTexts` and `detailsLimitsFooterNote` inline in JSX, so they are rebuilt on every render.

This is refactoring plan item F20 (P1).

**Why now.** `catalog-topic-filter-and-folders` is archived, so no open change edits this file. The file keeps absorbing every catalog feature, and each one makes a behaviour-neutral split larger.

## What Changes

A structural move with no observable behaviour change:

- **New hook `useCatalogPublishController`** (`apps/chat/src/hooks/catalog/`). It owns everything that exists only to feed the Catalog's publish and unpublish panels and returns one memoized object of `Catalog` publish props:
  - `publishOpenItem` and `handlePublishOpenChange`;
  - the `useOrgUnitFolderGuards`, `usePublishFolders`, `usePublishErrorNotification` and `useCatalogPublishing` calls;
  - the unpublish-rights loading;
  - the org-units and access-rules reads and the direct-publish availability callbacks;
  - `useResourceVersionHistory` and the default author;
  - the publish labels and label resolvers that are inline today.
- **New hook `useCatalogViewLabels`** (`apps/chat/src/hooks/catalog/`). It owns the `titles`, `detailsTexts` and `detailsLimitsFooterNote` objects, each memoized. It follows `useProjectViewLabels`.
- **New hook `useCatalogEditController`** (`apps/chat/src/hooks/catalog/`). It owns the app adapters fed to `useCatalogToolsetCredentials` and `useCatalogEditNavigation`, the calls to both, and their eight `server-api` imports. After this, `CatalogView.tsx` imports nothing from `server-api`.
- **`CatalogView.tsx` keeps** its `Props`, the data-source hooks, the `itemId` handling, the loading flags, `folderRoots`, the load-error effects, the `canEditPublic*` callbacks fed to `useCatalogItems`, `renderCredentials`, the share overlay and the JSX. The JSX spreads the hooks' results. Expected size: about 590 lines.
- **`catalog-view-hook-decomposition` spec.** The ownership map lists the three new hooks and catches up with what the existing hooks own today. The contract requirement names the current `Props` and the kit `LiveRegion`.

**Alternatives considered:**

- **(a) Leave the file and only memoize the label objects.** This fixes the re-renders, not the size or the ownership. Rejected.
- **(b) One `useCatalogViewController` that returns every `Catalog` prop.** This moves the god function into a god hook. Rejected.
- **(c) Push the labels into `libs/catalog` defaults.** The libs already default to English, and app translations stay in the app (`i18n-strings`). Rejected.

Picked: three cohesive app hooks, each testable on its own, like the earlier six-hook split.

**Non-goals:**

- `libs/catalog/src/components/Catalog/Catalog.tsx` (1206 lines) and `libs/publish-panel/src/components/PublishPanel/PublishPanel.tsx` (854 lines). See design D1.
- No change to any file in `libs/*` or to any lib's public API.
- No change to `useCatalogPublishing`, `useCatalogItems`, `useCatalogSharing`, `useCatalogItemActions` or the `libs/chat-hooks` catalog hooks.
- No new, renamed or removed translation key, and no prop change on `Catalog`.
- No split of `CatalogView.spec.tsx` (2588 lines). The new hooks get their own specs.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `catalog-view-hook-decomposition`:
  - the ownership map grows from six hooks to nine and is updated to what each existing hook owns today;
  - the contract requirement lists the current `Props` (`isFallbackSkeletonDrawn`) and the kit `LiveRegion`;
  - two new requirements: `CatalogView.tsx` imports no `server-api` module, and it passes memoized label and publish objects.

  No user-facing catalog requirement changes.

## Impact

- **Code:**
  - `apps/chat/src/components/CatalogView/CatalogView.tsx`;
  - new `useCatalogPublishController.ts`, `useCatalogViewLabels.tsx` and `useCatalogEditController.ts` in `apps/chat/src/hooks/catalog/`, with specs in `apps/chat/src/hooks/catalog/tests/`.
- **Tests:** `CatalogView.spec.tsx` and `CatalogView.publish.spec.tsx` stay unchanged and green. Their `vi.mock` calls work by module path, so they still intercept the moved calls.
- **Libs and global providers:** none touched.
- **i18n:** no new user-visible strings; every key moves verbatim.
- **Dependencies and API:** none.
- **Docs:** none. No README or `docs/` page describes `CatalogView` internals. Specs that say "`CatalogView` SHALL pass X" stay true, because `CatalogView` still renders `Catalog` with the same props.

## Acceptance criteria

- `CatalogView.tsx` imports nothing from `apps/chat/src/server-api` and is under 650 lines (expected about 590).
- Every `Catalog` prop value is the same for the same inputs. `CatalogView.spec.tsx` and `CatalogView.publish.spec.tsx` pass unmodified, with the same test names.
- Each new hook has its own spec, covering:
  - the direct-publish note branches;
  - the selector-mode and closed-panel gating of the folder guards, the version history and the unpublish-rights check;
  - label identity across re-renders.
- `apps/chat` passes the test suite, compared by name against the baseline, plus typecheck and lint on the touched files. `npm run validate:specs` and `openspec validate split-catalog-view-publishing --strict` pass.

## Rollback

Not breaking. Revert the commits: the hooks are app-internal, nothing else imports them, and no storage, API or translation contract changes.
