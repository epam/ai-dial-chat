## Context

The proposal describes the bug in issue #10275. This section is the code path today.

- **Client pre-check.** `checkContextFiles` (`libs/projects/src/utils/context-files.ts`) is synchronous and checks the name, extension, size, total, count and duplicates. `ProjectCreateForm.addFiles` calls it and appends the accepted files right away.
- **BFF check.** `ProjectsCreateService.validateFileTypes` (`apps/chat-api/src/projects/create/projects-create.service.ts`) also runs `SIGNATURE_CHECKS`:
  - pdf: `%PDF-`;
  - xlsx: `PK\x03\x04`;
  - csv: no NUL byte in the first 8 KiB.

  It throws `400 unsupported-file-type` with the file name in `field` (`projectBadRequest(code, message, field)`). `invalid-file-name`, `duplicate-file-name` and `file-too-large` carry the name the same way. `capacity-exceeded` and `too-many-files` have no `field`.
- **Error parsing.** `getApiErrorDetails` (`libs/chat-hooks/src/api-error/api-error.ts`) reads `code`, `upstreamCode`, `upstreamMessage` and `traceparent`, but not `field`. `useAbortableSubmit` (`libs/chat-hooks/src/project/use-project-submit.ts`) passes on only `status`, `code` and `requestId`.
- **Mapping.** `getProjectFormError` (`libs/chat-hooks/src/project/project-form-errors.ts`) maps all five file codes to `FilesRejected`. `mapProjectCreateError` (`apps/chat/src/utils/project-create-errors.ts`) turns that into the fixed key `projects.create.errors.filesRejected`. Both pages write it to `errors.context`.
- **Clearing.** `useProjectDraft` clears `errors.context` on every context-file change.
- **Card error state.** `AttachmentCard` (`libs/attachment-input`) already has an error state on its file tile (`Attachments/File.tsx`): with `status === RequestStatus.Error` it shows an error border, and its error title comes from `labels.errorReasonLabels` / `labels.genericErrorLabel`. That title is also the `aria-describedby` of the remove button and the text of a polite `LiveRegion`. `AttachmentCardLabels` does not declare `genericErrorLabel`, although the tile receives the same object and reads it.

## Goals / Non-Goals

**Goals:**

- A built-in-type file whose content does not match its extension is rejected when it is added, with a message that names it.
- A server file rejection that names a file shows that file's per-file message and marks its card, on both Create and Save.
- No BFF or OpenAPI change, and no breaking change to any lib API.

**Non-Goals:** the same as the proposal's Non-goals: no BFF codes, no content checks for operator-added extensions, no full parsing.

## Decisions

### D1. The signature rules live in `libs/projects`, next to `checkContextFiles`

The user's request was to share the rules from `libs/chat-hooks`. Lint makes that impossible:

- `apps/chat-api` is `type:backend` and may import only `type:backend` projects (`eslint.config.mjs`).
- `libs/projects` is a feature lib, and among feature libs only `libs/toolset-editor` may import `@epam/ai-dial-chat-hooks` (AGENTS.md "Library isolation").

No module can be imported by both the BFF and the form. The rules therefore go where the form's other create rules already are, in `libs/projects/src/utils/context-files.ts`. `checkContextFiles`'s JSDoc already says it applies "the same rules `POST /api/v1/projects` enforces".

Two things keep the two copies in step:

- **Comments.** Each copy names the other file and symbol (`SIGNATURE_CHECKS` and `findInvalidContentFiles`). The comment must not say the code "mirrors libs/…" in a scanned app file. `validate:lib-duplicates` skips `apps/chat-api`, so the BFF comment is allowed.
- **Tests.** The lib test uses the same cases as the signature tests in `apps/chat-api/src/projects/tests/projects-create.service.spec.ts`: a valid PDF, a text file as `.pdf`, ZIP bytes as `.xlsx`, a NUL byte in a CSV, an empty CSV, and an upper-case extension.

