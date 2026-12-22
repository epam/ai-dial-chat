import { splitProjectConversationId } from '@epam/ai-dial-chat-hooks/project';
import { safeDecodeURIComponent } from '@epam/ai-dial-chat-hooks/utils';
import { normalizeConversationId } from '../constants/routes';

/** Recognizes a project chat from its full resource, panel or route id without decoding its name. */
export const isProjectConversationId = (id: string): boolean =>
  splitProjectConversationId(normalizeConversationId(id)) !== null;

/** Canonical id used in the conversation panel and route matching. */
export const toPanelConversationId = (id: string): string =>
  normalizeConversationId(safeDecodeURIComponent(id));

/** Compares conversation ids from the URL, list API, and DIAL Core resource URLs. */
export const conversationIdsMatch = (left: string, right: string): boolean =>
  toPanelConversationId(left) === toPanelConversationId(right);
