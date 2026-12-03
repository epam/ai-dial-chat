## Context

`SkillEditor` (`libs/skill-editor/src/components/SkillEditor/SkillEditor.tsx`) is the only component exported by `@epam/ai-dial-skill-editor`. It renders a skill's `SKILL.md` fields and its supporting-file tree on the `EntityEditor` shell from `@epam/ai-dial-builder-form`. The host is `apps/chat/src/pages/SkillEditor/SkillEditor.tsx`, which passes values, files, file actions, labels and styles as props. The lib already has two hooks extracted from this component earlier, `libs/skill-editor/src/hooks/useDraftFolder.ts` and `libs/skill-editor/src/hooks/useSkillFileDropZone.ts`; they are not changed here, and the new hooks join them.

### Baseline (measured on `611aee4f1`)

| Metric | Value |
| --- | --- |
| Lines | 1145 (component body lines 149–1145) |
| `useState` | 8 (`values`, `hasReplacedFileContent`, `internalSelectedPath`, `internalExpandedPaths`, `isUploadDialogOpen`, `uploadRequest`, `isFilesExpanded`, `createFolderParentPath`) |
| `useRef` | 5 (`refinementLock`, `valuesRef`, `seededInitialValuesRef`, `seededFilesRef`, `isDirtyRef`) |
| `useMemo` / `useCallback` | 14 / 13 |
| `useEffect` / `useLayoutEffect` | 2 / 0 (own); library hooks add layout effects (below) |
| `useId` | 2 |
| Library hooks | `useControlErrorAssociation`, `useAvailableHeightCap`, `useTextRefinement` ×2, `useSkillFileDropZone`, `useDraftFolder` |
| `eslint-disable` | 1 (`react-hooks/exhaustive-deps` on the reseed effect) |
| Early returns | 2 (`isLoading`, `hasLoadError`), after every hook call |
| JSX | ~250 lines (early returns, alert, `renderFilesPane`, Instructions field, final return) |
| Tests rendering it | `SkillEditor.spec.tsx` 33, `SkillEditorFiles.spec.tsx` 58, `SkillEditorRefinement.spec.tsx` 8 (lib); 71 in `apps/chat/src/pages/SkillEditor/tests/` (host) |
| Lib test total | 10 files, 169 tests, all passing |
| Typecheck (D10) / ESLint | 0 errors in `src/` for both programs / clean on `SkillEditor.tsx` and `src/hooks` |
| `vite build` | `dist/index.css` 42 626 B, `dist/index.js` 61 151 B, `dist/index.d.ts` 777 B |

### State inventory (declaration order)

| Group | Members (lines) | Consumed by |
| --- | --- | --- |
| G1 Values, seeding, dirty | `values` (183), `valuesRef`/`updateValues` (200–206), `seededInitialValuesRef`/`isReseeding`/`seededFilesRef`/`hasReplacedFileContent` (261–265), reseed effect E1 (266–278, suppression), `sortedFilesKey` (280), `isDirtyRef` + dirty effect E2 (283–306) | refinement, metadata fields, Instructions `onChange`, submit, upload `onCommitted` |
| G2 Ids and Instructions DOM | `instructionsId`, `instructionsErrorId`, `useControlErrorAssociation` (188–194), `instructionsCapRef` (196–199) | Instructions field |
| G3 Refinement | `refinementLock` (195), `guardRefinement` (207–222), `descriptionRefinement`, `instructionsRefinement` (223–236), `isRefining`, `resetRefinement`, `handleCancel`, `handleBack`, `handleSubmit` (237–260) | metadata fields, Instructions field, `editorProps` |
| G4 Tree state | `internalSelectedPath`/`selectedPath`/`handleSelectedPathChange` (308–317), `internalExpandedPaths`/`expandedPaths`/`expandedPathsSet`/`handleExpandedPathsChange` (319–334), `revealFolder` (441–447), `handleOpenFromPreview` (528–544) | tree, upload, folder creation, tree items, folder preview |
| G5 Upload dialog | `isUploadDialogOpen`/`uploadRequest`/`openUploadDialog` (336–343), `handleSurfaceFilesDropped` + `useSkillFileDropZone` (358–371), `uploadDialogFileActions` (448–462), `existingFilePaths` (573–579), `handlePickFromFileSystem` (581–593); `UploadRequest`/`DEFAULT_UPLOAD_REQUEST` (104–115) | root drop handlers, overlay, menus, `SkillFileUploadDialog` |
| G6 Mobile accordion | `isFilesExpanded` (350) | `SkillFilesSummary` |
| G7 Styles | `t` (373), `colors`, `typography`, `titleClassName`, `helperTextClassName`, `removeIconClassName`, `menuIconCssVars`, `cssVars`, `dialogColors`, `refinementStyles`, `editorStyles` (374–423) | everything rendered |
| G8 Folder creation | `folderNameMessages` (425–440), `useDraftFolder` (463–471), `startDraft`, `createFolderParentPath`, `handleCreateFolderClick` (556–572) | tree, menus, `SkillCreateFolderDialog` |
| G9 Tree items | `treeItems`, `treeItemsWithDraft` (473–504), `selectedNode`, `selectedFolderEntries`, `isFolderSelected` (506–518), `handleTreeItemClick` (520–526), `handleRemoveNode` (546–554) | tree, menus, setup title, setup branch |
| G10 Menus | `buildAddMenuItems` (595–653), `headerAddItems` (655–667), `buildContextMenuItems` (669–707), `getContextMenuItems` (708–716), `renderItemActions` (718–736) | `renderFilesPane` |
| G11 Metadata fields | `metadataValues`, `metadataErrors`, `metadataLabels` (772–812), `handleMetadataChange` (813–821), `renderRefinableDescription` (822–837) | `MetadataForm` |

