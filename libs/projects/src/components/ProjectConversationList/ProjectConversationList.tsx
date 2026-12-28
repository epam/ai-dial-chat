import {
  ActionMenu,
  buildCssVars,
  mergeClasses,
  PanelEmptyState,
} from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  type DropdownItem,
  ElementSize,
  EllipsisTooltip,
  GhostButton,
  GhostIconButton,
  LinkButton,
  LiveRegion,
  SkeletonListRows,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import {
  IconDotsVertical,
  IconPencilMinus,
  IconTrashX,
} from '@tabler/icons-react';
import { type FC, memo, useId, useMemo, useState } from 'react';
import type {
  ProjectConversationListItem,
  ProjectConversationListLabels,
  ProjectConversationListProps,
} from '../../models/project-conversation-list-props';
import styles from './ProjectConversationList.module.scss';

const SKELETON_ROW_COUNT = 3;

interface RowProps {
  item: ProjectConversationListItem;
  labels: ProjectConversationListLabels;
  rowTitleClassName: string;
  unreadRowTitleClassName: string;
  lastUsedClassName: string;
  onOpen: (id: string) => void;
  onRename?: (id: string) => void;
  onDelete?: (id: string) => void;
}

const ConversationRow: FC<RowProps> = ({
  item,
  labels,
  rowTitleClassName,
  unreadRowTitleClassName,
  lastUsedClassName,
  onOpen,
  onRename,
  onDelete,
}) => {
  const unreadId = useId();
  const lastUsedId = useId();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const isUnread = item.isUnread === true;
  const hasLastUsedText = Boolean(item.lastUsedText);
  const menuItems = useMemo<DropdownItem[]>(
    () => [
      ...(onRename
        ? [
            {
              key: 'rename',
              label: labels.renameLabel,
              icon: (
                <IconPencilMinus
                  size={DIAL_ICON_SIZE.SM}
                  aria-hidden
                  stroke={DIAL_KIT_ICON_STROKE}
                />
              ),
              onClick: () => onRename(item.id),
            },
          ]
        : []),
      ...(onDelete
        ? [
            {
              key: 'delete',
              label: labels.deleteLabel,
              icon: (
                <IconTrashX
                  size={DIAL_ICON_SIZE.SM}
                  aria-hidden
                  stroke={DIAL_KIT_ICON_STROKE}
                />
              ),
              danger: true,
              onClick: () => onDelete(item.id),
            },
          ]
        : []),
    ],
    [item.id, labels.deleteLabel, labels.renameLabel, onDelete, onRename],
  );

  return (
    <li
      className={mergeClasses(
        'group/row relative flex min-w-0 items-center gap-1 rounded-xl',
        styles.row,
      )}
    >
      <button
        type="button"
        aria-label={labels.openLabel(item.title, item.authorName)}
        aria-describedby={
          [
            isUnread ? unreadId : undefined,
            hasLastUsedText ? lastUsedId : undefined,
          ]
            .filter(Boolean)
            .join(' ') || undefined
        }
        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-3 text-start focus-visible:outline-2 focus-visible:-outline-offset-2"
        onClick={() => onOpen(item.id)}
      >
        {/* The host's leading visual, else the status point: an outline when read, filled when unread. */}
        {item.leading ?? (
          <span
            aria-hidden
            className="flex size-4 shrink-0 items-center justify-center"
          >
            <span
              className={mergeClasses(
                'size-[7.11px] rounded-full',
                isUnread ? styles.unreadDot : styles.readDot,
              )}
            />
          </span>
        )}
        <EllipsisTooltip
          text={item.title}
          className={mergeClasses(
            'min-w-0 flex-1',
            isUnread ? unreadRowTitleClassName : rowTitleClassName,
          )}
        />
        {/* The host's trailing visual, else — beside a host `leading` node, which replaces the status point — the unread dot. */}
        {item.trailing ??
          (isUnread && item.leading != null && (
            <span
              aria-hidden
              className="flex size-6 shrink-0 items-center justify-center"
            >
              <span
                className={mergeClasses(
                  'size-[7.11px] rounded-full',
                  styles.unreadDot,
                )}
              />
            </span>
          ))}
        {hasLastUsedText && (
          <span
            id={lastUsedId}
            className={mergeClasses(
              'ms-1 hidden shrink-0 whitespace-nowrap desktop:inline',
              lastUsedClassName,
              styles.lastUsed,
              menuItems.length > 0 &&
                (isMenuOpen
                  ? 'desktop:invisible'
                  : 'desktop:group-focus-within/row:invisible desktop:group-hover/row:invisible'),
            )}
          >
            {item.lastUsedText}
          </span>
        )}
      </button>
      {isUnread && (
        <span id={unreadId} className="sr-only">
          {labels.unreadLabel ?? 'Unread'}
        </span>
      )}
      {menuItems.length > 0 && (
        <div
          className={mergeClasses(
            'me-2 flex shrink-0 items-center',
            hasLastUsedText &&
              'desktop:absolute desktop:inset-y-0 desktop:inset-e-0',
          )}
        >
          <ActionMenu
            items={menuItems}
            title={labels.moreActionsLabel(item.title)}
            closeLabel={labels.closeLabel}
            placement="bottom-end"
            onOpenChange={setIsMenuOpen}
          >
            <GhostIconButton
              aria-label={labels.moreActionsLabel(item.title)}
              size={ElementSize.Small}
              className={mergeClasses(
                'shrink-0',
                !isMenuOpen &&
                  'desktop:opacity-0 desktop:group-focus-within/row:opacity-100 desktop:group-hover/row:opacity-100',
              )}
              icon={
                <IconDotsVertical
                  aria-hidden
                  size={DIAL_ICON_SIZE.SM}
                  stroke={DIAL_KIT_ICON_STROKE}
                />
              }
            />
          </ActionMenu>
        </div>
      )}
    </li>
  );
};

