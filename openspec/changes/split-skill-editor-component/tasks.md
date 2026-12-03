Slicing strategy: **risk-first within dependency order, one state group per slice.**

- Slice 1 records the baseline and adds characterization tests before any code moves.
- Slice 2 is the pure warm-up (styles), then the order-sensitive group with the only effects and the only suppression (values, slice 3), then the groups that depend on it (refinement, metadata fields).
- The file-tree chain follows in dependency order: tree state, upload dialog, folder creation, tree items, menus.
- The sub-component goes last, when the composer is already small, then the close.

Each slice is one commit with explicit pathspecs: `test(skill-editor): …` for slice 1, `chore(skill-editor): …` for code moves (the PR title check allows `feat`/`fix`/`docs`/`test`/`ci`/`chore`, not `refactor`). Example: `git add <new files>` then `git commit -m "chore(skill-editor): extract useSkillEditorStyles from SkillEditor" -m "Co-Authored-By: …" -- <paths>`. Do not push without being asked.

Read `AGENTS.md` ("Library isolation"), `.claude/rules/libs.md`, `.claude/rules/lib-styling.md`, `.claude/rules/all-ts.md`, `.claude/rules/spec.md` and `.claude/rules/bundle-performance.md` before starting. New hooks follow `libs/skill-editor/src/hooks/useDraftFolder.ts`: exported `Use…Options`/`Use…Result` interfaces with a JSDoc line per field, a JSDoc summary on the hook, `const` arrow syntax, extensionless relative imports, `/* */` for multi-line comments. Labels arrive as `labels` and are destructured as `labels: t` so moved bodies stay verbatim. Code moves **verbatim** (same bodies, dependency arrays and comments); review each slice with `git diff --color-moved=zebra`. Each hook is called at the position design D2 fixes, and always before the early returns.

**Architecture guard (every slice).** The touched lib files contain no host knowledge: no `react-i18next`/`i18next`, no `apps/` or `server-api` import, no `@epam/ai-dial-chat-hooks` or `@epam/ai-dial-chat-api-client`, no `/api` path, no routing, auth, env, feature-flag, analytics or storage access. No new hard-coded string, color or `dial-*-text` class; no `.module.scss` import outside `SkillEditor.tsx`; nothing new exported from `libs/skill-editor/src/index.ts`.

**Verification in this worktree** (design D10). `C:\tmp\f14\node_modules` is a junction to the main checkout: never delete it, never run `npm install`/`npm ci`, never touch `c:\projects\ai-dial-chat`.

- `VITEST` = from `C:\tmp\f14\libs\skill-editor`: `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run <files>` (not `npx vitest`, which loads twice through the lowercase junction).
- `GUARD_SPECS` = `src/components/SkillEditor/tests/SkillEditor.spec.tsx src/components/SkillEditor/tests/SkillEditorFiles.spec.tsx src/components/SkillEditor/tests/SkillEditorRefinement.spec.tsx` (relative to `libs/skill-editor`).
- `TSC` = from `C:\tmp\f14\libs\skill-editor`: `npx tsc -p out-tsc/tsconfig.typecheck.json 2>&1 | grep "^src/" | grep -v TS6059` **and** `npx tsc -p out-tsc/tsconfig.typecheck-lib.json 2>&1 | grep "^src/" | grep -v TS6059`. Nothing may be printed. Both configs emit declarations (design D10); never replace them with a `noEmit`/`declaration: false` check, which hides TS2883/TS4023.
- `LINT` = from `C:\tmp\f14`: `npx eslint <touched files>`. No error, no new warning.
- `BUILD` = from `C:\tmp\f14\libs\skill-editor`: `node C:/projects/ai-dial-chat/node_modules/vite/bin/vite.js build`, then `cmp` `dist/index.css`, `dist/index.d.ts` and `dist/components/SkillEditor/SkillEditor.d.ts` against the baseline copy from 1.3. All three identical.
- `npm run test:file`, `verify:changed`, `verify:full` and `nx` targets go through Nx, which is unreliable in this worktree; the commands above replace them locally. The lib build and `nx run-many -t typecheck lint test` in CI (or the main checkout) are authoritative before merge.

