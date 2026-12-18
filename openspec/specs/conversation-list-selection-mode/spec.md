# conversation-list-selection-mode Specification

## Purpose

TBD - created by archiving change conversation-list-select-mode. Update Purpose after archive.

## Requirements

### Requirement: `ConversationListSection` exposes a host-controlled select mode with actions as a prop

`ConversationListSectionProps` (`libs/conversation-panel/src/models/conversation-list-section.ts`) SHALL add:

- `isSelectionMode?: boolean` — whether select mode is on. Defaults to `false`.
- `onSelectionModeChange?: (isSelectionMode: boolean, initialSelectedIds?: string[]) => void` — called with `false` when the user leaves the mode from inside the section (Exit button, Escape), and with `true` and the pressed row's id on a long-press (change `conversation-select-mode-entry-points`). The host owns the flag and decides whether to apply it.
- `selectionActions?: ConversationSelectionAction[]` — the bulk actions offered in select mode, in display order.

Select mode SHALL be active only when `isSelectionMode` is `true` **and** `selectionActions` holds at least one action. Otherwise the section SHALL render exactly as it does without these props: same DOM, no selection controls, no action bar.

The enum SHALL live in `libs/conversation-panel/src/types/conversation-selection-action-variant.ts` and the interface in `libs/conversation-panel/src/models/conversation-selection.ts` (enums go in `types/`), and `libs/conversation-panel/src/index.ts` SHALL export both:

```ts
/** Visual weight of a select-mode action. */
export enum ConversationSelectionActionVariant {
  Default = 'default',
  Danger = 'danger',
}

/** One bulk action offered while the list is in select mode. */
export interface ConversationSelectionAction {
  /** Stable key; also the React key of the rendered control. */
  key: string;
  /** Visible, already-translated label; it is the control's accessible name. */
  label: string;
  /** Decorative icon shown before the label (rendered `aria-hidden`). */
  icon?: ReactNode;
  /** Defaults to `ConversationSelectionActionVariant.Default`. */
  variant?: ConversationSelectionActionVariant;
  /** Whether the action can act on one selected row. Defaults to every row. */
  isApplicable?: (item: ConversationItem) => boolean;
  /**
   * Runs the action. `applicableItems` are the selected rows `isApplicable`
   * accepts, in list order; `selectedItems` is the whole selection, so the host
   * can say how many rows the action will skip.
   */
  onAction: (
    applicableItems: ConversationItem[],
    selectedItems: ConversationItem[],
  ) => void;
}
```

The lib SHALL NOT interpret `key`, and SHALL NOT know what any action does. Delete, export and every other action are host behaviour passed in through `onAction`.

#### Scenario: Actions drive what the bar shows

- **GIVEN** `isSelectionMode` is `true` and `selectionActions` is `[export, delete]`
- **WHEN** the section renders
- **THEN** the action bar shows two buttons labelled with `export.label` and `delete.label`, in that order

#### Scenario: Changing the prop changes the actions

- **GIVEN** select mode is on with `[export, delete]`
- **WHEN** the host re-renders with `[delete]`
- **THEN** only the delete button is shown, and the current selection is kept

#### Scenario: No actions means no select mode

- **WHEN** `isSelectionMode` is `true` and `selectionActions` is absent or `[]`
- **THEN** no checkbox, no count and no action bar render, and rows navigate on click as usual

### Requirement: The section owns the selected set

The selected ids SHALL be held by a private hook `libs/conversation-panel/src/hooks/useConversationSelection.ts` used by `ConversationListSection`. The hook is not exported from the package. It SHALL:

- start with the ids of `initialSelectedIds` (empty when absent) each time select mode turns on, and clear when it turns off;
- toggle one id, select a given list of ids, and clear;
- drop every selected id that is no longer in `conversations`, on each `conversations` change while `isLoading` is not `true`, so a deleted or vanished chat is never passed to an action. While `isLoading` is `true` the list may be empty or partial, so nothing is dropped and the picks of rows that return are shown again;
- keep a selected id that is hidden by the current search or filter. A changed filter does not lose the user's picks, and the count always shows the whole selection.

"Selected rows" passed to `onAction` SHALL be the `ConversationItem`s of `conversations` whose id is selected, in `conversations` order. `applicableItems` SHALL be those for which `isApplicable` returns `true` (all of them when `isApplicable` is absent).

