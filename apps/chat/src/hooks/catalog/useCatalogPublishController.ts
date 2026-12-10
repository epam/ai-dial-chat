import type { CatalogItem, CatalogProps } from '@epam/ai-dial-catalog';
import {
  findDeploymentByIdOrReference,
  getCatalogPublishDirectAvailability,
  getOrgUnitNamespace,
  NO_DIRECT_AVAILABILITY,
  OrgUnitFolderGuardPurpose,
  toPublishDisabledReason,
  toPublishEntityType,
} from '@epam/ai-dial-chat-hooks';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import type { PublishDependency } from '@epam/ai-dial-publish-panel';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  CatalogI18nKeys,
  PublishI18nKeys,
} from '../../constants/translation-keys';
import {
  useAppConfig,
  useFeatureFlag,
  usePublishAccessRulesEnabled,
} from '../../context/AppConfigContext';
import { useOrgUnitsContext } from '../../context/OrgUnitsContext';
import { NotifiableEntity } from '../../types/entity-notification';
import { resolveCatalogItemEntity } from '../../utils/entity-notification';
import {
  getAccessRulesLabels,
  getApplicationPublishDependenciesLabels,
  getPublishApprovalLabels,
  getPublishAuthorLabels,
  getPublishDependenciesEntityKey,
  getPublishDependenciesLabels,
  getPublishPanelCommonLabels,
} from '../../utils/publish';
import { useOrgUnitFolderGuards } from '../publish/useOrgUnitFolderGuards';
import { usePublishErrorNotification } from '../publish/usePublishErrorNotification';
import { usePublishFolders } from '../publish/usePublishFolders';
import { useResourceVersionHistory } from '../publish/useResourceVersionHistory';
import { useUnpublishDirectCheck } from '../publish/useUnpublishDirectCheck';
import { useCatalogPublishing } from '../useCatalogPublishing/useCatalogPublishing';
import { useUserProfile } from '../user-profile/useUserProfile';

type CatalogPublishingParams = Parameters<typeof useCatalogPublishing>[0];

/** Parameters for {@link useCatalogPublishController}: values `CatalogView` already reads. */
export interface UseCatalogPublishControllerParams extends Pick<
  CatalogPublishingParams,
  | 'deployments'
  | 'toolsets'
  | 'schemas'
  | 'notifyOperationSuccess'
  | 'showSuccessNotification'
  | 'refetchToolsets'
  | 'refetchSkills'
  | 'refetchPrompts'
  | 'refetchDeployments'
  | 'isAdmin'
> {
  /** Whether the catalog is a picker; the publish panel never opens there, so its guards and history stay idle. */
  isSelectorMode: boolean;
}

/** The `Catalog` props that drive its publish and unpublish panels. */
export type CatalogPublishProps = Pick<
  CatalogProps,
  | 'isPublishVisible'
  | 'getPublishHistory'
  | 'getPublishDependencies'
  | 'publishVersionHistory'
  | 'onPublishOpenChange'
  | 'resolvePublishDependenciesLabels'
  | 'resolvePublishApprovalLabels'
  | 'publishFolderItems'
  | 'publishExpandedPaths'
  | 'onPublishExpandedPathsChange'
  | 'publishLoadingPaths'
  | 'getPublishDisabledReason'
  | 'canCreatePublishFolderIn'
  | 'onCreatePublishFolder'
  | 'hasPublishWriteAccess'
  | 'publishDefaultAuthor'
  | 'onPublish'
  | 'ruleSourceOptions'
  | 'onFetchExistingRules'
  | 'onPublishDirectly'
  | 'canPublishDirectlyTo'
  | 'getPublishDirectUnavailableNote'
  | 'onPublishSuccess'
  | 'onUnpublish'
  | 'isUnpublishVisible'
  | 'isUnpublishDirect'
  | 'onPublishError'
  | 'onCheckTargetExists'
  | 'isTargetTakenError'
  | 'publishLabels'
>;

/**
 * Everything the catalog page needs only to publish and unpublish items: the
 * open panel's item, the org-unit folder guards and tree, the publish calls,
 * the direct-publish and direct-unpublish rules, the version history, the
 * access-rules options and the panel copy. Kept out of `CatalogView` so the
 * page reads as composition and this wiring can be tested on its own.
 * Returns the `Catalog` publish props as one memoized object to spread.
 */
