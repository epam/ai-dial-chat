import type {
  MetadataFormAvatarPicker,
  UseMetadataFormResult,
} from '@epam/ai-dial-builder-form';
import type {
  ApplicationValuesDependenciesRequestDto,
  DeploymentItemDto,
} from '@epam/ai-dial-chat-api-client';
import {
  createEmbeddedApplicationSaveAdapter,
  createHostApplicationSaveAdapter,
  createOrgUnitWriter,
  parseResourceFolderPath,
  ResourceSaveError,
  type ResourceSaveAdapter,
  withResourceCreateGuard,
} from '@epam/ai-dial-chat-hooks/catalog';
import { isOwnDialFileId } from '@epam/ai-dial-chat-hooks/file-manager';
import { type RefObject, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { ResourceSavePanelI18nKeys } from '../../constants/translation-keys';
import { useUser } from '../../context/auth/UserContext';
import { useDeployments } from '../../context/DeploymentsContext';
import type {
  ApplicationEditorContext,
  ApplicationEditorFormDefinition,
  ApplicationSetupHandle,
  ApplicationSetupValues,
} from '../../models/application-editor';
import { applicationsApi } from '../../server-api/api-client';
import { publishApiClient } from '../../server-api/publish.api';
import type { CatalogCreationDecision } from '../../types/catalog-creation';
import { ROUTES } from '../../types/routes';
import { useCatalogCreationBlockedMessage } from '../catalog/useCatalogCreationBlockedMessage';
import type { useBuilderLeaveGuard } from '../unsaved-changes/useBuilderLeaveGuard';

interface Params {
  definition: ApplicationEditorFormDefinition<ApplicationSetupValues>;
  /** The edited application's id; empty in create mode. */
  appId: string;
  isEditMode: boolean;
  /** Whether a create only starts the application and the session goes on in edit mode. */
  isMetadataFirst: boolean;
  /** Whether a metadata-first create switched this session into edit mode. */
  wasCreatedThisSession: boolean;
  /** The edited deployment; an own one saves through the panel. */
  deployment: DeploymentItemDto | undefined;
  context: ApplicationEditorContext;
  /** The current creation decision, re-checked when the panel creates. */
  creationDecision: CatalogCreationDecision;
  /** The editor's Metadata form. */
  metadata: Pick<UseMetadataFormResult, 'values'>;
  setup: ApplicationSetupValues;
  /** The Setup's handle; the embedded editor saves through it. */
  setupRef: RefObject<ApplicationSetupHandle | null>;
  /** The Metadata avatar picker, which resolves the icon the panel shows. */
  avatarPicker: MetadataFormAvatarPicker;
  allowNextNavigation: ReturnType<
    typeof useBuilderLeaveGuard
  >['allowNextNavigation'];
}

/** The Save panel state of an application editor and the values it passes to the panel. */
export interface ApplicationSavePanel {
  /** Whether Save goes through the Save panel. */
  isSavePanelFlow: boolean;
  /** Builds the panel's adapter from the current values and opens it. */
  openSavePanel: () => void;
  isSavePanelOpen: boolean;
  /** The adapter the panel saves through; `undefined` until the panel first opens. */
  saveAdapter: ResourceSaveAdapter | undefined;
  /** Closes the panel; stable. */
  handleSavePanelClose: () => void;
  /** Refetches the deployments, closes the panel and returns to the catalog. */
  handleSavePanelSaved: () => void;
  /** The schema and values whose private dependencies the panel lists. */
  savePanelDependencyValues:
    ApplicationValuesDependenciesRequestDto | undefined;
  /** The Metadata version the panel saves. */
  savedVersion: string;
  /** The edited application's folder. */
  currentFolderPath: string[];
  /** Whether the icon is a file in the user's own bucket. */
  hasUploadedIcon: boolean;
  /** The resolved icon URL the panel shows. */
  savePanelIconUrl: string | undefined;
}

/**
 * Owns the Save panel of `ApplicationFormEditor`: whether Save goes through
 * it, the adapter it saves with, built when it opens from the current values,
 * and the folder, icon, version and dependency values it is given. The
 * editor keeps rendering the lazy panel, so its folder listing is fetched only
 * on the first Save.
 */
export const useApplicationSavePanel = ({
  definition,
  appId,
  isEditMode,
  isMetadataFirst,
  wasCreatedThisSession,
  deployment,
  context,
  creationDecision,
  metadata,
  setup,
  setupRef,
  avatarPicker,
  allowNextNavigation,
}: Params): ApplicationSavePanel => {
  const { t } = useTranslation();
  const getCreationBlockedMessage =
    useCatalogCreationBlockedMessage(creationDecision);
  const navigate = useNavigate();
  const { refetchDeployments } = useDeployments();
  const { user } = useUser();
  /*
   * Save of a kind that opts in goes through the Save panel, which picks the
   * folder and may also move, fork or publish the application. A new
   * all-at-once application always qualifies. A metadata-first create only
   * starts the application in the Personal root so its embedded editor can
   * open, so it skips the panel; its later Saves use it. An existing
   * application qualifies only when it is the user's own, because moving and
   * forking act on the caller's bucket, so a shared application keeps saving
   * in place.
   */
  const isSavePanelFlow =
    definition.savePanel != null &&
    (isEditMode
      ? wasCreatedThisSession || deployment?.isMy === true
      : !isMetadataFirst);
  const [isSavePanelOpen, setIsSavePanelOpen] = useState(false);
  const savePanelDependencyValues = useMemo(
    () => definition.savePanel?.getDependencyValues?.(setup, context),
    [context, definition.savePanel, setup],
  );
  const savedVersion = metadata.values.version;
  /*
   * Built when the panel opens, never during render: its save reads the Setup
   * handle ref. The panel is modal, so the Metadata it captures cannot change
   * while it is open.
   */
  const [saveAdapter, setSaveAdapter] = useState<ResourceSaveAdapter>();
  const openSavePanel = useCallback(() => {
    const values = metadata.values;
    const { update } = definition;
    if (!isEditMode) {
      /* Permission may be lost while the panel is open; its Save re-checks it. */
      setSaveAdapter(
        withResourceCreateGuard(
          {
            publishEntityType: 'application',
            isVersioned: false,
            createIn: async (folderPath) => {
              const created = await definition.create(values, setup, context, {
                folderPath,
              });
              if (!created?.id) {
                throw new ResourceSaveError(
                  t(definition.messageKeys.createFailed),
                );
              }
              return { id: created.id };
            },
            ...createOrgUnitWriter(publishApiClient, 'application'),
          },
          getCreationBlockedMessage,
        ),
      );
      setIsSavePanelOpen(true);
      return;
    }
    setSaveAdapter(
      update
        ? createHostApplicationSaveAdapter({
            applicationsApi,
            applicationId: appId,
            publishClient: publishApiClient,
            update: () => update(appId, values, setup),
            createVersion: (version, folderPath) =>
              definition.create({ ...values, version }, setup, context, {
                folderPath,
              }),
            getMissingIdMessage: () => t(definition.messageKeys.createFailed),
          })
        : createEmbeddedApplicationSaveAdapter({
            applicationsApi,
            applicationId: appId,
            publishClient: publishApiClient,
            // The embedded editor is the single writer; it shows its own save error inline.
            runEmbeddedSave: async () => {
              await setupRef.current?.save(values);
            },
            getCommitFailedMessage: (version) =>
              t(ResourceSavePanelI18nKeys.CommitFailed, {
                version,
                currentVersion: values.version,
              }),
          }),
    );
    setIsSavePanelOpen(true);
  }, [
    appId,
    context,
    definition,
    getCreationBlockedMessage,
    isEditMode,
    metadata.values,
    setup,
    setupRef,
    t,
  ]);
  const handleSavePanelClose = useCallback(() => setIsSavePanelOpen(false), []);
  const currentFolderPath = useMemo(
    () => parseResourceFolderPath(appId),
    [appId],
  );
  const userBucket = user?.bucket;
  const hasUploadedIcon = useMemo(
    () =>
      userBucket != null &&
      isOwnDialFileId(metadata.values.iconUrl ?? '', userBucket),
    [metadata.values.iconUrl, userBucket],
  );
  const savePanelIconUrl = useMemo(
    () => avatarPicker?.resolveIconUrl?.(metadata.values.iconUrl),
    [avatarPicker, metadata.values.iconUrl],
  );

  /* Every outcome reaching here saved the application; the panel notifies once this returns. */
  const handleSavePanelSaved = useCallback(() => {
    /*
     * Best-effort and not awaited: a full uncached listing can take seconds,
     * and the catalog picks the saved application up when it lands.
     */
    void refetchDeployments().catch(() => undefined);
    setIsSavePanelOpen(false);
    allowNextNavigation();
    navigate(ROUTES.Catalog);
  }, [allowNextNavigation, navigate, refetchDeployments]);

  return {
    isSavePanelFlow,
    openSavePanel,
    isSavePanelOpen,
    saveAdapter,
    handleSavePanelClose,
    handleSavePanelSaved,
    savePanelDependencyValues,
    savedVersion,
    currentFolderPath,
    hasUploadedIcon,
    savePanelIconUrl,
  };
};
