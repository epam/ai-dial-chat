# @epam/ai-dial-projects

## Overview

Presentational Projects pages for a host app: the Projects list, the New project form (also used to edit a project) and the project view. `Projects` renders a header, a search and sort toolbar, and a grid of project cards. Each card, on the kit `CardShell`, shows the project's name with the search match highlighted and, under a divider, its folder path: the source (personal, shared or organization) followed by the grouping folders it sits in. The component filters the projects by name and sorts them itself (Newest, Oldest or Name A–Z). It renders exactly one content state at a time: loading, error with retry, empty, no results, or the list. When the host reports `incompleteSources`, a notice with a retry action sits above the list; with nothing listed, that notice replaces the empty state so the page never claims there are no projects.

`ProjectCreateForm` is the New project form: a name, markdown instructions (with optional Refine with AI), and context files added from the device, by drag and drop, or from a host-supplied file picker. It checks names and files with the same rules the chat's BFF enforces, so it rejects early. Given stored context files, the same form edits an existing project.

`ProjectView` is one project's page: a header with Pin, Share, Edit and a more-actions menu containing Publish, and a Details panel with the description, the markdown instructions and a searchable list of context files.

The lib knows nothing about routing, feature flags, i18n or any backend API; the project requests and data hooks a host wires to it live in `@epam/ai-dial-chat-hooks/project` (see [Projects reuse](../../docs/projects-reuse.md)). The host loads and creates the projects, owns the search query, sort key and form values, resolves every string, formats dates, and opens its own file manager. Use it when a host app needs the Projects pages. Wire data fetching, submission and feature gating at the app level, then render `<Projects />`, `<ProjectCreateForm />` or `<ProjectView />` with the resolved strings, values and handlers.

## Installation

```json
{
  "dependencies": {
    "@epam/ai-dial-projects": "*"
  }
}
```

Import the stylesheet once in the consuming app. It includes the structural styles of the `@epam/ai-dial-builder-form` dependency that the New project form is built on:

```ts
import '@epam/ai-dial-projects/styles.css';
```

The form also renders `@epam/ai-dial-attachment-input` cards and lazy-loads the kit markdown editor; both arrive as dependencies of this package.

## Peer Dependencies

- `react`
- `@epam/ai-dial-ui-kit`
- `@epam/ai-dial-chat-shared`

## Components

### Projects

Page shell with:

- an `<h1>` title, and a subtitle when `labels.subtitle` is set;
- a search input inside a `role="search"` landmark;
- an icon-only sort button (`SortMenuButton` from `@epam/ai-dial-chat-shared`) named and tooltipped by `labels.sortLabel`. Its menu marks the applied option with a trailing check;
- the content region.

Search matches project names case-insensitively, using the trimmed `searchQuery`, and highlights the match. Projects with `isPinned: true` come first in every order. When `onTogglePin(id, isPinned)` is supplied, every card has a pin toggle in its top inline-end corner, named by `labels.pinLabel` (default `'Pin'`) with `aria-pressed` for the state; an unpinned card's toggle shows on hover or keyboard focus, and stays visible on touch screens. Without the callback, a pinned card shows a static marker there instead, with visually hidden `labels.pinnedLabel` text (default `'Pinned'`). In both date orders, projects without `updatedAt` come last. Name A–Z collates with `Intl.Collator(locale, { sensitivity: 'base', numeric: true })`.

A visually hidden `role="status"` region announces:

- `labels.resultCountLabel(count)` while the list is shown;
- `labels.noResultsLabel`, `labels.emptyStateLabel`, `labels.errorLabel` or `labels.incompleteLabel` in the matching state;
- nothing while loading.

Each card is an `<article>` named by the project. It shows the last-updated time relative to the page visit (`Intl.RelativeTimeFormat(locale)`, e.g. `3 days ago`) in a `<time>` element when `updatedAt` is set, then the name, then the folder path. The folder path is the kit `FolderPath`, named by `labels.folderPathLabel`. When `getProjectHref` is supplied, the name is a link to `getProjectHref(id)` stretched over the whole card; the name and the folder path stay above the link, so their truncation tooltips still open. A plain primary click calls `onOpenProject(id)` when it is supplied, and otherwise follows the `href`, as does a modified or middle click, so the project opens in a new tab. Without `getProjectHref`, cards are not interactive.

When `onCreateProject` is supplied, a primary **New project** button labelled `labels.createProjectLabel` sits at the inline end of the title row (on mobile, a round icon-only `+` button named by the same label floats at the bottom inline-end corner instead), and a secondary one is the empty state's action. None renders without the callback. The desktop buttons show no icon by default; set `createIcon` (for example a `+` icon) to put one before the label.

```tsx
import {
  Projects,
  ProjectSource,
  ProjectsSortKey,
} from '@epam/ai-dial-projects';

<Projects
  projects={[
    {
      id: 'projects/a1b2c3/q4-launch',
      name: 'Q4 launch',
      source: ProjectSource.Personal,
      updatedAt: 1791234567000,
    },
  ]}
  isLoading={false}
  hasError={false}
  incompleteSources={[]}
  onRetry={() => {}}
  searchQuery=""
  onSearchQueryChange={() => {}}
  sortKey={ProjectsSortKey.Newest}
  onSortKeyChange={() => {}}
  onCreateProject={() => {}}
  onTogglePin={(id, isPinned) => {}}
  onOpenProject={(id) => {}}
  getProjectHref={(id) => `/projects/view/${id.slice('projects/'.length)}`}
  locale="en"
  labels={{
    title: 'Projects',
    searchPlaceholder: 'Search projects',
    searchAriaLabel: 'Search projects',
    clearSearchLabel: 'Clear search',
    sortLabel: 'Sort',
    sortOptions: [
      { value: ProjectsSortKey.Newest, label: 'Newest' },
      { value: ProjectsSortKey.Oldest, label: 'Oldest' },
      { value: ProjectsSortKey.NameAsc, label: 'Name A–Z' },
    ],
    emptyStateLabel: 'No projects yet',
    emptyStateDescription: 'Your projects will appear here once created.',
    noResultsLabel: 'No projects match your search',
    errorLabel: 'Projects could not be loaded',
    incompleteLabel:
      'Some projects could not be loaded. The list may be incomplete.',
    retryLabel: 'Retry',
    loadingAriaLabel: 'Loading projects',
    sourceLabels: {
      [ProjectSource.Personal]: 'Personal',
      [ProjectSource.Shared]: 'Shared',
      [ProjectSource.Organization]: 'Organization',
    },
    resultCountLabel: (count) => `${count} projects`,
    folderPathLabel: 'Project location',
    createProjectLabel: 'New project',
    pinnedLabel: 'Pinned',
    pinLabel: 'Pin',
  }}
/>;
```

