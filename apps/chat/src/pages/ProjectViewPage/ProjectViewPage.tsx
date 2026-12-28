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
import ProjectFilesSection from '../../components/ProjectFilesSection/ProjectFilesSection';
import ProjectRemoveFromListConfirmation from '../../components/ProjectRemoveFromListConfirmation/ProjectRemoveFromListConfirmation';
import ProjectRevokeAccessConfirmation from '../../components/ProjectRevokeAccessConfirmation/ProjectRevokeAccessConfirmation';
import ProjectShareOverlay from '../../components/ProjectShareOverlay/ProjectShareOverlay';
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
import { useUnpublishDialogLabels } from '../../hooks/publish/useUnpublishDialogLabels';
import { ROUTES } from '../../types/routes';
import { UserConfigStatus } from '../../types/user-config-status';
import { resolveProjectFileDownloadUrl } from '../../utils/dial-file';
import {
  toProjectOutputAttachment,
  toStoredProjectFileAttachment,
} from '../../utils/project-file-preview';
import NotFoundPage from '../NotFound/NotFound';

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
  const leaveOnRefreshOutcome = useCallback(
    (outcome: ProjectRefreshOutcome) => {
      if (outcome === ProjectRefreshOutcome.NotFound) {
        leaveProject(ProjectsI18nKeys.ViewDeletedElsewhere);
      } else if (outcome === ProjectRefreshOutcome.AccessLost) {
        leaveProject(ProjectsI18nKeys.ViewAccessDenied);
      }
    },
    [leaveProject],
  );
  const handleProjectChanged = useCallback(async () => {
    const [outcome] = await Promise.all([
      refresh(),
      refreshConversations(),
      refreshArtifacts(),
    ]);
    leaveOnRefreshOutcome(outcome);
  }, [leaveOnRefreshOutcome, refresh, refreshArtifacts, refreshConversations]);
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

  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isRevokeOpen, setIsRevokeOpen] = useState(false);
  const handleCloseRevoke = useCallback(() => setIsRevokeOpen(false), []);
  const handleRequestRevoke = useCallback(() => setIsRevokeOpen(true), []);
  const [isRemoveOpen, setIsRemoveOpen] = useState(false);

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
    (id: string) => {
      const item = outputItems.find(
        (output) => (output.id ?? output.name) === id,
      );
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
    onOutputDownload: handleDownloadOutput,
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

  const handleBrowseProjects = useCallback(
    () => navigate(ROUTES.Projects),
    [navigate],
  );
  const handleEdit = useCallback(() => {
    if (projectId) navigate(getProjectEditRoute(projectId));
  }, [navigate, projectId]);
  const handleShare = useCallback(() => setIsShareOpen(true), []);
  const handleCloseShare = useCallback(() => setIsShareOpen(false), []);
  const { user } = useUser();
  const unpublish = useProjectUnpublish({
    project,
    isAdmin: user?.isAdmin ?? false,
  });
  const hasPublishedFolders = unpublish.publishedFolders.length > 0;
  const unpublishLabels = useUnpublishDialogLabels(
    {
      title: ProjectsI18nKeys.UnpublishConfirmTitle,
      confirmMessage: ProjectsI18nKeys.UnpublishConfirmMessage,
      selectFolderMessage: ProjectsI18nKeys.UnpublishSelectFolderMessage,
      folderGroupAriaLabel: ProjectsI18nKeys.UnpublishFolderGroupAriaLabel,
      requestingStatus: ProjectsI18nKeys.UnpublishRequestingStatus,
    },
    unpublish.dialog,
  );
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
  const { togglePin, downloadArchive, requestDelete, confirmDelete } = actions;
  /*
   * The chat count changes only on load or a watch event, and the watch may be
   * unavailable, so the confirmation re-reads the project to name the chats
   * the delete removes now.
   */
  const handleRequestDelete = useCallback(() => {
    requestDelete();
    void refresh().then(leaveOnRefreshOutcome);
  }, [leaveOnRefreshOutcome, refresh, requestDelete]);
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
      {/* TODO: Add Publish to the project actions menu when project publishing is supported. */}
      <ProjectView
        project={viewModel}
        isLoading={isLoading}
        hasError={hasError}
        isNotFound={isNotFound || projectId == null}
        isAccessDenied={isAccessDenied}
        isPinned={actions.isPinned}
        isPinPending={actions.isPinPending}
        onBack={handleBrowseProjects}
        onTogglePin={handleTogglePin}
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
        onDelete={canManage ? handleRequestDelete : undefined}
        onRemoveFromMyList={isSharedWithMe ? handleRequestRemove : undefined}
        onDownload={handleDownload}
        filesContent={
          project &&
          viewModel && (
            <ProjectFilesSection
              key={project.id}
              projectName={viewModel.name}
              contextFiles={viewModel.contextFiles}
              outputs={outputItems}
              isLoadingOutputs={artifacts.isLoading}
              hasOutputsError={artifacts.hasError}
              selectedContextFileId={selectedContextFileId}
              selectedOutputId={selectedOutputName}
              onOpenContextFile={handleContextFileClick}
              onOpenOutput={handleOpenOutput}
              onDownloadContextFile={handleContextFileDownload}
              onDownloadOutput={handleDownloadOutput}
              onRetryOutputs={artifacts.retry}
            />
          )
        }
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
              onChatCreateStart={handleChatCreateStart}
              onChatCreateFailed={handleChatCreateFailed}
              outputs={
                <ProjectOutputs
                  items={outputItems}
                  isLoading={artifacts.isLoading}
                  isEmptyStateShown
                  onOpenOutput={handleOpenOutput}
                  onDownloadOutput={handleDownloadOutput}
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
          conversationCount={project.conversationCount}
          isDeleting={actions.isDeleting}
          onConfirm={handleConfirmDelete}
          onClose={actions.cancelDelete}
        />
      )}
    </>
  );
};

export default memo(ProjectViewPage);