## 1. Baseline and characterization (no production code)

- [ ] 1.1 Record the baseline here, re-measured on the branch head: `libs/skill-editor/src/components/SkillEditor/SkillEditor.tsx` 1145 lines; 8 `useState`, 5 `useRef`, 14 `useMemo`, 13 `useCallback`, 2 `useEffect`, 0 `useLayoutEffect`, 2 `useId`, 1 `eslint-disable`; lib tests 10 files / 169 passing, of them `SkillEditor.spec.tsx` 33, `SkillEditorFiles.spec.tsx` 58, `SkillEditorRefinement.spec.tsx` 8; host `apps/chat/src/pages/SkillEditor/tests` 71 (measured at proposal time on `611aee4f1`; correct the numbers if `development` moved).
- [ ] 1.2 Create the git-ignored `libs/skill-editor/out-tsc/tsconfig.typecheck.json` (extends `../tsconfig.spec.json`) and `libs/skill-editor/out-tsc/tsconfig.typecheck-lib.json` (extends `../tsconfig.lib.json`, `exclude` the four `../src/**/*.{spec,test}.{ts,tsx}` globs) from design D10: `noEmit: false`, `composite: false`, `declaration: true`, `declarationMap: false`, `emitDeclarationOnly: true`, `outDir` in the session scratchpad outside the repo, `references: []`, `include` `../src/**/*.ts` and `../src/**/*.tsx`. Prove them: add `src/zz-probe.spec.tsx` and `src/zz-probe.ts`, each `export const probe: number = 'a';`; `TSC` must print TS2322 for both in the spec program and for `src/zz-probe.ts` in the lib program. Delete both probes, run `TSC` again and record the clean baseline (0 at proposal time).
- [ ] 1.3 Run `BUILD` on the unchanged lib and copy `libs/skill-editor/dist` to the session scratchpad as the baseline (`dist/index.css` 42 626 B, `dist/index.js` 61 151 B, `dist/index.d.ts` 777 B at proposal time).
- [ ] 1.4 Add the characterization cases from design D9 (one `it` each, roles/labels/text; `style`/`className` only in case 5):
  - `libs/skill-editor/src/components/SkillEditor/tests/SkillEditor.spec.tsx`, new `describe('SkillEditor — seeding and dirty state')`: (1) a typed Name survives a rerender with the same `initialValues` object and is replaced on a new object with equal content; (2) after `onDirtyChange(true)`, a rerender with new `initialValues` and new `files` reports `false` once and no `true`; (3) adding a `files` node reports `true`, reordering reports nothing new, the seeded nodes report `false`, three keystrokes report `true` once; (4) `isLoading` → loaded → `hasLoadError` → loaded shows the seeded Name when loaded and editing still calls `onValuesChange`. New `describe('SkillEditor — styles')`: (5) every root `--se-*` variable from `styles.colors` on the root `style` and none without `styles`; the Files heading carries `dial-body-semi-text` and the `title` module class by default (assert the module class by local name, `.claude/rules/spec.md`), and `typography.titleClassName` replaces the default.
  - `libs/skill-editor/src/components/SkillEditor/tests/SkillEditorFiles.spec.tsx`, new `describe('SkillEditor — selection and expansion edges')`: (6) controlled `selectedPath` `SKILL.md`: clicking `notes.md` calls `onSelectedPathChange('notes.md')` and the heading stays `SKILL.md`; (7) with `docs` selected, deleting the file `doc` keeps the selection and calls no `onSelectedPathChange`; (8) with `expandedPaths: ['docs']`, a committed upload into `docs` calls no `onExpandedPathsChange`; (9) after a surface drop of `a.md` opened the dialog, a second surface drop of `b.md` leaves only `a.md` staged; (10) after a replacing upload reported `onDirtyChange(true)`, a rerender with new `initialValues` and the same `files` reports `false`.
  - `libs/skill-editor/src/components/SkillEditor/tests/SkillEditorRefinement.spec.tsx`: (11) an accepted Description refinement calls `onValuesChange` with the full values object carrying the refined description.
  - Keep every helper inside its spec file. If a shared helper file under a `tests/` folder becomes unavoidable, add it in this slice together with `"src/**/tests/**"` in `libs/skill-editor/tsconfig.lib.json` `exclude` and `'{projectRoot}/src/**/tests/**'` in the `@nx/dependency-checks` `ignoredFiles` of `libs/skill-editor/eslint.config.mjs`, with explicit return types on its exports.
