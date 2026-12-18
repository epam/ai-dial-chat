## MODIFIED Requirements

### Requirement: The app page owns form state, submission and navigation

`ProjectCreatePage` SHALL own the form state through the shared `useProjectDraft` hook (create mode, `libs/chat-hooks/src/project/use-project-draft.ts`, exported from `@epam/ai-dial-chat-hooks/project`):

- `values: ProjectCreateFormValues` (`{ name, instructions }`, both initially `''`);
- `contextFiles: Attachment[]`, using the `Attachment` type from `@epam/ai-dial-chat-shared`, initially `[]`;
- `errors: ProjectCreateFormErrors`.

No new React context is introduced.

Submission goes through the shared `useCreateProject(client)` hook (`libs/chat-hooks/src/project/use-project-submit.ts`, exported from `@epam/ai-dial-chat-hooks/project`), which the page calls with the app's `projectsClient` (`apps/chat/src/hooks/projects/projects-client.ts`).

- The hook calls `createProject(values, files, signal)` in `apps/chat/src/server-api/projects.api.ts`, which calls `projectsApi.createProject({ name, instructions, fileNames: JSON.stringify(names), files })` on the generated `ProjectsApi`. The form has no description field, so no `description` is sent and the BFF stores an empty one.
- The request is aborted on unmount.
- Before submitting, the page trims leading and trailing whitespace from `name`. Instructions are sent unchanged.
- A failure is normalised with `getApiErrorDetails` from `@epam/ai-dial-chat-hooks` into `ProjectSubmitFailure` `{ status, code, field, requestId }`. `ApiErrorDetails` SHALL expose the error body's `field` when it is a non-empty string, and `undefined` otherwise.

The page maps outcomes as follows:

- **Success:**
  1. `showSuccessNotification` with `projects.create.toast.success` (interpolating `{{name}}`);
  2. `allowNextNavigation()` from `useBuilderLeaveGuard`;
  3. `navigate(getProjectViewRoute(response.id))`, so the user lands on the new project's view page (`project-view-ui`).
- **`409 name-taken`:** `errors.name` is set to `projects.create.errors.nameTaken`. The form keeps every value and file, and focus moves to Name.
- **`400 invalid-name`:** `errors.name` is set to the matching client message.
- **`400`/`413` with a file code** (`unsupported-file-type`, `file-too-large`, `capacity-exceeded`, `invalid-file-name`, `duplicate-file-name`): the page sets `errors.context`. `too-many-files` maps to `projects.create.errors.tooManyFiles`.

  `getProjectFormError(code, { field, allowedExtensions })` (`libs/chat-hooks/src/project/project-form-errors.ts`) SHALL return `fileName` and `fileRejection: ContextFileRejection` (from `@epam/ai-dial-projects`) when all of the following hold:
  - `code` is `unsupported-file-type`, `file-too-large`, `invalid-file-name` or `duplicate-file-name`;
  - `field` is a non-empty string other than `'name'`.

  The code maps to a rejection as follows:
  - `unsupported-file-type` maps to `InvalidContent` when the extension of `field` is in `allowedExtensions`, because the BFF then rejected the content. Otherwise it maps to `UnsupportedType`.
  - `file-too-large` maps to `TooLarge`.
  - `invalid-file-name` maps to `InvalidName`.
  - `duplicate-file-name` maps to `Duplicate`.

  With a `fileName`, the page sets `errors.context` to `labels.fileRejections[fileRejection](fileName)`, the same per-file message the client pre-check shows, and sets `errors.contextFileName` to `fileName`. Without one (`capacity-exceeded`, or a response with no `field`), `errors.context` is set to `projects.create.errors.filesRejected` and `errors.contextFileName` stays unset.

  The client pre-check (`checkContextFiles` and `findInvalidContentFiles`) already rejects these files before submit, so the server path is a fallback.
- **Any other failure** (`403`, `502`, `503`, network): `showErrorNotification` with `projects.create.toast.error`. The form keeps its state.

