import {
  buildCssVars,
  mergeClasses,
  PanelEmptyState,
  SortMenuButton,
} from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  ElementSize,
  ErrorMessageNotification,
  GhostButton,
  PrimaryButton,
  Search,
  SkeletonShimmer,
  LiveRegion,
  LiveRegionElement,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import { IconPlus } from '@tabler/icons-react';
import {
  FC,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { DEFAULT_LIST_LOADING_LABEL } from '../../constants/loading-labels';
import { SCHEDULED_TASKS_GRID_DEFAULT_MAX_WIDTH } from '../../models/scheduled-task-card-grid-props';
import { ScheduledTasksProps } from '../../models/scheduled-tasks-props';
import { ScheduledTasksSortKey } from '../../types/scheduled-tasks-sort-key';
import { ScheduledTaskCardGrid } from '../ScheduledTaskCardGrid/ScheduledTaskCardGrid';
import styles from './ScheduledTasks.module.scss';

const getStatusMessage = (
  isSkeletonShown: boolean,
  isPlaceholderMounted: boolean,
  isLoadMoreSkeletonShown: boolean,
  hasError: boolean,
  itemCount: number,
  hasSearchQuery: boolean,
  labels: Pick<
    ScheduledTasksProps['labels'],
    | 'errorLabel'
    | 'emptyStateLabel'
    | 'noResultsLabel'
    | 'loadingMoreLabel'
    | 'loadingAriaLabel'
  >,
): string | undefined => {
  /* Silent during the skeleton delay, so a fast load announces only its result. */
  if (isSkeletonShown)
    return labels.loadingAriaLabel ?? DEFAULT_LIST_LOADING_LABEL;
  if (isPlaceholderMounted) return undefined;
  if (isLoadMoreSkeletonShown) return labels.loadingMoreLabel;
  if (hasError) return labels.errorLabel;
  if (itemCount > 0) return `${itemCount}`;
  return hasSearchQuery ? labels.noResultsLabel : labels.emptyStateLabel;
};

/*
 * IntersectionObserver against a non-document scroll root is unreliable, so
 * a plain scroll listener on the nearest scrollable ancestor is used instead
 * (same approach as libs/catalog/src/components/ListView/ListView.tsx).
 */
const findScrollParent = (el: Element | null): Element | null => {
  if (!el || el === document.body) return null;
  const { overflow, overflowY } = getComputedStyle(el);
  if (
    overflow === 'auto' ||
    overflow === 'scroll' ||
    overflowY === 'auto' ||
    overflowY === 'scroll'
  ) {
    return el;
  }
  return findScrollParent(el.parentElement);
};

/**
 * Scheduled Tasks page shell: header with title/subtitle/create action, a
 * search + sort toolbar, an optional `banner` slot, and a content region
 * that shows placeholder cards, an error with retry, the empty state, a
 * no-results state, or a flat card grid, depending on
 * `isLoading`/`error`/`items`.
 */
export const ScheduledTasks: FC<ScheduledTasksProps> = ({
  labels,
  onCreateClick,
  searchQuery,
  onSearchQueryChange,
  sortKey,
  onSortChange,
  items,
  isLoading = false,
  error,
  onRetry,
  hasMore = false,
  isLoadingMore = false,
  skeletonCount = 6,
  onLoadMore,
  onCardClick,
  banner,
  styles: scheduledTasksStyles,
  sortIcon,
  className,
  gridLayout,
  cardStyles,
  loadMoreError,
  onRetryLoadMore,
}) => {
  const { colors, typography } = scheduledTasksStyles ?? {};
  const titleClassName = typography?.titleClassName ?? 'dial-h1-text';
  const subtitleClassName = typography?.subtitleClassName ?? 'dial-body-text';
  const cssVars = buildCssVars({
    '--st-bg': colors?.background,
    '--st-subtitle-text': colors?.subtitleText,
  });

  const handleSearchChange = (value?: string) => {
    onSearchQueryChange(value ?? '');
  };

  const [isSortMenuOpen, setIsSortMenuOpen] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const sortControlRef = useRef<HTMLDivElement | null>(null);

  const handleSearchFocus = useCallback(() => {
    setIsSearchFocused(true);
  }, []);

  const handleSearchBlur = useCallback(() => {
    setIsSearchFocused(false);
  }, []);

  /*
   * When the search is focused at phone widths (`.sortControlHidden` in the
   * SCSS), the sort trigger is display:none'd while its portaled popup can
   * stay open — the kit's Dropdown closes on outside pointer press only, not
   * on keyboard focus. Close the menu exactly in that case, detected from the
   * DOM rather than a second copy of the px cutoff, so from 768px up — where
   * the control never hides — search focus leaves an open sort menu alone.
   */
  useLayoutEffect(() => {
    const sortControl = sortControlRef.current;
    if (
      isSearchFocused &&
      isSortMenuOpen &&
      sortControl != null &&
      sortControl.offsetParent == null
    ) {
      setIsSortMenuOpen(false);
    }
  }, [isSearchFocused, isSortMenuOpen]);

  const handleSortChange = useCallback(
    (value: string) => onSortChange(value as ScheduledTasksSortKey),
    [onSortChange],
  );
  const sortColors = useMemo(
    () => ({ icon: colors?.sortButtonText }),
    [colors?.sortButtonText],
  );

  /* The first page replaces the content region; a load-more appends cards to the grid. */
  const {
    showPlaceholder,
    showSkeleton,
    placeholderClassName,
    showContent,
    contentClassName,
  } = useSkeletonTiming(isLoading, { crossfade: true });
  /*
   * A load-more has its own timing, so a page that arrives within the kit's
   * delay draws no cards and announces nothing. Nothing replaces the trailing
   * cards — the new cards append before them — so there is no crossfade.
   */
  const {
    showPlaceholder: showLoadMorePlaceholder,
    showSkeleton: showLoadMoreSkeleton,
    placeholderClassName: loadMorePlaceholderClassName,
  } = useSkeletonTiming(isLoadingMore);

  const statusMessage = getStatusMessage(
    showSkeleton,
    !showContent,
    showLoadMoreSkeleton,
    Boolean(error),
    items.length,
    searchQuery.trim().length > 0,
    labels,
  );

  /*
   * A callback ref kept in state, so the effect below runs again when the
   * sentinel mounts. It mounts with the loaded content, which a drawn
   * first-load skeleton holds back for its minimum display time — after
   * `isLoading` has already turned false, so no other dependency changes then.
   */
  const [sentinel, setSentinel] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!sentinel || !onLoadMore) return;

    const scrollRoot = findScrollParent(sentinel.parentElement);
    if (!scrollRoot) return;

    const checkVisibility = () => {
      if (isLoadingMore || isLoading || loadMoreError || !hasMore) return;
      const rootRect = scrollRoot.getBoundingClientRect();
      const sentinelRect = sentinel.getBoundingClientRect();
      if (
        sentinelRect.top < rootRect.bottom &&
        sentinelRect.bottom > rootRect.top
      ) {
        onLoadMore();
      }
    };

    scrollRoot.addEventListener('scroll', checkVisibility, { passive: true });
    checkVisibility();
    return () => scrollRoot.removeEventListener('scroll', checkVisibility);
    /*
     * `items.length` is intentionally not a dependency here: whenever a page
     * finishes loading and `items` grows, `isLoadingMore` (or, for the first
     * page, `isLoading` or the sentinel mounting once the skeleton is gone)
     * changes, which already re-runs this effect and re-checks the newly
     * taller layout. Listing `items.length` too would only force a redundant
     * teardown/re-attach of the listener.
     */
  }, [sentinel, hasMore, isLoadingMore, isLoading, loadMoreError, onLoadMore]);

  const renderContent = () => {
    if (error) {
      return (
        <div className="flex flex-col items-center gap-3">
          <p className={mergeClasses(subtitleClassName, styles.subtitle)}>
            {labels.errorLabel}
          </p>
          <GhostButton label={labels.retryLabel} onClick={onRetry} />
        </div>
      );
    }

    if (items.length === 0) {
      if (searchQuery.trim()) {
        return (
          <PanelEmptyState
            label={labels.noResultsLabel}
            description={labels.noResultsDescription}
          />
        );
      }
      return (
        <PanelEmptyState
          label={labels.emptyStateLabel}
          description={labels.emptyStateDescription}
        />
      );
    }

    return (
      <div className="flex w-full flex-col gap-6">
        <ScheduledTaskCardGrid
          items={items}
          searchQuery={searchQuery}
          onCardClick={onCardClick}
          labels={labels.cardLabels}
          trailingSkeletonCount={showLoadMorePlaceholder ? skeletonCount : 0}
          trailingSkeletonClassName={loadMorePlaceholderClassName}
          cardStyles={cardStyles}
          layout={gridLayout}
        />
        {loadMoreError && (
          /* The kit error section message is an assertive `alert` live region, with Retry in its `action` slot. */
          <ErrorMessageNotification
            message={labels.loadMoreErrorLabel ?? labels.errorLabel}
            textClassName={subtitleClassName}
            iconStroke={DIAL_KIT_ICON_STROKE}
            action={
              <GhostButton
                label={labels.retryLabel}
                onClick={onRetryLoadMore}
              />
            }
          />
        )}

        <div ref={setSentinel} aria-hidden className="h-px w-full" />
      </div>
    );
  };

  const isCentered = Boolean(error) || items.length === 0;

  return (
    <div
      style={cssVars}
      className={mergeClasses(
        'flex h-full w-full flex-col overflow-y-auto py-4',
        styles.container,
        className,
      )}
    >
      {/* The heading, toolbar, banner and cards share one centered column
       * capped at the grid's `maxWidth`, so wide screens do not stretch them.
       * Its inline padding sits inside the cap, as on Catalog and Projects, so
       * the three pages draw the same content edges. */}
      <div
        className="mx-auto flex w-full min-w-0 flex-1 flex-col gap-4 px-4 desktop:gap-6 desktop:px-8"
        style={{
          maxWidth:
            gridLayout?.maxWidth ?? SCHEDULED_TASKS_GRID_DEFAULT_MAX_WIDTH,
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 gap-2">
            <h1 className={mergeClasses('truncate', titleClassName)}>
              {labels.title}
            </h1>
            <p
              className={mergeClasses(
                'mt-1',
                subtitleClassName,
                styles.subtitle,
              )}
            >
              {labels.subtitle}
            </p>
          </div>

          {onCreateClick != null && (
            <PrimaryButton
              /*
               * The kit wraps `label` in its own span (carrying `textClassName`)
               * that stays a flex item even when its content is hidden — the gap
               * then pushes the icon off-center. Hiding the wrapper span itself
               * below the desktop breakpoint removes the flex item entirely, so
               * the plus icon alone carries the action, centered. `aria-label`
               * keeps the accessible name stable at every width.
               */
              label={labels.createButtonLabel}
              textClassName={styles.createButtonLabel}
              aria-label={labels.createButtonLabel}
              iconBefore={
                <IconPlus
                  size={DIAL_ICON_SIZE.SM}
                  aria-hidden
                  stroke={DIAL_KIT_ICON_STROKE}
                />
              }
              onClick={onCreateClick}
              className={mergeClasses('shrink-0', styles.createButton)}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div role="search" className="flex-1">
            <Search
              value={searchQuery}
              onChange={handleSearchChange}
              placeholder={labels.searchPlaceholder}
              clearLabel={labels.clearSearchLabel}
              aria-label={labels.searchAriaLabel}
              size={ElementSize.Large}
              onFocus={handleSearchFocus}
              onBlur={handleSearchBlur}
            />
          </div>
          {labels.sortOptions.length > 0 && (
            /*
             * While the search is focused at phone widths (<768px, see
             * `.sortControlHidden`) the sort control is hidden and the search
             * (flex-1) expands to the full row; from 768px up both controls
             * stay visible regardless of focus.
             */
            <div
              ref={sortControlRef}
              className={mergeClasses(
                isSearchFocused && styles.sortControlHidden,
              )}
            >
              <SortMenuButton
                options={labels.sortOptions}
                value={sortKey}
                onChange={handleSortChange}
                label={labels.sortLabel}
                icon={sortIcon ?? undefined}
                colors={sortColors}
                open={isSortMenuOpen}
                onOpenChange={setIsSortMenuOpen}
              />
            </div>
          )}
        </div>

        {banner != null && typeof banner !== 'boolean' && (
          /*
           * The banner shares the card grid's width cap and centering so the
           * two align horizontally — without this cap the banner renders wider
           * than the cards below it. Nullish or boolean banners add no empty
           * flex child (and no gap row) between toolbar and content.
           */
          <div
            className="mx-auto w-full min-w-0"
            style={{
              maxWidth:
                gridLayout?.maxWidth ?? SCHEDULED_TASKS_GRID_DEFAULT_MAX_WIDTH,
            }}
          >
            {banner}
          </div>
        )}

        <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
          {statusMessage}
        </LiveRegion>

        {/* The content slot holds the first-page skeleton and the content, so the leaving skeleton fades out over it; it is `relative` and unpadded. */}
        <div className="relative mx-auto flex size-full w-full min-w-0 flex-col">
          {showPlaceholder && (
            /* The page-level status region announces the load, so the shimmer takes no label. */
            <SkeletonShimmer
              className={mergeClasses('w-full', placeholderClassName)}
            >
              <ScheduledTaskCardGrid
                items={[]}
                trailingSkeletonCount={skeletonCount}
                layout={gridLayout}
              />
            </SkeletonShimmer>
          )}
          {/* The error, empty, no-results and loaded states wait until the skeleton is gone or leaving. */}
          {showContent && (
            <div
              className={mergeClasses(
                'flex w-full min-w-0 flex-1 flex-col',
                isCentered && 'items-center justify-center',
                contentClassName,
              )}
            >
              {renderContent()}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
