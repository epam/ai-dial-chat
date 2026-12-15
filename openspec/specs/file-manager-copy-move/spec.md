# file-manager-copy-move Specification

## Purpose

The copy and move endpoints, folder expansion via pagination, and their wiring into `useDialFileManager`.

## Requirements

### Requirement: POST /api/v1/files/copy endpoint

The BFF SHALL expose `POST /api/v1/files/copy` that accepts a batch of file/folder items, copies each via DIAL Core `copyResource`, and returns a per-item result array.

**State ownership**: `FilesBatchOperationsService` (`apps/chat-api/src/files/batch/files-batch-operations.service.ts`) owns all copy logic, sharing its per-child dispatch/fan-out/aggregate-partial-failure control flow with delete, rename, and move through one internal generic helper. It injects `FilesListingService` for `expandFolderContents`. `FilesController` delegates through the `FilesService` facade (`apps/chat-api/AGENTS.md`).

**Authorization**: session cookie → `req.user.at` (bearer token forwarded to DIAL Core), identical to `/rename` and `/delete`. No additional role is required beyond an authenticated session with WRITE permission on the destination (enforced by DIAL Core, surfaced as a per-item `"Forbidden"` result).

**Caching**: this endpoint does not read from or write to the NestJS in-memory cache. Frontend-side folder-listing caches (per-`useDialFileManager` instance, not shared/global) are invalidated by the hook on completion — see `file-manager-copy-move` frontend requirements below.

#### Request DTO

**`CopyItemNodeType`** (`apps/chat-api/src/files/dto/copy-files.dto.ts`) is an alias of the shared `DialFileNodeType` string enum (`apps/chat-api/src/files/dto/dial-file-node-type.ts`), kept under its own exported name so the Swagger schema name is unchanged:
```
Item   = 'item'
Folder = 'folder'
```

**`CopyItemDto`**:

| Field | Type | Constraints | Description |
|-------|------|-------------|-------------|
| `bucket` | `string` | `@IsString @IsNotEmpty @Matches(BUCKET_NAME_PATTERN) @MaxLength(256)` | DIAL Core bucket |
| `sourcePath` | `string` | `@IsString @IsNotEmpty @IsValidFilePath() @MaxLength(1024)` | Relative source path within bucket |
| `destinationPath` | `string` | `@IsString @IsNotEmpty @IsValidFilePath() @IsNotReservedMarkerPath() @MaxLength(1024)` | Relative destination path within bucket; a `.dial_folder` marker destination is rejected |
| `overwrite` | `boolean?` | `@IsOptional @IsBoolean` | When `true`, replace an existing destination resource. Omitted or `false` keeps the conflict behavior — DIAL Core rejects the transfer and the BFF reports `"Conflict"` (see **Upstream error mapping**). |
| `nodeType` | `CopyItemNodeType` | `@IsEnum(CopyItemNodeType)` | `'item'` or `'folder'` |
| `name` | `string` | `@IsString @IsNotEmpty @MaxLength(255)` | Display name (last segment) for error messages |

**`CopyFilesDto`**:

| Field | Type | Constraints |
|-------|------|-------------|
| `items` | `CopyItemDto[]` | `@IsArray @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => CopyItemDto)` |

#### Response DTO

**`CopyItemResultDto`**:

| Field | Type | Description |
|-------|------|-------------|
| `sourcePath` | `string` | Source path from request |
| `destinationPath` | `string` | Destination path from request |
| `success` | `boolean` | `true` when all Core `copyResource` calls succeeded |
| `error` | `string?` | Human-readable error reason when `success` is `false` |

**`CopyFilesResponseDto`**: `{ results: CopyItemResultDto[] }`

#### Controller signature

```typescript
@Post('copy')
@HttpCode(200)
@ApiOperation({ summary: 'Copy files and folders' })
@ApiResponse({ status: 200, type: CopyFilesResponseDto })
@ApiResponse({ status: 400, description: 'Invalid request body' })
@ApiResponse({ status: 401, description: 'Not authenticated' })
@ApiResponse({ status: 502, description: 'DIAL Core returned an error' })
@ApiResponse({ status: 503, description: 'DIAL Core unreachable or timed out' })
async copyFiles(
  @Body() body: CopyFilesDto,
  @Req() req: Request,
): Promise<CopyFilesResponseDto>
```

#### Generated-client impact

- **operationId**: `copyFiles` (`operationIdFactory` in `apps/chat-api/src/openapi/openapi.config.ts` returns the handler name) → generated SDK method `filesApi.copyFiles({ copyFilesDto }, init?)`.
- **Request DTO**: `CopyFilesDto` with `CopyItemDto.overwrite?: boolean`. **Response DTO**: `CopyFilesResponseDto`.
- **Frontend caller**: `createFilesApiClient` (`libs/chat-hooks/src/files/create-files-api.ts`) implements `copyFiles(items, signal)` on the normal (non-`Raw`) generated method, forwarding `signal` for cancellation; `apps/chat/src/server-api/files.api.ts` re-exports it as `copyFiles`.