### Effects and their order

The component's own effects are E1 (reseed, `useEffect`, deps `[initialValues]` with the suppression) and E2 (dirty report, `useEffect`). They are the only passive effects in the component tree it owns: `useTextRefinement`, `useControlErrorAssociation` and `useAvailableHeightCap` use `useLayoutEffect` only, and `useDraftFolder` and `useSkillFileDropZone` have no effect. The layout-effect order today is `useControlErrorAssociation` → `useAvailableHeightCap` → description refinement → instructions refinement.

### Existing coverage

The three lib specs pin: seeding, editing and `onValuesChange` (including paste and "not on reseed"), host errors, submit/cancel/back, the submit and loading/error states, `isNameReadOnly`, `onDirtyChange` true/false on a field edit and no transient dirty on reseed, the Instructions error association, the conflict alert, the mobile accordion, the aside panel, every Files-pane flow (Add menu entries per capability, staging, validation, commit, failure, archive, file-system pick, surface drop and overlay, delete with selection reset, folder preview and its navigation, the inline and mobile Create folder, replacing upload marks dirty), and the refinement lock, cancel/back abort and draft-replacement reset.

Pinned by nothing (each is logic that moves):

1. A local edit survives a rerender with the same `initialValues` object and is discarded when a new object arrives, even with equal content (E1 keyed on identity).
2. Reseeding an editor that reported dirty reports `onDirtyChange(false)` once and never `true` (E1 resets `seededFilesRef`, E2 skips the reseed render).
3. `files` changes drive dirty state: an added node reports `true`, the same nodes in another order report nothing (`sortedFilesKey`), the seeded nodes again report `false`; several keystrokes report `true` once (`isDirtyRef`).
4. A replacing upload's dirty flag is cleared by a reseed (`setHasReplacedFileContent(false)` in E1).
5. All hooks run before the early returns: a rerender from `isLoading` to loaded to `hasLoadError` and back keeps working.
6. Every root `SkillEditorColors` field becomes its `--se-*` var on the root `style`, none without `styles`; the Files heading takes `dial-body-semi-text` unless `typography.titleClassName` overrides it.
7. A controlled `selectedPath` wins over a click: `onSelectedPathChange` fires but the heading stays on the controlled path.
8. Removing a node that is neither the selection nor its ancestor keeps the selection, including a sibling whose name prefixes the selected path (`doc` vs `docs`).
9. An upload into a folder already in a controlled `expandedPaths` commits without calling `onExpandedPathsChange` (`revealFolder` no-op).
10. A surface drop while the upload dialog is open leaves the staged files unchanged (`handleSurfaceFilesDropped` early return).
11. An accepted refinement is reported through `onValuesChange` with the full values object.