- [ ] 1.5 Mutation check, reverted before committing: drop `setHasReplacedFileContent(false)` from the reseed effect, replace `sortedFilesKey` with an order-sensitive `JSON.stringify(nodes)`, and remove the `isUploadDialogOpen` early return in `handleSurfaceFilesDropped`. Cases 10, 3 and 9 must fail; record the result. Confirm `git diff -- libs/skill-editor/src/components/SkillEditor/SkillEditor.tsx` is empty afterwards.
- [ ] 1.6 Record the `GUARD_SPECS` counts (expected 38 + 63 + 9 = 110). This is the frozen baseline for every later slice.
- Verification: `VITEST GUARD_SPECS` — all pass against the unchanged component; `TSC`; `LINT` on the three specs. Commit `test(skill-editor): pin SkillEditor behaviour before splitting it`.

## 2. Styles (G7)

- [ ] 2.1 Create `libs/skill-editor/src/hooks/useSkillEditorStyles.ts` with `colors`, `typography`, `titleClassName`, `helperTextClassName`, `removeIconClassName`, `menuIconCssVars` (with its portal comment), `cssVars`, `dialogColors` and `editorStyles`, verbatim. Options: `styles` (`SkillEditorStyles | undefined`). Result: those nine values. `t` and `refinementStyles` stay in the component (design D8). Call it at `t`'s position.
- [ ] 2.2 Add `libs/skill-editor/src/hooks/tests/useSkillEditorStyles.spec.ts`: typography defaults (`dial-body-semi-text`, `dial-tiny-semi-text`) and overrides; `cssVars` maps each color field to its `--se-*` variable and omits unset ones; `menuIconCssVars` keeps its identity across rerenders with the same `menuIcon` and changes when it changes; `editorStyles` is `undefined` per section without `border`/`title` and carries them when set; `dialogColors` maps the two footer colors.
- Verification: `VITEST src/hooks/tests/useSkillEditorStyles.spec.ts GUARD_SPECS` (counts as in 1.6), `TSC`, `LINT`, `BUILD`. Commit `chore(skill-editor): extract useSkillEditorStyles from SkillEditor`.

## 3. Values, seeding and dirty state (G1, E1, E2)

- [ ] 3.1 Create `libs/skill-editor/src/hooks/useSkillEditorValues.ts`. In this order it owns: `values` (initial seed), `valuesRef`, `updateValues`, `seededInitialValuesRef`, `isReseeding`, `seededFilesRef`, `hasReplacedFileContent` with its comment, the reseed effect with its `eslint-disable-next-line react-hooks/exhaustive-deps` and comment unchanged (design D4), `sortedFilesKey`, `isDirtyRef` and the dirty effect — verbatim. Options: `initialValues`, `files`, `onValuesChange`, `onDirtyChange`. Result: `{ values, updateValues, setHasReplacedFileContent }`. Call it first in `SkillEditor` (design D2); the upload dialog's `onCommitted` keeps calling `setHasReplacedFileContent(true)`.
- [ ] 3.2 Confirm `SkillEditor.tsx` now has no `useEffect` and no `eslint-disable`, and that the hook declares the reseed effect before the dirty effect.
- [ ] 3.3 Add `libs/skill-editor/src/hooks/tests/useSkillEditorValues.spec.ts`: seeds from `initialValues` with `''` fallbacks; `updateValues` merges a patch onto the latest value within one tick (two patches in one `act` keep both) and calls `onValuesChange` with the full object; a new `initialValues` identity reseeds without calling `onValuesChange`; the same identity does not; dirty is reported on transitions only (true once, false on revert); a `files` change and the replaced-file flag make it dirty; a reseed clears both and reports `false`; no `onDirtyChange` on the reseed render itself.
- Verification: `VITEST src/hooks/tests/useSkillEditorValues.spec.ts GUARD_SPECS` — characterization cases 1–4 and 10 pass unedited; `TSC`; `LINT`. Commit `chore(skill-editor): extract useSkillEditorValues from SkillEditor`.

