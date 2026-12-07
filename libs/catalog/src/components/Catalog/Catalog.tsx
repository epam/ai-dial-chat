import {
  CatalogEntityType,
  mergeClasses,
  useIsPhone,
} from '@epam/ai-dial-chat-shared';
import {
  LiveRegion,
  SelectOption,
  Tabs,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import {
  FC,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ALL_ENTITIES_FOLDER_SELECTION,
  DEFAULT_CATALOG_FOLDER_ROOTS,
} from '../../constants/catalog-folders';
import { CATALOG_CLASS } from '../../constants/public-class-names';
import { useCatalogScrollToTop } from '../../hooks/useCatalogScrollToTop/useCatalogScrollToTop';
import { CatalogItem } from '../../models/catalog-item';
import type { CatalogProps } from '../../models/catalog-props';
import type { CatalogItemDetailsFetchResult } from '../../models/item-details-data';
import type { ListViewHandle } from '../../models/list-props';
import type { ToolbarProps } from '../../models/toolbar-props';
import {
  CatalogFolderRootKind,
  type CatalogFolderSelection,
} from '../../types/catalog-folders';
import { CatalogSortKey } from '../../types/sort';
import type { CredentialsLevel } from '../../types/toolset-auth';
import { CatalogViewMode } from '../../types/view-mode';
import {
  filterByTopics,
  filterCatalogItems,
  getTopicOptions,
} from '../../utils/catalog-filter';
import {
  buildCatalogFolderTree,
  filterByFolder,
} from '../../utils/catalog-folders';
import { sortCatalogItems } from '../../utils/catalog-sort';
import {
  buildCatalogTabs,
  getCatalogItemTabs,
  resolveTabText,
  scrollSelectedTabIntoView,
} from '../../utils/catalog-tabs';
import { getTabCreateButtonConfig } from '../../utils/create-menu';
import { getCatalogMarkdownLabels } from '../../utils/item-details-texts';
import { getStyles } from '../../utils/styles';
import { isLevelSignedIn, sleep } from '../../utils/toolset-credentials';
import { CardGrid } from '../CardGrid/CardGrid';
import { CardGridSkeleton } from '../CardGrid/CardGridSkeleton';
import { DetailsPanel } from '../Details/DetailsPanel';
import { Favorites } from '../Favorites/Favorites';
import { FavoritesSkeleton } from '../Favorites/FavoritesSkeleton';
import { ListView } from '../ListView/ListView';
import { PersonalEmptyState } from '../PersonalEmptyState/PersonalEmptyState';
import { ScrollToTopButton } from '../ScrollToTopButton/ScrollToTopButton';
import { Toolbar } from '../Toolbar/Toolbar';
import styles from './Catalog.module.scss';
import { CreateButton, type CreateButtonProps } from './CreateButton';

/**
 * How many times the post-login/post-logout details refetch retries before
 * giving up, and the delay between attempts. A successful login/logout call
 * has already completed against DIAL Core by the time this runs, but DIAL
 * Core's own credential propagation (and, separately, this app's short-lived
 * details cache) can lag the write by a beat — so a single immediate refetch
 * occasionally still reports the pre-change status. Retrying briefly at this
 * layer is scoped to the auth-confirmation flow only; ordinary item selection
 * still does a single fetch for responsiveness.
 */
const POST_AUTH_REFRESH_ATTEMPTS = 3;
const POST_AUTH_REFRESH_DELAY_MS = 300;

/* Id of the lone tab in the invisible row that holds the tab-row height on the first load. */
const TAB_ROW_PLACEHOLDER_ID = 'placeholder';
/* A non-breaking space gives that tab a full line box, so the row matches a real tab row's height. */
const TAB_ROW_PLACEHOLDER_LABEL = String.fromCharCode(0xa0);
const ignoreTabChange = () => undefined;
/* Padding of the Browse results; the skeleton and the results each carry it, so their slot stays unpadded for the crossfade. */
const RESULTS_PADDING_CLASS = 'px-4 py-6 desktop:px-8';

enum ListMountState {
  Unmounted = 'unmounted',
  Prepared = 'prepared',
  Shown = 'shown',
}

/** Root catalog component: entity browsing with tabs, search, sort, filter, favorites strip, and details panel. */
export const Catalog: FC<CatalogProps> = ({
  items,
  tabs: controlledTabs,
  topicOptions: controlledTopicOptions,
  favorites: favoritesProp,
  titles,
  browseHeaderRenderer,
  renderToolbar,
  renderCard,
  cardHeight,
  onToggleFavorite,
  isFavoriteVisible,
  columnVisibility,
  onUseInChat,
  isPrimaryActionVisible,
  getDirectLink,
  onShare,
  isPublishVisible,
  isPublishPrimary,
  getPublishHistory,
  getPublishDependencies,
  resolvePublishDependenciesLabels,
  resolvePublishApprovalLabels,
  publishVersionHistory,
  onPublishOpenChange,
  publishFolderItems,
  publishExpandedPaths,
  onPublishExpandedPathsChange,
  publishLoadingPaths,
  getPublishDisabledReason,
  canCreatePublishFolderIn,
  hasPublishWriteAccess,
  publishDefaultAuthor,
  onPublish,
  onPublishSuccess,
  onPublishError,
  onCreatePublishFolder,
  publishLabels,
  hidePublishAuthor = false,
  ruleSourceOptions,
  onFetchExistingRules,
  onCheckTargetExists,
  isTargetTakenError,
  canPublishDirectlyTo,
  onPublishDirectly,
  getPublishDirectUnavailableNote,
  shareOverlay,
  isShareVisible,
  isSharePrimary,
  onFetchDetails,
  renderCredentials,
  onEdit,
  onDownload,
  isDownloadVisible,
  isDownloadPrimary,
  onLoadContentFile,
  onLoadContentFilePreview,
  renderContentFilePreview,
  renderContentFileTree,
  renderDetailsIdentity,
  renderAboutFooter,
  onDelete,
  onUnshare,
  isUnshareVisible,
  onRevokeShare,
  onFetchRecipientsCount,
  isRevokeShareVisible,
  onUnpublish,
  isUnpublishVisible,
  onLogin,
  onLogout,
  onCreateClick,
  createOptions,
  createIcon,
  createSearch,
  createMenuByTab,
  hideCreateButton = false,
  hidePageTitle = false,
  isReadonly = false,
  initialViewMode = CatalogViewMode.Grid,
  isFullWidth = false,
  isFavoritesPaginationHidden = false,
  selectedItemId,
  onCardClick,
  isLoading,
  isFavoritesLoading = false,
  styles: catalogStyles,
  detailsTexts,
  detailsLimitsFooterNote,
  initialDetailsItemId,
  sortKey: controlledSortKey,
  onSortChange,
  filterTopics: controlledFilterTopics,
  onFilterTopicsChange,
  folderRoots = DEFAULT_CATALOG_FOLDER_ROOTS,
  folderSelection: controlledFolderSelection,
  onFolderSelectionChange,
  activeTab: controlledActiveTab,
  onActiveTabChange,
  renderEmptyState,
}) => {
  const { typography, headingRowClassName = 'h-[64px]' } = catalogStyles ?? {};
  const cssVars = getStyles(catalogStyles);

  const isPhone = useIsPhone();

  const pageTitle = titles?.pageTitle ?? 'Catalog';
  const createLabel = titles?.createLabel ?? 'Create';
  const favoritesTitle = titles?.favoritesTitle ?? 'Your favorites';
  const browseTitle = titles?.browseTitle || 'All entities';
  const searchPlaceholder =
    titles?.searchPlaceholder ?? 'Search models, tools, agents…';
  const noResultsTitle = titles?.noResultsTitle ?? (() => 'No items found');
  const myAppsEmptyTitle =
    titles?.myAppsEmptyTitle ?? (() => 'No personal items yet');
  const myAppsEmptyDescription =
    titles?.myAppsEmptyDescription ??
    "Create your first one, it'll show up right here.";
  const featuredLabel = titles?.featuredLabel ?? 'Featured';
  const gridViewLabel = titles?.gridViewLabel ?? 'Grid view';
  const listViewLabel = titles?.listViewLabel ?? 'List view';
  const viewToggleLabel = titles?.viewToggleLabel ?? 'View mode';
  const resolvedAriaLabel = titles?.ariaLabel ?? 'Catalog';
  const scrollToTopLabel = titles?.scrollToTopLabel ?? 'Scroll to top';
  const loadingLabel = titles?.loadingLabel ?? 'Loading catalog';
  const browseLoading = useSkeletonTiming(isLoading ?? false, {
    crossfade: true,
  });

  const sortLabel = titles?.sortLabel ?? 'Sort';

  const sortOptions: SelectOption[] = [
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
  ];

  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<CatalogViewMode>(initialViewMode);
  const [listMountState, setListMountState] = useState(
    initialViewMode === CatalogViewMode.Cards
      ? ListMountState.Shown
      : ListMountState.Unmounted,
  );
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

  const filteredItems = useMemo(
    () => items.filter((item) => !item.isHidden),
    [items],
  );

  const favorites = useMemo(
    () => favoritesProp.filter((item) => !item.isHidden),
    [favoritesProp],
  );

  /* With no favorites there is no strip to fade over, and a leaving skeleton
     laid over an empty slot would cover the toolbar, so it goes at once. */
  const favoritesLoading = useSkeletonTiming(
    isFavoritesLoading && !isReadonly,
    { crossfade: favorites.length > 0 },
  );

  const allFilterValues = useMemo(
    () => controlledTopicOptions ?? getTopicOptions(filteredItems),
    [controlledTopicOptions, filteredItems],
  );

  const tabs = useMemo(
    () => controlledTabs ?? buildCatalogTabs(filteredItems, titles?.tabLabels),
    [controlledTabs, filteredItems, titles?.tabLabels],
  );

  const firstTabId = tabs[0]?.id ?? '';
  const [internalActiveTab, setInternalActiveTab] = useState(firstTabId);

  useEffect(() => {
    setInternalActiveTab((prev) => prev || firstTabId);
  }, [firstTabId]);

  const activeTab = controlledActiveTab ?? internalActiveTab;

  /* The tab row scrolls sideways on narrow screens, so a selected tab past
     its end (restored on load, or picked from the host) is brought into view. */
  const tabsRowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (tabsRowRef.current != null) {
      scrollSelectedTabIntoView(tabsRowRef.current);
    }
  }, [activeTab, tabs.length]);

  const handleActiveTabChange = useCallback(
    (tabId: string) => {
      setInternalActiveTab(tabId);
      onActiveTabChange?.(tabId);
    },
    [onActiveTabChange],
  );

  const [isFavoritesRendered, setIsFavoritesRendered] = useState(
    favorites.length > 0,
  );

  useEffect(() => {
    if (favorites.length > 0 && !isFavoritesRendered) {
      setIsFavoritesRendered(true);
    }
  }, [favorites.length, isFavoritesRendered]);

  /*
   * The strip skips its entrance only when it takes over from the favorites
   * placeholder, which already holds its height. A first favorite starred
   * later still animates in, matching the exit collapse.
   */
  const [isFavoritesSkeletonHandoff, setIsFavoritesSkeletonHandoff] =
    useState(false);
  const [wasFavoritesPlaceholder, setWasFavoritesPlaceholder] = useState(
    favoritesLoading.showPlaceholder,
  );
  if (wasFavoritesPlaceholder !== favoritesLoading.showPlaceholder) {
    setWasFavoritesPlaceholder(favoritesLoading.showPlaceholder);
    setIsFavoritesSkeletonHandoff(
      wasFavoritesPlaceholder && favorites.length > 0,
    );
  }

  const handleFavoritesExitComplete = useCallback(() => {
    setIsFavoritesRendered(false);
    setIsFavoritesSkeletonHandoff(false);
  }, []);

  const isFavoritesLeaving = isFavoritesRendered && favorites.length === 0;

  const [selectedItem, setSelectedItem] = useState<CatalogItem | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [fetchedDetails, setFetchedDetails] = useState<
    CatalogItemDetailsFetchResult | undefined
  >(undefined);
  const [isDetailsLoading, setIsDetailsLoading] = useState(false);
  const detailsCloseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  useEffect(
    () => () => {
      if (detailsCloseTimeoutRef.current !== null) {
        clearTimeout(detailsCloseTimeoutRef.current);
      }
    },
    [],
  );

  const pendingItemIdRef = useRef<string | null>(null);
  /*
   * Identifies each in-flight `onFetchDetails` call by a monotonically
   * increasing token, so state is applied only while the captured token is
   * still current. `pendingItemIdRef` alone cannot tell two requests for the
   * *same* item apart: closing the panel clears it and reopening the same
   * item re-assigns the same id, so a still-pending earlier response would
   * pass an id-only guard and overwrite the newer request's result.
   */
  const pendingRequestIdRef = useRef(0);

  const fetchDetails = useCallback(
    async (
      item: CatalogItem,
    ): Promise<CatalogItemDetailsFetchResult | undefined> => {
      pendingItemIdRef.current = item.id;
      const requestId = ++pendingRequestIdRef.current;

      if (!onFetchDetails) return undefined;

      setIsDetailsLoading(true);
      try {
        const details = await onFetchDetails(item);
        if (pendingRequestIdRef.current === requestId) {
          setFetchedDetails(details);
        }
        return details;
      } finally {
        if (pendingRequestIdRef.current === requestId) {
          setIsDetailsLoading(false);
        }
      }
    },
    [onFetchDetails],
  );

  const handleOpenDetails = useCallback(
    async (
      item: CatalogItem,
    ): Promise<CatalogItemDetailsFetchResult | undefined> => {
      if (detailsCloseTimeoutRef.current !== null) {
        clearTimeout(detailsCloseTimeoutRef.current);
        detailsCloseTimeoutRef.current = null;
        /* The panel is still mounted, including when reopening the same item. */
        setIsDetailsOpen(true);
      }
      setSelectedItem(item);
      setFetchedDetails(undefined);
      return fetchDetails(item);
    },
    [fetchDetails],
  );

  /**
   * Re-fetches details for the item already open in the panel, retrying up
   * to `POST_AUTH_REFRESH_ATTEMPTS` times until `isExpectedState` reports
   * true, or leaving the last attempt's result once attempts run out.
   * Unlike `handleOpenDetails`, this never clears `fetchedDetails` between
   * attempts, so the panel keeps showing the previous (pre-action) snapshot
   * instead of flashing back to the unenriched base item on every retry.
   */
  const retryDetailsUntil = useCallback(
    async (
      item: CatalogItem,
      isExpectedState: (
        details: CatalogItemDetailsFetchResult | undefined,
      ) => boolean,
    ): Promise<void> => {
      for (let attempt = 0; attempt < POST_AUTH_REFRESH_ATTEMPTS; attempt++) {
        /* The user may close the panel (or open a different item) while a
         * login/logout call or an inter-attempt sleep is in flight —
         * `pendingItemIdRef` is cleared/reassigned synchronously by those
         * actions, so bail out rather than resurrecting a closed panel. */
        if (pendingItemIdRef.current !== item.id) return;
        const details = await fetchDetails(item);
        if (isExpectedState(details)) return;
        if (attempt < POST_AUTH_REFRESH_ATTEMPTS - 1) {
          await sleep(POST_AUTH_REFRESH_DELAY_MS);
        }
      }
    },
    [fetchDetails],
  );

  const appliedInitialDetailsItemIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!initialDetailsItemId) {
      appliedInitialDetailsItemIdRef.current = null;
      return;
    }
    if (appliedInitialDetailsItemIdRef.current === initialDetailsItemId) {
      return;
    }
    const item = items.find(
      (catalogItem) => catalogItem.id === initialDetailsItemId,
    );
    if (!item) return;
    appliedInitialDetailsItemIdRef.current = initialDetailsItemId;
    void handleOpenDetails(item);
  }, [initialDetailsItemId, items, handleOpenDetails]);

  /*
   * Keeps the open details panel in sync with later corrections to `items`
   * (e.g. share-invitation resolution upgrading isMy/canEdit/sharedWithMe
   * from the owner-context placeholder to the real shared-context values).
   * Without this, selectedItem stays frozen on whatever snapshot was current
   * when the panel first opened, so the Edit button and bucket label never
   * update until the page is refreshed.
   */
  useEffect(() => {
    if (selectedItem == null) return;
    const updated = items.find(
      (catalogItem) => catalogItem.id === selectedItem.id,
    );
    if (updated && updated !== selectedItem) {
      setSelectedItem(updated);
    }
  }, [items, selectedItem]);

  const handleLogin = useCallback(
    async (
      item: CatalogItem,
      params: { level: CredentialsLevel; apiKey?: string },
    ) => {
      await onLogin?.(item, params);
      if (!onFetchDetails) return;
      await retryDetailsUntil(item, (details) =>
        isLevelSignedIn(details?.credentials, params.level),
      );
    },
    [onLogin, onFetchDetails, retryDetailsUntil],
  );

  const handleLogout = useCallback(
    async (item: CatalogItem, params: { level: CredentialsLevel }) => {
      await onLogout?.(item, params);
      if (!onFetchDetails) return;
      await retryDetailsUntil(
        item,
        (details) => !isLevelSignedIn(details?.credentials, params.level),
      );
    },
    [onLogout, onFetchDetails, retryDetailsUntil],
  );

  const handleCloseDetails = useCallback(() => {
    setIsDetailsOpen(false);
    pendingItemIdRef.current = null;
    /* Invalidates the in-flight request's token, so a response arriving after close cannot resurrect the closed panel. */
    pendingRequestIdRef.current += 1;
    if (detailsCloseTimeoutRef.current !== null) {
      clearTimeout(detailsCloseTimeoutRef.current);
    }
    detailsCloseTimeoutRef.current = setTimeout(() => {
      detailsCloseTimeoutRef.current = null;
      setSelectedItem(null);
      setFetchedDetails(undefined);
      setIsDetailsLoading(false);
    }, 300);
  }, []);

  const detailsPanelItem = useMemo<CatalogItem | null>(() => {
    if (selectedItem == null) return null;
    if (fetchedDetails == null) return selectedItem;
    const { credentials, ...tabData } = fetchedDetails;
    return {
      ...selectedItem,
      details: tabData,
      credentials: credentials ?? selectedItem.credentials,
    };
  }, [selectedItem, fetchedDetails]);

  const sorted = useMemo(
    () => sortCatalogItems(filteredItems, sortKey),
    [filteredItems, sortKey],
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

  const canPrepareList = browseLoading.showContent && tabFiltered.length > 0;

  /*
   * Mount the hidden list table when the user reaches for the view toggle,
   * so the first list-view click can reveal an existing instance. Preparing
   * it during idle time right after load mounted AG Grid inside the page-load
   * window: on /catalog that was a ~1 s long task and most of the page's
   * Total Blocking Time, paid by every visitor whether or not they ever
   * opened the list. The transition lets the click itself take priority.
   */
  const handleViewModeIntent = useCallback(() => {
    if (!canPrepareList) return;
    startTransition(() => {
      setListMountState((state) =>
        state === ListMountState.Unmounted ? ListMountState.Prepared : state,
      );
    });
  }, [canPrepareList]);

  const isSelectedItemStarred =
    selectedItem != null && favorites.some((f) => f.id === selectedItem.id);

  useEffect(() => {
    if (selectedItem == null) return;
    const rafId = requestAnimationFrame(() => setIsDetailsOpen(true));
    return () => cancelAnimationFrame(rafId);
  }, [selectedItem]);

  const handleViewModeChange = useCallback((mode: CatalogViewMode) => {
    if (mode === CatalogViewMode.Cards) setListMountState(ListMountState.Shown);
    setViewMode(mode);
  }, []);

  const isCreateButtonVisible = !hideCreateButton && !isReadonly;
  /* On phones the header's Create button becomes a round
   * "+" pinned to the bottom of the catalog, as on other mobile screens. */
  const isFloatingCreateVisible = isCreateButtonVisible && isPhone;

  /* State lets the scroll-to-top hook subscribe once the scroll body element exists. */
  const [scrollBody, setScrollBody] = useState<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listViewRef = useRef<ListViewHandle>(null);
  const {
    isVisible: isScrollToTopVisible,
    handleRowsScroll,
    scrollToTop,
  } = useCatalogScrollToTop({
    scrollBody,
    searchInputRef,
    listViewRef,
    isListView: viewMode === CatalogViewMode.Cards,
  });
  /* A read-only catalog cannot favorite anything, so the strip has no way to
   * gain or lose entries and is dropped rather than shown frozen. Favorites
   * that arrive inside the skeleton delay keep the slot mounted in the render
   * before the effect sets `isFavoritesRendered`, so the strip never drops
   * to zero height in between. */
  const isFavoritesVisible =
    (isFavoritesRendered ||
      favorites.length > 0 ||
      favoritesLoading.showPlaceholder) &&
    !isReadonly;

  /* A search or a topic filter narrowed the tab to nothing, so the empty
   * state explains how to widen it; otherwise the tab itself is empty. */
  const isNarrowed = query !== '' || filters.size > 0;
  const emptyTitle = isNarrowed
    ? noResultsTitle(query, activeTab)
    : (resolveTabText(titles?.emptyTitle, activeTab) ?? 'No items yet');
  const emptyDescription = isNarrowed
    ? (titles?.noResultsDescription ??
      'Try a different search term or check your filters.')
    : resolveTabText(titles?.emptyDescription, activeTab);
  /* Keyed on the strings, not `detailsTexts`, which hosts often pass inline;
   * a fresh object here would invalidate every virtual grid row. */
  const {
    copyCodeAriaLabel,
    copiedCodeStatusLabel,
    downloadCodeAriaLabel,
    tableScrollRegionAriaLabel,
    mathScrollRegionAriaLabel,
  } = detailsTexts ?? {};
  const cardMarkdownLabels = useMemo(
    () =>
      getCatalogMarkdownLabels({
        copyCodeAriaLabel,
        copiedCodeStatusLabel,
        downloadCodeAriaLabel,
        tableScrollRegionAriaLabel,
        mathScrollRegionAriaLabel,
      }),
    [
      copyCodeAriaLabel,
      copiedCodeStatusLabel,
      downloadCodeAriaLabel,
      tableScrollRegionAriaLabel,
      mathScrollRegionAriaLabel,
    ],
  );
  const cardGridTitles = useMemo(
    () => ({
      noResultsTitle: emptyTitle,
      noResultsDescription: emptyDescription,
      featuredLabel,
      noFolderLabel: titles?.noFolderLabel,
      credentialsBadgeLoggedOutLabel:
        detailsTexts?.credentialsBadgeLoggedOutLabel,
      /* The card stars read the same labels as the details panel's star. */
      addToFavoritesAriaLabel: detailsTexts?.addToFavoritesAriaLabel,
      removeFromFavoritesAriaLabel: detailsTexts?.removeFromFavoritesAriaLabel,
    }),
    [
      emptyTitle,
      emptyDescription,
      featuredLabel,
      titles?.noFolderLabel,
      detailsTexts?.credentialsBadgeLoggedOutLabel,
      detailsTexts?.addToFavoritesAriaLabel,
      detailsTexts?.removeFromFavoritesAriaLabel,
    ],
  );

  /*
   * Built from the same resolved locals the rest of Catalog already renders
   * from, so the reported context is correct whether each value is managed
   * internally or externally controlled.
   */
  const isResultSetEmpty =
    browseLoading.showContent && tabFiltered.length === 0;
  const customEmptyState = isResultSetEmpty
    ? renderEmptyState?.({
        query,
        activeTab,
        hasTopicFilters: filters.size > 0,
        folderSelection,
      })
    : undefined;
  /* A tab missing from `createMenuByTab` has no personal entities at all
     (models), so it keeps the default empty state. */
  const isPersonalEmptyStateVisible =
    isResultSetEmpty &&
    folderSelection.root === CatalogFolderRootKind.Personal &&
    !query &&
    filters.size === 0 &&
    (createMenuByTab == null ||
      createMenuByTab[activeTab as CatalogEntityType] != null);

  const createButtonProps: CreateButtonProps = {
    label: createLabel,
    options: createOptions,
    icon: createIcon,
    onClick: onCreateClick,
    search: createSearch,
    searchPlaceholder: titles?.createSearchPlaceholder,
    searchClearLabel: titles?.createSearchClearLabel,
    noResultsLabel: titles?.createNoResultsLabel,
    backLabel: titles?.createMenuBackLabel,
    closeLabel: titles?.createMenuCloseLabel,
    colors: catalogStyles?.colors?.createMenu,
    sectionHeaderClassName: typography?.createMenuSectionHeaderClassName,
  };
  /* The empty state creates only the active tab's type; without a per-tab
     menu it falls back to the header's full menu. */
  const tabCreateButton = createMenuByTab
    ? getTabCreateButtonConfig(createMenuByTab[activeTab as CatalogEntityType])
    : createButtonProps;
  const emptyStateCreateButton: CreateButtonProps | undefined =
    isCreateButtonVisible && tabCreateButton != null
      ? { ...createButtonProps, ...tabCreateButton }
      : undefined;

  /* Nothing is settled until the results are shown: a partial first response
     would show partial counts, and the tab row would be inserted on reveal.
     The counts arrive with the results, not after the skeleton has faded. */
  const isInitialBrowseLoad = !browseLoading.showContent;
  /* Until the results are known the slot keeps the grid's width cap, so the
     skeleton and the results it crossfades into share one box. */
  const isResultsSlotCapped = tabFiltered.length > 0 || isInitialBrowseLoad;

  const toolbarProps: ToolbarProps = {
    totalCount: isInitialBrowseLoad ? undefined : folderFiltered.length,
    viewMode,
    onViewModeChange: handleViewModeChange,
    onViewModeIntent: handleViewModeIntent,
    sortKey,
    query,
    onQueryChange: setQuery,
    searchInputRef,
    title: browseTitle,
    browseHeaderRenderer,
    searchPlaceholder,
    gridViewLabel,
    listViewLabel,
    viewToggleLabel,
    sortOptions,
    onSortChange: handleSortChange,
    sortLabel,
    filters,
    onFiltersChange: handleFiltersChange,
    filterValues: allFilterValues,
    filterTopicsLabel: titles?.filterTopicsLabel,
    filterLabel: titles?.filterLabel,
    filterClearAllLabel: titles?.filterClearAllLabel,
    appliedTopicsLabel: titles?.appliedTopicsLabel,
    formatRemoveTopicLabel: titles?.formatRemoveTopicLabel,
    folderTree,
    folderSelection,
    onFolderSelectionChange: handleFolderSelectionChange,
    folderLabels: titles?.folders,
    browseSettingsLabels: titles?.browseSettings,
    styles: catalogStyles?.toolbar,
  };

  return (
    <section
      aria-label={resolvedAriaLabel}
      className={mergeClasses(
        'relative flex size-full min-h-0 flex-1 flex-col',
        styles.root,
        CATALOG_CLASS.root,
      )}
      style={cssVars}
    >
      <LiveRegion visuallyHidden>
        {browseLoading.showSkeleton || favoritesLoading.showSkeleton
          ? loadingLabel
          : ''}
      </LiveRegion>
      {(!hidePageTitle || isCreateButtonVisible) && (
        <div className={mergeClasses('shrink-0', styles.heading)}>
          <div
            className={mergeClasses(
              'flex w-full items-center justify-between px-4 desktop:px-8',
              !(hidePageTitle && isFloatingCreateVisible) &&
                headingRowClassName,
            )}
          >
            {!hidePageTitle && (
              <h1
                className={mergeClasses(
                  typography?.pageHeadingFontClassName ?? 'dial-display2-text',
                  styles.headingTitle,
                )}
              >
                {pageTitle}
              </h1>
            )}
            {isCreateButtonVisible && (
              <div
                className={
                  isFloatingCreateVisible
                    ? 'absolute inset-e-4 bottom-4 z-10'
                    : undefined
                }
              >
                <CreateButton
                  {...createButtonProps}
                  isFloating={isFloatingCreateVisible}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {isScrollToTopVisible && (
        /* Stacked above the floating Create button (16px inset + 48px FAB +
           16px gap) so neither covers the other. */
        <div
          className={mergeClasses(
            'absolute inset-e-4 z-10',
            isFloatingCreateVisible ? 'bottom-20' : 'bottom-4',
          )}
        >
          <ScrollToTopButton label={scrollToTopLabel} onClick={scrollToTop} />
        </div>
      )}

      {/* With the floating Create button, extra bottom space keeps it from
          covering the last row of cards once scrolled to the end. */}
      <div
        ref={setScrollBody}
        className={mergeClasses(
          'relative flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto',
          isFloatingCreateVisible && 'pb-16',
        )}
      >
        {isFavoritesVisible && (
          <div className="w-full px-4 desktop:px-8">
            {/* The slot holds both so the leaving skeleton fades out over the strip. */}
            <div className="relative">
              {favoritesLoading.showPlaceholder && (
                <FavoritesSkeleton
                  title={favoritesTitle}
                  className={favoritesLoading.placeholderClassName}
                  isLeaving={favoritesLoading.showContent}
                />
              )}
              {favoritesLoading.showContent &&
                (favorites.length > 0 || isFavoritesRendered) && (
                  <div className={favoritesLoading.contentClassName}>
                    <Favorites
                      items={favorites}
                      totalCount={favorites.length}
                      title={favoritesTitle}
                      onToggleFavorite={onToggleFavorite}
                      isFavoriteVisible={isFavoriteVisible}
                      onItemClick={onCardClick ?? handleOpenDetails}
                      /* The placeholder already holds the strip's height, so a strip
                         that takes over from it, during the crossfade included,
                         skips its zero-height entrance. */
                      isEnterAnimationEnabled={
                        !isFavoritesSkeletonHandoff &&
                        !favoritesLoading.showPlaceholder
                      }
                      isLeaving={isFavoritesLeaving}
                      onExitComplete={handleFavoritesExitComplete}
                      selectedItemId={selectedItemId}
                      credentialsBadgeLoggedOutLabel={
                        detailsTexts?.credentialsBadgeLoggedOutLabel
                      }
                      addToFavoritesAriaLabel={
                        detailsTexts?.addToFavoritesAriaLabel
                      }
                      removeFromFavoritesAriaLabel={
                        detailsTexts?.removeFromFavoritesAriaLabel
                      }
                      isPaginationHidden={isFavoritesPaginationHidden}
                    />
                  </div>
                )}
            </div>
          </div>
        )}

        <div className="w-full pt-6 desktop:px-4">
          {renderToolbar ? (
            renderToolbar(toolbarProps)
          ) : (
            <Toolbar {...toolbarProps} />
          )}
        </div>

        {/* A lone tab is not a choice — with nothing to switch to, the row is
            dropped rather than rendered as a single inert tab. `activeTab`
            still resolves to that one type, so the grid is unaffected. */}
        {tabs.length > 1 && (
          /* The tabs keep their natural width and the row scrolls sideways
             when they outgrow a narrow screen, rather than each tab shrinking
             until its label and count clip. The scrollbar is hidden, as in
             the design; touch and trackpad swipes still scroll the row. The
             gutter is a margin on the scroll box rather than padding, so the
             row clips 16px in from the edge, in line with the search field,
             whether or not it is scrolled. */
          <div
            ref={tabsRowRef}
            className="mx-4 min-w-0 shrink-0 scrollbar-none overflow-x-auto desktop:mx-8"
          >
            <Tabs
              tabListClassName="w-max min-w-full"
              tabClassName="shrink-0 whitespace-nowrap"
              tabs={tabs.map((tab) => ({
                id: tab.id,
                label:
                  typeof tab.label === 'string' ? tab.label : String(tab.label),
                count: isInitialBrowseLoad
                  ? undefined
                  : folderFiltered.filter((item) =>
                      getCatalogItemTabs(item).includes(
                        tab.id as CatalogEntityType,
                      ),
                    ).length,
              }))}
              activeTabId={activeTab}
              onTabChange={handleActiveTabChange}
            />
          </div>
        )}
        {/* The tabs are built from the items, so on the first load an invisible
            row holds their height and the skeleton does not shift down on reveal. */}
        {tabs.length <= 1 && isInitialBrowseLoad && (
          <div
            aria-hidden
            inert
            className="invisible mx-4 shrink-0 desktop:mx-8"
          >
            <Tabs
              tabs={[
                {
                  id: TAB_ROW_PLACEHOLDER_ID,
                  label: TAB_ROW_PLACEHOLDER_LABEL,
                },
              ]}
              activeTabId={TAB_ROW_PLACEHOLDER_ID}
              onTabChange={ignoreTabChange}
            />
          </div>
        )}
        {/* The results slot holds the skeleton and the results. It is
            `relative` and unpadded, so the leaving skeleton is laid exactly
            over the results it crossfades into; each carries the padding. */}
        <div
          className={mergeClasses(
            /* `flex-1`, not `min-h-full`: 100% of the scroll body plus the
               Favorites/Toolbar/Tabs above it always overflowed, so a lone
               result still showed a scrollbar (#9325). */
            'relative w-full flex-1',
            isResultsSlotCapped
              ? /* Tailwind's JIT cannot scan a variable, so the cap is a
                   literal here and `CONTENT_MAX_WIDTH` in
                   `constants/virtual-grid.ts` — which the virtualizer reads
                   to guess the column count. Change both together. */
                !isFullWidth && 'mx-auto max-w-[1180px]'
              : 'min-h-[180px]',
          )}
        >
          {browseLoading.showPlaceholder && (
            <CardGridSkeleton
              className={mergeClasses(
                RESULTS_PADDING_CLASS,
                browseLoading.placeholderClassName,
              )}
              isFullWidth={isFullWidth}
              cardHeight={cardHeight}
            />
          )}
          {browseLoading.showContent && (
            /* Full slot height, so an empty grid centres its message and the list view takes the height left. */
            <div
              className={mergeClasses(
                'h-full',
                RESULTS_PADDING_CLASS,
                browseLoading.contentClassName,
              )}
            >
              {customEmptyState != null && customEmptyState}
              {customEmptyState == null && isPersonalEmptyStateVisible && (
                <PersonalEmptyState
                  title={myAppsEmptyTitle(activeTab)}
                  description={myAppsEmptyDescription}
                  createButton={emptyStateCreateButton}
                />
              )}
              {customEmptyState == null && !isPersonalEmptyStateVisible && (
                <>
                  <div
                    inert={viewMode !== CatalogViewMode.Grid}
                    className={mergeClasses(
                      tabFiltered.length > 0 ? 'pb-8' : 'size-full flex-1',
                      viewMode !== CatalogViewMode.Grid && 'hidden',
                    )}
                  >
                    <CardGrid
                      items={tabFiltered}
                      query={query}
                      onToggleFavorite={onToggleFavorite}
                      isFavoriteVisible={isFavoriteVisible}
                      onItemClick={onCardClick ?? handleOpenDetails}
                      titles={cardGridTitles}
                      selectedItemId={selectedItemId}
                      isReadonly={isReadonly}
                      isFullWidth={isFullWidth}
                      featuredChipStyle={
                        catalogStyles?.colors?.featuredChipStyle
                      }
                      markdownLabels={cardMarkdownLabels}
                      activeTab={activeTab as CatalogEntityType}
                      renderCard={renderCard}
                      cardHeight={cardHeight}
                    />
                  </div>

                  {listMountState !== ListMountState.Unmounted && (
                    /* The first preparation needs real width for ag-grid's
                       layout, but must not add height to the card view. Shown,
                       the box takes the height left in the scroll body, since
                       the grid scrolls its own rows; the floor keeps a short
                       viewport usable, the scroll body scrolling first. */
                    <div
                      inert={viewMode !== CatalogViewMode.Cards}
                      className={mergeClasses(
                        viewMode === CatalogViewMode.Cards &&
                          'h-full min-h-[360px] pb-8',
                        viewMode !== CatalogViewMode.Cards &&
                          (listMountState === ListMountState.Prepared
                            ? 'invisible h-0 overflow-hidden'
                            : 'hidden'),
                      )}
                    >
                      <ListView
                        ref={listViewRef}
                        onRowsScroll={handleRowsScroll}
                        type={activeTab as CatalogEntityType}
                        items={tabFiltered}
                        query={query}
                        ariaLabel={resolvedAriaLabel}
                        emptyStateTitle={emptyTitle}
                        emptyStateDescription={emptyDescription}
                        isEmptyStateLive={isNarrowed}
                        onToggleFavorite={onToggleFavorite}
                        isFavoriteVisible={isFavoriteVisible}
                        columnVisibility={columnVisibility}
                        onItemClick={onCardClick ?? handleOpenDetails}
                        selectedItemId={selectedItemId}
                        credentialsBadgeLoggedOutLabel={
                          detailsTexts?.credentialsBadgeLoggedOutLabel
                        }
                        isReadonly={isReadonly}
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {detailsPanelItem != null && (
        <DetailsPanel
          renderCredentials={renderCredentials}
          item={detailsPanelItem}
          isOpen={isDetailsOpen}
          isStarred={isSelectedItemStarred}
          isDetailsLoading={isDetailsLoading && fetchedDetails == null}
          isReadonly={isReadonly}
          onClose={handleCloseDetails}
          onToggleFavorite={onToggleFavorite}
          isFavoriteVisible={isFavoriteVisible}
          onUseInChat={onUseInChat}
          isPrimaryActionVisible={isPrimaryActionVisible}
          getDirectLink={getDirectLink}
          onShare={onShare}
          isPublishVisible={isPublishVisible}
          isPublishPrimary={isPublishPrimary}
          getPublishHistory={getPublishHistory}
          getPublishDependencies={getPublishDependencies}
          resolvePublishDependenciesLabels={resolvePublishDependenciesLabels}
          resolvePublishApprovalLabels={resolvePublishApprovalLabels}
          publishVersionHistory={publishVersionHistory}
          onPublishOpenChange={onPublishOpenChange}
          publishFolderItems={publishFolderItems}
          publishExpandedPaths={publishExpandedPaths}
          onPublishExpandedPathsChange={onPublishExpandedPathsChange}
          publishLoadingPaths={publishLoadingPaths}
          getPublishDisabledReason={getPublishDisabledReason}
          canCreatePublishFolderIn={canCreatePublishFolderIn}
          hasPublishWriteAccess={hasPublishWriteAccess}
          publishDefaultAuthor={publishDefaultAuthor}
          onPublish={onPublish}
          onPublishSuccess={onPublishSuccess}
          onPublishError={onPublishError}
          onCreatePublishFolder={onCreatePublishFolder}
          publishLabels={publishLabels}
          hidePublishAuthor={hidePublishAuthor}
          ruleSourceOptions={ruleSourceOptions}
          onFetchExistingRules={onFetchExistingRules}
          onCheckTargetExists={onCheckTargetExists}
          isTargetTakenError={isTargetTakenError}
          canPublishDirectlyTo={canPublishDirectlyTo}
          onPublishDirectly={onPublishDirectly}
          getPublishDirectUnavailableNote={getPublishDirectUnavailableNote}
          shareOverlay={shareOverlay}
          isShareVisible={isShareVisible}
          isSharePrimary={isSharePrimary}
          onEdit={onEdit}
          onDownload={onDownload}
          isDownloadVisible={isDownloadVisible}
          isDownloadPrimary={isDownloadPrimary}
          onLoadContentFile={onLoadContentFile}
          onLoadContentFilePreview={onLoadContentFilePreview}
          renderContentFilePreview={renderContentFilePreview}
          renderContentFileTree={renderContentFileTree}
          renderDetailsIdentity={renderDetailsIdentity}
          renderAboutFooter={renderAboutFooter}
          onDelete={onDelete}
          onUnshare={onUnshare}
          isUnshareVisible={isUnshareVisible}
          onRevokeShare={onRevokeShare}
          onFetchRecipientsCount={onFetchRecipientsCount}
          isRevokeShareVisible={isRevokeShareVisible}
          onUnpublish={onUnpublish}
          isUnpublishVisible={isUnpublishVisible}
          onLogin={handleLogin}
          onLogout={handleLogout}
          texts={detailsTexts}
          limitsFooterNote={detailsLimitsFooterNote}
          styles={{
            colors: {
              featuredChipStyle: catalogStyles?.colors?.featuredChipStyle,
            },
          }}
        />
      )}
    </section>
  );
};
