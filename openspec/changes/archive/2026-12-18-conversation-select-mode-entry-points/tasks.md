# Tasks

**Slicing strategy: contract-first, then vertical.**

1. Amend the parent deltas and fix the lib contract (`initialSelectedIds`, widened callback, seeding).
2. Row-menu entry end to end (app hooks, menu item, view wiring): the smallest path through the stack.
3. Long-press in the lib, then its wiring from the section down to the row.

Slice 2 depends only on slice 1. Slice 3 depends on slice 1's callback signature and can run in parallel with slice 2.

**Architecture guard for every `libs/conversation-panel` task.** The lib gains no import of `@epam/ai-dial-chat-api-client`, `apps/*`, server-api, app contexts, routing, i18n, env, feature flags, analytics or storage, no `/api` string and no platform bridge (no `navigator.vibrate`). Ids and one callback cross the boundary.

**Conventions for every TypeScript task:** extensionless relative imports; string enums, not literal unions; `/* */` for multi-line comments; boolean names start with `is`/`has`/`can`/`should`; every exported symbol has JSDoc, and a default is stated verbatim in the prop's doc.

## 1. Contract: pre-picked ids

- [x] 1.1 Amend the parent change's delta specs as listed in design D7 (`openspec/changes/conversation-list-select-mode/specs/conversation-list-selection-mode/spec.md`, `.../conversation-bulk-actions/spec.md`) and reword the "no long-press" lines in that change's `proposal.md` and `design.md` to point to `conversation-select-mode-entry-points`.
  - Verification: `openspec validate conversation-list-select-mode` and `openspec validate conversation-select-mode-entry-points` both pass; `npm run validate:specs` reports no new error.
- [x] 1.2 In `libs/conversation-panel/src/models/conversation-list-section.ts` add `initialSelectedIds?: string[]` (JSDoc: applied once per activation, later changes ignored) and widen `onSelectionModeChange` to `(isSelectionMode: boolean, initialSelectedIds?: string[]) => void`. Update the JSDoc of both.
  - Verification: `npx tsc --noEmit -p libs/conversation-panel/tsconfig.lib.json` shows no new error.
- [x] 1.3 In `libs/conversation-panel/src/hooks/useConversationSelection.ts` add the `initialSelectedIds` parameter and seed the selection in a `useLayoutEffect` when `isActive` turns on, reading the ids through a ref. Pass it from `ConversationListSection.tsx`.
  - Verification: `npm run test:file -- libs/conversation-panel/src/hooks/tests/useConversationSelection.spec.ts`, extended with: seeds on activation; ignores a later prop change; empty on re-entry without ids; drops an id not in `conversations`; seeded set is visible on the first render after activation (no unchecked frame).
- [x] 1.4 Section-level test: with `isSelectionMode` turned on and `initialSelectedIds={['b']}` the row of B is a checked checkbox and the header reads the one-selected count; Exit then re-enter without ids shows nothing checked.
  - Verification: `npm run test:file -- libs/conversation-panel/src/components/ConversationListSection/tests/ConversationListSection.selection.spec.tsx`
- [x] 1.5 Document `initialSelectedIds` and the widened callback in the "Select mode" section of `libs/conversation-panel/README.md`.
  - Verification: `npm run validate:docs` passes.

## 2. Row-menu Select (app)

- [x] 2.1 In `apps/chat/src/hooks/conversation-panel/useConversationBulkActions.tsx` change `enterSelectionMode` to `(id?: string)`, keeping the id only when it is a string; add `initialSelectedIds` state, return it, make `handleSelectionModeChange(isOn, ids?)` store ids and clear them on `false`.
  - Verification: `npm run test:file -- apps/chat/src/hooks/conversation-panel/tests/useConversationBulkActions.spec.tsx`, extended with the four scenarios of "passes the pre-picked ids" (row menu entry, click-event argument, leaving clears, long-press entry).
- [x] 2.2 In `apps/chat/src/hooks/conversation-panel/useConversationRowActions.tsx` add the `select` item (`ButtonsI18nKeys.Select`, `IconListCheck` with `DIAL_KIT_ICON_STROKE`) immediately above Delete in the owned list and in the read-only list. New params: `enterSelectionMode`, `isLoading`, and the set of selectable ids. Omit the item for an id outside that set; set `disabled` while loading. Add the new inputs to the `useCallback` dependencies.
  - Verification: `npm run test:file -- apps/chat/src/components/ConversationPanel/tests/ConversationPanelView.selection.spec.tsx` (the row-menu cases; the stubbed section exposes `getActions`): Select is present on an owned and on a read-only row, calls the entry with that row's id, is disabled while loading, and is absent for an id outside the list.
