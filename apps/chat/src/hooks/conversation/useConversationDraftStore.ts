import {
  type ConversationDraftStore,
  createWebStorageConversationDraftStore,
} from '@epam/ai-dial-chat-hooks/conversation';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import { useEffect, useMemo } from 'react';
import { normalizeConversationId } from '../../constants/routes';
import { useUser } from '../../context/auth/UserContext';
import { StorageKey } from '../../types/storage-key';
import { toPanelConversationId } from '../../utils/conversation-id-match';
import { useUiFeature } from '../useUiFeature';

/*
 * Version segment of the storage key the panel-id keyed drafts live under.
 * Drafts written before it were keyed by the conversation's body id with only
 * the `conversations/` prefix stripped, so an application's encoded segment
 * (`My%20App`) stayed encoded; they are moved once by `migrateLegacyDrafts`.
 */
const PANEL_ID_KEYS_VERSION = 'v2';

/*
 * Moves the drafts left under the user's pre-`v2` key into `store`, which
 * keys them by panel id, and empties the old key. The old key is never written
 * again, so it marks the work still to do and a second run finds nothing.
 */
const migrateLegacyDrafts = (
  store: ConversationDraftStore,
  legacyStorageKey: string,
): void => {
  const legacyStore = createWebStorageConversationDraftStore({
    getStorage: () => window.sessionStorage,
    storageKey: legacyStorageKey,
    normalizeId: normalizeConversationId,
  });
  const legacyIds = legacyStore.listIds?.() ?? [];
  if (legacyIds.length === 0) return;
  legacyIds.forEach((legacyId) => {
    const draft = legacyStore.read(legacyId);
    if (draft != null && store.read(legacyId) == null) {
      store.write(legacyId, draft);
    }
  });
  legacyStore.clear();
};

/*
 * Returns the signed-in user's conversation-draft store, or `undefined` while
 * nobody is signed in or the `conversation-drafts` UI feature is off.
 *
 * The draft logic lives in `@epam/ai-dial-chat-hooks`; the facts below are
 * host-owned and so live here: drafts are tab-scoped (`sessionStorage`), keyed
 * per user so another account on the same tab never sees them, and indexed by
 * the panel id (the bucket-qualified path decoded exactly once) so route, list
 * and DIAL Core id forms share one entry. Route ids are encoded, so keying by
 * the raw id would split one conversation's draft between two keys. Stored
 * keys are panel ids already: read them back with `draftKeyToPanelConversationId`.
 * Callers pass the route id (encoded like a list id), not the conversation's
 * body id: a scheduler writes the body id as plain text, which a decode would
 * alter. The store is stateless over storage, so every caller can build its own.
 *
 * An `undefined` store turns every draft handler into a no-op, so the feature
 * flag gates saving, restoring and eviction in one place. Drafts left from
 * while the feature was on are discarded, so turning it back on in the same
 * tab never brings stale text back.
 */
export const useConversationDraftStore = ():
  ConversationDraftStore | undefined => {
  const { user } = useUser();
  const sub = user?.sub;
  const isEnabled = useUiFeature(OverlayFeature.ConversationDrafts);

  const store = useMemo(() => {
    if (!sub) return undefined;
    const panelStore = createWebStorageConversationDraftStore({
      getStorage: () => window.sessionStorage,
      storageKey: `${StorageKey.ConversationDrafts}:${PANEL_ID_KEYS_VERSION}:${sub}`,
      normalizeId: toPanelConversationId,
    });
    /* Runs before any caller reads, and does nothing once the old key is gone. */
    migrateLegacyDrafts(panelStore, `${StorageKey.ConversationDrafts}:${sub}`);
    return panelStore;
  }, [sub]);

  useEffect(() => {
    if (!isEnabled) store?.clear();
  }, [isEnabled, store]);

  return isEnabled ? store : undefined;
};

/**
 * Maps a stored draft key to the panel id it marks. Keys are written as panel
 * ids, so this is the identity: running them through `toPanelConversationId`
 * again would decode a literal `%25` or `%2F` in a name a second time.
 */
export const draftKeyToPanelConversationId = (key: string): string => key;
