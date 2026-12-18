import type { FilterTab } from '@epam/ai-dial-chat-shared';
import type { DropdownItem } from '@epam/ai-dial-ui-kit';
import type { ReactNode } from 'react';
import type { ConversationTypeFilter } from '../types/conversation-kind';
import type {
  ConversationListLabels,
  ConversationListStyles,
} from './conversation-list';
import type {
  ConversationListHeaderLabels,
  ConversationListHeaderStyles,
} from './conversation-list-header';
import type { ConversationSelectionAction } from './conversation-selection';
import type { ConversationItem, ConversationMove } from './panel-props';
import type { PinnedProjects } from './pinned-projects';

/** Localised labels for `ConversationListSection`: those of its header and of its list. */
export interface ConversationListSectionLabels
  extends ConversationListHeaderLabels, ConversationListLabels {}

/** Colour overrides for the select-mode action bar, applied as CSS custom properties. */
export interface ConversationSelectionBarColors {
  /** Border above the bar. Defaults to `--stroke-tertiary`. */
  border?: string;
  /** Bar background. Defaults to `transparent`. */
  background?: string;
}

/** Style overrides for `ConversationListSection`. */
export interface ConversationListSectionStyles {
  /** Overrides for the header. */
  header?: ConversationListHeaderStyles;
  /** Overrides for the list. */
  list?: ConversationListStyles;
  /** Overrides for the select-mode action bar. */
  selectionBar?: { colors?: ConversationSelectionBarColors };
}

/** Props accepted by `ConversationListSection`. */
export interface ConversationListSectionProps {
  /** Ordered list of conversations to display. */
  conversations: ConversationItem[];
  /** When true, renders skeleton rows instead of the conversation list. */
  isLoading?: boolean;
  /** True while the host resolves titles in the background; existing rows remain usable. */
  isUpdatingTitles?: boolean;
  /** Keeps an opened search result visible after its title changes, until the query changes. Defaults to `false`. */
  preserveActiveSearchResult?: boolean;
  /** Called with the conversation `id` when a row is clicked. */
  onSelectConversation: (id: string) => void;
  /** `id` of the currently viewed conversation; that row gets `aria-current="page"`. */
  activeConversationId?: string;
  /** Localised labels for the header and the list; `labels.title` also names the section. */
  labels: ConversationListSectionLabels;
  /** Filter tab the host asks for; the section adopts it whenever it changes. */
  requestedFilter?: FilterTab;
  /** Hides the filter trigger in the header. Defaults to `false`. */
  isFilterHidden?: boolean;
  /** Called when the user chooses a filter in the header. */
  onFilterChange?: (tab: FilterTab) => void;
  /** Hides the "Type" submenu of the filter menu, e.g. when the host has no scheduled tasks. Defaults to `false`. */
  isTypeFilterHidden?: boolean;
  /** Called when the user chooses a type in the filter menu. */
  onTypeFilterChange?: (type: ConversationTypeFilter) => void;
  /** Sources to exclude entirely, before filtering and grouping. */
  hiddenSources?: FilterTab[];
  /** Extra controls rendered at the end of the header, e.g. an overflow menu. Not rendered while select mode is active. */
  headerActions?: ReactNode;
  /** Whether select mode is on. It is active only while `selectionActions` is non-empty. Defaults to `false`. */
  isSelectionMode?: boolean;
  /** Ids picked when select mode turns on, applied once per activation; a later change while the mode is on is ignored. Ids missing from `conversations` are dropped. Defaults to none. */
  initialSelectedIds?: string[];
  /** Called with `false` when the user leaves select mode from inside the section (Exit button, Escape), and with `true` and the pressed row's id on a long-press. The host owns the flag and passes the ids back as `initialSelectedIds`. */
  onSelectionModeChange?: (
    isSelectionMode: boolean,
    initialSelectedIds?: string[],
  ) => void;
  /** Bulk actions offered in select mode, in display order. Pass a referentially stable array: the section is memoized. */
  selectionActions?: ConversationSelectionAction[];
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
  /** Style overrides for the header and the list. */
  styles?: ConversationListSectionStyles;
  /** Extra class name(s) merged onto the list root, e.g. a host anchor. */
  listClassName?: string;
  /** Extra class name(s) merged onto the section root. */
  className?: string;
}
