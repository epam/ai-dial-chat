# chat-hooks-file-manager-listing Specification

## Purpose

Specifies `@epam/ai-dial-chat-hooks`'s `useDialFileListing` — the sole owner
of the shared file-manager listing cache, folder-expand/search/tab-switch
behavior — plus `useDialFileMetadata`'s bucket resolution and
`useDialFileManagerTabConfig`'s injected tab configuration, all reporting
failures as structured events instead of translated strings.

## Requirements

### Requirement: Listing hook owns the shared cache and is the sole writer

`@epam/ai-dial-chat-hooks` SHALL export `useDialFileListing`, which owns
the per-folder listing cache (`cache`), the listing-permissions cache
(`listingPermissionsCache`), current `folderPath`, tree expand/collapse
state, search state, and Shared-tab navigation metadata
(`sharedRootMetaRef`, `sharedRootIds`, `sharedByMePaths`), and exposes
`invalidateFolders`, `bumpRetry`, and `mergeCreatedFolder` as the only
mutation entry points other hooks may use to affect this cache. The hook
SHALL accept an injected `DialFilesApi` instance and SHALL NOT import
`apps/chat/src/server-api/files.api` or any application context.

#### Scenario: Tab switch fully resets cache and navigation state

- **WHEN** `activeTab` changes
- **THEN** `cache`, `listingPermissionsCache`, `folderPath`,
  `sharedRootIds`, `sharedRootMetaRef`, expanding/errored tracking sets,
  popup-loading state, search state, and `expandedPaths` are all reset

#### Scenario: Invalidating a visible folder refetches in place instead of purging

- **WHEN** `invalidateFolders` is called with an API path that is an
  ancestor of the current `folderPath` or is currently expanded
- **THEN** the hook refetches that folder via the injected `DialFilesApi`
  and merges the result into the cache in place, rather than deleting the
  cache entry outright (avoiding a flash of empty state)

#### Scenario: Invalidating a non-visible folder purges immediately

- **WHEN** `invalidateFolders` is called with an API path that is neither
  an ancestor of `folderPath` nor expanded
- **THEN** the cache entry for that path is deleted immediately without a
  refetch

### Requirement: A 404 on the browsed folder falls back to its parent instead of erroring

The main folder-listing effect SHALL distinguish a `404` response for a
non-root `folderPath` from every other failure. On `404`, the hook SHALL set
`folderPath` to the parent of the failed path (via `getParentFolderPath`)
instead of setting `error`, so a folder that disappeared between navigation
and fetch (for example, its last remaining file was just deleted) resolves to
its parent folder's listing rather than a dead-end error screen. Every other
failure, and any `404` while `folderPath` is already root (`""`), SHALL still
set `error` as before.

#### Scenario: The current folder 404s after its last file is deleted

- **GIVEN** the user is browsing `folderPath = "reports/"`
- **WHEN** the last file in `reports/` is deleted and the resulting refetch of
  `reports/` returns `404`
- **THEN** the hook sets `folderPath` to its parent (`""`) and does not set
  `error`

#### Scenario: A 404 at the root folder still surfaces as an error

- **GIVEN** `folderPath` is `""` (root)
- **WHEN** the listing fetch returns `404`
- **THEN** the hook sets `error` as it does for any other failure, since there
  is no parent to fall back to

### Requirement: Search always searches from the current folder and cancels stale requests

`onSearchFiles` SHALL ignore its `folder` parameter and always search from
the hook's own `folderPath`, SHALL debounce for 300ms, and SHALL cancel any
in-flight search before starting a newer one so a slower stale response can
never overwrite a newer result. Results SHALL be the unfiltered recursive
listing; `DialFileManager` applies the name filter. Searching the Shared tab's
root SHALL return the already-cached root items instead of issuing a
recursive listing call.

#### Scenario: A newer search cancels an in-flight older search

- **WHEN** a second `onSearchFiles` call is made before the first's debounce
  window elapses
- **THEN** only one `DialFilesApi` call is made, for the second query

#### Scenario: Shared-tab root search uses cached items, not a network call

- **WHEN** `onSearchFiles` is called while `activeTab = Shared` and
  `folderPath` is the Shared root
- **THEN** results come from the already-cached root listing and no
  additional `DialFilesApi.listSharedFiles`/`listFiles` call is made

### Requirement: Folder-expand and destination-popup preload deduplicate concurrent fetches

`onExpandedPathsChange` and `onFolderPopupPathChange` SHALL share API-path-keyed cache, in-flight, and previously-errored tracking so that an already-loading or already-cached folder issues no duplicate fetch. `onFolderPopupPathChange` SHALL additionally track the exact File Manager virtual path, including a trailing slash for a non-root folder, in `folderPopupLoadingPaths` while the listing is pending and as a candidate for cache-derived `loadedPaths`.

On successful completion, including a response with `items: []`, the listing SHALL be inserted into the shared cache before the exact path is removed from `folderPopupLoadingPaths`; cache presence SHALL then include the path in `loadedPaths`. On failure, the exact path SHALL be removed from `folderPopupLoadingPaths` without adding a cache entry or marking the path loaded. Collapsing a previously-errored outer-tree folder SHALL clear its errored state to allow a retry on the next expand.

