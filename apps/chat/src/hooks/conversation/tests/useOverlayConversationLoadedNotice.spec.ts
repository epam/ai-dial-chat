import type { Conversation } from '@epam/ai-dial-chat-shared';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { useOptionalOverlay } from '../../../context/overlay/OverlayContext';
import { useOverlayConversationLoadedNotice } from '../useOverlayConversationLoadedNotice';

const CONVERSATION = { id: 'conversations/b/a' } as Conversation;

interface HookProps {
  isFetching?: boolean;
  conversation?: Conversation | null;
  conversationId?: string;
  hasOverlay?: boolean;
}

const notifyConversationLoaded = vi.fn();
const overlay = { notifyConversationLoaded } as unknown as ReturnType<
  typeof useOptionalOverlay
>;

const renderNotice = (initialProps: HookProps = {}) =>
  renderHook(
    (props: HookProps) =>
      useOverlayConversationLoadedNotice({
        overlay: props.hasOverlay === false ? undefined : overlay,
        isFetching: props.isFetching ?? false,
        conversation:
          'conversation' in props ? (props.conversation ?? null) : CONVERSATION,
        conversationId:
          'conversationId' in props
            ? props.conversationId
            : 'conversations/b/a',
      }),
    { initialProps },
  );

describe('useOverlayConversationLoadedNotice', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does nothing outside overlay mode', () => {
    renderNotice({ hasOverlay: false });

    expect(notifyConversationLoaded).not.toHaveBeenCalled();
  });

  it('notifies once per conversation id and not again on a re-render', () => {
    const { rerender } = renderNotice();
    rerender({ conversation: { ...CONVERSATION } });

    expect(notifyConversationLoaded).toHaveBeenCalledOnce();
  });

  it('waits until the conversation has finished loading', () => {
    const { rerender } = renderNotice({ isFetching: true });
    expect(notifyConversationLoaded).not.toHaveBeenCalled();

    rerender({ isFetching: false });

    expect(notifyConversationLoaded).toHaveBeenCalledOnce();
  });

  it('waits until there is a conversation', () => {
    renderNotice({ conversation: null });

    expect(notifyConversationLoaded).not.toHaveBeenCalled();
  });

  it('notifies again when another conversation loads', () => {
    const { rerender } = renderNotice();
    rerender({
      conversationId: 'conversations/b/other',
      conversation: { id: 'conversations/b/other' } as Conversation,
    });

    expect(notifyConversationLoaded).toHaveBeenCalledTimes(2);
  });
});
