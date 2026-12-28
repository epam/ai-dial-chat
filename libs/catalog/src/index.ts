/*
 * The catalog renders the publish flow, so its documented stylesheet includes
 * the CSS Modules of its publish-panel dependency.
 */
import '@epam/ai-dial-publish-panel/styles.css';

/*
 * Headless catalog enums and catalog-item-mapping functions — see
 * `./entry-points/mapping.ts`; import `@epam/ai-dial-catalog/mapping`
 * directly to avoid resolving the catalog/publish-panel UI.
 */
export * from './entry-points/mapping';

// Types
export { CodeLanguage } from './types/code-language';
export { CatalogDetailsTab } from './types/detail-tab';
export { CatalogLimitStatus } from './models/item-details-data';
export { CatalogPricingUnit } from './types/pricing-unit';
export { DetailsConfirmationKind } from './types/details-confirmation';
export { UnpublishOutcome } from './types/unpublish-outcome';
export { DeploymentSize } from './types/deployment-icon-size';
export { CatalogViewMode } from './types/view-mode';
export { CatalogSelectionMode } from './types/selection-mode';
export { LimitRowLayout } from './types/limit-row-layout';
export {
  CatalogContentNodeType,
  CatalogContentPreviewType,
} from './types/catalog-content-type';

// Models
export type {
  CatalogCreateSearch,
  CatalogEmptyStateContext,
  CatalogProps,
  CatalogTabCreateMenu,
  CatalogTitles,
} from './models/catalog-props';
export type {
  CatalogColors,
  CatalogStyles,
  CatalogTypography,
  CreateMenuColors,
} from './models/catalog-styles';
export type { EndpointOption } from './models/item-details-data';
export type {
  ApiResource,
  CatalogContentFileNode,
  CatalogContentFolderNode,
  CatalogContentFileTreeRenderProps,
  CatalogContentTreeNode,
  CatalogContentFilePreview,
  CatalogContentMarkdownPreview,
  CatalogContentTextPreview,
  CatalogContentImagePreview,
  CatalogContentUnsupportedPreview,
  CatalogItemApiDetails,
  CatalogItemDetailsFetchResult,
  CatalogItemLimits,
  CatalogItemPricing,
  CatalogItemPromptContent,
  CatalogItemTabData,
  CatalogItemTools,
  CodeSnippet,
  PricingRow,
  ToolAnnotation,
  ToolDefinition,
  ToolInputParam,
  ToolsLabels,
  UsageLimitGroup,
  UsageLimitProgressRow,
  UsageLimitRow,
} from './models/item-details-data';
export type {
  DetailsPanelProps,
  ItemDetailsColors,
  ItemDetailsStyles,
  ItemDetailsTexts,
  ItemDetailsTypography,
} from './models/item-details-props';
export type {
  CatalogItemOverview,
  OverviewSection,
  OverviewSpec,
} from './models/item-overview';
// Utils
export { useFavColumns } from './utils/use-fav-columns';

// Components
export { Catalog } from './components/Catalog/Catalog';

export { Toolbar } from './components/Toolbar/Toolbar';
export type {
  BrowseSettingsSheetLabels,
  ToolbarColors,
  ToolbarProps,
  ToolbarStyles,
  ToolbarTypography,
} from './models/toolbar-props';

export { Card } from './components/CardGrid/Card';
export type {
  CardColors,
  CardProps,
  CatalogCardRenderProps,
  CatalogFavoriteCardRenderProps,
  CardStyles,
  CardTypography,
} from './models/card-props';
export type {
  CatalogAboutFooterRenderProps,
  CatalogDetailsIdentityRenderProps,
} from './models/details-slots';

