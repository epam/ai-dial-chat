## MODIFIED Requirements

### Requirement: Context files are validated for name, type, size and count before Core is called

`ProjectsService.createProject` SHALL validate the actually received parts before any Core call:

- **Pairing:** `fileNames` must parse to an array of strings whose length equals the number of `files` parts. Otherwise the response is `400 invalid-file-name`.
- **Names:** each file name must pass the project-name rule and must be unique within the request. A failure is `400 invalid-file-name` or `400 duplicate-file-name`, with `field` set to the offending name.
- **Type:** the lower-cased extension of each name must be in `PROJECT_CONTEXT_ALLOWED_EXTENSIONS`. Otherwise the response is `400 unsupported-file-type`. For the built-in types, the content must also match the type's signature: `pdf` starts with `%PDF-`, `xlsx` starts with the ZIP signature `PK\x03\x04`, and `csv` has no NUL byte in its first 8 KiB. A mismatch is also `400 unsupported-file-type`. Any other configured extension is checked by extension only.
- **Per-file size:** any part larger than `PROJECT_CONTEXT_FILE_MAX_BYTES` gives `413 file-too-large`.
- **Total size:** a sum of all part sizes above `PROJECT_CONTEXT_TOTAL_MAX_BYTES` gives `413 capacity-exceeded`.
- **Count:** more than `PROJECT_CONTEXT_MAX_FILES` context files (default 100) gives `400 too-many-files`.

Multipart parsing for this route SHALL run in a route-scoped `ProjectContextUploadInterceptor` (`apps/chat-api/src/projects/project-context-upload.interceptor.ts`). The interceptor SHALL pass the configured limits to the multipart implementation behind `apps/chat-api/src/http/`. It SHALL retain the `files` parts in memory in arrival order, enforce per-file and count limits during ingestion and stop before buffering bytes beyond the per-request total. It SHALL preserve the typed errors above and their existing messages. A parser rejection SHALL prevent the project service and Core from being called.

The multipart field size limit SHALL accommodate a compact JSON list of `PROJECT_CONTEXT_MAX_FILES` valid UTF-8 names in both `fileNames` and `removedFileNames`.

#### Scenario: Long filename lists

- **WHEN** the configured count is 4096 and the client sends 4096 valid 255-byte names in a compact JSON list
- **THEN** multipart parsing accepts the full field on create or edit.

#### Scenario: Unsupported type

- **WHEN** a file is named `notes.docx`, and `docx` is not in the allowed extensions
- **THEN** the response is `400` with `code: 'unsupported-file-type'` and `field: 'notes.docx'`

#### Scenario: Renamed binary is rejected

- **WHEN** a file is named `report.pdf` but its bytes do not start with `%PDF-`
- **THEN** the response is `400` with `code: 'unsupported-file-type'`

#### Scenario: Oversized file is rejected by the parser

- **WHEN** one part is 1 byte over `PROJECT_CONTEXT_FILE_MAX_BYTES`
- **THEN** the response is `413` with `code: 'file-too-large'`, and DIAL Core is never called

#### Scenario: File count overflow

- **WHEN** a request includes one more otherwise valid file than `PROJECT_CONTEXT_MAX_FILES`
- **THEN** the response is `400` with `code: 'too-many-files'` and no Core request is made

#### Scenario: Capacity overflow

- **WHEN** every part is within the per-file limit, but their sum exceeds `PROJECT_CONTEXT_TOTAL_MAX_BYTES`
- **THEN** the response is `413` with `code: 'capacity-exceeded'`
- **AND** ingestion stops at the limit, Core receives no request and the next request has the full budget

#### Scenario: Path traversal in a file name

- **WHEN** `fileNames` contains `../PROJECT.md` or `sub/file.csv`
- **THEN** the response is `400` with `code: 'invalid-file-name'`

#### Scenario: Mismatched pairing

- **WHEN** `fileNames` lists two names but one `files` part is received
- **THEN** the response is `400` with `code: 'invalid-file-name'`
