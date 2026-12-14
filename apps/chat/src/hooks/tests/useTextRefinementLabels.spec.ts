import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TextRefinementI18nKeys } from '../../constants/translation-keys';
import { useTextRefinementLabels } from '../useTextRefinementLabels';

describe('useTextRefinementLabels', () => {
  it('supplies the translated generate copy', () => {
    const { result } = renderHook(() => useTextRefinementLabels());

    expect(result.current).toMatchObject({
      generateWithAiLabel: TextRefinementI18nKeys.GenerateAction,
      generateGeneratingLabel: TextRefinementI18nKeys.Generating,
      generateErrorLabel: TextRefinementI18nKeys.GenerateError,
      generatePendingAriaLabel: TextRefinementI18nKeys.GeneratePending,
      generateSuccessAriaLabel: TextRefinementI18nKeys.GenerateSuccess,
    });
  });

  it('keeps the refine copy', () => {
    const { result } = renderHook(() => useTextRefinementLabels());

    expect(result.current).toMatchObject({
      refineWithAiLabel: TextRefinementI18nKeys.Action,
      refineErrorLabel: TextRefinementI18nKeys.Error,
    });
  });

  it('returns the same object across re-renders', () => {
    const { result, rerender } = renderHook(() => useTextRefinementLabels());
    const first = result.current;

    rerender();

    expect(result.current).toBe(first);
  });

  it('has an English value for every generate key', async () => {
    const { default: en } = await import('../../i18n/locales/en.json');

    for (const key of [
      TextRefinementI18nKeys.GenerateAction,
      TextRefinementI18nKeys.Generating,
      TextRefinementI18nKeys.GenerateError,
      TextRefinementI18nKeys.GeneratePending,
      TextRefinementI18nKeys.GenerateSuccess,
    ])
      expect(
        (en.textRefinement as Record<string, string>)[
          key.replace('textRefinement.', '')
        ],
      ).toBeTruthy();
  });
});