The hook's returned callbacks SHALL be `useCallback`-stable, and the selected set SHALL be passed to the list as a `ReadonlySet<string>` that keeps its identity until the selection changes, so the memoized `ConversationList` and `ConversationRow` do not re-render on unrelated section renders.

#### Scenario: A deleted chat leaves the selection

- **GIVEN** `a`, `b` and `c` are selected
- **WHEN** the host re-renders without `b` in `conversations`
- **THEN** the count reads 2 and the next `onAction` receives `a` and `c` only

#### Scenario: Selection survives a search

- **GIVEN** `a` is selected and the user types a query that hides `a`
- **WHEN** the user selects `d`, which matches the query
- **THEN** the count reads 2, and `onAction` receives `a` and `d`

#### Scenario: Leaving the mode clears the selection

- **GIVEN** two rows are selected
- **WHEN** `isSelectionMode` becomes `false` and later `true` again
- **THEN** the count reads 0

### Requirement: The header shows Select all, the count and Exit in select mode

In select mode `ConversationListHeader` SHALL replace its title button with:

1. A kit 2.0 `Checkbox` (`@epam/ai-dial-ui-kit`) with no visible label, named by `labels.selectAllLabel` (`aria-label`, English default `'Select all'`). Its state SHALL be:
   - `isSelected` when every conversation matching the current search, filter and `hiddenSources` is selected, and at least one matches;
   - `isIndeterminate` (`aria-checked="mixed"`) when some but not all of them are;
   - unchecked when none is.

   Activating it while unchecked or mixed SHALL add every matching conversation to the selection. Activating it while checked SHALL remove those conversations and keep any selected ids the filter hides. "Matching" SHALL be the rows the list itself shows under the current search, filters and `hiddenSources`, including an open chat the list keeps visible through `preserveActiveSearchResult`, and ignores collapsed groups and `groupLimits`. The list reports that set through `ConversationList`'s `onMatchingConversationIdsChange`, so the section keeps no second copy of the filter. The checkbox SHALL be `disabled` while `isLoading` or while no conversation matches.
2. Visible count text `labels.selectedCountLabel(count)` (English default `` (count) => `${count} selected` ``) in the header title typography (`styles.typography.titleClassName`, default `'dial-tiny-lead-semi-text'`), placed right after the checkbox.
3. At the trailing end: the existing search toggle and filter trigger, unchanged, followed by an Exit selection `GhostIconButton` (`ElementSize.Small`, same 24px box as the other header icons) with `IconX` (`stroke={DIAL_KIT_ICON_STROKE}`, `aria-hidden`), named by `labels.exitSelectionLabel` (default `'Cancel selection'`). Activating it calls `onSelectionModeChange(false)`.

The host `actions` slot SHALL NOT render in select mode, because Export all and Delete all next to a bulk selection would be ambiguous. The collapse chevron SHALL NOT render either: the list is forced expanded in select mode, and the section restores the user's previous expanded state when the mode ends. Opening search in select mode swaps the row for the search field, as it does outside the mode, but keeps the Select all checkbox in front of the field: a query narrows what Select all covers, so it has to stay reachable. The count and the Exit button are not shown while the search is open, and Escape closes the search before it leaves the mode. Closing the search brings back the selection header, not the title.

New `ConversationListHeaderProps` fields carry this: `isSelectionMode?`, `selectionState?: { selectedCount: number; isAllSelected: boolean; isPartiallySelected: boolean; isDisabled: boolean }`, `onToggleSelectAll?: () => void`, `onExitSelection?: () => void`.

#### Scenario: Tri-state follows the filtered set

- **GIVEN** the Shared filter shows `s1` and `s2`, and only `s1` is selected
- **THEN** the Select all checkbox has `aria-checked="mixed"`
- **WHEN** it is activated
- **THEN** `s1` and `s2` are selected and the checkbox is checked

#### Scenario: Deselect all keeps hidden picks

- **GIVEN** `m1` (My chats) and `s1`, `s2` (Shared) are selected, and the Shared filter is active
- **WHEN** the checked Select all checkbox is activated
- **THEN** `s1` and `s2` are deselected, and `m1` stays selected (count reads 1)

#### Scenario: Host actions are hidden

