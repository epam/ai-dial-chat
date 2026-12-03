import { SendOnEnter } from '@epam/ai-dial-conversation-input';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StorageKey } from '../../../types/storage-key';
import { useKeyboardShortcutPreference } from '../useKeyboardShortcutPreference';

describe('useKeyboardShortcutPreference', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('reads the raw stored value and falls back to Enter', () => {
    const { result, unmount } = renderHook(() =>
      useKeyboardShortcutPreference(),
    );
    expect(result.current.preference).toBe(SendOnEnter.Enter);
    unmount();

    localStorage.setItem(StorageKey.KeyboardShortcut, SendOnEnter.MetaEnter);
    const { result: next } = renderHook(() => useKeyboardShortcutPreference());

    expect(next.current.preference).toBe(SendOnEnter.MetaEnter);
  });

  it('stores the raw enum string and updates every consumer', () => {
    const { result: first } = renderHook(() => useKeyboardShortcutPreference());
    const { result: second } = renderHook(() =>
      useKeyboardShortcutPreference(),
    );

    act(() => {
      first.current.setPreference(SendOnEnter.MetaEnter);
    });

    expect(localStorage.getItem(StorageKey.KeyboardShortcut)).toBe(
      SendOnEnter.MetaEnter,
    );
    expect(second.current.preference).toBe(SendOnEnter.MetaEnter);
  });

  it('follows a change another tab makes to the stored value', () => {
    const { result } = renderHook(() => useKeyboardShortcutPreference());

    act(() => {
      localStorage.setItem(StorageKey.KeyboardShortcut, SendOnEnter.MetaEnter);
      window.dispatchEvent(
        new StorageEvent('storage', { key: StorageKey.KeyboardShortcut }),
      );
    });

    expect(result.current.preference).toBe(SendOnEnter.MetaEnter);
  });
});
