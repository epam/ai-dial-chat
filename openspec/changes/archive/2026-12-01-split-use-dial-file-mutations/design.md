## Context

`useDialFileMutations` (`libs/chat-hooks/src/files/useDialFileMutations/useDialFileMutations.ts`, 1088 lines) is one of the five sub-hooks that `useDialFileManager` (`libs/chat-hooks/src/files/useDialFileManager/useDialFileManager.ts`, 287 lines) composes. Archived change `2026-07-21-split-use-dial-file-manager` created it. That change's conventions still apply here:

- sibling hooks reach the listing cache only through the narrow callbacks `useDialFileListing` exposes (`invalidateFolders`, `bumpRetry`, `mergeCreatedFolder`, `setFolderPath`, plus the read-only `folderPath`, `currentFolder`, `listingPermissionsCache` and `sharedRootMetaRef`), never through shared `useState` (its D1);
- cross-cutting inputs are plain parameters, not context (its D2);
- describe blocks move verbatim (its spec-split risk).

Since then the hook moved from `apps/chat` into `@epam/ai-dial-chat-hooks` behind the injected `DialFilesApi` port, and the main specs `chat-hooks-file-manager-mutations` and `dial-file-manager-hook-decomposition` now describe it.

The closest in-lib precedent for this change's layout is `2026-11-05-split-use-conversation-stream`. It kept the public hook file, moved its exported interfaces into a folder-local types module re-exported with `export type { … }`, and added sub-hooks (`useStopGeneration.ts`, `useStreamPathState.ts`) and pure modules (`stream-errors.ts`) next to it in `libs/chat-hooks/src/conversation/useConversationStream/`. The spec was split by describe block into per-concern files over one shared harness (`tests/conversation-stream-harness.ts`).

### Inventory (declaration order today)

Options: `filesApi`, `bucket`, `rootLabel`, `activeTab`, `folderPath`, `currentFolder`, `sharedRootMetaRef`, `listingPermissionsCache`, `invalidateFolders`, `bumpRetry`, `mergeCreatedFolder`, `setFolderPath`, `onNotification?`, `onOperationSuccess?`, `downloadDestination`, `forbiddenSymbolsRegExp?`.

