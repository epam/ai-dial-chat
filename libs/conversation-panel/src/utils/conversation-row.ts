import { mergeClasses } from '@epam/ai-dial-chat-shared';
import projectStyles from '../components/ProjectRow/ProjectRow.module.scss';
import {
  FIRST_GROUP_HEADER_ROW_HEIGHT,
  GROUP_HEADER_ROW_HEIGHT,
  INDICATOR_FIRST_GROUP_HEADER_ROW_HEIGHT,
  INDICATOR_GROUP_HEADER_ROW_HEIGHT,
  INDICATOR_ITEM_ROW_HEIGHT,
  ITEM_ROW_HEIGHT,
} from '../constants/virtual-list';
import type { ConversationGroupLimit } from '../models/conversation-list';
import type { ConversationItem } from '../models/panel-props';
import type {
  NestedRowPosition,
  NestedRowProps,
  PinnedProjectGroup,
} from '../models/pinned-projects';
import type { RowRendererData, VirtualRow } from '../models/virtual-row';
import { ConversationRowVariant } from '../types/conversation-row-variant';
import { VirtualRowKind } from '../types/virtual-row';
import { matchesSearch } from './conversation-filter';

/** Number of skeleton placeholder rows shown while conversations are loading. */
export const SKELETON_ROW_COUNT = 15;

/**
 * Returns the inline-end padding Tailwind class for the row's ghost button based
 * on action state and row variant. The reserved gutter has to cover every state in which the
 * actions trigger is actually visible — hover *and* focus-within (see the
 * trigger's own visibility classes in `ConversationRow`). A row keeps focus
 * after it is clicked or dragged, so reserving on hover alone left the trigger
 * painted on top of the title's ellipsis once the pointer moved away.
 */
export const getButtonPaddingEnd = (
  hasActions: boolean,
  isMenuOpen: boolean,
  variant: ConversationRowVariant = ConversationRowVariant.Avatar,
): string => {
  if (!hasActions) {
    return variant === ConversationRowVariant.Indicator ? 'pe-2' : 'pe-3';
  }
  if (isMenuOpen) return 'pe-9';
  return 'pe-2 group-focus-within/conversation:pe-9 group-hover/conversation:pe-9';
};

/** Returns the level-2 ARIA position and the indent and guide-line classes of a row nested under a project row. */
export const getNestedRowProps = (
  position: NestedRowPosition,
): NestedRowProps => ({
  'aria-level': 2,
  'aria-posinset': position.posInSet,
  'aria-setsize': position.setSize,
  className: mergeClasses(
    'ps-7',
    projectStyles.guideLine,
    position.isFirstNested && projectStyles.guideLineFirst,
    position.isLastNested && projectStyles.guideLineLast,
  ),
});

/** Returns the pixel height for a virtual list row (item, group footer, first group header, or subsequent group header) in the active row variant; a group footer takes the item height; pinned project rows take the `Indicator` item height, except chats nested under a project in the `Avatar` variant. */
export const getRowHeight = (
  index: number,
  rowProps: RowRendererData,
): number => {
  const row = rowProps.rows[index];
  if (row.kind === VirtualRowKind.ProjectPlaceholder) {
    return row.rowCount * INDICATOR_ITEM_ROW_HEIGHT;
  }
  if (
    row.kind === VirtualRowKind.ProjectConversation &&
    rowProps.projectConversationVariant === ConversationRowVariant.Avatar
  ) {
    return ITEM_ROW_HEIGHT;
  }
  if (row.kind === VirtualRowKind.GroupFooter) {
    return rowProps.rowVariant === ConversationRowVariant.Indicator
      ? INDICATOR_ITEM_ROW_HEIGHT
      : ITEM_ROW_HEIGHT;
  }
  if (
    row.kind === VirtualRowKind.Project ||
    row.kind === VirtualRowKind.ProjectConversation ||
    row.kind === VirtualRowKind.ProjectSeeAll
  ) {
    return INDICATOR_ITEM_ROW_HEIGHT;
  }
  if (rowProps.rowVariant === ConversationRowVariant.Indicator) {
    if (row.kind === VirtualRowKind.Item) return INDICATOR_ITEM_ROW_HEIGHT;
    return index === 0
      ? INDICATOR_FIRST_GROUP_HEADER_ROW_HEIGHT
      : INDICATOR_GROUP_HEADER_ROW_HEIGHT;
  }
  if (row.kind === VirtualRowKind.Item) return ITEM_ROW_HEIGHT;
  return index === 0 ? FIRST_GROUP_HEADER_ROW_HEIGHT : GROUP_HEADER_ROW_HEIGHT;
};

/* Fewest rows kept mounted beyond each edge of the viewport, even for a tiny list. */
const MIN_OVERSCAN_COUNT = 5;

/** Returns how many rows to render beyond each edge of a viewport `height` pixels tall: half a viewport, at least 5. */
export const getOverscanCount = (height: number): number =>
  Math.max(
    MIN_OVERSCAN_COUNT,
    Math.ceil(Math.ceil(height / ITEM_ROW_HEIGHT) / 2),
  );

