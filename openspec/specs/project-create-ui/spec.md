# project-create-ui Specification

## Purpose

The flag-gated `/projects/new` page and the host-agnostic `ProjectCreateForm` in `@epam/ai-dial-projects`: fields, Refine with AI, context files from the device and the file manager, validation, submission, the leave guard, i18n, and the mobile-first, RTL and WCAG 2.1 AAA requirements.

## Requirements

### Requirement: New project page renders behind the projectsEnabled flag

The application SHALL register `ROUTES.ProjectCreate` (`/projects/new`) as a lazy-loaded `ProjectCreatePage` (`apps/chat/src/pages/ProjectCreatePage/ProjectCreatePage.tsx`), using the `RouteErrorBoundary` + `Suspense` + `RouteFallback` wrapper. The route is registered unconditionally. The page reads `useFeatureFlag('projectsEnabled')` and renders `NotFoundPage` (`apps/chat/src/pages/NotFound/NotFound.tsx`) unless the flag is `true`, as `ProjectsPage` does. While the flag is off, no request is sent and no file-manager modal is mounted.

**Feature flag:** `projectsEnabled`. **RTL impact:** see the RTL requirement. **i18n impact:** see the i18n requirement.

#### Scenario: Flag off

- **WHEN** `projectsEnabled` is not `true` and the user opens `/projects/new` directly
- **THEN** the NotFound content renders, and `ProjectsApi.createProject` is never called

#### Scenario: Page is lazy-loaded

- **WHEN** the JS bundle is evaluated without navigating to `/projects/new`
- **THEN** neither `ProjectCreatePage` nor `ProjectCreateForm` is in the initial bundle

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

  `getProjectFormError(code, { field, allowedExtensions })` (`libs/chat-hooks/src/project/project-form-errors.ts`) SHALL return `file: { name: string; rejection: ContextFileRejection }` (`ContextFileRejection` from `@epam/ai-dial-projects`) when all of the following hold:
  - `code` is `unsupported-file-type`, `file-too-large`, `invalid-file-name` or `duplicate-file-name`;
  - `field` is a non-empty string other than `'name'`.

  The code maps to a rejection as follows:
  - `unsupported-file-type` maps to `InvalidContent` when the extension of `field` is in `allowedExtensions`, because the BFF then rejected the content. Otherwise it maps to `UnsupportedType`.
  - `file-too-large` maps to `TooLarge`.
  - `invalid-file-name` maps to `InvalidName`.
  - `duplicate-file-name` maps to `Duplicate`.

  Both pages turn the failure into form errors with one app helper, `getProjectCreateFormErrors(code, { field, allowedExtensions }, labels.fileRejections, t)` (`apps/chat/src/utils/project-create-errors.ts`), which returns `ProjectCreateFormErrors`, or `null` for a toast. With a `file`, it sets `errors.context` to `labels.fileRejections[file.rejection](file.name)`, the same per-file message the client pre-check shows, and `errors.contextFileName` to `file.name`. Without one (`capacity-exceeded`, or a response with no `field`), `errors.context` is set to `projects.create.errors.filesRejected` and `errors.contextFileName` stays unset.

  The client pre-check (`checkContextFiles` and `findInvalidContentFiles`) already rejects these files before submit, so the server path is a fallback.
- **Any other failure** (`403`, `502`, `503`, network): `showErrorNotification` with `projects.create.toast.error`. The form keeps its state.

`useProjectDraft` SHALL clear `errors.context` and `errors.contextFileName` together when the context files change, unless `errors.contextFileName` names a newly added file that is still in the list: removing an unrelated file does not fix that error, so it stays. It SHALL decide this with `findRejectedContextFile` from `@epam/ai-dial-projects` (`libs/projects/src/utils/context-files.ts`), the same function `ProjectCreateForm` uses to mark the card and disable Create, so the error and the disabled Create can never disagree.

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

#### Scenario: Removing another file keeps the server file error

