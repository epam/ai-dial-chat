# project-view-ui Specification

## Purpose

The flag-gated `/projects/view/:bucket/*` page and the host-agnostic `ProjectView` lib component: data ownership in the app, the header actions (pin, publish, edit, share, download, delete), the Details panel with context search, read-only mode for shared and organization projects, states, i18n, mobile, RTL and WCAG 2.1 AAA.

## Requirements

### Requirement: The project view page renders behind the projectsEnabled flag

The application SHALL register `ROUTES.ProjectView` (`/projects/view/:bucket/*`) in `apps/chat/src/app/app.tsx` as a lazy-loaded `ProjectViewPage` (`apps/chat/src/pages/ProjectViewPage/ProjectViewPage.tsx`), inside the `RouteErrorBoundary` + `Suspense` + `RouteFallback` wrapper.

The page SHALL:

- render `RouteFallback` until `useAppConfig().status` is `UserConfigStatus.Ready`;
- render `NotFoundPage` when `useFeatureFlag('projectsEnabled')` is not `true`;
- rebuild the id `projects/{bucket}/{path}` from the route params with `parseProjectRouteParams`. An unsafe or empty path renders the lib's not-found state without any request.

**Feature flag:** `projectsEnabled`. **RTL impact:** see the RTL requirement. **i18n impact:** see the i18n requirement.

#### Scenario: Flag off

- **WHEN** `projectsEnabled` is not `true` and the user opens `/projects/view/a1b2c3/q4-launch`
- **THEN** `NotFound` renders, and `ProjectsApi.getProject` is not called

#### Scenario: Nested path is addressed

- **WHEN** the user opens `/projects/view/a1b2c3/marketing/q4-launch`
- **THEN** `getProject` is called with `id: 'projects/a1b2c3/marketing/q4-launch'`

#### Scenario: Traversal in the route is refused

- **WHEN** the user opens `/projects/view/a1b2c3/../x`
- **THEN** the not-found state renders, and no request is sent

### Requirement: The app owns project data through useProject

`useProject(client, id: string | null, enabled: boolean)` (`libs/chat-hooks/src/project/use-project.ts`, exported from `@epam/ai-dial-chat-hooks/project`) SHALL call `client.getProject(id, signal)`. The pages call it with `projectsClient` (`apps/chat/src/hooks/projects/projects-client.ts`), which wraps `getProject` from `apps/chat/src/server-api/projects.api.ts` (`projectsApi.getProject`). The hook returns `{ project, isLoading, hasError, isNotFound, isAccessDenied, retry, refresh }`:

- `project` is the `ProjectDetailsDto`, or `null`.
- The fetch runs in `useEffect` with an `AbortController`. It aborts on unmount and on an id change, and a cancelled request never sets state.
- `isLoading` is derived, as in `useProjects`: it is `true` while `enabled && id != null` and no result answers the current reload token.
- A `404` sets `isNotFound`. A `403` sets `isAccessDenied`. Any other failure sets `hasError`. At most one of the three is `true`, and the status is read with the existing `getApiErrorStatus` (`libs/chat-hooks/src/api-error/api-error.ts`).
  - The BFF answers `403` on this read only for a project in another user's bucket: Core's `403` mask of a missing project in the caller's own bucket is already a `404` (see the `project-detail-api` capability), and each page renders `NotFoundPage` before any read when `projectsEnabled` is off. A `403` therefore means the caller lost access: the owner stopped sharing the project or deleted it. Core does not tell the two apart, so neither does the hook.
- `retry` is a stable `useCallback`.
- `refresh` is a stable `useCallback` returning `Promise<ProjectRefreshOutcome>`. `ProjectRefreshOutcome` is a string enum in `libs/chat-hooks/src/project/project-refresh.ts`: `Updated = 'updated'`, `NotFound = 'not-found'`, `AccessLost = 'access-lost'`, `Failed = 'failed'`, `Skipped = 'skipped'`.
  - It re-requests `getProject` without touching `isLoading`, `hasError`, `isNotFound` or `isAccessDenied`.
  - On success it replaces `project` in the current result, which keeps its key, and resolves `Updated`.
  - On `404` it keeps the current `project` and resolves `NotFound`, so the page can leave (see the `project-view-live-updates` capability).
  - On `403` it keeps the current `project` and resolves `AccessLost`, so the page can leave (see the `project-view-live-updates` capability).
  - On any other failure it keeps the current `project` and resolves `Failed`.
  - A refresh started while no project is loaded resolves `Skipped`.
  - A newer `refresh` or an id change aborts an older one. An aborted refresh sets no state and resolves `Skipped`.

The page's derived state follows `project`: the view model, `canEdit`, `conversationCount` and the header actions. A refresh that turns `canEdit` to `false` (edit access was downgraded to view) therefore hides Edit, Delete, Share and Publish without a reload.

No new React context is introduced. The hook owns the new flag in its existing local `result` state; no host integration knowledge enters `libs/chat-hooks`, which reads only the status of the error the injected client throws.

#### Scenario: Successful load

- **WHEN** `getProject` resolves
- **THEN** `isLoading` becomes `false`, and `project` holds the DTO

#### Scenario: Not found

- **WHEN** `getProject` rejects with `404`
- **THEN** `isNotFound` is `true`, and `hasError` and `isAccessDenied` are `false`

#### Scenario: Access lost

- **WHEN** `getProject` rejects with `403`
- **THEN** `isAccessDenied` is `true`, `hasError` and `isNotFound` are `false`, and `project` is `null`

#### Scenario: Retry after error

- **WHEN** `getProject` rejects with `503` and the user activates Retry
- **THEN** `getProject` is called again

#### Scenario: Silent refresh

- **WHEN** a project is loaded and `refresh()` resolves with new instructions
- **THEN** `isLoading` stays `false` throughout, `project.instructions` is the new value, and the promise resolves `Updated`

#### Scenario: Failed refresh keeps the page

- **WHEN** `refresh()` rejects with `503`
- **THEN** `project` is unchanged, `hasError` stays `false`, and the promise resolves `Failed`

#### Scenario: Refresh after losing access

- **WHEN** a project is loaded and `refresh()` rejects with `403`
- **THEN** `project` is unchanged, `isAccessDenied` stays `false`, and the promise resolves `AccessLost`

### Requirement: ProjectView is a host-agnostic presentational component in libs/projects

`libs/projects` SHALL export:

- `ProjectView`;
- the `ProjectViewProps`, `ProjectViewLabels`, `ProjectViewStyles`, `ProjectViewModel` and `ProjectContextFileItem` types;
- `ProjectConversationList` and its types (see the `project-conversations-ui` capability).

The lib SHALL NOT import `@epam/ai-dial-chat-api-client`, REST paths, feature flags, i18n, the router or app contexts.

Props:

| Prop | Type |
| --- | --- |
| `project` | `ProjectViewModel \| null`, where `ProjectViewModel` is `{ name: string; description: string; instructions: string; contextFiles: ProjectContextFileItem[] }` and `ProjectContextFileItem` is `{ name: string; contentType: string }` |
| `isLoading` | optional `boolean`, default `false` |
| `hasError` | optional `boolean`, default `false` |
| `isNotFound` | optional `boolean`, default `false` |
| `isPinned` | `boolean` |
| `isPinPending` | optional `boolean`, default `false` |
| `contextSearchQuery` | optional `string`, default `''`, for the built-in context cards |
| `onContextSearchQueryChange` | optional `(query: string) => void`, for the built-in context cards |
| `onBack` | `() => void` |
| `onTogglePin` | `() => void` |
| `onPublish` | optional `() => void`; hidden when omitted |
| `onEdit` | optional `() => void`; hidden when omitted |
| `onShare` | optional `() => void`; hidden when omitted |
| `onDelete` | optional `() => void`; hidden when omitted |
| `onDownload` | `() => void` |
| `onContextFileClick` | optional `(id: string) => void`, called with a context file's name when the user activates its card |
| `selectedContextFileId` | optional `string`: the name of the context file whose card renders selected |
| `onContextFileDownload` | optional `(id: string) => void`, called with a context file's name from its card's download button; the cards show no download button when omitted |
| `isDetailsStacked` | optional `boolean`, default `false`: renders the Details panel below the main column at every width, instead of beside it on `desktop` |
| `onRetry` | `() => void` |
| `onBrowseProjects` | `() => void` |
| `mainContent` | optional `ReactNode`: the main column's content |
| `filesContent` | optional `ReactNode`: replaces the default Context section in Details |
| `labels` | `ProjectViewLabels` |
| `styles` | optional `ProjectViewStyles`, applied via `buildCssVars` |

**Main column.** When `mainContent` is supplied, the loaded layout renders it in a `<section>` before the Details `<aside>`:

