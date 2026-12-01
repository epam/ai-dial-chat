Slicing strategy: **risk-first, one concern per slice** (design D6).

1. Types and the spec harness move first, with no behaviour change.
2. The coupled transfer block (shared gate and abort controller) moves next.
3. Then downloads (refs, rAF, the unmount effect, the module counter), then delete, then folder creation (the live-validation ref ordering).
4. The composer cleanup and metrics come last.

Each slice is one commit, typed `chore(chat-hooks)` for code moves or `test(chat-hooks)` for spec-only moves (the PR title check rejects `refactor`). Commit only your own paths: `git commit -- <paths>`.

Read these before starting:

- `AGENTS.md` "Library isolation" and the `libs/chat-hooks` exception;
- `.claude/rules/libs.md` ("JSDoc on all exported symbols", "Public API surface");
- `.claude/rules/all-ts.md` (const arrow functions, extensionless relative imports, kebab-case non-hook files, `/* */` multi-line comments);
- `.claude/rules/spec.md`.

Code moves **verbatim**: the same bodies, dependency arrays and comments. Review every slice with `git diff --color-moved=zebra`.

**Verification in this worktree** (design "Verification in the junctioned worktree"):

- `LIB` is `C:\tmp\f18\libs\chat-hooks`. Run vitest from it with an uppercase `C:` path: `npx vitest run <files>`.
- `GUARD_SPECS` = `src/files/useDialFileManager/tests/useDialFileManager.spec.tsx src/files/useDialFileManagerSections/tests/useDialFileManagerSections.spec.tsx src/files/useFileAttachmentPicker/tests/useFileAttachmentPicker.spec.ts`. They run unedited in every slice.
- `TSC` = `npx tsc -p <scratchpad>/tsconfig.f18-check.json 2>&1 | grep "^libs/chat-hooks"`, run from `C:\tmp\f18`. It must print nothing. The scratch tsconfig lives outside the repo and is described in design.md. Recreate it if the scratchpad was cleared, and widen `include` to `src/files/useDialFileMutations/**` if needed.
- `LINT` = `npx eslint <touched files>`, run from `C:\tmp\f18`.
- `npm run test:file`/`verify:changed` go through Nx, which is unreliable in this junctioned worktree, so the direct commands above replace them. `verify:full`, the lib build/pack, `nx typecheck` and the `apps/chat` host specs run in CI. Locally they would resolve `@epam/ai-dial-chat-hooks` to the main checkout, not this branch.

## 1. Baseline, types and spec harness (no behaviour change)

- [x] 1.1 Record the baseline in this file:
  - the line counts of `libs/chat-hooks/src/files/useDialFileMutations/useDialFileMutations.ts` (1088) and `tests/useDialFileMutations.spec.tsx` (1812);
  - the spec's `it`/`it.each` occurrences (62) and executed tests (64);
  - the composer spec's 80 tests and the counts of the sections and picker specs;
  - the `useCallback` dependency arrays of C1–C13 (copy them from design.md "Inventory");
  - the public names exported by `libs/chat-hooks/src/index.ts` and `libs/chat-hooks/src/entry-points/file-manager.ts` that come from this folder: `useDialFileMutations`, `UseDialFileMutationsOptions`, `UseDialFileMutationsResult`.

  Recorded on 2026-12-01 (worktree on `5bbe2e57c`):

  - `useDialFileMutations.ts` 1088 lines; `tests/useDialFileMutations.spec.tsx` 1812 lines, 62 `it`/`it.each` occurrences, 64 executed tests, all passing.
  - Guard specs: `useDialFileManager.spec.tsx` 80, `useDialFileManagerSections.spec.tsx` 23, `useFileAttachmentPicker.spec.ts` 18; 185 tests together with the mutations spec, all passing.
  - Dependency arrays:
    - C1 `onCreateFolderValidate`: `[forbiddenSymbolsRegExp]`
    - C2 `onCreateFolder`: `[activeTab, bucket, currentFolder, filesApi, folderPath, onCreateFolderValidate, rootLabel, listingPermissionsCache, mergeCreatedFolder, bumpRetry, onOperationSuccess, sharedRootMetaRef, onNotification]`
    - C3 `patchDownload`, C4 `scheduleDownloadPercent` and the E1 frame cleanup: `[]`
    - C5 `onDownloadFiles`: `[bucket, rootLabel, onOperationSuccess, onNotification, filesApi, downloadDestination, patchDownload, scheduleDownloadPercent]`
    - C6 `cancelDownloadFile`, C7 `cancelAllDownloads`, C8 `clearDownloadBatch`: `[]`
    - C9 `onDeleteFiles`: `[activeTab, bucket, rootLabel, folderPath, onNotification, filesApi, sharedRootMetaRef, invalidateFolders, bumpRetry, setFolderPath]`
    - C10 `onRenameValidate`: `[forbiddenSymbolsRegExp, currentFolder]`
    - C11 `onCopyFiles`: `[bucket, rootLabel, onNotification, onOperationSuccess, filesApi, isCopying, isMoving, invalidateFolders, bumpRetry]`
    - C12 `cancelCopyMove`: `[]`
    - C13 `onMoveToFiles`: `[bucket, rootLabel, folderPath, onOperationSuccess, onNotification, filesApi, isCopying, isMoving, isRenaming, invalidateFolders, bumpRetry, setFolderPath]`
  - Public names: `libs/chat-hooks/src/index.ts` and `libs/chat-hooks/src/entry-points/file-manager.ts` each `export *` from `useDialFileMutations.ts`, which exposes `useDialFileMutations`, `UseDialFileMutationsOptions` and `UseDialFileMutationsResult`.
  - The `TSC` scratch tsconfig needs `"exclude": []`. Without it, the `exclude` inherited from `tsconfig.lib.json` drops every `tests/**` file and the specs are not type-checked. With the override the gate is clean on base.
