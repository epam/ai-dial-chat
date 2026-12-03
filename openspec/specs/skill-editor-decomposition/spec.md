# skill-editor-decomposition Specification

## Purpose

Defines how `SkillEditor` in `libs/skill-editor` is split into lib-internal hooks under `libs/skill-editor/src/hooks/` and the `SkillInstructionsField` sub-component: which module owns each state group, which hook order and effect semantics the split keeps, that the public API and built styles do not change, and the characterization tests that pin the editor's behaviour.

## Requirements
### Requirement: SkillEditor composes focused lib-internal hooks

`SkillEditor` (`libs/skill-editor/src/components/SkillEditor/SkillEditor.tsx`) SHALL delegate each of its state groups to one hook in `libs/skill-editor/src/hooks/`, one hook per file, and SHALL keep only the composition and the render. Ownership SHALL be:

| Hook (the new file in `libs/skill-editor/src/hooks/`) | Owns |
| --- | --- |
| `useSkillEditorValues` | the field values, `updateValues` and its `onValuesChange` call, the seeded `initialValues` and `files` baselines, the replaced-file flag, the reseed effect and the dirty effect with its `onDirtyChange` call |
| `useSkillEditorRefinement` | the cross-field refinement lock, both `useTextRefinement` instances, `isRefining`, and the Cancel, Back and Submit handlers that reset or respect them |
| `useSkillEditorStyles` | the typography defaults, the root and menu-icon CSS variables, the dialog colors and the `EntityEditor` styles derived from the `styles` prop |
| `useSkillFileTreeState` | the controlled-or-internal selected path and expanded paths, their change handlers, `revealFolder` and opening a path from the folder preview |
| `useSkillUploadDialog` | the upload dialog's open state and request, the editor-surface drop zone, the commit wrapper that reveals the target folder, the existing file paths and the file-system pick |
| `useSkillFolderCreation` | the folder-name messages, the inline draft (`useDraftFolder`), the mobile Create folder dialog's parent path and the Create folder click |
| `useSkillFileTreeItems` | the tree items with and without the draft, the selected node, the selected folder's entries, the tree click and node removal |
| `useSkillFileMenus` | the header Add items per pane, the per-node context menu items and the inline file Delete action |
| `useSkillMetadataFields` | the `MetadataForm` values, errors, labels, change handler and refinable Description renderer |

Each hook module SHALL export the hook plus a `Use…Options` and a `Use…Result` interface with JSDoc on the hook and on every field, so the lib's emitted declarations can name every type. `SkillEditor` SHALL contain at most one `useState` (the mobile Files accordion), and no `useRef`, `useMemo`, `useCallback`, `useEffect`, `useLayoutEffect` or `eslint-disable`.

#### Scenario: Component holds no state group of its own

- **WHEN** `libs/skill-editor/src/components/SkillEditor/SkillEditor.tsx` is searched for `useState`, `useRef`, `useMemo`, `useCallback`, `useEffect`, `useLayoutEffect` and `eslint-disable`
- **THEN** only the one `useState` for the mobile Files accordion is found

#### Scenario: Each hook names its types

- **WHEN** the lib's declarations are emitted with the spec or the lib TypeScript program
- **THEN** every new hook module emits without TS2883 or TS4023, and its result type is the exported `Use…Result` interface

### Requirement: The Instructions block is a lib-internal sub-component

The Instructions field (the `TextRefinementField`, its fallback `Label`, the height-capped wrapper, the `Suspense` fallback, the lazily loaded Markdown editor and the error text) SHALL render through `SkillInstructionsField` in `libs/skill-editor/src/components/SkillInstructionsField/SkillInstructionsField.tsx`, with its props interface `SkillInstructionsFieldProps` in `libs/skill-editor/src/models/skill-instructions-field-props.ts`. `SkillEditor` SHALL keep the `useId` calls for the field and error ids, `useControlErrorAssociation` and `useAvailableHeightCap`, and SHALL pass the ids and the cap ref down, so the error association runs on `SkillEditor`'s renders and the height cap attaches on `SkillEditor`'s first commit, as before. The lazy loader SHALL remain a module-level `React.lazy` over `LazyMarkdownEditor()`.

#### Scenario: The cap and association stay with the parent

- **WHEN** `SkillInstructionsField.tsx` is searched for `useAvailableHeightCap`, `useControlErrorAssociation` and `useId`
- **THEN** none is found, and `SkillEditor.tsx` calls all three

#### Scenario: The error stays linked

- **WHEN** `SkillEditor` renders with `errors.instructions` set and the Markdown editor has loaded
- **THEN** the editor control's `aria-describedby` includes the error text's id and `aria-invalid` is `true`, as before the split

### Requirement: Effect and call order are preserved

`useSkillEditorValues` SHALL be the first hook `SkillEditor` calls, and its reseed effect SHALL be declared before its dirty effect; these SHALL remain the only passive effects `SkillEditor` and its hooks declare. `useControlErrorAssociation`, `useAvailableHeightCap` and `useSkillEditorRefinement` SHALL be called in that order, so their layout effects keep their order. Every hook SHALL be called before the `isLoading` and `hasLoadError` early returns.

#### Scenario: Switching between loading, loaded and error keeps hook order

- **WHEN** `SkillEditor` is rerendered from `isLoading` to loaded, to `hasLoadError`, and to loaded again
- **THEN** no hook-order error is raised, the seeded Name is shown each time the form is loaded, and editing it still calls `onValuesChange`

#### Scenario: Reseeding a dirty editor reports clean once