- **WHEN** select mode is on
- **THEN** the element passed as `headerActions` is not in the DOM, and the Exit selection button is

#### Scenario: Select all stays reachable while searching

- **GIVEN** select mode is on and the search field is open
- **THEN** the Select all checkbox is still shown in front of the field, and activating it selects the rows the query matches

#### Scenario: Escape from a menu does not leave the mode

- **GIVEN** select mode is on and the filter menu is open
- **WHEN** the user presses Escape
- **THEN** the menu closes and `onSelectionModeChange` is not called

### Requirement: Rows become checkbox toggles in select mode

In select mode every conversation row of the main list (`VirtualRowKind.Item`) SHALL render as a full-width `<button type="button" role="checkbox" aria-checked={isSelected}>` instead of `RowLink`. The row keeps:

- its height and inline padding;
- the title with search `Highlight`, the draft label, and the visually hidden unread label;
- `aria-current="page"` on the open chat, moved to the `li`.

The gap between the leading slot and the title SHALL be 8px (`gap-2`) for both row variants.

The leading 24px slot SHALL render the kit `CheckboxBox` without `htmlFor` (decorative, hidden from assistive tech) with `isSelected`, replacing the unread/read indicator dot. The unread state stays announced through its visually hidden label and the semibold title. Activating the row (click, Space, Enter) SHALL toggle the row's id. It SHALL NOT call `onSelectConversation`, and middle-click SHALL NOT open a tab.

In select mode a row SHALL NOT:

- render its ⋮ trigger (`RowActionsMenu`);
- be draggable;
- accept drops.

A selected row SHALL take the selected background, `var(--cp-item-selected, var(--bg-control-accent-alpha-active, <fallback>))`, set from the new `ConversationListColors.itemSelected`. The open chat's active background SHALL NOT apply in select mode, so selected and open are never confused.

Pinned **project** rows, their See all rows and their nested chats SHALL stay in place, `inert` and at reduced opacity (`opacity-50`). They are not selectable, focusable or clickable in select mode. Group headers and the Show more / Show less footers keep working.

The row's public class `dial-cp-row-checkbox` SHALL sit on the checkbox button.

#### Scenario: Clicking a row selects instead of navigating

- **GIVEN** select mode is on
- **WHEN** the user clicks the row "Trip plan"
- **THEN** its `aria-checked` becomes `true`, the count increments, and `onSelectConversation` is not called

#### Scenario: Keyboard toggling

- **GIVEN** focus is on an unselected row in select mode
- **WHEN** the user presses Space
- **THEN** the row becomes selected

#### Scenario: No row menu or drag in select mode

- **WHEN** select mode is on
- **THEN** no "More actions" trigger is rendered in any row and no row has `draggable`

#### Scenario: Project rows are inert

- **WHEN** select mode is on and a pinned project is expanded
- **THEN** the project row and its nested chats are `inert` and cannot be focused with Tab

### Requirement: An action bar at the bottom of the section runs the actions

In select mode `ConversationListSection` SHALL render a new private component `libs/conversation-panel/src/components/SelectionActionBar/SelectionActionBar.tsx` below the list, outside the scroll area, so it stays visible. The bar SHALL be:

- a `role="group"` named by `labels.selectionActionsLabel` (default `'Selection actions'`);
- separated from the list by a top border (`--cp-selection-bar-border`, default `--stroke-tertiary`), with `px-3 py-3` padding and a `gap-2` row;
- marked with the public class `dial-cp-selection-bar`.

Each action SHALL render as a kit 2.0 `Button`:

- `ButtonAppearance.Outlined` with `ElementSize.Standard`, which keeps a 44×44 px pointer target for WCAG 2.5.5 AAA;
- `variant` set to `ButtonVariant.Neutral` for `Default` and `ButtonVariant.Danger` for `Danger`;
- `label` from `action.label`, which is also its accessible name, so the lib declares no aria field for it;
- `iconBefore` from `action.icon`.

Layout: with one or two actions, every action renders inline at equal width (`flex-1`). With three or more, the first action renders inline. The rest go into a kit `Dropdown` (`placement="top-end"`) opened from a Neutral Outlined icon-only `Button` with `IconDots` (`stroke={DIAL_KIT_ICON_STROKE}`, `aria-hidden`), named by `labels.moreSelectionActionsLabel` (default `'More actions'`). Each overflow action becomes a `DropdownItem` with `danger` set for the `Danger` variant.

