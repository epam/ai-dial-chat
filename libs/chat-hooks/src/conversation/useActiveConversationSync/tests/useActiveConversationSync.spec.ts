import type { ConversationListItemDto } from '@epam/ai-dial-chat-api-client';
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useActiveConversationSync } from '../useActiveConversationSync';

const makeItem = (id: string): ConversationListItemDto =>
  ({ id, title: id }) as ConversationListItemDto;

describe('useActiveConversationSync', () => {
  it('marks delayed metadata once and retries on a later visit, not on rollback or list refresh', () => {
    const markConversationViewed = vi.fn(async () => undefined);
    const refreshConversations = vi.fn(async () => undefined);
    const conversationIdsMatch = (a: string, b: string) => a === b;
    const toPanelConversationId = (id: string) => id;
    const { rerender } = renderHook(
      ({ activeConversationId, items }) =>
        useActiveConversationSync({
          activeConversationId,
          items,
          markConversationViewed,
          refreshConversations,
          conversationIdsMatch,
          toPanelConversationId,
        }),
      {
        initialProps: {
          activeConversationId: 'task' as string | undefined,
          items: [] as ConversationListItemDto[],
        },
      },
    );
    expect(markConversationViewed).not.toHaveBeenCalled();
    const unread = {
      ...makeItem('task'),
      isScheduledTask: true,
      isUnread: true,
    };
    rerender({ activeConversationId: 'task', items: [unread] });
    expect(markConversationViewed).toHaveBeenCalledExactlyOnceWith('task');
    rerender({
      activeConversationId: 'task',
      items: [{ ...unread, isUnread: false }],
    });
    rerender({ activeConversationId: 'task', items: [{ ...unread }] });
    expect(markConversationViewed).toHaveBeenCalledTimes(1);
    rerender({ activeConversationId: undefined, items: [unread] });
    rerender({ activeConversationId: 'task', items: [unread] });
    expect(markConversationViewed).toHaveBeenCalledTimes(2);
  });

  it('refreshes once when the active conversation is missing without looping on item changes', async () => {
    const refreshConversations = vi.fn(() => Promise.resolve());
    const markConversationViewed = vi.fn(() => Promise.resolve());
    const conversationIdsMatch = (a: string, b: string) => a === b;
    const { rerender } = renderHook(
      ({ items }) =>
        useActiveConversationSync({
          activeConversationId: 'active',
          items,
          refreshConversations,
          markConversationViewed,
          conversationIdsMatch,
          toPanelConversationId: (id) => id,
        }),
      { initialProps: { items: [] as ConversationListItemDto[] } },
    );

    await waitFor(() => expect(refreshConversations).toHaveBeenCalledOnce());
    rerender({ items: [makeItem('different')] });

    expect(refreshConversations).toHaveBeenCalledOnce();
  });

  it('marks the matching raw conversation viewed when it becomes active', async () => {
    const item = makeItem('ctx-1');
    const markConversationViewed = vi.fn(() => Promise.resolve());
    const { rerender } = renderHook(
      ({ activeConversationId }) =>
        useActiveConversationSync({
          activeConversationId,
          items: [item],
          refreshConversations: () => Promise.resolve(),
          markConversationViewed,
          conversationIdsMatch: (a, b) => a === b,
          toPanelConversationId: (id) => id,
        }),
      {
        initialProps: { activeConversationId: undefined as string | undefined },
      },
    );

    rerender({ activeConversationId: 'ctx-1' });

    await waitFor(() =>
      expect(markConversationViewed).toHaveBeenCalledWith('ctx-1'),
    );
  });

  it('rechecks the active conversation when the injected id matcher changes', async () => {
    const refreshConversations = vi.fn(() => Promise.resolve());
    const item = makeItem('active');
    const toPanelConversationId = (id: string) => id;
    const { rerender } = renderHook(
      ({ conversationIdsMatch }) =>
        useActiveConversationSync({
          activeConversationId: 'active',
          items: [item],
          refreshConversations,
          markConversationViewed: () => Promise.resolve(),
          conversationIdsMatch,
          toPanelConversationId,
        }),
      {
        initialProps: {
          conversationIdsMatch: (a: string, b: string) => a === b,
        },
      },
    );

    expect(refreshConversations).not.toHaveBeenCalled();
    rerender({ conversationIdsMatch: () => false });

    await waitFor(() => expect(refreshConversations).toHaveBeenCalledOnce());
  });

  it('marks the active conversation only when shouldMarkViewed accepts it', async () => {
    const markConversationViewed = vi.fn(async () => undefined);
    const render = (item: ConversationListItemDto) =>
      renderHook(() =>
        useActiveConversationSync({
          activeConversationId: item.id,
          items: [item],
          refreshConversations: () => Promise.resolve(),
          markConversationViewed,
          conversationIdsMatch: (a, b) => a === b,
          toPanelConversationId: (id) => id,
          shouldMarkViewed: (candidate) => candidate.isScheduledTask,
        }),
      );

    render({ ...makeItem('chat'), isScheduledTask: false });
    render({ ...makeItem('run'), isScheduledTask: true });

    await waitFor(() => expect(markConversationViewed).toHaveBeenCalledOnce());
    expect(markConversationViewed).toHaveBeenCalledWith('run');
  });

  it('marks an identity once even when shouldMarkViewed flips back and forth', () => {
    const markConversationViewed = vi.fn(async () => undefined);
    const item = makeItem('run');
    const { rerender } = renderHook(
      ({ isMarkable }) =>
        useActiveConversationSync({
          activeConversationId: 'run',
          items: [item],
          refreshConversations: () => Promise.resolve(),
          markConversationViewed,
          conversationIdsMatch: (a, b) => a === b,
          toPanelConversationId: (id) => id,
          shouldMarkViewed: () => isMarkable,
        }),
      { initialProps: { isMarkable: false } },
    );

    expect(markConversationViewed).not.toHaveBeenCalled();
    rerender({ isMarkable: true });
    rerender({ isMarkable: false });
    rerender({ isMarkable: true });

    expect(markConversationViewed).toHaveBeenCalledExactlyOnceWith('run');
  });

  it('matches a listed name with a literal escape against the raw active id', () => {
    /* The host helpers: the panel id is the id decoded once. */
    const decodeOnce = (id: string) => {
      try {
        return decodeURIComponent(id);
      } catch {
        return id;
      }
    };
    const toPanelConversationId = (id: string) =>
      decodeOnce(id).replace(/^conversations\//, '');
    const conversationIdsMatch = (a: string, b: string) =>
      toPanelConversationId(a) === toPanelConversationId(b);
    const routeId = 'bkt/.scheduler/s1/gpt-4o__50%2525%20done%252FQ1__r1';
    const listed = {
      ...makeItem(`conversations/${routeId}`),
      isScheduledTask: true,
      isUnread: true,
    };
    const markConversationViewed = vi.fn(async () => undefined);
    const refreshConversations = vi.fn(async () => undefined);

    const { result } = renderHook(() =>
      useActiveConversationSync({
        activeConversationId: routeId,
        items: [listed],
        markConversationViewed,
        refreshConversations,
        conversationIdsMatch,
        toPanelConversationId,
      }),
    );

    expect(result.current).toBe(
      'bkt/.scheduler/s1/gpt-4o__50%25 done%2FQ1__r1',
    );
    expect(markConversationViewed).toHaveBeenCalledExactlyOnceWith(listed.id);
    expect(refreshConversations).not.toHaveBeenCalled();
  });
});
