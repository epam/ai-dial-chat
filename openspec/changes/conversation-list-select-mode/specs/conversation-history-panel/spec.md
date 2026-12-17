## MODIFIED Requirements

### Requirement: `ConversationListHeader` renders the "Chats and tasks" header row

`ConversationListHeader` SHALL render a title button with `aria-expanded`, reporting its toggle through `onToggleExpanded`. It SHALL also render these optional controls, each present only when the host passes its props:
- **Search toggle.** It swaps the row for a kit `Input` with a leading magnifier and a separate Close search button. The field SHALL NOT render a clear button: the Close search button is the only × in the row (DS rule, Issue #10239). Escape also closes it. Closing calls `onSearchOpenChange(false)` and `onSearchChange('')` and returns focus to the toggle.
- **Filter trigger.** It opens a `Dropdown` of two rows, each showing its current value and opening a single-select submenu with a check on the active option: **Type** (`All`, `Chat`, `Task`, from `activeTypeFilter`, present when `onTypeFilterChange` is passed) and **Origin** (`All`, `Personal`, `Shared`, `Organization`, from `activeFilter`, excluding `hiddenSources`, present when `onFilterChange` is passed). A conversation is a task when its `kind` is `ConversationKind.Task` and a chat otherwise; `ConversationList` shows only the kind the type filter selects. `ConversationListSection` exposes `isTypeFilterHidden` to drop the Type row, and `apps/chat` passes it while `scheduledTasksEnabled` is off.
- **`actions` slot.**

Every label SHALL be a prop. The root SHALL carry the public class `dial-cp-list-header`.

**RTL:** the controls use logical alignment, and no icon in the row is mirrored.

**Select mode.** While `isSelectionMode` is set, the title button and the `actions` slot are replaced by the Select all checkbox, the selected count and an Exit selection button, as the `conversation-list-selection-mode` capability defines. The search toggle and filter trigger stay. Outside select mode the row is exactly as described above.

#### Scenario: Search toggle moves focus into the field

- **WHEN** the user activates the search toggle
- **THEN** the search field renders with focus, and the title and controls are replaced by it

#### Scenario: Filter trigger omitted

- **WHEN** the host passes no filter props
- **THEN** no filter trigger renders

#### Scenario: Select mode replaces the title and actions

- **WHEN** `isSelectionMode` is set
- **THEN** no title button and no `actions` content render, and the Select all checkbox, the count and the Exit selection button do

### Requirement: Rows offer an indicator variant

`ConversationRowVariant` SHALL have the members `Avatar = 'avatar'` (the default, today's rows) and `Indicator = 'indicator'`. `ConversationList` SHALL accept `rowVariant`. `ConversationPanel` SHALL always render `Avatar` rows.

An `Indicator` row SHALL render:
- a leading 7.11px dot, hollow when read (a 1.5px border in the `indicatorDot` color); when unread, a filled dot in the `unreadDot` color and the title in `dial-small-semi-text`;
- no deployment avatar and no `leadingIcon`;
- no trailing unread dot.

It SHALL still announce the visually hidden `unreadIndicatorLabel` when unread. Row and group-header heights SHALL follow the variant.

In select mode (see `conversation-list-selection-mode`), an `Indicator` row of the main list shows the kit `CheckboxBox` in the 24px leading slot instead of the dot, and is a `role="checkbox"` button instead of a link. The semibold title and the visually hidden unread label stay, and the padding and heights below are unchanged. The gap between the checkbox box and the title is 8px (`gap-2`) instead of the 2px of the dot rows, so the 24px box does not touch the title.

Per the Figma frame "Chat - Project - See all" (`ao2NXcmfF23QrZigbiHC8M`, node `17:14375`), an `Indicator` row SHALL have 8px inline padding on both sides (`ps-2`, and `pe-2` when it has no actions). The 24px dot slot therefore sits under the 8px-padded group label, and the title starts 34px from the row's inline start. While the actions trigger is shown, the end padding stays the `pe-9` that makes room for the trigger. `Avatar` rows keep `ps-3` and their current end padding. The other spacing of the sidebar already matches the design and SHALL stay as it is:

- the 16px list gutter;
- the 8px gap under the header;
- the 8px section padding (`INDICATOR_FIRST_GROUP_HEADER_ROW_HEIGHT` 32, `INDICATOR_GROUP_HEADER_ROW_HEIGHT` 40);
- the 24px group header with `px-2`, whose text is the `textSecondary` color falling back to `--text-secondary` (`Avatar` group headers keep `--text-tertiary`);
- the 32px row with a 2px gap (`INDICATOR_ITEM_ROW_HEIGHT` 34).

#### Scenario: Unread indicator row

- **WHEN** an `isUnread` conversation with an `iconUrl` and a `leadingIcon` renders as an `Indicator` row
- **THEN** it shows a filled leading dot and a semi-bold title, renders neither the avatar nor the leading icon, and announces the unread label

#### Scenario: Default rows are unchanged

- **WHEN** `ConversationList` renders without `rowVariant`
- **THEN** rows render with the deployment avatar or `leadingIcon`, exactly as `ConversationPanel` rows do

#### Scenario: Indicator row padding

- **WHEN** an `Indicator` row without actions renders
- **THEN** its button has `ps-2` and `pe-2`, so the dot slot starts 8px from the row's inline start

#### Scenario: Select mode swaps the dot for a checkbox

- **WHEN** an unread `Indicator` row renders in select mode
- **THEN** the leading slot shows a checkbox box instead of the dot, the title stays semibold, and the unread label is still announced

### Requirement: ConversationListSection joins the header and the list

`@epam/ai-dial-conversation-panel` SHALL export `ConversationListSection`, which renders `ConversationListHeader` and an indicator-row `ConversationList` inside a `section` named by `labels.title`, and owns the search text, the search-open flag, the list-expanded flag and the active filter. It SHALL adopt `requestedFilter` whenever it changes, report the user's choice through `onFilterChange`, drop the filter trigger under `isFilterHidden`, remove `hiddenSources` from the list, render `headerActions` at the end of the header, merge `listClassName` onto the list root and carry the public class `dial-cp-list-section`. It SHALL NOT read feature keys, routes, i18n or session state.

The section also owns the selected set of select mode, while the host owns the mode flag and the actions (`isSelectionMode`, `onSelectionModeChange`, `selectionActions`; see `conversation-list-selection-mode`). While select mode is active, `headerActions` is not rendered and the list is forced expanded; the previous expanded state comes back when the mode ends.

#### Scenario: The section wires the header to the list

- **WHEN** the user types in the section's search field or chooses a filter
- **THEN** the list shows the matching rows, and `onFilterChange` receives the chosen tab

#### Scenario: A requested filter is adopted

- **WHEN** a host changes `requestedFilter`
- **THEN** the section switches to that filter and the user can still choose another

#### Scenario: The list collapses through the header title

- **WHEN** the user activates the header title
- **THEN** the list is hidden and inert but stays mounted, so its open groups and scroll position survive, and the title reports `aria-expanded="false"`

#### Scenario: Searching expands a collapsed list

- **WHEN** the list is collapsed and the user opens the search or types a query
- **THEN** the list expands, so the filtered rows and the no-results state are visible

#### Scenario: Select mode hides header actions and expands the list

- **GIVEN** the list is collapsed
- **WHEN** the host turns select mode on with at least one action
- **THEN** the list is expanded and `headerActions` is not rendered
- **AND** when the mode ends, the list is collapsed again and `headerActions` is back

