import type { FilterTab } from '@epam/ai-dial-chat-shared';
import type { DropdownItem } from '@epam/ai-dial-ui-kit';
import type { ConversationTypeFilter } from '../types/conversation-kind';
import type { ConversationRowVariant } from '../types/conversation-row-variant';
import type { ConversationItem, ConversationMove } from './panel-props';
import type { PinnedProjects } from './pinned-projects';

/** CSS custom-property overrides for the conversation list and its rows. */
export interface ConversationListColors {
  /** Hover background for a conversation row. */
  itemHover?: string;
  /** Active/selected background for a conversation row. */
  itemActive?: string;
  /** Background of a row selected in select mode. Defaults to `--bg-control-accent-alpha-active`. */
  itemSelected?: string;
  /** Primary text color. */
  text?: string;
  /** Text color of the group headers (Pinned, My chats, …), defaulting to `--text-tertiary` for `Avatar` rows and `--text-secondary` for `Indicator` rows, and of See all rows and pinned project icons, defaulting to `--text-secondary`. */
  textSecondary?: string;
  /** Ring color shown around a group header acting as a drag-and-drop target. */
  dropZoneRing?: string;
  /** Background color of the active row actions trigger button. */
  triggerBackground?: string;
  /** Icon color of the row actions trigger button while active. */
  triggerIcon?: string;
  /** Icon color of the row actions trigger button in its idle state. */
  triggerIconIdle?: string;
  /** Fill color of the unread indicator dot. Defaults to `--text-accent`. */
  unreadDot?: string;
  /** Color of the draft label. Defaults to `--text-secondary`. */
  draftLabel?: string;
  /** Border color of the read indicator dot of `Indicator` rows; no effect on `Avatar` rows, so none in `ConversationPanel`. Defaults to `--stroke-secondary`. */
  indicatorDot?: string;
  /** Color of the vertical guide line beside the rows nested under a pinned project. Defaults to `--stroke-tertiary`. */
  projectGuideLine?: string;
  /** Color the last chat above a group's Show more button fades into; set it to the surface behind the list. `ConversationPanel` fills it from `background`. Defaults to `--bg-layer-raised`. */
  fadeBackground?: string;
}

/** Typography overrides for the conversation list. */
export interface ConversationListTypography {
  /** Typography class applied to the list root, inherited by rows and group headers that set none of their own. */
  fontClassName?: string;
  /** `font-family` applied to the list root. */
  fontFamily?: string;
  /** Typography class applied to collapsible group header buttons. Defaults to `'dial-tiny-lead-text'`. */
  groupHeaderClassName?: string;
  /** Typography class applied to conversation title text in each row, and to pinned project names and See all rows. Defaults to `'dial-small-text'`. */
  itemTitleClassName?: string;
  /** Typography class applied to the title of an unread conversation. Defaults to `'dial-small-semi-text'`. */
  unreadItemTitleClassName?: string;
  /** Typography class of the draft label. Defaults to `'dial-small-text'`. */
  draftLabelClassName?: string;
}

/** Style overrides for `ConversationList`. */
export interface ConversationListStyles {
  /** Color overrides applied as CSS custom properties on the list root. */
  colors?: ConversationListColors;
  /** Typography overrides for group headers and row titles. */
  typography?: ConversationListTypography;
  /** CSS class applied to the icon badge in each conversation row. Defaults to `'rounded-full'`. */
  itemIconBadgeClassName?: string;
}

/** Empty-state text for one filter tab; a field left out falls back to the generic no-results text. */
export interface FilterEmptyLabels {
  /** Heading shown instead of `noResultsLabel`. */
  label?: string;
  /** Secondary line shown instead of `noResultsDescription`. */
  description?: string;
}

