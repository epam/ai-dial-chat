# project-context-file-preview Specification

## Purpose
Lets a user check a project's context file in place, in the shared attachment canvas, on the New project, Edit project and project view pages, before and after the project exists, without downloading it or opening the file manager.

## Requirements

### Requirement: A context file card opens the file in the attachment canvas, as a conversation attachment does

On the New project page (`/projects/new`) and edit page (`/projects/edit/:bucket/*`), activating a context file card (click, Enter or Space) SHALL open that file in `AttachmentCanvas` from `@epam/ai-dial-attachment-canvas`, on the inline-end side of the page. On the view page (`/projects/view/:bucket/*`), `ProjectFilesSection` exposes the same behavior through context-file rows in the Details tree. The library's default Context cards keep their existing behavior when `ProjectView.filesContent` is omitted. The canvas header shows the file name, **Download** and **Close**, with the labels the canvas already uses on conversation routes.

- The page opens the file the way `ConversationView` opens a message attachment: `useOpenAttachmentCanvas` with the app's `useAttachmentCanvasResolvers`, and a request guard from `useLatestCanvasRequest`, so the loading state, the content resolvers, the error states, the theme and the panel coordination (`onBeforeOpen`) are the conversation's. No project-specific hook, request or content resolver exists.
- The open file's card renders selected (`isSelected`, exposed as `aria-pressed`); no other card does. The Details tree instead exposes `aria-selected` on the file's `treeitem`. Activating another file replaces the preview. Re-activating the open file closes the canvas and clears its selection. On the view page the same holds for an Outputs card or output tree row, whose identity retains its artifact-relative path.
- **Close** closes the canvas.
- Every format a project accepts by default (`.csv`, `.pdf`, `.xlsx`) renders in its viewer, and so does any other extension the deployment allows that the canvas supports (`.txt`, `.md`, `.json`, images, `.docx`, `.pptx`). A type the canvas cannot render (the allowed extensions are configurable through `PROJECT_CONTEXT_ALLOWED_EXTENSIONS`) shows the canvas's existing unsupported state, which offers Download.
- The pages already render the not-found page when `FeatureKey.ProjectsEnabled` (`PROJECTS_ENABLED`) is off, so no preview can open without the flag.

**State ownership.** The open file is the shared `AttachmentCanvasContext` state (`useAttachmentCanvas`, provided in `apps/chat/src/AppRoot.tsx`). No new context is introduced. Each page derives its selected card or tree row from the canvas's `attachmentId`. `ProjectFilesSection` owns its search and expansion state, while `ProjectViewPage` supplies files and preview/download callbacks.

#### Scenario: Open a saved file from the view page

- **WHEN** the user activates the `tickets.csv` context-file row on the view page
- **THEN** the canvas opens on the inline end with the header "tickets.csv", Download and Close, the `tickets.csv` row exposes `aria-selected="true"`, and the CSV table is shown

#### Scenario: Switch to another file

- **GIVEN** `tickets.csv` is open
- **WHEN** the user activates the `report.pdf` card or Details tree row
- **THEN** the canvas shows `report.pdf`, and only the corresponding file control renders selected

#### Scenario: Close

- **GIVEN** a file is open
- **WHEN** the user activates **Close**
- **THEN** the canvas closes and no card or Details tree row renders selected

#### Scenario: Unsupported type

- **GIVEN** the deployment allows `.xyz` files and a project holds `data.xyz`
- **WHEN** the user activates its card
- **THEN** the canvas shows its unsupported state with a Download action

### Requirement: Unsaved files open from their local File without a request

A context file that is not stored in the project yet SHALL open from the `File` the form already holds: every file on the New project page, and every file added during the edit session (`!isStored`). That `File` comes from the device or from the file-manager picker, which downloads it into a `File` before it is staged (`apps/chat/src/hooks/projects/useProjectFileManagerPicker.ts`). The card's own attachment, which carries `file`, is what the canvas opens, and the preview SHALL cause no network request. The canvas header's Download saves that local file.

#### Scenario: Preview before the project exists

