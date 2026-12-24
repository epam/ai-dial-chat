import { useMarkdownImagePolicy } from '@epam/ai-dial-chat-shared';
import { useMemo } from 'react';
import { createAttachmentDisplayResolvers } from '../../utils/attachment-display-resolvers';

/**
 * Memoized attachment display resolvers bound to the active image policy.
 * The result changes only when the policy does, so mapped attachments refresh
 * on a config change and stay stable otherwise.
 */
export const useAttachmentDisplayResolvers = () => {
  const { isImageAllowed } = useMarkdownImagePolicy();

  return useMemo(
    () => createAttachmentDisplayResolvers(isImageAllowed),
    [isImageAllowed],
  );
};
