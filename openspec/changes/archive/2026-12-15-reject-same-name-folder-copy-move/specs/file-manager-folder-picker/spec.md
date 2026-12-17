## MODIFIED Requirements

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
