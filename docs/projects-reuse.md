# Projects reuse

A host builds the Projects pages from two packages: `@epam/ai-dial-projects`
renders them, and `@epam/ai-dial-chat-hooks/project` holds the project
requests and data hooks. The host owns routing, feature gating, i18n,
notifications, pins and the configured generated client. Import UI Kit
base/theme styles once at the host root.

In the conversation sidebar, DIAL Chat requests the full pinned-project chat
snapshot and passes a per-project `ConversationGroupLimit` to the panel. Show
more / Show less reveals or shortens that list in place using the same footer
and gradient fade as regular chats. The preview keeps the active chat visible,
and search reaches the full snapshot. Toggling does not open the project page.

## What each package provides

| Concern                                                   | Package and export                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Project requests over a configured `ProjectsApi`          | `createProjectsApiClient(projectsApi)` from `@epam/ai-dial-chat-hooks/project`                                                                                                                                                                                                                                                                                                                                                                               |
| Projects list, one project, create and save               | `useProjects`, `useProject`, `useCreateProject`, `useSaveProject` (each takes the client first)                                                                                                                                                                                                                                                                                                                                                              |
| Pin, downloads and delete of the open project             | `useProjectActions(client, project, handlers)` — messages, pins and navigation come through `handlers`; a host that owns the delete dialog state passes `isDeleteOpen` and `onDeleteOpenChange`                                                                                                                                                                                                                                                              |
| A project's chats: load, page, rename, delete             | `useProjectConversations(client, projectId)`                                                                                                                                                                                                                                                                                                                                                                                                                 |
| DTO → view models and form errors                         | `mapProjectDtoToItem`, `mapProjectDetailsToViewModel`, `mapStoredContextFiles`, `getProjectFormError`                                                                                                                                                                                                                                                                                                                                                        |
| Opening a context file or output in the attachment canvas | `useProjectFilePreview` plus the key and attachment helpers (`toProjectPreviewKey`, `toProjectContextFileAttachment`, …) from `@epam/ai-dial-chat-hooks/project`; the host passes the canvas callbacks and the locator builder                                                                                                                                                                                                                               |
| A project chat's data source for a conversation page      | `createProjectConversationDataSource` from `@epam/ai-dial-chat-hooks/project` and the `ConversationDataSource` contract from `./conversation`; the host supplies the stream base path, CSRF accessors, routes and viewed-mark queue                                                                                                                                                                                                                          |
| Starting a chat from the project's input                  | `createProjectChat` and `classifyProjectChatCreateError`; the host keeps deployments, tools, skill mentions, toasts and navigation                                                                                                                                                                                                                                                                                                                           |
| The New and Edit project form state                       | `useProjectDraft`; the host keeps the unsaved-changes guard, toasts and navigation                                                                                                                                                                                                                                                                                                                                                                           |
| Publish history of an open publish panel                  | `usePublishHistory` from `@epam/ai-dial-chat-hooks/catalog`; the host supplies the request and its mapping                                                                                                                                                                                                                                                                                                                                                   |
| Unpublish of a published project                          | `useUnpublishableFolders` from `@epam/ai-dial-chat-hooks/catalog` decides who may unpublish and from which folders; pass `ProjectView.onUnpublish` once it resolves with folders. The host keeps the confirmation, the request and the toasts (`apps/chat/src/hooks/projects/useProjectUnpublish.ts` is the reference). Pass `isOwner: false` for projects: a personal project is not an unpublish target, and only its public copy offers Unpublish (#9800) |
| Context-file limits from the client config                | `resolveByteLimit`, `resolveExtensionList`, `getMimeTypesForExtensions` and the `DEFAULT_PROJECT_*` values. Pass `projectContextMaxFiles` to the form as `maxFiles`                                                                                                                                                                                                                                                                                          |
| Projects page, New/Edit form, project view                | `Projects`, `ProjectCreateForm`, `ProjectView` from `@epam/ai-dial-projects`                                                                                                                                                                                                                                                                                                                                                                                 |
| The project's chat column and the chat breadcrumb bar     | `ProjectConversationsPanel` (with `ProjectView.mainContent`) and `ProjectChatHeader`                                                                                                                                                                                                                                                                                                                                                                         |

## Wiring

```tsx
import {
  createProjectsApiClient,
  useProject,
} from '@epam/ai-dial-chat-hooks/project';

/* Created once, with the host's configured generated client. */
const projectsClient = createProjectsApiClient(projectsApi);

const project = useProject(projectsClient, projectId, isProjectsEnabled);
```

The hooks expose no feature-key strings: the host keeps gating at its edge and
passes `enabled`. `useProjectActions` reports failures as a
`ProjectActionError` and `getProjectFormError` as a `ProjectFormErrorReason`,
so the host maps each to its own message.

For Outputs, use `useProjectArtifacts` and `mapProjectArtifactsToOutputs` from
`@epam/ai-dial-chat-hooks/project`. The BFF returns basename `name` and full
artifact-relative `path`; the mapper preserves `path ?? name` as opaque card
`id` and displays only the basename, including for older name-only responses.
`ProjectOutputs` receives those items and an identity-based `onOpenOutput`.
Pass the preview hook's `selectedOutputName` directly as `selectedOutputName`;
the attachment builder uses identity for the host locator and display name
for the canvas header/download filename. Distinct nested outputs can share a
display name without sharing selection or download targets. The optional
`openOutputLabel(name, id)` lets the host add translated path context to the
accessible name. The presentation library interprets neither paths nor routes.

DIAL Chat passes the artifact loading flag to `ProjectOutputs.isLoading` and
enables `isEmptyStateShown` to show "No outputs yet" under the Outputs heading.
The Chats list enables `isEmptyHeadingShown` and shows its own "No chats yet"
state even when the project has outputs. Each section settles independently.
Both sections use the kit's timed crossfade. Errors and their announcements wait
for the skeleton's minimum display time just like empty or successful results.
Retry moves focus to the initiating section's heading while its control is
absent. Success keeps focus there; failure returns it to that section's Retry.
If the user moves focus elsewhere while waiting, the result leaves it there.

DIAL Chat passes a searchable **Project files** tree to `ProjectView.filesContent`.
The tree uses the same context and output preview and download callbacks as the
rest of the page. It groups files under Context and Outputs and expands matching
folders during search. Output rows retain the artifact-relative path, so files
with the same basename open independently. The slot also lets other hosts provide
their own files section. The built-in context cards are the default.
In DIAL Chat the tree uses roving keyboard focus and `aria-selected` for the
active preview. Create/edit cards and the library fallback keep `aria-pressed`.

## What stays in the host

Project chat IDs use `projects/{bucket}/{projectPath}/.conversations/{name}`.
Hosts can import the shared `PROJECT_CONVERSATIONS_SEGMENT` from
`@epam/ai-dial-chat-hooks/utils` when building project-chat routes.
The configured requests recognise only that terminal folder; the former
`conversations/` folder is not an alias and is not migrated. The host keeps
its existing stream base path and route builders. The project data source
still polls for updates and marks viewed chats through the host's serialized
writer; the folder convention does not change that behavior.

The former convention shipped in 1.3.x and 1.4.x behind `PROJECTS_ENABLED`.
Switching an existing deployment intentionally removes those chats from the
project-chat list and count and makes their old links unavailable. It does not
move or delete their files, stored IDs or viewed-state keys. The files remain
available through Core and the project ZIP download. Upgrade the BFF,
frontend and reusable hooks together; this is not a migration-compatible rollout.

DIAL Chat does not currently expose Publish in the project page or the pinned
project sidebar menu. Both entry points omit it until project publishing is
supported, and the page has no unreachable publish-panel state or import.
The reusable `ProjectView.onPublish` callback remains available to other hosts.
Unpublish for eligible existing public copies is unchanged.

The host decides when the form's name is locked. DIAL Chat passes
`isNameReadOnly` on every project edit page, including the owner's, and
translates `labels.nameReadOnlyHint` ("The project name can't be changed after
creation") for both the tooltip and persistent helper text. New-project names
remain editable. Edit saves use the loaded project's name, not a changed draft
name; instructions and context files remain editable.

DIAL Chat keeps these in `apps/chat` because they depend on its own contexts,
router, i18n or `server-api`: the chat input (`NewConversationComposer`, fed by
its deployments and tools contexts), the project chat page's
`ConversationDataSourceContext` value, the publish panel container, the
react-router edge of the unsaved-changes guard (`useBuilderLeaveGuard`, built on
the shared `useUnsavedChangesLeaveGuard` from `@epam/ai-dial-chat-shared`), the Share overlay, the
file-manager modal, every `*Labels` hook that resolves strings through i18n, and
the translation of each error and toast. Its pages call the shared hooks directly
with the app's `projectsClient`
(`apps/chat/src/hooks/projects/projects-client.ts`). Action and sharing adapters
bind configured operations, pins, notifications and navigation to the shared hooks. The
bindings that remain are thin: `apps/chat/src/utils/project-file-preview.ts`
(the locator scheme), `apps/chat/src/hooks/projects/project-conversation-data-source.ts`
(stream base path, CSRF store, routes, viewed-mark queue) and
`apps/chat/src/hooks/projects/useProjectFileManagerPicker.ts` (download and
toast over the shared `useSkillFileSystemPicker`). On create and edit the host
passes the configured count and the number of retained and staged files to the
file manager. The picker compares known file sizes with the remaining capacity
before starting downloads and enforces the same byte limits on the response streams.

Project agent selection is also host-owned. DIAL Chat keeps models and the Models
tab available, while the Agents section only offers Quick Apps, classified by
their application schema. Custom Apps, Code Apps and other application schemas
are filtered from the input, favorites, pinned/current selection and full picker
catalog before results and filter choices are built. An incompatible application
selected globally is not shown or sent in a new project chat; models remain
selectable and ordinary chat pickers keep all their supported deployments.
The same filter applies inside an open project chat, including a chat selected
from the sidebar. The conversation view uses the full route id (falling back to
the stored id) to recognize the project, and filters both the input's deployment
list and its picker overlay/catalog. Switching to a regular chat clears that
restriction; fixed-model application previews are unchanged.
The app's conversation-handler adapter enforces the same eligibility before
sending, regenerating, submitting an edit or activating a starter, including a
pending starter confirmation. Non-generating actions remain available. A new
project chat without a compatible selection cannot send even when its selector
is hidden; a rejected send preserves the draft and attachments.

For owner access revocation, pass `ProjectView.onRevokeAccess` and translate
`labels.revokeAccessLabel`. The pinned menu exposes
`PinnedProjectMenuAction.RevokeAccess` for the same owner permission when
`getPinnedProjectMenuActions(project, canRevokeAccess(project.id))` receives
confirmed recipient eligibility. Omitting the second argument hides revoke.
`useProjectRevokeAccess(client, project, handlers)` and
`useProjectShareRecipients(client)` come from `@epam/ai-dial-chat-hooks/project`.
Pass the same stable, already-configured `ProjectSharingClient` to both hooks;
success synchronizes recipient state only among menus using that client.
`handlers.onRevoked(project)` and `handlers.onError(project, requestId)` keep
notifications and dialog state outside the library.
`ProjectRevokeAccessConfirmation` from `@epam/ai-dial-projects` receives
`isOpen`, `projectName`, `isRevoking`, `onConfirm`, `onClose` and translated
`labels`. App adapters bind configured operations and translations.
Success preserves the owner's project, pins and route. Failure keeps the
confirmation available for retry. Recipients continue to use Remove from My List.

Use `ProjectView.onActionMenuOpenChange` to refresh host-owned action eligibility
when either responsive menu opens. DIAL Chat requests the share recipient count,
shows Revoke access only for a confirmed positive count (hidden initially, at zero,
and on lookup failure), and updates both mounted menus immediately after
successful revoke. Every menu open refreshes the count, including after re-sharing.

`useProjectConversations` preserves each chat's `updatedAt` in its
`ProjectConversationListDataItem` rows from `@epam/ai-dial-chat-hooks/project`,
including when a later title response omits it. The host formats that timestamp
into `ProjectConversationListItem.lastUsedText`, removing the raw timestamp
before passing the row into the UI library.
DIAL Chat uses its display locale and `Intl` formatters: now, minutes or hours
for updates today, calendar yesterday, and a short-month/day/year date for older
updates. Labels start with a locale-aware uppercase character (for example,
"Now" and "Yesterday"); numeric prefixes and the rest of the label stay unchanged.
`apps/chat/src/utils/project-chat-last-used.ts` owns that formatting;
`apps/chat/src/hooks/projects/useProjectChatLastUsedItems.ts` refreshes it once
a minute. The library owns the timestamp/actions swap on desktop hover, focus
or open menu, but no locale or clock. Below the desktop breakpoint the timestamp
is hidden and the menu remains available.
