## Context

The Save panel (`resource-save-panel`) opens from the Quick App, schema-form, custom app, toolset, prompt and skill editors. Its Change folder view shows two roots: Personal and Organization. Personal is fed by `useResourceFolders` (`libs/chat-hooks/src/catalog/useResourceFolders/useResourceFolders.ts`). That hook calls one injected `listFolders(path)` per expanded level, caches each answer by path, and exposes `loadingPaths`, `hasError` and `retry`.

Each editor passes its own lister through `ResourceSavePanelContainer` as `listPersonalFolders`:

| Editor | Lister | Source |
| --- | --- | --- |
| `ApplicationFormEditor` | `listApplicationFolders` (`apps/chat/src/server-api/applications.ts`) | `GET /api/v1/applications/folders` → `listDialResourceFolders(Applications)` |
| `ToolsetApplicationEditor` | `listToolsetFolders` (`apps/chat/src/server-api/toolsets.ts`) | `GET /api/v1/toolsets/folders` → `listDialResourceFolders(Toolsets)` |
| `PromptEditor` | `createPromptFolderLister(promptsApi)`, a module constant | the full prompt listing, filtered to one level |
| `SkillEditor` | `createSkillFolderLister(skillsApi, bucket)`, in a `useMemo` | the skills listing, folder nodes only |

The user's File Manager folders live in `files/{bucket}/`, which none of these listers read. Issue #10030 asks for them under Personal. The requester confirmed: show the type's own folders and the File Manager folders together, merged by path.

Constraints:

- **Library isolation.** `libs/chat-hooks` may use generated DTO types but must not build clients or know endpoints. Endpoint knowledge stays in `apps/chat/src/server-api/` and the container.
- **Backend conventions.** The endpoint follows `apps/chat-api/AGENTS.md` §2 (URI versioning), §3 (thin controllers and Swagger), §5 (validated DTOs), §6 (error handling) and §11 (testing).
- **Latent bug.** `getMetadata` in `apps/chat-api/src/common/utils/dial-resource-transfer.ts` drops the page `token` for `DialResourceType.Files`; every other type forwards `init`. `listDialResourceFolders` follows `nextToken`, so on a files folder with more than one metadata page it would request the first page again. It would then stop with "repeated metadata page token" (a `502`). Today nothing lists files through this path, so the bug is hidden.

## Goals / Non-Goals

**Goals:**

- Personal lists the union of the type's folders and the File Manager folders at every level.
- One place wires this, so all four editors get it.
- Loading and error states stay correct with two sources per level.

**Non-Goals:**

- No Personal root in the Publish panel.
- No change to save sequencing, org-unit guards, the Organization root or local folder creation.
- No unified folder model across every namespace, such as conversations.

## Decisions

### D1. Folders-only files endpoint: `GET /api/v1/files/folders`

Add `@Get('folders')` to `FilesController` with operationId `listFileFolders`, beside the existing `@Post('folders')` that creates a folder. The query reuses `ListResourceFoldersQueryDto` and the response reuses `ResourceFoldersResponseDto`, so the generated client gets the same shape as `listApplicationFolders`. `FilesListingService.listFileFolders(at, bucket, path)` calls `listDialResourceFolders(client, DialResourceType.Files, headers, bucket, path, logger)`, and at the root filters `RESERVED_ROOT_FOLDER_NAMES`. The bucket comes from `SessionUser.bucket`, which both the cookie and header strategies set, so no extra `getUserBucket` round trip is needed.

- *Alternative: reuse `GET /api/v1/files/list` on the client.* Rejected. It returns files too, needs the bucket on the client, and aggregates every page at up to 1000 items each, all for a folder picker.
- *Alternative: call `BucketService.getUserBucket` as `applications.service` does.* Rejected. It adds a round trip for a value the session already holds.

**Authorization:** any authenticated session. The global session guard applies, and the bucket is the caller's own.

### D2. Fix the Files branch of `getMetadata` to forward the page token

Pass `init` (`{ headers, params: { query: { token } } }`) for `DialResourceType.Files`, as the other branches do. `getFileMetadata` already accepts `params.query.token`: `FilesListingService.fetchFileMetadataPage` uses it. The other callers of `getMetadata` (the existence probe and the folder probe) pass no token, so their requests do not change. A unit test covers a two-page files listing.

### D3. Merge in a pure chat-hooks helper: `createMergedFolderLister`

```ts
/** Returns a lister that lists `path` through every given lister and merges the folders by path. */
export const createMergedFolderLister =
  (listers: ReadonlyArray<(path: string) => Promise<ResourceFoldersResponseDto>>) =>
  async (path: string): Promise<ResourceFoldersResponseDto> => { … };
```

The helper lives in `libs/chat-hooks/src/catalog/resource-save-adapters.ts`, beside `createPromptFolderLister` and `createSkillFolderLister`, and is exported through the existing root and `./catalog` barrels.

