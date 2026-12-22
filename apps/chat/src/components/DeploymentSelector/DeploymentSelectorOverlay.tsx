import {
  DeploymentSelectorPanel,
  type CatalogItem,
  type DeploymentSelectorExtraOption,
  type DeploymentSelectorPanelLabels,
} from '@epam/ai-dial-catalog';
import { memo, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  DeploymentSelectorI18nKeys,
  FavoritesI18nKeys,
} from '../../constants/translation-keys';

interface Props {
  searchQuery?: string;
  onSearchQueryChange?: (query: string) => void;
  favorites: CatalogItem[];
  /** Deployments or favorites are still loading. */
  isLoading?: boolean;
  extraOptions?: DeploymentSelectorExtraOption[];
  pinnedItem?: CatalogItem;
  selectedId?: string | null;
  selectedItem?: CatalogItem;
  onSelect: (id: string) => void;
  onToggleFavorite: (id: string, isFavorite: boolean) => Promise<void> | void;
  onClose: () => void;
  onBrowseCatalog?: () => void;
  /** Called with an item's id and a picked model id when the user chooses one from its "Use with" submenu. */
  onSelectOrchestratorModel?: (itemId: string, modelId: string) => void;
  /** Additional classes merged over the panel root's defaults. */
  panelClassName?: string;
}

const DeploymentSelectorOverlay: FC<Props> = ({
  searchQuery,
  onSearchQueryChange,
  favorites,
  isLoading,
  extraOptions,
  pinnedItem,
  selectedId,
  selectedItem,
  onSelect,
  onToggleFavorite,
  onClose,
  onBrowseCatalog,
  onSelectOrchestratorModel,
  panelClassName,
}) => {
  const { t } = useTranslation();

  const labels: DeploymentSelectorPanelLabels = {
    searchPlaceholder: t(DeploymentSelectorI18nKeys.SearchPlaceholder),
    clearSearchLabel: t(BasicI18nKeys.ClearSearch),
    favoritesLabel: t(FavoritesI18nKeys.FavoritesLabel),
    emptyHint: t(DeploymentSelectorI18nKeys.EmptyHint),
    browseCatalogLabel: t(DeploymentSelectorI18nKeys.BrowseCatalogLabel),
    removeFromFavoritesLabel: t(FavoritesI18nKeys.RemoveFromFavorites),
    currentlySelectedLabel: t(
      DeploymentSelectorI18nKeys.CurrentlySelectedLabel,
    ),
    addToFavoritesLabel: t(FavoritesI18nKeys.AddToFavorites),
    listAriaLabel: t(DeploymentSelectorI18nKeys.AriaLabel),
    unavailableLabel: t(DeploymentSelectorI18nKeys.UnavailableLabel),
    loadingLabel: t(DeploymentSelectorI18nKeys.Loading),
    useWithLabel: t(DeploymentSelectorI18nKeys.UseWithLabel),
    backLabel: t(ButtonsI18nKeys.Back),
  };

  return (
    <DeploymentSelectorPanel
      searchQuery={searchQuery}
      onSearchQueryChange={onSearchQueryChange}
      favorites={favorites}
      isLoading={isLoading}
      extraOptions={extraOptions}
      pinnedItem={pinnedItem}
      selectedId={selectedId}
      selectedItem={selectedItem}
      onSelect={onSelect}
      onToggleFavorite={onToggleFavorite}
      onBrowseCatalog={onBrowseCatalog}
      onSelectOrchestratorModel={onSelectOrchestratorModel}
      onClose={onClose}
      labels={labels}
      className={panelClassName}
    />
  );
};

export default memo(DeploymentSelectorOverlay);
