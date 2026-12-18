import { buildCssVars, mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  Button,
  ButtonAppearance,
  ButtonVariant,
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  Dropdown,
  type DropdownItem,
} from '@epam/ai-dial-ui-kit';
import { IconDots } from '@tabler/icons-react';
import { type FC, memo, useMemo } from 'react';
import { CONVERSATION_PANEL_CLASS } from '../../constants/public-class-names';
import type { ConversationSelectionBarColors } from '../../models/conversation-list-section';
import type { ConversationSelectionAction } from '../../models/conversation-selection';
import type { ConversationItem } from '../../models/panel-props';
import { ConversationSelectionActionVariant } from '../../types/conversation-selection-action-variant';
import { getApplicableItems } from '../../utils/conversation-selection';
import styles from './SelectionActionBar.module.scss';

/** The most actions the bar shows inline; with more, the first stays inline and the rest move into the "More" menu. */
const MAX_INLINE_ACTIONS = 2;

/** Props for `SelectionActionBar`. */
export interface SelectionActionBarProps {
  /** The bulk actions to offer, in display order. */
  actions: ConversationSelectionAction[];
  /** The selected conversations, in list order. */
  selectedItems: ConversationItem[];
  /** Disables every action while the host loads the list. Defaults to `false`. */
  isLoading?: boolean;
  /** Accessible name of the bar. Defaults to `'Selection actions'`. */
  groupLabel?: string;
  /** Accessible name of the overflow button. Defaults to `'More actions'`. */
  moreLabel?: string;
  /** Tooltip of a disabled action when rows are selected but none applies. Defaults to `'Not available for the selected chats'`. */
  unavailableLabel?: string;
  /** Colour overrides, applied as CSS custom properties. */
  colors?: ConversationSelectionBarColors;
  /** Extra class name(s) merged onto the bar root. */
  className?: string;
}

/** The bar below the conversation list that runs the select-mode actions on the selected rows. */
export const SelectionActionBar: FC<SelectionActionBarProps> = memo(
  ({
    actions,
    selectedItems,
    isLoading = false,
    groupLabel = 'Selection actions',
    moreLabel = 'More actions',
    unavailableLabel = 'Not available for the selected chats',
    colors,
    className,
  }) => {
    const rows = useMemo(
      () =>
        actions.map((action) => {
          const applicableItems = getApplicableItems(action, selectedItems);
          return {
            action,
            applicableItems,
            isDisabled: isLoading || applicableItems.length === 0,
          };
        }),
      [actions, selectedItems, isLoading],
    );

    const cssVars = buildCssVars({
      '--cp-selection-bar-border': colors?.border,
      '--cp-selection-bar-bg': colors?.background,
    });

    const hasOverflow = rows.length > MAX_INLINE_ACTIONS;
    const inlineRows = hasOverflow ? rows.slice(0, 1) : rows;
    const overflowRows = hasOverflow ? rows.slice(1) : [];
    /* The reason is only worth a tooltip once the user has picked rows. */
    const isUnavailableExplained = selectedItems.length > 0 && !isLoading;

    const overflowItems: DropdownItem[] = overflowRows.map(
      ({ action, applicableItems, isDisabled }) => ({
        key: action.key,
        label: action.label,
        icon: action.icon,
        danger: action.variant === ConversationSelectionActionVariant.Danger,
        disabled: isDisabled,
        onClick: () => action.onAction(applicableItems, selectedItems),
      }),
    );

    return (
      <div
        role="group"
        aria-label={groupLabel}
        style={cssVars}
        className={mergeClasses(
          'flex items-center gap-2 px-3 py-3',
          styles.bar,
          className,
          CONVERSATION_PANEL_CLASS.selectionBar,
        )}
      >
        {inlineRows.map(({ action, applicableItems, isDisabled }) => (
          <Button
            key={action.key}
            variant={
              action.variant === ConversationSelectionActionVariant.Danger
                ? ButtonVariant.Danger
                : ButtonVariant.Neutral
            }
            appearance={ButtonAppearance.Outlined}
            label={action.label}
            iconBefore={action.icon}
            disabled={isDisabled}
            tooltipProps={
              isDisabled && isUnavailableExplained
                ? { tooltip: unavailableLabel }
                : undefined
            }
            className="min-w-0 flex-1"
            onClick={() => action.onAction(applicableItems, selectedItems)}
          />
        ))}
        {hasOverflow && (
          <Dropdown
            items={overflowItems}
            placement="top-end"
            matchReferenceWidth={false}
          >
            <Button
              variant={ButtonVariant.Neutral}
              appearance={ButtonAppearance.Outlined}
              iconBefore={
                <IconDots
                  size={DIAL_ICON_SIZE.MD}
                  stroke={DIAL_KIT_ICON_STROKE}
                  aria-hidden
                />
              }
              aria-label={moreLabel}
              disabled={isLoading}
              className="w-10 shrink-0 px-0!"
            />
          </Dropdown>
        )}
      </div>
    );
  },
);
