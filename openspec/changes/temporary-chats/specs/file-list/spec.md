# Spec Delta

## ADDED Requirements

### Requirement: My files hides the .temporary root folder

The files listing (`apps/chat-api/src/files/listing/files-listing.service.ts`) SHALL treat `.temporary` as a reserved root folder name (`RESERVED_ROOT_FOLDER_NAMES` in `apps/chat-api/src/files/files.constants.ts`), like `.client_data`, so neither the folder nor the files under it appear in My files, the file manager or the attachment picker. Hiding the folder item alone is not enough: a recursive listing from the bucket root (`path` empty, `recursive: true`, which the file-manager search uses) returns nested files as ordinary items, so `listFiles` SHALL also drop every item whose bucket-relative path starts with `.temporary/` when the listed `path` is empty, and the same SHALL hold for the shared and folder-expansion listings in that service.

#### Scenario: Recursive listing
- **WHEN** the bucket root is listed with `recursive: true` and the bucket holds `files/{bucket}/.temporary/3f2a9c1e/notes.pdf`
- **THEN** the result does not contain `notes.pdf`

#### Scenario: Temporary uploads hidden
- **WHEN** the user's bucket holds `files/{bucket}/.temporary/3f2a9c1e/notes.pdf`
- **THEN** My files shows neither a `.temporary` folder nor `notes.pdf`
