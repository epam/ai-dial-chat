import type { ConversationListItemDto } from '@epam/ai-dial-chat-api-client';
import { describe, expect, it, vi } from 'vitest';
import { isRegularConversationReadOnly } from '../regular-conversation-data-source';

vi.mock('../../../server-api/api-client', () => ({ conversationsApi: {} }));
vi.mock('../../../server-api/conversations.api', () => ({
  getConversation: vi.fn(),
  saveConversation: vi.fn(),
}));
vi.mock('../conversation-stream-transport', () => ({
  conversationStreamTransport: {},
}));

const item = (
  id: string,
  flags: Partial<ConversationListItemDto> = {},
): ConversationListItemDto =>
  ({
    id,
    title: id,
    isReadonly: false,
    sharedWithMe: false,
    publishedWithMe: false,
    ...flags,
  }) as ConversationListItemDto;

describe('isRegularConversationReadOnly', () => {
  it('finds a listed conversation DIAL Core lists with a raw reserved character', () => {
    /* DIAL Core keeps `:` raw; the route id carries it encoded. */
    const conversations = [
      item('conversations/owner/gpt-4o__a:b__r1', { sharedWithMe: true }),
    ];

    expect(
      isRegularConversationReadOnly(
        'owner/gpt-4o__a%3Ab__r1',
        conversations,
        'owner',
      ),
    ).toBe(true);
  });

  it('reads the flags of the listed conversation, not the bucket fallback', () => {
    const conversations = [item('conversations/other/gpt-4o__My%20chat__r1')];

    expect(
      isRegularConversationReadOnly(
        'other/gpt-4o__My%20chat__r1',
        conversations,
        'me',
      ),
    ).toBe(false);
  });

  it('does not take a conversation whose id merely contains the route id', () => {
    const conversations = [
      item('conversations/me/gpt-4o__chat__r1-copy', { isReadonly: true }),
    ];

    expect(
      isRegularConversationReadOnly('me/gpt-4o__chat__r1', conversations, 'me'),
    ).toBe(false);
  });

  it('falls back to the bucket when the conversation is not listed yet', () => {
    expect(isRegularConversationReadOnly('other/x', [], 'me')).toBe(true);
    expect(isRegularConversationReadOnly('me/x', [], 'me')).toBe(false);
  });
});
