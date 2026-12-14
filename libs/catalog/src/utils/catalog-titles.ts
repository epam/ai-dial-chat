import type { SelectOption } from '@epam/ai-dial-ui-kit';
import type { CatalogTitles } from '../models/catalog-props';
import { CatalogSortKey } from '../types/sort';
import { resolveTabText } from './catalog-tabs';

/** The `Catalog` copy with every English default applied. */
export interface ResolvedCatalogTitles {
  pageTitle: string;
  createLabel: string;
  favoritesTitle: string;
  browseTitle: string;
  searchPlaceholder: string;
  noResultsTitle: (query: string, activeTab: string) => string;
  noResultsDescription: string;
  /** The empty-tab title for the active tab. */
  emptyTitle: (activeTab: string) => string;
  /** The empty-tab description for the active tab; `undefined` when the host sets none. */
  emptyDescription: (activeTab: string) => string | undefined;
  /** Optional: `undefined` when the host sets none. */
  noFolderLabel: string | undefined;
  myAppsEmptyTitle: (activeTab: string) => string;
  myAppsEmptyDescription: string;
  featuredLabel: string;
  gridViewLabel: string;
  listViewLabel: string;
  viewToggleLabel: string;
  ariaLabel: string;
  scrollToTopLabel: string;
  loadingLabel: string;
  sortLabel: string;
  sortOptions: SelectOption[];
}

/**
 * Applies the English defaults to the host's `titles`, so `Catalog` reads one
 * resolved value per label instead of repeating each fallback inline. Per-tab
 * titles resolve to a function of the active tab. The folder and filter labels
 * other than `noFolderLabel` are not resolved here.
 */
export const resolveCatalogTitles = (
  titles: CatalogTitles | undefined,
): ResolvedCatalogTitles => ({
  pageTitle: titles?.pageTitle ?? 'Catalog',
  createLabel: titles?.createLabel ?? 'Create',
  favoritesTitle: titles?.favoritesTitle ?? 'Your favorites',
  browseTitle: titles?.browseTitle || 'All entities',
  searchPlaceholder:
    titles?.searchPlaceholder ?? 'Search models, tools, agents…',
  noResultsTitle: titles?.noResultsTitle ?? (() => 'No items found'),
  noResultsDescription:
    titles?.noResultsDescription ??
    'Try a different search term or check your filters.',
  emptyTitle: (activeTab) =>
    resolveTabText(titles?.emptyTitle, activeTab) ?? 'No items yet',
  emptyDescription: (activeTab) =>
    resolveTabText(titles?.emptyDescription, activeTab),
  noFolderLabel: titles?.noFolderLabel,
  myAppsEmptyTitle: titles?.myAppsEmptyTitle ?? (() => 'No personal items yet'),
  myAppsEmptyDescription:
    titles?.myAppsEmptyDescription ??
    "Create your first one, it'll show up right here.",
  featuredLabel: titles?.featuredLabel ?? 'Featured',
  gridViewLabel: titles?.gridViewLabel ?? 'Grid view',
  listViewLabel: titles?.listViewLabel ?? 'List view',
  viewToggleLabel: titles?.viewToggleLabel ?? 'View mode',
  ariaLabel: titles?.ariaLabel ?? 'Catalog',
  scrollToTopLabel: titles?.scrollToTopLabel ?? 'Scroll to top',
  loadingLabel: titles?.loadingLabel ?? 'Loading catalog',
  sortLabel: titles?.sortLabel ?? 'Sort',
  sortOptions: [
    {
      value: CatalogSortKey.RecentlyUpdated,
      label: titles?.sortRecentlyUpdatedLabel ?? 'Recently Updated',
    },
    {
      value: CatalogSortKey.Newest,
      label: titles?.sortNewestLabel ?? 'Newest',
    },
    {
      value: CatalogSortKey.NameAZ,
      label: titles?.sortNameAZLabel ?? 'Name A-Z',
    },
  ],
});