#### Upstream error mapping

`FilesBatchOperationsService.resolveTransferErrorMessage` maps a failed `copyResource` / `moveResource` call to the per-item `error` string:

| DIAL Core response | `results[].error` |
|--------------------|--------------------|
| `403` | `"Forbidden"` |
| `404` | `"Not found"` |
| `400`, `overwrite` not requested, and the destination path exists | `"Conflict"` |
| `400` in any other case | `"Copy failed"` / `"Move failed"` |
| `409` (not part of the current DIAL Core contract; mapped defensively) | `"Conflict"` |
| anything else, including timeouts and an unreachable Core | `"Copy failed"` / `"Move failed"` |

**Destination-taken detection**: DIAL Core's transfer contract (`POST /v1/ops/resource/copy` and `/move`) declares `200`/`400`/`401`/`403`/`404`/`500` and **never** `409`, so a destination that is already taken while `overwrite` is `false` arrives as a plain `400`. The service SHALL probe the destination with `getFileMetadata` after — and only after — a non-overwriting transfer has already failed with `400`, and SHALL report `"Conflict"` when that probe returns `200` with metadata whose `url` matches the requested destination. When `overwrite: true` was requested, no probe is issued and the generic fallback stands, because an existing destination is not an error in that mode. The probe never runs on the success path. This mapping is shared with `/api/v1/files/rename` — see the `file-manager-rename-api` spec.

**Example request**:
```json
POST /api/v1/files/copy
{
  "items": [
    {
      "bucket": "user-bucket",
      "sourcePath": "reports/q1.pdf",
      "destinationPath": "archive/q1.pdf",
      "overwrite": true,
      "nodeType": "item",
      "name": "q1.pdf"
    }
  ]
}
```

**Example response**:
```json
{
  "results": [
    { "sourcePath": "reports/q1.pdf", "destinationPath": "archive/q1.pdf", "success": true }
  ]
}
```

#### Scenario: Single file copy succeeds

- **WHEN** `POST /api/v1/files/copy` is called with a single `nodeType: "item"` item and DIAL Core returns 200 for `copyResource`
- **THEN** the response contains `results[0].success = true`

#### Scenario: Single file copy returns conflict

- **WHEN** DIAL Core returns 400 for `copyResource` without `overwrite` because the destination already exists
- **THEN** the BFF probes `getFileMetadata` for that destination, and `results[0].success = false` with `results[0].error = "Conflict"`

#### Scenario: Single file copy with overwrite does not probe the destination

- **WHEN** DIAL Core returns 400 for `copyResource` on a request carrying `overwrite: true`
- **THEN** no `getFileMetadata` probe is issued and `results[0].error = "Copy failed"`

#### Scenario: Single file copy can overwrite an existing destination

- **WHEN** `POST /api/v1/files/copy` is called with `overwrite: true`
- **THEN** the BFF forwards `overwrite: true` to DIAL Core `copyResource`

#### Scenario: Single file copy returns forbidden

- **WHEN** DIAL Core returns 403 for `copyResource`
- **THEN** `results[0].success = false` and `results[0].error = "Forbidden"`

#### Scenario: Single file copy — source not found

- **WHEN** DIAL Core returns 404 for `copyResource` on the source
- **THEN** `results[0].success = false` and `results[0].error = "Not found"`

#### Scenario: Validation rejects empty items array

- **WHEN** `POST /api/v1/files/copy` is called with `items: []`
- **THEN** the endpoint returns `400 Bad Request`

#### Scenario: Validation rejects more than 100 items

- **WHEN** `POST /api/v1/files/copy` is called with 101 items
- **THEN** the endpoint returns `400 Bad Request`

---

### Requirement: Folder copy via paginated expansion

When `nodeType === "folder"`, the BFF SHALL recursively list all files under the source prefix using `FilesListingService.expandFolderContents` (paginated, `recursive: true`, `limit: 1000`, following `nextToken` until exhausted — the same method used by delete, rename, and archive download), then call `copyResource` once per expanded file with the destination path substituting the source prefix for the destination prefix.

**Folder path normalisation**: `sourcePath` and `destinationPath` MUST end with `/`; the service appends `/` if missing.

**Marker handling**: `.dial_folder` appears as a regular file in the recursive listing and MUST be included in the copy set.

**Partial failure**: if any individual `copyResource` call fails, the overall folder result is `success: false` with `error: "Partial copy"`. Already-copied files remain at their new paths (no rollback).

**Concurrency**: individual file copies within a folder are issued sequentially (the shared `runFolderFanOut` step used by the rename/copy/move transfer pipeline and by `deleteFolderItem` — no concurrency constant is introduced). Multiple top-level batch items run in parallel via `Promise.all`.

**Mapping rule**: for a file at `child.path` under `srcPrefix`, the destination path is `destPrefix + child.path.slice(srcPrefix.length)`.

#### Scenario: Folder copy copies all nested files

