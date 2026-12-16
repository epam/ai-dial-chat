Slicing strategy: **contract-first, then vertical**. Slice 1 fixes the shared metadata helper and ships the endpoint, so the generated client exposes `listFileFolders`. Slice 2 adds the pure merge helper in `libs/chat-hooks`. Slice 3 wires both into the Save panel so the feature works end to end. Slice 4 updates the docs. Each slice is verified on its own before the next starts.

## 1. Backend: folders-only files listing (`file-list`)

- [x] 1.1 In `apps/chat-api/src/common/utils/dial-resource-transfer.ts`, change the `DialResourceType.Files` branch of `getMetadata` to pass `init` (headers plus `params.query.token`) to `client.getFileMetadata`, matching the other branches (design D2). Change no other branch.
  - Test: add a case to `apps/chat-api/src/common/utils/tests/dial-resource-transfer.spec.ts`. `listDialResourceFolders(…, DialResourceType.Files, …)` across two metadata pages returns the folders of both pages and sends the first page's `nextToken` on the second request.
  - Verification: `npm run test:file -- apps/chat-api/src/common/utils/tests/dial-resource-transfer.spec.ts`
- [x] 1.2 Add `listFileFolders(accessToken, bucket, folderPath)` to `FilesListingService` (`apps/chat-api/src/files/listing/files-listing.service.ts`) and expose it through `FilesService` (`apps/chat-api/src/files/files.service.ts`).
  - It calls `listDialResourceFolders` with `DialResourceType.Files` and bearer headers from `getBearerAuthHeaders`.
  - At the root (`folderPath === ''`) it drops names in `RESERVED_ROOT_FOLDER_NAMES` (`apps/chat-api/src/files/files.constants.ts`).
  - It returns `{ folders }`. No cache. Logs carry no token.
  - Test: unit tests in `apps/chat-api/src/files/tests/listing/files-listing.service.spec.ts` covering:
    - root listing with the reserved folders hidden;
    - a nested path keeps a folder named `clientdata` below the root;
    - a `404` lists as empty;
    - an upstream error is mapped through `handleDialSdkError`.
  - Verification: `npm run test:file -- apps/chat-api/src/files/tests/listing/files-listing.service.spec.ts`
- [x] 1.3 Add `@Get('folders')` to `FilesController` (`apps/chat-api/src/files/files.controller.ts`), following `listApplicationFolders` in `apps/chat-api/src/applications/applications.controller.ts`.
  - Swagger: `@ApiOperation({ operationId: 'listFileFolders', … })` and `@ApiDialCoreErrors()`. `@ApiResponse` for `200` (`type: ResourceFoldersResponseDto`), `400`, `401`, `502` and `503`.
  - Query: `ListResourceFoldersQueryDto`.
  - The handler reads `{ at, bucket }` from `req.user as SessionUser` and delegates to `filesService.listFileFolders(at, bucket, query.path ?? '')`.
- [x] 1.4 Supertest integration tests for `GET /api/v1/files/folders` in `apps/chat-api/src/files/tests/files.controller.listing.spec.ts`, using `files-controller.fixtures.ts`:
  - `200` with `{ folders }` for the root and for `?path=Design`;
  - `400` for `path=a//b` and `path=../x`, with no DIAL Core call;
  - `401` without a session;
  - `502` and `503` mapping.
  - Verification: `npm run test:file -- apps/chat-api/src/files/tests/files.controller.listing.spec.ts`
- [x] 1.5 Run `npm run openapi` and `npm run openapi:check`. Confirm `libs/chat-api-client/openapi.json` has `listFileFolders` with `ResourceFoldersResponseDto` and no `any`. Commit the regenerated `libs/chat-api-client` output; never hand-edit generated files. Build and lint the client: `npm exec nx build chat-api-client` and `npm exec nx lint chat-api-client`.
- [x] 1.6 Slice check: `npm exec nx test chat-api`, `npm exec nx lint chat-api`, then `npm run verify:changed`.

