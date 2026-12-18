## MODIFIED Requirements

### Requirement: Successful discard refreshes the list, notifies, and navigates away from an active discarded conversation

`handleConfirmUnshare` SHALL run the following inside `confirmUnshareDialog(run, onError)`:
1. Call `discardSharedCatalogItem(idToUnshare)` with the pending id (existing wrapper from `apps/chat/src/server-api/share.api.ts`, unchanged signature).
2. On success, call `refreshConversations()` from `ConversationsContext`; if this refresh call rejects, the discard is still treated as successful (see next requirement) — no mutation error is surfaced and no retry is invited.
3. Show a success notification: `showSuccessNotification` with `title={t(ConversationPanelI18nKeys.UnshareSuccessTitle)}` ("Removed from My List"), `message={t(ConversationPanelI18nKeys.UnshareSuccess, { name: pendingUnshareTitle })}` (`"{{name}}" was removed from your list.`).
4. If the discarded conversation id matches `panelActiveConversationId` (via `matchesPanelConversationId(idToUnshare, panelActiveConversationId)` from `apps/chat/src/utils/conversation-id-match.ts`, which decodes only the encoded list id, because the panel id is already decoded once and decoding it again would alter a name that literally contains `%2F` or `%25`), call `navigate(ROUTES.Root)`.

When `run` resolves, `confirmUnshareDialog` closes the popup (clears the pending id and error, resets `isUnsharing`).

#### Scenario: Successful discard of a non-active conversation removes it from the panel and notifies

- **WHEN** `handleConfirmUnshare` succeeds for a shared-with-me conversation that is not the currently open one
- **THEN** `refreshConversations()` is called, the conversation no longer appears in the panel once the refreshed list is applied, a success notification is shown, and no navigation occurs

#### Scenario: Successful discard of the active conversation navigates to root

- **WHEN** `handleConfirmUnshare` succeeds and the discarded conversation's id matches `panelActiveConversationId`
- **THEN** the app navigates to `ROUTES.Root` after the success notification is shown
