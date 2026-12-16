import { mergeClasses, useIsPhone } from '@epam/ai-dial-chat-shared';
import { LiveRegion, Tabs, useSkeletonTiming } from '@epam/ai-dial-ui-kit';
import { FC, useEffect, useRef, useState } from 'react';
import { DEFAULT_CATALOG_FOLDER_ROOTS } from '../../constants/catalog-folders';
import { CATALOG_CLASS } from '../../constants/public-class-names';
import { useCatalogScrollToTop } from '../../hooks/useCatalogScrollToTop/useCatalogScrollToTop';
import type { CatalogProps } from '../../models/catalog-props';
import type { ListViewHandle } from '../../models/list-props';
import type { ToolbarProps } from '../../models/toolbar-props';
import { CatalogViewMode } from '../../types/view-mode';
import { scrollSelectedTabIntoView } from '../../utils/catalog-tabs';
import { resolveCatalogTitles } from '../../utils/catalog-titles';
import { getStyles } from '../../utils/styles';
import { DetailsPanel } from '../Details/DetailsPanel';
import { Favorites } from '../Favorites/Favorites';
import { FavoritesSkeleton } from '../Favorites/FavoritesSkeleton';
import { ScrollToTopButton } from '../ScrollToTopButton/ScrollToTopButton';
import { Toolbar } from '../Toolbar/Toolbar';
import styles from './Catalog.module.scss';
import { CatalogResults } from './CatalogResults';
import { CreateButton, type CreateButtonProps } from './CreateButton';
import { useCatalogBrowseState } from './hooks/useCatalogBrowseState';
import { useCatalogDetails } from './hooks/useCatalogDetails';
import { useCatalogFavoritesStrip } from './hooks/useCatalogFavoritesStrip';
import { useCatalogResults } from './hooks/useCatalogResults';
import { useCatalogViewMode } from './hooks/useCatalogViewMode';

