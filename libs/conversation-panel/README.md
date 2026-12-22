# @epam/ai-dial-conversation-panel

Panel component for browsing conversation history with virtual scrolling, grouped views, tab filtering, and search.

## Overview

`@epam/ai-dial-conversation-panel` renders the conversation history sidebar that lets users navigate between past chats. It addresses the performance and UX challenges that come with displaying large conversation histories: rows are rendered through `react-window` so the DOM stays small even with thousands of entries; conversations are grouped into a Pinned section plus per-source sections (`FilterTab`) with collapsible headers, so users can quickly locate work; and a tab bar with a search field narrows the list without a full page reload. Rows support drag-and-drop reordering between groups, per-row action menus, task badges, and unread indicators. Use this library whenever an application needs a left-rail or slide-in drawer that shows the user's chat history with standard navigation affordances. The library is intentionally data-agnostic — it accepts an already-ordered flat list of `ConversationItem` objects and emits callbacks for selection, actions, and moves, leaving sorting, storage, and routing entirely to the consuming app.

## Installation

```json
{
  "dependencies": {
    "@epam/ai-dial-conversation-panel": "*"
  }
}
```

Import the stylesheet once in the consuming app:

```ts
import '@epam/ai-dial-conversation-panel/styles.css';
```

## Peer Dependencies

- `react`
- `@epam/ai-dial-chat-shared`
- `@epam/ai-dial-ui-kit`

## Components

### ConversationPanel

Root component. Renders the full panel with header, search, tab filters, grouped list, and empty states.

`isOpen` animates the panel's layout width so it pushes the content beside it.
When the host positions the panel over the content instead — via `className`, as
the mobile layout does — pass `isOverlay` so the panel slides in and out at full
width rather than collapsing in place.

```tsx
import { FilterTab } from '@epam/ai-dial-chat-shared';
import { ConversationPanel } from '@epam/ai-dial-conversation-panel';
import type { ConversationPanelProps } from '@epam/ai-dial-conversation-panel';

<ConversationPanel
  conversations={historyItems}
  isOpen={isPanelOpen}
  onSelectConversation={handleSelectConversation}
  activeConversationId={activeConversationId}
  onNewChat={handleNewChat}
  getActions={buildRowActions}
  onMoveConversation={handleMove}
  labels={{
    title: 'Chats',
    emptyLabel: 'No chats yet',
    emptyDescription: 'Chats will appear here once you start one.',
    noResultsLabel: 'No chats found',
    noResultsDescription: 'Try a different search term or check your filters.',
    sharedEmptyDescription:
      'Chats other people share with you will show up here.',
    tabEmptyLabels: {
      [FilterTab.Shared]: {
        label: 'No shared chats yet',
        description: 'Chats other people share with you will show up here.',
      },
    },
    newChatLabel: 'New chat',
    searchPlaceholder: 'Search…',
    searchClearLabel: 'Clear search',
    filterLabels: {
      all: 'All',
      myChats: 'My chats',
      shared: 'Shared',
      organization: 'Organization',
      groupAriaLabel: 'Filter chats',
    },
  }}
/>;
```

Pass `isFilterTabsHidden` to drop the All / My chats / Shared / Organization
row. The list then stays on whichever tab is active — `FilterTab.All` unless
`activeFilter` says otherwise — so every group remains visible; only the
control disappears. `labels.filterLabels` stays required either way.

The row is the ui-kit's `FilterChips`, which draws each filter as a `Tag` in
its `TagAppearance.Selectable` appearance, so the chips take their colors from
the active theme's tag tokens. This component only maps the panel's vocabulary
onto it: `FilterTab` values, the host's `filterLabels`, and `hiddenSources` as
an exclusion list.
It is a named `role="group"` of toggle chips — the selected one carries
`aria-pressed` — not a `tablist`, because the chips filter the list in place
rather than switching between panels. `labels.filterLabels.groupAriaLabel` names
the group and defaults to `"Filter chats"`;
`styles.typography.tabClassName` sets the label typography and defaults to
`'dial-tiny-semi-text'`.

`hasNewChatButton={false}` leaves the New chat button out of the panel
altogether (it is not rendered, so nothing is left to focus or style) and the
search field takes its place. A host sets it while the active chat is already an
empty new one, where starting another would change nothing. It defaults to
`true`; `onNewChat` stays required.

### ConversationList

