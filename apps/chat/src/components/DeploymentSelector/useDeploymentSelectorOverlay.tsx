import { findDeploymentByIdOrReference } from '@epam/ai-dial-chat-hooks/catalog';
import {
  getOrchestratorModelDefault,
  getOrchestratorModelOptions,
} from '@epam/ai-dial-chat-hooks/conversation';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import type { OrchestratorModelOption } from '@epam/ai-dial-chat-shared';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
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
import { getDeploymentConfiguration } from '../../server-api/deployments';
import { mapDeploymentToCatalogItem } from '../../utils/map-deployment-to-catalog-item';
import DeploymentSelectorSkeleton from './DeploymentSelectorSkeleton';

const DeploymentSelectorOverlay = lazy(
  () => import('./DeploymentSelectorOverlay'),
);

const CatalogModal = lazy(async () => {
  const module = await import('./CatalogModal');
  return { default: module.default };
});

/** A row's orchestrator model options, fetched eagerly from its `/configuration` schema. */
interface OrchestratorModelEntry {
  options: OrchestratorModelOption[];
  defaultId?: string;
}

const EMPTY_ORCHESTRATOR_ENTRY: OrchestratorModelEntry = { options: [] };

/** Parameters for {@link useDeploymentSelectorOverlay}. */
export interface UseDeploymentSelectorOverlayParams {
  /** The orchestrator model id currently picked for the active conversation's deployment. */
  selectedOrchestratorModelId?: string;
  /** Called with a deployment id and a picked model id when the user chooses one from its "Use with" submenu. */
  onSelectOrchestratorModel?: (itemId: string, modelId: string) => void;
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
  const { selectedOrchestratorModelId, onSelectOrchestratorModel } =
    params ?? {};
  const [isCatalogOpen, setIsCatalogOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const onOpenChange = useCallback((open: boolean) => {
    if (!open) setSearchQuery('');
  }, []);

  const { t } = useTranslation();
  const {
    items,
    isLoading: isDeploymentsLoading,
    selectedItemId,
    setSelectedItemId,
    selectedDeploymentConfiguration,
  } = useDeployments();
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
    () =>
      isDefaultDeploymentPinned
        ? findDeploymentByIdOrReference(items, appConfig.defaultDeploymentId)
        : undefined,
    [isDefaultDeploymentPinned, items, appConfig.defaultDeploymentId],
  );

  /* Eagerly fetches each visible favorite/pinned row's own `/configuration`
     schema (design.md D4), deduped per deployment id across re-renders. */
  const [orchestratorModelOptionsById, setOrchestratorModelOptionsById] =
    useState<Record<string, OrchestratorModelEntry>>({});
  const fetchedDeploymentIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const candidateIds = new Set<string>(favoriteDeployments.map((d) => d.id));
    if (pinnedDeployment) candidateIds.add(pinnedDeployment.id);

    const idsToFetch = [...candidateIds].filter(
      (id) => !fetchedDeploymentIdsRef.current.has(id),
    );
    idsToFetch.forEach((id) => {
      fetchedDeploymentIdsRef.current.add(id);
      getDeploymentConfiguration(id)
        .then((schema) => {
          setOrchestratorModelOptionsById((prev) => ({
            ...prev,
            [id]: {
              options: getOrchestratorModelOptions(schema),
              defaultId: getOrchestratorModelDefault(schema),
            },
          }));
        })
        .catch(() => {
          setOrchestratorModelOptionsById((prev) => ({
            ...prev,
            [id]: EMPTY_ORCHESTRATOR_ENTRY,
          }));
        });
    });
  }, [favoriteDeployments, pinnedDeployment]);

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

  const selectedDeployment = useMemo(
    () => findDeploymentByIdOrReference(items, selectedItemId),
    [items, selectedItemId],
  );

  /* The active deployment's configuration is already fetched by
     `DeploymentsContext`, so its options come from there rather than from
     the per-row fetch above; its pick is the host's live selection, not the
     schema default, overriding it when supplied. */
  const selectedOrchestratorModelOptions = useMemo(
    () =>
      selectedDeploymentConfiguration
        ? getOrchestratorModelOptions(selectedDeploymentConfiguration)
        : [],
    [selectedDeploymentConfiguration],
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
      setSelectedItemId(itemId);
      onSelectOrchestratorModel?.(itemId, modelId);
    },
    [setSelectedItemId, onSelectOrchestratorModel],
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
          selectedId={selectedItemId}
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
        isOpen={isCatalogOpen}
        onClose={() => setIsCatalogOpen(false)}
      />
    </Suspense>
  ) : null;

  return { onOpenChange, renderOverlay, catalogModal };
}
