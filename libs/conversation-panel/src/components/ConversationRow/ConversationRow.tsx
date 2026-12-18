import {
  DeploymentIcon,
  FilterTab,
  mergeClasses,
} from '@epam/ai-dial-chat-shared';
import {
  Button,
  CheckboxBox,
  DIAL_ICON_SIZE,
  Highlight,
  Skeleton,
  SkeletonTone,
  SkeletonVariant,
  type DropdownItem,
} from '@epam/ai-dial-ui-kit';
import {
  memo,
  useCallback,
  useMemo,
  type DragEvent,
  type FC,
  type PointerEvent,
} from 'react';
import { CONVERSATION_PANEL_CLASS } from '../../constants/public-class-names';
import { useLongPress } from '../../hooks/useLongPress';
import { useRowActions } from '../../hooks/useRowActions';
import { ConversationItem } from '../../models/panel-props';
import type { NestedRowPosition } from '../../models/pinned-projects';
import type { VirtualRow } from '../../models/virtual-row';
import { ConversationRowVariant } from '../../types/conversation-row-variant';
import {
  getButtonPaddingEnd,
  getNestedRowProps,
} from '../../utils/conversation-row';
import { getDropAfterId } from '../../utils/drag';
import styles from '../ConversationPanel/ConversationPanel.module.scss';
import { RowActionsMenu } from '../RowActionsMenu/RowActionsMenu';
import { RowLink } from '../RowLink/RowLink';

/** Props for `ConversationRow`. */
export interface ConversationRowProps {
  /** The conversation item to display. */
  item: ConversationItem;
  /** Whether this row is currently active/selected. */
  isActive: boolean;
  /** Called when the user clicks the row to select the conversation. */
  onSelectConversation: (id: string) => void;
  /** Current search query — matched text in the title is highlighted. */
  searchQuery?: string;
  /** Builds dropdown actions for this row. When absent or empty, the action trigger is not rendered. */
  getActions?: (item: ConversationItem) => DropdownItem[];
  /** Called when this row's action menu opens. */
  onActionMenuOpen?: (
    item: ConversationItem,
    trigger: HTMLButtonElement,
  ) => void;
  /** Accessible label for the actions trigger button. Defaults to `"More actions"`. */
  actionsLabel?: string;
  /** Typography class for the conversation title text. Defaults to `'dial-small-text'`. */
  itemTitleClassName?: string;
  /** Typography class for the title of an unread conversation. Defaults to `'dial-small-semi-text'`. */
  unreadItemTitleClassName?: string;
  /** Typography class of the draft label. Defaults to `'dial-small-text'`. */
  draftLabelClassName?: string;
  /** CSS class applied to the icon badge. Defaults to `'rounded-full'`. */
  itemIconBadgeClassName?: string;
  /** Accessible (visually hidden) label announced for the unread indicator dot. Defaults to `"Unread"`. */
  unreadIndicatorLabel?: string;
  /** Visible text after the title when `hasDraft` is set. Defaults to `'(draft)'`. */
  draftLabel?: string;
  /** Presentation of the row's leading slot and metrics. Defaults to `ConversationRowVariant.Avatar`. */
  variant?: ConversationRowVariant;
  /** Renders the row nested under a pinned project: indented, with its guide-line segment and level-2 ARIA position. */
  nesting?: NestedRowPosition;
  /** Group this row belongs to — required to enable drag-and-drop. */
  rowGroupKey?: FilterTab;
  /** The full virtual rows array — used to compute drop position. */
  rows?: VirtualRow[];
  /** Id of the conversation currently being dragged. `null` when no drag is active. */
  draggingId?: string | null;
  /** Id of the row currently under the drag cursor. */
  dragOverId?: string | null;
  /** Groups that are valid drop targets for the current drag. `null` when no drag is active. */
  allowedDropGroups?: Set<FilterTab> | null;
  /** Called when the user starts dragging this row. */
  onDragStart?: (id: string) => void;
  /** Called when the drag ends (drop or cancel). */
  onDragEnd?: () => void;
  /** Called when the drag cursor enters this row. */
  onDragOver?: (id: string) => void;
  /** Called when the drag cursor leaves this row. */
  onDragLeave?: () => void;
  /** Called when the user drops onto this row. */
  onDrop?: (
    targetId: string,
    targetGroupKey: FilterTab,
    afterId: string | null,
  ) => void;
  /** Renders the row as a checkbox toggle: no link, no actions menu, no drag-and-drop. Defaults to `false`. */
  isSelectionMode?: boolean;
  /** Whether the row is selected; read only in select mode. Defaults to `false`. */
  isSelected?: boolean;
  /** Called with the conversation `id` when the row is toggled in select mode. */
  onToggleSelected?: (id: string) => void;
  /** Called with the conversation `id` when a touch stays on the row long enough to ask for select mode. Nothing is recognised when absent, in select mode and on a nested row. */
  onLongPress?: (id: string) => void;
}

