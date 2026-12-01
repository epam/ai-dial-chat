# Spec: dial-file-mutations-hook-decomposition

## Purpose

Structural contract of `useDialFileMutations` in `libs/chat-hooks/src/files/useDialFileMutations/`: a composer over folder-local hooks for folder creation, the download queue, delete and rename/copy/move, plus pure name-validation and transfer-outcome modules. Hosts see the same exports, result fields, field order and callback identities, while each operation group can change without reading past the others.

## Requirements

### Requirement: File mutation concerns live in focused modules behind an unchanged API

`useDialFileMutations` (`libs/chat-hooks/src/files/useDialFileMutations/useDialFileMutations.ts`) SHALL delegate its concerns to these modules in the same folder. Each module SHALL have a JSDoc summary:

| Module | Owns |
| --- | --- |
| `dial-file-mutations.types.ts` | `UseDialFileMutationsOptions` and `UseDialFileMutationsResult` |
| `useDialFolderCreation.ts` | `isCreatingFolder`, the last-live-validation ref, `onCreateFolderValidate`, `onCreateFolder` |
| `useDialFileDownloads.ts` | `downloadBatchState`, the per-download `AbortController` map, the pending-percent map and the animation-frame handle, `patchDownload`, `scheduleDownloadPercent`, the unmount effect that cancels a pending frame, `onDownloadFiles`, `cancelDownloadFile`, `cancelAllDownloads`, `clearDownloadBatch`, the derived `isDownloading`, and the module-level download-entry id counter |
| `useDialFileDelete.ts` | `isDeleting`, `onDeleteFiles` |
| `useDialFileTransfer.ts` | `isRenaming`, `isCopying`, `isMoving`, the shared copy/move `AbortController` ref, `onRenameValidate`, `onCopyFiles`, `onMoveToFiles`, `cancelCopyMove` |
| `file-name-validation.ts` | the pure new-folder and rename name checks that `onCreateFolderValidate` and `onRenameValidate` delegate to |
| `transfer-outcome.ts` | the pure rename/move outcome counting, the copy-versus-duplicate operation kind, the renamed-browsed-folder path rewrite and the affected parent-folder keys |

`useDialFileMutations.ts` SHALL keep only these:

- calls to the four hooks, passing each the `Pick` of `UseDialFileMutationsOptions` it reads;
- a returned object literal with the same fields, in the same order, as before the split;
- an explicit `export type { UseDialFileMutationsOptions, UseDialFileMutationsResult }` re-export.

The rename-related state SHALL stay in `useDialFileTransfer.ts` together with copy and move. `onCopyFiles` and `onMoveToFiles` gate on each other's in-flight flags and share one abort controller, so those values SHALL NOT be passed between hooks.

The split SHALL NOT change the public surface:

- `libs/chat-hooks/src/index.ts` and `libs/chat-hooks/src/entry-points/file-manager.ts` SHALL export the same names with the same types;
- the new hooks and pure helpers SHALL NOT be re-exported from either entry point;
- `libs/chat-hooks/README.md` SHALL NOT change.

A spec that names a member of `useDialFileMutations` refers to it in the module this table assigns it to. Examples are `onDeleteFiles` with its dependency list, `onCreateFolderValidate`, `onDownloadFiles`, the copy/move abort controller and `isMoving`. The behaviour it describes still belongs to `useDialFileMutations`. The ownership map in `dial-file-manager-hook-decomposition` still lists `useDialFileMutations` as the owner of these fields.

Library isolation is unchanged:

- every network call goes through the injected `DialFilesApi`;
- every download write goes through the injected `DownloadDestinationHandlers`;
- every outcome goes through `onNotification` or `onOperationSuccess`;
- no module imports the generated API client's runtime, an app context, `react-i18next` or browser storage.

The change introduces no user-visible string, i18n key, direction-dependent UI (RTL impact: none), DOM or ARIA change (accessibility impact: none), cache, feature gate or telemetry.

#### Scenario: The public surface is unchanged

- **WHEN** the exports of `libs/chat-hooks/src/index.ts` and `libs/chat-hooks/src/entry-points/file-manager.ts` are compared before and after the split
- **THEN** the same names are exported with the same types, no new hook or helper name is reachable from either, and `npm run validate:docs` passes without README edits

#### Scenario: Composers and hosts are unaffected

- **WHEN** `libs/chat-hooks/src/files/useDialFileManager/tests/useDialFileManager.spec.tsx`, `libs/chat-hooks/src/files/useDialFileManagerSections/tests/useDialFileManagerSections.spec.tsx` and `libs/chat-hooks/src/files/useFileAttachmentPicker/tests/useFileAttachmentPicker.spec.ts` run without edits
- **THEN** they pass

#### Scenario: Each mutation concern is reachable only through the composer

