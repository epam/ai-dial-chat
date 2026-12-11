# skill-editor-decomposition Specification

## Purpose

Defines how `SkillEditor` in `libs/skill-editor` is split into lib-internal hooks under `libs/skill-editor/src/hooks/` and the `SkillInstructionsField` sub-component: which module owns each state group, which hook order and effect semantics the composition keeps, and that the public API, isolation and theming hold inside the internal modules.
## Requirements
### Requirement: SkillEditor composes focused lib-internal hooks

`SkillEditor` (`libs/skill-editor/src/components/SkillEditor/SkillEditor.tsx`) SHALL delegate each of its state groups to one hook in `libs/skill-editor/src/hooks/`, one hook per file, and SHALL keep only the composition and the render. Ownership SHALL be:

| Hook (in `libs/skill-editor/src/hooks/`) | Owns |
| --- | --- |
| `useSkillEditorValues` | the field values, `updateValues` and its `onValuesChange` call, the seeded `initialValues` and `files` baselines, the replaced-file flag and the upload-committed handler that sets it, the reseed effect and the dirty effect with its `onDirtyChange` call |
| `useSkillEditorRefinement` | the cross-field refinement lock, both `useTextRefinement` instances, `isRefining`, and the Cancel, Back and Submit handlers that reset or respect them |
| `useSkillEditorStyles` | every style derived from the `styles` prop and `SkillEditor`'s CSS-module classes: the typography defaults and child typography, the root and menu-icon CSS variables, the refinement classes, the dialog and upload colors and the `EntityEditor` styles |
| `useSkillFileTreeState` | the controlled-or-internal selected path and expanded paths, their change handlers, `revealFolder` and opening a path from the folder preview |
| `useSkillUploadDialog` | the upload dialog's open state with its open and close transitions, its request, the editor-surface drop zone, the commit wrapper that reveals the target folder, the existing file paths and the file-system pick |
| `useSkillFolderCreation` | the folder-name messages, the inline draft (`useDraftFolder`), the mobile Create folder dialog's parent path with its close transition and the Create folder click |
| `useSkillFileTreeItems` | the tree items with and without the draft, the selected node, the selected folder's entries, the tree click and node removal |
| `useSkillFileMenus` | the header Add items per pane, the per-node context menu items and the inline file Delete action |
| `useSkillMetadataFields` | the `MetadataForm` values, errors, labels, change handler and refinable Description renderer |

A hook SHALL return the transitions its caller needs rather than a raw state setter, and a fact one hook derives (such as the selected node) SHALL be passed to the hooks that need it rather than derived again. Each hook module SHALL export the hook plus a `Use…Options` and a `Use…Result` interface with JSDoc on the hook and on every field, so the lib's emitted declarations can name every type. `SkillEditor` SHALL contain at most one `useState` (the mobile Files accordion), and no `useRef`, `useMemo`, `useCallback`, `useEffect`, `useLayoutEffect` or `eslint-disable`.

#### Scenario: Component holds no state group of its own

- **WHEN** `libs/skill-editor/src/components/SkillEditor/SkillEditor.tsx` is searched for `useState`, `useRef`, `useMemo`, `useCallback`, `useEffect`, `useLayoutEffect` and `eslint-disable`
- **THEN** only the one `useState` for the mobile Files accordion is found

#### Scenario: Each hook names its types

- **WHEN** the lib's declarations are emitted with the spec or the lib TypeScript program
- **THEN** every hook module emits without TS2883 or TS4023, and its result type is the exported `Use…Result` interface

#### Scenario: Hooks expose no raw state setter

- **WHEN** the `Use…Result` interfaces in `libs/skill-editor/src/hooks/` are searched for `Dispatch<SetStateAction`
- **THEN** none is found

### Requirement: The Instructions block is a lib-internal sub-component

The Instructions field (the `TextRefinementField`, its fallback `Label`, the height-capped wrapper, the `Suspense` fallback, the lazily loaded Markdown editor and the error text) SHALL render through `SkillInstructionsField` in `libs/skill-editor/src/components/SkillInstructionsField/SkillInstructionsField.tsx`, with its props interface `SkillInstructionsFieldProps` in `libs/skill-editor/src/models/skill-instructions-field-props.ts`. The Markdown editor control SHALL be associated with the Instructions error text, and the editor SHALL fill the column down to its bottom padding without shrinking below a usable minimum height. This requirement does not prescribe which module calls `useControlErrorAssociation` and `useAvailableHeightCap`. The lazy loader SHALL remain a module-level `React.lazy` over `LazyMarkdownEditor()`.

The height cap SHALL attach to the Instructions editor wrapper whenever it renders, including when `SkillEditor` first commits while `isLoading` (edit mode) and renders the form later, and when the wrapper is replaced after another file was selected. `useAvailableHeightCap` (`libs/chat-shared/src/hooks/useAvailableHeightCap.ts`) SHALL return a callback ref that React attaches to and detaches from the wrapper on the wrapper's own lifecycle, independent of which component re-renders it.

#### Scenario: The error stays linked

- **WHEN** `SkillEditor` renders with `errors.instructions` set and the Markdown editor has loaded
- **THEN** the editor control's `aria-describedby` includes the error text's id and `aria-invalid` is `true`