export { CardGrid } from './components/CardGrid/CardGrid';
export { CardGridSkeleton } from './components/CardGrid/CardGridSkeleton';
export type { CardGridSkeletonProps } from './components/CardGrid/CardGridSkeleton';
export { CatalogSelectorSkeleton } from './components/Catalog/CatalogSelectorSkeleton';
export type {
  CatalogSelectorSkeletonLabels,
  CatalogSelectorSkeletonProps,
} from './components/Catalog/CatalogSelectorSkeleton';
export { CardRowRenderer } from './components/CardGrid/CardRowRenderer';
export type { CardRowRendererProps } from './components/CardGrid/CardRowRenderer';
export type { CardRowData } from './models/card-row-data';
export type { CardGridProps, CardGridTitles } from './models/grid-props';
export { useScrollVirtualizer } from './utils/use-scroll-virtualizer';
export type {
  ScrollVirtualizerOptions,
  ScrollVirtualizerResult,
} from './utils/use-scroll-virtualizer';

export { Favorites } from './components/Favorites/Favorites';
export type {
  FavoritesColors,
  FavoritesProps,
  FavoritesStyles,
  FavoritesTypography,
} from './models/favorites';

export { ListView } from './components/ListView/ListView';
export type {
  ListViewColors,
  ListViewHandle,
  ListViewProps,
  ListViewStyles,
  ListViewTypography,
} from './models/list-props';
export type { ListViewColumnVisibility } from './components/ListView/columns';
export { ListViewColumnKey } from './types/list-view-column';

export { FavoriteCard } from './components/Favorites/FavoriteCard';
export type { FavoriteCardProps } from './components/Favorites/FavoriteCard';

export { Filter } from './components/Filter/Filter';
export type { FilterColors, FilterProps } from './components/Filter/Filter';
export { AppliedTopicTags } from './components/AppliedTopicTags/AppliedTopicTags';
export type { AppliedTopicTagsProps } from './components/AppliedTopicTags/AppliedTopicTags';
export { CatalogFolderTree } from './components/CatalogFolderTree/CatalogFolderTree';
export type {
  CatalogFolderTreeProps,
  FolderTreeColors,
} from './components/CatalogFolderTree/CatalogFolderTree';
export { FoldersButton } from './components/FoldersButton/FoldersButton';
export type {
  FoldersButtonColors,
  FoldersButtonProps,
} from './components/FoldersButton/FoldersButton';
export { CatalogPickerModal } from './components/CatalogPickerModal/CatalogPickerModal';
export { AddOnCatalogModal } from './components/AddOnCatalogModal/AddOnCatalogModal';
export type {
  AddOnCatalogListProps,
  AddOnCatalogModalLabels,
  AddOnCatalogModalProps,
} from './components/AddOnCatalogModal/AddOnCatalogModal';
export { AddOnListItem } from './components/AddOnListItem/AddOnListItem';
export type {
  AddOnListItemColors,
  AddOnListItemLabels,
  AddOnListItemProps,
} from './components/AddOnListItem/AddOnListItem';
export { useListRemoveFocus } from './utils/use-list-remove-focus';
export type {
  CatalogPickerListProps,
  CatalogPickerModalColors,
  CatalogPickerModalLabels,
  CatalogPickerModalProps,
} from './components/CatalogPickerModal/CatalogPickerModal';
export { CatalogLoadStatus } from './types/load-status';

export { TopicTag } from './components/TopicTag/TopicTag';
export type {
  TopicTagColors,
  TopicTagProps,
} from './components/TopicTag/TopicTag';

export { CredentialsBadge } from './components/CredentialsBadge/CredentialsBadge';
export type {
  CredentialsBadgeColors,
  CredentialsBadgeProps,
} from './components/CredentialsBadge/CredentialsBadge';

export { ContentTab } from './components/Details/TabsContent/Content';
export type { ContentTabProps } from './components/Details/TabsContent/Content';

export { LimitsTab } from './components/Details/TabsContent/Limits/Limits';
export type { LimitsTabColors, LimitsTabProps } from './models/limits-props';

/*
 * The remaining details tabs, for hosts that render a catalog item's details
 * in their own surface instead of `DetailsPanel`. Public names follow the
 * `ContentTab`/`LimitsTab` convention; the internal components keep theirs.
 */
