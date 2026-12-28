# project-edit-ui Specification

## Purpose

The flag-gated `/projects/edit/:bucket/*` page: `ProjectCreateForm` seeded with the stored project, a locked name, the single atomic content save, response-id navigation with the pin kept, conflict and name-error handling, the leave guard, i18n and accessibility.

## Requirements

### Requirement: The project edit page renders behind the projectsEnabled flag

The application SHALL register `ROUTES.ProjectEdit` (`/projects/edit/:bucket/*`) in `apps/chat/src/app/app.tsx` as a lazy-loaded `ProjectEditPage` (`apps/chat/src/pages/ProjectEditPage/ProjectEditPage.tsx`), inside the standard `RouteErrorBoundary` + `Suspense` + `RouteFallback` wrapper.

The page SHALL:

- render `RouteFallback` until the app config is ready;
- render `NotFoundPage` when `projectsEnabled` is not `true`;
- rebuild the id with `parseProjectRouteParams`;
- load the project with `useProject`;
- while loading, render `RouteFallback`;
- on error, not-found or access denied, render the same states the view page uses, through `ProjectView`'s state rendering with `project={null}`, passing `hasError`, `isNotFound` and `isAccessDenied` from `useProject`. On access denied the page shows "You no longer have access to this project" with "Back to projects" and no Retry (see the `project-view-ui` capability).

**Read-only guard.** When the loaded project has `canEdit: false`, the page SHALL `navigate(getProjectViewRoute(id), { replace: true })` and render nothing editable.

**Feature flag:** `projectsEnabled`. **RTL impact:** inherited from `ProjectCreateForm` (logical properties, mirrored back arrow) and from `ProjectView`'s states. **i18n impact:** see the i18n requirement; the access-denied strings come from `useProjectViewLabels`.

#### Scenario: Shared project cannot be edited by URL

- **WHEN** a user opens `/projects/edit/z9y8x7/shared-research` for a project with `canEdit: false`
- **THEN** the router replaces the location with `/projects/view/z9y8x7/shared-research`

#### Scenario: Flag off

- **WHEN** `projectsEnabled` is not `true`
- **THEN** `NotFound` renders, and `getProject` is not called

#### Scenario: Edit after the owner revoked access or deleted the project

- **WHEN** a former editor opens `/projects/edit/z9y8x7/shared-research` and `getProject` rejects with `403`
- **THEN** "You no longer have access to this project" renders with a "Back to projects" button that navigates to `/projects`, no Retry button renders, and no form field renders

### Requirement: The edit page seeds ProjectCreateForm from the loaded project

`ProjectEditPage` SHALL render `ProjectCreateForm` with its state seeded once per loaded `contentVersion`:

- `values` = `{ name, instructions }` from the DTO; the form has no description field, so the DTO's `description` is not edited;
- `contextFiles` = one `StoredProjectContextFile` per `contextFiles[]` entry: `{ id: 'stored:' + name, name, size, contentType, type, status: RequestStatus.Idle, isStored: true }`, with `contentType` and `type` inferred from the name.

The page owns these through the shared `useProjectDraft` hook (edit mode, `libs/chat-hooks/src/project/use-project-draft.ts`, exported from `@epam/ai-dial-chat-hooks/project`), which keeps them in `useState`:

- `values`;
- `contextFiles`, a `ProjectContextFile[]`;
- `errors`;
- the derived `removedFileNames`: the stored names no longer present in `contextFiles`;
- the new files: the `Attachment` entries in `contextFiles`.

**Labels.** Every form label comes from `useProjectCreateFormLabels`, with these overrides:

- `title`: `projects.edit.title` ("Edit project");
- `createLabel`: `buttons.save`;
- `submittingLabel`: `projects.edit.saving` ("Saving…");
- `creatingStatus`: `projects.edit.savingStatus` ("Saving project…").

**Other props.** The limits, the file-manager picker and the Instructions refinement callback are wired as on `ProjectCreatePage`. `onBack` and `onCancel` navigate to `getProjectViewRoute(id)`.

**Dirty state.** `isDirty` is `true` when any value differs from the loaded DTO, any stored file was removed, or any new file was added. It is passed to `useBuilderLeaveGuard({ isDirty })`, which arms both the in-app confirmation and `beforeunload`.

#### Scenario: Form is prefilled

- **WHEN** the edit page loads a project with a name, instructions and two context files
- **THEN** the form shows those values and two removable context cards

#### Scenario: Removing a stored file marks the form dirty

- **WHEN** the user removes a stored context card
- **THEN** `isDirty` is `true`, and navigating away asks for confirmation

#### Scenario: Unchanged form does not prompt

- **WHEN** the user opens the edit page and activates Back without changes
- **THEN** no leave confirmation is shown, and the router is at the view route

### Requirement: Save sends one atomic update and handles every outcome