const ProjectConversationListComponent: FC<ProjectConversationListProps> = ({
  items,
  isLoading = false,
  hasError = false,
  onRetry,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
  isEmptyStateShown = true,
  isEmptyHeadingShown = false,
  onOpen,
  onRename,
  onDelete,
  labels,
  typography,
  colors,
}) => {
  const headingId = useId();
  const titleClassName = typography?.titleClassName ?? 'dial-body-semi-text';
  const rowTitleClassName = typography?.rowTitleClassName ?? 'dial-body-text';
  const unreadRowTitleClassName =
    typography?.unreadRowTitleClassName ?? 'dial-body-semi-text';
  const lastUsedClassName = typography?.lastUsedClassName ?? 'dial-body-text';
  const cssVars = useMemo(
    () =>
      buildCssVars({
        '--pcl-row-bg': colors?.rowBackground,
        '--pcl-read-dot': colors?.readDot,
        '--pcl-unread-dot': colors?.unreadDot,
        '--pcl-row-hover': colors?.rowHoverBackground,
        '--pcl-last-used-text': colors?.lastUsedText,
      }),
    [
      colors?.rowBackground,
      colors?.readDot,
      colors?.unreadDot,
      colors?.rowHoverBackground,
      colors?.lastUsedText,
    ],
  );
  const messageClassName = typography?.messageClassName ?? 'dial-small-text';
  const {
    showPlaceholder,
    showSkeleton,
    showContent,
    placeholderClassName,
    contentClassName,
  } = useSkeletonTiming(isLoading, { crossfade: true });
  const isEmpty = showContent && !hasError && items.length === 0;
  const showHeading = !isEmpty || isEmptyHeadingShown;

  const renderBody = () => {
    if (hasError) {
      return (
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <p aria-hidden className={mergeClasses('m-0', messageClassName)}>
            {labels.errorLabel}
          </p>
          <GhostButton label={labels.retryLabel} onClick={onRetry} />
        </div>
      );
    }
    if (isEmpty) {
      return (
        <div aria-hidden>
          <PanelEmptyState
            label={labels.emptyTitle}
            description={labels.emptyDescription}
          />
        </div>
      );
    }
    return (
      <>
        <ul className="m-0 flex min-w-0 list-none flex-col gap-2 p-0">
          {items.map((item) => (
            <ConversationRow
              key={item.id}
              item={item}
              labels={labels}
              rowTitleClassName={rowTitleClassName}
              unreadRowTitleClassName={unreadRowTitleClassName}
              lastUsedClassName={lastUsedClassName}
              onOpen={onOpen}
              onRename={onRename}
              onDelete={onDelete}
            />
          ))}
        </ul>
        {hasMore && onLoadMore && (
          <LinkButton
            className="self-start"
            label={labels.loadMoreLabel ?? 'See more'}
            disabled={isLoadingMore}
            onClick={onLoadMore}
          />
        )}
      </>
    );
  };

  const renderStatus = () => {
    if (!showContent) return null;
    if (hasError) return labels.errorLabel;
    if (isEmpty) {
      return (
        <>
          <span>{labels.emptyTitle}</span>{' '}
          <span>{labels.emptyDescription}</span>
        </>
      );
    }
    return null;
  };

  if (isEmpty && !isEmptyStateShown) return null;

  return (
    <section
      aria-labelledby={showHeading ? headingId : undefined}
      aria-label={showHeading ? undefined : labels.title}
      className="flex min-w-0 flex-col gap-2 pt-3"
      style={cssVars}
    >
      {showHeading && (
        <h2 id={headingId} className={mergeClasses('m-0', titleClassName)}>
          {labels.title}
        </h2>
      )}
      {/* Mounted across loading, error and empty so each state is announced when it replaces the previous one. */}
      <LiveRegion visuallyHidden>{renderStatus()}</LiveRegion>
      <div className="relative min-w-0">
        {showPlaceholder && (
          <SkeletonListRows
            rowCount={SKELETON_ROW_COUNT}
            className={mergeClasses('p-3', placeholderClassName)}
            label={showSkeleton ? labels.loadingLabel : undefined}
          />
        )}
        {showContent && (
          <div
            className={mergeClasses(
              'flex min-w-0 flex-col gap-2',
              contentClassName,
            )}
          >
            {renderBody()}
          </div>
        )}
      </div>
    </section>
  );
};

/** A project's conversations as a list of rows that open a chat, with an optional Rename/Delete menu per row. */
export const ProjectConversationList = memo(ProjectConversationListComponent);
