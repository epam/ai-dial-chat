## Why

Issue [#10275](https://github.com/epam/ai-dial-chat/issues/10275): if a user adds a text file renamed to `bad.pdf` to a project's context, the form gives it a normal card. Create or Save then fails with "Some files were rejected. Remove them and try again". The message does not say which file is wrong and no card is marked, so the user has to guess which file to remove.

The BFF already detects the problem and names the file. `ProjectsCreateService.validateFileTypes` (`apps/chat-api/src/projects/create/projects-create.service.ts`) checks the file signature in `SIGNATURE_CHECKS` and answers `400 unsupported-file-type` with the file name in `field`. The front end drops that name in two places:

- `getApiErrorDetails` (`libs/chat-hooks/src/api-error/api-error.ts`) does not read `field`.
- `getProjectFormError` (`libs/chat-hooks/src/project/project-form-errors.ts`) turns every file code into the generic `FilesRejected`.

The client pre-check, `checkContextFiles` (`libs/projects/src/utils/context-files.ts`), checks only the extension and never the content.

## What Changes

- **The file content is checked when the file is added.** The New and Edit project forms check the first bytes of every incoming `.pdf`, `.xlsx` and `.csv` file against the same rules the BFF applies:
  - PDF must start with `%PDF-`;
  - XLSX must start with the ZIP local-header bytes `PK\x03\x04`;
  - CSV must have no NUL byte in its first 8 KiB.

  A file that fails is not added. It is rejected with a message that names it, shown under the drop zone like the other client rejections: "bad.pdf: the file content doesn't match its format".
- **A server rejection names the file and marks its card.** When Create or Save fails with `unsupported-file-type`, `invalid-file-name`, `duplicate-file-name` or `file-too-large`, and the response names a file in `field`:
  - the page shows the per-file message for that file instead of "Some files were rejected";
  - the form shows that file's card in the error state.

  Both clear when the user changes the context files, as `errors.context` already does. Without a file name the server fallback keeps today's generic message.
- `ApiErrorDetails` gains an optional `field`, and `ProjectSubmitFailure` passes it on as `field`.
- `ContextFileRejection` gains `InvalidContent = 'invalid-content'`.
- `ProjectCreateFormErrors` gains `contextFileName`.
- `ProjectCreateFormLabels.fileRejections` accepts an optional `invalid-content` entry with an English default.
- `AttachmentCardLabels` (`libs/attachment-input`) declares the existing `genericErrorLabel`, so the form can set the error title of the marked card. The File tile already reads this field at runtime; until now the card's props type did not include it.

No change is **BREAKING**. Every new field and enum member is optional or additive, and the BFF contract does not change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `project-create-ui`:
  - The client check adds a content-signature rejection.
  - The server fallback for file codes names the file and marks its card.
  - The form's errors gain `contextFileName`.
- `project-edit-ui`: Save maps file codes in the same way, naming the file and marking its card.
- `chat-hooks-api-transport`: `ApiErrorDetails` gains an optional `field`, the error body's `field`.

## Impact

- **Code:**
  - `libs/projects`: `context-files.ts`, `types/context-file-rejection.ts`, `models/project-create-form-props.ts`, `ProjectCreateForm.tsx`, README.
  - `libs/chat-hooks`: `api-error/api-error.ts`, `project/use-project-submit.ts`, `project/project-form-errors.ts`, `project/use-project-draft.ts`, README.
  - `libs/attachment-input`: one optional label field and its README row.
  - `apps/chat`: `utils/project-create-errors.ts`, `ProjectCreatePage`, `ProjectEditPage`, `hooks/projects/useProjectCreateFormLabels.ts`.
- **Shared libs (scope note):** the change touches three libs. Each lib still gets its data through props: the form gets the host-resolved message and the file name, and `chat-hooks` gets the error response. No lib learns about routes, i18n or the BFF.
- **i18n:** one new key, `projects.create.errors.invalidContent` ("{{name}}: the file content doesn't match its format"). The server fallback reuses the existing per-file keys (`unsupportedType`, `invalidFileName`, `duplicate`, `tooLarge`). `filesRejected` stays for responses that name no file.
- **API / BFF:** none. `field` is already part of the error body (`apps/chat-api/src/projects/utils/project-create-error.util.ts`).
- **Loading skeleton:** not applicable. No new UI renders server-loaded data. The content check reads the first 8 KiB of a local file.

## Non-goals

- Changing BFF validation, adding a separate BFF code for a signature mismatch, or regenerating the OpenAPI client.
- Content checks for extensions an operator adds through `PROJECT_CONTEXT_ALLOWED_EXTENSIONS`. The BFF checks those by extension only, and the client does the same.
- Rejecting an empty CSV. The BFF accepts it, and so does the client.
- Checking that a file parses as a whole, for example a complete PDF or a valid XLSX workbook.

## Alternatives considered

- **Put the signature rules in `libs/chat-hooks` and share them with the BFF.** This was the original idea, and it is not possible. Lint allows `apps/chat-api` (`type:backend`) to import only `type:backend` projects, and among feature libs only `libs/toolset-editor` may import `chat-hooks` (`eslint.config.mjs`, AGENTS.md "Library isolation"). The rules therefore live next to `checkContextFiles` in `libs/projects`, the helper that already follows the BFF's create rules. Parity is kept with cross-referencing comments and the same fixture cases on both sides (design D1).
- **Fix only the server fallback.** This is the cheapest option, but the user still sees a valid-looking card and learns about the problem only on submit. The issue asks for rejection when the file is added.
- **Add a separate BFF code for a signature mismatch.** This would give clearer wording without guessing on the client, but it changes the API contract and needs OpenAPI regeneration for a case the client check now catches first. Rejected for this change.

## Acceptance criteria

- Dropping `ok.csv` and a text file named `bad.pdf` adds only `ok.csv`. The drop zone shows "bad.pdf: the file content doesn't match its format", and the status region announces it.
- A real PDF, a real XLSX and a text CSV (including an empty one) are still accepted.
- When Create or Save fails with `400 unsupported-file-type` and `field: "bad.pdf"`:
  - the drop zone shows a message that names `bad.pdf`;
  - the `bad.pdf` card is in the error state;
  - removing that card clears both.
- A file code without `field` still shows "Some files were rejected. Remove them and try again".
- The Edit project page behaves the same for newly added files.
- Unit tests cover the signature rules (the same cases as `projects-create.service.spec.ts`), the error mapping with and without `field`, and the form's marked card. `npm run validate:docs` and `npm run validate:specs` pass.

## Rollback

The change is front-end only and additive. Reverting the commit restores today's behaviour, and the BFF keeps rejecting invalid files either way.
