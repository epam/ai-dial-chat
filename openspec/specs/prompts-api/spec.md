# prompts-api Specification

## Purpose

The personal and organisation prompt endpoints, the prompt data model, and the generated client for both.

## Requirements

### Requirement: Prompt entity data model

A prompt SHALL be represented by `PromptResponseDto` with its full DIAL Core resource path as identity, content fields, and ownership information applicable to the requestor:

```json
{
  "id": "prompts/owner-bucket/Work/AI/summarize",
  "name": "summarize",
  "description": "Summarize a document",
  "content": "Summarize the following text:",
  "folderId": "Work/AI",
  "author": "owner@example.com",
  "createdAt": 1700000000000,
  "updatedAt": 1700000001000,
  "isMy": false,
  "canEdit": true,
  "sharedWithMe": true,
  "permissions": ["READ", "WRITE"]
}
```

`id` is the full resource path `prompts/{bucket}/{path}` — the same shape every other resource type (`applications/`, `toolsets/`, `conversations/`, `skills/`) already exposes. There is no separate `bucket` field; a bucket is recoverable by parsing `id` wherever a caller still needs it in isolation. `folderId` is derived by dropping the last path segment of `id`'s `{path}` portion. `isMy`, `canEdit`, and `sharedWithMe` are requestor-relative flags. Every endpoint that returns a single prompt (get by `id`, update, move) SHALL compute them the same way the list endpoint does, relative to the caller's session bucket rather than the bucket `id` names: `isMy` is true only when the `id` bucket equals the session bucket; a prompt in any other non-`public` bucket SHALL report `isMy: false` and `sharedWithMe: true`; `canEdit` SHALL follow the `WRITE` permission DIAL Core reports for the requestor on that resource's metadata (requested with `permissions=true` on the metadata read the BFF already performs, so no extra round trip), falling back to `isMy` when no permissions are reported. A successful update or move SHALL report `canEdit: true`, because the write itself proves write access. `permissions` carries the upstream READ/WRITE/SHARE values when available. An organisation prompt's `id` SHALL use the `public` bucket segment (`prompts/public/{path}`) and SHALL always return `isMy: false`, `canEdit: false`, and `sharedWithMe: false`, even if upstream metadata unexpectedly includes `WRITE`.

#### Scenario: Writable shared prompt reports its owner and permissions

- **WHEN** another user shares `prompts/owner-bucket/Work/AI/summarize` with `READ` and `WRITE`
- **THEN** its response contains `id: 'prompts/owner-bucket/Work/AI/summarize'`, `isMy: false`, `canEdit: true`, `sharedWithMe: true`, and both permissions

#### Scenario: Shared prompt fetched by id reports requestor-relative flags

- **WHEN** a caller whose session bucket is `caller-bucket` requests `GET /api/v1/prompts/item?id=prompts/owner-bucket/Work/AI/summarize` and DIAL Core reports only `READ` for that resource
- **THEN** the response contains `isMy: false`, `canEdit: false`, `sharedWithMe: true`, and `permissions: ['READ']`

#### Scenario: Own prompt fetched by id is mine

- **WHEN** the same caller requests `GET /api/v1/prompts/item?id=prompts/caller-bucket/Work/note`
- **THEN** the response contains `isMy: true`, `canEdit: true`, and `sharedWithMe: false`

#### Scenario: Updating or moving a writable shared prompt keeps it shared

- **WHEN** the caller updates or moves `prompts/owner-bucket/Work/AI/summarize` and DIAL Core accepts the write
- **THEN** the response contains `isMy: false`, `canEdit: true`, and `sharedWithMe: true`

#### Scenario: Organisation prompt is always read-only

- **WHEN** organisation prompt metadata contains `WRITE`
- **THEN** the BFF response still contains `canEdit: false` and `id` carries the `prompts/public/` prefix

---

### Requirement: GET /api/v1/prompts lists personal prompts

`GET /api/v1/prompts` SHALL be the aggregate catalog listing for an authenticated requestor. It returns `PromptListResponseDto` with personal, shared, and organisation namespaces in one response:

```json
{
  "prompts": [],
  "folders": [],
  "sharedWithMe": [],
  "publicPrompts": [],
  "publicFolders": []
}
```

