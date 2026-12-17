import {
  buildCssVars,
  FilterTab,
  mergeClasses,
} from '@epam/ai-dial-chat-shared';
import {
  Checkbox,
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  Dropdown,
  ElementSize,
  GhostIconButton,
  Input,
  MenuItemMark,
  type DropdownItem,
} from '@epam/ai-dial-ui-kit';
import {
  IconChevronDown,
  IconChevronRight,
  IconFilter2,
  IconSearch,
  IconX,
} from '@tabler/icons-react';
import {
  type FC,
  type KeyboardEvent,
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
} from 'react';
import { CONVERSATION_PANEL_CLASS } from '../../constants/public-class-names';
import type { ConversationListHeaderProps } from '../../models/conversation-list-header';
import type { FilterLabels } from '../../models/panel-props';
import { ConversationTypeFilter } from '../../types/conversation-kind';
import { formatSelectedCount } from '../../utils/conversation-selection';
import styles from './ConversationListHeader.module.scss';

/* The kit's small icon button is larger than the design's 24px box (16px glyph). */
const ICON_BUTTON_CLASS = '!size-6 !min-h-0 !min-w-0 !p-1';

const ORIGIN_OPTIONS: ReadonlyArray<{
  value: FilterTab;
  getLabel: (labels: FilterLabels) => string;
}> = [
  { value: FilterTab.All, getLabel: (labels) => labels.all },
  {
    value: FilterTab.MyChats,
    getLabel: (labels) => labels.personal ?? 'Personal',
  },
  { value: FilterTab.Shared, getLabel: (labels) => labels.shared },
  { value: FilterTab.Organization, getLabel: (labels) => labels.organization },
];

const TYPE_OPTIONS: ReadonlyArray<{
  value: ConversationTypeFilter;
  getLabel: (labels: FilterLabels) => string;
}> = [
  { value: ConversationTypeFilter.All, getLabel: (labels) => labels.all },
  {
    value: ConversationTypeFilter.Chat,
    getLabel: (labels) => labels.chat ?? 'Chat',
  },
  {
    value: ConversationTypeFilter.Task,
    getLabel: (labels) => labels.task ?? 'Task',
  },
];

