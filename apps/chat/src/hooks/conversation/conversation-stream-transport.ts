import type { ConversationResponseDto } from '@epam/ai-dial-chat-api-client';
import type { ConversationStreamTransport } from '@epam/ai-dial-chat-hooks/conversation';
import type { Conversation } from '@epam/ai-dial-chat-shared';
import {
  streamCompletion,
  stopCompletion,
} from '../../server-api/chat-stream.api';
import {
  attachToGeneration,
  getConversation,
  saveConversation,
  watchConversation,
} from '../../server-api/conversations.api';

/**
 * App-owned implementation of the library's `ConversationStreamTransport`
 * contract, wrapping the BFF fetch/CSRF/SSE-decoding logic in
 * `server-api/chat-stream.api.ts` and the generated-client calls in
 * `server-api/conversations.api.ts`. Never re-exposed as a hook — it holds
 * no state of its own.
 */
export const conversationStreamTransport: ConversationStreamTransport = {
  streamCompletion: (
    path,
    message,
    model,
    options,
    customContent,
    generationId,
    mode,
    messageIndex,
    clientChannelId,
  ) =>
    streamCompletion(
      path,
      message,
      model,
      options,
      customContent,
      generationId,
      mode,
      messageIndex,
      clientChannelId,
    ),
  stopCompletion: (params) => stopCompletion(params),
  watchConversation: (path, signal) => watchConversation(path, signal),
  attachToGeneration: (path, signal) => attachToGeneration(path, signal),
  getConversation: async (conversationId, signal) =>
    (await getConversation(conversationId, signal)) as Conversation,
  saveConversation: async (path, conversation, options) =>
    (await saveConversation(
      path,
      conversation as unknown as ConversationResponseDto,
      undefined,
      options,
    )) as Conversation,
};

/**
 * Logs the raw error of a failed completion stream. The message bubble shows
 * only localized or upstream-supplied text ([#8979](https://github.com/epam/ai-dial-chat/issues/8979)), so the transport
 * detail (e.g. `Failed to fetch`) is kept for debugging here instead.
 */
export const logConversationStreamError = (error: Error): void => {
  console.error('Conversation stream failed', error);
};
