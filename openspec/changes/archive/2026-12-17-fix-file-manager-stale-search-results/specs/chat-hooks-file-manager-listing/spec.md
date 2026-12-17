# Spec Delta

## ADDED Requirements

### Requirement: bumpRetry re-runs the active search

`useDialFileListing`'s `bumpRetry` SHALL re-fetch the browsed folder and, when a search is active, SHALL also re-run that search over the same folder scope and replace `searchResults` with the fresh unfiltered recursive listing. A search is active from the moment its debounced request starts until `clearSearchResults` is called, the query becomes empty, the folder or tab changes, or the session key changes. `bumpRetry` SHALL NOT start a search when none is active, and SHALL NOT refresh a Shared-tab root search, which reads the cached root items. When a refresh request fails, the hook SHALL keep the previous `searchResults` instead of replacing them with an empty list (when the cancelled first search had shown nothing yet, `searchResults` becomes an empty list), and SHALL report `isSearching` as `false` afterwards. A refresh SHALL cancel any in-flight search so a stale response cannot overwrite the refreshed results.

State ownership: `useDialFileListing` owns the search state and the folder of the active search. Feature flag: none. i18n: no new keys. RTL and accessibility: none. Memoisation: `bumpRetry` SHALL stay a `useCallback`. Cache: `searchResults` is not part of the folder listing cache; it is refreshed by this requirement only.

#### Scenario: A deleted file leaves the search results

- **GIVEN** a search for `report` is active and `searchResults` lists `report.pdf`
- **WHEN** `report.pdf` is deleted and `bumpRetry` is called, and the recursive listing no longer contains it
- **THEN** `searchResults` no longer contains `report.pdf`
- **AND** `isSearching` is `false`

#### Scenario: A failed refresh keeps the shown results

- **GIVEN** a search is active and `searchResults` has one entry
- **WHEN** `bumpRetry` is called and the refresh request fails
- **THEN** `searchResults` still has that entry
- **AND** `isSearching` is `false`

#### Scenario: No active search means no search request

- **GIVEN** no search was started, or it was cleared
- **WHEN** `bumpRetry` is called
- **THEN** no recursive `DialFilesApi.listFiles` request is issued
- **AND** `searchResults` stays `null`