Also unpinned but reachable only through hook specs: the `--se-menu-icon` var on Add-menu icons (the spec mocks render labels only), a click on the draft row being ignored (the spec mock renders the draft as an input), and `handleOpenFromPreview` skipping ancestors that are already expanded.

## Goals / Non-Goals

**Goals:**

- One hook per state concern, named after what it owns, with nameable `Use…Options`/`Use…Result` interfaces.
- One sub-component, `SkillInstructionsField`, for the self-contained Instructions block.
- Characterization tests for the eleven unpinned behaviours (twelve cases, D9), in their own slice, before any code moves.
- Explicit decisions for effect order, the one suppression, cross-hook seams, styles/CSS order, lib isolation and verification in the junctioned worktree.

**Non-Goals:**

- Behaviour changes or bug fixes (recorded under Open Questions and follow-ups).
- Public API, README, `SkillEditor.module.scss` or host-page changes.
- Relay sub-components for the Files pane, the alert or the load states.

## Decisions

### D1 — Nine concern hooks

All in `libs/skill-editor/src/hooks/`, flat files like the existing two (Open Question 3), `const` arrow syntax, an exported `Use…Options` and `Use…Result` interface with a JSDoc line per field, and a JSDoc summary on the hook. Each hook's module exports the hook and its two interfaces only; none is re-exported from `src/index.ts`.

| Hook | Owns | Options (from the component) | Result |
| --- | --- | --- | --- |
| `useSkillEditorValues.ts` | G1, E1, E2 | `initialValues`, `files`, `onValuesChange`, `onDirtyChange` | `{ values, updateValues, setHasReplacedFileContent }` |
| `useSkillEditorRefinement.ts` | G3 | `values`, `updateValues`, `initialValues`, `onRefineDescription`, `onRefineInstructions`, `isSubmitting`, `isLoading`, `hasLoadError`, `onSubmit`, `onCancel`, `onBack` | `{ descriptionRefinement, instructionsRefinement, isRefining, handleCancel, handleBack, handleSubmit }` |
| `useSkillEditorStyles.ts` | G7 except `t` and `refinementStyles` | `styles` (the `SkillEditorStyles` prop) | `{ colors, typography, titleClassName, helperTextClassName, removeIconClassName, menuIconCssVars, cssVars, dialogColors, editorStyles }` |
| `useSkillFileTreeState.ts` | G4 | `selectedPath`, `onSelectedPathChange`, `expandedPaths`, `onExpandedPathsChange` (the controlled props) | `{ selectedPath, handleSelectedPathChange, expandedPathsSet, handleExpandedPathsChange, revealFolder, handleOpenFromPreview }` |
| `useSkillUploadDialog.ts` | G5 | `files`, `fileActions`, `revealFolder` | `{ isUploadDialogOpen, setIsUploadDialogOpen, uploadRequest, openUploadDialog, isSurfaceDragActive, surfaceDropZoneHandlers, uploadDialogFileActions, existingFilePaths, handlePickFromFileSystem }` |
| `useSkillFolderCreation.ts` | G8 | `files`, `fileActions`, `labels`, `revealFolder`, `handleSelectedPathChange` | `{ draftFolder, createFolderParentPath, setCreateFolderParentPath, handleCreateFolderClick }` |
| `useSkillFileTreeItems.ts` | G9 | `files`, `selectedPath`, `draftNode`, `draftPath`, `fileActions`, `handleSelectedPathChange` | `{ treeItems, treeItemsWithDraft, selectedNode, selectedFolderEntries, isFolderSelected, handleTreeItemClick, handleRemoveNode }` |
| `useSkillFileMenus.tsx` | G10 | `files`, `selectedPath`, `draftPath`, `fileActions`, `labels`, `menuIconClassName`, `menuIconCssVars`, `removeIconClassName`, `handleCreateFolderClick`, `openUploadDialog`, `handlePickFromFileSystem`, `handleRemoveNode` | `{ headerAddItems, getContextMenuItems, renderItemActions }` |
| `useSkillMetadataFields.tsx` | G11 | `values`, `errors`, `labels`, `updateValues`, `descriptionRefinement`, `onRefineDescription`, `isRefining`, `isSubmitting`, `refinementStyles` | `{ metadataValues, metadataErrors, metadataLabels, handleMetadataChange, renderRefinableDescription }` |

