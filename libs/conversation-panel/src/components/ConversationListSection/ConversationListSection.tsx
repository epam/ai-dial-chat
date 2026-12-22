import { FilterTab, mergeClasses } from '@epam/ai-dial-chat-shared';
import { LiveRegion } from '@epam/ai-dial-ui-kit';
import {
  type FC,
  type KeyboardEvent,
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useState,
} from 'react';
import { CONVERSATION_PANEL_CLASS } from '../../constants/public-class-names';
import { useConversationSelection } from '../../hooks/useConversationSelection';
import type { ConversationListSectionProps } from '../../models/conversation-list-section';
import type { ConversationSelectionState } from '../../models/conversation-selection';
import { ConversationTypeFilter } from '../../types/conversation-kind';
import { ConversationRowVariant } from '../../types/conversation-row-variant';
import { formatSelectedCount } from '../../utils/conversation-selection';
import { ConversationList } from '../ConversationList/ConversationList';
import { ConversationListHeader } from '../ConversationListHeader/ConversationListHeader';
import { SelectionActionBar } from '../SelectionActionBar/SelectionActionBar';

const NO_IDS: string[] = [];

/** Header and list of conversations as one section, owning the search text, the filter and the expanded state. */
export const ConversationListSection: FC<ConversationListSectionProps> = memo(
  ({
    conversations,
    isLoading,
    isUpdatingTitles,
    preserveActiveSearchResult,
    onSelectConversation,
    activeConversationId,
    labels,
    requestedFilter,
    isFilterHidden = false,
    onFilterChange,
    isTypeFilterHidden = false,
    onTypeFilterChange,
    hiddenSources,
    headerActions,
    isSelectionMode = false,
    initialSelectedIds,
    onSelectionModeChange,
    selectionActions,
    getActions,
    onActionMenuOpen,
    onMoveConversation,
    onVisibleConversationIdsChange,
    pinnedProjects,
    styles,
    listClassName,
    className,
  }) => {
    const listId = useId();
    const [searchQuery, setSearchQuery] = useState('');
    const [isSearchOpen, setIsSearchOpen] = useState(false);
    const [isListExpanded, setIsListExpanded] = useState(true);
    const [activeFilter, setActiveFilter] = useState(FilterTab.All);
    const [activeTypeFilter, setActiveTypeFilter] = useState(
      ConversationTypeFilter.All,
    );

    useEffect(() => {
      if (requestedFilter == null) return;
      setActiveFilter(requestedFilter);
    }, [requestedFilter]);

    const handleFilterChange = useCallback(
      (tab: FilterTab) => {
        setActiveFilter(tab);
        onFilterChange?.(tab);
      },
      [onFilterChange],
    );

    /* Searching a collapsed list would filter rows nobody can see, so a search
       that opens or has text brings the list back. */
    const handleSearchChange = useCallback((query: string) => {
      setSearchQuery(query);
      if (query !== '') setIsListExpanded(true);
    }, []);

    const handleSearchOpenChange = useCallback((isOpen: boolean) => {
      setIsSearchOpen(isOpen);
      if (isOpen) setIsListExpanded(true);
    }, []);

    const handleTypeFilterChange = useCallback(
      (type: ConversationTypeFilter) => {
        setActiveTypeFilter(type);
        onTypeFilterChange?.(type);
      },
      [onTypeFilterChange],
    );

    const handleToggleExpanded = useCallback(
      () => setIsListExpanded((isExpanded) => !isExpanded),
      [],
    );

    /* Select mode needs at least one action to offer; without any the section renders as it always has. */
    const activeSelectionActions =
      isSelectionMode && selectionActions != null && selectionActions.length > 0
        ? selectionActions
        : undefined;
    const isSelectionActive = activeSelectionActions != null;
    const { selectedIds, selectedItems, toggle, selectMany, deselectMany } =
      useConversationSelection({
        conversations,
        isActive: isSelectionActive,
        isLoading: isLoading === true,
        initialSelectedIds,
      });

    /* What Select all covers: the rows the list itself shows under the current search and filters, groups and limits aside. */
    const [listMatchingIds, setListMatchingIds] = useState<string[]>(NO_IDS);
    const matchingIds = isSelectionActive ? listMatchingIds : NO_IDS;

    const selectionState = useMemo<ConversationSelectionState>(() => {
      const selectedMatching = matchingIds.filter((id) =>
        selectedIds.has(id),
      ).length;
      const isAllSelected =
        matchingIds.length > 0 && selectedMatching === matchingIds.length;
      return {
        selectedCount: selectedItems.length,
        isAllSelected,
        isPartiallySelected: selectedMatching > 0 && !isAllSelected,
        isDisabled: isLoading === true || matchingIds.length === 0,
      };
    }, [matchingIds, selectedIds, selectedItems, isLoading]);

    const handleToggleSelectAll = useCallback(() => {
      if (selectionState.isAllSelected) {
        deselectMany(matchingIds);
      } else {
        selectMany(matchingIds);
      }
    }, [selectionState.isAllSelected, deselectMany, selectMany, matchingIds]);

    /*
     * A long touch on a row asks the host for select mode with that row picked,
     * but only while the host could start it: with actions to offer, not
     * loading and not already on. Otherwise the rows recognise nothing.
     */
    const canEnterSelectionMode =
      !isSelectionActive &&
      isLoading !== true &&
      selectionActions != null &&
      selectionActions.length > 0;
    const handleRowLongPress = useCallback(
      (id: string) => onSelectionModeChange?.(true, [id]),
      [onSelectionModeChange],
    );

    const handleExitSelection = useCallback(
      () => onSelectionModeChange?.(false),
      [onSelectionModeChange],
    );

    /*
     * The search field and the kit menus handle their own Escape. A menu's
     * overlay is portalled, but its key events still bubble here through the
     * React tree, and the kit does not consume them, so an Escape from inside
     * an open menu, or from its expanded trigger, is theirs and not ours.
     */
    const handleSectionKeyDown = useCallback(
      (event: KeyboardEvent<HTMLElement>) => {
        if (
          event.key !== 'Escape' ||
          event.defaultPrevented ||
          !isSelectionActive ||
          isSearchOpen ||
          (event.target as HTMLElement).closest(
            '[role="menu"], [aria-haspopup][aria-expanded="true"]',
          )
        ) {
          return;
        }
        event.stopPropagation();
        onSelectionModeChange?.(false);
      },
      [isSelectionActive, isSearchOpen, onSelectionModeChange],
    );

    const selectedCountText = isSelectionActive
      ? formatSelectedCount(labels.selectedCountLabel, selectedItems.length)
      : '';
    /* Select mode shows every row: a collapsed list would hide what is being picked. */
    const isExpanded = isListExpanded || isSelectionActive;

    return (
      // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape leaves select mode from anywhere inside the section
      <section
        aria-label={labels.title}
        onKeyDown={handleSectionKeyDown}
        className={mergeClasses(
          'flex min-h-0 flex-1 flex-col px-1 pt-4',
          className,
          CONVERSATION_PANEL_CLASS.listSection,
        )}
      >
        <div className="px-3 pb-2">
          <ConversationListHeader
            labels={labels}
            isExpanded={isExpanded}
            onToggleExpanded={handleToggleExpanded}
            controlsId={listId}
            searchQuery={searchQuery}
            isSearchOpen={isSearchOpen}
            onSearchChange={handleSearchChange}
            onSearchOpenChange={handleSearchOpenChange}
            activeFilter={activeFilter}
            onFilterChange={isFilterHidden ? undefined : handleFilterChange}
            activeTypeFilter={activeTypeFilter}
            onTypeFilterChange={
              isFilterHidden || isTypeFilterHidden
                ? undefined
                : handleTypeFilterChange
            }
            hiddenSources={hiddenSources}
            actions={headerActions}
            isSelectionMode={isSelectionActive}
            selectionState={selectionState}
            onToggleSelectAll={handleToggleSelectAll}
            onExitSelection={handleExitSelection}
            styles={styles?.header}
          />
        </div>
        {/* Kept mounted while collapsed, so the list keeps its open groups and
            its scroll position. */}
        <div
          hidden={!isExpanded}
          inert={!isExpanded}
          className={isExpanded ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}
        >
          <ConversationList
            id={listId}
            conversations={conversations}
            isLoading={isLoading}
            isUpdatingTitles={isUpdatingTitles}
            preserveActiveSearchResult={preserveActiveSearchResult}
            onSelectConversation={onSelectConversation}
            activeConversationId={activeConversationId}
            labels={labels}
            searchQuery={searchQuery}
            activeFilter={activeFilter}
            activeTypeFilter={activeTypeFilter}
            hiddenSources={hiddenSources}
            rowVariant={ConversationRowVariant.Indicator}
            getActions={getActions}
            onActionMenuOpen={onActionMenuOpen}
            onMoveConversation={onMoveConversation}
            onVisibleConversationIdsChange={onVisibleConversationIdsChange}
            onMatchingConversationIdsChange={setListMatchingIds}
            pinnedProjects={pinnedProjects}
            isSelectionMode={isSelectionActive}
            selectedIds={selectedIds}
            onToggleSelected={toggle}
            onRowLongPress={
              canEnterSelectionMode && onSelectionModeChange != null
                ? handleRowLongPress
                : undefined
            }
            styles={styles?.list}
            className={listClassName}
          />
        </div>
        {activeSelectionActions && (
          <SelectionActionBar
            actions={activeSelectionActions}
            selectedItems={selectedItems}
            isLoading={isLoading}
            groupLabel={labels.selectionActionsLabel}
            moreLabel={labels.moreSelectionActionsLabel}
            unavailableLabel={labels.selectionActionUnavailableLabel}
            colors={styles?.selectionBar?.colors}
          />
        )}
        {/* Mounted with the section, so the first count after entering the mode is read. */}
        <LiveRegion visuallyHidden>{selectedCountText}</LiveRegion>
      </section>
    );
  },
);