`useProjectDraft` SHALL clear `errors.context` and `errors.contextFileName` together whenever the context files change.

#### Scenario: Successful create

- **WHEN** the user submits a valid form named `Q4 launch` and `createProject` resolves with `id: 'projects/a1b2c3/Q4 launch'`
- **THEN** a success toast is shown, the leave guard does not prompt, and the router is at `/projects/view/a1b2c3/Q4%20launch`

#### Scenario: Duplicate name stays inline

- **WHEN** `createProject` rejects with `409` and `code: 'name-taken'`
- **THEN** the Name field shows the localized "A project with this name already exists" error, no toast is shown, and the entered instructions and files are kept

#### Scenario: Upstream failure keeps the draft

- **WHEN** `createProject` rejects with `503`
- **THEN** an error toast is shown, and every value and file is unchanged

#### Scenario: A server file rejection names the file

- **WHEN** `createProject` rejects with `400`, `code: 'unsupported-file-type'` and `field: 'bad.pdf'`, and `pdf` is an allowed extension
- **THEN** the drop zone error is "bad.pdf: the file content doesn't match its format", `errors.contextFileName` is `bad.pdf`, and no toast is shown

#### Scenario: A server file rejection without a file name stays generic

- **WHEN** `createProject` rejects with `413` and `code: 'capacity-exceeded'`, with no `field`
- **THEN** the drop zone error is "Some files were rejected. Remove them and try again", and `errors.contextFileName` is unset

#### Scenario: Removing a file clears the server file error

- **WHEN** a server rejection set `errors.context` and `errors.contextFileName` to `bad.pdf`, and the user removes the `bad.pdf` card
- **THEN** both errors are cleared, and no card is in the error state

### Requirement: ProjectCreateForm is a host-agnostic presentational component

`libs/projects` SHALL export `ProjectCreateForm`, together with:

- the `ProjectCreateFormProps`, `ProjectCreateFormLabels`, `ProjectCreateFormValues`, `ProjectCreateFormErrors`, `ProjectCreateFormStyles` and `ProjectDropZoneLinks` types;
- the `ProjectCreateFormColors` and `ProjectCreateFormTypography` types;
- the `ProjectContextFile` and `StoredProjectContextFile` types;
- the `ProjectNameError` and `ContextFileRejection` string enums;
- the pure helpers `validateProjectName`, `checkContextFiles`, `getContextFilesSize`, `isStoredContextFile` and `filterContextFileItems`, with their `ContextFileLimits`, `ContextFileCheck` and `RejectedContextFile` types;
- the async helper `findInvalidContentFiles`;
- the `PROJECT_NAME_MAX_BYTES` constant.

**The context-file type.** `ProjectContextFile` is `Attachment | StoredProjectContextFile`, where `StoredProjectContextFile` extends `DisplayAttachment` (`@epam/ai-dial-chat-shared`) with `size: number` and `isStored: true`.

- A stored file is one already in the project, with no browser `File`.
- `getContextFilesSize` and `checkContextFiles` read a file's size from `file.size` for an `Attachment`, and from `size` for a stored file.
- `Attachment` stays assignable to `contextFiles`. `onContextFilesChange` receives the union, and a host narrows it with the exported `isStoredContextFile` guard. `ProjectCreatePage` holds `ProjectContextFile[]` and uploads only the non-stored entries.
- The form renders both kinds identically.

The lib SHALL NOT import any of these:

- `@epam/ai-dial-chat-api-client`, or any REST path;
- feature flags, i18n, the router or app contexts;
- the DIAL file manager.

Its props:

| Prop | Type |
| --- | --- |
| `values` | `ProjectCreateFormValues` |
| `errors` | `ProjectCreateFormErrors` (`{ name?: string; context?: string; contextFileName?: string }`) |
| `onFieldChange` | `<K extends keyof ProjectCreateFormValues>(field: K, value: ProjectCreateFormValues[K]) => void` |
| `contextFiles` | `ProjectContextFile[]` |
| `onContextFilesChange` | `(files: ProjectContextFile[]) => void` |
| `allowedExtensions` | `string[]` (lower-case, without a dot) |
| `maxFileBytes` | `number` |
| `maxTotalBytes` | `number` |
| `onPickFromFileManager` | optional `() => Promise<File[] \| undefined>`; the drop zone's file manager link is absent when omitted |
| `onRefineInstructions` | optional `(value: string, signal: AbortSignal) => Promise<string>` |
| `onBack` | `() => void` |
| `onCancel` | `() => void` |
| `onSubmit` | `() => void` |
| `isSubmitting` | optional `boolean`, default `false` |
| `isNameReadOnly` | optional `boolean`, default `false`; see "The Name field can be read-only" |
| `labels` | `ProjectCreateFormLabels`, including the optional `nameReadOnlyHint` |
| `markdownEditorTheme` | optional `EditorThemes` |
| `styles` | optional `ProjectCreateFormStyles`, applied via `buildCssVars` |

`errors.contextFileName` is the name of the context file that `errors.context` is about. It is read only together with a non-empty `errors.context`; see "Added files show as removable cards".

Every declared prop SHALL be read. The same component serves the edit page (`project-edit-ui`). The host changes only the strings it already owns (`labels.title`, `labels.createLabel`, `labels.submittingLabel`, `labels.creatingStatus`, and `labels.nameReadOnlyHint` when it locks the name), passes stored files, and sets `isNameReadOnly` on every edit page.

`ProjectCreatePage` supplies the host-owned pieces:

- `allowedExtensions`, `maxFileBytes` and `maxTotalBytes`, from `useAppConfig().config`;
- the Instructions refinement callback, from `useTextRefinementCallback`;
- `onPickFromFileManager`, from `useProjectFileManagerPicker`;
- every string, from `useProjectCreateFormLabels`, which formats the limits named in `labels.dropZoneHint` and the too-large message with `formatFileSize` from `@epam/ai-dial-chat-shared`.

`ProjectCreatePage` never sets `isNameReadOnly`.

#### Scenario: Lib has no host integration knowledge

- **WHEN** `libs/projects/src` is searched for `/api/`, `@epam/ai-dial-chat-api-client`, `useFeatureFlag`, `react-router` and `react-i18next`
- **THEN** none of them occurs

#### Scenario: Stored files count toward capacity

- **WHEN** `contextFiles` holds a stored file of 9.5 MiB, `maxTotalBytes` is 10 MiB, and the user drops a 1 MiB file
- **THEN** the dropped file is rejected with `ContextFileRejection.CapacityExceeded`

#### Scenario: Stored file is removable like a new one

- **WHEN** a stored file `tickets.csv` is rendered and its remove button is activated
- **THEN** `onContextFilesChange` receives the list without it

### Requirement: Context files are added from the device or the file manager

The Context section SHALL render:

- **A drop zone**: the kit `FileDropzone`. Its label is `labels.dropZoneLabel(links)` ("Drag&drop context, upload from device or file manager"), where `links` (`ProjectDropZoneLinks`) holds two empty elements the host fills with their text: `fromDevice`, an underlined span (the whole zone opens the device picker), and `fileManager`, a button that calls `onPickFromFileManager()` without opening the device picker, present only when that prop is supplied. The app renders the sentence with `Trans` and the keys `projects.create.context.dropZone` / `projects.create.context.dropZoneDeviceOnly`. The file input's accessible name is `labels.dropZoneAriaLabel` ("Upload context from device"). Its hint is the host-resolved `labels.dropZoneHint` ("File formats .csv, .pdf, .xlsx (max 1 MB)"), which names the same limits the host passes as props. The kit renders the area as a label over a visually hidden file input, so it is keyboard-operable and announced as a file input. The `accept` attribute is built from `allowedExtensions`. While idle the zone's background is `var(--pcf-dropzone-bg, var(--bg-layer-raised, #d1dbea))` (`styles.colors.dropZoneBackground`), on every screen size; a disabled zone and one being dragged over keep the kit's own backgrounds.
- **A drag overlay**: `FileDndOverlay` from `@epam/ai-dial-attachment-input`, shown while a file-bearing drag is over the form.

