import { FilterTab, mergeClasses } from '@epam/ai-dial-chat-shared';
import { SkeletonListRows } from '@epam/ai-dial-ui-kit';
import { useMemo } from 'react';
import type { RowComponentProps } from 'react-window';
import type { NestedRowPosition } from '../../models/pinned-projects';
import type { RowRendererData } from '../../models/virtual-row';
import { ConversationRowVariant } from '../../types/conversation-row-variant';
import { VirtualRowKind } from '../../types/virtual-row';
import { getNestedRowProps } from '../../utils/conversation-row';
import {
  GROUP_FOOTER_ATTRIBUTE,
  getFooterFocusState,
} from '../../utils/group-footer-focus';
import { ConversationGroupHeader } from '../ConversationGroupHeader/ConversationGroupHeader';
import { ConversationRow } from '../ConversationRow/ConversationRow';
import { GroupFooter } from '../GroupFooter/GroupFooter';
import { ProjectRow } from '../ProjectRow/ProjectRow';
import { ProjectSeeAllRow } from '../ProjectRow/ProjectSeeAllRow';

/** Returns the top padding class that separates a group header from the row above it. */
const getHeaderPaddingClassName = (
  index: number,
  isIndicator: boolean,
): string => {
  if (isIndicator) return index === 0 ? 'pt-2' : 'pt-4';
  return index === 0 ? 'pt-0' : 'pt-8';
};

