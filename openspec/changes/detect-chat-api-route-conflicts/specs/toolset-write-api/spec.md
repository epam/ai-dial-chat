# Spec Delta

## MODIFIED Requirements

### Requirement: List Personal toolset folders
The system SHALL expose `GET /api/v1/toolset-folders` with optional query `path` (validated with `@IsDialCorePath()`; empty = root). It returns `200` `ResourceFoldersResponseDto { folders: { name, path }[] }`: the FOLDER nodes directly under `toolsets/{sessionBucket}/{path}/`, listed through the DIAL SDK toolset-metadata call. The list is not cached.

#### Scenario: Listing does not collide with toolset lookup
- **WHEN** an authenticated user calls `GET /api/v1/toolset-folders`
- **THEN** the folder listing of the caller's root toolset folder is returned

#### Scenario: Generated client contract
- **WHEN** the OpenAPI document is generated
- **THEN** operationId `listToolsetFolders` (tag `toolsets`, normal generated method `ToolsetsApi.listToolsetFolders`, used by `apps/chat/src/server-api/toolsets.ts`) is documented at `/api/v1/toolset-folders` with errors `400`, `401`, `502`, `503`, and `/api/v1/toolsets/folders` carries no folder-listing operation

#### Scenario: Nested folder listing
- **WHEN** an authenticated user calls `GET /api/v1/toolset-folders?path=Search`
- **THEN** the response is `200 {"folders":[{"name":"Web","path":"Search/Web"}]}` for a caller whose `Search` folder holds one folder `Web`

#### Scenario: Toolset named folders is readable
- **WHEN** an authenticated user calls `GET /api/v1/toolsets/folders`
- **THEN** the request is handled as a lookup of the toolset named `folders` (its toolset, or `404` when none exists), not as a folder listing

#### Scenario: Invalid folder path is rejected
- **WHEN** an authenticated user calls `GET /api/v1/toolset-folders?path=../other`
- **THEN** the endpoint answers `400` and does not call DIAL Core
