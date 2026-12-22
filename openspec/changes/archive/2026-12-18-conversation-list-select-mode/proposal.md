## Why

The conversation list lets a user act on one conversation at a time (the row ⋮ menu) or on all of them (Export all / Delete all in the header ⋮ menu). Nothing in between exists: cleaning up twenty old chats means opening twenty row menus and confirming twenty dialogs, and exporting a handful of chats means either twenty JSON files or one file with the whole history.

The backend already supports the middle ground: `POST /api/v1/conversations/deletions` (`deleteConversations` in `apps/chat-api/src/conversations/conversation.controller.ts`, spec `bulk-conversation-deletion-api`) deletes up to 100 owned conversations by id, but no frontend code calls it — `apps/chat/src/server-api/conversations.api.ts` wraps only `deleteAllConversations`. Export already builds a multi-conversation JSON v5 envelope for Export all (`runExportAll` in `libs/chat-hooks/src/conversation/useConversationExport/useConversationExport.ts`), but only for "every own conversation".

## What Changes

**Library — `libs/conversation-panel` (host-agnostic select mode).**

- `ConversationListSection` (the component the app renders; `apps/chat/src/components/ConversationPanel/ConversationPanelView.tsx`) gains a **select mode**:
  - `isSelectionMode?: boolean` + `onSelectionModeChange?: (isOn: boolean) => void` — the host turns the mode on and off (controlled);
  - `selectionActions?: ConversationSelectionAction[]` — **the list of bulk actions is a prop**. Each action is a plain descriptor (`key`, `label`, `icon`, `variant`, `isApplicable(item)`, `onAction(applicableItems, selectedItems)`), so a host adds, removes or reorders actions without touching the lib. Select mode exists only while this array is non-empty.
- The selected set is owned inside the section by a private hook (`useConversationSelection`), pruned when conversations disappear, cleared when the mode ends.
- In select mode:
  - `ConversationListHeader` swaps its title for a tri-state **Select all** kit `Checkbox` with an "N selected" count, keeps search and filter, hides the host `actions` slot and adds an **Exit selection** `GhostIconButton` (`IconX`);
  - each `ConversationRow` becomes a full-width `role="checkbox"` toggle with the kit `CheckboxBox` in its leading 24px slot; row ⋮ menus, drag-and-drop and navigation are off; pinned-project rows dim and go inert;
  - a new `SelectionActionBar` is pinned to the bottom of the section: kit `Button`s (`Neutral`/`Danger`, `Outlined`, `ElementSize.Standard`), the first two inline at equal width, any further ones in a `Dropdown` behind a "More" button. An action none of the selected rows supports is disabled and explains why in its tooltip.
- New public exports: `ConversationSelectionAction`, `ConversationSelectionActionVariant`. New `*Labels` fields with English defaults and one `itemSelected` color. New public class names `dial-cp-selection-bar` and `dial-cp-row-checkbox`.

**App — `apps/chat` (bulk actions at the edge).**

- `ConversationPanelMenu` gets a **Select** item (`IconListCheck`) first in the header ⋮ menu. It is disabled while the list loads or is empty.
- New hook `apps/chat/src/hooks/conversation-panel/useConversationBulkActions.tsx` owns the select-mode flag and builds the memoized `selectionActions`:
  - **Export** (omitted under `OverlayFeature.HideConversationExport`): applies to every selected row and starts one queue job. The job downloads a single JSON v5 file of the selected conversations without attachments, through a new `exportSelected` on `useConversationExport`.
  - **Delete** (danger): applies to rows whose row menu offers Delete (owned, not read-only). It opens a danger `ConfirmationDialog` stating how many chats will be deleted and how many will be kept. On confirm it calls a new `ConversationsContext.deleteConversations(ids)`, which uses a new `deleteConversations` wrapper in `conversations.api.ts` over the generated `ConversationsApi.deleteConversations`, sending ids in chunks of 100. Success, partial and total failure follow the Delete all pattern. When the open chat is among the deleted ones, the app navigates to `/`.
