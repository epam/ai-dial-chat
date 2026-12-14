import { useCallback, useSyncExternalStore } from 'react';
import type { ConversationDraftStore } from '../conversation-draft/conversation-draft';

const EMPTY_IDS: readonly string[] = Object.freeze([]);
const getEmptyIds = (): readonly string[] => EMPTY_IDS;
const unsubscribe = (): void => {
  // An unusable store registered no listener.
};

/** Returns an observable store's draft ids, or a stable empty snapshot for an unusable store. */
export const useConversationDraftIds = (
  store: ConversationDraftStore | undefined,
): readonly string[] => {
  const subscribe = useCallback(
    (listener: () => void) => {
      if (!store?.listIds || !store.subscribe) return unsubscribe;
      return store.subscribe(listener);
    },
    [store],
  );
  const getSnapshot = useCallback(
    () => (store?.listIds && store.subscribe ? store.listIds() : EMPTY_IDS),
    [store],
  );
  return useSyncExternalStore(subscribe, getSnapshot, getEmptyIds);
};
