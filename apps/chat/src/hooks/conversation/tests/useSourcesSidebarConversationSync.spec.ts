import type { Conversation } from '@epam/ai-dial-chat-shared';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSourcesSidebarConversationSync } from '../useSourcesSidebarConversationSync';

const sidebarMocks = vi.hoisted(() => ({
  handleClose: vi.fn(),
  setMessages: vi.fn(),
  setConversationModelId: vi.fn(),
}));

vi.mock('../../../context/SourcesSidebarContext', () => ({
  useSourcesSidebar: () => sidebarMocks,
}));

const makeConversation = (
  overrides: Partial<Conversation> = {},
): Conversation =>
  ({
    id: 'conversations/b/a',
    model: { id: 'gpt-4o' },
    messages: [{ role: 'user', content: 'hi' }],
    ...overrides,
  }) as Conversation;

const renderSync = (conversation: Conversation | null) =>
  renderHook(
    (props: { conversation: Conversation | null }) =>
      useSourcesSidebarConversationSync(props),
    { initialProps: { conversation } },
  );

describe('useSourcesSidebarConversationSync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("publishes the conversation's messages and prefers the assistant model id", () => {
    const conversation = makeConversation({ assistantModelId: 'agent-1' });

    renderSync(conversation);

    expect(sidebarMocks.setMessages).toHaveBeenLastCalledWith(
      conversation.messages,
    );
    expect(sidebarMocks.setConversationModelId).toHaveBeenLastCalledWith(
      'agent-1',
    );
  });

  it('falls back to the model id and to no messages without a conversation', () => {
    const { rerender } = renderSync(makeConversation());
    expect(sidebarMocks.setConversationModelId).toHaveBeenLastCalledWith(
      'gpt-4o',
    );

    rerender({ conversation: null });

    expect(sidebarMocks.setMessages).toHaveBeenLastCalledWith([]);
    expect(sidebarMocks.setConversationModelId).toHaveBeenLastCalledWith(
      undefined,
    );
  });

  it('does not close the sidebar when the messages change', () => {
    const { rerender } = renderSync(makeConversation());

    rerender({
      conversation: makeConversation({
        messages: [
          { role: 'user', content: 'hi' },
          { role: 'assistant', content: 'hello' },
        ] as Conversation['messages'],
      }),
    });

    expect(sidebarMocks.handleClose).not.toHaveBeenCalled();
  });

  it('closes and clears the sidebar on unmount', () => {
    const { unmount } = renderSync(makeConversation());
    vi.clearAllMocks();

    unmount();

    expect(sidebarMocks.handleClose).toHaveBeenCalledOnce();
    expect(sidebarMocks.setMessages).toHaveBeenCalledWith([]);
    expect(sidebarMocks.setConversationModelId).toHaveBeenCalledWith(undefined);
  });
});