- it is named by `labels.mainContentLabel`, a new optional label;
- it is `flex-1 min-w-0`, with `24px 32px` padding on `desktop`;
- its content is centered at the design's 748px max width, with `20px` between its blocks;
- while the Details panel sits beside it on `desktop`, the header stays in place and the main column and the panel each scroll on their own (Figma node `23:24330`); wherever the panel stacks, both scroll together below the header.

On `mobile`, and on `desktop` while `isDetailsStacked` is `true`, the section stacks above the Details panel. Without `mainContent`, the layout is unchanged, so the Details panel is pushed to the inline end; a panel stacked by `isDetailsStacked` without `mainContent` stays at the top instead. The lib renders the node as given: the chat input and the Chats list are composed by the host.

Every declared prop SHALL be read. Read-only mode is expressed only by omitting `onEdit`, `onDelete`, `onShare` and `onPublish`. The lib has no `isReadOnly` flag, so a prop cannot contradict the callbacks.

`ProjectViewPage` maps the DTO into `ProjectViewModel` with `mapProjectDetailsToViewModel` (`libs/chat-hooks/src/project/project-mapping.ts`). Each `contentType` comes from `inferMimeTypeFromPath` (`@epam/ai-dial-chat-shared`), falling back to `application/octet-stream`.

#### Scenario: Lib has no host integration knowledge

- **WHEN** `libs/projects/src` is searched for `/api/`, `@epam/ai-dial-chat-api-client`, `useFeatureFlag`, `react-router` and `react-i18next`
- **THEN** none of them occurs

#### Scenario: Omitted callbacks hide actions

- **WHEN** `ProjectView` renders without `onEdit`, `onDelete`, `onShare` and `onPublish`
- **THEN** no Edit, Delete, Share or Publish control is rendered, and Pin and Download are

#### Scenario: Main column renders before the Details panel

- **WHEN** `ProjectView` renders a loaded project with `mainContent={<p>chats</p>}`
- **THEN** a `<section>` named by `labels.mainContentLabel` contains "chats" and precedes the Details `<aside>` in DOM order

#### Scenario: No main column without mainContent

- **WHEN** `ProjectView` renders without `mainContent`
- **THEN** no main-column `<section>` renders

#### Scenario: Details stacked on desktop

- **WHEN** `ProjectView` renders on a `desktop` viewport with `mainContent` and `isDetailsStacked`
- **THEN** the Details `<aside>` is below the main column, full width, with a top border and no inline-start border

#### Scenario: Stacked Details without a main column stays at the top

- **WHEN** `ProjectView` renders on a `desktop` viewport with `isDetailsStacked` and no `mainContent`
- **THEN** the Details `<aside>` is not bottom-aligned

### Requirement: The header shows back, the name, and the project actions

The `ProjectView` header SHALL render, in inline order:

- a back kit `GhostIconButton` named `labels.backLabel`, with `IconArrowNarrowLeft` (`aria-hidden`, `stroke={DIAL_KIT_ICON_STROKE}`, `rtl:scale-x-[-1]`), calling `onBack` (Figma node `1:2756`);
- the name as the page's `<h1>` in `typography.titleClassName` (default `dial-h1-text`, 20/28 semibold), truncated to one line with `EllipsisTooltip`, so the full name is in the tooltip;
- a Pin kit `GhostButton` with an icon and a text label:
  - `IconPin` and `labels.pinLabel` when unpinned, `IconPinOff` (a crossed-out `IconPin` drawn in `libs/projects/src/components/IconPinOff/IconPinOff.ts`, since Tabler has none) and `labels.unpinLabel` when pinned, so the label names the action and shows the state; it has no `aria-pressed`, because a pressed state would contradict a label that already changes;
  - while `isPinPending` it is `aria-disabled` and ignores activation but stays focusable, so keyboard focus is not dropped to `<body>`;
  - it calls `onTogglePin`;
- a Share `GhostButton` (`IconShare`, `labels.shareLabel`), styled like Pin, and an Edit `NeutralButton` (`IconPencilMinus`, `labels.editLabel`), when their callbacks are supplied;
- a ⋮ `ActionMenu` (`@epam/ai-dial-chat-shared`) triggered by a `GhostIconButton` named `labels.moreActionsLabel`: the kit `Dropdown` on tablet and desktop, and on a phone (`useIsPhone`, below 768px) a bottom sheet titled `labels.moreActionsLabel` and closed by `labels.closeLabel` (default `'Close'`), with items Publish (when `onPublish`, `IconWorldShare`) or Unpublish (when `onUnpublish`, `IconWorldOff`), Download (`IconDownload`) and Delete (when `onDelete`, `IconTrashX`, danger). Publish and Unpublish are mutually exclusive, with Unpublish taking precedence. Every item carries its icon. Share and Edit remain desktop header buttons. The dropdown is keyboard-operable: Enter, Space and the arrow keys come from the kit.

The header has a bottom border (`--pv-border`) on `desktop` only; on `mobile` it has none, and the stacked Details panel's top border is the divider below the main column.

On `mobile`, Pin, Edit and Share move into the ⋮ menu. Publish or Unpublish remains in the menu at every width, after Pin on mobile and before Edit and Share. The lib renders both placements and hides one through the `mobile:` / `desktop:` variants; only the ⋮ menu's presentation (dropdown or sheet) reads `useIsPhone`.

`ProjectViewPage` wires the callbacks:

- `onBack` and `onBrowseProjects` navigate to `ROUTES.Projects`;
- `onEdit` navigates to `getProjectEditRoute(id)`;
- `onTogglePin` calls `setPinnedProject(id, !isPinned)` from `useUserConfig()` and, once it succeeds, raises the project pin success notification of `entity-operation-notifications` ("Pinned to chat panel" / "Unpinned from chat panel" naming the project);
- `onDownload` downloads the archive (see the actions requirement);
- `onShare` opens `ProjectShareOverlay`, which portals to the body and makes the rest of the page `inert` while it is open;
- DIAL Chat omits `onPublish` until project publishing is supported, in both the page and pinned sidebar menu. The page SHALL keep no unreachable publish-panel import, state, callbacks or chat-count bookkeeping. Other hosts may still supply the reusable `ProjectView.onPublish` callback;
- `onDelete` opens the delete confirmation.

Every handler is memoised with `useCallback`.

#### Scenario: Pin toggles and announces state

- **WHEN** the user activates Pin on an unpinned project
- **THEN** `setPinnedProject` is called with `true`, and the button is then labelled "Unpin"

#### Scenario: Long name is truncated with a tooltip

- **WHEN** the name is longer than the header width
- **THEN** it is shown on one line with an ellipsis, and its full text is available in the tooltip

#### Scenario: Mobile collapses secondary actions

- **WHEN** the viewport is in the `mobile` range
- **THEN** Pin, Share and Edit are not in the header row and are offered in the ⋮ menu; reusable Publish or Unpublish stays in that menu at every width

#### Scenario: Desktop promotes Share and keeps publication in the menu

- **WHEN** a host supplies Share, Publish and Edit callbacks on desktop
- **THEN** Share uses the Pin-style header button, Edit remains beside it, and Publish is only a menu item

### Requirement: The Details panel shows description, instructions and context

`ProjectView` SHALL render the Details panel as an `<aside>` named by its visible `<h2>` `labels.detailsLabel`:

- **Placement:** a column on the inline end side on `desktop`, running the height of the page below the header, and stacked below the header on `mobile`. While `isDetailsStacked` is `true` it is stacked below the main column on `desktop` too, so a host that shows a canvas beside the page keeps the panel and its context cards reachable.
- **Frame:** no card. The panel has the page background and only a border on its inline-start side on `desktop` (`border-inline-start`, so it flips in RTL), and a top border on `mobile`, where it is stacked, and wherever `isDetailsStacked` stacks it.
- **Size and type (design):** 488px wide on `desktop` (full width when stacked), `24px 32px` padding, `20px` between sections. The heading is `dial-body-semi-text` (16/24 semibold, `--text-primary`); the Description, Instructions and Context labels are `dial-tiny-text` (12/16, `--text-secondary`) with `4px` to their content; the description and the rendered instructions are `dial-small-text` (14/20, `--text-primary`); the Context section uses `8px` gaps and the file list `8px` top padding. The search is the kit `Search` at its standard 40px height.
- **Description:** a section headed `labels.descriptionLabel`, rendering the text in a `<p>` with preserved line breaks. Omitted when the description is empty.
- **Instructions:** a section headed `labels.instructionsLabel`, rendering `MarkdownRenderer` from `@epam/ai-dial-chat-shared`, read-only, as the catalog About tab does (`libs/catalog/src/components/Details/TabsContent/About.tsx`). Every markdown heading takes `typography.instructionsHeadingClassName` (default `dial-small-semi-text`), so a `#` line never outsizes the project title. Omitted when empty.
- **Context:** a section headed `labels.contextLabel`, containing:
  - a kit `Search` inside `<div role="search">`, named `labels.contextSearchAriaLabel`, with `labels.clearSearchLabel` on its clear action, bound to `contextSearchQuery`;
  - a `<ul>` of `AttachmentCard`s from `@epam/ai-dial-attachment-input`, one per file whose name contains the trimmed query, case-insensitively. Each shows the type icon and extension, and its name goes through `Highlight` with `query={trimmedQuery}` and `maxLines={1}`, so the full name is in a tooltip. Activating a card calls `onContextFileClick(name)`, and its accessible name is `labels.openFileLabel(name)`. The card whose name equals `selectedContextFileId` renders selected (`isSelected`).
  - an empty state: `labels.emptyContextLabel` when the project has no context files, and `labels.noContextMatchesLabel` when a query matches none.
