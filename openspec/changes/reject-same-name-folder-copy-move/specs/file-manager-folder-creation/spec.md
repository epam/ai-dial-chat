## ADDED Requirements

### Requirement: A folder cannot take its parent folder's name

A folder's name SHALL NOT equal the name of the folder that directly holds it, compared after trimming surrounding spaces and ignoring case. The comparison is the pure function `isSameAsParentFolderName(name: string, parentName?: string): boolean`, exported from `@epam/ai-dial-chat-shared` (`libs/chat-shared/src/file-manager/path.ts`); it returns `false` when `parentName` is omitted. Every place that enforces the rule calls it, so the rule cannot drift between them: the create-folder and rename validators in `libs/chat-hooks/src/files/useDialFileMutations/file-name-validation.ts`, the Copy/Move destination panel (see `file-manager-folder-picker`) and the copy/move guard (see `file-manager-copy-move`).

The listing root has no folder name: its display label (for example "My files") is not a folder, so no parent name is passed for it and a folder named like the label is allowed at the root. A real subfolder named like the label counts as a parent.

**Create** (`onCreateFolderValidate`): the check is rule 6, after the duplicate-sibling rule, and returns `{ reason: FileNameValidationErrorReason.SameAsParent }`. `onCreateFolder` re-runs it, like every other rule, before calling the BFF.

**Rename** (`onRenameValidate`): the check applies to a folder only, and only when its name changes, so a folder that already shares its parent's name stays renamable to itself. It runs after the duplicate-sibling rule.

`apps/chat` maps `SameAsParent` in `buildValidationErrorMessage` (`apps/chat/src/components/DialFileManagerShell/file-manager-notification-adapter.ts`) to `conversationPublish.sameAsParentFolderNameError` ("A folder cannot have the same name as its parent folder."), the wording the publish and save panels already use; creation and rename share it and no key is added.

#### Scenario: Creating a folder named like its parent is rejected

- **WHEN** the user creates a folder named `reports` inside `reports`
- **THEN** `onCreateFolderValidate` returns `SameAsParent`, the inline error shows the message, and `onCreateFolder` does not call the BFF

#### Scenario: The comparison ignores case and surrounding spaces

- **WHEN** the user creates ` Reports ` inside `reports`
- **THEN** `onCreateFolderValidate` returns `SameAsParent`

#### Scenario: A grandparent's name is allowed

- **WHEN** the user creates `reports` inside `reports/archive`
- **THEN** no `SameAsParent` error is returned

#### Scenario: The root is exempt

- **WHEN** the user creates a folder named like the root's display label directly in the root
- **THEN** no `SameAsParent` error is returned

#### Scenario: Renaming a folder to its parent's name is rejected

- **WHEN** the user renames the folder `reports/archive` to `reports`
- **THEN** `onRenameValidate` returns `SameAsParent`

#### Scenario: A folder that already shares its parent's name can keep it

- **WHEN** `onRenameValidate` is called for the folder `reports/reports` with its current name
- **THEN** no `SameAsParent` error is returned

#### Scenario: A duplicate sibling is reported before the parent-name rule

- **WHEN** the name both duplicates a sibling and equals the parent's name
- **THEN** the returned reason is `DuplicateName`
