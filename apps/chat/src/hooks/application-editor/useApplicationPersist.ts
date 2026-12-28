import type {
  DeploymentCreationFormValues,
  UseMetadataFormResult,
} from '@epam/ai-dial-builder-form';
import { getApiErrorDetails } from '@epam/ai-dial-chat-hooks/utils';
import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useCallback,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { AppsEditorI18nKeys } from '../../constants/translation-keys';
import { useDeployments } from '../../context/DeploymentsContext';
import { useNotification } from '../../context/NotificationContext';
import type {
  ApplicationEditorContext,
  ApplicationEditorFormDefinition,
  ApplicationNotifiableEntity,
  ApplicationSetupHandle,
  ApplicationSetupValues,
} from '../../models/application-editor';
import type { CatalogCreationDecision } from '../../types/catalog-creation';
import { EntityOperation } from '../../types/entity-notification';
import { ROUTES } from '../../types/routes';
import { getResourceNameConflictKey } from '../../utils/resource-name-conflict';
import { useCatalogCreationBlockedMessage } from '../catalog/useCatalogCreationBlockedMessage';
import type { useBuilderLeaveGuard } from '../unsaved-changes/useBuilderLeaveGuard';
import { useOperationNotification } from '../useOperationNotification';
import type { ApplicationNameConflict } from './useApplicationNameConflict';

interface Params {
  definition: ApplicationEditorFormDefinition<ApplicationSetupValues>;
  /** The edited application's id; empty in create mode. */
  appId: string;
  isEditMode: boolean;
  /** Whether a create only starts the application and the session goes on in edit mode. */
  isMetadataFirst: boolean;
  context: ApplicationEditorContext;
  /** The current creation decision, re-checked before each create. */
  creationDecision: CatalogCreationDecision;
  /** The editor's Metadata form. */
  metadata: Pick<UseMetadataFormResult, 'values' | 'reset'>;
  setup: ApplicationSetupValues;
  /** The Setup's handle; saves an edited application of a kind without `update`. */
  setupRef: RefObject<ApplicationSetupHandle | null>;
  notifiableEntity: ApplicationNotifiableEntity;
  /** Schema display name the success notification names, when the kind has one. */
  notificationType: string | undefined;
  /** The editor's busy flag, set while a save is in flight. */
  setIsSaving: Dispatch<SetStateAction<boolean>>;
  /** Marks that a metadata-first create switched the session into edit mode. */
  markCreatedThisSession: () => void;
  /** Makes the current Setup values the unsaved-changes baseline. */
  rebaselineSetup: () => void;
  /** Records the name/version pair a save was rejected for as taken. */
  setConflictedIdentity: ApplicationNameConflict['setConflictedIdentity'];
  allowNextNavigation: ReturnType<
    typeof useBuilderLeaveGuard
  >['allowNextNavigation'];
  /** Whether the Name is read-only, so a rejected save cannot be a name conflict and is never shown on that field. Defaults to `false`. */
  isNameReadOnly?: boolean;
}

/** How an application editor persists outside the Save panel. */
export interface ApplicationPersist {
  /** Creates or updates the application, notifies, and returns to the catalog or switches to edit mode. */
  persist: () => Promise<void>;
  /** Notifies and returns `true` when a create is no longer allowed. */
  isCreationBlocked: () => boolean;
}

/**
 * Owns the save of `ApplicationFormEditor` that does not go through the Save
 * panel: create, update, or a save through the Setup handle, with the
 * creation-permission re-check, the success and error notifications, the
 * name-conflict recording and the switch to edit mode in place after a
 * metadata-first create. It reads the router, `t`, the deployments and the
 * notifications itself; its params are the editor state the save depends on:
 * the definition, both forms and the cross-hook seams.
 */