- **GIVEN** the user added `tickets.csv` from their device on `/projects/new`
- **WHEN** the user activates its card
- **THEN** the canvas shows the CSV table and no network request is made

#### Scenario: File added during an edit session

- **GIVEN** the user added `notes.txt` on the edit page and has not saved
- **WHEN** the user activates its card
- **THEN** the canvas shows the text, and no request is made to `/api/v1/projects/:id/files/notes.txt`

### Requirement: Saved files are fetched by the shared canvas resolvers through the project file endpoint

A context file stored in the project (the view page's files, and the edit page's files with `isStored`) SHALL be opened as an attachment whose `url` is its locator, `{projectId}/files/context/{fileName}` with every segment percent-encoded (`toProjectContextFileUrl` in `apps/chat/src/utils/dial-file.ts`). The locator has the shape of the id DIAL Core gives the same file, so a `#` in a name is `%23` and is never read as a fragment. The app's `resolveDialUrl` (the same function that resolves a `files/` id for the conversation canvas) maps that locator to the BFF endpoint through `resolveProjectFileDownloadUrl`, so the shared content resolvers in `libs/chat-hooks/src/files/attachment-canvas.ts` fetch it, with no project-specific fetch.

`resolveProjectFileDownloadUrl` SHALL decode every segment of the locator before encoding it for the route, and SHALL take the project id from before the first `/files/` segment (see the `project-view-ui` capability). That covers a DIAL Core percent-encoded context file id in a message attachment as well as the app's own locator. A context file is always one segment directly under `context/`. A locator with a deeper path under `context/` resolves to nothing.

**Endpoint (existing, reused unchanged).** `GET /api/v1/projects/{id}/files/{fileName}` (`downloadProjectFile` in `apps/chat-api/src/projects/projects.controller.ts`), authenticated with the session cookie. `id` is the URL-encoded project id and `fileName` a name directly under the project's `context/` folder.

```http
GET /api/v1/projects/projects%2Fbucket-1%2Fsupport/files/tickets.csv
200 OK
Content-Type: text/csv
Content-Disposition: attachment; filename="tickets.csv"
X-Content-Type-Options: nosniff
Cache-Control: private, no-store

<binary stream>
```

Errors: `400` invalid id or file name, `401` not authenticated, `403` the `projectsEnabled` feature is off for the user or DIAL Core denied access, `404` the project or file does not exist, `502` DIAL Core returned an error, `503` DIAL Core is unavailable or timed out.

**Generated-client impact: none.** The endpoint is requested by URL, as the conversation canvas requests `/api/v1/files/download`; no `chat-api` or OpenAPI change, and the generated `downloadProjectFileRaw` is not involved.

**Behavior, as for a DIAL file in a conversation.**

