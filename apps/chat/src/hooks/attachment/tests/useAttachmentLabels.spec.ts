import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AttachmentsI18nKeys } from '../../../constants/translation-keys';
import en from '../../../i18n/locales/en.json';
import { useAttachmentLabels } from '../useAttachmentLabels';

/* The test `t` returns its key, so every text is the key it was built from. */
const resolve = (key: string): unknown =>
  key
    .split('.')
    .reduce<unknown>(
      (node, segment) =>
        node == null ? undefined : (node as Record<string, unknown>)[segment],
      en,
    );

const collectTexts = (value: unknown): string[] => {
  if (typeof value === 'string') return [value];
  if (typeof value === 'function') return [value(2)];
  if (value != null && typeof value === 'object') {
    return Object.values(value).flatMap(collectTexts);
  }
  return [];
};

describe('useAttachmentLabels', () => {
  it('builds every composer and group text from a key en.json defines', () => {
    const { result } = renderHook(() => useAttachmentLabels());
    /* The screenshot name is a key plus an extension, checked on its own below. */
    const { screenshotName: _screenshotName, ...composerLabels } =
      result.current.composerLabels;
    const keys = collectTexts({ ...result.current, composerLabels });

    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      const isPlural = key === AttachmentsI18nKeys.Count;
      if (isPlural) {
        expect(typeof resolve(`${key}_one`)).toBe('string');
        expect(typeof resolve(`${key}_other`)).toBe('string');
      } else {
        expect(typeof resolve(key), key).toBe('string');
      }
    }
  });

  it('adds the .png extension to a screenshot name that is translated without one', () => {
    const { result } = renderHook(() => useAttachmentLabels());

    expect(result.current.composerLabels.screenshotName).toBe(
      `${AttachmentsI18nKeys.ScreenshotName}.png`,
    );
    expect(resolve(AttachmentsI18nKeys.ScreenshotName)).toBe('Screenshot');
  });

  it('formats the group header through the plural count key', () => {
    const { result } = renderHook(() => useAttachmentLabels());

    expect(result.current.groupLabels.getHeaderLabel?.(3)).toBe(
      AttachmentsI18nKeys.Count,
    );
  });

  it('keeps the same objects across re-renders', () => {
    const { result, rerender } = renderHook(() => useAttachmentLabels());
    const first = result.current;

    rerender();

    expect(result.current).toBe(first);
  });
});