The layout is mobile-first:

- On mobile, there is no visible title row (the `<h1>` stays for assistive tech and the subtitle is not shown), the toolbar keeps a standard-size search and a small sort button on one row, and cards use a 16px gap: one column on phones, two once two 372px cards fit.
- From the `desktop` breakpoint, the title row is shown, the search is large, and the grid fits as many cards of at least 372px as the column holds (three at a 1920px viewport) with a 20px gap. The heading, toolbar and cards share one centred column at most 1600px wide; below 372px one column takes the whole width.
- The empty and no-results states sit at the top of the content area; loading and error states are centred in it.

Only logical properties are used, so the layout follows the inherited `dir`.

`styles.colors` overrides the CSS custom properties. Each one falls back to the matching app theme token:

| Field              | Fallback            |
| ------------------ | ------------------- |
| `background`       | `--bg-layer-base`   |
| `subtitleText`     | `--text-secondary`  |
| `sortButtonText`   | `--text-secondary`  |
| `cardBackground`   | `--bg-layer-raised` |
| `cardTitleText`    | `--text-primary`    |
| `updatedAtText`    | `--text-secondary`  |
| `pathText`         | `--text-secondary`  |
| `cardFocusOutline` | `--stroke-focus`    |

`styles.typography` overrides the type-scale classes:

| Field                            | Default                       |
| -------------------------------- | ----------------------------- |
| `titleClassName`                 | `'dial-h1-text'`              |
| `subtitleClassName`              | `'dial-body-text'`            |
| `cardTitleClassName`             | `'dial-body-semi-text'`       |
| `pathLabelClassName`             | `'dial-tiny-text'`            |
| `pathLeafClassName`              | `'dial-tiny-semi-text'`       |
| `updatedAtClassName`             | `'dial-tiny-text'`            |
| `emptyStateDescriptionClassName` | `'dial-small-paragraph-text'` |

### ProjectCreateForm

Controlled New project form inside the builder-form shell: a header with a back button (mirrored in RTL), the `<h1>` title, **Cancel** and **Create**, moved into a sticky footer on mobile.

- **Name** is required. `validateProjectName` checks it after the field is first blurred; a host `errors.name` (for example a taken name) takes precedence, is announced as an alert, and moves focus back to the field when editable. The error is linked through `aria-describedby`. With `isNameReadOnly` (default `false`) the input gets the native `readOnly` and `disabled` attributes, so it cannot be edited and is skipped in the tab order. `onFieldChange('name', …)` is never called. `labels.nameReadOnlyHint` (default `"The project name can't be changed after creation"`) is the input's hover tooltip and renders under it as a `CaptionText` that the input's `aria-describedby` also names, keeping the explanation available on touch devices. The lib does not decide when to lock the name: the host sets the flag.
- **Instructions** (the kit markdown editor) get a Refine with AI action when `onRefineInstructions` is supplied. The form has no description field.
- **Context** files come from the kit `FileDropzone` (a click or a drop opens and takes the device picker) or a drag anywhere over the form. `labels.dropZoneLabel` places two link elements in its sentence: an underlined "from device" span — the whole zone opens the device picker — and, when `onPickFromFileManager` is supplied, a "file manager" button that opens the host's picker instead. `labels.dropZoneAriaLabel` names the zone's file input. Every added file first goes through `findInvalidContentFiles`, which finds a `.pdf`, `.xlsx` or `.csv` file whose first bytes do not match its extension, then through `checkContextFiles`, which rejects those first (`ContextFileRejection.InvalidContent`) and checks the optional `maxFiles` count, `maxFileBytes` and `maxTotalBytes`. When the host passes `onContextFilesRejected`, each add that rejected files calls it with one message per file (from `labels.fileRejections`, naming the file and the reason), for the host to show as notifications, and the form shows no rejection caption. Without it, the rejections show as a caption under the drop zone, one per line, until the next add — a remove does not clear them — and are announced; they never make the drop zone invalid. Only a host `errors.context` shows as the drop zone's `errorText`: in the error color, with an error border, linked to the file input through `aria-describedby` / `aria-invalid`. Each file renders as an `AttachmentCard` with a named remove button. While `errors.context` is set, the newly added (never a stored) file named by `errors.contextFileName` (`findRejectedContextFile`) renders in the card's error state, with `errors.context` as its error title, so the user sees which file to remove. When the host passes `onContextFileClick`, each card is also a button named `labels.openFileLabel(name)` (optional, defaulting to `Preview {name}`) that reports the card's `ProjectContextFile.id`, and the card whose id equals `selectedContextFileId` renders selected (`aria-pressed`); what a click opens, and where its bytes come from, is the host's decision, so the lib never loads a file. When the host passes `onContextFileDownload`, each card also shows a download button named `labels.downloadFileLabel(name)` (optional, defaulting to `Download {name}`) that reports the card's `ProjectContextFile.id`; the lib downloads nothing itself. The form shows no capacity meter.
- **Create** is disabled while the name is invalid, the host reports `errors.name` on an editable name (the host clears it when the name changes), a host `errors.context` names a newly added file (`errors.contextFileName`) that is still in the list, a refinement is pending, or `isSubmitting` is true.