The grouped, collapsible, virtualized list on its own — no `SidebarPanel`, no
New chat button, no search field, no filter chips. `ConversationPanel` is built
from it, so the grouping, `hiddenSources`, drag-and-drop pinning, per-row
actions and the active-row scroll behave identically. Search text and the
filter arrive as controlled props, so the host decides where those controls
live.

`isLoading` replaces the list body with one shimmering block of skeleton rows,
timed by the kit's `useSkeletonTiming`: nothing is drawn for a load shorter than
the kit's delay, a drawn skeleton stays its minimum time, and the list (or the
empty or no-results state) then fades in while the skeleton fades out over it.
The list's live region announces `labels.loadingLabel` (default:
"Loading conversations") only while the skeleton is drawn. `isLoading` is the
conversations' own load: pinned project trees that load separately do not join
it. Set `pinnedProjects.isLoading` for their first load instead: the Pinned
section then holds `pinnedProjects.loadingCount` (default `1`) placeholder rows,
on their own kit timing, in place of the trees, and the rest of the list renders
as soon as the conversations allow. While those rows are drawn the list
announces `labels.pinnedProjectsLoadingLabel` (default: "Loading pinned
projects"). A Pinned section with only placeholders still counts as content, so
the empty state waits for the trees.

`isUpdatingTitles` keeps the loaded rows interactive while the host fills in
missing names. An empty text search shows `labels.updatingTitlesLabel` (default:
"Updating conversation names") until this flag clears, instead of reporting
that no conversation exists. It also announces the update through the list's
live region. `preserveActiveSearchResult` keeps a matching opened row visible
if its title changes, until the search query changes; source and type filters
still apply. Both options default to `false` and are also available on
`ConversationListSection` and `ConversationPanel`. The host owns requests,
cancellation, failures and when to finish the update state.

`onVisibleConversationIdsChange(ids)` reports the distinct conversation IDs of
the rows actually inside the virtual viewport, in row order — group headers and
overscan rows excluded — whenever that sequence changes. It reports `[]` while
the list is loading, empty or showing no search results. The list only reports
IDs; a host uses them, for example, to resolve visible titles first. It is also
available on `ConversationListSection` and `ConversationPanel`.

```tsx
import {
  ConversationList,
  ConversationRowVariant,
} from '@epam/ai-dial-conversation-panel';
import { FilterTab } from '@epam/ai-dial-chat-shared';

<ConversationList
  conversations={historyItems}
  onSelectConversation={handleSelectConversation}
  activeConversationId={activeConversationId}
  searchQuery={searchQuery}
  activeFilter={FilterTab.All}
  rowVariant={ConversationRowVariant.Indicator}
  getActions={buildRowActions}
  onMoveConversation={handleMove}
  onVisibleConversationIdsChange={handleVisibleIdsChange}
  labels={{
    emptyLabel: 'No conversations yet',
    noResultsLabel: 'No results found',
  }}
/>;
```

`ConversationRowVariant.Avatar` (the default) draws the deployment avatar or
`leadingIcon` with a trailing unread dot, as the panel does.
`ConversationRowVariant.Indicator` draws a leading status dot instead — hollow
when read, filled with a semi-bold title when unread — and renders neither the
avatar nor `leadingIcon`; the visually hidden `unreadIndicatorLabel` is still
announced. Both dots are 7.11px; the hollow one has a 1.5px border in
`colors.indicatorDot` (`--cp-indicator-dot`). Row and group-header heights
follow the variant, and so does the group-header color: `colors.textSecondary`
(`--cp-text-secondary`) falls back to `--text-secondary` over `Indicator` rows
and to `--text-tertiary` over `Avatar` rows. `ConversationPanel`
always renders `Avatar` rows. An `Indicator` row has 8px inline padding on both
sides (`ps-2`, and `pe-2` without actions), so its 24px dot slot sits under the
8px-padded group label; while the actions trigger shows, the end padding is
`pe-9`. `Avatar` rows keep `ps-3` and `pe-3`.

`styles.typography.fontClassName` puts one typography class on the list root, which rows
and group headers inherit unless they set their own (`groupHeaderClassName`,
`itemTitleClassName`, `unreadItemTitleClassName` — `'dial-small-semi-text'` by
default for an unread title), and `styles.typography.fontFamily` sets its `font-family`
(`--cp-list-font-family`). `ConversationPanel` forwards `fontFamily` but not
`fontClassName`, which there names the title.

#### Draft marker

`ConversationItem.hasDraft` (default `false`) adds a visible label immediately
after the title, in both row variants. The label is part of the row's link or
button name, stays whole when the title ellipsizes, and remains outside the
title's search highlight and tooltip. A row can show both draft and unread
indicators. Without the flag its markup and spacing are unchanged.

These overrides are available on `ConversationList`, `ConversationListSection`
(`styles.list`) and `ConversationPanel`:

| Field                                   | Default                                 | Meaning                                                |
| --------------------------------------- | --------------------------------------- | ------------------------------------------------------ |
| `labels.draftLabel`                     | `'(draft)'`                             | Visible marker, including its punctuation.             |
| `styles.typography.draftLabelClassName` | `'dial-small-text'`                     | Marker typography, independent of unread title weight. |
| `styles.colors.draftLabel`              | `--text-secondary` (`#57647a` fallback) | Marker color through `--cp-draft-label`.               |

The host decides which rows to flag; this library does not inspect drafts or
storage. It adds no public `dial-cp-*` class for the marker.

```tsx
import {
  ConversationList,
  type ConversationItem,
} from '@epam/ai-dial-conversation-panel';

const conversations: ConversationItem[] = [
  { id: 'quarterly-plan', title: 'Quarterly plan', hasDraft: true },
];

<ConversationList
  conversations={conversations}
  onSelectConversation={(id) => console.log(id)}
  labels={{
    emptyLabel: 'No chats',
    noResultsLabel: 'No results',
    draftLabel: '(brouillon)',
  }}
  styles={{
    typography: { draftLabelClassName: 'dial-tiny-text' },
    colors: { draftLabel: 'var(--text-primary)' },
  }}
/>;
```

### ConversationListHeader

The "Chats and tasks" row for a host that lays the list out itself: a title
that collapses the list (`aria-expanded`, plain text when `onToggleExpanded` is
omitted), a search toggle, a filter menu, and an `actions` slot.

```tsx
import { ConversationListHeader } from '@epam/ai-dial-conversation-panel';

<ConversationListHeader
  labels={{
    title: 'Chats and tasks',
    searchOpenLabel: 'Search chats',
    searchCloseLabel: 'Close search',
    searchPlaceholder: 'Search...',
    filterLabels: {
      all: 'All',
      myChats: 'My chats',
      shared: 'Shared',
      organization: 'Organization',
      groupAriaLabel: 'Filter chats',
    },
  }}
  isExpanded={isListExpanded}
  onToggleExpanded={toggleList}
  searchQuery={searchQuery}
  isSearchOpen={isSearchOpen}
  onSearchChange={setSearchQuery}
  onSearchOpenChange={setIsSearchOpen}
  activeFilter={activeFilter}
  onFilterChange={setActiveFilter}
  actions={<OverflowMenu />}
/>;
```

Each control renders only when its props are present: the search control needs
both `onSearchChange` and `onSearchOpenChange`, the filter menu needs
`onFilterChange` (its "Origin" submenu) or `onTypeFilterChange` (its "Type"
submenu). While the search is open it replaces the row: a search field with a
leading magnifier and no clear button of its own, followed by a Close search
button, the only × in the row. Closing — by that button or Escape — calls
`onSearchChange('')` and returns focus to the search toggle. The filter menu has two rows, each showing its current value and opening a
single-select submenu: "Type" (All, Chat, Task; `activeTypeFilter`) and "Origin"
(All, Personal, Shared, Organization; `activeFilter`, omitting `hiddenSources`).
Their labels come from `labels.filterLabels` (`type`, `origin`, `chat`, `task`,
`personal`, with English defaults).
The filter trigger is named by `labels.filterLabels.groupAriaLabel` (default
`'Filter chats'`). `styles.typography.titleClassName` and
`styles.typography.searchTextClassName` set the title and search text
typography; `styles.colors.title` and `styles.colors.titleFocus` recolor the
title at rest and under keyboard focus (`--cp-list-header-title`,
`--cp-list-header-title-focus`), and `styles.colors.searchIcon` recolors the
search field's magnifier (`--cp-list-header-search-icon`, defaults to
`--text-secondary`).
While `activeFilter` or `activeTypeFilter` is not `All`, the filter trigger
carries a dot and is described by `labels.filterActiveLabel` (default
`'Filters applied'`) for assistive tech; `styles.colors.filterIndicator`
recolors the dot (`--cp-list-header-filter-indicator`, defaults to
`--text-accent`), and `styles.colors.filterValue` recolors each filter row's
current value in the menu (`--cp-list-header-filter-value`, defaults to
`--text-secondary`).

