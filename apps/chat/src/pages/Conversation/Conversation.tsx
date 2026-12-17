import {
  ConversationErrorCode,
  type ConversationResponseDto,
} from '@epam/ai-dial-chat-api-client';
import { findDeploymentByIdOrReference } from '@epam/ai-dial-chat-hooks/catalog';
import {
  getConversationPath,
  useConversationStream,
  useOrchestratorModelPicker,
  useToolsMenu,
} from '@epam/ai-dial-chat-hooks/conversation';
import { ActiveScheduledTaskStatus } from '@epam/ai-dial-chat-hooks/scheduled-tasks';
import { getApiErrorDetails } from '@epam/ai-dial-chat-hooks/utils';
import {
  MessageRating,
  type Conversation,
  type Message,
} from '@epam/ai-dial-chat-shared';
import { ConversationStartTimestamp } from '@epam/ai-dial-conversation-messages';
import {
  ConfirmationPopup,
  ConfirmationPopupVariant,
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  mergeClasses,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import { IconTelescope } from '@tabler/icons-react';
import { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import ConversationView from '../../components/ConversationView/ConversationView';
import ConversationViewSkeleton from '../../components/ConversationView/ConversationViewSkeleton';
import NegativeFeedbackModal from '../../components/ConversationView/Rate/NegativeFeedbackModal';
import CustomViewerFrame from '../../components/CustomViewer/CustomViewerFrame';
import ScheduledTaskConversationBanner from '../../components/ScheduledTaskConversationBanner/ScheduledTaskConversationBanner';
import { getRouteConversationId } from '../../constants/routes';
import {
  ButtonsI18nKeys,
  ChatI18nKeys,
  ConversationI18nKeys,
  ConversationPanelI18nKeys,
  RateI18nKeys,
  ToolsI18nKeys,
} from '../../constants/translation-keys';
import { useActiveScheduledTask } from '../../context/ActiveScheduledTaskContext';
import { useUser } from '../../context/auth/UserContext';
import { useClientChannel } from '../../context/ClientChannelContext';
import { useConversationDataSource } from '../../context/ConversationDataSourceContext';
import { useConversations } from '../../context/ConversationsContext';
import { useDeployments } from '../../context/DeploymentsContext';
import { useGeneration } from '../../context/GenerationContext';
import { useNotification } from '../../context/NotificationContext';
import { useOptionalOverlay } from '../../context/overlay/OverlayContext';
import { useNotifyBudgetsAfterGeneration } from '../../hooks/budgets/useNotifyBudgetsAfterGeneration';
import { logConversationStreamError } from '../../hooks/conversation/conversation-stream-transport';
import { useActiveConversationBridge } from '../../hooks/conversation/useActiveConversationBridge';
import { useAudioTranscription } from '../../hooks/conversation/useAudioTranscription';
import { useConversationDisplayNameWatch } from '../../hooks/conversation/useConversationDisplayNameWatch';
import { useConversationHandlers } from '../../hooks/conversation/useConversationHandlers';
import { useConversationLoader } from '../../hooks/conversation/useConversationLoader';
import { useCustomFieldsToolSync } from '../../hooks/conversation/useCustomFieldsToolSync';
import { useMarkOpenChatViewed } from '../../hooks/conversation/useMarkOpenChatViewed';
import { useOrchestratorModelSync } from '../../hooks/conversation/useOrchestratorModelSync';
import { useOverlayConversationLoadedNotice } from '../../hooks/conversation/useOverlayConversationLoadedNotice';
import { usePendingComposerInput } from '../../hooks/conversation/usePendingComposerInput';
import { useSourcesSidebarConversationSync } from '../../hooks/conversation/useSourcesSidebarConversationSync';
import { useVisualizerMessageSendHandler } from '../../hooks/conversation/useVisualizerMessageSendHandler';
import { useCustomViewer } from '../../hooks/custom-viewer/useCustomViewer';
import { useLanguage } from '../../hooks/language/useLanguage';
import { useDeploymentChangeEffect } from '../../hooks/useDeploymentChangeEffect';
import { ROUTES } from '../../types/routes';
import { buildNetworkUploadErrorNotification } from '../../utils/attachment-network-error-notification';
import { conversationIdsMatch } from '../../utils/conversation-id-match';

interface Props {
  onDuplicateReadonly?: () => void;
  /** The conversation to show; defaults to the `/conversations/*` route splat. */
  conversationId?: string;
  /**
   * The host is still resolving what the conversation needs (the project of a
   * project chat). Until it is `false` the page loads nothing and shows its
   * loading skeleton, so the host and the page share one loading indicator.
   */
  isHostLoading?: boolean;
}

export const ConversationPage: FC<Props> = ({
  onDuplicateReadonly,
  conversationId: conversationIdProp,
  isHostLoading = false,
}) => {
  const { state, pathname, search } = useLocation();
  /* Encoded like a list id; the router splat would decode it and turn %2F into /. */
  const routeConversationId = useMemo(
    () => getRouteConversationId(pathname) ?? undefined,
    [pathname],
  );
  const conversationId = isHostLoading
    ? undefined
    : (conversationIdProp ?? routeConversationId);
  const prefetchedConversation =
    (state as { conversation?: Conversation } | null)?.conversation ?? null;
  const prefetchedDeploymentId = (state as { deploymentId?: string } | null)
    ?.deploymentId;
  const prefetchedOrchestratorModelId = (
    state as { orchestratorModelId?: string } | null
  )?.orchestratorModelId;
  const initialOrchestratorModelSelection = useMemo(() => {
    if (!prefetchedDeploymentId || !prefetchedOrchestratorModelId) {
      return undefined;
    }
    return {
      itemId: prefetchedDeploymentId,
      modelId: prefetchedOrchestratorModelId,
    };
  }, [prefetchedDeploymentId, prefetchedOrchestratorModelId]);
  const [conversation, setConversation] = useState<Conversation | null>(
    prefetchedConversation,
  );
  const [isFetching, setIsFetching] = useState(
    !prefetchedConversation && !!conversationId,
  );
  /*
   * The route id the shown conversation was applied for. `isFetching` only turns
   * true inside the load effect, so in the first commit after the route changes
   * the previous conversation is still shown with `isFetching` false: this id
   * tells that commit apart from a conversation that belongs to the route.
   */
  const [loadedConversationId, setLoadedConversationId] = useState(
    prefetchedConversation ? conversationId : undefined,
  );
  /*
   * Id of the conversation this page instance just created (it arrived with
   * router `state.conversation` from the first send). Captured here rather
   * than read from `useLocation().state` because the page clears that state
   * right after mount; re-derived whenever `conversationId` changes, so leaving
   * and returning to the conversation shows its start label again.
   */
  const [createdHereId, setCreatedHereId] = useState<string | null>(
    prefetchedConversation ? (conversationId ?? null) : null,
  );
  /*
   * A failed duplicate belongs to the conversation it was attempted on. The page
   * instance is reused across conversations, so the error is cleared when the
   * route moves on ([#9893](https://github.com/epam/ai-dial-chat/issues/9893)).
   */
  const [duplicateError, setDuplicateError] = useState<string | null>(null);
  const [trackedConversationId, setTrackedConversationId] =
    useState(conversationId);
  if (trackedConversationId !== conversationId) {
    setTrackedConversationId(conversationId);
    setCreatedHereId(prefetchedConversation ? (conversationId ?? null) : null);
    setDuplicateError(null);
  }
  // Read by async handlers to tell whether the user has moved on.
  const currentConversationIdRef = useRef(conversationId);
  useEffect(() => {
    currentConversationIdRef.current = conversationId;
  }, [conversationId]);
  const conversationRef = useRef<Conversation | null>(null);
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { language } = useLanguage();
  const {
    items: deployments,
    restoreSelectedItemId,
    selectedItemId: currentSelectedItemId,
    selectedDeploymentConfiguration,
    isLoading: isDeploymentsLoading,
    schemas,
  } = useDeployments();
  const {
    toolsMenuItems,
    onToolToggle,
    toolConfigurationValue,
    restoreToolConfiguration,
  } = useToolsMenu({
    selectedItemId: currentSelectedItemId,
    selectedDeploymentConfiguration,
    toolIcon: (
      <IconTelescope
        size={DIAL_ICON_SIZE.SM}
        aria-hidden
        stroke={DIAL_KIT_ICON_STROKE}
      />
    ),
  });
  const {
    orchestratorModelOptions,
    selectedOrchestratorModelId,
    onOrchestratorModelChange,
    orchestratorModelConfigurationValue,
    restoreOrchestratorModelSelection,
    presetOrchestratorModelSelection,
  } = useOrchestratorModelPicker({
    selectedItemId: currentSelectedItemId,
    selectedDeploymentConfiguration,
    initialSelection: initialOrchestratorModelSelection,
  });
  /*
   * `toolsMenuItems` is a new array on every render (the inline `toolIcon`
   * is part of its memo), so the ids are memoised by value instead.
   */
  const toolIdsSignature = JSON.stringify(toolsMenuItems.map(({ id }) => id));
  const toolIds = useMemo(
    (): string[] => JSON.parse(toolIdsSignature),
    [toolIdsSignature],
  );
  const { user } = useUser();
  const bucket = user?.bucket ?? '';
  const { status: activeScheduledTaskStatus } = useActiveScheduledTask();
  const { conversations, duplicateConversation } = useConversations();
  /* Loads, saves, routing, read-only and list side effects; a project chat provides its own. */
  const {
    transport,
    getConversation: apiGetConversation,
    saveConversation,
    handlersApi,
    watchTitle: watchForDisplayNameUpdate,
    getConversationRoute,
    getExitRoute,
    isReadOnly: isConversationReadOnly,
    listSync,
    canDuplicate,
    notFoundMessageKey,
  } = useConversationDataSource();
  const {
    updateTitle: updateConversationTitle,
    bumpActivity: bumpConversationActivity,
    markUnread: markConversationUnread,
    markViewed: markConversationViewed,
    remove: removeConversationFromList,
    refresh: refreshConversations,
  } = listSync;
  const overlay = useOptionalOverlay();

  const {
    isAudioMessageSupported,
    isVoiceRecordingSupported,
    handleTranscribeAudio,
  } = useAudioTranscription({
    selectedDeploymentId: currentSelectedItemId,
  });

  const { showSuccessNotification, showErrorNotification } = useNotification();

  const handleNetworkUploadError = useCallback(
    (filenames: string[]) => {
      showErrorNotification({
        ...buildNetworkUploadErrorNotification(filenames, t),
      });
    },
    [showErrorNotification, t],
  );

  const [pendingDislikeMessageIndex, setPendingDislikeMessageIndex] = useState<
    number | null
  >(null);

  const isReadOnly = useMemo(
    () => !!conversationId && isConversationReadOnly(conversationId),
    [conversationId, isConversationReadOnly],
  );

  const handleConversationChange = useCallback(
    (updated: Conversation) => {
      setConversation(updated);
      conversationRef.current = updated;
      if (conversationId) {
        void saveConversation(
          getConversationPath(conversationId),
          updated as ConversationResponseDto,
        );
      }
    },
    // conversationRef is a stable ref — intentionally omitted from deps

    [conversationId, saveConversation],
  );

  /* A copy would hand the operator-hidden model a fresh conversation, so a chat
     whose model was hidden via HIDDEN_ENTITY_TAGS can't be duplicated
     ([#9183](https://github.com/epam/ai-dial-chat/issues/9183)). */
  const conversationModelId =
    conversation?.assistantModelId || conversation?.model.id;
  const { viewer: customViewer, isResolving: isCustomViewerResolving } =
    useCustomViewer(conversationModelId);
  const isConversationModelHidden = useMemo(
    () =>
      !!conversationModelId &&
      !!findDeploymentByIdOrReference(deployments, conversationModelId)
        ?.isHidden,
    [deployments, conversationModelId],
  );

  const handleDuplicateConversation = useCallback(async () => {
    if (!conversationId || isConversationModelHidden) return;
    setDuplicateError(null);
    try {
      const newPath = await duplicateConversation(conversationId);
      if (isReadOnly) onDuplicateReadonly?.();
      navigate(getConversationRoute(newPath));
    } catch (error) {
      const { code } = await getApiErrorDetails(error);
      // The user opened another conversation while the request was in flight.
      if (currentConversationIdRef.current !== conversationId) return;
      setDuplicateError(
        t(
          code === ConversationErrorCode.ConversationDuplicateModelHidden
            ? ConversationPanelI18nKeys.DuplicateUnavailableModel
            : ConversationPanelI18nKeys.DuplicateError,
        ),
      );
    }
  }, [
    conversationId,
    isConversationModelHidden,
    isReadOnly,
    onDuplicateReadonly,
    duplicateConversation,
    getConversationRoute,
    navigate,
    t,
  ]);

  useSourcesSidebarConversationSync({ conversation });

  const restoreToolsForLoadedConversation = useCustomFieldsToolSync({
    conversationId,
    conversation,
    toolIds,
    restoreToolConfiguration,
  });

  const restoreOrchestratorModelForLoadedConversation =
    useOrchestratorModelSync({ restoreOrchestratorModelSelection });

  const addStatusMessage = useCallback(
    (msg: Message) => {
      if (!conversationId) return;
      const conversationPath = getConversationPath(conversationId);
      setConversation((prev) => {
        if (!prev) return prev;
        const next = { ...prev, messages: [...prev.messages, msg] };
        conversationRef.current = next;
        saveConversation(
          conversationPath,
          next as ConversationResponseDto,
        ).catch(() => {
          // status message remains in local state even if persist fails
        });
        return next;
      });
    },
    [conversationId, saveConversation],
  );

  const isConversationLoaded =
    !isFetching && !!conversation && !isDeploymentsLoading;
  useDeploymentChangeEffect(
    conversationId,
    addStatusMessage,
    isConversationLoaded,
  );

  const { getGeneration, startGeneration, completeGeneration } =
    useGeneration();
  const {
    channelId,
    ensureConnected,
    waitForChannel,
    notifyGenerationSettled,
  } = useClientChannel();
  const channel = useMemo(
    () => ({
      channelId,
      ensureConnected,
      waitForChannel,
      notifyGenerationSettled,
    }),
    [channelId, ensureConnected, waitForChannel, notifyGenerationSettled],
  );
  const handleStopError = useCallback(() => {
    showErrorNotification({
      message: t(ChatI18nKeys.StreamError),
    });
  }, [showErrorNotification, t]);

  const {
    startStream: startConversationStream,
    handleStop,
    resumeIfAwaitingGeneration,
    restoreBufferedGeneration,
    isStreaming,
    canStopStreaming,
    hasConversationReloadError,
    isReloadingConversation,
    retryConversationReload,
  } = useConversationStream({
    conversationId,
    state: { setConversation, conversationRef },
    transport,
    generation: { startGeneration, completeGeneration },
    channel,
    overlay,
    onStopError: handleStopError,
    generationConflictMessage: t(ChatI18nKeys.GenerationConflict),
    deploymentUnavailableMessage: t(ChatI18nKeys.DeploymentUnavailable),
    generationPersistenceErrorMessage: t(
      ChatI18nKeys.GenerationPersistenceError,
    ),
    generationInterruptedMessage: t(ChatI18nKeys.GenerationInterrupted),
    onStreamError: logConversationStreamError,
    /* One commit per frame while a reply streams, not one per network read. */
    batchChunksPerFrame: true,
  });

  /*
   * Every generation this page can launch — send, regenerate, edit and the
   * auto-continue on load — funnels through startStream, so bumping the
   * sidebar entry here reorders the list by latest activity right away
   * instead of leaving it stale until the next full re-fetch. The chat is also
   * unseen from here on: the answer is still to come, so leaving mid-stream
   * must show the unread dot without waiting for a list refresh.
   */
  const startStream = useCallback<typeof startConversationStream>(
    (streamedConversationId, ...rest) => {
      bumpConversationActivity(streamedConversationId);
      markConversationUnread(streamedConversationId);
      startConversationStream(streamedConversationId, ...rest);
    },
    [bumpConversationActivity, markConversationUnread, startConversationStream],
  );

  /*
   * The shown conversation has finished loading for this route. `isFetching`
   * alone is not enough: the first commit after a route switch still shows the
   * previous conversation with `isFetching` false, so the hooks that act on
   * "this route's conversation is loaded" share this one check.
   */
  const isOpenConversationLoaded =
    !isFetching && !!conversation && loadedConversationId === conversationId;

  useNotifyBudgetsAfterGeneration(isStreaming);

  useMarkOpenChatViewed({
    conversationId,
    conversations,
    shouldMarkOpenChatViewed: listSync.shouldMarkOpenChatViewed,
    isOpenConversationLoaded,
    isStreaming,
    hasConversationReloadError,
    markConversationViewed,
  });

  useConversationDisplayNameWatch({
    conversationId,
    conversation,
    isOpenConversationLoaded,
    watchForDisplayNameUpdate,
    setConversation,
    conversationRef,
  });

  useConversationLoader({
    conversationId,
    prefetchedConversation,
    prefetchedDeploymentId,
    prefetchedOrchestratorModelId,
    pathname,
    search,
    navigate,
    t,
    showErrorNotification,
    getConversation: apiGetConversation,
    getExitRoute,
    notFoundMessageKey,
    updateConversationTitle,
    removeConversationFromList,
    restoreSelectedItemId,
    deployments,
    schemas,
    startStream,
    resumeIfAwaitingGeneration,
    restoreBufferedGeneration,
    getGeneration,
    restoreToolsForLoadedConversation,
    restoreOrchestratorModelForLoadedConversation,
    setConversation,
    setIsFetching,
    setLoadedConversationId,
    conversationRef,
  });

  const resolveModelId = useCallback(
    () => currentSelectedItemId ?? conversation?.model.id ?? '',
    [currentSelectedItemId, conversation?.model.id],
  );

  const handleConversationDeleted = useCallback(() => {
    if (conversationId) removeConversationFromList(conversationId);
    navigate(getExitRoute());
  }, [conversationId, getExitRoute, navigate, removeConversationFromList]);

  const {
    handleSend,
    handleUploadAttachment,
    handleRegenerateMessage,
    handleDeleteMessage,
    handleConfirmDelete,
    handleRateMessage,
    handleButtonSelect,
    handleConfirmStarter,
    handleStartEdit,
    handleCancelEdit,
    handleEditMessage,
    editingMessageIndexes,
    pendingDeleteIndex,
    setPendingDeleteIndex,
    pendingStarterContext,
    setPendingStarterContext,
  } = useConversationHandlers({
    conversation,
    conversationId,
    bucket,
    isStreaming,
    startStream,
    state: { setConversation, conversationRef },
    conversationsApi: handlersApi,
    resolveModelId,
    onConversationDeleted: handleConversationDeleted,
    showNetworkError: handleNetworkUploadError,
    toolConfigurationValue: {
      ...toolConfigurationValue,
      ...orchestratorModelConfigurationValue,
    },
  });

  useOverlayConversationLoadedNotice({
    overlay,
    isOpenConversationLoaded,
    conversationId,
  });

  /*
   * The route's conversation cannot be shown yet: the host is still resolving,
   * the conversation is loading (the first commit after a route switch still
   * holds the previous one, hence the loaded check rather than `isFetching`),
   * or its model's Custom Viewer is not resolved, so it is not known whether
   * the chat or the viewer takes the page.
   */
  const isConversationLoading =
    isHostLoading ||
    (!!conversationId && !isOpenConversationLoaded) ||
    (!!conversation && isCustomViewerResolving);
  const {
    showPlaceholder,
    showSkeleton,
    placeholderClassName,
    showContent,
    contentClassName,
  } = useSkeletonTiming(isConversationLoading, { crossfade: true });

  const isConversationViewShown =
    showContent && !!conversation && !customViewer;
  const {
    pendingInputContent,
    pendingInputInsertion,
    handleSetPendingInputContent,
    handleInsertText,
  } = usePendingComposerInput({ isConversationViewShown });

  const handleVisualizerSendMessage = useVisualizerMessageSendHandler({
    conversationId,
    isStreaming,
    isReadOnly,
    handleSend,
  });

  useActiveConversationBridge({
    conversation,
    conversationId,
    conversationRef,
    setConversation,
    handleSend,
    setOverlayInputContent: handleSetPendingInputContent,
  });

  const handleLike = useCallback(
    async (messageIndex: number, rating: MessageRating | null) => {
      const success = await handleRateMessage(messageIndex, rating);
      if (success && rating === MessageRating.Like) {
        showSuccessNotification({
          title: t(RateI18nKeys.LikeToastTitle),
          message: t(RateI18nKeys.LikeToastDescription),
        });
      }
    },
    [handleRateMessage, showSuccessNotification, t],
  );

  const handleOpenDislikeModal = useCallback((messageIndex: number) => {
    setPendingDislikeMessageIndex(messageIndex);
  }, []);

  const handleDislikeSubmit = useCallback(
    async (comment: string) => {
      if (pendingDislikeMessageIndex == null) return;
      const index = pendingDislikeMessageIndex;
      setPendingDislikeMessageIndex(null);
      const success = await handleRateMessage(
        index,
        MessageRating.Dislike,
        comment,
      );
      if (success) {
        showSuccessNotification({
          title: t(RateI18nKeys.DislikeToastTitle),
          message: t(RateI18nKeys.LikeToastDescription),
        });
      }
    },
    [pendingDislikeMessageIndex, handleRateMessage, showSuccessNotification, t],
  );

  const handleDislikeModalClose = useCallback(() => {
    setPendingDislikeMessageIndex(null);
  }, []);

  /* Stable props so memo(ConversationView) skips re-rendering long message lists. */
  const toolsChipLabels = useMemo(
    () => ({
      removeLabel: (label: string) => t(ToolsI18nKeys.RemoveTool, { label }),
      stateOnLabel: t(ToolsI18nKeys.StateOn),
      stateOffLabel: t(ToolsI18nKeys.StateOff),
      summaryLabel: (selected: number, total: number) =>
        t(ToolsI18nKeys.Summary, { selected, total }),
    }),
    [t],
  );

  const conversationStartLabels = useMemo(
    () => ({
      today: (time: string) => t(ConversationI18nKeys.StartedToday, { time }),
      yesterday: (time: string) =>
        t(ConversationI18nKeys.StartedYesterday, { time }),
    }),
    [t],
  );

  const startTimestamp =
    createdHereId != null && createdHereId === conversationId
      ? undefined
      : conversation?.messages[0]?.timestamp;

  const topContent = useMemo(() => {
    const isTaskConversation =
      activeScheduledTaskStatus === ActiveScheduledTaskStatus.TaskConversation;
    if (!isTaskConversation && !startTimestamp) return undefined;
    return (
      <>
        {isTaskConversation && <ScheduledTaskConversationBanner />}
        {startTimestamp && (
          <ConversationStartTimestamp
            timestamp={startTimestamp}
            locale={language}
            labels={conversationStartLabels}
          />
        )}
      </>
    );
  }, [
    activeScheduledTaskStatus,
    startTimestamp,
    language,
    conversationStartLabels,
  ]);

  const handleCustomViewerConversationCreated = useCallback(
    (createdId: string) => {
      void refreshConversations([createdId]);
      const route = getConversationRoute(createdId);
      if (route !== ROUTES.Root) navigate(route);
    },
    [getConversationRoute, refreshConversations, navigate],
  );

  const handleCustomViewerConversationUpdated = useCallback(
    async (updatedId: string) => {
      void refreshConversations();
      const isOpenConversation =
        !!conversationId &&
        (updatedId === conversationRef.current?.id ||
          conversationIdsMatch(updatedId, conversationId));
      if (!isOpenConversation) return;
      try {
        /* Reloaded in place: going through loadConversation would show the
         * page's loading skeleton and remount the viewer iframe. */
        const reloaded = (await apiGetConversation(
          conversationId,
        )) as Conversation;
        setConversation(reloaded);
        conversationRef.current = reloaded;
      } catch {
        console.warn(
          'Custom viewer: failed to reload the updated conversation',
        );
      }
    },
    [apiGetConversation, conversationId, refreshConversations],
  );

  return (
    <>
      {/*
       * One slot for the skeleton and the content it crossfades into: it is
       * `relative` with no padding of its own, so the leaving skeleton is laid
       * over the content's box. The content mounts only on `showContent`, after
       * a drawn skeleton has met its minimum time.
       */}
      <div className="relative h-full overflow-hidden">
        {showPlaceholder && (
          <ConversationViewSkeleton
            className={placeholderClassName}
            isAnnounced={showSkeleton}
          />
        )}
        {showContent &&
          conversation &&
          (customViewer ? (
            <div
              className={mergeClasses(
                'flex h-full flex-col overflow-hidden',
                contentClassName,
              )}
            >
              <CustomViewerFrame
                viewer={customViewer}
                conversationId={conversation.id}
                onConversationCreated={handleCustomViewerConversationCreated}
                onConversationUpdated={handleCustomViewerConversationUpdated}
              />
            </div>
          ) : (
            <div
              className={mergeClasses(
                'flex h-full flex-col items-center justify-center overflow-hidden',
                contentClassName,
              )}
            >
              <ConversationView
                messages={conversation.messages}
                initialModelId={
                  conversation.assistantModelId || conversation.model.id
                }
                onSend={handleSend}
                onUploadAttachment={handleUploadAttachment}
                onStop={handleStop}
                onDeleteMessage={handleDeleteMessage}
                onRegenerateMessage={handleRegenerateMessage}
                onRateMessage={handleLike}
                onDislikeMessage={handleOpenDislikeModal}
                onStartEdit={handleStartEdit}
                onCancelEdit={handleCancelEdit}
                onEditMessage={handleEditMessage}
                editingMessageIndexes={editingMessageIndexes}
                isAssistantTyping={isStreaming}
                hasConversationReloadError={hasConversationReloadError}
                isReloadingConversation={isReloadingConversation}
                onRetryConversationReload={retryConversationReload}
                canStopAssistant={canStopStreaming}
                placeholder={t(ChatI18nKeys.Placeholder)}
                onSelectStarter={handleButtonSelect}
                onVisualizerSendMessage={handleVisualizerSendMessage}
                stoppedGeneratingText={t(ChatI18nKeys.StoppedGenerating)}
                isReadOnly={isReadOnly}
                onDuplicateConversation={
                  canDuplicate ? handleDuplicateConversation : undefined
                }
                isDuplicateUnavailable={isConversationModelHidden}
                duplicateError={duplicateError ?? undefined}
                isAudioMessageSupported={isAudioMessageSupported}
                isVoiceRecordingSupported={isVoiceRecordingSupported}
                onTranscribeAudio={handleTranscribeAudio}
                conversation={conversation}
                draftConversationId={conversationId}
                onConversationChange={handleConversationChange}
                inputContent={
                  pendingInputContent.isPending ? pendingInputContent.value : ''
                }
                inputContentRevision={
                  pendingInputContent.isPending
                    ? pendingInputContent.revision
                    : 0
                }
                inputInsertion={pendingInputInsertion}
                onInsertText={handleInsertText}
                toolsMenuItems={toolsMenuItems}
                onToolToggle={onToolToggle}
                toolsMenuTitle={t(ToolsI18nKeys.MenuTitle)}
                toolsChipLabels={toolsChipLabels}
                orchestratorModelOptions={orchestratorModelOptions}
                selectedOrchestratorModelId={selectedOrchestratorModelId}
                onOrchestratorModelChange={onOrchestratorModelChange}
                presetOrchestratorModelSelection={
                  presetOrchestratorModelSelection
                }
                topContent={topContent}
                hasMessageTimestamps
              />
            </div>
          ))}
      </div>

      {isConversationViewShown && (
        <>
          {pendingDislikeMessageIndex != null && (
            <NegativeFeedbackModal
              onClose={handleDislikeModalClose}
              onSubmit={handleDislikeSubmit}
            />
          )}

          <ConfirmationPopup
            open={pendingDeleteIndex != null}
            header={t(ChatI18nKeys.DeleteMessageTitle)}
            description={t(ChatI18nKeys.DeleteMessageDescription)}
            confirmLabel={t(ButtonsI18nKeys.Delete)}
            cancelLabel={t(ButtonsI18nKeys.Cancel)}
            variant={ConfirmationPopupVariant.Danger}
            onConfirm={handleConfirmDelete}
            onClose={() => setPendingDeleteIndex(null)}
          />

          <ConfirmationPopup
            open={pendingStarterContext != null}
            header={t(ChatI18nKeys.StarterConfirmTitle)}
            description={
              pendingStarterContext?.starter['dial:widgetOptions']
                .confirmationMessage ?? ''
            }
            confirmLabel={t(ButtonsI18nKeys.Confirm)}
            cancelLabel={t(ButtonsI18nKeys.Cancel)}
            onConfirm={handleConfirmStarter}
            onClose={() => setPendingStarterContext(null)}
          />
        </>
      )}
    </>
  );
};
