import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useProjectChatLastUsedItems } from '../useProjectChatLastUsedItems';

describe('useProjectChatLastUsedItems', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 12));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('refreshes last-used text once a minute without changing the source rows', () => {
    const items = [
      {
        id: 'chat-1',
        title: 'Chat',
        isUnread: false,
        updatedAt: Date.now() - 30_000,
      },
    ];
    const { result } = renderHook(() => useProjectChatLastUsedItems(items));

    expect(result.current[0]).toMatchObject({
      id: 'chat-1',
      lastUsedText: 'Now',
    });
    act(() => vi.advanceTimersByTime(60_000));
    expect(result.current[0]?.lastUsedText).toBe('1 minute ago');
    expect(items[0]).not.toHaveProperty('lastUsedText');
    expect(result.current[0]).not.toHaveProperty('updatedAt');
  });

  it('leaves rows without an update timestamp unlabeled', () => {
    const { result } = renderHook(() =>
      useProjectChatLastUsedItems([
        { id: 'chat-1', title: 'Chat', isUnread: false },
      ]),
    );

    expect(result.current[0]?.lastUsedText).toBeUndefined();
  });

  it('clears the refresh timer when the list unmounts', () => {
    const { unmount } = renderHook(() => useProjectChatLastUsedItems([]));
    expect(vi.getTimerCount()).toBe(1);

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});
