import { ConversationBulkActionKey } from '../types/conversation-bulk-action';

/** The select-mode actions the panel offers by default, in display order; change this list to add, drop or reorder them. */
export const DEFAULT_CONVERSATION_BULK_ACTION_KEYS: readonly ConversationBulkActionKey[] =
  [ConversationBulkActionKey.Export, ConversationBulkActionKey.Delete];
