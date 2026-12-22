# Design

## Context

See `proposal.md` for the motivation. This change builds on `openspec/changes/conversation-list-select-mode`, which is open on the same branch and not yet archived.

Facts that shape the approach, from the code as it stands on `feat/selector-chat-mode`:

- Select mode is host-controlled. `ConversationListSection` takes `isSelectionMode` and `onSelectionModeChange`, which today is only ever called with `false`. The selected ids live in the private hook `libs/conversation-panel/src/hooks/useConversationSelection.ts`, which empties them when the mode turns off.
- The header entry is `ConversationPanelMenu` with `onSelect={enterSelectionMode}` (`apps/chat/src/components/ConversationPanel/ConversationPanelView.tsx`). `enterSelectionMode` is `useCallback(() => setIsSelectionMode(true), [])` in `useConversationBulkActions`.
- Row menus come from one host callback, `getActions`, built in `apps/chat/src/hooks/conversation-panel/useConversationRowActions.tsx`. It returns one list for owned rows and an earlier, shorter one for read-only rows.
- Outside select mode `ConversationRow` renders an `li` holding a `RowLink` (a kit `Button` with `href`) and the actions menu. The `li` is `draggable` when the row belongs to a group, and the lib's `isModifiedClick` leaves Ctrl, Cmd, Shift and middle clicks to the browser.
- On entering select mode, focus moves to Select all one animation frame later and a live region announces the count (spec `conversation-list-selection-mode`, "keyboard operable, announced and focus-managed").

## Goals / Non-Goals

**Goals:**

- Two extra entry points that both end in the same host state, so there is one way to pre-pick a row.
- The lib stays host-agnostic: it receives ids and reports a gesture, nothing more.
- A long-press that cannot navigate, cannot open a menu by accident and cannot fight scrolling or drag-and-drop.

**Non-Goals:** see the proposal. Additionally, no new visual state for a row being pressed (no ripple or progress ring); the layout change into select mode is the feedback.

## Decisions

### D1: One channel for the pre-picked ids — `initialSelectedIds`

Both entries set host state `{ isSelectionMode, initialSelectedIds }`; the section applies the ids once when the mode turns on.

- Row menu: the host calls `enterSelectionMode(id)` directly.
- Long-press: the lib reports `onSelectionModeChange(true, [id])`, and `handleSelectionModeChange` stores the ids.
- The header menu calls `enterSelectionMode()` with no id.

Rejected: the section pre-picks the pressed row itself (D in the proposal). The row menu is built by the host, so it would still need the prop; two mechanisms for one outcome.

Rejected: a controlled `selectedIds` prop. The lib owns pruning and Select all over the filtered set (parent design D1), and handing the set back to the host re-opens that.

### D2: Seeding happens before paint

`useConversationSelection` receives `initialSelectedIds` and `isLoading`. When `isActive` goes `false → true` it sets the selection from the ids in a `useLayoutEffect`, reading the prop through a ref so later changes are ignored. A plain `useEffect` would paint the row unchecked for one frame. The `isActive` reset to empty on `true → false` stays, so the ids never leak into a second entry.

Ids that are not in `conversations` are dropped by the existing prune effect, which already skips pruning while `isLoading` is `true`. A row picked from its menu is by definition in the list, so this only guards stale ids.

### D3: The `enterSelectionMode(id?)` click-handler trap

`ConversationPanelMenu` passes `onSelect` to a menu item's `onClick`, which the kit calls with a click event. A parameter typed `id?: string` would silently receive an event object at runtime. Two defences, both cheap: the header call site becomes `onSelect={() => enterSelectionMode()}`, and `enterSelectionMode` keeps the id only when `typeof id === 'string'`. Both are specified and tested.

### D4: Row-menu item placement and eligibility

- Placed immediately above Delete in both lists in `getActions`, because the reviewer wants it "where users already look for Delete". It carries the same icon as the header item (`IconListCheck`), so the two read as one feature.
- Offered only for ids present in `displayedConversations`, the list passed to the section. Nested chats under a pinned project are inert in select mode and not selectable (parent design), so picking one would enter the mode with nothing checked. `useConversationRowActions` takes a `selectableIds` set (or predicate) and the Select item is omitted for anything else. At apply time confirm whether nested rows receive this same `getActions`; the rule holds either way.
- Disabled while `isLoading` (the `ConversationsContext` flag), like the header item.
- `useConversationBulkActions` must now be called before `useConversationRowActions` in `ConversationPanelView`, because the latter takes `enterSelectionMode`. The bulk hook does not depend on the row hook, so no cycle. `getActions` gains `enterSelectionMode`, `isLoading` and the selectable set as dependencies; an open menu refreshes on a new `getActions`, which is existing behaviour.

### D5: Long-press implementation in the lib

A private hook `libs/conversation-panel/src/hooks/useLongPress.ts` returns pointer handlers for the row's `li`; `ConversationRow` calls it before its select-mode early return (hook order) and spreads the handlers on the `li` of both its normal and its select-mode markup. The hook only starts a press when `onLongPress` is set, the row is not nested and the mode is off, but the click and context-menu guard must also live on the select-mode `li`: the touch that started the mode ends on that row, now a checkbox, and its click would otherwise toggle the row just picked.

