import {
  buildCssVars,
  FilterTab,
  mergeClasses,
} from '@epam/ai-dial-chat-shared';
import { PanelEmpty, PanelNoResults } from '@epam/ai-dial-sidebar';
import {
  LiveRegion,
  LiveRegionElement,
  SkeletonListRows,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import {
  type FC,
  type MouseEvent,
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { List, type ListImperativeAPI } from 'react-window';
import { CONVERSATION_PANEL_CLASS } from '../../constants/public-class-names';
import type { ConversationListProps } from '../../models/conversation-list';
import type { PinnedProjectGroup } from '../../models/pinned-projects';
import type { RowRendererData, VirtualRow } from '../../models/virtual-row';
import { ConversationTypeFilter } from '../../types/conversation-kind';
import { ConversationRowVariant } from '../../types/conversation-row-variant';
import { VirtualRowKind } from '../../types/virtual-row';
import {
  filterPinnedProjects,
  matchesKind,
  matchesSearch,
  matchesTab,
} from '../../utils/conversation-filter';
import {
  applyGroupLimit,
  buildProjectRows,
  getConversationIdsInRange,
  getOverscanCount,
  getRowHeight,
  isPastGroupLimit,
  isProjectExpanded,
  isSameIdSequence,
  SKELETON_ROW_COUNT,
} from '../../utils/conversation-row';
import {
  computeAllowedDropGroups,
  findGroupKeyForItem,
} from '../../utils/drag';
import {
  focusGroupFooter,
  getGroupFooterKey,
} from '../../utils/group-footer-focus';
import panelStyles from '../ConversationPanel/ConversationPanel.module.scss';
import { RowRenderer } from '../RowRenderer/RowRenderer';

const ALL_GROUP_KEYS = new Set<string>([
  FilterTab.Pinned,
  FilterTab.MyChats,
  FilterTab.Shared,
  FilterTab.Organization,
]);

const NO_PROJECTS: PinnedProjectGroup[] = [];

/** Virtualized, grouped, collapsible list of conversations without any panel chrome. */
export const ConversationList: FC<ConversationListProps> = memo(
  ({
    conversations,
    isLoading,
    isUpdatingTitles = false,
    preserveActiveSearchResult = false,
    onSelectConversation,
    activeConversationId,
    labels,
    searchQuery = '',
    activeFilter = FilterTab.All,
    activeTypeFilter = ConversationTypeFilter.All,
    hiddenSources,
    rowVariant,
    getActions,
    onActionMenuOpen,
    onMoveConversation,
    onVisibleConversationIdsChange,
    onMatchingConversationIdsChange,
    pinnedProjects,
    groupLimits,
    isSelectionMode = false,
    selectedIds,
    onToggleSelected,
    onRowLongPress,
    styles,
    id,
    className,
  }) => {
    const { colors, typography, itemIconBadgeClassName } = styles ?? {};
    const {
      emptyLabel,
      emptyDescription,
      noResultsLabel,
      noResultsDescription,
      sharedEmptyDescription = noResultsDescription,
      tabEmptyLabels,
      loadingLabel = 'Loading conversations',
      pinnedProjectsLoadingLabel = 'Loading pinned projects',
      updatingTitlesLabel = 'Updating conversation names',
      groupLabels,
      actionsLabel,
      unreadIndicatorLabel,
      draftLabel,
      showMoreLabel,
      showLessLabel,
      seeAllLabel,
      seeAllAriaLabel,
      expandProjectLabel,
      collapseProjectLabel,
    } = labels;
    const {
      projects: pinnedProjectGroups,
      onSelectProject,
      onSelectConversation: onSelectPinnedProjectConversation,
      onSeeAll,
      onToggleProject,
      getActions: getProjectActions,
      onActionMenuOpen: onProjectActionMenuOpen,
      activeProjectId,
      conversationRowVariant: projectConversationVariant,
      isLoading: isPinnedProjectsLoading = false,
      loadingCount: pinnedProjectsLoadingCount = 1,
    } = pinnedProjects ?? {};
    /*
     * The project trees load on their own, so only the Pinned section waits
     * for them: it holds placeholder rows on their own timing while the rest
     * of the list follows the conversations' `isLoading`. A slow project read
     * never holds back the main navigation.
     */
    const {
      showPlaceholder: showPinnedPlaceholder,
      showSkeleton: showPinnedSkeleton,
      placeholderClassName: pinnedPlaceholderClassName,
    } = useSkeletonTiming(isPinnedProjectsLoading);

    /*
     * Dropped before any tab/search filtering so a hidden source never
     * surfaces under `All` or as a group heading, not just off its own tab.
     */
    const visibleConversations = useMemo(
      () =>
        hiddenSources?.length
          ? conversations.filter(
              (item) =>
                item.source == null || !hiddenSources.includes(item.source),
            )
          : conversations,
      [conversations, hiddenSources],
    );
    const visibleConversationsRef = useRef(visibleConversations);
    useEffect(() => {
      visibleConversationsRef.current = visibleConversations;
    }, [visibleConversations]);

    const [expandedGroups, setExpandedGroups] = useState<Set<string>>(
      () => ALL_GROUP_KEYS,
    );
    const [overscanCount, setOverscanCount] = useState(5);
    const listId = useId();
    const rootRef = useRef<HTMLDivElement>(null);
    const listRef = useRef<ListImperativeAPI>(null);
    /* The footer control the keyboard just activated and the `isLimited` it showed; one shot, see `handleClickCapture`. */
    const footerFocusRef = useRef<{
      groupKey: string;
      wasLimited: boolean;
    } | null>(null);
    /* The chat the user just dropped into a group; the limit keeps it in view, see `handleDrop`. */
    const [movedConversationId, setMovedConversationId] = useState<
      string | undefined
    >();
    const lastScrolledIdRef = useRef<string | null>(null);

    const [draggingId, setDraggingId] = useState<string | null>(null);
    const [dragOverId, setDragOverId] = useState<string | null>(null);
    const [allowedDropGroups, setAllowedDropGroups] =
      useState<Set<FilterTab> | null>(null);

    /*
     * Refs let the drop handler read current values without being in the useCallback dep array,
     * avoiding recreating the handler (and remounting rows) on every drag-state change.
     */
    const draggingIdRef = useRef<string | null>(null);
    const allowedDropGroupsRef = useRef<Set<FilterTab> | null>(null);

    const handleListResize = useCallback(({ height }: { height: number }) => {
      setOverscanCount(getOverscanCount(height));
    }, []);

    const handleToggleGroup = useCallback((key: string) => {
      setExpandedGroups((prev) => {
        const next = new Set(prev);
        if (next.has(key)) {
          next.delete(key);
        } else {
          next.add(key);
        }
        return next;
      });
    }, []);

    const clearDragState = useCallback(() => {
      draggingIdRef.current = null;
      allowedDropGroupsRef.current = null;
      setDraggingId(null);
      setDragOverId(null);
      setAllowedDropGroups(null);
    }, []);

    const handleDragStart = useCallback((id: string, rows: VirtualRow[]) => {
      const groupKey = findGroupKeyForItem(rows, id);
      const allowed = computeAllowedDropGroups(
        id,
        groupKey,
        visibleConversationsRef.current,
      );
      draggingIdRef.current = id;
      allowedDropGroupsRef.current = allowed;
      setDraggingId(id);
      setAllowedDropGroups(allowed);
    }, []);

    const handleDragEnd = useCallback(() => {
      clearDragState();
    }, [clearDragState]);

    const handleDragOver = useCallback((id: string) => {
      setDragOverId(id);
    }, []);

    const handleDragLeave = useCallback(() => {
      setDragOverId(null);
    }, []);

    const handleDrop = useCallback(
      (targetId: string, targetGroupKey: FilterTab, afterId: string | null) => {
        const currentDraggingId = draggingIdRef.current;
        const currentAllowed = allowedDropGroupsRef.current;
        clearDragState();
        if (
          currentDraggingId != null &&
          currentDraggingId !== targetId &&
          currentAllowed?.has(targetGroupKey)
        ) {
          setMovedConversationId(currentDraggingId);
          onMoveConversation?.({
            draggedId: currentDraggingId,
            targetGroupKey,
            afterId,
          });
        }
      },
      [clearDragState, onMoveConversation],
    );

    const {
      showPlaceholder,
      showSkeleton,
      placeholderClassName,
      showContent,
      contentClassName,
    } = useSkeletonTiming(isLoading ?? false, { crossfade: true });

    const cssVars = buildCssVars({
      '--cp-item-hover': colors?.itemHover,
      '--cp-item-active': colors?.itemActive,
      '--cp-item-selected': colors?.itemSelected,
      '--cp-text': colors?.text,
      '--cp-text-secondary': colors?.textSecondary,
      '--cp-drop-zone-ring': colors?.dropZoneRing,
      '--cp-trigger-bg': colors?.triggerBackground,
      '--cp-trigger-icon': colors?.triggerIcon,
      '--cp-trigger-icon-idle': colors?.triggerIconIdle,
      '--cp-unread-dot': colors?.unreadDot,
      '--cp-draft-label': colors?.draftLabel,
      '--cp-indicator-dot': colors?.indicatorDot,
      '--cp-project-guide-line': colors?.projectGuideLine,
      '--cp-fade-bg': colors?.fadeBackground,
      '--cp-list-font-family': typography?.fontFamily,
    });

    const [retainedSearchResult, setRetainedSearchResult] = useState<{
      id: string;
      query: string;
    } | null>(null);

    useEffect(() => {
      if (
        !preserveActiveSearchResult ||
        !searchQuery ||
        !activeConversationId
      ) {
        setRetainedSearchResult(null);
        return;
      }
      const active = visibleConversations.find(
        (item) => item.id === activeConversationId,
      );
      setRetainedSearchResult((previous) => {
        if (active && matchesSearch(active, searchQuery)) {
          return previous?.id === active.id && previous.query === searchQuery
            ? previous
            : { id: active.id, query: searchQuery };
        }
        return previous?.id === activeConversationId &&
          previous.query === searchQuery
          ? previous
          : null;
      });
    }, [
      preserveActiveSearchResult,
      searchQuery,
      activeConversationId,
      visibleConversations,
    ]);

    const handleSelectConversation = useCallback(
      (selectedId: string) => {
        if (preserveActiveSearchResult && searchQuery) {
          setRetainedSearchResult({ id: selectedId, query: searchQuery });
        }
        onSelectConversation(selectedId);
      },
      [preserveActiveSearchResult, searchQuery, onSelectConversation],
    );

    const retainedId =
      preserveActiveSearchResult &&
      searchQuery !== '' &&
      retainedSearchResult?.query === searchQuery &&
      retainedSearchResult.id === activeConversationId
        ? retainedSearchResult.id
        : undefined;
    const filteredItems = useMemo(
      () =>
        visibleConversations.filter(
          (item) =>
            matchesTab(item, activeFilter) &&
            matchesKind(item, activeTypeFilter) &&
            (matchesSearch(item, searchQuery) || item.id === retainedId),
        ),
      [
        visibleConversations,
        activeFilter,
        activeTypeFilter,
        searchQuery,
        retainedId,
      ],
    );

    const matchingIds = useMemo(
      () => filteredItems.map((item) => item.id),
      [filteredItems],
    );
    useEffect(() => {
      onMatchingConversationIdsChange?.(matchingIds);
    }, [matchingIds, onMatchingConversationIdsChange]);

    const visibleProjects = useMemo(
      () =>
        pinnedProjectGroups
          ? filterPinnedProjects(pinnedProjectGroups, {
              searchQuery,
              activeFilter,
              activeTypeFilter,
              hiddenSources,
            })
          : NO_PROJECTS,
      [
        pinnedProjectGroups,
        searchQuery,
        activeFilter,
        activeTypeFilter,
        hiddenSources,
      ],
    );

    const projectIdByConversationId = useMemo(() => {
      const ids = new Map<string, string>();
      for (const project of visibleProjects) {
        for (const item of project.conversations) ids.set(item.id, project.id);
      }
      return ids;
    }, [visibleProjects]);

    const handleSelectProject = useCallback(
      (projectId: string) => onSelectProject?.(projectId),
      [onSelectProject],
    );

    const handleSelectProjectConversation = useCallback(
      (conversationId: string) => {
        const projectId = projectIdByConversationId.get(conversationId);
        if (projectId != null) {
          onSelectPinnedProjectConversation?.(conversationId, projectId);
        }
      },
      [projectIdByConversationId, onSelectPinnedProjectConversation],
    );

    const handleSeeAll = useCallback(
      (projectId: string) => onSeeAll?.(projectId),
      [onSeeAll],
    );

    const pinnedItems = useMemo(
      () => filteredItems.filter((item) => item.isPinned),
      [filteredItems],
    );

    const myChatsItems = useMemo(
      () =>
        filteredItems.filter(
          (item) =>
            !item.isPinned &&
            item.source !== FilterTab.Shared &&
            item.source !== FilterTab.Organization,
        ),
      [filteredItems],
    );

    const sharedItems = useMemo(
      () =>
        filteredItems.filter(
          (item) => !item.isPinned && item.source === FilterTab.Shared,
        ),
      [filteredItems],
    );

    const organizationItems = useMemo(
      () =>
        filteredItems.filter(
          (item) => !item.isPinned && item.source === FilterTab.Organization,
        ),
      [filteredItems],
    );

    const groups = useMemo(
      () => [
        {
          key: FilterTab.Pinned,
          label: groupLabels?.pinned ?? 'Pinned',
          items: pinnedItems,
        },
        {
          key: FilterTab.MyChats,
          label: groupLabels?.myChats ?? 'My chats',
          items: myChatsItems,
        },
        {
          key: FilterTab.Shared,
          label: groupLabels?.shared ?? 'Shared',
          items: sharedItems,
        },
        {
          key: FilterTab.Organization,
          label: groupLabels?.organization ?? 'Organization',
          items: organizationItems,
        },
      ],
      [groupLabels, pinnedItems, myChatsItems, sharedItems, organizationItems],
    );

    /* A chat changes the rows only when it sits past a limit, so moving
       between visible chats leaves them untouched. */
    const getPastLimitId = useCallback(
      (id: string | undefined) => {
        if (!id || !groupLimits) return undefined;
        return groups.some(({ key, items: groupItems }) =>
          isPastGroupLimit(groupItems, groupLimits[key], id),
        )
          ? id
          : undefined;
      },
      [groupLimits, groups],
    );
    const pastLimitConversationId = useMemo(
      () => getPastLimitId(activeConversationId),
      [getPastLimitId, activeConversationId],
    );
    const pastLimitMovedId = useMemo(
      () => getPastLimitId(movedConversationId),
      [getPastLimitId, movedConversationId],
    );

    const virtualRows = useMemo(() => {
      const rows: VirtualRow[] = [];
      for (const group of groups) {
        /* Project trees open the Pinned section, before its conversations. */
        const isPinnedGroup = group.key === FilterTab.Pinned;
        const isProjectsPlaceholderShown =
          isPinnedGroup && showPinnedPlaceholder;
        const groupProjects =
          isPinnedGroup && !isProjectsPlaceholderShown
            ? visibleProjects
            : NO_PROJECTS;
        if (
          group.items.length === 0 &&
          groupProjects.length === 0 &&
          !isProjectsPlaceholderShown
        )
          continue;
        rows.push({
          kind: VirtualRowKind.Header,
          groupKey: group.key,
          label: group.label,
        });
        if (expandedGroups.has(group.key)) {
          if (isProjectsPlaceholderShown) {
            rows.push({
              kind: VirtualRowKind.ProjectPlaceholder,
              rowCount: Math.max(1, pinnedProjectsLoadingCount),
              className: pinnedPlaceholderClassName,
            });
          }
          for (const project of groupProjects) {
            rows.push(
              ...buildProjectRows(
                project,
                isProjectExpanded(project, searchQuery),
              ),
            );
          }
          const { items: shownItems, footer } = applyGroupLimit(
            group.items,
            groupLimits?.[group.key],
            searchQuery,
            [pastLimitConversationId, pastLimitMovedId].filter(
              (id): id is string => id != null,
            ),
          );
          for (const item of shownItems) {
            rows.push({ kind: VirtualRowKind.Item, item, groupKey: group.key });
          }
          const hostToggle = groupLimits?.[group.key]?.onToggle;
          if (footer && hostToggle) {
            rows.push({
              kind: VirtualRowKind.GroupFooter,
              groupKey: group.key,
              ...footer,
              onToggle: () => {
                /* Showing less is the user's own choice, so a dropped chat no longer holds its place. */
                setMovedConversationId(undefined);
                hostToggle();
              },
            });
          }
        }
      }
      return rows;
    }, [
      groups,
      visibleProjects,
      showPinnedPlaceholder,
      pinnedProjectsLoadingCount,
      pinnedPlaceholderClassName,
      expandedGroups,
      searchQuery,
      groupLimits,
      pastLimitConversationId,
      pastLimitMovedId,
    ]);

    /*
     * Activating a footer control rebuilds the rows, and the footer's row moves
     * (Show more pushes it below the revealed chats, Show less pulls it up), so
     * the focused control unmounts and focus falls to the page. A click with no
     * `detail` is a keyboard or assistive-technology activation; only that one
     * follows the footer, so a pointer user's scroll position is left alone. The
     * request waits for the footer row to report the flipped `isLimited`, however
     * late the host's state change renders (a transition, an async write), and is
     * dropped by the next pointer interaction.
     */
    const handleClickCapture = useCallback(
      (event: MouseEvent<HTMLDivElement>) => {
        if (event.detail !== 0) return;
        const groupKey = getGroupFooterKey(event.target);
        if (groupKey == null) return;
        const footer = virtualRows.find(
          (row) =>
            row.kind === VirtualRowKind.GroupFooter &&
            row.groupKey === groupKey,
        );
        footerFocusRef.current =
          footer?.kind === VirtualRowKind.GroupFooter
            ? { groupKey, wasLimited: footer.isLimited }
            : null;
      },
      [virtualRows],
    );

    const handlePointerDownCapture = useCallback(() => {
      footerFocusRef.current = null;
    }, []);

    useLayoutEffect(() => {
      const pending = footerFocusRef.current;
      if (pending == null) return;
      const index = virtualRows.findIndex(
        (row) =>
          row.kind === VirtualRowKind.GroupFooter &&
          row.groupKey === pending.groupKey,
      );
      const footer = index < 0 ? undefined : virtualRows[index];
      if (
        footer?.kind === VirtualRowKind.GroupFooter &&
        footer.isLimited === pending.wasLimited
      ) {
        /* The host has not flipped `isLimited` yet; wait for the render that does. */
        return;
      }
      footerFocusRef.current = null;
      if (index < 0) return;
      listRef.current?.scrollToRow({ index, align: 'smart' });
      focusGroupFooter(rootRef.current, pending.groupKey);
    }, [virtualRows]);

    useEffect(() => {
      if (!activeConversationId) return;

      const index = virtualRows.findIndex(
        (row) =>
          (row.kind === VirtualRowKind.Item ||
            row.kind === VirtualRowKind.ProjectConversation) &&
          row.item.id === activeConversationId,
      );
      if (index < 0) {
        /* The row is hidden (its project is collapsed, or a search filters it out); forget it so showing it again scrolls to it. */
        lastScrolledIdRef.current = null;
        return;
      }
      if (lastScrolledIdRef.current === activeConversationId) return;

      listRef.current?.scrollToRow({
        index,
        align: 'smart',
        behavior: 'smooth',
      });
      lastScrolledIdRef.current = activeConversationId;
    }, [activeConversationId, groups, expandedGroups, virtualRows]);

    /* Read at drag time so `onDragStart` keeps its identity across list
       changes and `memo(ConversationRow)` is not defeated by it. */
    const virtualRowsRef = useRef(virtualRows);
    useEffect(() => {
      virtualRowsRef.current = virtualRows;
    }, [virtualRows]);
    const handleRowDragStart = useCallback(
      (id: string) => handleDragStart(id, virtualRowsRef.current),
      [handleDragStart],
    );

    const rowProps = useMemo<RowRendererData>(
      () => ({
        rows: virtualRows,
        expandedGroups,
        onToggleGroup: handleToggleGroup,
        listId,
        activeConversationId,
        searchQuery,
        onSelectConversation: handleSelectConversation,
        getActions,
        onActionMenuOpen,
        actionsLabel,
        unreadIndicatorLabel,
        draftLabel,
        activeProjectId,
        onSelectProject: handleSelectProject,
        onSelectProjectConversation: handleSelectProjectConversation,
        onSeeAll: handleSeeAll,
        onToggleProject,
        getProjectActions,
        onProjectActionMenuOpen,
        showMoreLabel,
        showLessLabel,
        seeAllLabel,
        seeAllAriaLabel,
        expandProjectLabel,
        collapseProjectLabel,
        rowVariant,
        projectConversationVariant,
        styles: {
          groupHeaderClassName: typography?.groupHeaderClassName,
          itemTitleClassName: typography?.itemTitleClassName,
          unreadItemTitleClassName: typography?.unreadItemTitleClassName,
          draftLabelClassName: typography?.draftLabelClassName,
          itemIconBadgeClassName,
        },
        draggingId,
        dragOverId,
        allowedDropGroups,
        onDragStart: handleRowDragStart,
        onDragEnd: handleDragEnd,
        onDragOver: handleDragOver,
        onDragLeave: handleDragLeave,
        onDrop: handleDrop,
        isSelectionMode,
        selectedIds,
        onToggleSelected,
        onRowLongPress,
      }),
      [
        virtualRows,
        expandedGroups,
        handleToggleGroup,
        listId,
        activeConversationId,
        searchQuery,
        handleSelectConversation,
        getActions,
        onActionMenuOpen,
        actionsLabel,
        unreadIndicatorLabel,
        draftLabel,
        activeProjectId,
        handleSelectProject,
        handleSelectProjectConversation,
        handleSeeAll,
        onToggleProject,
        getProjectActions,
        onProjectActionMenuOpen,
        showMoreLabel,
        showLessLabel,
        seeAllLabel,
        seeAllAriaLabel,
        expandProjectLabel,
        collapseProjectLabel,
        rowVariant,
        projectConversationVariant,
        typography?.groupHeaderClassName,
        typography?.itemTitleClassName,
        typography?.unreadItemTitleClassName,
        typography?.draftLabelClassName,
        itemIconBadgeClassName,
        draggingId,
        dragOverId,
        allowedDropGroups,
        handleRowDragStart,
        handleDragEnd,
        handleDragOver,
        handleDragLeave,
        handleDrop,
        isSelectionMode,
        selectedIds,
        onToggleSelected,
        onRowLongPress,
      ],
    );

    /* Patterns 2.0: "No [entities] found" answers a search or a filter;
       "No [entities] yet" is for a list with neither applied. */
    const isNarrowed =
      searchQuery !== '' ||
      activeFilter !== FilterTab.All ||
      activeTypeFilter !== ConversationTypeFilter.All;
    /* A list whose only rows are project trees is not empty. */
    const isListEmpty =
      filteredItems.length === 0 &&
      visibleProjects.length === 0 &&
      !showPinnedPlaceholder;
    const isNoResults = isListEmpty && isNarrowed;
    const isEmpty = isListEmpty && !isNarrowed;
    /* A tab that alone narrows the list has no query to rephrase: the host can
       say what belongs in that tab instead (Shared falls back to
       `sharedEmptyDescription`). */
    const isTabOnlyNarrowed =
      isNoResults &&
      searchQuery === '' &&
      activeTypeFilter === ConversationTypeFilter.All;
    const tabEmptyLabel = isTabOnlyNarrowed
      ? tabEmptyLabels?.[activeFilter]
      : undefined;
    const currentNoResultsLabel = tabEmptyLabel?.label ?? noResultsLabel;
    const fallbackNoResultsDescription =
      activeFilter === FilterTab.Shared && searchQuery === ''
        ? sharedEmptyDescription
        : noResultsDescription;
    const currentNoResultsDescription =
      tabEmptyLabel?.description ?? fallbackNoResultsDescription;

    /*
     * Visible-row reporting. The last rendered range is kept so a change of
     * rows under an unchanged range (filtering, collapsing, new titles) is
     * reported too; the callback ref keeps `handleRowsRendered` stable.
     */
    const isListShown = showContent && !isListEmpty;
    const visibleRangeRef = useRef<{
      startIndex: number;
      stopIndex: number;
    } | null>(null);
    const reportedIdsRef = useRef<string[] | null>(null);
    const onVisibleIdsChangeRef = useRef(onVisibleConversationIdsChange);
    useEffect(() => {
      onVisibleIdsChangeRef.current = onVisibleConversationIdsChange;
    }, [onVisibleConversationIdsChange]);
    const reportVisibleIds = useCallback((ids: string[]) => {
      if (
        reportedIdsRef.current &&
        isSameIdSequence(reportedIdsRef.current, ids)
      ) {
        return;
      }
      reportedIdsRef.current = ids;
      onVisibleIdsChangeRef.current?.(ids);
    }, []);
    const handleRowsRendered = useCallback(
      (visibleRows: { startIndex: number; stopIndex: number }) => {
        visibleRangeRef.current = visibleRows;
        reportVisibleIds(getConversationIdsInRange(virtualRows, visibleRows));
      },
      [virtualRows, reportVisibleIds],
    );
    useEffect(() => {
      if (!isListShown) {
        visibleRangeRef.current = null;
        reportVisibleIds([]);
      } else if (visibleRangeRef.current) {
        reportVisibleIds(
          getConversationIdsInRange(virtualRows, visibleRangeRef.current),
        );
      }
    }, [isListShown, virtualRows, reportVisibleIds]);

    const getStatusMessage = (): string => {
      /* The announcement follows what is on screen: nothing during the show
       * delay, the loading text from the moment the skeleton is drawn until it
       * is gone. A fast load is never announced, and an empty or no-results
       * message is not read while the skeleton still covers it. */
      if (!showContent) return showSkeleton ? loadingLabel : '';
      if (showPinnedSkeleton) return pinnedProjectsLoadingLabel;
      if (isUpdatingTitles) return updatingTitlesLabel;
      if (isEmpty) return emptyLabel;
      if (isNoResults) return currentNoResultsLabel;
      return '';
    };

    const renderContent = () => {
      if (isEmpty)
        return <PanelEmpty label={emptyLabel} description={emptyDescription} />;
      if (isNoResults && searchQuery !== '' && isUpdatingTitles)
        return <PanelEmpty label={updatingTitlesLabel} />;
      if (isNoResults)
        return (
          <PanelNoResults
            label={currentNoResultsLabel}
            description={currentNoResultsDescription}
          />
        );
      return (
        <List<RowRendererData>
          listRef={listRef}
          id={listId}
          role="list"
          style={{ height: '100%' }}
          rowComponent={RowRenderer}
          rowCount={virtualRows.length}
          rowHeight={getRowHeight}
          overscanCount={overscanCount}
          onResize={handleListResize}
          onRowsRendered={handleRowsRendered}
          rowProps={rowProps}
        />
      );
    };

    /* Loading, then the skeleton's minimum display time, defers the empty,
     * no-results and list states: an unloaded list is unknown, not empty. The
     * state that replaces the skeleton fades in as one block while the
     * skeleton fades out over it, so the slot is `relative` and carries no
     * padding of its own (the root's padding stays outside it). */
    const renderBody = () => (
      <div className="relative h-full">
        {showPlaceholder && (
          <SkeletonListRows
            rowCount={SKELETON_ROW_COUNT}
            className={mergeClasses('px-2 py-3', placeholderClassName)}
          />
        )}
        {showContent && (
          <div className={mergeClasses('h-full', contentClassName)}>
            {renderContent()}
          </div>
        )}
      </div>
    );

    return (
      <div
        ref={rootRef}
        id={id}
        style={cssVars}
        onClickCapture={handleClickCapture}
        onPointerDownCapture={handlePointerDownCapture}
        className={mergeClasses(
          'flex-1 overflow-hidden px-3',
          panelStyles.list,
          typography?.fontClassName,
          /* Indicator rows sit flush against the footer; the panel keeps its
             vertical breathing room. */
          rowVariant !== ConversationRowVariant.Indicator && 'py-1',
          className,
          CONVERSATION_PANEL_CLASS.list,
        )}
      >
        <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
          {getStatusMessage()}
        </LiveRegion>
        {renderBody()}
      </div>
    );
  },
);
