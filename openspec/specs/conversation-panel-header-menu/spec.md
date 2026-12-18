# conversation-panel-header-menu Specification

## Purpose

The overflow menu in the conversation panel header and the "Delete all conversations" flow behind it.

"Delete all conversations" has no single resource to name, so it deliberately stays on the kit's `ConfirmationPopup` described below. Deleting one conversation from the panel is a different flow: it uses the shared `ConfirmationDialog` (title "Delete chat", chat identity card, "Cannot be undone" bullet) specified in `shared-delete-confirmation`.

## Requirements

---

### Requirement: `ConversationPanelProps` exposes a `headerActions` slot for app-defined header controls

`ConversationPanelProps` in `libs/conversation-panel/src/models/panel-props.ts` SHALL include:

```ts
headerActions?: ReactNode;
```

`ConversationPanel` in `libs/conversation-panel/src/components/ConversationPanel/ConversationPanel.tsx` SHALL pass `headerActions` to `SidebarPanel.rightActions`.

The library SHALL NOT import API clients, server-api wrappers, app contexts, routing utilities, i18n hooks, authentication, environment variables, or feature flags. The `headerActions` value is opaque to the library.

#### Scenario: headerActions renders in the panel header

- **GIVEN** `<ConversationPanel headerActions={<button>X</button>} ... />` is rendered
- **WHEN** the panel is open
- **THEN** the button is visible in the header bar of the panel

#### Scenario: headerActions omitted — panel renders without error

- **GIVEN** `<ConversationPanel ... />` is rendered without the `headerActions` prop
- **WHEN** the panel is open
- **THEN** the panel renders normally with no error and no empty slot visible

#### Scenario: architecture guard — library does not import host integration details

- **WHEN** `libs/conversation-panel` is linted and type-checked
- **THEN** no import of `@epam/ai-dial-chat-api-client`, `apps/chat/src/server-api`, `ConversationsContext`, `ROUTES`, `useNavigate`, `useTranslation`, or `process.env` is present in any lib source file

---

### Requirement: `ConversationsContext` exposes `deleteAllConversations(): Promise<ConversationDeletionResultDto>`

`ConversationsContextType` in `apps/chat/src/context/ConversationsContext.tsx` SHALL add:

```ts
deleteAllConversations: () => Promise<ConversationDeletionResultDto>;
```

`ConversationDeletionResultDto` is imported from `'@epam/ai-dial-chat-api-client'`.

The implementation SHALL:
1. Call `deleteAllConversations` from `apps/chat/src/server-api/conversations.api.ts`.
2. When `result.deleted > 0 || result.alreadyAbsent > 0 || result.failed.length === 0` (any item deleted/absent, or complete success): call `refreshConversations()` to re-fetch from the server. This preserves shared and published conversations that were not deleted.
3. When `result.failed.length > 0 && result.deleted === 0 && result.alreadyAbsent === 0` (total failure): leave local state unchanged.

Both the context and `ConversationPanelMenu` decide total failure with `isTotalDeletionFailure` from `@epam/ai-dial-chat-hooks`.
4. Return `result` in all cases.
5. If the API call throws: propagate the error without modifying local state.

#### Scenario: complete success re-fetches the list (preserving shared/public)

- **GIVEN** the context has 5 conversations in state (some shared or published)
- **WHEN** `deleteAllConversations()` is called and the API returns `{ requested: 5, deleted: 5, alreadyAbsent: 0, failed: [] }`
- **THEN** `refreshConversations()` is called and the list reflects remaining shared/published conversations (if any)

#### Scenario: empty bucket succeeds and re-fetches

- **GIVEN** the context has 0 conversations in state
- **WHEN** `deleteAllConversations()` is called and the API returns `{ requested: 0, deleted: 0, alreadyAbsent: 0, failed: [] }`
- **THEN** `refreshConversations()` is called and the list remains empty

#### Scenario: partial failure triggers a server re-fetch

- **GIVEN** the context has 5 conversations
- **WHEN** `deleteAllConversations()` is called and the API returns `{ requested: 5, deleted: 3, alreadyAbsent: 0, failed: [{ id: '...', code: 'UPSTREAM_ERROR' }, { id: '...', code: 'UPSTREAM_ERROR' }] }`
- **THEN** `refreshConversations()` is called and the context list is updated to reflect the 2 remaining conversations

#### Scenario: total failure leaves local state unchanged

- **GIVEN** the context has 3 conversations
- **WHEN** `deleteAllConversations()` is called and the API returns `{ requested: 3, deleted: 0, alreadyAbsent: 0, failed: [<3 items>] }`
- **THEN** the context `conversations` array is unchanged and `refreshConversations()` is NOT called

#### Scenario: API throw propagates without modifying state

- **GIVEN** the context has 3 conversations
- **WHEN** `deleteAllConversations()` is called and the server-api call throws a network error
- **THEN** the error is re-thrown, `conversations` remains unchanged, and `setConversations` is NOT called

---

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

### Requirement: Confirmation popup prevents accidental deletion and shows loading state