Alternatives considered:

- **A new `type:shared` package that both sides may import.** Lint would also need a new edge from backend to shared, and this would be a whole package for three predicates. Rejected.
- **Exposing the rules from the BFF client config.** Functions cannot be serialised, and sending a list of byte prefixes would make the form interpret BFF data. Rejected.

### D2. Two-step add: a content check, then the existing synchronous check

`findInvalidContentFiles(files: File[]): Promise<File[]>` reads `file.slice(0, 8192)` for files whose lower-cased extension is `pdf`, `xlsx` or `csv`, and applies the rule for that extension. A read failure counts as invalid, so a file the form cannot read is never staged. Only 8 KiB is read whatever the file size, so this does not compete with the size limits.

`ProjectCreateForm.addFiles` becomes async:

1. Await `findInvalidContentFiles(incoming)`.
2. Run `checkContextFiles(remaining, contextFilesRef.current, limits)`. It reads a ref that always holds the latest `contextFiles` prop, because a second drop or a removal may have happened while the read was pending.
3. Build `rejected` in drop order. Content rejections use `ContextFileRejection.InvalidContent`, and the rest come from `checkContextFiles`.
4. Set the rejections and the status message exactly as today.

A mounted ref stops state updates after unmount.

Content runs first so that an invalid file never uses part of the capacity or count budget for files after it in the same batch (spec scenario "A content rejection does not use up capacity"). `checkContextFiles` keeps its synchronous signature, so its exported API and its callers do not change.

Alternatives considered:

- **Make `checkContextFiles` async.** That breaks a public export and its tests. Rejected.
- **Content check after `checkContextFiles`.** That is simpler, but a rejected file would still use up the budget within its batch. Rejected.

Two overlapping adds may finish in any order. The later one replaces the rejection messages, which matches today's rule that rejections are replaced by the next add. Both batches' accepted files are appended, because each appends against the ref.

### D3. `field` flows through the existing error path

- `ApiErrorDetails` gains `field?: string`, read from the body when it is a non-empty string.
- `ProjectSubmitFailure` gains `field?: string`, and `useAbortableSubmit` sets it from `getApiErrorDetails`.

The change is additive: no current caller reads `field`, and `toolset-editor`, which imports `getApiErrorDetails`, is not affected.

### D4. `chat-hooks` maps the code to a `ContextFileRejection`, and the app formats the message

`getProjectFormError(code, options?)` takes an optional `{ field?: string; allowedExtensions?: string[] }`. `ProjectFormError` gains optional `fileName` and `fileRejection: ContextFileRejection`. `chat-hooks` already imports types and enums from `@epam/ai-dial-projects` (`project-mapping.ts`, `project-file-preview.ts`), and AGENTS.md allows feature-lib enums.

The map:

| Code | Rejection |
| --- | --- |
| `unsupported-file-type` | `InvalidContent` if the extension of `field` is in `allowedExtensions`, otherwise `UnsupportedType` |
| `file-too-large` | `TooLarge` |
| `invalid-file-name` | `InvalidName` |
| `duplicate-file-name` | `Duplicate` |

`field === 'name'` is ignored, because that is the Name field's value, not a file name. Without a usable `field` the result is today's `FilesRejected`.

`mapProjectCreateError` (app) passes `field` and `allowedExtensions` through and returns `{ field, key, fileName?, fileRejection? }`. Both pages already build `labels` with `useProjectCreateFormLabels`. With a `fileRejection` they set:

- `errors.context = labels.fileRejections[fileRejection](fileName)`;
- `errors.contextFileName = fileName`.

The server path therefore shows the same text the client pre-check shows, including `tooLarge`'s `{{maxSize}}`, from one place. The rejection is a domain fact derived from the response shape, so it sits in `chat-hooks`. The wording stays in the host.

