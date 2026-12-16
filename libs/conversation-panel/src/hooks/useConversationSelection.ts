import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ConversationItem } from '../models/panel-props';

/** Parameters of `useConversationSelection`. */
interface UseConversationSelectionParams {
  /** Every conversation the host passes the section, in list order. */
  conversations: ConversationItem[];
  /** Whether select mode is active; the selection is empty whenever it is not. */
  isActive: boolean;
}

/** Selection state and the handlers that change it. */
interface ConversationSelection {
  /** Ids of the selected conversations; keeps its identity until the selection changes. */
  selectedIds: ReadonlySet<string>;
  /** The selected conversations that are still in `conversations`, in list order. */
  selectedItems: ConversationItem[];
  /** Selects the conversation when it is not selected and deselects it otherwise. */
  toggle: (id: string) => void;
  /** Adds the given ids to the selection. */
  selectMany: (ids: string[]) => void;
  /** Removes the given ids from the selection and keeps every other selected id. */
  deselectMany: (ids: string[]) => void;
}

const EMPTY_SELECTION: ReadonlySet<string> = new Set<string>();

/** Holds the ids picked in select mode, clearing them when the mode ends and dropping ids that leave `conversations`. */
export const useConversationSelection = ({
  conversations,
  isActive,
}: UseConversationSelectionParams): ConversationSelection => {
  const [selectedIds, setSelectedIds] =
    useState<ReadonlySet<string>>(EMPTY_SELECTION);

  /* Each time the mode turns on it starts empty. */
  useEffect(() => {
    if (!isActive) {
      setSelectedIds((previous) =>
        previous.size === 0 ? previous : EMPTY_SELECTION,
      );
    }
  }, [isActive]);

  /* A chat deleted or refreshed away must never reach an action. */
  useEffect(() => {
    setSelectedIds((previous) => {
      if (previous.size === 0) return previous;
      const present = new Set(conversations.map((item) => item.id));
      const kept = [...previous].filter((id) => present.has(id));
      return kept.length === previous.size ? previous : new Set(kept);
    });
  }, [conversations]);

  /* Derived, so a count never includes an id that has already left the list. */
  const selectedItems = useMemo(
    () => conversations.filter((item) => selectedIds.has(item.id)),
    [conversations, selectedIds],
  );

  const toggle = useCallback((id: string) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const selectMany = useCallback((ids: string[]) => {
    setSelectedIds((previous) => {
      if (ids.every((id) => previous.has(id))) return previous;
      return new Set([...previous, ...ids]);
    });
  }, []);

  const deselectMany = useCallback((ids: string[]) => {
    setSelectedIds((previous) => {
      if (!ids.some((id) => previous.has(id))) return previous;
      const removed = new Set(ids);
      return new Set([...previous].filter((id) => !removed.has(id)));
    });
  }, []);

  return { selectedIds, selectedItems, toggle, selectMany, deselectMany };
};