- **Live region:** a `role="status"` `aria-live="polite"` region announces `labels.contextResultCountLabel(count)` while the trimmed query is non-empty.

The Context cards and their live region are the library fallback. DIAL Chat's
`ProjectViewPage` supplies `ProjectFilesSection` through `filesContent`. The
section SHALL render a searchable project tree with Context and Outputs folders.
An output's artifact-relative path determines its ancestor folders and identity.
Search filters file names, expands matching ancestors, highlights the matched
text, and announces the result count. Search and folder expansion survive live
refreshes of the same project and reset when a different project opens.

The tree SHALL use the page's existing attachment preview and download callbacks
for both file kinds. The tree highlights the active preview independently of
identically named files in other folders. The Outputs branch shows the tree's
loading placeholder while artifacts are loading and shows an error with Retry
if the listing fails. The Context branch remains usable throughout.
Activating the tree's Retry SHALL move focus to the persistent Project files
heading while the request is pending. When the request settles, success keeps
focus there and failure returns it to the tree's Retry button.
If the user moves focus away from the heading while waiting, the result SHALL
leave the user's new focus target unchanged.

#### Scenario: Empty description and instructions are omitted

- **WHEN** a project has `description: ''`, `instructions: ''` and two context files
- **THEN** no Description or Instructions heading renders, and the Context section does

#### Scenario: Instructions render as markdown

- **WHEN** `instructions` is `"## Steps\n- one"`
- **THEN** the panel contains an `<h2>` "Steps" styled `dial-small-semi-text` and a list item "one", and nothing is editable

#### Scenario: The default context search filters and highlights

- **WHEN** the files are `tickets.csv`, `survey.xlsx` and `ticket-archive.pdf`, and the user types `ticket`
- **THEN** only `tickets.csv` and `ticket-archive.pdf` render, each with `ticket` highlighted, and the status region announces two results

#### Scenario: Project file search includes chat outputs

- **WHEN** a project with a context file `tickets.csv` and output `analysis/tickets.xlsx` is searched for `tickets`
- **THEN** both matching files render under their respective folders with the query highlighted
- **AND** opening the output row previews `analysis/tickets.xlsx`

#### Scenario: No capacity meter on the view page

- **WHEN** a project with context files is shown
- **THEN** no `role="meter"` element renders: how much capacity a project uses is not shown on the view page (user decision), and the capacity limit is still enforced when files are added on the edit page

#### Scenario: Clicking a file downloads it

- **WHEN** the user activates the `tickets.csv` card
- **THEN** `onContextFileClick('tickets.csv')` is called, and the lib itself downloads nothing: the title keeps its former wording because archive requires every scenario of a modified requirement to survive, and the page now opens a preview instead of a download (see "A context card no longer downloads")

#### Scenario: Selected file card

- **WHEN** `ProjectView` renders with `selectedContextFileId="tickets.csv"`
- **THEN** the `tickets.csv` card renders selected, and the other cards do not

### Requirement: The view page has explicit loading, error, not-found and loaded states

`ProjectView` SHALL accept an optional `isAccessDenied` prop (`boolean`, default `false`) beside `hasError` and `isNotFound`, and SHALL render exactly one state:

| State | When | Renders |
| --- | --- | --- |
| Loading | `isLoading` | a kit `Spinner`, and no header actions |
| Access denied | `isAccessDenied` | a `<p>` with `labels.accessDeniedLabel` in the primary text colour, a second `<p>` with `labels.accessDeniedDescription` in the secondary text colour, and a `GhostButton` (`labels.browseProjectsLabel`) calling `onBrowseProjects`. It has no Retry. |
| Error | `hasError` | a `<p>` with `labels.errorLabel` in the primary text colour and a Retry `GhostButton` (`labels.retryLabel`) calling `onRetry` |
| Not found | `isNotFound` | a `<p>` with `labels.notFoundLabel` in the primary text colour and a `GhostButton` (`labels.browseProjectsLabel`) calling `onBrowseProjects` |
| Loaded | otherwise, with `project != null` | the header and the Details panel |

States are checked in the table's order, so `isAccessDenied` wins over `hasError` if a host sets both.

`ProjectViewLabels` SHALL gain two optional strings, with English defaults inside the lib:

- `accessDeniedLabel`, default `'You no longer have access to this project'`;
- `accessDeniedDescription`, default `'The owner may have stopped sharing it or deleted it.'`.

**Accessibility.** The always-mounted visually hidden `LiveRegion` SHALL carry `labels.accessDeniedLabel` when the access-denied state replaces the spinner, as it carries `labels.errorLabel` for the error state. The visible title is then `aria-hidden`, so the message is read once. The description stays readable in the page content. The button is a native kit button, reachable with Tab and activated with Enter or Space.

**Theming and RTL.** The description uses `typography.helperClassName` (default `'dial-tiny-text'`) and the existing `--pv-secondary-text` variable. The state is a centred column with no directional icon or physical spacing, so it has no RTL-specific styling.

#### Scenario: Error and retry

- **WHEN** `hasError` is `true`
- **THEN** the error message and a Retry button render, and activating Retry calls `onRetry`

#### Scenario: Unknown project

- **WHEN** `isNotFound` is `true`
- **THEN** the not-found message renders with a button that calls `onBrowseProjects`

#### Scenario: Access denied offers only the way back

- **WHEN** `isAccessDenied` is `true`
- **THEN** "You no longer have access to this project" and "The owner may have stopped sharing it or deleted it." render, the "Back to projects" button calls `onBrowseProjects`, and no Retry button renders

#### Scenario: Access denied is announced

- **WHEN** `ProjectView` first renders with `isLoading` and then with `isAccessDenied`
- **THEN** the live region that was mounted while loading contains `labels.accessDeniedLabel`

#### Scenario: Default labels

- **WHEN** `ProjectView` renders `isAccessDenied` with labels that omit `accessDeniedLabel` and `accessDeniedDescription`
- **THEN** the English defaults render

### Requirement: Project actions run through app-owned adapters

`useProjectActions` (`apps/chat/src/hooks/projects/useProjectActions.ts`) SHALL own the side effects for one loaded project.

**Download.** `downloadProjectArchive(id)` calls `projectsApi.downloadProjectRaw` and passes the raw `Response` to `triggerBrowserDownload` (`libs/chat-hooks/src/files/browser-download.ts`) with the fallback name `{name}.zip`.

- Success calls `notifyOperationSuccess(NotifiableEntity.Project, EntityOperation.Downloaded, { name })`.
- Failure calls `showErrorNotification` with `projects.actions.downloadError`.

**Open file.** The hook no longer downloads a single context file. Activating a context card opens the file in the attachment canvas (see the `project-context-file-preview` capability), and downloading that one file is the canvas header's Download action.

**Delete.**

- The page opens `ProjectDeleteConfirmation` (`apps/chat/src/components/ProjectDeleteConfirmation/ProjectDeleteConfirmation.tsx`), the app's one project delete confirmation, which renders `DeleteConfirmationDrawer` (`@epam/ai-dial-chat-shared`) — the side panel the catalog shows for an item — with a danger identity card (`identityVariant={ConfirmationPopupVariant.Danger}`) holding the project name. Its title is `buttons.delete`, and its labels are the shared confirm, cancel and close labels. Its body is the `catalog.details.delete.confirmMessage` message ("Are you sure you want to delete **name**? This action is permanent and cannot be undone.") and these consequences, in order:
  - when the project has chats (`conversationCount > 0`), the `projects.actions.deleteChatsConsequence` message, pluralized by `count`, because the chats are files in the project's `conversations/` folder and the delete removes them with it. A project without chats shows no chats bullet;
  - `catalog.details.delete.consequenceSharedConfigurations` and `catalog.details.delete.consequenceUsersLoseAccess`;
  - the final "Cannot be undone" bullet.
