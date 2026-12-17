Slicing strategy: **vertical**. Slice 1 fixes the reported path end to end: a mismatched file is rejected on add, with a message that names it. Slice 2 adds the server fallback: the file is named and its card is marked. Each slice ships its own tests, docs and README updates.

Architecture guard for every lib task (`libs/projects`, `libs/chat-hooks`, `libs/attachment-input`): the lib gains no `/api` path, server-api import, i18n, router, feature flag or app context. `libs/projects` gains no `@epam/ai-dial-chat-api-client` or `@epam/ai-dial-chat-hooks` import (lint enforces this). `chat-hooks` touches only the already-allowed generated-client types and `@epam/ai-dial-projects` enums.

## 1. Reject mismatched content when a file is added

- [x] 1.1 Add `InvalidContent = 'invalid-content'` to `ContextFileRejection` in `libs/projects/src/types/context-file-rejection.ts`, with JSDoc.
- [x] 1.2 In `libs/projects/src/utils/context-files.ts`:
  - add the exported async `findInvalidContentFiles(files: File[]): Promise<File[]>`, following design D2;
  - read at most 8 KiB with `File.slice` through a local `readBytes` helper that falls back to `FileReader`;
  - apply the pdf/xlsx/csv rules with a case-insensitive extension;
  - treat a read failure as invalid;
  - write a comment that names `SIGNATURE_CHECKS` in `apps/chat-api/src/projects/create/projects-create.service.ts`.

  Export the helper from `libs/projects/src/index.ts`. Add a one-line comment to `SIGNATURE_CHECKS` that names `findInvalidContentFiles` in `libs/projects/src/utils/context-files.ts`.
- [x] 1.3 Unit tests in `libs/projects/src/utils/tests/context-files.spec.ts`. Use the same cases as the signature tests in `apps/chat-api/src/projects/tests/projects-create.service.spec.ts`:
  - a valid `%PDF-` file passes, and so does an upper-case `.PDF`;
  - a text file named `.pdf` is invalid;
  - a `PK\x03\x04` `.xlsx` file passes, and a text `.xlsx` is invalid;
  - a CSV with a NUL byte in its first 8 KiB is invalid;
  - an empty CSV and a text CSV pass;
  - other extensions pass;
  - an unreadable blob is invalid.

  Verification: `npm run test:file -- libs/projects/src/utils/tests/context-files.spec.ts`
- [x] 1.4 In `libs/projects/src/models/project-create-form-props.ts`, make `fileRejections` accept an optional `ContextFileRejection.InvalidContent` entry next to the optional `TooManyFiles`. Document its English default.
- [x] 1.5 In `libs/projects/src/components/ProjectCreateForm/ProjectCreateForm.tsx`, make `addFiles` follow the two-step flow in design D2:
  1. run `findInvalidContentFiles` first;
  2. run `checkContextFiles` against a `contextFilesRef` that holds the latest `contextFiles`;
  3. list the rejections in drop order;
  4. skip state updates after unmount, using a mounted ref.

  `rejectionMessage` falls back per reason. `InvalidContent` defaults to `` `${name}: the file content doesn't match its format` ``, and `TooManyFiles` keeps its current default. The file-manager path goes through the same `addFiles`.
- [x] 1.6 Component tests in `libs/projects/src/components/ProjectCreateForm/tests/ProjectCreateForm.spec.tsx`:
  - dropping `ok.csv` with a text `bad.pdf` adds only `ok.csv`;
  - the drop zone error, found by its text, reads "bad.pdf: the file content doesn't match its format", and the status region announces it;
  - an invalid file does not use up capacity for a later valid file in the same batch;
  - a second drop while the first check is pending keeps both batches' accepted files.

  Verification: `npm run test:file -- libs/projects/src/components/ProjectCreateForm/tests/ProjectCreateForm.spec.tsx`
- [x] 1.7 i18n:
  - add `projects.create.errors.invalidContent` ("{{name}}: the file content doesn't match its format") to `apps/chat/src/i18n/locales/en.json`;
  - add the matching `ProjectsI18nKeys.CreateErrorInvalidContent` member in `apps/chat/src/constants/i18n-keys/projects.ts`;
  - fill `fileRejections[ContextFileRejection.InvalidContent]` with it in `apps/chat/src/hooks/projects/useProjectCreateFormLabels.ts`.

  Verification: `npm run test:file -- apps/chat/src/pages/ProjectCreatePage/tests/ProjectCreatePage.spec.tsx`
- [x] 1.8 Docs: in `libs/projects/README.md`, add `findInvalidContentFiles`, the `InvalidContent` enum member and the optional `fileRejections` entry. Then run `npm run validate:docs`.
- [x] 1.9 Slice check: `npm run verify:changed`.

## 2. Name the file and mark its card when the server rejects it

- [x] 2.1 In `libs/chat-hooks/src/api-error/api-error.ts`:
  - add `field?: string` to `ApiErrorDetails`, with JSDoc;
  - set it from the body when it is a non-empty string.

  Test it in `libs/chat-hooks/src/api-error/tests/api-error.spec.ts`: `field` is present, absent, and a non-string.

  Verification: `npm run test:file -- libs/chat-hooks/src/api-error/tests/api-error.spec.ts`