The Context header carries only the `labels.contextLabel` heading: there is no Add menu and no capacity meter.

Files from every source go through two checks, in this order:

1. **`findInvalidContentFiles(incoming)`** (`libs/projects/src/utils/context-files.ts`). It resolves to the incoming files whose first bytes do not match their extension. It reads at most the first 8 KiB of each file with `File.slice`, never the whole file, and applies the rules `ProjectsCreateService` applies in `apps/chat-api/src/projects/create/projects-create.service.ts`:
   - `.pdf`: the first five bytes are `%PDF-`;
   - `.xlsx`: the first four bytes are `50 4B 03 04`;
   - `.csv`: the first 8 KiB contain no NUL byte, so an empty CSV passes.

   The extension is compared case-insensitively. Any other extension passes, and a file that cannot be read is reported as invalid. Each returned file is rejected with `ContextFileRejection.InvalidContent` and is not passed to the next check.
2. **`checkContextFiles(remaining, contextFiles, { allowedExtensions, maxFiles, maxFileBytes, maxTotalBytes })`**, run against the context files current when the content check resolves, not those at the time of the drop. The helper stays synchronous and returns `{ accepted: Attachment[]; rejected: { name: string; reason: ContextFileRejection }[] }`.

The members of `ContextFileRejection` are `TooManyFiles = 'too-many-files'`, `UnsupportedType = 'unsupported-type'`, `TooLarge = 'too-large'`, `CapacityExceeded = 'capacity-exceeded'`, `Duplicate = 'duplicate'`, `InvalidName = 'invalid-name'` and `InvalidContent = 'invalid-content'`.

`checkContextFiles` rejects:

- an extension that is not in `allowedExtensions`;
- a file over `maxFileBytes`;
- a file that would push the running total over `maxTotalBytes`;
- a file that would exceed the optional `maxFiles` count from client config, including retained files and accepted additions;
- a name already present in `contextFiles` or earlier in the same batch;
- a name that fails `validateProjectName`.

Accepted files are appended through `onContextFilesChange`. Each rejection, `labels.fileRejections[reason](name)`, is shown as the kit `FileDropzone` `errorText`, one rejection per line in the order the files were dropped, followed by a non-empty `errors.context`. The kit draws it in the error color under the area, gives the area an error border, and links it to the file input with `aria-describedby` and `aria-invalid`. Rejections are replaced by the next add and cleared by a remove; there is no toast.

`labels.fileRejections` keeps `TooManyFiles` optional and adds an optional `InvalidContent` entry. A missing `InvalidContent` entry falls back to the English default `` `${name}: the file content doesn't match its format` ``. The app fills it with `projects.create.errors.invalidContent`.

The form SHALL drop a content-check result that resolves after it unmounts.

`useProjectFileManagerPicker` (`apps/chat/src/hooks/projects/useProjectFileManagerPicker.ts`) is the app-level adapter over the shared `useSkillFileSystemPicker<File>` from `@epam/ai-dial-chat-hooks/skill-editor`:

- It opens `DialFileManagerModal` with `canAttachFolders={false}`, `allowedTypes` derived from the allowed extensions, and `maxSelectableFileSize={maxFileBytes}`.
- The picker checks the configured count including retained and staged files, and compares known selection sizes with the remaining byte budget before downloading. An over-budget selection stays open so the user can adjust it. Parallel downloads enforce the per-file and remaining total limits on actual bytes, including files with missing or stale metadata.
- It downloads each picked file, which copies it into the project; the download receives the picker's abort signal, so a cancelled pick aborts its requests.
- It resolves the files as `File[]`, in selection order, folders ignored. A download failure shows `projects.create.toast.fileManagerError` and resolves `undefined`; closing the modal or leaving the page while a pick is pending resolves it as cancelled.