- `ConversationPanelView` passes `isSelectionMode`, `onSelectionModeChange` and `selectionActions` to `ConversationListSection` and renders the bulk delete dialog through `ConversationPanelOverlays`.
- New i18n keys under `conversationPanel.selection.*` and `conversationExport.successSelected` and `warningConversationsSkipped` (a full failure reuses the existing generic `conversationExport.failedAll`).

**Closest existing patterns followed:**

| Pattern | Followed by |
|---|---|
| Delete-all confirm flow: `apps/chat/src/components/ConversationPanel/ConversationPanelMenu.tsx:142` (`handleConfirm` with `useAsyncConfirmDialog`, partial/total failure) | bulk delete |
| `runExportAll`: `libs/chat-hooks/src/conversation/useConversationExport/useConversationExport.ts:488` | `exportSelected`, which reuses its fetch, envelope and strip steps |
| Host-controlled multi-select with labelled checkboxes: catalog `ListView` (`libs/catalog/src/models/list-props.ts`, spec `catalog-list-selection`) | label and tri-state conventions |
| Header swap state: the search row in `libs/conversation-panel/src/components/ConversationListHeader/ConversationListHeader.tsx:253` | the selection header row |

**Alternatives considered** (details in design D1–D3):

| Option | Verdict |
|---|---|
| A. Conservative: no select mode; add "Delete…" / "Export…" pickers (a popup with a checkbox list) to the header menu | Rejected — a second list UI that duplicates search, filter, grouping and icons. Users already find chats in the panel. |
| B. Fully controlled lib (host owns mode **and** selected ids) | Rejected — every host would re-implement pruning, select-all over the filtered set and count labels. The lib already owns search and filter, which select-all must respect, so it is the only place that knows the filtered set. |
| C. Fully uncontrolled lib (lib renders its own "Select" button, owns mode) | Rejected — the entry belongs in the host's ⋮ menu next to Export all / Delete all, and only the host knows when an async action has finished and the mode should close. |
| **D. Mode controlled by host, selection owned by lib, actions as descriptors** | **Picked** — one prop decides which actions exist, and the host keeps API, dialogs and navigation. The lib keeps the filtered-set logic it already owns. |

## Non-goals

- `ConversationPanel` (the older standalone lib panel the app no longer renders) does not get select mode; only `ConversationList`, `ConversationListHeader` and `ConversationListSection` do.
- No bulk **export with attachments** (`.dial` ZIP of several chats). The existing export-all spec rules it out too. Possible follow-up.
- No other bulk actions (pin, share, move to project, unshare). The descriptor API makes them a host-only follow-up.
- No Shift+click range selection and no keyboard shortcut to enter the mode. Row-menu Select and long-press entry are added by `conversation-select-mode-entry-points`.
- No selection of pinned **projects** or of chats nested under a pinned project.
- No backend change: `POST /api/v1/conversations/deletions` and the export endpoints are used as they are.

## Capabilities

### New Capabilities

- `conversation-list-selection-mode`: select mode of `libs/conversation-panel`. Covers the controlled mode props, the `selectionActions` descriptor contract, lib-owned selection state and select-all, the header, row and action-bar UI built from kit components, keyboard and focus behaviour, a11y, RTL, labels, colors and public class names.
- `conversation-bulk-actions`: the `apps/chat` side. Covers the Select menu entry, `useConversationBulkActions`, bulk delete (dialog, `ConversationsContext.deleteConversations`, server-api wrapper, chunking, outcomes, navigation), bulk export wiring and i18n.

### Modified Capabilities

- `conversation-panel-header-menu`: the header overflow menu gains a **Select** item before Export all, in both the panel and the sidebar block header.
- `conversation-export`: adds "Export selected conversations" (`exportSelected`, `ConversationTransferSubjectKind.Selected`, `ExportFileNameKind.SelectedConversations`, file name `<date>_ai_dial_chat_selected_conversations.json`, toasts).
- `bulk-conversation-deletion-api`: the frontend now wraps `deleteConversations` in `apps/chat/src/server-api/conversations.api.ts`. The "no frontend wrapper" statements are replaced.
- `conversation-panel-view-decomposition`: the module table gains `useConversationBulkActions`.
- `conversation-history-panel`: three requirements gain a select-mode exception. The `ConversationListHeader` header row swaps its title and `actions` for the selection controls. `Indicator` rows show a checkbox instead of the dot. `ConversationListSection` hides `headerActions` and forces the list expanded in select mode.
- `conversation-transfer-progress`: the phase-weights table gains the Export selected row.
- `conversation-panel-icon-loading-state`: a select-mode row shows its checkbox where the avatar or icon skeleton would be.
- `conversation-draft-persistence`: `deleteConversations` is a draft eviction point, keeping the drafts of the conversations that failed.

