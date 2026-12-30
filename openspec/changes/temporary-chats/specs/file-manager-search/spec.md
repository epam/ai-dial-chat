# Spec Delta

## ADDED Requirements

### Requirement: File search never returns temporary-chat files

The file-manager search lists the bucket recursively through `listFiles({ path: '', recursive: true })` (`libs/chat-hooks/src/files/dial-file-manager-mapping.util.ts`). Its results SHALL NOT contain any file stored under `files/{bucket}/.temporary/`; the filtering happens in the chat-api files listing (see `file-list`), so the library needs no knowledge of the folder.

#### Scenario: Search does not find a temporary upload
- **WHEN** a temporary chat holds `files/{bucket}/.temporary/3f2a9c1e/notes.pdf` and the user searches My files for "notes"
- **THEN** the result list does not contain `notes.pdf`