/** Header row for `ConversationList`: a collapsible title, a search toggle, a filter menu and a slot for extra actions. */
export const ConversationListHeader: FC<ConversationListHeaderProps> = memo(
  ({
    labels,
    isExpanded = true,
    onToggleExpanded,
    controlsId,
    searchQuery = '',
    isSearchOpen = false,
    onSearchChange,
    onSearchOpenChange,
    activeFilter = FilterTab.All,
    onFilterChange,
    activeTypeFilter = ConversationTypeFilter.All,
    onTypeFilterChange,
    hiddenSources,
    actions,
    isSelectionMode = false,
    selectionState,
    onToggleSelectAll,
    onExitSelection,
    styles: headerStyles,
    className,
  }) => {
    const titleClassName =
      headerStyles?.typography?.titleClassName ?? 'dial-tiny-lead-semi-text';
    const searchTextClassName =
      headerStyles?.typography?.searchTextClassName ?? 'dial-tiny-text';
    const filterValueColor = headerStyles?.colors?.filterValue;
    const searchToggleRef = useRef<HTMLButtonElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);
    const wasSearchOpenRef = useRef(isSearchOpen);
    const titleRef = useRef<HTMLButtonElement>(null);
    /* The kit `Checkbox` forwards no ref, so its input is reached through the wrapper. */
    const selectAllRef = useRef<HTMLSpanElement>(null);
    const isSelecting = isSelectionMode && selectionState != null;
    const wasSelectingRef = useRef(isSelecting);

    const filterTriggerLabel =
      labels.filterLabels.groupAriaLabel ?? 'Filter chats';
    const filterActiveLabel = labels.filterActiveLabel ?? 'Filters applied';
    const filterActiveId = useId();
    const isFilterActive =
      activeFilter !== FilterTab.All ||
      activeTypeFilter !== ConversationTypeFilter.All;
    const isSearchAvailable =
      onSearchChange != null && onSearchOpenChange != null;

    useEffect(() => {
      if (isSearchOpen) {
        searchInputRef.current?.focus();
      } else if (wasSearchOpenRef.current) {
        searchToggleRef.current?.focus();
      }
      wasSearchOpenRef.current = isSearchOpen;
    }, [isSearchOpen]);

    /* Entering select mode lands on Select all; leaving it returns to the title, or to the search field while search is open. */
    useEffect(() => {
      if (isSelecting && !wasSelectingRef.current) {
        /*
         * One frame later: a kit menu that started select mode hands focus back
         * to its trigger as it closes, and select mode has just unmounted that
         * trigger. Focusing now would be undone, leaving focus on <body>.
         */
        requestAnimationFrame(() => {
          if (!wasSelectingRef.current) return;
          /* The kit Checkbox exposes no ref to its input. */
          selectAllRef.current?.querySelector('input')?.focus();
        });
      } else if (!isSelecting && wasSelectingRef.current) {
        (
          titleRef.current ??
          searchToggleRef.current ??
          searchInputRef.current
        )?.focus();
      }
      wasSelectingRef.current = isSelecting;
    }, [isSelecting]);

    const handleOpenSearch = useCallback(() => {
      onSearchOpenChange?.(true);
    }, [onSearchOpenChange]);

    const handleCloseSearch = useCallback(() => {
      onSearchChange?.('');
      onSearchOpenChange?.(false);
    }, [onSearchChange, onSearchOpenChange]);

    const handleSearchChange = useCallback(
      (value?: string) => {
        onSearchChange?.(value ?? '');
      },
      [onSearchChange],
    );

    const handleSearchKeyDown = useCallback(
      (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        handleCloseSearch();
      },
      [handleCloseSearch],
    );

    /* One row per filter, each showing its current value and opening a
       single-select submenu. */
    const filterItems = useMemo<DropdownItem[]>(() => {
      const { filterLabels } = labels;
      /* The menu renders in a portal, outside the root that carries the
         header vars, so the value span sets its own. */
      const filterValueVars = buildCssVars({
        '--cp-list-header-filter-value': filterValueColor,
      });
      /* The kit draws a submenu row's chevron itself and ignores
         `rightControl` there, so the row's content is supplied whole: the
         name, then the current value right before the chevron. */
      const renderRow = (name: string, value: string) => () => (
        <>
          <span className="min-w-0 flex-1 truncate text-start">{name}</span>
          <span
            className={mergeClasses('shrink-0', styles.filterValue)}
            style={filterValueVars}
          >
            {value}
          </span>
        </>
      );
      const items: DropdownItem[] = [];

      if (onTypeFilterChange) {
        const typeOptions = TYPE_OPTIONS.map(({ value, getLabel }) => ({
          key: value,
          label: getLabel(filterLabels),
          mark: MenuItemMark.Check,
          checked: value === activeTypeFilter,
          onClick: () => onTypeFilterChange(value),
        }));
        const activeType = TYPE_OPTIONS.find(
          ({ value }) => value === activeTypeFilter,
        );
        items.push({
          key: 'filter-type',
          label: filterLabels.type ?? 'Type',
          renderItem: renderRow(
            filterLabels.type ?? 'Type',
            activeType ? activeType.getLabel(filterLabels) : filterLabels.all,
          ),
          children: typeOptions,
        });
      }

      if (onFilterChange) {
        const visibleOrigins = ORIGIN_OPTIONS.filter(
          ({ value }) => !hiddenSources?.includes(value),
        );
        const activeOrigin = visibleOrigins.find(
          ({ value }) => value === activeFilter,
        );
        items.push({
          key: 'filter-origin',
          label: filterLabels.origin ?? 'Origin',
          renderItem: renderRow(
            filterLabels.origin ?? 'Origin',
            activeOrigin
              ? activeOrigin.getLabel(filterLabels)
              : filterLabels.all,
          ),
          children: visibleOrigins.map(({ value, getLabel }) => ({
            key: value,
            label: getLabel(filterLabels),
            mark: MenuItemMark.Check,
            checked: value === activeFilter,
            onClick: () => onFilterChange(value),
          })),
        });
      }

      return items;
    }, [
      labels,
      hiddenSources,
      activeFilter,
      activeTypeFilter,
      onFilterChange,
      onTypeFilterChange,
      filterValueColor,
    ]);

    const cssVars = useMemo(
      () =>
        buildCssVars({
          '--cp-list-header-title': headerStyles?.colors?.title,
          '--cp-list-header-title-focus': headerStyles?.colors?.titleFocus,
          '--cp-list-header-filter-indicator':
            headerStyles?.colors?.filterIndicator,
          '--cp-list-header-search-icon': headerStyles?.colors?.searchIcon,
        }),
      [
        headerStyles?.colors?.title,
        headerStyles?.colors?.titleFocus,
        headerStyles?.colors?.filterIndicator,
        headerStyles?.colors?.searchIcon,
      ],
    );

    /* The search row swaps in a wider gap; the public class stays last on both. */
    const getRootClassName = (layoutClassName?: string): string =>
      mergeClasses(
        'flex min-h-6 items-center justify-between ps-2',
        layoutClassName,
        className,
        CONVERSATION_PANEL_CLASS.listHeader,
      );

    /* Kept in the search row too: a query narrows what Select all covers, so it must stay reachable. */
    const selectAll =
      isSelecting && selectionState != null ? (
        <span ref={selectAllRef} className="flex shrink-0 items-center">
          <Checkbox
            aria-label={labels.selectAllLabel ?? 'Select all'}
            isSelected={selectionState.isAllSelected}
            isIndeterminate={selectionState.isPartiallySelected}
            disabled={selectionState.isDisabled}
            onChange={onToggleSelectAll}
          />
        </span>
      ) : null;

    if (isSearchAvailable && isSearchOpen) {
      return (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape handler for the search field it wraps
        <div
          role="search"
          style={cssVars}
          className={getRootClassName('gap-2')}
          onKeyDown={handleSearchKeyDown}
        >
          {selectAll}
          {/* A plain `Input`, not the kit `Search`: the Close search button
              beside it already clears the query, and a second × reads as a
              duplicate (DS rule, Issue #10239). */}
          <Input
            containerClassName="min-w-0 flex-1"
            wrapperClassName={mergeClasses(
              'h-6! min-h-0! py-1! pe-2! [&_svg]:size-4!',
              searchTextClassName,
            )}
            iconBefore={
              <IconSearch
                size={DIAL_ICON_SIZE.SM}
                stroke={DIAL_KIT_ICON_STROKE}
                className={styles.searchIcon}
                aria-hidden
              />
            }
            inputRef={searchInputRef}
            value={searchQuery}
            onChange={handleSearchChange}
            placeholder={labels.searchPlaceholder}
            aria-label={labels.searchPlaceholder}
          />
          <GhostIconButton
            icon={
              <IconX
                size={DIAL_ICON_SIZE.SM}
                stroke={DIAL_KIT_ICON_STROKE}
                aria-hidden
              />
            }
            size={ElementSize.Small}
            className={ICON_BUTTON_CLASS}
            aria-label={labels.searchCloseLabel}
            onClick={handleCloseSearch}
          />
        </div>
      );
    }

    /* The search toggle and the filter trigger stay in select mode: users narrow the list before picking. */
    const controls = (
      <>
        {isSearchAvailable && (
          <GhostIconButton
            ref={searchToggleRef}
            icon={
              <IconSearch
                size={DIAL_ICON_SIZE.SM}
                stroke={DIAL_KIT_ICON_STROKE}
                aria-hidden
              />
            }
            size={ElementSize.Small}
            className={ICON_BUTTON_CLASS}
            aria-label={labels.searchOpenLabel}
            onClick={handleOpenSearch}
          />
        )}
        {(onFilterChange || onTypeFilterChange) && (
          <Dropdown
            items={filterItems}
            placement="bottom-end"
            matchReferenceWidth={false}
          >
            <GhostIconButton
              icon={
                <span className="relative inline-flex">
                  <IconFilter2
                    size={DIAL_ICON_SIZE.SM}
                    stroke={DIAL_KIT_ICON_STROKE}
                    aria-hidden
                  />
                  {/* Decorative: the applied state reaches assistive tech
                    through the trigger's description. */}
                  {isFilterActive && (
                    <span
                      aria-hidden
                      className={mergeClasses(
                        styles.filterIndicator,
                        'absolute -inset-e-0.5 -top-0.5 size-1.5 rounded-full',
                      )}
                    />
                  )}
                </span>
              }
              size={ElementSize.Small}
              className={ICON_BUTTON_CLASS}
              aria-label={filterTriggerLabel}
              aria-describedby={isFilterActive ? filterActiveId : undefined}
            />
          </Dropdown>
        )}
        {isFilterActive && (onFilterChange || onTypeFilterChange) && (
          <span id={filterActiveId} className="sr-only">
            {filterActiveLabel}
          </span>
        )}
      </>
    );

    if (isSelecting) {
      const { selectedCount } = selectionState;
      const countText = formatSelectedCount(
        labels.selectedCountLabel,
        selectedCount,
      );
      return (
        <div style={cssVars} className={getRootClassName()}>
          <div className="flex min-w-0 items-center gap-2">
            {selectAll}
            {/* The section's live region announces the count; this copy is for sight only. */}
            <span
              aria-hidden
              className={mergeClasses(
                titleClassName,
                'min-w-0 truncate',
                styles.title,
              )}
            >
              {countText}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {controls}
            <GhostIconButton
              icon={
                <IconX
                  size={DIAL_ICON_SIZE.SM}
                  stroke={DIAL_KIT_ICON_STROKE}
                  aria-hidden
                />
              }
              size={ElementSize.Small}
              className={ICON_BUTTON_CLASS}
              aria-label={labels.exitSelectionLabel ?? 'Cancel selection'}
              onClick={onExitSelection}
            />
          </div>
        </div>
      );
    }

    const titleText = <span className={titleClassName}>{labels.title}</span>;

    return (
      <div style={cssVars} className={getRootClassName()}>
        {onToggleExpanded ? (
          <button
            ref={titleRef}
            type="button"
            aria-expanded={isExpanded}
            aria-controls={controlsId}
            onClick={onToggleExpanded}
            className={mergeClasses(
              'group flex items-center gap-1 rounded',
              styles.title,
            )}
          >
            {titleText}
            {isExpanded ? (
              <IconChevronDown
                size={DIAL_ICON_SIZE.SM}
                stroke={DIAL_KIT_ICON_STROKE}
                className="opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                aria-hidden
              />
            ) : (
              <IconChevronRight
                size={DIAL_ICON_SIZE.SM}
                stroke={DIAL_KIT_ICON_STROKE}
                className="opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 rtl:scale-x-[-1]"
                aria-hidden
              />
            )}
          </button>
        ) : (
          <span className={styles.title}>{titleText}</span>
        )}

        <div className="flex items-center gap-2">
          {controls}
          {actions}
        </div>
      </div>
    );
  },
);
