## Why

`libs/skill-editor/src/components/SkillEditor/SkillEditor.tsx` has 1145 lines. Its one component, `SkillEditor`, runs from line 149 to the end of the file (997 lines). It holds 8 `useState`, 5 `useRef`, 14 `useMemo`, 13 `useCallback`, 2 `useEffect` and 2 `useId`, plus `useTextRefinement` ×2, `useControlErrorAssociation`, `useAvailableHeightCap`, `useDraftFolder` and `useSkillFileDropZone`. It is item F14 (`split-skill-editor-component`, P1) of the local refactoring plan.

That state belongs to nine unrelated concerns: field values with seeding and dirty tracking, AI refinement and its cross-field lock, color and typography derivation, tree selection and expansion, the upload dialog with the surface drop zone, folder creation, the tree items, the Add and context menus, and the `MetadataForm` wiring. They are coupled only through a few values (`values`/`updateValues`, `selectedPath`, `revealFolder`, `draftPath`, `openUploadDialog`). A fix in one concern means reading past all the others. The largest callback, `buildAddMenuItems` (`SkillEditor.tsx:595`), has 11 dependencies.

`SkillEditor` is well covered: `SkillEditor.spec.tsx` (33 tests), `SkillEditorFiles.spec.tsx` (58) and `SkillEditorRefinement.spec.tsx` (8) render it, and 71 app tests in `apps/chat/src/pages/SkillEditor/tests/` render it through the host page. Some logic that moves is still not pinned by any of them (see design "Existing coverage").

## What Changes

Each state group moves into a focused, lib-internal hook in `libs/skill-editor/src/hooks/`, next to the two hooks already there (`useDraftFolder.ts`, `useSkillFileDropZone.ts`). There is one hook per file, each with JSDoc, an exported `Use…Options` and `Use…Result` interface (the `useDraftFolder.ts` shape), and a spec in `libs/skill-editor/src/hooks/tests/`. Code moves verbatim: the same bodies, dependency arrays and comments.

| New hook | Takes from the component | Moved lines (approx.) |
| --- | --- | --- |
| `useSkillEditorValues` | `values`, `valuesRef`, `updateValues`, the seeding refs, `hasReplacedFileContent`, the reseed effect (with its `exhaustive-deps` suppression), `sortedFilesKey`, `isDirtyRef` and the dirty effect | 58 |
| `useSkillEditorRefinement` | `refinementLock`, `guardRefinement`, both `useTextRefinement` calls, `isRefining`, `resetRefinement`, `handleCancel`, `handleBack`, `handleSubmit` | 55 |
| `useSkillEditorStyles` | the typography defaults, `menuIconCssVars`, `cssVars`, `dialogColors`, `editorStyles` | 45 |
| `useSkillFileTreeState` | controlled/uncontrolled `selectedPath` and `expandedPaths`, their change handlers, `revealFolder`, `handleOpenFromPreview` | 51 |
| `useSkillUploadDialog` | `isUploadDialogOpen`, `uploadRequest`, `openUploadDialog`, the surface drop handler and `useSkillFileDropZone`, `uploadDialogFileActions`, `existingFilePaths`, `handlePickFromFileSystem` | 69 |
| `useSkillFolderCreation` | `folderNameMessages`, `useDraftFolder`, `createFolderParentPath`, `handleCreateFolderClick` | 41 |
| `useSkillFileTreeItems` | `treeItems`, `treeItemsWithDraft`, `selectedNode`, `selectedFolderEntries`, `isFolderSelected`, `handleTreeItemClick`, `handleRemoveNode` | 63 |
| `useSkillFileMenus` (`.tsx`) | `buildAddMenuItems`, `headerAddItems`, `buildContextMenuItems`, `getContextMenuItems`, `renderItemActions` | 143 |
| `useSkillMetadataFields` (`.tsx`) | `metadataValues`, `metadataErrors`, `metadataLabels`, `handleMetadataChange`, `renderRefinableDescription` | 66 |

One presentational sub-component is extracted: `SkillInstructionsField` (`libs/skill-editor/src/components/SkillInstructionsField/`), the Instructions `TextRefinementField` with its label, the lazy Markdown editor, its `Suspense` fallback and the error text. `useId`, `useControlErrorAssociation` and `useAvailableHeightCap` stay in `SkillEditor` and are passed down, so their effects run exactly as today (design D6). No other JSX section is extracted.

`SkillEditor` keeps the props, the two ids, the error association and height cap, `isFilesExpanded`, `t`, `refinementStyles` (it reads the CSS module), `editorProps`, the loading and error early returns, the alert, `renderFilesPane` and the render. It drops from 1145 to under 600 lines, with 1 `useState`, no `useRef`/`useMemo`/`useCallback`/`useEffect` and no `eslint-disable`.

The first slice adds characterization tests to the three existing `SkillEditor` specs for behaviour no test pins today (design D9). Those three specs stay unedited after it.

No behaviour changes and no public API change: `libs/skill-editor/src/index.ts` exports, `SkillEditorProps`, the `dial-*` classes in `SKILL_EDITOR_CLASS`, the `./styles.css` export and the built `dist/index.css` stay the same. The new hooks, their interfaces and the sub-component are not exported from `index.ts`.

