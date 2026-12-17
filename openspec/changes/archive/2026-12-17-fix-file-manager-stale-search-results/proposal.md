# Proposal

## Why

In File Manager, a file deleted from the search results stays in the list: the
success toast is shown, but the row remains until the page is reloaded, and the
row can be "deleted" again (issue #10299). Search results are kept apart from
the folder listing cache, and nothing refreshes them after a mutation.

## Problem

`useDialFileListing` (`libs/chat-hooks/src/files/useDialFileListing/useDialFileListing.ts`)
holds `searchResults` in its own state, filled only by `onSearchFiles`.
`@epam/ai-dial-react-file-manager` calls `onSearchFiles` once per search session
and filters the received list by name afterwards (`hooks/use-file-search.ts`
in that package), so the host has to refresh the list itself. After a mutation
the mutation hooks call `invalidateFolders` and `bumpRetry`, which reload the
folder cache only. The table in search mode keeps rendering the stale
`searchResults`. The same applies to rename, move, copy, upload and sharing,
because they all end with `bumpRetry`. Deleting an already removed file also
reports success, which is why the second delete "works".

## What Changes

- `bumpRetry` of `useDialFileListing` re-runs the active search (same tab,
  bucket and folder) in addition to reloading the browsed folder, so every
  mutation hook that already calls `bumpRetry` refreshes the search results
  with no change of its own.
- A refresh keeps the results already shown when its request fails, instead of
  replacing them with an empty list, and reports the folder-load error.
- No search is run when none is active. The hook ends the search in one place:
  on clear, empty query, folder, tab or session change, `isActive: false` and
  unmount. In the All view, leaving a section ends that section's search.
- The Shared tab root search reads the cached root items and issues no
  request; Unshare drops the unshared rows from it through
  `removeSharedRootItems`.

## Alternatives considered

- Drop deleted entries from `searchResults` locally in `useDialFileDelete`:
  needs separate logic for delete, rename, move and copy; rejected.
- Clear the search after a mutation: the user loses the search context and the
  library does not start a new search by itself; rejected.
- Chosen: refresh through `bumpRetry`, one place for all mutations.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `chat-hooks-file-manager-listing`: `bumpRetry` re-runs only the current search, a failed refresh keeps the shown results and reports it, and Unshare updates a Shared root search.
- `file-manager-delete-ui`: a file deleted while a search is active leaves the search results without a reload.

## Non-goals

- No change to `@epam/ai-dial-react-file-manager` or to its search contract.
- No re-fetch for the Shared tab root search.
- No optimistic removal from the results before the delete request finishes.

## Acceptance criteria

- With a search active in My files, deleting a listed file shows the success
  toast and the file disappears from the results without reloading the page;
  the file cannot be deleted a second time from the list.
- The same holds after rename, move and copy of a result, and after Unshare at
  the Shared root.
- A failed refresh request leaves the shown results unchanged and shows the
  folder-load error notification.
- `bumpRetry` with no active search issues no recursive listing request; this
  includes a search ended by a folder or tab change, closing the file manager,
  or browsing another section in the All view.
- `npm exec nx test @epam/ai-dial-chat-hooks -- src/files` passes.

## Impact

- Code: `libs/chat-hooks/src/files/useDialFileListing/useDialFileListing.ts`, `libs/chat-hooks/src/files/useDialFileManagerSections/useDialFileManagerSections.ts` and their specs. Hook-only; no API, DTO or OpenAPI change.
- Library isolation: nothing host-owned is added to the lib; the hook keeps using the injected `DialFilesApi`.
- i18n: no new user-visible strings. RTL, accessibility and loading skeletons: no UI change.
- Scope: touches a shared lib (`libs/chat-hooks`); no global provider is touched.
- Backward compatibility: not breaking. Rollback: revert the commit; searches then go stale after mutations as before.
