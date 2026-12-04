import {
  useAttachmentCanvas,
  useLatestCanvasRequest,
  useOpenAttachmentCanvas,
} from '@epam/ai-dial-attachment-canvas';
import {
  mapProjectArtifactsToOutputs,
  mapProjectDetailsToViewModel,
  isProjectSharedWithMe,
  ProjectRefreshOutcome,
  useProject,
  useProjectArtifacts,
  useProjectConversations,
  useProjectFilePreview,
  useProjectWatch,
} from '@epam/ai-dial-chat-hooks/project';
import { ProjectOutputs, ProjectView } from '@epam/ai-dial-projects';
import { UnpublishConfirmationDialog } from '@epam/ai-dial-publish-panel';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FC,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';
import ProjectConversationsSection from '../../components/ProjectConversationsSection/ProjectConversationsSection';
import ProjectDeleteConfirmation from '../../components/ProjectDeleteConfirmation/ProjectDeleteConfirmation';
import ProjectRemoveFromListConfirmation from '../../components/ProjectRemoveFromListConfirmation/ProjectRemoveFromListConfirmation';
import ProjectRevokeAccessConfirmation from '../../components/ProjectRevokeAccessConfirmation/ProjectRevokeAccessConfirmation';
import ProjectShareOverlay from '../../components/ProjectShareOverlay/ProjectShareOverlay';
import PublishProjectPanelContainer from '../../components/PublishProjectPanelContainer/PublishProjectPanelContainer';
import RouteFallback from '../../components/RouteFallback/RouteFallback';
import {
  getProjectEditRoute,
  parseProjectRouteParams,
} from '../../constants/routes';
import { ProjectsI18nKeys } from '../../constants/translation-keys';
import { useAppConfig, useFeatureFlag } from '../../context/AppConfigContext';
import { useUser } from '../../context/auth/UserContext';
import { useNotification } from '../../context/NotificationContext';
import { useUserConfig } from '../../context/UserConfigContext';
import { useAttachmentCanvasResolvers } from '../../hooks/attachment/useAttachmentCanvasResolvers';
import { projectsClient } from '../../hooks/projects/projects-client';
import { useProjectActions } from '../../hooks/projects/useProjectActions';
import { useProjectOutputsLabels } from '../../hooks/projects/useProjectOutputsLabels';
import { useProjectRemoveFromList } from '../../hooks/projects/useProjectRemoveFromList';
import { useProjectShareRecipients } from '../../hooks/projects/useProjectShareRecipients';
import { useProjectUnpublish } from '../../hooks/projects/useProjectUnpublish';
import { useProjectViewLabels } from '../../hooks/projects/useProjectViewLabels';
import { useUnpublishConfirmationLabels } from '../../hooks/publish/useUnpublishConfirmationLabels';
import { useUnpublishDirectCheck } from '../../hooks/publish/useUnpublishDirectCheck';
import { ROUTES } from '../../types/routes';
import { UserConfigStatus } from '../../types/user-config-status';
import { resolveProjectFileDownloadUrl } from '../../utils/dial-file';
import {
  toProjectOutputAttachment,
  toStoredProjectFileAttachment,
} from '../../utils/project-file-preview';
import NotFoundPage from '../NotFound/NotFound';

const UNPUBLISH_DIRECT_KEYS = {
  confirmMessage: ProjectsI18nKeys.UnpublishConfirmMessageDirect,
  selectFolderMessage: ProjectsI18nKeys.UnpublishSelectFolderMessageDirect,
} as const;

