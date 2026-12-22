import {
  type ConversationListItemDto,
  type DeploymentItemDto,
} from '@epam/ai-dial-chat-api-client';
import { createDeploymentLookup } from '@epam/ai-dial-chat-hooks/catalog';
import {
  applyActiveScheduledTaskRun,
  applyConversationDraftMarks,
  useActiveConversationSync,
  useConversationDraftIds,
  useConversationLookupMaps,
  useConversationPanelItems,
  useVisibleConversationIdsReporter,
} from '@epam/ai-dial-chat-hooks/conversation';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import { FilterTab } from '@epam/ai-dial-chat-shared';
import {
  ConversationListSection,
  type ConversationItem,
} from '@epam/ai-dial-conversation-panel';
import { DIAL_KIT_ICON_STROKE } from '@epam/ai-dial-ui-kit';
import { IconClockHour3 } from '@tabler/icons-react';
import { memo, useCallback, useMemo, type FC } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { CELEBRATION_HISTORY_CLASS } from '../../constants/celebration';
import { getConversationRoute } from '../../constants/routes';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  ConversationPanelI18nKeys,
} from '../../constants/translation-keys';
import { useFeatureFlag } from '../../context/AppConfigContext';
import { useConversations } from '../../context/ConversationsContext';
import { useDeployments } from '../../context/DeploymentsContext';
import { useResolveCatalogIconUrl } from '../../hooks/catalog/useResolveCatalogIconUrl';
import {
  draftKeyToPanelConversationId,
  useConversationDraftStore,
} from '../../hooks/conversation/useConversationDraftStore';
import { useConversationBulkActions } from '../../hooks/conversation-panel/useConversationBulkActions';
import { useConversationEditDialogs } from '../../hooks/conversation-panel/useConversationEditDialogs';
import { useConversationRowActions } from '../../hooks/conversation-panel/useConversationRowActions';
import { useConversationSharingDialogs } from '../../hooks/conversation-panel/useConversationSharingDialogs';
import { useConversationTransfer } from '../../hooks/conversation-panel/useConversationTransfer';
import { useLanguage } from '../../hooks/language/useLanguage';
import { usePinnedProjectsPanel } from '../../hooks/projects/usePinnedProjectsPanel';
import { useDeleteConfirmationLabels } from '../../hooks/useDeleteConfirmationLabels';
import { useUiFeature } from '../../hooks/useUiFeature';
import { groupScheduledTaskConversations } from '../../utils/collapse-scheduled-task-conversations';
import { createConversationDisplayItemCache } from '../../utils/conversation-draft-marks';
import {
  conversationIdsMatch,
  toPanelConversationId,
} from '../../utils/conversation-id-match';
import { resolveLocalizedText } from '../../utils/locale';
import ConversationPanelMenu from './ConversationPanelMenu';
import ConversationPanelOverlays from './ConversationPanelOverlays';

/*
 * A scheduled-task conversation always shows the Scheduled tasks glyph in a
 * tinted tile instead of its deployment avatar. One shared element keeps the
 * panel items' memoised output stable.
 */
const SCHEDULED_TASK_ICON = (
  <span
    className="flex size-6 items-center justify-center rounded-lg bg-blue p-1 text-blue"
    aria-hidden
  >
    <IconClockHour3 size={16} stroke={DIAL_KIT_ICON_STROKE} />
  </span>
);
const isScheduledTaskConversation = (item: ConversationListItemDto) =>
  item.isScheduledTask;

interface ConversationPanelViewProps {
  activeConversationId?: string;
  onSelectConversation: (id: string) => void;
  /* Opens an app route from the sidebar, e.g. a pinned project's chat; must be stable. */
  onOpenRoute: (path: string) => void;
  requestedFilter?: FilterTab;
  onRequestedFilterChange?: () => void;
  onActiveFilterChange?: (tab: FilterTab) => void;
  onDuplicateReadonly?: () => void;
  /* False while the desktop sidebar is collapsed or the mobile drawer is closed. */
  isVisible?: boolean;
}