- `Promise.all` over the listers, so the level settles once, after every source. `useResourceFolders` keeps the path in `loadingPaths` until then, so the tree never shows a partial level.
- It de-duplicates by `path`, and the first lister's entry wins. The container puts the type's own lister first, so its `name` is kept. Both names come decoded from DIAL Core, so in practice they are equal.
- It sorts by `name.localeCompare(other, undefined, { numeric: true, sensitivity: 'base' })`. Two sources have no common order, and an alphabetical order matches File Manager.
- It rejects if any lister rejects. `useResourceFolders` then records the level as failed and does not cache it, so Retry runs both listers again.
  - *Alternative: `Promise.allSettled`, showing whichever source answered.* Rejected. The partial answer would be cached as complete, Retry would never refill the missing source, and the user would see a silently incomplete tree. Failing the level is honest and recoverable.

A lib-level combinator over injected functions keeps chat-hooks free of endpoints, and makes the rule (union, de-dupe, sort, fail together) testable without React.

### D4. Wire once in `ResourceSavePanelContainer`

```ts
const listMergedPersonalFolders = useMemo(
  () => createMergedFolderLister([listPersonalFolders, listFileFolders]),
  [listPersonalFolders],
);
// …useResourceSavePanel({ …, listPersonalFolders: listMergedPersonalFolders })
```

`listFileFolders` is a module-level wrapper in `apps/chat/src/server-api/files.api.ts`, following `listApplicationFolders`:

```ts
/** Lists one level of the caller's File Manager folders; an empty `path` is the root. */
export const listFileFolders = (path: string): Promise<ResourceFoldersResponseDto> =>
  filesApi.listFileFolders({ path });
```

It uses the generated `filesApi` from `api-client.ts` directly, because `createFilesApiClient` (chat-shared) wraps only the File Manager's operations. Editors are not touched: their listers are already stable (a module constant, or a `useMemo` in `SkillEditor`), so the memoized merge is stable and `useResourceFolders` does not refetch on re-render.

- *Alternative: merge inside each editor.* Rejected. Four call sites would repeat the merge, and a fifth editor would forget it.
- *Alternative: add a `listExtraFolders` param to `useResourceSavePanel`.* Rejected. It widens a lib hook's API for what the existing `listPersonalFolders` injection point already expresses.

### D5. Saving into a File-Manager-only folder needs no new write logic

Personal destinations are plain path segments, and the adapters (`move`, `createIn`, `saveAsNewVersion`) already write `{type}/{bucket}/{path}/…`, with DIAL Core creating folders implicitly. A File Manager folder name is therefore an ordinary destination. `runResourceSave` and the adapters are unchanged.

### Loading, empty and error states

There is one surface, the Change folder view's Personal root, and its states are unchanged in kind:

- **Loading:** the `FolderDestinationTree` loading row for the level, driven by `loadingPaths`. Title, search, the Organization root and the footer stay real. The row lasts until the merged promise settles (D3). The row comes from `@epam/ai-dial-react-file-manager`. This change adds no new skeleton because it adds no new surface; it changes what feeds an existing one. The `loading-skeletons` spec does not list this tree, and replacing the package's loading row is outside this issue.
- **Empty:** a level with no folders in either source shows no children, as today.
- **Error:** `FoldersLoadFailed` in the assertive `LiveRegion` with Retry, as today.

The app passes nothing new: `useResourceFolders` owns the loading flag, and the lib never fetches by itself.

## Risks / Trade-offs

- [A File Manager folder name the target namespace rejects (a skill path rule, for example) is offered] → Both namespaces go through the same DIAL Core path rules and `IsDialCorePath`, so this is unlikely. If it happens, the existing step failure applies: a first-step failure keeps the panel open with the error, and a failed move shows `SavedButMoveFailed`. No silent loss.
- [One extra metadata request per expanded Personal level] → The two requests run in parallel and fetch folders only. No cache is added; the type listings are uncached today too.
- [A files outage now blocks the Personal tree below the root] → Retry recovers it, and the Personal root itself stays selectable, as does the already-committed destination. This is chosen over showing a silently partial tree (D3).
- [Users may expect saving into `Reports` to place the app next to their files] → The proposal and the architecture doc state that the resource stays in its own namespace. The folder breadcrumb in the main view is unchanged.
- [`getMetadata` Files token fix changes a shared helper] → Only the Files branch changes, and its other callers pass no token. A unit test covers it.

## Migration Plan

1. Backend: the token fix, the endpoint, the service, and specs. Then `npm run openapi`, `npm run openapi:check`, and regenerate and build `chat-api-client`.
2. chat-hooks: `createMergedFolderLister` with tests and a README entry.
3. App: the `listFileFolders` wrapper and the container merge, with tests.
4. Docs: `docs/architecture.md` and `libs/chat-hooks/README.md`. Then `npm run validate:docs` and `npm run validate:specs`.

Rollback: revert the container `useMemo` (step 3). The endpoint and the helper are additive and harmless if left. No stored data changes.

## Open Questions

None blocking. Whether the catalog folder tree (`catalog-topic-filter-and-folders`) should also show File Manager folders under Personal is a separate product question and is not decided here.
