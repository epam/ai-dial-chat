# project-unpublish-flow Specification

## Purpose

Requesting removal of a published project from the project view page: the `ProjectView` Unpublish action in Publish's slot, the `libs/chat-hooks` decision of who may unpublish and from which folders, the app's confirmation dialog with a folder choice, the catalog unpublish request and its notifications, strings, RTL and accessibility.

## Requirements

### Requirement: ProjectView offers Unpublish in Publish's slot

`ProjectView` (`libs/projects/src/components/ProjectView/ProjectView.tsx`) SHALL accept an optional `onUnpublish?: () => void` prop (documented in `libs/projects/src/models/project-view-props.ts`) and an optional `ProjectViewLabels.unpublishLabel?: string`, defaulting to the lib's English `'Unpublish'`.

When `onUnpublish` is supplied, `ProjectView` SHALL render an Unpublish action in exactly the places Publish renders today:

- on desktop, a ⋮ `ActionMenu` item labelled `labels.unpublishLabel`, with `IconWorldOff` at `DIAL_ICON_SIZE.SM`, `stroke={DIAL_KIT_ICON_STROKE}` and `aria-hidden`; no standalone Unpublish header button;
- on mobile, the ⋮ `ActionMenu` item in Publish's position, right after Pin (key `unpublish`), with `IconWorldOff` at `DIAL_ICON_SIZE.SM`.

Publish and Unpublish SHALL be mutually exclusive: when `onUnpublish` is supplied, Publish SHALL NOT render, whatever `onPublish` is. The Unpublish item SHALL NOT use the `danger` treatment — it removes the published copy only, and the project itself is untouched.

The lib SHALL perform no request and SHALL know nothing about publish history, ownership, administrator status, entity types or endpoints; the host expresses all of that only by supplying or omitting `onUnpublish`. Read-only mode stays the host omitting callbacks: a host may pass `onUnpublish` while omitting `onEdit`, `onShare`, `onDelete` and `onPublish` (a public copy viewed by its publisher).

#### Scenario: Unpublish replaces Publish on desktop

- **GIVEN** `ProjectView` renders with both `onPublish` and `onUnpublish`
- **WHEN** the desktop ⋮ menu opens
- **THEN** Unpublish is a menu item, no standalone publication header button renders, and no Publish item renders

#### Scenario: Unpublish takes Publish's place in the mobile menu

- **GIVEN** `onUnpublish` is supplied on a mobile viewport
- **WHEN** the ⋮ menu opens
- **THEN** `Unpublish` follows Pin and precedes Edit and Share, with a non-danger treatment

#### Scenario: Host label overrides the default

- **GIVEN** `labels.unpublishLabel` is `'Retirer'`
- **THEN** the action is named `'Retirer'`

#### Scenario: No callback, no action

- **GIVEN** `onUnpublish` is omitted
- **THEN** no Unpublish control renders and Publish behaves as before

### Requirement: chat-hooks decides who is offered Unpublish

The decision SHALL live in `libs/chat-hooks` — the resolver in `libs/chat-hooks/src/catalog/unpublishable-folders.ts`, the hook in `libs/chat-hooks/src/catalog/useUnpublishableFolders/useUnpublishableFolders.ts` — exported from the root and `./catalog` entry points, because it is pure logic over DIAL Core publish data that every DIAL-Core-backed host needs as-is. It is generic over the catalog entity type, so the catalog flow can adopt it later. It lives under `./catalog` rather than `./project` so the `./project` entry point gains no `@epam/ai-dial-publish-panel` peer.

- `resolveUnpublishableFolders(client, target, isAdmin)` returns `Promise<string[][]>` and rejects when a request fails.
- `useUnpublishableFolders(client, target, isAdmin)` returns `{ isResolved, folders, refresh }`.
- `client` is `Pick<PublishApiClient, 'getCatalogPublishHistory' | 'getCatalogUnpublishAccess'>` (`createPublishApiClient`), passed in already configured and referentially stable; `target` is `{ entityType, entityId, isOwner } | null`.
- The lib constructs no client and reads no app context, i18n, auth or feature flag.

Decision table:

| Target | Lookup | Folders |
| --- | --- | --- |
| Own entity (`isOwner`, id not public) | `getCatalogPublishHistory(entityType, entityId)` mapped with `mapPublishHistoryEntryDto` | each live entry's `folderPath`, de-duplicated by joined path, history order (newest first) |
| Public copy (`isPublicCatalogEntityId(id)`), administrator | none | `[getPublicCatalogEntityFolderPath(id)]` |
| Public copy, non-administrator | `getCatalogUnpublishAccess(entityType, entityId)` | `[getPublicCatalogEntityFolderPath(id)]` when `canUnpublish`, else `[]` |
| Anything else (not owned, not public) | none | `[]` |

