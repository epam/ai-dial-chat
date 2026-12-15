import { useProject } from '@epam/ai-dial-chat-hooks/project';
import { useIsMobile } from '@epam/ai-dial-chat-shared';
import { ProjectChatHeader } from '@epam/ai-dial-projects';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  LiveRegion,
  LiveRegionElement,
  mergeClasses,
  PrimaryButton,
  StateScreen,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import { IconAlertTriangle } from '@tabler/icons-react';
import {
  memo,
  useCallback,
  useMemo,
  useState,
  type FC,
  type MouseEvent,
  type ReactNode,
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
import { createProjectConversationDataSource } from '../../hooks/projects/project-conversation-data-source';
import { projectsClient } from '../../hooks/projects/projects-client';
import type {
  ProjectChatNavigationState,
  ProjectChatProjectSummary,
} from '../../models/project-chat';
import { ROUTES } from '../../types/routes';
import { UserConfigStatus } from '../../types/user-config-status';
import { ConversationPage } from '../Conversation/Conversation';
import NotFoundPage from '../NotFound/NotFound';
import ProjectChatHeaderSkeleton from './ProjectChatHeaderSkeleton';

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
  /* Lost access closes the chat even when the opening page passed the project: every read and write would fail. */
  const isUnavailable =
    !route ||
    !dataSource ||
    isNotFound ||
    isAccessDenied ||
    (hasError && !summary);
  /*
   * The breadcrumb bar's own timing. Its loading starts in the commit that
   * mounts `ConversationPage`, so its placeholder is drawn together with the
   * conversation's skeleton, and it holds for the skeleton's minimum time.
   */
  const {
    showPlaceholder: showHeaderPlaceholder,
    placeholderClassName: headerPlaceholderClassName,
    showContent: showHeader,
    contentClassName: headerContentClassName,
  } = useSkeletonTiming(isEnabled && !isUnavailable && !summary);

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
          : mergeClasses('border-tertiary text-primary', headerContentClassName)
      }
    />
  );
  /*
   * A bar above the conversation keeps its height while the project loads, so
   * a drawn conversation skeleton does not move down when the breadcrumb
   * arrives. The layout's top bar is there either way and needs no placeholder.
   */
  const unavailableTitle = t(
    isAccessDenied
      ? ProjectsI18nKeys.ViewAccessDenied
      : ProjectsI18nKeys.ViewNotFound,
  );
  const unavailableDescription = isAccessDenied
    ? t(ProjectsI18nKeys.ViewAccessDeniedDescription)
    : undefined;
  const unavailableAnnouncement = isUnavailable
    ? [unavailableTitle, unavailableDescription].filter(Boolean).join('. ')
    : '';

  let headerRow: ReactNode = null;
  if (isHeaderInLayout) {
    headerRow = header && createPortal(header, headerSlot);
  } else if (showHeaderPlaceholder) {
    headerRow = (
      <ProjectChatHeaderSkeleton className={headerPlaceholderClassName} />
    );
  } else if (showHeader) {
    headerRow = header;
  }

  return (
    <div className="flex size-full min-h-0 flex-col">
      {/*
       * Mounted while the project loads and kept when it turns out missing or
       * closed, so the state that replaces the conversation's loading skeleton
       * is announced. It carries only the state's text: the Browse projects
       * button stays outside, so it is neither read as part of the message nor
       * a control inside an atomic live region.
       */}
      <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
        {unavailableAnnouncement}
      </LiveRegion>
      {isUnavailable && (
        <div className="flex min-h-0 flex-1 items-center justify-center p-4">
          <StateScreen
            icon={
              <IconAlertTriangle
                aria-hidden
                size={DIAL_ICON_SIZE.LG}
                stroke={DIAL_KIT_ICON_STROKE}
              />
            }
            title={unavailableTitle}
            description={unavailableDescription}
            action={
              <PrimaryButton
                label={t(ProjectsI18nKeys.ViewBrowseProjects)}
                onClick={handleBrowseProjects}
              />
            }
          />
        </div>
      )}
      {!isUnavailable && (
        <>
          {headerRow}
          <div className="min-h-0 flex-1">
            <ConversationDataSourceContext.Provider value={dataSource}>
              {/*
               * Mounted while the project still loads, so one loading skeleton
               * covers the project and then the conversation. A page mounted
               * only after the project would start its show delay over and
               * blank the skeleton in between.
               */}
              <ConversationPage
                conversationId={route.conversationId}
                isHostLoading={!summary}
              />
            </ConversationDataSourceContext.Provider>
          </div>
        </>
      )}
    </div>
  );
};

export default memo(ProjectChatPage);
