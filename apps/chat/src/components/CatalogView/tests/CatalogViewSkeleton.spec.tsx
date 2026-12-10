import { FavoriteEntityType } from '@epam/ai-dial-chat-hooks/catalog';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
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

const buildFavoriteIdsByType = (deployments: string[], prompts: string[]) => ({
  [FavoriteEntityType.Deployment]: new Set(deployments),
  [FavoriteEntityType.Toolset]: new Set<string>(),
  [FavoriteEntityType.Prompt]: new Set(prompts),
  [FavoriteEntityType.Skill]: new Set<string>(),
});

const PROMPT_ONLY_TYPES = new Set([CatalogEntityType.Prompt]);

const renderWithFavorites = ({
  favoriteIds = new Set<string>(),
  favoriteIdsByType,
  isLoading = false,
  visibleTypes,
}: {
  favoriteIds?: Set<string>;
  favoriteIdsByType?: ReturnType<typeof buildFavoriteIdsByType>;
  isLoading?: boolean;
  visibleTypes?: ReadonlySet<CatalogEntityType>;
} = {}) =>
  render(
    <FavoriteApplicationsContext.Provider
      value={{
        favoriteIds,
        favoriteIdsByType,
        isLoading,
        toggleFavorite: vi.fn(),
      }}
    >
      <CatalogViewSkeleton visibleTypes={visibleTypes} />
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

  it('holds no tab row for a single-type picker, whose catalog builds none', () => {
    renderWithFavorites({ visibleTypes: PROMPT_ONLY_TYPES });

    expect(screen.queryByRole('tablist', { hidden: true })).toBeNull();
  });

  it('counts only favourites of the types the picker shows', () => {
    renderWithFavorites({
      favoriteIds: new Set(['gpt-4o']),
      favoriteIdsByType: buildFavoriteIdsByType(['gpt-4o'], []),
      visibleTypes: PROMPT_ONLY_TYPES,
    });

    expect(screen.queryByText(FavoritesI18nKeys.Title)).toBeNull();
  });

  it('draws the favourites skeleton for a favourite of a type the picker shows', () => {
    renderWithFavorites({
      favoriteIds: new Set(['prompts/b/p']),
      favoriteIdsByType: buildFavoriteIdsByType([], ['prompts/b/p']),
      visibleTypes: PROMPT_ONLY_TYPES,
    });

    expect(screen.getByText(FavoritesI18nKeys.Title)).toBeTruthy();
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