- `ProjectDeleteConfirmation` takes a required `conversationCount: number`. Both callers pass the loaded `ProjectDetailsDto.conversationCount`: the view page, and `PinnedProjectActionOverlays` (`apps/chat/src/components/PinnedProjectActionOverlays/PinnedProjectActionOverlays.tsx`) for the sidebar's Delete.
- The count changes only on load or a watch event, the watch may be unavailable, and `contentVersion` excludes conversations, so a `409` cannot catch a stale count. Opening Delete therefore re-reads the project silently, without the loading state: the view page calls `useProject().refresh()` and leaves the page when it answers not found or access lost, as a watch event does; the sidebar calls `usePinnedProjectChats().refresh(projectId)` from `apps/chat/src/hooks/projects/usePinnedProjectsPanel.ts`. The drawer opens at once and updates its chats bullet when the re-read answers.
- Confirming calls `deleteProject(id, contentVersion)`, and the drawer shows `isLoading` while the request runs.
- **Success:** `notifyOperationSuccess(NotifiableEntity.Project, EntityOperation.Deleted, { name })`, then `replacePinnedProjectId(id, null)` (the BFF already removed the pin), then `navigate(ROUTES.Projects, { replace: true })`, so Back does not reopen the deleted project.
- **`409 project-changed`:** close the drawer, show `showErrorNotification` with `projects.errors.changedElsewhere`, and call `retry()`.
- **Other failures:** `showErrorNotification` with `projects.actions.deleteError`. The drawer stays open.

**Share.** `ProjectShareOverlay` (`apps/chat/src/components/ProjectShareOverlay/ProjectShareOverlay.tsx`) renders `SharePopoverContainer` with:

- `itemId={id}`;
- `canEditAccess` set, so the popover offers the View / Edit access dropdown. Edit creates a link with `ShareLinkAccess.View` and `ShareLinkAccess.Edit`, which the BFF turns into `READ` + `WRITE`;
- `visibilityNote={t(ShareI18nKeys.VisibilityNoteProject)}` and `visibilityNoteEdit={t(ShareI18nKeys.VisibilityNoteEditProject)}`, so the notes name a project and its chats, not a deployment.

`SharePopoverContainer` (`apps/chat/src/components/SharePopoverContainer/SharePopoverContainer.tsx`) gains optional `visibilityNote?: string` and `visibilityNoteEdit?: string` props. Each one, when set, replaces its default (`ShareI18nKeys.VisibilityNote`, `ShareI18nKeys.VisibilityNoteEdit`). The catalog passes neither, so its popover is unchanged.

Changing the access in the popover requests a new link, as for catalog entities (`useShareLink`). A link already handed out keeps the permissions it was created with, and the existing revoke flow removes every recipient's access.

**Where Share opens.** The owner reaches the popover from two places, both gated on `canManage`: Share in the view page's desktop header (its ⋮ menu on mobile), and Share in the ⋮ menu of the project's row in the sidebar's Pinned section (`sidebar-pinned-project-chats`), which lists pinned projects only. The Projects page card offers no Share (see `projects-page-ui`).

**Access only grows through links.** Accepting a link adds its permissions to the ones the recipient already holds: DIAL Core stores the union, so an editor who accepts a Can view link stays an editor. DIAL Core's revoke cannot target one recipient. To take edit access away, the owner chooses Revoke access (see `project-remove-from-list`), which removes every recipient's access, and then shares a new Can view link with the people who should keep reading the project.

**Publish.** DIAL Chat SHALL offer no Publish action on the project page or pinned-project sidebar until supported. The standalone panel and reusable callback remain available for other integrations; the page SHALL NOT retain unreachable publish wiring.

**Gating.** The page reads two flags from the loaded `ProjectDetailsDto`:

| Callback passed to `ProjectView` | Passed when |
| --- | --- |
| `onEdit` | `project.canEdit` |
| `onShare`, `onDelete` | `project.canManage` |
| `onPublish` | omitted while project publishing is unsupported |
| `onTogglePin`, `onDownload`, `onContextFileClick`, `onContextFileDownload` | always |

`ProjectShareOverlay` and `ProjectDeleteConfirmation` open only through the gated `onShare` and `onDelete` callbacks. No publish panel is mounted from either DIAL entry point. So a recipient with edit access (`canEdit: true`, `canManage: false`) sees Edit, and neither Publish, Share nor Delete.

New `en.json` keys, with matching `ShareI18nKeys` members:

| Key | `ShareI18nKeys` member | English |
| --- | --- | --- |
| `share.visibilityNoteProject` | `VisibilityNoteProject` | This project, its chats and its updates will be visible to users with the link. |
| `share.visibilityNoteEditProject` | `VisibilityNoteEditProject` | Anyone with the link will be able to view and edit this project and chat in it. |

New `en.json` keys, with a matching `ProjectsI18nKeys` member:

| Key | `ProjectsI18nKeys` member | English |
| --- | --- | --- |
| `projects.actions.deleteChatsConsequence_one` | `ActionsDeleteChatsConsequence` | The {{count}} chat in this project will be deleted |
| `projects.actions.deleteChatsConsequence_other` | `ActionsDeleteChatsConsequence` | All {{count}} chats in this project will be deleted |

Every key SHALL exist in every locale file.

`NotifiableEntity` (`apps/chat/src/types/entity-notification.ts`) gains `Project`, with its entries in `apps/chat/src/utils/entity-notification.ts`.

#### Scenario: Delete confirms, deletes and navigates

- **WHEN** the user chooses Delete, then confirms
- **THEN** `deleteProject` is called with the loaded `contentVersion`, a success toast is shown, and the router is at `/projects`

#### Scenario: Delete confirmation is a side panel

- **WHEN** the user chooses Delete on a project with `conversationCount: 0`
- **THEN** a side panel named `buttons.delete` opens with the catalog delete message and the bullets `catalog.details.delete.consequenceSharedConfigurations`, `catalog.details.delete.consequenceUsersLoseAccess` and the final "Cannot be undone"

#### Scenario: Delete confirmation names the chats deleted with the project

- **WHEN** the user chooses Delete on a project with `conversationCount: 2`, from the view page or from the project's ⋮ menu in the sidebar
- **THEN** the first bullet is `projects.actions.deleteChatsConsequence` with `count: 2` ("All 2 chats in this project will be deleted"), followed by the bullets of a project without chats

#### Scenario: Delete confirmation counts the chats changed since load

- **WHEN** the project watch is unavailable, and a chat was created in a project loaded with `conversationCount: 0`, or the only chat of a project loaded with `conversationCount: 1` was deleted
- **AND** the user chooses Delete, from the view page or from the project's ⋮ menu in the sidebar
- **THEN** the project is re-read, and the drawer shows the chats bullet with `count: 1` in the first case and no chats bullet in the second

#### Scenario: Delete on a changed project

- **WHEN** `deleteProject` rejects with `409` and `code: 'project-changed'`
- **THEN** the "changed by someone else" toast is shown, and the project is reloaded

#### Scenario: View-only project is read-only

- **WHEN** the loaded project has `canEdit: false` and `canManage: false`
- **THEN** Edit, Delete, Share and Publish are absent, and Pin and Download work

#### Scenario: A shared editor edits but does not manage

- **WHEN** the loaded project has `source: 'shared'`, `canEdit: true` and `canManage: false`
- **THEN** Edit is offered, Publish, Share and Delete are absent, and Pin and Download work

#### Scenario: The owner shares with edit access

- **WHEN** the owner chooses Share on their project
- **THEN** the popover shows the access dropdown and the note `share.visibilityNoteProject`
- **AND** choosing Can edit requests a link with access `['view', 'edit']` and shows `share.visibilityNoteEditProject`

#### Scenario: A view link does not downgrade an editor

- **WHEN** a recipient who accepted a Can edit link accepts a Can view link to the same project
- **THEN** the project still answers `canEdit: true` for them
- **AND** only Revoke access, followed by a new Can view link, leaves them with read access only

#### Scenario: Download the archive

- **WHEN** the user chooses Download
- **THEN** `downloadProjectRaw` is called, and the browser receives `{name}.zip`

#### Scenario: A context card no longer downloads

- **WHEN** the user activates a context card on the view page
- **THEN** no browser download starts, and the file opens in the canvas

#### Scenario: Unsupported Publish is absent from both owner menus

- **WHEN** an owner opens their project page or pinned-project sidebar menu
- **THEN** neither offers Publish, while Share, Edit, Delete and eligible Unpublish retain their existing eligibility

### Requirement: Projects can be published through the standalone publish panel