- [x] 2.2 In `libs/chat-hooks/src/project/use-project-submit.ts`, add `field?: string` to `ProjectSubmitFailure`, and pass it on from `getApiErrorDetails` in `useAbortableSubmit`. Extend the create and save failure tests in `libs/chat-hooks/src/project/tests/project-hooks.spec.ts`.

  Verification: `npm run test:file -- libs/chat-hooks/src/project/tests/project-hooks.spec.ts`
- [x] 2.3 In `libs/chat-hooks/src/project/project-form-errors.ts`, implement the map in design D4:
  - give `getProjectFormError(code, options?)` an optional `{ field, allowedExtensions }`;
  - add optional `fileName` and `fileRejection: ContextFileRejection` to `ProjectFormError`, with `ContextFileRejection` imported from `@epam/ai-dial-projects`;
  - ignore `field === 'name'`;
  - fall back to `FilesRejected` when there is no usable `field`.

  Tests in `libs/chat-hooks/src/project/tests/project-hooks.spec.ts`. Cover each of the four codes with a `field`, `unsupported-file-type` with an allowed and a disallowed extension, `capacity-exceeded`, and a missing `field`.

  Verification: `npm run test:file -- libs/chat-hooks/src/project/tests/project-hooks.spec.ts`
- [x] 2.4 In `libs/chat-hooks/src/project/use-project-draft.ts`, clear `errors.contextFileName` together with `errors.context` when the context files change. Test it in `libs/chat-hooks/src/project/tests/use-project-draft.spec.ts`.

  Verification: `npm run test:file -- libs/chat-hooks/src/project/tests/use-project-draft.spec.ts`
- [x] 2.5 In `libs/attachment-input/src/models/attachment-card.ts`, add `genericErrorLabel?: string` to `AttachmentCardLabels`, documented with ``Defaults to `'Upload failed'`.``. Add a test in `libs/attachment-input/src/components/AttachmentCard/tests/AttachmentCard.spec.tsx`: a file card with `status: RequestStatus.Error` shows the given `genericErrorLabel`, and its remove button is described by it. Update the labels table in `libs/attachment-input/README.md`.

  Verification: `npm run test:file -- libs/attachment-input/src/components/AttachmentCard/tests/AttachmentCard.spec.tsx`
- [x] 2.6 In `libs/projects`:
  - add `contextFileName?: string` to `ProjectCreateFormErrors` (`libs/projects/src/models/project-create-form-props.ts`), with JSDoc;
  - in `ProjectCreateForm.tsx`, render the first non-stored card whose name matches with `status: RequestStatus.Error` and `labels.genericErrorLabel = errors.context`, as in design D5, only while `errors.context` is non-empty.

  Tests in `ProjectCreateForm.spec.tsx`:
  - only the named card is in the error state, and its "Remove bad.pdf" button is still available;
  - an unknown name marks no card;
  - a stored file with that name is not marked.

  Update `libs/projects/README.md`.

  Verification: `npm run test:file -- libs/projects/src/components/ProjectCreateForm/tests/ProjectCreateForm.spec.tsx`
- [x] 2.7 In `apps/chat/src/utils/project-create-errors.ts`, make `mapProjectCreateError(code, { field, allowedExtensions })` return `fileName` and `fileRejection` from `getProjectFormError`. In `apps/chat/src/pages/ProjectCreatePage/ProjectCreatePage.tsx` and `apps/chat/src/pages/ProjectEditPage/ProjectEditPage.tsx`:
  - pass `outcome.field` and the configured `allowedExtensions`;
  - with a `fileRejection`, set `errors.context` from `labels.fileRejections[fileRejection](fileName)` and `errors.contextFileName` from `fileName`;
  - otherwise keep the `t(fieldError.key)` path.

  Tests:
  - `apps/chat/src/utils/tests/project-create-errors.spec.ts`;
  - `ProjectCreatePage.spec.tsx`: a `400 unsupported-file-type` with `field: 'bad.pdf'` shows the named message and marks the card, and the existing generic `filesRejected` cases still pass without `field`;
  - `ProjectEditPage.spec.tsx`: the same for a newly added file on Save.

  Verification: `npm run test:file -- apps/chat/src/utils/tests/project-create-errors.spec.ts apps/chat/src/pages/ProjectCreatePage/tests/ProjectCreatePage.spec.tsx apps/chat/src/pages/ProjectEditPage/tests/ProjectEditPage.spec.tsx`
- [x] 2.8 Docs: update `libs/chat-hooks/README.md` for `ApiErrorDetails.field`, `ProjectSubmitFailure.field` and the new `getProjectFormError` options and result fields. Then run `npm run validate:docs`.
- [x] 2.9 Slice check: `npm run verify:changed`.

## 3. Close the change

- [x] 3.1 Run `npm run validate:specs` and `npm run spec:impact`, and confirm that only `project-create-ui` and `project-edit-ui` are flagged, both covered by this change's delta specs.
- [ ] 3.2 Final verification: `npm run verify:full`.
- [ ] 3.3 Follow-up, not done in this change: if the double announcement noted in design (Risks) proves noisy, open an issue for an `attachment-input` option that keeps a card's error region silent.