The form shows no unsaved-changes dialog: leaving is the host's decision through `onBack` / `onCancel`.

`styles.contextListClassName` is merged after the default layout classes of the context files list, e.g. `'grid grid-cols-4'` for four columns.

The same form edits an existing project: the host passes the project's files as `StoredProjectContextFile`s (`size`, `isStored: true`) alongside newly added `Attachment`s, and supplies the edit strings through `labels` (`title`, `createLabel`, `submittingLabel`, `creatingStatus`). Stored files count toward `maxFiles` and `maxTotalBytes` and render as removable cards; `isStoredContextFile` separates them when the host builds its save request. In `apps/chat`, every edit page passes `isNameReadOnly` and `labels.nameReadOnlyHint`: owners and shared editors can edit instructions and files, but cannot rename an existing project. New-project names remain editable.

```tsx
import { ProjectCreateForm } from '@epam/ai-dial-projects';
import { ContextFileRejection, ProjectNameError } from '@epam/ai-dial-projects';
import { cloneElement } from 'react';

<ProjectCreateForm
  values={{ name: '', instructions: '' }}
  errors={{}}
  onFieldChange={(field, value) => {}}
  contextFiles={[]}
  onContextFilesChange={(files) => {}}
  onContextFilesRejected={(messages) => {}}
  onContextFileClick={(id) => {}}
  onContextFileDownload={(id) => {}}
  selectedContextFileId={undefined}
  allowedExtensions={['csv', 'pdf', 'xlsx']}
  maxFileBytes={1048576}
  maxTotalBytes={10485760}
  onPickFromFileManager={async () => undefined}
  onBack={() => {}}
  onCancel={() => {}}
  onSubmit={() => {}}
  isNameReadOnly={false}
  labels={{
    title: 'New project',
    backLabel: 'Back',
    cancelLabel: 'Cancel',
    createLabel: 'Create',
    nameLabel: 'Name',
    namePlaceholder: 'Enter project name',
    nameErrors: {
      [ProjectNameError.Required]: 'Enter a project name',
      [ProjectNameError.InvalidCharacters]:
        'The name contains invalid characters',
      [ProjectNameError.Reserved]: 'This name is reserved',
      [ProjectNameError.TooLong]: 'The name is too long',
    },
    instructionsLabel: 'Instructions',
    instructionsPlaceholder:
      'Explain your reasoning step by step for complex problems. Use specific examples.',
    editorLoadingAriaLabel: 'Loading editor',
    contextLabel: 'Context',
    dropZoneLabel: ({ fromDevice, fileManager }) => (
      <>
        Drag&drop context, upload {cloneElement(fromDevice, {}, 'from device')}
        {fileManager && (
          <> or {cloneElement(fileManager, {}, 'file manager')}</>
        )}
      </>
    ),
    dropZoneAriaLabel: 'Upload context from device',
    dropZoneHint: 'File formats .csv, .pdf, .xlsx (max 1 MB)',
    removeFileLabel: (name) => `Remove ${name}`,
    openFileLabel: (name) => `Preview ${name}`,
    downloadFileLabel: (name) => `Download ${name}`,
    fileRejections: {
      [ContextFileRejection.TooManyFiles]: (name) =>
        `${name}: too many context files`,
      [ContextFileRejection.UnsupportedType]: (name) =>
        `${name}: this file format isn't supported`,
      [ContextFileRejection.TooLarge]: (name) =>
        `${name}: the file is too large`,
      [ContextFileRejection.CapacityExceeded]: (name) =>
        `${name}: not enough capacity left`,
      [ContextFileRejection.Duplicate]: (name) => `${name}: already added`,
      [ContextFileRejection.InvalidName]: (name) => `${name}: invalid name`,
      [ContextFileRejection.InvalidContent]: (name) =>
        `${name}: the file content doesn't match its format`,
    },
    filesAddedStatus: (count) => `${count} files added`,
    fileRemovedStatus: (name) => `${name} removed`,
    creatingStatus: 'Creating project…',
  }}
/>;
```

`labels.submittingLabel` (defaults to `createLabel`), `labels.nameReadOnlyHint` (defaults to `"The project name can't be changed after creation"`), `labels.dropZoneAriaLabel`, `labels.dropOverlayTitle` / `dropOverlaySubtitle` and `labels.refinement` (`TextRefinementLabels`) are optional. A host with i18n can fill `dropZoneLabel` with its rich-text interpolation instead of `cloneElement` — `apps/chat` uses `react-i18next`'s `Trans` with `components={{ device: fromDevice, manager: fileManager }}`. `markdownEditorTheme` sets the editor theme.

`styles.colors` overrides the CSS custom properties:

| Field                | Fallback                            |
| -------------------- | ----------------------------------- |
| `background`         | `--bg-layer-base`                   |
| `headerBorder`       | `--stroke-tertiary`                 |
| `labelText`          | `--text-secondary`                  |
| `linkText`           | drop zone text                      |
| `dropZoneBackground` | `--bg-layer-raised`, then `#d1dbea` |

`styles.typography` overrides the type-scale classes:

| Field             | Default                 |
| ----------------- | ----------------------- |
| `titleClassName`  | `'dial-h1-text'`        |
| `labelClassName`  | `'dial-tiny-semi-text'` |
| `helperClassName` | `'dial-tiny-text'`      |