"Live" is what the BFF already returns: an `APPROVED` removal cancels the folder, a `PENDING` one does not (`resolvePublicationsForSource` in `apps/chat-api/src/publish/publication.util.ts`).

Resolution states of `useUnpublishableFolders`:

| State | `isResolved` | `folders` |
| --- | --- | --- |
| No target (`null`) | `false` | `[]` |
| No lookup needed (rows 2 and 4) | `true` once the effect runs, with no request | as in the table |
| Lookup in flight | `false` | `[]` |
| Resolved | `true` | as in the table |
| First lookup failed | `true` | `[]` — no notification is raised |
| `refresh()` failed for the same entity | `true` | unchanged — the folders already reported stay, so Unpublish does not flip back to Publish while the copy is live |

The lookup runs when the entity type, id, `isOwner`, `isAdmin` or `client` changes, inside `useEffect` with a cancelled flag so a response for a previous entity cannot land on the next one. `refresh()` re-runs it without clearing the folders already reported. `refresh` is `useCallback`-memoised and the result `useMemo`-memoised.

The server-side history (`publish-history:{bucket}:{entityType}:{entityId}`, 60 s) and unpublish-access (`unpublish-access:{bucket}:{entityType}:{entityId}`, 60 s) caches already exist in the BFF: the history cache in `PublicationReaderService` (`apps/chat-api/src/publish/publication-reader.service.ts`) and the unpublish-access cache in `PublishService`. The client adds no cache. The BFF drops the history entry on a successful publish/unpublish, which is when the host calls `refresh()`.

The app adapter `useProjectUnpublish` (`apps/chat/src/hooks/projects/useProjectUnpublish.ts`) SHALL call `useUnpublishableFolders(publishApiClient, { entityType: Project, entityId: project.id, isOwner: false }, isAdmin)`, with `publishApiClient` exported from `apps/chat/src/server-api/publish.api.ts` and `isAdmin` from `useUser().user?.isAdmin` (`apps/chat/src/context/auth/UserContext.tsx`). It exposes the result as `isPublishStateResolved`, `publishedFolders` and `refreshPublishState`, and owns only the confirmation dialog state, the unpublish request and its notifications. `isOwner` is always `false` here, whatever `project.canManage` says: a personal project can be published any number of times, to different folders or under different versions, so it never offers Unpublish; DIAL Chat also omits Publish while unsupported. Unpublish belongs to the published copy (a public id), for an administrator or the user the BFF confirms published it. No context is introduced; the state is page-local. Its `requestUnpublish` and confirm/close handlers are `useCallback`-memoised and its result `useMemo`-memoised.

#### Scenario: Owner of a published entity (generic hook)

- **GIVEN** `isOwner: true` and history resolves to one entry in `Organization/Data`
- **THEN** `folders` is `[['Organization', 'Data']]` and `isResolved` is `true`

#### Scenario: Owner of an unpublished project

- **GIVEN** `isOwner: true` and history resolves to `[]`
- **THEN** `folders` is `[]`

#### Scenario: Administrator on a public copy

- **GIVEN** `isAdmin: true` and the id is `projects/public/Data/Sales`
- **THEN** `folders` is `[['Data']]` without any request

#### Scenario: Publisher on a public copy

- **GIVEN** `isAdmin: false` and `getCatalogUnpublishAccess` answers `canUnpublish: true`
- **THEN** `folders` holds the copy's folder

#### Scenario: Other user on a public copy

- **GIVEN** `isAdmin: false` and `canUnpublish: false`
- **THEN** `folders` is `[]`

#### Scenario: Entity the caller does not own

- **GIVEN** an entity the caller does not own (`isOwner: false`, not public)
- **THEN** no request is issued and `folders` is `[]`

#### Scenario: Failed lookup settles silently

- **GIVEN** the history request rejects
- **THEN** `isResolved` is `true`, `folders` is `[]`, and no notification is shown

#### Scenario: A failed refresh keeps the folders

- **GIVEN** the folders resolved to `[['Organization', 'Data']]`
- **WHEN** `refresh()` runs and the lookup rejects
- **THEN** `isResolved` stays `true` and `folders` is still `[['Organization', 'Data']]`

