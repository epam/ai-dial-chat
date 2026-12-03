# Spec Delta

## MODIFIED Requirements

### Requirement: POST /api/v1/prompts/folders creates an empty folder

The backend SHALL expose `POST /api/v1/prompts/folders` in `PromptController` (`version: '1'`). The body is `CreatePromptFolderDto`:

```
{
  "name":     "<string @IsString @IsDialResourceName()>",
  "parentId": "<string | undefined @IsOptional @ValidateIf(non-empty) @IsString @IsDialResourceId()>"
}
```

`name` follows the same resource-name rule as a prompt name on `POST /api/v1/prompts` (no `/`, none of the characters in that rule, not `.` or `..`, at most 255 UTF-8 bytes; letters of any script are allowed). `parentId` is empty (the root) or a relative path validated by the rule of the `dial-resource-id-validation` capability, the same as `folderId` on create.

The service (`PromptsFolderService.createFolder`):
1. Derives the full folder path: `{parentId ? parentId + '/' : ''}{name}`.
2. Rejects with 409 if a sentinel already exists at that path — the sentinel write is sent with `If-None-Match: *`, and DIAL Core's `412` is mapped to `409`.
3. Writes sentinel resource `prompts/{sessionBucket}/{folderPath}/.folder` (empty content) to DIAL Core.
4. Returns HTTP 201 with `PromptFolderResponseDto`: `{ "id": "<folderPath>", "name": "<name>" }`.

Error codes:
- `400 Bad Request` — DTO validation fails (name contains `/`, or a character DIAL Core rejects)
- `401 Unauthorized` — missing or invalid session
- `409 Conflict` — folder already exists at that path
- `502 Bad Gateway` — DIAL Core write failed
- `500 Internal Server Error` — unexpected failure

#### Scenario: Creating a root folder returns 201

- **WHEN** `POST /api/v1/prompts/folders` is called with `{ "name": "Work" }`
- **THEN** the response is 201 with `{ "id": "Work", "name": "Work" }`
- **AND** sentinel resource `prompts/{bucket}/Work/.folder` exists in DIAL Core

#### Scenario: Creating a nested folder returns 201

- **WHEN** `POST /api/v1/prompts/folders` is called with `{ "name": "AI", "parentId": "Work" }`
- **THEN** the response is 201 with `{ "id": "Work/AI", "name": "AI" }`

#### Scenario: A non-Latin folder name is accepted

- **WHEN** `POST /api/v1/prompts/folders` is called with `{ "name": "Работа" }`
- **THEN** the response is 201 with `{ "id": "Работа", "name": "Работа" }`

#### Scenario: Duplicate folder returns 409

- **WHEN** `POST /api/v1/prompts/folders` is called for a path whose sentinel already exists
- **THEN** the response is 409

#### Scenario: Unsafe name or parent path returns 400

