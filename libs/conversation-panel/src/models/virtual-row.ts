import type { FilterTab } from '@epam/ai-dial-chat-shared';
import type { DropdownItem } from '@epam/ai-dial-ui-kit';
import type { ConversationRowVariant } from '../types/conversation-row-variant';
import { VirtualRowKind } from '../types/virtual-row';
import type { ConversationItem } from './panel-props';
import type { NestedRowPosition, PinnedProjectGroup } from './pinned-projects';

/** A collapsible group header row in the virtual list. */
interface GroupHeaderRow {
  /** Row discriminant. */
  kind: VirtualRowKind.Header;
  /** Identifies which group this header belongs to. */
  groupKey: FilterTab;
  /** Visible section heading text. */
  label: string;
}

/** A single conversation item row in the virtual list. */
interface ConversationItemRow {
  /** Row discriminant. */
  kind: VirtualRowKind.Item;
  /** The conversation to render. */
  item: ConversationItem;
  /** The group this item belongs to — used for drag-and-drop validation. */
  groupKey: FilterTab;
}

/** A pinned project row at the top of the Pinned section. */
interface ProjectRow {
  /** Row discriminant. */
  kind: VirtualRowKind.Project;
  /** The project to render. */
  project: PinnedProjectGroup;
  /** Whether the project's chats are shown, search included. */
  isExpanded: boolean;
}

/** A conversation row nested under a pinned project row. */
interface ProjectConversationRow extends NestedRowPosition {
  /** Row discriminant. */
  kind: VirtualRowKind.ProjectConversation;
  /** The conversation to render. */
  item: ConversationItem;
  /** Id of the project the conversation is listed under. */
  projectId: string;
}

/** The See all row closing a pinned project's nested rows. */
interface ProjectSeeAllRow extends NestedRowPosition {
  /** Row discriminant. */
  kind: VirtualRowKind.ProjectSeeAll;
  /** The project whose chats the row opens. */
  project: PinnedProjectGroup;
  /** Id of the project, the same as `project.id`. */
  projectId: string;
}

/** The placeholder rows holding the pinned projects' place while their trees first load. */
interface ProjectPlaceholderRow {
  /** Row discriminant. */
  kind: VirtualRowKind.ProjectPlaceholder;
  /** Number of placeholder rows. */
  rowCount: number;
  /** Timing class of the placeholders: `useSkeletonTiming`'s `placeholderClassName`. */
  className: string;
}

/** The Show more / Show less row closing a group whose chats are limited. */
interface GroupFooterRow {
  /** Row discriminant. */
  kind: VirtualRowKind.GroupFooter;
  /** The group the row closes. */
  groupKey: FilterTab;
  /** Whether the limit applies now. */
  isLimited: boolean;
  /** Whether the last chat above the row fades out. */
  isFaded: boolean;
  /** Called when the row's button is activated. */
  onToggle: () => void;
}

/** Union of all possible virtual row shapes. */
export type VirtualRow =
  | GroupHeaderRow
  | ConversationItemRow
  | ProjectRow
  | ProjectConversationRow
  | ProjectSeeAllRow
  | ProjectPlaceholderRow
  | GroupFooterRow;

/** Typography/class overrides applied to virtual row elements. */
interface RowStyles {
  /** Typography class applied to group header buttons. */
  groupHeaderClassName?: string;
  /** Typography class applied to conversation title text. */
  itemTitleClassName?: string;
  /** Typography class applied to the title of an unread conversation. */
  unreadItemTitleClassName?: string;
  /** Typography class of the draft label. Defaults to `'dial-small-text'`. */
  draftLabelClassName?: string;
  /** CSS class applied to the icon badge in each conversation row. */
  itemIconBadgeClassName?: string;
}

