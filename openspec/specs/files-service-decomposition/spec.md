# Spec: files-service-decomposition

## Purpose

The ownership map for the split files-domain services, and the contracts that split must preserve.
## Requirements
### Requirement: Files domain service ownership map

The backend SHALL implement the files feature's business logic in `apps/chat-api/src/files/` as eight single-concern injectable services, each (except `FilesArchiveUploadService`, which reaches DIAL Core only through `FilesUploadService`) constructor-injecting `DialClientService` (`apps/chat-api/src/dial/dial-client.service.ts`) and `ConfigService` directly — never extending a base class:

- `FilesListingService` (`listing/files-listing.service.ts`) — read-only listing/metadata (`listFiles`, `listPublicFiles`, `listSharedFiles`, `listSharedByMe`, `getFileMetadata`) plus the shared recursive folder-traversal primitive (`expandFolderContents`, `buildArchivePath`, and the private `getRelativeChildPath`) used by every batch and archive-download operation below. The bucket-relative path helper `toRelativePath` lives in `dial-resource-path.util.ts`, alongside `encodeDialFilePath`, and is imported by the listing, download, and archive services.
- `FilesUploadService` (`upload/files-upload.service.ts`) — single-file upload and the shared DIAL Core upload transport (`uploadFileStream`: multipart streaming, create-only `If-None-Match`, upload watchdog).
- `FilesArchiveUploadService` (`upload/files-archive-upload.service.ts`) — ZIP archive upload (`uploadArchive`): limits and timeout, central-directory scan, per-entry temp staging, conflict renaming and temp cleanup; injects `ConfigService` and `FilesUploadService` and uploads every entry through `FilesUploadService.uploadFileStream`. Its dependency-free helpers (`resolveArchiveEntryPath`, `decodeArchiveEntryName`, `buildDeduplicatedFilePath`) live in the pure module `upload/archive-upload.ts`.
- `FilesFolderService` (`folder/files-folder.service.ts`) — folder creation; injects `FilesUploadService` for the marker-file write.
- `FilesDownloadService` (`download/files-download.service.ts`) — single-file download; returns `{ stream, headers }`.
- `FilesArchiveDownloadService` (`archive/files-archive-download.service.ts`) — zip download; injects `FilesListingService` for folder expansion; returns an `ArchiveDownloadResult` (`{ stream, headers, abortOnDisconnect }`) rather than writing to an Express `Response` directly.
- `FilesSharingService` (`sharing/files-sharing.service.ts`) — share/revoke/discard.
- `FilesBatchOperationsService` (`batch/files-batch-operations.service.ts`) — delete/rename/copy/move; injects `FilesListingService` for `expandFolderContents`; the four operations share one private folder fan-out helper (`runFolderFanOut`) rather than four hand-copied implementations, and rename, copy and move additionally share one private transfer pipeline (`transferFiles` → `transferItem` → `transferFileItem` / `transferFolderItem`) parameterized by a `FileTransferKind` (`apps/chat-api/src/files/types/file-transfer-kind.enum.ts`) whose per-operation differences — the DIAL Core SDK operation (`moveResource` or `copyResource`), the `handleDialSdkError` operation tag, the per-item failure and partial-failure strings, the log names, whether `overwrite` is honored (rename always sends `false`), and whether a destination inside the source is rejected (move only) — live in one `FILE_TRANSFER_STRATEGIES` record in `batch/file-transfer-strategy.ts`, not in per-operation method copies.

`FilesService` (`files.service.ts`) SHALL remain as a thin facade that `FilesController` continues to inject unchanged, delegating each of its public methods to the owning service above. No file under `apps/chat-api/src/files/` other than test files SHALL exceed approximately 400 lines; `files.service.ts` SHALL be approximately 100–150 lines.

#### Scenario: Controller and facade wiring is unaffected by the split

- **WHEN** `FilesController` is constructed
- **THEN** its only files-domain dependency is `FilesService` (alongside `ConfigService`, which it reads for `ALLOWED_IFRAME_ORIGINS`), and every route handler body other than `download-archive` is unchanged

#### Scenario: Each sub-service is independently unit-testable

- **WHEN** a test constructs `FilesBatchOperationsService` directly (via `@nestjs/testing`)
- **THEN** it only needs to provide mocks for `DialClientService`, `ConfigService`, and `FilesListingService` — no other sub-service's dependencies are required

#### Scenario: Rename, copy and move run through one transfer pipeline

- **WHEN** `files-batch-operations.service.ts` is inspected
- **THEN** it calls `copyResource`/`moveResource` in exactly one place, declares no per-operation `*FileItem`/`*FolderItem` method for rename, copy or move, and `renameFiles`, `copyFiles` and `moveFiles` delegate to the shared pipeline with their `FileTransferKind`