`PublishProjectPanelContainer` (`apps/chat/src/components/PublishProjectPanelContainer/PublishProjectPanelContainer.tsx`) SHALL follow the structure of `PublishConversationPanelContainer`:

- `StandalonePublishPanel` from `@epam/ai-dial-publish-panel`;
- `usePublishFolders` and `usePublishErrorNotification`.

It submits through `publishCatalogEntity({ entityType: CatalogPublishEntityType.Project, entityId: projectId, publishCatalogEntityDto })` from `apps/chat/src/server-api/publish.api.ts`. On success it calls `notifyOperationSuccess(NotifiableEntity.Project, EntityOperation.PublishRequested, { name })`, then the optional `onPublished?: () => void` prop, which an integration may use to refresh its publish state. DIAL Chat currently exposes no entry point to this panel. Its strings come from `projects.publish.*` keys, plus the shared publish keys where they exist.

`CatalogPublishEntityType` in `libs/chat-hooks/src/catalog/publish.ts` SHALL gain `'project'`. `CatalogEntityType` in `libs/chat-shared` is not changed.

The reusable standalone panel SHALL retain its contract, but DIAL Chat's project page and pinned-project sidebar SHALL NOT offer Publish until supported. Eligible existing public copies continue to offer Unpublish through the project page's menu (see `project-unpublish-flow`).

**Chats warning.** DIAL Core publishes a project as a whole, `.conversations/` included. When `conversationCount > 0`, the container renders a kit `Notification` with the warning variant through `StandalonePublishPanel`'s `renderSummary`, after the resource title, so `libs/publish-panel` is not changed.

- Its text is `projects.publish.chatsWarning`, pluralised by `count`: "The {{count}} chats in this project are published with it."
- The warning does not block submission: publishing stays the user's choice.
- It sits inside the panel's labelled region, so screen readers read it with the summary.

#### Scenario: Publish request

- **GIVEN** an integration renders the standalone panel
- **WHEN** the user selects a folder and submits
- **THEN** `POST /api/v1/catalog/project/{encoded id}/publish` is sent, and a "publish requested" toast is shown

#### Scenario: Publish success notifies the page

- **WHEN** the publish request succeeds
- **THEN** `onPublished` is called once, after the success notification

#### Scenario: Chats warning on a project with chats

- **WHEN** the panel opens for a project with `conversationCount: 2`
- **THEN** a warning `Notification` with `projects.publish.chatsWarning_other` (`count: 2`) renders, and Submit stays enabled

#### Scenario: No warning without chats

- **WHEN** the panel opens for a project with `conversationCount: 0`
- **THEN** no chats warning renders

### Requirement: Project view strings flow through react-i18next

`ProjectViewPage` SHALL resolve every `ProjectViewLabels` value with `useTranslation().t()`, through `ProjectsI18nKeys` / `ButtonsI18nKeys` members in `apps/chat/src/constants/translation-keys.ts`. The labels object is memoised with `useMemo` on `t`.

**Reused keys:**

- `buttons.back` (back);
- `buttons.publish`, `buttons.edit`, `buttons.download`, `buttons.delete`, `buttons.retry`, `buttons.cancel`, `buttons.close`;
- `basic.clearSearch`.

**New generic keys** in `en.json`, with matching `ButtonsI18nKeys` members:

- `buttons.share` ("Share");
- `buttons.pin` ("Pin");
- `buttons.unpin` ("Unpin");
- `buttons.moreActions` ("More actions").

**New `projects.view.*` keys:**

| Key | English |
| --- | --- |
| `projects.view.details` | Details |
| `projects.view.description` | Description |
| `projects.view.instructions` | Instructions |
| `projects.view.context` | Context |
| `projects.view.contextSearchPlaceholder` | Search files |
| `projects.view.contextSearchAriaLabel` | Search context files |
| `projects.view.contextResultCount_one` / `_other` | `{{count}} file found` / `{{count}} files found` |
| `projects.view.emptyContext` | No context files |
| `projects.view.noContextMatches` | No files match your search |
| `projects.view.openFile` | `Preview {{name}}` |
| `projects.view.error` | Could not load the project |
| `projects.view.notFound` | Project not found |
| `projects.view.browseProjects` | Back to projects |

**New `projects.actions.*` keys:**

| Key | English |
| --- | --- |
| `projects.actions.deleteError` | Could not delete the project |
| `projects.actions.downloadError` | Could not download |

**Error keys:** `projects.errors.changedElsewhere` ("This project was changed by someone else. Reload to see the latest version.").

**Publish keys:** `projects.publish.panelAriaLabel` and the folder-validation keys mirrored from `conversationPublish.*`.

Every key exists in every locale file, with English placeholders where no translation exists yet.

#### Scenario: No raw literals in the page

- **WHEN** `ProjectViewPage.tsx` is inspected
- **THEN** every `t()` argument is an enum member from `translation-keys.ts`

#### Scenario: The card name says preview

- **WHEN** the view page renders the `tickets.csv` card
- **THEN** its accessible name is "Preview tickets.csv"

### Requirement: The access-denied state strings flow through react-i18next

`useProjectViewLabels` (`apps/chat/src/hooks/projects/useProjectViewLabels.ts`) SHALL fill `accessDeniedLabel` and `accessDeniedDescription` with `t()` and new `ProjectsI18nKeys` members in `apps/chat/src/constants/i18n-keys/projects.ts`. The labels object stays memoised on `t`.

New keys in `apps/chat/src/i18n/locales/en.json`:

| Key | `ProjectsI18nKeys` member | English |
| --- | --- | --- |
| `projects.view.accessDenied` | `ViewAccessDenied` | You no longer have access to this project |
| `projects.view.accessDeniedDescription` | `ViewAccessDeniedDescription` | The owner may have stopped sharing it or deleted it. |

`projects.view.accessDenied` is also the toast text when a live refresh finds the access lost (see the `project-view-live-updates` capability). `buttons.retry` is no longer shown for this case, and `projects.view.browseProjects` ("Back to projects") is reused for the way back.

**Feature flag:** `projectsEnabled` (unchanged; no new flag or role).

#### Scenario: Keys resolve through the enum

- **WHEN** `useProjectViewLabels.ts` is inspected
- **THEN** `accessDeniedLabel` is `t(ProjectsI18nKeys.ViewAccessDenied)` and `accessDeniedDescription` is `t(ProjectsI18nKeys.ViewAccessDeniedDescription)`

#### Scenario: The view page renders the access-denied state

- **WHEN** `ProjectViewPage` opens a project whose `getProject` rejects with `403`
- **THEN** "You no longer have access to this project" renders with a "Back to projects" button that navigates to `/projects`, and no Retry button renders

### Requirement: The project view page is mobile-first, RTL-safe and meets WCAG 2.1 AAA

The project view page and `ProjectView` SHALL meet the following contract.

**Layout:**

- Mobile-first, with only the `mobile` / `desktop` variants.
- The page never scrolls horizontally at 320 px. The header title truncates before its buttons are pushed out.
- The Details panel stacks under the header on `mobile`.

**RTL:**

- Logical properties only (`ms-*`, `pe-*`, `start-*`, `border-s-*`, `text-start`).
- The back arrow is mirrored with `rtl:scale-x-[-1]`.
- The pin, publish, edit, ⋮, share, download and delete icons are not mirrored.

**Accessibility:**

- Every icon-only button has an accessible name.
- Pin names its action ("Pin" / "Unpin") instead of using `aria-pressed`.
- The ⋮ menu is keyboard-operable.
- The delete confirmation is a labeled dialog (`DeleteConfirmationDrawer`, whose title names it); its close control, Cancel, Escape and a backdrop press are blocked while the delete is in flight.
- Context search results are announced through the `aria-live` status.
- Every Tabler icon uses `stroke={DIAL_KIT_ICON_STROKE}` and `aria-hidden`.
- Focus returns to the Share button or mobile ⋮ trigger when the share popover closes. Publication actions, if supplied by another host, are reached through the menu rather than a standalone header button.
- Text colours in the lib's `var(--token, #hex)` fallbacks reach 7:1.

**Memoisation:**

- `ProjectViewPage` and `ProjectView` are wrapped in `memo`.
- The labels, the view model and the filtered file list are `useMemo`.
- Every callback passed to the lib is `useCallback`.

#### Scenario: Narrow viewport

- **WHEN** the page renders at 320 px wide with a 200-character name
- **THEN** `document.documentElement.scrollWidth` does not exceed the viewport width

#### Scenario: RTL back arrow

- **WHEN** `dir="rtl"` is set on `<html>`
- **THEN** the back icon carries `rtl:scale-x-[-1]`, and the Details panel sits on the inline end (left)

#### Scenario: Keyboard reaches every action