- **WHEN** the editor has reported `onDirtyChange(true)` and is rerendered with a new `initialValues` object and new `files`
- **THEN** `onDirtyChange` is called with `false` once and is not called with `true`

### Requirement: The reseed suppression moves unchanged

The reseed effect SHALL move into `useSkillEditorValues` with its dependency array `[initialValues]`, its `eslint-disable-next-line react-hooks/exhaustive-deps` and its comment unchanged. The split SHALL NOT add any other `eslint-disable` in `SkillEditor.tsx`, the new hooks or `SkillInstructionsField.tsx`.

#### Scenario: One suppression across the split

- **WHEN** `SkillEditor.tsx`, `SkillInstructionsField.tsx` and the new hook files are searched for `eslint-disable`
- **THEN** exactly one is found, on the reseed effect in `useSkillEditorValues`

#### Scenario: Reseeding is keyed on identity

- **WHEN** the Name is edited and `SkillEditor` is rerendered first with the same `initialValues` object and then with a new object of equal content
- **THEN** the edit survives the first rerender and is replaced by the seeded name on the second

### Requirement: The public API and stylesheet are unchanged

The split SHALL NOT change `libs/skill-editor/src/index.ts`, `SkillEditorProps` or any type it reaches, `SKILL_EDITOR_CLASS` in `libs/skill-editor/src/constants/public-class-names.ts`, `libs/skill-editor/src/components/SkillEditor/SkillEditor.module.scss`, the `./styles.css` export or `libs/skill-editor/README.md`. The new hooks, their interfaces, `SkillInstructionsField` and `UploadRequest` (in `libs/skill-editor/src/models/skill-upload-request.ts`) SHALL NOT be exported from `src/index.ts`. `SkillEditor.module.scss` and the vendor Markdown CSS SHALL be imported only from `SkillEditor.tsx`, so a `vite build` of the lib SHALL produce a `dist/index.css` and `dist/index.d.ts` byte-identical to the build before the split.

#### Scenario: Build output matches the baseline

- **WHEN** the lib is built with `vite build` before and after the split
- **THEN** `dist/index.css`, `dist/index.d.ts` and `dist/components/SkillEditor/SkillEditor.d.ts` are identical

#### Scenario: Root color variables still apply

- **WHEN** `SkillEditor` renders with `styles.colors` setting `title`, `helperText`, `refineActionText`, `refineErrorText`, `filesCardBackground`, `filesCardBorder`, `folderRowBorder`, `folderRowHoverBackground` and `dropOverlayIcon`
- **THEN** the root element's `style` carries the matching `--se-*` variables, and without `styles` it carries none

### Requirement: Lib isolation and theming hold inside the new modules

Every new hook and `SkillInstructionsField` SHALL receive labels, colors, typography classes, callbacks and file actions from `SkillEditor` through options or props. They SHALL keep each `labels.x ?? '<English default>'` fallback and each `dial-*-text` default exactly as moved, SHALL NOT add a hard-coded color, typography class or user-visible string, and SHALL NOT import `react-i18next`, `i18next`, a module under `apps/`, `@epam/ai-dial-chat-hooks`, `@epam/ai-dial-chat-api-client`, routing or storage. Any CSS-module class a hook needs SHALL arrive as a parameter.

#### Scenario: No host knowledge in the new modules

- **WHEN** the new files in `libs/skill-editor/src/hooks/` and `libs/skill-editor/src/components/SkillInstructionsField/` are searched for `react-i18next`, `i18next`, `@epam/ai-dial-chat-hooks`, `@epam/ai-dial-chat-api-client`, `react-router` and `.module.scss`
- **THEN** none is found

#### Scenario: Typography default unchanged

- **WHEN** `SkillEditor` renders without `styles.typography.titleClassName`
- **THEN** the Files heading carries `dial-body-semi-text`, and with the override it carries the override instead

### Requirement: Characterization tests pin the behaviour before code moves

Before any group moves, `libs/skill-editor/src/components/SkillEditor/tests/SkillEditor.spec.tsx`, `libs/skill-editor/src/components/SkillEditor/tests/SkillEditorFiles.spec.tsx` and `libs/skill-editor/src/components/SkillEditor/tests/SkillEditorRefinement.spec.tsx` SHALL gain the characterization cases listed in this change's design (D9), passing against the unchanged component. After that slice the three specs SHALL NOT be edited, and their test counts SHALL stay as recorded in that slice after every later slice. Each new hook SHALL have a spec in `libs/skill-editor/src/hooks/tests/` and `SkillInstructionsField` SHALL have one in its `tests/` folder. Any non-spec file added under a `tests/` folder SHALL be excluded from `libs/skill-editor/tsconfig.lib.json` and from `@nx/dependency-checks` in `libs/skill-editor/eslint.config.mjs` in the same change.

#### Scenario: Guard specs stay frozen

- **WHEN** the diff from the characterization commit to the last slice is taken over `libs/skill-editor/src/components/SkillEditor/tests`
- **THEN** it is empty and the three specs report the recorded counts

#### Scenario: A controlled selection wins over a click

- **WHEN** `SkillEditor` renders with `selectedPath` `SKILL.md` and the user clicks `notes.md` in the tree
- **THEN** `onSelectedPathChange` is called with `notes.md` and the main heading stays `SKILL.md`

#### Scenario: A drop while the dialog is open is ignored

- **WHEN** the upload dialog was opened by dropping `a.md` on the editor surface and `b.md` is dropped on the surface again
- **THEN** only `a.md` is staged

