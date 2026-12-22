# conversation-history-panel Specification

## Purpose

The `conversation-panel` library: grouped, searchable, filterable conversation history with per-item actions, persistent on desktop and a drawer on mobile.

## Requirements

### Requirement: `libs/conversation-panel` library exposes `ConversationPanel`

A library `@epam/ai-dial-conversation-panel` SHALL exist at `libs/conversation-panel/`. Its `src/index.ts` SHALL export:

- **Components:** `ConversationPanel`, `ConversationList`, `ConversationListHeader`, `RenameConversationPopup`.
- **Values:** `CONVERSATION_PANEL_CLASS` and the enum `ConversationRowVariant`.
- **Types:** `ConversationMove`, `ConversationPanelProps`, `ConversationPanelStyles`, `ConversationColors`, `NewChatButtonColors`, `ConversationPanelTypography`, `ConversationPanelLabels`, `ConversationItem`, `FilterLabels`, `ConversationListProps`, `ConversationListLabels`, `ConversationListStyles`, `ConversationListColors`, `ConversationListHeaderProps`, `ConversationListHeaderLabels`, `ConversationListHeaderStyles`, `ConversationListHeaderColors`, `ConversationListHeaderTypography`, `ConversationListTypography`, `RenameConversationPopupProps`, `RenameConversationPopupLabels`, and `RenameConversationPopupStyles`.

It SHALL NOT export `FilterTab`, which is owned by `@epam/ai-dial-chat-shared` — `ConversationItem.source` and `ConversationMove.targetGroupKey` are typed as `FilterTab`, and consumers import that enum from its own package alongside this one. The library SHALL declare `react`, `@epam/ai-dial-chat-shared`, and `@epam/ai-dial-ui-kit` as peer dependencies, and `@tabler/icons-react`, `react-window`, and `@epam/ai-dial-sidebar` as regular dependencies. It SHALL have `"license": "Apache-2.0"` in `package.json`.

The library imports `SidebarPanel`, `SidebarOrientation`, `PanelEmpty`, and `PanelNoResults` from `@epam/ai-dial-sidebar` for the panel shell and empty states, and the 2.0 `Search`, `Skeleton`, `Dropdown`, and `GhostIconButton` components from `@epam/ai-dial-ui-kit`.

#### Scenario: ConversationPanel is importable in apps/chat

- **WHEN** `apps/chat` imports `ConversationPanel` from `@epam/ai-dial-conversation-panel`
- **THEN** TypeScript resolves the import without error

#### Scenario: `FilterTab` resolves from its owning package

- **WHEN** `apps/chat` or any module inside `libs/conversation-panel` needs `FilterTab`
- **THEN** it imports the enum from `@epam/ai-dial-chat-shared`, and importing it from
  `@epam/ai-dial-conversation-panel` does not resolve

#### Scenario: The list and its header are importable without the panel

- **WHEN** a host imports `ConversationList`, `ConversationListHeader` and `ConversationRowVariant` from `@epam/ai-dial-conversation-panel`
- **THEN** TypeScript resolves them, and rendering them does not render `SidebarPanel`, the New chat button or the filter chips

### Requirement: Panel header contains the title prop; toggle button is in the app Header

`ConversationPanel` SHALL render a header bar containing the panel title from `labels.title`. All panel text arrives in one required `labels: ConversationPanelLabels` object (`title`, `emptyLabel`, `noResultsLabel`, `loadingLabel?`, `newChatLabel`, `searchPlaceholder`, `searchClearLabel`, `filterLabels`, `groupLabels?`, `actionsLabel?`, `unreadIndicatorLabel?`, `closeAriaLabel?`). `ConversationPanel` SHALL accept `isOpen: boolean`; when `false`, the panel collapses to zero width via a CSS transition. On mobile an optional `onToggle?: () => void` prop triggers a close button (rendered by `SidebarPanel.onClose`) inside the panel header. When `isOpen` is `false`, `SidebarPanel` sets `inert` on the `<aside>` (not `aria-hidden`), so a closed panel's controls leave the tab order and the accessibility tree.

The desktop toggle button lives in `apps/chat/src/components/Header/Header.tsx` via the `isConversationPanelOpen` and `onConversationPanelToggle` props. The panel width when open is `w-[324px] mobile:w-full`.

#### Scenario: Panel is visible when isOpen is true

- **WHEN** `ConversationPanel` renders with `isOpen={true}`
- **THEN** the panel is visible and the title is rendered

#### Scenario: Panel collapses when isOpen is false

- **WHEN** `isOpen` changes to `false`
- **THEN** the `<aside>` is `inert` and its width collapses to 0

---

### Requirement: Panel body renders conversations grouped into four collapsible sections

When `isOpen` is `true`, `ConversationPanel` SHALL render conversation items split into four collapsible sections:

- **Pinned** — items where `isPinned === true`, shown first.
- **My chats** — items where `source` is not `FilterTab.Shared` or `FilterTab.Organization` and `isPinned` is falsy.
- **Shared** — items where `source === FilterTab.Shared` and `isPinned` is falsy.
- **Organization** — items where `source === FilterTab.Organization` and `isPinned` is falsy.

Each section renders a disclosure button (chevron icon) as its header that toggles open/closed. All sections start expanded. When a section is collapsed, all items in that section SHALL be hidden regardless of whether any item in that section is the currently active conversation. A section with zero items after active search + tab filter SHALL be hidden. Each item SHALL display the conversation `title` (truncated) and its deployment icon according to the following rules:

- When `item.isIconLoading` is `true`, an animated skeleton placeholder MUST be shown in the icon slot instead of the deployment icon or fallback.
- When `item.isIconLoading` is `false` or `undefined` and `item.iconUrl` is set, the resolved image MUST be shown.
- When `item.isIconLoading` is `false` or `undefined` and `item.iconUrl` is absent, the default fallback icon MUST be shown.

When `item.iconTooltip` is provided and `item.isIconLoading` is `false` or `undefined`, the deployment icon SHALL show a tooltip with that text on hover. The item SHALL call `onSelectConversation(id)` when activated. The active conversation (matching `activeConversationId`) SHALL receive `aria-current="page"`. Section headings via optional `labels.groupLabels?: { pinned?, myChats?, shared?, organization? }` (English defaults: `"Pinned"`, `"My chats"`, `"Shared"`, `"Organization"`).

`useConversationPanelItems` (`libs/chat-hooks/src/conversation/useConversationPanelItems/useConversationPanelItems.ts`), which `ConversationPanelView` uses to build its rows, computes each row's `iconTooltip` through the host's `resolveIconTooltip` from the deployment its lookup finds for the candidates returned by `getModelIdCandidatesFromConversationId` (every `/`-separated suffix of the id extracted by `getModelIdFromConversationId`, tried longest first, so a conversation stored inside a folder still resolves its deployment). When no candidate matches (the deployment is unavailable), `iconTooltip` SHALL fall back to only the **last** `/`-separated segment of the extracted id, percent-decoded — NOT the full extracted id/path — to avoid showing a misleading or unreadable full path as the tooltip.

#### Scenario: Renders pinned conversations in Pinned section

- **WHEN** `conversations` contains 2 items with `isPinned: true` and 3 without
- **THEN** the Pinned section shows 2 items and the My chats section shows 3 items

#### Scenario: Active conversation is marked

- **WHEN** `activeConversationId` matches one item's `id`
- **THEN** that item has `aria-current="page"`

#### Scenario: Clicking an item calls onSelectConversation

- **WHEN** the user clicks a conversation item
- **THEN** `onSelectConversation` is called with that item's `id`

#### Scenario: Icon skeleton shown when `isIconLoading` is true

- **WHEN** an item has `isIconLoading: true`
- **THEN** the icon slot contains a skeleton placeholder and no `DeploymentIcon` is rendered for that item

#### Scenario: Real icon shown when `isIconLoading` is false and `iconUrl` is set

- **WHEN** an item has `isIconLoading: false` and a resolved `iconUrl`
- **THEN** the icon slot contains `DeploymentIcon` with the provided URL

#### Scenario: Fallback icon shown when `isIconLoading` is false and `iconUrl` is absent

- **WHEN** an item has `isIconLoading: false` and no `iconUrl`
- **THEN** `DeploymentIcon` renders its fallback SVG

#### Scenario: Fallback tooltip shows only the last path segment when no deployment matches

- **GIVEN** `getModelIdFromConversationId` extracted `'YH folder01.1/YH folder01.2/YH folder01.3/dial-chathub-v2-gpt-5.5-2026-04-24'` for a row (contaminated by real conversation-folder segments) and no deployment in `deployments` has any of its suffixes as `id` or `reference`
- **WHEN** `useConversationPanelItems` computes that row's `iconTooltip`
- **THEN** `iconTooltip` is `'dial-chathub-v2-gpt-5.5-2026-04-24'` (the last segment, decoded), not the full extracted path

#### Scenario: Middle mouse button click opens conversation in a new tab

- **WHEN** the user middle-clicks (scroll wheel click) a conversation row
- **THEN** the browser opens the conversation URL (`item.href`) in a new tab through the row's native `<a>` link

`ConversationItem` SHALL include an optional `href?: string` field — a browser-navigable URL for the conversation. When `href` is set, `ConversationRow` renders the row as one kit `Button` with `href={item.href}`, which the kit draws as a native `<a>` (no wrapper element, no nested button, no `display: contents`, so the link is focusable and the single focus stop): a plain click is `preventDefault`-ed and calls `onSelectConversation(id)`, while a middle-click or a click with Ctrl, Meta, Shift or Alt uses the browser's native link behaviour to open the URL in a new tab or window (there are no `mousedown`/`auxclick` handlers and no `window.open` call). `ConversationPanelView` in `apps/chat` SHALL populate `href` using `getConversationRoute(id)` for each item.

#### Scenario: Empty state is shown when no conversations

- **WHEN** `conversations` is an empty array
- **THEN** the `labels.emptyLabel` text is rendered instead of sections

`ConversationList` SHALL follow the Patterns 2.0 empty-state rules. It SHALL show `labels.emptyLabel` / `labels.emptyDescription` ("No [entities] yet") when the list is empty with no search typed and both filters at `All`, and `labels.noResultsLabel` / `labels.noResultsDescription` ("No [entities] found") when a search query or a filter — `activeFilter` other than `FilterTab.All`, or `activeTypeFilter` other than `ConversationTypeFilter.All` — matches nothing. Under `FilterTab.Shared` with no search typed, the description SHALL be `labels.sharedEmptyDescription`, falling back to `labels.noResultsDescription`. When an entry for the active `FilterTab` exists in `labels.tabEmptyLabels` and that tab alone narrows the list (no search typed, `activeTypeFilter` at `ConversationTypeFilter.All`), its `label` and `description` SHALL replace the heading and description above, each falling back to them when omitted. The same title is announced through the list's `role="status"` region. `ConversationPanelView` passes `conversationPanel.sharedEmptyDescription` as `sharedEmptyDescription` (Issue #9476).

#### Scenario: A filter that matches nothing reports no results

- **GIVEN** the user has personal chats only and no search is typed
- **WHEN** the Type filter is set to Task
- **THEN** `labels.noResultsLabel` and `labels.noResultsDescription` are rendered, and `labels.noResultsLabel` is announced

#### Scenario: The Shared filter says where shared chats come from

- **GIVEN** no conversation is shared with the user and no search is typed
- **WHEN** the Origin filter is set to Shared
- **THEN** `labels.noResultsLabel` is rendered with `labels.sharedEmptyDescription` as its description

#### Scenario: A tab entry in `tabEmptyLabels` replaces the no-results text

- **GIVEN** `labels.tabEmptyLabels[FilterTab.Shared]` is set and no conversation is shared with the user
- **WHEN** the Origin filter is Shared and no search is typed
- **THEN** the entry's `label` and `description` are rendered, and its `label` is announced

#### Scenario: A search or a type filter keeps the generic text

