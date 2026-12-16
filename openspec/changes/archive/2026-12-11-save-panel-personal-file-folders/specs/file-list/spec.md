## ADDED Requirements

### Requirement: List the caller's file folders

The system SHALL expose `GET /api/v1/files/folders` in `FilesController` (`apps/chat-api/src/files/files.controller.ts`). It lists the folders directly under one path of the caller's own files bucket, one level, folders only.

**Request**

- Query: `ListResourceFoldersQueryDto` (`apps/chat-api/src/common/dto/resource-folder.dto.ts`), with optional `path`, a plain-text folder path relative to the bucket. An omitted or empty path is the root. It is validated by `IsDialCorePath` and `RESOURCE_FOLDER_PATH_PATTERN`, exactly as `GET /api/v1/applications/folders` validates it.
- Bucket: the authenticated session's `bucket` (`SessionUser.bucket`). The client never sends a bucket, so the endpoint can only list the caller's own files bucket.

**Behavior**

`FilesListingService.listFileFolders` (`apps/chat-api/src/files/listing/files-listing.service.ts`) SHALL list through `listDialResourceFolders` (`apps/chat-api/src/common/utils/dial-resource-transfer.ts`) with `DialResourceType.Files` and the caller's bearer headers. That call follows every metadata page, decodes names, and lists a folder that does not exist as empty.

At the bucket root it SHALL drop the folders named in `RESERVED_ROOT_FOLDER_NAMES` (`apps/chat-api/src/files/files.constants.ts`), the same folders `GET /api/v1/files/list` hides. Nothing is cached. The upstream request runs on every call, as for the application and toolset folder listings, so a folder created in File Manager is listed on the next request.

**Response** `200 OK`: `ResourceFoldersResponseDto`.

```http
GET /api/v1/files/folders?path=Design
```

```json
{
  "folders": [
    { "name": "Mockups", "path": "Design/Mockups" },
    { "name": "Audit 2026", "path": "Design/Audit 2026" }
  ]
}
```

**Errors**

- `400`: `path` fails validation, for example a leading, trailing or doubled `/`, or a dot segment.
- `401`: no valid session.
- `502`: DIAL Core answered with an error.
- `503`: DIAL Core is unreachable or timed out.

DIAL Core failures are mapped by `handleDialSdkError` and documented with `@ApiDialCoreErrors()`. Logs carry no token and no bucket contents beyond the path.

**Generated client**

- operationId `listFileFolders`, so `FilesApi.listFileFolders({ path })` in `@epam/ai-dial-chat-api-client`.
- Request DTO: `ListResourceFoldersQueryDto`. Response DTO: `ResourceFoldersResponseDto`.
- The frontend calls the normal (non-`Raw`) method through the `listFileFolders(path)` wrapper in `apps/chat/src/server-api/files.api.ts`.

**Authorization:** any authenticated user. No role or feature flag gates it, because it lists only the caller's own bucket.

#### Scenario: Root folders listed

- **WHEN** an authenticated user with File Manager folders `Reports` and `Design` calls `GET /api/v1/files/folders`
- **THEN** the response is `200` with `{ "folders": [{ "name": "Reports", "path": "Reports" }, { "name": "Design", "path": "Design" }] }` in DIAL Core order, and no file entries

#### Scenario: Nested path

- **WHEN** the user calls `GET /api/v1/files/folders?path=Design`
- **THEN** only the folders directly under `files/{bucket}/Design/` are returned, each with its full plain path

#### Scenario: Reserved root folders are hidden

- **WHEN** the files bucket root holds `.client_data`, `clientdata` and `Reports`
- **THEN** the root listing returns only `Reports`

#### Scenario: Missing folder lists as empty

- **WHEN** the user calls `GET /api/v1/files/folders?path=Nope` and DIAL Core answers `404`
- **THEN** the response is `200` with `{ "folders": [] }`

#### Scenario: Invalid path rejected

- **WHEN** the user calls `GET /api/v1/files/folders?path=a//b` or `path=../x`
- **THEN** the response is `400` and DIAL Core is not called

#### Scenario: DIAL Core unavailable

- **WHEN** the metadata request times out
- **THEN** the response is `503`

#### Scenario: Unauthenticated

- **WHEN** the request carries no valid session
- **THEN** the response is `401`
