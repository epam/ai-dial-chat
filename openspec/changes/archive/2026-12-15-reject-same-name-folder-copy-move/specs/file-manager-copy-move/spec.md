## ADDED Requirements

### Requirement: A copy or move never gives a folder its new parent's name

`onCopyFiles` and `onMoveToFiles` (`libs/chat-hooks/src/files/useDialFileMutations/useDialFileTransfer.ts`, re-exported by `useDialFileManager`) SHALL refuse a batch in which any folder item would end up directly inside a folder with the same name. For each item with `nodeType` `DialFileNodeType.FOLDER` whose `destinationUrl` differs from its `sourceUrl` (after trailing slashes are dropped), the guard compares the last segment of `destinationUrl` (the folder's final name) with the name of its destination parent folder, using `isSameAsParentFolderName` from `@epam/ai-dial-chat-shared` (trimmed, case-insensitive). A destination parent that is the section root (`/<rootLabel>`) has no name and SHALL never match. The guard reads the paths in the same virtual form `item.path` has, the form `getPathParentFolderName` reads.

When any item matches, the handler SHALL refuse the whole batch: it builds no DTO, calls neither `copyFiles`, `moveFiles` nor `renameFiles`, does not change `isCopying`, `isMoving` or `isRenaming`, invalidates no cache entry, and emits exactly one `onNotification({ variant: NotificationVariant.Error, reason: FileManagerNotificationReason.TransferSameAsParentFolder })`. The guard runs after the existing empty-batch and in-flight checks and before `prepareCopyItems` / `prepareMoveRenameItems`.

The app adapter (`apps/chat/src/components/DialFileManagerShell/file-manager-notification-adapter.ts`) SHALL translate `TransferSameAsParentFolder` to the existing `conversationPublish.sameAsParentFolderNameError` message, the text the create-folder and rename paths already show for the same rule. No translation key is added.

The guard SHALL NOT apply to a file item, nor to an item whose path does not change (`sourceUrl` equals `destinationUrl` after trailing-slash normalisation), such as a no-op rename of an existing `reports/reports`. A Duplicate or a rename that keeps the parent is checked like any other transfer, so `reports/x` to `reports/reports` is refused whichever caller sends it; the UI rename path is additionally validated by `onRenameValidate` (see `file-manager-rename-ui`). It checks only the folder being placed against its new direct parent; folders already nested inside a copied tree are not examined.

This guard is the execution-time counterpart of the destination panel's same-name reason (see `file-manager-folder-picker`). The panel disables a destination named like the source folder, so the guard rarely fires from it, but the guard judges the final destination name, which already carries a "keep both" rename from the conflict resolver: copying `reports` into `reports (1)`, which already holds a `reports`, and choosing Keep both yields `reports (1)/reports (1)` and is refused. It also covers cut-and-paste into a folder (`onMoveToFiles` is documented by the file manager package as fired on "cut-paste or rename") and any host that calls the controller directly.

**State ownership**: stateless; the guard is a pure helper beside the create/rename validators in `libs/chat-hooks/src/files/useDialFileMutations/file-name-validation.ts` and adds no state or context.

**Memoisation**: `onCopyFiles` and `onMoveToFiles` stay single `useCallback`s; the helper's only extra input, `rootLabel`, is already in their dependency lists.

**Observability**: none beyond the notification; no metric is emitted.

#### Scenario: Copying a folder into a same-named folder is refused

- **WHEN** `onCopyFiles` is called with one folder item whose `destinationUrl` is `/My files/reports/Reports/`
- **THEN** `copyFiles` is not called, no copy loader opens, and one Error notification with `TransferSameAsParentFolder` is emitted

#### Scenario: Moving a folder into a same-named folder is refused

- **WHEN** `onMoveToFiles` is called with one folder item moving from `/My files/q1/` to `/My files/reports/q1/q1/`
- **THEN** neither `moveFiles` nor `renameFiles` is called and one Error notification with `TransferSameAsParentFolder` is emitted

#### Scenario: The comparison ignores case and surrounding spaces

- **WHEN** the destination parent is named `reports` and the placed folder is named `Reports`
- **THEN** the batch is refused

#### Scenario: One conflicting folder refuses the whole batch

- **WHEN** a batch holds a conflicting folder and a folder that would be fine
- **THEN** no request is sent for either, and one notification is emitted

#### Scenario: A transfer into the section root is allowed

- **WHEN** a folder named like the root's display label is copied or moved into the section root
- **THEN** the guard does not refuse it and the request is sent as before

#### Scenario: A file named like its destination folder is allowed

- **WHEN** a file item named `reports` is copied or moved into the folder `/My files/reports/`
- **THEN** the guard does not refuse it

#### Scenario: A rename or copy within the parent to the parent's name is refused

- **WHEN** `onMoveToFiles` receives a folder rename `/My files/reports/x` to `/My files/reports/reports`, or `onCopyFiles` receives the same pair
- **THEN** no request is sent and one Error notification with `TransferSameAsParentFolder` is emitted

#### Scenario: A rename or Duplicate to another name is unaffected

- **WHEN** `onCopyFiles` receives a Duplicate `/My files/reports/x` to `/My files/reports/x copy`, or `onMoveToFiles` receives a rename to a name other than the parent's
- **THEN** the guard does not refuse it and the request is sent as before

#### Scenario: A keep-both name that matches the destination parent is refused

- **WHEN** `onCopyFiles` receives the folder `/My files/reports/` with a `destinationUrl` of `/My files/reports (1)/reports (1)/`, as Keep both produces for a destination `/My files/reports (1)/` that already holds `reports`
- **THEN** no request is sent and one Error notification with `TransferSameAsParentFolder` is emitted

#### Scenario: An unchanged path is not refused

- **WHEN** `onMoveToFiles` receives an existing `/My files/reports/reports` whose `sourceUrl` equals its `destinationUrl`
- **THEN** the guard does not refuse it and the request is sent as before

#### Scenario: A batch without a conflict behaves as before

- **WHEN** no folder in the batch would take its new parent's name
- **THEN** `copyFiles` / `moveFiles` / `renameFiles` are called, loaders open and success events are emitted exactly as specified elsewhere in this capability