### Non-goals

- Changing `SkillEditorProps`, any label, color or typography field, `SKILL_EDITOR_CLASS`, `SkillEditor.module.scss` or the README.
- Fixing behaviour quirks found on the way. They are listed in design "Open Questions" and as follow-up tasks.
- Extracting the Files pane (`renderFilesPane`), the alert or the loading/error states into sub-components (design D7).
- Touching the host page `apps/chat/src/pages/SkillEditor/SkillEditor.tsx`, `@epam/ai-dial-chat-shared` or `@epam/ai-dial-builder-form`.

### Acceptance criteria

- `SkillEditor.tsx` is under 600 lines, with 1 `useState`, 0 `useRef`, 0 `useMemo`, 0 `useCallback`, 0 `useEffect`, 0 `useLayoutEffect` and no `eslint-disable`. Each new hook is under 250 lines and has a JSDoc summary. The measured numbers are recorded at close; a hook over its target is recorded with its measured size, not trimmed by rewriting moved code.
- Before any extraction, the characterization cases in design D9 exist and pass against the unchanged component. After that, `SkillEditor.spec.tsx`, `SkillEditorFiles.spec.tsx` and `SkillEditorRefinement.spec.tsx` pass after every slice without edits, with the counts recorded in slice 1.
- Each new hook has a spec in `libs/skill-editor/src/hooks/tests/`; `SkillInstructionsField` has one in its `tests/` folder.
- `libs/skill-editor/src/index.ts` is unchanged. A local `vite build` of the lib produces a `dist/index.css` and `dist/index.d.ts` identical to the baseline build.
- The declaration-emitting typecheck (design D10) and ESLint report nothing in touched files; `npm run validate:docs` and `npm run validate:specs` pass.

### Alternatives considered

1. **Leave the component as is** (conservative baseline). No delivery risk, but it stays a P1 god component and the unpinned branches stay unpinned.
2. **One `useSkillEditorController` hook that returns everything.** Rejected: it moves the god component into a god hook, as rejected in `split-conversation-view`, `split-conversation-page` and `split-application-form-editor`.
3. **Hooks plus relay sub-components for every JSX block** (Files pane, alert, load states). Rejected: they relay 15+ props each without removing coupling (design D7).
4. **One hook per concern plus the one self-contained sub-component** (chosen). Each hook names one concern, each slice moves one group, and effect order is preserved by construction (design D2).

### Rollback

Internal to `libs/skill-editor`, not breaking. Each slice is one commit, so `git revert` of a slice restores that group. No host, data or API change.

## Capabilities

### New Capabilities

- `skill-editor-decomposition`: which hook owns each state group of `SkillEditor`, what the component keeps, the effect-order and early-return constraints the split preserves, the public-API and stylesheet invariants, and the characterization tests that pin the behaviour.

### Modified Capabilities

None. The main specs that cite `libs/skill-editor` (`skill-editor-library`, `skill-file-tree-actions`, `skill-file-drag-drop`, `lib-public-class-names`, `project-create-ui`, `toolset-editor-library`) describe what `SkillEditor` does and which file it lives in, not which hook or local variable holds a value. `SkillEditor.tsx` keeps its path, and its state still lives in the `SkillEditor` instance, so "SkillEditor SHALL own … as internal state" in `skill-editor-library` stays true.

## Impact

- **Code:** `libs/skill-editor/src/components/SkillEditor/SkillEditor.tsx` is edited. Nine hooks are added in `libs/skill-editor/src/hooks/`, a `SkillInstructionsField` component in `libs/skill-editor/src/components/SkillInstructionsField/`, its props in `libs/skill-editor/src/models/skill-instructions-field-props.ts`, and the moved `UploadRequest` interface in `libs/skill-editor/src/models/skill-upload-request.ts`.
- **Tests:** characterization cases are added to the three `SkillEditor` specs in slice 1, which are then frozen. New specs per hook and for the sub-component. No new non-spec file under a `tests/` folder is planned; if one becomes necessary, the same slice adds the `tsconfig.lib.json` and `@nx/dependency-checks` exclusions (design D9).
- **Lib isolation:** unchanged. Every new module takes labels, colors, typography, callbacks and file actions from `SkillEditor`'s props through parameters; none imports i18n, a host module, routing or storage.
- **Bundle and styles:** the lazy Markdown editor stays a `React.lazy` boundary; the vendor Markdown CSS imports stay in `SkillEditor.tsx` at their current position, and no module outside `components/SkillEditor/` imports `SkillEditor.module.scss`, so `dist/index.css` keeps its content and order (design D8).
- **i18n:** no new user-visible strings; English defaults move verbatim with their `labels` fallbacks.
- **RTL, a11y:** none. The DOM, ids, `aria-*` wiring and the error association are unchanged.
- **Docs:** none expected. The README documents the public API only; `npm run validate:docs` confirms it at close.
- **Host app, backend, feature gating, telemetry:** unaffected.
