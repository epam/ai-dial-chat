import type { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { mergeClasses } from '@epam/ai-dial-chat-shared';
import type { useSkeletonTiming } from '@epam/ai-dial-ui-kit';
import { type CSSProperties, type FC, type RefObject, useMemo } from 'react';
import {
  RESULTS_PADDING_CLASS,
  RESULTS_SLOT_CLASS,
  RESULTS_WIDTH_CAP_CLASS,
} from '../../constants/catalog-layout';
import type { CatalogItem } from '../../models/catalog-item';
import type { CatalogProps } from '../../models/catalog-props';
import type { ListViewHandle } from '../../models/list-props';
import {
  CatalogFolderRootKind,
  type CatalogFolderSelection,
} from '../../types/catalog-folders';
import { CatalogViewMode } from '../../types/view-mode';
import { resolveTabText } from '../../utils/catalog-tabs';
import type { ResolvedCatalogTitles } from '../../utils/catalog-titles';
import { getTabCreateButtonConfig } from '../../utils/create-menu';
import { getCatalogMarkdownLabels } from '../../utils/item-details-texts';
import { CardGrid } from '../CardGrid/CardGrid';
import { CardGridSkeleton } from '../CardGrid/CardGridSkeleton';
import { ListView } from '../ListView/ListView';
import { PersonalEmptyState } from '../PersonalEmptyState/PersonalEmptyState';
import type { CreateButtonProps } from './CreateButton';
import { ListMountState } from './hooks/useCatalogViewMode';

export interface CatalogResultsProps extends Pick<
  CatalogProps,
  | 'titles'
  | 'detailsTexts'
  | 'renderEmptyState'
  | 'createMenuByTab'
  | 'renderCard'
  | 'cardHeight'
  | 'onToggleFavorite'
  | 'isFavoriteVisible'
  | 'columnVisibility'
  | 'selectedItemId'
> {
  resolvedTitles: ResolvedCatalogTitles;
  browseLoading: ReturnType<typeof useSkeletonTiming>;
  items: CatalogItem[];
  query: string;
  filters: Set<string>;
  activeTab: string;
  folderSelection: CatalogFolderSelection;
  viewMode: CatalogViewMode;
  listMountState: ListMountState;
  listViewRef: RefObject<ListViewHandle | null>;
  onRowsScroll: (top: number) => void;
  onItemClick: (item: CatalogItem) => void;
  isReadonly: boolean;
  isFullWidth: boolean;
  isCreateButtonVisible: boolean;
  createButtonProps: CreateButtonProps;
  featuredChipStyle?: CSSProperties;
}

/** The Browse results slot: the skeleton, then an empty state, the card grid or the list view. */
export const CatalogResults: FC<CatalogResultsProps> = ({
  titles,
  resolvedTitles,
  detailsTexts,
  renderEmptyState,
  createMenuByTab,
  renderCard,
  cardHeight,
  onToggleFavorite,
  isFavoriteVisible,
  columnVisibility,
  selectedItemId,
  browseLoading,
  items,
  query,
  filters,
  activeTab,
  folderSelection,
  viewMode,
  listMountState,
  listViewRef,
  onRowsScroll,
  onItemClick,
  isReadonly,
  isFullWidth,
  isCreateButtonVisible,
  createButtonProps,
  featuredChipStyle,
}) => {
  const {
    noResultsTitle,
    myAppsEmptyTitle,
    myAppsEmptyDescription,
    featuredLabel,
    ariaLabel,
  } = resolvedTitles;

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
  const isResultSetEmpty = browseLoading.showContent && items.length === 0;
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

  /* The empty state creates only the active tab's type; without a per-tab
     menu it falls back to the header's full menu. */
  const tabCreateButton = createMenuByTab
    ? getTabCreateButtonConfig(createMenuByTab[activeTab as CatalogEntityType])
    : createButtonProps;
  const emptyStateCreateButton: CreateButtonProps | undefined =
    isCreateButtonVisible && tabCreateButton != null
      ? { ...createButtonProps, ...tabCreateButton }
      : undefined;

  /* Until the results are known the slot keeps the grid's width cap, so the
     skeleton and the results it crossfades into share one box. */
  const isResultsSlotCapped = items.length > 0 || !browseLoading.showContent;

  /* The results slot holds the skeleton and the results. It is
     `relative` and unpadded, so the leaving skeleton is laid exactly
     over the results it crossfades into; each carries the padding. */
  return (
    <div
      className={mergeClasses(
        RESULTS_SLOT_CLASS,
        isResultsSlotCapped
          ? !isFullWidth && RESULTS_WIDTH_CAP_CLASS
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
                  items.length > 0 ? 'pb-8' : 'size-full flex-1',
                  viewMode !== CatalogViewMode.Grid && 'hidden',
                )}
              >
                <CardGrid
                  items={items}
                  query={query}
                  onToggleFavorite={onToggleFavorite}
                  isFavoriteVisible={isFavoriteVisible}
                  onItemClick={onItemClick}
                  titles={cardGridTitles}
                  selectedItemId={selectedItemId}
                  isReadonly={isReadonly}
                  isFullWidth={isFullWidth}
                  featuredChipStyle={featuredChipStyle}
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
                    onRowsScroll={onRowsScroll}
                    type={activeTab as CatalogEntityType}
                    items={items}
                    query={query}
                    ariaLabel={ariaLabel}
                    emptyStateTitle={emptyTitle}
                    emptyStateDescription={emptyDescription}
                    isEmptyStateLive={isNarrowed}
                    onToggleFavorite={onToggleFavorite}
                    isFavoriteVisible={isFavoriteVisible}
                    columnVisibility={columnVisibility}
                    onItemClick={onItemClick}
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
  );
};
