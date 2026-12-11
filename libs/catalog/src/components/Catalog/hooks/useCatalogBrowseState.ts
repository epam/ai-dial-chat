import type { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import type { TabModel } from '@epam/ai-dial-ui-kit';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ALL_ENTITIES_FOLDER_SELECTION } from '../../../constants/catalog-folders';
import type { CatalogItem } from '../../../models/catalog-item';
import type {
  CatalogFolderRoot,
  CatalogFolderSelection,
} from '../../../types/catalog-folders';
import { CatalogSortKey } from '../../../types/sort';
import { getTopicOptions } from '../../../utils/catalog-filter';
import { buildCatalogFolderTree } from '../../../utils/catalog-folders';
import { buildCatalogTabs } from '../../../utils/catalog-tabs';

interface UseCatalogBrowseStateParams {
  items: CatalogItem[];
  folderRoots: CatalogFolderRoot[];
  tabs?: TabModel[];
  topicOptions?: Set<string>;
  tabLabels?: Partial<Record<CatalogEntityType, string>>;
  sortKey?: CatalogSortKey;
  onSortChange?: (sortKey: CatalogSortKey) => void;
  filterTopics?: Set<string>;
  onFilterTopicsChange?: (topics: Set<string>) => void;
  folderSelection?: CatalogFolderSelection;
  onFolderSelectionChange?: (selection: CatalogFolderSelection) => void;
  activeTab?: string;
  onActiveTabChange?: (tabId: string) => void;
}

/**
 * The browse controls of `Catalog` — query, sort, topic filters, folder and
 * active tab — and the lists derived from `items` that feed them. Each
 * control is `prop ?? internal`: the internal fallback keeps an uncontrolled
 * catalog working, and every change also reaches the host's callback.
 */
export const useCatalogBrowseState = ({
  items,
  folderRoots,
  tabs: controlledTabs,
  topicOptions: controlledTopicOptions,
  tabLabels,
  sortKey: controlledSortKey,
  onSortChange,
  filterTopics: controlledFilterTopics,
  onFilterTopicsChange,
  folderSelection: controlledFolderSelection,
  onFolderSelectionChange,
  activeTab: controlledActiveTab,
  onActiveTabChange,
}: UseCatalogBrowseStateParams) => {
  const [query, setQuery] = useState('');
  const [internalSortKey, setInternalSortKey] = useState<CatalogSortKey>(
    CatalogSortKey.RecentlyUpdated,
  );
  const [internalFilters, setInternalFilters] = useState<Set<string>>(
    new Set(),
  );
  const [internalFolderSelection, setInternalFolderSelection] =
    useState<CatalogFolderSelection>(ALL_ENTITIES_FOLDER_SELECTION);

  const sortKey = controlledSortKey ?? internalSortKey;
  const filters = controlledFilterTopics ?? internalFilters;
  const folderSelection = controlledFolderSelection ?? internalFolderSelection;

  const handleSortChange = useCallback(
    (key: string) => {
      const nextSortKey = key as CatalogSortKey;
      setInternalSortKey(nextSortKey);
      onSortChange?.(nextSortKey);
    },
    [onSortChange],
  );

  const handleFiltersChange = useCallback(
    (topics: Set<string>) => {
      setInternalFilters(topics);
      onFilterTopicsChange?.(topics);
    },
    [onFilterTopicsChange],
  );

  const handleFolderSelectionChange = useCallback(
    (selection: CatalogFolderSelection) => {
      setInternalFolderSelection(selection);
      onFolderSelectionChange?.(selection);
    },
    [onFolderSelectionChange],
  );

  // Built from every item, hidden ones included, so it holds still while the user searches or filters.
  const folderTree = useMemo(
    () => buildCatalogFolderTree(items, folderRoots),
    [items, folderRoots],
  );

  const visibleItems = useMemo(
    () => items.filter((item) => !item.isHidden),
    [items],
  );

  const topicOptions = useMemo(
    () => controlledTopicOptions ?? getTopicOptions(visibleItems),
    [controlledTopicOptions, visibleItems],
  );

  const tabs = useMemo(
    () => controlledTabs ?? buildCatalogTabs(visibleItems, tabLabels),
    [controlledTabs, visibleItems, tabLabels],
  );

  const firstTabId = tabs[0]?.id ?? '';
  const [internalActiveTab, setInternalActiveTab] = useState(firstTabId);

  useEffect(() => {
    setInternalActiveTab((prev) => prev || firstTabId);
  }, [firstTabId]);

  const activeTab = controlledActiveTab ?? internalActiveTab;

  const handleActiveTabChange = useCallback(
    (tabId: string) => {
      setInternalActiveTab(tabId);
      onActiveTabChange?.(tabId);
    },
    [onActiveTabChange],
  );

  return {
    query,
    setQuery,
    sortKey,
    handleSortChange,
    filters,
    handleFiltersChange,
    folderSelection,
    handleFolderSelectionChange,
    folderTree,
    visibleItems,
    topicOptions,
    tabs,
    activeTab,
    handleActiveTabChange,
  };
};
