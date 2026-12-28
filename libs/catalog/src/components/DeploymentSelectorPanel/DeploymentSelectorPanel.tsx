import {
  buildCssVars,
  CatalogEntityType,
  DeploymentIcon,
  DeploymentListSkeleton,
  mergeClasses,
  SELECT_LIST_MAX_HEIGHT_CLASS_NAME,
  SELECT_LIST_MAX_HEIGHT_PX,
  useIsPhone,
} from '@epam/ai-dial-chat-shared';
import {
  CaptionText,
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  Dropdown,
  DropdownTrigger,
  EllipsisTooltip,
  EntityIdentity,
  EntityType,
  GhostButton,
  GhostIconButton,
  Highlight,
  LiveRegion,
  MenuItem,
  MenuItemMark,
  Search,
  ToggleIconButton,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import {
  IconChevronLeft,
  IconChevronRight,
  IconStar,
  IconStarFilled,
} from '@tabler/icons-react';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FC,
  type ReactNode,
} from 'react';
import type { CatalogItem } from '../../models/catalog-item';
import type { DeploymentSelectorPanelProps } from '../../models/deployment-selector-panel';
import { DeploymentSelectorLayout } from '../../types/deployment-selector-layout';
import { getCatalogItemTabs } from '../../utils/catalog-tabs';
import { scrollChildIntoContainerView } from '../../utils/scroll-window';
import type { DeploymentSelectorExtraOption } from '../DeploymentSelectorField/DeploymentSelectorField';
import styles from './DeploymentSelectorPanel.module.scss';

// Must match the .rowLeaving exit-animation duration in DeploymentSelectorPanel.module.scss.
const ROW_LEAVE_ANIMATION_MS = 180;

const matchesQuery = (item: CatalogItem, query: string): boolean => {
  const q = query.toLowerCase();
  return (
    item.name.toLowerCase().includes(q) ||
    item.topics.some((t) => t.toLowerCase().includes(q)) ||
    item.folder.some((s) => s.toLowerCase().includes(q))
  );
};

const isModelOrAgent = (item: CatalogItem): boolean =>
  getCatalogItemTabs(item).some(
    (tab) => tab === CatalogEntityType.Model || tab === CatalogEntityType.Agent,
  );

/* Module-level so the default never changes identity between renders. */
const NO_EXTRA_OPTIONS: DeploymentSelectorExtraOption[] = [];