### ConversationListSection

`ConversationListHeader` and an indicator-row `ConversationList` wired together
for a host that lays the list out itself: the section owns the search text,
whether the search is open, whether the list is collapsed and the active filter.
It renders a `section` named by `labels.title`.

```tsx
import { ConversationListSection } from '@epam/ai-dial-conversation-panel';

<ConversationListSection
  conversations={conversations}
  activeConversationId={activeId}
  onSelectConversation={openConversation}
  labels={{
    title: 'Chats and tasks',
    searchOpenLabel: 'Search chats',
    searchCloseLabel: 'Close search',
    searchPlaceholder: 'Search...',
    filterLabels: {
      all: 'All',
      myChats: 'My chats',
      shared: 'Shared',
      organization: 'Organization',
      groupAriaLabel: 'Filter chats',
    },
    emptyLabel: 'No chats yet',
    noResultsLabel: 'No results',
  }}
  headerActions={<OverflowMenu />}
/>;
```

The list shows `emptyLabel` / `emptyDescription` when it is empty with no
search and no filter applied, and `noResultsLabel` / `noResultsDescription`
when a search or a filter (origin or type other than `All`) matches nothing.
Under the `Shared` filter with no search, the description is
`sharedEmptyDescription`, which falls back to `noResultsDescription`.
`tabEmptyLabels` goes further: when one filter tab alone narrows the list to
nothing (no search typed, type filter at `All`), its `label` and `description`
replace `noResultsLabel` and the description above, each falling back to them
when left out.

