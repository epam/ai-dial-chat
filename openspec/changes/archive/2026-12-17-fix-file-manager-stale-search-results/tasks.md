# Tasks

Slicing: vertical — one hook change, its tests, then docs and checks.

## 1. Refresh search results on bumpRetry

- [x] 1.1 In `libs/chat-hooks/src/files/useDialFileListing/useDialFileListing.ts` re-run the active search from `bumpRetry` (shared `loadSearchResults`, folder of the active search kept in a ref, cleared on clear/empty query/session change/Shared root; reworked in 4.1); verify the listing tests pass.
- [x] 1.2 Keep the shown results when a refresh request fails; verify with the failed-refresh test.
- [x] 1.3 Library isolation guard: the change adds no host-owned detail to `libs/chat-hooks` (no paths, contexts, env); verify by reading the diff.

## 2. Tests

- [x] 2.1 Add to `libs/chat-hooks/src/files/useDialFileListing/tests/useDialFileListing.spec.tsx`: refresh removes a deleted file, failed refresh keeps results, no search request without an active search; verify the first test fails without the change and all pass with it.

## 3. Specs and checks

- [x] 3.1 Write delta specs for `chat-hooks-file-manager-listing` and `file-manager-delete-ui`; verify `openspec validate fix-file-manager-stale-search-results` passes.
- [x] 3.2 Run `npm exec nx test @epam/ai-dial-chat-hooks -- src/files`, lint and typecheck of `@epam/ai-dial-chat-hooks`; verify all green.
- [x] 3.3 Run `npm run validate:specs` and `npm run spec:impact`; verify 0 errors.
- [x] 3.4 Check the flow locally with chat and chat-api (search, delete, row disappears); verify the file leaves the list without a reload.
- [x] 3.5 Five-axis review (`code-review-and-quality`) before the PR; verify no blocking finding (two nits fixed: refresh failure with nothing shown yet, test that a slower first search cannot overwrite the refresh).
- [x] 3.6 Archive the change and sync the delta specs; verify `openspec/specs` hold the new requirements.

## 4. Review follow-up

- [x] 4.1 Keep the re-run itself in a ref (`rerunSearchRef`) so it keeps its tab, bucket and folder and `bumpRetry` stays stable; end the search in one effect on folder, session and `isActive` change and on unmount; verify the folder, inactive, unmount and previous-tab tests fail without the change and pass with it.
- [x] 4.2 In `useDialFileManagerSections.onPathChange` clear the search of the section being left; verify with the All-view test.
- [x] 4.3 Report `FolderLoadFailed` when a refresh fails, and drop unshared names from a Shared root search in `removeSharedRootItems`; verify with their tests.
- [x] 4.4 Add a delete-during-search test through `useDialFileManager` with a partial failure; update both delta specs and the synced specs; verify `npm exec nx test @epam/ai-dial-chat-hooks -- src/files`, `npm run validate:specs` and `npm run validate:docs`.
