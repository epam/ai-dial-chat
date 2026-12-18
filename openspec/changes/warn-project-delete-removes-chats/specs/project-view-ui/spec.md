# Spec Delta

## MODIFIED Requirements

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