- The canvas opens in its loading state and shows the preview when the bytes arrive.
- A `403` shows the canvas's forbidden state; any other non-2xx status, and a network failure, show its load-error state.
- The canvas file type comes from the file name (the card's content type), not from the response header.
- The project file has no metadata URL, so the resolvers read no ETag and cache nothing, matching the BFF's `Cache-Control: private, no-store`: every activation requests the file.
- A load error offers the shared canvas's Retry (see the `canvas` capability), which requests the file again as a new request.
- A response that belongs to a request the user has superseded is discarded by the `useLatestCanvasRequest` guard, as in a conversation.

#### Scenario: Saved file loads and renders

- **GIVEN** the view page of a project that stores `tickets.csv`
- **WHEN** the user activates its card
- **THEN** one `GET /api/v1/projects/{id}/files/tickets.csv` request is made, the canvas shows a loading state, then the CSV table

#### Scenario: Forbidden

- **WHEN** the request answers `403`
- **THEN** the canvas shows the forbidden message, and no preview is shown

#### Scenario: Other failure

- **WHEN** the request answers `502`, or fails at the network
- **THEN** the canvas shows the load-error message with a Retry button, and activating it requests the file again

#### Scenario: Unchanged file on the edit page

- **GIVEN** the edit page with a stored `report.pdf` the user has not removed
- **WHEN** the user activates its card
- **THEN** the file is requested through the endpoint, the PDF renders, and the form is not modified

#### Scenario: Locator mapping

- **WHEN** the locator `projects/bucket-1/support/files/context/Q4 tickets.csv` is resolved
- **THEN** it maps to `/api/v1/projects/projects%2Fbucket-1%2Fsupport/files/Q4%20tickets.csv`, and a locator with no file name, a name containing `/`, or no `projects/` prefix resolves to nothing

#### Scenario: A name with `#` keeps its `#`

- **WHEN** the user opens the stored context file `Plan #2.md` of `projects/bucket-1/support`
- **THEN** its locator is `projects/bucket-1/support/files/context/Plan%20%232.md`, and the canvas requests `/api/v1/projects/projects%2Fbucket-1%2Fsupport/files/Plan%20%232.md`

#### Scenario: A Core-encoded context file id

- **WHEN** the id `projects/bucket-1/Q4%20launch/files/context/Q4%20tickets.csv` is resolved
- **THEN** it maps to `/api/v1/projects/projects%2Fbucket-1%2FQ4%20launch/files/Q4%20tickets.csv`

### Requirement: Preview keys are project-scoped and a preview never dirties the form

The canvas `attachmentId` of a project file SHALL be `{scope}::{cardId}`, where `scope` is the project id on the edit and view pages and the fixed value `new` on the New project page, and `cardId` is the id of the card (the file name on the view page, `ProjectContextFile.id` in the form). The same file name in two projects is therefore never the same preview, and a canvas holding a conversation attachment or another project's file selects no card here.

The canvas closes when the `pathname` changes, as on every route (`useConversationPanelRouteState`), so it does not leak into the next page. Opening a preview SHALL NOT change the form's dirty state, so `useBuilderLeaveGuard` (`apps/chat/src/hooks/unsaved-changes/useBuilderLeaveGuard.ts`) does not block navigation because of a preview. As in a conversation, removing a card does not by itself close the canvas.

#### Scenario: Same name in two projects

- **WHEN** `notes.txt` is previewed in project A and then in project B
- **THEN** the two previews have different keys, and the second is loaded, not reused

#### Scenario: Preview does not trigger the leave guard

- **GIVEN** the edit page with no edits and a stored file
- **WHEN** the user previews the file and then navigates to another page
- **THEN** the "Discard unsaved changes?" dialog does not open

#### Scenario: Leaving the page

- **GIVEN** a context file is open on the view page
- **WHEN** the user navigates to `/projects`
- **THEN** the canvas is closed

### Requirement: The canvas is mounted and laid out on every project page

`AttachmentCanvasContainer` in `apps/chat/src/app/app.tsx` SHALL also be mounted on the New project, edit and view routes (`ROUTES.ProjectCreate`, `ROUTES.ProjectEdit`, `ROUTES.ProjectView`), in addition to the file-manager and conversation routes. It is not gated by the attachments-manager overlay feature, which gates only the conversation route. The project chat route keeps its conversation behavior.

- **Desktop.** The canvas takes the inline-end side and the page content shrinks beside it, as the conversation page does. Its default and resizable width are the conversation route's (`resolveCanvasWidth`), not a fixed split.
- **View page.** While the canvas holds a file of this project, `ProjectView` renders the Details panel stacked below the main column at every width (`isDetailsStacked`), so the page is the mockup's three columns: navigation, content, canvas. The Details panel and its context cards stay on the page, because the cards are how the user switches files. When the canvas closes, the panel returns to the inline-end column.
- **New project and edit pages.** The form column shrinks beside the canvas.
- **Full width (desktop).** The exception to the three rules above: while the user has expanded the canvas to full width (capability `canvas`, "The canvas can switch to full width on desktop"), the canvas fills the area beside the navigation sidebar and the project page, including the Details panel and its context cards, is hidden but stays mounted. To switch files the user exits full width or closes the canvas; either shows the page again in the state it was left in, with the layout described above.
- **Mobile.** The canvas fills the viewport with a reachable Close. On project routes its header offers no sources-panel toggle, because those routes have no sources panel.
- No horizontal page scroll at any breakpoint.

#### Scenario: Canvas mounts on the project routes

- **WHEN** the router is at `/projects/new`, `/projects/edit/{bucket}/{path}` or `/projects/view/{bucket}/{path}`
- **THEN** the canvas container is mounted, and it is not mounted at `/projects`

#### Scenario: View page stacks Details beside the canvas

- **GIVEN** the view page on a desktop viewport
- **WHEN** a context file is open in the canvas
- **THEN** the Details panel renders below the Chats column instead of beside it, and the canvas is on the inline end

#### Scenario: Details return when the canvas closes

- **GIVEN** the Details panel is stacked because a file is open
- **WHEN** the canvas closes
- **THEN** the Details panel renders as the inline-end column again

#### Scenario: Full width hides the project page until the user leaves it

- **GIVEN** the view page on a desktop viewport with a context file open in the canvas
- **WHEN** the user expands the canvas to full width
- **THEN** the project page, including the Details panel and its context cards, is not displayed and stays mounted
- **AND WHEN** the user exits full width or closes the canvas
- **THEN** the project page is displayed again with the Details panel laid out as above

#### Scenario: Mobile canvas is full screen

- **GIVEN** a mobile viewport
- **WHEN** the user opens a context file
- **THEN** the canvas fills the viewport, Close is reachable, and the page has no horizontal scroll

### Requirement: libs/projects exposes the preview seam and knows nothing about the canvas

`ProjectView` (`libs/projects/src/components/ProjectView/ProjectView.tsx`) and `ProjectCreateForm` (`libs/projects/src/components/ProjectCreateForm/ProjectCreateForm.tsx`) SHALL accept:

| Component | Prop | Type |
| --- | --- | --- |
| `ProjectView` | `onContextFileClick` | optional `(id: string) => void` for the default Context cards; `id` is the file name |
| `ProjectView` | `selectedContextFileId` | optional `string` |
| `ProjectView` | `onContextFileDownload` | optional `(id: string) => void`; `id` is the file name. Cards show no download button when omitted |
| `ProjectView` | `isDetailsStacked` | optional `boolean`, default `false`: renders the Details panel below the main column at every width |
| `ProjectView` | `filesContent` | optional `ReactNode`: replaces the default Context section with a host-owned files section |
| `ProjectCreateForm` | `onContextFileClick` | optional `(id: string) => void`; `id` is `ProjectContextFile.id`. Cards are not clickable when omitted |
| `ProjectCreateForm` | `selectedContextFileId` | optional `string` |
| `ProjectCreateForm` | `onContextFileDownload` | optional `(id: string) => void`; `id` is `ProjectContextFile.id`. Cards show no download button when omitted |

Each context card receives `onClick` and `isSelected={id === selectedContextFileId}` on `AttachmentCard`. `ProjectCreateFormLabels` gains an optional `openFileLabel: (name: string) => string`, the accessible name of a clickable card, defaulting to `Preview {name}`; `ProjectViewLabels.openFileLabel` already exists for the view page. Each card also receives `onDownload={onContextFileDownload}`, and `ProjectCreateFormLabels` and `ProjectViewLabels` gain an optional `downloadFileLabel: (name: string) => string`, the accessible name of that button, defaulting to `Download {name}`.

When `filesContent` is supplied, the host owns its file controls, labels and selection. DIAL Chat passes `ProjectFilesSection`, the preview hook's selected context/output identities, and the existing preview/download callbacks. The presentation library neither interprets tree paths nor imports the host's tree component. Omitting the slot preserves the default Context cards and their controlled search props.

The lib SHALL NOT import `@epam/ai-dial-attachment-canvas`, build a REST path, load bytes, or use `react-i18next`. How a file is opened and where its bytes come from are decided by the app. The `libs/projects` README documents the new props, and every declared prop is read.

#### Scenario: Card click reports its id

- **WHEN** the user activates the `tickets.csv` card of a `ProjectCreateForm` rendered with `onContextFileClick`
- **THEN** `onContextFileClick` is called with that file's `id`

#### Scenario: Selected card

- **WHEN** `ProjectView` renders its default Context cards with `selectedContextFileId="tickets.csv"`
- **THEN** only the `tickets.csv` card renders selected

#### Scenario: Host-owned files replace the default Context section

- **WHEN** `ProjectView` receives `filesContent`
- **THEN** that node renders in Details instead of the default Context section
- **AND** DIAL Chat's tree receives the page's preview selection and callbacks directly

#### Scenario: Form without the callback

- **WHEN** `ProjectCreateForm` renders without `onContextFileClick`
- **THEN** its cards are not clickable and keep their remove buttons

#### Scenario: Lib has no canvas knowledge

- **WHEN** `libs/projects/src` is searched for imports of `@epam/ai-dial-attachment-canvas` and `react-i18next`
- **THEN** none occurs

### Requirement: A context file card shows its full name and downloads its file without opening it

A clickable `AttachmentCard` file tile (`libs/attachment-input/src/components/AttachmentCard/Attachments/File.tsx`) SHALL show the full file name, extension included, in a kit `Tooltip` on its action button while the two-line name is clamped, and no tooltip while the name fits; the clamp is measured with `useIsVerticallyClamped` from `@epam/ai-dial-chat-shared`. The action button covers the tile, so a tooltip on the name element itself never receives the pointer.

On the New project and edit pages, each context card SHALL carry a download button. The library's default view-page Context cards keep that button. DIAL Chat's Details tree instead offers Download in each file row's action menu. `useProjectFilePreview` (`libs/chat-hooks/src/project/use-project-file-preview.ts`) returns `onContextFileDownload(cardId)`, which resolves the file through `resolveContextAttachment` and calls `downloadProjectFileAttachment`: a file added in this session downloads from its own `File` with no request, and a stored file downloads from the URL the host's `resolveDownloadUrl` returns for its locator (`resolveProjectFileDownloadUrl` in `apps/chat/src/utils/dial-file.ts`). Downloading neither opens nor closes the canvas and does not mark the form as changed.

#### Scenario: Clamped name

- **WHEN** a context card's name is clamped and the user hovers or focuses the card
- **THEN** a tooltip shows the full file name

#### Scenario: Name that fits

- **WHEN** a context card's whole name fits on the card
- **THEN** hovering the card shows no tooltip

#### Scenario: Download an unsaved file

- **WHEN** the user activates the download button of a card added in the form but not saved yet
- **THEN** the browser downloads the local file and no request is sent

#### Scenario: Download a stored file

- **WHEN** the user activates a stored context file's card download button or Details tree Download action
- **THEN** the browser downloads it from the project file endpoint, and the canvas keeps its state

### Requirement: Preview is operable by keyboard and screen reader and is RTL-safe

The preview SHALL meet the following.

- Context cards in create/edit forms and the default `ProjectView` Context section are interactive controls named by `labels.openFileLabel(name)`, reachable by Tab and activated by Enter or Space. The selected card exposes `aria-pressed="true"` and the others `aria-pressed="false"` (see the `attachment-input-lib` capability).
- DIAL Chat's Details tree exposes each file as a `treeitem` named by its file name. Tab enters the tree through its roving tab stop; arrow keys move between visible rows and expand or collapse folders. Enter or Space on a file opens its preview. The active file exposes `aria-selected="true"` and other file rows expose `aria-selected="false"`. The full artifact-relative path distinguishes identically named outputs. The row action menu offers Download without changing the preview.
- Everything else about keyboard and screen-reader behavior of the open canvas is the conversation canvas's, because it is the same panel: this capability adds no Escape key, focus return or live-region announcement of its own. They are a follow-up for the shared canvas, so that the conversation gets them too.
- **Direction.** The canvas is on the inline end, so it opens on the left in RTL. The stacked Details panel uses a top border and no physical left or right classes. No directional icon is added.
- **Memoisation.** The page's preview/download callbacks are `useCallback`, and the page and Details tree keep their `memo` wrappers.
- **Observability.** None: the preview emits no new telemetry or metrics.

#### Scenario: Pressed state

- **GIVEN** `tickets.csv` is open
- **WHEN** context cards in a form or the default Context section are read by assistive technology
- **THEN** the `tickets.csv` card is announced as pressed and the others as not pressed

#### Scenario: Details tree selection is announced

- **GIVEN** `tickets.csv` is open from DIAL Chat's Details tree
- **WHEN** its file rows are read by assistive technology
- **THEN** the `tickets.csv` row is announced as selected and the others as not selected

#### Scenario: Keyboard activates a Details file row

- **WHEN** the user focuses the `tickets.csv` Details tree row and presses Enter or Space
- **THEN** the page opens that file in the existing attachment canvas
- **AND** activating the selected row again closes the preview

#### Scenario: RTL placement

- **GIVEN** the language is Arabic
- **WHEN** a file is open
- **THEN** the canvas is on the left edge of the page and the page content is on its right

### Requirement: Preview strings flow through react-i18next

The app SHALL resolve every user-visible interface string of the preview with `t()` through enum members in `apps/chat/src/constants/translation-keys.ts`, with matching entries in `apps/chat/src/i18n/locales/en.json`. File names remain data. The canvas's own labels are unchanged. The cards and Details tree use these project labels:

| Key | English |
| --- | --- |
| `projects.create.context.open` | `Preview {{name}}`, the card's accessible name on the New project and edit pages |
| `projects.view.openFile` | `Preview {{name}}`, the accessible name of default Context and Outputs cards on the view page |
| `projects.view.projectFiles` | `Project files`, the Details tree's heading and accessible name |
| `projects.view.projectFilesSearch` | `Search project files`, the tree search's accessible name |

The tree reuses the translated Context/Outputs folder labels, result-count label, loading/error labels and generic Download, More actions and Retry labels. Tree rows take their accessible names from file metadata, not from a hardcoded English preview prefix.

#### Scenario: No raw literals

- **WHEN** the three project pages are inspected
- **THEN** every `t()` argument is an enum member from `translation-keys.ts`

### Requirement: Behaviors the conversation canvas lacks are deferred to the shared canvas

A project page SHALL behave like the conversation canvas wherever the two differ, and SHALL NOT add project-only copies of the behaviors below. They were asked for by the feature's ticket, but the conversation does not have them either, so they are follow-ups for the shared canvas (`libs/attachment-canvas`), to be built once and shared by the conversation, the file manager and the project pages:

- **Escape closes the canvas.**
- **Focus returns to the opening card** when the canvas closes.
- **Loading and failure are announced** through live regions. Until then the preview shows the canvas's own spinner and error text and announces nothing more.

Adding any of them is a change to the `canvas` capability, with the conversation and file manager routes covered by the same requirement.

#### Scenario: Escape does not close a project preview

- **GIVEN** a context file is open on a project page
- **WHEN** the user presses Escape with focus outside the canvas
- **THEN** the canvas stays open, as it does on a conversation route

### Requirement: The open card toggles the canvas and a removed file closes it

On the New project, edit and view pages, activating the file control for the file the canvas shows SHALL close the canvas instead of loading it again. Card controls toggle `aria-pressed`; DIAL Chat's Details tree rows toggle `aria-selected`. On the view page this holds for Outputs cards and output tree rows too. On the New project and edit pages, removing the file the canvas shows SHALL close the canvas. Each page calls `closeCanvas` from `useAttachmentCanvas`; the lib only receives selection and callback props, or the host-owned `filesContent` slot.

#### Scenario: Re-activating the open card closes the canvas

- **GIVEN** `tickets.csv` is open
- **WHEN** the user activates the `tickets.csv` card or Details tree row again
- **THEN** the canvas closes, that control is no longer selected, and the file is not requested again

#### Scenario: Removing the open file closes the canvas

- **GIVEN** `tickets.csv` is open on the edit page
- **WHEN** the user removes the `tickets.csv` card
- **THEN** the canvas closes