The personal and organisation metadata listings SHALL request `permissions=true`. Personal prompt editability SHALL be derived from `WRITE` when permissions are returned. Shared prompt editability SHALL be derived from the permissions returned by `getSharedResources`. Organisation prompts SHALL be forced read-only.

The BFF SHALL collect personal/shared and organisation namespaces concurrently. If one namespace rejects, it SHALL log a warning and return the other with the failed namespace empty. If both reject, the endpoint SHALL propagate an upstream error.

#### Scenario: One browser request receives all namespaces

- **WHEN** an authenticated client calls `GET /api/v1/prompts`
- **THEN** no second public-list request is needed to populate the catalog

#### Scenario: Organisation listing fails independently

- **WHEN** personal/shared listing succeeds and organisation listing fails
- **THEN** the response is 200 with personal/shared values and empty `publicPrompts`/`publicFolders`

#### Scenario: Both upstream listings fail

- **WHEN** both personal/shared and organisation listings reject
- **THEN** the endpoint returns the mapped upstream failure rather than a successful empty catalog

---

### Requirement: POST /api/v1/prompts creates a personal prompt

The backend SHALL expose `POST /api/v1/prompts`. The endpoint accepts `CreatePromptDto`:

```
{
  "name":         "<string @IsString @IsDialResourceName()>",
  "description":  "<string | undefined @IsString @MaxLength(2000) @IsOptional>",
  "content":      "<string @IsString @MaxLength(50000)>",
  "folderId":     "<string | undefined @IsOptional @ValidateIf(non-empty) @IsString @IsDialResourceId()>"
}
```

`name` SHALL follow the application's resource-name rule, the same one projects, conversation renames and the file manager apply to new names (`isValidDialResourceName` in `apps/chat-api/src/common/validators/dial-entity-name.validator.ts`): at most 255 UTF-8 bytes, no leading or trailing whitespace, none of `: ; , = / \ { } % & " ? #`, no tab, NUL, control or bidi-override character, and not `.` or `..`. This is deliberately stricter than DIAL Core, which rejects only `/ { } "` and control characters in a segment; `?` and `#` are rejected because a prompt id is raw and `isDialResourceId` rejects those two, so a prompt named with one could not be read, updated, moved or deleted. Every name the rule accepts SHALL stay addressable by the id built from it. Letters of any script, digits, spaces and emoji are allowed. The names Core reserves for complex resources (`v`, `files`, `.dial-resource`, `.dial-folder` in `ComplexResourceService` of `ai-dial-core`, used by projects and skills) are not reserved for prompts, which are simple resources. The 255-byte limit subsumes the former 256-character bound, so no separate `@MaxLength` is declared on `name`. `folderId` SHALL be empty (the root) or a relative path validated by the rule of the `dial-resource-id-validation` capability.

On success, the service:
1. Derives the storage path as `{folderId ? folderId + '/' : ''}{name}`.
2. Creates the DIAL prompt resource `prompts/{sessionBucket}/{path}` via the SDK using a
   create-only precondition (`If-None-Match: *`); there is no separate existence pre-check.
3. Rejects with 409 when DIAL Core answers that precondition with 412 (a prompt at that path already exists).
4. Takes `createdAt` and `updatedAt` from the save response's `ITEM` metadata, reading the prompt metadata separately only when the save response carries none.
5. Returns HTTP 201 with `PromptResponseDto`, whose `id` is the full resource path `prompts/{sessionBucket}/{path}`.

Error codes:
- `400 Bad Request` — DTO validation fails
- `401 Unauthorized` — missing or invalid session
- `409 Conflict` — a prompt with the same name already exists at the given `folderId`
- `502 Bad Gateway` — DIAL Core write failed
- `500 Internal Server Error` — unexpected failure

#### Scenario: Creating a root-level prompt returns 201

- **WHEN** `POST /api/v1/prompts` is called with `{ "name": "greeting", "content": "You are a helpful assistant." }`
- **THEN** the response status is 201 and the body contains `id: "prompts/{sessionBucket}/greeting"`, `folderId: ""`, `content: "You are a helpful assistant."`