/** Localised labels for `ConversationList`. */
export interface ConversationListLabels {
  /** Message shown when the list is empty with no search or filter applied. */
  emptyLabel: string;
  /** Secondary line under `emptyLabel`, e.g. what will fill the list. Omitted when not set. */
  emptyDescription?: string;
  /** Message shown when a search or a filter matches no conversation. */
  noResultsLabel: string;
  /** Secondary line under `noResultsLabel`, e.g. how to widen the search. Omitted when not set. */
  noResultsDescription?: string;
  /** Secondary line under `noResultsLabel` when the `Shared` filter matches nothing and no search is typed. Defaults to `noResultsDescription`. */
  sharedEmptyDescription?: string;
  /**
   * Empty-state text per filter tab, used when that tab alone narrows the list to
   * nothing (no search typed, type filter at `All`). Takes precedence over
   * `noResultsLabel`, `noResultsDescription` and `sharedEmptyDescription`.
   */
  tabEmptyLabels?: Partial<Record<FilterTab, FilterEmptyLabels>>;
  /** Status message announced to assistive tech while conversations are loading. Defaults to `'Loading conversations'`. */
  loadingLabel?: string;
  /** Status message announced while the Pinned section's placeholder rows are drawn (`pinnedProjects.isLoading`). Defaults to `'Loading pinned projects'`. */
  pinnedProjectsLoadingLabel?: string;
  /** Status while the host resolves titles. Defaults to `'Updating conversation names'`. */
  updatingTitlesLabel?: string;
  /** Labels for collapsible group section headings. */
  groupLabels?: {
    /** Heading for the Pinned section. Defaults to `"Pinned"`. */
    pinned?: string;
    /** Heading for the My chats section. Defaults to `"My chats"`. */
    myChats?: string;
    /** Heading for the Shared section. Defaults to `"Shared"`. */
    shared?: string;
    /** Heading for the Organization section. Defaults to `"Organization"`. */
    organization?: string;
  };
  /** Accessible label for the row actions trigger button. Defaults to `"More actions"`. */
  actionsLabel?: string;
  /** Accessible (visually hidden) label announced for the unread indicator dot. Defaults to `"Unread"`. */
  unreadIndicatorLabel?: string;
  /** Visible label following the title of a row with `hasDraft`. Defaults to `'(draft)'`. */
  draftLabel?: string;
  /** Text of the button that closes a group cut by `groupLimits`. Defaults to `'Show more'`. */
  showMoreLabel?: string;
  /** Text of the same button while the group shows every chat. Defaults to `'Show less'`. */
  showLessLabel?: string;
  /** Visible text of the See all row under a pinned project. Defaults to `'See all'`. */
  seeAllLabel?: string;
  /** Builds the accessible name of a pinned project's See all row from the project name. Defaults to `` (name) => `See all chats in ${name}` ``. */
  seeAllAriaLabel?: (name: string) => string;
  /** Accessible name of the chevron of a collapsed pinned project. Defaults to `'Expand project'`. */
  expandProjectLabel?: string;
  /** Accessible name of the chevron of an expanded pinned project. Defaults to `'Collapse project'`. */
  collapseProjectLabel?: string;
  /** Accessible name of the select-mode action bar. Defaults to `'Selection actions'`. */
  selectionActionsLabel?: string;
  /** Accessible name of the button that opens the overflow actions of the bar. Defaults to `'More actions'`. */
  moreSelectionActionsLabel?: string;
  /** Tooltip of a disabled select-mode action when the selection holds rows but none the action applies to. Defaults to `'Not available for the selected chats'`. */
  selectionActionUnavailableLabel?: string;
}

/** Limits how many chats of one group the list shows. */
export interface ConversationGroupLimit {
  /** Most chats the group shows while `isLimited`. A fraction rounds down; a value that rounds to less than 1, or `NaN`, leaves the group unlimited. */
  limit: number;
  /** Whether the limit applies now. When `false` the group shows every chat and keeps its footer, so the host can offer to limit it again. */
  isLimited: boolean;
  /** Called when the user activates the Show more / Show less button of the group; the host flips `isLimited` and keeps the choice. */
  onToggle: () => void;
}