- **GIVEN** `labels.tabEmptyLabels[FilterTab.Shared]` is set
- **WHEN** the Origin filter is Shared and a search query is typed, or the Type filter is not `All`
- **THEN** `labels.noResultsLabel` is rendered, not the tab entry

#### Scenario: A search under the Shared filter keeps the search description

- **WHEN** the Origin filter is Shared and a search query matches nothing
- **THEN** `labels.noResultsLabel` is rendered with `labels.noResultsDescription`

---

### Requirement: Panel shows a skeleton loader while conversations are loading

`ConversationPanel` SHALL accept an optional `isLoading?: boolean` prop. When `isLoading` is `true`, the panel body SHALL render a column of skeleton placeholder rows instead of the conversation list, empty state, or no-results state. Each skeleton row SHALL display a 24 × 24 px circular avatar placeholder and a title rectangle beside it. Row title widths cycle deterministically through the kit's `SKELETON_BAR_WIDTHS`. The rows are kit `Skeleton` circles and bars inside a single `SkeletonShimmer`, toned with `SkeletonTone`, with no colour prop; the list's always-mounted live region announces `loadingLabel`, so the shimmer has no `label`. Timing follows `useSkeletonTiming`: the skeleton appears only after the kit's delay, stays for its minimum display time, and the empty, no-results and list states wait until it is gone. The live region follows the same timing: it is empty during the delay, so a load that ends within it is never announced, it carries `loadingLabel` from the moment the skeleton is drawn until it leaves, and the empty or no-results message is announced only once the skeleton is gone. The state that replaces the skeleton (list, empty or no-results) is rendered in one wrapper that takes the kit's `contentClassName`, so all three fade in the same way. The list passes the kit's `crossfade` option: the skeleton (rendered on `showPlaceholder`) and that wrapper (rendered on `showContent`) are sibling children of one `relative h-full` slot without padding of its own, inside the list's padded root, so for the kit's reveal duration the leaving skeleton fades out exactly over the state fading in. Visible-row reporting and the live region follow `showContent`, so the arriving state is announced and reported while the skeleton is still fading out. `ConversationPanelView` in `apps/chat` passes `isLoading` as `ConversationsContext`'s loading flag only, and `labels.loadingLabel` as the translated `conversationPanel.loading` key. The first load of the pinned project trees SHALL NOT hold the list: `pinnedProjects.isLoading` (see the `sidebar-pinned-project-chats` capability) makes only the Pinned section hold `pinnedProjects.loadingCount` placeholder rows (one kit `SkeletonListRows`, on its own `useSkeletonTiming`) in place of the trees, so one slow or hanging project read never delays the main navigation. While those rows are drawn and the list is shown, the live region announces `labels.pinnedProjectsLoadingLabel` (default `'Loading pinned projects'`; the app passes the `conversationPanel.pinnedProjectsLoading` translation key). A list whose only content is that placeholder is not empty.

#### Scenario: Skeleton is shown while loading

- **WHEN** `ConversationPanel` receives `isLoading={true}`
- **THEN** skeleton rows are rendered and the conversation list, empty state, and no-results state are not rendered

#### Scenario: Normal content is shown after loading

- **WHEN** `isLoading` is `false` or omitted and no skeleton was drawn
- **THEN** the panel renders conversations (or empty/no-results state) as normal

#### Scenario: Content waits for a drawn skeleton's minimum display time

- **GIVEN** the skeleton has been drawn because loading outlasted the kit's delay
- **WHEN** `isLoading` becomes `false` before the skeleton's minimum display time has passed
- **THEN** the skeleton stays until that time has passed, the list, empty or no-results state then replaces it with the fade-in, and the empty or no-results message is announced only at that point

#### Scenario: The skeleton crossfades out over the arriving list

- **GIVEN** the skeleton has been drawn and has met its minimum display time
- **WHEN** the list replaces it
- **THEN** the list's rows are rendered while the skeleton stays over them for the kit's reveal duration, and the skeleton is removed after it

---

#### Scenario: Collapsing a section hides its items

- **WHEN** the user clicks the My chats section disclosure button
- **THEN** the My chats section items are no longer visible

#### Scenario: Section collapses even when its active conversation is open

- **WHEN** the user opens a conversation from the My chats section (making it the active conversation)
- **AND** clicks the My chats section disclosure button to collapse the section
- **THEN** the My chats section items are no longer visible, including the active conversation row

#### Scenario: Deployment icon tooltip shown when iconTooltip is provided

- **WHEN** a `ConversationItem` has `iconTooltip: "Claude 3.5 Sonnet"`
- **THEN** hovering the deployment icon in that row shows a tooltip with "Claude 3.5 Sonnet"

#### Scenario: No deployment icon tooltip when iconTooltip is absent

- **WHEN** a `ConversationItem` has no `iconTooltip` field
- **THEN** no tooltip appears on the deployment icon

---

### Requirement: Panel renders a New chat button

`ConversationPanel` SHALL render a full-width "New chat" button (with `IconPlus` icon) below the header. Clicking it SHALL call `onNewChat: () => void`. The button is keyboard-accessible. Its label comes from `labels.newChatLabel`.

#### Scenario: Clicking New chat calls onNewChat

- **WHEN** the user clicks the New chat button
- **THEN** `onNewChat` is called once

---

### Requirement: Panel renders a search input to filter conversations

`ConversationPanel` SHALL render the ui-kit `Search` field below the New chat button, inside a `role="search"` wrapper. Its placeholder and accessible name come from `labels.searchPlaceholder`, and its clear button label from `labels.searchClearLabel`. Search state is internal `useState<string>`. Typing filters items by case-insensitive title substring match. Sections with zero matching items are hidden. Clearing restores the full list.

#### Scenario: Search filters conversation list

- **WHEN** the user types "foo" in the search input
- **THEN** only conversations whose title contains "foo" (case-insensitive) are shown

#### Scenario: Clearing search restores full list

- **WHEN** the user clears the search input
- **THEN** all conversations matching the active tab filter are shown

---

### Requirement: Panel renders filter tabs — All / My chats / Shared / Organization

`ConversationPanel` SHALL render four filter tabs corresponding to `FilterTab` enum values (`All`, `MyChats`, `Shared`, `Organization`) through `FilterTabs`, which renders the ui-kit `FilterChips`: toggle buttons carrying `aria-pressed` inside a `role="group"` named by `filterLabels.groupAriaLabel` (default `"Filter chats"`). There is no `tablist` and no `aria-selected`. Active tab state is internal `useState<FilterTab>` (default: `FilterTab.All`). Items are filtered by `item.source === tab` (or all when `FilterTab.All`). Filtering combines with search. Labels via `labels.filterLabels: FilterLabels`.

#### Scenario: Active tab is marked aria-pressed

- **WHEN** "My chats" tab is selected
- **THEN** that chip has `aria-pressed="true"` and the others have `aria-pressed="false"`

#### Scenario: Selecting a tab filters by source

- **WHEN** the user clicks the "Shared" tab
- **THEN** only conversations with `source === FilterTab.Shared` are shown

---

### Requirement: `hiddenSources` fully excludes matching conversations, not just their tab

`ConversationPanel` SHALL accept an optional `hiddenSources?: FilterTab[]` prop. When non-empty, any conversation whose `source` is included in `hiddenSources` SHALL be dropped before tab filtering, search filtering, and grouping — so it never appears under any tab (including `All`), never contributes to a group heading (e.g. "Organization"), and is excluded from drag-and-drop's allowed-groups computation. The corresponding tab pill(s) in `FilterTabs` SHALL also be omitted from the row entirely. This differs from `isFilterTabsHidden`, which only hides the tab row while every source's conversations remain visible under `All`.

`FilterTabs` (the tab-row sub-component) accepts the same `hiddenSources?: FilterTab[]` prop and filters its rendered tabs by it; `ConversationPanel` forwards its own `hiddenSources` prop unchanged.

#### Scenario: A conversation with a hidden source is absent everywhere

- **GIVEN** `hiddenSources={[FilterTab.Organization]}` and a conversation with `source: FilterTab.Organization`
- **WHEN** the panel renders with the `All` tab active
- **THEN** that conversation is not shown, and no "Organization" group heading appears

#### Scenario: The hidden source's tab pill is omitted

- **GIVEN** `hiddenSources={[FilterTab.Organization]}`
- **WHEN** the filter tab row renders
- **THEN** the "Organization" pill is not rendered, while the other tabs render normally

#### Scenario: hiddenSources absent or empty changes nothing

- **WHEN** `hiddenSources` is omitted or `[]`
- **THEN** all four tabs render and every source's conversations are shown exactly as before this prop existed

---

### Requirement: Panel rows expose per-item actions (pin, rename, delete, share)

`ConversationPanel` SHALL accept `getActions?: (item: ConversationItem) => DropdownItem[]`, with the trigger's accessible name from `labels.actionsLabel` (English default: `"More actions"`). When `getActions` returns a non-empty array for a row, an ellipsis trigger button is rendered on that row; activating it opens a dropdown built from the returned `DropdownItem[]`. When `getActions` is omitted or returns an empty array, no trigger is rendered.

Row-level actions are wired in `ConversationPanelView` where `ConversationsContext` supplies the mutation methods.

For owned, non-readonly conversations (`isReadonly: false`, `sharedWithMe: false`, `publishedWithMe: false`), `getActions` SHALL return, in order: `pin`/`unpin`, `rename`, `duplicate`, export (unless conversation export is hidden), `share` (only when `OverlayFeature.ConversationsSharing` is enabled; opens `ShareConversationPopoverContainer`), `publish` (when publishing is enabled and the conversation has no published folders) or `unpublish` (when publishing is enabled and it has published folders), `revoke-access` (when sharing is enabled and revoke is visible for the conversation), `select` ("Select"; turns select mode on with this row picked, and only for a row in the list the section selects from), and `delete`.

Readonly conversations (readonly, shared-with-me, or published-with-me) SHALL receive `pin`/`unpin`, `duplicate`, and export (unless hidden), and `select`; a shared-with-me row also gets `unshare` ("Remove from my list"). No `share` action is added for them.

#### Scenario: Row actions trigger renders when getActions returns items

- **WHEN** `getActions` returns a non-empty array for a row
- **THEN** an actions trigger button is visible on that row

#### Scenario: No trigger when getActions returns empty array

- **WHEN** `getActions` returns `[]` for a row
- **THEN** no actions trigger button is rendered for that row

#### Scenario: Owned conversation's action menu includes Share

- **GIVEN** a conversation row where `isReadonly`, `sharedWithMe`, and `publishedWithMe` are all `false`
- **WHEN** the row's actions trigger is activated
- **AND** `OverlayFeature.ConversationsSharing` is enabled
- **THEN** the dropdown includes a "Share" item alongside pin, rename, duplicate, and delete

#### Scenario: Readonly conversation's action menu excludes Share

- **GIVEN** a conversation row where `sharedWithMe` is `true`
- **WHEN** the row's actions trigger is activated
- **THEN** the dropdown includes pin/unpin, duplicate, export (unless hidden), "Select" and "Remove from my list"; no "Share" item is present

#### Scenario: Selecting Share opens the share popover

- **GIVEN** an owned conversation row's action dropdown is open
- **WHEN** the "Share" item is clicked
- **THEN** `ShareConversationPopoverContainer` is rendered for that conversation

---

#### Scenario: Select mode entry in the row menu

- **GIVEN** a conversation row in the list the section selects from
- **WHEN** the row's actions trigger is activated
- **THEN** the dropdown includes a "Select" item above "Delete" (or above "Remove from my list" on a shared-with-me row), for an owned row and for a read-only row alike

### Requirement: Panel is responsive — persistent on desktop, drawer on mobile

`ConversationPanel` SHALL render the same markup regardless of viewport, and the host decides how it is placed:
- **Persistent:** a host that mounts it in a desktop layout gets a `w-[324px]` panel that pushes `<main>` via flex row.
- **Drawer:** a host that passes `className="fixed inset-y-0 start-0 z-50"`, `isOverlay` and `onToggle` gets a panel that slides over the content instead of collapsing its width beside it, with a close button inside the panel header and the host managing `isOpen`.

