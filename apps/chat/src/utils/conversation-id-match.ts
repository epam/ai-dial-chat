import {
  PROJECT_CONVERSATIONS_SEGMENT,
  safeDecodeURIComponent,
} from '@epam/ai-dial-chat-hooks/utils';
import { normalizeConversationId } from '../constants/routes';

/** Recognizes a project chat from its full resource, panel or route id without decoding its name. */
export const isProjectConversationId = (id: string): boolean => {
  const segments = normalizeConversationId(id).split('/');
  return (
    segments[0] === 'projects' &&
    segments.length >= 5 &&
    segments[segments.length - 2] === PROJECT_CONVERSATIONS_SEGMENT
  );
};

/** Canonical id used in the conversation panel and route matching. */
export const toPanelConversationId = (id: string): string =>
  normalizeConversationId(safeDecodeURIComponent(id));

/**
 * Compares conversation ids from the URL, list API, and DIAL Core resource URLs.
 * Both arguments must be encoded ids: a panel id is already decoded, so compare
 * it with `matchesPanelConversationId` instead.
 */
export const conversationIdsMatch = (left: string, right: string): boolean =>
  toPanelConversationId(left) === toPanelConversationId(right);

/**
 * Whether an encoded id (list, route or DIAL Core url) names the conversation
 * of a panel id. Only the encoded side is decoded: decoding a panel id again
 * would turn a name that literally contains `%2F` into a different path.
 */
export const matchesPanelConversationId = (
  id: string,
  panelId: string,
): boolean => toPanelConversationId(id) === panelId;