### ProjectView

Use the optional `filesContent` slot to render a host-owned files section in
Details. When omitted, the Details panel renders the built-in context cards
with their search, preview, and download props.

A project's home page: a header with back (its arrow mirrored in RTL), the name (an `<h1>`, truncated with a tooltip), a Pin button (`IconPin` with `labels.pinLabel`, or a crossed-out `IconPin` with `labels.unpinLabel` while `isPinned`, still focusable while `isPinPending`), Share and Edit buttons with icons, and a ⋮ menu with Publish, Download and Delete (each with an icon), then a Details panel — an `<aside>` headed by an `<h2>`, a 488px column on the inline end on desktop framed only by an inline-start border (a top border when stacked under the header on mobile) — with the description, the instructions rendered as markdown, and the context: a search that filters and highlights the files and announces the match count, and one `AttachmentCard` per file. The view shows no capacity meter. On mobile, Pin, Share and Edit move into the ⋮ menu; Publish remains there at every width.

When the host supplies `headerLeading` (any node, such as a toggle for its own side panel), it renders at the start of the header in place of the back button, and `onBack` is not called. The lib gives the node no label or behaviour of its own: the host names it and handles its activation.

When the host supplies `onUnpublish`, an Unpublish action (`IconWorldOff`, `labels.unpublishLabel`, default `'Unpublish'`) takes Publish's place in the ⋮ menu and Publish is not rendered, whatever `onPublish` is. The lib knows nothing about publish history or who may unpublish: the host decides and passes one callback or the other.

When the host supplies `onRemoveFromMyList` (a project shared with the user, which they cannot delete), a non-danger "Remove from My List" item (`IconTrashX`, `labels.removeFromMyListLabel`, default `'Remove from My List'`) sits in the ⋮ menu where Delete sits for an owner. The lib sends no request and knows nothing about sharing: the host decides who may remove and confirms before acting.

`mainContent` fills a main column rendered before the Details panel (stacked above it on mobile), named by `mainContentLabel` (default `'Project content'`), with its content centered at a 748px max width; without it the panel stays on the inline end. While the panel sits beside the main column on desktop, the header stays in place and each column scrolls on its own; stacked, both scroll together below the header. The host puts its own content there, such as a chat input and a `ProjectConversationList`.

Activating a context card calls `onContextFileClick` with the file's name, and the card whose name equals `selectedContextFileId` renders selected (`aria-pressed`). When the host passes `onContextFileDownload`, each card also shows a download button named `labels.downloadFileLabel(name)` (optional, defaulting to `Download {name}`) that calls it with the file's name. The lib downloads and opens nothing: the host decides, for example by previewing the file in a canvas beside the page. While such a preview takes the inline end, the host sets `isDetailsStacked` (default `false`) so the Details panel and its cards move below the main column at every width, with a top border instead of the inline-start one, and stay reachable.

Instructions taller than five lines are clipped to five, their last lines fading into `colors.background`, with a Show more / Show less link (`labels.showMoreLabel` / `labels.showLessLabel`, defaults `'Show more'` / `'Show less'`, `aria-expanded` + `aria-controls`) under them, so the Context section stays in view however long the instructions are.

Read-only mode is the host omitting `onPublish`, `onUnpublish`, `onEdit`, `onShare`, `onDelete` and `onRemoveFromMyList`: each hides its action. Exactly one state renders — loading (`isLoading`), access denied (`isAccessDenied`), error with Retry (`hasError`), not found with a way back (`isNotFound`), or the loaded `project`, checked in that order.

The access-denied state is for a project the user can no longer open, because its owner stopped sharing it or deleted it. It shows `labels.accessDeniedLabel` (default `'You no longer have access to this project'`), `labels.accessDeniedDescription` (default `'The owner may have stopped sharing it or deleted it.'`) in the secondary text colour and `helperClassName`, and one button, `labels.browseProjectsLabel`, which calls `onBrowseProjects`. It offers no Retry. The title of the access-denied and error states is announced through a live region that stays mounted while loading.

```tsx
import { ProjectView } from '@epam/ai-dial-projects';

<ProjectView
  project={{
    name: 'Q4 launch',
    description: 'Bundles the Q4 support tickets.',
    instructions: '## Approach\nExplain your reasoning.',
    contextFiles: [{ name: 'tickets.csv', contentType: 'text/csv' }],
  }}
  isPinned={false}
  contextSearchQuery=""
  onContextSearchQueryChange={() => {}}
  onBack={() => {}}
  onTogglePin={() => {}}
  onEdit={() => {}}
  onDownload={() => {}}
  onContextFileClick={(id) => {}}
  onContextFileDownload={(id) => {}}
  selectedContextFileId={undefined}
  isDetailsStacked={false}
  isAccessDenied={false}
  onRetry={() => {}}
  onBrowseProjects={() => {}}
  labels={{
    backLabel: 'Back',
    pinLabel: 'Pin',
    unpinLabel: 'Unpin',
    publishLabel: 'Publish',
    unpublishLabel: 'Unpublish',
    editLabel: 'Edit',
    moreActionsLabel: 'More actions',
    shareLabel: 'Share',
    downloadLabel: 'Download',
    deleteLabel: 'Delete',
    detailsLabel: 'Details',
    descriptionLabel: 'Description',
    instructionsLabel: 'Instructions',
    contextLabel: 'Context',
    contextSearchPlaceholder: 'Search files',
    contextSearchAriaLabel: 'Search context files',
    clearSearchLabel: 'Clear search',
    contextResultCountLabel: (count) => `${count} files found`,
    emptyContextLabel: 'No context files',
    noContextMatchesLabel: 'No files match your search',
    openFileLabel: (name) => `Preview ${name}`,
    downloadFileLabel: (name) => `Download ${name}`,
    errorLabel: 'Could not load the project',
    retryLabel: 'Retry',
    notFoundLabel: 'Project not found',
    browseProjectsLabel: 'Back to projects',
    accessDeniedLabel: 'You no longer have access to this project',
    accessDeniedDescription:
      'The owner may have stopped sharing it or deleted it.',
    loadingAriaLabel: 'Loading project',
  }}
/>;
```

