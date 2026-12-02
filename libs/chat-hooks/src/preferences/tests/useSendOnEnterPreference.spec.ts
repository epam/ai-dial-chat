import { SendOnEnter } from '@epam/ai-dial-conversation-input';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SendOnEnterPreferenceStore } from '../models';
import { useSendOnEnterPreference } from '../useSendOnEnterPreference/useSendOnEnterPreference';

const createStore = (initial: unknown) => {
  let value = initial;
  let notifyHost: (() => void) | undefined;
  const store: SendOnEnterPreferenceStore = {
    read: vi.fn(() => value),
    write: vi.fn((next: SendOnEnter) => {
      value = next;
    }),
    subscribe: vi.fn((notify: () => void) => {
      notifyHost = notify;
      return () => {
        notifyHost = undefined;
      };
    }),
  };

  return {
    store,
    /* Simulates a change written by another tab. */
    changeElsewhere: (next: unknown) => {
      value = next;
      notifyHost?.();
    },
  };
};

describe('useSendOnEnterPreference', () => {
  it('normalises the stored value on the first read', () => {
    const { store } = createStore('garbage');

    const { result } = renderHook(() => useSendOnEnterPreference(store));

    expect(result.current.preference).toBe(SendOnEnter.Enter);
  });

  it('writes once and updates every consumer of the same store', () => {
    const { store } = createStore(SendOnEnter.Enter);
    const { result: first } = renderHook(() => useSendOnEnterPreference(store));
    const { result: second } = renderHook(() =>
      useSendOnEnterPreference(store),
    );

    act(() => {
      first.current.setPreference(SendOnEnter.MetaEnter);
    });

    expect(store.write).toHaveBeenCalledOnce();
    expect(store.write).toHaveBeenCalledWith(SendOnEnter.MetaEnter);
    expect(first.current.preference).toBe(SendOnEnter.MetaEnter);
    expect(second.current.preference).toBe(SendOnEnter.MetaEnter);
  });

  it('never updates a consumer of another store', () => {
    const one = createStore(SendOnEnter.Enter);
    const other = createStore(SendOnEnter.Enter);
    const { result: first } = renderHook(() =>
      useSendOnEnterPreference(one.store),
    );
    const { result: second } = renderHook(() =>
      useSendOnEnterPreference(other.store),
    );

    act(() => {
      first.current.setPreference(SendOnEnter.MetaEnter);
    });

    expect(second.current.preference).toBe(SendOnEnter.Enter);
    expect(other.store.write).not.toHaveBeenCalled();
  });

  it('re-reads the store when the host reports a change', () => {
    const { store, changeElsewhere } = createStore(SendOnEnter.Enter);
    const { result } = renderHook(() => useSendOnEnterPreference(store));

    act(() => {
      changeElsewhere(SendOnEnter.MetaEnter);
    });

    expect(result.current.preference).toBe(SendOnEnter.MetaEnter);
  });

  it('unsubscribes from the host on unmount', () => {
    const unsubscribe = vi.fn();
    const store: SendOnEnterPreferenceStore = {
      read: () => SendOnEnter.Enter,
      write: vi.fn(),
      subscribe: () => unsubscribe,
    };
    const { unmount } = renderHook(() => useSendOnEnterPreference(store));

    unmount();

    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('keeps setPreference stable across renders', () => {
    const { store } = createStore(SendOnEnter.Enter);
    const { result, rerender } = renderHook(() =>
      useSendOnEnterPreference(store),
    );
    const initialSetter = result.current.setPreference;

    rerender();

    expect(result.current.setPreference).toBe(initialSetter);
  });
});
