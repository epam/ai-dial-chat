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

- `bumpRetry` of `useDialFileListing` re-runs the active search (same folder
  scope) in addition to reloading the browsed folder, so every mutation hook
  that already calls `bumpRetry` refreshes the search results with no change of
  its own.
- A refresh keeps the results already shown when its request fails, instead of
  replacing them with an empty list.
- No search is run when none is active (no query, search cleared, folder or tab
  changed).
- The Shared tab root is out of scope: its search reads the cached root items
  and issues no request.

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

- `chat-hooks-file-manager-listing`: `bumpRetry` re-runs the active search and a failed refresh keeps the shown results.
- `file-manager-delete-ui`: a file deleted while a search is active leaves the search results without a reload.

## Non-goals

- No change to `@epam/ai-dial-react-file-manager` or to its search contract.
- No refresh for the Shared tab root search.
- No optimistic removal from the results before the delete request finishes.

## Acceptance criteria

- With a search active in My files, deleting a listed file shows the success
  toast and the file disappears from the results without reloading the page;
  the file cannot be deleted a second time from the list.
- The same holds after rename, move and copy of a result.
- A failed refresh request leaves the shown results unchanged.
- `bumpRetry` with no active search issues no recursive listing request.
- `npm exec nx test @epam/ai-dial-chat-hooks -- src/files` passes.

## Impact

- Code: `libs/chat-hooks/src/files/useDialFileListing/useDialFileListing.ts` and its spec. Hook-only; no API, DTO or OpenAPI change.
- Library isolation: nothing host-owned is added to the lib; the hook keeps using the injected `DialFilesApi`.
- i18n: no new user-visible strings. RTL, accessibility and loading skeletons: no UI change.
- Scope: touches a shared lib (`libs/chat-hooks`); no global provider is touched.
- Backward compatibility: not breaking. Rollback: revert the commit; searches then go stale after mutations as before.
