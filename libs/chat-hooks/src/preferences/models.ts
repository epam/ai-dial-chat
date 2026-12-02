import type { SendOnEnter } from '@epam/ai-dial-conversation-input';

/** Host-owned storage for the send-shortcut preference; the host chooses the key and the stored format. */
export interface SendOnEnterPreferenceStore {
  /** Returns the stored value as-is; the hook normalises it. */
  read: () => unknown;
  /** Persists a new preference. */
  write: (value: SendOnEnter) => void;
  /** Subscribes to changes made outside this tab (e.g. `storage` events) and returns an unsubscribe function. */
  subscribe?: (notify: () => void) => () => void;
}

/** Result of `useSendOnEnterPreference`. */
export interface SendOnEnterPreferenceResult {
  /** The current, normalised preference. */
  preference: SendOnEnter;
  /** Stores a new preference and updates every mounted consumer of the same store. */
  setPreference: (value: SendOnEnter) => void;
}