## 2. chat-hooks: merged folder lister (`resource-save-panel`)

- [x] 2.1 Add `createMergedFolderLister(listers)` to `libs/chat-hooks/src/catalog/resource-save-adapters.ts` (design D3).
  - It uses `Promise.all` over the listers for one path, de-duplicates by `path` (the first lister wins), and sorts by `name` with `localeCompare(…, undefined, { numeric: true, sensitivity: 'base' })`.
  - It rejects if any lister rejects.
  - Give it a one-line JSDoc and a `const` arrow. It is exported through the existing `export *` in `libs/chat-hooks/src/index.ts` and `libs/chat-hooks/src/entry-points/catalog.ts`; check that both re-export the module.
- [x] 2.2 Unit tests in `libs/chat-hooks/src/catalog/tests/resource-save-adapters.spec.ts`:
  - every lister is called with the same path;
  - folders from both sources are merged, with a shared path listed once;
  - the order is alphabetical and numeric (`Folder 2` before `Folder 10`);
  - the first lister's name wins on a duplicate path;
  - it rejects when the second lister rejects;
  - an empty lister list resolves `{ folders: [] }`.
  - Verification: `npm run test:file -- libs/chat-hooks/src/catalog/tests/resource-save-adapters.spec.ts`
- [x] 2.3 Architecture guard. Confirm the helper imports only the `ResourceFoldersResponseDto` type from `@epam/ai-dial-chat-api-client`. It must have no `/api` path, no client instance, no `server-api` import, no bucket or session access and no app context. Run `npm exec nx lint ai-dial-chat-hooks` (module boundaries) and `npm exec nx typecheck ai-dial-chat-hooks --skip-nx-cache`.
- [x] 2.4 Slice check: `npm run verify:changed`.

## 3. App: Personal root lists File Manager folders (`resource-save-panel`)

- [x] 3.1 Add `listFileFolders(path)` to `apps/chat/src/server-api/files.api.ts`. It is a module-level arrow that calls `filesApi.listFileFolders({ path })` from `apps/chat/src/server-api/api-client.ts` (the existing `filesApi` singleton), with a one-line JSDoc, following `listApplicationFolders` in `apps/chat/src/server-api/applications.ts`.
- [x] 3.2 In `apps/chat/src/components/ResourceSavePanelContainer/ResourceSavePanelContainer.tsx`, build `listMergedPersonalFolders = useMemo(() => createMergedFolderLister([listPersonalFolders, listFileFolders]), [listPersonalFolders])`. Pass it to `useResourceSavePanel` as `listPersonalFolders`. Update the `Props.listPersonalFolders` JSDoc to say the container merges it with the user's File Manager folders. Do not edit the editors.
- [x] 3.3 Container tests in a new `apps/chat/src/components/ResourceSavePanelContainer/tests/ResourceSavePanelContainer.personalFolders.spec.tsx` (the existing `ResourceSavePanelContainer.spec.tsx` mocks `useResourceSavePanel`, so it cannot prove the merge). The new spec runs the real hook, stubs only the file manager tree and drawer, mocks `listFileFolders` and the editor lister, and queries the tree by role and name:
  - after Change, Personal lists the type's folders and the File Manager folders once each, alphabetically;
  - expanding a File-Manager-only folder requests that path from both listers and shows the merged children;
  - `.client_data` never appears, because the backend filters it; assert the container passes server results through and invents no rows;
  - selecting a File-Manager-only folder and saving calls the adapter's `move(savedId, ['Reports'])`;
  - a rejected `listFileFolders` announces `FoldersLoadFailed` with Retry, and Retry calls both listers again.
  - Verification: `npm run test:file -- apps/chat/src/components/ResourceSavePanelContainer/tests/ResourceSavePanelContainer.personalFolders.spec.tsx`
