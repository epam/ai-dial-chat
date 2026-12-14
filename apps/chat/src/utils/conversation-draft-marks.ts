import type { ConversationItem } from '@epam/ai-dial-conversation-panel';

/** Returns a per-item memoiser for draft and unread display variants. */
export const createConversationDisplayItemCache = () => {
  const cache = new WeakMap<ConversationItem, ConversationItem>();
  return (
    original: ConversationItem,
    marked: ConversationItem,
  ): ConversationItem => {
    if (marked === original) return original;
    const cached = cache.get(original);
    if (
      cached &&
      cached.hasDraft === marked.hasDraft &&
      cached.isUnread === marked.isUnread
    )
      return cached;
    cache.set(original, marked);
    return marked;
  };
};