/** Renders a single virtual row — a collapsible group header, a conversation item, a pinned project's row, or the host's group footer. */
export const RowRenderer = ({
  index,
  style,
  rows,
  expandedGroups,
  onToggleGroup,
  listId,
  activeConversationId,
  searchQuery,
  onSelectConversation,
  getActions,
  onActionMenuOpen,
  actionsLabel,
  unreadIndicatorLabel,
  draftLabel,
  activeProjectId,
  onSelectProject,
  onSelectProjectConversation,
  onSeeAll,
  getProjectActions,
  onProjectActionMenuOpen,
  showMoreLabel = 'Show more',
  showLessLabel = 'Show less',
  seeAllLabel,
  seeAllAriaLabel,
  onToggleProject,
  expandProjectLabel,
  collapseProjectLabel,
  styles,
  rowVariant = ConversationRowVariant.Avatar,
  projectConversationVariant = ConversationRowVariant.Indicator,
  draggingId,
  dragOverId,
  allowedDropGroups,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
}: RowComponentProps<RowRendererData>) => {
  const row = rows[index];
  const isIndicator = rowVariant === ConversationRowVariant.Indicator;
  const nestedRow =
    row.kind === VirtualRowKind.ProjectConversation ||
    row.kind === VirtualRowKind.ProjectSeeAll
      ? row
      : undefined;
  const posInSet = nestedRow?.posInSet ?? 0;
  const setSize = nestedRow?.setSize ?? 0;
  const isFirstNested = nestedRow?.isFirstNested ?? false;
  const isLastNested = nestedRow?.isLastNested ?? false;
  /* A main-list change rebuilds virtual rows, not the nested row's position. */
  const nestedPosition = useMemo<NestedRowPosition>(
    () => ({ posInSet, setSize, isFirstNested, isLastNested }),
    [posInSet, setSize, isFirstNested, isLastNested],
  );

  if (row.kind === VirtualRowKind.Header) {
    const isPinnedHeader = row.groupKey === FilterTab.Pinned;
    /* A list owns only list items: the header is one, and a conversation row
       is the `li` the row itself renders. */
    return (
      <div
        role="listitem"
        style={style}
        className={getHeaderPaddingClassName(index, isIndicator)}
      >
        <ConversationGroupHeader
          variant={rowVariant}
          label={row.label}
          isExpanded={expandedGroups.has(row.groupKey)}
          onToggle={() => onToggleGroup(row.groupKey)}
          listId={listId}
          className={styles?.groupHeaderClassName}
          dropZoneGroupKey={isPinnedHeader ? FilterTab.Pinned : undefined}
          isDragOver={isPinnedHeader && dragOverId === FilterTab.Pinned}
          onDragOver={isPinnedHeader ? onDragOver : undefined}
          onDragLeave={isPinnedHeader ? onDragLeave : undefined}
          onDrop={isPinnedHeader ? onDrop : undefined}
        />
      </div>
    );
  }

  if (row.kind === VirtualRowKind.GroupFooter) {
    /* The button sits in a list item of the same height and gap as a chat row. */
    return (
      <div
        role="listitem"
        style={style}
        className={isIndicator ? 'pt-0.5' : 'pt-1'}
        {...{ [GROUP_FOOTER_ATTRIBUTE]: row.groupKey }}
      >
        <GroupFooter
          isLimited={row.isLimited}
          isFaded={row.isFaded}
          onToggle={row.onToggle}
          showMoreLabel={showMoreLabel}
          showLessLabel={showLessLabel}
          listId={listId}
        />
      </div>
    );
  }

  if (row.kind === VirtualRowKind.ProjectPlaceholder) {
    /* One shimmer for every placeholder row; the list's status region announces it. */
    return (
      <div
        role="listitem"
        aria-hidden="true"
        style={style}
        className="overflow-hidden pt-0.5"
      >
        <SkeletonListRows
          rowCount={row.rowCount}
          className={mergeClasses('px-2', row.className)}
        />
      </div>
    );
  }

  if (row.kind === VirtualRowKind.Project) {
    return (
      <div role="presentation" style={style} className="pt-0.5">
        <ProjectRow
          project={row.project}
          isActive={row.project.id === activeProjectId}
          isExpanded={row.isExpanded}
          listId={listId}
          onSelectProject={onSelectProject}
          onToggleProject={onToggleProject}
          searchQuery={searchQuery}
          getActions={getProjectActions}
          onActionMenuOpen={onProjectActionMenuOpen}
          actionsLabel={actionsLabel}
          expandLabel={expandProjectLabel}
          collapseLabel={collapseProjectLabel}
          unreadIndicatorLabel={unreadIndicatorLabel}
          titleClassName={styles?.itemTitleClassName}
        />
      </div>
    );
  }

  if (row.kind === VirtualRowKind.ProjectSeeAll) {
    if (row.footer) {
      const nestedProps = getNestedRowProps(nestedPosition);
      return (
        <div role="presentation" style={style} className="pt-0.5">
          <li
            {...nestedProps}
            className={mergeClasses('relative', nestedProps.className)}
            {...{
              [GROUP_FOOTER_ATTRIBUTE]: getFooterFocusState(row)?.groupKey,
            }}
          >
            <GroupFooter
              {...row.footer}
              showMoreLabel={showMoreLabel}
              showLessLabel={showLessLabel}
              listId={listId}
            />
          </li>
        </div>
      );
    }
    return (
      <div role="presentation" style={style} className="pt-0.5">
        <ProjectSeeAllRow
          project={row.project}
          position={nestedPosition}
          onSeeAll={onSeeAll}
          label={seeAllLabel}
          ariaLabel={seeAllAriaLabel}
          titleClassName={styles?.itemTitleClassName}
        />
      </div>
    );
  }

  /* A nested chat has no actions and no drag: it is opened, nothing more. */
  if (row.kind === VirtualRowKind.ProjectConversation) {
    return (
      <div role="presentation" style={style} className="pt-0.5">
        <ConversationRow
          variant={projectConversationVariant}
          nesting={nestedPosition}
          item={row.item}
          isActive={row.item.id === activeConversationId}
          searchQuery={searchQuery}
          onSelectConversation={onSelectProjectConversation}
          unreadIndicatorLabel={unreadIndicatorLabel}
          itemTitleClassName={styles?.itemTitleClassName}
          unreadItemTitleClassName={styles?.unreadItemTitleClassName}
          draftLabel={draftLabel}
          draftLabelClassName={styles?.draftLabelClassName}
          itemIconBadgeClassName={styles?.itemIconBadgeClassName}
        />
      </div>
    );
  }

  return (
    <div
      role="presentation"
      style={style}
      className={isIndicator ? 'pt-0.5' : 'pt-1'}
    >
      <ConversationRow
        variant={rowVariant}
        item={row.item}
        isActive={row.item.id === activeConversationId}
        searchQuery={searchQuery}
        onSelectConversation={onSelectConversation}
        getActions={getActions}
        onActionMenuOpen={onActionMenuOpen}
        actionsLabel={actionsLabel}
        unreadIndicatorLabel={unreadIndicatorLabel}
        itemTitleClassName={styles?.itemTitleClassName}
        unreadItemTitleClassName={styles?.unreadItemTitleClassName}
        draftLabel={draftLabel}
        draftLabelClassName={styles?.draftLabelClassName}
        itemIconBadgeClassName={styles?.itemIconBadgeClassName}
        rowGroupKey={row.groupKey}
        rows={draggingId != null ? rows : undefined}
        draggingId={draggingId}
        dragOverId={dragOverId}
        allowedDropGroups={allowedDropGroups}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      />
    </div>
  );
};