const ProjectViewPage: FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const params = useParams();
  const { status: appConfigStatus } = useAppConfig();
  const isEnabled = useFeatureFlag('projectsEnabled');
  const projectId = parseProjectRouteParams(params);
  const {
    project,
    isLoading,
    hasError,
    isNotFound,
    isAccessDenied,
    retry,
    refresh,
  } = useProject(projectsClient, projectId, isEnabled);
  const actions = useProjectActions(project, retry);
  const conversations = useProjectConversations(
    projectsClient,
    project?.id ?? null,
  );
  const artifacts = useProjectArtifacts(projectsClient, project?.id ?? null);
  const { showInfoNotification } = useNotification();
  const { replacePinnedProjectId } = useUserConfig();

  /* The page's own delete already notifies and leaves; a delete event racing it must not toast twice. */
  const isOwnDeleteRef = useRef(false);
  const hasLeftRef = useRef(false);
  useEffect(() => {
    isOwnDeleteRef.current = actions.isDeleting;
  }, [actions.isDeleting]);
  /* A delete elsewhere and lost access leave the same way, at most once per project. */
  const leaveProject = useCallback(
    (message: ProjectsI18nKeys) => {
      if (isOwnDeleteRef.current || hasLeftRef.current || projectId == null) {
        return;
      }
      hasLeftRef.current = true;
      showInfoNotification({ message: t(message) });
      replacePinnedProjectId(projectId, null);
      navigate(ROUTES.Projects, { replace: true });
    },
    [navigate, projectId, replacePinnedProjectId, showInfoNotification, t],
  );
  const handleDeletedElsewhere = useCallback(
    () => leaveProject(ProjectsI18nKeys.ViewDeletedElsewhere),
    [leaveProject],
  );
  const { refresh: refreshConversations } = conversations;
  const { refresh: refreshArtifacts } = artifacts;
  const handleProjectChanged = useCallback(async () => {
    const [outcome] = await Promise.all([
      refresh(),
      refreshConversations(),
      refreshArtifacts(),
    ]);
    if (outcome === ProjectRefreshOutcome.NotFound) {
      leaveProject(ProjectsI18nKeys.ViewDeletedElsewhere);
    } else if (outcome === ProjectRefreshOutcome.AccessLost) {
      leaveProject(ProjectsI18nKeys.ViewAccessDenied);
    }
  }, [leaveProject, refresh, refreshArtifacts, refreshConversations]);
  /*
   * A created chat opens right away, and the page's own writes would only
   * trigger refreshes that the navigation cancels. A created chat always
   * navigates to the chat route, which unmounts this page, so the hold is
   * released only when the create fails or the route names another project.
   */
  const isCreatingChatRef = useRef(false);
  const hasMissedChangeRef = useRef(false);
  useEffect(() => {
    isCreatingChatRef.current = false;
    hasMissedChangeRef.current = false;
  }, [projectId]);
  const handleLiveChange = useCallback(async () => {
    if (isCreatingChatRef.current) {
      hasMissedChangeRef.current = true;
      return;
    }
    await handleProjectChanged();
  }, [handleProjectChanged]);
  const handleChatCreateStart = useCallback(() => {
    isCreatingChatRef.current = true;
  }, []);
  const handleChatCreateFailed = useCallback(() => {
    isCreatingChatRef.current = false;
    if (!hasMissedChangeRef.current) return;
    hasMissedChangeRef.current = false;
    void handleProjectChanged();
  }, [handleProjectChanged]);
  useProjectWatch(projectsClient, project?.id ?? null, {
    etag: project?.etag,
    onChange: handleLiveChange,
    onDelete: handleDeletedElsewhere,
  });
  const labels = useProjectViewLabels();
  const outputsLabels = useProjectOutputsLabels();

  const [contextSearchQuery, setContextSearchQuery] = useState('');
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isPublishOpen, setIsPublishOpen] = useState(false);
  const [isRevokeOpen, setIsRevokeOpen] = useState(false);
  const handleCloseRevoke = useCallback(() => setIsRevokeOpen(false), []);
  const handleRequestRevoke = useCallback(() => setIsRevokeOpen(true), []);
  const [isRemoveOpen, setIsRemoveOpen] = useState(false);
  /* The publish panel loads the public folder tree on mount, so it mounts on
   * the first open and then stays mounted for its slide-out animation. */
  const [hasOpenedPublish, setHasOpenedPublish] = useState(false);
  const publishTriggerRef = useRef<HTMLElement | null>(null);

  const viewModel = useMemo(
    () => (project ? mapProjectDetailsToViewModel(project) : null),
    [project],
  );
  /* Opens a context file in the canvas the way the conversation opens an attachment. A saved file's card id is its name. */
  const { attachmentId, closeCanvas } = useAttachmentCanvas();
  const { resolvers, options } = useAttachmentCanvasResolvers();
  const { openAttachmentCanvas } = useOpenAttachmentCanvas(resolvers, options);
  const startCanvasRequest = useLatestCanvasRequest();
  const outputItems = useMemo(
    () => mapProjectArtifactsToOutputs(artifacts.items),
    [artifacts.items],
  );
  const resolveContextAttachment = useCallback(
    (name: string) => {
      const file = viewModel?.contextFiles.find((item) => item.name === name);
      if (!file || projectId == null) return undefined;
      return toStoredProjectFileAttachment({ id: name, ...file }, projectId);
    },
    [viewModel, projectId],
  );
  const resolveOutputAttachment = useCallback(
    (name: string) => {
      const item = outputItems.find((output) => output.name === name);
      if (!item || projectId == null) return undefined;
      return toProjectOutputAttachment(item, projectId);
    },
    [outputItems, projectId],
  );
  const {
    selectedCardId,
    selectedOutputName,
    selectedContextFileId,
    onContextFileClick: handleContextFileClick,
    onContextFileDownload: handleContextFileDownload,
    onOutputClick: handleOpenOutput,
  } = useProjectFilePreview({
    scope: projectId ?? '',
    attachmentId,
    openAttachment: openAttachmentCanvas,
    closeCanvas,
    startRequest: startCanvasRequest,
    resolveContextAttachment,
    resolveOutputAttachment,
    resolveDownloadUrl: resolveProjectFileDownloadUrl,
  });
  /* `canEdit`: change the content and write the chats (the owner, or a share with edit access); `canManage`: rename, delete, share and publish (the owner only). */
  const canEdit = project?.canEdit ?? false;
  const canManage = project?.canManage ?? false;
  const { requestRecipients, canRevokeAccess } = useProjectShareRecipients();
  const handleActionMenuOpenChange = useCallback(
    (isOpen: boolean) => {
      if (isOpen && project?.canManage) requestRecipients(project.id);
    },
    [project, requestRecipients],
  );
  /* Chats deleted from the list since `project` was read; a fresh read resets the count. */
  const [deletedChats, setDeletedChats] = useState({ project, count: 0 });
  const deletedChatCount =
    deletedChats.project === project ? deletedChats.count : 0;
  const conversationCount = Math.max(
    0,
    (project?.conversationCount ?? 0) - deletedChatCount,
  );
  const handleConversationDeleted = useCallback(
    () =>
      setDeletedChats((prev) => ({
        project,
        count: (prev.project === project ? prev.count : 0) + 1,
      })),
    [project],
  );

  const handleBrowseProjects = useCallback(
    () => navigate(ROUTES.Projects),
    [navigate],
  );
  const handleEdit = useCallback(() => {
    if (projectId) navigate(getProjectEditRoute(projectId));
  }, [navigate, projectId]);
  const handleShare = useCallback(() => setIsShareOpen(true), []);
  const handleCloseShare = useCallback(() => setIsShareOpen(false), []);
  const handlePublish = useCallback(() => {
    /* The panel returns focus to whatever opened it. */
    publishTriggerRef.current = document.activeElement as HTMLElement | null;
    setHasOpenedPublish(true);
    setIsPublishOpen(true);
  }, []);
  const handleClosePublish = useCallback(() => setIsPublishOpen(false), []);
  const { user } = useUser();
  const unpublish = useProjectUnpublish({
    project,
    isAdmin: user?.isAdmin ?? false,
  });
  /* Exactly one of Publish and Unpublish, and neither until the publish state settles. */
  const hasPublishedFolders = unpublish.publishedFolders.length > 0;
  const shouldOfferPublish =
    canManage && unpublish.isPublishStateResolved && !hasPublishedFolders;
  /* Rights load while the dialog is open, and are re-read on each open, because the dialog exists only for an unpublish. */
  const isUnpublishDirectFor = useUnpublishDirectCheck({
    isActive: unpublish.dialog.isOpen,
    shouldRefreshOnOpen: true,
  });
  const unpublishLabels = useUnpublishConfirmationLabels({
    title: ProjectsI18nKeys.UnpublishConfirmTitle,
    confirmMessage: ProjectsI18nKeys.UnpublishConfirmMessage,
    selectFolderMessage: ProjectsI18nKeys.UnpublishSelectFolderMessage,
    folderGroupAriaLabel: ProjectsI18nKeys.UnpublishFolderGroupAriaLabel,
    requestingStatus: ProjectsI18nKeys.UnpublishRequestingStatus,
    directKeys: UNPUBLISH_DIRECT_KEYS,
    isDirect: isUnpublishDirectFor(unpublish.dialog.folders),
  });
  const isSharedWithMe = isProjectSharedWithMe(project);
  const handleCloseRemove = useCallback(() => setIsRemoveOpen(false), []);
  const handleRequestRemove = useCallback(() => setIsRemoveOpen(true), []);
  const { isRemoving, confirmRemove } = useProjectRemoveFromList(
    isSharedWithMe ? project : null,
    { onFailed: retry, onSettled: handleCloseRemove },
  );
  const handleConfirmRemove = useCallback(() => {
    void confirmRemove();
  }, [confirmRemove]);
  const { togglePin, downloadArchive, confirmDelete } = actions;
  const handleTogglePin = useCallback(() => {
    void togglePin();
  }, [togglePin]);
  const handleDownload = useCallback(() => {
    void downloadArchive();
  }, [downloadArchive]);
  const handleConfirmDelete = useCallback(() => {
    void confirmDelete();
  }, [confirmDelete]);

  if (appConfigStatus !== UserConfigStatus.Ready) {
    return <RouteFallback />;
  }

  if (!isEnabled) {
    return <NotFoundPage />;
  }

  return (
    <>
      <ProjectView
        project={viewModel}
        isLoading={isLoading}
        hasError={hasError}
        isNotFound={isNotFound || projectId == null}
        isAccessDenied={isAccessDenied}
        isPinned={actions.isPinned}
        isPinPending={actions.isPinPending}
        contextSearchQuery={contextSearchQuery}
        onContextSearchQueryChange={setContextSearchQuery}
        onBack={handleBrowseProjects}
        onTogglePin={handleTogglePin}
        onPublish={shouldOfferPublish ? handlePublish : undefined}
        onUnpublish={
          hasPublishedFolders ? unpublish.requestUnpublish : undefined
        }
        onEdit={canEdit ? handleEdit : undefined}
        onShare={canManage ? handleShare : undefined}
        onRevokeAccess={
          canManage && project && canRevokeAccess(project.id)
            ? handleRequestRevoke
            : undefined
        }
        onActionMenuOpenChange={handleActionMenuOpenChange}
        onDelete={canManage ? actions.requestDelete : undefined}
        onRemoveFromMyList={isSharedWithMe ? handleRequestRemove : undefined}
        onDownload={handleDownload}
        onContextFileClick={handleContextFileClick}
        onContextFileDownload={handleContextFileDownload}
        selectedContextFileId={selectedContextFileId}
        isDetailsStacked={selectedCardId != null}
        onRetry={retry}
        onBrowseProjects={handleBrowseProjects}
        mainContent={
          project ? (
            <ProjectConversationsSection
              projectId={project.id}
              projectName={project.name}
              canEdit={canEdit}
              conversations={conversations}
              onConversationDeleted={handleConversationDeleted}
              onChatCreateStart={handleChatCreateStart}
              onChatCreateFailed={handleChatCreateFailed}
              /* An Outputs section with files or an error is content of its own, so no "no outputs" empty state under it. */
              hasOutputs={outputItems.length > 0 || artifacts.hasError}
              /* Always mounted: it shows nothing until there are outputs or an error, and keeps its live region in place. */
              outputs={
                <ProjectOutputs
                  items={outputItems}
                  onOpenOutput={handleOpenOutput}
                  selectedOutputName={selectedOutputName}
                  hasError={artifacts.hasError}
                  onRetry={artifacts.retry}
                  labels={outputsLabels}
                />
              }
            />
          ) : undefined
        }
        mainContentLabel={t(ProjectsI18nKeys.ViewMainContent)}
        labels={labels}
      />
      {project && canManage && isRevokeOpen && (
        <ProjectRevokeAccessConfirmation
          project={project}
          onClose={handleCloseRevoke}
        />
      )}
      {project && isShareOpen && (
        <ProjectShareOverlay
          projectId={project.id}
          onClose={handleCloseShare}
        />
      )}
      {project && canManage && hasOpenedPublish && (
        <PublishProjectPanelContainer
          isOpen={isPublishOpen}
          projectId={project.id}
          projectName={project.name}
          conversationCount={conversationCount}
          onClose={handleClosePublish}
          onPublished={unpublish.refreshPublishState}
          returnFocusRef={publishTriggerRef}
        />
      )}
      <UnpublishConfirmationDialog
        {...unpublish.dialog}
        labels={unpublishLabels}
      />
      {project && isSharedWithMe && (
        <ProjectRemoveFromListConfirmation
          isOpen={isRemoveOpen}
          projectName={project.name}
          isRemoving={isRemoving}
          onConfirm={handleConfirmRemove}
          onClose={handleCloseRemove}
        />
      )}
      {project && (
        <ProjectDeleteConfirmation
          isOpen={actions.isDeleteOpen}
          projectName={project.name}
          isDeleting={actions.isDeleting}
          onConfirm={handleConfirmDelete}
          onClose={actions.cancelDelete}
        />
      )}
    </>
  );
};

export default memo(ProjectViewPage);
