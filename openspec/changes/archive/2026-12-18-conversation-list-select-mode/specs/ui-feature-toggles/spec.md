## MODIFIED Requirements

### Requirement: hide-conversation-export removes the conversation export entry points

`ConversationPanelView` SHALL omit the per-conversation Export row action (for owned and read-only conversations alike), the panel menu's "Export all" entry and the Export action of conversation select mode when `isEnabled('hide-conversation-export')` is `true`. Import, Delete all and the select-mode Delete action SHALL stay. The key hides UI entry points only and SHALL NOT be treated as an authorization control.

**Accessibility:** Removed entries leave no empty or disabled menu items behind.

**i18n impact:** None.

#### Scenario: Export entries are gone when the key is on

- **WHEN** `isEnabled('hide-conversation-export')` is `true`
- **THEN** no conversation row menu renders an Export item, and the panel menu renders Import and Delete all but no Export all

#### Scenario: Select mode offers no Export when the key is on

- **WHEN** `isEnabled('hide-conversation-export')` is `true` and select mode is active
- **THEN** the selection action bar offers Delete and no Export