#### Scenario: The cap attaches when the form appears after loading

- **WHEN** `SkillEditor` renders with `isLoading` and is then rerendered loaded
- **THEN** the Instructions editor wrapper carries the measured height cap

### Requirement: Effect and call order are preserved

`useSkillEditorValues` SHALL be the first hook `SkillEditor` calls, and its reseed effect SHALL be declared before its dirty effect; these SHALL remain the only passive effects `SkillEditor` and its hooks declare. Every hook SHALL be called before the `isLoading` and `hasLoadError` early returns.

#### Scenario: Switching between loading, loaded and error keeps hook order

- **WHEN** `SkillEditor` is rerendered from `isLoading` to loaded, to `hasLoadError`, and to loaded again
- **THEN** no hook-order error is raised, the seeded Name is shown each time the form is loaded, and editing it still calls `onValuesChange`

#### Scenario: Reseeding a dirty editor reports clean once

- **WHEN** the editor has reported `onDirtyChange(true)` and is rerendered with a new `initialValues` object and new `files`
- **THEN** `onDirtyChange` is called with `false` once and is not called with `true`

### Requirement: Reseeding is keyed on identity

The reseed effect in `useSkillEditorValues` SHALL depend on `[initialValues]` only, with its `eslint-disable-next-line react-hooks/exhaustive-deps` and its comment, and SHALL be the only `eslint-disable` in `SkillEditor.tsx`, the hooks and `SkillInstructionsField.tsx`. Only the reseed SHALL clear the replaced-file flag.

#### Scenario: One suppression

- **WHEN** `SkillEditor.tsx`, `SkillInstructionsField.tsx` and the hook files are searched for `eslint-disable`
- **THEN** exactly one is found, on the reseed effect in `useSkillEditorValues`

#### Scenario: Reseeding is keyed on identity

- **WHEN** the Name is edited and `SkillEditor` is rerendered first with the same `initialValues` object and then with a new object of equal content
- **THEN** the edit survives the first rerender and is replaced by the seeded name on the second

### Requirement: The decomposition stays internal

The internal hooks, their interfaces, `SkillInstructionsField` and `UploadRequest` (in `libs/skill-editor/src/models/skill-upload-request.ts`) SHALL NOT be exported from `libs/skill-editor/src/index.ts`. `SkillEditor.module.scss` and the vendor Markdown CSS SHALL be imported only from `SkillEditor.tsx`.

#### Scenario: Internal modules stay private

- **WHEN** `libs/skill-editor/src/index.ts` is searched for the internal hooks, `SkillInstructionsField` and `UploadRequest`
- **THEN** none is found

#### Scenario: Root color variables still apply

- **WHEN** `SkillEditor` renders with `styles.colors` setting `title`, `helperText`, `refineActionText`, `refineErrorText`, `filesCardBackground`, `filesCardBorder`, `folderRowBorder`, `folderRowHoverBackground` and `dropOverlayIcon`
- **THEN** the root element's `style` carries the matching `--se-*` variables, and without `styles` it carries none

### Requirement: Lib isolation and theming hold inside the internal modules

Every hook and `SkillInstructionsField` SHALL receive labels, colors, typography classes, callbacks and file actions from `SkillEditor` through options or props. They SHALL keep each `labels.x ?? '<English default>'` fallback and each `dial-*-text` default, SHALL NOT add a hard-coded color, typography class or user-visible string, and SHALL NOT import `react-i18next`, `i18next`, a module under `apps/`, `@epam/ai-dial-chat-hooks`, `@epam/ai-dial-chat-api-client`, routing or storage. Any CSS-module class a hook needs SHALL arrive as a parameter.

#### Scenario: No host knowledge in the internal modules

- **WHEN** the files in `libs/skill-editor/src/hooks/` and `libs/skill-editor/src/components/SkillInstructionsField/` are searched for `react-i18next`, `i18next`, `@epam/ai-dial-chat-hooks`, `@epam/ai-dial-chat-api-client`, `react-router` and `.module.scss`
- **THEN** none is found

#### Scenario: Typography default unchanged

- **WHEN** `SkillEditor` renders without `styles.typography.titleClassName`
- **THEN** the Files heading carries `dial-body-semi-text`, and with the override it carries the override instead

### Requirement: Component specs own the editor's behaviour

`SkillEditor`'s observable behaviour SHALL be covered by the specs in `libs/skill-editor/src/components/SkillEditor/tests/`. A spec in `libs/skill-editor/src/hooks/tests/` SHALL cover only logic the component specs cannot reach cheaply (such as the refinement lock, the reseed and dirty transitions or the controlled selection), not the label, color or typography mappings the component specs already assert.

#### Scenario: A controlled selection wins over a click

- **WHEN** `SkillEditor` renders with `selectedPath` `SKILL.md` and the user clicks `notes.md` in the tree
- **THEN** `onSelectedPathChange` is called with `notes.md` and the main heading stays `SKILL.md`

#### Scenario: A drop while the dialog is open is ignored

- **WHEN** the upload dialog was opened by dropping `a.md` on the editor surface and `b.md` is dropped on the surface again
- **THEN** only `a.md` is staged