export const useApplicationPersist = ({
  definition,
  appId,
  isEditMode,
  isMetadataFirst,
  context,
  creationDecision,
  metadata,
  setup,
  setupRef,
  notifiableEntity,
  notificationType,
  setIsSaving,
  markCreatedThisSession,
  rebaselineSetup,
  setConflictedIdentity,
  allowNextNavigation,
  isNameReadOnly = false,
}: Params): ApplicationPersist => {
  const { t } = useTranslation();
  const getCreationBlockedMessage =
    useCatalogCreationBlockedMessage(creationDecision);
  const navigate = useNavigate();
  const [, setSearchParams] = useSearchParams();
  const { refetchDeployments } = useDeployments();
  const { showErrorNotification } = useNotification();
  const { notifyOperationSuccess } = useOperationNotification();
  const { reset: resetMetadata } = metadata;
  const switchToCreatedApp = useCallback(
    (newAppId: string, createdMetadata: DeploymentCreationFormValues) => {
      markCreatedThisSession();
      /*
       * What was just created is the new baseline: the session goes on in
       * edit mode, so leaving without further edits must not ask.
       */
      resetMetadata(createdMetadata);
      rebaselineSetup();
      allowNextNavigation();
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set(definition.idQueryParam, newAppId);
          return next;
        },
        { replace: true },
      );
      // Best-effort: brings the new deployment into the list for the preview and the catalog.
      void refetchDeployments().catch(() => undefined);
    },
    [
      allowNextNavigation,
      definition.idQueryParam,
      markCreatedThisSession,
      rebaselineSetup,
      refetchDeployments,
      resetMetadata,
      setSearchParams,
    ],
  );

  /*
   * The form may have opened under a permission the current config no
   * longer grants; nothing is created then.
   */
  const isCreationBlocked = useCallback(() => {
    const message = isEditMode ? undefined : getCreationBlockedMessage();
    if (message == null) return false;
    showErrorNotification({ message });
    return true;
  }, [getCreationBlockedMessage, isEditMode, showErrorNotification]);

  const persist = useCallback(async () => {
    if (isCreationBlocked()) return;
    setIsSaving(true);
    try {
      if (!isEditMode) {
        const result = await definition.create(metadata.values, setup, context);
        if (isMetadataFirst) {
          const newAppId = result?.id;
          if (!newAppId) {
            /* Nothing to switch to: stay in create mode with the generic create failure. */
            showErrorNotification({
              message: t(definition.messageKeys.createFailed),
            });
            return;
          }
          notifyOperationSuccess(notifiableEntity, EntityOperation.Created, {
            name: metadata.values.name,
            type: notificationType,
          });
          switchToCreatedApp(newAppId, metadata.values);
          return;
        }
      } else if (definition.update) {
        await definition.update(appId, metadata.values, setup);
      } else {
        try {
          await setupRef.current?.save(metadata.values);
        } catch {
          // The Setup component shows its own save error inline.
          return;
        }
      }
      // Not awaited: the catalog picks the saved application up when the listing lands.
      void refetchDeployments().catch(() => undefined);
      allowNextNavigation();
      navigate(ROUTES.Catalog);
      notifyOperationSuccess(
        notifiableEntity,
        isEditMode ? EntityOperation.Edited : EntityOperation.Created,
        { name: metadata.values.name, type: notificationType },
      );
    } catch (error) {
      const { message, status, traceId } = await getApiErrorDetails(error);
      const duplicateKey = await getResourceNameConflictKey(error);
      if (
        !isNameReadOnly &&
        (duplicateKey != null || (!isEditMode && status === 409))
      ) {
        /*
         * Inline on Name, plus a notification: an all-at-once create may be
         * submitted from the Setup step, where the Name field is not visible.
         * A duplicate-identity code also applies to a rename in edit mode.
         */
        const messageKey = duplicateKey ?? AppsEditorI18nKeys.ErrorNameConflict;
        setConflictedIdentity({
          name: metadata.values.name.trim(),
          version: metadata.values.version.trim(),
          messageKey,
        });
        showErrorNotification({
          message: t(messageKey),
          requestId: traceId,
        });
        return;
      }
      showErrorNotification({
        message:
          message ??
          t(
            isEditMode
              ? definition.messageKeys.saveFailed
              : definition.messageKeys.createFailed,
          ),
        requestId: traceId,
      });
    } finally {
      setIsSaving(false);
    }
  }, [
    allowNextNavigation,
    appId,
    context,
    definition,
    isCreationBlocked,
    isEditMode,
    isMetadataFirst,
    isNameReadOnly,
    metadata.values,
    navigate,
    notifiableEntity,
    notificationType,
    notifyOperationSuccess,
    refetchDeployments,
    setConflictedIdentity,
    setIsSaving,
    setup,
    setupRef,
    showErrorNotification,
    switchToCreatedApp,
    t,
  ]);

  return { persist, isCreationBlocked };
};