- **WHEN** a server rejection set `errors.context` and `errors.contextFileName` to `bad.pdf`, and the user removes the `ok.csv` card
- **THEN** both errors stay, the `bad.pdf` card stays in the error state, and Create stays disabled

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

### Requirement: The form has a header with back, title, Cancel and Create

The form SHALL render inside `BuilderFormContainer` from `@epam/ai-dial-builder-form` (the shell `ScheduledTaskCreateForm` uses), whose header contains, in this order:

- a back icon button (`IconArrowNarrowLeft`, with `rtl:scale-x-[-1]`, named by `labels.backLabel`), which calls `onBack`;
- the `<h1>` title `labels.title` ("New project");
- on the inline end, **Cancel**, which calls `onCancel`;
- **Create**, which calls `onSubmit`.

At mobile widths the container moves Cancel and Create into a sticky footer, so both stay reachable. The form passes `footerActionsOrder={BuilderFormActionsOrder.SubmitFirst}`, so in that footer Create is first (inline start) and Cancel second; the desktop header keeps Cancel before Create.

Create SHALL be disabled while any of these holds:

- `validateProjectName(values.name.trim())` returns an error;
- the host reports `errors.name` (for example a taken name) and the name is editable; editing the name clears that error, which re-enables Create, and a read-only name never blocks Create on it;
- the host reports `errors.context` with an `errors.contextFileName` that names a newly added file still in the list; removing that file clears the error and re-enables Create;
- `isSubmitting` is true;
- a refinement is pending.

While `isSubmitting`, Create shows the kit loading state and its accessible name stays `labels.createLabel`. `onBack` and `onCancel` in the app navigate to `ROUTES.Projects`. While the form is dirty, `useBuilderLeaveGuard({ isDirty })` asks for confirmation before leaving and keeps the browser's `beforeunload` guard active. `isDirty` is true when any value differs from `''` or `contextFiles` is non-empty.

#### Scenario: Create is disabled until a valid name is typed

- **WHEN** the form first renders
- **THEN** Create is disabled, and typing `Handbook` into Name enables it

#### Scenario: Create stays disabled while the host reports a name error

- **WHEN** the host passes `errors.name` of `A project with this name already exists` for a valid name
- **THEN** Create is disabled, and once the host clears the error after the user edits Name, Create is enabled again

#### Scenario: Cancel with unsaved changes asks for confirmation

- **WHEN** the user has typed instructions and activates Cancel
- **THEN** the unsaved-changes confirmation opens, and the route changes only after the user confirms

#### Scenario: Clean form leaves without confirmation

- **WHEN** nothing has been entered and the user activates the back button
- **THEN** the router goes to `/projects` with no confirmation

#### Scenario: Submit in flight

- **WHEN** `isSubmitting` is true
- **THEN** Create is disabled and shows its loading state, and a second activation does not call `onSubmit`

### Requirement: Name is required and validated on the client with the BFF rule

The Name field SHALL be a kit `Input` with:

- the visible label `labels.nameLabel` and the placeholder `labels.namePlaceholder` ("Enter project name");
- `required` and `aria-required="true"`.

`validateProjectName(name: string): ProjectNameError | null` SHALL mirror the BFF rule in `project-create-api`. The members of `ProjectNameError` are `Required = 'required'`, `InvalidCharacters = 'invalid-characters'`, `Reserved = 'reserved'` and `TooLong = 'too-long'`. The helper checks the trimmed name and rejects:

- an empty name;
- a name of more than 255 UTF-8 bytes;
- any character matched by `PROHIBITED_CONVERSATION_NAME_CHARS_RE` from `@epam/ai-dial-chat-shared`;
- any `\p{Cc}` control character;
- the bidi controls U+200E, U+200F, U+202A–U+202E and U+2066–U+2069;
- `.`, `..`, `v`, `files`, `.dial-resource` and `.dial-folder`.

