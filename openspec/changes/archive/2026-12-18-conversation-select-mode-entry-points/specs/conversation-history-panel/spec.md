## MODIFIED Requirements

### Requirement: Panel rows expose per-item actions (pin, rename, delete, share)

`ConversationPanel` SHALL accept `getActions?: (item: ConversationItem) => DropdownItem[]`, with the trigger's accessible name from `labels.actionsLabel` (English default: `"More actions"`). When `getActions` returns a non-empty array for a row, an ellipsis trigger button is rendered on that row; activating it opens a dropdown built from the returned `DropdownItem[]`. When `getActions` is omitted or returns an empty array, no trigger is rendered.

Row-level actions are wired in `ConversationPanelView` where `ConversationsContext` supplies the mutation methods.

For owned, non-readonly conversations (`isReadonly: false`, `sharedWithMe: false`, `publishedWithMe: false`), `getActions` SHALL return, in order: `pin`/`unpin`, `rename`, `duplicate`, export (unless conversation export is hidden), `share` (only when `OverlayFeature.ConversationsSharing` is enabled; opens `ShareConversationPopoverContainer`), `publish` (when publishing is enabled and the conversation has no published folders) or `unpublish` (when publishing is enabled and it has published folders), `revoke-access` (when sharing is enabled and revoke is visible for the conversation), `select` ("Select"; turns select mode on with this row picked, and only for a row in the list the section selects from), and `delete`.

Readonly conversations (readonly, shared-with-me, or published-with-me) SHALL receive `pin`/`unpin`, `duplicate`, and export (unless hidden), and `select`; a shared-with-me row also gets `unshare` ("Remove from my list"). No `share` action is added for them.

#### Scenario: Row actions trigger renders when getActions returns items

- **WHEN** `getActions` returns a non-empty array for a row
- **THEN** an actions trigger button is visible on that row

#### Scenario: No trigger when getActions returns empty array

- **WHEN** `getActions` returns `[]` for a row
- **THEN** no actions trigger button is rendered for that row

#### Scenario: Owned conversation's action menu includes Share

- **GIVEN** a conversation row where `isReadonly`, `sharedWithMe`, and `publishedWithMe` are all `false`
- **WHEN** the row's actions trigger is activated
- **AND** `OverlayFeature.ConversationsSharing` is enabled
- **THEN** the dropdown includes a "Share" item alongside pin, rename, duplicate, and delete

#### Scenario: Readonly conversation's action menu excludes Share

- **GIVEN** a conversation row where `sharedWithMe` is `true`
- **WHEN** the row's actions trigger is activated
- **THEN** the dropdown includes pin/unpin, duplicate, export (unless hidden), "Select" and "Remove from my list"; no "Share" item is present

#### Scenario: Selecting Share opens the share popover

- **GIVEN** an owned conversation row's action dropdown is open
- **WHEN** the "Share" item is clicked
- **THEN** `ShareConversationPopoverContainer` is rendered for that conversation

---

#### Scenario: Select mode entry in the row menu

- **GIVEN** a conversation row in the list the section selects from
- **WHEN** the row's actions trigger is activated
- **THEN** the dropdown includes a "Select" item above "Delete" (or above "Remove from my list" on a shared-with-me row), for an owned row and for a read-only row alike
