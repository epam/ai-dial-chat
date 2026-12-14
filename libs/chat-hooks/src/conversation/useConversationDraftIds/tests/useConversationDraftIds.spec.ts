import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ConversationDraftStore } from '../../conversation-draft/conversation-draft';
import { createMemoryConversationDraftStore } from '../../conversation-draft/conversation-draft-store';
import { useConversationDraftIds } from '../useConversationDraftIds';

const draft = { text: 'hello', skills: [], updatedAt: 1 };

describe('useConversationDraftIds', () => {
  it('re-renders once when an id is added, not for a text-only change', () => {
    const store = createMemoryConversationDraftStore();
    const render = vi.fn();
    const { result } = renderHook(() => {
      render();
      return useConversationDraftIds(store);
    });
    render.mockClear();
    act(() => store.write('a', draft));
    expect(result.current).toEqual(['a']);
    expect(render).toHaveBeenCalledOnce();
    const ids = result.current;
    render.mockClear();
    act(() => store.write('a', { ...draft, text: 'changed' }));
    expect(render).not.toHaveBeenCalled();
    expect(result.current).toBe(ids);
    act(() => store.remove('a'));
    expect(result.current).toEqual([]);
  });

  it('returns one empty snapshot for undefined or a partially observable store', () => {
    const base: ConversationDraftStore = {
      read: () => undefined,
      write: vi.fn(),
      remove: vi.fn(),
      clear: vi.fn(),
    };
    const { result, rerender } = renderHook(
      ({ store }: { store: ConversationDraftStore | undefined }) =>
        useConversationDraftIds(store),
      {
        initialProps: {
          store: undefined as ConversationDraftStore | undefined,
        },
      },
    );
    const empty = result.current;
    for (const store of [
      base,
      { ...base, listIds: () => ['a'] },
      { ...base, subscribe: vi.fn() },
    ]) {
      rerender({ store });
      expect(result.current).toBe(empty);
    }
  });

  it('resubscribes when the store changes and unsubscribes on unmount', () => {
    const first = createMemoryConversationDraftStore();
    const second = createMemoryConversationDraftStore();
    second.write('b', draft);
    const stopFirst = vi.fn();
    const stopSecond = vi.fn();
    const wrap = (store: ConversationDraftStore, stop: () => void) => ({
      ...store,
      subscribe: vi.fn((listener: () => void) => {
        const unsubscribe = store.subscribe?.(listener);
        return () => {
          stop();
          unsubscribe?.();
        };
      }),
    });
    const firstStore = wrap(first, stopFirst);
    const secondStore = wrap(second, stopSecond);
    const { result, rerender, unmount } = renderHook(
      ({ store }) => useConversationDraftIds(store),
      { initialProps: { store: firstStore } },
    );
    expect(firstStore.subscribe).toHaveBeenCalledOnce();
    rerender({ store: secondStore });
    expect(stopFirst).toHaveBeenCalledOnce();
    expect(secondStore.subscribe).toHaveBeenCalledOnce();
    expect(result.current).toEqual(['b']);
    act(() => first.write('a', draft));
    expect(result.current).toEqual(['b']);
    unmount();
    expect(stopSecond).toHaveBeenCalledOnce();
  });
});