- **WHEN** `POST /api/v1/files/copy` is called with `nodeType: "folder"`, `sourcePath: "reports/"`, `destinationPath: "archive/reports/"`
- **THEN** each file under `reports/` (including `reports/.dial_folder`) is copied to `archive/reports/` preserving relative paths, and `results[0].success = true`

#### Scenario: Folder copy with 2000+ files paginates fully

- **WHEN** a folder contains more than 1000 files
- **THEN** `expandFolderContents` fetches all pages via `nextToken` before any `copyResource` calls are made

#### Scenario: Partial folder copy failure

- **WHEN** one file copy within a folder returns 403 from DIAL Core
- **THEN** remaining files are still attempted, and the folder result is `success: false` with `error: "Partial copy"`

---

### Requirement: POST /api/v1/files/move endpoint (cross-folder)

The BFF SHALL expose `POST /api/v1/files/move`, distinct from `POST /api/v1/files/rename`, that accepts a batch of file/folder items and relocates each across folders via DIAL Core `moveResource`, returning a per-item result array. `/move` and `/rename` share the same underlying DIAL Core operation (`moveResource`) but are separate endpoints so the existing `/rename` contract (same-folder inline rename) is not altered by this change. `FilesBatchOperationsService` owns this logic (same ownership and shared dispatch helper as copy/delete/rename above).

**Authorization** and **caching** posture are identical to `/copy` above.

#### Request/Response DTOs

**`MoveItemNodeType`** (also an alias of `DialFileNodeType`), **`MoveItemDto`**, **`MoveFilesDto`**, **`MoveItemResultDto`**, **`MoveFilesResponseDto`** (`apps/chat-api/src/files/dto/move-files.dto.ts`) are structurally identical to `CopyItemNodeType`/`CopyItemDto`/`CopyFilesDto`/`CopyItemResultDto`/`CopyFilesResponseDto` above, substituting "move" for "copy" throughout. `MoveItemDto.overwrite?: boolean` has the same validation and default behavior as `CopyItemDto.overwrite`.

#### Controller signature

```typescript
@Post('move')
@HttpCode(200)
@ApiOperation({ summary: 'Move files and folders across folders' })
@ApiResponse({ status: 200, type: MoveFilesResponseDto })
@ApiResponse({ status: 400, description: 'Invalid request body' })
@ApiResponse({ status: 401, description: 'Not authenticated' })
@ApiResponse({ status: 502, description: 'DIAL Core returned an error' })
@ApiResponse({ status: 503, description: 'DIAL Core unreachable or timed out' })
async moveFiles(
  @Body() body: MoveFilesDto,
  @Req() req: Request,
): Promise<MoveFilesResponseDto>
```

#### Generated-client impact

- **operationId**: `moveFiles` → `filesApi.moveFiles({ moveFilesDto }, init?)`.
- **Request DTO**: `MoveFilesDto` with `MoveItemDto.overwrite?: boolean`. **Response DTO**: `MoveFilesResponseDto`.
- **Frontend caller**: `createFilesApiClient` implements `moveFiles(items, signal)` on the normal (non-`Raw`) generated method; `apps/chat/src/server-api/files.api.ts` re-exports it as `moveFiles`.

**Example request**:
```json
POST /api/v1/files/move
{
  "items": [
    {
      "bucket": "user-bucket",
      "sourcePath": "inbox/draft.pdf",
      "destinationPath": "reports/draft.pdf",
      "overwrite": true,
      "nodeType": "item",
      "name": "draft.pdf"
    }
  ]
}
```

**Example response**:
```json
{
  "results": [
    { "sourcePath": "inbox/draft.pdf", "destinationPath": "reports/draft.pdf", "success": true }
  ]
}
```

#### Scenario: Single file move succeeds

- **WHEN** `POST /api/v1/files/move` is called with a single `nodeType: "item"` item, `sourcePath` and `destinationPath` in different parent folders, and DIAL Core returns 200 for `moveResource`
- **THEN** the response contains `results[0].success = true`

#### Scenario: Single file move returns conflict

- **WHEN** DIAL Core returns 400 for `moveResource` without `overwrite` because the destination already exists
- **THEN** the BFF probes `getFileMetadata` for that destination, and `results[0].success = false` with `results[0].error = "Conflict"`

#### Scenario: Single file move with overwrite does not probe the destination

- **WHEN** DIAL Core returns 400 for `moveResource` on a request carrying `overwrite: true`
- **THEN** no `getFileMetadata` probe is issued and `results[0].error = "Move failed"`

#### Scenario: Single file move can overwrite an existing destination

- **WHEN** `POST /api/v1/files/move` is called with `overwrite: true`
- **THEN** the BFF forwards `overwrite: true` to DIAL Core `moveResource`

#### Scenario: Single file move returns forbidden

- **WHEN** DIAL Core returns 403 for `moveResource`
- **THEN** `results[0].success = false` and `results[0].error = "Forbidden"`

#### Scenario: Single file move — source not found

- **WHEN** DIAL Core returns 404 for `moveResource` on the source
- **THEN** `results[0].success = false` and `results[0].error = "Not found"`