`styles.colors` fields fall back to `--bg-layer-base` (`background`), `--stroke-tertiary` (`border`), `--text-primary` (`headingText`, `bodyText`) and `--text-secondary` (`secondaryText`). `styles.typography` defaults to `'dial-h1-text'` (`titleClassName`), `'dial-body-semi-text'` (`panelTitleClassName`), `'dial-tiny-text'` (`sectionTitleClassName`, `helperClassName`) and `'dial-small-text'` (`bodyClassName`). `styles.contextListClassName` is merged after the default layout classes of the context files list, so a host can pick its own columns, e.g. `'grid grid-cols-2'`.

### ProjectConversationList

Loading uses the kit's icon-and-text `SkeletonListRows` recipe, with its width
rhythm and alternating tones. A timed crossfade reveals rows, errors or the
empty state only after the skeleton's minimum display time finishes.

A project's conversations as a `<section>` named by its `<h2>` (`labels.title`; set `isEmptyHeadingShown` to keep the heading above the empty state), with one row per item: a button named `labels.openLabel(title, authorName)` holding an `aria-hidden` status point (an outline when read, filled when unread; an item's `leading` node replaces it and an unread item then shows the dot at the row's end instead, which its `trailing` node replaces) and the title truncated with a tooltip. When `onRename` or `onDelete` is given, each row also has a ⋮ menu (`labels.moreActionsLabel(title)`) with those items — a dropdown, or on a phone a bottom sheet closed by `labels.closeLabel` (default `'Close'`) — shown on `desktop` only while the row is hovered or focused or the menu is open (always on `mobile`); without both it is read-only and rows only open. The list has a timed loading skeleton, an error with Retry, and an illustrated empty state. A live region announces loading, errors, and empty results. With `hasMore` and `onLoadMore`, a See more link button (`labels.loadMoreLabel`, default `'See more'`) follows the rows and is disabled while `isLoadingMore`. With `isEmptyStateShown={false}` (default `true`) an empty list renders nothing instead of the empty state. The lib loads nothing: the host passes the rows and handles the callbacks.

```tsx
import { ProjectConversationList } from '@epam/ai-dial-projects';

<ProjectConversationList
  items={[
    { id: 'c1', title: 'Weekly support summary', authorName: 'Valery Tester' },
  ]}
  onRetry={() => {}}
  hasMore
  onLoadMore={() => {}}
  onOpen={(id) => {}}
  onRename={(id) => {}}
  onDelete={(id) => {}}
  labels={{
    title: 'Chats',
    openLabel: (title, authorName) =>
      authorName ? `${title}, by ${authorName}` : title,
    moreActionsLabel: (title) => `More actions for ${title}`,
    renameLabel: 'Rename',
    deleteLabel: 'Delete',
    loadingLabel: 'Loading chats',
    errorLabel: 'Could not load the chats',
    retryLabel: 'Retry',
    emptyTitle: 'No chats yet',
    emptyDescription: 'Chats from this project will appear here.',
    loadMoreLabel: 'See more',
  }}
/>;
```

`typography` defaults to `'dial-body-semi-text'` (`titleClassName`), `'dial-body-text'` (`rowTitleClassName`, `lastUsedClassName`), `'dial-body-semi-text'` (`unreadRowTitleClassName`) and `'dial-small-text'` (`messageClassName`).

An item's optional, already-formatted `lastUsedText` supplies its last activity text. Raw timestamps and formatting belong to the host; `ProjectConversationListItem` has no `updatedAt` field. On desktop the text occupies a stable trailing slot inside the row's opening button, so clicking the text or its surrounding area opens the chat, and describes the row for assistive technology. Hover or keyboard focus replaces the timestamp with the actions trigger; an open menu keeps the timestamp hidden. The actions trigger is separate from the opening button, so menu interactions do not open the chat. On mobile, the timestamp is hidden and the trigger stays available because touch has no hover. Read-only desktop rows keep their timestamp visible and clickable. Omitted or empty text renders no timestamp. Its default typography is regular 16px/24px (`lastUsedClassName`), and `colors.lastUsedText` sets `--pcl-last-used-text`, defaulting to `var(--text-secondary, #57647a)`.

An item with `isUnread: true` shows its title in `unreadRowTitleClassName` and a filled status point, and its row button is described by `labels.unreadLabel` (default `'Unread'`) through `aria-describedby`, so its accessible name does not change. Every row has a layer-sunken background at rest: `colors.rowBackground` overrides `--pcl-row-bg`, defaulting to `var(--bg-layer-sunken, #eef1f7)`. `colors.readDot` sets the read point's outline (`--pcl-read-dot`, default `var(--stroke-secondary, #d1dbea)`), `colors.unreadDot` the unread point's fill (`--pcl-unread-dot`, default `var(--text-accent, #1d4ed8)`), and `colors.rowHoverBackground` the background of a hovered or focused row (`--pcl-row-hover`, default `var(--bg-control-accent-alpha-hover, #2764d924)`).

```tsx
<ProjectConversationList
  items={[{ id: 'c1', title: 'Weekly summary', isUnread: true }]}
  onRetry={retry}
  onOpen={openChat}
  labels={{ ...labels, unreadLabel: 'Unread' }}
  colors={{ unreadDot: 'var(--text-accent)' }}
/>
```

### ProjectConversationsPanel

