import type { DeploymentItemDto } from '@epam/ai-dial-chat-api-client';
import { findDeploymentByIdOrReference } from '@epam/ai-dial-chat-hooks/catalog';
import {
  getOrchestratorModelDefault,
  getOrchestratorModelOptions,
} from '@epam/ai-dial-chat-hooks/conversation';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import {
  lazy,
  Suspense,
  useCallback,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useAppConfig, useFeatureFlag } from '../../context/AppConfigContext';
import { useDeployments } from '../../context/DeploymentsContext';
import { useFavoriteApplications } from '../../context/FavoriteApplicationsContext';
import { useDeploymentOrchestratorModelOptions } from '../../hooks/catalog/useDeploymentOrchestratorModelOptions/useDeploymentOrchestratorModelOptions';
import { useProjectDeploymentEligibility } from '../../hooks/conversation/useProjectDeploymentEligibility';
import { useLanguage } from '../../hooks/language/useLanguage';
import { useDeferredOverlayMount } from '../../hooks/useDeferredOverlayMount';
import { useUiFeature } from '../../hooks/useUiFeature';
import { mapDeploymentToCatalogItem } from '../../utils/map-deployment-to-catalog-item';
import DeploymentSelectorSkeleton from './DeploymentSelectorSkeleton';

const DeploymentSelectorOverlay = lazy(
  () => import('./DeploymentSelectorOverlay'),
);

const CatalogModal = lazy(async () => {
  const module = await import('./CatalogModal');
  return { default: module.default };
});

/** Parameters for {@link useDeploymentSelectorOverlay}. */
export interface UseDeploymentSelectorOverlayParams {
  /** The orchestrator model id currently picked for the active conversation's deployment. */
  selectedOrchestratorModelId?: string;
  /** Called with a deployment id and a picked model id when the user chooses one from its "Use with" submenu. */
  onSelectOrchestratorModel?: (itemId: string, modelId: string) => void;
  /** Restricts every picker surface, including favorites and the full catalog. */
  deploymentFilter?: (deployment: DeploymentItemDto) => boolean;
}

interface UseDeploymentSelectorOverlayResult {
  /** Pass directly as the `modelPickerOverlay` prop of `ConversationInput`. */
  renderOverlay: (onClose: () => void) => ReactNode;
  /** Clear the query on dismissal, retaining it across presentation changes. */
  onOpenChange: (open: boolean) => void;
  /** Render this element at a stable level outside the popover (e.g. next to the input). */
  catalogModal: ReactNode;
}