## Impact

- **Shared libs (scope flag):**
  - `libs/conversation-panel`: new props, exports, labels, a color and classes. Additive and optional, so not breaking.
  - `libs/chat-hooks`: `useConversationExport` gains `exportSelected`.
  - `libs/chat-shared`: `ConversationTransferSubjectKind` gains `Selected`.
  - No global provider changes. `ConversationsContext` gains one method.
- **Library isolation:** `libs/conversation-panel` learns nothing about APIs, export, routing or i18n. It receives `selectionActions` (labels already translated, icons as nodes, behaviour as callbacks) and reports the mode through `onSelectionModeChange`. All endpoint, dialog, notification and navigation knowledge stays in `useConversationBulkActions`, `ConversationsContext` and `apps/chat/src/server-api/conversations.api.ts`. `libs/chat-hooks` keeps taking the injected `conversationsApi`, as its exception allows.
- **i18n:** new user-visible strings. Lib side: `*Labels` with English defaults. App side: keys in `apps/chat/src/constants/i18n-keys/conversation-panel.ts` and the export key enum, with English text in `apps/chat/src/i18n/locales/en.json`.
- **Loading surfaces:** select mode adds **no new server-loaded surface**. Rows still come from `ConversationsContext`, and the list keeps its existing skeleton (`conversation-history-panel`, "Panel shows a skeleton loader…"). While `isLoading`, the Select menu item, the Select all checkbox and every action button are disabled. The bulk delete dialog shows the kit's confirm loading state (`ConfirmationDialog` `isLoading` + `loadingStatusLabel`), as Delete all does.
- **Feature gating:** no new `ENABLED_FEATURES` key. Select mode is available wherever the conversations section is (`OverlayFeature.ConversationsSection`). The Export action follows `OverlayFeature.HideConversationExport`.
- **Rollback:** every lib prop is optional and select mode is off unless the host passes actions. Reverting the app commit (menu item + hook) removes the feature with no data migration. The lib additions can stay dormant or be reverted on their own.

## Acceptance criteria

1. From the header ⋮ menu, **Select** enters select mode. Rows show checkboxes, the header shows Select all + "0 selected" + Exit, and an action bar with Export and Delete appears at the bottom.
2. Clicking a row (or Space/Enter on it) toggles its selection and does not navigate. Select all selects every conversation matching the current search and filter, and its state is checked, mixed or unchecked to match.
3. Delete is disabled with a tooltip when no selected row is deletable. With 3 owned and 1 shared row selected, the dialog says 3 will be deleted and 1 kept, and confirming deletes exactly the 3 through `POST /api/v1/conversations/deletions`, chunked at 100.
4. Bulk delete outcomes:
   - full success: a toast, select mode ends, and the app navigates to `/` if the open chat was deleted;
   - partial failure: an error toast, and the failed rows stay selected;
   - total failure: an inline error in the dialog.
5. Export starts one queue job and downloads `<date>_ai_dial_chat_selected_conversations.json` with exactly the selected conversations (attachment references stripped). The Export action is absent under `hide-conversation-export`.
6. Escape or Exit leaves select mode, clears the selection and returns focus to the header title. Entering the mode moves focus to Select all.
7. A host that passes no `selectionActions` sees no change to the lib's DOM or behaviour (existing lib and view specs pass unchanged).
8. Under `dir="rtl"`, the checkbox, count and Exit button mirror through logical properties. No new icon needs mirroring.
9. All new lib strings come from `*Labels` with English defaults, and all app strings from `t()` with enum keys. `npm run validate:docs` and `npm run validate:specs` pass.
10. No new loading surface. While the list is loading, the selection controls are disabled and the existing list skeleton is unchanged.