#### Scenario: Creating a prompt in a subfolder returns 201

- **WHEN** `POST /api/v1/prompts` is called with `{ "name": "ai-prompt", "content": "...", "folderId": "Work/AI" }`
- **THEN** the response status is 201 and `id: "prompts/{sessionBucket}/Work/AI/ai-prompt"`, `folderId: "Work/AI"`

#### Scenario: A non-Latin name is accepted

- **WHEN** `POST /api/v1/prompts` is called with `{ "name": "мой промт", "content": "..." }`
- **THEN** the response status is 201 and `id` is `prompts/{sessionBucket}/мой промт`

#### Scenario: Duplicate prompt returns 409

- **WHEN** `POST /api/v1/prompts` is called with a name/folderId combination that already exists
- **THEN** the response status is 409

#### Scenario: Name containing slash returns 400

- **WHEN** `POST /api/v1/prompts` is called with `{ "name": "bad/name", "content": "..." }`
- **THEN** the response status is 400

#### Scenario: Name containing a character Core rejects returns 400

- **WHEN** `POST /api/v1/prompts` is called with a `name` containing `\`, `%`, `&`, `:` or a control or bidi-override character, or equal to `.` or `..`, or longer than 255 UTF-8 bytes
- **THEN** the response status is 400

#### Scenario: Names that were reserved for other resources are accepted

- **WHEN** `POST /api/v1/prompts` is called with `{ "name": "files", "content": "..." }`
- **THEN** the response status is 201 and `id` is `prompts/{sessionBucket}/files`

#### Scenario: Folder path with a traversal segment returns 400

- **WHEN** `POST /api/v1/prompts` is called with `folderId` equal to `Work/../x`, `Work//AI`, `Work\AI` or `%2e%2e/x`
- **THEN** the response status is 400

#### Scenario: Content exceeding 50000 chars returns 400

- **WHEN** `POST /api/v1/prompts` is called with `content` of length 50001
- **THEN** the response status is 400

---

### Requirement: GET /api/v1/prompts/item?id= retrieves a specific prompt

`GET /api/v1/prompts/item` SHALL accept a single required `id` query parameter carrying the full resource path `prompts/{bucket}/{path}`. The BFF reads that exact DIAL resource and relies on DIAL Core to authorize access — whether `bucket` is the caller's own session bucket or another user's bucket for a prompt shared with the caller makes no difference to how the request is shaped, only to whether DIAL Core grants it.

`id` SHALL be accepted when it starts with `prompts/{bucket}/` (bucket made of letters, digits, `_`, `.` and `-`; `PROMPT_ID_PREFIX_PATTERN` in `apps/chat-api/src/prompts/constants/prompt-path.constants.ts`) and is a well-formed DIAL resource id under the `dial-resource-id-validation` capability, which the share endpoints already apply to the same prompt ids; the id is at most 2048 characters. Any prompt DIAL Core can store and list — including names with non-Latin letters, emoji, spaces, parentheses, commas, ampersands or bidi-override characters — is therefore addressable by its own id.

Error codes remain `400`, `401`, `404`, `502`, and `500` as defined by the base prompts API.

#### Scenario: Personal prompt is read by its own id

- **WHEN** `GET /api/v1/prompts/item?id=prompts%2Fmy-bucket%2FWork%2FAI%2Fsummarize` is called by the owner
- **THEN** the service reads `prompts/my-bucket/Work/AI/summarize` and DIAL Core authorizes it as the caller's own resource

#### Scenario: Shared prompt is read by its owner-qualified id

- **WHEN** `GET /api/v1/prompts/item?id=prompts%2Fowner-bucket%2FWork%2FAI%2Fsummarize` is called by a user the owner shared it with
- **THEN** the service reads `prompts/owner-bucket/Work/AI/summarize` and DIAL Core authorizes it via the share grant

#### Scenario: A prompt with a non-Latin name is read by its id

- **WHEN** `GET /api/v1/prompts/item?id=prompts%2Fmy-bucket%2F%D0%BC%D0%BE%D0%B9%20%D0%BF%D1%80%D0%BE%D0%BC%D1%82` is called by the owner
- **THEN** the service reads `prompts/my-bucket/мой промт`