| # | Member | Kind | What it does | Closes over (deps) | `DialFilesApi` call | Outcome reporting | Concern |
| --- | --- | --- | --- | --- | --- | --- | --- |
| M0 | `downloadEntryIdCounter`, `createDownloadEntryId` | module state + arrow fn | id `download-<now>-<n>` unique across batches | — | — | — | download |
| S1 | `isCreatingFolder` | `useState` | create-folder in flight | — | — | — | folder |
| S2 | `downloadBatchState` | `useState<FileDownloadBatchState \| null>` | transfer-queue rows | — | — | — | download |
| R1 | `downloadControllersRef` | `useRef(Map<id, AbortController>)` | per-download abort | — | — | — | download |
| R2 | `pendingDownloadPercentRef` | `useRef(Map<id, number \| undefined>)` | percent updates waiting for the next frame | — | — | — | download |
| R3 | `downloadPercentFrameRef` | `useRef<number \| null>` | pending `requestAnimationFrame` handle | — | — | — | download |
| S3 | `isDeleting` | `useState` | delete in flight | — | — | — | delete |
| S4–S6 | `isRenaming`, `isCopying`, `isMoving` | `useState` | transfer in-flight flags; also the mutual gate | — | — | — | transfer |
| R4 | `copyMoveAbortControllerRef` | `useRef<AbortController \| null>` | shared copy/move abort | — | — | — | transfer |
| R5 | `lastLiveValidationErrorRef` | `useRef` | last typed validation error, so `onCreateFolder` refuses a name the grid split on `/` (#7968) | — | — | — | folder |
| C1 | `onCreateFolderValidate` | `useCallback` | empty → forbidden symbols → reserved marker → >255 → case-insensitive sibling in `parentFolder.items`; writes R5 | `[forbiddenSymbolsRegExp]` | — | — | folder |
| C2 | `onCreateFolder` | `useCallback`, async, resolves `boolean` | parses the virtual path, picks `currentFolder` or a synthetic parent, consumes and clears R5, re-validates, resolves owner coordinates on the Shared tab, calls the API, `mergeCreatedFolder` + `bumpRetry` | `[activeTab, bucket, currentFolder, filesApi, folderPath, onCreateFolderValidate, rootLabel, listingPermissionsCache, mergeCreatedFolder, bumpRetry, onOperationSuccess, sharedRootMetaRef, onNotification]` | `createFolder` | `FolderCreated` success event; `FolderCreateFailed` notification | folder |
| C3 | `patchDownload` | `useCallback` | drops the pending percent and patches one row | `[]` | — | — | download |
| C4 | `scheduleDownloadPercent` | `useCallback` | coalesces percent updates into one `setState` per animation frame, only for `Downloading` rows | `[]` | — | — | download |
| E1 | frame cleanup | `useEffect` | `cancelAnimationFrame` on unmount | `[]` | — | — | download |
| C5 | `onDownloadFiles` | `useCallback`, fire-and-forget `run()` | picks a filename and MIME type, resolves the destination (a cancel stops it), appends a `Downloading` row, then either one file (`resolveDialFileApiPath`, `Content-Length`) or an archive (`ArchiveItemDto[]`, `estimateArchiveSize`); wraps the body with `withDownloadProgress`, calls `triggerDownload`, settles the row as Completed/Cancelled/Failed (`resolveTransferFailureReason`) | `[bucket, rootLabel, onOperationSuccess, onNotification, filesApi, downloadDestination, patchDownload, scheduleDownloadPercent]` | `downloadFile`, `downloadArchive` (both get `signal`) | `FileDownloaded`/`FilesDownloaded` success events; `DownloadFileFailed`/`DownloadFilesFailed` notifications | download |
| C6–C8 | `cancelDownloadFile`, `cancelAllDownloads`, `clearDownloadBatch` | `useCallback` | abort one; abort all; clear the pending map and set the batch to `null` | `[]` | — | — | download |
| D1 | `isDownloading` | derived per render | `isDownloadInProgress(downloadBatchState)` | — | — | — | download |
| C9 | `onDeleteFiles` | `useCallback`, fire-and-forget | builds `DeleteItemDto[]` (owner coordinates on Shared), collects deleted listing-space folder paths, reports success and partial failure (first 3 names + rest), invalidates the affected parent and own keys, moves above the outermost deleted ancestor of `folderPath`, `bumpRetry` | `[activeTab, bucket, rootLabel, folderPath, onNotification, filesApi, sharedRootMetaRef, invalidateFolders, bumpRetry, setFolderPath]` | `deleteFiles` | `FilesDeleted` (Success variant), `FilesDeletePartiallyFailed`, `DeleteFailed` notifications | delete |
| C10 | `onRenameValidate` | `useCallback` | empty → reserved marker (also with the original extension appended) → forbidden symbols → >255 → sibling in `currentFolder.items` excluding the item | `[forbiddenSymbolsRegExp, currentFolder]` | — | — | transfer |
| C11 | `onCopyFiles` | `useCallback`, fire-and-forget | gated on `isCopying \|\| isMoving`; new controller into R4; `prepareCopyItems`; chooses duplicate versus copy kind by parent equality; reports partial or full failure (none on abort); `finally` invalidates source and destination parents, `bumpRetry`, clears the flag and R4 | `[bucket, rootLabel, onNotification, onOperationSuccess, filesApi, isCopying, isMoving, invalidateFolders, bumpRetry]` | `copyFiles` (with `signal`) | `FileCopied`/`FilesCopied`/`FileDuplicated`/`FilesDuplicated`; `CopyPartiallyFailed`/`CopyFailed` | transfer |
| C12 | `cancelCopyMove` | `useCallback` | `R4.current?.abort()` | `[]` | — | — | transfer |
| C13 | `onMoveToFiles` | `useCallback`, fire-and-forget | gated on `isCopying \|\| isMoving \|\| isRenaming`; `prepareMoveRenameItems` splits renames from moves; runs both in parallel (`Promise.all`); counts failures and successes (an aborted move counts as neither); reports move success, single-rename success, and Move*/Rename* full or partial failure; rewrites `folderPath` when the browsed folder was renamed; invalidates parents, `bumpRetry`, clears flags and R4 | `[bucket, rootLabel, folderPath, onOperationSuccess, onNotification, filesApi, isCopying, isMoving, isRenaming, invalidateFolders, bumpRetry, setFolderPath]` | `renameFiles`, `moveFiles` (with `signal`) | `FileMoved`/`FilesMoved`, `FileRenamed`; `MoveFailed`/`RenameFailed`/`MovePartiallyFailed`/`RenamePartiallyFailed` | transfer |
| — | return | object literal, new per render | 18 fields: 6 flags, 12 callbacks/state | — | — | — | composer |

Cross-concern reads: none. Each callback reads only its own concern's state and refs, plus options. The transfer callbacks are the one internal coupling: C11 and C13 read S4–S6 and share R4.

Helpers already shared from `libs/chat-hooks/src/files/` (all publicly exported today; none changes):

- `dial-file-manager-copy-move.util.ts`: `prepareCopyItems`, `prepareMoveRenameItems`;
- `dial-file-manager-mapping.util.ts`: `findFirstSuccessfulCopyMoveItem`, `resolveTransferFailureReason`;
- `dial-file-manager-path.util.ts`: `formatOperationFolderName`, `getVirtualPathName`, `hasForbiddenNameSymbols`, `parseNewFolderVirtualPath`, `resolveOwnerCoords`;
- `resolve-dial-file-api-path.ts`: `resolveDialFileApiPath`, `virtualPathToApiPath`;
- `download-progress.ts`: `createDownloadResponseError`, `estimateArchiveSize`, `getContentLength`, `getDownloadPercent`, `withDownloadProgress`;
- `file-name.ts`: `splitFileNameExtension`;
- `dial-file-manager.model.ts`: `RESERVED_MARKER_NAME`, `SharedRootMeta`;
- `@epam/ai-dial-chat-shared`: `getParentFolderPath`, `isDownloadInProgress`.

### Consumers

- **Code:** the only importer is `useDialFileManager`. It passes every field through unchanged, ORs five flags into `isAnyOperationInProgress` (not `isDownloading`), and wraps the two validators with `useCallback(…, [mutations, buildValidationErrorMessage])`. Because `mutations` is a new object each render, those wrappers are recreated every render today.
- **Entry points:** `useDialFileManagerSections` and `useFileAttachmentPicker` reach the hook only through `useDialFileManager`. `useDialFileManagerSections` wraps the callbacks in fresh closures per render for the All tab, and spreads the tab result for a single tab.
- **Hosts:** `apps/chat/src/pages/DialFileManagerPage/DialFileManagerPage.tsx`, `apps/chat/src/components/DialFileManagerModal/DialFileManagerModal.tsx` and `apps/chat/src/components/DialFileManagerShell/useDialFileManagerHostOptions.ts`. They never import `useDialFileMutations` or its types directly. `libs/chat-shared/src/file-manager/DialFileManagerShell/DialFileManagerShell.tsx` passes the callbacks to the `DialFileManager` grid as props.
- **Public names:** `useDialFileMutations`, `UseDialFileMutationsOptions` and `UseDialFileMutationsResult` through `export *` in `libs/chat-hooks/src/index.ts` and `libs/chat-hooks/src/entry-points/file-manager.ts`. The README section `### useDialFileMutations` documents them.

### Existing coverage

- `tests/useDialFileMutations.spec.tsx`: one top-level describe with seven nested describes:
  - `onCreateFolderValidate`: 3 `it`;
  - `onCreateFolder`: 9;
  - `onRenameValidate`: 13;
  - `onMoveToFiles`: 10;
  - `onCopyFiles`: 10;
  - `onDownloadFiles`: 10, including the `download queue entries` sub-describe;
  - `onDeleteFiles`: 7, including `current-folder navigation` with one `it.each` of 3 rows.

  That is 62 occurrences, which run as 64 tests. The baseline run on 2026-12-01 in this worktree was 64 passed.
- `useDialFileManager/tests/useDialFileManager.spec.tsx`: 80 tests. It drives the real `useDialFileMutations` through the composer, with no `vi.mock` of the module, so it is an end-to-end guard for every slice.
- `useDialFileManagerSections` and `useFileAttachmentPicker` specs exercise the routed callbacks.

## Goals / Non-Goals

**Goals:**

- One module per concern, each owning only its concern's state, refs, effect and callbacks.
- Byte-identical public surface: names, types, field order and result identity behaviour.
- The same dependency arrays and the same order of side effects inside each operation.
- `useDialFileMutations.ts` under 140 lines, `useDialFileTransfer.ts` under 400, `useDialFileDownloads.ts` under 340, the others under 220. The transfer target was first 350: the hook measures 379 lines after prettier, about 275 moved lines plus about 104 lines of required boilerplate (imports, the two `Pick` types, JSDoc, signature, the validator wrapper and the return), so the target is relaxed rather than reshaping `onMoveToFiles` beyond D3. The downloads target was first 320 for the same reason: the hook measures 327 lines after prettier, about 252 moved lines plus about 75 lines of imports, `Pick` types, JSDoc, signature and return. The composer target was first 120: it measures 129 lines after prettier with no logic, made of the 16 destructured options, the four hook calls with their arguments and destructured results, and the 18-field return, so that target is relaxed too.
- The spec split per concern with no lost case.

**Non-Goals:**

- `useDialFileListing` (D7).
- Any change in `useDialFileManager`, `useDialFileManagerSections`, `useFileAttachmentPicker`, `@epam/ai-dial-chat-shared`, `apps/chat`, or the README.
- Exporting new symbols.
- Memoizing the result, or changing callback identity.
- Behaviour fixes found while moving code. They are recorded under Open Questions, not fixed.

## Decisions

### D1 — Seams follow state ownership: four hooks

The inventory shows four disjoint state groups: folder (S1, R5, C1, C2), download (M0, S2, R1–R3, C3–C8, E1, D1), delete (S3, C9) and transfer (S4–S6, R4, C10–C13). Each becomes one hook in the `useDialFileMutations/` folder: `useDialFolderCreation`, `useDialFileDownloads`, `useDialFileDelete` and `useDialFileTransfer`. Because no hook reads another's state, the composer passes only options and never threads one hook's output into another.

- **Alternative:** split transfer into rename, copy and move hooks. Rejected. C11 and C13 gate on S4–S6 and share R4, and C13 runs rename and move in one `Promise.all` and aggregates them into one notification. Splitting them would mean passing flags and the controller between hooks, which the `2026-07-21` D1 and `2026-11-30-split-conversation-page` alternative 2 both reject.
- **Alternative:** keep `onRenameValidate` (C10) in a separate validation hook. Rejected. It has no state, rename is executed by C13, and a one-callback hook adds a file for no ownership gain. The pure body moves to `file-name-validation.ts` instead (D3).
- **Naming:** `useDialFile*`/`useDialFolder*` matches the sibling hooks in `libs/chat-hooks/src/files/`. The modules live inside the `useDialFileMutations/` folder, like `useStopGeneration.ts` inside `useConversationStream/`, because they are internals of one public hook and not siblings of it.

### D2 — Types move to `dial-file-mutations.types.ts`; the sub-hooks take `Pick`s

Each sub-hook needs part of `UseDialFileMutationsOptions`. Importing it from `useDialFileMutations.ts` would create a module cycle (the composer imports the hooks). This is the same cycle `split-use-conversation-stream` D1 removed. The two interfaces move verbatim, JSDoc included, to `dial-file-mutations.types.ts`. `useDialFileMutations.ts` re-exports them with `export type { UseDialFileMutationsOptions, UseDialFileMutationsResult } from './dial-file-mutations.types'`, so the entry points' `export *` exposes the same names.

Each sub-hook declares its params as a `Pick<UseDialFileMutationsOptions, …>` and its result as a `Pick<UseDialFileMutationsResult, …>`. These types are not exported: the composer only destructures each hook's result and never names them, and `.claude/rules/libs.md` "Public API surface" forbids an export that nothing imports. The same holds for the outcome interfaces in `transfer-outcome.ts`.

`createDownloadEntryId` and its counter stay module-level in `useDialFileDownloads.ts`. One module still means one counter.

### D3 — Pure helpers only where a callback body is arithmetic

Two pure modules keep the hooks inside their size targets and make the logic unit-testable without `renderHook`:

- `file-name-validation.ts`:
  - `getNewFolderNameError(name, siblings, forbiddenSymbolsRegExp)` holds C1's if-chain verbatim.
  - `getRenameNameError(value, item, siblings, forbiddenSymbolsRegExp)` holds C10's checks verbatim, including the extension-appended reserved name.
  - The hook wrappers keep their dependency arrays. The C1 wrapper still writes R5. The C10 wrapper still passes `currentFolder?.items ?? []`.
- `transfer-outcome.ts`:
  - `summarizeMoveRenameOutcome(renameDtos, moveDtos, renameOutcome, moveOutcome)` returns `{ renameFailedCount, moveSuccessCount, moveFailedCount, totalCount, totalFailed, useMoveCopy }` with C13's current arithmetic, including "an aborted move counts as neither".
  - `resolveCopyOperationKind(dtos, successCount)` covers the duplicate-versus-copy choice and singular versus plural.
  - `getRenamedBrowsedFolderPath(renameDtos, renameResults, folderPath)` returns the rewritten path or `undefined`.
  - `collectTransferAffectedFolderKeys(dtos)` returns the parent set of sources and destinations.

`onDeleteFiles` and `onDownloadFiles` stay as they are. Their bodies are I/O sequencing with interleaved `setState` calls. Extracting them into context-taking functions (as `runStreamSession` did) would move code without reducing coupling, and `useDialFileDelete.ts` and `useDialFileDownloads.ts` already fit their targets.

None of the helpers is exported from an entry point. They are not added to `dial-file-manager-*.util.ts`, because those files are re-exported with `export *` and would widen the public API. The names follow `.claude/rules/all-ts.md`: kebab-case, no `.util` suffix.

### D4 — Identity and order: move verbatim, keep the result an object literal

Every `useCallback` moves with its body and dependency array unchanged. In C13, the moved arithmetic now comes from a module import, and imports are not dependencies, so the array stays the same. The composer returns a fresh object literal, with the 18 fields in today's order and no `useMemo`.

Memoizing the result would make the `useDialFileManager` validator wrappers (`[mutations, …]`) stable. That would be an improvement, but it is an identity change that a host test could observe, so it is deferred.

The hooks are called in the order their state appears today (folder, download, delete, transfer). This keeps the React hook-slot order roughly aligned with the old file, although slot order is not observable. E1 is the only effect, and it runs only on unmount.

### D5 — Spec split: harness plus per-concern files, all through the public hook

`tests/useDialFileMutations.spec.tsx` is replaced:

| File | Moves verbatim | `it` occurrences |
| --- | --- | --- |
| `tests/dial-file-mutations-harness.ts` | `BUCKET`, `makeFilesApi`, `makeDownloadDestination`, `RenderMutationsOverrides`, `renderMutations` | — |
| `tests/useDialFileMutations.folder-creation.spec.tsx` | `onCreateFolderValidate`, `onCreateFolder` | 12 |
| `tests/useDialFileMutations.rename.spec.tsx` | `onRenameValidate` | 13 |
| `tests/useDialFileMutations.move.spec.tsx` | `onMoveToFiles` | 10 |
| `tests/useDialFileMutations.copy.spec.tsx` | `onCopyFiles` | 10 |
| `tests/useDialFileMutations.downloads.spec.tsx` | `onDownloadFiles` (with `download queue entries`) | 10 |
| `tests/useDialFileMutations.delete.spec.tsx` | `onDeleteFiles` (with `current-folder navigation`) | 7 (9 executed) |
| `tests/useDialFileMutations.spec.tsx` (kept, rewritten) | new composer cases: exact result key set, callback identity across a re-render with stable options | new |
| `tests/file-name-validation.spec.ts`, `tests/transfer-outcome.spec.ts` | — | new |

The moved cases keep rendering the public `useDialFileMutations`, not the sub-hooks, so the move is a cut-and-paste plus an import of the harness. The only edit inside a case is the import source. Each file keeps `describe('useDialFileMutations', …)` as its top level, with the moved describe nested inside, plus the `afterEach(() => vi.clearAllMocks())`.

The identity case must pass a stable `listingPermissionsCache` and stable callbacks. The harness creates `new Map()` on every render, so the identity case uses its own `renderHook` with hoisted options instead of changing the harness.

- **Alternative:** test each sub-hook directly and rewrite `renderMutations` per hook. Rejected. It changes call shapes in 62 cases, so a regression in the composer's wiring could hide behind a rewritten case. Direct sub-hook specs add nothing that the composer path does not already cover.

### D6 — Slice order: risk-first

1. Types and harness, with no behaviour.
2. Transfer first. It is the largest and most coupled block (shared gate and controller), and the most cited in the specs.
3. Downloads (refs, rAF, effect, module counter).
4. Delete.
5. Folder creation, with the R5 ordering subtlety.
6. Composer cleanup, key-set and identity cases, and the final metrics.

Each slice moves one contiguous block, runs the slice's spec files together with the composer, sections and picker specs, and is one commit.

### D7 — `useDialFileListing` stays out of scope (follow-up F18b)

The evidence:

- The plan item is titled after mutations.
- `useDialFileListing` (897 lines, 15 `useState`, 28 hook calls) owns the shared `cache`/`listingPermissionsCache`/`retryCounter` seam that every sibling consumes.
- Its natural seams (search, folder-popup loading, tree expansion, fetch effects) all write that one `cache` state, so a split must first decide whether the cache moves into a reducer or stays in a core hook.
- Its result fields feed the options of all four siblings, so splitting it changes `useDialFileManager`'s wiring. This change keeps that wiring fixed.
- 16 main specs cite `useDialFileListing` members (for example `file-manager-search`, `file-manager-tree-state`, `chat-hooks-file-manager-listing`), against the 11 behaviour specs this change resolves through one table.

Doing both at once would double the review surface and mix a verbatim move with a state-ownership redesign. F18b should be a separate change with its own seam analysis.

### D8 — Spec handling: a new decomposition capability, no MODIFIED

This follows `2026-11-30-split-conversation-page` and `2026-11-05-split-use-conversation-stream`. The new capability `dial-file-mutations-hook-decomposition` carries the ownership table and the resolution rule for member names. Existing requirements stay literally true:

- `useDialFileMutations` still exposes every member and still emits every event;
- the dependency lists quoted in `file-manager-delete-ui` and `file-manager-folder-creation` are unchanged;
- `dial-file-manager-hook-decomposition`'s ownership map still names `useDialFileMutations` as the owner of the mutation fields at the sub-hook level it describes.

So no MODIFIED delta is needed, and the main specs that the archive would merge into stay untouched.

On base, `openspec validate --type spec` passes for these main specs: `dial-file-manager-hook-decomposition`, `chat-hooks-file-manager-mutations`, `chat-hooks-file-manager-composition`, `chat-hooks-file-manager-listing`, `file-manager-copy-move`, `file-manager-delete-ui`, `file-manager-download`, `file-manager-download-queue`, `file-manager-folder-creation`, `file-manager-rename-ui`, `file-manager-duplicate`, `file-manager-operation-ux` and `entity-operation-notifications`. The `tasks.md` slice 7 re-runs them.

## Verification in the junctioned worktree

`C:\tmp\f18\node_modules` is a junction to `c:\projects\ai-dial-chat\node_modules`, and `node_modules/@epam/ai-dial-chat-hooks` links to the **main checkout's** `libs/chat-hooks`. Consequences:

- **Lib specs:** the spec files in `libs/chat-hooks` import the code under change by relative path, so `npx vitest run <files>`, run from `C:\tmp\f18\libs\chat-hooks` (uppercase `C:`, see the vitest drive-letter note), tests the worktree's code. The baseline run is 64 + 80 passed.
- **Typecheck:** `npx tsc -p libs/chat-hooks/tsconfig.lib.json --noEmit` is not usable here. It reports 32 errors on base: project-reference `TS6305` errors and `noUnusedLocals` errors in the main checkout's generated client. None of them is under `libs/chat-hooks/src/files/`. Use a throwaway tsconfig **outside the repo** (in the session scratchpad, so it can never be committed) that extends the worktree's `libs/chat-hooks/tsconfig.lib.json` with these settings:
  - `noEmit: true`, `composite: false`, `declaration: false`, `declarationMap: false`, `incremental: false`;
  - `rootDir: "C:/tmp/f18"`, `types: ["node"]`, `typeRoots: ["C:/tmp/f18/node_modules/@types"]`;
  - `references: []`;
  - `exclude: []`, because the `exclude` inherited from `tsconfig.lib.json` would otherwise drop every `tests/**` file;
  - `include`: `C:/tmp/f18/libs/chat-hooks/src/files/useDialFile*/**/*.ts(x)`.

  Gate: `npx tsc -p <scratch tsconfig> 2>&1 | grep "^libs/chat-hooks"` prints nothing. Errors in `../../projects/ai-dial-chat/...` (SCSS module typings, the generated client) are noise from the main checkout and are ignored. This was verified clean on base, and it covers both the hooks and their specs.
- **Lint:** run `npx eslint <touched files>` from `C:\tmp\f18`.
- **apps/chat consumers:** `cd apps/chat && npx vitest run …` would resolve `@epam/ai-dial-chat-hooks` to the main checkout, which also has other people's uncommitted edits under `libs/chat-hooks/src/files`. A green run there would prove nothing about this branch. The hosts consume only `useDialFileManagerSections`/`useDialFileManager`, whose contract the in-lib composer, sections and picker specs pin. Host verification (`DialFileManagerShell.spec.tsx`, `DialFileManagerPage.spec.tsx`) is therefore left to CI's `verify:full`, and the PR description says so. Do not alias around it locally.
- **Docs and specs:** `npm run validate:docs` (no README change is expected; this confirms it), `npm run validate:specs`, and `openspec validate split-use-dial-file-mutations --strict`.
- **Left to CI:** the lib build and pack, `nx typecheck`, `verify:full` and `validate:lib-duplicates`.

## Risks / Trade-offs

- **[Risk] A dependency array drifts while moving code** (for example `isRenaming` is dropped from `onMoveToFiles`, which lets a rename overlap a move). → Mitigation: move the arrays textually; the delta requirement lists the arrays; review each slice's diff with `git diff --color-moved`; the `onCopyFiles`/`onMoveToFiles` gating cases and the composer spec run on every slice.
- **[Risk] The R5 ordering in `onCreateFolder` breaks.** It must capture the prior live error *before* re-validating, because re-validating overwrites the ref. → Mitigation: C1, C2 and R5 move together in one slice, with the comment. The #7968 case ("does not call createFolder when the last live-validated name was invalid…") pins it.
- **[Risk] A copy of the download id counter.** If `createDownloadEntryId` were duplicated, ids could collide across sections, and `useDialFileManagerSections` merges download rows from all sections by id. → Mitigation: the counter lives only in `useDialFileDownloads.ts`, and the sections spec case "downloads files from two sections through their own sections" runs on every slice.
- **[Risk] A pure helper changes arithmetic** (for example an aborted move is counted as a failure). → Mitigation: the helpers take the exact expressions. Their new unit cases include the aborted-move, all-failed and mixed rename/move cases, and the moved `onMoveToFiles` cases still assert the notifications end to end.
- **[Risk] The public types drift through `Pick`s.** → Mitigation: the composer keeps `UseDialFileMutationsResult` as its declared return type, so a missing field fails the typecheck. The key-set case pins the runtime shape.
- **[Risk] Consumer specs cannot run against this branch locally** (junction). → Mitigation: the in-lib composer, sections and picker specs run per slice, and the host specs run in CI.
- **[Trade-off]** Seven new files in one folder instead of one large file. This is accepted, and it matches `useConversationStream/`.

## Migration Plan

The slices follow `tasks.md`, one commit each, with types `chore(chat-hooks)` or `test(chat-hooks)` (the PR title check rejects `refactor`). There is no data, API or host migration. Rollback is `git revert` of any slice, because the public surface is identical after every slice.

## Open Questions

- The main spec `dial-file-manager-hook-decomposition`, in its requirement "Composer public contract equivalence", lists `isDownloading` in `isAnyOperationInProgress`. The code in `useDialFileManager` and `chat-hooks-file-manager-mutations` "Downloads are cancellable, progress-reporting batch entries" both exclude it. Should this change add a MODIFIED delta to correct the main spec, or should a separate docs-only change do it? The default is a separate change, so that this one stays a pure refactor.
- The README files-section overview says "the six sub-hooks it composes" but lists five. This is out of scope here and should be fixed with the next README touch.
- Should a follow-up memoize `useDialFileMutations`' result so the `useDialFileManager` validator wrappers become stable (D4)?