`requestedFilter` makes the section adopt a filter whenever it changes (the user
can still pick another afterwards), `onFilterChange` reports the user's choice,
`isFilterHidden` drops the filter trigger, `isTypeFilterHidden` drops only its
"Type" submenu (a host with no scheduled tasks), `onTypeFilterChange` reports
the chosen type, and `hiddenSources` removes sources from the list altogether.
A conversation is a task when its `ConversationItem.kind` is
`ConversationKind.Task` (from `@epam/ai-dial-chat-shared`); without a kind it is
a chat. Row actions, `onActionMenuOpen`, `onMoveConversation` and
`onVisibleConversationIdsChange` go to the list unchanged, `headerActions` to the header,
and `styles.header` / `styles.list` to the matching component. `listClassName`
is merged onto the list root, for a host anchor. The section fills the height
its parent gives it, with the list scrolling inside.

### Pinned projects

`pinnedProjects` on `ConversationList`, `ConversationListSection` and
`ConversationPanel` renders host-supplied projects before pinned conversations.
The host supplies each project's full conversation list. The list never sorts
or fetches; an optional `PinnedProjectGroup.groupLimit` applies the same
preview behavior as regular chats.

`groupLimit` is a `ConversationGroupLimit` with `limit`, `isLimited` and
`onToggle`. Show more reveals the full list and Show less restores the preview,
keeping the active chat visible beyond the cap. Both use the shared
`GroupFooter` button, chevrons and gradient fade. The fade is absent while
expanded or when the last shown chat is active. Search ignores the cap and
hides the footer. Keyboard activation retains focus when the footer moves.
Without `groupLimit`, every chat is shown and there is no footer.

```tsx
import {
  ConversationListSection,
  type PinnedProjects,
} from '@epam/ai-dial-conversation-panel';
import { FilterTab } from '@epam/ai-dial-chat-shared';

const pinnedProjects: PinnedProjects = {
  projects: [
    {
      id: 'projects/bucket/support',
      name: 'Support',
      href: '/projects/view/bucket/support',
      source: FilterTab.MyChats,
      conversations: projectConversations,
      isExpanded: !collapsedProjectIds.has('projects/bucket/support'),
      groupLimit: {
        limit: 10,
        isLimited,
        onToggle: () => setIsLimited((value) => !value),
      },
    },
  ],
  onSelectProject: openProject,
  onSelectConversation: openProjectChat,
  onToggleProject: toggleProject,
  getActions: (project) => [
    { key: 'unpin', label: 'Unpin', onClick: () => unpin(project.id) },
  ],
  activeProjectId,
  isLoading: isFirstTreesLoad,
  loadingCount: pinnedProjectIds.length,
};

<ConversationListSection
  conversations={conversations}
  onSelectConversation={openConversation}
  pinnedProjects={pinnedProjects}
  labels={{
    ...sectionLabels,
    showMoreLabel: 'Show more',
    showLessLabel: 'Show less',
  }}
/>;
```