The client error appears after the field is first blurred, or after a submit attempt. It uses `labels.nameErrors[error]`. A host-supplied `errors.name` takes precedence. The error element has an `id`, is referenced by the input's `aria-describedby`, and sets `aria-invalid="true"` on the input.

#### Scenario: Invalid characters

- **WHEN** the user types `Q4/launch` and blurs the field
- **THEN** the localized invalid-characters message is shown under Name, the input has `aria-invalid="true"`, and Create is disabled

#### Scenario: Server error is linked to the field

- **WHEN** `errors.name` is "A project with this name already exists"
- **THEN** that text is rendered, and the Name input's `aria-describedby` includes its element id

### Requirement: Instructions support Refine with AI

The form SHALL have no Description field (design: Figma "Projects - Create project", nodes `1:1675` and `1:1692`). Name is followed directly by Instructions.

- **Instructions** SHALL be the `MarkdownEditor` from `LazyMarkdownEditor()` (`@epam/ai-dial-ui-kit/editors`). It is loaded lazily, exactly as `libs/skill-editor/src/components/SkillEditor/SkillEditor.tsx` does, with its toolbar (bold, italic, strike, heading, lists, quote, link, code, table) and its edit / split / preview / fullscreen modes. It has the label `labels.instructionsLabel` and the placeholder `labels.instructionsPlaceholder` ("Explain your reasoning step by step for complex problems. Use specific examples.").

The field is wrapped in `TextRefinementField` and driven by `useTextRefinement` from `@epam/ai-dial-chat-shared`, wired as in the Skill Editor:

- The Refine with AI action renders only when `onRefineInstructions` is supplied.
- While a refinement is pending, Create is disabled.
- Undo restores the pre-refinement text.
- The refined text is published through `onFieldChange('instructions', text)`.

`labels.refinement` (`TextRefinementLabels`) carries the copy. The app uses `TextRefinementPurpose.ProjectInstructions`, and supplies the callback only when `config.aiTextRefinementAvailable` is true.

#### Scenario: No description field

- **WHEN** the form renders
- **THEN** there is no Description control between Name and Instructions

#### Scenario: Refine Instructions keeps markdown

- **WHEN** Instructions contain a heading and a list and the user refines them
- **THEN** the refined markdown replaces Instructions through `onFieldChange('instructions', …)`

#### Scenario: Refinement unavailable

- **WHEN** `onRefineInstructions` is not supplied
- **THEN** Instructions shows no Refine with AI action

### Requirement: Instructions respect the configured character limit

`ProjectCreateForm` SHALL reject Instructions longer than its optional `instructionsMaxLength` prop (Unicode code points). Both hosts SHALL pass `config.projectInstructionsMaxLength` when supplied. If absent, the form SHALL use `PROJECT_INSTRUCTIONS_MAX_LENGTH` (32000). The check runs as the user types, so it serves `ProjectCreatePage` and `ProjectEditPage` alike:

- the `MarkdownEditor` gets `invalid`, which draws the error border and sets `aria-invalid`, and `ariaDescribedBy` pointing at the error;
- an `ErrorText` under the editor shows `labels.instructionsTooLongError(limit)` (default `Use 32000 characters or fewer.`); the app fills it with `t(EditorI18nKeys.FieldTooLong, { count })`, the same "Use {{count}} characters or fewer." copy the Skill and Scheduled task forms use, so no key is added;
- the submit button is disabled, and `onSubmit` is not called, so an over-long project is never sent and the "Could not save the project" toast (`projects.edit.toast.error`) is not reached for this cause;
- the error and the border clear as soon as the text is back within the limit.

Text of exactly the configured number of code points is accepted. A refined text is checked like typed text.

#### Scenario: Over-long instructions block the save

- **WHEN** the default limit applies and the Instructions hold 32001 characters
- **THEN** the editor is drawn invalid, "Use 32000 characters or fewer." is shown under it, and the submit button is disabled

#### Scenario: Instructions at the limit are accepted

- **WHEN** the Instructions hold exactly the configured maximum number of characters and the name is valid
- **THEN** no error is shown and the submit button is enabled

