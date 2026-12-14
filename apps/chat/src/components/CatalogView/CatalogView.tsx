import {
  Catalog,
  type CatalogContentFileTreeRenderProps,
  type CatalogFolderRoot,
  CatalogFolderRootKind,
  type CatalogItem,
  CredentialsLevel,
  ToolsetAuthenticationType,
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
  toPublishEntityType,
  type ToolsetCredentialsLabels,
  useCatalogEditNavigation,
  useCatalogToolsetCredentials,
} from '@epam/ai-dial-chat-hooks/catalog';
import {
  getOrgUnitNamespace,
  getCatalogPublishDirectAvailability,
  NO_DIRECT_AVAILABILITY,
  OrgUnitFolderGuardPurpose,
  toPublishDisabledReason,
} from '@epam/ai-dial-chat-hooks/utils';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import type { PublishDependency } from '@epam/ai-dial-publish-panel';
import { SkillContentFileTree } from '@epam/ai-dial-skills';
import { LiveRegion, LiveRegionElement } from '@epam/ai-dial-ui-kit';
import type { FC } from 'react';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { PICKER_VISIBLE_TYPES } from '../../constants/catalog';
import { CONFIRMATION_BOLD_COMPONENTS } from '../../constants/confirmation-copy';
import { PAGE_HEADER_ROW_CLASS } from '../../constants/layout';
import {
  ApiI18nKeys,
  AuthI18nKeys,
  BasicI18nKeys,
  ButtonsI18nKeys,
  CatalogI18nKeys,
  ChatI18nKeys,
  FavoritesI18nKeys,
  NavigationI18nKeys,
  PublishI18nKeys,
  ToolsetEditorI18nKeys,
  ResourceSavePanelI18nKeys,
} from '../../constants/translation-keys';
import {
  useAppConfig,
  useFeatureFlag,
  usePublishAccessRulesEnabled,
} from '../../context/AppConfigContext';
import { useUser } from '../../context/auth/UserContext';
import { useDeployments } from '../../context/DeploymentsContext';
import { useFavoriteApplications } from '../../context/FavoriteApplicationsContext';
import { useNotification } from '../../context/NotificationContext';
import { useOrgUnitsContext } from '../../context/OrgUnitsContext';
import { usePrompts } from '../../context/PromptsContext';
import { useSkills } from '../../context/SkillsContext';
import { useCatalogCreationPermissions } from '../../hooks/catalog/useCatalogCreationPermissions';
import { useLanguage } from '../../hooks/language/useLanguage';
import { useOrgUnitFolderGuards } from '../../hooks/publish/useOrgUnitFolderGuards';
import { usePublishErrorNotification } from '../../hooks/publish/usePublishErrorNotification';
import { usePublishFolders } from '../../hooks/publish/usePublishFolders';
import { useResourceVersionHistory } from '../../hooks/publish/useResourceVersionHistory';
import { useUnpublishDirectCheck } from '../../hooks/publish/useUnpublishDirectCheck';
import { useSkillArchiveImport } from '../../hooks/skills/useSkillArchiveImport';
import { useCanEditUnitEntity } from '../../hooks/useCanEditUnitEntity';
import { useCatalogActiveTabPreference } from '../../hooks/useCatalogActiveTabPreference/useCatalogActiveTabPreference';
import { useCatalogItemActions } from '../../hooks/useCatalogItemActions/useCatalogItemActions';
import { useCatalogItems } from '../../hooks/useCatalogItems/useCatalogItems';
import { useCatalogPublishing } from '../../hooks/useCatalogPublishing/useCatalogPublishing';
import { useCatalogSharing } from '../../hooks/useCatalogSharing/useCatalogSharing';
import { useCatalogSortFilterPreference } from '../../hooks/useCatalogSortFilterPreference/useCatalogSortFilterPreference';
import { useOperationNotification } from '../../hooks/useOperationNotification';
import { useUserProfile } from '../../hooks/user-profile/useUserProfile';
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
import {
  NotifiableEntity,
  EntityOperation,
} from '../../types/entity-notification';
import { ROUTES } from '../../types/routes';
import {
  getCatalogEmptyDescription,
  getCatalogEmptyTitle,
  getCatalogMyAppsEmptyTitle,
  getCatalogNoResultsTitle,
  getCatalogSearchPlaceholder,
} from '../../utils/catalog';
import { resolveCatalogItemEntity } from '../../utils/entity-notification';
import { buildDeploymentFolderLabels } from '../../utils/map-deployment-to-catalog-item';
import {
  getAccessRulesLabels,
  getPublishAuthorLabels,
  getPublishApprovalLabels,
  getApplicationPublishDependenciesLabels,
  getPublishDependenciesEntityKey,
  getPublishDependenciesLabels,
  getPublishPanelCommonLabels,
} from '../../utils/publish';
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
  const [publishOpenItem, setPublishOpenItem] = useState<CatalogItem>();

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
  /* The publish panel pre-fills its author field with this; the catalog lib cannot read the session itself. */
  const { displayName } = useUserProfile();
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

  /*
   * Names only the entity types actually on offer, so a picker restricted to
   * agents doesn't advertise models and toolsets the user cannot reach.
   */
  const searchPlaceholder = useMemo(
    () => getCatalogSearchPlaceholder(availableTabIds, t),
    [availableTabIds, t],
  );

  const publishEntityType =
    publishOpenItem && toPublishEntityType(publishOpenItem.type);
  const {
    isDestinationUsable,
    getDisabledReason: getPublishFolderReason,
    canCreateFolderIn: canCreatePublishFolderIn,
  } = useOrgUnitFolderGuards({
    purpose: OrgUnitFolderGuardPurpose.Publish,
    namespace: publishEntityType
      ? getOrgUnitNamespace(publishEntityType)
      : undefined,
    isActive: !isSelectorMode && publishOpenItem != null,
    shouldRefreshOnOpen: true,
    isQuickApp:
      publishOpenItem != null &&
      resolveCatalogItemEntity(
        publishOpenItem.type,
        findDeploymentByIdOrReference(deployments, publishOpenItem.id),
        schemas,
      ) === NotifiableEntity.QuickApp,
  });

  const {
    folderItems: publishFolderItems,
    expandedPaths: publishExpandedPaths,
    loadingPaths: publishLoadingPaths,
    onExpandedPathsChange: onPublishExpandedPathsChange,
    onCreatePublishFolder,
    rememberPublishFolder,
    hasPublishWriteAccess,
  } = usePublishFolders({ canPublishTo: isDestinationUsable });

  const showPublishError = usePublishErrorNotification();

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

  const {
    getPublishHistory,
    getPublishDependencies,
    handlePublish,
    handleFetchExistingRules,
    handlePublishDirectly,
    handleUnpublish,
    handlePublishSuccess,
    handlePublishError,
    checkTargetExists,
    isTargetTakenError,
    isPublishVisible,
    isUnpublishVisible,
  } = useCatalogPublishing({
    deployments,
    toolsets,
    schemas,
    rememberPublishFolder,
    notifyOperationSuccess,
    showSuccessNotification,
    refetchToolsets,
    refetchSkills,
    refetchPrompts,
    refetchDeployments,
    showPublishError,
    isAdmin,
  });

  /*
   * The catalog lib reports no "details opened" event, but the details panel
   * asks for an item's publish history as soon as it shows one that
   * `isUnpublishVisible` accepts. A history with at least one folder for such
   * an item is the signal that an Unpublish can be offered, so only then are
   * the org-unit rights the unpublish copy is chosen from loaded, once and not
   * per item. The history itself is passed through unchanged.
   */
  const [hasUnpublishableItemOpened, setHasUnpublishableItemOpened] =
    useState(false);
  const getPublishHistoryAndLoadRights = useCallback(
    async (item: CatalogItem) => {
      const history = await getPublishHistory(item);
      if (history.length > 0 && isUnpublishVisible(item)) {
        setHasUnpublishableItemOpened(true);
      }
      return history;
    },
    [getPublishHistory, isUnpublishVisible],
  );
  const isUnpublishDirectFor = useUnpublishDirectCheck({
    isActive: !isSelectorMode && hasUnpublishableItemOpened,
  });
  const isUnpublishDirect = useCallback(
    (_item: CatalogItem, folderPath: string[]) =>
      isUnpublishDirectFor([folderPath.join('/')]),
    [isUnpublishDirectFor],
  );

  const orgUnits = useOrgUnitsContext();
  const isOrgUnitsEnabled = useFeatureFlag('orgUnitsEnabled');
  /* Access rules and org units are mutually exclusive; rules are offered only while org units are off. */
  const arePublishAccessRulesEnabled = usePublishAccessRulesEnabled();
  const publishAccessRulesLabels = useMemo(
    () => (arePublishAccessRulesEnabled ? getAccessRulesLabels(t) : undefined),
    [arePublishAccessRulesEnabled, t],
  );

  /* The mode is decided on the client from the user's unit rights, as the Save panel does; DIAL Core stays the authority. */
  const getPublishDirectAvailabilityFor = useCallback(
    (
      item: CatalogItem,
      folderPath: string[],
      dependencies: PublishDependency[],
    ) =>
      isOrgUnitsEnabled
        ? getCatalogPublishDirectAvailability(
            item.type,
            folderPath,
            dependencies,
            orgUnits,
          )
        : NO_DIRECT_AVAILABILITY,
    [isOrgUnitsEnabled, orgUnits],
  );

  const canPublishDirectlyTo = useCallback(
    (
      item: CatalogItem,
      folderPath: string[],
      dependencies: PublishDependency[],
    ) =>
      getPublishDirectAvailabilityFor(item, folderPath, dependencies).isDirect,
    [getPublishDirectAvailabilityFor],
  );

  const getPublishDirectUnavailableNote = useCallback(
    (
      item: CatalogItem,
      folderPath: string[],
      dependencies: PublishDependency[],
    ) => {
      const { missingTypes, hasFolderReference } =
        getPublishDirectAvailabilityFor(item, folderPath, dependencies);
      if (hasFolderReference) {
        return t(CatalogI18nKeys.PublishDirectUnavailableFolder);
      }
      if (missingTypes.length === 0) return undefined;
      const { typeLabels } = getApplicationPublishDependenciesLabels(t);
      return t(CatalogI18nKeys.PublishDirectUnavailableDependencies, {
        types: missingTypes
          .map((type) => typeLabels?.[type] ?? type)
          .join(', '),
      });
    },
    [getPublishDirectAvailabilityFor, t],
  );

  const handlePublishOpenChange = useCallback(
    (isOpen: boolean, item: CatalogItem) =>
      setPublishOpenItem(isOpen ? item : undefined),
    [],
  );
  const versionHistory = useResourceVersionHistory(
    publishOpenItem?.id ?? '',
    publishOpenItem?.type ?? CatalogEntityType.Agent,
    publishOpenItem != null,
  );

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
        isPublishVisible={isPublishVisible}
        getPublishHistory={getPublishHistoryAndLoadRights}
        getPublishDependencies={getPublishDependencies}
        publishVersionHistory={versionHistory}
        onPublishOpenChange={handlePublishOpenChange}
        resolvePublishDependenciesLabels={(item) =>
          item.type === CatalogEntityType.Agent
            ? getApplicationPublishDependenciesLabels(t)
            : getPublishDependenciesLabels(
                t,
                getPublishDependenciesEntityKey(item.type),
              )
        }
        resolvePublishApprovalLabels={(item) =>
          getPublishApprovalLabels(
            t,
            getPublishDependenciesEntityKey(item.type),
          )
        }
        publishFolderItems={publishFolderItems}
        publishExpandedPaths={publishExpandedPaths}
        onPublishExpandedPathsChange={onPublishExpandedPathsChange}
        publishLoadingPaths={publishLoadingPaths}
        getPublishDisabledReason={toPublishDisabledReason(
          getPublishFolderReason,
        )}
        canCreatePublishFolderIn={canCreatePublishFolderIn}
        onCreatePublishFolder={onCreatePublishFolder}
        hasPublishWriteAccess={hasPublishWriteAccess}
        publishDefaultAuthor={displayName}
        onPublish={handlePublish}
        ruleSourceOptions={
          arePublishAccessRulesEnabled
            ? config.publicationFilterSources
            : undefined
        }
        onFetchExistingRules={
          arePublishAccessRulesEnabled ? handleFetchExistingRules : undefined
        }
        onPublishDirectly={handlePublishDirectly}
        canPublishDirectlyTo={canPublishDirectlyTo}
        getPublishDirectUnavailableNote={getPublishDirectUnavailableNote}
        onPublishSuccess={handlePublishSuccess}
        onUnpublish={handleUnpublish}
        isUnpublishVisible={isUnpublishVisible}
        isUnpublishDirect={isUnpublishDirect}
        onPublishError={handlePublishError}
        onCheckTargetExists={checkTargetExists}
        isTargetTakenError={isTargetTakenError}
        publishLabels={{
          searchPlaceholder: t(CatalogI18nKeys.PublishFolderSearchPlaceholder),
          cancelCreatingFolderLabel: t(ButtonsI18nKeys.Cancel),
          folderEmptyStateLabel: t(CatalogI18nKeys.PublishFolderEmptyState, {
            query: '{query}',
          }),
          credentialsLabel: t(CatalogI18nKeys.PublishCredentialsLabel),
          credentialsHint: t(CatalogI18nKeys.PublishCredentialsHint),
          directWriteNote: t(CatalogI18nKeys.PublishDirectCredentialsNote),
          replaceWarning: t(
            CatalogI18nKeys.PublishVersionAlreadyPublishedWarning,
          ),
          submitError: t(PublishI18nKeys.SubmitErrorCallout),
          rootFolderLabel: t(BasicI18nKeys.Organization),
          selectFolderLabel: t(ButtonsI18nKeys.Select),
          dependenciesLabels: getPublishDependenciesLabels(
            t,
            PublishI18nKeys.DependenciesEntityItem,
          ),
          ...getPublishApprovalLabels(
            t,
            PublishI18nKeys.DependenciesEntityItem,
          ),
          ...getPublishAuthorLabels(t),
          ...getPublishPanelCommonLabels(t),
          accessRulesLabels: publishAccessRulesLabels,
        }}
        shareOverlay={(item, onClose) => (
          <SharePopoverContainer
            itemId={item.id}
            canEditAccess={canEditShareAccess(item.type)}
            isQuickApp={quickAppDeploymentIds.has(item.id)}
            onClose={onClose}
          />
        )}
        isShareVisible={isShareVisible}
        styles={{
          typography: { pageHeadingFontClassName: 'dial-h1-text' },
          headingRowClassName: PAGE_HEADER_ROW_CLASS,
        }}
        titles={{
          pageTitle: t(NavigationI18nKeys.Catalog),
          createLabel: t(ButtonsI18nKeys.Create),
          createSearchPlaceholder: t(BasicI18nKeys.SearchPlaceholder),
          createSearchClearLabel: t(BasicI18nKeys.ClearSearch),
          createNoResultsLabel: t(BasicI18nKeys.NoResults),
          createMenuBackLabel: t(ButtonsI18nKeys.Back),
          createMenuCloseLabel: t(ButtonsI18nKeys.Close),
          favoritesTitle: t(FavoritesI18nKeys.Title),
          browseTitle: t(CatalogI18nKeys.AllEntities),
          searchPlaceholder,
          noResultsTitle: (_query, tab) => getCatalogNoResultsTitle(tab, t),
          noResultsDescription: t(BasicI18nKeys.NoResultsDescription),
          emptyTitle: (tab) => getCatalogEmptyTitle(tab, t),
          emptyDescription: (tab) => getCatalogEmptyDescription(tab, t),
          myAppsEmptyTitle: (tab) => getCatalogMyAppsEmptyTitle(tab, t),
          myAppsEmptyDescription: t(CatalogI18nKeys.MyAppsEmptyDescription),
          sortLabel: t(ButtonsI18nKeys.Sort),
          sortRecentlyUpdatedLabel: t(CatalogI18nKeys.SortRecentlyUpdated),
          sortNewestLabel: t(CatalogI18nKeys.SortNewest),
          sortNameAZLabel: t(CatalogI18nKeys.SortNameAZ),
          featuredLabel: t(CatalogI18nKeys.FeaturedLabel),
          noFolderLabel: t(CatalogI18nKeys.NoFolderLabel),
          gridViewLabel: t(CatalogI18nKeys.GridViewLabel),
          listViewLabel: t(CatalogI18nKeys.ListViewLabel),
          viewToggleLabel: t(CatalogI18nKeys.ViewToggleLabel),
          filterTopicsLabel: t(CatalogI18nKeys.BrowseSettingsTopics),
          filterLabel: t(CatalogI18nKeys.FilterLabel),
          filterClearAllLabel: t(CatalogI18nKeys.FilterClearAll),
          appliedTopicsLabel: t(CatalogI18nKeys.FilterAppliedTags),
          formatRemoveTopicLabel: (topic) =>
            t(CatalogI18nKeys.FilterRemoveTag, { topic }),
          folders: {
            button: t(CatalogI18nKeys.FoldersButton),
            tree: t(CatalogI18nKeys.FoldersTreeLabel),
            breadcrumb: t(CatalogI18nKeys.FoldersBreadcrumbLabel),
            showHiddenSegments: t(CatalogI18nKeys.FoldersShowHiddenSegments),
          },
          browseSettings: {
            title: t(CatalogI18nKeys.BrowseSettingsTitle),
            view: t(CatalogI18nKeys.BrowseSettingsView),
            sorting: t(CatalogI18nKeys.BrowseSettingsSorting),
            filtering: t(CatalogI18nKeys.BrowseSettingsFiltering),
            gridView: t(CatalogI18nKeys.BrowseSettingsCards),
            listView: t(CatalogI18nKeys.BrowseSettingsList),
            topics: t(CatalogI18nKeys.BrowseSettingsTopics),
            clearAll: t(CatalogI18nKeys.FilterClearAll),
            back: t(ButtonsI18nKeys.Back),
            close: t(ButtonsI18nKeys.Close),
            formatFilterCount: (selected, total) =>
              t(CatalogI18nKeys.BrowseSettingsFilterCount, { selected, total }),
          },
          ariaLabel: t(NavigationI18nKeys.Catalog),
          scrollToTopLabel: t(CatalogI18nKeys.ScrollToTop),
          loadingLabel: t(CatalogI18nKeys.Loading),
          tabLabels: {
            [CatalogEntityType.Model]: t(CatalogI18nKeys.TabModels),
            [CatalogEntityType.Agent]: t(CatalogI18nKeys.TabApplications),
            [CatalogEntityType.Toolset]: t(CatalogI18nKeys.TabToolsets),
            [CatalogEntityType.Prompt]: t(CatalogI18nKeys.TabPrompts),
            [CatalogEntityType.Skill]: t(CatalogI18nKeys.TabSkills),
          },
        }}
        /* The Limits tab lists only the model's own limits, so it points to
           the page with the user's full picture — unless a host hides it. */
        detailsLimitsFooterNote={
          isUsagePageHidden ? undefined : (
            <Trans
              i18nKey={CatalogI18nKeys.DetailsLimitsFooterNote}
              components={{
                link: (
                  <Link
                    to={ROUTES.Usage}
                    className="text-accent underline hover:opacity-75 focus-visible:outline focus-visible:outline-focus"
                  />
                ),
              }}
            />
          )
        }
        detailsTexts={{
          ariaLabel: t(CatalogI18nKeys.DetailsAriaLabel),
          closeAriaLabel: t(ButtonsI18nKeys.Close),
          shareLabel: t(ButtonsI18nKeys.Share),
          publishLabel: t(ButtonsI18nKeys.Publish),
          publishTitle: t(ButtonsI18nKeys.Publish),
          addToFavoritesAriaLabel: t(FavoritesI18nKeys.AddToFavorites),
          removeFromFavoritesAriaLabel: t(
            FavoritesI18nKeys.RemoveFromFavorites,
          ),
          tabToolsLabel: t(CatalogI18nKeys.DetailsTabTools),
          tabContentLabel: t(CatalogI18nKeys.DetailsTabContent),
          tabLimitsLabel: t(CatalogI18nKeys.DetailsTabLimits),
          emptyTabLabel: t(BasicI18nKeys.Empty),
          detailsLoadingAriaLabel: t(CatalogI18nKeys.DetailsLoading),
          contentFileSelectorAriaLabel: t(
            CatalogI18nKeys.DetailsContentFileSelectorAriaLabel,
          ),
          contentFileCountLabel: (count: number) =>
            t(CatalogI18nKeys.DetailsContentFileCount, { count }),
          contentFileLoadingLabel: t(CatalogI18nKeys.DetailsContentFileLoading),
          contentFileErrorLabel: t(CatalogI18nKeys.DetailsContentFileError),
          contentFileUnsupportedLabel: t(
            CatalogI18nKeys.DetailsContentFileUnsupported,
          ),
          toolsSearchPlaceholder: t(BasicI18nKeys.SearchPlaceholder),
          toolsSearchClearLabel: t(BasicI18nKeys.ClearSearch),
          toolsCountLabel: (count: number) =>
            t(CatalogI18nKeys.DetailsToolCount, { count }),
          toolsNoResultsLabel: t(BasicI18nKeys.NoResults),
          primaryActionLabel: t(ButtonsI18nKeys.UseInChat),
          editActionLabel: t(ButtonsI18nKeys.Edit),
          downloadActionLabel: t(ButtonsI18nKeys.Download),
          downloadingStatusLabel: t(CatalogI18nKeys.DetailsDownloadingStatus),
          deleteActionLabel: t(ButtonsI18nKeys.Delete),
          deletingStatusLabel: t(BasicI18nKeys.DeletingStatus),
          apiResourceSectionLabel: t(CatalogI18nKeys.DetailsApiResourceSection),
          apiSnippetSectionLabel: t(CatalogI18nKeys.DetailsApiSnippetSection),
          apiModelIdLabel: t(CatalogI18nKeys.DetailsApiModelId),
          apiEndpointLabel: t(ApiI18nKeys.EndpointLabel),
          apiEndpointSectionLabel: t(ApiI18nKeys.EndpointLabel),
          apiRequestExampleLabel: t(CatalogI18nKeys.DetailsApiRequestExample),
          apiResponseSchemaLabel: t(CatalogI18nKeys.DetailsApiResponseSchema),
          copyCodeAriaLabel: t(ButtonsI18nKeys.Copy),
          copiedCodeStatusLabel: t(ButtonsI18nKeys.Copied),
          downloadCodeAriaLabel: t(ButtonsI18nKeys.Download),
          tableScrollRegionAriaLabel: t(ChatI18nKeys.ScrollableTable),
          mathScrollRegionAriaLabel: t(ChatI18nKeys.ScrollableFormula),
          pricingPricesSectionLabel: t(
            CatalogI18nKeys.DetailsPricingPricesSection,
          ),
          pricingCharacterPricesSectionLabel: t(
            CatalogI18nKeys.DetailsPricingCharacterPricesSection,
          ),
          pricingLimitsSectionLabel: t(
            CatalogI18nKeys.DetailsPricingLimitsSection,
          ),
          loginActionLabel: t(ButtonsI18nKeys.LogIn),
          logoutActionLabel: t(ButtonsI18nKeys.LogOut),
          manageCredentialsActionLabel: (authenticationType) =>
            authenticationType === ToolsetAuthenticationType.ApiKey
              ? t(CatalogI18nKeys.CredentialsManageApiKeysLabel)
              : t(CatalogI18nKeys.CredentialsManageLabel),
          credentialsSignedInLabel: t(CatalogI18nKeys.CredentialsSignedInLabel),
          credentialsSignedOutLabel: t(
            CatalogI18nKeys.CredentialsSignedOutLabel,
          ),
          logoutConfirmMessage: t(AuthI18nKeys.LogOutConfirmDescription),
          deleteApiKeyConfirmMessage: (level) =>
            level === CredentialsLevel.Global
              ? t(CatalogI18nKeys.CredentialsDeleteApiKeyConfirmMessageOrg)
              : t(
                  CatalogI18nKeys.CredentialsDeleteApiKeyConfirmMessagePersonal,
                ),
          apiKeyFieldLabel: t(ApiI18nKeys.ApiKey),
          apiKeyRequiredErrorMessage: t(
            CatalogI18nKeys.CredentialsApiKeyRequiredErrorMessage,
          ),
          apiKeyHeaderHint: (header) =>
            t(CatalogI18nKeys.CredentialsApiKeyHeaderHint, { header }),
          apiKeyActionLabel: t(ApiI18nKeys.ApiKey),
          changeApiKeyActionLabel: t(
            CatalogI18nKeys.CredentialsChangeApiKeyActionLabel,
          ),
          personalApiKeyPanelTitle: t(
            CatalogI18nKeys.CredentialsPersonalApiKeyPanelTitle,
          ),
          personalApiKeyAddedMessage: t(
            CatalogI18nKeys.CredentialsPersonalApiKeyAddedMessage,
          ),
          apiKeyConfiguredMessage: t(
            CatalogI18nKeys.CredentialsApiKeyConfiguredMessage,
          ),
          addApiKeyActionLabel: t(ButtonsI18nKeys.Add),
          addingApiKeyStatusLabel: t(
            CatalogI18nKeys.CredentialsAddingApiKeyStatusLabel,
          ),
          apiKeyAddedLabel: (when) =>
            t(CatalogI18nKeys.CredentialsApiKeyAddedLabel, { when }),
          orgFallbackBannerTitle: (authenticationType) =>
            authenticationType === ToolsetAuthenticationType.ApiKey
              ? t(CatalogI18nKeys.CredentialsOrgFallbackBannerTitleApiKey)
              : t(CatalogI18nKeys.CredentialsOrgFallbackBannerTitleCredentials),
          orgFallbackBannerDescription: (authenticationType) =>
            authenticationType === ToolsetAuthenticationType.ApiKey
              ? t(CatalogI18nKeys.CredentialsOrgFallbackBannerDescriptionApiKey)
              : t(
                  CatalogI18nKeys.CredentialsOrgFallbackBannerDescriptionCredentials,
                ),
          orgCredentialsActiveBannerTitle: (authenticationType) =>
            authenticationType === ToolsetAuthenticationType.ApiKey
              ? t(CatalogI18nKeys.CredentialsOrgActiveBannerTitleApiKey)
              : t(CatalogI18nKeys.CredentialsOrgActiveBannerTitleCredentials),
          personalCredentialsActiveBannerTitle: (authenticationType) =>
            authenticationType === ToolsetAuthenticationType.ApiKey
              ? t(CatalogI18nKeys.CredentialsPersonalActiveBannerTitleApiKey)
              : t(
                  CatalogI18nKeys.CredentialsPersonalActiveBannerTitleCredentials,
                ),
          credentialsManagementTitle: (authenticationType) =>
            authenticationType === ToolsetAuthenticationType.ApiKey
              ? t(CatalogI18nKeys.CredentialsManagementTitleApiKey)
              : t(CatalogI18nKeys.CredentialsManagementTitleCredentials),
          credentialsManagementDescription: (authenticationType) =>
            authenticationType === ToolsetAuthenticationType.ApiKey
              ? t(CatalogI18nKeys.CredentialsManagementDescriptionApiKey)
              : t(CatalogI18nKeys.CredentialsManagementDescriptionCredentials),
          personalCredentialsLabel: t(CatalogI18nKeys.CredentialsPersonalLabel),
          personalCredentialsDescription: t(
            CatalogI18nKeys.CredentialsPersonalDescription,
          ),
          organizationCredentialsLabel: t(
            CatalogI18nKeys.CredentialsOrganizationLabel,
          ),
          organizationCredentialsDescription: t(
            CatalogI18nKeys.CredentialsOrganizationDescription,
          ),
          credentialsBadgeLoggedOutLabel: t(
            CatalogI18nKeys.CredentialsBadgeLoggedOut,
          ),
          tabConnectLabel: t(ButtonsI18nKeys.Connect),
          manageActionLabel: t(ButtonsI18nKeys.Manage),
          deleteConfirmTitle: t(ButtonsI18nKeys.Delete),
          deleteConfirmMessage: (name) => (
            <Trans
              i18nKey={CatalogI18nKeys.DetailsDeleteConfirmMessage}
              values={{ name }}
              components={CONFIRMATION_BOLD_COMPONENTS}
            />
          ),
          deleteConfirmConsequences: [
            t(CatalogI18nKeys.DetailsDeleteConsequenceSharedConfigurations),
            t(CatalogI18nKeys.DetailsDeleteConsequenceUsersLoseAccess),
            t(BasicI18nKeys.ConsequenceCannotBeUndone),
          ],
          unshareLabel: t(ButtonsI18nKeys.RemoveFromMyList),
          unshareConfirmTitle: t(ButtonsI18nKeys.RemoveFromMyList),
          unshareConfirmMessage: (name) => (
            <Trans
              i18nKey={CatalogI18nKeys.DetailsUnshareConfirmMessage}
              values={{ name }}
              components={CONFIRMATION_BOLD_COMPONENTS}
            />
          ),
          unshareConfirmConsequences: [
            t(CatalogI18nKeys.DetailsUnshareConsequenceYouLoseAccess),
            t(CatalogI18nKeys.DetailsUnshareConsequenceOthersKeepAccess),
            t(CatalogI18nKeys.DetailsUnshareConsequenceNeedNewInvitation),
          ],
          unsharingStatusLabel: t(CatalogI18nKeys.DetailsUnshareRemovingStatus),
          revokeShareLabel: t(ButtonsI18nKeys.RevokeAccess),
          revokeShareLabelWithCount: (count) =>
            t(ButtonsI18nKeys.RevokeAccessWithCount, { count }),
          revokeShareConfirmTitle: t(
            CatalogI18nKeys.DetailsRevokeShareConfirmTitle,
          ),
          revokeShareConfirmMessage: (name) => (
            <Trans
              i18nKey={CatalogI18nKeys.DetailsRevokeShareConfirmMessage}
              values={{ name }}
              components={CONFIRMATION_BOLD_COMPONENTS}
            />
          ),
          revokeShareConfirmConsequences: [
            t(CatalogI18nKeys.DetailsRevokeShareConsequenceOthersLoseAccess),
            t(CatalogI18nKeys.DetailsRevokeShareConsequenceLinksStopWorking),
            t(CatalogI18nKeys.DetailsRevokeShareConsequenceKeepsYourCopy),
          ],
          revokingShareStatusLabel: t(
            CatalogI18nKeys.DetailsRevokeShareRevokingStatus,
          ),
          unpublishLabel: t(ButtonsI18nKeys.Unpublish),
          publishChangeFolderTitle: t(
            ResourceSavePanelI18nKeys.ChangeFolderTitle,
          ),
          unpublishConfirmTitle: t(
            CatalogI18nKeys.DetailsUnpublishConfirmTitle,
          ),
          unpublishConfirmMessage: (name, folder) => (
            <Trans
              i18nKey={CatalogI18nKeys.DetailsUnpublishConfirmMessage}
              values={{ name, folder }}
              components={CONFIRMATION_BOLD_COMPONENTS}
            />
          ),
          unpublishSelectFolderMessage: (name) => (
            <Trans
              i18nKey={CatalogI18nKeys.DetailsUnpublishSelectFolderMessage}
              values={{ name }}
              components={CONFIRMATION_BOLD_COMPONENTS}
            />
          ),
          unpublishConfirmMessageDirect: (name, folder) => (
            <Trans
              i18nKey={CatalogI18nKeys.DetailsUnpublishConfirmMessageDirect}
              values={{ name, folder }}
              components={CONFIRMATION_BOLD_COMPONENTS}
            />
          ),
          unpublishSelectFolderMessageDirect: (name) => (
            <Trans
              i18nKey={
                CatalogI18nKeys.DetailsUnpublishSelectFolderMessageDirect
              }
              values={{ name }}
              components={CONFIRMATION_BOLD_COMPONENTS}
            />
          ),
          unpublishSelectFolderMessageMixed: (name) => (
            <Trans
              i18nKey={CatalogI18nKeys.DetailsUnpublishSelectFolderMessageMixed}
              values={{ name }}
              components={CONFIRMATION_BOLD_COMPONENTS}
            />
          ),
          unpublishingDirectStatusLabel: t(PublishI18nKeys.UnpublishingStatus),
          unpublishFolderGroupAriaLabel: t(
            CatalogI18nKeys.DetailsUnpublishFolderGroupAriaLabel,
          ),
          unpublishConfirmConsequences: [
            t(CatalogI18nKeys.DetailsUnpublishConsequenceEveryoneLosesAccess),
            t(CatalogI18nKeys.DetailsUnpublishConsequenceKeepsYourCopy),
            t(CatalogI18nKeys.DetailsUnpublishConsequenceCanPublishAgain),
          ],
          unpublishingStatusLabel: t(
            CatalogI18nKeys.DetailsUnpublishRequestingStatus,
          ),
          loggingOutStatusLabel: t(AuthI18nKeys.LoggingOutStatus),
          repairActionLabel: t(CatalogI18nKeys.DetailsRepairActionLabel),
          repairConfirmMessage: t(CatalogI18nKeys.DetailsRepairConfirmMessage),
          repairForAllUsersConfirmMessage: t(
            CatalogI18nKeys.DetailsRepairConfirmMessageAllUsers,
          ),
          repairingStatusLabel: t(CatalogI18nKeys.DetailsRepairRepairingStatus),
          cancelLabel: t(ButtonsI18nKeys.Cancel),
        }}
      />
    </>
  );
};

export default memo(CatalogView);