## 4. Refinement (G3)

Depends on slice 3.

- [ ] 4.1 Create `libs/skill-editor/src/hooks/useSkillEditorRefinement.ts` with `refinementLock`, `guardRefinement`, `descriptionRefinement`, `instructionsRefinement`, `isRefining`, `resetRefinement`, `handleCancel`, `handleBack` and `handleSubmit`, verbatim. Options: `values`, `updateValues`, `initialValues`, `onRefineDescription`, `onRefineInstructions`, `isSubmitting`, `isLoading`, `hasLoadError`, `onSubmit`, `onCancel`, `onBack`. Result: `{ descriptionRefinement, instructionsRefinement, isRefining, handleCancel, handleBack, handleSubmit }` typed with `TextRefinementResult` from `@epam/ai-dial-chat-shared`. Call it right after `useAvailableHeightCap` (design D2).
- [ ] 4.2 Add `libs/skill-editor/src/hooks/tests/useSkillEditorRefinement.spec.ts`: no `onRefine*` gives no refine callback; a refinement in flight rejects a second field's refinement with an `AbortError` and blocks `handleSubmit`; after it settles `handleSubmit` calls `onSubmit` with `values`; `handleSubmit` does nothing while submitting, loading or after a load error; `handleCancel`/`handleBack` reset both refinements before calling the host; an accepted refinement goes through `updateValues`.
- Verification: `VITEST src/hooks/tests/useSkillEditorRefinement.spec.ts GUARD_SPECS` — the refinement spec and case 11 pass unedited; `TSC`; `LINT`. Commit `chore(skill-editor): extract useSkillEditorRefinement from SkillEditor`.

## 5. Metadata fields (G11)

Depends on slices 2 and 4.

- [ ] 5.1 Create `libs/skill-editor/src/hooks/useSkillMetadataFields.tsx` with `metadataValues` (and its comment), `metadataErrors`, `metadataLabels`, `handleMetadataChange` and `renderRefinableDescription`, verbatim. Options: `values`, `errors`, `labels` (as `t`), `updateValues`, `descriptionRefinement`, `onRefineDescription`, `isRefining`, `isSubmitting`, `refinementStyles`. Result: those five values. Call it at `metadataValues`' position (after `renderItemActions`, before `editorProps`, design D2).
- [ ] 5.2 Add `libs/skill-editor/src/hooks/tests/useSkillMetadataFields.spec.tsx`: `metadataValues` carries name and description with empty deployment fields; labels default to English and take overrides, with no form `ariaLabel`; a name patch updates only the name; a description patch resets the description refinement then updates; no renderer without `onRefineDescription`; the renderer wraps the textarea in a labelled refinement field disabled while refining or submitting.
- Verification: `VITEST src/hooks/tests/useSkillMetadataFields.spec.tsx GUARD_SPECS`, `TSC`, `LINT`. Commit `chore(skill-editor): extract useSkillMetadataFields from SkillEditor`.

## 6. Tree selection and expansion (G4)