- [x] 3.4 Loading skeleton: Save panel Personal root. Follow the `loading-skeleton` skill.
  - The surface keeps its existing loading state, the `FolderDestinationTree` loading row driven by `useResourceFolders`' `loadingPaths`. That row comes from `@epam/ai-dial-react-file-manager`, so no new `*Skeleton` composition, no `useSkeletonTiming`, and no new `loadingLabel` or i18n key is added.
  - The order is loading → error → empty → content. While either source for a level is pending, the row shows and no folder rows render. Error (`FoldersLoadFailed`) and empty show only after both settle.
  - Verification spec, in `apps/chat/src/components/ResourceSavePanelContainer/tests/ResourceSavePanelContainer.personalFolders.spec.tsx` with deferred promises: resolve the type's lister first and assert the Personal level still shows only the loading row; resolve `listFileFolders` and assert both sources' folders appear together.
  - `expectDrawnSkeletonLifecycle` / `expectFastLoadWithoutSkeleton` (`tools/testing/skeleton.mjs`) do not apply, because the row is not a kit skeleton driven by `useSkeletonTiming`. Record that in the test's describe name.
  - Verification: `npm run test:file -- apps/chat/src/components/ResourceSavePanelContainer/tests/ResourceSavePanelContainer.personalFolders.spec.tsx`
- [x] 3.5 RTL check. No new markup, classes or icons are added. Run the existing `apps/chat/src/components/ResourceSavePanelContainer/tests/ResourceSavePanelContainer.rtl.spec.tsx` to confirm the panel still renders under `dir="rtl"`. It, `ResourceSavePanelContainer.dependencies.spec.tsx` and `ResourceSavePanelContainer.orgUnits.spec.tsx` render the real container and hook, so each gains a `listFileFolders` mock resolving `{ folders: [] }` instead of reaching the real client.
  - Verification: `npm run test:file -- apps/chat/src/components/ResourceSavePanelContainer/tests/ResourceSavePanelContainer.rtl.spec.tsx`
- [x] 3.6 i18n. Confirm no new user-visible string was introduced: no new `en.json` key and no new `*I18nKeys` member. If one turns out to be needed, add it to `apps/chat/src/i18n/locales/en.json` and its enum module under `apps/chat/src/constants/i18n-keys/` in this slice.
- [x] 3.7 Slice check: `npm run verify:changed`, plus `npm run typecheck` per the repo's app typecheck procedure (`nx run-many -t typecheck` over the affected libs, then `tsc` on the app tsconfigs).

## 4. Docs and specs

- [x] 4.1 `docs/architecture.md`:
  - In "Saving to a folder", change "Personal (the resource type's own folders, through `useResourceFolders` …)" to say Personal merges the type's folders with the user's File Manager folders (`createMergedFolderLister`, `GET /api/v1/files/folders`), and that a save into a File Manager folder still writes into the type's own namespace.
  - In the endpoint table, extend the `/api/v1/files` row with "folders-only listing (`GET /api/v1/files/folders`) for the Save panel".
- [x] 4.2 `libs/chat-hooks/README.md`: in the resource-save adapters list, add a bullet for `createMergedFolderLister(listers)`, beside `createPromptFolderLister` / `createSkillFolderLister`. Add it to the existing code example, and make sure the example compiles against the real signature.
- [x] 4.3 `apps/chat-api/README.md`: if it lists file endpoints, add `GET /api/v1/files/folders`; otherwise leave it unchanged.
- [x] 4.4 Run `npm run validate:docs`, `npm run validate:specs` and `openspec validate save-panel-personal-file-folders`. Fix any reported drift.

## 5. Close

- [ ] 5.1 Run `npm run verify:full` once.
- [ ] 5.2 Follow-up (out of scope, do not implement here): ask product whether the catalog folder tree from `catalog-topic-filter-and-folders` should show File Manager folders under Personal as well.