`useSkillFileMenus` and `useSkillMetadataFields` are `.tsx` because `renderItemActions` and `renderRefinableDescription` return JSX. `.tsx` hooks have precedent in `apps/chat/src/hooks/application-editor/useApplicationDescriptionRefinement.tsx`.

Labels arrive as one `labels: SkillEditorLabels` option, destructured as `labels: t` so moved bodies and dependency arrays keep reading `t.x` verbatim. `menuIconClassName` is `styles.menuIcon` from the component's CSS module (D8).

`UploadRequest` moves from the component file to `libs/skill-editor/src/models/skill-upload-request.ts` (interfaces live in `models/`, `.claude/rules/all-ts.md`), because both the hook's result type and the component name it. `DEFAULT_UPLOAD_REQUEST` moves into `useSkillUploadDialog.ts` as a module constant.

**`SkillEditor` keeps:** the props destructuring with defaults; `useId` ×2, `useControlErrorAssociation` and `useAvailableHeightCap` (D6); `isFilesExpanded` and its comment; `t`; `refinementStyles` (reads the CSS module); `editorProps`; the two early returns; `isManifestSelected`, `selectedName`, `setupTitle`; the alert; `renderFilesPane`; the vendor Markdown CSS imports and the module constants it still uses; the render.

Alternative: fewer, wider hooks (tree state + items + menus as one `useSkillFileTree`). Rejected: about 260 moved lines with 20 options, over the 250 target before any boilerplate, and three concerns in one file.

### D2 — Call order and effect order

Within one component React runs effects of the same phase in hook-call order, and layout effects of a commit all run before its passive effects. The final call order:

```text
useSkillEditorValues (S values, refs, S hasReplacedFileContent, E1, E2 — passive)
→ useId ×2 → useControlErrorAssociation (layout) → useAvailableHeightCap (layout)
→ useSkillEditorRefinement (useTextRefinement ×2 — layout)
→ useSkillFileTreeState → useSkillUploadDialog (useSkillFileDropZone)
→ isFilesExpanded → t → useSkillEditorStyles → refinementStyles
→ useSkillFolderCreation (useDraftFolder) → useSkillFileTreeItems → useSkillFileMenus
→ useSkillMetadataFields → editorProps
→ early returns (isLoading, hasLoadError) → render
```

What moves position, none observably:

- E1 and E2 move above the four layout effects in call order. They are passive and the others are layout effects, so the commit runs them in the same relative order as today; E1 still runs before E2, and no other passive effect exists in the component.
- `values`, `hasReplacedFileContent` and the refs become adjacent. State and refs are tracked by call order, which is the same on every render; they have no effect.
- `revealFolder` and `handleOpenFromPreview` move up into `useSkillFileTreeState`, and the upload group's members become contiguous. They are memoized callbacks and state with no effect.

Every hook is called before the early returns, as today. The characterization case for loading → loaded → error → loaded pins it.

### D3 — Cross-hook seams are the existing values and raw setters

Writes that cross a hook boundary are exposed as the values the component already passes around, so dependency arrays only change by stable additions:

- `updateValues` (not memoized today, a new function every render) is returned as is; the refinement and metadata hooks call it exactly where the component did.
- `setHasReplacedFileContent`, `setIsUploadDialogOpen` and `setCreateFolderParentPath` are the raw `useState` setters, so the JSX callbacks (`onCommitted`, `onClose`) stay verbatim.
- `revealFolder`, `handleSelectedPathChange`, `openUploadDialog`, `handleCreateFolderClick`, `handlePickFromFileSystem` and `handleRemoveNode` keep their own `useCallback` and dependency arrays.

Dependency arrays move verbatim. A stable param a moved callback reads joins its array only if `react-hooks/exhaustive-deps` asks for it; setters and stable callbacks never change identity, so nothing re-creates more often. Each such addition is recorded in that slice's result line.

### D4 — The reseed suppression moves unchanged

E1 (`[initialValues]`, omitting `files`, with the comment "re-seeding is keyed on `initialValues` identity only, per this component's documented contract") moves into `useSkillEditorValues` with its `eslint-disable-next-line` and comment. It is the documented contract in `openspec/specs/skill-editor-library/spec.md` ("re-seeded whenever `initialValues`'s identity changes"). No new suppression is added anywhere.

