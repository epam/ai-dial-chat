# Proposal

## Why

PR #10363 (change `conversation-list-select-mode`) adds select mode for bulk export and delete, but the only way in is **Select** in the panel's header ⋮ menu, next to Export all, Import and Delete all. Users rarely open that menu, and someone who wants to delete a few chats starts from a chat's own ⋮, where there is no Select. The reviewer asked for two more entry points before merge ([comment](https://github.com/epam/ai-dial-chat/pull/10363#issuecomment-7813817455)):

1. **Select** in the row ⋮ menu, which turns the mode on with that row already picked (Gmail, Google Drive).
2. **Long-press** on a row on touch screens, which does the same.

## What Changes

**Library — `libs/conversation-panel`.**

- `ConversationListSectionProps` gains `initialSelectedIds?: string[]`: ids picked when `isSelectionMode` turns on, applied once per activation. Later changes to the prop while the mode is on are ignored.
- `onSelectionModeChange` widens from `(isSelectionMode: boolean) => void` to `(isSelectionMode: boolean, initialSelectedIds?: string[]) => void`. Exit and Escape still call it with `false` and no ids; long-press calls it with `true` and `[id]`.
- `ConversationRow` gains an optional `onLongPress?: (id: string) => void`. Outside select mode, a touch held on the row for the long-press delay calls it, and the click that follows the release is suppressed so the row does not navigate. `ConversationListSection` threads it through `ConversationList` / `RowRenderer`, and only while select mode is available (non-empty `selectionActions`, not loading). Otherwise holding a row does nothing.
- `useConversationSelection` seeds the selection from `initialSelectedIds` when the mode turns on.

**App — `apps/chat`.**

- `useConversationBulkActions.enterSelectionMode(id?)` keeps the flag and a pending `initialSelectedIds`, and passes both to the section. `handleSelectionModeChange(isOn, ids?)` stores the ids from a long-press. Exit clears them.
- `useConversationRowActions.getActions` adds a **Select** item (`ButtonsI18nKeys.Select`, same icon as the header menu) to the menu of every row: owned rows, shared and published read-only rows, and the early return for read-only rows. It calls `enterSelectionMode(item.id)`. It is disabled while the list loads, and absent when the host has no selection actions. The header menu keeps its entry; it must call `enterSelectionMode()` with no argument, because the menu passes the handler to a click.
- No new i18n key: the row item reuses `buttons.select`. The long-press has no visible text.

**Specs.** The two delta specs of `conversation-list-select-mode` (`conversation-list-selection-mode`, `conversation-bulk-actions`) gain requirements for the two entry points. Three sentences of that change's deltas that the new behaviour contradicts are amended in place (see design D6).

## Capabilities

### New Capabilities

None. Both capabilities below do not exist under `openspec/specs/` yet: `conversation-list-select-mode` introduces them and is not archived. This change adds requirements to them under the same paths and must be archived after it.

### Modified Capabilities

- `conversation-list-selection-mode`: `initialSelectedIds`, the widened `onSelectionModeChange`, the long-press gesture in `ConversationRow`, and "starts empty" becoming "starts with `initialSelectedIds`".
- `conversation-bulk-actions`: the row-menu Select item and `enterSelectionMode(id?)` / pending ids in `useConversationBulkActions`.

## Non-goals

- No Ctrl/Cmd/Shift+click on desktop to enter select mode: outside select mode rows are links with `href`, and those modifiers already mean "open in a new tab or window" (`isModifiedClick` in `libs/conversation-panel/src/utils/click.ts`, used by `RowLink`).
- No Shift+click range selection inside select mode. The reviewer called it possible; it is a separate follow-up.
- No long-press on pinned-project rows, "See all" rows or group headers: they are not selectable.
- No change to bulk Export, bulk Delete, the confirmation dialog or the API.

## Alternatives considered

| Option | Verdict |
|---|---|
| A. Keep the header entry only | Rejected by review: poor discoverability. |
| B. Row-menu item only | Not enough on touch, where a long-press is the platform's idiom for "select". |
| C. Row-menu item and long-press, both reporting ids through the existing host-controlled flag | **Picked.** One path (host state → `initialSelectedIds`) serves both entries. |
| D. The section pre-picks the pressed row itself and tells the host only `true` | Rejected: the row menu lives in the host and must pre-pick too, so two mechanisms would exist. |
| E. Reviewer's Ctrl/Cmd/Shift+click | Rejected (non-goal above). |

## Impact

- Code: `ConversationRow`, `ConversationList`, `RowRenderer`, `ConversationListSection`, `useConversationSelection`, `conversation-list-section.ts` model, `useConversationBulkActions`, `useConversationRowActions`, `ConversationPanelView`, `ConversationPanelMenu` (call site only). The lib stays host-agnostic: ids and a callback cross the boundary, nothing else.
- Docs: `libs/conversation-panel/README.md` (new prop, widened callback, long-press), the `conversation-panel` section of `docs/` if it names select mode.
- Public API of the lib: `initialSelectedIds` is additive; the `onSelectionModeChange` second argument is optional, so existing callers still compile. The lib has not shipped with select mode yet, so nothing external depends on the old signature.
- i18n: none. Loading skeleton: none (no server-loaded surface).
- Rollback: additive. Reverting removes the prop, the row item and the gesture; the header entry keeps working.

## Acceptance criteria

- Row ⋮ → Select turns on select mode with that row checked and the count reading "1 selected", for owned and read-only rows alike.
- A 500 ms touch hold on a row does the same without navigating, and a quick tap, a scroll or a drag still behaves as today.
- The header entry still starts with nothing picked.
- Exit then re-enter from the header starts empty, not with the earlier ids.
- Unit tests cover both entry points (see tasks).
