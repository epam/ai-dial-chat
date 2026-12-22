## MODIFIED Requirements

### Requirement: Adding upload leaves the surrounding file-manager behavior unchanged

Introducing the upload flow SHALL NOT alter the existing Attach footer behavior, and SHALL NOT surface any mutation action the attach-profile modal does not already expose. The file manager checks `maxFileSize` before sending the request. The BFF SHALL independently enforce `FILE_UPLOAD_MAX_BYTES` on uploads that bypass the client check.

#### Scenario: Unsupported file type / invalid name

- **GIVEN** `allowedFileTypes` is not set (all types allowed by default)
- **WHEN** the user selects any file within the size limit
- **THEN** no type rejection occurs at the BFF level (the BFF does not validate MIME type; `FILE_UPLOAD_MAX_BYTES` enforces size only, as a backstop behind the client-side `maxFileSize` check)

#### Scenario: Existing Attach behavior unchanged

- **GIVEN** the upload action is available alongside the existing Attach footer
- **WHEN** the user selects files and clicks "Attach" (no upload action taken)
- **THEN** the existing attach flow is unchanged; the upload queue is not shown; no upload is triggered

#### Scenario: The attach modal exposes only the Attach action profile

- **GIVEN** the file manager modal is open, so `useDialFileManager` runs with `DialFileManagerVariant.Attach` and therefore `DialFileManagerActionProfile.Attach`
- **THEN** on the My files tab only Download, Delete (with its confirmation dialog) and, in a writable folder, Rename are offered
- **AND** Copy, Move and Duplicate are absent (`isCopyMoveDuplicateAllowed` is false for `Attach`), Unshare and Remove access are absent (`isShareActionsAllowed` requires `Full`), and Info is absent on every tab
- **AND** the other tabs offer only Download