/** Searchable model/agent picker panel with a selected row, favourites with star toggles, and a catalog footer button. */
export const DeploymentSelectorPanel: FC<DeploymentSelectorPanelProps> = ({
  searchQuery,
  onSearchQueryChange,
  favorites,
  isLoading = false,
  extraOptions = NO_EXTRA_OPTIONS,
  pinnedItem,
  canFavoritePinnedItem = true,
  selectedId,
  selectedItem,
  isSelectableItem = isModelOrAgent,
  layout = DeploymentSelectorLayout.Sectioned,
  onSelect,
  onToggleFavorite,
  onBrowseCatalog,
  onSelectOrchestratorModel,
  onClose,
  labels = {},
  colors,
  sectionHeadingClassName = 'dial-tiny-lead-semi-text',
  itemNameClassName = 'dial-small-text',
  emptyHintClassName = 'dial-small-text',
  className,
}) => {
  const {
    searchPlaceholder = 'Search models, agents…',
    clearSearchLabel = 'Clear search',
    favoritesLabel = 'Favorites',
    emptyHint = 'Star a model or agent to pin it here.',
    browseCatalogLabel = 'Catalog',
    removeFromFavoritesLabel = 'Remove from favorites',
    currentlySelectedLabel = 'Currently selected',
    addToFavoritesLabel = 'Add to favorites',
    listAriaLabel = 'Select model',
    unavailableLabel = 'Unavailable',
    loadingLabel = 'Loading models…',
    useWithLabel = 'Use with',
    backLabel = 'Back',
  } = labels;
  const isSectioned = layout === DeploymentSelectorLayout.Sectioned;
  const loading = useSkeletonTiming(isLoading, { crossfade: true });

  const [localQuery, setLocalQuery] = useState('');
  const query = searchQuery ?? localQuery;
  const handleSearchChange = (value?: string) => {
    setLocalQuery(value ?? '');
    onSearchQueryChange?.(value ?? '');
  };
  const [leavingIds, setLeavingIds] = useState<Set<string>>(new Set());
  const leaveTimeoutsRef = useRef(
    new Map<string, ReturnType<typeof setTimeout>>(),
  );

  useEffect(() => {
    const timeouts = leaveTimeoutsRef.current;
    return () => {
      timeouts.forEach((timeout) => clearTimeout(timeout));
      timeouts.clear();
    };
  }, []);

  const quickItems = useMemo(() => {
    const items =
      pinnedItem == null
        ? favorites
        : [
            pinnedItem,
            ...favorites.filter((item) => item.id !== pinnedItem.id),
          ];
    /*
     * Entities tagged with an operator HIDDEN_ENTITY_TAGS tag stay out of the
     * picker the same way the Catalog drops them.
     */
    return items.filter((item) => !item.isHidden && isSelectableItem(item));
  }, [favorites, pinnedItem, isSelectableItem]);

  const favoriteIds = useMemo(
    () => new Set(favorites.map((item) => item.id)),
    [favorites],
  );

  const trimmedQuery = query.trim();

  /*
   * The sectioned layout gives the selection its own section, so the list
   * never repeats it; the flat layout adds the selection to the list only
   * when the list does not already hold it.
   */
  const isSelectionInList =
    selectedItem != null &&
    quickItems.some((item) => item.id === selectedItem.id);
  const showSelected =
    selectedItem != null &&
    isSelectableItem(selectedItem) &&
    (isSectioned || !isSelectionInList) &&
    (!trimmedQuery || matchesQuery(selectedItem, query));

  const filteredItems = useMemo(() => {
    const listItems = isSectioned
      ? quickItems.filter((item) => item.id !== selectedItem?.id)
      : quickItems;
    if (!trimmedQuery) return listItems;
    return listItems.filter((item) => matchesQuery(item, query));
  }, [quickItems, isSectioned, trimmedQuery, query, selectedItem?.id]);

  const filteredExtraOptions = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) return extraOptions;
    return extraOptions.filter((o) => o.label.toLowerCase().includes(q));
  }, [extraOptions, trimmedQuery]);

  /*
   * Animates the scrollable list's own height across structural changes
   * (a row moving into or out of the selected slot) instead of letting it
   * snap instantly, since CSS can't transition height: auto.
   */
  const listContentRef = useRef<HTMLDivElement>(null);
  const [listHeight, setListHeight] = useState<number>();

  useLayoutEffect(() => {
    if (listContentRef.current) {
      setListHeight(
        Math.min(
          listContentRef.current.scrollHeight,
          SELECT_LIST_MAX_HEIGHT_PX,
        ),
      );
    }
  }, [
    filteredItems,
    filteredExtraOptions,
    showSelected,
    loading.showPlaceholder,
    /* The rows arrive while the crossfading skeleton is still mounted. */
    loading.showContent,
  ]);

  /*
   * Panel is remounted fresh each time the popover opens, so without this the
   * scrollable list always starts scrolled to the top even when the selected
   * item sits further down, making it look like the pick didn't take effect.
   */
  const selectedRowRef = useRef<HTMLLIElement>(null);
  const listScrollRef = useRef<HTMLDivElement>(null);
  const hasScrolledToSelectionRef = useRef(false);

  /*
   * Scoped to the list: `scrollIntoView` would also scroll the mobile bottom
   * sheet's backdrop while the sheet is still sliding up, so the sheet jumps
   * past its resting place and snaps back. Runs once, when the rows first
   * render: a panel opened while loading has no selected row until then.
   */
  useEffect(() => {
    if (hasScrolledToSelectionRef.current || !loading.showContent) return;
    hasScrolledToSelectionRef.current = true;
    if (listScrollRef.current && selectedRowRef.current) {
      scrollChildIntoContainerView(
        listScrollRef.current,
        selectedRowRef.current,
      );
    }
  }, [loading.showContent]);

  const isPhone = useIsPhone();
  const searchInputRef = useRef<HTMLInputElement>(null);
  /* Which multi-model row's "Use with" options are shown as a stacked phone view, replacing the row list; `null` shows the row list. */
  const [phoneSubmenuItem, setPhoneSubmenuItem] = useState<CatalogItem | null>(
    null,
  );
  const [openSubmenuItemId, setOpenSubmenuItemId] = useState<string | null>(
    null,
  );
  const [openSubmenuPlacement, setOpenSubmenuPlacement] = useState<
    'left-start' | 'right-start'
  >('right-start');
  const backButtonRef = useRef<HTMLButtonElement>(null);
  const phoneSubmenuChevronRefs = useRef(new Map<string, HTMLButtonElement>());
  const desktopSubmenuChevronRefs = useRef(
    new Map<string, HTMLButtonElement>(),
  );
  const restorePhoneChevronItemIdRef = useRef<string | null>(null);

  useEffect(() => {
    const frameId = requestAnimationFrame(() => {
      if (phoneSubmenuItem) {
        backButtonRef.current?.focus();
      } else if (restorePhoneChevronItemIdRef.current) {
        const itemId = restorePhoneChevronItemIdRef.current;
        restorePhoneChevronItemIdRef.current = null;
        phoneSubmenuChevronRefs.current.get(itemId)?.focus();
      }
    });

    return () => cancelAnimationFrame(frameId);
  }, [phoneSubmenuItem]);

  /*
   * The kit's 2.0 `Dropdown` mounts its overlay with `initialFocus={-1}`, so
   * it never moves focus off the trigger — a keyboard user would open the
   * panel and stay parked outside it. Claiming focus here is what makes the
   * panel keyboard-operable. Skipped on phones, where the same panel renders
   * inside a bottom sheet and focusing the field would raise the on-screen
   * keyboard over the list the user came to read.
   */
  useEffect(() => {
    if (isPhone) return;
    searchInputRef.current?.focus();
  }, [isPhone]);

  const handleSelectId = (id: string) => {
    onSelect(id);
    onClose();
  };

  const handleBrowse = () => {
    onBrowseCatalog?.();
    onClose();
  };

  /* A model pick selects its deployment and closes both selector surfaces. */
  const handlePickOrchestratorModel = (itemId: string, modelId: string) => {
    onSelectOrchestratorModel?.(itemId, modelId);
    setPhoneSubmenuItem(null);
    setOpenSubmenuItemId(null);
    onClose();
  };

  const renderOrchestratorModelOptions = (item: CatalogItem): ReactNode => (
    <>
      {(item.orchestratorModelOptions ?? []).map((option) => (
        <MenuItem
          key={option.const}
          role="menuitemradio"
          aria-checked={option.const === item.selectedOrchestratorModelId}
          mark={MenuItemMark.Tint}
          selected={option.const === item.selectedOrchestratorModelId}
          label={
            <EntityIdentity
              item={{ type: EntityType.Model, name: option.title }}
              showType={false}
              showVersion={false}
              nameClassName={itemNameClassName}
              iconSize={DIAL_ICON_SIZE.MD}
            />
          }
          onClick={() => handlePickOrchestratorModel(item.id, option.const)}
        />
      ))}
    </>
  );

  /*
   * Plays the row's fade-out animation before actually committing the
   * favorite change, since applying it immediately would make the row
   * (and its own animation) disappear instantly.
   */
  const handleToggleFavorite = (id: string, isFavorite: boolean) => {
    setLeavingIds((prev) => new Set(prev).add(id));
    const timeout = setTimeout(() => {
      onToggleFavorite(id, isFavorite);
      setLeavingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      leaveTimeoutsRef.current.delete(id);
    }, ROW_LEAVE_ANIMATION_MS);
    leaveTimeoutsRef.current.set(id, timeout);
  };

  const renderName = (text: string): ReactNode =>
    trimmedQuery ? (
      <Highlight
        text={text}
        query={query}
        className={mergeClasses(itemNameClassName, 'min-w-0 flex-initial!')}
      />
    ) : (
      <EllipsisTooltip
        text={text}
        className={mergeClasses(itemNameClassName, 'min-w-0 flex-initial!')}
      />
    );

  /*
   * Same row chrome as a deployment row — tinted when chosen, `menuitemradio`
   * in the same menu — minus the icon and the favourite toggle, neither of
   * which a mode has.
   */
  const renderExtraRow = (option: DeploymentSelectorExtraOption): ReactNode => {
    const isSelected = option.id === selectedId;
    return (
      <li
        key={option.id}
        role="none"
        ref={isSelected ? selectedRowRef : undefined}
      >
        <MenuItem
          role="menuitemradio"
          aria-checked={isSelected}
          mark={MenuItemMark.Tint}
          selected={isSelected}
          className="h-auto py-1.5"
          label={renderName(option.label)}
          onClick={() => handleSelectId(option.id)}
        />
      </li>
    );
  };

  const renderRow = (
    item: CatalogItem,
    isSelectedSectionRow = false,
  ): ReactNode => {
    const isSelected = item.id === selectedId;
    const isFavoriteRow = favoriteIds.has(item.id);
    /*
     * An existing chat can still point at a deployment the operator has since
     * hidden via HIDDEN_ENTITY_TAGS. It stays visible as the current choice but
     * can't be re-picked or starred.
     */
    const isUnavailable = !!item.isHidden;
    const hasStar =
      !isUnavailable && (canFavoritePinnedItem || item.id !== pinnedItem?.id);
    const hasSubmenu =
      !isUnavailable && (item.orchestratorModelOptions?.length ?? 0) > 1;
    // The selected section keeps its row when unstarred, so it never plays the exit animation.
    const isLeaving = !isSelectedSectionRow && leavingIds.has(item.id);
    return (
      <li
        key={item.id}
        role="none"
        ref={isSelected ? selectedRowRef : undefined}
        className={isLeaving ? styles.rowLeaving : styles.rowEnter}
      >
        {/*
          Picking a deployment is choosing a value, so the design tints the
          chosen row instead of checking it. The favourite toggle goes through
          `rightControl`: it is a button, and a button nested inside the row's
          own button would be invalid markup, swallow the row's click, and land
          inside the row's accessible name.
        */}
        <MenuItem
          role="menuitemradio"
          aria-checked={isSelected}
          mark={MenuItemMark.Tint}
          selected={isSelected}
          className="h-auto py-1.5"
          disabled={isUnavailable}
          description={isUnavailable ? unavailableLabel : undefined}
          icon={
            <DeploymentIcon
              src={item.iconUrl}
              size={DIAL_ICON_SIZE.MD}
              initialsName={item.name}
            />
          }
          label={
            <span className="flex min-w-0 flex-1 flex-wrap items-start gap-x-1.5 whitespace-normal">
              {renderName(item.name)}
              {item.version && (
                <CaptionText
                  text={item.version}
                  className="min-w-0 wrap-break-word"
                />
              )}
            </span>
          }
          onClick={() => handleSelectId(item.id)}
          rightControl={
            hasStar || hasSubmenu ? (
              <div className="flex items-center gap-1">
                {hasStar && (
                  <ToggleIconButton
                    icon={
                      <IconStar
                        size={DIAL_ICON_SIZE.SM}
                        aria-hidden
                        stroke={DIAL_KIT_ICON_STROKE}
                      />
                    }
                    selectedIcon={
                      <IconStarFilled
                        size={DIAL_ICON_SIZE.SM}
                        className={styles.starFilledIcon}
                        aria-hidden
                      />
                    }
                    isSelected={isFavoriteRow}
                    aria-label={
                      isFavoriteRow
                        ? removeFromFavoritesLabel
                        : addToFavoritesLabel
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleFavorite(item.id, !isFavoriteRow);
                    }}
                  />
                )}
                {hasSubmenu &&
                  (isPhone ? (
                    <>
                      <span
                        className={mergeClasses(
                          'h-4 w-px',
                          styles.submenuDivider,
                        )}
                        aria-hidden
                      />
                      <GhostIconButton
                        ref={(node) => {
                          if (node) {
                            phoneSubmenuChevronRefs.current.set(item.id, node);
                          } else {
                            phoneSubmenuChevronRefs.current.delete(item.id);
                          }
                        }}
                        icon={
                          <IconChevronRight
                            size={DIAL_ICON_SIZE.SM}
                            stroke={DIAL_KIT_ICON_STROKE}
                            className={mergeClasses(
                              'rtl:scale-x-[-1]',
                              styles.submenuChevron,
                            )}
                            aria-hidden
                          />
                        }
                        aria-label={useWithLabel}
                        aria-haspopup="menu"
                        aria-expanded={phoneSubmenuItem?.id === item.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          setPhoneSubmenuItem(item);
                        }}
                      />
                    </>
                  ) : (
                    <>
                      <span
                        className={mergeClasses(
                          'h-4 w-px',
                          styles.submenuDivider,
                        )}
                        aria-hidden
                      />
                      <Dropdown
                        trigger={[DropdownTrigger.Hover, DropdownTrigger.Click]}
                        open={openSubmenuItemId === item.id}
                        placement={openSubmenuPlacement}
                        onOpenChange={(open) => {
                          if (open) {
                            const trigger =
                              desktopSubmenuChevronRefs.current.get(item.id);
                            const direction = window.getComputedStyle(
                              trigger ?? document.documentElement,
                            ).direction;
                            setOpenSubmenuPlacement(
                              direction === 'rtl'
                                ? 'left-start'
                                : 'right-start',
                            );
                          }
                          setOpenSubmenuItemId(open ? item.id : null);
                        }}
                        overlayAriaLabel={useWithLabel}
                        listClassName="w-80 max-w-[calc(100vw-2rem)]"
                        renderOverlay={() => (
                          <>
                            <p
                              role="presentation"
                              className={mergeClasses(
                                sectionHeadingClassName,
                                'px-3 pt-2 pb-2 uppercase',
                                styles.sectionHeading,
                              )}
                            >
                              {useWithLabel}
                            </p>
                            <div
                              role="group"
                              className="flex flex-col gap-1 px-1 pb-1"
                            >
                              {renderOrchestratorModelOptions(item)}
                            </div>
                          </>
                        )}
                      >
                        <GhostIconButton
                          ref={(node) => {
                            if (node) {
                              desktopSubmenuChevronRefs.current.set(
                                item.id,
                                node,
                              );
                            } else {
                              desktopSubmenuChevronRefs.current.delete(item.id);
                            }
                          }}
                          icon={
                            <IconChevronRight
                              size={DIAL_ICON_SIZE.SM}
                              stroke={DIAL_KIT_ICON_STROKE}
                              className={mergeClasses(
                                'rtl:scale-x-[-1]',
                                styles.submenuChevron,
                              )}
                              aria-hidden
                            />
                          }
                          aria-label={useWithLabel}
                        />
                      </Dropdown>
                    </>
                  ))}
              </div>
            ) : undefined
          }
        />
      </li>
    );
  };

  const renderEmptyHint = (): ReactNode => (
    <p
      className={mergeClasses(
        emptyHintClassName,
        'px-4 py-4 text-center',
        styles.emptyHint,
      )}
    >
      {emptyHint}
    </p>
  );

  /* Sticky header of the phone stacked "Use with" view: a back control and the submenu title, replacing the search header while `phoneSubmenuItem` is set. */
  const renderPhoneSubmenuHeader = (): ReactNode => (
    <div
      className={mergeClasses(
        'sticky top-0 z-10 flex items-center gap-2 pt-2 pb-3',
        styles.searchHeader,
      )}
    >
      <GhostIconButton
        ref={backButtonRef}
        icon={
          <IconChevronLeft
            size={DIAL_ICON_SIZE.SM}
            stroke={DIAL_KIT_ICON_STROKE}
            className="rtl:scale-x-[-1]"
            aria-hidden
          />
        }
        aria-label={backLabel}
        onClick={() => {
          restorePhoneChevronItemIdRef.current = phoneSubmenuItem?.id ?? null;
          setPhoneSubmenuItem(null);
        }}
      />
      <p
        className={mergeClasses(sectionHeadingClassName, styles.sectionHeading)}
      >
        {useWithLabel}
      </p>
    </div>
  );

  const renderPhoneSubmenuList = (item: CatalogItem): ReactNode => (
    <div role="menu" aria-label={useWithLabel} className="px-1 pb-1">
      {renderOrchestratorModelOptions(item)}
    </div>
  );

  const renderSectionedList = (): ReactNode => (
    <>
      {showSelected && selectedItem && (
        <>
          <p
            className={mergeClasses(
              sectionHeadingClassName,
              'px-3 pt-2 pb-2',
              styles.sectionHeading,
            )}
          >
            {currentlySelectedLabel}
          </p>
          <ul role="group" className="flex flex-col gap-1 px-1 pb-1">
            {renderRow(selectedItem, true)}
          </ul>
        </>
      )}

      {(showSelected || filteredItems.length > 0) && (
        <p
          className={mergeClasses(
            sectionHeadingClassName,
            'sticky top-0 z-10 px-3 pt-2 pb-2 will-change-transform',
            styles.sectionHeading,
            styles.stickyHeading,
          )}
        >
          {favoritesLabel}
        </p>
      )}

      {filteredItems.length > 0 ? (
        <ul role="group" className="flex flex-col gap-1 px-1 pb-1">
          {filteredItems.map((item) => renderRow(item))}
        </ul>
      ) : (
        renderEmptyHint()
      )}
    </>
  );

  const renderFlatList = (): ReactNode => {
    const [first, ...rest] = filteredItems;
    const hasPinnedRow = first != null && first.id === pinnedItem?.id;
    const favoriteRows = hasPinnedRow ? rest : filteredItems;
    const rows = [
      ...(hasPinnedRow ? [first] : []),
      ...(showSelected && selectedItem ? [selectedItem] : []),
      ...favoriteRows,
    ];
    return (
      <>
        {rows.length > 0 && (
          <ul role="group" className="flex flex-col gap-1 px-1 py-1">
            {rows.map((item) => renderRow(item))}
          </ul>
        )}
        {favoriteRows.length === 0 && !hasPinnedRow && renderEmptyHint()}
      </>
    );
  };

  return (
    <div
      className={mergeClasses('flex min-w-[360px] flex-col', className)}
      /*
       * Bound to the kit Dropdown's own live available-height var (set by
       * floating-ui) so the list, not the outer popup wrapper, absorbs any
       * height constraint — the wrapper's overflow-auto would otherwise clip
       * the footer instead of letting the list shrink. The -8px accounts for
       * the wrapper's own p-1 (4px top + 4px bottom) padding.
       */
      style={{
        maxHeight: 'calc(var(--fui-available-height, 9999px) - 8px)',
        ...buildCssVars({
          '--ds-surface': colors?.surface,
          '--ds-section-heading': colors?.sectionHeading,
          '--ds-empty-hint': colors?.emptyHint,
          '--ds-footer-border': colors?.footerBorder,
          '--ds-star-filled': colors?.starFilled,
          '--ds-submenu-divider': colors?.submenuDivider,
          '--ds-submenu-chevron': colors?.submenuChevron,
        }),
      }}
    >
      <LiveRegion visuallyHidden>
        {loading.showSkeleton ? loadingLabel : ''}
      </LiveRegion>
      {phoneSubmenuItem ? (
        <>
          {renderPhoneSubmenuHeader()}
          <div
            className={mergeClasses(
              SELECT_LIST_MAX_HEIGHT_CLASS_NAME,
              'min-h-0 flex-1 overflow-y-auto',
            )}
          >
            {renderPhoneSubmenuList(phoneSubmenuItem)}
          </div>
        </>
      ) : (
        <>
          <div
            role="search"
            className={mergeClasses(
              'sticky top-0 z-10 pt-2 pb-3',
              styles.searchHeader,
            )}
          >
            <Search
              inputRef={searchInputRef}
              value={query}
              onChange={handleSearchChange}
              placeholder={searchPlaceholder}
              clearLabel={clearSearchLabel}
              aria-label={searchPlaceholder}
            />
          </div>

          <div
            ref={listScrollRef}
            className={mergeClasses(
              SELECT_LIST_MAX_HEIGHT_CLASS_NAME,
              'min-h-0 flex-1 overflow-y-auto',
              styles.listContent,
            )}
            style={{ maxHeight: listHeight }}
          >
            {/* The radio rows below are grouped per section, so the scroll body is
                the menu that owns them. */}
            <div role="menu" aria-label={listAriaLabel} ref={listContentRef}>
              {filteredExtraOptions.length > 0 && (
                <ul role="group" className="flex flex-col gap-1 px-1 pt-1 pb-1">
                  {filteredExtraOptions.map(renderExtraRow)}
                </ul>
              )}
              {/* The skeleton's slot, below the extra rows: `relative` and without
                  padding, so the crossfading skeleton lies exactly over the rows. */}
              <div className="relative">
                {loading.showPlaceholder && (
                  /* No label: the persistent panel live region owns the announcement. */
                  <DeploymentListSkeleton
                    className={loading.placeholderClassName}
                  />
                )}
                {loading.showContent && (
                  <div className={loading.contentClassName}>
                    {isSectioned ? renderSectionedList() : renderFlatList()}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className={mergeClasses('px-2 py-3', styles.footer)}>
            <GhostButton
              label={browseCatalogLabel}
              className="w-full justify-center"
              onClick={handleBrowse}
            />
          </div>
        </>
      )}
    </div>
  );
};
