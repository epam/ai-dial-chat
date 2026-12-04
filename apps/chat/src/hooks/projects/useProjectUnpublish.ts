import { UnpublishOutcome } from '@epam/ai-dial-chat-api-client';
import {
  type UnpublishConfirmationPayload,
  useUnpublishableFolders,
  useUnpublishConfirmation,
} from '@epam/ai-dial-chat-hooks';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { PublishI18nKeys } from '../../constants/translation-keys';
import { useNotification } from '../../context/NotificationContext';
import {
  CatalogPublishEntityType,
  publishApiClient,
  unpublishCatalogEntity,
} from '../../server-api/publish.api';
import {
  EntityOperation,
  NotifiableEntity,
} from '../../types/entity-notification';
import { ROUTES } from '../../types/routes';
import { getPublishFolderLabel } from '../../utils/publish';
import { usePublishErrorNotification } from '../publish/usePublishErrorNotification';
import { useOperationNotification } from '../useOperationNotification';

/** The loaded project fields `useProjectUnpublish` reads. */
interface UnpublishableProject {
  /** The project's DIAL Core id, e.g. `projects/{bucket}/{name}`. */
  id: string;
  /** The project name, shown in the confirmation and the notification. */
  name: string;
}

/** Inputs of `useProjectUnpublish`. */
interface Params {
  /** The loaded project, or `null` while it loads. */
  project: UnpublishableProject | null;
  /** Whether the session user is a DIAL administrator. */
  isAdmin: boolean;
}

const joinFolder = (folderPath: string[]): string => folderPath.join('/');

/**
 * Owns the project view page's unpublish state: which folders the caller may
 * unpublish the project from, the confirmation dialog, and the request. The
 * page passes Publish or Unpublish to `ProjectView` only once
 * `isPublishStateResolved`, so the header never shows Publish and then swaps
 * it for Unpublish while the lookup runs.
 */
export const useProjectUnpublish = ({ project, isAdmin }: Params) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { showSuccessNotification } = useNotification();
  const { notifyOperationSuccess } = useOperationNotification();
  const showPublishError = usePublishErrorNotification();

  const projectId = project?.id ?? null;
  const projectName = project?.name ?? '';

  /*
   * Who may unpublish is decided in chat-hooks; this hook adds the dialog, the request and the toasts.
   * `isOwner` is always false: Unpublish belongs to the published copy only. An owner's personal
   * project keeps offering Publish however many copies it has, because it can be published any
   * number of times, to different folders or under different versions (#9800).
   */
  const target = useMemo(
    () =>
      projectId == null
        ? null
        : {
            entityType: CatalogPublishEntityType.Project,
            entityId: projectId,
            isOwner: false,
          },
    [projectId],
  );
  const {
    isResolved: isPublishStateResolved,
    folders: publishedFolders,
    refresh: refreshPublishState,
  } = useUnpublishableFolders(publishApiClient, target, isAdmin);
  const folderOptions = useMemo(
    () => publishedFolders.map(joinFolder),
    [publishedFolders],
  );

  const runUnpublish = useCallback(
    async (
      { id, name }: UnpublishConfirmationPayload & { id: string },
      folderPath: string,
    ) => {
      let outcome: UnpublishOutcome;
      try {
        ({ outcome } = await unpublishCatalogEntity(
          CatalogPublishEntityType.Project,
          id,
          { folderPath },
        ));
      } catch (error) {
        showPublishError(error, EntityOperation.UnpublishRequested);
        /* Swallowed so the dialog closes instead of staying open. */
        return;
      }

      const folder = getPublishFolderLabel(folderPath, t);
      if (outcome === UnpublishOutcome.Removed) {
        showSuccessNotification({
          title: t(PublishI18nKeys.UnpublishedTitle),
          message: t(PublishI18nKeys.UnpublishedMessage, { name, folder }),
        });
        /* The public copy this page shows no longer exists, as after Delete. */
        navigate(ROUTES.Projects, { replace: true });
        return;
      }

      notifyOperationSuccess(
        NotifiableEntity.Project,
        EntityOperation.UnpublishRequested,
        { name, folder },
      );
      /* A request, or a response without `outcome`: the folder stays live until an admin approves. */
      refreshPublishState();
    },
    [
      navigate,
      notifyOperationSuccess,
      refreshPublishState,
      showPublishError,
      showSuccessNotification,
      t,
    ],
  );
  const { open: openDialog, dialog } = useUnpublishConfirmation(runUnpublish);

  const requestUnpublish = useCallback(() => {
    if (projectId == null || folderOptions.length === 0) return;
    openDialog({ id: projectId, name: projectName, folders: folderOptions });
  }, [folderOptions, openDialog, projectId, projectName]);

  return useMemo(
    () => ({
      isPublishStateResolved,
      publishedFolders,
      refreshPublishState,
      requestUnpublish,
      dialog,
    }),
    [
      dialog,
      isPublishStateResolved,
      publishedFolders,
      refreshPublishState,
      requestUnpublish,
    ],
  );
};