const ConversationPanelView: FC<ConversationPanelViewProps> = ({
  activeConversationId,
  onSelectConversation,
  onOpenRoute,
  requestedFilter,
  onRequestedFilterChange,
  onActiveFilterChange,
  onDuplicateReadonly,
  isVisible = true,
}) => {
  const { t } = useTranslation();
  const deleteConfirmationLabels = useDeleteConfirmationLabels();
  const { language } = useLanguage();
  const isConversationsSectionEnabled = useUiFeature(
    OverlayFeature.ConversationsSection,
  );
  const isConversationsSharingEnabled = useUiFeature(
    OverlayFeature.ConversationsSharing,
  );
  const isConversationsPublishingEnabled = useUiFeature(
    OverlayFeature.ConversationsPublishing,
  );
  const isScheduledTasksEnabled = useFeatureFlag('scheduledTasksEnabled');
  const isConversationsFilterHidden = useUiFeature(
    OverlayFeature.HideConversationsFilter,
  );
  const isConversationExportHidden = useUiFeature(
    OverlayFeature.HideConversationExport,
  );
  const isConversationImportHidden = useUiFeature(
    OverlayFeature.HideConversationImport,
  );
  const {
    conversations: items,
    isLoading,
    isUpdatingTitles,
    markConversationViewed,
    refreshConversations,
    setVisibleConversationIds,
  } = useConversations();
  const transfer = useConversationTransfer();
  const { exportSingle, exportSelected, handleExportAll, handleImportClick } =
    transfer;

  const {
    items: deployments,
    isLoading: isDeploymentsLoading,
    selectedItemId,
  } = useDeployments();

  /* Menu lookups run for every visible row after recipient/history updates.
     Normalize the deployment list once instead of scanning it per candidate. */
  const findDeployment = useMemo(
    () => createDeploymentLookup(deployments),
    [deployments],
  );

  /*
   * Only scheduled runs are marked viewed from here. The sync fires on every
   * re-entry into a chat, and the panel cannot tell whether the chat is still
   * generating: writing the id to the viewed ids mid-stream would hide the dot
   * for good. The conversation page marks regular chats once no generation is
   * running.
   */
  const panelActiveConversationId = useActiveConversationSync({
    activeConversationId,
    items,
    refreshConversations,
    markConversationViewed,
    conversationIdsMatch,
    toPanelConversationId,
    shouldMarkViewed: isScheduledTaskConversation,
  });
  const {
    pinnedProjects,
    activeConversationId: activeProjectConversationId,
    actionOverlay: pinnedProjectActionOverlay,
  } = usePinnedProjectsPanel(onOpenRoute);

  const editDialogs = useConversationEditDialogs({
    items,
    panelActiveConversationId,
  });
  const { openDeleteDialog, openRenameDialog } = editDialogs;
  const sharingDialogs = useConversationSharingDialogs({
    items,
    panelActiveConversationId,
  });
  const {
    openUnshareDialog,
    openRevokeDialog,
    openUnpublishDialog,
    setPendingShareConversationPath,
    setPendingPublishConversation,
    requestRecipientsCount,
    getRecipientsCount,
    requestPublishHistory,
    getPublishHistory,
  } = sharingDialogs;

  /** Map panel id → context id for reverse lookup */
  const { toContextId, getRawItem } = useConversationLookupMaps({
    items,
    toPanelConversationId,
  });

  const unreadIndicatorLabel = t(
    ConversationPanelI18nKeys.UnreadIndicatorLabel,
  );

  const resolveCatalogIconUrl = useResolveCatalogIconUrl();
  const resolveIconUrl = useCallback(
    (deployment: DeploymentItemDto | undefined) =>
      deployment?.iconUrl
        ? resolveCatalogIconUrl(deployment.iconUrl)
        : undefined,
    [resolveCatalogIconUrl],
  );

  const resolveIconTooltip = useCallback(
    (deployment: DeploymentItemDto | undefined, fallback: string) =>
      deployment
        ? resolveLocalizedText(deployment.displayName, language)
        : fallback || undefined,
    [language],
  );

  /*
   * Rows carry panel ids, which are already decoded once. A route is built
   * from the listed (encoded) id instead: building it from the panel id would
   * decode a name that literally contains `%25` or `%2F` a second time, and
   * the page would then request a different, missing conversation.
   */
  const toRouteConversationId = useCallback(
    (panelId: string) => toContextId(panelId) ?? panelId,
    [toContextId],
  );
  const resolveHref = useCallback(
    (id: string) => getConversationRoute(toRouteConversationId(id)),
    [toRouteConversationId],
  );
  const handleSelectConversation = useCallback(
    (id: string) => onSelectConversation(toRouteConversationId(id)),
    [onSelectConversation, toRouteConversationId],
  );

  const resolveTaskPresentation = useCallback(
    (item: ConversationListItemDto) =>
      item.isScheduledTask
        ? { leadingIcon: SCHEDULED_TASK_ICON, isUnread: item.isUnread ?? false }
        : undefined,
    [],
  );

  /*
   * The panel shows one row per scheduled task. This is a display derivation
   * only: every other consumer (active-conversation sync, task banner, History
   * unread marks) keeps reading the full `items` list from the context.
   */
  const scheduledTaskGrouping = useMemo(
    () => groupScheduledTaskConversations(items, { conversationIdsMatch }),
    [items],
  );
  /* Keeps the grouping's own array unless an older run is open, so most
     navigations leave the panel list — and every row — untouched. */
  const panelItems = useMemo(
    () =>
      applyActiveScheduledTaskRun(scheduledTaskGrouping, activeConversationId),
    [scheduledTaskGrouping, activeConversationId],
  );

  /* Viewport priority for title enrichment. */
  const handleVisibleConversationIdsChange = useVisibleConversationIdsReporter({
    items: panelItems,
    isVisible,
    toPanelConversationId,
    setVisibleConversationIds,
  });

  const conversations = useConversationPanelItems({
    items: panelItems,
    deployments,
    isDeploymentsLoading,
    toPanelConversationId,
    resolveIconUrl,
    resolveIconTooltip,
    resolveHref,
    resolveTaskPresentation,
  });
  const draftStore = useConversationDraftStore();
  const draftIds = useConversationDraftIds(draftStore);
  const reuseDisplayItem = useMemo(
    () => createConversationDisplayItemCache(),
    [],
  );
  const markedConversations = useMemo<ConversationItem[]>(() => {
    const marked = applyConversationDraftMarks(conversations, draftIds, {
      toPanelConversationId: draftKeyToPanelConversationId,
      activeConversationId: panelActiveConversationId,
    });
    if (marked === conversations) return conversations;
    /* A draft change or navigation must not recreate unrelated marked rows. */
    return marked.map((item, index) => {
      const original = conversations[index];
      if (item === original) return item;
      return reuseDisplayItem(original, item);
    });
  }, [conversations, draftIds, panelActiveConversationId, reuseDisplayItem]);

  /*
   * The open chat is never shown as unread: watching a chat that is generating
   * must not flash a dot, and the dot appears the moment the user navigates
   * away. A display rule only — the list keeps the chat unread, so leaving
   * mid-stream needs no extra state. Keeps the mapped array while the open row
   * carries no dot, so most navigations leave every row untouched.
   */
  const displayedConversations = useMemo(() => {
    const unreadActiveIndex = panelActiveConversationId
      ? markedConversations.findIndex(
          (c) => c.id === panelActiveConversationId && c.isUnread,
        )
      : -1;
    if (unreadActiveIndex === -1) return markedConversations;
    const next = markedConversations.slice();
    const activeItem = next[unreadActiveIndex];
    next[unreadActiveIndex] = reuseDisplayItem(activeItem, {
      ...activeItem,
      isUnread: false,
    });
    return next;
  }, [markedConversations, panelActiveConversationId, reuseDisplayItem]);

  const filterLabels = useMemo(
    () => ({
      all: t(ConversationPanelI18nKeys.FilterAll),
      myChats: t(ConversationPanelI18nKeys.MyChatsSection),
      shared: t(ConversationPanelI18nKeys.FilterShared),
      organization: t(BasicI18nKeys.Organization),
      personal: t(ConversationPanelI18nKeys.FilterPersonal),
      type: t(ConversationPanelI18nKeys.FilterType),
      origin: t(ConversationPanelI18nKeys.FilterOrigin),
      chat: t(ConversationPanelI18nKeys.FilterChat),
      task: t(ConversationPanelI18nKeys.FilterTask),
      groupAriaLabel: t(ConversationPanelI18nKeys.FilterGroupAriaLabel),
    }),
    [t],
  );

  const groupLabels = useMemo(
    () => ({
      pinned: t(ConversationPanelI18nKeys.PinnedSection),
      myChats: t(ConversationPanelI18nKeys.MyChatsSection),
      shared: t(ConversationPanelI18nKeys.FilterShared),
      organization: t(BasicI18nKeys.Organization),
    }),
    [t],
  );

  const {
    isSelectionMode,
    initialSelectedIds,
    enterSelectionMode,
    handleSelectionModeChange,
    selectionActions,
    bulkDelete,
  } = useConversationBulkActions({
    panelActiveConversationId,
    toContextId,
    getRawItem,
    isConversationExportHidden,
    exportSelected,
  });

  const {
    rowActionsTriggerRef,
    handleMoveConversation,
    handleActionMenuOpen,
    getActions,
  } = useConversationRowActions({
    panelActiveConversationId,
    conversations,
    toContextId,
    getRawItem,
    findDeployment,
    selectedItemId,
    isConversationsSharingEnabled,
    isConversationsPublishingEnabled,
    isConversationExportHidden,
    onDuplicateReadonly,
    enterSelectionMode,
    exportSingle,
    openDeleteDialog,
    openRenameDialog,
    openUnshareDialog,
    openRevokeDialog,
    openUnpublishDialog,
    setPendingShareConversationPath,
    setPendingPublishConversation,
    requestRecipientsCount,
    getRecipientsCount,
    requestPublishHistory,
    getPublishHistory,
  });

  const handleActiveFilterChange = useCallback(
    (tab: FilterTab) => {
      onRequestedFilterChange?.();
      onActiveFilterChange?.(tab);
    },
    [onRequestedFilterChange, onActiveFilterChange],
  );

  /* The header entry picks nothing; the menu would otherwise hand its click event over as an id. */
  const handleEnterSelectionMode = useCallback(
    () => enterSelectionMode(),
    [enterSelectionMode],
  );

  const panelHeaderActions = useMemo(
    () => (
      <ConversationPanelMenu
        activeConversationId={activeConversationId}
        onSelect={handleEnterSelectionMode}
        isSelectDisabled={isLoading || displayedConversations.length === 0}
        onExportAll={isConversationExportHidden ? undefined : handleExportAll}
        onImport={isConversationImportHidden ? undefined : handleImportClick}
      />
    ),
    [
      activeConversationId,
      handleEnterSelectionMode,
      isLoading,
      displayedConversations.length,
      isConversationExportHidden,
      isConversationImportHidden,
      handleExportAll,
      handleImportClick,
    ],
  );

  /* Stable, so the memoised section is not re-rendered with every view render. */
  const sectionLabels = useMemo(
    () => ({
      title: t(ConversationPanelI18nKeys.ChatsAndTasks),
      searchOpenLabel: t(ConversationPanelI18nKeys.SearchOpen),
      searchCloseLabel: t(ConversationPanelI18nKeys.SearchClose),
      searchPlaceholder: t(BasicI18nKeys.SearchPlaceholder),
      filterLabels,
      filterActiveLabel: t(ConversationPanelI18nKeys.FilterApplied),
      emptyLabel: t(ConversationPanelI18nKeys.Empty),
      emptyDescription: t(ConversationPanelI18nKeys.EmptyDescription),
      noResultsLabel: t(ConversationPanelI18nKeys.NoResults),
      loadingLabel: t(ConversationPanelI18nKeys.Loading),
      pinnedProjectsLoadingLabel: t(
        ConversationPanelI18nKeys.PinnedProjectsLoading,
      ),
      updatingTitlesLabel: t(ConversationPanelI18nKeys.UpdatingTitles),
      noResultsDescription: t(BasicI18nKeys.NoResultsDescription),
      tabEmptyLabels: {
        [FilterTab.MyChats]: {
          label: t(ConversationPanelI18nKeys.MyChatsEmpty),
          description: t(ConversationPanelI18nKeys.EmptyDescription),
        },
        [FilterTab.Shared]: {
          label: t(ConversationPanelI18nKeys.SharedEmpty),
          description: t(ConversationPanelI18nKeys.SharedEmptyDescription),
        },
        [FilterTab.Organization]: {
          label: t(ConversationPanelI18nKeys.OrganizationEmpty),
          description: t(
            ConversationPanelI18nKeys.OrganizationEmptyDescription,
          ),
        },
      },
      groupLabels,
      actionsLabel: t(ButtonsI18nKeys.MoreActions),
      unreadIndicatorLabel,
      draftLabel: t(ConversationPanelI18nKeys.DraftLabel),
      seeAllLabel: t(ConversationPanelI18nKeys.SeeAll),
      seeAllAriaLabel: (name: string) =>
        t(ConversationPanelI18nKeys.SeeAllProjectChats, { name }),
      expandProjectLabel: t(ConversationPanelI18nKeys.ExpandProject),
      collapseProjectLabel: t(ConversationPanelI18nKeys.CollapseProject),
      selectAllLabel: t(ConversationPanelI18nKeys.SelectionSelectAll),
      selectedCountLabel: (count: number) =>
        t(ConversationPanelI18nKeys.SelectionSelectedCount, { count }),
      exitSelectionLabel: t(ConversationPanelI18nKeys.SelectionExit),
      selectionActionsLabel: t(ConversationPanelI18nKeys.SelectionActionsLabel),
      moreSelectionActionsLabel: t(ButtonsI18nKeys.MoreActions),
      selectionActionUnavailableLabel: t(
        ConversationPanelI18nKeys.SelectionUnavailable,
      ),
    }),
    [t, filterLabels, groupLabels, unreadIndicatorLabel],
  );

  const sidebarBlock = (
    <ConversationListSection
      conversations={displayedConversations}
      /* Only the conversations hold the list; the pinned project trees hold
         just the Pinned section, through `pinnedProjects.isLoading`. */
      isLoading={isLoading}
      isUpdatingTitles={isUpdatingTitles}
      preserveActiveSearchResult
      activeConversationId={
        activeProjectConversationId ?? panelActiveConversationId
      }
      requestedFilter={requestedFilter}
      isFilterHidden={isConversationsFilterHidden}
      isTypeFilterHidden={!isScheduledTasksEnabled}
      labels={sectionLabels}
      headerActions={panelHeaderActions}
      isSelectionMode={isSelectionMode}
      initialSelectedIds={initialSelectedIds}
      onSelectionModeChange={handleSelectionModeChange}
      selectionActions={selectionActions}
      onSelectConversation={handleSelectConversation}
      onFilterChange={handleActiveFilterChange}
      getActions={getActions}
      onActionMenuOpen={handleActionMenuOpen}
      onMoveConversation={handleMoveConversation}
      onVisibleConversationIdsChange={handleVisibleConversationIdsChange}
      pinnedProjects={pinnedProjects}
      listClassName={CELEBRATION_HISTORY_CLASS}
    />
  );

  return (
    <>
      {isConversationsSectionEnabled && sidebarBlock}
      {createPortal(
        <ConversationPanelOverlays
          transfer={transfer}
          editDialogs={editDialogs}
          bulkDelete={bulkDelete}
          sharingDialogs={sharingDialogs}
          deleteConfirmationLabels={deleteConfirmationLabels}
          pinnedProjectActionOverlay={pinnedProjectActionOverlay}
          rowActionsTriggerRef={rowActionsTriggerRef}
          isConversationsSharingEnabled={isConversationsSharingEnabled}
          isConversationsPublishingEnabled={isConversationsPublishingEnabled}
        />,
        document.body,
      )}
    </>
  );
};

export default memo(ConversationPanelView);