- **WHEN** any module outside `libs/chat-hooks/src/files/useDialFileMutations/` is searched for imports of the new hooks or helpers
- **THEN** none is found

### Requirement: Memoization and identity semantics survive the split

Every callback that `useDialFileMutations` returns SHALL remain a `useCallback` in its owning module. Each SHALL keep the dependency array it had before the split, with these exceptions:

- a value the code now reads under a moved name (for example a pure helper import) SHALL NOT be added;
- a value the code no longer reads SHALL NOT be kept.

In particular:

- `onCreateFolderValidate` SHALL depend only on `forbiddenSymbolsRegExp`. It SHALL still record its result in the last-live-validation ref, which `onCreateFolder` reads and clears before it re-validates.
- `onRenameValidate` SHALL depend only on `forbiddenSymbolsRegExp` and `currentFolder`.
- `onDeleteFiles` SHALL keep `[activeTab, bucket, rootLabel, folderPath, onNotification, filesApi, sharedRootMetaRef, invalidateFolders, bumpRetry, setFolderPath]`.
- `onDownloadFiles` SHALL keep `[bucket, rootLabel, onOperationSuccess, onNotification, filesApi, downloadDestination, patchDownload, scheduleDownloadPercent]`. `patchDownload`, `scheduleDownloadPercent`, `cancelDownloadFile`, `cancelAllDownloads`, `clearDownloadBatch` and `cancelCopyMove` SHALL keep empty dependency arrays.
- `onCopyFiles` SHALL keep `isCopying` and `isMoving` in its dependencies. `onMoveToFiles` SHALL keep `isCopying`, `isMoving`, `isRenaming` and `folderPath`.

`useDialFileMutations` SHALL still return a new object on every render, not a `useMemo`'d one. `useDialFileManager` wraps the validators with the whole result as a dependency, and the split SHALL NOT change how often those wrappers are recreated.

The split SHALL NOT add a `react-hooks/exhaustive-deps` suppression or a new `useEffect`. The only effect, the animation-frame cancel on unmount, SHALL keep an empty dependency array.

The order of the in-flight flag updates and listing-cache calls inside each operation SHALL stay the same:

- delete: `invalidateFolders`, then the folder-path correction, then `bumpRetry`, then clearing `isDeleting`;
- copy: `invalidateFolders`, then `bumpRetry`, then clearing `isCopying`, then releasing the abort controller;
- move/rename: the folder-path rewrite, then `invalidateFolders`, then `bumpRetry`, then clearing `isRenaming` and `isMoving`;
- create folder: `mergeCreatedFolder`, then `bumpRetry`, then `onOperationSuccess`.

#### Scenario: Callback identities are stable across unrelated re-renders

- **WHEN** the hook re-renders with the same options and no in-flight flag changes
- **THEN** every returned callback keeps its previous identity, as before the split

#### Scenario: Copy is still refused while a move is in flight

- **WHEN** `onCopyFiles` is called while an `onMoveToFiles` batch is running
- **THEN** `DialFilesApi.copyFiles` is not called

#### Scenario: Cancelling a copy still clears its flag without a failure notification

- **WHEN** `cancelCopyMove` is called while `onCopyFiles` is in flight
- **THEN** `isCopying` becomes `false` and `onNotification` is not called

### Requirement: The mutations spec splits along the same seams without losing cases

`libs/chat-hooks/src/files/useDialFileMutations/tests/useDialFileMutations.spec.tsx` SHALL be split:

- shared fixtures (`BUCKET`, `makeFilesApi`, `makeDownloadDestination`, `renderMutations` and its overrides type) SHALL be defined once in `tests/dial-file-mutations-harness.ts`;
- the existing describe blocks SHALL move verbatim into per-concern spec files: folder creation (`onCreateFolderValidate`, `onCreateFolder`), rename validation, move, copy, downloads and delete;
- the moved cases SHALL still render the public `useDialFileMutations` through the harness, so no assertion or call shape changes.

The moved files SHALL hold the original 62 `it`/`it.each` occurrences, which execute as 64 tests. No spec file SHALL exceed about 450 lines.

New cases MAY be added only for:

- the new pure modules (`file-name-validation.ts`, `transfer-outcome.ts`);
- composer cases that pin the exact key set of the returned object, and the identity of every returned callback across a re-render with referentially unchanged options.

#### Scenario: Case count is preserved

- **WHEN** the `it` and `it.each` occurrences of the moved spec files are counted
- **THEN** their total is 62, and vitest reports at least 64 executed tests across `libs/chat-hooks/src/files/useDialFileMutations/tests/`, with every test above 64 coming from the new pure-module or composer-shape specs

#### Scenario: Fixtures are defined once

- **WHEN** the spec files in `libs/chat-hooks/src/files/useDialFileMutations/tests/` are searched for `const makeFilesApi` and `const renderMutations`
- **THEN** each has exactly one definition, in the harness module

