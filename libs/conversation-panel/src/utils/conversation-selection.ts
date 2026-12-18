import type { ConversationSelectionAction } from '../models/conversation-selection';
import type { ConversationItem } from '../models/panel-props';

/** Returns the "N selected" text from the host's `selectedCountLabel`, or the English default `` `${count} selected` `` when it sets none. */
export const formatSelectedCount = (
  selectedCountLabel: ((count: number) => string) | undefined,
  count: number,
): string => (selectedCountLabel ?? ((n: number) => `${n} selected`))(count);

/** Returns the selected rows an action accepts, in the order given; every row when the action sets no `isApplicable`. */
export const getApplicableItems = (
  action: ConversationSelectionAction,
  selectedItems: ConversationItem[],
): ConversationItem[] =>
  action.isApplicable
    ? selectedItems.filter((item) => action.isApplicable?.(item) === true)
    : selectedItems;