- **WHEN** a keyboard user tabs through the header
- **THEN** Back, Pin, Share, Edit and the ⋮ menu receive focus in order on desktop, when their callbacks are supplied, and the menu items are reachable with the arrow keys

### Requirement: Observability of project view actions

No new analytics event or metric SHALL be introduced. The BFF routes are covered by `MetricsInterceptor`. Failures surface to the user as toasts carrying `requestId` from `getApiErrorDetails` (`libs/chat-hooks/src/api-error/api-error.ts`), as other pages do.

#### Scenario: Failure carries the trace id

- **WHEN** `deleteProject` fails with a response that carries a trace id
- **THEN** the error toast is shown with that `requestId`

### Requirement: ProjectViewPage owns the project's outputs through useProjectArtifacts

`ProjectViewPage` (`apps/chat/src/pages/ProjectViewPage/ProjectViewPage.tsx`) SHALL own the outputs state through `useProjectArtifacts(projectId)`. The page calls the shared hook `useProjectArtifacts(client, projectId)` in `libs/chat-hooks/src/project/use-project-artifacts.ts` with `projectsClient`. The page owns the state, not the section, so that the project watch can refresh it (see the `project-view-live-updates` capability). No new React context is added: the page is the only consumer.

The shared hook SHALL:

- take `client: Pick<ProjectsApiClient, 'listProjectArtifacts'>`, which must be referentially stable, and `projectId: string | null`;
- return `{ items, isLoading, hasError, retry, refresh }`, where `items` are `ProjectArtifactItemDto[]` in the BFF's newest-first order;
- read once per project id and on `retry`, starting with `isLoading: true`;
  - a `null` id is `{ items: [], isLoading: false, hasError: false }` with no request;
  - a failed read is `hasError: true` with no items;
  - a `retry` keeps `hasError` until its read settles, while a project change resets the state;
- treat `refresh()` as a silent re-read:
  - it never sets `isLoading` or `hasError`;
  - it replaces `items` on success and keeps them on failure;
  - while a read is in flight it marks that read pending, and the read lists once more before it settles, so a write during the first read is not lost;
  - it is a no-op in the error state;
- abort a request in flight on a newer `refresh`, a `retry`, a project change or unmount. It follows the `useFavicon` pattern: async/await, and an `AbortController` per request.

`ProjectsApiClient` (`libs/chat-hooks/src/project/projects-api-client.ts`) SHALL gain `listProjectArtifacts(projectId, signal?)`, which forwards to the generated `listProjectArtifacts({ id: projectId })`. `ProjectsConfiguredClient` gains the generated method's signature. The hook never constructs or configures a client.

`mapProjectArtifactsToOutputs(items)` in `libs/chat-hooks/src/project/project-mapping.ts` SHALL map each item to `ProjectOutputItem { id, name, contentType }`: `id` is `path ?? name`, and display `name` is the final segment of the API's `name`, supporting legacy full-path names. The `contentType` is `inferMimeTypeFromPath(path ?? name)`, or `''` when that returns nothing. The page memoises the mapped items with `useMemo`. Output callbacks and selection use identity, not the display basename.

The page mounts `ProjectOutputs` once the project is loaded and passes it to `ProjectConversationsSection` as `outputs` (see the `project-conversations-ui` capability). It passes the artifact loading flag and enables `isEmptyStateShown` so Outputs and Chats each have their own heading and empty state.

**Feature flag:** none beyond the page's own `features.projectsEnabled` (`PROJECTS_ENABLED` / `PROJECTS_ENABLED_ROLES`). **Observability:** no new metric or analytics event; the BFF route is covered by `MetricsInterceptor`.

#### Scenario: A project with outputs

- **WHEN** the view page loads a project whose `listProjectArtifacts` answers `summary.md` and `report.pdf`
- **THEN** `ProjectOutputs` renders between the chat input and the Chats list with the cards `summary.md` and `report.pdf`, in that order

#### Scenario: A project without outputs

- **WHEN** `listProjectArtifacts` answers `{ items: [] }`
- **THEN** Outputs shows its heading and "No outputs yet", and the Chats section follows it

#### Scenario: An empty project shows both sections

- **WHEN** the outputs and chats requests both settle with no items
- **THEN** the Outputs and Chats headings each precede their own illustrated empty state

#### Scenario: Outputs fail to load

- **WHEN** `listProjectArtifacts` rejects on the first read
- **THEN** the Outputs heading renders with `projects.outputs.error` and a Retry button, and activating Retry reads again

#### Scenario: A failed silent refresh keeps the cards

- **WHEN** two outputs are shown and a `refresh()` rejects
- **THEN** both cards stay, and no error renders

#### Scenario: Read-only project shows outputs

- **WHEN** a shared project (`canEdit: false`) with one output is opened
- **THEN** the Outputs section renders its card, with no chat input above it

### Requirement: ProjectOutputs is a host-agnostic presentational component in libs/projects

`libs/projects` SHALL export `ProjectOutputs` (`libs/projects/src/components/ProjectOutputs/ProjectOutputs.tsx`) and its types from `libs/projects/src/models/project-outputs-props.ts`: `ProjectOutputsProps`, `ProjectOutputItem`, `ProjectOutputsLabels`, `ProjectOutputsColors`, `ProjectOutputsTypography` and `ProjectOutputsStyles`.

| Prop | Contract |
| --- | --- |
| `items` | `ProjectOutputItem[]` (`{ id?: string; name: string; contentType: string }`; `id` is opaque identity, falling back to `name`), in display order. The lib does not sort. |
| `onOpenOutput` | `(id: string) => void`, called with `item.id ?? item.name` when a card is activated. The host decides what opens. |
| `onDownloadOutput` | optional `(id: string) => void`, called with `item.id ?? item.name` from a card's download button. The cards show no download button when omitted. The host decides how the file downloads. |
| `selectedOutputName` | optional `string`: the card identity (`item.id ?? item.name`) that renders selected, retained under the existing prop name. |
| `isLoading` | optional `boolean`, default `false`: shows the timed loading skeleton. |
| `isEmptyStateShown` | optional `boolean`, default `false`: shows the heading and empty state after an empty read. |
| `hasError` | optional `boolean`, default `false`: renders the error text and the retry action instead of cards. |
| `onRetry` | optional `() => void`: the retry action, hidden when omitted. |
| `previewLimit` | optional `number`, default `6`: the cards shown before "See all". |
| `labels` | optional `ProjectOutputsLabels`: `title`, `seeAllLabel(count)`, `showLessLabel`, `openOutputLabel(name, id?)`, `downloadOutputLabel(name, id?)` (default `Download {name}`), `errorLabel`, `retryLabel`, `loadingLabel`, `emptyTitle`, and `emptyDescription`, each optional with an English default. |
| `styles` | optional `ProjectOutputsStyles` (`colors`, `typography`). |

Rendering:

- **Empty.** When the list settles with no items, `isEmptyStateShown` renders the Outputs heading and an illustrated `PanelEmptyState`. The always-mounted `LiveRegion` announces its title and description. With the default `isEmptyStateShown={false}`, an empty result has only the live region.
- **Loading.** The heading and a kit `SkeletonShimmer` with card placeholders occupy the Outputs section while the first read is pending. `useSkeletonTiming` controls the show delay, minimum display time and crossfade. Resolved cards, empty states and errors render only on `showContent`.
- **Section.** Otherwise it renders a `<section aria-labelledby>` whose `<h2>` is `labels.title`, styled with `typography.titleClassName`, default `'dial-body-semi-text'`. This is the same level as the Chats heading.
- **Cards.** The first `previewLimit` items render as a `<ul>` of `AttachmentCard`s from `@epam/ai-dial-attachment-input`, the same 100×100 cards as the Details panel's context files, with 8 px gaps (`gap-2`).
  - Each card is a `DisplayAttachment` with `id: item.id ?? item.name`, `status: RequestStatus.Idle` and `type: getAttachmentTypeFromMime(contentType)`.
  - It takes `onClick` → `onOpenOutput`, `onDownload` → `onDownloadOutput`, `isSelected` when `item.id ?? item.name` matches `selectedOutputName`, `labels.clickLabel = openOutputLabel(name, id)` and `labels.downloadLabel = downloadOutputLabel(name, id)`, so a card downloads the way a context file card does. The visible filename remains `name` and keys use identity.
  - A card offers no rename, delete or upload action, and the section has no add control.
