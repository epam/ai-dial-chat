import {
  Catalog,
  type CatalogContentFileTreeRenderProps,
  type CatalogFolderRoot,
  CatalogFolderRootKind,
  type CatalogItem,
} from '@epam/ai-dial-catalog';
import {
  CatalogCreationType,
  type DeploymentItemDto,
  type DialToolsetDto,
  type PromptResponseDto,
  type SkillMetadataItemDto,
} from '@epam/ai-dial-chat-api-client';
import {
  type CatalogEditNavigationLabels,
  type CatalogEditNavigationUrls,
  canEditShareAccess,
  findDeploymentByIdOrReference,
  findSchemaDisplayName,
  resolveFavoriteEntityType,
  type ToolsetCredentialsLabels,
  useCatalogEditNavigation,
  useCatalogToolsetCredentials,
} from '@epam/ai-dial-chat-hooks';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { SkillContentFileTree } from '@epam/ai-dial-skills';
import { LiveRegion, LiveRegionElement } from '@epam/ai-dial-ui-kit';
import type { FC } from 'react';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { PICKER_VISIBLE_TYPES } from '../../constants/catalog';
import { PAGE_HEADER_ROW_CLASS } from '../../constants/layout';
import {
  CatalogI18nKeys,
  ToolsetEditorI18nKeys,
} from '../../constants/translation-keys';
import { useAppConfig, useFeatureFlag } from '../../context/AppConfigContext';
import { useUser } from '../../context/auth/UserContext';
import { useDeployments } from '../../context/DeploymentsContext';
import { useFavoriteApplications } from '../../context/FavoriteApplicationsContext';
import { useNotification } from '../../context/NotificationContext';
import { usePrompts } from '../../context/PromptsContext';
import { useSkills } from '../../context/SkillsContext';
import { useCatalogCreationPermissions } from '../../hooks/catalog/useCatalogCreationPermissions';
import { useCatalogPublishController } from '../../hooks/catalog/useCatalogPublishController';
import { useCatalogViewLabels } from '../../hooks/catalog/useCatalogViewLabels';
import { useLanguage } from '../../hooks/language/useLanguage';
import { useSkillArchiveImport } from '../../hooks/skills/useSkillArchiveImport';
import { useCanEditUnitEntity } from '../../hooks/useCanEditUnitEntity';
import { useCatalogActiveTabPreference } from '../../hooks/useCatalogActiveTabPreference/useCatalogActiveTabPreference';
import { useCatalogItemActions } from '../../hooks/useCatalogItemActions/useCatalogItemActions';
import { useCatalogItems } from '../../hooks/useCatalogItems/useCatalogItems';
import { useCatalogSharing } from '../../hooks/useCatalogSharing/useCatalogSharing';
import { useCatalogSortFilterPreference } from '../../hooks/useCatalogSortFilterPreference/useCatalogSortFilterPreference';
import { useOperationNotification } from '../../hooks/useOperationNotification';
import { useUiFeature } from '../../hooks/useUiFeature';
import { deleteApplication } from '../../server-api/applications';
import { deletePrompt } from '../../server-api/prompts.api';
import { deleteSkill } from '../../server-api/skills.api';
import {
  deleteToolset,
  getToolset,
  loginToolset,
  logoutToolset,
  repairToolset,
} from '../../server-api/toolsets';
import { AppsEditorQuery } from '../../types/apps-editor';
import { CatalogQuery } from '../../types/catalog';
import { EditorQuery } from '../../types/editor-query';
import { EntityOperation } from '../../types/entity-notification';
import { ROUTES } from '../../types/routes';
import { resolveCatalogItemEntity } from '../../utils/entity-notification';
import { buildDeploymentFolderLabels } from '../../utils/map-deployment-to-catalog-item';
import { ApplicationCredentials } from '../ApplicationCredentials/ApplicationCredentials';
import SharePopoverContainer from '../SharePopoverContainer/SharePopoverContainer';
import SkillArchiveUploadDialog from '../SkillArchiveUploadDialog/SkillArchiveUploadDialog';

/* The details panel draws a skill's files with the same file-manager tree as the skill editor. */
const renderContentFileTree = (props: CatalogContentFileTreeRenderProps) => (
  <SkillContentFileTree {...props} />
);

