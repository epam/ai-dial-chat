import { safeDecodeURI } from '../../shared/string-utils';

/**
 * Strips the leading bucket segment from a conversation id and decodes the
 * remainder exactly once, giving the plain path chat-api takes and encodes
 * once more on its way to DIAL Core.
 *
 * Pass an encoded id: a list id (DIAL Core's resource url), a route id read
 * from the address, or the id a create call returned. Never pass an id that
 * has already been decoded (for example a panel id): decoding it again would
 * rewrite a file name that literally contains `%2F` or `%25` into a
 * different resource.
 */
export const getConversationPath = (conversationId: string): string => {
  const slashIndex = conversationId.indexOf('/');
  const path =
    slashIndex === -1
      ? conversationId
      : conversationId.substring(slashIndex + 1);
  return safeDecodeURI(path);
};
