## Why

Issue [#10030](https://github.com/epam/ai-dial-chat/issues/10030): a user saving an application, toolset, prompt or skill opens the Save panel's **Change folder** view, expands **Personal**, and finds it empty, although File Manager shows their folders. Users expect one personal folder structure.

The Personal root is not broken. It lists folders only from the resource's own DIAL Core namespace:

- applications and toolsets: `listDialResourceFolders` (`apps/chat-api/src/common/utils/dial-resource-transfer.ts:157`), served by `GET /api/v1/applications/folders` (`apps/chat-api/src/applications/applications.controller.ts:84`) and `GET /api/v1/toolsets/folders` (`apps/chat-api/src/toolsets/toolsets.controller.ts:85`);
- prompts and skills: `createPromptFolderLister` / `createSkillFolderLister` (`libs/chat-hooks/src/catalog/resource-save-adapters.ts:315`, `:337`).

Most users never create a folder under `applications/{bucket}/` or `toolsets/{bucket}/`. Their folders live under `files/{bucket}/`, which is what File Manager's My files tab lists. So Personal looks empty.

## Problem

- `ResourceSavePanelContainer` (`apps/chat/src/components/ResourceSavePanelContainer/ResourceSavePanelContainer.tsx:278`) passes the editor's `listPersonalFolders` straight to `useResourceSavePanel`, which hands it to `useResourceFolders`. Nothing reads the user's file folders.
- No endpoint lists only the folders of the caller's files bucket. `GET /api/v1/files/list` returns files and folders, needs the bucket from the client, and reads every page of a large folder.

## Solution

Under Personal, the Save panel lists the union of two sets: the resource type's own folders and the user's File Manager folders (`files/{bucket}/`), merged by path. This option was confirmed with the requester.

- **Backend.** A new `GET /api/v1/files/folders?path=` (operationId `listFileFolders`) lists one level of the caller's files bucket, folders only, as `ResourceFoldersResponseDto`. It follows the existing `listApplicationFolders` endpoint and reuses `listDialResourceFolders` with `DialResourceType.Files`. It hides the reserved root folders the file listing already hides (`isReservedRootFolder`, `apps/chat-api/src/files/listing/files-listing.service.ts:44`) and takes the bucket from the session. Nothing is cached, as with the other folder listings.
- **`libs/chat-hooks`.** A new pure helper, `createMergedFolderLister(listers)`, sits next to `createPromptFolderLister` in `resource-save-adapters.ts`. It calls every lister for the same path in parallel and returns one `ResourceFoldersResponseDto` with folders de-duplicated by `path` and sorted by name. If any lister rejects, it rejects, so the panel's existing `FoldersLoadFailed` + Retry refetches both. The helper takes already-bound listing functions and knows no endpoint, client or bucket.
- **`apps/chat`.** `ResourceSavePanelContainer` merges the editor's `listPersonalFolders` with a new `listFileFolders` wrapper (`apps/chat/src/server-api/files.api.ts`) inside one `useMemo`, so all four editors get the change without being edited.
- **Saving into a folder that exists only in File Manager.** The save is unchanged. The move, create or new-version write puts the resource at `{type}/{bucket}/{folder}/…`, and DIAL Core creates that folder on first write. The resource does not land inside `files/`.

**Loading surface.** The Personal root's folder levels load from two sources now, the type's own listing and `GET /api/v1/files/folders`. The tree keeps its existing per-level loading row (`loadingPaths` from `useResourceFolders`) until **both** listings for that level have settled. A level never shows a partial list or an early empty state. No new surface is added, and the loading row is the one the spec already requires. A dedicated loading task in `tasks.md` covers this.

**Alternatives considered:**

| Option | Verdict |
| --- | --- |
| A. New folders-only files endpoint + merge in a chat-hooks helper, wired once in the container (**picked**) | One small endpoint following an existing pattern. The merge is a pure function that is easy to test. No editor changes. |
| B. Each type's folder endpoint also merges file folders on the server | Rejected. Prompts and skills list folders on the client, so they would stay unmerged, and the merge would be duplicated across services. |
| C. Reuse `GET /api/v1/files/list` and filter folders on the client | Rejected. It needs the bucket on the client, transfers every file of every level, and aggregates all pages. |
| D. Union of every personal namespace (files, conversations, prompts, apps, toolsets, skills) | Rejected by the requester. Up to six listings per level for little gain. |
| E. Show only file folders | Rejected. A user's existing application or toolset folders would vanish from the picker. |

## Non-goals

- No Personal root in the catalog Publish panel. Publishing always targets Organization folders, and #9885 owns that flow.
- No change to the Organization root, org-unit guards, direct writes, version handling or save sequencing.
- No change to folder creation under Personal. It stays local-only until a save writes beneath it.
- Saving a resource never moves or copies anything into `files/{bucket}/`.
- No change to File Manager itself.

## Acceptance criteria

- With a File Manager folder `Reports` and no application folders, the Change folder view for a Quick App shows `Reports` under Personal. Selecting it and saving writes the application to `applications/{bucket}/Reports/…`.
- A folder that exists in both namespaces (`Design` in files and in applications) shows once.
- Expanding a File Manager folder lists its file subfolders merged with the type's subfolders at that path.
- `.client_data` and `clientdata` never appear under Personal.
- While either listing for a level is in flight, the tree shows its loading row for that level, never a partial list.
- If either listing fails, `FoldersLoadFailed` and Retry show, and Retry fetches both again.
- `GET /api/v1/files/folders` validates `path` like `ListResourceFoldersQueryDto`. It answers `200` with `{ folders }`, `400` for an invalid path, `401` without a session, and `502`/`503` for DIAL Core failures. A missing folder lists as empty. The OpenAPI document and the generated client include it.
- `npm run validate:docs` and `npm run validate:specs` pass. The `docs/architecture.md` Save-panel paragraph and the `/api/v1/files` row, and the chat-hooks README, describe the new behavior.

## What Changes

- `apps/chat-api`: `GET /api/v1/files/folders` (`FilesController`, `FilesListingService.listFileFolders`), with controller and service specs.
- `libs/chat-api-client`: regenerated (`listFileFolders` on `FilesApi`).
- `libs/chat-hooks`: `createMergedFolderLister` exported from the root and `./catalog`, with a README entry and unit tests.
- `apps/chat`: the `listFileFolders` server-api wrapper. `ResourceSavePanelContainer` merges it into the Personal listing.
- Docs: `docs/architecture.md` (Saving to a folder paragraph and the `/api/v1/files` endpoint row) and `libs/chat-hooks/README.md`.

Not breaking. The endpoint and the helper are additive, and `listPersonalFolders` keeps its signature.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `resource-save-panel`: the Change folder view's Personal root lists the type's own folders merged with the user's File Manager folders, and waits for both before showing a level.
- `file-list`: adds the folders-only listing endpoint `GET /api/v1/files/folders`.

## Impact

- **i18n:** no new user-visible strings. The existing `FoldersLoadFailed`, Retry and tree labels cover every state.
- **Lib isolation:** `libs/chat-hooks` gets only a pure combinator over injected listing functions. The endpoint, bucket and generated client stay in `apps/chat/src/server-api/files.api.ts` and `ResourceSavePanelContainer`. No shared provider or global context is touched.
- **Performance:** one extra metadata request per expanded Personal level, issued in parallel with the existing one. No caching changes.
- **Rollback:** revert the container's `useMemo` merge to restore the previous Personal listing. The endpoint and helper can stay unused or be reverted with it. No data migration is needed: resources saved into a File-Manager-named folder are ordinary resources in their own namespace.
