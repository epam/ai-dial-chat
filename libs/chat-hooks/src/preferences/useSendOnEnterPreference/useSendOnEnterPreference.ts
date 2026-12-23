import {
  parseSendOnEnter,
  type SendOnEnter,
} from '@epam/ai-dial-conversation-input';
import { useCallback, useSyncExternalStore } from 'react';
import type {
  SendOnEnterPreferenceResult,
  SendOnEnterPreferenceStore,
} from '../models';

/*
 * Same-tab listeners per store, so two hosts or two stores never cross-talk.
 * Hosts create the store once at module scope, so identity is stable.
 */
const storeListeners = new WeakMap<
  SendOnEnterPreferenceStore,
  Set<() => void>
>();

const notifyStore = (store: SendOnEnterPreferenceStore): void => {
  storeListeners.get(store)?.forEach((listener) => listener());
};

/** Returns the send-shortcut preference read from a host store, and a setter that writes it and updates every consumer of that store. */
export const useSendOnEnterPreference = (
  store: SendOnEnterPreferenceStore,
): SendOnEnterPreferenceResult => {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const listeners = storeListeners.get(store) ?? new Set<() => void>();
      listeners.add(onChange);
      storeListeners.set(store, listeners);
      const unsubscribeHost = store.subscribe?.(onChange);

      return () => {
        listeners.delete(onChange);
        unsubscribeHost?.();
      };
    },
    [store],
  );

  const getSnapshot = useCallback(
    (): SendOnEnter => parseSendOnEnter(store.read()),
    [store],
  );

  const preference = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const setPreference = useCallback(
    (value: SendOnEnter) => {
      store.write(value);
      notifyStore(store);
    },
    [store],
  );

  return { preference, setPreference };
};
