## ADDED Requirements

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

Splitting SHALL NOT drop, rename or weaken a case. The five files together execute 135 tests.

#### Scenario: Case count and names survive the split

- **WHEN** the five `files.controller.*.spec.ts` files run with the JSON reporter
- **THEN** they execute 135 tests, all passing, and the sorted list of full test names equals the one recorded from the former single `files.controller.spec.ts`