#### Scenario: Per-operation behavior is preserved by the strategy record

- **WHEN** the existing `files-batch-operations.service.spec.ts` suite runs against the deduplicated service
- **THEN** every test passes unchanged — including rename never overwriting, the move-only "Cannot move a folder into itself or its subfolders" rejection, the 400-conflict probe, and the "Partial rename" / "Partial copy" / "Partial move" strings

#### Scenario: Archive upload is owned by its own service

- **WHEN** `files-upload.service.ts` is inspected
- **THEN** it contains no ZIP parsing, archive limit, temp staging or conflict-retry code, and `FilesService.uploadArchive` delegates to `FilesArchiveUploadService.uploadArchive`

#### Scenario: Archive upload reaches DIAL Core only through the upload transport

- **WHEN** `files-archive-upload.service.ts` is inspected
- **THEN** its constructor declares only `ConfigService` and `FilesUploadService` (no `DialClientService`), it makes no direct `fetchCore` or SDK client call, and every entry upload goes through `FilesUploadService.uploadFileStream`
- **AND** a unit test of `FilesArchiveUploadService` mocks DIAL Core at the `DialClientService` behind a real `FilesUploadService`, so the archive pipeline is exercised against the same create-only transport it uses in production

### Requirement: No REST contract change from the split

Splitting `FilesService` into sub-services SHALL NOT change any route path, HTTP method, request/response DTO shape, status code, or (barring an explicitly documented and verified exception) generated OpenAPI schema name for any `/api/v1/files/*` endpoint.

#### Scenario: Every existing file-manager spec scenario still holds

- **WHEN** any scenario documented in `file-manager-sharing`, `file-manager-upload-archive`, `file-manager-copy-move`, `file-manager-delete-api`, `file-manager-download`, `file-manager-rename-api`, or `file-manager-folder-creation` is exercised against the post-split backend
- **THEN** the observed HTTP request/response behavior is identical to before the split; only the internal service and file that implements it has changed

#### Scenario: OpenAPI drift is verified, not assumed

- **WHEN** the six duplicate `*ItemNodeType` enums are consolidated into `DialFileNodeType`
- **THEN** `npm run openapi:check` passes with no unexpected diff in `libs/chat-api-client/`, or the diff is explicitly documented and accepted before merge

### Requirement: HTTP-agnostic archive download contract

`FilesArchiveDownloadService`'s public method for building a ZIP archive SHALL return a stream and header metadata (mirroring the existing `FilesDownloadService.downloadFile` → `{ stream, headers }` contract) rather than accepting a response object. `FilesController` SHALL be the only place in the files domain that writes a download route's response, and it SHALL do so through the HTTP response operations of `apps/chat-api/src/http/` on an `HttpResponse`, never through an Express `Response`.

#### Scenario: Archive download route pipes a returned stream

- **WHEN** `POST /api/v1/files/download-archive` is handled
- **THEN** `FilesController` calls the facade and receives a `{ stream, headers, abortOnDisconnect }` result. Through the response operations, it applies the headers, flushes them, aborts the archive when the response closes before it ends, and pipes the stream as the body. No `FilesService` or sub-service method receives `@Res()` as a parameter
- **AND** the response headers, the bytes and the disconnect behavior are the same as before this change

#### Scenario: No Express types in the service layer

- **WHEN** `apps/chat-api/src/files/**/*.service.ts` (excluding the controller) is searched for `express`/`Response`/`Request` imports
- **THEN** no matches are found

### Requirement: Files controller specs are organized per concern

The cases of `FilesController` SHALL live in per-concern spec files in `apps/chat-api/src/files/tests/`:

| File | Describe blocks |
| --- | --- |
| `files.controller.upload.spec.ts` | upload, uploadFileContent (DIAL Core stubbed), upload-archive |
| `files.controller.download.spec.ts` | download, downloadArchive, html-preview-frame |
| `files.controller.listing.spec.ts` | listFiles, getFileMetadata, listPublicFiles, listSharedFiles, listSharedByMe |
| `files.controller.mutations.spec.ts` | createFolder, deleteFiles, renameFiles, copyFiles, moveFiles |
| `files.controller.sharing.spec.ts` | revokeAccess, discardShared |

Every describe SHALL keep its `FilesController — <operation>` name. Shared constants and the Nest application builders SHALL live in `files-controller.fixtures.ts`, and every function it exports SHALL declare its return type.

Splitting SHALL NOT drop, rename or weaken a case.

#### Scenario: Each file passes alone

- **WHEN** any one of the five files runs on its own
- **THEN** all of its cases pass
