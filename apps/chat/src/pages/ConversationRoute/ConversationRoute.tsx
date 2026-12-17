import type { ConversationResponseDto } from '@epam/ai-dial-chat-api-client';
import { findDeploymentByIdOrReference } from '@epam/ai-dial-chat-hooks/catalog';
import {
  attachmentsToDtos,
  getConversationPath,
  getQuickAppConversationStarters,
  getStarterConversationText,
  getStartersFromSchema,
  hasActiveToolConfig,
  useOrchestratorModelPicker,
  useToolsMenu,
} from '@epam/ai-dial-chat-hooks/conversation';
import {
  getApiErrorDetails,
  getCleanedLocationTarget,
} from '@epam/ai-dial-chat-hooks/utils';
import type {
  Attachment,
  DeploymentItem,
  StarterOption,
} from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  NoDataContent,
} from '@epam/ai-dial-ui-kit';
import { IconTelescope } from '@tabler/icons-react';
import {
  FC,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import CustomViewerFrame from '../../components/CustomViewer/CustomViewerFrame';
import CustomViewerStartGate from '../../components/CustomViewer/CustomViewerStartGate';
import { useDeploymentSelectorOverlay } from '../../components/DeploymentSelector/useDeploymentSelectorOverlay';
import NewConversationComposer, {
  type NewConversationChatSettings,
} from '../../components/NewConversationComposer/NewConversationComposer';
import type { PendingParametersPrompt } from '../../components/PromptSelector/usePromptSelectorOverlay';
import RouteFallback from '../../components/RouteFallback/RouteFallback';
import StarterButtons from '../../components/StarterButtons/StarterButtons';
import { getConversationRoute } from '../../constants/routes';
import { ChatI18nKeys, ToolsI18nKeys } from '../../constants/translation-keys';
import { useConversations } from '../../context/ConversationsContext';
import { useDeployments } from '../../context/DeploymentsContext';
import {
  sanitizeIsolatedModelId,
  useIsolatedModelView,
} from '../../context/IsolatedModelViewContext';
import { useNotification } from '../../context/NotificationContext';
import { useOptionalOverlay } from '../../context/overlay/OverlayContext';
import { useResolveCatalogIconUrl } from '../../hooks/catalog/useResolveCatalogIconUrl';
import {
  createConversation as apiCreateConversation,
  renameConversation,
  saveConversation,
} from '../../hooks/conversation/conversation-requests';
import { useComposerMenus } from '../../hooks/conversation/useComposerMenus';
import { useCustomViewer } from '../../hooks/custom-viewer/useCustomViewer';
import { useLanguage } from '../../hooks/language/useLanguage';
import { useUrlEntityPreselection } from '../../hooks/useUrlEntityPreselection/useUrlEntityPreselection';
import { ROUTES } from '../../types/routes';
import { resolveLocalizedText } from '../../utils/locale';

/*
 * TODO: rename page and component
 * TODO: review component after ConversationPage implementation, maybe move ConversationInput here and remove ConversationInput component
 */
const ConversationRoute: FC = () => {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const navigate = useNavigate();
  const { state, key: locationKey } = useLocation();
  const routeDeploymentId = (state as { deploymentId?: string } | null)
    ?.deploymentId;
  const routePromptContent = (state as { promptContent?: string } | null)
    ?.promptContent;
  const routePendingPrompt = (
    state as { pendingPrompt?: PendingParametersPrompt } | null
  )?.pendingPrompt;
  const routeSkillId = (state as { skillId?: string } | null)?.skillId;
  const {
    items,
    selectedItemId,
    setSelectedItemId,
    restoreSelectedItemId,
    restoreDefaultSelection,
    selectedDeploymentConfiguration,
    isLoading,
    error,
  } = useDeployments();

  const selectedDeployment = useMemo(
    () => findDeploymentByIdOrReference(items, selectedItemId),
    [items, selectedItemId],
  );

  const { refreshConversations } = useConversations();

  const handleCustomViewerConversationCreated = useCallback(
    (createdId: string) => {
      void refreshConversations([createdId]);
      const route = getConversationRoute(createdId);
      if (route !== ROUTES.Root) navigate(route);
    },
    [refreshConversations, navigate],
  );

  const {
    composerProps,
    modals: composerModals,
    selectedSkills,
    resetSkillMentions,
    seedSkillMentions,
    selectSkillByUrl,
    seedComposerText,
    openParametersPopup,
  } = useComposerMenus({
    isSkillsSupported: selectedDeployment?.features?.skillsSupported === true,
  });
  /*
   * The first message's skills payload comes from the overlay hook. On a
   * successful create this route navigates away and unmounts (clearing the
   * selection with it); on failure the create promise rejects and the
   * selection survives for the retry.
   */
  const { showErrorNotification } = useNotification();
  const overlay = useOptionalOverlay();
  // TODO: remove in next release
  const {
    isActive: isIsolatedView,
    isNotFound: isIsolatedModelNotFound,
    resolvedDeploymentId: isolatedModelId,
  } = useIsolatedModelView();

  /*
   * Clears one-shot router state while keeping the URL's query string and hash
   * as they are right now (see `getCleanedLocationTarget`), so it can neither
   * wipe a URL parameter that is still pending nor bring back one just removed.
   */
  const clearRouteState = useCallback(() => {
    navigate(getCleanedLocationTarget([]), { replace: true, state: null });
  }, [navigate]);

  const { isDeploymentOverrideActive, isDeploymentPending } =
    useUrlEntityPreselection({
      restoreSelectedItemId,
      selectSkillByUrl,
      seedSkillMentions,
      seedComposerText,
      openParametersPopup,
      routeState: {
        hasDeploymentId: routeDeploymentId != null,
        hasSkillId: routeSkillId != null,
        hasPrompt: routePromptContent != null || routePendingPrompt != null,
      },
      isDisabled: isIsolatedView || overlay != null,
    });
  /*
   * The provider resolves its default in the same commit the listing loads,
   * one commit before a pending `deployment-id` is applied. Until then the
   * selection counts as unknown, so that default neither flashes in the model
   * selector nor fetches viewer or tool data.
   */
  const visibleSelectedItemId = isDeploymentPending ? null : selectedItemId;

  const { viewer: customViewer } = useCustomViewer(visibleSelectedItemId);
  /*
   * Keyed by the deployment and the navigation the user started it in, so
   * selecting another deployment — or pressing New chat again on this same
   * route — drops back to the gate or composer without an effect.
   */
  const customViewerStartKey = `${locationKey}:${visibleSelectedItemId}`;
  const [startedViewerKey, setStartedViewerKey] = useState<string | null>(null);
  const isCustomViewerStarted =
    !!customViewer && startedViewerKey === customViewerStartKey;

  const handleStartCustomViewer = useCallback(() => {
    setStartedViewerKey(customViewerStartKey);
  }, [customViewerStartKey]);

  const hasConsumedRouteDeploymentRef = useRef(false);
  // TODO: remove in next release
  const hasConsumedIsolatedModelIdRef = useRef(false);

  /*
   * Honors a deploymentId passed as router state (by the catalog's "Use in
   * chat" action, or by the overlay's conversation-list bridge opening the
   * composer with a pre-selected deployment) without persisting it as the
   * user's own preference. The state is one-shot, like the prompt state below:
   * `history.state` survives a reload, so leaving it in place would make a
   * refresh keep re-applying a stale pick instead of resolving the configured
   * default.
   *
   * Otherwise, re-resolves selectedItemId back to the user's own preference:
   * having viewed a different conversation may have left a transient,
   * non-persisted model in selectedItemId via restoreSelectedItemId, which
   * must not leak into the next new chat. Skipped while an overlay pending
   * model selection is still awaiting app.tsx's own resolution, so that
   * effect's preselection is not clobbered.
   */
  useEffect(() => {
    if (routeDeploymentId) {
      hasConsumedRouteDeploymentRef.current = true;
      restoreSelectedItemId(routeDeploymentId);
      clearRouteState();
      return;
    }
    /*
     * The clearing navigation above re-runs this effect with no
     * routeDeploymentId. Restoring the default here would immediately undo the
     * selection just applied, so the consumed state is remembered for the
     * lifetime of this mount. A reload or a fresh navigation remounts the
     * route, resetting the flag, and the default resolves normally again.
     */
    if (hasConsumedRouteDeploymentRef.current) return;
    /*
     * A `deployment-id` URL parameter owns the selection while it is pending
     * and after a known id was applied; the default must neither flash first
     * nor undo it. An unknown id settles with the flag off and falls through.
     */
    if (isDeploymentOverrideActive) return;
    /*
     * TODO: remove in next release. Isolated view pins the deployment once it
     * resolves, and must never fall through to the default selection even
     * while still resolving — a briefly-wrong default would visibly flip to
     * the pinned model a moment later.
     */
    if (isIsolatedView) {
      if (isolatedModelId && !hasConsumedIsolatedModelIdRef.current) {
        hasConsumedIsolatedModelIdRef.current = true;
        restoreSelectedItemId(isolatedModelId);
      }
      return;
    }
    if (!overlay?.pendingModelId) {
      restoreDefaultSelection();
    }
  }, [
    restoreSelectedItemId,
    restoreDefaultSelection,
    routeDeploymentId,
    overlay?.pendingModelId,
    clearRouteState,
    isDeploymentOverrideActive,
    isIsolatedView,
    isolatedModelId,
  ]);

  /*
   * Seeds the composer from a prompt the user picked in the catalog. The state
   * is one-shot: clearing it here keeps a later back-navigation to `/` from
   * silently re-injecting stale text, the same reason CatalogView clears its
   * own one-shot `itemId` param.
   */
  useEffect(() => {
    if (routePromptContent == null) return;
    seedComposerText(routePromptContent);
    clearRouteState();
  }, [routePromptContent, clearRouteState, seedComposerText]);

  /*
   * Seeds the "Prompt parameters" popup from a parameterized prompt the user
   * picked via the Catalog page's "Use in chat" action. Same one-shot state
   * clearing as the plain-text case above.
   */
  useEffect(() => {
    if (routePendingPrompt == null) return;
    openParametersPopup(routePendingPrompt);
    clearRouteState();
  }, [routePendingPrompt, openParametersPopup, clearRouteState]);

  /*
   * Seeds the composer's selected skill from a skill the user picked via the
   * catalog's "Use in chat" action. Same one-shot state clearing as the
   * prompt cases above, so a later back-navigation to `/` cannot re-apply a
   * stale pick — and `history.state` surviving a reload cannot keep
   * re-selecting it.
   *
   * `hasConsumedRouteSkillIdRef` mirrors `hasConsumedRouteDeploymentRef`
   * above: `selectSkillByUrl` updates mention state, which changes its own
   * identity on every call, so this effect's dependency array changes again
   * before `navigate`'s state-clearing update (React Router wraps it in
   * `startTransition`, so it is low priority) has a chance to commit —
   * without the ref guard, `selectSkillByUrl` keeps re-firing and starving
   * that transition indefinitely ([#9109](https://github.com/epam/ai-dial-chat/issues/9109)'s render loop).
   */
  const hasConsumedRouteSkillIdRef = useRef(false);
  useEffect(() => {
    if (routeSkillId == null || hasConsumedRouteSkillIdRef.current) return;
    hasConsumedRouteSkillIdRef.current = true;
    selectSkillByUrl(routeSkillId);
    clearRouteState();
  }, [routeSkillId, selectSkillByUrl, clearRouteState]);

  /*
   * This is the "no conversation selected" empty state. Overlay mode must
   * still reach READY_TO_INTERACT here after an inaccessible overlayConversationId
   * falls back to this route, rather than staying pre-interactive forever
   * waiting for a conversation that never loads.
   *
   * It waits for the deployments fetch to settle: READY_TO_INTERACT tells the
   * host it may call `createConversation({ firstMessage })`, which needs the
   * default deployment and failed with INVALID_ARGUMENT while it was unknown.
   * A failed or empty fetch still settles, so the overlay never stays
   * pre-interactive.
   */
  const hasNotifiedOverlayRef = useRef(false);
  useEffect(() => {
    if (!overlay || isLoading || hasNotifiedOverlayRef.current) return;
    hasNotifiedOverlayRef.current = true;
    overlay.notifyConversationLoaded();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(overlay), isLoading]);

  const { toolsMenuItems, onToolToggle, toolConfigurationValue } = useToolsMenu(
    {
      selectedItemId: visibleSelectedItemId,
      selectedDeploymentConfiguration,
      toolIcon: (
        <IconTelescope
          size={DIAL_ICON_SIZE.SM}
          aria-hidden
          stroke={DIAL_KIT_ICON_STROKE}
        />
      ),
    },
  );

  const {
    orchestratorModelOptions,
    selectedOrchestratorModelId,
    onOrchestratorModelChange,
    orchestratorModelConfigurationValue,
    presetOrchestratorModelSelection,
  } = useOrchestratorModelPicker({
    selectedItemId: visibleSelectedItemId,
    selectedDeploymentConfiguration,
  });

  const resolveCatalogIconUrl = useResolveCatalogIconUrl();
  const deploymentItems: DeploymentItem[] = useMemo(
    () =>
      items.map(
        ({
          id,
          displayName,
          displayVersion,
          iconUrl,
          type,
          inputAttachmentTypes,
        }) => ({
          id,
          displayName: resolveLocalizedText(displayName, language),
          displayVersion,
          iconUrl: iconUrl ? resolveCatalogIconUrl(iconUrl) : undefined,
          type,
          inputAttachmentTypes,
          /* Only the active deployment's `/configuration` schema has been
             fetched (`DeploymentsContext.selectedDeploymentConfiguration`),
             so only its row can show a "Use with" submenu here. */
          ...(id === visibleSelectedItemId && {
            orchestratorModelOptions,
            selectedOrchestratorModelId,
          }),
        }),
      ),
    [
      items,
      language,
      resolveCatalogIconUrl,
      visibleSelectedItemId,
      orchestratorModelOptions,
      selectedOrchestratorModelId,
    ],
  );

  const {
    starters: schemaStarters,
    propertyKey: schemaPropertyKey,
    description: schemaDescription,
  } = useMemo(
    () => getStartersFromSchema(selectedDeploymentConfiguration),
    [selectedDeploymentConfiguration],
  );
  const quickAppStarters = useMemo(
    () =>
      getQuickAppConversationStarters(selectedDeployment?.conversationStarters),
    [selectedDeployment?.conversationStarters],
  );
  const usingQuickAppStarters = quickAppStarters.starters.length > 0;
  const activeStarters = usingQuickAppStarters
    ? quickAppStarters.starters
    : schemaStarters;
  const propertyKey = usingQuickAppStarters ? undefined : schemaPropertyKey;
  const description = usingQuickAppStarters ? undefined : schemaDescription;
  const starterIntroText = usingQuickAppStarters
    ? quickAppStarters.introText
    : (schemaDescription ?? quickAppStarters.introText);

  const isInputDisabled = useMemo(
    () =>
      /* A Custom Viewer owns conversation creation, so the chat input stays off. */
      !!customViewer ||
      (usingQuickAppStarters
        ? quickAppStarters.isChatMessageInputDisabled
        : !!selectedDeploymentConfiguration?.isChatMessageInputDisabled),
    [
      customViewer,
      usingQuickAppStarters,
      selectedDeploymentConfiguration,
      quickAppStarters.isChatMessageInputDisabled,
    ],
  );

  const handleCreateConversation = useCallback(
    async (
      message: string,
      attachments: Attachment[],
      chatSettingsValues: NewConversationChatSettings,
    ) => {
      /* A disabled input still sends an already-populated message; a Custom
       * Viewer creates its own conversations, so the chat never does. */
      if (!selectedItemId || customViewer) return;
      const attachmentDtos = attachmentsToDtos(attachments || []);
      const hasToolConfig = hasActiveToolConfig(toolConfigurationValue);
      const mergedConfigurationValue = {
        ...(hasToolConfig ? toolConfigurationValue : undefined),
        ...orchestratorModelConfigurationValue,
      };
      const hasConfig = Object.keys(mergedConfigurationValue).length > 0;
      const skillsForSend = selectedSkills;
      resetSkillMentions();

      let conversation: ConversationResponseDto;
      try {
        conversation = await apiCreateConversation(
          message,
          selectedItemId,
          attachmentDtos,
          hasConfig ? mergedConfigurationValue : undefined,
          undefined,
          skillsForSend,
        );
      } catch (err) {
        seedSkillMentions(message, skillsForSend);
        throw err;
      }

      // TODO: remove in next release
      const isolatedName =
        isIsolatedView && isolatedModelId
          ? `isolated_${sanitizeIsolatedModelId(isolatedModelId)}`
          : null;
      const savedConversation = {
        ...conversation,
        ...(isolatedName ? { name: isolatedName } : {}),
        prompt: chatSettingsValues.systemPrompt,
        temperature: chatSettingsValues.temperature,
        responseFormat: chatSettingsValues.responseFormat,
      } as ConversationResponseDto;

      try {
        if (isolatedName) {
          await renameConversation(
            getConversationPath(conversation.id),
            isolatedName,
          );
        }
        await saveConversation(
          getConversationPath(conversation.id),
          savedConversation,
        );
      } catch (err) {
        /*
         * The conversation already exists on the server at this point, so
         * navigate to it instead of restoring the composer — restoring it
         * would let the user retry and create a duplicate conversation.
         */
        navigate(getConversationRoute(conversation.id), {
          state: {
            conversation: savedConversation,
            deploymentId: selectedItemId,
            orchestratorModelId: selectedOrchestratorModelId,
          },
        });
        throw err;
      }

      navigate(getConversationRoute(conversation.id), {
        state: {
          conversation: savedConversation,
          deploymentId: selectedItemId,
          orchestratorModelId: selectedOrchestratorModelId,
        },
      });
    },
    [
      navigate,
      selectedItemId,
      customViewer,
      toolConfigurationValue,
      orchestratorModelConfigurationValue,
      selectedOrchestratorModelId,
      isIsolatedView,
      isolatedModelId,
      selectedSkills,
      resetSkillMentions,
      seedSkillMentions,
    ],
  );

  const handleStarterSelect = useCallback(
    (starter: StarterOption) => {
      if (starter['dial:widgetOptions'].submit) {
        const text = getStarterConversationText(starter, description);
        if (!selectedItemId) {
          return;
        }

        const starterConfig = propertyKey
          ? { [propertyKey]: starter.const }
          : undefined;
        const mergedConfigurationValue = {
          ...starterConfig,
          ...toolConfigurationValue,
          ...orchestratorModelConfigurationValue,
        };
        const hasConfig = Object.keys(mergedConfigurationValue).length > 0;
        const createAndNavigate = async () => {
          try {
            const conversation = await apiCreateConversation(
              text,
              selectedItemId,
              [],
              hasConfig ? mergedConfigurationValue : undefined,
            );
            // TODO: remove in next release
            if (isIsolatedView && isolatedModelId) {
              await renameConversation(
                getConversationPath(conversation.id),
                `isolated_${sanitizeIsolatedModelId(isolatedModelId)}`,
              );
            }
            navigate(getConversationRoute(conversation.id));
          } catch (err) {
            const { message: errorMessage, traceId } =
              await getApiErrorDetails(err);
            showErrorNotification({
              message: errorMessage ?? t(ChatI18nKeys.CreateConversationError),
              requestId: traceId,
            });
          }
        };

        void createAndNavigate();
      } else {
        const text = getStarterConversationText(starter, description);
        seedComposerText(text);
      }
    },
    [
      description,
      propertyKey,
      selectedItemId,
      navigate,
      seedComposerText,
      showErrorNotification,
      t,
      toolConfigurationValue,
      orchestratorModelConfigurationValue,
      isIsolatedView,
      isolatedModelId,
    ],
  );

  const {
    renderOverlay,
    catalogModal,
    onOpenChange: onModelPickerOpenChange,
  } = useDeploymentSelectorOverlay({
    selectedOrchestratorModelId,
    onSelectOrchestratorModel: presetOrchestratorModelSelection,
  });

  // TODO: remove in next release
  if (isIsolatedModelNotFound) {
    return (
      <div className="flex size-full items-center justify-center">
        <NoDataContent
          title={t(ChatI18nKeys.IsolatedModelNotFoundTitle)}
          description={t(ChatI18nKeys.IsolatedModelNotFoundDescription)}
          live
        />
      </div>
    );
  }

  if (customViewer && isCustomViewerStarted) {
    return (
      <div className="flex h-full flex-col overflow-hidden">
        <CustomViewerFrame
          viewer={customViewer}
          shouldAutoFocus
          onConversationCreated={handleCustomViewerConversationCreated}
        />
      </div>
    );
  }

  return (
    <Suspense fallback={<RouteFallback />}>
      <NewConversationComposer
        deployments={deploymentItems}
        selectedDeploymentId={visibleSelectedItemId}
        onDeploymentChange={setSelectedItemId}
        isModelSelectorLoading={isLoading || isDeploymentPending}
        modelSelectorError={error}
        selectedDeployment={selectedDeployment}
        isInputDisabled={isInputDisabled}
        placeholder={t(ChatI18nKeys.Placeholder)}
        introText={starterIntroText}
        {...composerProps}
        onCreateConversation={handleCreateConversation}
        modelPickerOverlay={renderOverlay}
        onModelPickerOpenChange={onModelPickerOpenChange}
        orchestratorModelOptions={orchestratorModelOptions}
        selectedOrchestratorModelId={selectedOrchestratorModelId}
        onOrchestratorModelChange={onOrchestratorModelChange}
        toolsMenuItems={toolsMenuItems}
        onToolToggle={onToolToggle}
        toolsMenuTitle={t(ToolsI18nKeys.MenuTitle)}
        toolsChipLabels={{
          removeLabel: (label) => t(ToolsI18nKeys.RemoveTool, { label }),
          stateOnLabel: t(ToolsI18nKeys.StateOn),
          stateOffLabel: t(ToolsI18nKeys.StateOff),
          summaryLabel: (selected: number, total: number) =>
            t(ToolsI18nKeys.Summary, { selected, total }),
        }}
      >
        {customViewer ? (
          <CustomViewerStartGate
            viewerTitle={customViewer.title}
            onStart={handleStartCustomViewer}
          />
        ) : (
          <StarterButtons
            starters={activeStarters}
            onSelect={handleStarterSelect}
          />
        )}
      </NewConversationComposer>
      {catalogModal}
      {composerModals}
    </Suspense>
  );
};

export default memo(ConversationRoute);
