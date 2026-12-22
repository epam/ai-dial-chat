import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StorageKey } from '../../../types/storage-key';
import {
  decodeSourcesPanelWidth,
  readSourcesPanelWidth,
  useSourcesPanelWidth,
} from '../useSourcesPanelWidth';

describe('decodeSourcesPanelWidth', () => {
  it.each([
    ['a number', '640', 640],
    ['a numeric JSON string', '"900"', 900],
    ['nothing stored', null, undefined],
    ['invalid JSON', '{', undefined],
    ['a non-numeric string', '"wide"', undefined],
    ['an empty string', '""', undefined],
  ])('decodes %s', (_name, raw, expected) => {
    expect(decodeSourcesPanelWidth(raw)).toBe(expected);
  });
});

describe('useSourcesPanelWidth', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('is undefined until the user resizes the panel', () => {
    const { result } = renderHook(() => useSourcesPanelWidth());

    expect(result.current[0]).toBeUndefined();
    expect(readSourcesPanelWidth()).toBeUndefined();
  });

  it('stores a resized width and shares it with other readers', () => {
    const { result: panel } = renderHook(() => useSourcesPanelWidth());
    const { result: other } = renderHook(() => useSourcesPanelWidth());

    act(() => panel.current[1](700));

    expect(localStorage.getItem(StorageKey.ConversationSourcesWidth)).toBe(
      '700',
    );
    expect(other.current[0]).toBe(700);
    expect(readSourcesPanelWidth()).toBe(700);
  });

  it('keeps a resized width in memory when storage rejects the write', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const { result } = renderHook(() => useSourcesPanelWidth());

    act(() => result.current[1](720));

    expect(result.current[0]).toBe(720);
    expect(readSourcesPanelWidth()).toBe(720);

    vi.restoreAllMocks();
    act(() => result.current[1](640));
    expect(readSourcesPanelWidth()).toBe(640);
  });
});