#### Scenario: Validation rejects empty items array

- **WHEN** `POST /api/v1/files/move` is called with `items: []`
- **THEN** the endpoint returns `400 Bad Request`

#### Scenario: Validation rejects more than 100 items

- **WHEN** `POST /api/v1/files/move` is called with 101 items
- **THEN** the endpoint returns `400 Bad Request`

---

### Requirement: Folder move via paginated expansion

The BFF SHALL apply the identical folder-expansion algorithm used for folder copy (above) when moving a folder: recursively list all files under the source prefix via `FilesListingService.expandFolderContents`, then call `moveResource` once per expanded file, substituting `"Partial move"` for the folder-level failure error string.

#### Scenario: Folder move relocates all nested files

- **WHEN** `POST /api/v1/files/move` is called with `nodeType: "folder"`, `sourcePath: "drafts/"`, `destinationPath: "final/drafts/"`
- **THEN** each file under `drafts/` (including `drafts/.dial_folder`) is moved to `final/drafts/` preserving relative paths, and `results[0].success = true`

#### Scenario: Partial folder move failure

- **WHEN** one file move within a folder returns 403 from DIAL Core
- **THEN** remaining files are still attempted, and the folder result is `success: false` with `error: "Partial move"`

#### Scenario: Folder move into itself or a subfolder is rejected

- **WHEN** `POST /api/v1/files/move` is called with `nodeType: "folder"` and a `destinationPath` that equals `sourcePath` or lies under it (trailing slashes ignored), e.g. `sourcePath: "drafts/"`, `destinationPath: "drafts/drafts/"`
- **THEN** the folder is neither listed nor moved — no DIAL Core call is made — and the folder result is `success: false` with `error: "Cannot move a folder into itself or its subfolders"`; a sibling that only shares the name prefix (`drafts-old/drafts/`) is still moved

---

### Requirement: Copy/move observability

`FilesBatchOperationsService` SHALL emit structured log lines at the start and end of each `copyFiles`/`moveFiles` batch call, including `batchSize`, `successCount`, and `failedCount`, matching the existing pattern in `renameFiles`.

#### Scenario: Copy batch logged on start and completion

- **WHEN** `copyFiles` is called with N items
- **THEN** a `log` line records `batchSize=N` at start, and another records `success`/`failed` counts at completion

#### Scenario: Move batch logged on start and completion

- **WHEN** `moveFiles` is called with N items
- **THEN** a `log` line records `batchSize=N` at start, and another records `success`/`failed` counts at completion

---

### Requirement: onCopyFiles wired on useDialFileManager

`useDialFileManager` (`libs/chat-hooks/src/files/useDialFileManager/useDialFileManager.ts`, `@epam/ai-dial-chat-hooks`) SHALL expose `onCopyFiles(items: DialCopiedItem[], destinationFolder: string)`, wired to the file manager's `DialFileManager.onCopyFiles` prop. The implementation lives in `useDialFileMutations` (`libs/chat-hooks/src/files/useDialFileMutations/useDialFileMutations.ts`) and is re-exported by `useDialFileManager`. It maps `DialCopiedItem[]` to `CopyItemDto[]` (via `virtualPathToApiPath`, same resolution as `onMoveToFiles`) and calls the injected `filesApi.copyFiles(dtos, signal)`. A call is ignored when the item list is empty or a copy or move is already in flight.

**State ownership**: `useDialFileMutations` owns `isCopying` state (surfaced through `useDialFileManager`); no new context is introduced.

**Cache invalidation**: on completion (success or partial failure), the hook SHALL invalidate its per-folder listing cache entries for both the source and destination parent folders of every copied item, and increment `retryCounter` to force a re-fetch of the currently visible folder — identical invalidation shape to `onDeleteFiles`/`onMoveToFiles`.

**Notifications**: the lib has no `t`; it emits structured events that the app adapter (`apps/chat/src/components/DialFileManagerShell/file-manager-notification-adapter.ts`) translates. Full failure and partial failure surface via `onNotification({ variant: NotificationVariant.Error, reason })` with `FileManagerNotificationReason.CopyFailed` or `CopyPartiallyFailed` (with the failed `count`), which the adapter maps to `CopyError` / `CopyPartialError`. When at least one item succeeds, the hook calls `onOperationSuccess({ kind, name, count, isFolder, destinationFolderName })` with `FileOperationKind.FileCopied` (one success) or `FilesCopied` (several) — or `FileDuplicated`/`FilesDuplicated` for a same-folder batch, see `file-manager-duplicate` — and the adapter's `handleFileOperationSuccess` shows the success toast: single item reports the copied destination name and destination folder; multiple items report the successful item count and destination folder.

**Memoisation**: `onCopyFiles` SHALL be a `useCallback` with dependencies `[bucket, rootLabel, onNotification, onOperationSuccess, filesApi, isCopying, isMoving, invalidateFolders, bumpRetry]`.

