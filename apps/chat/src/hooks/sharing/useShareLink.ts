import {
  useShareLink as useShareLinkState,
  type UseShareLinkOptions,
  type UseShareLinkResult,
} from '@epam/ai-dial-chat-hooks/sharing';
import { shareApi } from '../../server-api/api-client';
import { usePublishDependencyIconResolver } from '../publish/usePublishDependencyIconResolver';

/**
 * App-edge wrapper around the lib's `useShareLink`: supplies the app's
 * configured share client and the lookup that gives a dependency the icon of
 * the application or toolset the catalog already holds, so share popovers
 * never import `server-api`. `includeDependencies` is passed through to the lib.
 */
export const useShareLink = (
  itemId: string,
  options?: Pick<UseShareLinkOptions, 'includeDependencies'>,
): UseShareLinkResult => {
  const resolveDependencyIconUrl = usePublishDependencyIconResolver();
  return useShareLinkState(shareApi, itemId, undefined, {
    resolveDependencyIconUrl,
    includeDependencies: options?.includeDependencies,
  });
};
