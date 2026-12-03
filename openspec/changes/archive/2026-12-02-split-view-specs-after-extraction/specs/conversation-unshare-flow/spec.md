## MODIFIED Requirements

### Requirement: Tests — `ConversationPanelView` unshare flow

`apps/chat/src/components/ConversationPanel/tests/ConversationPanelView.sharing.spec.tsx` SHALL include a `describe('ConversationPanelView — unshare (Remove from My List)', ...)` block covering:
- Shared-with-me row menu includes Remove from My List; owned row does not gain it (its existing owner-delete action is unaffected); published-with-me-only row does not include it.
- Clicking Remove from My List opens the confirmation popup without calling the discard API.
- Confirm calls `discardSharedCatalogItem` exactly once; the popup's controls are disabled while the call is pending; a second rapid confirm click does not double-call it.
- Successful confirm calls `refreshConversations()`, shows the success notification, and navigates to `ROUTES.Root` only when the discarded conversation was the active one (a second scenario asserts no navigation for a non-active conversation).
- A `refreshConversations()` rejection after a successful discard still shows the success notification and does not show an error notification.
- A rejected discard call shows the inline error, keeps the popup open, does not call `refreshConversations()`, and does not navigate.
- Cancel and Escape close the popup with no discard call in both the idle and (attempted-while-pending) states.

#### Scenario: Test suite covers the full success and failure matrix

- **WHEN** the test suite in `ConversationPanelView.sharing.spec.tsx` is run
- **THEN** all scenarios listed above pass, matching the structure of the `— delete-all header action`, `— share` and `— publish` describe blocks in the sibling `ConversationPanelView.*.spec.tsx` files