/** Props accepted by `ConversationList`. */
export interface ConversationListProps {
  /** Ordered list of conversations to display. */
  conversations: ConversationItem[];
  /** When true, renders skeleton rows instead of the conversation list. */
  isLoading?: boolean;
  /** Keeps rows visible while the host resolves titles; suppresses a final empty-search result. Defaults to `false`. */
  isUpdatingTitles?: boolean;
  /** Keeps an opened search result visible after its title changes, until the query changes. Defaults to `false`. */
  preserveActiveSearchResult?: boolean;
  /** Called with the conversation `id` when a row is clicked. */
  onSelectConversation: (id: string) => void;
  /** `id` of the currently viewed conversation; that row gets `aria-current="page"`. */
  activeConversationId?: string;
  /** Localised labels for the list. */
  labels: ConversationListLabels;
  /** Current search text. Rows whose title does not contain it are dropped and matches are highlighted. Defaults to `''`. */
  searchQuery?: string;
  /** Filter tab applied to the list. Defaults to `FilterTab.All`. */
  activeFilter?: FilterTab;
  /** Which kinds of conversation to show. Defaults to `ConversationTypeFilter.All`. */
  activeTypeFilter?: ConversationTypeFilter;
  /** Sources to exclude entirely, before filtering and grouping. */
  hiddenSources?: FilterTab[];
  /** Presentation of rows and group headers. Defaults to `ConversationRowVariant.Avatar`. */
  rowVariant?: ConversationRowVariant;
  /** Builds dropdown actions for a row. When absent or empty, no action trigger is rendered. */
  getActions?: (item: ConversationItem) => DropdownItem[];
  /** Called when a row action menu opens; receives the trigger button. */
  onActionMenuOpen?: (
    item: ConversationItem,
    trigger: HTMLButtonElement,
  ) => void;
  /** Called when the user completes a drag-and-drop move. */
  onMoveConversation?: (move: ConversationMove) => void;
  /** Called with the distinct IDs of conversation rows in the visible viewport, in row order, whenever that sequence changes; excludes group headers and overscan rows, and is empty when no rows are visible. */
  onVisibleConversationIdsChange?: (ids: string[]) => void;
  /** Project trees rendered at the top of the Pinned section, with their callbacks. */
  pinnedProjects?: PinnedProjects;
  /**
   * Caps how many chats a group shows, per group. A group over its cap shows
   * its first chats, plus the open one when it is further down, and closes with
   * a Show more / Show less button the list renders itself (its text comes from
   * `labels.showMoreLabel` and `labels.showLessLabel`, its action from the
   * limit's `onToggle`); a search ignores the caps, so it still reaches every
   * chat. `FilterTab.All` is a tab, not a group, and has no effect. Pass a
   * referentially stable object: the list is memoized.
   */
  groupLimits?: Partial<Record<FilterTab, ConversationGroupLimit>>;
  /** Called with the ids of every conversation the list shows under the current search, filters and hidden sources (groups, group limits and collapsing aside), including an open chat kept by `preserveActiveSearchResult`. Fires when that set changes. */
  onMatchingConversationIdsChange?: (ids: string[]) => void;
  /** Turns each conversation row into a checkbox toggle and disables row menus, drag-and-drop and navigation. Defaults to `false`. */
  isSelectionMode?: boolean;
  /** Ids of the selected conversations; read only in select mode. Pass a referentially stable set: the list is memoized. */
  selectedIds?: ReadonlySet<string>;
  /** Called with the conversation `id` when a row is toggled in select mode. */
  onToggleSelected?: (id: string) => void;
  /** Called with the conversation `id` when a touch is held on a row outside select mode. Pass a referentially stable function: the list is memoized. Rows recognise nothing when absent. */
  onRowLongPress?: (id: string) => void;
  /** Style overrides for colors, typography and the row icon badge. */
  styles?: ConversationListStyles;
  /** `id` of the list root, for a header's `aria-controls` to reference. */
  id?: string;
  /** Extra class name(s) merged onto the list root. */
  className?: string;
}