State ownership: `useDialFileListing` owns the shared listing cache, exact destination-popup candidate paths, `folderPopupLoadingPaths`, and cache-derived `loadedPaths`. The hook SHALL remain host-agnostic and use only the injected `DialFilesApi`. Feature flag: none. i18n: no new keys. RTL: none. Memoisation: popup and expansion callbacks SHALL use `useCallback`; `loadedPaths` SHALL use `useMemo`. Accessibility and observability: none added. Cache: the existing API-path-keyed cache has no TTL; existing mutation invalidation and tab-switch reset behavior remain unchanged.

#### Scenario: Expanding an already-loading folder issues no duplicate fetch

- **WHEN** `onExpandedPathsChange` is called for a folder that is already being fetched via a concurrent popup preload
- **THEN** no second `DialFilesApi` call is made for that folder

#### Scenario: Popup joins an outer-tree request

- **WHEN** `onFolderPopupPathChange` observes a folder already being fetched by `onExpandedPathsChange`
- **THEN** the exact virtual path is added to `folderPopupLoadingPaths` without issuing a second request
- **AND** that path is removed from `folderPopupLoadingPaths` when the shared request settles

#### Scenario: Successful empty popup listing is loaded

- **WHEN** a destination-popup listing succeeds with `items: []`
- **THEN** an empty array is stored under the folder's API path in the shared cache
- **AND** the exact virtual path is removed from `folderPopupLoadingPaths`
- **AND** the exact virtual path is present in `loadedPaths`

#### Scenario: Failed popup listing is not loaded

- **WHEN** a destination-popup listing rejects
- **THEN** the exact virtual path is removed from `folderPopupLoadingPaths`
- **AND** no cache entry is created for that API path
- **AND** the virtual path is absent from `loadedPaths`

#### Scenario: Collapsing a previously-errored folder allows a retry

- **WHEN** a folder's expand fetch previously failed and the folder is then collapsed and re-expanded
- **THEN** the hook retries the fetch instead of silently refusing because of the earlier error

### Requirement: Folder-load and metadata failures are reported as structured notifications, not translated strings

`useDialFileListing` and `useDialFileMetadata` SHALL report fetch failures
through the injected `onNotification` callback using a library-owned reason
identifier, and SHALL NOT import `react-i18next` or reference any
translation-key enum.

#### Scenario: A folder-expand failure reports a structured reason

- **WHEN** `DialFilesApi.listFiles` rejects during folder expansion
- **THEN** `onNotification` is called with a structured event identifying
  the failure as a folder-load failure, and the hook itself renders no
  translated text

### Requirement: Metadata retrieval resolves the correct bucket per item origin

`@epam/ai-dial-chat-hooks` SHALL export `useDialFileMetadata`, which resolves
the correct bucket for a metadata request from the clicked item itself:
it uses the item's own `DialFile.bucket` (set by the listing mapper — the
owner's bucket for Shared items, the item's bucket for Organization items)
and falls back to the current user's `bucket` option, then resolves the API
path via `resolveDialFileApiPath`. It does not read `sharedRootMetaRef` and
is independent of the shared listing cache.

#### Scenario: Shared nested item resolves the owner's bucket

- **WHEN** `onGetInfo` is called for a nested Shared-tab item
- **THEN** the metadata request uses the item's own `bucket` (the owning
  user's bucket), not the current user's bucket

### Requirement: Tab configuration reads its tab list from an injected value, not a context

`@epam/ai-dial-chat-hooks` SHALL export
`useDialFileManagerTabConfig(activeTab, onTabChange, allTabs, fileManagerTabs)`,
accepting `fileManagerTabs: string[] | undefined` as a plain parameter
instead of reading `AppConfigContext` (`undefined` means no restriction).
The `All` tab SHALL count as enabled only while it is configured and at
least two source tabs (`MyFiles`, `Shared`, `Organization`) are configured.
When the current `activeTab` is not enabled, the hook resets it to the first
enabled tab in priority order `[All, MyFiles, Shared, Organization]`,
falling back to `MyFiles`.

#### Scenario: Active tab resets when excluded by the injected configuration

- **WHEN** `fileManagerTabs` excludes the currently active tab
- **THEN** the hook resets the active tab to the highest-priority tab still
  present in `fileManagerTabs`

#### Scenario: Unrecognized configured tab ids are ignored

- **WHEN** `fileManagerTabs` contains an id with no matching entry in the
  host's `allTabs`
- **THEN** that id is silently excluded from the returned `tabs` list

### Requirement: Listing activity is controllable with isActive

`useDialFileListing` and `useDialFileManager` SHALL accept an optional `isActive?: boolean`. Its JSDoc SHALL state the default, `true`.

While `isActive` is `false`, the hook SHALL:

- issue no `DialFilesApi` call (no navigation fetch, no `listSharedByMe`, no expand, popup, or search fetch)
- report `isLoading: false`
- keep returning its single root node in `items`

When `isActive` changes from `false` to `true`, the hook SHALL fetch the current `folderPath` exactly as on mount. Existing callers that omit the option SHALL behave exactly as before.