### D5 — The duplicated seed object is not deduplicated

The `{ name, description, instructions }` seed is built three times (initial state, E1, E2). Folding it into a helper changes moved lines; it is listed as a follow-up.

### D6 — `SkillInstructionsField`; the height cap and error association stay in `SkillEditor`

`SkillInstructionsField` (`libs/skill-editor/src/components/SkillInstructionsField/SkillInstructionsField.tsx`, props `SkillInstructionsFieldProps` in `libs/skill-editor/src/models/skill-instructions-field-props.ts`) renders lines 933–991 verbatim: the `TextRefinementField`, the fallback `Label`, the capped wrapper, the `Suspense` with its `Spinner`, the lazy Markdown editor and the error text. `LazyMarkdown` and `MarkdownEditorComponent` move with it.

It extracts cleanly because the block is self-contained: one value, one change handler, one refinement, one error. It is also where the lazy boundary belongs by name.

Three things stay in the parent and arrive as props:

- `instructionsId` and `instructionsErrorId` (`useId`): moving `useId` would change the generated ids. Nothing asserts their values, but keeping them changes nothing.
- `instructionsCapRef` (`useAvailableHeightCap`): its layout effect has stable deps and attaches once, on the first commit of the component that calls it. In the child it would re-attach on every mount of the field (after a loading state, or when returning to `SKILL.md` from a file), which is a behaviour change, possibly a fix (Open Question 1). In the parent it attaches exactly as today.
- `useControlErrorAssociation`: it runs after every render of the component that calls it. In the parent it runs on the same renders as today.

