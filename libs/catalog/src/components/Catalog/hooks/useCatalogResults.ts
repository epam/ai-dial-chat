import type { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import type { TabModel } from '@epam/ai-dial-ui-kit';
import { useMemo } from 'react';
import type { CatalogItem } from '../../../models/catalog-item';
import type {
  CatalogFolderRoot,
  CatalogFolderSelection,
} from '../../../types/catalog-folders';
import type { CatalogSortKey } from '../../../types/sort';
import {
  filterByTopics,
  filterCatalogItems,
} from '../../../utils/catalog-filter';
import { filterByFolder } from '../../../utils/catalog-folders';
import { sortCatalogItems } from '../../../utils/catalog-sort';
import { getCatalogItemTabs } from '../../../utils/catalog-tabs';

interface UseCatalogResultsParams {
  visibleItems: CatalogItem[];
  sortKey: CatalogSortKey;
  query: string;
  filters: Set<string>;
  folderSelection: CatalogFolderSelection;
  folderRoots: CatalogFolderRoot[];
  activeTab: string;
  tabs: TabModel[];
}

/**
 * The Browse results pipeline — sort, search, topics, folder, then tab — as
 * one memo per step, so a change to one control re-runs only the steps after
 * it. The per-tab counts are taken after the folder step and before the tab
 * step, since each tab counts what it would show if selected.
 */
export const useCatalogResults = ({
  visibleItems,
  sortKey,
  query,
  filters,
  folderSelection,
  folderRoots,
  activeTab,
  tabs,
}: UseCatalogResultsParams) => {
  const sorted = useMemo(
    () => sortCatalogItems(visibleItems, sortKey),
    [visibleItems, sortKey],
  );

  const filtered = useMemo(
    () => filterCatalogItems(sorted, query),
    [sorted, query],
  );

  const topicFiltered = useMemo(
    () => (filters.size > 0 ? filterByTopics(filtered, filters) : filtered),
    [filtered, filters],
  );

  const folderFiltered = useMemo(
    () => filterByFolder(topicFiltered, folderSelection, folderRoots),
    [topicFiltered, folderSelection, folderRoots],
  );

  const tabFiltered = useMemo(
    () =>
      activeTab
        ? folderFiltered.filter((item) =>
            getCatalogItemTabs(item).includes(activeTab as CatalogEntityType),
          )
        : folderFiltered,
    [folderFiltered, activeTab],
  );

  const tabCounts = useMemo(
    () =>
      Object.fromEntries(
        tabs.map((tab) => [
          tab.id,
          folderFiltered.filter((item) =>
            getCatalogItemTabs(item).includes(tab.id as CatalogEntityType),
          ).length,
        ]),
      ) as Record<string, number>,
    [folderFiltered, tabs],
  );

  return { folderFiltered, tabFiltered, tabCounts };
};