Picked files go through the same two checks as files from the device.

#### Scenario: Add from device

- **WHEN** the user picks `tickets.csv` (200 KB) from the device
- **THEN** a card for `tickets.csv` appears, and `onContextFilesChange` receives one `Attachment` whose `file` is the picked `File`

#### Scenario: Add from the file manager

- **WHEN** the user activates the drop zone's "file manager" link, picks `survey.xlsx` and attaches it
- **THEN** the app downloads it, and a `survey.xlsx` card appears exactly as for a device upload

#### Scenario: Unsupported and oversized files are rejected on the client

- **WHEN** the user drops `notes.docx` and a 2 MB `big.pdf` with the default limits
- **THEN** neither is added, and both rejection messages are shown as the drop zone error and announced

#### Scenario: Capacity overflow is rejected on the client

- **WHEN** files totalling 9.5 MB are added and the user adds a further 0.8 MB file with a 10 MB total limit
- **THEN** that file is rejected with the capacity message, and the existing files stay

#### Scenario: A file whose content does not match its extension is rejected on the client

- **WHEN** the user drops a valid `ok.csv` and `bad.pdf`, a text file whose content is `this is not a pdf`
- **THEN** only `ok.csv` gets a card, and "bad.pdf: the file content doesn't match its format" is shown as the drop zone error and announced

#### Scenario: Valid files and an empty CSV pass the content check

- **WHEN** the user drops a file `report.PDF` starting with `%PDF-1.7`, an `.xlsx` workbook, and a 0-byte `empty.csv`
- **THEN** all three get cards

#### Scenario: A binary file named .csv is rejected on the client

- **WHEN** the user drops `data.csv` whose first 8 KiB contain a NUL byte
- **THEN** it is not added, and it is rejected with `ContextFileRejection.InvalidContent`

#### Scenario: A content rejection does not use up capacity

- **WHEN** 9.5 MB of files are added, the limit is 10 MB, and the user drops a 0.4 MB invalid `bad.pdf` followed by a 0.4 MB valid `ok.pdf`
- **THEN** `bad.pdf` is rejected with the content message, and `ok.pdf` is added

#### Scenario: Keyboard upload

- **WHEN** a keyboard user tabs to the drop zone's file input and activates it
- **THEN** the native file picker opens, and the input's accessible name is `labels.dropZoneAriaLabel`; the "file manager" link is the next tab stop

### Requirement: Added files show as removable cards

Each context file, stored or new, SHALL render as an `AttachmentCard` from `@epam/ai-dial-attachment-input`, with an `onRemove` handler and `labels.removeFileLabel(name)` as the remove button's accessible name. The card shows:

- the name, truncated, with the full name in the tooltip;
- the type icon;
- the extension.

Cards wrap in a flex-wrap list (`<ul>` with one `<li>` each). Removing a card calls `onContextFilesChange` without that file. The form SHALL render no capacity meter; `maxTotalBytes` is still enforced by `checkContextFiles`.

**The rejected card.** The form marks one card as rejected when both of these hold:

- `errors.context` is non-empty;
- `errors.contextFileName` names a newly added (non-stored) context file.

That card renders in the `AttachmentCard` error state: `attachment.status` is `RequestStatus.Error`, and `labels.genericErrorLabel` is `errors.context`. The form passes no `onRetry`, so the card has no retry button. Its remove button stays, and removing the card clears the error through `onContextFilesChange`. If no card matches, no card is marked, and the drop zone still shows `errors.context`.

`AttachmentCardLabels` (`libs/attachment-input/src/models/attachment-card.ts`) SHALL declare `genericErrorLabel?: string`, the error title of a card in the error state when `errorReason` is absent, defaulting to `'Upload failed'`. The file tile already reads this field.

The error state draws an error border on the card, which is direction-agnostic, so there is no RTL impact.