/** Returns the distinct conversation IDs of item rows in the inclusive `startIndex`–`stopIndex` range, in row order. */
export const getConversationIdsInRange = (
  rows: VirtualRow[],
  { startIndex, stopIndex }: { startIndex: number; stopIndex: number },
): string[] => {
  const ids = new Set<string>();
  for (
    let index = Math.max(0, startIndex);
    index <= Math.min(stopIndex, rows.length - 1);
    index++
  ) {
    const row = rows[index];
    if (row.kind === VirtualRowKind.Item) ids.add(row.item.id);
  }
  return [...ids];
};

/** Returns true when both ID sequences hold the same IDs in the same order. */
export const isSameIdSequence = (left: string[], right: string[]): boolean =>
  left.length === right.length &&
  left.every((id, index) => id === right[index]);

/** Returns whether a pinned project shows its chats: not collapsed by the host, or a search matches one of its chats. */
export const isProjectExpanded = (
  project: PinnedProjectGroup,
  searchQuery: string,
): boolean =>
  project.isExpanded !== false ||
  (searchQuery !== '' &&
    project.conversations.some((item) => matchesSearch(item, searchQuery)));

/** Returns the pinned project, its shown chats and either its shared limit footer or its legacy See all link. */
export const buildProjectRows = (
  project: PinnedProjectGroup,
  isExpanded = true,
  searchQuery = '',
  activeConversationId?: string,
): VirtualRow[] => {
  const rows: VirtualRow[] = [
    { kind: VirtualRowKind.Project, project, isExpanded },
  ];
  if (!isExpanded) return rows;
  const limited = project.groupLimit
    ? applyGroupLimit(
        project.conversations,
        project.groupLimit,
        searchQuery,
        activeConversationId ? [activeConversationId] : [],
      )
    : { items: project.conversations, footer: null };
  const footer =
    limited.footer && project.groupLimit?.onToggle
      ? { ...limited.footer, onToggle: project.groupLimit.onToggle }
      : undefined;
  const hasFooter = project.groupLimit ? footer != null : project.hasMore;
  const setSize = limited.items.length + (hasFooter ? 1 : 0);
  limited.items.forEach((item, index) => {
    rows.push({
      kind: VirtualRowKind.ProjectConversation,
      item,
      projectId: project.id,
      posInSet: index + 1,
      setSize,
      isFirstNested: index === 0,
      isLastNested: index + 1 === setSize,
    });
  });
  if (hasFooter) {
    rows.push({
      kind: VirtualRowKind.ProjectSeeAll,
      project,
      projectId: project.id,
      posInSet: setSize,
      setSize,
      isFirstNested: setSize === 1,
      isLastNested: true,
      ...(footer ? { footer } : {}),
    });
  }
  return rows;
};

/** What a group's footer row reports about the group it closes. */
export interface GroupFooterState {
  /** Whether the limit applies now. */
  isLimited: boolean;
  /** Whether the last chat above the footer fades out: the group is cut and that chat is not one the list keeps in view. */
  isFaded: boolean;
}

/** The part of a group limit that decides the cut. */
type GroupLimitCut = Pick<ConversationGroupLimit, 'limit' | 'isLimited'>;

/** Returns the whole-number cap of a group limit, or `null` when the limit cannot show a chat and so leaves the group unlimited. */
const getEffectiveLimit = (
  groupLimit: GroupLimitCut | undefined,
): number | null => {
  const limit = groupLimit ? Math.floor(groupLimit.limit) : Number.NaN;
  return limit >= 1 ? limit : null;
};

/**
 * Returns the chats of a group to show and, when the group holds more than its
 * limit, the state of its footer row. A limited group keeps its first chats
 * and every chat in `keptConversationIds` (the open chat, a chat just dropped
 * in) wherever it sits; a lifted limit keeps every chat and the footer, so the
 * host can offer to limit it again. A search ignores the limit. The `items`
 * array itself comes back when nothing is cut.
 */
export const applyGroupLimit = (
  items: ConversationItem[],
  groupLimit: GroupLimitCut | undefined,
  searchQuery: string,
  keptConversationIds: readonly string[] = [],
): {
  items: ConversationItem[];
  footer: GroupFooterState | null;
} => {
  const limit = getEffectiveLimit(groupLimit);
  if (limit == null || searchQuery !== '' || items.length <= limit) {
    return { items, footer: null };
  }
  const isLimited = groupLimit?.isLimited ?? false;
  const shown = isLimited
    ? items.filter(
        (item, index) => index < limit || keptConversationIds.includes(item.id),
      )
    : items;
  /* Every chat past the limit is kept: nothing is hidden, so there is nothing to show more of. */
  if (isLimited && shown.length === items.length) {
    return { items, footer: null };
  }
  /* A kept chat is one the user is working with, so its title is never washed out. */
  const lastShown = shown[shown.length - 1];
  return {
    items: shown,
    footer: {
      isLimited,
      isFaded: isLimited && !keptConversationIds.includes(lastShown.id),
    },
  };
};

/** Returns whether the chat sits past the limit of a limited group, so the limit hides it unless it is kept as the open chat. */
export const isPastGroupLimit = (
  items: ConversationItem[],
  groupLimit: GroupLimitCut | undefined,
  conversationId: string,
): boolean => {
  const limit = getEffectiveLimit(groupLimit);
  if (limit == null || !groupLimit?.isLimited) return false;
  return items.findIndex((item) => item.id === conversationId) >= limit;
};
