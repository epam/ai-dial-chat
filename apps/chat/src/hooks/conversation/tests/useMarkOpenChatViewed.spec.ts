import type { Conversation } from '@epam/ai-dial-chat-shared';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useMarkOpenChatViewed } from '../useMarkOpenChatViewed';

const ID = 'conversations/b/a';
const CONVERSATION = { id: ID } as Conversation;

type Rows = Parameters<typeof useMarkOpenChatViewed>[0]['conversations'];

const unreadRow = (overrides: Record<string, unknown> = {}) =>
  [{ id: ID, isUnread: true, ...overrides }] as unknown as Rows;

interface HookProps {
  conversationId?: string;
  conversations?: Rows;
  shouldMarkOpenChatViewed?: boolean;
  isFetching?: boolean;
  loadedConversationId?: string;
  isStreaming?: boolean;
  hasConversationReloadError?: boolean;
}

const markConversationViewed = vi.fn(async () => undefined);

const renderMark = (initialProps: HookProps = {}) =>
  renderHook(
    (props: HookProps) =>
      useMarkOpenChatViewed({
        conversationId: props.conversationId ?? ID,
        conversations: props.conversations ?? unreadRow(),
        shouldMarkOpenChatViewed: props.shouldMarkOpenChatViewed,
        isFetching: props.isFetching ?? false,
        conversation: CONVERSATION,
        loadedConversationId:
          'loadedConversationId' in props ? props.loadedConversationId : ID,
        isStreaming: props.isStreaming ?? false,
        hasConversationReloadError: props.hasConversationReloadError ?? false,
        markConversationViewed,
      }),
    { initialProps },
  );

describe('useMarkOpenChatViewed', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('marks a loaded, unread and idle chat viewed', () => {
    renderMark();

    expect(markConversationViewed).toHaveBeenCalledWith(ID);
  });

  it('waits for the stream to end', () => {
    const { rerender } = renderMark({ isStreaming: true });
    expect(markConversationViewed).not.toHaveBeenCalled();

    rerender({ isStreaming: false });

    expect(markConversationViewed).toHaveBeenCalledWith(ID);
  });

  it('does not mark the chat while its recovery has failed', () => {
    renderMark({ hasConversationReloadError: true });

    expect(markConversationViewed).not.toHaveBeenCalled();
  });

  it('does not mark a scheduled run or a chat that is already read', () => {
    renderMark({ conversations: unreadRow({ isScheduledTask: true }) });
    renderMark({ conversations: unreadRow({ isUnread: false }) });

    expect(markConversationViewed).not.toHaveBeenCalled();
  });

  it('waits until the shown conversation was loaded for this id', () => {
    const { rerender } = renderMark({
      loadedConversationId: 'conversations/b/x',
    });
    expect(markConversationViewed).not.toHaveBeenCalled();

    rerender({ loadedConversationId: ID });

    expect(markConversationViewed).toHaveBeenCalledWith(ID);
  });

  it('does not mark while the conversation is fetching', () => {
    renderMark({ isFetching: true });

    expect(markConversationViewed).not.toHaveBeenCalled();
  });

  it('marks the chat even without an unread row when the data source asks for it', () => {
    renderMark({ conversations: [], shouldMarkOpenChatViewed: true });

    expect(markConversationViewed).toHaveBeenCalledWith(ID);
  });
});