- **Collapsed row.** The row is `flex-nowrap` with `overflow-x-auto` at every width, inside a `min-w-0` container, so only the row scrolls.
- **See all.** When `items.length > previewLimit`, a kit `LinkButton` after the heading reads `seeAllLabel(items.length)`. Activating it renders every item in a wrapping (`flex-wrap`) list, and the button then reads `showLessLabel` and collapses again.
  - The button carries `aria-expanded` and `aria-controls` (the list's id).
  - The expanded state is the component's own state, so a new `items` array does not reset it.
- **Error.** Once `showContent` is true, `hasError` renders `errorLabel` in the section, in `typography.helperClassName` (default `'dial-tiny-text'`), with that visible copy `aria-hidden`. The always-mounted polite `LiveRegion` announces the same text; neither the error nor its announcement interrupts a drawn skeleton's minimum display time.
  - When `onRetry` is set, the section also renders a kit `GhostButton` labelled `retryLabel`.
  - Activating Retry moves focus to the section's persistent `<h2>` (`tabIndex={-1}`) while loading. Once `showContent` is true, success keeps focus on the heading and failure returns it to the replacement Retry button, unless the user has already moved focus elsewhere. Only the section whose Retry was activated changes focus.

**Colors** (`ProjectOutputsColors`, set with `buildCssVars` and read in `ProjectOutputs.module.scss`): `headingText` → `--po-heading-text`, fallback `--text-primary`, and `secondaryText` → `--po-secondary-text`, fallback `--text-secondary`.

**Isolation.** The lib gets plain data and callbacks only. It SHALL NOT know the `/api` routes, the `{projectId}/files/artifacts/{name}` locator, the generated client, the canvas or i18n. `npm run lint:check` enforces `@nx/enforce-module-boundaries` (`type:ui`).

`ProjectOutputs` is memoised with `memo`. `ProjectOutputs` and its types are documented in `libs/projects/README.md` with a compiling example.

#### Scenario: Cards beyond the preview limit are behind See all

- **WHEN** `ProjectOutputs` renders 9 items with the default `previewLimit`
- **THEN** 6 cards render, and a button named `See all (9)` has `aria-expanded="false"`

#### Scenario: See all expands and collapses in place

- **WHEN** the user activates `See all (9)`
- **THEN** 9 cards render in a wrapping list, and the button reads `Show less` with `aria-expanded="true"`
- **AND** activating it again shows 6 cards

#### Scenario: No See all when everything fits

- **WHEN** 4 items render
- **THEN** 4 cards render, and there is no See all button

#### Scenario: Activating a card

- **WHEN** the user activates the card named `Preview report.pdf`
- **THEN** `onOpenOutput` is called with `report.pdf`

#### Scenario: Downloading an output

- **WHEN** `onDownloadOutput` is set and the user activates the button named `Download report.pdf`
- **THEN** `onDownloadOutput` is called with `report.pdf`, and `onOpenOutput` is not called

#### Scenario: Selected card

- **WHEN** `selectedOutputName` is `report.pdf`
- **THEN** that card renders selected, and no other does

#### Scenario: Duplicate display names retain separate identities

- **WHEN** two cards named `report.pdf` have ids `run-1/report.pdf` and `run-2/report.pdf`, and `selectedOutputName` is the second id
- **THEN** only the second card is selected, and activating it calls `onOpenOutput('run-2/report.pdf')`
- **AND** both display only `report.pdf`, and the host may distinguish their accessible names through the optional label id argument

#### Scenario: A display name does not select an output with a different identity

- **WHEN** `selectedOutputName` is `report.pdf` and a card has id `run-1/report.pdf` and display name `report.pdf`
- **THEN** that card is not selected; name-only cards continue to select by their name

#### Scenario: Nothing to show

- **WHEN** `items` is empty and `hasError`, `isLoading`, and `isEmptyStateShown` are all `false`
- **THEN** `ProjectOutputs` renders no section or heading, only an empty live region

#### Scenario: A failure is announced through the region mounted before it

- **WHEN** `ProjectOutputs` renders empty and then with `hasError`
- **THEN** the `status` region is the same node in both renders, and it then reads `Could not load outputs`

#### Scenario: Focus follows a successful retry

- **WHEN** the user activates Retry and the next render has items and no error
- **THEN** focus is on the Outputs heading

#### Scenario: Focus survives a failed retry

- **GIVEN** the Outputs section shows an error and Retry
- **WHEN** the user activates Retry and its request is loading
- **THEN** focus is on the Outputs heading, not the document body
- **AND** when the failed request and timed skeleton finish, focus returns to Retry

#### Scenario: Details retry restores its own focus

- **WHEN** the user activates the Details tree's Retry while the main Outputs section shows the same failure
- **THEN** focus stays on the Project files heading during loading
- **AND** a failed retry returns focus to Details Retry rather than to the main Outputs Retry

#### Scenario: A retry result does not override a new focus target

- **WHEN** a retry is pending and the user focuses the project-file search
- **THEN** settling that retry leaves focus on the search, including when the retry fails

### Requirement: An output opens in the attachment canvas, as a context file does

`ProjectViewPage` SHALL open an output the way it opens a context file (see the `project-context-file-preview` capability). Its `onOpenOutput(id)` calls `openAttachmentCanvas(attachment, key, startCanvasRequest())` with:

- `attachment = toProjectOutputAttachment({ id, name, contentType }, projectId)`, whose `url` is the output locator `{projectId}/files/artifacts/{id}` with every segment percent-encoded, from `toProjectArtifactUrl` in `apps/chat/src/utils/dial-file.ts`; `id` is the full artifact-relative path and `name` the basename shown in the header and used for download filenames;
- `key = toProjectPreviewKey(projectId, 'artifacts/' + id)`. A context file name cannot contain `/`, so an output and a context file with the same name are never the same preview and never both render selected.

Its `onDownloadOutput(id)` is `onOutputDownload` from `useProjectFilePreview`, which passes the same attachment to `downloadProjectFileAttachment` with `resolveProjectFileDownloadUrl`, as a context card's download button does. It downloads the file from the artifacts route below without opening the canvas.

The shared `toStoredProjectFileAttachment` and `toProjectOutputAttachment` (`libs/chat-hooks/src/project/project-file-preview.ts`, exported from `@epam/ai-dial-chat-hooks/project`) SHALL take a host locator builder as a required parameter. The output helper SHALL build its attachment directly with display `name` and `url: toLocator(projectId, id ?? name)`, without passing an identity as a display name to the stored-file helper. `apps/chat/src/utils/project-file-preview.ts` binds both helpers to the app's locator builders.

`resolveDialUrl` SHALL map an output locator to `GET /api/v1/projects/{encodeURIComponent(projectId)}/artifacts/{encodeURIComponent(relativePath)}` (see the `project-detail-api` capability), through `resolveProjectFileDownloadUrl`:

- The id is parsed by `parseDialProjectFileId` (`libs/chat-hooks/src/files/dial-file.ts`), the one parser of the shape; the app maps its result to a route. The id SHALL start with `projects/`. The project id is everything before the **first** `/files/` after `projects/{bucket}/`, and the in-project path is everything after it. `files` is a name DIAL Core reserves, so no project path contains a `files` segment. A raw `#…` is a fragment and is ignored.
- Every segment of the project id and of the in-project path SHALL be decoded with `decodeURIComponent` before it is encoded for the route. Both inputs are percent-encoded per segment:
  - the app's own locators, which `toProjectContextFileUrl` and `toProjectArtifactUrl` encode, so a `#` in a name is `%23`;
  - DIAL Core's ids, as they arrive in message attachments (see the `project-conversations-ui` capability).
- A segment that fails to decode, or is empty after decoding, makes the locator resolve to nothing.
- An in-project path of `artifacts/` followed by one or more segments maps to the artifact route, with those segments joined by `/` as `relativePath`. A path of `context/` followed by exactly one segment maps to the context-file route. Every other path resolves to nothing.
- The shared canvas content resolvers, the canvas Download action and `resolveAbsoluteDialUrl` therefore reach outputs with no project-specific fetch.
- **Generated-client impact:** none for the canvas; it requests the route by URL.

The main Outputs section SHALL render the flat visible-output list returned by the artifact API. `mapProjectArtifactsToOutputs` in `libs/chat-hooks/src/project/project-mapping.ts` SHALL map `path ?? name` to opaque card `id` and the final segment of `name` to its display name, keeping legacy name-only responses usable. The callback value, preview identity and selected-output identity SHALL preserve the full artifact-relative path. Equal basenames in different folders SHALL remain distinct. A nested path SHALL work from an output card, the Details tree, and a message attachment. The Details tree uses the same visible-output list.

The page passes the preview hook's `selectedOutputName` directly to `ProjectOutputs.selectedOutputName`: the card identity after the `artifacts/` prefix in the project scope, or `undefined`. It passes `isDetailsStacked` to `ProjectView` while either a context file or an output is open. The host's translated `openOutputLabel(name, id)` retains full-path accessible context; visible card and canvas names remain basenames.

Handlers are memoised with `useCallback`. The existing page-owned `useProjectArtifacts` state, translated labels, loading/empty/error behavior, keyboard access, logical layout, and RTL treatment SHALL remain unchanged. Presentation libraries SHALL continue to receive plain output data and callbacks; the host retains locator and download-route knowledge. The existing `PROJECTS_ENABLED` / `PROJECTS_ENABLED_ROLES` gate is unchanged, and no new analytics event is introduced.

#### Scenario: Opening an output

- **WHEN** the user activates the `report.pdf` output card of `projects/bucket-1/support`
- **THEN** one `GET /api/v1/projects/projects%2Fbucket-1%2Fsupport/artifacts/report.pdf` request is made, and the canvas shows the PDF
- **AND** the `report.pdf` output card renders selected, and the Details panel stacks below the main column

#### Scenario: Locator mapping

- **WHEN** the locator `projects/bucket-1/support/files/artifacts/Q4 deck.pptx` is resolved
- **THEN** it maps to `/api/v1/projects/projects%2Fbucket-1%2Fsupport/artifacts/Q4%20deck.pptx`
- **AND** an output locator with no file name, or with an empty segment, resolves to nothing

#### Scenario: A Core-encoded output id is not encoded twice

- **WHEN** the id `projects/bucket-1/Q4%20launch/files/artifacts/report%20v2.md` is resolved
- **THEN** it maps to `/api/v1/projects/projects%2Fbucket-1%2FQ4%20launch/artifacts/report%20v2.md`
- **AND** the same project and file written unencoded, `projects/bucket-1/Q4 launch/files/artifacts/report v2.md`, maps to the same URL

#### Scenario: A nested output maps to the artifact route

- **WHEN** the id `projects/bucket-1/support/files/artifacts/run-1/data.csv` is resolved
- **THEN** it maps to `/api/v1/projects/projects%2Fbucket-1%2Fsupport/artifacts/run-1%2Fdata.csv`

#### Scenario: A nested output card opens its own file

- **WHEN** the artifact API returns `{ name: 'data.csv', path: 'run-1/data.csv' }` for `projects/bucket-1/support`, and the user activates that output card
- **THEN** the existing canvas flow requests `/api/v1/projects/projects%2Fbucket-1%2Fsupport/artifacts/run-1%2Fdata.csv`
- **AND** the full `run-1/data.csv` card identity is selected

#### Scenario: Equal basenames in different folders have separate previews

- **WHEN** the Outputs section contains two `report.pdf` cards with ids `run-1/report.pdf` and `run-2/report.pdf`, and the user opens the second card
- **THEN** the preview targets `run-2/report.pdf` and only that card renders selected
- **AND** the card and canvas display `report.pdf`, without the folder path

#### Scenario: The project id ends at the first files segment

- **WHEN** the id `projects/b/p/files/artifacts/files/artifacts/x.csv` is resolved
- **THEN** the project id is `projects/b/p` and the relative path is `files/artifacts/x.csv`

#### Scenario: Unresolvable ids

- **WHEN** the id is `projects/b/p/files/tmp/x.csv`, `projects/b/p/files/artifacts/%E0%A4%A.csv` (a malformed escape) or `projects//files/artifacts/a.csv`
- **THEN** it resolves to nothing, and no request is made

#### Scenario: Same name in context and outputs

- **WHEN** the project has a context file `notes.md` and an output `notes.md`, and the output is open in the canvas
- **THEN** only the output card renders selected

### Requirement: Outputs strings, layout, RTL and accessibility

**i18n.** `apps/chat/src/hooks/projects/useProjectOutputsLabels.ts` SHALL fill every `ProjectOutputsLabels` field with `t()`, memoised on `t`, through `ProjectsI18nKeys` members in `apps/chat/src/constants/translation-keys.ts`. New keys in `apps/chat/src/i18n/locales/en.json`:

| Key (enum member) | English |
| --- | --- |
| `projects.outputs.title` (`OutputsTitle`) | `Outputs` |
| `projects.outputs.seeAll` (`OutputsSeeAll`) | `See all ({{count}})` |
| `projects.outputs.error` (`OutputsError`) | `Could not load outputs` |
| `projects.outputs.loading` (`OutputsLoading`) | `Loading outputs` |
| `projects.outputs.empty` (`OutputsEmpty`) | `No outputs yet` |
| `projects.outputs.emptyDescription` (`OutputsEmptyDescription`) | `Outputs from this project's chats will appear here.` |

It reuses the following keys rather than adding new ones:

- `buttons.showLess` (`ButtonsI18nKeys.ShowLess`) for `showLessLabel`;
- `buttons.retry` for `retryLabel`;
- `projects.view.openFile` (`Preview {{name}}`) for `openOutputLabel`.

**Mobile.** On `mobile` the section stays in the main column above the Chats list. The card row scrolls horizontally inside the column; at 320 px wide the page itself has no horizontal scroll. It uses the named breakpoints only (`mobile`, `desktop`), with no JS width check.

**RTL.** Only logical utilities are used (`gap-*`, `ms-*`/`me-*`, `ps-*`/`pe-*`, `text-start`). In RTL the row starts at the inline start (right) and scrolls towards the inline end. No directional icon is used, so nothing is mirrored. The lib never reads the language.

**Accessibility (WCAG 2.1 AAA).**

- The section is a `<section>` named by its `<h2>`.
- Every card is the `AttachmentCard`'s `role="button"` element, with `aria-pressed` for the selected one. The app's translated accessible name is `Preview {identity}`, where `identity` is the supplied artifact-relative `id`, falling back to `name` when no id is supplied. The existing `projects.view.openFile` key interpolates `id ?? name`; the visible card filename remains the basename. Path-qualified labels SHALL distinguish equal basenames in separate folders and retain the visible filename in the accessible name. Each card is reachable in DOM order with Tab and activated with Enter or Space.
- See all is a native button with `aria-expanded` and `aria-controls`.
- After a collapse, focus stays on the See all button.
- The error text is announced through a `LiveRegion` mounted before it, and focus moves to the heading after a successful retry.
- Focus rings are the kit's own, and the text and icon contrast comes from the kit tokens.

#### Scenario: Labels are translated

- **WHEN** the app language changes
- **THEN** the Outputs heading, See all, Show less, the card names and the error text re-render in that language

#### Scenario: No page scroll at 320 px

- **WHEN** the view page renders 6 outputs at a 320 px viewport
- **THEN** `document.documentElement.scrollWidth` equals its `clientWidth`, and the card row's own `scrollWidth` exceeds its `clientWidth`

#### Scenario: Keyboard access

- **WHEN** a keyboard user tabs from the chat input
- **THEN** focus reaches the See all button and each output card, before the Chats list

#### Scenario: Equal display filenames have distinct accessible names

- **WHEN** two output cards display `report.pdf` with identities `run-1/report.pdf` and `run-2/report.pdf`
- **THEN** their English accessible names are `Preview run-1/report.pdf` and `Preview run-2/report.pdf`, while both visible filenames remain `report.pdf`
- **AND** a name-only `report.pdf` card is named `Preview report.pdf`

### Requirement: The project publish panel offers access rules while publication access rules are enabled

`PublishProjectPanelContainer` (`apps/chat/src/components/PublishProjectPanelContainer/PublishProjectPanelContainer.tsx`) SHALL wire publication access rules exactly as `PublishConversationPanelContainer` does (see `conversation-publish-flow`): while `usePublishAccessRulesEnabled()` returns `true`, it passes `onFetchExistingRules` (`getPublishRules` from `apps/chat/src/server-api/publish-rules.api.ts`) to `usePublishFlow`, passes the rules props, `ruleSourceOptions` from `useAppConfig().config.publicationFilterSources` and the memoised `getAccessRulesLabels(t)` to `StandalonePublishPanel`, and maps a defined `rules` argument through `toPublishRuleDto` into `PublishCatalogEntityDto.rules` of `publishCatalogEntity({ entityType: CatalogPublishEntityType.Project, … })`. While it returns `false`, none of these are passed and the request carries no `rules`.

**Feature gate:** `features.orgUnitsEnabled`, inverted. **RTL / i18n impact:** as in `publish-access-rules-editor`.

#### Scenario: Project published with a rule
- **GIVEN** rules are enabled and the user added the rule `{ source: 'title', function: 'EQUAL', targets: ['Delivery'] }` for folder `Organization/Projects`
- **WHEN** the user publishes the project
- **THEN** `publishCatalogEntity` is called with `publishCatalogEntityDto.rules` equal to that one rule

#### Scenario: Project publish with org units enabled
- **GIVEN** `features.orgUnitsEnabled` is on for the user
- **WHEN** the project publish panel opens and the user publishes
- **THEN** no rules section renders, no rules lookup is made, and `publishCatalogEntityDto` has no `rules`