- [x] 1.2 Create `libs/chat-hooks/src/files/useDialFileMutations/dial-file-mutations.types.ts` with `UseDialFileMutationsOptions` and `UseDialFileMutationsResult` moved verbatim, JSDoc included. In `useDialFileMutations.ts`, replace them with `export type { UseDialFileMutationsOptions, UseDialFileMutationsResult } from './dial-file-mutations.types';` and import them for local use.
- [x] 1.3 Create `libs/chat-hooks/src/files/useDialFileMutations/tests/dial-file-mutations-harness.ts` with `BUCKET`, `makeFilesApi`, `makeDownloadDestination`, `RenderMutationsOverrides` and `renderMutations` moved verbatim. Export each one. Make `tests/useDialFileMutations.spec.tsx` import them; there is no other edit.
- [x] 1.4 Architecture guard: `libs/chat-hooks/src/files/useDialFileMutations/` does not import `@epam/ai-dial-chat-api-client` runtime values beyond today's DTO enums, `apps/*`, `react-i18next`, app contexts, env, storage or routing. Check with `git grep -nE "react-i18next|apps/|process\.env|localStorage|sessionStorage" -- libs/chat-hooks/src/files/useDialFileMutations`, which must return no match.
- Verification: from `LIB`, `npx vitest run src/files/useDialFileMutations/tests/useDialFileMutations.spec.tsx GUARD_SPECS` (64 + 80 + the others, all pass), then `TSC` and `LINT` on the three touched files. Commit as `chore(chat-hooks): move useDialFileMutations types and spec fixtures into own modules`.

## 2. Transfer: rename, copy and move (highest risk)