A project's chat column for `ProjectView.mainContent`: the host's chat input (`composer`, any node), then the host's `outputs` node (any node, typically `ProjectOutputs`; nothing renders in its place when it is unset), then `ProjectConversationList`; `isEmptyHeadingShown` keeps the Chats heading above its empty state. Hosts that suppress the Chats empty state when outputs exist can use `hasOutputs` (default `false`). The panel also renders the rename dialog (a labelled input seeded with the title, an inline error for an empty name, Cancel and Save buttons, Enter to save, the trimmed value sent to `onRename`) and the delete confirmation. `hasMore`, `isLoadingMore` and `onLoadMore` pass through to the list, and so do `listTypography` and `listColors` (as its `typography` and `colors`). A rename or delete dialog whose row disappears from `items` (a live refresh) closes, and focus moves to the list. Both dialogs return focus to the row's ⋮ trigger when they close; after a delete, whose row is gone, focus moves to the row now in its place, the one before it, or the list. They stay open, and cannot be closed, while the host's promise is pending, and stay open while it rejects, so the host only reports the failure. With `onGenerateTitle` (`(id) => Promise<string>`), the rename dialog also shows a sparkles button (`labels.renameWithAiLabel`, default `'Rename with AI'`) that fills the input with the returned title without saving it; a rejection shows `labels.renameWithAiError` (default `'Could not generate a name. Try again.'`), and a late answer after the dialog closed or reopened is ignored. Omitting `onGenerateTitle` hides the button. Omitting `onRename` and `onDelete` makes it read-only.

```tsx
import { ProjectConversationsPanel } from '@epam/ai-dial-projects';

<ProjectConversationsPanel
  composer={<MyChatInput />}
  outputs={<MyOutputs />}
  items={[{ id: 'c1', title: 'Weekly support summary' }]}
  onRetry={() => {}}
  onOpen={(id) => {}}
  onRename={async (id, newTitle) => {}}
  onGenerateTitle={async (id) => 'Suggested title'}
  onDelete={async (id) => {}}
  labels={{
    list: {
      title: 'Chats',
      openLabel: (title) => title,
      moreActionsLabel: (title) => `More actions for ${title}`,
      renameLabel: 'Rename',
      deleteLabel: 'Delete',
      loadingLabel: 'Loading chats',
      errorLabel: 'Could not load the chats',
      retryLabel: 'Retry',
      emptyTitle: 'No chats yet',
      emptyDescription: 'Chats from this project will appear here.',
    },
    renameTitle: 'Rename chat',
    renameInputLabel: 'Chat name',
    renameEmptyError: 'Enter a chat name',
    renameSaveLabel: 'Save',
    renameCancelLabel: 'Cancel',
    renameWithAiLabel: 'Rename with AI',
    renameWithAiError: 'Could not generate a name. Try again.',
    deleteTitle: (title) => `Delete "${title}"?`,
    deleteDescription: 'The chat will be deleted. This cannot be undone.',
  }}
/>;
```

### ProjectOutputs

A project's outputs, the files the agents of its chats saved under the project's `artifacts/` folder, for `ProjectConversationsPanel`'s `outputs` slot.

- **Layout.** A `<section>` named by its `<h2>` (`labels.title`, default `'Outputs'`), then one `AttachmentCard` per item: the same 100×100 file cards as the Details panel's context, with the name and the type icon.
- **Preview row.** The first `previewLimit` items (default `6`) render in one row that scrolls horizontally inside its column at every width, so the page itself never scrolls sideways.
- **See all.** When there are more items, a See all link (`labels.seeAllLabel(count)`, default `` `See all (${count})` ``, with `aria-expanded` and `aria-controls`) expands the section in place into a wrapping grid of every item. Show less (`labels.showLessLabel`, default `'Show less'`) collapses it again. A new `items` array keeps the expanded state.
- **Identity and opening.** `name` is the displayed filename; optional `id` is opaque identity (defaults to `name`) used for keys and `onOpenOutput`. `selectedOutputName` selects by that same identity (`aria-pressed`), retaining the existing prop name and name-only fallback. Equal filenames can have distinct ids. Each card is named `labels.openOutputLabel(name, id?)` (default `` `Preview ${name}` ``); the host may include identity context in that accessible label without changing visible names.
- **Downloading.** When `onDownloadOutput` is set, each card shows a download button named `labels.downloadOutputLabel(name, id?)` (default `` `Download ${name}` ``) that calls `onDownloadOutput` with the card's identity (`id ?? name`) without opening the file.
- **Read-only.** The section offers no rename, delete or upload action. The lib downloads and opens nothing itself; the host decides.
- **Loading and empty states.** Pass the request flag as `isLoading` to show the timed card skeleton. Its minimum display time and crossfade apply to successful, empty and failed reads. Enable `isEmptyStateShown` to render the Outputs heading and illustrated empty state after an empty read. Set `labels.loadingLabel`, `labels.emptyTitle`, and `labels.emptyDescription` for translations. The empty section is hidden by default.
- **Error.** Once the loading skeleton finishes, `hasError` shows `labels.errorLabel` (default `'Could not load outputs'`), announced through that always-mounted live region, plus a Retry button (`labels.retryLabel`, default `'Retry'`) when `onRetry` is set. Retry moves focus to the persistent section heading during loading. After the timed loading state ends, success keeps focus on that heading and failure returns it to Retry, unless the user has already moved focus elsewhere.