- [ ] 6.1 Create `libs/skill-editor/src/hooks/useSkillFileTreeState.ts` with `internalSelectedPath`, `selectedPath`, `handleSelectedPathChange`, `internalExpandedPaths`, `expandedPaths`, `expandedPathsSet`, `handleExpandedPathsChange`, `revealFolder` and `handleOpenFromPreview`, verbatim. Options: the controlled `selectedPath`, `onSelectedPathChange`, `expandedPaths`, `onExpandedPathsChange`. Result: `{ selectedPath, handleSelectedPathChange, expandedPathsSet, handleExpandedPathsChange, revealFolder, handleOpenFromPreview }`. Call it right after `useSkillEditorRefinement`.
- [ ] 6.2 Add `libs/skill-editor/src/hooks/tests/useSkillFileTreeState.spec.ts`: defaults to `SKILL.md` and no expansion; uncontrolled changes update internally and notify; controlled values win; `revealFolder` is a no-op for an expanded path; `handleOpenFromPreview('')` selects `SKILL.md`; opening a nested folder expands only the ancestors not yet expanded plus the folder; opening a file expands its ancestors only.
- Verification: `VITEST src/hooks/tests/useSkillFileTreeState.spec.ts GUARD_SPECS` — cases 6 and 8 and the folder-preview cases pass unedited; `TSC`; `LINT`. Commit `chore(skill-editor): extract useSkillFileTreeState from SkillEditor`.

## 7. Upload dialog (G5)

Depends on slice 6.

- [ ] 7.1 Move `UploadRequest` (with its JSDoc) to `libs/skill-editor/src/models/skill-upload-request.ts`. Create `libs/skill-editor/src/hooks/useSkillUploadDialog.ts` with `DEFAULT_UPLOAD_REQUEST`, `isUploadDialogOpen`, `uploadRequest`, `openUploadDialog`, `handleSurfaceFilesDropped` (with its comment) and the `useSkillFileDropZone` call, `uploadTargetFolderPath` and `uploadDialogFileActions` (with its comment), `existingFilePaths` and `handlePickFromFileSystem`, verbatim. Options: `files`, `fileActions`, `revealFolder`. Result as in design D1, including the raw `setIsUploadDialogOpen`. Call it right after `useSkillFileTreeState`.
- [ ] 7.2 Add `libs/skill-editor/src/hooks/tests/useSkillUploadDialog.spec.ts`: `openUploadDialog` stores the request and opens; a surface drop opens with the dropped files in `Files` mode at the root, and is ignored while open; the wrapped `commitBatch` reveals a non-root target only on success; `existingFilePaths` lists file nodes only; a file-system pick opens with its entries and does nothing on an empty or cancelled pick or without `pickFromFileSystem`.
- Verification: `VITEST src/hooks/tests/useSkillUploadDialog.spec.ts GUARD_SPECS` — cases 8 and 9 and the upload, archive and file-system cases pass unedited; `TSC`; `LINT`; `BUILD`. Commit `chore(skill-editor): extract useSkillUploadDialog from SkillEditor`.

## 8. Folder creation (G8)

Depends on slice 6.

- [ ] 8.1 Create `libs/skill-editor/src/hooks/useSkillFolderCreation.ts` with `folderNameMessages`, the `useDraftFolder` call, `createFolderParentPath` (with its comment), and `handleCreateFolderClick` (with its comment), verbatim. Options: `files`, `fileActions`, `labels` (as `t`), `revealFolder`, `handleSelectedPathChange`. Result: `{ draftFolder, createFolderParentPath, setCreateFolderParentPath, handleCreateFolderClick }` (`draftFolder` typed `UseDraftFolderResult`). Call it after `useSkillEditorStyles`.
- [ ] 8.2 Add `libs/skill-editor/src/hooks/tests/useSkillFolderCreation.spec.ts`: messages default to English and take overrides; a Desktop click starts an inline draft; a Mobile click sets the dialog's parent path and starts no draft; the draft's default name comes from `newFolderDefaultName`.
- Verification: `VITEST src/hooks/tests/useSkillFolderCreation.spec.ts GUARD_SPECS` — the Create folder and mobile Create folder cases pass unedited; `TSC`; `LINT`. Commit `chore(skill-editor): extract useSkillFolderCreation from SkillEditor`.

