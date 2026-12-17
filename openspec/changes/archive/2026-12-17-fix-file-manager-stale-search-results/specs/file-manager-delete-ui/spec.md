# Spec Delta

## ADDED Requirements

### Requirement: Deleting from search results removes the item without a reload

When a delete is confirmed while a File Manager search is active, `useDialFileManager` SHALL remove each successfully deleted item from the search results shown in the table as soon as the delete request completes, without a page reload. The result SHALL come from re-running the search through `bumpRetry` (step 9 of the delete flow), not from a client-side edit of the list, so items that failed to delete stay listed. The same refresh applies to every other mutation that ends with `bumpRetry`; Unshare at the Shared root, whose search is not re-fetched, drops the unshared rows through `removeSharedRootItems`. When the delete succeeds but the refresh request fails, the results shown before the delete stay on screen and the user gets the folder-load error notification next to the delete toast.

#### Scenario: The deleted file disappears from the searched list

- **GIVEN** My files is open, the search field holds `qa-skeleton` and the table lists `qa-skeleton-test.pdf`
- **WHEN** the user deletes that file from its row menu and confirms
- **THEN** the "Item deleted successfully" toast is shown
- **AND** the table no longer lists `qa-skeleton-test.pdf` without a page reload

#### Scenario: A file that failed to delete stays in the searched list

- **GIVEN** a search is active and two files are listed
- **WHEN** both are deleted and the request reports one failure
- **THEN** the successfully deleted file leaves the table
- **AND** the failed file remains listed

#### Scenario: A failed refresh is reported

- **GIVEN** a search is active and lists `report.pdf`
- **WHEN** the user deletes `report.pdf`, the delete succeeds and the refresh request fails
- **THEN** the "Item deleted successfully" toast is shown
- **AND** the folder-load error notification is shown
- **AND** the table keeps the rows it showed before the delete