**Path normalisation**: `sourcePath`/`destinationPath` derived from `item.sourceUrl`/`item.destinationUrl` via `virtualPathToApiPath` SHALL have consecutive slashes collapsed to one before being sent to the BFF — ui-kit paste/cut-paste interactions can construct a destination virtual path by concatenating a folder path (already ending in `/`) with a leading `/` + item name, producing `folder//name`, which DIAL Core rejects as a malformed resource path.

**Overwrite propagation**: when ui-kit's conflict resolver sets `DialCopiedItem.overwrite === true`, `onCopyFiles` SHALL pass `overwrite: true` on the corresponding `CopyItemDto`; otherwise it SHALL pass `overwrite: false`.

#### Scenario: Copy succeeds, cache is invalidated, and success toast is shown

- **WHEN** `onCopyFiles` is called with items that all succeed
- **THEN** the source and destination folder cache entries are cleared, `retryCounter` increments, and `onOperationSuccess` is called with `FileOperationKind.FileCopied` or `FilesCopied`

#### Scenario: Single copy success toast names the copied destination

- **WHEN** `onCopyFiles` is called with one item and `copyFiles` returns one successful result
- **THEN** the success notification title is `dialFileManager.fileCopiedSuccessfully` (or `dialFileManager.folderCopiedSuccessfully` for a folder) with the destination item name, and the message is produced from `dialFileManager.copiedToFolder` with the destination folder path joined by ` / ` (e.g. `My files / reports`)

#### Scenario: Multiple copy success toast reports count

- **WHEN** `onCopyFiles` is called with multiple items and more than one item succeeds
- **THEN** the success notification title is `dialFileManager.itemsCopiedSuccessfully` with the successful item count, and the message is produced from `dialFileManager.copiedToFolder` with the destination folder path joined by ` / `

#### Scenario: Duplicate success toast points at the same folder

- **WHEN** `onCopyFiles` is called with items whose destination parent folder equals their source parent folder (the Duplicate action) and at least one succeeds
- **THEN** `onOperationSuccess` receives `FileOperationKind.FileDuplicated` (one success) or `FileOperationKind.FilesDuplicated` (several); the title is `dialFileManager.fileDuplicatedSuccessfully` / `dialFileManager.folderDuplicatedSuccessfully` with the item name, or `dialFileManager.itemsDuplicatedSuccessfully` with the count, and the message is `dialFileManager.duplicatedToSameFolder` / `dialFileManager.itemsDuplicatedToSameFolder`

#### Scenario: Partial copy failure shows toast

- **WHEN** `onCopyFiles` is called and `copyFiles` returns a mix of successful and failed results
- **THEN** `onNotification` is called once with `NotificationVariant.Error`, `reason: FileManagerNotificationReason.CopyPartiallyFailed` and the failed `count`, which the app renders as `dialFileManager.copyPartialError`

#### Scenario: Double-slash destination path is collapsed before the request is sent

- **WHEN** `onCopyFiles` is called with an item whose `destinationUrl` contains a doubled slash (e.g. `/My files/folder//name.png`)
- **THEN** the `CopyItemDto.destinationPath` sent to `copyFiles` has the doubled slash collapsed to a single slash

#### Scenario: Conflict resolver overwrite is forwarded for copy

- **WHEN** `onCopyFiles` is called with a copied item containing `overwrite: true`
- **THEN** the corresponding `CopyItemDto` sent to `copyFiles` contains `overwrite: true`

---

### Requirement: onMoveToFiles dispatches rename vs cross-folder move by folder equality

`onMoveToFiles` (implemented in `useDialFileMutations`, re-exported by `useDialFileManager`) SHALL partition the `DialCopiedItem[]` it receives into two groups based on whether each item's source parent folder equals its destination parent folder (both derived from `item.sourceUrl`/`item.destinationUrl`):

- Same parent folder → build `RenameItemDto[]` and call the existing `renameFiles` server-api wrapper — **behavior unchanged** from before this change.
- Different parent folder → build `MoveItemDto[]` and call the new `moveFiles` server-api wrapper.

Both groups run when both are non-empty; a single call to `onMoveToFiles` MAY produce both a `renameFiles` and a `moveFiles` request. Failure notifications from both groups SHALL be merged into a single toast reporting the total failed count across both operations, mirroring the existing partial-failure toast copy.

Failures are reported through `onNotification` with `FileManagerNotificationReason.MoveFailed`/`MovePartiallyFailed` when any move failed, otherwise `RenameFailed`/`RenamePartiallyFailed`. A user-aborted move counts neither as failed nor toward the total.

Successful cross-folder moves SHALL surface a success event via `onOperationSuccess` with `FileOperationKind.FileMoved` (one success) or `FilesMoved` (several), which the app adapter turns into a toast. Single-item success reports the moved destination name and destination folder; multi-item success reports the successful moved item count and destination folder. A fully successful single-item same-folder rename emits `onOperationSuccess({ kind: FileOperationKind.FileRenamed, name, isFolder })`, shown by the app as the standard renamed toast; a multi-item rename batch stays silent on success.