## 9. Tree items (G9)

Depends on slices 6 and 8.

- [ ] 9.1 Create `libs/skill-editor/src/hooks/useSkillFileTreeItems.ts` with `treeItems` (and the per-breakpoint draft comment), `treeItemsWithDraft`, `selectedNode`, `selectedFolderEntries`, `isFolderSelected` (and its comment), `handleTreeItemClick` and `handleRemoveNode`, verbatim. Options: `files`, `selectedPath`, `draftNode`, `draftPath`, `fileActions`, `handleSelectedPathChange`. Result: those seven values. Call it right after `useSkillFolderCreation`.
- [ ] 9.2 Add `libs/skill-editor/src/hooks/tests/useSkillFileTreeItems.spec.ts`: `SKILL.md` is the first item; `treeItemsWithDraft` is `treeItems` itself without a draft and includes the draft otherwise; an implicit folder (only descendants) counts as selected and a stale path does not; a click on the draft row is ignored; removing the selected node or its ancestor resets to `SKILL.md`, removing a prefix-named sibling does not.
- Verification: `VITEST src/hooks/tests/useSkillFileTreeItems.spec.ts GUARD_SPECS` — case 7 and the delete and folder-preview cases pass unedited; `TSC`; `LINT`. Commit `chore(skill-editor): extract useSkillFileTreeItems from SkillEditor`.

## 10. Menus (G10)

Depends on slices 2 and 6–9.

