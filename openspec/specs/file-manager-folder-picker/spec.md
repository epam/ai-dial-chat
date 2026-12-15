# file-manager-folder-picker Specification

## Purpose

The destination-folder side panel opened from the Copy and Move actions.

## Requirements

### Requirement: Destination-folder panel opens from Copy/Move actions

Clicking a `DialFileManagerActions.Copy` or `.Move` action (grid row menu, tree row menu, or bulk actions toolbar — wherever the action is present per `file-manager-tabs`) SHALL open an end-edge destination panel: `FolderDestinationPanel` from `@epam/ai-dial-react-file-manager`, rendered by `FileManagerDestinationPanel` (`libs/chat-shared/src/file-manager/FileManagerDestinationPanel/FileManagerDestinationPanel.tsx`).

`DialFileManagerShell` (`libs/chat-shared/src/file-manager/DialFileManagerShell/DialFileManagerShell.tsx`, `@epam/ai-dial-chat-shared/file-manager`) SHALL pass `onDestinationRequest` to `DialFileManager`, keep the received `DialDestinationRequest` in state, and render the panel while it is set; it SHALL NOT pass `destinationPanelOptions`, which the package ignores once `onDestinationRequest` is set, nor `destinationFolderPopupOptions`. The built-in panel is not used because, with several sections enabled, it shows a virtual "All files" root and disables folder creation everywhere.

The panel SHALL show only the section the items come from: the root in `controller.items` whose first path segment matches the request's `sourceFolder`, or the first root when none matches. Its tree lists that root's folders; the committed destination starts at the source folder. `apps/chat/src/components/DialFileManagerShell/DialFileManagerShell.tsx` is a thin wrapper that passes the `useDialFileManager` result to the shell as `controller`.

Choosing or expanding a folder SHALL load its contents through `controller.onFolderPopupPathChange`; folders whose contents are not loaded keep `children` undefined so the tree does not show them as empty, and `controller.folderPopupLoadingPaths` marks the folders being fetched. Folder creation SHALL call `controller.onCreateFolder` with the new folder's full virtual path.

The panel SHALL use `FolderDestinationLayout.Inline`: one view with the affected items, the "Copy to folder" / "Move to folder" heading, the folder search and the folder tree, and a Cancel / Copy-or-Move footer. There is no separate destination row with a Change action and no Select step; picking a folder in the tree is the destination. Every affected item is listed in the summary row with its file or folder icon (`FileName` from `@epam/ai-dial-ui-kit`), in a scrollable list when there are many.

The panel SHALL load the folder it opens on when it mounts, and the Copy/Move button SHALL stay disabled until the committed destination's contents are loaded, so a confirm never carries a partial listing.

Confirming SHALL call `request.confirm(destinationFolder, destinationItems)` with the loaded items of the destination folder, so name conflicts are detected, and close the panel. Closing without confirming SHALL call `request.cancel()`.

#### Scenario: Copy action opens the panel in copy mode

- **WHEN** the user triggers the Copy action on one or more items
- **THEN** the destination panel opens over the file manager, showing the folder tree already loaded for the active tab

#### Scenario: Move action opens the panel in move mode

- **WHEN** the user triggers the Move action on one or more items
- **THEN** the destination panel opens in move mode over the same folder tree

---

### Requirement: Panel confirm dispatches to the already-wired copy/move handlers

Confirming a destination in the panel SHALL run name-conflict resolution and then invoke the same `onCopyFiles(items, destinationFolder)` / `onMoveToFiles(items, sourceFolder, destinationFolder)` callbacks already wired on `DialFileManagerShell` per [file-manager-copy-move](../file-manager-copy-move/spec.md) — no new callback prop is introduced by this capability.

#### Scenario: Confirming copy destination calls onCopyFiles

- **WHEN** the user selects a destination folder in copy mode and confirms
- **THEN** `onCopyFiles` is called with the copied items and the selected destination folder, and the BFF `/copy` flow proceeds exactly as specified in `file-manager-copy-move`

#### Scenario: Confirming move destination calls onMoveToFiles