- [x] 2.3 In `apps/chat/src/components/ConversationPanel/ConversationPanelView.tsx` call `useConversationBulkActions` before `useConversationRowActions`, pass the new inputs (selectable ids from `displayedConversations`, `enterSelectionMode`, `isLoading`), change the header call to `onSelect={() => enterSelectionMode()}` and pass `initialSelectedIds` to `ConversationListSection`. Confirm which `getActions` nested pinned-project rows receive and keep Select off them.
  - Verification: `npm run test:file -- apps/chat/src/components/ConversationPanel/tests/ConversationPanelView.selection.spec.tsx`, extended: choosing Select in a row menu leaves the section with `isSelectionMode` true and `initialSelectedIds` of that panel id; the header entry passes none.
- [x] 2.4 Slice check: `npm run verify:changed`. In this workspace `@epam/ai-dial-sidebar:typecheck` fails on a kit prop mismatch (`keepMounted`, `isResizeLocked`) in code this change does not touch, and `chat-hooks` `deployment-endpoint-url.spec.ts` (shell spawn) fails on Windows; neither is affected by this change. The slice was checked instead with `eslint` on the changed files, `tsc --build` of `apps/chat` (no error in touched files) and `npm run test:file` on every spec above.

## 3. Long-press (lib)

- [x] 3.1 Add `libs/conversation-panel/src/hooks/useLongPress.ts` (design D5): touch-only pointer handlers, 500 ms and 10 px constants, cancel on up, cancel, move, leave and `dragstart`, timer cleanup on unmount, a one-shot click and contextmenu suppression after a fired press.
  - Verification: `npm run test:file -- libs/conversation-panel/src/hooks/tests/useLongPress.spec.tsx` with fake timers: fires at 500 ms; not before; not after an early `pointerup`; not after a move over 10 px; not after `pointercancel` or `dragstart`; ignores mouse and pen; suppresses exactly one click after firing; the next tap is normal; cleared on unmount.
- [x] 3.2 In `libs/conversation-panel/src/components/ConversationRow/ConversationRow.tsx` add `onLongPress?: (id: string) => void`, call the hook before the select-mode early return, spread its handlers on the outside-select-mode `li` only when `onLongPress` is set and `nesting` is not. Add the coarse-pointer `-webkit-touch-callout: none` rule to `ConversationPanel.module.scss` with logical-property-only styles.
  - Verification: `npm run test:file -- libs/conversation-panel/src/components/ConversationRow/tests/ConversationRow.longpress.spec.tsx` (new): a held touch calls `onLongPress` with the id and the row link does not activate on release; a tap still activates it; nothing recognised without `onLongPress`, on a nested row or in select mode; the click that ends the held touch does not toggle the row once it has become a checkbox.
- [x] 3.3 Thread `onRowLongPress` through `ConversationList` and `RowRenderer` (`libs/conversation-panel/src/models/conversation-list.ts`, `virtual-row.ts`) to `ConversationRow`, memoized; compute it in `ConversationListSection.tsx` per design D6.
  - Verification: `npm run test:file -- libs/conversation-panel/src/components/ConversationListSection/tests/ConversationListSection.selection.spec.tsx`, extended: a held row calls `onSelectionModeChange(true, [id])` once; nothing happens with empty `selectionActions` (while `isLoading` the list shows no rows to hold, and in select mode rows are checkboxes, so those two cases are covered by the row spec and the code path in design D6); Ctrl, Cmd and Shift clicks do not call it; Exit and Escape still call it with `false` and no second argument.
- [x] 3.4 Cover the host side of the long-press in the app test: when the section reports `onSelectionModeChange(true, [id])`, `ConversationPanelView` turns the mode on and passes that id back as `initialSelectedIds`. (The gesture itself is proven in the lib specs; the app spec stubs the section, which jsdom cannot virtualize.)
  - Verification: `npm run test:file -- apps/chat/src/components/ConversationPanel/tests/ConversationPanelView.selection.spec.tsx`
- [x] 3.5 Document the long-press, its conditions and its non-use of modified clicks in `libs/conversation-panel/README.md`, and add the `onRowLongPress`/`onLongPress` rows to the props tables.
  - Verification: `npm run validate:docs` passes.

## 4. Accessibility, RTL and closing checks

- [x] 4.1 Accessibility checks in the specs above: the live region reads the one-selected count after either entry, focus lands on Select all, and the row-menu item has the accessible name "Select".
  - Verification: assertions by role and name in the `ConversationListSection.selection.spec.tsx` and `ConversationPanelView.selection.spec.tsx` cases; `npm run test:file` on both passes.
- [x] 4.2 RTL: confirm the added SCSS rule uses no physical properties and the row item adds no directional icon.
  - Verification: `npm exec nx lint @epam/ai-dial-conversation-panel` passes with no `physical-direction` finding.
- [x] 4.3 Close the change: `npm run verify:full`; run `/code-review-and-quality` on the diff.
  - Verification: `verify:full` exits 0.

## Workflow follow-up

- Archive this change after `conversation-list-select-mode`; if that one is already archived, convert design D7's edits to MODIFIED blocks first.
- Check the long-press on a real Android and a real iOS device before merge (drag-and-drop and callout behaviour, see design Risks).