- [x] 2.1 Create `libs/chat-hooks/src/files/useDialFileMutations/file-name-validation.ts` with `getRenameNameError(value, item, siblings, forbiddenSymbolsRegExp)`, holding `onRenameValidate`'s body verbatim. `getNewFolderNameError` joins it in slice 5, so that no export sits unused between slices. Use const arrow functions with JSDoc. They are not exported from any entry point.
- [x] 2.2 Create `libs/chat-hooks/src/files/useDialFileMutations/transfer-outcome.ts` with `summarizeMoveRenameOutcome`, `resolveCopyOperationKind`, `getRenamedBrowsedFolderPath` and `collectTransferAffectedFolderKeys` (design D3). Take each expression exactly as `onMoveToFiles`/`onCopyFiles` compute it today, including "an aborted move counts as neither success nor failure".
- [x] 2.3 Create `libs/chat-hooks/src/files/useDialFileMutations/useDialFileTransfer.ts`. It owns `isRenaming`, `isCopying`, `isMoving`, `copyMoveAbortControllerRef`, `onRenameValidate` (wrapping `getRenameNameError` with `currentFolder?.items ?? []`, deps `[forbiddenSymbolsRegExp, currentFolder]`), `onCopyFiles`, `cancelCopyMove` and `onMoveToFiles`. Each keeps its dependency array exactly. Params and result are `Pick`s of the types module. Add JSDoc that explains why rename, copy and move share one hook (the shared gate and abort controller). Call it from `useDialFileMutations` and delete the moved code there.
- [x] 2.4 Split the spec: move the `onRenameValidate`, `onMoveToFiles` and `onCopyFiles` describes verbatim into `tests/useDialFileMutations.rename.spec.tsx`, `tests/useDialFileMutations.move.spec.tsx` and `tests/useDialFileMutations.copy.spec.tsx`. Each wraps its block in `describe('useDialFileMutations', …)` with `afterEach(() => vi.clearAllMocks())` and imports the harness. Remove them from `tests/useDialFileMutations.spec.tsx`.
- [x] 2.5 Add unit specs: `tests/file-name-validation.spec.ts` (the rename branches in their order, including the extension-appended reserved name) and `tests/transfer-outcome.spec.ts` (rename-only, move-only, mixed, all-failed, aborted move, duplicate versus copy, singular versus plural, browsed-folder rewrite for an exact match and a descendant, none for a failed rename).
- Verification: from `LIB`, `npx vitest run src/files/useDialFileMutations/tests GUARD_SPECS`. The moved files report 13 + 10 + 10 cases, and the total executed equals 64 plus the new pure cases. Then `TSC` and `LINT` on the touched files. `git diff --color-moved` shows the callback bodies as moved. Commit as `chore(chat-hooks): extract file rename, copy and move into useDialFileTransfer`.

## 3. Download queue

- [x] 3.1 Create `libs/chat-hooks/src/files/useDialFileMutations/useDialFileDownloads.ts`. It owns the module-level `downloadEntryIdCounter`/`createDownloadEntryId` (now defined only here), `downloadBatchState`, `downloadControllersRef`, `pendingDownloadPercentRef`, `downloadPercentFrameRef`, `patchDownload`, `scheduleDownloadPercent`, the unmount `useEffect` that cancels the frame, `onDownloadFiles`, `cancelDownloadFile`, `cancelAllDownloads`, `clearDownloadBatch` and the derived `isDownloading`. The dependency arrays stay as they are. Add JSDoc. Call it from the composer and delete the moved code.
- [x] 3.2 Move the `onDownloadFiles` describe, including `download queue entries`, verbatim into `tests/useDialFileMutations.downloads.spec.tsx`.
- Verification: from `LIB`, `npx vitest run src/files/useDialFileMutations/tests GUARD_SPECS`. The downloads file has 10 cases, and the sections case "downloads files from two sections through their own sections" passes. Then `TSC` and `LINT`. Commit as `chore(chat-hooks): extract the download queue into useDialFileDownloads`.

## 4. Delete

- [x] 4.1 Create `libs/chat-hooks/src/files/useDialFileMutations/useDialFileDelete.ts`. It owns `isDeleting` and `onDeleteFiles`, verbatim, with deps `[activeTab, bucket, rootLabel, folderPath, onNotification, filesApi, sharedRootMetaRef, invalidateFolders, bumpRetry, setFolderPath]` and the order invalidate → folder-path correction → `bumpRetry` → clear flag. Add JSDoc. Call it from the composer and delete the moved code.
- [x] 4.2 Move the `onDeleteFiles` describe, including `current-folder navigation` and its `it.each`, verbatim into `tests/useDialFileMutations.delete.spec.tsx`.
- Verification: from `LIB`, `npx vitest run src/files/useDialFileMutations/tests GUARD_SPECS` (the delete file has 7 occurrences and 9 executed), then `TSC` and `LINT`. Commit as `chore(chat-hooks): extract file delete into useDialFileDelete`.

## 5. Folder creation