**State ownership**: `useDialFileMutations` owns an `isMoving` state distinct from the existing `isRenaming`; the modal/shell shows the copy/move operation loader (see below) whenever `isCopying || isMoving` is true, and continues to show the existing inline-rename spinner overlay whenever `isRenaming` is true and `isMoving` is false (same-folder rename does not open the new operation-loader modal — it keeps today's lightweight overlay).

**Cache invalidation**: for the cross-folder-move group, invalidate cache entries for both source and destination parent folders of every moved item (same shape as `onDeleteFiles`). For the rename group, invalidation is unchanged from current behavior.

**Memoisation**: `onMoveToFiles` remains a single `useCallback`.

**Path normalisation**: the same slash-collapsing normalisation described for `onCopyFiles` applies to `sourcePath`/`destinationPath` for both the rename and move DTO groups built here.

**Overwrite propagation**: for cross-folder moves, when ui-kit's conflict resolver sets `DialCopiedItem.overwrite === true`, `onMoveToFiles` SHALL pass `overwrite: true` on the corresponding `MoveItemDto`; otherwise it SHALL pass `overwrite: false`. Same-folder rename DTOs keep the existing rename contract and do not add an overwrite field.

#### Scenario: Same-folder rename is unaffected

- **WHEN** `onMoveToFiles` is called with items whose source and destination share the same parent folder
- **THEN** `renameFiles` is called and `moveFiles` is not called, and a fully successful single-item rename emits `onOperationSuccess` with `FileOperationKind.FileRenamed`

#### Scenario: Cross-folder move calls the new endpoint

- **WHEN** `onMoveToFiles` is called with items whose source and destination parent folders differ
- **THEN** `moveFiles` is called and `renameFiles` is not called for those items

#### Scenario: Single cross-folder move success toast names the moved destination

- **WHEN** `onMoveToFiles` is called with one cross-folder item and `moveFiles` returns one successful result
- **THEN** the success notification title is `dialFileManager.fileMovedSuccessfully` (or `dialFileManager.folderMovedSuccessfully` for a folder) with the destination item name, and the message is produced from `dialFileManager.movedToFolder` with the destination folder path joined by ` / `

#### Scenario: Multiple cross-folder move success toast reports count

- **WHEN** `onMoveToFiles` is called with multiple cross-folder items and more than one move succeeds
- **THEN** the success notification title is `dialFileManager.itemsMovedSuccessfully` with the successful moved item count, and the message is produced from `dialFileManager.movedToFolder` with the destination folder path joined by ` / `

#### Scenario: Mixed batch calls both endpoints

- **WHEN** `onMoveToFiles` is called with some items sharing their parent folder and others not
- **THEN** `renameFiles` is called for the same-folder subset and `moveFiles` is called for the cross-folder subset, and a single merged notification reports the combined failure count if any group has failures

#### Scenario: Conflict resolver overwrite is forwarded for cross-folder move

- **WHEN** `onMoveToFiles` is called with a cross-folder moved item containing `overwrite: true`
- **THEN** the corresponding `MoveItemDto` sent to `moveFiles` contains `overwrite: true`

---

### Requirement: Operation loader modal for copy/move with cancel

`DialFileManagerShell` (`libs/chat-shared/src/file-manager/DialFileManagerShell/DialFileManagerShell.tsx`) SHALL render an `OperationLoaderModal` (`libs/chat-shared/src/file-manager/OperationLoaderModal/OperationLoaderModal.tsx`) whenever `isCopying` or `isMoving` (cross-folder move only) is `true`. The modal SHALL display a title (`operationLoaderCopyTitle` / `operationLoaderMoveTitle`), a descriptive text (`copyingLabel` / `movingLabel`), and a cancel action whose label is `operationLoaderCancelLabel`, which the app's `DialFileManagerModal` supplies as `t(ButtonsI18nKeys.Cancel)`.

**Cancel semantics**: clicking cancel aborts the in-flight request from the browser via `AbortController` and immediately clears `isCopying`/`isMoving` and hides the modal. This SHALL NOT guarantee that DIAL Core stops processing already-dispatched `copyResource`/`moveResource` calls server-side (see design.md D7) — no error toast is shown for a user-initiated cancel.

**Accessibility**: the modal container SHALL use `aria-live="polite"` for the status text, matching the existing download/delete/rename overlay pattern in `DialFileManagerShell`. The cancel control SHALL be reachable via keyboard (native button, no custom tabindex handling needed).

**RTL**: the modal is built on the ui-kit 2.0 `Popup` (`closeOnOutsideClick={false}`, `hideClose`, Cancel in `mainButtons`) and `Spinner` and the existing i18n-driven text; no physical-direction Tailwind classes are introduced, so no RTL-specific handling is required beyond inheriting `dir` from `<html>`.

#### Scenario: Operation loader shown during copy

- **WHEN** `onCopyFiles` is in flight (`isCopying === true`)
- **THEN** `OperationLoaderModal` is rendered with copy-specific title/text and a cancel button

#### Scenario: Operation loader shown during cross-folder move

- **WHEN** the cross-folder-move branch of `onMoveToFiles` is in flight (`isMoving === true`)
- **THEN** `OperationLoaderModal` is rendered with move-specific title/text and a cancel button

#### Scenario: Cancel aborts the in-flight request

- **WHEN** the user clicks cancel while `OperationLoaderModal` is open
- **THEN** the underlying fetch is aborted, the modal closes, and `isCopying`/`isMoving` become `false` with no error notification shown

#### Scenario: Same-folder rename does not open the operation loader

- **WHEN** `onMoveToFiles` resolves entirely to the same-folder rename branch
- **THEN** `OperationLoaderModal` is not shown; the existing `isRenaming` spinner overlay is used instead

---

### Requirement: i18n keys for copy/move

The following keys SHALL exist in `apps/chat/src/i18n/locales/en.json` with matching members in `DialFileManagerI18nKeys` in `apps/chat/src/constants/translation-keys.ts`. The operation loader's cancel label has no dedicated key; it reuses `ButtonsI18nKeys.Cancel`.

| Key | English value (example) |
|-----|--------------------------|
| `dialFileManager.copyAction` | `Copy` |
| `dialFileManager.moveAction` | `Move` |
| `dialFileManager.copyingLabel` | `Copying...` |
| `dialFileManager.movingLabel` | `Moving...` |
| `dialFileManager.fileCopiedSuccessfully` | `File "{{name}}" copied successfully` |
| `dialFileManager.folderCopiedSuccessfully` | `Folder "{{name}}" copied successfully` |
| `dialFileManager.itemsCopiedSuccessfully` | `{{count}} items copied to folder successfully` |
| `dialFileManager.copiedToFolder` | `Copied to folder "{{folder}}"` |
| `dialFileManager.fileMovedSuccessfully` | `File "{{name}}" moved successfully` |
| `dialFileManager.folderMovedSuccessfully` | `Folder "{{name}}" moved successfully` |
| `dialFileManager.itemsMovedSuccessfully` | `{{count}} items moved to folder successfully` |
| `dialFileManager.movedToFolder` | `Moved to folder "{{folder}}"` |
| `dialFileManager.fileDuplicatedSuccessfully` | `File "{{name}}" duplicated successfully` |
| `dialFileManager.folderDuplicatedSuccessfully` | `Folder "{{name}}" duplicated successfully` |
| `dialFileManager.itemsDuplicatedSuccessfully` | `{{count}} items duplicated successfully` |
| `dialFileManager.duplicatedToSameFolder` | `You’ll find the copy in the same folder.` |
| `dialFileManager.itemsDuplicatedToSameFolder` | `You’ll find the copies in the same folder.` |
| `dialFileManager.copyError` | `Failed to copy the selected items` |
| `dialFileManager.copyPartialError` | `{{count}} item(s) could not be copied` |
| `dialFileManager.moveError` | `Failed to move the selected items` |
| `dialFileManager.movePartialError` | `{{count}} item(s) could not be moved` |
| `dialFileManager.operationLoaderCopyTitle` | `Copying files` |
| `dialFileManager.operationLoaderMoveTitle` | `Moving files` |

No raw string literal keys are passed to `t()` anywhere in this change — every key above is referenced through its `DialFileManagerI18nKeys` enum member.

#### Scenario: Copy error message uses i18n key

- **WHEN** a copy fully fails
- **THEN** the hook emits `FileManagerNotificationReason.CopyFailed` and the app adapter produces the message via `t(DialFileManagerI18nKeys.CopyError)`, not a hardcoded string

---

### Requirement: No feature-flag gating

Copy and cross-folder move SHALL NOT be gated behind `ENABLED_FEATURES` / `ENABLED_FEATURES_ROLES` — consistent with the existing rename and delete capabilities, which ship unconditionally to all authenticated users with the relevant DIAL Core permissions.

#### Scenario: Copy is available without a feature flag

- **WHEN** a user with WRITE permission uses the file manager
- **THEN** `onCopyFiles` and the cross-folder-move branch of `onMoveToFiles` are available without checking any `ENABLED_FEATURES` entry


---

### Requirement: A copy or move never gives a folder its new parent's name

`onCopyFiles` and `onMoveToFiles` (`libs/chat-hooks/src/files/useDialFileMutations/useDialFileTransfer.ts`, re-exported by `useDialFileManager`) SHALL refuse a batch in which any folder item would end up directly inside a folder with the same name. For each item with `nodeType` `DialFileNodeType.FOLDER` whose `destinationUrl` differs from its `sourceUrl` (after trailing slashes are dropped), the guard compares the last segment of `destinationUrl` (the folder's final name) with the name of its destination parent folder, using `isSameAsParentFolderName` from `@epam/ai-dial-chat-shared` (trimmed, case-insensitive). A destination parent that is the section root (`/<rootLabel>`) has no name and SHALL never match. The guard reads the paths in the same virtual form `item.path` has, the form `getPathParentFolderName` reads.

When any item matches, the handler SHALL refuse the whole batch: it builds no DTO, calls neither `copyFiles`, `moveFiles` nor `renameFiles`, does not change `isCopying`, `isMoving` or `isRenaming`, invalidates no cache entry, and emits exactly one `onNotification({ variant: NotificationVariant.Error, reason: FileManagerNotificationReason.TransferSameAsParentFolder })`. The guard runs after the existing empty-batch and in-flight checks and before `prepareCopyItems` / `prepareMoveRenameItems`.

The app adapter (`apps/chat/src/components/DialFileManagerShell/file-manager-notification-adapter.ts`) SHALL translate `TransferSameAsParentFolder` to the existing `conversationPublish.sameAsParentFolderNameError` message, the text the create-folder and rename paths already show for the same rule. No translation key is added.

The guard SHALL NOT apply to a file item, nor to an item whose path does not change (`sourceUrl` equals `destinationUrl` after trailing-slash normalisation), such as a no-op rename of an existing `reports/reports`. A Duplicate or a rename that keeps the parent is checked like any other transfer, so `reports/x` to `reports/reports` is refused whichever caller sends it; the UI rename path is additionally validated by `onRenameValidate` (see `file-manager-rename-ui`). It checks only the folder being placed against its new direct parent; folders already nested inside a copied tree are not examined.

This guard is the execution-time counterpart of the destination panel's same-name reason (see `file-manager-folder-picker`). The panel disables a destination named like the source folder, so the guard rarely fires from it, but the guard judges the final destination name, which already carries a "keep both" rename from the conflict resolver: copying `reports` into `reports (1)`, which already holds a `reports`, and choosing Keep both yields `reports (1)/reports (1)` and is refused. It also covers cut-and-paste into a folder (`onMoveToFiles` is documented by the file manager package as fired on "cut-paste or rename") and any host that calls the controller directly.

**State ownership**: stateless; the guard is a pure helper beside the create/rename validators in `libs/chat-hooks/src/files/useDialFileMutations/file-name-validation.ts` and adds no state or context.

**Memoisation**: `onCopyFiles` and `onMoveToFiles` stay single `useCallback`s; the helper's only extra input, `rootLabel`, is already in their dependency lists.

**Observability**: none beyond the notification; no metric is emitted.

#### Scenario: Copying a folder into a same-named folder is refused

- **WHEN** `onCopyFiles` is called with one folder item whose `destinationUrl` is `/My files/reports/Reports/`
- **THEN** `copyFiles` is not called, no copy loader opens, and one Error notification with `TransferSameAsParentFolder` is emitted

#### Scenario: Moving a folder into a same-named folder is refused

- **WHEN** `onMoveToFiles` is called with one folder item moving from `/My files/q1/` to `/My files/reports/q1/q1/`
- **THEN** neither `moveFiles` nor `renameFiles` is called and one Error notification with `TransferSameAsParentFolder` is emitted

#### Scenario: The comparison ignores case and surrounding spaces

- **WHEN** the destination parent is named `reports` and the placed folder is named `Reports`
- **THEN** the batch is refused

#### Scenario: One conflicting folder refuses the whole batch

- **WHEN** a batch holds a conflicting folder and a folder that would be fine
- **THEN** no request is sent for either, and one notification is emitted

#### Scenario: A transfer into the section root is allowed

- **WHEN** a folder named like the root's display label is copied or moved into the section root
- **THEN** the guard does not refuse it and the request is sent as before

#### Scenario: A file named like its destination folder is allowed

- **WHEN** a file item named `reports` is copied or moved into the folder `/My files/reports/`
- **THEN** the guard does not refuse it

#### Scenario: A rename or copy within the parent to the parent's name is refused

- **WHEN** `onMoveToFiles` receives a folder rename `/My files/reports/x` to `/My files/reports/reports`, or `onCopyFiles` receives the same pair
- **THEN** no request is sent and one Error notification with `TransferSameAsParentFolder` is emitted

#### Scenario: A rename or Duplicate to another name is unaffected

- **WHEN** `onCopyFiles` receives a Duplicate `/My files/reports/x` to `/My files/reports/x copy`, or `onMoveToFiles` receives a rename to a name other than the parent's
- **THEN** the guard does not refuse it and the request is sent as before

#### Scenario: A keep-both name that matches the destination parent is refused

- **WHEN** `onCopyFiles` receives the folder `/My files/reports/` with a `destinationUrl` of `/My files/reports (1)/reports (1)/`, as Keep both produces for a destination `/My files/reports (1)/` that already holds `reports`
- **THEN** no request is sent and one Error notification with `TransferSameAsParentFolder` is emitted

#### Scenario: An unchanged path is not refused

- **WHEN** `onMoveToFiles` receives an existing `/My files/reports/reports` whose `sourceUrl` equals its `destinationUrl`
- **THEN** the guard does not refuse it and the request is sent as before

#### Scenario: A batch without a conflict behaves as before

- **WHEN** no folder in the batch would take its new parent's name
- **THEN** `copyFiles` / `moveFiles` / `renameFiles` are called, loaders open and success events are emitted exactly as specified elsewhere in this capability