- **Callbacks.** Project links call `onSelectProject(id)`; nested chat links
  call `onSelectConversation(conversationId, projectId)`, never the list's
  regular-chat callback. The footer calls only the limit's `onToggle`; it
  does not navigate or offer actions. `getActions` and `onActionMenuOpen`
  belong only to the project row.
- **Collapsing.** The host owns `isExpanded` (absent means expanded) and
  `onToggleProject(id, isExpanded)`. The chevron is separate from the link:
  it collapses or expands the tree without navigating. It appears on hover,
  focus or an open menu, and stays visible on mobile. Labels come through
  `expandProjectLabel` and `collapseProjectLabel`. A collapsed project with
  unread chats shows a trailing unread dot. A matching chat search expands
  the tree without reporting or persisting that override.
- **Rows.** Project, nested chat and footer rows retain their 32px content and
  2px gaps. Nested chats may instead use `ConversationRowVariant.Avatar`
  (36px rows), with deployment avatars and unread dots. Rows are not draggable
  or drop targets. Nested rows and footers are indented 28px with the logical
  guide line at 20px, colored through `colors.projectGuideLine`.
- **Accessibility.** Project rows have `aria-level="1"`; nested rows and
  footers have level 2, `aria-posinset` and `aria-setsize`. The footer button
  exposes `aria-expanded` and `aria-controls`. Project and chat links expose
  `aria-current="page"` for the active location. Focus-visible matches hover.
  Logical layout follows RTL and the briefcase icon is not mirrored.
- **Filters.** A matching project name keeps all chats; otherwise only matching
  chats remain. The Origin filter, `hiddenSources` and task-only filtering
  apply to projects as before. A list containing only projects is not empty.

The panel forwards `pinnedProjects` and the shared Show more / Show less labels
to its list. Its own search and filter controls drive the same behavior.
Pass a referentially stable `pinnedProjects` object to the memoized panel.

### Group limits

`groupLimits` (on `ConversationList` and `ConversationPanel`) caps how many
chats a group shows, per group. A group over its cap closes with a Show more /
Show less button that the list renders itself. The list owns the cut and the
button; the host owns the state, the button text and the choice's persistence.

```tsx
import { FilterTab } from '@epam/ai-dial-chat-shared';
import type { ConversationGroupLimit } from '@epam/ai-dial-conversation-panel';

const [isLimited, setIsLimited] = useState(true);

const groupLimits = useMemo<Partial<Record<FilterTab, ConversationGroupLimit>>>(
  () => ({
    [FilterTab.MyChats]: {
      limit: 3,
      isLimited,
      onToggle: () => setIsLimited((value) => !value),
    },
  }),
  [isLimited],
);

<ConversationPanel
  conversations={conversations}
  groupLimits={groupLimits}
  labels={{
    ...panelLabels,
    showMoreLabel: 'Show more',
    showLessLabel: 'Show less',
  }}
  {...panelProps}
/>;
```

- **The limit.** `{ limit, isLimited, onToggle }` per group key (`Pinned`,
  `MyChats`, `Shared` or `Organization`; `FilterTab.All` is a tab, not a
  group). While `isLimited` the group shows its first `limit` chats and the
  opened chat even when it sits further down, in its place in the order. A
  chat just dropped into the group is kept the same way, until the user
  activates a group button. A
  fraction rounds down, and a `limit` that rounds to less than 1, or `NaN`,
  leaves the group unlimited. A group within its limit renders no button. A
  limit covers a group's chats only: pinned project trees are not cut.
- **Search.** A typed search ignores every limit and renders no button, so it
  finds hidden chats too; clearing it brings the limit back. The panel's own
  search field drives this, so the host does not need to know the query.
- **The button.** It renders for a group over its limit, whether `isLimited` is
  `true` or the host lifted it (`false`, so the user can Show less), and only
  while the group is expanded. While `isLimited` it also needs something to
  reveal: when the open chat is the only one past the limit nothing is hidden,
  so there is no button until it changes. Activating it calls the limit's
  `onToggle`; the host flips `isLimited` and decides whether to persist it. Its
  text is `labels.showMoreLabel` (default `'Show more'`) while the group is cut
  and `labels.showLessLabel` (default `'Show less'`) while it is whole. It has
  `aria-expanded` and an `aria-controls` that points at the list.
