## MODIFIED Requirements

### Requirement: Tests — `ConversationPanelView`

Tests in `apps/chat/src/components/ConversationPanel/tests/ConversationPanelView.header-menu.spec.tsx` (the delete-all cases) and `apps/chat/src/components/ConversationPanel/tests/ConversationPanelView.edit-dialogs.spec.tsx` (the single-delete cases) SHALL cover:

- Overflow trigger renders with the accessible label from `PanelActionsLabel`.
- Opening the dropdown shows the items, with "Delete all conversations" last.
- Clicking the delete item opens the confirmation popup; API is not called.
- Cancelling the popup calls neither the API nor `navigate`.
- Confirming: complete success — popup closes, `navigate(ROUTES.Root)` called when `activeConversationId` is set.
- Confirming: complete success with no active conversation — `navigate` not called.
- Confirming: complete success when the conversations list is empty at callback time — `navigate(ROUTES.Root)` is still called (guards against stale-closure regression).
- Confirming: total failure — popup stays open with inline error; list unchanged.
- Confirming: partial failure — popup closes, notification appears, `navigate` called.
- Confirming: thrown error — popup stays open with inline error.
- In-flight state: confirm button disabled after first click; second click does not issue a second call.
- Notification close button dismisses the partial-error notification.
- The running state resets to false after the request resolves (success or failure).
- Single delete: navigates to root when the deleted conversation is the active one.
- Single delete: does not navigate when the deleted conversation is not the active one.

#### Scenario: View suite covers the full delete-all interaction

- **WHEN** the `ConversationPanelView` test suite is executed
- **THEN** it asserts the overflow trigger, the dropdown items, and that opening the confirmation issues no API call
- **AND** it asserts each confirm outcome — complete success, partial failure, total failure, and thrown error — together with the in-flight guard against a double submit