The shared `useSaveProject(client)` (`libs/chat-hooks/src/project/use-project-submit.ts`, called by the page with `projectsClient` from `apps/chat/src/hooks/projects/projects-client.ts`) SHALL call `updateProject(id, fields, newFiles, removedFileNames, contentVersion, signal)` in `apps/chat/src/server-api/projects.api.ts`. That wrapper calls:

```ts
projectsApi.updateProject({
  id,
  ifMatch: contentVersion,
  name,
  instructions,
  fileNames: JSON.stringify(newFiles.map((file) => file.name)),
  removedFileNames: JSON.stringify(removedFileNames),
  files: newFiles,
});
```

`contentVersion` is the value the loaded `ProjectDetailsDto` carries, not its `etag`: a project conversation written while the form is open does not change it, so chatting in another tab never makes the save fail (see the `project-detail-api` capability). The hook returns `{ save, isSubmitting }`, aborts the request on unmount, and normalizes failures with `getApiErrorDetails` into `{ status, code, field, requestId }`, where `field` is the error body's `field` (see `project-create-ui`). The page sends the loaded `project.name`, regardless of the draft's name. No `description` is sent, and the BFF keeps the project's stored description (`project-detail-api`).

The page maps outcomes as follows:

- **Success:**
  1. `showSuccessNotification` with `projects.edit.toast.success` (interpolating `{{name}}`);
  2. when `response.id !== id`, `replacePinnedProjectId(id, response.isPinned ? response.id : null)` from `useUserConfig()`, following the pin state the BFF reports because it moves the pin best-effort;
  3. `allowNextNavigation()`;
  4. `navigate(getProjectViewRoute(response.id), { replace: true })`, so Back never returns to the stale edit URL.