- **Fade.** While the group is cut, the last chat above the button fades into
  the panel background, hinting that more follows. To show three chats in full
  and a faded fourth, set `limit` to 4. The fade blends into `--cp-fade-bg`
  (`colors.fadeBackground`), which falls back to `--bg-layer-raised`.
  `ConversationPanel` fills it from `colors.background`; set
  `fadeBackground` on a bare `ConversationList` to the surface behind it. The
  open chat and a just-dropped chat are never faded, so their titles stay
  readable; the fade over any other last chat is a decorative hint. The label takes `--cp-text-secondary`, as the group headings
  do, in every state.
- **Layout.** The button sits in a list item as tall as a chat row — 32px of
  content under a 4px gap (2px in the `Indicator` variant).
- **Focus.** Toggling the limit moves the button's row (Show more pushes it
  below the revealed chats, Show less pulls it up), so the focused button is
  remounted. When the toggle is activated from the keyboard or by assistive
  technology (a click with no `detail`), the list scrolls to the group's button
  and focuses it again, so focus stays put and the new `aria-expanded` is
  announced. The list waits for the host to flip `isLimited`, however late
  (a transition, an async write), and drops the request on the next pointer
  interaction. A pointer click leaves the scroll position and focus alone.
- **Stability.** The panel and the list are memoized: pass a referentially
  stable `groupLimits`. The button row is not a conversation: it never appears
  in `onVisibleConversationIdsChange`, and it is not a drag-and-drop target.

### Corner radii

The panel's controls take their corner radius from CSS custom properties, so a
host sets them once instead of passing a class per control. Each falls back to
the value the panel has always rendered:

| Property             | Applies to                     | Default   |
| -------------------- | ------------------------------ | --------- |
| `--cp-row-radius`    | Each conversation row's button | `0.75rem` |
| `--cp-search-radius` | The search field               | `9999px`  |

```css
/* a host that wants 8px rows under a 12px search field */
:root {
  --cp-row-radius: 8px;
  --cp-search-radius: 12px;
}
```

The New chat button is not on this list on purpose: it is a labelled button, so
it reads the ui-kit's own `--radius-control` and stays in step with every other
button in the host app.

Its height and elevation are classes rather than properties, and
`styles.newChatButtonClassName` is merged after them, so a `h-*` or `shadow-*`
utility passed there replaces the default instead of landing beside it:

```tsx
<ConversationPanel
  {...props}
  styles={{ newChatButtonClassName: 'h-[44px] shadow-md' }}
/>
```

Colors stay on `styles.newChatButton` (`background`, `text`, `focusOutline`),
which sets them as custom properties.

`styles.searchWrapperClassName` remains for anything else the search wrapper
needs; a `rounded-*` utility passed there still wins over `--cp-search-radius`,
since a host's utilities are emitted after this package's stylesheet.

### Header

The panel renders a 64 px header inside `SidebarPanel`. `styles.headerClassName`
is merged after that height and `styles.headerActionsClassName` onto the cluster
holding `headerActions` and the panel toggle, so a `h-*` or `gap-*` passed here
replaces the default rather than competing with it at equal specificity — which
is what a rule on `.dial-sb-header` does:

```tsx
<ConversationPanel
  {...props}
  headerActions={<CollapseButton />}
  styles={{
    headerClassName: 'h-[56px] px-4',
    headerActionsClassName: 'gap-2',
  }}
/>
```

## Public class names

The panel's controls carry stable `dial-cp-*` classes in addition to their
internal classes. Target those instead of DOM-order selectors or hashed
CSS-module names. The names are exported so you never hardcode them:

```tsx
import { CONVERSATION_PANEL_CLASS } from '@epam/ai-dial-conversation-panel';

CONVERSATION_PANEL_CLASS.search; // 'dial-cp-search'
```

| Class                     | Element                                             |
| ------------------------- | --------------------------------------------------- |
| `dial-cp-new-chat-button` | The new-chat button                                 |
| `dial-cp-search`          | The `role="search"` wrapper around the search field |
| `dial-cp-list`            | The root of the list rendered by `ConversationList` |
| `dial-cp-list-header`     | The row rendered by `ConversationListHeader`        |
| `dial-cp-list-section`    | The root of `ConversationListSection`               |

The panel renders inside `SidebarPanel`, so `dial-sb-aside` and
`dial-sb-header` from `@epam/ai-dial-sidebar` are available on the surrounding
chrome.

These classes carry no declarations of their own, so they change nothing until
you style them.

### Replacing fragile selectors

| Instead of                                                             | Use                               |
| ---------------------------------------------------------------------- | --------------------------------- |
| `[role='complementary'] > div:nth-child(2) > div:first-child > button` | `.dial-cp-new-chat-button`        |
| `[role='search'] .dial-kit-input`                                      | `.dial-cp-search .dial-kit-input` |

