## MODIFIED Requirements

### Requirement: Conversation panel header renders an overflow trigger and its dropdown items

`ConversationPanelMenu` in `apps/chat/src/components/ConversationPanel/ConversationPanelMenu.tsx` SHALL:

1. Render a `GhostIconButton` (`ElementSize.Standard`) with `IconDotsVertical` and `aria-label={t(ConversationPanelI18nKeys.PanelActionsLabel)}` as the overflow trigger. While the menu is open the icon takes `text-accent` and the button `bg-control-accent-alpha-hover`; otherwise the icon is `text-secondary`.
2. Wrap the trigger in `Dropdown` with `placement="bottom-end"` and these items, in order:
   - `select` is present only when `onSelect` is passed. `ConversationPanelView` always passes it, and sets `isSelectDisabled` while conversations load or the list is empty, which renders the item `disabled`.
   - `export-all` is present only when `onExportAll` is passed. `ConversationPanelView` omits it when conversation export is hidden, which leaves three items.

   | `key` | Label | Icon | Action |
   |---|---|---|---|
   | `select` | `ButtonsI18nKeys.Select` | `IconListCheck`, `text-secondary` | `onSelect` — enters select mode, see `conversation-bulk-actions` |
   | `export-all` | `ConversationExportI18nKeys.ExportAllLabel` | `IconFileArrowRight`, `text-secondary` | `onExportAll` — see `conversation-export` |
   | `import` | `ConversationImportI18nKeys.ImportLabel` | `IconFileArrowLeft`, `text-secondary` | `onImport` — see `conversation-import` |
   | `delete-all` | `ConversationPanelI18nKeys.DeleteAllChatsLabel` | `IconTrashX`, `text-error` | opens the confirmation popup |

3. `ConversationPanelView` SHALL mount `ConversationPanelMenu` and pass its node as `headerActions` to `ConversationPanel`.
4. Clicking the "Delete all conversations" item opens the confirmation popup; it does NOT call the API directly.

The danger styling of the delete item is carried by `className: 'text-error'` on the item plus the `text-error` icon, not by a `danger` flag.

Only `delete-all` is owned by this capability. The select, export and import entries are specified by `conversation-bulk-actions`, `conversation-export` and `conversation-import` respectively. They are listed here so that the menu's full contents are stated in one place, because a count assertion over this dropdown necessarily sees all of them.

#### Scenario: overflow trigger is visible and accessible

- **WHEN** `ConversationPanelView` is rendered
- **THEN** a button with accessible name matching `ConversationPanelI18nKeys.PanelActionsLabel` is present in the panel header

#### Scenario: dropdown contains three items when export is available

- **WHEN** conversation export is not hidden and the overflow trigger is activated
- **THEN** the dropdown shows "Select" followed by exactly three items, in order: "Export conversations", "Import conversations", "Delete all conversations" (four entries in total)
- **AND** only the last is styled as a danger action

#### Scenario: export-all is omitted when export is hidden

- **WHEN** conversation export is hidden and the overflow trigger is activated
- **THEN** the dropdown shows three items, in order: "Select", "Import conversations", "Delete all conversations"

#### Scenario: Select is disabled while there is nothing to select

- **WHEN** conversations are loading or the list is empty and the overflow trigger is activated
- **THEN** the "Select" item is shown disabled

#### Scenario: clicking "Delete all conversations" opens the confirmation popup

- **WHEN** the "Delete all conversations" item is clicked
- **THEN** the `ConfirmationPopup` becomes visible
- **AND** the API is NOT called

#### Scenario: cancelling the popup closes it without deleting

- **WHEN** the confirmation popup is open and the Cancel button or close button is clicked
- **THEN** the popup closes
- **AND** `deleteAllConversations` is NOT called
- **AND** the conversation list is unchanged


### Requirement: The panel overflow menu also renders in the sidebar's conversation block header

In the navigation-sidebar layout, `ConversationPanelView` SHALL pass the same `ConversationPanelMenu` element it passes as `ConversationPanel`'s `headerActions` to `ConversationListHeader`'s `actions` slot. The trigger, its accessible name (`conversationPanel.panelActionsLabel`) and its items SHALL be the ones the panel header renders: Select, Export all (omitted under `hide-conversation-export`), Import and Delete all. Delete all keeps its confirmation popup, loading state, partial- and total-failure handling and navigation to root. While select mode is on, `ConversationListHeader` does not render its `actions` slot (see `conversation-list-selection-mode`), so the overflow menu is hidden until the mode ends.

#### Scenario: Delete all from the sidebar

- **WHEN** the sidebar layout is active and the user chooses Delete all from the conversation block's overflow menu and confirms
- **THEN** the same confirmation flow runs as from the panel header, and on success the list is cleared and the app navigates to `/` if a conversation was open

#### Scenario: Export all hidden in the sidebar

- **WHEN** the sidebar layout is active and `isEnabled('hide-conversation-export')` is `true`
- **THEN** the overflow menu offers Select, Import and Delete all but no Export all

#### Scenario: Menu hidden in select mode

- **WHEN** the user chooses Select from the sidebar block's overflow menu
- **THEN** the overflow trigger leaves the header and the Exit selection button takes its place, until select mode ends