- **`409 name-taken`:** `errors.name` is set to `projects.create.errors.nameTaken` and announced; the disabled Name field is not focused, and the draft is kept.
- **`409 project-changed`:** `showErrorNotification` with `projects.errors.changedElsewhere`, with a Reload action (`buttons.reload`). Reload calls `retry()` from `useProject`, which reseeds the form from the new `contentVersion`. The draft is kept until the user chooses Reload.
- **`400`/`413` file codes** (`unsupported-file-type`, `file-too-large`, `capacity-exceeded`, `invalid-file-name`, `duplicate-file-name`, `too-many-files`, `unknown-file`): `errors.context`, through `getProjectCreateFormErrors` (`apps/chat/src/utils/project-create-errors.ts`), whose reason map gains `unknown-file` → `projects.edit.errors.unknownFile`. A file code that names a file in `field` follows `project-create-ui` exactly: `errors.context` is the per-file message from `labels.fileRejections`, and `errors.contextFileName` names the file, so its card is marked as rejected. Only newly added files are sent, so the marked card is always a new one, never a stored one.
- **`400 invalid-name`:** the matching name message.
- **`413 project-too-large`** (the stored `PROJECT.md` is over the BFF's manifest limit): `showErrorNotification` with `projects.edit.toast.tooLarge`, and the draft is kept.
- **`428`, `403`, and anything else:** `showErrorNotification` with `projects.edit.toast.error`, and the draft is kept.

#### Scenario: Over-long instructions cannot be saved

- **WHEN** the user pastes instructions longer than the configured maximum (default 32000 characters)
- **THEN** the form shows the inline Instructions error and disables Save (see `project-create-ui`, "Instructions respect the configured character limit"), `updateProject` is not called, and no "Could not save the project" notification appears

#### Scenario: Save without rename

- **WHEN** the user edits the instructions and saves
- **THEN** `updateProject` is called once with the loaded `contentVersion`, empty `fileNames` and `removedFileNames`, and the router is at the same view route after the toast

#### Scenario: A changed response id navigates to the new id and keeps the pin

- **WHEN** a pinned project `q4` is saved with its stored name and the response nevertheless resolves with `id: 'projects/a1b2c3/Q4 launch'`
- **THEN** `replacePinnedProjectId` is called, the leave guard does not prompt, and the router is at `/projects/view/a1b2c3/Q4%20launch`

#### Scenario: Name collision is inline

- **WHEN** `updateProject` rejects with `409` and `code: 'name-taken'`
- **THEN** the Name field shows "A project with this name already exists", the error is announced, and no toast is shown

#### Scenario: Concurrent change asks to reload

- **WHEN** `updateProject` rejects with `409` and `code: 'project-changed'`
- **THEN** a toast says the project was changed by someone else and offers Reload, and the draft is unchanged until Reload is chosen

#### Scenario: Added file uses only new bytes

- **WHEN** the user adds `retro.pdf` and removes `survey.xlsx`, then saves
- **THEN** `files` contains only `retro.pdf`, `fileNames` is `["retro.pdf"]`, and `removedFileNames` is `["survey.xlsx"]`

#### Scenario: A chat written while editing does not interrupt the save

- **WHEN** the project's `etag` changed after the edit page loaded because a project conversation was written, and its `contentVersion` did not
- **THEN** the save sends the loaded `contentVersion` and succeeds, and no "changed by someone else" toast is shown

#### Scenario: A rejected new file is named and marked on save

- **WHEN** the user adds `bad.pdf` to an existing project and `updateProject` rejects with `400`, `code: 'unsupported-file-type'` and `field: 'bad.pdf'`
- **THEN** the drop zone error names `bad.pdf`, the `bad.pdf` card is in the error state, no toast is shown, and removing the card clears the error

### Requirement: Project edit strings flow through react-i18next

The edit page SHALL resolve every string through `useTranslation().t()` with `ProjectsI18nKeys` / `ButtonsI18nKeys` members. New `en.json` keys, with matching `ProjectsI18nKeys` members:

| Key | English |
| --- | --- |
| `projects.edit.title` | Edit project |
| `projects.edit.saving` | Saving… |
| `projects.edit.savingStatus` | Saving project… |
| `projects.edit.toast.success` | `Project "{{name}}" saved` |
| `projects.edit.toast.error` | Could not save the project |
| `projects.edit.errors.unknownFile` | A removed file no longer exists. Reload and try again. |
| `projects.edit.nameReadOnlyHint` | The project name can't be changed after creation |

`projects.edit.nameReadOnlyHint` is the `ProjectsI18nKeys.EditNameReadOnlyHint` member.

Reused keys: `buttons.save`, `buttons.reload`, `projects.create.errors.*`, `projects.errors.changedElsewhere`, and every key `useProjectCreateFormLabels` already resolves. Every key SHALL exist in every locale file.

#### Scenario: Edit title

- **WHEN** the edit page renders
- **THEN** the form's `<h1>` reads "Edit project", and the submit button reads "Save"

### Requirement: The edit page is mobile-first, RTL-safe and meets WCAG 2.1 AAA

The edit page SHALL inherit `ProjectCreateForm`'s layout, RTL and accessibility contract (`project-create-ui`). In addition:

- The Reload action of the conflict toast is a keyboard-operable button.
- A `name-taken` error is announced without attempting to focus the disabled Name field.
- Stored context cards have the same named remove buttons as new ones (`labels.removeFileLabel(name)`).
- The page's handlers are `useCallback`. The draft hook seeds itself by an effect once per loaded `contentVersion`, and the page shows `RouteFallback` until it is seeded.

#### Scenario: Remove button is named

- **WHEN** a stored file `tickets.csv` is shown
- **THEN** its remove button is named "Remove tickets.csv"

### Requirement: Every editor edits the content but not the name

`ProjectEditPage` (`apps/chat/src/pages/ProjectEditPage/ProjectEditPage.tsx`) SHALL render the edit form for every loaded project with `canEdit: true`. That is the owner and a recipient with edit access; the read-only guard still sends a `canEdit: false` project to its view page. For every editable project, regardless of `canManage`, the page passes to `ProjectCreateForm`:

- `isNameReadOnly`, so the Name field shows the stored name and cannot be changed (see the `project-create-ui` capability);
- `labels.nameReadOnlyHint = t(ProjectsI18nKeys.EditNameReadOnlyHint)` ("The project name can't be changed after creation").

The owner's name is locked in exactly the same way as a shared editor's. New-project names remain editable.

Because the field cannot change, `values.name` stays the loaded name. The save explicitly sends `project.name`, so the BFF makes no move and the page stays on the same route. Instructions and context files are edited, validated, dirty-checked, guarded on leave and saved exactly as for the owner. The draft hook (`useProjectDraft`) and the save hook (`useSaveProject`) do not change.

A save the BFF refuses with `403` (for example, the owner revoked the share while the page was open) shows the existing `projects.edit.toast.error` and keeps the draft.

**State ownership:** no new state. `isNameReadOnly` is always true on the edit page.

**Feature flag:** `projectsEnabled`, unchanged. **RTL impact:** none beyond the form's (the hint is text in normal flow under the field). **Accessibility:** see the `project-create-ui` capability: the disabled field is skipped in the tab order, and its hint remains visible on touch devices and available to screen readers.

#### Scenario: An editor opens the edit page

- **WHEN** a recipient with edit access opens `/projects/edit/z9y8x7/research` for a project with `canEdit: true` and `canManage: false`
- **THEN** the form renders with the stored instructions and context files, the Name input is disabled and read-only with the value `research`, and the hint "The project name can't be changed after creation" is shown under it and as a hover tooltip

#### Scenario: An editor saves new instructions

- **WHEN** that editor changes the instructions and activates Save
- **THEN** `updateProject` is called with `name: 'research'`, and after the success toast the router is at `/projects/view/z9y8x7/research`

#### Scenario: The owner cannot rename after creation

- **WHEN** the owner opens the edit page of their project
- **THEN** the Name input is disabled, the read-only hint renders, and instructions and context files remain editable