/** Data passed to every virtual row renderer via `react-window`'s `rowProps`. */
export interface RowRendererData {
  /** The full flat row array, indexed by the virtual list. */
  rows: VirtualRow[];
  /** Set of group keys that are currently expanded. */
  expandedGroups: Set<string>;
  /** Toggles the expanded state of the given group. */
  onToggleGroup: (key: string) => void;
  /** `id` of the virtualized list container, referenced by each group header's `aria-controls`. */
  listId: string;
  /** `id` of the currently active conversation. */
  activeConversationId?: string;
  /** Current search query — used to highlight matches in conversation titles. */
  searchQuery: string;
  /** Called when the user selects a conversation row. */
  onSelectConversation: (id: string) => void;
  /** Builds dropdown actions for a conversation item. */
  getActions?: (item: ConversationItem) => DropdownItem[];
  /** Called when a row action menu opens. */
  onActionMenuOpen?: (
    item: ConversationItem,
    trigger: HTMLButtonElement,
  ) => void;
  /** Accessible label for the actions trigger button. */
  actionsLabel?: string;
  /** Accessible (visually hidden) label announced for the unread indicator dot. */
  unreadIndicatorLabel?: string;
  /** Visible label following a flagged row's title. Defaults to `'(draft)'`. */
  draftLabel?: string;
  /** Id of the project the host currently shows. */
  activeProjectId?: string;
  /** Called with the project `id` when a project row is activated. */
  onSelectProject: (projectId: string) => void;
  /** Called with the conversation `id` when a row nested under a project is activated. */
  onSelectProjectConversation: (id: string) => void;
  /** Called with the project `id` when a See all row is activated. */
  onSeeAll: (projectId: string) => void;
  /** Called with the project `id` and the state the chevron asks for when a project row's chevron is activated. */
  onToggleProject?: (projectId: string, isExpanded: boolean) => void;
  /** Builds the ⋮ actions of a project row. */
  getProjectActions?: (project: PinnedProjectGroup) => DropdownItem[];
  /** Called when a project row's ⋮ menu opens. */
  onProjectActionMenuOpen?: (
    project: PinnedProjectGroup,
    trigger: HTMLButtonElement,
  ) => void;
  /** Text of the group footer button while the group is cut. */
  showMoreLabel?: string;
  /** Text of the group footer button while the group shows every chat. */
  showLessLabel?: string;
  /** Visible text of a See all row. */
  seeAllLabel?: string;
  /** Builds the accessible name of a See all row from the project name. */
  seeAllAriaLabel?: (name: string) => string;
  /** Accessible name of the chevron of a collapsed project. */
  expandProjectLabel?: string;
  /** Accessible name of the chevron of an expanded project. */
  collapseProjectLabel?: string;
  /** Typography/class overrides applied to virtual row elements. */
  styles?: RowStyles;
  /** Presentation of conversation rows and group headers. Defaults to `ConversationRowVariant.Avatar`. */
  rowVariant?: ConversationRowVariant;
  /** Presentation of the chats nested under a pinned project. Defaults to `ConversationRowVariant.Indicator`. */
  projectConversationVariant?: ConversationRowVariant;
  /** Id of the conversation currently being dragged. `null` when no drag is in progress. */
  draggingId: string | null;
  /** Id of the row (item or group header sentinel) currently under the drag cursor. */
  dragOverId: string | null;
  /** Groups that are valid drop targets for the current drag. `null` when no drag is in progress. */
  allowedDropGroups: Set<FilterTab> | null;
  /** Called when the user starts dragging a conversation row. */
  onDragStart: (id: string) => void;
  /** Called when the drag ends (drop or cancel). */
  onDragEnd: () => void;
  /** Called when the drag cursor enters a row. */
  onDragOver: (id: string) => void;
  /** Called when the drag cursor leaves a row. */
  onDragLeave: () => void;
  /** Whether conversation rows are checkbox toggles; project rows are inert while it is `true`. Defaults to `false`. */
  isSelectionMode?: boolean;
  /** Ids of the selected conversations; read only in select mode. */
  selectedIds?: ReadonlySet<string>;
  /** Called with the conversation `id` when a row is toggled in select mode. */
  onToggleSelected?: (id: string) => void;
  /** Called with the conversation `id` when a touch is held on a row outside select mode. */
  onRowLongPress?: (id: string) => void;
  /** Called when the user drops a conversation row onto a target position. */
  onDrop: (
    targetId: string,
    targetGroupKey: FilterTab,
    afterId: string | null,
  ) => void;
}