export function useDeploymentSelectorOverlay(
  params?: UseDeploymentSelectorOverlayParams,
): UseDeploymentSelectorOverlayResult {
  const {
    selectedOrchestratorModelId,
    onSelectOrchestratorModel,
    deploymentFilter,
  } = params ?? {};
  const [isCatalogOpen, setIsCatalogOpen] = useState(false);
  const [isModelPickerOpen, setIsModelPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const onOpenChange = useCallback((open: boolean) => {
    setIsModelPickerOpen(open);
    if (!open) setSearchQuery('');
  }, []);

  const { t } = useTranslation();
  const {
    items: deployments,
    isLoading: isDeploymentsLoading,
    selectedItemId,
    setSelectedItemId,
    selectedDeploymentConfiguration,
  } = useDeployments();
  const { items, selectedDeployment } = useProjectDeploymentEligibility({
    deploymentFilter,
  });
  const { config: appConfig } = useAppConfig();
  const { themesBaseUrl } = appConfig;
  const isDefaultDeploymentPinned = useFeatureFlag('defaultDeploymentPinned');
  const {
    favoriteIds,
    isLoading: isFavoritesLoading,
    toggleFavorite,
  } = useFavoriteApplications();
  const isLoading = isDeploymentsLoading || isFavoritesLoading;
  const { language } = useLanguage();
  const isToolsetsEnabled = useUiFeature(OverlayFeature.Toolsets);

  const favoriteDeployments = useMemo(
    () => items.filter((d) => favoriteIds.has(d.id)),
    [items, favoriteIds],
  );

  const pinnedDeployment = useMemo(
    () => {
      if (!isDefaultDeploymentPinned) return undefined;
      const deployment = findDeploymentByIdOrReference(
        deployments,
        appConfig.defaultDeploymentId,
      );
      return deployment &&
        (!deploymentFilter || deploymentFilter(deployment))
        ? deployment
        : undefined;
    },
    [
      isDefaultDeploymentPinned,
      deployments,
      deploymentFilter,
      appConfig.defaultDeploymentId,
    ],
  );

  const orchestratorModelDeploymentIds = useMemo(() => {
    const candidateIds = new Set<string>(favoriteDeployments.map((d) => d.id));
    if (pinnedDeployment) candidateIds.add(pinnedDeployment.id);
    return [...candidateIds];
  }, [favoriteDeployments, pinnedDeployment]);

  /* The app hook keeps server requests outside this UI adapter. */
  const orchestratorModelOptionsById = useDeploymentOrchestratorModelOptions(
    orchestratorModelDeploymentIds,
    isModelPickerOpen,
  );

  const getOrchestratorModelFields = useCallback(
    (deploymentId: string) => {
      const entry = orchestratorModelOptionsById[deploymentId];
      return {
        orchestratorModelOptions: entry?.options,
        selectedOrchestratorModelId: entry?.defaultId,
      };
    },
    [orchestratorModelOptionsById],
  );

  const favoriteCatalogItems = useMemo(
    () =>
      favoriteDeployments.map((d) =>
        mapDeploymentToCatalogItem(d, {
          favoriteIds,
          t,
          activeLocale: language,
          isToolsetTabEnabled: isToolsetsEnabled,
          themesBaseUrl,
          ...getOrchestratorModelFields(d.id),
        }),
      ),
    [
      favoriteDeployments,
      favoriteIds,
      t,
      language,
      isToolsetsEnabled,
      themesBaseUrl,
      getOrchestratorModelFields,
    ],
  );

  /*
   * The active deployment's configuration is already fetched by
   * `DeploymentsContext`, so its options come from there rather than from
   * the per-row fetch above; its pick is the host's live selection, not the
   * schema default, overriding it when supplied.
   */
  const selectedOrchestratorModelOptions = useMemo(
    () =>
      selectedDeployment && selectedDeploymentConfiguration
        ? getOrchestratorModelOptions(selectedDeploymentConfiguration)
        : [],
    [selectedDeployment, selectedDeploymentConfiguration],
  );
  const selectedCatalogItem = useMemo(
    () =>
      selectedDeployment
        ? mapDeploymentToCatalogItem(selectedDeployment, {
            favoriteIds,
            t,
            activeLocale: language,
            isToolsetTabEnabled: isToolsetsEnabled,
            themesBaseUrl,
            orchestratorModelOptions: selectedOrchestratorModelOptions,
            selectedOrchestratorModelId:
              selectedOrchestratorModelId ??
              (selectedDeploymentConfiguration
                ? getOrchestratorModelDefault(selectedDeploymentConfiguration)
                : undefined),
          })
        : undefined,
    [
      selectedDeployment,
      favoriteIds,
      t,
      language,
      isToolsetsEnabled,
      themesBaseUrl,
      selectedOrchestratorModelOptions,
      selectedOrchestratorModelId,
      selectedDeploymentConfiguration,
    ],
  );

  const pinnedCatalogItem = useMemo(() => {
    if (!pinnedDeployment) return undefined;
    return mapDeploymentToCatalogItem(pinnedDeployment, {
      favoriteIds,
      t,
      activeLocale: language,
      isToolsetTabEnabled: isToolsetsEnabled,
      themesBaseUrl,
      ...getOrchestratorModelFields(pinnedDeployment.id),
    });
  }, [
    pinnedDeployment,
    favoriteIds,
    t,
    language,
    isToolsetsEnabled,
    themesBaseUrl,
    getOrchestratorModelFields,
  ]);

  const handleSelectOrchestratorModel = useCallback(
    (itemId: string, modelId: string) => {
      if (itemId !== selectedItemId) setSelectedItemId(itemId);
      onSelectOrchestratorModel?.(itemId, modelId);
    },
    [selectedItemId, setSelectedItemId, onSelectOrchestratorModel],
  );

  const renderOverlay = useCallback(
    (onClose: () => void): ReactNode => (
      <Suspense fallback={<DeploymentSelectorSkeleton />}>
        <DeploymentSelectorOverlay
          isLoading={isLoading}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          favorites={favoriteCatalogItems}
          pinnedItem={pinnedCatalogItem}
          selectedId={
            deploymentFilter && !selectedDeployment ? null : selectedItemId
          }
          selectedItem={selectedCatalogItem}
          onSelect={setSelectedItemId}
          onToggleFavorite={toggleFavorite}
          onClose={onClose}
          onBrowseCatalog={() => setIsCatalogOpen(true)}
          onSelectOrchestratorModel={handleSelectOrchestratorModel}
        />
      </Suspense>
    ),
    [
      isLoading,
      searchQuery,
      favoriteCatalogItems,
      pinnedCatalogItem,
      selectedItemId,
      selectedDeployment,
      deploymentFilter,
      selectedCatalogItem,
      setSelectedItemId,
      toggleFavorite,
      handleSelectOrchestratorModel,
    ],
  );

  /* Mounted after the page has loaded, so the catalog chunk stays out of first paint. */
  const isCatalogMounted = useDeferredOverlayMount(isCatalogOpen);
  const catalogModal = isCatalogMounted ? (
    <Suspense fallback={null}>
      <CatalogModal
        deploymentFilter={deploymentFilter}
        isOpen={isCatalogOpen}
        onClose={() => setIsCatalogOpen(false)}
      />
    </Suspense>
  ) : null;

  return { onOpenChange, renderOverlay, catalogModal };
}
