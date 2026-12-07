import { useProject } from '@epam/ai-dial-chat-hooks/project';
import { useIsMobile } from '@epam/ai-dial-chat-shared';
import { ProjectChatHeader } from '@epam/ai-dial-projects';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  LiveRegionPoliteness,
  PrimaryButton,
  StateScreen,
} from '@epam/ai-dial-ui-kit';
import { IconAlertTriangle } from '@tabler/icons-react';
import {
  memo,
  useCallback,
  useMemo,
  useState,
  type FC,
  type MouseEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useParams } from 'react-router';
import RouteFallback from '../../components/RouteFallback/RouteFallback';
import {
  getProjectViewRoute,
  parseProjectConversationRouteParams,
} from '../../constants/routes';
import { ProjectsI18nKeys } from '../../constants/translation-keys';
import { useAppConfig, useFeatureFlag } from '../../context/AppConfigContext';
import { useChatLayoutHeaderSlot } from '../../context/ChatLayoutHeaderSlotContext';
import { ConversationDataSourceContext } from '../../context/ConversationDataSourceContext';
import { projectsClient } from '../../hooks/projects/projects-client';
import type {
  ProjectChatNavigationState,
  ProjectChatProjectSummary,
} from '../../models/project-chat';
import { ROUTES } from '../../types/routes';
import { UserConfigStatus } from '../../types/user-config-status';
import { createProjectConversationDataSource } from '../../utils/project-conversation-data-source';
import { ConversationPage } from '../Conversation/Conversation';
import NotFoundPage from '../NotFound/NotFound';

const ProjectChatPage: FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { bucket, '*': splat } = useParams();
  const { state } = useLocation();
  const headerSlot = useChatLayoutHeaderSlot();
  const isMobile = useIsMobile();
  /* Captured once: the conversation page clears the router state right after mount. */
  const [navigationProject] = useState(
    () => (state as ProjectChatNavigationState | null)?.project ?? null,
  );
  const { status: appConfigStatus } = useAppConfig();
  const isEnabled = useFeatureFlag('projectsEnabled');
  const route = useMemo(
    () => parseProjectConversationRouteParams({ bucket, '*': splat }),
    [bucket, splat],
  );
  const projectId = route?.projectId ?? null;
  const { project, isNotFound, isAccessDenied, hasError } = useProject(
    projectsClient,
    projectId,
    isEnabled,
  );
  /*
   * The opening page's project renders the chat at once; the details, which
   * read the whole project archive, replace it when they arrive.
   */
  const summary: ProjectChatProjectSummary | null = useMemo(() => {
    if (project) {
      return { id: project.id, name: project.name, canEdit: project.canEdit };
    }
    return navigationProject?.id === projectId ? navigationProject : null;
  }, [project, navigationProject, projectId]);
  const canEdit = summary?.canEdit ?? false;
  /* Keyed by project and permission only, so the page's effects do not re-run on each render. */
  const dataSource = useMemo(
    () =>
      projectId
        ? createProjectConversationDataSource({ projectId, canEdit })
        : null,
    [projectId, canEdit],
  );

  const handleBack = useCallback(() => {
    if (projectId) navigate(getProjectViewRoute(projectId));
  }, [navigate, projectId]);
  const handleProjectLinkClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      event.preventDefault();
      handleBack();
    },
    [handleBack],
  );
  const handleBrowseProjects = useCallback(
    () => navigate(ROUTES.Projects),
    [navigate],
  );

  if (appConfigStatus !== UserConfigStatus.Ready) {
    return <RouteFallback />;
  }

  if (!isEnabled) {
    return <NotFoundPage />;
  }

  /* Lost access closes the chat even when the opening page passed the project: every read and write would fail. */
  if (
    !route ||
    !dataSource ||
    isNotFound ||
    isAccessDenied ||
    (hasError && !summary)
  ) {
    return (
      <div className="flex size-full items-center justify-center p-4">
        <StateScreen
          icon={
            <IconAlertTriangle
              aria-hidden
              size={DIAL_ICON_SIZE.LG}
              stroke={DIAL_KIT_ICON_STROKE}
            />
          }
          title={t(
            isAccessDenied
              ? ProjectsI18nKeys.ViewAccessDenied
              : ProjectsI18nKeys.ViewNotFound,
          )}
          description={
            isAccessDenied
              ? t(ProjectsI18nKeys.ViewAccessDeniedDescription)
              : undefined
          }
          announce={isAccessDenied ? LiveRegionPoliteness.Polite : undefined}
          action={
            <PrimaryButton
              label={t(ProjectsI18nKeys.ViewBrowseProjects)}
              onClick={handleBrowseProjects}
            />
          }
        />
      </div>
    );
  }

  /* On desktop the breadcrumb takes the layout's top bar, beside the sources toggle, instead of a second bar. */
  const isHeaderInLayout = headerSlot != null && !isMobile;
  const header = summary && (
    <ProjectChatHeader
      projectName={summary.name}
      projectHref={getProjectViewRoute(summary.id)}
      onBack={handleBack}
      onProjectLinkClick={handleProjectLinkClick}
      backLabel={t(ProjectsI18nKeys.ChatBackToProject, {
        name: summary.name,
      })}
      className={
        isHeaderInLayout
          ? 'border-0 p-0 text-primary'
          : 'border-tertiary text-primary'
      }
    />
  );

  return (
    <div className="flex size-full min-h-0 flex-col">
      {header && isHeaderInLayout ? createPortal(header, headerSlot) : header}
      <div className="min-h-0 flex-1">
        <ConversationDataSourceContext.Provider value={dataSource}>
          {/*
           * Mounted while the project still loads, so one loading skeleton
           * covers the project and then the conversation. A page mounted only
           * after the project would start its show delay over and blank the
           * skeleton in between.
           */}
          <ConversationPage
            conversationId={route.conversationId}
            isHostLoading={!summary}
          />
        </ConversationDataSourceContext.Provider>
      </div>
    </div>
  );
};

export default memo(ProjectChatPage);
