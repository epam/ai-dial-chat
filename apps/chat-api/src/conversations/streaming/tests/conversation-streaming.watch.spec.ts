import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DialClientService } from '../../../dial/dial-client.service';
import type { ConversationStreamingService } from '../conversation-streaming.service';
import { setupStreamingService } from './conversation-streaming.fixtures';

describe('ConversationStreamingService — watchConversation', () => {
  let service: ConversationStreamingService;
  let mockDialClient: DialClientService;

  beforeEach(() => {
    ({ service, mockDialClient } = setupStreamingService());
    vi.mocked(mockDialClient.client.subscribeToResources).mockResolvedValue({
      response: new Response('data: {}\n\n'),
    } as never);
  });

  const subscribedUrl = () =>
    (
      vi.mocked(mockDialClient.client.subscribeToResources).mock
        .calls[0][0] as { body: { resources: Array<{ url: string }> } }
    ).body.resources[0].url;

  it.each([
    [
      'a title with literal percent escapes',
      'gpt-4o__50%25 done%2FQ1__r1',
      'conversations/test-bucket/gpt-4o__50%2525%20done%252FQ1__r1',
    ],
    [
      'a title with a space',
      'gpt-4o__My chat__r2',
      'conversations/test-bucket/gpt-4o__My%20chat__r2',
    ],
  ])(
    'subscribes to the plain path of %s encoded exactly once',
    async (_name, conversationPath, resourceUrl) => {
      await service.watchConversation(
        conversationPath,
        'test-token',
        'test-bucket',
        new AbortController().signal,
      );

      expect(subscribedUrl()).toBe(resourceUrl);
    },
  );
});
