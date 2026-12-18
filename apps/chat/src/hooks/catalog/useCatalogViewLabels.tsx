import type {
  CatalogProps,
  CatalogTitles,
  ItemDetailsTexts,
} from '@epam/ai-dial-catalog';
import {
  CredentialsLevel,
  ToolsetAuthenticationType,
} from '@epam/ai-dial-catalog';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { useMemo } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { CONFIRMATION_BOLD_COMPONENTS } from '../../constants/confirmation-copy';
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
  ResourceSavePanelI18nKeys,
  UsageI18nKeys,
} from '../../constants/translation-keys';
import type { AppFilledLabels } from '../../types/lib-labels';
import { ROUTES } from '../../types/routes';
import {
  buildCatalogEntityTypeLabels,
  getCatalogEmptyDescription,
  getCatalogEmptyTitle,
  getCatalogMyAppsEmptyTitle,
  getCatalogNoResultsTitle,
  getCatalogSearchPlaceholder,
} from '../../utils/catalog';

/*
 * Details texts of controls the Catalog page never shows: Copy link appears
 * only when `getDirectLink` returns a link, and the page passes none.
 */
type DetailsTextsNotRendered =
  'copyLinkLabel' | 'linkCopiedLabel' | 'copyLinkFailedLabel';

/** Parameters for {@link useCatalogViewLabels}. */
export interface UseCatalogViewLabelsParams {
  /** Tabs the catalog offers; the search placeholder names only these. */
  availableTabIds: CatalogEntityType[];
  /** Whether the host hides the Usage page; the details Limits tab then links nowhere. */
  isUsagePageHidden: boolean;
}

/** The translated texts `Catalog` renders. */
export interface CatalogViewLabels {
  titles: CatalogProps['titles'];
  detailsTexts: CatalogProps['detailsTexts'];
  detailsLimitsFooterNote: CatalogProps['detailsLimitsFooterNote'];
}

/**
 * Every translated text the catalog page passes to `Catalog`: the page and
 * toolbar titles, the details-panel texts and the Limits tab footer. Each is
 * memoized on what it reads, so a re-render with the same language passes the
 * same objects and a tab change rebuilds only `titles`.
 */
export const useCatalogViewLabels = ({
  availableTabIds,
  isUsagePageHidden,
}: UseCatalogViewLabelsParams): CatalogViewLabels => {
  const { t } = useTranslation();

  /*
   * Names only the entity types actually on offer, so a picker restricted to
   * agents doesn't advertise models and toolsets the user cannot reach.
   */
  const searchPlaceholder = useMemo(
    () => getCatalogSearchPlaceholder(availableTabIds, t),
    [availableTabIds, t],
  );

  const titles = useMemo<CatalogProps['titles']>(
    () =>
      ({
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
      }) satisfies AppFilledLabels<CatalogTitles>,
    [t, searchPlaceholder],
  );

  const detailsLimitsFooterNote = useMemo<
    CatalogProps['detailsLimitsFooterNote']
  >(
    () =>
      isUsagePageHidden ? undefined : (
        <Trans
          t={t}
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
      ),
    [isUsagePageHidden, t],
  );

  const detailsTexts = useMemo<CatalogProps['detailsTexts']>(
    () =>
      ({
        ariaLabel: t(CatalogI18nKeys.DetailsAriaLabel),
        closeAriaLabel: t(ButtonsI18nKeys.Close),
        shareLabel: t(ButtonsI18nKeys.Share),
        publishLabel: t(ButtonsI18nKeys.Publish),
        publishTitle: t(ButtonsI18nKeys.Publish),
        addToFavoritesAriaLabel: t(FavoritesI18nKeys.AddToFavorites),
        removeFromFavoritesAriaLabel: t(FavoritesI18nKeys.RemoveFromFavorites),
        tabAboutLabel: t(CatalogI18nKeys.DetailsTabAbout),
        tabOverviewLabel: t(CatalogI18nKeys.DetailsTabOverview),
        tabPricingLabel: t(CatalogI18nKeys.DetailsTabPricing),
        tabToolsLabel: t(CatalogI18nKeys.DetailsTabTools),
        tabContentLabel: t(CatalogI18nKeys.DetailsTabContent),
        tabLimitsLabel: t(CatalogI18nKeys.DetailsTabLimits),
        overviewYesLabel: t(CatalogI18nKeys.DetailsOverviewYes),
        overviewNoLabel: t(CatalogI18nKeys.DetailsOverviewNo),
        entityTypeLabels: buildCatalogEntityTypeLabels(t),
        featuredLabel: t(CatalogI18nKeys.FeaturedLabel),
        limitRunningLowLabel: t(UsageI18nKeys.RunningLowBadgeLabel),
        limitReachedLabel: t(UsageI18nKeys.LimitReachedBadgeLabel),
        backToDetailsAriaLabel: t(ButtonsI18nKeys.Back),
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
        credentialsSignedOutLabel: t(CatalogI18nKeys.CredentialsSignedOutLabel),
        logoutConfirmMessage: t(AuthI18nKeys.LogOutConfirmDescription),
        deleteApiKeyConfirmMessage: (level) =>
          level === CredentialsLevel.Global
            ? t(CatalogI18nKeys.CredentialsDeleteApiKeyConfirmMessageOrg)
            : t(CatalogI18nKeys.CredentialsDeleteApiKeyConfirmMessagePersonal),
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
        unpublishConfirmTitle: t(CatalogI18nKeys.DetailsUnpublishConfirmTitle),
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
            i18nKey={CatalogI18nKeys.DetailsUnpublishSelectFolderMessageDirect}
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
      }) satisfies AppFilledLabels<ItemDetailsTexts, DetailsTextsNotRendered>,
    [t],
  );

  return { titles, detailsTexts, detailsLimitsFooterNote };
};