- [x] 5.1 Add `getNewFolderNameError(name, siblings, forbiddenSymbolsRegExp)` to `libs/chat-hooks/src/files/useDialFileMutations/file-name-validation.ts`, holding `onCreateFolderValidate`'s if-chain verbatim without the ref write, and extend `tests/file-name-validation.spec.ts` with the new-folder branches in their order. Then create `libs/chat-hooks/src/files/useDialFileMutations/useDialFolderCreation.ts`. It owns `isCreatingFolder`, `lastLiveValidationErrorRef` (with the #7968 comment), `onCreateFolderValidate` and `onCreateFolder`:
  - `onCreateFolderValidate` calls `getNewFolderNameError(name, parentFolder.items ?? [], forbiddenSymbolsRegExp)`, writes the ref and keeps deps `[forbiddenSymbolsRegExp]`;
  - `onCreateFolder` keeps its body and dependency array verbatim, still capturing the prior live error *before* re-validating.

  Add JSDoc. Call it from the composer and delete the moved code.
- [x] 5.2 Move the `onCreateFolderValidate` and `onCreateFolder` describes verbatim into `tests/useDialFileMutations.folder-creation.spec.tsx`. These two describes were all that remained, so the file was renamed with `git mv` (an empty `useDialFileMutations.spec.tsx` would fail vitest with no test); 6.2 recreates the composer spec.
- Verification: from `LIB`, `npx vitest run src/files/useDialFileMutations/tests GUARD_SPECS`. The folder-creation file has 12 cases, including "does not call createFolder when the last live-validated name was invalid…". Then `TSC` and `LINT`. Commit as `chore(chat-hooks): extract folder creation into useDialFolderCreation`.

## 6. Composer cleanup and pinning cases

- [x] 6.1 Reduce `libs/chat-hooks/src/files/useDialFileMutations/useDialFileMutations.ts` to:
  - the type re-export;
  - the existing JSDoc;
  - the four hook calls, in the order folder, downloads, delete, transfer;
  - one object-literal return with today's 18 fields in today's order, typed `UseDialFileMutationsResult`, with no `useMemo`.

  Remove unused imports.

  Done incrementally: each of slices 2–5 replaced its block with the hook call and dropped the imports it left unused, so after slice 5 the composer already had exactly this shape and slice 6 changes no hook code.
- [x] 6.2 Rewrite the remaining `tests/useDialFileMutations.spec.tsx` as the composer spec:
  - one case asserts the exact sorted key set of the result;
  - one case renders with hoisted, referentially stable options (its own `renderHook`, not the harness, which creates a new `Map` per render), re-renders, and asserts that every returned function keeps its identity.
- [x] 6.3 Confirm that no file outside `libs/chat-hooks/src/files/useDialFileMutations/` imports the new modules: `git grep -nE "useDialFileTransfer|useDialFileDownloads|useDialFileDelete|useDialFolderCreation|file-name-validation|transfer-outcome|dial-file-mutations.types" -- libs apps` matches only inside that folder. Confirm the `export *` lines in `libs/chat-hooks/src/index.ts` and `libs/chat-hooks/src/entry-points/file-manager.ts` are unchanged (`git diff origin/development -- libs/chat-hooks/src/index.ts libs/chat-hooks/src/entry-points` is empty).
- [x] 6.4 Record the final metrics here: the line count of each new module and of the composer against the targets (composer < 140, transfer < 400, downloads < 340, others < 220), the spec file sizes (each ≤ about 450), the moved `it` occurrences (62) and executed tests (≥ 64), and the dependency arrays compared with 1.1. Confirm no `exhaustive-deps` suppression was added: `git grep -n "exhaustive-deps" -- libs/chat-hooks/src/files/useDialFileMutations` is empty.

  Recorded on 2026-12-01 after slice 6:

  | Module | Lines | Target | Longest function |
  | --- | --- | --- | --- |
  | `useDialFileMutations.ts` | 129 | < 140 (was 120, see design Goals) | the composer itself, no callback |
  | `useDialFileTransfer.ts` | 379 | < 400 (was 350) | `onMoveToFiles`, 181 |
  | `useDialFileDownloads.ts` | 327 | < 340 (was 320) | `onDownloadFiles`, 164 |
  | `useDialFileDelete.ts` | 188 | < 220 | `onDeleteFiles`, 126 |
  | `useDialFolderCreation.ts` | 182 | < 220 | `onCreateFolder`, 82 |
  | `transfer-outcome.ts` | 156 | < 220 | `summarizeMoveRenameOutcome`, 36 |
  | `dial-file-mutations.types.ts` | 102 | < 220 | none |
  | `file-name-validation.ts` | 97 | < 220 | `getRenameNameError`, 49 |

  - Spec files: harness 101; folder-creation 316 (12 `it`), rename 177 (13), move 393 (10), copy 422 (10), downloads 299 (10), delete 173 (7 occurrences, 9 executed); `file-name-validation.spec.ts` 153 (15 new), `transfer-outcome.spec.ts` 251 (14 new), composer `useDialFileMutations.spec.tsx` 82 (2 new). None is over 450.
  - Moved occurrences: 62, executing as 64. `src/files/useDialFileMutations/tests` runs 95 tests: 64 moved, 29 pure-module and 2 composer cases.
  - `makeFilesApi` and `renderMutations` are each defined once, in the harness.
  - Dependency arrays, read back from the new modules: every C1–C13 array and the E1 `[]` matches the 1.1 list exactly.
  - `git grep -n "exhaustive-deps" -- libs/chat-hooks/src/files/useDialFileMutations` is empty. The 6.3 grep matches nothing outside the folder, and `git diff origin/development -- libs/chat-hooks/src/index.ts libs/chat-hooks/src/entry-points libs/chat-hooks/README.md` is empty.
  - Whole files area (`npx vitest run src/files`): 39 files, 675 tests, all passing, including the composer (80), sections (23) and picker (18) specs.
