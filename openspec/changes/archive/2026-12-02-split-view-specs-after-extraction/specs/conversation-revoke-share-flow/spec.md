## MODIFIED Requirements

### Requirement: Tests — `ConversationPanelView` revoke flow

`apps/chat/src/components/ConversationPanel/tests/ConversationPanelView.sharing.spec.tsx` SHALL include a `describe('ConversationPanelView — revoke access', ...)` block covering:

- Owned row menu includes Revoke access; shared-with-me and published-with-me rows do not; existing actions on all three row kinds are unaffected.
- Clicking Revoke access opens the confirmation popup without calling the revoke API.
- Confirm calls `revokeSharedAccess` exactly once; the popup's controls are disabled while pending; a second rapid confirm click does not double-call it.
- A successful confirm calls `refreshConversations()`, shows the success notification, closes the popup, and does **not** navigate — including when the revoked conversation is the active one.
- A `refreshConversations()` rejection after a successful revoke still shows the success notification and shows no error.
- A rejected revoke shows the inline error, keeps the popup open, and does not call `refreshConversations()`.
- Cancel and Escape close the popup with no revoke call, and are no-ops while a call is in flight.

Tests SHALL query by role, label, and text — no implementation-specific selectors and no `data-testid`.

#### Scenario: Test suite covers the full success and failure matrix

- **WHEN** the `ConversationPanelView` suite is run
- **THEN** every scenario listed above passes, matching the structure of the `— unshare (Remove from My List)` describe block in the same file