#### Scenario: Switching entities discards the previous response

- **WHEN** the entity id changes while the previous lookup is in flight
- **THEN** the previous response is ignored and the new entity's lookup decides `folders`

### Requirement: ProjectViewPage offers eligible Unpublish while publishing is unsupported

`ProjectViewPage` (`apps/chat/src/pages/ProjectViewPage/ProjectViewPage.tsx`) SHALL derive the callbacks from `useProjectUnpublish`:

| Condition | `onPublish` | `onUnpublish` |
| --- | --- | --- |
| `!isPublishStateResolved` | omitted | omitted |
| resolved, `publishedFolders.length > 0` | omitted | `requestUnpublish` |
| resolved, no folders, `canManage` | omitted | omitted |
| resolved, no folders, `!canManage` | omitted | omitted |

DIAL Chat SHALL omit Publish at both entry points until supported. Eligible Unpublish SHALL appear in the project page's menu only after the folder lookup settles. Reusable Publish support is unchanged, but there is no page publish-panel state or import.

After an unpublish request that leaves a published copy live, the existing flow refreshes publish state so the menu retains Unpublish until removal is approved. Personal projects remain distinct from their published copies; they offer neither unsupported Publish nor public-copy Unpublish.

#### Scenario: Personal project that has a published copy offers neither publication action

- **GIVEN** the owner opens their personal project (not a public id) that is also published
- **THEN** no publish-history request is made, and neither Publish nor Unpublish renders

#### Scenario: Personal project that has a published copy keeps Publish

- **GIVEN** a reusable host outside DIAL Chat supports publishing and supplies
  `ProjectView.onPublish` for a personal project that also has a published copy
- **WHEN** the host opens that project's actions menu
- **THEN** the reusable view keeps Publish available in the menu; this does not
  enable the unsupported Publish entry points in DIAL Chat

#### Scenario: Published copy offers Unpublish

- **GIVEN** a public copy opened by an administrator, or by the user the BFF confirms published it
- **THEN** Unpublish renders once the lookup resolves, and neither it nor Publish rendered before

#### Scenario: Recipient of a share sees neither

- **GIVEN** a project shared with edit access (`canEdit: true`, `canManage: false`)
- **THEN** neither Publish nor Unpublish renders

### Requirement: Project unpublish confirms in a dialog with a folder choice

Selecting Unpublish SHALL open `UnpublishConfirmationDialog` (`libs/publish-panel/src/components/UnpublishConfirmationDialog/UnpublishConfirmationDialog.tsx`), a new `@epam/ai-dial-publish-panel` component that renders `ConfirmationDialog` (`@epam/ai-dial-chat-shared`) with `variant={ConfirmationPopupVariant.Danger}` and, when there are several folders, a kit `RadioGroup` — the body `ConversationPanelOverlays.tsx` renders inline today, lifted into one component.

Props: `isOpen`, `name`, `folders: string[]` (joined paths), `selectedFolder: string | null`, `onSelectedFolderChange`, `isLoading`, `labels` (`UnpublishConfirmationDialogLabels`), `optionClassName`, `colors`, `onConfirm`, `onClose`. A folder is labelled by its last segment, and the public root (`''`) by `labels.rootFolderLabel`. The app fills `labels` through `useUnpublishConfirmationLabels`: the confirm and cancel labels are `t(ButtonsI18nKeys.Unpublish)` and `t(ButtonsI18nKeys.Cancel)`, and the root folder is `t(BasicI18nKeys.Organization)`.

Body rules, identical to the conversation flow:

- **One folder** — `confirmMessage(name, folder)`; confirm enabled immediately.
- **Several folders** — `selectFolderMessage(name)` and the folders as a single-select `RadioGroup` named `folderGroupAriaLabel`, none preselected; confirm disabled until one is picked.

Selecting a folder issues no request. The selection is cleared on cancel, on close and after confirm. While the request runs, confirm and cancel stay rendered and disabled, Escape and outside click are blocked, and `loadingStatusLabel` is announced through the footer's polite live region.

The conversation panel SHALL render the same component with its existing `conversationUnpublish.*` strings, with no change to its behaviour (see `conversation-unpublish-flow`).

The project page passes:

| Slot | Key |
| --- | --- |
| `title` | `projects.unpublish.confirmTitle` — "Unpublish project?" |
| `confirmMessage` | `projects.unpublish.confirmMessage` — "Unpublish \"{{name}}\" from \"{{folder}}\"? The request is submitted for admin approval." |
| `selectFolderMessage` | `projects.unpublish.selectFolderMessage` — "Choose which folder to unpublish \"{{name}}\" from. The request is submitted for admin approval." |
| `folderGroupAriaLabel` | `projects.unpublish.folderGroupAriaLabel` — "Published folders" |
| `loadingStatusLabel` | `projects.unpublish.requestingStatus` — "Requesting unpublish…" |

#### Scenario: Single folder confirms directly

- **GIVEN** the project is published to one folder
- **THEN** the dialog names that folder and confirm is enabled

#### Scenario: Several folders require a choice

- **GIVEN** the project is published to two folders
- **THEN** both render as radio options, none selected, and confirm is disabled until one is chosen

#### Scenario: Cancelling issues no request

- **WHEN** the user presses Escape or Cancel
- **THEN** the dialog closes, no request is issued, and the selection is discarded

#### Scenario: Conversation dialog is unchanged

- **WHEN** a conversation's Unpublish is confirmed through the shared component
- **THEN** its title, messages, folder group and loading status are the existing `conversationUnpublish.*` strings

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

### Requirement: Strings, RTL, accessibility and gating for project unpublish

All app strings SHALL come from `t()` with keys declared in `apps/chat/src/constants/translation-keys.ts`; `ProjectsI18nKeys` gains `UnpublishConfirmTitle`, `UnpublishConfirmMessage`, `UnpublishSelectFolderMessage`, `UnpublishFolderGroupAriaLabel` and `UnpublishRequestingStatus` for the `projects.unpublish.*` keys above. `useProjectViewLabels` (`apps/chat/src/hooks/projects/useProjectViewLabels.ts`) fills `unpublishLabel` with `t(ButtonsI18nKeys.Unpublish)`. The lib keeps its English default and imports no i18n.

**RTL:** the new surfaces use logical utilities only; `IconWorldOff` is conceptual and SHALL NOT be mirrored. The dialog and radio group inherit `dir` from `<html>`.

**Accessibility:** the desktop Unpublish button is named by its visible label (no `aria-label`); the menu item is keyboard-operable through the kit `ActionMenu`; the radio group has an accessible name and arrow-key navigation; the in-flight state is announced politely.

**Gating:** the action lives on the project view page, so it inherits the `projectsEnabled` feature flag; no new `ENABLED_FEATURES` key is added. Authorization is enforced by the BFF (`PublishService.canUnpublish`); the UI gate only keeps an action the caller cannot complete out of the header.

**Observability:** no new telemetry; the BFF already logs refused and submitted unpublish requests.

#### Scenario: Arabic locale mirrors the dialog but not the icon

- **WHEN** the UI language is Arabic and the dialog is open
- **THEN** the dialog content and footer mirror, and `IconWorldOff` is not flipped

#### Scenario: Flag off hides the page

- **GIVEN** `projectsEnabled` is off
- **THEN** the project view page, and with it the Unpublish action, is not reachable

### Requirement: Project approvers see direct unpublish copy

`ProjectViewPage` (`apps/chat/src/pages/ProjectViewPage/ProjectViewPage.tsx`) SHALL pass `UnpublishConfirmationDialog` the direct labels when the caller may approve in every folder the dialog lists, and the mixed select-folder message when only in some of several. It uses the same `useUnpublishDialogLabels` as the conversation flow, which activates `useUnpublishDirectCheck` while the dialog is open with `shouldRefreshOnOpen: true`. Otherwise it passes today's labels.

The direct copy and status are the shared `publish.unpublishConfirmMessageDirect`, `publish.unpublishSelectFolderMessageDirect`, `publish.unpublishSelectFolderMessageMixed` and `publish.unpublishingStatus` keys (see `conversation-unpublish-flow`); the project flow adds none of its own.

Direction, accessibility and gating are unchanged: the same dialog, the same polite status region, the same feature flag.

#### Scenario: Approver inside an org unit sees the direct copy
- **GIVEN** the caller approves publications in the org unit that owns the project's folder
- **WHEN** the project unpublish dialog opens
- **THEN** the message does not mention admin approval

#### Scenario: Administrator outside every org unit keeps the request copy
- **GIVEN** the caller is an administrator and the project's folder lies under no org unit
- **WHEN** the dialog opens
- **THEN** the message ends with "The request is submitted for admin approval."

#### Scenario: A non-approver keeps the request copy
- **GIVEN** the caller is the publisher and approves no publications
- **WHEN** the dialog opens
- **THEN** the message ends with "The request is submitted for admin approval."
