import { describe, expect, it } from 'vitest';
import { CatalogSortKey } from '../../types/sort';
import { resolveCatalogTitles } from '../catalog-titles';

describe('resolveCatalogTitles', () => {
  it('applies the English defaults when no titles are given', () => {
    const resolved = resolveCatalogTitles(undefined);

    expect(resolved).toMatchObject({
      pageTitle: 'Catalog',
      createLabel: 'Create',
      favoritesTitle: 'Your favorites',
      browseTitle: 'All entities',
      searchPlaceholder: 'Search models, tools, agents…',
      myAppsEmptyDescription:
        "Create your first one, it'll show up right here.",
      featuredLabel: 'Featured',
      gridViewLabel: 'Grid view',
      listViewLabel: 'List view',
      viewToggleLabel: 'View mode',
      ariaLabel: 'Catalog',
      scrollToTopLabel: 'Scroll to top',
      loadingLabel: 'Loading catalog',
      sortLabel: 'Sort',
    });
    expect(resolved.noResultsTitle('q', 'tab')).toBe('No items found');
    expect(resolved.myAppsEmptyTitle('tab')).toBe('No personal items yet');
    expect(resolved.noResultsDescription).toBe(
      'Try a different search term or check your filters.',
    );
    expect(resolved.emptyTitle('tab')).toBe('No items yet');
    expect(resolved.emptyDescription('tab')).toBeUndefined();
    expect(resolved.noFolderLabel).toBeUndefined();
  });

  it('resolves per-tab empty copy as a string or a function of the tab', () => {
    const resolved = resolveCatalogTitles({
      emptyTitle: (tab) => `No ${tab} yet`,
      emptyDescription: 'Add one to get started.',
      noFolderLabel: 'No folder',
    });

    expect(resolved.emptyTitle('agents')).toBe('No agents yet');
    expect(resolved.emptyDescription('agents')).toBe('Add one to get started.');
    expect(resolved.noFolderLabel).toBe('No folder');
  });

  it('lets a supplied title win over its default', () => {
    const noResultsTitle = (query: string) => `Nothing for ${query}`;

    const resolved = resolveCatalogTitles({
      pageTitle: 'Marketplace',
      loadingLabel: 'Loading',
      noResultsTitle,
    });

    expect(resolved.pageTitle).toBe('Marketplace');
    expect(resolved.loadingLabel).toBe('Loading');
    expect(resolved.noResultsTitle).toBe(noResultsTitle);
  });

  it('falls back to the default browse title for an empty string', () => {
    expect(resolveCatalogTitles({ browseTitle: '' }).browseTitle).toBe(
      'All entities',
    );
  });

  it('keeps an empty string for titles resolved with ??', () => {
    expect(resolveCatalogTitles({ pageTitle: '' }).pageTitle).toBe('');
  });

  it('builds the three sort options in order with their labels', () => {
    expect(resolveCatalogTitles(undefined).sortOptions).toEqual([
      { value: CatalogSortKey.RecentlyUpdated, label: 'Recently Updated' },
      { value: CatalogSortKey.Newest, label: 'Newest' },
      { value: CatalogSortKey.NameAZ, label: 'Name A-Z' },
    ]);
    expect(
      resolveCatalogTitles({ sortNewestLabel: 'Latest' }).sortOptions[1],
    ).toEqual({ value: CatalogSortKey.Newest, label: 'Latest' });
  });
});