- **Input:** `pointerType === 'touch'` only. Mouse and pen are excluded: a held mouse button on a link starts a native drag, and the desktop has the menu.
- **Delay and tolerance:** 500 ms (`LONG_PRESS_DELAY_MS`) and 10 px (`LONG_PRESS_MOVE_TOLERANCE_PX`), module constants. 500 ms is the platform's own long-press length, so users feel no difference from native apps.
- **Cancel:** `pointerup`, `pointercancel` (the browser sends it when a touch becomes a scroll), `pointermove` beyond the tolerance, `pointerleave`, `dragstart`, and unmount (timer cleared in cleanup).
- **No click after the hold:** when the timer fires, a ref marks the touch as consumed. An `onClickCapture` on the `li` swallows exactly the next click (`preventDefault`, `stopPropagation`) and clears the mark; the mark also clears on the next `pointerdown`. An `onContextMenu` handler calls `preventDefault` while the mark is set, which stops Android's context menu. A stylesheet rule scoped to coarse pointers (`@media (pointer: coarse)`) sets `-webkit-touch-callout: none` on the row, which stops iOS's link preview. Desktop right-click and text selection are untouched.
- **Timer target:** `ConversationRow` calls `onLongPress(item.id)`. Whether that does anything is decided one level up (D6), so the row has no knowledge of loading or actions.
- **No platform bridge:** no `navigator.vibrate`. The lib's isolation rule keeps platform APIs out; the change of layout and the live-region announcement are the feedback.

Rejected: a `click`-time check of `event.detail`. It cannot tell a long touch from a slow tap.

Rejected: `contextmenu` as the trigger. It fires on Android only after a delay the browser owns, is absent on iOS, and also fires for a right mouse button.

### D6: Where the gesture is enabled

`ConversationListSection` computes `canEnterSelectionMode = !isSelectionActive && !isLoading && selectionActions.length > 0` and, when true, hands `onRowLongPress = (id) => onSelectionModeChange?.(true, [id])` down through `ConversationList` and `RowRenderer` to `ConversationRow.onLongPress`. When false the prop is `undefined` and the row recognises nothing; the DOM is what it is today. The callback is memoized on `onSelectionModeChange`, since the list and rows are memoized. Project rows, See all rows and nested rows never receive it.

### D7: Amending the parent change's deltas

Three sentences in the parent's delta specs state the old behaviour and are edited in place when this change is applied, because the parent is unarchived and on the same branch; their ADDED blocks cannot be MODIFIED from here:

| Parent delta | Sentence | New text |
|---|---|---|
| `conversation-list-selection-mode` | `onSelectionModeChange?: (isSelectionMode: boolean) => void` — "called with `false` when the user leaves…" | the widened signature; also called with `true` and ids on long-press |
| `conversation-list-selection-mode` | The hook "start[s] empty each time select mode turns on" | starts with `initialSelectedIds` (empty when absent) |
| `conversation-bulk-actions` | `enterSelectionMode` / `handleSelectionModeChange` in the hook's responsibilities | `enterSelectionMode(id?)`; `handleSelectionModeChange(isOn, ids?)`; returns `initialSelectedIds` |

Also, the parent's proposal and design list "no long-press" as a non-goal; both lines are reworded to point here. If the parent is archived before this change is applied, these edits become MODIFIED blocks (copy the whole requirement from `openspec/specs/`).

### D8: Accessibility

- The row-menu item and the header item are the single-pointer, keyboard-reachable path; the long-press is a shortcut (WCAG 2.5.1). No functionality exists only behind the hold.
- Pointer cancellation (2.5.2): nothing happens on `pointerdown`; the mode changes only after the hold completes, and moving off or lifting early cancels it.
- Focus and announcement follow the existing entry rule (focus to Select all one frame later, count announced). No new live region.
- RTL: no new directional UI. The icon is symmetric.

## Risks / Trade-offs

- [Touch drag-and-drop collides with the hold] Grouped rows are `draggable`, and Chrome Android and iOS Safari start a drag from a long touch on a draggable element → the 500 ms timer is cancelled by `dragstart`, and a fired timer switches the row to its non-draggable select-mode markup, which cancels a pending drag. Whichever starts first wins. jsdom cannot model the browsers' own drag start, so the unit tests cover only the `dragstart` cancel; a check on a real Android and iOS device belongs to the PR's review checklist.
- [iOS callout and Android context menu appear over the hold] → handled by `-webkit-touch-callout` and the guarded `contextmenu` handler in D5. Same device check.
- [A user does not know the long-press exists] → by design a shortcut; the row menu and header menu stay as the discoverable paths.
- [Hook order in `ConversationPanelView` changes] → the bulk hook has no input from the row hook; covered by the existing `ConversationPanelView` specs.
- [Parent deltas edited in place] → listed in D7 and done in the first task group, validated with `openspec validate` for both changes.

## Migration Plan

Additive. No data, endpoint or flag. Roll back by reverting the commit: the header entry and everything else in the parent change keep working. If the parent change is archived first, convert D7's edits to MODIFIED blocks before applying.

## Open Questions

- Should Shift+click select a range once select mode is on? The reviewer mentions it as possible; left to a follow-up because it touches row focus handling, not entry.