`dial-kit-input` is itself a public class of `@epam/ai-dial-ui-kit`, so
descending to it from `dial-cp-search` is supported — what was fragile was the
`role='search'` half.

### Stability

A `dial-cp-*` class is public API: renaming it, removing it, or moving it to a
different element is a breaking change, announced in the release notes and
recorded here with its replacement. The element itself stays free — its Tailwind
utilities, its CSS-module class, and its position in the DOM may all change.

Your own overrides are responsible for direction: the class names are
direction-agnostic and identical under `dir="rtl"`, so use CSS logical
properties (`padding-inline-start`, `inset-inline-end`) rather than physical ones.

The full convention is in
[`openspec/lib-styling-guide.md`](../../openspec/lib-styling-guide.md).

## Enums

`FilterTab` is owned and exported by `@epam/ai-dial-chat-shared`, and this
package does not re-export it — import it from its own package alongside this
one. It identifies a filter tab, a collapsible group, and a conversation's
source/ownership.

```tsx
import { FilterTab } from '@epam/ai-dial-chat-shared';

FilterTab.All; // 'all'
FilterTab.Pinned; // 'pinned' — also identifies the Pinned collapsible group
FilterTab.MyChats; // 'my-chats' — also used as a conversation's source/ownership
FilterTab.Shared; // 'shared'
FilterTab.Organization; // 'organization'
```

`ConversationTypeFilter` is owned by this package; a conversation's own `kind` is
`ConversationKind` from `@epam/ai-dial-chat-shared`:

```tsx
import { ConversationTypeFilter } from '@epam/ai-dial-conversation-panel';

ConversationTypeFilter.All; // 'all'
ConversationTypeFilter.Chat; // 'chat'
ConversationTypeFilter.Task; // 'task'
```

`ConversationRowVariant` is owned by this package:

```tsx
import { ConversationRowVariant } from '@epam/ai-dial-conversation-panel';

ConversationRowVariant.Avatar; // 'avatar' — avatar or leadingIcon, trailing unread dot
ConversationRowVariant.Indicator; // 'indicator' — leading status dot, no avatar
```

## Types

```tsx
import type {
  ConversationPanelProps,
  ConversationPanelLabels,
  ConversationPanelStyles,
  ConversationPanelTypography,
  ConversationColors,
  NewChatButtonColors,
  ConversationItem,
  ConversationMove,
  ConversationListProps,
  ConversationListLabels,
  ConversationListStyles,
  ConversationListColors,
  ConversationListTypography,
  ConversationListHeaderProps,
  ConversationListHeaderLabels,
  ConversationListHeaderColors,
  ConversationListHeaderStyles,
  ConversationListHeaderTypography,
  ConversationListSectionProps,
  ConversationListSectionLabels,
  ConversationListSectionStyles,
  FilterLabels,
  PinnedProjectGroup,
  PinnedProjects,
  ConversationGroupLimit,
} from '@epam/ai-dial-conversation-panel';
```