#### Scenario: Non-existent prompt returns 404

- **WHEN** the resolved prompt does not exist
- **THEN** the response status is 404

#### Scenario: Malformed id is rejected before any DIAL Core call

- **WHEN** `id` is missing the bucket segment, names another resource type, or contains an empty, `.` or `..` segment (including `%2e%2e` or `..%2F`), a backslash, or a control character
- **THEN** the response status is 400

---

### Requirement: PUT /api/v1/prompts?id= updates a prompt

`PUT /api/v1/prompts` SHALL accept a single required `id` query parameter (the full resource path, validated as on `GET /api/v1/prompts/item`) and `UpdatePromptDto`. A supplied `name` SHALL follow the same resource-name rule as on create. When `name` is omitted, or equals the last segment of the id, the prompt is not renamed and keeps its path; an omitted `name` also keeps the display name stored in the prompt (which may differ from the last path segment for a prompt written by an older client or imported) instead of replacing it with the path segment. The BFF updates exactly the resource named by `id`; DIAL Core grants or rejects the write based on the caller's actual permissions on that resource — the caller's own prompt and a writable shared prompt in another bucket are handled by the identical code path, with no branch on whose bucket `id` names. Rename keeps the existing write-new/delete-old behavior and conflict/error semantics, and the response's `id` reflects the new path within the same bucket segment.

#### Scenario: Updating a personal prompt

- **WHEN** `PUT /api/v1/prompts?id=prompts%2Fmy-bucket%2FWork%2Fgreeting` is called by the resource's owner
- **THEN** the prompt at `prompts/my-bucket/Work/greeting` is updated and the response is 200

#### Scenario: Updating a writable shared prompt

- **WHEN** `PUT /api/v1/prompts?id=prompts%2Fowner-bucket%2FWork%2Fgreeting` is called by a requestor with `WRITE`
- **THEN** the prompt in `owner-bucket` is updated and the response is 200

#### Scenario: Shared write is not granted

- **WHEN** the same requestor has only `READ`
- **THEN** DIAL Core rejects the mutation and the BFF does not reinterpret the resource as the caller's own

#### Scenario: Rename conflict returns 409

- **WHEN** a rename targets an existing prompt path within the same bucket
- **THEN** the response status is 409

#### Scenario: Updating only the content keeps the stored display name

- **WHEN** a prompt stored at path `qa-v1` with display name `Q&A, v1` is updated with `{ "content": "Updated" }`
- **THEN** the prompt is written to the same path with `name: "Q&A, v1"`, nothing is deleted, and the response carries `name: "Q&A, v1"`

#### Scenario: Renaming a prompt with a non-Latin id

- **WHEN** `PUT /api/v1/prompts?id=prompts%2Fmy-bucket%2F%D0%BC%D0%BE%D0%B9%20%D0%BF%D1%80%D0%BE%D0%BC%D1%82` is called with `{ "name": "новый промт" }`
- **THEN** the prompt moves to `prompts/my-bucket/новый промт` and the response is 200

#### Scenario: Renaming to a name Core rejects returns 400

