# Spec Delta

## ADDED Requirements

### Requirement: Project approvers see direct unpublish copy

`ProjectViewPage` (`apps/chat/src/pages/ProjectViewPage/ProjectViewPage.tsx`) SHALL pass `UnpublishConfirmationDialog` the direct labels when the caller may approve in every folder the dialog lists. It uses the same `useUnpublishDirectCheck` and `useUnpublishConfirmationLabels` as the conversation flow, active while the dialog is open and with `shouldRefreshOnOpen: true`. Otherwise it passes today's labels.

New `en.json` keys, with `ProjectsI18nKeys` members; the status reuses `publish.unpublishingStatus`:

| Key | English |
| --- | --- |
| `projects.unpublish.confirmMessageDirect` | Unpublish "{{name}}" from "{{folder}}"? It is removed for everyone right away. |
| `projects.unpublish.selectFolderMessageDirect` | Choose which folder to unpublish "{{name}}" from. |

Direction, accessibility and gating are unchanged: the same dialog, the same polite status region, the same feature flag.

#### Scenario: Administrator sees the direct copy
- **GIVEN** `isAdmin` is `true`
- **WHEN** the project unpublish dialog opens
- **THEN** the message does not mention admin approval

#### Scenario: A non-approver keeps the request copy
- **GIVEN** the caller is the publisher and approves no publications
- **WHEN** the dialog opens
- **THEN** the message ends with "The request is submitted for admin approval."

## MODIFIED Requirements

### Requirement: Project unpublish calls the BFF and reports a pending request

Confirming SHALL call `unpublishCatalogEntity(CatalogPublishEntityType.Project, project.id, { folderPath })` (`apps/chat/src/server-api/publish.api.ts`, the positional wrapper from `createPublishApiClient`), where `folderPath` is the selected folder (or the only one) joined with `/` — `''` for the public root, which SHALL be sent rather than treated as "no folder". No `version` is sent: a project is unversioned.

Example request (a public copy, one folder):

```http
POST /api/v1/catalog/project/projects%2Fpublic%2FData%2FSales/unpublish
{ "folderPath": "Data" }
```

On success with `outcome: "requested"`, or with no `outcome`, the dialog closes and exactly one notification is raised: `notifyOperationSuccess(NotifiableEntity.Project, EntityOperation.UnpublishRequested, { name, folder: getPublishFolderLabel(folderPath, t) })`, using new entries in `apps/chat/src/utils/entity-notification.ts`. The hook then calls its own `refreshPublishState()`; because a pending removal keeps the folder live, Unpublish stays until an administrator approves.

On success with `outcome: "removed"` the dialog closes, exactly one success notification is raised with `t(PublishI18nKeys.UnpublishedTitle)` and `t(PublishI18nKeys.UnpublishedMessage, { name, folder })`, and the page navigates to `ROUTES.Projects` with `replace: true`, as `useProjectActions` does after Delete, because the public copy the page shows no longer exists.

On failure the dialog closes and `usePublishErrorNotification` (`apps/chat/src/hooks/publish/usePublishErrorNotification.ts`) raises the error with `EntityOperation.UnpublishRequested`, reusing its status, message, trace-id and offline handling — including the BFF's 403 for a caller who is neither publisher nor administrator. No new error copy is introduced.

For `requested` the project itself is not refreshed and the page does not navigate: nothing about the caller's project changed.

New `en.json` keys, with `EntityNotificationsI18nKeys` members:

| Key | Member | English |
| --- | --- | --- |
| `entityNotifications.project.unpublishRequestedTitle` | `ProjectUnpublishRequestedTitle` | Project unpublish requested |
| `entityNotifications.project.unpublishRequested` | `ProjectUnpublishRequested` | Unpublish request for project "{{name}}" was submitted for folder "{{folder}}". It will be removed once an admin approves it. |

#### Scenario: Confirming issues the request

- **WHEN** an administrator, or the publisher the BFF confirms, confirms unpublish on the public copy `projects/public/Data/q4`
- **THEN** `unpublishCatalogEntity` is called with `Project`, that id and `{ folderPath: 'Data' }`

#### Scenario: Root-folder publication is unpublished

- **GIVEN** the public copy sits at the public root
- **WHEN** the user confirms
- **THEN** the request is sent with `folderPath: ''`

#### Scenario: Success reports a pending request

- **WHEN** the request resolves with `outcome: "requested"`
- **THEN** one "Project unpublish requested" notification is shown and the project view stays open

#### Scenario: Failure reuses the shared publish error notification

- **WHEN** the request rejects with 403
- **THEN** the shared publish error notification is shown and no success notification is raised

#### Scenario: A removal leaves the page

- **WHEN** the request resolves with `outcome: "removed"`
- **THEN** one "Unpublished" notification is shown and the page replaces itself with the projects list