An action SHALL be disabled when its `applicableItems` is empty, which covers the empty selection, and whenever `isLoading` is `true`. A disabled inline action SHALL pass `tooltipProps` with `labels.selectionActionUnavailableLabel` (default `'Not available for the selected chats'`) when the selection is non-empty, so the kit renders it `aria-disabled` and keeps it focusable. With an empty selection it is plainly disabled with no tooltip. Activating an enabled action SHALL call `onAction(applicableItems, selectedItems)` once. The lib SHALL NOT clear the selection or leave the mode by itself after an action; the host does that through `isSelectionMode`.

#### Scenario: Partial applicability

- **GIVEN** `delete.isApplicable` accepts only owned chats, and 3 owned chats plus 1 shared chat are selected
- **WHEN** the user activates Delete
- **THEN** `delete.onAction` is called with the 3 owned items as `applicableItems` and all 4 as `selectedItems`

#### Scenario: Nothing applicable

- **GIVEN** only shared chats are selected
- **THEN** Delete is `aria-disabled` and its tooltip reads `labels.selectionActionUnavailableLabel`

#### Scenario: Overflow beyond two actions

- **GIVEN** three actions
- **THEN** the first is an inline button, and the other two are items of a menu opened by the "More actions" button

### Requirement: Select mode is keyboard operable, announced and focus-managed

