/** Host-supplied id matching and active-row exclusion for draft marks. */
export interface ConversationDraftMarksOptions {
  /** Maps stored draft ids to the form used by panel items. */
  toPanelConversationId: (id: string) => string;
  /** Canonical id of the open conversation, which is never marked. Defaults to `undefined`. */
  activeConversationId?: string;
}

/** An item's original fields with its draft flag widened to a boolean. */
export type ConversationDraftMarkedItem<T> = {
  [Key in keyof T]: Key extends 'hasDraft' ? boolean : T[Key];
} & {
  /** Display flag after draft matching and active-row exclusion. */
  hasDraft?: boolean;
};

/** Marks matching, inactive items without mutating the list or copying unchanged items. */
export const applyConversationDraftMarks = <
  T extends { id: string; hasDraft?: boolean },
>(
  items: T[],
  draftIds: readonly string[],
  {
    toPanelConversationId,
    activeConversationId,
  }: ConversationDraftMarksOptions,
): ConversationDraftMarkedItem<T>[] => {
  const ids = new Set(draftIds.map(toPanelConversationId));
  let hasChanges = false;
  const marked = items.map((item) => {
    const hasDraft = item.id !== activeConversationId && ids.has(item.id);
    if ((item.hasDraft === true) === hasDraft) return item;
    hasChanges = true;
    return { ...item, hasDraft };
  });
  return (hasChanges ? marked : items) as ConversationDraftMarkedItem<T>[];
};
