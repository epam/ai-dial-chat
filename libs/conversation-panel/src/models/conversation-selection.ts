import type { ReactNode } from 'react';
import type { ConversationSelectionActionVariant } from '../types/conversation-selection-action-variant';
import type { ConversationItem } from './panel-props';

/** One bulk action offered while the list is in select mode. */
export interface ConversationSelectionAction {
  /** Stable key; also the React key of the rendered control. */
  key: string;
  /** Visible, already-translated label; it is the control's accessible name. */
  label: string;
  /** Decorative icon shown before the label (rendered `aria-hidden`). */
  icon?: ReactNode;
  /** Visual weight of the action. Defaults to `ConversationSelectionActionVariant.Default`. */
  variant?: ConversationSelectionActionVariant;
  /** Whether the action can act on one selected row. Defaults to every row. */
  isApplicable?: (item: ConversationItem) => boolean;
  /**
   * Runs the action. `applicableItems` are the selected rows `isApplicable`
   * accepts, in list order; `selectedItems` is the whole selection, so the host
   * can say how many rows the action will skip.
   */
  onAction: (
    applicableItems: ConversationItem[],
    selectedItems: ConversationItem[],
  ) => void;
}

/** Selection state the section hands to `ConversationListHeader` in select mode. */
export interface ConversationSelectionState {
  /** Number of selected conversations, including ones the current filter hides. */
  selectedCount: number;
  /** Whether every conversation matching the current search and filter is selected. */
  isAllSelected: boolean;
  /** Whether some, but not all, of the matching conversations are selected. */
  isPartiallySelected: boolean;
  /** Disables the Select all checkbox, e.g. while loading or when nothing matches. */
  isDisabled: boolean;
}