`apps/chat` mounts no `ConversationPanel` at any width (see `navigation-sidebar`): `ConversationPanelView` renders `ConversationListSection` inside the sidebar, which is a column on desktop and a drawer on mobile.

Mobile close is handled exclusively via the close button inside the panel header (via `onToggle` → `SidebarPanel.onClose`). There is no backdrop overlay.

#### Scenario: Desktop renders a persistent panel

- **WHEN** a host mounts `ConversationPanel` in a desktop layout
- **THEN** the panel occupies a persistent `w-[324px]` column beside `<main>` and renders no close button

#### Scenario: Mobile renders a closable drawer

- **WHEN** a host renders `ConversationPanel` as a drawer and the panel is open
- **THEN** the panel is positioned with `fixed inset-y-0 start-0 z-50` as an overlay drawer and its header carries a close button
- **AND** no backdrop overlay is rendered

#### Scenario: The app renders no desktop panel

- **WHEN** `apps/chat` is rendered at any width
- **THEN** no `ConversationPanel` renders, and the conversation list renders inside the sidebar

### Requirement: `ConversationPanel` has unit tests

Tests SHALL be in `libs/conversation-panel/src/components/ConversationPanel/tests/ConversationPanel.spec.tsx` covering: rendering items, active item marking, empty state, aria-hidden, new-chat callback, search filtering, filter tab switching, section collapse/expand.

#### Scenario: Tests cover core interactions

- **WHEN** the `ConversationPanel` test suite runs
- **THEN** all scenarios above have corresponding test cases and pass

---

### Requirement: `ConversationItem` exposes `iconTooltip` for the deployment icon tooltip

`ConversationItem` SHALL include an optional `iconTooltip?: string` field. When present, `ConversationRow` SHALL forward it as the `tooltip` prop of `DeploymentIcon`. When absent, no tooltip is rendered on the icon.

#### Scenario: iconTooltip field is accepted without TypeScript error

- **WHEN** a `ConversationItem` object is constructed with `iconTooltip: "My Agent"`
- **THEN** TypeScript resolves the type without error

---

### Requirement: `getModelIdFromConversationId` correctly extracts the deployment ID from multi-segment and slash-containing conversation IDs

`libs/chat-hooks/src/conversation/get-model-id-from-conversation-id.ts` SHALL export `getModelIdFromConversationId(id: string): string | undefined`. It is called from `useConversationPanelItems`.

The backend encodes each `/`-separated segment of the conversation path individually with `encodeURIComponent` (`encodeDialResourcePath`). This means **both** the deployment ID and the conversation title can introduce extra URL path segments:

- Deployment `anthropic/claude-3`, title `My chat`
  → `conversations/bucket/anthropic/claude-3__My%20chat`
- Deployment `uuid`, title `report 6/2/2026` (title contains slashes)
  → `conversations/bucket/uuid__report%206/2/2026`

