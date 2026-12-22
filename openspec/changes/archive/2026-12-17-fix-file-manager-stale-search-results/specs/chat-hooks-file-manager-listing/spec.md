# Spec Delta

## ADDED Requirements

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
