import {
  useSendOnEnterPreference,
  type SendOnEnterPreferenceStore,
} from '@epam/ai-dial-chat-hooks/preferences';
import { getSendModifierLabel } from '@epam/ai-dial-conversation-input';
import { StorageKey } from '../../types/storage-key';
import {
  getFromLocalStorage,
  setToLocalStorage,
} from '../../utils/local-storage';

/** Send-shortcut modifier glyph for this browser (`'⌘'` on macOS, `'Ctrl'` elsewhere). */
export const metaKey = getSendModifierLabel();

/*
 * One store for the whole app: the lib keys its same-tab sync by store
 * identity. The raw enum string is stored, as before the lib owned the hook.
 */
const keyboardShortcutStore: SendOnEnterPreferenceStore = {
  read: () => getFromLocalStorage(StorageKey.KeyboardShortcut),
  write: (value) => setToLocalStorage(StorageKey.KeyboardShortcut, value),
  subscribe: (notify) => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === StorageKey.KeyboardShortcut) notify();
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  },
};

/** The stored send-shortcut preference and its setter, shared by every consumer in the app. */
export const useKeyboardShortcutPreference = () =>
  useSendOnEnterPreference(keyboardShortcutStore);
