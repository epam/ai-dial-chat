# Spec Delta

## ADDED Requirements

### Requirement: My files hides the .temporary root folder

The files listing (`apps/chat-api/src/files/listing/files-listing.service.ts`) SHALL treat `.temporary` as a reserved root folder name (`RESERVED_ROOT_FOLDER_NAMES` in `apps/chat-api/src/files/files.constants.ts`), like `.client_data`, so neither the folder nor the files under it appear in My files, the file manager or the attachment picker.

#### Scenario: Temporary uploads hidden
- **WHEN** the user's bucket holds `files/{bucket}/.temporary/3f2a9c1e/notes.pdf`
- **THEN** My files shows neither a `.temporary` folder nor `notes.pdf`