#### Scenario: Shortening clears the error

- **WHEN** the user deletes text until the Instructions are within the limit
- **THEN** the error and the invalid border disappear and submit is enabled again

#### Scenario: An operator increases the instructions limit

- **WHEN** the server advertises a limit of 100000 code points
- **THEN** both forms accept 100000 code points and show the limit error at 100001

### Requirement: Context files are added from the device or the file manager

The Context section SHALL render:

- **A drop zone.** The kit `FileDropzone` has a 164 px minimum height, 8 px corner radius, 36 px block padding, 24 px inline padding and a 16 px gap. Its label is `labels.dropZoneLabel(links)`, where `links` (`ProjectDropZoneLinks`) supplies two elements the host fills with text. The underlined `fromDevice` span labels the device picker, which opens from anywhere in the zone. When `onPickFromFileManager` is supplied, the `fileManager` button calls it directly. The app renders the label with `Trans`. On desktop it says “Drag&drop context, upload from device or file manager.” On mobile it says “Upload from device or file manager.” Each layout has a device-only variant for use without a file manager. The hint comes from `labels.dropZoneHint` and reflects the same configured formats and per-file size limit the host passes to the form. The kit draws a label over a visually hidden file input, which is keyboard-operable and announced as a file input named by `labels.dropZoneAriaLabel` (“Upload context from device”). The `accept` attribute is built from `allowedExtensions`. The idle background uses `styles.colors.dropZoneBackground` through `var(--pcf-dropzone-bg, var(--bg-layer-raised, #d1dbea))`. The kit supplies its disabled and drag-active backgrounds.
- **A drag overlay**: `FileDndOverlay` from `@epam/ai-dial-attachment-input`, shown while a file-bearing drag is over the form.

The Context header carries only the `labels.contextLabel` heading: there is no Add menu and no capacity meter.

Files from every source go through two checks, in this order:

1. **`findInvalidContentFiles(incoming)`** (`libs/projects/src/utils/context-files.ts`). It resolves to the incoming files whose first bytes do not match their extension. It reads at most the first 8 KiB of each file with `File.slice`, never the whole file, and applies the rules `ProjectsCreateService` applies in `apps/chat-api/src/projects/create/projects-create.service.ts`:
   - `.pdf`: the first five bytes are `%PDF-`;
   - `.xlsx`: the first four bytes are `50 4B 03 04`;
   - `.csv`: the first 8 KiB contain no NUL byte, so an empty CSV passes.

   The extension is compared case-insensitively. Any other extension passes, and a file that cannot be read is reported as invalid.
2. **`checkContextFiles(incoming, contextFiles, { allowedExtensions, maxFiles, maxFileBytes, maxTotalBytes, invalidContent })`**, run against the context files current when the content check resolves, not those at the time of the drop. `invalidContent` is the set the content check returned: each of its files is rejected with `ContextFileRejection.InvalidContent` before any other rule, and uses up none of the count or capacity. The helper stays synchronous and returns `{ accepted: Attachment[]; rejected: { name: string; reason: ContextFileRejection }[] }`.

The members of `ContextFileRejection` are `TooManyFiles = 'too-many-files'`, `UnsupportedType = 'unsupported-type'`, `TooLarge = 'too-large'`, `CapacityExceeded = 'capacity-exceeded'`, `Duplicate = 'duplicate'`, `InvalidName = 'invalid-name'` and `InvalidContent = 'invalid-content'`.

`checkContextFiles` rejects:

- an extension that is not in `allowedExtensions`;
- a file over `maxFileBytes`;
- a file that would push the running total over `maxTotalBytes`;
- a file that would exceed the optional `maxFiles` count from client config, including retained files and accepted additions;
- a name already present in `contextFiles` or earlier in the same batch;
- a name that fails `validateProjectName`.

Accepted files are appended through `onContextFilesChange`. Each rejection message, `labels.fileRejections[reason](name)`, names the file and the reason. A rejected file never joins the list, so its message is not a state of the form:

- When the host passes `onContextFilesRejected`, the form calls it once per add that rejected anything, with every message of that add. The form then shows no rejection caption, the drop zone no error and no error border, and the form status region announces only the accepted files. `apps/chat` passes it on the New and Edit project pages through `useProjectFileRejectionNotifications` (`apps/chat/src/hooks/projects/useProjectFileRejectionNotifications.tsx`), which shows one error toast per add: the message itself for one file, or a list with one line per message for several. A large drop is therefore one alert, not one per file; a plain toast dismisses itself.
- Without `onContextFilesRejected`, the rejections are shown as a kit `CaptionText` (description variant) under the drop zone, one per line in the order the files were dropped, until the next add, and are announced through the form status region. They never set the drop zone `errorText`, its error border or `aria-invalid`. Removing a file from the list does not clear them.

Only a non-empty `errors.context` from the host is shown as the drop zone `errorText`. The kit draws it in the error color under the area, gives the area an error border, and links it to the file input with `aria-describedby` and `aria-invalid`.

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

- **WHEN** the user drops `notes.docx` and an 8 MB `big.pdf` with the default limits on the New project page
- **THEN** neither is added, each rejection message is shown as an error toast that dismisses itself, and the drop zone shows no error

#### Scenario: Removing an unrelated file keeps the form state

- **WHEN** a file was rejected, and the user then removes another file from the list
- **THEN** only that file leaves the list; the rejection was already reported and nothing else changes

#### Scenario: A duplicate name is not added

- **WHEN** the user adds `tickets.csv` while `tickets.csv` is already in the list
- **THEN** the new file is not added, its rejection is shown as an error toast, and the form keeps no error highlight, so Save stays as valid as the rest of the form

#### Scenario: Capacity overflow is rejected on the client

- **WHEN** files totalling 9.5 MB are added and the user adds a further 0.8 MB file with a 10 MB total limit
- **THEN** that file is rejected with the capacity message, and the existing files stay

#### Scenario: A file whose content does not match its extension is rejected on the client

- **WHEN** the user drops a valid `ok.csv` and `bad.pdf`, a text file whose content is `this is not a pdf`
- **THEN** only `ok.csv` gets a card, and "bad.pdf: the file content doesn't match its format" is shown as an error toast (or, for a host without `onContextFilesRejected`, as the rejection caption) and announced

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

### Requirement: Form status is announced

The form SHALL contain a visually hidden `role="status"` `aria-live="polite"` region, which announces:

- each accepted add (`labels.filesAddedStatus(count)`);
- each rejection batch, unless the host passes `onContextFilesRejected`, whose toasts announce them;
- each remove (`labels.fileRemovedStatus(name)`);
- the start of a submission (`labels.creatingStatus`, "Creating project…").

The generated client exposes no upload progress, so no percentage is announced. Host errors (`errors.name`, `errors.context`) are announced through `role="alert"` regions mounted before the error arrives; the visible `errors.context` is the drop zone error.

#### Scenario: Submission is announced

- **WHEN** `isSubmitting` becomes true
- **THEN** the status region text is "Creating project…"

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
- `projects.create.context.dropZoneMobile` (wraps `<device>` and `<manager>`)
- `projects.create.context.dropZoneMobileDeviceOnly` (wraps `<device>`)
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

### Requirement: New project page is mobile-first, RTL-safe and meets WCAG 2.1 AAA

The New project page and `ProjectCreateForm` SHALL meet the layout, RTL, accessibility and memoisation rules below.

**Layout:**

- The form is a single column with mobile-first spacing.
- Only the `desktop:` variant from `tools/tailwind/theme.css` is used. There are no `sm:`/`md:`/`lg:`/`xl:` prefixes.
- On `mobile`, the header keeps Cancel and Create visible and reachable. The title truncates first, and the buttons never wrap off-screen.
- File cards wrap.
- At a 320 px viewport, the page has no horizontal scroll with a 120-character name or file name.