DIAL Scheduler additionally writes scheduled-task conversations under the reserved `conversations/{bucket}/.scheduler/{scheduleId}/{filename}` path shape (matching `apps/chat-api/src/conversations/utils/parse-scheduled-task-conversation-path.ts`'s `SCHEDULER_SEGMENT = '.scheduler'`). When the segment immediately after the bucket is the literal string `.scheduler`, the function MUST treat that segment and the one immediately following it (the schedule id) as a reserved path prefix and skip both before extracting the deployment id from the remaining segments — they are never part of the deployment id.

The function MUST scan the remaining segments (after skipping bucket, and after skipping the `.scheduler`/scheduleId pair when present) **left-to-right** and stop at the **first** segment (after URL-decoding) that contains `__`. Segments before that one form the deployment ID path prefix. The part of the separator segment before `__` is the final piece of the deployment ID — except for a versioned application: when the prefix segment two places before the separator segment is `applications` and the part after the first `__` is a version (dot-separated numeric parts, optionally followed by `-`/`+` metadata), the `__{version}` suffix is kept as part of the final piece. Segments after the separator segment are part of the title and MUST be ignored.

The function MUST return `undefined` when:
- The input has fewer than 3 `/`-separated segments.
- No segment (after any `.scheduler` prefix skip) contains `__`.

Note: outside the specifically-reserved `.scheduler/{scheduleId}` prefix, this function cannot reliably distinguish a real, user-created conversation folder from a genuine multi-segment deployment id — both appear as plain `/`-separated path segments once encoded into the resource path, and no other reserved marker exists to disambiguate them. Consumers of this function's return value MUST NOT assume the result is always a valid deployment id (see the `ConversationPanelView` icon-tooltip fallback requirement below). To resolve a deployment from a conversation id, consumers SHALL use `getModelIdCandidatesFromConversationId` (every `/`-separated suffix of the extracted id, longest first) or `findDeploymentForConversationId(deployments, id)`, which returns the first candidate matched by `findDeploymentByIdOrReference` — so `conversations/bucket/qa-run/gpt-4o__title__uuid` resolves to the `gpt-4o` deployment, while a genuine multi-segment id such as `anthropic/claude-3` still wins over its own `claude-3` suffix.

#### Scenario: Simple single-segment deployment

- **WHEN** `getModelIdFromConversationId('conversations/bucket/gpt-4__My%20chat')` is called
- **THEN** it returns `'gpt-4'`

#### Scenario: Multi-segment deployment ID

- **WHEN** `getModelIdFromConversationId('conversations/bucket/anthropic/claude-3__My%20chat')` is called
- **THEN** it returns `'anthropic/claude-3'`

#### Scenario: Title containing slashes

- **WHEN** `getModelIdFromConversationId('conversations/bucket/gpt-4__report%206/2/2026')` is called
- **THEN** it returns `'gpt-4'`

#### Scenario: Multi-segment deployment AND title with slashes

- **WHEN** `getModelIdFromConversationId('conversations/bucket/anthropic/claude-3__report%206/2/2026')` is called
- **THEN** it returns `'anthropic/claude-3'`

#### Scenario: No `__` separator → returns undefined

- **WHEN** `getModelIdFromConversationId('conversations/bucket/gpt-4-no-title')` is called
- **THEN** it returns `undefined`

#### Scenario: Fewer than 3 segments → returns undefined

- **WHEN** `getModelIdFromConversationId('bucket/gpt-4__title')` is called
- **THEN** it returns `undefined`

#### Scenario: Versioned application keeps its version suffix

- **WHEN** `getModelIdFromConversationId('conversations/bucket/applications/app-bucket/my-app__1.0__title')` is called
- **THEN** it returns `'applications/app-bucket/my-app__1.0'`

#### Scenario: Numeric title of a model conversation is not treated as a version

- **WHEN** `getModelIdFromConversationId('conversations/bucket/gpt-4__18')` is called
- **THEN** it returns `'gpt-4'`

#### Scenario: Scheduled-task conversation strips the .scheduler/{scheduleId} prefix

- **WHEN** `getModelIdFromConversationId('conversations/bucket/.scheduler/64bd658b-4258-46bd-b19e-afd9e0f3f254/gemini-3.1-flash-lite__title__run-id')` is called
- **THEN** it returns `'gemini-3.1-flash-lite'`, not `'.scheduler/64bd658b-4258-46bd-b19e-afd9e0f3f254/gemini-3.1-flash-lite'`

#### Scenario: Scheduled-task conversation with a multi-segment deployment id strips the prefix

- **WHEN** `getModelIdFromConversationId('conversations/bucket/.scheduler/schedule-id/anthropic/claude-3__title__run-id')` is called
- **THEN** it returns `'anthropic/claude-3'`

---

### Requirement: `ConversationPage` uses `model.id` as fallback when `assistantModelId` is absent

`apps/chat/src/pages/Conversation/Conversation.tsx` SHALL pass `initialModelId` to `ConversationView` as:

```ts
initialModelId={conversation.assistantModelId || conversation.model.id}
```

The `Conversation` type declares `assistantModelId: string`, but conversations created externally or by older versions of the application may omit the field at runtime. Without a fallback, messages that have no own `deploymentId` would have no effective deployment ID and therefore no icon in the message bubbles, while the dropdown and sidebar correctly display an icon. The `model.id` fallback MUST mirror the same fallback already used when calling `restoreSelectedItemId` from `loadConversation`.

#### Scenario: Icons shown in message bubbles when assistantModelId is absent

- **WHEN** a conversation's JSON has `model.id = 'gpt-4'` but no `assistantModelId` field
- **AND** the conversation messages have no individual `deploymentId` set
- **THEN** message bubbles resolve icons using `'gpt-4'` as the effective deployment ID
- **AND** the icon is consistent with the dropdown and conversation panel

#### Scenario: assistantModelId takes precedence when present

- **WHEN** a conversation has both `model.id = 'gpt-4'` and `assistantModelId = 'anthropic/claude-3'`
- **THEN** `initialModelId` is `'anthropic/claude-3'` (the `assistantModelId` wins)

---

### Requirement: Conversations can be reordered and pinned/unpinned via drag-and-drop

`ConversationPanel` SHALL support native HTML5 drag-and-drop on conversation rows. Dragging is enabled only within the virtualised list (rows rendered by react-window); drag state is held in `ConversationPanel` so it survives virtual row recycling.

`ConversationPanelProps` SHALL accept an optional `onMoveConversation?: (move: ConversationMove) => void` callback. `ConversationMove` is exported from `@epam/ai-dial-conversation-panel` and contains:

```ts
interface ConversationMove {
  draggedId: string;
  targetGroupKey: FilterTab;             // which group the item was dropped into
  afterId: string | null;               // item to insert after; null = top of group
}
```

`targetGroupKey` uses `FilterTab` from `@epam/ai-dial-chat-shared` (`Pinned`, `MyChats`, `Shared`, `Organization`); the lib exports no separate group-key type.

**Drop rules enforced by the lib:**

| Drag source → Drop target | Allowed? |
|---|---|
| Any group → same group | ✅ (reorder) |
| MyChats / Shared / Organization → Pinned | ✅ (pin) |
| Pinned → source group (item.source matches) | ✅ (unpin) |
| Pinned → non-matching group | ❌ |
| MyChats ↔ Organization / Shared | ❌ |

The lib enforces rules via `computeAllowedDropGroups` (computed at drag start); invalid targets receive `cursor-not-allowed` and no ring.

**Visual feedback:**

- Dragged row: `opacity-50 cursor-grabbing`
- Valid drop target (item row or Pinned header): `ring-1 ring-inset ring-accent-secondary`
- Invalid drop target (drag is active, drop not allowed): `cursor-not-allowed`

**Pinned group header as drop zone:** The Pinned section header is also a valid drop target. Dropping onto it is equivalent to inserting at the top of the Pinned list (`afterId: null`).

**App wiring (`ConversationPanelView`):** `onMoveConversation` is wired to:
- `targetGroupKey === Pinned` → call `pinConversation(contextId, true)`
- Item is currently pinned and `targetGroupKey !== Pinned` → call `pinConversation(contextId, false)`
- Same-group reorder → no-op (no reorder persistence API in this iteration)

#### Scenario: Dragging a My Chats conversation to the Pinned section pins it

- **WHEN** the user drags a My Chats conversation and drops it onto the Pinned section header
- **THEN** `onMoveConversation` is called with `targetGroupKey: FilterTab.Pinned` and `afterId: null`
- **AND** the app calls `pinConversation(contextId, true)`

#### Scenario: Dragging a pinned conversation to My Chats unpins it

- **WHEN** the user drags a pinned conversation (with `source: MyChats`) and drops it onto a My Chats row
- **THEN** `onMoveConversation` is called with `targetGroupKey: FilterTab.MyChats`
- **AND** the app calls `pinConversation(contextId, false)`

#### Scenario: Cross-category drop is blocked

- **WHEN** the user drags a My Chats conversation over an Organization row
- **THEN** the Organization row shows `cursor-not-allowed` and no highlight ring
- **AND** releasing the mouse produces no `onMoveConversation` call

#### Scenario: Dragged row is visually dimmed

- **WHEN** the user starts dragging a conversation row
- **THEN** that row renders with `opacity-50`

#### Scenario: Valid drop target is highlighted

- **WHEN** the user drags a conversation over a row in the same group
- **THEN** that row shows a highlight ring (`ring-1 ring-inset ring-accent-secondary`)

---

### Requirement: A success notification is shown after a conversation row is deleted

After `deleteConversation` resolves successfully, `ConversationPanelView` SHALL show a success notification with a localized title and message confirming the deletion. No success notification is shown when the deletion fails — only the inline error state is set.

#### Scenario: Success notification shown after successful deletion

- **WHEN** the user confirms deletion and the API call succeeds
- **THEN** a success notification appears with the localized title and delete-success message

#### Scenario: No success notification on deletion failure

- **WHEN** the API call throws
- **THEN** no success notification is shown and the inline delete error state is set instead

---

### Requirement: A conversation the backend no longer has leaves the panel

A conversation can disappear upstream while the panel still lists it — most commonly because deleting its last message deleted the conversation itself (see `chat-hooks-conversation-handlers`), but also when another tab or session removed it. Such a row is unusable: opening it fails and deleting it fails, so it SHALL NOT be left in the list.

`ConversationsContext` SHALL therefore expose `removeConversationFromList(id)`,
which drops a conversation from the local list without issuing a delete
request, matching ids with the same encoding-safe comparison the panel uses.
The conversation view SHALL call it both from `useConversationHandlers`'
`onConversationDeleted` and when loading a conversation fails with a
not-found error.

`deleteConversation` SHALL treat a not-found response as success: the row
stays removed and no error is raised, mirroring the bulk deletion endpoint's
already-absent accounting. Any other failure SHALL still restore the row and
rethrow. Both removal paths SHALL match ids with `conversationIdsMatch`, so a
differently-encoded id clears the same row either way.

Reporting an already-absent deletion as success is deliberate: every consumer
of a resolved `deleteConversation` — the panel's and header menu's
`notifyOperationSuccess`, `useConversationListBridge`, the overlay bridge —
then reports the deletion as done. From the user's side that is accurate: the
conversation they asked to delete is gone. Distinguishing "was already gone"
would raise a failure or a caveat for an outcome the user asked for and got.

#### Scenario: Deleting the last message removes the row

- **WHEN** the user deletes the only message pair of the open conversation, which deletes the conversation itself
- **THEN** the conversation is removed from the panel list and the view navigates to `ROUTES.Root`

#### Scenario: Opening a conversation the backend no longer has removes the row

- **WHEN** loading a conversation fails with a not-found error
- **THEN** the conversation is removed from the panel list in addition to the existing error notification and navigation to `ROUTES.Root`

#### Scenario: Deleting an already-absent conversation succeeds

- **WHEN** the user confirms deletion of a row whose conversation the backend no longer has
- **THEN** the delete resolves successfully, the row stays removed, no inline delete error is shown, and the caller's usual deletion-success notification is raised

#### Scenario: A differently-encoded id clears the same row

- **WHEN** `deleteConversation` is called with an id whose encoding differs from the listed id (e.g. `folder%2Fchat%20one` for `folder/chat one`)
- **THEN** that row is the one removed from the list

#### Scenario: Any other delete failure still restores the row

- **WHEN** the delete request fails with anything other than a not-found response
- **THEN** the row is restored to the list and the error is rethrown for the inline error state

---

### Requirement: Deleting the active conversation from the panel row navigates to root

When the user confirms single-row deletion of the conversation currently open in the conversation view, `ConversationPanelView` SHALL navigate to `ROUTES.Root` after the deletion succeeds.

The comparison between the deleted conversation ID and `activeConversationId` MUST be encoding-safe: apply `decodeURIComponent` to the normalized deleted ID before comparing, with a try/catch fallback to the raw normalized form (matching the decoding applied to `activeConversationId` in `apps/chat/src/app/app.tsx`).

Navigation MUST occur regardless of whether the conversation is owned, shared, or published — the deletion request was explicit and the view is no longer valid.

#### Scenario: navigates to root after deleting the active conversation

- **WHEN** the user deletes the conversation whose ID matches `activeConversationId`
- **THEN** `navigate(ROUTES.Root)` is called after the deletion API call succeeds

#### Scenario: no navigation when deleting a non-active conversation

- **WHEN** the user deletes a conversation whose ID does NOT match `activeConversationId`
- **THEN** `navigate` is NOT called

#### Scenario: encoding-safe comparison navigates correctly for percent-encoded IDs

- **WHEN** the API returns an ID such as `conversations/bucket/gpt-4__My%20Chat.json` (percent-encoded)
- **AND** `activeConversationId` holds the decoded form `bucket/gpt-4__My Chat.json`
- **WHEN** the user deletes that conversation
- **THEN** `navigate(ROUTES.Root)` is called (the percent-encoded and decoded forms are recognized as equal)

---

### Requirement: Unread scheduler-created conversations show an unread dot in the history panel

`ConversationItem` (exported from `@epam/ai-dial-conversation-panel`) SHALL include one optional presentational field: `isUnread?: boolean`. The lib carries no knowledge of scheduler ids, bucket storage, or API shapes — this is a plain display prop, following the same pattern as the existing `leadingIcon`/`iconTooltip` fields.

When `isUnread` is `true`, `ConversationRow` SHALL:

1. render a `7.11px` round dot centered in a 24×24 container at the **trailing edge** of the row, after the title, using the design system's accent/notification color (`--cp-unread-dot`, overridable via `ConversationColors.unreadDot`, default `--text-accent`);
2. render the title with the `dial-small-semi-text` typography class (600 weight, 14/24) instead of `itemTitleClassName`. The weight change SHALL NOT change the row height.

When `isUnread` is `false` or omitted, no dot renders, the title keeps its normal weight, and the leading slot no longer reserves any space for an indicator (the former 12×12 pre-avatar slot is removed). The dot is decorative status, not a control — it has no click handler and is not a link.

**Row layout.** When both the unread dot and the overflow-actions trigger are present, `ConversationRow` SHALL adjust end padding (mirroring the existing `getButtonPaddingEnd` pattern) so the title truncates with an ellipsis and neither the dot nor the trigger overlaps it. In the hover, focus-within, and open-menu states where the actions trigger appears, the dot SHALL be visually hidden so the trigger takes its trailing spot; the `sr-only` unread label SHALL stay in the accessibility tree in every state.

**Accessible name.** Since AAA requires status to not be conveyed by color or weight alone, the dot wrapper SHALL carry a visually-hidden (`sr-only`) label (i18n key `conversationPanel.unreadIndicatorLabel`, English default: `"Unread"`) so screen reader users hear the unread state; the visible dot element itself SHALL be `aria-hidden`. The dot color's contrast against the row background (default, hover, active) SHALL be at least 3:1 (non-text UI component).

**App wiring (`ConversationPanelView` in `apps/chat`).** The app maps `ConversationListItemDto.isUnread` to `ConversationItem.isUnread` for scheduled-task items through `resolveTaskPresentation`, and for regular chats directly while mapping panel items (a regular chat stays a chat row; it never gains the task icon). The app SHALL NOT pass `isUnread: true` for the active conversation: a row is never unread while it is the open chat, so watching a chat that is generating shows no dot, and the dot appears as soon as the user navigates away from a chat whose answer they have not seen.

**Mark-as-viewed on open.** When the user opens (clicks, or middle-clicks to open in a new tab) a row whose item has `isUnread: true`, a scheduled-task run is marked viewed through the panel's active-conversation sync, and a regular chat is marked viewed by the conversation page once it has loaded and no generation is running (see `regular-conversation-read-state`). For either kind, the app SHALL optimistically clear the row's unread state in local state and call the mark-viewed action (`ConversationsContext.markConversationViewed(id)`, which calls `PATCH /api/v1/conversations/viewed?path=<path>`). If the call fails, the app SHALL roll back the local state to `isUnread: true` (same optimistic-update-with-rollback pattern already used for pinning). Opening a conversation directly via URL navigation or from a task's History (not via a history panel row click) SHALL also trigger the same mark-viewed call once the conversation is confirmed loaded — this relies on the context's full, uncollapsed list (see `scheduled-task-conversation-grouping`).

**RTL.** The dot SHALL be positioned with logical properties (`ms-*`/`me-*`, `end-*`) so it stays at the trailing edge in both LTR and RTL — the visual left side in RTL.

**i18n.** `conversationPanel.unreadIndicatorLabel` (value `"Unread"`) remains in `apps/chat/src/i18n/locales/en.json` and the `ConversationPanelI18nKeys` type.

#### Scenario: Unread row shows a trailing dot and a heavier title

- **GIVEN** a `ConversationItem` with `isUnread: true`
- **WHEN** `ConversationRow` renders that item
- **THEN** a dot renders after the title at the row's trailing edge, the title uses the heavier weight, and an accessible "Unread" label is present

#### Scenario: Read or non-scheduler row shows no dot and normal weight

- **GIVEN** a `ConversationItem` with `isUnread` omitted or `false`
- **WHEN** `ConversationRow` renders that item
- **THEN** no dot renders, the title uses the normal weight, and no space is reserved before the leading icon

#### Scenario: Opening an unread task conversation clears the unread state optimistically

- **GIVEN** a history panel row with `isUnread: true` for a scheduler-created conversation
- **WHEN** the user clicks the row to open it
- **THEN** the dot and heavier weight disappear immediately (before the network call resolves) and `PATCH /api/v1/conversations/viewed?path=<path>` is called for that conversation

#### Scenario: Failed mark-viewed call restores the unread state

- **GIVEN** the user opens an unread task conversation and the optimistic clear has been applied
- **WHEN** the `PATCH /api/v1/conversations/viewed` call fails
- **THEN** the row's dot and heavier title weight are restored (rolled back to `isUnread: true`)

#### Scenario: Open conversation never shows the dot

- **GIVEN** a regular chat that is unread in the list and is the active conversation
- **WHEN** the panel renders its row
- **THEN** no dot renders and the title keeps its normal weight

#### Scenario: Leaving a generating chat shows the dot

- **GIVEN** the user sent a message and the answer is still generating
- **WHEN** the user navigates to another page
- **THEN** the chat's row shows the dot immediately, and it stays until the chat is opened again

#### Scenario: Dot is decorative and has no click handler

- **GIVEN** a row with the unread dot rendered
- **WHEN** the user clicks directly on the dot
- **THEN** the row's normal `onSelectConversation` behavior for the row click still applies

#### Scenario: Dot and actions trigger do not overlap the title

- **GIVEN** a row with `isUnread: true` and a non-empty `getActions` result, and a long title
- **WHEN** the row renders and is hovered
- **THEN** the title truncates with an ellipsis and neither the dot nor the trigger overlaps it

#### Scenario: Dot stays at the trailing edge in RTL

- **GIVEN** `dir="rtl"` is set on an ancestor element
- **WHEN** a row with `isUnread: true` renders
- **THEN** the dot appears at the visual end of the row (left side in RTL)

### Requirement: A conversation row can carry a host-supplied leading icon

`ConversationItem` (exported from `@epam/ai-dial-conversation-panel`) SHALL include an optional presentational field `leadingIcon?: ReactNode`. When it is set, `ConversationRow` SHALL render it in the leading slot **instead of** the deployment avatar (`iconUrl`/`isIconLoading`/`iconTooltip` are then ignored for that row). When it is omitted, the row renders the deployment avatar exactly as today. The lib carries no knowledge of what the icon means — it has no schedule, task, or feature-flag concept; the host decides which items get an icon and which icon.

The leading slot SHALL keep the avatar's footprint (same box size and alignment) so titles of icon rows and avatar rows stay aligned.

**App wiring (`ConversationPanelView` in `apps/chat`).** For every item with `isScheduledTask === true`, the app SHALL supply its existing `ScheduledTasksIcon` (the same glyph as the Scheduled tasks navigation entry) at 16px with `stroke={DIAL_KIT_ICON_STROKE}`, `aria-hidden`, colored `var(--text-visual-blue, #1189C8)`, inside a 24×24 box with 4px padding, 8px corner radius, and `var(--bg-visual-blue, #D6EDF9)` background. The icon is supplied through `useConversationPanelItems`'s `resolveTaskPresentation` resolver (see `chat-hooks-conversation-panel-controller`). Like the former TASK badge, it is shown regardless of the `scheduledTasksEnabled` flag.

**a11y.** The icon is decorative: the row's accessible name remains the conversation title. The lib SHALL NOT add a tooltip or accessible name for a `leadingIcon`.

**RTL.** The leading slot uses the existing logical layout of the row; the icon itself SHALL NOT be mirrored (a clock/task glyph has no inherent direction).

**i18n.** None — the icon has no text.

#### Scenario: Row with a leading icon replaces the avatar

- **GIVEN** a `ConversationItem` with `leadingIcon` set and `iconUrl` set
- **WHEN** `ConversationRow` renders it
- **THEN** the leading icon is rendered and the deployment avatar is not

#### Scenario: Row without a leading icon is unchanged

- **GIVEN** a `ConversationItem` with `leadingIcon` omitted
- **WHEN** `ConversationRow` renders it
- **THEN** the deployment avatar (or its loading skeleton) renders exactly as before

#### Scenario: Task conversation shows the task icon

- **GIVEN** a list item with `isScheduledTask: true`
- **WHEN** the history panel renders it
- **THEN** its row shows the task icon with `aria-hidden="true"` and no TASK pill

#### Scenario: Title alignment holds between icon and avatar rows

- **WHEN** a task row and an ordinary row render one above the other
- **THEN** both titles start at the same inline offset

### Requirement: The host keeps conversation panel props referentially stable

The host SHALL pass props to both memoized panel components that keep the same reference across renders unless their inputs change. The components are the app's `ConversationPanelView` (`apps/chat/src/components/ConversationPanel/ConversationPanelView.tsx`, exported as `memo(ConversationPanelView)`) and the `ConversationPanel` from `libs/conversation-panel`, which is itself wrapped in `memo`. In particular:

- `App` (`apps/chat/src/app/app.tsx`) SHALL pass `onRequestedFilterChange` as a `useCallback`-stabilized function, not an inline arrow;
- `ConversationPanelView` SHALL pass `labels` as a `useMemo`-stabilized object, keyed on the translation function and the already-memoized label parts;
- `ConversationPanelView` SHALL pass `headerActions` as a `useMemo`-stabilized element, keyed on the inputs it closes over.

A re-render of `App` whose panel-relevant inputs are unchanged (for example, a sources-sidebar context update during an SSE stream) SHALL NOT re-render `ConversationPanelView`. A re-render of `ConversationPanelView` whose `ConversationPanel` inputs are unchanged SHALL NOT re-render `ConversationPanel`.

The lib's public API does not change. No lib code changes, and host knowledge stays in the app. This adds no user-visible string, RTL behavior, accessibility semantic, feature flag or telemetry.

#### Scenario: App re-render with unchanged panel inputs

- **GIVEN** `App` is rendered on a conversation route with the panel open
- **WHEN** `App` re-renders because an unrelated context value changes (for example, `SourcesSidebarContext.messages`)
- **THEN** `ConversationPanelView` does not re-render

#### Scenario: Panel view re-render with unchanged lib inputs

- **GIVEN** `ConversationPanelView` is rendered
- **WHEN** it re-renders without a change in `conversations`, `isLoading`, `isOpen`, the active conversation, translations, or any callback it forwards
- **THEN** the lib's `ConversationPanel` does not re-render

#### Scenario: Changing an input still propagates

- **WHEN** the active conversation id passed to `ConversationPanelView` changes
- **THEN** `ConversationPanelView` and `ConversationPanel` re-render and the new row is marked active

### Requirement: Changing the active conversation re-renders only the affected rows

In `libs/conversation-panel`, `ConversationRow` SHALL be wrapped in `React.memo`. Row-level inputs SHALL be referentially stable across a change of `activeConversationId` for every row whose own state did not change. In particular:

- each row receives `isActive` as a boolean, not the active id;
- `DeploymentIcon`'s `labels` and `styles` SHALL NOT be fresh object literals when their inputs are unchanged;
- the row's action items SHALL be computed with `useMemo` keyed on `getActions` and `item`, so they are built only when the row renders with a changed item or a changed `getActions`.

With a stable `conversations` array and a stable `getActions` from the host, a change of `activeConversationId` SHALL re-render only two `ConversationRow`s: the row that loses the active state and the row that gains it. react-window may still re-render its row wrappers; the row bodies are what this requirement limits.

The host SHALL keep `getActions` stable across navigation. `ConversationPanelView` reads the active conversation id inside `getActions` through a ref updated on each render, so the id is not a `useCallback` dependency.

The virtual list SHALL overscan `max(5, ceil(viewportRows / 2))` rows on each side, where `viewportRows = ceil(listHeight / ITEM_ROW_HEIGHT)`. This replaces the previous two viewports per side.

Existing row behavior is unchanged:

- the action trigger renders only when `getActions` returns a non-empty array;
- menu content still updates while the menu is open when the host's `getActions` identity changes, for example when a revoke-count or publish-history lookup lands;
- `aria-current="page"` on the active row, the unread dot rules, drag-and-drop and `href` behavior stay as they are.

The public API is unchanged: no prop is added, removed or retyped. This adds no user-visible string, RTL or accessibility change, feature flag or telemetry.

#### Scenario: Navigation re-renders only the old and new active rows

- **GIVEN** a panel rendering rows A, B and C with A active, a stable `conversations` array and a stable `getActions`
- **WHEN** `activeConversationId` changes from A to B
- **THEN** only the `ConversationRow`s for A and B re-render, and C does not

#### Scenario: Action items are not rebuilt for a row that does not re-render

- **GIVEN** a stable `getActions` spy and the panel from the previous scenario
- **WHEN** `activeConversationId` changes from A to B
- **THEN** `getActions` is not called for C

#### Scenario: Open menu still refreshes when the host's actions change

- **GIVEN** a row whose action menu is open
- **WHEN** the host passes a new `getActions` that returns a different list for that item
- **THEN** the open menu shows the new list

#### Scenario: A row without actions renders no trigger

- **WHEN** `getActions` returns `[]` for an item
- **THEN** that row renders no action trigger

### Requirement: `ConversationList` renders the grouped list without the panel chrome

`ConversationList` SHALL render the virtualized, grouped, collapsible conversation list. It SHALL keep:
- the Pinned / My chats / Shared / Organization grouping;
- `hiddenSources` exclusion;
- drag-and-drop moves reported through `onMoveConversation`;
- per-row actions;
- the active-row `aria-current="page"` and scroll-into-view;
- search highlighting;
- the loading skeleton, empty and no-results states;
- the polite live region announcing them.

It SHALL NOT render a header, a New chat button, a search field or filter chips. Search text and the active filter SHALL arrive as controlled `searchQuery` and `activeFilter` props.

`ConversationPanel` SHALL render through `ConversationList`, with no change to its props, its rendered output, its `dial-cp-*` classes, or the behaviour asserted by its existing tests.

The root element SHALL carry the public class `dial-cp-list` and merge the host's `className`.

#### Scenario: Controlled filtering

- **WHEN** `ConversationList` renders with `activeFilter={FilterTab.Shared}` and `searchQuery="plot"`
- **THEN** only shared conversations whose title matches "plot" are listed, with the match highlighted

#### Scenario: ConversationPanel output is unchanged

- **WHEN** the existing `ConversationPanel` test suite runs after the extraction
- **THEN** every test passes without modification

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

### Requirement: Progressive conversation titles

The app SHALL render the metadata list before resolving pending display titles. `ConversationsContext` in `apps/chat/src/context/ConversationsContext.tsx` SHALL own history state, and `useConversationTitleEnrichment` in `apps/chat/src/hooks/conversation/useConversationTitleEnrichment.ts` SHALL own snapshot-scoped attempts, title revisions and stream scheduling. No new global provider SHALL be introduced.

The hook SHALL consume the finite title stream through `apps/chat/src/server-api/conversations.api.ts`, merge successful titles by exact stable identity without changing ordering or pin/unread state, and stop obsolete work when the list snapshot or authenticated identity changes or the provider unmounts. Valid title events SHALL be applied before unrelated slow reads finish, with rendering updates coalesced at most until the next animation frame or a 100 ms fallback timer. Deleted items SHALL not be recreated. Newer manual or opened-conversation titles, existing protection intervals, deletion tombstones and failed-delete rollback SHALL retain precedence over stale events.

Requests SHALL respect both ID-count and serialized-byte limits and run one stream at a time per attempt. A size boundary or progress-making budget terminal SHALL continue with unattempted IDs. Failed/missing item outcomes SHALL retain existing fallback titles and SHALL not retry in that attempt. A fatal error, malformed protocol, missing terminal event or connection failure SHALL stop the attempt, preserve valid delivered titles and settle progress without an automatic retry loop. A later list refresh SHALL allow unresolved titles to be retried. An initial pre-stream 404/405 SHALL select the existing 25-ID JSON path for the identity session; other failures SHALL NOT trigger that fallback.

The app adapter SHALL validate typed SSE frames across arbitrary UTF-8/network boundaries, CRLF and multi-line data, skip comments, cap each frame at 64 KiB, require truthful terminal counts, and cancel/release readers on exit. Non-requested or duplicate item IDs SHALL not mutate state. `isUpdatingTitles` SHALL describe active work, not whether every title was successfully resolved.

The shared panel SHALL receive only updating state, translated labels and optional host-agnostic viewport callbacks; API calls, auth, scheduling and lifecycle state SHALL remain in the app. The behavior SHALL be identical in the desktop sidebar and mobile drawer and SHALL preserve RTL layout, focus and existing search retention/highlighting. A polite status message using the existing `conversationPanel.updatingTitles` translation SHALL be available to assistive technology without hiding the list or announcing every incoming title. No new user-visible strings or feature flag SHALL be introduced.

#### Scenario: List is usable before titles finish

- **WHEN** a title read remains unresolved after metadata has loaded
- **THEN** conversations remain visible and interactive while independently resolved titles are applied and title progress is shown

#### Scenario: Changed identity or newer edit

- **WHEN** a prior stream delivers after the user changes identity, renames or deletes a conversation
- **THEN** it cannot overwrite the new identity's list, replace the newer title or restore the deleted row

#### Scenario: Background failure

- **WHEN** a stream fails after delivering some valid titles
- **THEN** existing rows and those valid titles remain usable, pending rendering updates are flushed, and progress settles without an infinite retry loop

#### Scenario: Frames span network chunks

- **WHEN** a UTF-8 character or event frame is split across reads, with comments and CRLF delimiters present
- **THEN** the adapter produces the intended typed events exactly once and ignores comment payloads

#### Scenario: Large history or budget continuation

- **WHEN** the history exceeds a request limit or a progress-making stream ends with a budget terminal
- **THEN** the next request contains remaining unattempted IDs only, and IDs with settled unavailable/error outcomes do not loop

#### Scenario: Older backend fallback is bounded

- **WHEN** the new endpoint returns HTTP 404/405 before opening SSE
- **THEN** the attempt uses the existing JSON title batches and remembers that capability result for the current identity session
- **AND** HTTP 401/403/5xx or mid-stream errors do not trigger an additional history-wide fallback

### Requirement: Search remains stable while titles are updated

While titles are pending, the panel SHALL distinguish a provisional empty search from a completed search with no results. An opened conversation that matched the active query SHALL remain visible through a background title correction until the query changes. Current titles SHALL still contribute new matches as they arrive. Highlighting SHALL continue to use the shared Highlight component.

#### Scenario: Opened match gets a new title

- **WHEN** an opened matching row receives a title that no longer contains the unchanged query
- **THEN** the row remains accessible in the current results

#### Scenario: Query changes after retention

- **WHEN** the user changes the search query
- **THEN** filtering is recalculated against current titles without retaining a match from the old query

### Requirement: Hovering a row's actions trigger keeps the row highlight

The ⋮ trigger of a conversation or project row is a sibling of the row's button, so the highlight SHALL follow the row (`li`), not the button. See all rows have no actions trigger. While the pointer is over a trigger:

- the row keeps the hover highlight (`--cp-item-hover`), except an active row or a row whose menu is open, which keep their active highlight (`--cp-item-active`);
- the trigger itself gets a round background (`--cp-trigger-bg`) and the accent icon color (`--cp-trigger-icon`), the same look it has while its menu is open.

#### Scenario: Hover the trigger

- **WHEN** the pointer moves from a row onto its ⋮ trigger
- **THEN** the row stays highlighted and the trigger shows its round background

### Requirement: Visible conversation IDs guide initial enrichment priority

`ConversationList` in `libs/conversation-panel/src/components/ConversationList/ConversationList.tsx` and its public `ConversationListSection`/`ConversationPanel` containers SHALL support optional `onVisibleConversationIdsChange(ids: string[]): void`. It SHALL report distinct conversation IDs in actual visible virtual-row order, excluding group headers and overscan-only rows, and report an empty set when no rows are visible. Stable callbacks and memoized ID sequences SHALL prevent notifications when the sequence is unchanged.

`ConversationPanelView` SHALL register each mounted view's IDs through the existing app context and clear its registration on hide/unmount. The app SHALL merge active registrations and order pending work with visible IDs first, then remaining metadata order. It SHALL allow at most one animation frame or 100 ms for initial viewport reporting, proceeding with normal history order when no report exists. It SHALL resample before each new stream request; scrolling alone SHALL NOT restart accepted work. The library SHALL contain no API, auth, route, context, cache, telemetry or feature-flag integration.

Hidden/collapsed/filtered-out conversations and older scheduled runs SHALL remain eligible for background enrichment so current search results can converge. Closing a mobile drawer SHALL clear viewport priority without discarding useful snapshot work. This callback SHALL introduce no directional layout or icon changes and SHALL work identically in LTR and RTL.

#### Scenario: Viewport contains pinned rows and group headers

- **WHEN** the virtual list reports a range containing group headers and pinned conversation rows
- **THEN** the callback reports the actual visible conversation IDs only and the app schedules their pending titles before background items

#### Scenario: Scroll changes the visible set

- **WHEN** the visible ID sequence changes during an active stream
- **THEN** the new sequence affects the next request's priority without aborting the current stream

#### Scenario: No visible match or closed drawer

- **WHEN** provisional search has no visible rows or the mobile drawer closes
- **THEN** the app continues bounded background enrichment and does not wait indefinitely for a viewport report

#### Scenario: Two views register priority

- **WHEN** two mounted views register visible IDs and one is hidden or unmounted
- **THEN** only that view's registration is removed and the other view's priority remains

### Requirement: The Pinned section renders host-supplied project trees

`ConversationList` and `ConversationListSection` SHALL accept an optional `pinnedProjects?: PinnedProjects` prop. `ConversationListSection` forwards it. `@epam/ai-dial-conversation-panel` SHALL export these types (`libs/conversation-panel/src/models/pinned-projects.ts`):

```ts
/** A pinned project and the chats the host chose to list under it. */
interface PinnedProjectGroup {
  /** Stable unique id. */
  id: string;
  /** Display name. */
  name: string;
  /** Browser-navigable URL of the project; when set, middle-click opens it in a new tab. */
  href?: string;
  /** Origin tab the project belongs to, for the Origin filter. Defaults to `FilterTab.MyChats`. */
  source?: FilterTab;
  /** The chats listed under the project, in display order. */
  conversations: ConversationItem[];
  /** Renders a See all row after `conversations`. */
  hasMore: boolean;
}

/** The project trees of the Pinned section and their callbacks. */
interface PinnedProjects {
  /** Projects in display order, rendered before the pinned conversations. */
  projects: PinnedProjectGroup[];
  /** Called when a project row is activated. */
  onSelectProject: (projectId: string) => void;
  /** Called when a nested chat row is activated. */
  onSelectConversation: (conversationId: string, projectId: string) => void;
  /** Called when a See all row is activated. */
  onSeeAll: (projectId: string) => void;
  /** Builds the ⋮ actions of a project row; no trigger renders when absent or empty. */
  getActions?: (project: PinnedProjectGroup) => DropdownItem[];
  /** Called when the ⋮ menu of a project row opens; receives the trigger button. */
  onActionMenuOpen?: (
    project: PinnedProjectGroup,
    trigger: HTMLButtonElement,
  ) => void;
  /** Id of the project the host currently shows; its row gets `aria-current="page"`. */
  activeProjectId?: string;
  /** Presentation of the chats nested under a project. Defaults to `ConversationRowVariant.Indicator`. */
  conversationRowVariant?: ConversationRowVariant;
}
```

**Rendering.** The lib SHALL NOT trim, sort or fetch: it renders exactly what the host passes. With `pinnedProjects` present, the Pinned group SHALL render each visible project, in order, before the pinned conversations, as these rows:

1. **Project row.** It has the project icon (default Tabler `IconBriefcase`, 16px glyph in the 24px slot, `aria-hidden`, `DIAL_KIT_ICON_STROKE`, in the `textSecondary` color), the name truncated through `Highlight`, and the ⋮ trigger when `getActions` returns items.
2. **One nested row per conversation.** By default it is an `Indicator` row (status point, title, `aria-current` when it matches `activeConversationId`) without a ⋮ trigger. With `conversationRowVariant: ConversationRowVariant.Avatar` it is the panel's own `Avatar` row instead — the deployment avatar or `leadingIcon`, the title, and the trailing unread dot — still without a ⋮ trigger or drag, and with the same indent and guide line.
3. **A See all row, when `hasMore` is set.** Its visible text is `labels.seeAllLabel` (default `'See all'`) in the `textSecondary` color, and its accessible name is `labels.seeAllAriaLabel(name)` (default `` `See all chats in ${name}` ``). It SHALL be navigation-only: activating it calls `onSeeAll(project.id)`, and it SHALL NOT render an actions trigger or menu even when `getActions` returns project actions. `getActions` and `onActionMenuOpen` apply only to the project row.

The Pinned header SHALL render when the section has at least one visible project or pinned conversation. Collapsing it hides the project rows too.

**Layout**, per the Figma frame "Chat - Project - See all" (`ao2NXcmfF23QrZigbiHC8M`, node `17:14375`):

- Every row is 32px high with a 2px gap: `INDICATOR_ITEM_ROW_HEIGHT` (34); a nested row in the `Avatar` variant is `ITEM_ROW_HEIGHT` (36).
- The project row has the same 8px inline padding and 2px icon gap as an `Indicator` row.
- Nested and See all rows are offset 28px from the list's inline start (`padding-inline-start`). The See all row has no icon slot, so its text starts at the 8px row padding; it is start-aligned (`text-start`), since the kit `Button` centres its content.
- A 1px vertical guide line is drawn at `inset-inline-start: 20px`, the centre of the project icon. Each nested and See all row draws its segment, so the line is continuous across the virtualized rows. The first segment starts 5px below its row's top, and the last segment (See all, or the last chat when there is none) ends 5px above its row's bottom.
- Its color is the new `ConversationListColors.projectGuideLine` (`--cp-project-guide-line`, fallback `var(--stroke-tertiary, #e0e6f0)`), set with `buildCssVars` and read in the row's `.module.scss`.
- Titles use `itemTitleClassName` / `unreadItemTitleClassName`, so no new typography prop is added.
- The rows are new members of `VirtualRowKind`: `Project = 'project'`, `ProjectConversation = 'project-conversation'` and `ProjectSeeAll = 'project-see-all'`.

**Search and filters**

- **Search.** While `searchQuery` is non-empty, a project whose name matches SHALL render with all its conversations and its See all row. Otherwise it renders when at least one conversation title matches, with only the matching conversations and no See all row. A project with no match is hidden. Matches in names and titles are highlighted with `Highlight`.
- **Origin filter.** A project renders under `FilterTab.All` and under the tab equal to its `source`.
- **Type filter.** `ConversationTypeFilter.Task` hides every project.
- **`hiddenSources`.** A project whose `source` is listed there is excluded.
- **Empty state.** A list whose only rows are projects is not empty.

**Drag and drop.** Project, nested and See all rows SHALL NOT be draggable and SHALL NOT be drop targets. Dragging a pinned conversation over them reports no target, and the Pinned header stays the only Pinned drop zone. Pinned conversations still reorder among themselves.

**Accessibility**

- The list keeps `role="list"`. Every row stays a `listitem` with a focusable link, followed by its ⋮ trigger when shown. See all has only its link and no additional menu tab stop.
- A project row, a nested row and a See all row SHALL each be reachable with Tab through their own `<a>`: the link SHALL NOT be rendered with `display: contents`, which a browser skips when moving focus.
- Project rows SHALL carry `aria-level="1"`.
- Nested and See all rows SHALL carry `aria-level="2"`, `aria-setsize` (conversations plus See all) and `aria-posinset`, so assistive technology hears the nesting and position without a roving-focus tree widget.
- A project row matching `activeProjectId`, and a nested row matching `activeConversationId`, get `aria-current="page"`.
- The visually hidden `unreadIndicatorLabel` is announced for an unread nested row.
- Focus-visible styling matches hover on every new row.

**RTL.** Indent, padding and guide line use logical properties only (`padding-inline-start`, `inset-inline-start`, `ps-*`). The briefcase icon is symmetric and is not mirrored.

**Boundary.** The lib SHALL NOT know about DIAL projects, routes, pins or feature keys. Ids, names, `href` values, origin and `hasMore` come from the host, and behaviour goes through the callbacks.

#### Scenario: A project with more chats than listed

- **WHEN** `pinnedProjects.projects` holds P with 10 conversations and `hasMore: true`
- **THEN** the Pinned section renders P's row, 10 nested rows at `aria-level="2"` with `aria-setsize="11"`, and a See all row at `aria-posinset="11"`

#### Scenario: No See all without more chats

- **WHEN** P has `hasMore: false`
- **THEN** no See all row renders

#### Scenario: See all is navigation-only even when the project has actions

- **GIVEN** P has `hasMore: true` and `getActions` returns project actions
- **WHEN** the user hovers, focuses or activates P's See all row
- **THEN** the See all row has no actions trigger or menu, activation calls `onSeeAll(P)` once, and P's own row retains its actions menu

#### Scenario: Activating rows

- **WHEN** the user activates P's row, a nested chat C and P's See all row in turn
- **THEN** `onSelectProject(P)`, `onSelectConversation(C, P)` and `onSeeAll(P)` are called in that order, and `onSelectConversation` of the list is not called

#### Scenario: Searching nested chats

- **GIVEN** P is named "Support" and has chats "Weekly summary" and "Billing reply"
- **WHEN** the query is "billing"
- **THEN** P's row and only "Billing reply" render, with "Billing" highlighted, and no See all row renders

#### Scenario: Searching by project name

- **WHEN** the query is "supp"
- **THEN** P's row renders highlighted with all its listed chats and its See all row

#### Scenario: Task filter

- **WHEN** the Type filter is `Task`
- **THEN** no project row renders

#### Scenario: Nested rows are not draggable

- **WHEN** the user starts dragging a nested chat row
- **THEN** no drag starts, and `onMoveConversation` is never called for it

#### Scenario: RTL guide line

- **WHEN** the list renders under `dir="rtl"`
- **THEN** the nested rows are indented from the right edge, and the guide line sits 20px from the right edge

#### Scenario: No pinned projects

- **WHEN** `pinnedProjects` is absent
- **THEN** the list renders the same rows as before this change, with no project, nested or See all row

#### Scenario: Nested chats in the Avatar variant

- **WHEN** `pinnedProjects.conversationRowVariant` is `ConversationRowVariant.Avatar`
- **THEN** each nested chat renders as an `Avatar` row (avatar first, unread dot last) at `ITEM_ROW_HEIGHT`, while the project and See all rows keep `INDICATOR_ITEM_ROW_HEIGHT`

### Requirement: `ConversationPanel` shows host-supplied pinned project trees

`ConversationPanelProps` (`libs/conversation-panel/src/models/panel-props.ts`) SHALL accept an optional `pinnedProjects?: PinnedProjects`, the type exported from `@epam/ai-dial-conversation-panel` and defined by the requirement "The Pinned section renders host-supplied project trees". `ConversationPanel` SHALL forward the value to its inner `ConversationList` by reference, without copying, wrapping or filtering it. The list owns the rendering, so the project rows, nested chat rows and See all rows, their ordering inside the Pinned group, drag and drop rules, `aria-level`/`aria-setsize`/`aria-posinset` and RTL behaviour are exactly those the list defines; `ConversationPanel` adds none of its own.

`ConversationPanel` SHALL also forward `labels.seeAllLabel` and `labels.seeAllAriaLabel` to the list. Both fields already belong to `ConversationPanelLabels` through `ConversationListLabels`; the panel SHALL include them in its memoized list labels object and in that object's dependency list, so the object keeps its identity while the values keep theirs. With either field omitted the list's defaults apply (`'See all'` and `` (name) => `See all chats in ${name}` ``).

The panel's controlled inputs already reach the list, so these hold without panel-specific code:

- **Search.** The panel's search text is the list's `searchQuery`: a project is matched by name or by the titles of its chats, as the list defines.
- **Filter chips.** The active chip is the list's `activeFilter`, and `hiddenSources` is forwarded, so the Origin filter applies to a project's `source`.
- **Chrome.** The header, New chat button, search field and filter chips render as without `pinnedProjects`.

With `pinnedProjects` omitted or `undefined`, `ConversationPanel` SHALL render exactly as before. The prop has no state owner inside the panel: the host owns the trees and their callbacks, and the lib SHALL NOT know about DIAL projects, routes, pins or feature keys. The panel is already a `memo` component, so a host SHALL pass a referentially stable `pinnedProjects` (and a stable `seeAllAriaLabel`) to keep it from re-rendering; the lib adds no memoisation of its own beyond the labels object above.

The change adds no user-visible strings (the See all text is host-translated through `labels`), is not gated by `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES`, adds no cache, and has no telemetry. It adds no direction-specific UI: the rows are the list's own.

`libs/conversation-panel/README.md` SHALL document `pinnedProjects` and the See all labels for `ConversationPanel`.

#### Scenario: A pinned project renders inside the panel

- **GIVEN** `pinnedProjects.projects` holds P named "Support" with chats C1 and C2 and `hasMore: true`
- **WHEN** `<ConversationPanel pinnedProjects={…} />` renders
- **THEN** the Pinned group shows P's row, C1 and C2 as nested rows and a See all row, before any pinned conversation, below the panel's New chat button, search field and filter chips

#### Scenario: Activating pinned project rows through the panel

- **WHEN** the user activates P's row, C1 and P's See all row in turn
- **THEN** `onSelectProject(P)`, `onSelectConversation(C1, P)` and `onSeeAll(P)` are called, and the panel's `onSelectConversation` is not called

#### Scenario: The panel search filters project trees

- **GIVEN** P is named "Support" and has chats "Weekly summary" and "Billing reply"
- **WHEN** the user types "billing" into the panel's search field
- **THEN** P's row and only "Billing reply" render, and no See all row renders

#### Scenario: The panel filter chip applies to a project's source

- **GIVEN** P has `source: FilterTab.Shared`
- **WHEN** the user selects the "My chats" chip
- **THEN** P does not render, and it renders again under the "All" and "Shared" chips

#### Scenario: See all labels reach the list

- **WHEN** `labels.seeAllLabel` is `'Show all'` and `labels.seeAllAriaLabel` returns `All chats of ${name}`
- **THEN** P's See all row shows "Show all" and is named "All chats of Support"

#### Scenario: Default See all labels

- **WHEN** `labels` omits `seeAllLabel` and `seeAllAriaLabel`
- **THEN** the See all row shows "See all" and is named "See all chats in Support"

#### Scenario: No project trees without the prop

- **WHEN** `pinnedProjects` is omitted
- **THEN** the Pinned group holds only pinned conversations, and the rendered output matches the panel's output before this change

#### Scenario: Labels keep their identity across unrelated renders

- **WHEN** the panel re-renders with new `conversations` and the same `labels` field values
- **THEN** the labels object handed to the list is the same reference, including the See all fields

### Requirement: A pinned project's row collapses and expands its chats

`PinnedProjectGroup` (`libs/conversation-panel/src/models/pinned-projects.ts`) SHALL gain `isExpanded?: boolean` — an absent value means expanded — and `PinnedProjects` SHALL gain `onToggleProject?: (projectId: string, isExpanded: boolean) => void`. `ConversationListLabels` (`libs/conversation-panel/src/models/conversation-list.ts`) SHALL gain `expandProjectLabel?: string` (default `'Expand project'`) and `collapseProjectLabel?: string` (default `'Collapse project'`), and `ConversationPanelLabels` carries them through. The lib stores no collapse state: the host owns it, and the lib SHALL NOT read storage, the route, the language or feature keys for it.

**Toggle.** When `onToggleProject` is set, a project row SHALL render a chevron toggle in front of the project name, as a separate `<button type="button">` outside the row's link, so a click or Enter/Space on it only calls `onToggleProject(project.id, isExpanded)`, where `isExpanded` is the state it asks for (`true` when the project shows collapsed, `false` when it shows expanded, including a project the search override shows expanded): it does not call `onSelectProject`, does not navigate, and does not change the active chat.

- The button has `aria-expanded` (`true` while the project's chats are shown), `aria-controls` set to the `id` of the list container, as the group header toggles do, and an accessible name from `collapseProjectLabel` while expanded and `expandProjectLabel` while collapsed.
- The icon is `aria-hidden` and drawn with `DIAL_KIT_ICON_STROKE`. It points down while expanded and inline-end while collapsed; the inline-end chevron carries `rtl:scale-x-[-1]`.
- The button is a 24px target with a round hover background, a separate hit target from the row, whose own hover highlights the whole row and shows the ⋮ trigger.
- The chevron shares the row's 24px leading slot with the project icon. At rest, expanded or collapsed, the slot shows the project icon. While the row is hovered, has focus within, or its menu is open, the slot shows the chevron instead, and it stays reachable by keyboard while hidden. On `mobile` (below 1280px, where there is no hover) the slot always shows the chevron instead of the project icon, so the state stays readable; the ⋮ trigger and the unread dot behave as on the panel's other rows. Hovering the chevron adds its round background without removing the row's own hover highlight, and a pointer press on it does not leave it focused, so it hides again once the pointer leaves.
- With `onToggleProject` absent the row renders as before: no chevron, and every project shows its chats.

**Collapsed.** A project is collapsed when `isExpanded` is `false` and no search override applies. A collapsed project renders only its row: its nested chat rows, guide line and See all row are not rendered, and the rows of every later section move up. Its ⋮ trigger works as in the expanded state. The Pinned header, the project order and the other filters are unchanged.

**Search override.** While `searchQuery` is non-empty and at least one chat of the project matches it, the project SHALL render expanded whatever `isExpanded` says, with the matching chats as the existing search rule defines. A project that matches only by name keeps the state the host gave it. The override is derived, is never reported through `onToggleProject` and ends with the query. A press on the chevron of a project the override shows expanded asks to collapse it (`isExpanded: false`).

**Unread.** A collapsed project with at least one chat whose `isUnread` is `true` SHALL show the unread dot in the row's trailing slot, rendered through the row link's `iconAfter` as on a conversation row, so the slot is reserved and a long name truncates before it and the visually hidden `labels.unreadIndicatorLabel` is part of the link's accessible name. The dot is hidden while the ⋮ trigger is shown (hover, focus within, open menu), as on a conversation row. An expanded project shows no such dot, since its chats are visible. The dot reflects the chats the host passed in `conversations`.

**Scroll.** Because a collapsed project removes its rows, the list SHALL scroll to the active conversation once it is shown again, through the existing scroll-to-active behaviour.

The change adds no feature gate, no telemetry and no cache. Memoisation: a host passes a referentially stable `pinnedProjects` and rebuilds a group only when its rows or its `isExpanded` change; the project row stays memoised. RTL: the chevron is the only directional icon and is mirrored as above; layout uses logical properties. Strings reach the lib only through the two labels above.

`libs/conversation-panel/README.md` SHALL document `isExpanded`, `onToggleProject` and the two labels.

#### Scenario: Collapsing a project

- **GIVEN** a project P with chats C1 and C2 and `hasMore: true`, expanded
- **WHEN** the user activates P's chevron
- **THEN** `onToggleProject(P, false)` is called once, `onSelectProject` is not, and the host's next render with `isExpanded: false` shows only P's row, with the sections below it moved up

#### Scenario: The leading slot at rest and on hover

- **GIVEN** P is collapsed, and then expanded
- **WHEN** the pointer is away from P's row
- **THEN** the leading slot shows the project icon in both states
- **WHEN** the pointer enters the row
- **THEN** the slot shows the chevron in P's current state, the ⋮ trigger shows, and hovering the chevron adds its round background

#### Scenario: The chevron reports its state

- **WHEN** P is expanded, and then collapsed
- **THEN** the chevron has `aria-expanded="true"` and the name "Collapse project", then `aria-expanded="false"` and the name "Expand project", and its `aria-controls` is the list's `id` in both

#### Scenario: Keyboard

- **WHEN** the chevron has focus and the user presses Enter or Space
- **THEN** `onToggleProject(P, false)` is called and no navigation happens

#### Scenario: The menu works while collapsed

- **GIVEN** P is collapsed and `getActions` returns items
- **WHEN** the user opens P's ⋮ menu
- **THEN** the menu opens with the same items as when expanded

#### Scenario: RTL

- **GIVEN** the document direction is `rtl` and P is collapsed
- **THEN** the chevron is mirrored with `rtl:scale-x-[-1]`

#### Scenario: Collapse a project the search shows open

- **GIVEN** P is collapsed and the search shows it expanded because a chat matches
- **WHEN** the user activates P's chevron
- **THEN** `onToggleProject(P, false)` is called, so the host keeps P collapsed once the query ends

#### Scenario: Search shows a chat of a collapsed project

- **GIVEN** P is collapsed with a chat titled "Billing reply"
- **WHEN** the user types "billing"
- **THEN** P renders expanded with "Billing reply", `onToggleProject` is not called, and clearing the query collapses P again

#### Scenario: Search matching only the project name

- **GIVEN** P is collapsed and named "Support", and none of its chats matches "support"
- **WHEN** the user types "support"
- **THEN** P's row renders and its chats do not

#### Scenario: Unread chats in a collapsed project

- **GIVEN** P is collapsed and one of its chats has `isUnread: true`
- **THEN** P's row shows the unread dot with the label "Unread", and an expanded P shows none

#### Scenario: Without a toggle callback

- **WHEN** `pinnedProjects.onToggleProject` is omitted
- **THEN** no chevron renders and every project shows its chats

### Requirement: A host can limit how many chats a group shows

`ConversationList` and `ConversationPanel` SHALL accept an optional prop `groupLimits?: Partial<Record<FilterTab, ConversationGroupLimit>>`, keyed by group (`Pinned`, `MyChats`, `Shared`, `Organization`; `FilterTab.All` is a tab, not a group). `@epam/ai-dial-conversation-panel` SHALL export the type:

```ts
/** Limits how many chats of one group the list shows. */
interface ConversationGroupLimit {
  /** Most chats the group shows while `isLimited`. */
  limit: number;
  /** Whether the limit applies now. When `false` the group shows every chat and keeps its button. */
  isLimited: boolean;
  /** Called when the user activates the group's Show more / Show less button; the host flips `isLimited`. */
  onToggle: () => void;
}
```

The list labels SHALL gain `showMoreLabel` (default `'Show more'`) and `showLessLabel` (default `'Show less'`), the text of the group's button.

The library SHALL own the cut and the button, and the host SHALL own the state, the button text and the choice's persistence. The library SHALL NOT read or write storage. When `groupLimits` is absent the list SHALL render exactly as it did without it. `ConversationPanel` and `ConversationList` are memoized, so a host SHALL pass a referentially stable `groupLimits`.

#### Scenario: The type is importable

- **WHEN** a host imports `ConversationGroupLimit` from `@epam/ai-dial-conversation-panel`
- **THEN** TypeScript resolves it

#### Scenario: Absent limits change nothing

- **WHEN** `groupLimits` is not passed
- **THEN** every group renders every chat and no Show more / Show less button renders

### Requirement: A limited group shows its first chats and the open chat

While a group's `isLimited` is `true`, the list SHALL show the first `limit` chats of the group, in order, and the open chat (`activeConversationId`) wherever it sits in the group, in its place in the order. A chat the user just dropped into the group SHALL be kept the same way, so a drop that lands past the limit does not make the chat vanish; it keeps its place until the user activates a group button. A fractional `limit` SHALL round down. A `limit` that rounds to less than 1, or `NaN`, SHALL leave the group unlimited. A group that holds no more chats than its limit SHALL render no button. A limit SHALL cover a group's chats only: pinned project trees are not cut.

While `isLimited` is `false`, the group SHALL show every chat and keep its button, so the user can limit it again.

#### Scenario: A limited group shows only its first chats

- **WHEN** "My chats" holds six chats, its limit is 3 and `isLimited` is `true`
- **THEN** the first three chats render, followed by a Show more button, and the other three do not render

#### Scenario: The open chat stays visible past the limit

- **WHEN** the same group is limited and the open chat is the fifth
- **THEN** the first three chats and the fifth render, in order

#### Scenario: A dropped chat stays visible past the limit

- **WHEN** the user drops a chat after the last visible chat of a limited group and the host reorders the group so the chat sits past the limit
- **THEN** the chat renders in its place after the visible chats, until the user activates the group's button

#### Scenario: The open chat is the only chat past the limit

- **WHEN** a limited group holds four chats, its limit is 3 and the open chat is the fourth
- **THEN** all four chats render and no button renders, because nothing is hidden

#### Scenario: Lifting the limit shows every chat

- **WHEN** the host sets `isLimited` to `false` for the six-chat group
- **THEN** all six chats render, followed by a Show less button

#### Scenario: An invalid limit leaves the group unlimited

- **WHEN** `limit` is `0.5`, `-1` or `NaN`
- **THEN** every chat of the group renders and no button renders

#### Scenario: Pinned project trees are not cut

- **WHEN** the Pinned group is limited and holds project trees
- **THEN** every project tree renders in full and the limit applies to the group's own chats only

### Requirement: A search ignores the group limits

While the search query is not empty, the list SHALL ignore every limit, render every chat that matches and render no button, so a hidden chat can still be found. Clearing the query SHALL bring the limits back. The panel's own search field SHALL drive this, so the host does not need to know the query.

#### Scenario: A search finds a hidden chat

- **WHEN** a limited group hides a chat titled "Billing" and the user types "Billing"
- **THEN** the chat renders and the group renders no button

#### Scenario: Clearing the search restores the limit

- **WHEN** the user clears the search field
- **THEN** the group shows its first `limit` chats and its button again

### Requirement: A group over its limit closes with a Show more / Show less button

The list SHALL render a button as the last row of a group over its limit, whether `isLimited` is `true` or the host lifted it, and only while the group is expanded. While `isLimited` is `true` the group SHALL also hide at least one chat; when no chat is hidden there SHALL be no button. The button text SHALL be `labels.showMoreLabel` while the group is cut and `labels.showLessLabel` while it shows every chat. Activating the button SHALL call the group's `onToggle`. The button SHALL carry `aria-expanded` (`true` while the group shows every chat) and an `aria-controls` that points at the list.

The button SHALL render in a list item with the same height and gap as a chat row of the same row variant: 36px for `ConversationRowVariant.Avatar` and 34px for `ConversationRowVariant.Indicator`. Its label SHALL take the secondary text colour of the group headings in every state, including hover and press.

While the group is cut, the last chat above the button SHALL fade into the panel background, hinting that more follows. The fade colour SHALL be `--cp-fade-bg`, set from `ConversationListColors.fadeBackground` (`ConversationPanel` fills it from `colors.background`) and falling back to `--bg-layer-raised`, the surface `SidebarPanel` paints. The fade SHALL NOT take clicks. The fade SHALL NOT cover the open chat or a just-dropped chat: when the last chat above the button is one the list keeps in view, there is no fade, so its title keeps full contrast. The fade over any other last chat is a decorative hint and a recorded exception to the AAA text-contrast target for that one row.

#### Scenario: The button closes a cut group

- **WHEN** a six-chat group is limited to 3
- **THEN** a "Show more" button renders right after the third chat, with `aria-expanded="false"`

#### Scenario: The label comes from the labels

- **WHEN** `labels.showMoreLabel` is `'More chats'`
- **THEN** the button reads "More chats" while the group is cut

#### Scenario: Activating the button asks the host to toggle

- **WHEN** the user activates the button
- **THEN** the group's `onToggle` is called once

#### Scenario: A collapsed group renders no button

- **WHEN** the user collapses a limited group
- **THEN** neither its chats nor its button render

### Requirement: The button row is not a conversation

The button row SHALL NOT appear in `onVisibleConversationIdsChange` and SHALL NOT be a drag-and-drop target.

#### Scenario: The button row is not reported as visible

- **WHEN** the button row scrolls into view
- **THEN** `onVisibleConversationIdsChange` reports no id for it

### Requirement: Toggling the group button from the keyboard keeps focus

Toggling the limit rebuilds the rows and moves the button's row, so the focused button is remounted. When the button is activated with no pointer (a click whose `detail` is `0`, as from the keyboard or assistive technology), the list SHALL scroll to that group's button and focus it, so focus stays put and the new `aria-expanded` is announced. A pointer click SHALL leave the scroll position and the focus alone. The list SHALL wait for the group's button row to report the flipped `isLimited` before it moves focus, however late the host's state change renders (a transition, an async write), and SHALL drop the pending focus on the next pointer interaction with the list.

#### Scenario: Enter on the button keeps focus on it

- **WHEN** the user presses Enter on the focused button and the host toggles the limit
- **THEN** focus is on the button of the same group after the rows rebuild

#### Scenario: A pointer click does not move focus

- **WHEN** the user clicks the button with the mouse and the host toggles the limit
- **THEN** the list does not scroll to the button and does not move focus

### Requirement: A conversation row can show a draft marker

`ConversationItem` (exported from `@epam/ai-dial-conversation-panel`) SHALL include one optional presentational field, `hasDraft?: boolean`, defined in `libs/conversation-panel/src/models/panel-props.ts`. The lib carries no knowledge of drafts, storage or ids: the field is a plain display flag, following the pattern of `isUnread`.

When `hasDraft` is `true`, `ConversationRow` SHALL render a text label immediately after the title:

- **Text.** The label is `labels.draftLabel` of the list, with the English default `"(draft)"`. It reaches the row through the same layers as `unreadIndicatorLabel`: `ConversationListLabels`, `ConversationListSection`, `ConversationList`, `ConversationPanel` and the row renderer. Every layer forwards it.
- **Placement.** The label sits in its own slot after the title in reading order, for both `ConversationRowVariant.Avatar` and `ConversationRowVariant.Indicator` rows. The slot does not shrink: when the row is too narrow, the title ellipsizes first and the label stays whole.
- **Not part of the title.** The label is outside the `Highlight` that renders the title, so a search query never matches or highlights it, and the title's tooltip does not include it.
- **Typography.** The label takes its typography class from `typography.draftLabelClassName`, default `'dial-small-text'`, a kit scale class. It is never bolder than the title, including when the row is unread.
- **Color.** The label's color is `colors.draftLabel`, applied as the CSS custom property `--cp-draft-label` in the panel stylesheet, with a default that resolves to the kit's secondary text token. Its contrast against the row background SHALL be at least 4.5:1 in the default, hover, active and open-menu states.
- **Layout with other row parts.** The end padding rules for the unread dot and the actions trigger are unchanged. The label never sits under the trigger: the title and label end before the reserved end padding.
- **Together with unread.** A row with `hasDraft` and `isUnread` shows both the label and the unread dot, and keeps the unread title weight.
- **Without the flag.** When `hasDraft` is `false` or omitted, the row renders exactly as before and reserves no space.

**Accessibility.** The label is visible text inside the row link, so the link's accessible name is the title followed by the label, for example "Quarterly plan (draft)". It is not `aria-hidden` and adds no role, live region or extra element for assistive technology: the state is conveyed by text, not by color or position alone.

**RTL.** The label is separated from the title by logical spacing (`gap`), carries no directional icon, and its order follows the writing direction. The parentheses are part of the translated string, so a locale controls them.

**Re-renders.** `ConversationRow` stays wrapped in `React.memo`. A change of one item's `hasDraft` re-renders that row only, and the "Changing the active conversation re-renders only the affected rows" guarantees still hold.

**Public API.** The change is additive: `ConversationItem.hasDraft`, `ConversationListLabels.draftLabel`, `ConversationListTypography.draftLabelClassName` and `ConversationListColors.draftLabel`. The three style and label types stay exported, and `libs/conversation-panel/README.md` lists each field with its default.

#### Scenario: A row with a draft shows the marker after its title

- **GIVEN** a `ConversationItem` with `title: 'Quarterly plan'` and `hasDraft: true`
- **WHEN** `ConversationRow` renders
- **THEN** the text "(draft)" is visible after the title, and the row link's accessible name is "Quarterly plan (draft)"

#### Scenario: A row without the flag is unchanged

- **GIVEN** a `ConversationItem` with `hasDraft` omitted or `false`
- **WHEN** `ConversationRow` renders
- **THEN** no "(draft)" text is present and the row's markup and accessible name equal what it rendered before this requirement

#### Scenario: A long title ellipsizes before the marker

- **GIVEN** a `ConversationItem` whose title is wider than the row and `hasDraft: true`
- **WHEN** `ConversationRow` renders
- **THEN** the title is cut with an ellipsis, and the "(draft)" label remains fully present in its own non-shrinking slot

#### Scenario: Search ignores the marker

- **GIVEN** a row with `hasDraft: true` and a title that does not contain "draft"
- **WHEN** the list's `searchQuery` is "draft"
- **THEN** the row is not listed, and for a title that does contain "draft" only the title text is highlighted

#### Scenario: Unread and draft together

- **GIVEN** a `ConversationItem` with `isUnread: true` and `hasDraft: true`
- **WHEN** `ConversationRow` renders
- **THEN** the title keeps the unread weight, the unread dot and its hidden "Unread" label are present, and the "(draft)" label is visible

#### Scenario: Indicator rows show the marker

- **GIVEN** `rowVariant: ConversationRowVariant.Indicator` and an item with `hasDraft: true`
- **WHEN** the row renders
- **THEN** the "(draft)" label follows the title and the leading indicator dot is unchanged

#### Scenario: The host overrides text, typography and color

- **GIVEN** `labels.draftLabel: '(brouillon)'`, `typography.draftLabelClassName: 'dial-tiny-text'` and `colors.draftLabel: 'rgb(1, 2, 3)'`
- **WHEN** a row with `hasDraft: true` renders
- **THEN** the label reads "(brouillon)", carries `dial-tiny-text`, and resolves `--cp-draft-label` to that color

#### Scenario: Changing one row's flag re-renders that row only

- **GIVEN** a list of rows A, B and C with a stable `getActions`
- **WHEN** the host sets `hasDraft: true` on B alone
- **THEN** only B's `ConversationRow` re-renders