Alternative considered: **map entirely in the app.** That would duplicate the code-to-reason table that `chat-hooks` exists to own for every DIAL host. Rejected.

### D5. The form marks the card; `AttachmentCardLabels` declares `genericErrorLabel`

- `ProjectCreateFormErrors` gains `contextFileName?: string`.
- When `errors.context` is non-empty, the form finds the first non-stored context file whose `name === errors.contextFileName`. It renders that card with `attachment={{ ...file, status: RequestStatus.Error }}` and `labels.genericErrorLabel = errors.context`. The derived attachment is built inline for that one card, and no other card's props change.
- `useProjectDraft` clears `contextFileName` together with `context`, so removing the card (or any other change to the context files) clears both.
- In `libs/attachment-input`, `genericErrorLabel?: string` is added to `AttachmentCardLabels`. It is documented with its runtime default `'Upload failed'`, and its README row is added. The change is type-only, because `TileAttachmentCard` already passes `labels` to `FileAttachment`. A host's `AttachmentCardProvider` card receives the same `status` and label.

Alternative considered: **a new `ProjectCreateForm` prop such as `rejectedFileNames`.** That would split one error across two props that can disagree. Keeping the name next to `errors.context` lets them clear together. Rejected.

### D6. Library isolation

Each lib receives only resolved values and fixed byte rules:

- `libs/projects` gets the message and the file name through `errors`. It reads file bytes it was already handed, and it never learns about the BFF, routes or i18n.
- `libs/chat-hooks` parses an error body the generated client already gave it.
- `libs/attachment-input` gets one optional label.

No host-owned knowledge enters a lib.

### D7. Memoisation and rendering

The rejected card's attachment is derived during render. Cards are not memoised (`AttachmentCard` is a plain `FC`), so no `useMemo` is needed. `contextFilesRef` is updated in render or in a layout effect, so a pending `addFiles` reads the latest list.

`useFileDropSurface(addFiles)` already receives a fresh `addFiles` on each render. An async function does not change that contract, but the hook must not call it after unmount. That is covered by the mounted ref in D2.

## Risks / Trade-offs

- **The two copies drift.** Someone may change `SIGNATURE_CHECKS` in the BFF without changing the lib. → The cross-referencing comments and identical test cases on both sides make it visible in review. If they drift, the server fallback in D4 still names the file and marks the card, so the user is never left with a generic message.
- **The `unsupported-file-type` heuristic.** Mapping to `InvalidContent` when the extension is allowed relies on the client and the BFF having the same allowed list. They do: both read `PROJECT_CONTEXT_ALLOWED_EXTENSIONS` through the client config. If they disagree, the user sees the "content doesn't match" message for an extension the BFF just disallowed. The message still names the right file. → Accepted. A separate BFF code would remove the guess and is listed as a non-goal.
- **Double announcement.** A server file rejection is announced by the form's assertive context `LiveRegion`. The marked card's own polite error region then repeats the same text, which breaks the a11y rule "Announce once". → Accepted for this change because a server rejection is a rare fallback. The card's text is still useful, because it describes the remove button (`aria-describedby`). During apply, check the order with a screen reader. If it is noisy, the follow-up is an `attachment-input` option to keep the card's error region silent, out of scope here.
- **jsdom `Blob.arrayBuffer`.** Vitest's jsdom may not implement `Blob.prototype.arrayBuffer`. → `findInvalidContentFiles` reads through a small `readBytes(blob)` helper that falls back to `FileReader`. The tests run against jsdom so the fallback is exercised.
- **Pending check at submit.** A user who clicks Create in the few milliseconds before the check resolves submits without the dropped files. → Accepted: the files appear a moment later and nothing is lost. The read is 8 KiB.

## Migration Plan

None. The change is additive and front-end only. Deploy with the next chat release. Rollback is a revert, and the BFF keeps rejecting invalid files either way.

## Open Questions

None blocking. The double announcement in D5 is checked during apply.