export const useCatalogPublishController = ({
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
}: UseCatalogPublishControllerParams): CatalogPublishProps => {
  const { t } = useTranslation();
  const { config } = useAppConfig();
  /* The publish panel pre-fills its author field with this; the catalog lib cannot read the session itself. */
  const { displayName } = useUserProfile();
  const [publishOpenItem, setPublishOpenItem] = useState<CatalogItem>();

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

  const resolvePublishDependenciesLabels = useCallback(
    (item: CatalogItem) =>
      item.type === CatalogEntityType.Agent
        ? getApplicationPublishDependenciesLabels(t)
        : getPublishDependenciesLabels(
            t,
            getPublishDependenciesEntityKey(item.type),
          ),
    [t],
  );
  const resolvePublishApprovalLabels = useCallback(
    (item: CatalogItem) =>
      getPublishApprovalLabels(t, getPublishDependenciesEntityKey(item.type)),
    [t],
  );
  const getPublishDisabledReason = useMemo(
    () => toPublishDisabledReason(getPublishFolderReason),
    [getPublishFolderReason],
  );
  const publishLabels = useMemo(
    () => ({
      searchPlaceholder: t(CatalogI18nKeys.PublishFolderSearchPlaceholder),
      cancelCreatingFolderLabel: t(ButtonsI18nKeys.Cancel),
      folderEmptyStateLabel: t(CatalogI18nKeys.PublishFolderEmptyState, {
        query: '{query}',
      }),
      credentialsLabel: t(CatalogI18nKeys.PublishCredentialsLabel),
      credentialsHint: t(CatalogI18nKeys.PublishCredentialsHint),
      directWriteNote: t(CatalogI18nKeys.PublishDirectCredentialsNote),
      replaceWarning: t(CatalogI18nKeys.PublishVersionAlreadyPublishedWarning),
      submitError: t(PublishI18nKeys.SubmitErrorCallout),
      rootFolderLabel: t(BasicI18nKeys.Organization),
      selectFolderLabel: t(ButtonsI18nKeys.Select),
      dependenciesLabels: getPublishDependenciesLabels(
        t,
        PublishI18nKeys.DependenciesEntityItem,
      ),
      ...getPublishApprovalLabels(t, PublishI18nKeys.DependenciesEntityItem),
      ...getPublishAuthorLabels(t),
      ...getPublishPanelCommonLabels(t),
      accessRulesLabels: publishAccessRulesLabels,
    }),
    [t, publishAccessRulesLabels],
  );

  const ruleSourceOptions = arePublishAccessRulesEnabled
    ? config.publicationFilterSources
    : undefined;
  const onFetchExistingRules = arePublishAccessRulesEnabled
    ? handleFetchExistingRules
    : undefined;

  return useMemo(
    () => ({
      isPublishVisible,
      getPublishHistory: getPublishHistoryAndLoadRights,
      getPublishDependencies,
      publishVersionHistory: versionHistory,
      onPublishOpenChange: handlePublishOpenChange,
      resolvePublishDependenciesLabels,
      resolvePublishApprovalLabels,
      publishFolderItems,
      publishExpandedPaths,
      onPublishExpandedPathsChange,
      publishLoadingPaths,
      getPublishDisabledReason,
      canCreatePublishFolderIn,
      onCreatePublishFolder,
      hasPublishWriteAccess,
      publishDefaultAuthor: displayName,
      onPublish: handlePublish,
      ruleSourceOptions,
      onFetchExistingRules,
      onPublishDirectly: handlePublishDirectly,
      canPublishDirectlyTo,
      getPublishDirectUnavailableNote,
      onPublishSuccess: handlePublishSuccess,
      onUnpublish: handleUnpublish,
      isUnpublishVisible,
      isUnpublishDirect,
      onPublishError: handlePublishError,
      onCheckTargetExists: checkTargetExists,
      isTargetTakenError,
      publishLabels,
    }),
    [
      isPublishVisible,
      getPublishHistoryAndLoadRights,
      getPublishDependencies,
      versionHistory,
      handlePublishOpenChange,
      resolvePublishDependenciesLabels,
      resolvePublishApprovalLabels,
      publishFolderItems,
      publishExpandedPaths,
      onPublishExpandedPathsChange,
      publishLoadingPaths,
      getPublishDisabledReason,
      canCreatePublishFolderIn,
      onCreatePublishFolder,
      hasPublishWriteAccess,
      displayName,
      handlePublish,
      ruleSourceOptions,
      onFetchExistingRules,
      handlePublishDirectly,
      canPublishDirectlyTo,
      getPublishDirectUnavailableNote,
      handlePublishSuccess,
      handleUnpublish,
      isUnpublishVisible,
      isUnpublishDirect,
      handlePublishError,
      checkTargetExists,
      isTargetTakenError,
      publishLabels,
    ],
  );
};