The `ConfirmationPopup` SHALL:
- Use `variant={ConfirmationPopupVariant.Danger}`.
- Display `header={t(ConversationPanelI18nKeys.DeleteAllConfirmTitle)}` and `description` containing the localized warning text.
- Display `confirmLabel={t(ButtonsI18nKeys.DeleteAll)}` and `cancelLabel={t(ButtonsI18nKeys.Cancel)}`.
- Take its open, running, and error state from `useAsyncConfirmDialog` (`@epam/ai-dial-chat-hooks`): `open={isPending}`, and `isLoading` / `disableConfirmButton` bound to the hook's `isRunning` during an in-flight request.
- Prevent the popup from being closed while the request is running (cancel/close handlers return early when `isRunning`).

#### Scenario: confirm button is disabled while deletion is in progress

- **WHEN** the confirm button is clicked and the API call has not yet resolved
- **THEN** the confirm button is disabled
- **AND** clicking confirm again does not issue a second API call

#### Scenario: closing the popup while deletion is in progress has no effect

- **WHEN** the API call is in flight (`isRunning` is true)
- **WHEN** the cancel button or the popup close button is clicked
- **THEN** the popup remains open and `deleteAllConversations` is not called a second time

---

### Requirement: Successful deletion clears the panel and navigates to root when a conversation was open

On a complete success the panel SHALL clear and, when a conversation was open, the app SHALL return to root.

After the API returns with `failed.length === 0`:
- The popup is closed.
- If `activeConversationId` is non-null, the app navigates to `ROUTES.Root`.
- No error notification is shown.

The same applies to the already-empty-bucket case (`requested: 0, deleted: 0, alreadyAbsent: 0, failed: []`).

Navigation MUST be triggered by checking `activeConversationId` directly — NOT by searching the `conversations` list for the active conversation and checking its `sharedWithMe` or `publishedWithMe` flags. The `conversations` list may reflect a post-refresh (empty) state at the point the check runs, causing a stale-closure false-negative. An ownership check is also semantically unnecessary: delete-all only deletes owned conversations, so shared/published ones remain accessible via re-navigation from root.

#### Scenario: navigation to root when active conversation is open

- **GIVEN** `activeConversationId` is set to a valid conversation ID
- **WHEN** the delete-all API call succeeds with `failed.length === 0`
- **THEN** `navigate(ROUTES.Root)` is called

#### Scenario: no navigation when no active conversation

- **GIVEN** `activeConversationId` is undefined
- **WHEN** the delete-all API call succeeds with `failed.length === 0`
- **THEN** `navigate` is NOT called

#### Scenario: navigation occurs even when conversations list is empty at check time

- **GIVEN** `activeConversationId` is set
- **AND** the `conversations` state is empty (post-refresh) at the time the delete-all callback runs
- **WHEN** the delete-all API call succeeds
- **THEN** `navigate(ROUTES.Root)` is still called

---

### Requirement: Partial failure closes the popup, shows a notification, and navigates to root

A partial failure SHALL be reported through a dismissible notification rather than an inline error, and SHALL still close the popup.

After the API returns with `failed.length > 0 && (deleted > 0 || alreadyAbsent > 0)`:
- The popup is closed.
- An error notification is raised through `showErrorNotification` from `NotificationContext` with text from `ConversationPanelI18nKeys.DeleteAllPartialError`, and is rendered by the app-level `NotificationContainer`.
- If `activeConversationId` is non-null, the app navigates to `ROUTES.Root`.
- The notification is closable and dismisses when its close button is clicked.

#### Scenario: partial failure shows a dismissable error notification

- **WHEN** the API returns `{ deleted: 2, failed: [{ code: 'UPSTREAM_ERROR' }] }`
- **THEN** the popup is closed
- **AND** an error notification with the partial-error message is displayed
- **AND** clicking the notification's close button dismisses it

---

### Requirement: Total failure keeps the popup open with an inline error

A total failure SHALL keep the popup open with an inline error so the user can retry in place.

After the API returns with `failed.length > 0 && deleted === 0 && alreadyAbsent === 0`:
- The popup remains open.
- An inline error message from `ConversationPanelI18nKeys.DeleteAllError` (the `useAsyncConfirmDialog` `error`) is shown inside the popup description.
- No navigation occurs.
- No notification is shown.
- The conversation list is unchanged.

After the API call throws (network error or server error before per-item results):
- The same inline-error behavior applies.

#### Scenario: total failure keeps the popup open

- **WHEN** the API returns `{ deleted: 0, alreadyAbsent: 0, failed: [<3 items with UPSTREAM_ERROR>] }`
- **THEN** the popup remains open
- **AND** an inline error message is visible inside the popup
- **AND** the conversation list is unchanged

#### Scenario: thrown API error shows inline error

- **WHEN** the API call throws a network error
- **THEN** the popup remains open with the inline error message
- **AND** `isRunning` is reset to false so the confirm button is enabled again

---

### Requirement: i18n — all user-visible strings use translation keys

