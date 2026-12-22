## ADDED Requirements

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