- **WHEN** `name` contains `/`, `\`, `%` or a control character, or `parentId` has an empty, `.` or `..` segment
- **THEN** the response is 400 and nothing is written

### Requirement: PUT /api/v1/prompts/folders?path= renames a folder

The backend SHALL expose `PUT /api/v1/prompts/folders` with a required `path` query parameter. The body is `RenamePromptFolderDto`:

```
{
  "name": "<string @IsString @IsDialResourceName()>"
}
```

The `path` query parameter (here and on `DELETE /api/v1/prompts/folders`) is validated by `RequiredPromptPathDto`: 1–2048 characters, a relative path validated by the rule of the `dial-resource-id-validation` capability (the same as `parentId` on create), so folders created by older clients with non-Latin or punctuated names stay renamable and deletable.

The service:
1. Verifies the folder exists (at least one file with the given path prefix, or a sentinel at that path).
2. Rejects with 409 if the new path (parent unchanged, new name) already exists.
3. Moves all DIAL prompt resources under `prompts/{bucket}/{oldPath}/` to `prompts/{bucket}/{newPath}/` using parallel write + delete pairs.
4. Updates sentinels accordingly.
5. Returns HTTP 200 with `PromptFolderResponseDto` for the renamed folder.

Error codes:
- `400 Bad Request` — DTO validation fails
- `401 Unauthorized` — missing or invalid session
- `404 Not Found` — no folder exists at the given path
- `409 Conflict` — target folder name already exists
- `502 Bad Gateway` — DIAL Core operation failed
- `500 Internal Server Error` — unexpected failure

#### Scenario: Renaming a folder updates all prompt paths

- **WHEN** `PUT /api/v1/prompts/folders?path=Work` is called with `{ "name": "Projects" }`
- **AND** prompts exist at `Work/task1` and `Work/AI/task2`
- **THEN** the response is 200 with `{ "id": "Projects", "name": "Projects" }`
- **AND** the prompts are now at `Projects/task1` and `Projects/AI/task2`
- **AND** `Work` no longer appears in `GET /api/v1/prompts` `folders`

#### Scenario: Rename to existing name returns 409

- **WHEN** a folder named `Projects` already exists at root
- **AND** `PUT /api/v1/prompts/folders?path=Work` is called with `{ "name": "Projects" }`
- **THEN** the response is 409

#### Scenario: A folder with a non-Latin path can be renamed

- **WHEN** `PUT /api/v1/prompts/folders?path=%D0%A0%D0%B0%D0%B1%D0%BE%D1%82%D0%B0` is called with `{ "name": "Work" }` and that folder exists
- **THEN** the response is 200 with `{ "id": "Work", "name": "Work" }`

#### Scenario: Traversal path returns 400

- **WHEN** `path` contains an empty, `.` or `..` segment, or a backslash
- **THEN** the response is 400

### Requirement: POST /api/v1/prompts/move?id= moves a prompt to a different folder

`POST /api/v1/prompts/move` SHALL accept a single required `id` query parameter carrying the prompt's full resource path (`prompts/{bucket}/{path}`, validated as on `GET /api/v1/prompts/item`) and `MovePromptDto { targetFolderId }`. The service moves the exact resource named by `id`, relying on DIAL Core to grant or reject the write — the caller's own prompt and a writable shared prompt in another bucket are handled by the identical code path, with no branch on whose bucket `id` names. `targetFolderId` remains a bucket-relative folder path (empty for the root, otherwise a relative path under the same rule as `folderId` on create), since the moved prompt always stays within the same bucket `id` already names. It preserves the existing target-path conflict check, write-new/delete-old sequence, timestamps, and `400`/`401`/`404`/`409`/`502`/`500` errors.

#### Scenario: Moving a personal prompt

- **WHEN** `POST /api/v1/prompts/move?id=prompts%2Fmy-bucket%2Fgreeting` is called with `{ "targetFolderId": "Work" }`
- **THEN** the caller's prompt moves to `prompts/my-bucket/Work/greeting`

#### Scenario: Moving a writable shared prompt preserves its owner

- **WHEN** `POST /api/v1/prompts/move?id=prompts%2Fowner-bucket%2Fgreeting` is called with `{ "targetFolderId": "Work" }` by a requestor with `WRITE`
- **THEN** the operation targets `prompts/owner-bucket/Work/greeting` and never the caller's own bucket

#### Scenario: Moving a prompt with a non-Latin name

- **WHEN** `POST /api/v1/prompts/move?id=prompts%2Fmy-bucket%2F%D0%BC%D0%BE%D0%B9%20%D0%BF%D1%80%D0%BE%D0%BC%D1%82` is called with `{ "targetFolderId": "Работа" }`
- **THEN** the prompt moves to `prompts/my-bucket/Работа/мой промт`

#### Scenario: Move conflict returns 409

- **WHEN** the target path already exists in the resolved bucket
- **THEN** the response status is 409

#### Scenario: Malformed id is rejected before any DIAL Core call

- **WHEN** `id` is not a well-formed prompt resource id (wrong prefix, missing bucket, empty/`.`/`..` segment including encoded forms, backslash, control character)
- **THEN** the response status is 400

#### Scenario: Unsafe target folder returns 400

- **WHEN** `targetFolderId` has an empty, `.` or `..` segment
- **THEN** the response status is 400
