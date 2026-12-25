import { renderHook } from '@testing-library/react';
import { createInstance } from 'i18next';
import type { PropsWithChildren } from 'react';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import en from '../../../i18n/locales/en.json';
import { useProjectOutputsLabels } from '../useProjectOutputsLabels';

// Exercise real interpolation without changing the shared key-based test mock.
vi.unmock('react-i18next');

const i18n = createInstance();
const Wrapper = ({ children }: PropsWithChildren) => (
  <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
);

describe('useProjectOutputsLabels with real translations', () => {
  beforeAll(async () => {
    await i18n.use(initReactI18next).init({
      lng: 'en',
      resources: { en: { translation: en } },
      interpolation: { escapeValue: false },
    });
  });

  it('distinguishes equal display filenames by their full relative identity', () => {
    const { result } = renderHook(() => useProjectOutputsLabels(), {
      wrapper: Wrapper,
    });

    expect(
      result.current.openOutputLabel?.('report.pdf', 'run-1/report.pdf'),
    ).toBe('Preview run-1/report.pdf');
    expect(
      result.current.openOutputLabel?.('report.pdf', 'run-2/report.pdf'),
    ).toBe('Preview run-2/report.pdf');
  });

  it('retains the basename label when no identity is provided', () => {
    const { result } = renderHook(() => useProjectOutputsLabels(), {
      wrapper: Wrapper,
    });

    expect(result.current.openOutputLabel?.('report.pdf')).toBe(
      'Preview report.pdf',
    );
  });

  it('keeps the real translated labels stable between unrelated renders', () => {
    const { result, rerender } = renderHook(() => useProjectOutputsLabels(), {
      wrapper: Wrapper,
    });
    const labels = result.current;

    rerender();

    expect(result.current).toBe(labels);
  });
});