All user-visible strings SHALL be accessed via `t()` with keys from `ConversationPanelI18nKeys` (and `ButtonsI18nKeys` for the shared button labels). Hardcoded English strings SHALL NOT appear in JSX or `aria-label` values in `apps/`. The `en.json` locale file provides the English defaults.

Keys:

| Key | English value |
|---|---|
| `conversationPanel.panelActionsLabel` | `"Conversation panel actions"` |
| `conversationPanel.deleteAll.deleteAllChatsLabel` | `"Delete all conversations"` |
| `conversationPanel.deleteAll.deleteAllConfirmTitle` | `"Delete All Conversations?"` |
| `conversationPanel.deleteAll.deleteAllConfirmDescription` | `"All conversations will be permanently deleted. This action cannot be undone."` |
| `conversationPanel.deleteAll.deleteAllError` | `"Failed to delete all conversations. Please try again."` |
| `conversationPanel.deleteAll.deleteAllPartialError` | `"Some conversations could not be deleted. The list has been refreshed."` |
| `conversationPanel.deleteAll.deleteAllSuccessTitle` | `"All conversations deleted"` |
| `conversationPanel.deleteAll.deleteAllSuccess` | `"All conversations have been deleted successfully."` |

The confirm button reuses `buttons.deleteAll` (`ButtonsI18nKeys.DeleteAll`, `"Delete all"`); there is no `deleteAllConfirmButton` key.

#### Scenario: translation keys are present in en.json

- **WHEN** `en.json` is loaded
- **THEN** all 8 keys listed above, and `buttons.deleteAll`, resolve to their English values

#### Scenario: no hardcoded English in apps/ JSX

- **WHEN** `ConversationPanelView.tsx` is reviewed
- **THEN** all user-visible strings and `aria-label` values reference keys from `ConversationPanelI18nKeys` or `ButtonsI18nKeys`; no English string literals appear in JSX

---

### Requirement: RTL — dropdown placement and notification use logical positioning

The menu and its notification SHALL be positioned logically, so both follow the writing direction:

- `Dropdown` uses `placement="bottom-end"` so the menu opens at the logical end of the trigger (left in RTL, right in LTR).
- The partial-error notification adds no positioning of its own; it is rendered by the shared `NotificationContainer`.

#### Scenario: dropdown placement is logically correct in RTL

- **WHEN** `dir="rtl"` is set on the document
- **WHEN** the overflow trigger is activated
- **THEN** the dropdown opens to the logical end of the trigger (appears on the left side)

---

### Requirement: Accessibility — keyboard, focus, and ARIA

The whole delete-all flow SHALL be reachable and operable by keyboard alone:

- The overflow trigger is a native `<button>` (via `GhostIconButton`) and is keyboard-focusable and activatable with Enter/Space.
- `Dropdown` handles arrow-key navigation among items and Escape to close.
- After the dropdown closes (Escape or item selection), focus returns to the trigger.
- `ConfirmationPopup` is a modal dialog: focus is trapped while open and restored to the trigger (or to an appropriate element) on close.
- `disableConfirmButton={isRunning}` provides an accessible disabled state; the button has `disabled` attribute during in-flight requests.
- The trigger `aria-label` is translated (never hardcoded English).

#### Scenario: trigger has a translated accessible label

- **WHEN** `ConversationPanelView` renders
- **THEN** the `GhostIconButton` has `aria-label` equal to `t(ConversationPanelI18nKeys.PanelActionsLabel)`

#### Scenario: keyboard navigation opens the dropdown

- **GIVEN** focus is on the overflow trigger
- **WHEN** Enter or Space is pressed
- **THEN** the dropdown opens and focus moves to the first item

---

### Requirement: Tests — `ConversationPanel` library

Tests in `libs/conversation-panel/src/components/ConversationPanel/tests/ConversationPanel.spec.tsx` SHALL cover `headerActions`:

- Renders the `headerActions` node in the header when provided.
- Does not render a header slot when `headerActions` is omitted.

#### Scenario: headerActions renders provided content

- **WHEN** `<ConversationPanel headerActions={<button>Test</button>} ... />` is rendered
- **THEN** `screen.getByRole('button', { name: 'Test' })` is present

---

### Requirement: Tests — `ConversationsContext`

Tests for `deleteAllConversations` SHALL be added in a new or updated spec file co-located with the context (or in `apps/chat/src/context/tests/`). They SHALL cover:

- Complete success: `refreshConversations()` called; returned DTO has `failed.length === 0`.
- Empty bucket: same as complete success (`refreshConversations()` called).
- Partial failure: `refreshConversations` called; returned DTO has `failed.length > 0 && deleted > 0`.
- Total failure: neither `setConversations` nor `refreshConversations` is called; DTO has `deleted === 0`.
- API throw: error is propagated; state is unchanged.

#### Scenario: Context suite covers every deletion outcome

- **WHEN** the `ConversationsContext` test suite is executed
- **THEN** it asserts `refreshConversations()` runs for complete success, empty bucket, and partial failure
- **AND** it asserts that total failure updates no state and that a thrown API error propagates unchanged

---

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