/* Entity types built from the deployments listing (`useDeployments`): models, applications, and toolsets with MCP applications. */
const DEPLOYMENT_LISTING_TYPES: readonly CatalogEntityType[] = [
  CatalogEntityType.Model,
  CatalogEntityType.Agent,
  CatalogEntityType.Toolset,
];

/* The page heading uses the kit h1 scale and the shared header row. */
const CATALOG_STYLES = {
  typography: { pageHeadingFontClassName: 'dial-h1-text' },
  headingRowClassName: PAGE_HEADER_ROW_CLASS,
};

/** Props for `CatalogView`. */
interface Props {
  /**
   * Renders the catalog for read-only model selection (e.g. inside a picker
   * modal): hides the "Create" button and highlights the currently selected
   * deployment's card. Default: false.
   */
  isSelectorMode?: boolean;
  /** Called after a card selection commits in picker mode, so the host can close the modal. */
  onClose?: () => void;
  /**
   * Called with the selected deployment's id when a card is picked in
   * selector mode, instead of committing the pick to `DeploymentsContext`.
   * Omit to keep the default behavior (updates the chat input's own
   * selected deployment via `setSelectedItemId`).
   */
  onSelect?: (id: string) => void;
  /**
   * Entity types shown while `isSelectorMode` is true. Defaults to
   * `PICKER_VISIBLE_TYPES` (models and agents only), matching the existing
   * model/agent picker.
   */
  visibleTypes?: ReadonlySet<CatalogEntityType>;
  /**
   * Whether the dialog's `Suspense` fallback (`CatalogViewSkeleton`) was
   * drawn before this catalog mounted. Only then does the catalog draw its own
   * skeleton without the show delay, carrying the fallback's on; a catalog
   * whose chunk was already loaded keeps the delay, so a fast load never
   * flashes a skeleton. Default: false.
   */
  isFallbackSkeletonDrawn?: boolean;
  /**
   * Renders the Browse cards and list across the full width of the content
   * area instead of the centered 1180 px column, so wide screens show no
   * empty gutters beside the cards. Default: false.
   */
  isFullWidth?: boolean;
}

