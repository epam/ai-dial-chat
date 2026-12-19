import { findDeploymentByIdOrReference } from '@epam/ai-dial-chat-hooks/catalog';
import {
  attachmentsToDtos,
  DEFAULT_CHAT_SETTINGS,
  getStarterConversationText,
  hasActiveToolConfig,
  resolveNewConversationStarters,
  useToolsMenu,
  type ChatSettingsValues,
} from '@epam/ai-dial-chat-hooks/conversation';
import {
  classifyProjectChatCreateError,
  createProjectChat,
  ProjectChatCreateFailure,
  type useProjectConversations,
} from '@epam/ai-dial-chat-hooks/project';
import { getApiErrorDetails } from '@epam/ai-dial-chat-hooks/utils';
import type {
  Attachment,
  DeploymentItem,
  StarterOption,
} from '@epam/ai-dial-chat-shared';
import { ProjectConversationsPanel } from '@epam/ai-dial-projects';
import { DIAL_ICON_SIZE, DIAL_KIT_ICON_STROKE } from '@epam/ai-dial-ui-kit';
import { IconTelescope } from '@tabler/icons-react';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  type FC,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { getProjectConversationRoute } from '../../constants/routes';
import {
  ChatI18nKeys,
  ProjectsI18nKeys,
  ToolsI18nKeys,
} from '../../constants/translation-keys';
import { useDeployments } from '../../context/DeploymentsContext';
import { useNotification } from '../../context/NotificationContext';
import { useResolveCatalogIconUrl } from '../../hooks/catalog/useResolveCatalogIconUrl';
import { useComposerMenus } from '../../hooks/conversation/useComposerMenus';
import { useLanguage } from '../../hooks/language/useLanguage';
import { projectsClient } from '../../hooks/projects/projects-client';
import { useProjectChatLastUsedItems } from '../../hooks/projects/useProjectChatLastUsedItems';
import { useProjectConversationsPanelLabels } from '../../hooks/projects/useProjectConversationsPanelLabels';
import type { ProjectChatProjectSummary } from '../../models/project-chat';
import { ComposerLayout } from '../../types/conversation-composer';
import { resolveLocalizedText } from '../../utils/locale';
import { useDeploymentSelectorOverlay } from '../DeploymentSelector/useDeploymentSelectorOverlay';
import NewConversationComposer, {
  type NewConversationChatSettings,
} from '../NewConversationComposer/NewConversationComposer';
import StarterButtons from '../StarterButtons/StarterButtons';

/** Chats list state and actions, owned by the page. */
type ProjectConversationsState = ReturnType<typeof useProjectConversations>;

interface Props {
  /** The project whose chats this section lists. */
  projectId: string;
  /** The project's display name, handed to the chat page it opens. */
  projectName: string;
  /** Whether the caller may write the project's chats (the owner, or a recipient with edit access): only then the input, rename and delete show. */
  canEdit: boolean;
  /** The Chats list state, owned by the page so its live updates can refresh it. */
  conversations: ProjectConversationsState;
  /** Called after a chat is deleted, so the page can keep its chat count current. */
  onConversationDeleted?: () => void;
  /** Called before a new chat is created, so the page can hold its live refresh while the app leaves for that chat. */
  onChatCreateStart?: () => void;
  /** Called when creating a chat failed before any chat existed, so the page can resume its live refresh. */
  onChatCreateFailed?: () => void;
  /** The page's Outputs section, rendered between the chat input and the Chats list; omitted when unset. */
  outputs?: ReactNode;
  /** Whether the Outputs section shows content, so an empty Chats list hides its "No outputs or chats yet" state. */
  hasOutputs?: boolean;
}

