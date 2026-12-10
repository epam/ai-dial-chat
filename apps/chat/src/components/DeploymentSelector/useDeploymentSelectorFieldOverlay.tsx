import type { DeploymentSelectorExtraOption } from '@epam/ai-dial-catalog';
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
import { useAppConfig } from '../../context/AppConfigContext';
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

interface UseDeploymentSelectorFieldOverlayResult {
  /** Render at the position where the dropdown overlay content should appear. */
  renderOverlay: (onClose: () => void) => ReactNode;
  /** Clear the query on dismissal, retaining it across presentation changes. */
  onOpenChange: (open: boolean) => void;
  /** Render this element at a stable level outside the popover (e.g. next to the trigger). */
  catalogModal: ReactNode;
  /** True while the deployment list is being fetched. */
  isLoading: boolean;
  /** Non-null if the deployments fetch failed. */
  error: Error | null;
  /**
   * Display label for `selectedId`: the matching `extraOptions` row's label,
   * the resolved deployment's name, or the raw `selectedId` itself when it
   * can't be resolved against the loaded deployment list (e.g. a deleted or
   * renamed deployment referenced by an existing Scheduled Task) — never
   * silently blank.
   */
  resolvedLabel: string | null;
}

/**
 * Selection-agnostic variant of `useDeploymentSelectorOverlay`: binds the
 * same deployment-selector overlay content to a caller-owned `selectedId`/
 * `onSelect` pair instead of `DeploymentsContext`'s own `selectedItemId`/
 * `setSelectedItemId`, so a host form's draft selection never reads or
 * writes the chat input's active deployment.
 */
export function useDeploymentSelectorFieldOverlay(
  selectedId: string | null,
  onSelect: (id: string) => void,
  extraOptions?: DeploymentSelectorExtraOption[],
  /** Additional classes merged over the rendered panel root's defaults. */
  panelClassName?: string,
): UseDeploymentSelectorFieldOverlayResult {
  const [isCatalogOpen, setIsCatalogOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const onOpenChange = useCallback((open: boolean) => {
    if (!open) setSearchQuery('');
  }, []);

  const { t } = useTranslation();
  const { items, isLoading, error } = useDeployments();
  const { themesBaseUrl } = useAppConfig().config;
  const {
    favoriteIds,
    isLoading: isFavoritesLoading,
    toggleFavorite,
  } = useFavoriteApplications();
  const isPanelLoading = isLoading || isFavoritesLoading;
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

  const selectedDeployment = useMemo(
    () => findDeploymentByIdOrReference(items, selectedId),
    [items, selectedId],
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

  const resolvedLabel = useMemo(() => {
    if (selectedId == null) return null;
    const extra = extraOptions?.find((option) => option.id === selectedId);
    if (extra) return extra.label;
    return selectedCatalogItem?.name ?? selectedId;
  }, [selectedId, selectedCatalogItem, extraOptions]);

  const renderOverlay = useCallback(
    (onClose: () => void): ReactNode => (
      <Suspense fallback={<DeploymentSelectorSkeleton />}>
        <DeploymentSelectorOverlay
          isLoading={isPanelLoading}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          favorites={favoriteCatalogItems}
          extraOptions={extraOptions}
          selectedId={selectedId}
          selectedItem={selectedCatalogItem}
          onSelect={onSelect}
          onToggleFavorite={toggleFavorite}
          onClose={onClose}
          onBrowseCatalog={() => setIsCatalogOpen(true)}
          panelClassName={panelClassName}
        />
      </Suspense>
    ),
    [
      isPanelLoading,
      searchQuery,
      favoriteCatalogItems,
      extraOptions,
      selectedId,
      selectedCatalogItem,
      onSelect,
      toggleFavorite,
      panelClassName,
    ],
  );

  /* Mounted after the page has loaded, so the catalog chunk stays out of first paint. */
  const isCatalogMounted = useDeferredOverlayMount(isCatalogOpen);
  const catalogModal = isCatalogMounted ? (
    <Suspense fallback={null}>
      <CatalogModal
        isOpen={isCatalogOpen}
        onClose={() => setIsCatalogOpen(false)}
        onSelect={onSelect}
      />
    </Suspense>
  ) : null;

  return {
    onOpenChange,
    renderOverlay,
    catalogModal,
    isLoading,
    error,
    resolvedLabel,
  };
}
