# conversation-bulk-actions Specification

## Purpose

TBD - created by archiving change conversation-list-select-mode. Update Purpose after archive.

## Requirements

### Requirement: The header menu enters select mode

`ConversationPanelMenu` (`apps/chat/src/components/ConversationPanel/ConversationPanelMenu.tsx`) SHALL accept `onSelect?: () => void` and `isSelectDisabled?: boolean`. When `onSelect` is passed, the menu SHALL show a first item:

| `key` | Label | Icon | Action |
|---|---|---|---|
| `select` | `ButtonsI18nKeys.Select` (`buttons.select`, "Select") | `IconListCheck`, `text-secondary`, `DIAL_ICON_SIZE.MD`, `stroke={DIAL_KIT_ICON_STROKE}` | `onSelect` |

The item SHALL carry `disabled: true` when `isSelectDisabled` is `true`. `ConversationPanelView` (`apps/chat/src/components/ConversationPanel/ConversationPanelView.tsx`) SHALL pass `onSelect` from `useConversationBulkActions` and set `isSelectDisabled` while `ConversationsContext.isLoading` is `true` or the panel has no conversations.

#### Scenario: Entering select mode

- **GIVEN** the panel lists conversations
- **WHEN** the user opens the header ⋮ menu and chooses Select
- **THEN** `ConversationListSection` receives `isSelectionMode={true}` and the list shows row checkboxes

#### Scenario: Select is unavailable while loading or empty

- **WHEN** conversations are loading, or the list is empty
- **THEN** the Select item is present but disabled

### Requirement: `useConversationBulkActions` owns select mode and builds the actions

A new hook `apps/chat/src/hooks/conversation-panel/useConversationBulkActions.tsx` SHALL own:

- `isSelectionMode` state and the pending `initialSelectedIds`, plus `enterSelectionMode(id?)` and `handleSelectionModeChange(isOn, ids?)` (stable `useCallback`s; see change `conversation-select-mode-entry-points`);
- `selectionActions: ConversationSelectionAction[]`, `useMemo`-stable while its inputs are unchanged;
- the bulk delete confirmation state (`useAsyncConfirmDialog` from `@epam/ai-dial-chat-hooks/conversation`), its confirm and cancel handlers, and the dialog labels.

It SHALL receive from `ConversationPanelView`:

- `toContextId` and `getRawItem` from `useConversationLookupMaps`;
- `panelActiveConversationId`;
- `isConversationExportHidden`;
- `exportSelected` from `useConversationTransfer`.

It reads `ConversationsContext`, `NotificationContext`, `useTranslation` and `useNavigate` itself. It SHALL import nothing from `libs/conversation-panel` beyond types and the `ConversationSelectionActionVariant` enum.

**Action list.** The selection actions are **Export and Delete**, in that order. `useConversationBulkActions` SHALL build them inline in its memoized `selectionActions`, as `[...(isConversationExportHidden ? [] : [exportAction]), deleteAction]` with the keys `'export'` and `'delete'`. It SHALL take no `actionKeys` parameter and the app SHALL declare no action enum or default-list constant: two fixed actions have no second user for a key list, and adding an action means adding one descriptor to that array. The extension point is the library's `selectionActions` prop, not a configuration knob in the host hook. `Export` is dropped under `isConversationExportHidden`. `libs/conversation-panel` SHALL have no default list: without `selectionActions` the section is not in select mode (see `conversation-list-selection-mode`), because the lib cannot know what an action does.

The actions, in order:

1. **Export** (`key: 'export'`) — omitted when `isConversationExportHidden`.
   - Label `ConversationExportI18nKeys.ExportLabel` ("Export", the key the row menu already uses), icon `IconFileArrowRight`, variant `Default`.
   - No `isApplicable`: every selected row can be exported, as every row menu offers Export.
   - `onAction` calls `exportSelected(items.map((i) => ({ id: toContextId(i.id), title: i.title })))` and then leaves select mode. The queue job is the progress record (see `conversation-export`).
2. **Delete** (`key: 'delete'`).
   - Label `ButtonsI18nKeys.Delete` ("Delete"), icon `IconTrashX`, variant `Danger`.
   - `isApplicable(item)` is `true` exactly when the row's menu offers Delete: the raw item (`getRawItem`) exists and `isConversationReadonly(raw)` is `false`. `isConversationReadonly` (`libs/chat-hooks/src/conversation/deriveConversationRowActionState/deriveConversationRowActionState.ts`) is the rule `deriveConversationRowActionState` already applies to the row menu, extracted so both use one definition.
   - `onAction(applicable, selected)` opens the bulk delete confirmation with the applicable context ids and `skipped = selected.length - applicable.length`.

