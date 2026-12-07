import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CatalogI18nKeys,
  FavoritesI18nKeys,
} from '../../../constants/translation-keys';
import { FavoriteApplicationsContext } from '../../../context/FavoriteApplicationsContext';
import CatalogViewSkeleton from '../CatalogViewSkeleton';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

/* The kit shimmer marks the loading region `aria-busy`; it has no role or text of its own. */
const getBusyRegions = () => document.querySelectorAll('[aria-busy="true"]'); // eslint-disable-line testing-library/no-node-access

const renderWithFavorites = ({
  favoriteIds = new Set<string>(),
  isLoading = false,
}: {
  favoriteIds?: Set<string>;
  isLoading?: boolean;
} = {}) =>
  render(
    <FavoriteApplicationsContext.Provider
      value={{ favoriteIds, isLoading, toggleFavorite: vi.fn() }}
    >
      <CatalogViewSkeleton />
    </FavoriteApplicationsContext.Provider>,
  );

describe('CatalogViewSkeleton', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('draws every placeholder card in one loading region', () => {
    renderWithFavorites();

    expect(getBusyRegions()).toHaveLength(1);
  });

  it('mounts the live region on the first render before it carries any text', () => {
    renderWithFavorites();

    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('announces the catalog loading at once, without waiting for the default show delay', () => {
    renderWithFavorites();
    const region = screen.getByRole('status');

    act(() => {
      vi.advanceTimersByTime(0);
    });

    expect(screen.getByRole('status')).toBe(region);
    expect(region.textContent).toBe(CatalogI18nKeys.Loading);
  });

  it('holds the toolbar and tab rows of the loaded catalog without exposing their controls', () => {
    renderWithFavorites();

    expect(screen.queryByRole('search')).toBeNull();
    expect(screen.getByRole('search', { hidden: true })).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByRole('tablist', { hidden: true })).toBeTruthy();
  });

  it('draws no favourites skeleton for a user without favourites', () => {
    renderWithFavorites();

    expect(screen.queryByText(FavoritesI18nKeys.Title)).toBeNull();
  });

  it.each([
    { case: 'a user with favourites', favoriteIds: new Set(['gpt-4o']) },
    { case: 'favourites still loading', isLoading: true },
  ])(
    'draws the favourites skeleton as a loading region of its own for $case',
    (favorites) => {
      renderWithFavorites(favorites);

      expect(screen.getByText(FavoritesI18nKeys.Title)).toBeTruthy();
      expect(getBusyRegions()).toHaveLength(2);
    },
  );

  it('draws the results skeleton without a favourites skeleton outside the favourites provider', () => {
    render(<CatalogViewSkeleton />);

    expect(getBusyRegions()).toHaveLength(1);
    expect(screen.queryByText(FavoritesI18nKeys.Title)).toBeNull();
  });
});
