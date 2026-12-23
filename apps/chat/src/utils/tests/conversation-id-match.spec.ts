import { toConversationListId } from '@epam/ai-dial-chat-hooks/conversation';
import { describe, expect, it } from 'vitest';
import {
  conversationIdsMatch,
  isProjectConversationId,
  matchesPanelConversationId,
  toPanelConversationId,
} from '../conversation-id-match';

describe('isProjectConversationId', () => {
  it.each([
    'projects/bucket/q4/.conversations/chat',
    'projects/bucket/team/q4/.conversations/model__50%2525%20done__1',
    'conversations/projects/bucket/q4/.conversations/chat',
    '/conversations/projects/bucket/q4/.conversations/chat',
  ])('recognizes project chat %s', (id) => {
    expect(isProjectConversationId(id)).toBe(true);
  });

  it.each([
    'conversations/bucket/model__chat__1',
    'bucket/model__chat__1',
    'projects/bucket/q4',
    'projects/bucket/q4/files/context/file.txt',
    'projects/bucket/q4/conversations/chat',
  ])('does not classify %s as a project chat', (id) => {
    expect(isProjectConversationId(id)).toBe(false);
  });
});

describe('conversationIdsMatch with toConversationListId', () => {
  it('matches the list id of a conversation with its route form', () => {
    const conversationId = 'bucket-1/gpt-4__My chat';
    expect(
      conversationIdsMatch(
        toConversationListId(conversationId),
        conversationId,
      ),
    ).toBe(true);
  });
});

describe('conversationIdsMatch', () => {
  it('matches list ids with route ids regardless of conversations/ prefix', () => {
    expect(
      conversationIdsMatch(
        'conversations/bucket/gemini__hello__11111111-1111-1111-1111-111111111111',
        'bucket/gemini__hello__11111111-1111-1111-1111-111111111111',
      ),
    ).toBe(true);
  });

  it('matches percent-encoded and decoded path segments', () => {
    expect(
      conversationIdsMatch(
        'conversations/bucket/gemini__My%20chat',
        'bucket/gemini__My chat',
      ),
    ).toBe(true);
  });
});

describe('toPanelConversationId', () => {
  it('decodes percent-encoded path segments', () => {
    expect(
      toPanelConversationId('conversations/bucket/gemini__My%20chat'),
    ).toBe('bucket/gemini__My chat');
  });
});

describe('matchesPanelConversationId', () => {
  const listId = 'conversations/bkt/gpt-4o__50%2525%20done%252FQ1__r1';
  const panelId = toPanelConversationId(listId);

  it('matches a name with a literal escape without decoding the panel id again', () => {
    expect(panelId).toBe('bkt/gpt-4o__50%25 done%2FQ1__r1');
    expect(matchesPanelConversationId(listId, panelId)).toBe(true);
    expect(
      matchesPanelConversationId(
        'bkt/gpt-4o__50%2525%20done%252FQ1__r1',
        panelId,
      ),
    ).toBe(true);
    expect(conversationIdsMatch(listId, panelId)).toBe(false);
  });

  it('does not match the decoded variant of the name', () => {
    expect(
      matchesPanelConversationId(
        'conversations/bkt/gpt-4o__50%25%20done/Q1__r1',
        panelId,
      ),
    ).toBe(false);
  });
});
