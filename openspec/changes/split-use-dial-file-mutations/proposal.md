## Why

`libs/chat-hooks/src/files/useDialFileMutations/useDialFileMutations.ts` is 1088 lines, and its spec `libs/chat-hooks/src/files/useDialFileMutations/tests/useDialFileMutations.spec.tsx` is 1812 lines. It is item F18 of the 2026-11 refactoring audit (P2, unblocked).

The hook is the result of an earlier split. Archived change `2026-07-21-split-use-dial-file-manager` cut the 2482-line `useDialFileManager` into a composer and five sub-hooks, and the mutations concern took everything that writes. Since then the download transfer queue (`file-manager-download-queue`), the delete navigation fix and the folder-creation validation guard (#7968) all landed in this one file. It now holds four concerns that share no state:

- **folder creation**: `isCreatingFolder`, the last-live-validation ref, `onCreateFolderValidate` and `onCreateFolder`;
- **the download queue**: `downloadBatchState`, three refs, a requestAnimationFrame coalescer, an unmount effect, `onDownloadFiles`, three cancel/clear callbacks and a module-level id counter;
- **delete**: `isDeleting` and `onDeleteFiles` with its owner-coordinate mapping and current-folder navigation;
- **transfer**: `isRenaming`, `isCopying` and `isMoving`, the shared copy/move `AbortController`, `onRenameValidate`, `onCopyFiles`, `onMoveToFiles` (204 lines) and `cancelCopyMove`.

No callback reads another concern's state. Only the transfer callbacks gate on each other (`isCopying || isMoving || isRenaming`) and share one abort controller. A fix to the download queue still means reading past rename aggregation, and the 1812-line spec repeats that mix.

## What Changes

The public API does not change. `useDialFileMutations`, `UseDialFileMutationsOptions` and `UseDialFileMutationsResult` stay exported from `@epam/ai-dial-chat-hooks` and `@epam/ai-dial-chat-hooks/file-manager` with the same names, fields, types and semantics. No new symbol is exported from either entry point, and the README does not change.

New modules sit in the `useDialFileMutations/` folder, following the folder-local layout of `libs/chat-hooks/src/conversation/useConversationStream/` (archived change `2026-11-05-split-use-conversation-stream`). Code moves verbatim, with the same `useCallback` bodies, dependency arrays and comments:

- **`dial-file-mutations.types.ts`** holds `UseDialFileMutationsOptions` and `UseDialFileMutationsResult`. `useDialFileMutations.ts` re-exports them with an explicit `export type { … }` list, so the `export *` lines in `libs/chat-hooks/src/index.ts` and `libs/chat-hooks/src/entry-points/file-manager.ts` keep exporting them. The sub-hooks take `Pick<>`s of the options type without importing the composer file.
- **`useDialFolderCreation.ts`** holds `isCreatingFolder`, `lastLiveValidationErrorRef`, `onCreateFolderValidate` and `onCreateFolder`.
- **`useDialFileDownloads.ts`** holds `downloadBatchState`, the controller, pending-percent and frame refs, `patchDownload`, `scheduleDownloadPercent`, the frame-cancel unmount effect, `onDownloadFiles`, `cancelDownloadFile`, `cancelAllDownloads`, `clearDownloadBatch`, the derived `isDownloading`, and the module-level `createDownloadEntryId` counter.
- **`useDialFileDelete.ts`** holds `isDeleting` and `onDeleteFiles`.
- **`useDialFileTransfer.ts`** holds `isRenaming`, `isCopying`, `isMoving`, `copyMoveAbortControllerRef`, `onRenameValidate`, `onCopyFiles`, `onMoveToFiles` and `cancelCopyMove`. They stay in one hook because the gate and the abort controller are shared.
- **`file-name-validation.ts`** holds two pure functions with the validator bodies: `getNewFolderNameError` and `getRenameNameError`. The two `useCallback` wrappers keep their dependency arrays, and the create-folder wrapper still writes `lastLiveValidationErrorRef`.
- **`transfer-outcome.ts`** holds pure helpers taken from `onMoveToFiles` and `onCopyFiles`: the rename/move failure and success counting, the copy-versus-duplicate `FileOperationKind` choice, the renamed-browsed-folder path rewrite and the affected-parent-key set.

`useDialFileMutations.ts` becomes a composer of about 130 lines, including the re-export. It calls the four hooks and returns the same object literal, with the same field order and no `useMemo`, so each render still returns a new object. The composer in `libs/chat-hooks/src/files/useDialFileManager/useDialFileManager.ts` wraps the validators with `[mutations, buildValidationErrorMessage]` and relies on that.

The spec splits along the same seams. A shared `tests/dial-file-mutations-harness.ts` holds `BUCKET`, `makeFilesApi`, `makeDownloadDestination` and `renderMutations`, each defined once. Describe blocks move verbatim into per-concern spec files that still render the public `useDialFileMutations` through the harness, so no assertion or call shape changes. New cases cover only the new pure modules and the composer's result keys.

### Non-goals

- `useDialFileListing` (897 lines, 15 `useState`). The audit table tags it F18 too, but it owns the cache seam that all four sibling hooks consume, and 16 main specs cite its members. Splitting it changes the composer's wiring and every sibling's options, while this change touches neither. It is filed as follow-up F18b (design D7).
- Changing `UseDialFileManagerResult`, `useDialFileManagerSections`, `useFileAttachmentPicker` or any `apps/chat` consumer.
- Memoizing the returned object or changing any callback identity rule, even where it would be an improvement (design D4).
- Exporting the new hooks or pure helpers, or editing the README.
- Fixing the stale `isAnyOperationInProgress` list in the main spec `dial-file-manager-hook-decomposition` (it names `isDownloading`, and the code excludes it). This is recorded as an open question.

### Acceptance criteria

- `useDialFileMutations.ts` is under 140 lines. `useDialFileTransfer.ts` is under 400 lines, `useDialFileDownloads.ts` under 340, and every other new module under 220. Each has a JSDoc summary. The actual numbers are recorded in `tasks.md`.
- The exports of `libs/chat-hooks/src/index.ts` and `libs/chat-hooks/src/entry-points/file-manager.ts` are unchanged. No new name is reachable from either.
- Every `useCallback` keeps its dependency array, apart from renames forced by moving the code (design D4). No `react-hooks/exhaustive-deps` suppression is added.
- The per-concern spec files hold the original 62 `it`/`it.each` occurrences (64 executed tests) with unchanged assertions. No spec file is over about 450 lines, and each fixture is defined once.
- `libs/chat-hooks/src/files/useDialFileManager/tests/useDialFileManager.spec.tsx` (80 tests), `libs/chat-hooks/src/files/useDialFileManagerSections/tests/useDialFileManagerSections.spec.tsx` and `libs/chat-hooks/src/files/useFileAttachmentPicker/tests/useFileAttachmentPicker.spec.ts` pass unedited.
- `npm run validate:specs`, `npm run validate:docs` and `openspec validate split-use-dial-file-mutations --strict` pass. CI's `verify:full` passes.

### Alternatives considered

1. **Leave the file and only split the spec** (conservative baseline). This has no delivery risk, but the 1088-line hook stays where the next file-manager feature lands.
2. **Pure-helper extraction only.** Move the bodies of `onMoveToFiles`, `onCopyFiles`, `onDeleteFiles` and `onDownloadFiles` into context-taking functions, and keep every `useState` in the hook. This was rejected because the hook would still own four concerns' state, and the download queue's refs and effect would stay mixed with transfer state.
3. **One hook per concern, plus pure helpers where a callback body does arithmetic** (chosen). The seams match state ownership, so no hook passes state to another. The composer stays a pass-through, and each slice moves one contiguous block.
4. **One hook per operation** (separate rename, copy and move hooks). This was rejected because `onCopyFiles` and `onMoveToFiles` read each other's in-flight flags and share `copyMoveAbortControllerRef`. Splitting them would mean passing state between hooks, which `2026-11-30-split-conversation-page` alternative 2 also rejected.

### Rollback

The change is internal to `libs/chat-hooks` and is not breaking. Each slice is its own commit. `git revert` of a slice restores that block, with no consumer, API, data or host change.

### Library isolation

No integration knowledge moves. Every network call still goes through the injected `DialFilesApi` port. Downloads still go through the injected `DownloadDestinationHandlers`. Outcomes are still reported through `onNotification`/`onOperationSuccess`, which `apps/chat/src/components/DialFileManagerShell/useDialFileManagerHostOptions.ts` maps to translated toasts. No new import of the generated client, app context, i18n or browser storage is added.

### i18n

There are no new user-visible strings and no new labels or keys.

## Capabilities

### New Capabilities

- `dial-file-mutations-hook-decomposition`: which module inside `useDialFileMutations/` owns each state, ref, effect and callback of `useDialFileMutations`. It also covers the guarantee that the public options and result, the dependency arrays and the result's identity behaviour are unchanged, how the spec is split, and how other specs' references to `useDialFileMutations` members resolve.

### Modified Capabilities

None. The specs that cite `useDialFileMutations` describe what the hook does, and that does not change:

- `chat-hooks-file-manager-mutations`;
- `dial-file-manager-hook-decomposition` (its ownership map keeps `useDialFileMutations` as the owner of the mutation fields; the hook now delegates internally);
- `chat-hooks-file-manager-composition`;
- `entity-operation-notifications`;
- `file-manager-copy-move`, `file-manager-rename-ui`, `file-manager-duplicate`;
- `file-manager-delete-ui`, `file-manager-download`, `file-manager-download-queue`;
- `file-manager-folder-creation`, `file-manager-operation-ux`.

Several of them name a member "in `useDialFileMutations`" together with its `useCallback` dependency list. The new capability's ownership table resolves those names, and the dependency lists stay literally true.

## Impact

- **Code:** `libs/chat-hooks/src/files/useDialFileMutations/useDialFileMutations.ts` is edited. Seven modules are added in the same folder.
- **Tests:** `tests/useDialFileMutations.spec.tsx` is replaced by a harness and per-concern spec files. New specs are added for the pure helpers. The composer, sections and picker specs are untouched.
- **Consumers (contract unchanged):** `useDialFileManager` is the only importer. `apps/chat` reaches the hook only through `useDialFileManagerSections` in `DialFileManagerPage.tsx`, `DialFileManagerModal.tsx` and `useDialFileManagerHostOptions.ts`.
- **Bundle:** none. The modules are imported only by `useDialFileMutations.ts`, and `sideEffects` is unchanged.
- **Docs:** none. The README section `### useDialFileMutations` documents only the unchanged public surface.
- **Unaffected:** backend, `@epam/ai-dial-chat-api-client`, `@epam/ai-dial-chat-shared`, i18n, RTL, a11y, telemetry and feature gating.