const CatalogView: FC<Props> = ({
  isSelectorMode = false,
  onClose,
  onSelect,
  visibleTypes = PICKER_VISIBLE_TYPES,
  isFullWidth = false,
  isFallbackSkeletonDrawn = false,
}) => {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const itemIdParam = searchParams.get(CatalogQuery.ItemId) ?? undefined;
  const [initialDetailsItemId, setInitialDetailsItemId] = useState(itemIdParam);

  /*
   * `itemId` is a one-shot signal — from a shared-invitation redirect (see
   * SharedInvitationPage) or the skill editor after a create — meant to open
   * the details panel once. Clearing it here keeps it from lingering in the
   * URL, so a later navigation back to the same deployment's shared link isn't
   * ignored just because the param still equals a value Catalog already
   * consumed once before. The id itself is held in state until the item is
   * listed (see below): the catalog may still be loading when the param is
   * cleared.
   */
  useEffect(() => {
    if (!itemIdParam) return;
    setInitialDetailsItemId(itemIdParam);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(CatalogQuery.ItemId);
        return next;
      },
      { replace: true },
    );
  }, [itemIdParam, setSearchParams]);

  const { showSuccessNotification, showErrorNotification, showNotification } =
    useNotification();
  const { notifyOperationSuccess } = useOperationNotification();
  const { user } = useUser();
  const isAdmin = user?.isAdmin ?? false;
  const { config } = useAppConfig();
  const dialCoreExternalUrl = config.dialCoreExternalUrl;
  const themesBaseUrl = config.themesBaseUrl;
  const {
    items: deployments,
    selectedItemId,
    isLoading: isDeploymentsLoading,
    schemas,
    toolsets,
    setSelectedItemId,
    refetchToolsets,
    refetchDeployments,
  } = useDeployments();
  const {
    favoriteIds,
    isLoading: isFavoritesLoading,
    toggleFavorite,
  } = useFavoriteApplications();
  const {
    sortKey,
    setSortKey,
    filterTopics: persistedFilterTopics,
    setFilterTopics,
    folderSelection: persistedFolderSelection,
    setFolderSelection,
  } = useCatalogSortFilterPreference();

  const isCatalogEnabled = useUiFeature(OverlayFeature.Catalog);
  const isCatalogHideMyAppsEnabled = useUiFeature(
    OverlayFeature.CatalogHideMyApps,
  );
  const isToolsetsEnabled = useUiFeature(OverlayFeature.Toolsets);
  const isApplicationAuthCapable = useFeatureFlag('liveChatInteraction');
  const isApplicationAuthEnabled = useUiFeature(
    OverlayFeature.LiveChatInteraction,
  );
  const renderCredentials = useCallback(
    (item: CatalogItem) => {
      if (
        item.type !== CatalogEntityType.Agent ||
        !isApplicationAuthCapable ||
        !isApplicationAuthEnabled
      )
        return null;
      return <ApplicationCredentials key={item.id} appId={item.id} />;
    },
    [isApplicationAuthCapable, isApplicationAuthEnabled],
  );
  const isCustomAppsEnabled = useUiFeature(OverlayFeature.CustomApps);
  const isSchemaAppsEnabled = useUiFeature(OverlayFeature.SchemaApps);
  const isHideCustomAppCreationEnabled = useUiFeature(
    OverlayFeature.HideCustomAppCreation,
  );
  const isPromptsEnabled = useUiFeature(OverlayFeature.Prompts);
  const isSkillsEnabled = useUiFeature(OverlayFeature.Skills);
  const isUsagePageHidden = useUiFeature(OverlayFeature.HideUsagePage);

  const {
    prompts,
    sharedWithMe: sharedPrompts,
    publicPrompts,
    isLoading: isPromptsLoading,
    error: promptsError,
    refetchPrompts,
  } = usePrompts();

  const {
    skills,
    sharedWithMe: sharedSkills = [],
    publicSkills,
    isLoading: isSkillsLoading,
    error: skillsError,
    refetchSkills,
  } = useSkills();

  const {
    isDialogOpen: isSkillArchiveDialogOpen,
    statusMessage: skillArchiveStatusMessage,
    errorText: skillArchiveErrorText,
    isUploading: isSkillArchiveUploading,
    openDialog: openSkillArchiveDialog,
    closeDialog: closeSkillArchiveDialog,
    handleFilesSelected: handleSkillArchiveFilesSelected,
    handleFilesRejected: handleSkillArchiveFilesRejected,
  } = useSkillArchiveImport();

  /* A picker waits only for the listings whose types it shows; the full catalog waits for all of them. */
  const isDeploymentsListShown =
    !isSelectorMode ||
    DEPLOYMENT_LISTING_TYPES.some((type) => visibleTypes.has(type));
  const isSkillsListShown =
    !isSelectorMode || visibleTypes.has(CatalogEntityType.Skill);
  /* Prompts are listed only when the feature is on. */
  const isPromptsListShown =
    isPromptsEnabled &&
    (!isSelectorMode || visibleTypes.has(CatalogEntityType.Prompt));
  /* Every listing the items are built from; until all have settled, an empty tab is unknown, not empty. */
  const isItemsLoading =
    (isDeploymentsLoading && isDeploymentsListShown) ||
    (isSkillsLoading && isSkillsListShown) ||
    (isPromptsLoading && isPromptsListShown);
  const isLoading = isItemsLoading || isFavoritesLoading;

  /* Labelled like the items' own folder paths, so an item's first segment
     matches its root. Personal is dropped while owned items are hidden. */
  const folderRoots = useMemo<CatalogFolderRoot[]>(() => {
    const labels = buildDeploymentFolderLabels(t);
    const roots: CatalogFolderRoot[] = [
      { kind: CatalogFolderRootKind.Personal, label: labels.personal },
      { kind: CatalogFolderRootKind.Shared, label: labels.shared },
      { kind: CatalogFolderRootKind.Organization, label: labels.public },
    ];
    return isCatalogHideMyAppsEnabled
      ? roots.filter((root) => root.kind !== CatalogFolderRootKind.Personal)
      : roots;
  }, [t, isCatalogHideMyAppsEnabled]);

  /*
   * A skill-listing failure is reported once and leaves the rest of the
   * catalog usable — deployments, toolsets, and prompts load independently.
   */
  useEffect(() => {
    if (skillsError == null) return;
    showErrorNotification({ message: t(CatalogI18nKeys.SkillsLoadError) });
  }, [skillsError, showErrorNotification, t]);

  const { canEdit: canEditUnitEntity } = useCanEditUnitEntity();
  const canEditPublicPrompt = useCallback(
    (prompt: PromptResponseDto) =>
      canEditUnitEntity(prompt.id, CatalogEntityType.Prompt),
    [canEditUnitEntity],
  );

  const canEditPublicApplication = useCallback(
    (deployment: DeploymentItemDto) =>
      canEditUnitEntity(deployment.id, CatalogEntityType.Agent),
    [canEditUnitEntity],
  );
  const canEditPublicToolset = useCallback(
    (toolset: DialToolsetDto) =>
      canEditUnitEntity(toolset.id, CatalogEntityType.Toolset),
    [canEditUnitEntity],
  );
  const canEditPublicSkill = useCallback(
    (skill: SkillMetadataItemDto) =>
      canEditUnitEntity(skill.url, CatalogEntityType.Skill),
    [canEditUnitEntity],
  );

  // Same for prompts: without it the Prompts tab silently disappears.
  useEffect(() => {
    if (!isPromptsEnabled || promptsError == null) return;
    showErrorNotification({ message: t(CatalogI18nKeys.PromptsLoadError) });
  }, [isPromptsEnabled, promptsError, showErrorNotification, t]);

  const {
    quickAppDeploymentIds,
    catalogItems,
    visibleCatalogItems,
    reconciledFilterTopics,
    reconciledFolderSelection,
    availableTabIds,
    favorites,
    onFetchDetails,
    onLoadContentFile,
    onLoadSkillDetailsFile,
  } = useCatalogItems({
    schemas,
    deployments,
    favoriteIds,
    t,
    language,
    toolsets,
    isAdmin,
    dialCoreExternalUrl,
    themesBaseUrl,
    isToolsetsEnabled,
    isCustomAppsEnabled,
    isPromptsEnabled,
    isSkillsEnabled,
    prompts,
    sharedPrompts,
    publicPrompts,
    canEditPublicPrompt,
    canEditPublicSkill,
    canEditPublicToolset,
    canEditPublicApplication,
    skills,
    sharedSkills,
    publicSkills,
    isSelectorMode,
    visibleTypes,
    isCatalogHideMyAppsEnabled,
    persistedFilterTopics,
    persistedFolderSelection,
    folderRoots,
    isLoading,
  });

  /*
   * Released once the item is listed: Catalog's own effect (a child, so it
   * runs first in the same commit) has opened the panel by then, and handing
   * it `undefined` afterwards resets its applied-id guard for the next signal.
   */
  useEffect(() => {
    if (
      initialDetailsItemId != null &&
      visibleCatalogItems.some((item) => item.id === initialDetailsItemId)
    ) {
      setInitialDetailsItemId(undefined);
    }
  }, [initialDetailsItemId, visibleCatalogItems]);

  const { activeTab, setActiveTab } =
    useCatalogActiveTabPreference(availableTabIds);

  const { titles, detailsTexts, detailsLimitsFooterNote } =
    useCatalogViewLabels({ availableTabIds, isUsagePageHidden });

  const toolsetCredentialsLabels: ToolsetCredentialsLabels = useMemo(() => {
    const formatMessage =
      (key: CatalogI18nKeys) =>
      ({ name, version }: { name: string; version?: string }) =>
        t(key, { name, version });
    return {
      loginSuccessTitle: t(CatalogI18nKeys.CredentialsLoginSuccessTitle),
      loginSuccess: {
        user: formatMessage(CatalogI18nKeys.CredentialsLoginSuccessUser),
        org: formatMessage(CatalogI18nKeys.CredentialsLoginSuccessOrg),
        global: formatMessage(CatalogI18nKeys.CredentialsLoginSuccessGlobal),
      },
      apiKeyAddedSuccessTitle: t(
        CatalogI18nKeys.CredentialsApiKeyAddedSuccessTitle,
      ),
      apiKeyAddedSuccess: {
        user: formatMessage(CatalogI18nKeys.CredentialsApiKeyAddedSuccessUser),
        org: formatMessage(CatalogI18nKeys.CredentialsApiKeyAddedSuccessOrg),
        global: formatMessage(
          CatalogI18nKeys.CredentialsApiKeyAddedSuccessGlobal,
        ),
      },
      logoutSuccessTitle: t(CatalogI18nKeys.CredentialsLogoutSuccessTitle),
      logoutSuccess: {
        user: formatMessage(CatalogI18nKeys.CredentialsLogoutSuccessUser),
        org: formatMessage(CatalogI18nKeys.CredentialsLogoutSuccessOrg),
        global: formatMessage(CatalogI18nKeys.CredentialsLogoutSuccessGlobal),
      },
      apiKeyDeletedSuccessTitle: t(
        CatalogI18nKeys.CredentialsApiKeyDeletedSuccessTitle,
      ),
      apiKeyDeletedSuccess: {
        user: formatMessage(
          CatalogI18nKeys.CredentialsApiKeyDeletedSuccessUser,
        ),
        org: formatMessage(CatalogI18nKeys.CredentialsApiKeyDeletedSuccessOrg),
        global: formatMessage(
          CatalogI18nKeys.CredentialsApiKeyDeletedSuccessGlobal,
        ),
      },
      popupBlockedError: t(ToolsetEditorI18nKeys.ErrorPopupBlocked),
      loginFailedError: t(ToolsetEditorI18nKeys.ErrorLoginFailed),
      logoutFailedError: t(ToolsetEditorI18nKeys.ErrorLogoutFailed),
    };
  }, [t]);

  const toolsetRepair = useMemo(
    () => ({
      repairToolset,
      labels: {
        success: t(CatalogI18nKeys.DetailsRepairSuccess),
        authServerUnavailableError: t(
          CatalogI18nKeys.DetailsRepairAuthServerUnavailableError,
        ),
        failedError: t(CatalogI18nKeys.DetailsRepairError),
      },
    }),
    [t],
  );

  const { handleLogin, handleLogout, handleRepair } =
    useCatalogToolsetCredentials({
      isAdmin,
      toolsets,
      refetchToolsets,
      callbackPath: ROUTES.ToolsetSignIn,
      loginToolset,
      logoutToolset,
      getToolset,
      repair: toolsetRepair,
      labels: toolsetCredentialsLabels,
      onNotify: showNotification,
    });

  const {
    onToggleFavorite,
    handleUseInChat,
    handleCardSelect,
    handleDownload,
    isDownloadVisible,
    isPrimaryActionVisible,
    renderContentFilePreview,
  } = useCatalogItemActions({
    t,
    navigate,
    onClose,
    onSelect,
    setSelectedItemId,
    catalogItems,
    isLoading,
    toggleFavorite,
    showSuccessNotification,
    showErrorNotification,
    notifyOperationSuccess,
    onLoadSkillDetailsFile,
  });

  const publishProps = useCatalogPublishController({
    isSelectorMode,
    isAdmin,
    deployments,
    toolsets,
    schemas,
    notifyOperationSuccess,
    showSuccessNotification,
    refetchToolsets,
    refetchSkills,
    refetchPrompts,
    refetchDeployments,
  });

  const {
    isShareVisible,
    isUnshareVisible,
    isRevokeShareVisible,
    handleUnshare,
    handleRevokeShare,
    handleFetchRecipientsCount,
  } = useCatalogSharing({
    t,
    refetchToolsets,
    refetchSkills,
    refetchPrompts,
    refetchDeployments,
    selectedItemId,
    setSelectedItemId,
    showSuccessNotification,
    showErrorNotification,
  });

  const catalogEditUrls: CatalogEditNavigationUrls = useMemo(() => {
    const buildUrl = (route: string, params: Record<string, string>) =>
      `${route}?${new URLSearchParams(params).toString()}`;
    return {
      buildPromptEditUrl: (id) =>
        buildUrl(ROUTES.PromptEditor, { [EditorQuery.Id]: id }),
      buildPromptCreateUrl: () => ROUTES.PromptEditor,
      buildSkillEditUrl: (id) =>
        buildUrl(ROUTES.SkillEditor, { [EditorQuery.Id]: id }),
      buildSkillCreateUrl: () => ROUTES.SkillEditor,
      buildToolsetEditUrl: (id) =>
        buildUrl(ROUTES.ToolsetEditor, { [EditorQuery.Id]: id }),
      buildToolsetCreateUrl: () => ROUTES.ToolsetEditor,
      buildCustomAppEditUrl: (id) =>
        buildUrl(ROUTES.CustomAppEditor, { [EditorQuery.Id]: id }),
      buildCustomAppCreateUrl: () => ROUTES.CustomAppEditor,
      buildQuickAppEditUrl: (schemaId, appId) =>
        buildUrl(ROUTES.AppsEditor, {
          [AppsEditorQuery.Schema]: schemaId,
          [AppsEditorQuery.AppId]: appId,
        }),
      buildQuickAppCreateUrl: (schemaId) =>
        buildUrl(ROUTES.AppsEditor, { [AppsEditorQuery.Schema]: schemaId }),
    };
  }, []);

  const catalogEditNavigationLabels: CatalogEditNavigationLabels = useMemo(
    () => ({
      createToolset: t(CatalogI18nKeys.CreateToolset),
      createCustomApp: t(CatalogI18nKeys.CreateCustomApp),
      createSkill: t(CatalogI18nKeys.CreateSkill),
      createSkillWriteInstructions: t(
        CatalogI18nKeys.CreateSkillWriteInstructions,
      ),
      createSkillUpload: t(CatalogI18nKeys.CreateSkillUpload),
      createPrompt: t(CatalogI18nKeys.CreatePrompt),
      createRunners: t(CatalogI18nKeys.CreateRunners),
      deleteError: t(CatalogI18nKeys.DetailsDeleteError),
    }),
    [t],
  );

  const handleDeleteSuccess = useCallback(
    (item: CatalogItem) => {
      const deployment = findDeploymentByIdOrReference(deployments, item.id);
      notifyOperationSuccess(
        resolveCatalogItemEntity(item.type, deployment, schemas),
        EntityOperation.Deleted,
        {
          name: item.name,
          type: findSchemaDisplayName(
            schemas,
            deployment?.applicationTypeSchemaId,
          ),
        },
      );

      /*
       * A deleted item's id stays in the user-config favourites unless it is
       * removed here, and an item re-created later at the same resource path
       * would come back already starred ([#9143](https://github.com/epam/ai-dial-chat/issues/9143)). The delete itself has
       * succeeded, so a failed cleanup is only logged.
       */
      if (!favoriteIds.has(item.id)) return;
      const removeFavorite = async () => {
        try {
          await toggleFavorite(
            item.id,
            false,
            resolveFavoriteEntityType(item.type),
          );
        } catch (err) {
          console.warn(
            '[CatalogView] Failed to remove deleted item from favourites',
            err,
          );
        }
      };
      void removeFavorite();
    },
    [deployments, favoriteIds, notifyOperationSuccess, schemas, toggleFavorite],
  );

  /* Creation decisions narrow only the Create menu; the feature flags above
   * still govern listing and editing on their own. */
  const { canCreateType, canCreateSchema } = useCatalogCreationPermissions();

  const {
    handleEdit,
    handleDelete,
    createOptions,
    createSearch,
    createMenuByType,
    hasCreateOptions,
  } = useCatalogEditNavigation({
    deployments,
    isCustomAppsEnabled,
    isSchemaAppsEnabled,
    isHideCustomAppCreationEnabled,
    isToolsetsEnabled,
    isPromptsEnabled,
    schemas,
    urls: catalogEditUrls,
    onNavigate: navigate,
    deletePrompt,
    deleteToolset,
    deleteSkill,
    deleteApplication,
    refetchPrompts,
    refetchToolsets,
    refetchSkills,
    refetchDeployments,
    onDeleteSuccess: handleDeleteSuccess,
    labels: catalogEditNavigationLabels,
    onNotify: showErrorNotification,
    onSkillUploadClick: openSkillArchiveDialog,
    canCreateCustomApp: canCreateType(CatalogCreationType.CustomApp),
    canCreateToolset: canCreateType(CatalogCreationType.Toolset),
    canCreatePrompt: canCreateType(CatalogCreationType.Prompt),
    canCreateSkill: canCreateType(CatalogCreationType.Skill),
    canCreateSchema,
  });

  if (!isCatalogEnabled && !isSelectorMode) {
    return null;
  }

  return (
    <>
      <SkillArchiveUploadDialog
        isOpen={isSkillArchiveDialogOpen}
        errorText={skillArchiveErrorText}
        isUploading={isSkillArchiveUploading}
        onClose={closeSkillArchiveDialog}
        onFilesSelected={handleSkillArchiveFilesSelected}
        onFilesRejected={handleSkillArchiveFilesRejected}
      />
      <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
        {skillArchiveStatusMessage}
      </LiveRegion>
      <Catalog
        items={visibleCatalogItems}
        isLoading={isItemsLoading}
        isFavoritesLoading={
          isFavoritesLoading || (isItemsLoading && favoriteIds.size > 0)
        }
        /* Drawn at once only to carry on a fallback skeleton the dialog already drew. */
        isSkeletonDelayed={!isFallbackSkeletonDrawn}
        /* A single-type picker builds no tab row, so none is held while it loads. */
        isTabRowHeld={!isSelectorMode || visibleTypes.size > 1}
        favorites={favorites}
        createOptions={createOptions}
        createSearch={createSearch}
        createMenuByTab={createMenuByType}
        hideCreateButton={isSelectorMode || !hasCreateOptions}
        hidePageTitle={isSelectorMode}
        isFullWidth={isFullWidth}
        selectedItemId={
          isSelectorMode ? (selectedItemId ?? undefined) : undefined
        }
        initialDetailsItemId={initialDetailsItemId}
        onCardClick={isSelectorMode ? handleCardSelect : undefined}
        sortKey={isSelectorMode ? undefined : sortKey}
        onSortChange={isSelectorMode ? undefined : setSortKey}
        filterTopics={isSelectorMode ? undefined : reconciledFilterTopics}
        onFilterTopicsChange={isSelectorMode ? undefined : setFilterTopics}
        folderRoots={folderRoots}
        folderSelection={isSelectorMode ? undefined : reconciledFolderSelection}
        onFolderSelectionChange={
          isSelectorMode ? undefined : setFolderSelection
        }
        activeTab={isSelectorMode ? undefined : activeTab}
        onActiveTabChange={isSelectorMode ? undefined : setActiveTab}
        onFetchDetails={onFetchDetails}
        onToggleFavorite={onToggleFavorite}
        onUseInChat={handleUseInChat}
        onLogin={handleLogin}
        renderCredentials={renderCredentials}
        onLogout={handleLogout}
        onRepair={handleRepair}
        onEdit={handleEdit}
        onDownload={handleDownload}
        isDownloadVisible={isDownloadVisible}
        onLoadContentFile={onLoadContentFile}
        renderContentFilePreview={renderContentFilePreview}
        renderContentFileTree={renderContentFileTree}
        onDelete={handleDelete}
        onUnshare={handleUnshare}
        isUnshareVisible={isUnshareVisible}
        onRevokeShare={handleRevokeShare}
        onFetchRecipientsCount={handleFetchRecipientsCount}
        isRevokeShareVisible={isRevokeShareVisible}
        isPrimaryActionVisible={isPrimaryActionVisible}
        {...publishProps}
        shareOverlay={(item, onClose) => (
          <SharePopoverContainer
            itemId={item.id}
            canEditAccess={canEditShareAccess(item.type)}
            isQuickApp={quickAppDeploymentIds.has(item.id)}
            onClose={onClose}
          />
        )}
        isShareVisible={isShareVisible}
        styles={CATALOG_STYLES}
        titles={titles}
        /* The Limits tab lists only the model's own limits, so it points to
           the page with the user's full picture — unless a host hides it. */
        detailsLimitsFooterNote={detailsLimitsFooterNote}
        detailsTexts={detailsTexts}
      />
    </>
  );
};

export default memo(CatalogView);