- **WHEN** the body carries `name` containing `/`, `\`, `%` or a control character
- **THEN** the response status is 400 and nothing is written

---

### Requirement: DELETE /api/v1/prompts?id= deletes a prompt

The backend SHALL expose `DELETE /api/v1/prompts` with a required `id` query parameter carrying the full resource path, validated as on `GET /api/v1/prompts/item`. The service deletes that exact DIAL resource and returns HTTP 204 No Content. If the resource does not exist, returns 404.

Error codes:
- `400 Bad Request` — `id` fails DTO validation
- `401 Unauthorized` — missing or invalid session
- `404 Not Found` — no prompt at the given `id`
- `502 Bad Gateway` — DIAL Core delete failed
- `500 Internal Server Error` — unexpected failure

#### Scenario: Existing prompt is deleted

- **WHEN** `DELETE /api/v1/prompts?id=prompts%2Fmy-bucket%2FWork%2Fgreeting` is called and that prompt exists
- **THEN** the response is 204 and the resource is removed from DIAL Core

#### Scenario: A prompt with a non-Latin name is deleted

- **WHEN** `DELETE /api/v1/prompts?id=prompts%2Fmy-bucket%2F%D0%BC%D0%BE%D0%B9%20%D0%BF%D1%80%D0%BE%D0%BC%D1%82` is called and that prompt exists
- **THEN** the response is 204 and `prompts/my-bucket/мой промт` is removed from DIAL Core

#### Scenario: Deleting non-existent prompt returns 404

- **WHEN** `DELETE /api/v1/prompts?id=prompts%2Fmy-bucket%2Fnonexistent` is called
- **THEN** the response is 404

#### Scenario: An id whose name contains a bidi-override character is accepted

- **WHEN** `DELETE /api/v1/prompts?id=` carries an id of an existing prompt whose name contains U+202E
- **THEN** the response is 204, because ids are validated as DIAL Core emits them

#### Scenario: Traversal id returns 400

- **WHEN** `DELETE /api/v1/prompts?id=prompts%2Fmy-bucket%2F..%2Fother` is called
- **THEN** the response is 400 and no DIAL Core call is made

---

### Requirement: GET /api/v1/prompts/public lists organisation prompts

The backend SHALL expose `GET /api/v1/prompts/public`. The endpoint reads prompt resources
from the root of the `public` DIAL Core bucket (`prompts/public/{path}`) and returns
`PublicPromptListResponseDto` (without `sharedWithMe`). This endpoint is read-only; no
create/update/delete is exposed on the public namespace.

Error codes:
- `401 Unauthorized` — missing or invalid session
- `502 Bad Gateway` — DIAL Core unreachable
- `500 Internal Server Error` — unexpected failure

#### Scenario: Organisation prompts are returned

- **WHEN** `GET /api/v1/prompts/public` is called by any authenticated user
- **THEN** the response is 200 with prompts from the `prompts/public/` resource namespace

#### Scenario: Empty organisation bucket returns empty lists

- **WHEN** no prompts exist in the public bucket
- **THEN** the response is 200 with `{ "prompts": [], "folders": [] }`

---

### Requirement: GET /api/v1/prompts/public/item retrieves an organisation prompt

The backend SHALL expose `GET /api/v1/prompts/public/item?path=<path>` as a distinct
OpenAPI operation returning `PromptResponseDto`. The required `path` SHALL be a non-empty relative path validated by the rule of the `dial-resource-id-validation` capability, the same as `folderId` on create. It reads DIAL resource `prompts/public/{path}` and the
response's `id` carries the full `prompts/public/{path}` form, consistent with every other
prompt endpoint's identity shape.

#### Scenario: Existing organisation prompt is returned

- **WHEN** `GET /api/v1/prompts/public/item?path=Work/org-prompt` is called
- **THEN** the response is 200 with `id: 'prompts/public/Work/org-prompt'`

#### Scenario: An organisation prompt with a non-Latin name is returned

- **WHEN** `GET /api/v1/prompts/public/item?path=Work/%D0%BF%D1%80%D0%BE%D0%BC%D1%82` is called
- **THEN** the response is 200 with `id: 'prompts/public/Work/промт'`

#### Scenario: Traversal path returns 400

- **WHEN** `path` contains an empty, `.` or `..` segment
- **THEN** the response status is 400

---

### Requirement: OpenAPI and generated client

`npm run openapi && npm run openapi:check` SHALL generate the aggregate prompt response and the single full-path `id` identity field. The normal generated methods remain `listPrompts`, `getPrompt`, `updatePrompt`, `deletePrompt`, and `movePrompt`; frontend wrappers SHALL use those methods rather than direct `fetch` or hand-authored DTOs. None of `getPrompt`, `updatePrompt`, `deletePrompt`, or `movePrompt` SHALL accept a separate `bucket` parameter — each takes the single `id`.

#### Scenario: Generated client matches the single-id contract

- **WHEN** OpenAPI generation completes
- **THEN** `PromptListResponseDto` includes public arrays, `PromptResponseDto` exposes one `id` field and no `bucket` field, and `getPrompt`/`updatePrompt`/`deletePrompt`/`movePrompt` each accept a single `id` parameter and no `bucket` parameter
