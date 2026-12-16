import type { ProjectConversationListDataItem } from '@epam/ai-dial-chat-hooks/project';
import type { ProjectConversationListItem } from '@epam/ai-dial-projects';
import { useEffect, useMemo, useState } from 'react';
import { formatProjectChatLastUsed } from '../../utils/project-chat-last-used';
import { useLanguage } from '../language/useLanguage';

const LAST_USED_REFRESH_INTERVAL_MS = 60 * 1000;

/** Adds localized last-used text to chat rows and refreshes relative times once a minute. */
export const useProjectChatLastUsedItems = (
  items: readonly ProjectConversationListDataItem[],
): ProjectConversationListItem[] => {
  const { displayLanguage } = useLanguage();
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const interval = setInterval(
      () => setNow(Date.now()),
      LAST_USED_REFRESH_INTERVAL_MS,
    );
    return () => clearInterval(interval);
  }, []);

  return useMemo(
    () =>
      items.map(({ updatedAt, ...item }) => ({
        ...item,
        lastUsedText: formatProjectChatLastUsed(
          updatedAt,
          displayLanguage,
          now,
        ),
      })),
    [items, displayLanguage, now],
  );
};