**RTL:**

- Only logical properties are used (`ms-*`/`me-*`, `ps-*`/`pe-*`, `start-*`/`end-*`, `text-start`/`text-end`).
- The back arrow is mirrored with `rtl:scale-x-[-1]`. The upload, plus and close icons are not mirrored.
- Direction is inherited from `<html dir>`.

**Accessibility:**

- Every field has a visible, programmatically associated label.
- Name has `aria-required="true"`, and its error is linked by `aria-describedby`.
- The drop zone and its file manager link are keyboard-operable.
- Status is announced through `aria-live`.
- Remove buttons have accessible names.
- Every Tabler icon passes `stroke={DIAL_KIT_ICON_STROKE}`. Decorative icons are `aria-hidden`.
- Text colors use theme tokens whose fallbacks meet 7:1.

**Memoisation:**

- The page memoises `labels` with `useMemo`, and its handlers with `useCallback`.
- The form computes the `accept` string in `useMemo`.

#### Scenario: Narrow viewport

- **WHEN** the page renders at 320 px with a 120-character name and three files
- **THEN** `document.documentElement.scrollWidth` does not exceed `clientWidth`, Create is visible, and the cards wrap

#### Scenario: RTL back arrow

- **WHEN** `<html dir="rtl">` is set
- **THEN** the back icon carries `rtl:scale-x-[-1]`, and no physical `ml-`/`mr-`/`pl-`/`pr-`/`left-`/`right-`/`text-left`/`text-right` class occurs in the form source

### Requirement: Observability of project creation

No new client telemetry event SHALL be added. Project creation is observed through the BFF's existing HTTP lifecycle metrics (route template `/api/v1/projects`, method `POST`, status), and through the `ProjectsService` outcome log, which records the outcome, the file count and the total bytes, and never a name or any content.

#### Scenario: Metrics label the create route

- **WHEN** a create request completes with `409`
- **THEN** the HTTP lifecycle metric for `POST /api/v1/projects` records status `409`

### Requirement: The Name field can be read-only

`ProjectCreateForm` SHALL accept `isNameReadOnly?: boolean` (default `false`) and `labels.nameReadOnlyHint?: string` (English default "The project name can't be changed after creation"). With `isNameReadOnly`:

- **The input.** The Name `Input` renders `values.name` with the native `readOnly` and `disabled` attributes, matching the disabled name field in the skill editor. It is skipped in the tab order and keeps its visible label and `required`. `onFieldChange('name', …)` is never called, including for an injected change event.
- **The hint.** The form renders `labels.nameReadOnlyHint` as helper text under the field, with the form's helper typography (`helperClassName`), and gives it an `id`. The input's `aria-describedby` includes that id; when a name error is also shown, it includes both ids.
- **The tooltip.** The input's `tooltipText` uses the same hint while locked. The persistent helper text keeps the explanation available on touch devices without relying on hover.
- **Validation.** `validateProjectName` still runs on the value and can still disable Submit. In practice it does not, because the host passes a stored, valid name.
- **Everything else** (instructions, context files, Refine with AI, header and footer buttons) behaves as without the prop.

Without `isNameReadOnly`, the hint does not render and the field behaves as before. The lib does not know why the name is locked: the host decides, and supplies the translated hint.

**RTL impact:** none. The hint is text in normal flow, and it has no directional icon.

#### Scenario: Read-only name

- **WHEN** `ProjectCreateForm` renders with `isNameReadOnly` and `values.name` `research`
- **THEN** the textbox named by `labels.nameLabel` has the value `research` and is disabled and read-only, and the hint text is rendered and linked from its `aria-describedby`

#### Scenario: Typing does not change a read-only name

- **WHEN** the user attempts to type into the disabled Name input
- **THEN** `onFieldChange` is not called

#### Scenario: Editable by default

- **WHEN** the form renders without `isNameReadOnly`
- **THEN** the Name input is editable, and no hint renders