export { AboutTab } from './components/Details/TabsContent/About';
export type { AboutTabProps } from './components/Details/TabsContent/About';
export { Overview as OverviewTab } from './components/Details/TabsContent/Overview';
export type { OverviewProps as OverviewTabProps } from './components/Details/TabsContent/Overview';
export { Pricing as PricingTab } from './components/Details/TabsContent/Pricing';
export type { PricingProps as PricingTabProps } from './components/Details/TabsContent/Pricing';
export { Tools as ToolsTab } from './components/Details/TabsContent/Tools/Tools';
export type { ToolsProps as ToolsTabProps } from './components/Details/TabsContent/Tools/Tools';

/*
 * The Connect tab, the details header and the toolset credentials views, for
 * the same hosts. `ApiTab` follows the tab naming; `DetailsHeader` avoids a
 * bare `Header` at the package root.
 */
export { ApiDetails as ApiTab } from './components/Details/ApiDetails';
export type { ApiDetailsProps as ApiTabProps } from './components/Details/ApiDetails';
export { Header as DetailsHeader } from './components/Details/Header/Header';
export type { HeaderProps as DetailsHeaderProps } from './components/Details/Header/Header';
export { CredentialsBanner } from './components/Details/Credentials/CredentialsBanner/CredentialsBanner';
export type { CredentialsBannerProps } from './components/Details/Credentials/CredentialsBanner/CredentialsBanner';
export { CredentialsApiKeyOverlay } from './components/Details/Header/CredentialsApiKeyOverlay/CredentialsApiKeyOverlay';
export type { CredentialsApiKeyOverlayProps } from './components/Details/Header/CredentialsApiKeyOverlay/CredentialsApiKeyOverlay';
export { CredentialsManagementPanel } from './components/Details/Credentials/CredentialsManagementPanel/CredentialsManagementPanel';
export type { CredentialsManagementPanelProps } from './components/Details/Credentials/CredentialsManagementPanel/CredentialsManagementPanel';

export { DetailsPanel } from './components/Details/DetailsPanel';

export { AppIdentity } from './components/AppIdentity/AppIdentity';
export type { AppIdentityProps } from './components/AppIdentity/AppIdentity';
export type {
  AppIdentityColors,
  AppIdentityStyles,
  AppIdentityTypography,
} from './models/app-identity-styles';
export { CATALOG_CLASS } from './constants/public-class-names';
export { DeploymentSelectorField } from './components/DeploymentSelectorField/DeploymentSelectorField';
export { DeploymentSelectorPanel } from './components/DeploymentSelectorPanel/DeploymentSelectorPanel';
export type {
  DeploymentSelectorPanelColors,
  DeploymentSelectorPanelLabels,
  DeploymentSelectorPanelProps,
} from './models/deployment-selector-panel';
export { DeploymentSelectorLayout } from './types/deployment-selector-layout';
export type {
  DeploymentSelectorDisplayRecord,
  DeploymentSelectorExtraOption,
  DeploymentSelectorFieldLabels,
  DeploymentSelectorFieldProps,
} from './components/DeploymentSelectorField/DeploymentSelectorField';

export { ApplicationCredentials } from './components/ApplicationCredentials/ApplicationCredentials';
export type {
  ApplicationCredential,
  ApplicationCredentialLoginParams,
  ApplicationCredentialsProps,
  ApplicationCredentialsTexts,
  ApplicationCredentialsTypography,
} from './models/application-credentials';

export { SigninInterruptResolution } from './types/signin-interrupt';
export { ToolsetAuthenticationType } from './types/toolset-auth';
export { SigninInterruptDialog } from './components/SigninInterruptDialog/SigninInterruptDialog';
export { ResourceConsentOrigin } from './models/signin-interrupt-dialog';
export type {
  SigninConsentRow,
  SigninInterruptDialogColors,
  SigninInterruptDialogFocusRequest,
  SigninInterruptDialogLabels,
  SigninInterruptDialogProps,
  SigninInterruptDialogResolvedRow,
  SigninInterruptDialogRow,
  SigninInterruptDialogRun,
} from './models/signin-interrupt-dialog';