Props: `fieldId`, `errorId`, `capRef`, `value`, `onChange` (the component's inline `reset` + `updateValues` handler, passed as a function), `refinement`, `isRefinementEnabled`, `disabled`, `labels`, `error`, `theme`, `labelClassName` (the merged helper-text class), `refinementStyles`. The component file imports no stylesheet. Labels keep their English defaults inside the component, read from `labels` exactly as today. It has a one-line JSDoc, and every prop documents its default where it has one (`.claude/rules/libs.md`). It is not exported from `src/index.ts`.

Alternative: leave the block inline. Rejected: it keeps ~60 JSX lines, the lazy loader and its type in the composer for no coupling reason.

### D7 — No relay sub-components

`renderFilesPane` (32 lines, called once per pane) would need 16 props (labels, title class, Add items, tree items, selection, expansion, five tree handlers, draft path and three draft handlers). The alert (25 lines) and the two load states (42 lines) read `t`, `editorProps` and five props. Extracting them adds files and interfaces without removing coupling, as decided in `split-application-form-editor` D6. The composer therefore stays at about 570 lines, most of it imports, props and JSX; that is recorded, not bent (Open Question 4). Measured at close: 568 lines; the largest hook, `useSkillFileMenus`, is 240 lines.

### D8 — Styles, CSS order and the build output stay identical

- No new `.scss`. Only `SkillEditor.tsx` imports `SkillEditor.module.scss`. The hooks that need a module class (`styles.menuIcon`) take it as a param; `refinementStyles` stays in the component because it reads `styles.refineFeedback` and `styles.refineError`. Importing the module from `src/hooks/` would pull it earlier in the module graph and could reorder `dist/index.css`.
- The vendor imports `@uiw/react-markdown-preview/markdown.css` and `@uiw/react-md-editor/markdown-editor.css` stay in `SkillEditor.tsx` at their current position. Their comment is updated to say the editor now renders in `SkillInstructionsField`. Moving them into the new component file would place them after the sibling components' stylesheets.
- `LazyMarkdown` stays a module-level `lazy()` over `LazyMarkdownEditor()` (`.claude/rules/bundle-performance.md`), now in `SkillInstructionsField.tsx`, which `SkillEditor.tsx` imports statically, as it does every sibling component.
- Colors keep flowing as `*Colors` → `buildCssVars` → `var(--se-…, fallback)`; typography keeps flowing as `*ClassName` props with the same `dial-*-text` defaults; labels keep their `labels.x ?? 'English'` fallbacks. No default moves into a hard-coded JSX value.
- Proof: the lib is built with `vite build` before slice 1 (baseline copied to the scratchpad) and after every slice that changes imports; `dist/index.css` and `dist/index.d.ts` must be byte-identical to the baseline. `dist/components/SkillEditor/SkillEditor.d.ts` must be identical too. New `.d.ts` files for the hooks and the sub-component are expected.

### D9 — Tests

**Characterization (slice 1, before any code moves).** Cases are added to the existing specs, which already have the mocks they need. No new non-spec file under a `tests/` folder is planned:

`SkillEditor.spec.tsx`, new `describe('SkillEditor — seeding and dirty state')` and `describe('SkillEditor — styles')`:

1. A typed Name survives a rerender with the same `initialValues` object and is replaced by the seeded name when a new object with equal content arrives.
2. After an edit reported `onDirtyChange(true)`, a rerender with new `initialValues` and new `files` reports `false` once and no `true`.
3. A rerender adding a `files` node reports `true`; the same nodes in another order report nothing new; the seeded nodes again report `false`. Typing three characters reports `true` once.
4. Rerendering `isLoading` → loaded → `hasLoadError` → loaded shows the seeded Name each time it is loaded and editing it still reports `onValuesChange`.
5. With `styles.colors` setting every root field, the root `style` carries `--se-title-color`, `--se-helper-text-color`, `--se-refine-action-text`, `--se-refine-error-text`, `--se-files-card-bg`, `--se-files-card-border`, `--se-folder-row-border`, `--se-folder-row-hover-bg` and `--se-drop-overlay-icon`; without `styles` it carries none. The Files heading carries `dial-body-semi-text` and the `title` module class by default, and `typography.titleClassName` replaces the default.

`SkillEditorFiles.spec.tsx`, new `describe('SkillEditor — selection and expansion edges')`:

6. With a controlled `selectedPath` of `SKILL.md`, clicking `notes.md` calls `onSelectedPathChange('notes.md')` and the main heading stays `SKILL.md`.
7. With `docs` selected, deleting the file `doc` keeps `docs` selected and calls no `onSelectedPathChange`.
8. With `expandedPaths: ['docs']`, a committed upload into `docs` calls no `onExpandedPathsChange`.
9. With the upload dialog opened by a surface drop of `a.md`, a second surface drop of `b.md` leaves only `a.md` staged.
10. After a replacing upload reported `onDirtyChange(true)`, a rerender with new `initialValues` and the same `files` reports `false`.
12. With `docs` selected and the upload dialog opened from the Add menu (target `docs`), a surface drop of `b.md` is ignored: staging `a.md` through the dialog afterwards shows the row `docs/a.md` and no `b.md`.

`SkillEditorRefinement.spec.tsx`:

11. An accepted Description refinement calls `onValuesChange` with `{ name, description: <refined>, instructions }`.

Selectors follow `.claude/rules/spec.md`: roles, labels and text; `style`/`className` only for case 5 (CSS-level behaviour); no `data-testid`. A mutation check proves the cases bite: temporarily drop `setHasReplacedFileContent(false)` from E1, swap `sortedFilesKey` for an order-sensitive key, and remove the `isUploadDialogOpen` early return; cases 10, 3 and 12 must fail; revert. Case 9 cannot fail under the early-return mutation: `SkillFileUploadDialog` stages `initialFiles` only on its closed → open transition, and a surface drop always requests the default mode and root target, so a second surface drop changes nothing visible. Case 12 is the case that detects the mutation (without the early return the second drop resets the target to the root and the row reads `a.md`); case 9 stays because it pins the spec scenario. Slice 1 result: cases 3, 10 and 12 failed under the mutations, every other case passed.

**Frozen guard specs** (`GUARD_SPECS`): `SkillEditor.spec.tsx`, `SkillEditorFiles.spec.tsx`, `SkillEditorRefinement.spec.tsx`. Their counts after slice 1 (38 + 64 + 9 = 111, measured in slice 1) must match after every later slice, with no edits. The host specs in `apps/chat/src/pages/SkillEditor/tests/` (71) run at close.

**Hook and sub-component specs.** Each new hook gets `libs/skill-editor/src/hooks/tests/<hook>.spec.ts(x)` with `renderHook` and injected options, covering edges awkward to reach through the component (listed per slice in tasks.md). `SkillInstructionsField` gets `libs/skill-editor/src/components/SkillInstructionsField/tests/SkillInstructionsField.spec.tsx`.

**`tests/` folder hygiene.** Spec files are already excluded from the lib program (`libs/skill-editor/tsconfig.lib.json` `exclude`) and are not production imports for `@nx/dependency-checks`. `libs/skill-editor` has no non-spec file under any `tests/` folder today, and its `eslint.config.mjs` ignores only the ESLint and Vite configs. If a slice needs a shared helper file under `tests/`, that slice also adds `"src/**/tests/**"` to `tsconfig.lib.json` `exclude` and `'{projectRoot}/src/**/tests/**'` to the `ignoredFiles` of `@nx/dependency-checks` in `libs/skill-editor/eslint.config.mjs` (the `libs/chat-hooks` precedent), and gives each exported helper an explicit return type.

### D10 — Verification in the junctioned worktree

`C:\tmp\f14\node_modules` is a junction to the main checkout. Nx and `npx vitest` are unreliable here (vitest loads twice through the lowercase path). The direct commands are:

- **Tests:** from `C:\tmp\f14\libs\skill-editor`, `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run <files>`; host specs from `C:\tmp\f14\apps\chat` the same way.
- **Typecheck:** both lib programs emit declarations (`composite` + `emitDeclarationOnly` through the base config, `declaration: true` in `tsconfig.lib.json`), and a `noEmit`/`declaration: false` check hides TS2883/TS4023 (an inferred type that cannot be named in a `.d.ts`). Two git-ignored configs (`out-tsc` is in `.gitignore`) emit declarations into a scratchpad directory outside the repo:

  ```json
  {
    "extends": "../tsconfig.spec.json",
    "compilerOptions": {
      "noEmit": false,
      "composite": false,
      "declaration": true,
      "declarationMap": false,
      "emitDeclarationOnly": true,
      "outDir": "<scratchpad>/f14-tsc/spec"
    },
    "include": ["../src/**/*.ts", "../src/**/*.tsx"],
    "references": []
  }
  ```

  `libs/skill-editor/out-tsc/tsconfig.typecheck.json` is the above. `libs/skill-editor/out-tsc/tsconfig.typecheck-lib.json` extends `../tsconfig.lib.json` with the same options, `outDir` `<scratchpad>/f14-tsc/lib`, and `exclude` of the four spec/test globs. Run both from `C:\tmp\f14\libs\skill-editor` as `npx tsc -p <config> 2>&1 | grep "^src/" | grep -v TS6059`. At proposal time a probe (`src/zz-probe.spec.tsx` and `src/zz-probe.ts`, each `export const probe: number = 'a';`) printed TS2322 for both files in the spec program and for `src/zz-probe.ts` in the lib program; without the probe both print nothing.
- Every hook result is an explicit exported interface, and every exported function has an explicit or nameable return type, so declaration emit never has to inline an unexported type.
- **Lint:** from `C:\tmp\f14`, `npx eslint <touched files>`.
- **Build:** from `C:\tmp\f14\libs\skill-editor`, `node C:/projects/ai-dial-chat/node_modules/vite/bin/vite.js build` (writes the git-ignored `dist/`), compared with the baseline per D8.
- `npm run validate:docs` and `npm run validate:specs` run from `C:\tmp\f14` at close. The lib build (`vite build`, packed checks) and `nx run-many -t typecheck lint test` in CI (or the main checkout) are authoritative before merge.

### D11 — Lib isolation holds

Nothing new crosses the lib boundary. The hooks take `fileActions`, labels, colors, typography and callbacks from `SkillEditorProps` through options. None imports `react-i18next`, a host module, routing, storage or `@epam/ai-dial-chat-hooks`, and the `skill-editor-library` isolation scenarios keep passing. Imports stay within `@epam/ai-dial-builder-form`, `@epam/ai-dial-chat-shared`, `@epam/ai-dial-ui-kit` (and `/editors`), `@epam/ai-dial-react-file-manager`, `@tabler/icons-react`, `react` and lib-local modules, all already declared in `libs/skill-editor/package.json`.

## Risks / Trade-offs

- **[A moved effect changes commit order]** → D2 fixes every call site; E1/E2 stay the only passive effects, in the same order; characterization cases 1–4 and 10 cover them; each slice checks the call order against D2.
- **[A hook ends up after an early return]** → All hooks precede the early returns by D2; `react-hooks/rules-of-hooks` lint and characterization case 4 catch a violation.
- **[A callback loses a dependency and goes stale]** → Dependency arrays move verbatim and lint runs on every touched file; additions are only stable params (D3). Cases 6–9 exercise moved callbacks with changing inputs.
- **[The stylesheet or its order changes]** → D8: the CSS module and vendor CSS stay imported only from `SkillEditor.tsx`; `dist/index.css` is compared byte for byte after every import-changing slice.
- **[A hook result type cannot be named in the emitted `.d.ts`]** → Explicit `Use…Result` interfaces; the declaration-emitting typecheck (D10) runs every slice; `vite build` runs `vite-plugin-dts` too.
- **[Wide option lists]** → `useSkillFileMenus` takes 12 options and `useSkillEditorRefinement` 11. Accepted: the width is today's real coupling, now named.
- **[A hook exceeds its size target]** → `useSkillFileMenus` (~143 moved lines plus options and imports, about 215) is the closest to 250. If it exceeds it, the measured number is recorded; moved code is not rewritten to fit.
- **[Characterization cases pin incidental details]** → Assert callbacks, text, roles and the documented CSS vars/classes, never render counts.
- **[Concurrent edits to `SkillEditor.tsx`]** → One commit per slice, rebased often; the latest change to the file is `a4bdc50c76`.

## Migration Plan

Pure refactor, no data, API or host change. Each slice is one commit on `chore/split-skill-editor-component`, typed `test(skill-editor)` for the characterization slice and `chore(skill-editor)` for code moves (the PR title check allows `feat`/`fix`/`docs`/`test`/`ci`/`chore`, not `refactor`), committed with explicit pathspecs. A slice is reverted with `git revert <sha>`, in reverse slice order when later slices touched the same lines.

## Open Questions

1. **Suspected bug, kept: the Instructions height cap attaches only on the first commit.** `useAvailableHeightCap` attaches its observers in a layout effect whose dependencies never change (`libs/chat-shared/src/hooks/useAvailableHeightCap.ts`). `SkillEditor` calls it once, but the capped `div` is absent on the first commit when the editor starts in `isLoading` (the host's edit mode) or with a supporting file selected. In that case the effect finds no element and never attaches. After switching to a file and back to `SKILL.md`, the `pointerdown` listener stays on the detached node. Not verified in a browser. This refactor keeps the behaviour by leaving the hook in `SkillEditor` (D6). Fix it in its own `fix` change (follow-up 13.1)?
   - **Resolved:** keep the current behaviour (the hook stays in `SkillEditor`); fix it later in a separate `fix` change (follow-up 13.1).
2. **Observation: the error association waits for a parent render.** `useControlErrorAssociation` runs after `SkillEditor` renders; when the lazy Markdown editor resolves after an error is already set, only the `Suspense` subtree re-renders, so `aria-describedby`/`aria-invalid` appear on the next parent render. Kept; follow-up 13.2 if it matters.
   - **Resolved:** keep; fix it later in a separate change (follow-up 13.2).
3. **Decision: hook file layout.** `.claude/rules/all-ts.md` shows hooks as `useX/useX.ts` folders, while this lib (and `apps/chat/src/hooks/application-editor/`) keeps flat `hooks/useX.ts` files. Default: flat, matching `useDraftFolder.ts` and `useSkillFileDropZone.ts`.
   - **Resolved:** flat `libs/skill-editor/src/hooks/useX.ts(x)` files, matching this lib.
4. **Decision: composer size and sub-components.** Default: extract only `SkillInstructionsField` (D6) and accept a composer of about 570 lines (target under 600). The alternatives are no sub-component (about 640 lines) or relay components for the Files pane, alert and load states (about 450 lines, rejected in D7).
   - **Resolved:** extract only `SkillInstructionsField`; a composer of about 570 lines is accepted.
5. **Decision: where `UploadRequest` lives.** Default: `libs/skill-editor/src/models/skill-upload-request.ts`, lib-internal and not exported from `src/index.ts`.
   - **Resolved:** `libs/skill-editor/src/models/skill-upload-request.ts`.