const ProjectConversationsSection: FC<Props> = ({
  projectId,
  projectName,
  canEdit,
  conversations,
  onConversationDeleted,
  onChatCreateStart,
  onChatCreateFailed,
  outputs,
  hasOutputs,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { language } = useLanguage();
  const { showErrorNotification, showSuccessNotification } = useNotification();
  const labels = useProjectConversationsPanelLabels();
  const {
    items,
    isLoading,
    hasError,
    hasMore,
    isLoadingMore,
    retry,
    loadMore,
    rename,
    generateTitle,
    remove,
    markViewed,
  } = conversations;
  const lastUsedItems = useProjectChatLastUsedItems(items);
  const {
    items: deployments,
    selectedItemId,
    setSelectedItemId,
    restoreDefaultSelection,
    selectedDeploymentConfiguration,
    isLoading: isDeploymentsLoading,
    error: deploymentsError,
  } = useDeployments();
  const {
    renderOverlay,
    catalogModal,
    onOpenChange: onModelPickerOpenChange,
  } = useDeploymentSelectorOverlay();

  /* A model restored from a viewed chat must not leak into a new project chat, as on the new-conversation screen. */
  useEffect(() => {
    restoreDefaultSelection();
  }, [restoreDefaultSelection]);

  const { toolsMenuItems, onToolToggle, toolConfigurationValue } = useToolsMenu(
    {
      selectedItemId,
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
  const selectedDeployment = useMemo(
    () => findDeploymentByIdOrReference(deployments, selectedItemId),
    [deployments, selectedItemId],
  );
  /* Prompts, skills and the `/` menu exactly as on the new-conversation screen. */
  const {
    composerProps,
    modals: composerModals,
    selectedSkills,
    resetSkillMentions,
    seedSkillMentions,
    seedComposerText,
  } = useComposerMenus({
    isSkillsSupported: selectedDeployment?.features?.skillsSupported === true,
  });
  const resolveCatalogIconUrl = useResolveCatalogIconUrl();
  const deploymentItems: DeploymentItem[] = useMemo(
    () =>
      deployments.map(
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
        }),
      ),
    [deployments, language, resolveCatalogIconUrl],
  );

  /* The chat page renders from this instead of waiting for the project details, which read the whole project. */
  const project: ProjectChatProjectSummary = useMemo(
    () => ({ id: projectId, name: projectName, canEdit }),
    [projectId, projectName, canEdit],
  );

  /*
   * An agent that disables the input expects its starters to begin the chat,
   * so they render here as on the new-conversation screen.
   */
  const {
    starters,
    propertyKey: starterPropertyKey,
    description: starterDescription,
    introText: starterIntroText,
    isChatMessageInputDisabled,
  } = useMemo(
    () =>
      resolveNewConversationStarters(
        selectedDeploymentConfiguration,
        selectedDeployment?.conversationStarters,
      ),
    [selectedDeploymentConfiguration, selectedDeployment?.conversationStarters],
  );

  /* Creates the chat and opens it; a failed create runs `onFailed`, is reported here and rethrown. */
  const createChat = useCallback(
    async (
      message: string,
      deploymentId: string,
      attachments: Attachment[],
      settings: ChatSettingsValues,
      configurationValue: Record<string, unknown> | undefined,
      skills?: typeof selectedSkills,
      onFailed?: () => void,
    ) => {
      let isCreated = false;
      onChatCreateStart?.();
      try {
        await createProjectChat(
          projectsClient,
          projectId,
          {
            firstMessage: message,
            deploymentId,
            attachments: attachmentsToDtos(attachments),
            configurationValue,
            skills,
          },
          settings,
          /* The chat exists either way; opening it avoids a duplicate on retry. */
          (saved) => {
            isCreated = true;
            navigate(getProjectConversationRoute(saved.id), {
              state: { conversation: saved, project },
            });
          },
        );
      } catch (error) {
        /* A chat that exists but lost its settings was opened above; nothing else to report. */
        if (isCreated) throw error;
        onChatCreateFailed?.();
        onFailed?.();
        const { failure, requestId } =
          await classifyProjectChatCreateError(error);
        showErrorNotification({
          message: t(
            failure === ProjectChatCreateFailure.StorageFull
              ? ProjectsI18nKeys.ChatsStorageFull
              : ProjectsI18nKeys.ChatsCreateError,
          ),
          requestId,
        });
        throw error;
      }
    },
    [
      navigate,
      onChatCreateFailed,
      onChatCreateStart,
      project,
      projectId,
      showErrorNotification,
      t,
    ],
  );

  const handleCreateConversation = useCallback(
    async (
      message: string,
      attachments: Attachment[],
      chatSettingsValues: NewConversationChatSettings,
    ) => {
      if (!selectedItemId) {
        return;
      }
      const skillsForSend = selectedSkills;
      resetSkillMentions();
      /* Rejecting keeps the draft in the composer. */
      await createChat(
        message,
        selectedItemId,
        attachments || [],
        chatSettingsValues,
        hasActiveToolConfig(toolConfigurationValue)
          ? toolConfigurationValue
          : undefined,
        skillsForSend,
        () => seedSkillMentions(message, skillsForSend),
      );
    },
    [
      createChat,
      resetSkillMentions,
      seedSkillMentions,
      selectedItemId,
      selectedSkills,
      toolConfigurationValue,
    ],
  );

  const sendStarter = useCallback(
    async (starter: StarterOption, deploymentId: string) => {
      const configurationValue = {
        ...(starterPropertyKey
          ? { [starterPropertyKey]: starter.const }
          : undefined),
        ...toolConfigurationValue,
      };
      try {
        await createChat(
          getStarterConversationText(starter, starterDescription),
          deploymentId,
          [],
          DEFAULT_CHAT_SETTINGS,
          Object.keys(configurationValue).length > 0
            ? configurationValue
            : undefined,
        );
      } catch {
        /* createChat already reported the failure; the page stays as it was. */
      }
    },
    [
      createChat,
      starterDescription,
      starterPropertyKey,
      toolConfigurationValue,
    ],
  );

  /* A submitting starter starts the chat at once; any other fills the composer. */
  const handleStarterSelect = useCallback(
    (starter: StarterOption) => {
      if (!starter['dial:widgetOptions'].submit) {
        seedComposerText(
          getStarterConversationText(starter, starterDescription),
        );
        return;
      }
      if (selectedItemId) void sendStarter(starter, selectedItemId);
    },
    [seedComposerText, selectedItemId, sendStarter, starterDescription],
  );

  const handleOpen = useCallback(
    (id: string) => {
      markViewed(id);
      navigate(getProjectConversationRoute(id), { state: { project } });
    },
    [markViewed, navigate, project],
  );

  const handleRename = useCallback(
    async (id: string, newTitle: string) => {
      try {
        await rename(id, newTitle);
        showSuccessNotification({
          message: t(ProjectsI18nKeys.ChatsRenameSuccess),
        });
      } catch (error) {
        const { traceId } = await getApiErrorDetails(error);
        showErrorNotification({
          message: t(ProjectsI18nKeys.ChatsRenameError),
          requestId: traceId,
        });
        throw error;
      }
    },
    [rename, showErrorNotification, showSuccessNotification, t],
  );

  const handleDelete = useCallback(
    async (id: string) => {
      try {
        await remove(id);
        onConversationDeleted?.();
        showSuccessNotification({
          message: t(ProjectsI18nKeys.ChatsDeleteSuccess),
        });
      } catch (error) {
        const { traceId } = await getApiErrorDetails(error);
        showErrorNotification({
          message: t(ProjectsI18nKeys.ChatsDeleteError),
          requestId: traceId,
        });
        throw error;
      }
    },
    [
      onConversationDeleted,
      remove,
      showErrorNotification,
      showSuccessNotification,
      t,
    ],
  );

  const loadMoreWithToast = useCallback(async () => {
    try {
      await loadMore();
    } catch (error) {
      const { traceId } = await getApiErrorDetails(error);
      showErrorNotification({
        message: t(ProjectsI18nKeys.ChatsError),
        requestId: traceId,
      });
    }
  }, [loadMore, showErrorNotification, t]);
  const handleLoadMore = useCallback(() => {
    void loadMoreWithToast();
  }, [loadMoreWithToast]);

  return (
    <>
      <ProjectConversationsPanel
        composer={
          canEdit ? (
            <NewConversationComposer
              {...composerProps}
              layout={ComposerLayout.Embedded}
              deployments={deploymentItems}
              selectedDeploymentId={selectedItemId}
              onDeploymentChange={setSelectedItemId}
              selectedDeployment={selectedDeployment}
              isInputDisabled={isChatMessageInputDisabled}
              introText={starterIntroText}
              isModelSelectorLoading={isDeploymentsLoading}
              modelSelectorError={deploymentsError}
              placeholder={t(ChatI18nKeys.Placeholder)}
              onCreateConversation={handleCreateConversation}
              modelPickerOverlay={renderOverlay}
              onModelPickerOpenChange={onModelPickerOpenChange}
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
              <StarterButtons
                starters={starters}
                onSelect={handleStarterSelect}
              />
            </NewConversationComposer>
          ) : undefined
        }
        outputs={outputs}
        hasOutputs={hasOutputs}
        items={lastUsedItems}
        isLoading={isLoading}
        hasError={hasError}
        onRetry={retry}
        hasMore={hasMore}
        isLoadingMore={isLoadingMore}
        onLoadMore={handleLoadMore}
        onOpen={handleOpen}
        onRename={canEdit ? handleRename : undefined}
        onGenerateTitle={canEdit ? generateTitle : undefined}
        onDelete={canEdit ? handleDelete : undefined}
        labels={labels}
      />
      {catalogModal}
      {composerModals}
    </>
  );
};

export default memo(ProjectConversationsSection);