#### Scenario: Inactive listing makes no requests

- **WHEN** `useDialFileListing` mounts with `isActive: false`
- **THEN** no `DialFilesApi` method is called, and `isLoading` is `false`

#### Scenario: Activation loads the root

- **WHEN** `isActive` changes from `false` to `true`
- **THEN** exactly one listing request is issued for `folderPath === ''`, using the hook's `activeTab` source

#### Scenario: Expand is a no-op while inactive

- **WHEN** `onExpandedPathsChange` is called while `isActive` is `false`
- **THEN** no folder fetch is issued

### Requirement: A sessionKey change resets the listing like a tab switch

`useDialFileListing` and `useDialFileManager` SHALL accept an optional `sessionKey?: string`. A change in `sessionKey` SHALL run the same reset as an `activeTab` change, clearing:

- `cache` and `listingPermissionsCache`
- `folderPath`
- `sharedRootIds` and `sharedRootMetaRef`
- the expanding and errored tracking sets
- popup-loading state
- search state
- `expandedPaths`

Omitting the option (`undefined`) SHALL never trigger a reset on its own.

#### Scenario: Changing sessionKey resets navigation

- **WHEN** the listing has navigated into `reports/` and `sessionKey` changes from `'all'` to `'my_files'` while `activeTab` stays `my_files`
- **THEN** `folderPath` becomes `''`, `expandedPaths` becomes empty, and the cache is cleared before the root is refetched

#### Scenario: Stable sessionKey keeps state

- **WHEN** the host re-renders with the same `sessionKey`
- **THEN** no reset occurs, and cached folders are retained

### Requirement: bumpRetry re-runs the active search

`useDialFileListing`'s `bumpRetry` SHALL re-fetch the browsed folder and, when a search is active, SHALL also re-run that search with the tab, bucket and folder it was started with, and replace `searchResults` with the fresh unfiltered recursive listing. A search is active from the moment its debounced request starts until `clearSearchResults` is called, the query becomes empty, the folder changes, the tab or session key changes, `isActive` becomes `false`, or the hook unmounts; the hook SHALL end the search on each of these itself. `bumpRetry` SHALL NOT start a search when none is active, so a `bumpRetry` kept from an earlier render never writes another tab's rows into `searchResults`. In the All view, `useDialFileManagerSections` SHALL end the search of the section being left when `onPathChange` moves to another section. A Shared-tab root search reads the cached root items and is not re-fetched; `removeSharedRootItems` SHALL drop the removed names from its `searchResults` as it does from the cache. When a refresh request fails, the hook SHALL keep the previous `searchResults` instead of replacing them with an empty list (when the cancelled first search had shown nothing yet, `searchResults` becomes an empty list), SHALL report a `FolderLoadFailed` error through `onNotification`, and SHALL report `isSearching` as `false` afterwards. A refresh SHALL cancel any in-flight search so a stale response cannot overwrite the refreshed results.

State ownership: `useDialFileListing` owns the search state and the re-run of the active search. Feature flag: none. i18n: no new keys. RTL and accessibility: none. Memoisation: `bumpRetry` SHALL stay a stable `useCallback`. Cache: `searchResults` is not part of the folder listing cache; it is refreshed by this requirement only.

#### Scenario: A deleted file leaves the search results

- **GIVEN** a search for `report` is active and `searchResults` lists `report.pdf`
- **WHEN** `report.pdf` is deleted and `bumpRetry` is called, and the recursive listing no longer contains it
- **THEN** `searchResults` no longer contains `report.pdf`
- **AND** `isSearching` is `false`

#### Scenario: A failed refresh keeps the shown results

- **GIVEN** a search is active and `searchResults` has one entry
- **WHEN** `bumpRetry` is called and the refresh request fails
- **THEN** `searchResults` still has that entry
- **AND** `onNotification` receives a `FolderLoadFailed` error
- **AND** `isSearching` is `false`

#### Scenario: No active search means no search request

- **GIVEN** no search was started, or it was cleared
- **WHEN** `bumpRetry` is called
- **THEN** no recursive `DialFilesApi.listFiles` request is issued
- **AND** `searchResults` stays `null`

#### Scenario: An ended search is not re-run

- **GIVEN** a search is active in My files
- **WHEN** the folder changes, `isActive` becomes `false`, or the hook unmounts, and `bumpRetry` is called afterwards
- **THEN** no recursive `DialFilesApi.listFiles` request is issued

#### Scenario: A bumpRetry from the previous tab refreshes only the current tab search

- **GIVEN** a mutation started on My files, and the user then switched to Organization and searched there
- **WHEN** the mutation settles and calls the `bumpRetry` it was given on My files
- **THEN** no recursive `DialFilesApi.listFiles` request is issued
- **AND** `searchResults` still lists the Organization files

#### Scenario: Unshare removes the row from a Shared root search

- **GIVEN** a search is active at the Shared root and lists `plan.pdf`
- **WHEN** `removeSharedRootItems` is called with `plan.pdf`
- **THEN** `searchResults` no longer lists `plan.pdf`