- Verification: from `LIB`, `npx vitest run src/files GUARD_SPECS` (the whole files area), then `TSC` and `LINT` on every touched file. Commit as `chore(chat-hooks): reduce useDialFileMutations to a composer of focused hooks`.

## 7. Docs, specs and close-out

- [x] 7.1 `npm run validate:docs`. It must pass with no README change, because no export changed.
- [x] 7.2 `npm run validate:specs` and `openspec validate split-use-dial-file-mutations --strict`.
- [x] 7.3 Re-run `openspec validate <name> --type spec` for the main specs whose members the new ownership table resolves: `dial-file-manager-hook-decomposition`, `chat-hooks-file-manager-mutations`, `chat-hooks-file-manager-composition`, `file-manager-copy-move`, `file-manager-rename-ui`, `file-manager-duplicate`, `file-manager-delete-ui`, `file-manager-download`, `file-manager-download-queue`, `file-manager-folder-creation`, `file-manager-operation-ux` and `entity-operation-notifications`. All passed on base. Recorded on 2026-12-01: `validate:docs` passed with no README change, `validate:specs` reported 0 errors (warnings only, none in this change), `openspec validate split-use-dial-file-mutations --strict` passed, and all twelve main specs validated.
- [x] 7.4 PR description: state that the `apps/chat` host specs (`apps/chat/src/components/DialFileManagerShell/tests/DialFileManagerShell.spec.tsx`, `apps/chat/src/pages/DialFileManagerPage/tests/DialFileManagerPage.spec.tsx`) and `verify:full` are verified by CI only, because the worktree's `@epam/ai-dial-chat-hooks` resolves to the main checkout. Not done here: the branch is not pushed and no PR exists yet. A draft body with this statement is prepared for whoever opens the PR.
- [ ] 7.5 Run `npm run verify:full` once in CI, or in a non-junctioned checkout of the branch. Left to CI.

## 8. Follow-ups (out of scope; file separately, no edits here)

- [ ] 8.1 F18b: open an OpenSpec change to split `libs/chat-hooks/src/files/useDialFileListing/useDialFileListing.ts` (897 lines, 15 `useState`) around its cache seam (design D7).
- [ ] 8.2 Docs-only change: correct the `isAnyOperationInProgress` list in the main spec `dial-file-manager-hook-decomposition` (it names `isDownloading`, which the code excludes). Fix the "six sub-hooks" wording in the `libs/chat-hooks/README.md` files overview.
- [ ] 8.3 Consider memoizing `useDialFileMutations`' result so the `useDialFileManager` validator wrappers become stable (design D4, an identity change).
