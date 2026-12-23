import type { CatalogItem } from '@epam/ai-dial-catalog';
import { CatalogCreationType } from '@epam/ai-dial-chat-api-client';
import {
  type CatalogEditNavigationLabels,
  type CatalogEditNavigationUrls,
  findDeploymentByIdOrReference,
  findSchemaDisplayName,
  resolveFavoriteEntityType,
  type ToolsetCredentialsLabels,
  useCatalogEditNavigation,
  useCatalogToolsetCredentials,
} from '@epam/ai-dial-chat-hooks/catalog';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CatalogI18nKeys,
  ToolsetEditorI18nKeys,
} from '../../constants/translation-keys';
import type { useFavoriteApplications } from '../../context/FavoriteApplicationsContext';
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
import { EditorQuery } from '../../types/editor-query';
import { EntityOperation } from '../../types/entity-notification';
import { ROUTES } from '../../types/routes';
import { resolveCatalogItemEntity } from '../../utils/entity-notification';
import type { useOperationNotification } from '../useOperationNotification';
import { useCatalogCreationPermissions } from './useCatalogCreationPermissions';

type EditNavigationParams = Parameters<typeof useCatalogEditNavigation>[0];

type ToolsetCredentialsParams = Parameters<
  typeof useCatalogToolsetCredentials
>[0];

type FavoriteApplications = ReturnType<typeof useFavoriteApplications>;

/** Parameters for {@link useCatalogEditController}: values `CatalogView` already reads. */
export interface UseCatalogEditControllerParams
  extends
    Pick<
      EditNavigationParams,
      | 'deployments'
      | 'schemas'
      | 'isCustomAppsEnabled'
      | 'isSchemaAppsEnabled'
      | 'isHideCustomAppCreationEnabled'
      | 'isToolsetsEnabled'
      | 'isPromptsEnabled'
      | 'refetchPrompts'
      | 'refetchToolsets'
      | 'refetchSkills'
      | 'refetchDeployments'
    >,
    Pick<ToolsetCredentialsParams, 'isAdmin' | 'toolsets'> {
  /** Favourite item ids; a deleted item is removed from them. */
  favoriteIds: FavoriteApplications['favoriteIds'];
  /** Stars or unstars an item; used to drop a deleted item from the favourites. */
  toggleFavorite: FavoriteApplications['toggleFavorite'];
  /** Opens an editor route. */
  navigate: EditNavigationParams['onNavigate'];
  /** Shows a toolset sign-in, sign-out or repair notification. */
  showNotification: ToolsetCredentialsParams['onNotify'];
  /** Shows a delete failure. */
  showErrorNotification: EditNavigationParams['onNotify'];
  /** Reports a completed delete. */
  notifyOperationSuccess: ReturnType<
    typeof useOperationNotification
  >['notifyOperationSuccess'];
  /** Opens the skill-archive upload dialog from the Create menu. */
  openSkillArchiveDialog: EditNavigationParams['onSkillUploadClick'];
}

/**
 * The app side of the catalog's edit, delete, create and toolset-credentials
 * actions: the labels, editor URLs, delete cleanup and `server-api` functions
 * that the two `libs/chat-hooks` catalog hooks take as adapters, and the calls
 * to those hooks. Keeps every backend call of the catalog page out of
 * `CatalogView`.
 */
export const useCatalogEditController = ({
  isAdmin,
  deployments,
  toolsets,
  schemas,
  favoriteIds,
  toggleFavorite,
  refetchToolsets,
  refetchSkills,
  refetchPrompts,
  refetchDeployments,
  isCustomAppsEnabled,
  isSchemaAppsEnabled,
  isHideCustomAppCreationEnabled,
  isToolsetsEnabled,
  isPromptsEnabled,
  navigate,
  showNotification,
  showErrorNotification,
  notifyOperationSuccess,
  openSkillArchiveDialog,
}: UseCatalogEditControllerParams) => {
  const { t } = useTranslation();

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

  /*
   * Creation decisions narrow only the Create menu; the feature flags above
   * still govern listing and editing on their own.
   */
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

  return {
    handleLogin,
    handleLogout,
    handleRepair,
    handleEdit,
    handleDelete,
    createOptions,
    createSearch,
    createMenuByType,
    hasCreateOptions,
  };
};