/* Id of the lone tab in the invisible row that holds the tab-row height on the first load. */
const TAB_ROW_PLACEHOLDER_ID = 'placeholder';
/* A non-breaking space gives that tab a full line box, so the row matches a real tab row's height. */
const TAB_ROW_PLACEHOLDER_LABEL = String.fromCharCode(0xa0);
const ignoreTabChange = () => undefined;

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
  renderFavoriteCard,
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
  getPublishBlockedReason,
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
  isUnpublishDirect,
  onLogin,
  onLogout,
  onRepair,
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

  const resolvedTitles = resolveCatalogTitles(titles);
  const {
    pageTitle,
    createLabel,
    favoritesTitle,
    browseTitle,
    searchPlaceholder,
    gridViewLabel,
    listViewLabel,
    viewToggleLabel,
    ariaLabel: resolvedAriaLabel,
    scrollToTopLabel,
    loadingLabel,
    sortLabel,
    sortOptions,
  } = resolvedTitles;
  const browseLoading = useSkeletonTiming(isLoading ?? false);

  const {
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
    topicOptions: allFilterValues,
    tabs,
    activeTab,
    handleActiveTabChange,
  } = useCatalogBrowseState({
    items,
    folderRoots,
    tabs: controlledTabs,
    topicOptions: controlledTopicOptions,
    tabLabels: titles?.tabLabels,
    sortKey: controlledSortKey,
    onSortChange,
    filterTopics: controlledFilterTopics,
    onFilterTopicsChange,
    folderSelection: controlledFolderSelection,
    onFolderSelectionChange,
    activeTab: controlledActiveTab,
    onActiveTabChange,
  });

  /* The tab row scrolls sideways on narrow screens, so a selected tab past
     its end (restored on load, or picked from the host) is brought into view. */
  const tabsRowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (tabsRowRef.current != null) {
      scrollSelectedTabIntoView(tabsRowRef.current);
    }
  }, [activeTab, tabs.length]);

  const {
    favorites,
    favoritesLoading,
    isFavoritesSkeletonHandoff,
    isFavoritesLeaving,
    isFavoritesVisible,
    handleFavoritesExitComplete,
  } = useCatalogFavoritesStrip({
    favorites: favoritesProp,
    isFavoritesLoading,
    isReadonly,
  });

  const {
    detailsPanelItem,
    isDetailsOpen,
    isDetailsLoading,
    handleOpenDetails,
    handleCloseDetails,
    handleLogin,
    handleLogout,
    handleRepair,
  } = useCatalogDetails({
    items,
    initialDetailsItemId,
    onFetchDetails,
    onLogin,
    onLogout,
    onRepair,
  });
  const isDetailsItemStarred =
    detailsPanelItem != null &&
    favorites.some((f) => f.id === detailsPanelItem.id);

  const { folderFiltered, tabFiltered, tabCounts } = useCatalogResults({
    visibleItems,
    sortKey,
    query,
    filters,
    folderSelection,
    folderRoots,
    activeTab,
    tabs,
  });

  const {
    viewMode,
    listMountState,
    handleViewModeIntent,
    handleViewModeChange,
  } = useCatalogViewMode({
    initialViewMode,
    canPrepareList: browseLoading.showContent && tabFiltered.length > 0,
  });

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

  /* Nothing is settled while the results placeholder is up: a partial first
     response would show partial counts, and the tab row would be inserted on
     reveal. */
  const isInitialBrowseLoad = browseLoading.showPlaceholder;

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
            {/* An empty title renders no heading: an empty <h1> is announced
                as a nameless heading. Create keeps the row's end on its own. */}
            {!hidePageTitle && pageTitle !== '' && (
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
                    : 'ms-auto'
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
            {favoritesLoading.showPlaceholder ? (
              <FavoritesSkeleton
                title={favoritesTitle}
                className={favoritesLoading.placeholderClassName}
              />
            ) : (
              <Favorites
                items={favorites}
                totalCount={favorites.length}
                title={favoritesTitle}
                onToggleFavorite={onToggleFavorite}
                isFavoriteVisible={isFavoriteVisible}
                onItemClick={onCardClick ?? handleOpenDetails}
                isEnterAnimationEnabled={!isFavoritesSkeletonHandoff}
                isLeaving={isFavoritesLeaving}
                onExitComplete={handleFavoritesExitComplete}
                selectedItemId={selectedItemId}
                credentialsBadgeLoggedOutLabel={
                  detailsTexts?.credentialsBadgeLoggedOutLabel
                }
                addToFavoritesAriaLabel={detailsTexts?.addToFavoritesAriaLabel}
                removeFromFavoritesAriaLabel={
                  detailsTexts?.removeFromFavoritesAriaLabel
                }
                isPaginationHidden={isFavoritesPaginationHidden}
                renderFavoriteCard={renderFavoriteCard}
              />
            )}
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
                count: isInitialBrowseLoad ? undefined : tabCounts[tab.id],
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
        <CatalogResults
          resolvedTitles={resolvedTitles}
          detailsTexts={detailsTexts}
          renderEmptyState={renderEmptyState}
          createMenuByTab={createMenuByTab}
          renderCard={renderCard}
          cardHeight={cardHeight}
          onToggleFavorite={onToggleFavorite}
          isFavoriteVisible={isFavoriteVisible}
          columnVisibility={columnVisibility}
          selectedItemId={selectedItemId}
          browseLoading={browseLoading}
          items={tabFiltered}
          query={query}
          filters={filters}
          activeTab={activeTab}
          folderSelection={folderSelection}
          viewMode={viewMode}
          listMountState={listMountState}
          listViewRef={listViewRef}
          onRowsScroll={handleRowsScroll}
          onItemClick={onCardClick ?? handleOpenDetails}
          isReadonly={isReadonly}
          isFullWidth={isFullWidth}
          isCreateButtonVisible={isCreateButtonVisible}
          createButtonProps={createButtonProps}
          featuredChipStyle={catalogStyles?.colors?.featuredChipStyle}
        />
      </div>

      {detailsPanelItem != null && (
        <DetailsPanel
          renderCredentials={renderCredentials}
          item={detailsPanelItem}
          isOpen={isDetailsOpen}
          isStarred={isDetailsItemStarred}
          isDetailsLoading={isDetailsLoading}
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
          getPublishBlockedReason={getPublishBlockedReason}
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
          isUnpublishDirect={isUnpublishDirect}
          onLogin={handleLogin}
          onLogout={handleLogout}
          onRepair={handleRepair}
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