**Layout and type (design).** The form column is at most 1048px wide (`max-w-262`) with `24px 32px` padding and `20px` between fields. Field labels are `dial-tiny-semi-text` (12/16 semibold, `--text-secondary`) with `8px` to their control; the instructions editor is 176px high. The Context section uses `8px` gaps, and the file list has `12px` top padding (20px below the drop zone).

#### Scenario: No capacity meter

- **WHEN** a 1 MB file is added with a 10 MB total limit
- **THEN** its card appears and no `role="meter"` element renders

#### Scenario: Removing the last file

- **WHEN** the only file's remove button ("Remove tickets.csv") is activated
- **THEN** the card is gone, and `onContextFilesChange` received `[]`

#### Scenario: The rejected file's card is marked

- **WHEN** `errors.context` is "bad.pdf: the file content doesn't match its format" and `errors.contextFileName` is `bad.pdf`, with new files `ok.csv` and `bad.pdf`
- **THEN** only the `bad.pdf` card is in the error state with that text as its error title, and its "Remove bad.pdf" button is available

#### Scenario: An unknown file name marks no card

- **WHEN** `errors.contextFileName` is `gone.pdf` and no context file has that name
- **THEN** no card is in the error state, and the drop zone shows `errors.context`

### Requirement: Projects create strings flow through react-i18next

Every user-visible string SHALL be resolved in `ProjectCreatePage` with `useTranslation().t()` (or `Trans` for the drop zone sentence), and passed to the lib as a plain string or a formatter. The new keys live in the `projects` namespace of `apps/chat/src/i18n/locales/en.json`, and are referenced through `ProjectsI18nKeys`:

- `projects.page.newProject`
- `projects.create.title`
- `projects.create.name.label`
- `projects.create.name.placeholder`
- `projects.create.instructions.label`
- `projects.create.instructions.placeholder`
- `projects.create.context.label`
- `projects.create.context.dropZone` (wraps `<device>` and `<manager>`)
- `projects.create.context.dropZoneDeviceOnly` (wraps `<device>`)
- `projects.create.context.uploadFromDevice`
- `projects.create.context.hint` (interpolates `{{extensions}}` and `{{maxSize}}`)
- `projects.create.context.fileManagerTitle`
- `projects.create.context.dropOverlayTitle`
- `projects.create.context.dropOverlaySubtitle`
- `projects.create.context.remove` (interpolates `{{name}}`)
- `projects.create.status.added` (with `{{count}}` plural forms)
- `projects.create.status.removed` (interpolates `{{name}}`)
- `projects.create.status.creating`
- `projects.create.errors.nameRequired`
- `projects.create.errors.nameInvalid`
- `projects.create.errors.nameReserved`
- `projects.create.errors.nameTooLong`
- `projects.create.errors.nameTaken`
- `projects.create.errors.unsupportedType` (interpolates `{{name}}`)
- `projects.create.errors.tooLarge` (interpolates `{{name}}` and `{{maxSize}}`)
- `projects.create.errors.capacityExceeded` (interpolates `{{name}}`)
- `projects.create.errors.duplicate` (interpolates `{{name}}`)
- `projects.create.errors.invalidFileName` (interpolates `{{name}}`)
- `projects.create.errors.invalidContent` (interpolates `{{name}}`; "{{name}}: the file content doesn't match its format")
- `projects.create.errors.tooManyFiles`
- `projects.create.errors.filesRejected`
- `projects.create.toast.success` (interpolates `{{name}}`)
- `projects.create.toast.error`
- `projects.create.toast.fileManagerError`

The Cancel and Create labels reuse `ButtonsI18nKeys.Cancel` and `ButtonsI18nKeys.Create`, and the back button reuses `NavigationI18nKeys.Back`. The Refine with AI copy comes from the existing `useTextRefinementLabels`.

#### Scenario: Keys exist

- **WHEN** the change is applied
- **THEN** every key listed above exists in `en.json` and in `ProjectsI18nKeys`