- When select mode turns on, focus SHALL move to the Select all checkbox one animation frame later, because a kit menu that started the mode returns focus to its trigger as it closes and the mode has just unmounted that trigger. When it turns off, focus SHALL move to the header title button, or to the search toggle when the title is not a button, or to the search field while search is open.
- Pressing Escape while focus is inside the section SHALL call `onSelectionModeChange(false)` and stop the event, so an enclosing drawer does not also close. It SHALL NOT, when the search field is open (Escape closes it first) or the key comes from inside an open menu or from an expanded popup trigger, i.e. an element with `aria-haspopup` and `aria-expanded="true"` (Escape closes that menu first; the kit does not consume the key, and a menu's keys reach the section through the React tree).
- An always-mounted, visually hidden kit `LiveRegion` (polite) in the section SHALL announce `labels.selectedCountLabel(count)` after each selection change while the mode is on, and nothing while it is off. It SHALL be mounted with the section, not with the mode.
- Rows keep their DOM order and Tab order. Every row checkbox, the Select all checkbox, the Exit button and the action buttons show the kit focus ring.
- Every new control meets WCAG 2.1 AAA: names from visible text or labels, state on `aria-checked`, 7:1 text contrast through kit tokens, and the 44 px target on the action bar. The 24 px header icons follow the existing header precedent.

#### Scenario: Escape exits

- **GIVEN** select mode is on and focus is on a row
- **WHEN** the user presses Escape
- **THEN** `onSelectionModeChange` is called with `false`

#### Scenario: Count is announced

- **WHEN** the user selects a second row
- **THEN** the live region text becomes "2 selected"

### Requirement: Select mode supports RTL with logical properties only

All new layout in the header, rows and action bar SHALL use logical utilities (`ps-*`/`pe-*`, `ms-*`/`me-*`, `gap-*`, `text-start`, `inset-e-*`, `border-t`) and no physical left/right classes. The checkbox sits at the inline start and the Exit button at the inline end, and both mirror under `dir="rtl"`. `IconX`, `IconDots`, `IconListCheck` and the checkbox glyphs are symmetric and SHALL NOT be flipped. The lib SHALL NOT read the document language or direction.

#### Scenario: RTL layout

- **GIVEN** `dir="rtl"`
- **WHEN** select mode renders
- **THEN** the Select all checkbox is at the right edge of the header, the Exit button at the left, and the row checkboxes at the right edge of each row

### Requirement: New labels, colors and public class names are documented

`ConversationListSectionLabels` SHALL gain these optional fields, through `ConversationListHeaderLabels` and `ConversationListLabels` as fits each one's consumer. Each has an English default, and the lib performs no translation:

| Field | Default |
|---|---|
| `selectAllLabel` | `'Select all'` |
| `selectedCountLabel` | `` (count) => `${count} selected` `` |
| `exitSelectionLabel` | `'Cancel selection'` |
| `selectionActionsLabel` | `'Selection actions'` |
| `moreSelectionActionsLabel` | `'More actions'` |
| `selectionActionUnavailableLabel` | `'Not available for the selected chats'` |

`ConversationListColors` SHALL gain `itemSelected?: string` (CSS var `--cp-item-selected`). `ConversationListSectionStyles` SHALL gain `selectionBar?: { colors?: { border?: string; background?: string } }` (CSS vars `--cp-selection-bar-border`, `--cp-selection-bar-bg`, default `--stroke-tertiary` and transparent), set with `buildCssVars` and read in the components' `.module.scss`. No color utility SHALL be hard-coded in lib JSX.

`CONVERSATION_PANEL_CLASS` (`libs/conversation-panel/src/constants/public-class-names.ts`) SHALL gain `selectionBar: 'dial-cp-selection-bar'` and `rowCheckbox: 'dial-cp-row-checkbox'`.

`libs/conversation-panel/README.md` SHALL document the new props, the `ConversationSelectionAction` type and enum with a compiling example, the labels and colors with their defaults, and the two classes in its class table. `npm run validate:docs` SHALL pass.

The feature introduces no endpoint, cache, feature flag or telemetry in the lib.

#### Scenario: README example compiles against the API

- **WHEN** the README's select-mode example is read against `src/index.ts`
- **THEN** every name it imports is exported, and it passes the required `onAction` and `label` of each action

### Requirement: Select mode never changes the loading behaviour

Select mode adds no server-loaded surface. While `isLoading` is `true`, the list keeps its existing skeleton and live-region timing (see the `conversation-history-panel` and `loading-skeletons` capabilities); the Select all checkbox and every action SHALL be disabled; and the selection SHALL be kept. Rows that return when loading ends show their selected state again.

#### Scenario: Refresh while selecting

- **GIVEN** two rows are selected
- **WHEN** the host sets `isLoading` to `true` and then back to `false` with the same conversations
- **THEN** the skeleton shows as before, the actions are disabled meanwhile, and both rows are still selected afterwards

#### Scenario: Partial list while loading

- **GIVEN** two rows are selected
- **WHEN** the host sets `isLoading` to `true` and passes an empty or shorter `conversations`, then sets `isLoading` to `false` with the full list again
- **THEN** both rows are selected again; a selected id still missing from `conversations` once `isLoading` is `false` is dropped

### Requirement: Select mode has unit tests

Tests SHALL use role, label and text queries and cover:

- `libs/conversation-panel/src/hooks/tests/useConversationSelection.spec.ts`: toggle, select many, clear on mode off, pruning on `conversations` change, no pruning while `isLoading` (rows dropped and restored keep their picks), keeping hidden picks;
- `libs/conversation-panel/src/components/ConversationListSection/tests/ConversationListSection.selection.spec.tsx`: no-op without actions, tri-state select all over a filter, row toggling without navigation, partial applicability passed to `onAction`, disabled-with-tooltip action, overflow menu with three actions, Escape and Exit calling `onSelectionModeChange(false)`, focus moves, live-region count, hidden `headerActions`, inert project rows, disabled controls while `isLoading`;
- `libs/conversation-panel/src/components/SelectionActionBar/tests/SelectionActionBar.spec.tsx`: variants, layout, disabled states.

#### Scenario: Existing specs are untouched

- **WHEN** the existing `ConversationList`, `ConversationListHeader`, `ConversationListSection` and `ConversationRow` specs run
- **THEN** they pass without edits

### Requirement: The host can start select mode with rows already picked

`ConversationListSectionProps` (`libs/conversation-panel/src/models/conversation-list-section.ts`) SHALL add `initialSelectedIds?: string[]`: the ids picked when select mode turns on. The section SHALL apply it once per activation, before the first select-mode paint, so no row shows unchecked first. A change of the prop while the mode is on SHALL be ignored. Ids missing from `conversations` SHALL be dropped by the usual pruning.

#### Scenario: Mode turns on with a pre-picked row

- **GIVEN** the section lists chats A, B and C
- **WHEN** the host sets `isSelectionMode` to `true` with `initialSelectedIds` of `['B']`
- **THEN** B is checked, A and C are not, and the header reads "1 selected"

#### Scenario: The prop is applied once

- **GIVEN** select mode is on with B picked from `initialSelectedIds`
- **WHEN** the user unchecks B and the host re-renders the section with the same or a different `initialSelectedIds`
- **THEN** B stays unchecked

#### Scenario: Re-entering without ids starts empty

- **GIVEN** the user left select mode after entering it with B picked
- **WHEN** the host turns the mode on again with no `initialSelectedIds`
- **THEN** nothing is checked

#### Scenario: An id the list does not contain

- **WHEN** the mode turns on with `initialSelectedIds` of `['gone']`, an id that is not in `conversations`
- **THEN** nothing is checked and no error is raised

### Requirement: `onSelectionModeChange` can carry the ids to pre-pick

`onSelectionModeChange` SHALL have the signature `(isSelectionMode: boolean, initialSelectedIds?: string[]) => void`. Exit and Escape SHALL keep calling it with `false` and no second argument. A long-press on a row SHALL call it with `true` and an array holding that row's id. The host decides whether to apply the change and passes the ids back as `initialSelectedIds`.

#### Scenario: Exit passes no ids

- **WHEN** the user presses Exit or Escape in select mode
- **THEN** `onSelectionModeChange` is called once with `false` and no second argument

#### Scenario: Long-press passes the row

- **WHEN** a long-press completes on the row of chat B
- **THEN** `onSelectionModeChange` is called once with `true` and `['B']`

### Requirement: A long touch on a row asks to enter select mode

A touch held on a conversation row for 500 ms without moving more than 10 px SHALL, outside select mode, call `onSelectionModeChange(true, [id])`. The gesture SHALL work only while select mode can start: `selectionActions` is non-empty, the section is not loading and the mode is off. Otherwise holding a row SHALL do nothing. Mouse and keyboard input SHALL NOT start it.

#### Scenario: Press and hold

- **GIVEN** select mode is available and a chat row is shown
- **WHEN** a touch pointer stays on the row for 500 ms without moving
- **THEN** select mode is requested with that row's id

#### Scenario: A tap, a scroll or a drag does not start it

- **WHEN** the touch ends before 500 ms, or moves more than 10 px, or the browser cancels the pointer (scroll), or a drag of the row starts
- **THEN** `onSelectionModeChange` is not called

#### Scenario: A mouse press is ignored

- **WHEN** a mouse button is held on the row for longer than 500 ms
- **THEN** `onSelectionModeChange` is not called

#### Scenario: Not available

- **WHEN** `selectionActions` is empty, or `isLoading` is `true`
- **THEN** holding a row does nothing

### Requirement: A completed long-press does not also open the chat

After a long-press has fired, the click or the context menu the browser then produces for the same touch SHALL NOT activate the row link, open the row's action menu or show the browser's own link menu. The suppression SHALL end with that touch: the next tap on a row SHALL work normally. Right-click with a mouse SHALL keep the browser menu.

#### Scenario: Release after a long-press

- **WHEN** the user lifts the finger after a long-press fired
- **THEN** the router does not navigate and the chat is not opened

#### Scenario: The next tap is normal

- **GIVEN** a long-press fired and the user left select mode
- **WHEN** the user taps a chat row
- **THEN** the chat opens

### Requirement: The long-press is not the only way in

The long-press SHALL be a shortcut only. Every action it offers SHALL also be reachable by a single pointer without a hold or path gesture, and by keyboard: the host's row menu item and header menu item. The section SHALL NOT use Ctrl, Cmd or Shift with a click to enter select mode, because outside select mode rows are links and those modifiers open them in a new tab or window.

#### Scenario: Modified click on a row

- **WHEN** the user Ctrl-clicks, Cmd-clicks or Shift-clicks a row outside select mode
- **THEN** the browser's own handling applies and `onSelectionModeChange` is not called

### Requirement: Entering select mode from a row keeps the focus and announcement rules

When select mode is started from a row, the section SHALL follow the existing entry rules: focus moves to the Select all checkbox one animation frame after the mode turns on, and the live region announces the selected count. Starting with one row picked SHALL announce "1 selected" (the `selectedCountLabel` text).

#### Scenario: Announcement on entry

- **WHEN** select mode turns on with one row picked
- **THEN** the always-mounted live region reads the count for one selected chat and focus is on Select all
