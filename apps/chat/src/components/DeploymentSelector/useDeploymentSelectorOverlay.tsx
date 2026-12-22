import type { DeploymentItemDto } from '@epam/ai-dial-chat-api-client';
import { findDeploymentByIdOrReference } from '@epam/ai-dial-chat-hooks/catalog';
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

interface UseDeploymentSelectorOverlayResult {
  /** Pass directly as the `modelPickerOverlay` prop of `ConversationInput`. */
  renderOverlay: (onClose: () => void) => ReactNode;
  /** Clear the query on dismissal, retaining it across presentation changes. */
  onOpenChange: (open: boolean) => void;
  /** Render this element at a stable level outside the popover (e.g. next to the input). */
  catalogModal: ReactNode;
}

interface UseDeploymentSelectorOverlayOptions {
  /** Restricts every picker surface, including favorites and the full catalog. */
  deploymentFilter?: (deployment: DeploymentItemDto) => boolean;
}

export function useDeploymentSelectorOverlay({
  deploymentFilter,
}: UseDeploymentSelectorOverlayOptions = {}): UseDeploymentSelectorOverlayResult {
  const [isCatalogOpen, setIsCatalogOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const onOpenChange = useCallback((open: boolean) => {
    if (!open) setSearchQuery('');
  }, []);

  const { t } = useTranslation();
  const {
    items: deployments,
    isLoading: isDeploymentsLoading,
    selectedItemId,
    setSelectedItemId,
  } = useDeployments();
  const items = useMemo(
    () =>
      deploymentFilter
        ? deployments.filter((deployment) => deploymentFilter(deployment))
        : deployments,
    [deployments, deploymentFilter],
  );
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

  const favoriteCatalogItems = useMemo(
    () =>
      items
        .filter((d) => favoriteIds.has(d.id))
        .map((d) =>
          mapDeploymentToCatalogItem(d, {
            favoriteIds,
            t,
            activeLocale: language,
            isToolsetTabEnabled: isToolsetsEnabled,
            themesBaseUrl,
          }),
        ),
    [items, favoriteIds, t, language, isToolsetsEnabled, themesBaseUrl],
  );

  const selectedDeployment = useMemo(() => {
    const deployment = findDeploymentByIdOrReference(
      deployments,
      selectedItemId,
    );
    if (deployment && (!deploymentFilter || deploymentFilter(deployment)))
      return deployment;
    return undefined;
  }, [deployments, deploymentFilter, selectedItemId]);

  const selectedCatalogItem = useMemo(
    () =>
      selectedDeployment
        ? mapDeploymentToCatalogItem(selectedDeployment, {
            favoriteIds,
            t,
            activeLocale: language,
            isToolsetTabEnabled: isToolsetsEnabled,
            themesBaseUrl,
          })
        : undefined,
    [
      selectedDeployment,
      favoriteIds,
      t,
      language,
      isToolsetsEnabled,
      themesBaseUrl,
    ],
  );

  const pinnedCatalogItem = useMemo(() => {
    if (!isDefaultDeploymentPinned) return undefined;
    const pinnedDeployment = findDeploymentByIdOrReference(
      deployments,
      appConfig.defaultDeploymentId,
    );
    return pinnedDeployment &&
      (!deploymentFilter || deploymentFilter(pinnedDeployment))
      ? mapDeploymentToCatalogItem(pinnedDeployment, {
          favoriteIds,
          t,
          activeLocale: language,
          isToolsetTabEnabled: isToolsetsEnabled,
          themesBaseUrl,
        })
      : undefined;
  }, [
    isDefaultDeploymentPinned,
    deployments,
    deploymentFilter,
    appConfig.defaultDeploymentId,
    favoriteIds,
    t,
    language,
    isToolsetsEnabled,
    themesBaseUrl,
  ]);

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
