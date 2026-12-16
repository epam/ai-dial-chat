import type { ConversationSelectionAction } from '../models/conversation-selection';
import type { ConversationItem } from '../models/panel-props';

/** Returns the selected rows an action accepts, in the order given; every row when the action sets no `isApplicable`. */
export const getApplicableItems = (
  action: ConversationSelectionAction,
  selectedItems: ConversationItem[],
): ConversationItem[] =>
  action.isApplicable
    ? selectedItems.filter((item) => action.isApplicable?.(item) === true)
    : selectedItems;