- **WHEN** the user selects a destination folder in move mode and confirms
- **THEN** `onMoveToFiles` is called with the moved items, the source folder, and the selected destination folder, and (per `file-manager-copy-move`'s folder-equality partition) the cross-folder `/move` flow proceeds since the destination differs from the source

---

### Requirement: Panel text is translated via i18n

`DialFileManagerShell` SHALL give `FileManagerDestinationPanel` a `FileManagerDestinationPanelLabels` object (`libs/chat-shared/src/file-manager/labels.ts`) built from its host-supplied `labels` (`DialFileManagerShellLabels`):

| Panel label | Shell label |
| --- | --- |
| `getCopyTitle` | `getCopyDestinationTitle` |
| `getMoveTitle` | `getMoveDestinationTitle` |
| `copyHeading` | `copyDestinationHeading` |
| `moveHeading` | `moveDestinationHeading` |
| `copyButtonLabel` | `copyDestinationButton` |
| `moveButtonLabel` | `moveDestinationButton` |
| `sourceFolderTooltip` | `moveSourceDisabledTooltip` |
| `movedIntoItselfTooltip` | `movedIntoItselfTooltip` |
| `addFolderLabel` | `addFolderLabel` |

The shell calls no `useTranslation`; the hosts (`DialFileManagerPage`, `DialFileManagerModal`) resolve every label with `t()` and an enum key. The remaining panel text arrives as the optional `destinationPanelTexts` (`FileManagerDestinationPanelTexts`) of the shell labels: Cancel, the close name, the folder search and its empty state, the add sibling/child and cancel-creation actions, the four folder-name errors, the hidden-name notice, Retry, and `createFolderFailedMessage`. A field the host leaves unset keeps the package's English default. `apps/chat` builds the object with `getDestinationPanelTexts` (`apps/chat/src/utils/dial-file.ts`), reusing the existing publish-folder and button keys, so the panel is fully translated.

A rejected `onCreateFolder` SHALL be announced in the panel's assertive error slot with `createFolderFailedMessage` (English default `Failed to create the folder. Please try again.`), without selecting the new folder, and the message SHALL clear on the next creation attempt or folder pick.

#### Scenario: Panel shows translated button label

- **WHEN** the panel opens in copy mode
- **THEN** its primary button displays `t(ButtonsI18nKeys.Copy)`, and `t(ButtonsI18nKeys.Move)` in move mode

#### Scenario: Panel title follows the mode and the items

- **WHEN** the panel opens to move one file, one folder, or 3 items
- **THEN** its title is `t(DialFileManagerI18nKeys.MoveFileTitle)`, `MoveFolderTitle`, or `MoveItemsTitle` with `{ count: 3 }`

---

### Requirement: Copy and Move disable unusable destinations

For both Copy and Move, `FileManagerDestinationPanel` SHALL give `getDisabledReason` a reason for each destination the items cannot go to, evaluated in this order, the first match winning:

1. When a folder is among the items, that folder and its subfolders (`movedIntoItselfTooltip`).
2. The folder the items start from (`sourceFolderTooltip`, filled from `moveSourceDisabledTooltip`).
3. When a folder is among the items, a destination folder whose name equals the name of any such folder, compared after trimming surrounding spaces from the copied or moved folder's name and ignoring case (`sameAsParentTooltip`, from `destinationPanelTexts`). The comparison SHALL use `isSameAsParentFolderName` from `@epam/ai-dial-chat-shared`, the predicate the create-folder and rename checks use (see `file-manager-folder-creation`). The root of the section has no name and SHALL never match; a file among the items SHALL never match, even when its name equals the destination's.

A disabled destination disables the panel's Copy or Move button; one folder among the items that conflicts disables the destination for the whole batch. Every folder in the tree stays selectable, and the panel still opens on the source folder, so it opens with its Copy or Move button disabled until another folder is picked. Copying an item into its own folder is the Duplicate action (see `file-manager-duplicate`), not a destination of this panel. The BFF rejects an invalid move as a fallback (see `file-manager-copy-move`), and `onCopyFiles` / `onMoveToFiles` refuse a batch that would give a folder its new parent's name (see `file-manager-copy-move`).

`sameAsParentTooltip` is an optional field of `FileManagerDestinationPanelTexts` (`libs/chat-shared/src/file-manager/labels.ts`). A host that leaves it unset gets the English default `A folder cannot have the same name as its parent folder.`. `apps/chat` fills it in `getDestinationPanelTexts` (`apps/chat/src/utils/dial-file.ts`) with the existing key `conversationPublish.sameAsParentFolderNameError`, so no translation key is added and both hosts of the panel, `DialFileManagerPage` and `DialFileManagerModal`, pick it up unchanged.

The panel shows the same tooltips in both modes, so in copy mode the subtree reason still reads "A folder can't be moved into itself or its subfolders". The reason is exposed the way the kit exposes every `getDisabledReason` result: a tooltip on the row, `aria-describedby` on it, and an announcement of the committed destination's reason in the panel's main view. The text is direction-agnostic and takes no new layout.

`getDisabledReason` stays one `useCallback`; the folder names it compares come from a `useMemo` over `request.items`, so the callback is not rebuilt on every render.

#### Scenario: Move disables the source folder

- **WHEN** the user moves items that all live in `/My files/reports/`
- **THEN** the panel opens on that folder, which stays selectable in the tree, but Move is unavailable and the translated `moveSourceDisabledTooltip` explains why

#### Scenario: Move disables the moved folder and its subfolders

- **WHEN** the user moves the folder `/My files/reports/` and picks it or a folder inside it
- **THEN** Move is unavailable, with the translated `movedIntoItselfTooltip` shown

#### Scenario: Copy disables the source folder

- **WHEN** the user copies items that all live in `/My files/reports/`
- **THEN** the panel opens on that folder, which stays selectable in the tree, but Copy is unavailable and the translated `moveSourceDisabledTooltip` explains why

#### Scenario: Copy disables the copied folder and its subfolders

- **WHEN** the user copies the folder `/My files/reports/` and picks it or a folder inside it
- **THEN** Copy is unavailable, with the translated `movedIntoItselfTooltip` shown

#### Scenario: Picking another folder enables the action

- **WHEN** the panel is open on the source folder in copy or move mode and the user picks a folder outside the source folder, outside every affected folder, and not named like any copied or moved folder
- **THEN** the Copy or Move button becomes available once that folder's contents are loaded

#### Scenario: Copy disables a destination named like the copied folder

- **WHEN** the user copies the folder `/My files/other/Reports/` and picks `/My files/reports/`
- **THEN** Copy is unavailable, with the translated `sameAsParentTooltip` shown, and the same folder stays selectable in the tree

#### Scenario: Move disables a destination named like the moved folder

- **WHEN** the user moves the folder `/My files/q1/` and picks `/My files/reports/q1/`
- **THEN** Move is unavailable, with the translated `sameAsParentTooltip` shown

#### Scenario: The comparison ignores case and surrounding spaces of the copied folder's name

- **WHEN** the copied folder is named ` REPORTS ` and the destination folder is named `reports`
- **THEN** the destination is disabled with `sameAsParentTooltip`

#### Scenario: One conflicting folder disables the whole batch

- **WHEN** the user moves `/My files/a/` and `/My files/reports/` together and picks `/My files/x/reports/`
- **THEN** Move is unavailable for that destination, and picking `/My files/x/` makes it available again

#### Scenario: The section root is never a same-name destination

- **WHEN** the user copies a folder named like the section root's display label (for example `My files`) and picks the root
- **THEN** the destination is not disabled by `sameAsParentTooltip`

#### Scenario: A file with the destination's name is allowed

- **WHEN** the user copies the file `/My files/other/reports` and picks the folder `/My files/reports/`
- **THEN** the destination is not disabled by `sameAsParentTooltip`

#### Scenario: A host without the label keeps the English default

- **WHEN** a host renders the panel without `sameAsParentTooltip` and picks a same-name destination
- **THEN** the disabled reason reads `A folder cannot have the same name as its parent folder.`

---

### Requirement: Panel lists folders and keeps files for conflict detection

The panel's tree lists folders only. The application SHALL keep the browsed listings, files included, in the `DialFileManager.items` tree so the copy/move conflict resolver can detect destination-name collisions. Folders whose contents are not yet loaded are loaded when the user expands or selects them, as described above.

#### Scenario: Loaded destination can trigger conflict resolution

- **WHEN** the listing of `/My files/Folder1/` has loaded and contains `requirements.txt`
- **AND** the user confirms copying or moving an item named `requirements.txt` there
- **THEN** the conflict resolver shows the Replace/Duplicate decision before the copy/move handler runs

---

### Requirement: Add-folder inside the panel

The panel SHALL offer folder creation through `controller.onCreateFolder`, the callback already passed to the outer `DialFileManager`; no separate override is introduced. Name checks are the package panel's own. The button label is `addFolderLabel`.

#### Scenario: Add folder creates inside the chosen parent

- **WHEN** the user creates a folder under a node of the panel's tree
- **THEN** the folder is created inside that node, not inside the outer grid's current folder

---

### Requirement: i18n keys for the destination panel

The following keys SHALL exist in `apps/chat/src/i18n/locales/en.json` with matching members in `DialFileManagerI18nKeys` (`apps/chat/src/constants/i18n-keys/dial-file-manager.ts`):

| Key | English value |
| --- | --- |
| `dialFileManager.folderPickerAddFolderLabel` | `Add folder` |
| `dialFileManager.copyFileTitle` | `Copy file` |
| `dialFileManager.copyFolderTitle` | `Copy folder` |
| `dialFileManager.copyItemsTitle` | `Copy {{count}} items` |
| `dialFileManager.moveFileTitle` | `Move file` |
| `dialFileManager.moveFolderTitle` | `Move folder` |
| `dialFileManager.moveItemsTitle` | `Move {{count}} items` |
| `dialFileManager.copyDestinationHeading` | `Copy to folder` |
| `dialFileManager.moveDestinationHeading` | `Move to folder` |
| `dialFileManager.moveSourceDisabledTooltip` | `Unavailable for the original location. Please select another folder` |
| `dialFileManager.movedIntoItselfTooltip` | `A folder can't be moved into itself or its subfolders` |

The panel's buttons reuse `buttons.copy` (`Copy`) and `buttons.move` (`Move`). No raw string literal keys are passed to `t()` anywhere in this capability.

#### Scenario: All panel strings resolve through the enum

- **WHEN** any of the strings above is rendered
- **THEN** it is produced via `t(DialFileManagerI18nKeys.<Member>)`, never a raw string literal