- [ ] 10.1 Create `libs/skill-editor/src/hooks/useSkillFileMenus.tsx` with `buildAddMenuItems`, `headerAddItems`, `buildContextMenuItems` (with its issue #9301 comment), `getContextMenuItems` and `renderItemActions`, verbatim, plus the `onCreateFolder`/`extractArchive`/`pickFromFileSystem` destructuring. Options as in design D1; `menuIconClassName` is the component's `styles.menuIcon` (design D8). Result: `{ headerAddItems, getContextMenuItems, renderItemActions }`. Call it right after `useSkillFileTreeItems`. The Tabler icon imports move with it.
- [ ] 10.2 Add `libs/skill-editor/src/hooks/tests/useSkillFileMenus.spec.tsx`: the Add items list only the capabilities the host supplies, in order, with English defaults and label overrides; each item's icon carries `menuIconClassName` and `--se-menu-icon` from `menuIconCssVars`; the header target is the selected folder or the root; a folder's context menu lists the add entries then a danger Delete; a file, the draft and `SKILL.md` get no menu; `renderItemActions` gives files a Delete button and folders and `SKILL.md` none.
- [ ] 10.3 Record the hook's measured size; if it exceeds 250 lines, record the number and the reason (moved lines plus options and imports), do not trim moved code.
- Verification: `VITEST src/hooks/tests/useSkillFileMenus.spec.tsx GUARD_SPECS` — the Add dropdown and node menu cases pass unedited; `TSC`; `LINT`; `BUILD`. Commit `chore(skill-editor): extract useSkillFileMenus from SkillEditor`.

## 11. Instructions field sub-component

Depends on slices 2–4.

- [ ] 11.1 Add `libs/skill-editor/src/models/skill-instructions-field-props.ts` (`SkillInstructionsFieldProps`, a JSDoc line per prop stating any default) and `libs/skill-editor/src/components/SkillInstructionsField/SkillInstructionsField.tsx` (`FC<SkillInstructionsFieldProps>` with a one-line JSDoc), rendering the Instructions block verbatim, with `MarkdownEditorComponent` and the module-level `LazyMarkdown` moved from `SkillEditor.tsx`. Props as in design D6. `useId` ×2, `useControlErrorAssociation` and `useAvailableHeightCap` stay in `SkillEditor`; the vendor Markdown CSS imports stay in `SkillEditor.tsx` at their position, with the comment updated to name `SkillInstructionsField` (design D8). The component imports no stylesheet and is not exported from `src/index.ts`.
- [ ] 11.2 Add `libs/skill-editor/src/components/SkillInstructionsField/tests/SkillInstructionsField.spec.tsx` (mocking `@epam/ai-dial-ui-kit/editors` as the guard specs do): the fallback label renders only without refinement; the editor gets `fieldId` and the label; an edit calls `onChange`; the error renders with `errorId`; the `Suspense` fallback shows the loading label; English defaults and overrides for the label, placeholder and loading label.
- Verification: `VITEST src/components/SkillInstructionsField/tests/SkillInstructionsField.spec.tsx GUARD_SPECS` — the Instructions error-association, paste and refinement cases pass unedited; `TSC`; `LINT`; `BUILD` (CSS order unchanged). Commit `chore(skill-editor): extract SkillInstructionsField from SkillEditor`.

## 12. Close

- [ ] 12.1 Record the final numbers against the targets: `SkillEditor.tsx` lines (target under 600), `useState` (1), `useRef`/`useMemo`/`useCallback`/`useEffect`/`useLayoutEffect` (0), `eslint-disable` (0); each hook's lines (target under 250) and JSDoc; `SkillInstructionsField.tsx` lines; `exhaustive-deps` suppressions across component, hooks and sub-component (1). A file over target is recorded with its measured size and the reason, not trimmed.
- [ ] 12.2 Confirm the three `GUARD_SPECS` are unedited since slice 1 (`git diff <slice-1-sha> -- libs/skill-editor/src/components/SkillEditor/tests` is empty) and their counts match 1.6. Run `VITEST` with no file filter once (all lib specs) and record files/tests.
- [ ] 12.3 Run the host specs from `C:\tmp\f14\apps\chat`: `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run src/pages/SkillEditor/tests` (71 at baseline).
- [ ] 12.4 Check the hook call order in `SkillEditor` against design D2, and that every hook precedes the early returns.
- [ ] 12.5 `BUILD`: `dist/index.css`, `dist/index.d.ts` and `dist/components/SkillEditor/SkillEditor.d.ts` identical to the 1.3 baseline; record the `dist/index.js` size delta.
- [ ] 12.6 `TSC` and `LINT` on `SkillEditor.tsx`, `SkillInstructionsField.tsx`, both new models, every new hook and every new spec.
- [ ] 12.7 Architecture guard: `git diff <base> --stat -- libs/skill-editor/src/index.ts libs/skill-editor/README.md libs/skill-editor/package.json libs/skill-editor/src/components/SkillEditor/SkillEditor.module.scss libs/skill-editor/src/constants` is empty; grep the new files for `react-i18next`, `i18next`, `@epam/ai-dial-chat-hooks`, `@epam/ai-dial-chat-api-client`, `react-router` and `.module.scss` (none).
- [ ] 12.8 From `C:\tmp\f14`, run `npm run validate:docs` and `npm run validate:specs`. No README or `docs/` file cites the moved internals, so no doc edit is expected; confirm with the `dial-docs` skill.
- [ ] 12.9 `npm run verify:full` and `nx run-many -t typecheck lint test` run in CI or the main checkout before merge (Nx is unreliable in this worktree); record that here.

## 13. Follow-ups (out of scope; record, do not implement)

- [ ] 13.1 The Instructions height cap attaches only on `SkillEditor`'s first commit (design Open Question 1); verify in a browser and fix in its own `fix` change.
- [ ] 13.2 The Instructions error association waits for a parent render after the lazy editor resolves (design Open Question 2).
- [ ] 13.3 Fold the three copies of the `{ name, description, instructions }` seed in `useSkillEditorValues` into one helper (design D5).
- [ ] 13.4 `headerAddItems` searches `files` for the selected node instead of reusing `selectedNode`; reuse it once both live in one place.
