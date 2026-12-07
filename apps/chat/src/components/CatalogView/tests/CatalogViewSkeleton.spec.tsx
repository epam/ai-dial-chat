import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CatalogI18nKeys } from '../../../constants/translation-keys';
import CatalogViewSkeleton from '../CatalogViewSkeleton';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

/* The kit shimmer marks the loading region `aria-busy`; it has no role or text of its own. */
const getBusyRegions = () => document.querySelectorAll('[aria-busy="true"]'); // eslint-disable-line testing-library/no-node-access

describe('CatalogViewSkeleton', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('draws every placeholder card in one loading region', () => {
    vi.useFakeTimers();
    render(<CatalogViewSkeleton />);

    expect(getBusyRegions()).toHaveLength(1);
  });

  it('mounts the live region on the first render before it carries any text', () => {
    vi.useFakeTimers();
    render(<CatalogViewSkeleton />);

    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('announces the catalog loading at once, without waiting for the default show delay', () => {
    vi.useFakeTimers();
    render(<CatalogViewSkeleton />);
    const region = screen.getByRole('status');

    act(() => {
      vi.advanceTimersByTime(0);
    });

    expect(screen.getByRole('status')).toBe(region);
    expect(region.textContent).toBe(CatalogI18nKeys.Loading);
  });
});