```tsx
import { ProjectOutputs } from '@epam/ai-dial-projects';

<ProjectOutputs
  items={[
    { name: 'summary.md', contentType: 'text/markdown' },
    { id: 'output-2', name: 'report.pdf', contentType: 'application/pdf' },
  ]}
  onOpenOutput={(id) => {}}
  onDownloadOutput={(id) => {}}
  selectedOutputName="output-2"
  previewLimit={6}
  labels={{
    title: 'Outputs',
    seeAllLabel: (count) => `See all (${count})`,
    showLessLabel: 'Show less',
    openOutputLabel: (name) => `Preview ${name}`,
    downloadOutputLabel: (name) => `Download ${name}`,
    errorLabel: 'Could not load outputs',
    retryLabel: 'Retry',
  }}
/>;
```

`styles.colors` fields fall back to `--text-primary` (`headingText`) and `--text-secondary` (`secondaryText`). `styles.typography` defaults to `'dial-body-semi-text'` (`titleClassName`) and `'dial-tiny-text'` (`helperClassName`). `styles.listClassName` is merged after the default layout classes of the outputs list, e.g. `'grid grid-cols-3'` for three columns.

### ProjectChatHeader

The breadcrumb bar of a project chat: a back button (`backLabel`, its arrow mirrored in RTL) and the project name, truncated with a tooltip, as a link to `projectHref`. The lib does not route: `onProjectLinkClick` receives the click, so a host router can call `event.preventDefault()` and navigate itself. `className` styles the bar (for example its border color); `nameClassName` defaults to `'dial-body-text'`.

```tsx
import { ProjectChatHeader } from '@epam/ai-dial-projects';

<ProjectChatHeader
  projectName="Q4 launch"
  projectHref="/projects/view/a1b2c3/q4"
  onBack={() => {}}
  onProjectLinkClick={(event) => {
    event.preventDefault();
  }}
  backLabel="Back to Q4 launch"
/>;
```

### ProjectRemoveFromListConfirmation

The confirmation before a project shared with the user leaves their list, to pair with `ProjectView`'s `onRemoveFromMyList`: a non-danger `ConfirmationDialog` (the project name in an identity row, a message, the consequences, Cancel and the confirming button). While `isRemoving` (default `false`) both actions are blocked and `labels.removingStatusLabel` is announced. The lib sends no request: the host confirms, discards the share and closes the dialog. Every `labels` field is optional and falls back to English: `title` and `confirmLabel` (`'Remove from My List'`), `cancelLabel` (`'Cancel'`), `removingStatusLabel` (`'Removing…'`), `consequences` (three lines about losing access, others keeping theirs and needing a new invitation) and `message(projectName)` (a sentence with the name in bold).

```tsx
import { ProjectRemoveFromListConfirmation } from '@epam/ai-dial-projects';

<ProjectRemoveFromListConfirmation
  isOpen={isOpen}
  projectName="Q4 launch"
  isRemoving={isRemoving}
  onConfirm={() => {}}
  onClose={() => {}}
  labels={{ cancelLabel: 'Cancel' }}
/>;
```

## Utilities

### validateProjectName

Returns the `ProjectNameError` for a name the chat BFF would reject, or `null`. It trims first, then rejects an empty name, more than `PROJECT_NAME_MAX_BYTES` (255) UTF-8 bytes, `: ; , = / \ { } % & "`, tab, control and bidi characters, and the reserved names `.`, `..`, `v`, `files`, `.dial-resource` and `.dial-folder`.

```ts
import { validateProjectName } from '@epam/ai-dial-projects';

validateProjectName('Q4/launch'); // ProjectNameError.InvalidCharacters
```

### isProjectInstructionsTooLong

Returns whether Instructions exceed the optional second argument in Unicode code points. The default is `PROJECT_INSTRUCTIONS_MAX_LENGTH` (32000). Pass `instructionsMaxLength` to `ProjectCreateForm` to override the default for both validation and error messages. `ProjectCreateForm` uses it to mark the editor invalid, show `labels.instructionsTooLongError` (default `Use 32000 characters or fewer.`) and disable submit.

```ts
import { isProjectInstructionsTooLong } from '@epam/ai-dial-projects';

isProjectInstructionsTooLong('a'.repeat(32001)); // true
isProjectInstructionsTooLong('a'.repeat(32001), 100000); // false
```

### checkContextFiles

Splits incoming `File`s into staged `Attachment`s to append and `{ name, reason }` rejections, against the files already present — stored or newly added: an allowed extension, the per-file limit, the running total, a unique name and a valid name. The optional `invalidContent` set holds the files a content check failed: each is rejected with `ContextFileRejection.InvalidContent` before any other rule, in drop order, and uses up none of the count or capacity. `getContextFilesSize` sums the bytes of every context file (a stored file's `size`, an added file's `File.size`), `isStoredContextFile` tells a `StoredProjectContextFile` from an added `Attachment`, `findRejectedContextFile(files, errors)` returns the newly added file a host `errors.context` names through `errors.contextFileName` while it is still listed (the form marks that card and disables Create; `useProjectDraft` in `@epam/ai-dial-chat-hooks` keeps the error until it is gone), and `filterContextFileItems` keeps the files whose name contains a trimmed query.

```ts
import { checkContextFiles } from '@epam/ai-dial-projects';

const invalidContent = new Set(await findInvalidContentFiles(files));
const { accepted, rejected } = checkContextFiles(files, contextFiles, {
  allowedExtensions: ['csv', 'pdf', 'xlsx'],
  maxFileBytes: 1048576,
  maxTotalBytes: 10485760,
  invalidContent,
});
```

### findInvalidContentFiles

Resolves to the incoming files, in input order, whose first bytes do not match their extension: a `.pdf` must start with `%PDF-`, an `.xlsx` with the ZIP header `PK\x03\x04`, and a `.csv` must have no NUL byte in its first 8 KiB (an empty CSV passes). It reads at most the first 8 KiB of each file. Any other extension passes, and a file that cannot be read counts as invalid. These are the rules the DIAL Chat BFF applies on create and save. `ProjectCreateForm` runs it first and passes the result to `checkContextFiles` as `invalidContent`.