A scheduled-task row deletes or exports the conversation id the row carries, as its row menu does.

#### Scenario: The list is Export and Delete

- **WHEN** `useConversationBulkActions` runs and export is not hidden
- **THEN** `selectionActions` holds two actions, keyed `export` and `delete`, in that order

#### Scenario: Export is hidden by the overlay

- **GIVEN** `OverlayFeature.HideConversationExport` is set
- **WHEN** select mode is on
- **THEN** the action bar offers Delete only

#### Scenario: Shared rows are not deletable

- **GIVEN** a selected chat shared with the user
- **THEN** Delete's `isApplicable` returns `false` for it, and Export's applies

### Requirement: Bulk delete is confirmed and reports its outcome

The bulk delete dialog SHALL be the shared `DeleteConfirmationDialog` (`@epam/ai-dial-chat-shared`) that single delete uses, rendered by `ConversationPanelOverlays` (`apps/chat/src/components/ConversationPanel/ConversationPanelOverlays.tsx`), so it shows the titles of the conversations to delete (the dialog caps the list and adds "… and N more") and the "Cannot be undone" bullet itself. The title already states the count, so the dialog passes `isCountHidden` and shows no count card above the message (`DeleteConfirmationView` gains that optional prop; a single name still gets its card). Its inputs:

- `names`: the titles of the applicable conversations;
- title `t(ConversationPanelI18nKeys.SelectionDeleteConfirmTitle, { count })` ("Delete {{count}} chat" / "Delete {{count}} chats");
- `message`: `t(ConversationPanelI18nKeys.SelectionDeleteConfirmDescription)` ("The selected chats will be permanently deleted.");
- `consequences`: when `skipped > 0`, one bullet `t(ConversationPanelI18nKeys.SelectionDeleteSkipped, { count: skipped })` ("{{count}} selected chat can't be deleted and will be kept." / "… chats …"), listed before "Cannot be undone";
- `labels`: those of `useDeleteConfirmationLabels` (confirm `ButtonsI18nKeys.Delete`, cancel `ButtonsI18nKeys.Cancel`, deleting status `BasicI18nKeys.DeletingStatus`), unchanged;
- `isLoading` while the request runs. Cancel and every dismissal are ignored while loading, as in Delete all.

On confirm the hook SHALL call `ConversationsContext.deleteConversations(ids)` and then:

- **Total failure** (`isTotalDeletionFailure(result)`, or a thrown error): keep the dialog open with an inline `ErrorMessageNotification` of `t(ConversationPanelI18nKeys.SelectionDeleteError)` ("Failed to delete the selected chats. Please try again."). Select mode stays on.
- **Partial failure** (`result.failed.length > 0`): close the dialog, show `showErrorNotification({ message: t(ConversationPanelI18nKeys.SelectionDeletePartialError, { count: result.failed.length }) })` ("{{count}} chat could not be deleted." / plural), and keep select mode on. The failed rows remain in the list and therefore stay selected.
- **Success**: close the dialog and show `showSuccessNotification` with title `t(ConversationPanelI18nKeys.SelectionDeleteSuccessTitle)` ("Chats deleted") and message `t(ConversationPanelI18nKeys.SelectionDeleteSuccess, { count: deleted + alreadyAbsent })` ("{{count}} chat deleted." / plural). Leave select mode.

In both the partial and success cases, if `panelActiveConversationId` matches (`matchesPanelConversationId`, which decodes only the list-side id, never the panel id) an id that was deleted or already absent, the app SHALL `navigate(ROUTES.Root)`.

#### Scenario: Confirm shows skipped rows

- **GIVEN** 3 owned and 1 shared chats are selected
- **WHEN** the user activates Delete
- **THEN** the dialog title reads "Delete 3 chats" and the dialog says 1 selected chat will be kept

#### Scenario: Success closes the mode and leaves a deleted open chat

- **GIVEN** the open chat is one of the selected owned chats
- **WHEN** the deletion succeeds
- **THEN** a success toast reads "3 chats deleted.", select mode ends, and the app is at `/`

#### Scenario: Partial failure keeps failed rows selected

- **GIVEN** the result has `deleted: 2` and one `failed` item
- **THEN** an error toast reads "1 chat could not be deleted.", select mode stays on, and the failed row is still selected

#### Scenario: Total failure keeps the dialog open

- **WHEN** every id fails
- **THEN** the dialog stays open with the inline error and no toast is shown

### Requirement: `ConversationsContext.deleteConversations` deletes by ids in chunks

`ConversationsContextType` (`apps/chat/src/context/ConversationsContext.tsx`) SHALL add `deleteConversations: (ids: string[]) => Promise<ConversationDeletionResultDto>`. It SHALL:

1. Deduplicate `ids` and split them into chunks of at most 100 (the endpoint's `@ArrayMaxSize(100)`).
2. Call the server-api wrapper `deleteConversations` (see `bulk-conversation-deletion-api`) for each chunk **sequentially**, so one bulk action never fans out more than one upstream request at a time.
3. Merge the chunk results by summing `requested`, `deleted` and `alreadyAbsent`, and concatenating `failed`. A chunk that throws SHALL count each of its ids as `{ id, code: 'UNKNOWN' }`.
4. Clear the draft (`draftStore`) of every id not in `failed`.
5. Remove from the local list every row whose id is not in `failed` (matched with `conversationIdsMatch`) and call `forgetTitle` for it, so a refetch that fails or returns a stale list cannot leave a deleted chat visible. Skip this when the viewed scope changed during the requests.
6. Unless `isTotalDeletionFailure(merged)` (a thrown chunk still refreshes, because its outcome is unknown), `await refreshConversations()` to reconcile, as `deleteAllConversations` does.
7. Return the merged result.

The ids it receives are context conversation ids (`ConversationListItemDto.id`), which are the DIAL resource ids `conversations/{bucket}/{path}` the endpoint expects. The value SHALL be added to the memoized context value, and its `useCallback` deps SHALL be `[refreshConversations, draftStore, forgetTitle]`.

The batching and merging are pure logic over DIAL Core results, so they live in `libs/chat-hooks/src/conversation/conversation-list.ts` next to `isTotalDeletionFailure`, not in the app: `MAX_DELETE_CONVERSATIONS_BATCH` (100), `toDeletionBatches(ids, size?)`, `toFailedDeletionResult(ids)` and `mergeDeletionResults(results)`. The context only sequences the requests and owns the drafts and the refresh.

#### Scenario: 230 ids become three sequential requests

- **WHEN** `deleteConversations` is called with 230 distinct ids
- **THEN** the wrapper is called three times with 100, 100 and 30 ids, each call starting after the previous one resolves, and the merged `requested` is 230

#### Scenario: Drafts of deleted chats are cleared

- **GIVEN** drafts exist for `a` and `b`, and `b` fails to delete
- **THEN** the draft of `a` is removed and the draft of `b` is kept

### Requirement: Bulk action strings are translated

The strings the app already has SHALL be reused, not duplicated: `ButtonsI18nKeys.Select` (the menu item), `ButtonsI18nKeys.Delete` (the action and the confirm button), `ButtonsI18nKeys.MoreActions` (the overflow button) and `ConversationExportI18nKeys.ExportLabel` (the Export action). New keys SHALL be added to `ConversationPanelI18nKeys` (`apps/chat/src/constants/i18n-keys/conversation-panel.ts`), with English text in `apps/chat/src/i18n/locales/en.json` under `conversationPanel.selection`:

- `conversationPanel.selection.selectAll`
- `conversationPanel.selection.selectedCount` (`_one` / `_other`)
- `conversationPanel.selection.exit`
- `conversationPanel.selection.actionsLabel`
- `conversationPanel.selection.unavailable`
- `conversationPanel.selection.deleteConfirmTitle` (`_one` / `_other`)
- `conversationPanel.selection.deleteConfirmDescription`
- `conversationPanel.selection.deleteSkipped` (`_one` / `_other`)
- `conversationPanel.selection.deleteError`
- `conversationPanel.selection.deletePartialError` (`_one` / `_other`)
- `conversationPanel.selection.deleteSuccessTitle`
- `conversationPanel.selection.deleteSuccess` (`_one` / `_other`)

`ConversationPanelView` SHALL fill every new lib label of `ConversationListSection` from these keys in its memoized `sectionLabels`. `selectedCountLabel` SHALL be `(count) => t(ConversationPanelI18nKeys.SelectionSelectedCount, { count })`. No hardcoded English SHALL appear in `apps/chat` JSX or `aria-label`s.

#### Scenario: Count pluralizes

- **WHEN** 1 and then 2 rows are selected in English
- **THEN** the header reads "1 selected" and then "2 selected"

### Requirement: Bulk actions need no feature flag or new endpoint

Select mode SHALL NOT be gated by `ENABLED_FEATURES` / `ENABLED_FEATURES_ROLES`. It is available whenever the conversations section renders (`OverlayFeature.ConversationsSection`), and Export follows `OverlayFeature.HideConversationExport`. The change SHALL add no backend endpoint, OpenAPI change, cache or telemetry. Authorization is the existing session: the deletions endpoint already rejects non-owned ids as `FORBIDDEN`, and the frontend only pre-filters them for a clearer dialog.

#### Scenario: Default configuration

- **WHEN** a signed-in user with default configuration opens the header menu
- **THEN** Select is offered without any feature flag

### Requirement: Bulk actions have tests

Tests SHALL use role, label and text queries and cover:

- `apps/chat/src/hooks/conversation-panel/tests/useConversationBulkActions.spec.tsx`: action list with and without export hidden; `isApplicable` for owned, shared, published and read-only rows; export calling `exportSelected` with context ids and leaving the mode; delete success, partial and total failure; navigation when the open chat is deleted; the skipped count;
- `apps/chat/src/context/tests/ConversationsContext.deleteConversations.spec.tsx`: dedup, 100-id chunking in sequence, merge, a thrown chunk counted as `UNKNOWN`, draft cleanup, deleted rows dropped (and failed rows kept) when the refresh rejects, no refresh on total failure;
- `apps/chat/src/components/ConversationPanel/tests/ConversationPanelView.selection.spec.tsx`: Select menu item enabling and disabling, entering the mode, the dialog flow end to end with mocked context;
- the existing `ConversationPanelView.header-menu.spec.tsx` updated for the new first menu item (see the `conversation-panel-header-menu` delta).

#### Scenario: View specs pass

- **WHEN** the `ConversationPanelView.*.spec.tsx` files run
- **THEN** every case passes. Only the header-menu item-count assertions change, to account for Select.

### Requirement: The row menu enters select mode with that row picked

The action menu of a conversation row in the selectable list SHALL offer a Select item that turns select mode on with that conversation selected. It SHALL be disabled while the list loads. The header menu's Select item SHALL remain and start with nothing picked.

| `key` | Label | Icon | Action |
|---|---|---|---|
| `select` | `ButtonsI18nKeys.Select` (`buttons.select`, "Select") | `IconListCheck`, `text-secondary`, `DIAL_ICON_SIZE.MD`, `stroke={DIAL_KIT_ICON_STROKE}` | `enterSelectionMode(id)` |

#### Scenario: Select from an owned row

- **GIVEN** the panel lists chats A and B
- **WHEN** the user opens B's row menu and chooses Select
- **THEN** select mode is on, B is checked, A is not, and the header reads "1 selected"

#### Scenario: Select from a read-only row

- **GIVEN** a chat shared with the user is listed
- **WHEN** the user opens its row menu
- **THEN** the menu offers Select, and choosing it checks that row

#### Scenario: Header entry starts empty

- **WHEN** the user chooses Select in the header ⋮ menu
- **THEN** select mode is on and no row is checked, whatever was picked by an earlier entry

#### Scenario: Loading

- **WHEN** the conversation list is loading and a row menu is open
- **THEN** the Select item is disabled

#### Scenario: A row outside the selectable list

- **WHEN** the user opens the menu of a chat nested under a pinned project
- **THEN** the menu has no Select item

### Requirement: `useConversationBulkActions` passes the pre-picked ids to the section

`enterSelectionMode` SHALL accept an optional conversation id and keep it as the pending `initialSelectedIds`, which the hook returns for `ConversationListSection`. `handleSelectionModeChange(isOn, ids?)` SHALL store the ids it receives from a long-press, and SHALL clear them when `isOn` is `false`. Ids SHALL be panel ids, as the list shows them, not context ids. `enterSelectionMode` SHALL ignore any argument that is not a string, so it is safe as a click handler.

#### Scenario: Row menu entry

- **WHEN** `enterSelectionMode('B')` is called
- **THEN** `isSelectionMode` is `true` and `initialSelectedIds` is `['B']`

#### Scenario: Click handler use

- **WHEN** `enterSelectionMode` is called with a click event
- **THEN** `isSelectionMode` is `true` and `initialSelectedIds` is empty

#### Scenario: Leaving clears the ids

- **GIVEN** the mode was entered with B picked
- **WHEN** `handleSelectionModeChange(false)` is called
- **THEN** `isSelectionMode` is `false` and `initialSelectedIds` is empty

#### Scenario: Long-press entry

- **WHEN** `handleSelectionModeChange(true, ['B'])` is called
- **THEN** `isSelectionMode` is `true` and `initialSelectedIds` is `['B']`

### Requirement: Row-menu Select adds no string, endpoint or flag

The row item SHALL reuse `ButtonsI18nKeys.Select`. It SHALL need no new i18n key, endpoint, feature flag or role. In RTL the icon SHALL not be mirrored (it is symmetric).

#### Scenario: Locale files unchanged

- **WHEN** the change is applied
- **THEN** `apps/chat/src/i18n/locales/en.json` has no new key for the row item