/*
 * The ⋮ trigger sits inside the row's `li`, and its menu is portalled out of
 * it yet still bubbles React events to it: neither may start the long-press.
 */
const isPressOnRowActions = (event: PointerEvent<Element>): boolean => {
  const { target, currentTarget } = event;
  return (
    target instanceof Element &&
    (target.closest('[data-row-actions]') != null ||
      !currentTarget.contains(target))
  );
};

const ConversationRowComponent: FC<ConversationRowProps> = ({
  item,
  isActive,
  onSelectConversation,
  searchQuery = '',
  getActions,
  onActionMenuOpen,
  actionsLabel = 'More actions',
  itemTitleClassName = 'dial-small-text',
  unreadItemTitleClassName = 'dial-small-semi-text',
  draftLabelClassName = 'dial-small-text',
  itemIconBadgeClassName,
  unreadIndicatorLabel = 'Unread',
  draftLabel = '(draft)',
  variant = ConversationRowVariant.Avatar,
  nesting,
  rowGroupKey,
  rows,
  draggingId,
  dragOverId,
  allowedDropGroups,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
  isSelectionMode = false,
  isSelected = false,
  onToggleSelected,
  onLongPress,
}) => {
  /* A host's new `getActions` (e.g. a landed revoke-count lookup) still
     refreshes an open menu. */
  const {
    menuItems,
    hasActions,
    isMenuOpen,
    handleOpenChange: handleMenuOpenChange,
    handleOpen: handleMenuOpen,
  } = useRowActions(item, getActions, onActionMenuOpen);

  const deploymentIconLabels = useMemo(
    () => ({ tooltip: item.iconTooltip }),
    [item.iconTooltip],
  );
  const deploymentIconStyles = useMemo(
    () => ({ badgeClassName: itemIconBadgeClassName }),
    [itemIconBadgeClassName],
  );

  const isIndicator = variant === ConversationRowVariant.Indicator;

  /*
   * Called before the select-mode branch on purpose: the touch that starts
   * select mode ends on this same row, now a checkbox, and its click must not
   * toggle the row that was just picked.
   */
  const isLongPressEnabled =
    onLongPress != null && !isSelectionMode && nesting == null;
  const { handlers: longPressHandlers, cancel: cancelLongPress } = useLongPress(
    {
      onLongPress: isLongPressEnabled ? () => onLongPress(item.id) : undefined,
      shouldIgnorePress: isPressOnRowActions,
    },
  );

  const renderAvatar = () => {
    if (item.leadingIcon) {
      return (
        <span className="flex size-6 shrink-0 items-center justify-center">
          {item.leadingIcon}
        </span>
      );
    }
    return item.isIconLoading ? (
      <Skeleton
        variant={SkeletonVariant.Circular}
        width={DIAL_ICON_SIZE.LG}
        height={DIAL_ICON_SIZE.LG}
        tone={SkeletonTone.Sunken}
        aria-hidden
      />
    ) : (
      <DeploymentIcon
        src={item.iconUrl}
        size={DIAL_ICON_SIZE.LG}
        initialsName={item.iconTooltip ?? ''}
        labels={deploymentIconLabels}
        styles={deploymentIconStyles}
      />
    );
  };
  const avatar = renderAvatar();

  const buttonPaddingEnd = getButtonPaddingEnd(hasActions, isMenuOpen, variant);

  /*
   * The dot sits in a 24px trailing slot. Whenever the actions trigger is shown
   * (hover, focus-within, open menu) the dot is hidden so the trigger takes that
   * spot; the visually hidden label keeps announcing the unread state.
   */
  const leadingIndicator = (
    <span className="flex size-6 shrink-0 items-center justify-center">
      <span
        className={mergeClasses(
          'size-[7.11px] rounded-full',
          item.isUnread ? styles.unreadDot : styles.indicatorDot,
        )}
        aria-hidden
      />
      {item.isUnread && <span className="sr-only">{unreadIndicatorLabel}</span>}
    </span>
  );

  const unreadIndicator =
    item.isUnread && !isIndicator ? (
      <span className="flex size-6 shrink-0 items-center justify-center">
        <span
          className={mergeClasses(
            'size-[7.11px] rounded-full',
            styles.unreadDot,
            hasActions &&
              (isMenuOpen
                ? 'opacity-0'
                : 'group-focus-within/conversation:opacity-0 group-hover/conversation:opacity-0'),
          )}
          aria-hidden
        />
        <span className="sr-only">{unreadIndicatorLabel}</span>
      </span>
    ) : undefined;

  const isDragEnabled = rowGroupKey != null;

  const handleDragLeave = useCallback(
    (e: DragEvent<HTMLLIElement>) => {
      // Only clear dragOver when truly leaving the row (not moving between child elements)
      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
        onDragLeave?.();
      }
    },
    [onDragLeave],
  );

  const handleDrop = useCallback(
    (e: DragEvent<HTMLLIElement>) => {
      if (!rowGroupKey || !rows || !onDrop) return;
      e.preventDefault();
      const afterId = getDropAfterId(e, item.id, rows, rowGroupKey);
      onDrop(item.id, rowGroupKey, afterId);
    },
    [item.id, rows, rowGroupKey, onDrop],
  );

  const isDragging = item.id === draggingId;
  const isDropTarget = item.id === dragOverId;
  const isDropAllowed =
    rowGroupKey != null && (allowedDropGroups?.has(rowGroupKey) ?? false);
  const isDragActive = draggingId != null;
  const nestedRowProps = nesting ? getNestedRowProps(nesting) : undefined;
  const title = (
    <Highlight
      text={item.title}
      query={searchQuery}
      className={mergeClasses(
        item.isUnread ? unreadItemTitleClassName : itemTitleClassName,
        item.hasDraft && 'min-w-0 flex-initial',
      )}
      maxLines={1}
    />
  );
  const rowLabel = item.hasDraft ? (
    <span className="flex min-w-0 items-baseline gap-1">
      {title}
      <span
        className={mergeClasses(
          'shrink-0',
          styles.draftLabel,
          draftLabelClassName,
        )}
      >
        {draftLabel}
      </span>
    </span>
  ) : (
    title
  );

  /* A checkbox toggle: selecting never navigates, and the actions menu and drag-and-drop are off. */
  if (isSelectionMode) {
    return (
      <li
        {...longPressHandlers}
        aria-current={isActive ? 'page' : undefined}
        className={mergeClasses('group/conversation relative', styles.row)}
      >
        <Button
          role="checkbox"
          aria-checked={isSelected}
          onClick={() => onToggleSelected?.(item.id)}
          iconBefore={
            <span className="flex size-6 shrink-0 items-center justify-center">
              <CheckboxBox isSelected={isSelected} />
              {item.isUnread && (
                <span className="sr-only">{unreadIndicatorLabel}</span>
              )}
            </span>
          }
          label={rowLabel}
          textClassName="min-w-0 flex-1"
          className={mergeClasses(
            /* The 2px gap of the Indicator variant is sized for the dot; a checkbox box needs 8px before the title. */
            'h-8 w-full justify-start gap-2 py-2 after:pointer-events-none',
            isIndicator ? 'ps-2 pe-2' : 'ps-3 pe-3',
            styles.item,
            isIndicator && styles.itemIndicator,
            isSelected && styles.itemSelected,
            CONVERSATION_PANEL_CLASS.rowCheckbox,
          )}
        />
      </li>
    );
  }

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <li
      {...longPressHandlers}
      {...nestedRowProps}
      className={mergeClasses(
        'group/conversation relative',
        styles.row,
        nestedRowProps?.className,
        isDragging && 'cursor-grabbing opacity-50',
        isDropTarget && isDropAllowed && 'rounded',
        isDropTarget && isDropAllowed && styles.dropZoneActive,
        isDragActive && !isDragging && !isDropAllowed && 'cursor-not-allowed',
      )}
      draggable={isDragEnabled || undefined}
      onDragStart={
        isDragEnabled
          ? () => {
              cancelLongPress();
              onDragStart?.(item.id);
            }
          : undefined
      }
      onDragEnd={isDragEnabled ? onDragEnd : undefined}
      onDragOver={
        isDragEnabled
          ? (e) => {
              e.preventDefault();
              onDragOver?.(item.id);
            }
          : undefined
      }
      onDragLeave={isDragEnabled ? handleDragLeave : undefined}
      onDrop={isDragEnabled ? handleDrop : undefined}
    >
      <RowLink
        href={item.href}
        onSelect={() => onSelectConversation(item.id)}
        iconBefore={isIndicator ? leadingIndicator : avatar}
        label={rowLabel}
        iconAfter={unreadIndicator}
        textClassName="min-w-0 flex-1"
        aria-current={isActive ? 'page' : undefined}
        className={mergeClasses(
          /* The row's corner radius comes from `styles.item` (--cp-row-radius). */
          'h-8 w-full justify-start py-2 after:pointer-events-none',
          isIndicator ? 'gap-0.5 ps-2' : 'gap-2 ps-3',
          buttonPaddingEnd,
          styles.item,
          isIndicator && styles.itemIndicator,
          isActive && styles.itemActive,
          isMenuOpen && styles.itemActive,
        )}
      />

      {hasActions && (
        <RowActionsMenu
          items={menuItems}
          isOpen={isMenuOpen}
          onOpenChange={handleMenuOpenChange}
          onOpen={handleMenuOpen}
          actionsLabel={actionsLabel}
          variant={variant}
        />
      )}
    </li>
  );
};

/** Single draggable conversation row rendered inside the virtualised list or a static `ConversationGroup`. */
export const ConversationRow = memo(ConversationRowComponent);