```ts
import { findInvalidContentFiles } from '@epam/ai-dial-projects';

const invalid = await findInvalidContentFiles(files);
```

## Enums

### ProjectSource

Where a project comes from: `Personal` (`'personal'`), `Shared` (`'shared'`), `Organization` (`'organization'`).

### ProjectsSortKey

Order of the visible projects: `Newest` (`'newest'`), `Oldest` (`'oldest'`), `NameAsc` (`'name-asc'`).

### ProjectNameError

Why a name was rejected: `Required` (`'required'`), `InvalidCharacters` (`'invalid-characters'`), `Reserved` (`'reserved'`), `TooLong` (`'too-long'`).

### ContextFileRejection

Why a context file was not added: `TooManyFiles` (`'too-many-files'`), `UnsupportedType` (`'unsupported-type'`), `TooLarge` (`'too-large'`), `CapacityExceeded` (`'capacity-exceeded'`), `Duplicate` (`'duplicate'`), `InvalidName` (`'invalid-name'`), `InvalidContent` (`'invalid-content'`).

## Types

- `ProjectItem` — `{ id, name, source, parentPath?, updatedAt?, isPinned? }`, one card; `updatedAt` is shown relative to now and drives the date sort orders, and pinned items sort first.
- `ProjectsLabels` — every user-visible string, including `sourceLabels`, `folderPathLabel` and the `resultCountLabel` callback.
- `ProjectsProps` — the props of `Projects`.
- `ProjectsStyles`, `ProjectsColors`, `ProjectsTypography` — style overrides.
- `ProjectCreateFormValues` — `{ name, instructions }`.
- `ProjectCreateFormErrors` — `{ name?, context?, contextFileName? }`, host-supplied errors; `contextFileName` names the file `context` is about.
- `ProjectCreateFormLabels` — every string of the form, including the `nameErrors` and `fileRejections` maps; `fileRejections` may omit `TooManyFiles` (default `${name}: too many context files`) and `InvalidContent` (default `${name}: the file content doesn't match its format`).
- `ProjectDropZoneLinks` — `{ fromDevice, fileManager? }`, the link elements `labels.dropZoneLabel` places in its sentence.
- `ProjectCreateFormProps` — the props of `ProjectCreateForm`.
- `ProjectCreateFormStyles`, `ProjectCreateFormColors`, `ProjectCreateFormTypography` — style overrides.
- `ContextFileLimits`, `ContextFileCheckOptions`, `ContextFileCheck`, `RejectedContextFile` — the input and result of `checkContextFiles`; `ContextFileCheckOptions` adds the optional `invalidContent` set to the limits.
- `ProjectContextFile` — `Attachment | StoredProjectContextFile`, the type of `ProjectCreateForm`'s `contextFiles`; `StoredProjectContextFile` is a file already in the project (`size`, `isStored: true`, no `File`), so the same form edits a project.
- `ProjectViewProps`, `ProjectViewLabels`, `ProjectViewModel`, `ProjectContextFileItem` — the props, strings and content of `ProjectView`.
- `ProjectViewStyles`, `ProjectViewColors`, `ProjectViewTypography` — style overrides of `ProjectView`.
- `ProjectConversationListProps`, `ProjectConversationListItem`, `ProjectConversationListLabels`, `ProjectConversationListTypography`, `ProjectConversationListColors` — the props, rows, strings, typography and colours of `ProjectConversationList`.
- `ProjectConversationsPanelProps`, `ProjectConversationsPanelLabels` — the props and strings of `ProjectConversationsPanel`.
- `ProjectOutputsProps`, `ProjectOutputItem`, `ProjectOutputsLabels` — the props, cards (`{ id?, name, contentType }`) and strings of `ProjectOutputs`.
- `ProjectOutputsStyles`, `ProjectOutputsColors`, `ProjectOutputsTypography` — style overrides of `ProjectOutputs`.
- `ProjectChatHeaderProps` — the props of `ProjectChatHeader`.

### Revoke project access

Supply `ProjectView.onRevokeAccess` to show Revoke access in both action menus;
`labels.revokeAccessLabel` overrides its English default. The host decides
ownership, presents confirmation and performs the request. Omit the callback
for recipients and other users who cannot manage the project.

`onActionMenuOpenChange` reports open/close for both responsive menus. Hosts can
refresh recipient counts there and omit `onRevokeAccess` when the count is zero.

### Project revoke confirmation

`ProjectRevokeAccessConfirmation` is a presentational destructive confirmation.
Pass `isOpen`, `projectName`, optional `isRevoking`, `onConfirm`, `onClose` and
`labels` (`ProjectRevokeAccessConfirmationLabels`). Labels cover title, message
formatter, consequences, confirm/cancel and pending status, with English defaults.
The component performs no requests and consumes no DTOs. Pending state blocks
confirmation and dismissal through the shared accessible confirmation dialog.

Default values of `ProjectRevokeAccessConfirmationLabels`:

| Field                  | English default                                                                        |
| ---------------------- | -------------------------------------------------------------------------------------- |
| `title`                | `Revoke access`                                                                        |
| `confirmLabel`         | `Revoke access`                                                                        |
| `cancelLabel`          | `Cancel`                                                                               |
| `revokingStatusLabel`  | `Revoking access�`                                                                     |
| `message(projectName)` | Revoke shared access to **{projectName}**? Anyone you shared it with will lose access. |
| `consequences[0]`      | `People you shared with will lose access`                                              |
| `consequences[1]`      | `Existing share links will stop working`                                               |
| `consequences[2]`      | `Your own copy will remain available`                                                  |

Supply translated values for every field, including the entire `consequences`
array. The library uses these defaults only when the corresponding label is omitted.
