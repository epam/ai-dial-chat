import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { useOptionalOverlay } from '../../../context/overlay/OverlayContext';
import { useOverlayConversationLoadedNotice } from '../useOverlayConversationLoadedNotice';

const ID = 'conversations/b/a';

interface HookProps {
  isOpenConversationLoaded?: boolean;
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
        isOpenConversationLoaded: props.isOpenConversationLoaded ?? true,
        conversationId: 'conversationId' in props ? props.conversationId : ID,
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
    rerender({});

    expect(notifyConversationLoaded).toHaveBeenCalledOnce();
  });

  it('waits until the conversation has finished loading for the route', () => {
    const { rerender } = renderNotice({ isOpenConversationLoaded: false });
    expect(notifyConversationLoaded).not.toHaveBeenCalled();

    rerender({ isOpenConversationLoaded: true });

    expect(notifyConversationLoaded).toHaveBeenCalledOnce();
  });

  it('notifies for the next conversation only once it has loaded', () => {
    const { rerender } = renderNotice();

    /* The first commit after the route switch still shows the previous conversation. */
    rerender({
      conversationId: 'conversations/b/other',
      isOpenConversationLoaded: false,
    });
    expect(notifyConversationLoaded).toHaveBeenCalledOnce();

    rerender({
      conversationId: 'conversations/b/other',
      isOpenConversationLoaded: true,
    });

    expect(notifyConversationLoaded).toHaveBeenCalledTimes(2);
  });
});