`PinnedProjectGroup` (`id`, `name`, `href?`, `source?`, `conversations`,
`isExpanded?`, `groupLimit?`) and `PinnedProjects` (`projects`, `onSelectProject`,
`onSelectConversation`, `onToggleProject?`, `getActions?`, `onActionMenuOpen?`,
`activeProjectId?`, `conversationRowVariant?`, `isLoading?`, `loadingCount?`) are described under [Pinned projects](#pinned-projects) and the list's loading section.
`ConversationGroupLimit` (`limit`, `isLimited`, `onToggle`) is described under
[Group limits](#group-limits).

### ConversationItem

Data shape for each conversation entry in the list. Only `id` and `title` are
required.

```tsx
interface ConversationItem {
  id: string;
  title: string;
  isPinned?: boolean;
  source?: FilterTab;
  iconUrl?: string;
  iconTooltip?: string;
  isIconLoading?: boolean;
  href?: string;
  leadingIcon?: ReactNode;
  isUnread?: boolean;
  hasDraft?: boolean;
}
```

- `leadingIcon` replaces the deployment avatar (`iconUrl`, `iconTooltip` and
  `isIconLoading` are then ignored). The panel gives it no meaning of its own:
  pass a decorative, `aria-hidden` node that fits the 24px avatar slot.
- `isUnread` sets the title in `dial-small-semi-text` and, for `Avatar` rows,
  renders a dot at the row's trailing edge, with a visually hidden `unreadIndicatorLabel`. While the
  row's actions trigger is visible (hover, focus, open menu) the dot is hidden
  and the trigger takes its place; the label keeps announcing the state. The
  dot color is `colors.unreadDot`. `Indicator` rows show the unread state in
  their leading dot instead.
- `hasDraft` displays `labels.draftLabel` after the title. Defaults to `false`;
  the label, typography and color defaults are listed under [Draft marker](#draft-marker).

```tsx
import type { ConversationItem } from '@epam/ai-dial-conversation-panel';
import { DIAL_KIT_ICON_STROKE } from '@epam/ai-dial-ui-kit';
import { IconCalendarTime } from '@tabler/icons-react';

const item: ConversationItem = {
  id: 'bucket/gpt-4__Daily digest__run-1',
  title: 'Daily digest',
  leadingIcon: (
    <IconCalendarTime size={24} stroke={DIAL_KIT_ICON_STROKE} aria-hidden />
  ),
  isUnread: true,
};
```

**Breaking since the TASK pill was removed:** `showTaskBadge`, `taskBadgeLabel`,
`ConversationColors.taskBadgeBorder` / `taskBadgeBackground` / `taskBadgeText`,
and `ConversationPanelStyles.taskBadgeClassName` no longer exist. Pass
`leadingIcon` to mark a row and keep passing `isUnread`.

The panel does not sort — it renders `conversations` in the order given, so
recency ordering is the host's job. Grouping is derived from `isPinned` and
`source`.

### ConversationMove

Payload for a completed drag-and-drop move: the dragged `draggedId`, the
`targetGroupKey` it landed in, and `afterId` — the item to insert after, or
`null` for the top of that group.

## Export/import queue

The floating queue that shows export/import job progress is no longer part of
this package: it is the UI kit's generic `TransferQueue`
(`@epam/ai-dial-ui-kit` `^0.17.10`). A host maps its
`ConversationTransferJob`s (from `@epam/ai-dial-chat-shared`) onto
`TransferQueueItem`s — `id`, `fileName` as `name`, the status, `progress.percent`
as `percent`, and the translated failure or warning reason as `message` — and
renders the kit component itself.

## RenameConversationPopup

Modal dialog for renaming a conversation. Validates the name (non-empty, ≤ 255 UTF-8 bytes, sanitized of DIAL-prohibited characters), shows a byte-length error, supports AI-generated names via `onGenerateWithAi`, and guards against concurrent generation requests.

```tsx
import {
  RenameConversationPopup,
  type RenameConversationPopupLabels,
  type RenameConversationPopupProps,
  type RenameConversationPopupStyles,
} from '@epam/ai-dial-conversation-panel';

const labels: RenameConversationPopupLabels = {
  popupTitle: 'Rename conversation',
  inputPlaceholder: 'Enter conversation name',
  renameWithAiLabel: 'Rename with AI',
  renameWithAiError: 'Failed to generate name with AI',
  nameTooLongError: 'Name is too long',
  saveLabel: 'Save',
  cancelLabel: 'Cancel',
};

<RenameConversationPopup
  isOpen={isRenameOpen}
  currentTitle={conversation.title}
  isSaving={isRenaming}
  error={renameError}
  onSave={handleSave}
  onCancel={handleCancel}
  onGenerateWithAi={generateConversationTitle}
  labels={labels}
  styles={{ bodyClassName: 'my-popup-body' }}
/>;
```

### RenameConversationPopupLabels

| Field               | Type     | Description                                               |
| ------------------- | -------- | --------------------------------------------------------- |
| `popupTitle`        | `string` | Popup dialog heading                                      |
| `inputPlaceholder`  | `string` | Placeholder text for the name input                       |
| `renameWithAiLabel` | `string` | Accessible name and tooltip for the AI-generation button  |
| `renameWithAiError` | `string` | Error shown when AI name generation fails                 |
| `nameTooLongError`  | `string` | Error shown when the trimmed name exceeds 255 UTF-8 bytes |
| `saveLabel`         | `string` | Label for the save/confirm button                         |
| `cancelLabel`       | `string` | Label for the cancel button                               |
| `savingLabel`       | `string` | Optional spinner name while saving; defaults `'Saving'`   |

### RenameConversationPopupStyles

`styles?: RenameConversationPopupStyles` exposes `bodyClassName` for the popup content wrapper and `cssVars` for custom properties inherited by the input, spinner, and AI-generation control. The popup shell and action buttons continue to use the UI kit theme.
