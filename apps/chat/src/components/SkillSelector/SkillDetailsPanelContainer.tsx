import { useAttachmentCanvas } from '@epam/ai-dial-attachment-canvas';
import type { ItemDetailsTexts } from '@epam/ai-dial-catalog';
import { SkillDetailsSidePanel } from '@epam/ai-dial-skills';
import { memo, useCallback, useLayoutEffect, useMemo, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  CatalogI18nKeys,
  ChatI18nKeys,
} from '../../constants/translation-keys';
import { useFavoriteApplications } from '../../context/FavoriteApplicationsContext';
import { useSkills } from '../../context/SkillsContext';
import { useSkillDetailsPanelData } from '../../hooks/skills/useSkillDetailsPanelData';
import type { AppFilledLabels } from '../../types/lib-labels';
import {
  buildCatalogEntityTypeLabels,
  buildSkillOverviewLabels,
} from '../../utils/catalog';
import { buildDeploymentFolderLabels } from '../../utils/map-deployment-to-catalog-item';
import { SkillDetailsFilePreview } from '../CatalogView/SkillDetailsFilePreview';

/*
 * Tabs and badges a skill never has: it opens on its Content tab, and its
 * details carry no About section, pricing, limits, tools or API endpoint.
 */
type SkillTabTextsNotRendered =
  | 'tabAboutLabel'
  | 'tabPricingLabel'
  | 'tabToolsLabel'
  | 'tabLimitsLabel'
  | 'tabConnectLabel'
  | 'limitRunningLowLabel'
  | 'limitReachedLabel'
  | 'toolsSearchPlaceholder'
  | 'toolsSearchClearLabel'
  | 'toolsCountLabel'
  | 'toolsNoResultsLabel'
  | 'apiResourceSectionLabel'
  | 'apiSnippetSectionLabel'
  | 'apiModelIdLabel'
  | 'apiEndpointLabel'
  | 'apiEndpointSectionLabel'
  | 'apiRequestExampleLabel'
  | 'apiResponseSchemaLabel'
  | 'pricingPricesSectionLabel'
  | 'pricingCharacterPricesSectionLabel'
  | 'pricingLimitsSectionLabel';

/* Skills carry no credentials, so no credentials action, banner or panel. */
type SkillCredentialTextsNotRendered =
  | 'loginActionLabel'
  | 'logoutActionLabel'
  | 'manageCredentialsActionLabel'
  | 'credentialsSignedInLabel'
  | 'credentialsSignedOutLabel'
  | 'logoutConfirmMessage'
  | 'deleteApiKeyConfirmMessage'
  | 'apiKeyFieldLabel'
  | 'apiKeyRequiredErrorMessage'
  | 'apiKeyHeaderHint'
  | 'apiKeyActionLabel'
  | 'changeApiKeyActionLabel'
  | 'personalApiKeyPanelTitle'
  | 'personalApiKeyAddedMessage'
  | 'apiKeyConfiguredMessage'
  | 'addApiKeyActionLabel'
  | 'addingApiKeyStatusLabel'
  | 'apiKeyAddedLabel'
  | 'orgFallbackBannerTitle'
  | 'orgFallbackBannerDescription'
  | 'orgCredentialsActiveBannerTitle'
  | 'personalCredentialsActiveBannerTitle'
  | 'credentialsManagementTitle'
  | 'credentialsManagementDescription'
  | 'personalCredentialsLabel'
  | 'personalCredentialsDescription'
  | 'organizationCredentialsLabel'
  | 'organizationCredentialsDescription'
  | 'credentialsBadgeLoggedOutLabel'
  | 'loggingOutStatusLabel';

/*
 * `isReadonly` hides the favorite star and every mutating action, so their
 * buttons, confirmations, the publish flow and the sub-view back button never
 * show; `isNeverVisible` hides the primary action and Download, and no
 * `getDirectLink` is passed, so Copy link never shows either.
 */
type ReadonlyActionTextsNotRendered =
  | 'shareLabel'
  | 'publishLabel'
  | 'publishTitle'
  | 'addToFavoritesAriaLabel'
  | 'removeFromFavoritesAriaLabel'
  | 'backToDetailsAriaLabel'
  | 'primaryActionLabel'
  | 'editActionLabel'
  | 'downloadActionLabel'
  | 'downloadingStatusLabel'
  | 'deleteActionLabel'
  | 'deletingStatusLabel'
  | 'manageActionLabel'
  | 'deleteConfirmTitle'
  | 'deleteConfirmMessage'
  | 'deleteConfirmConsequences'
  | 'unshareLabel'
  | 'unshareConfirmTitle'
  | 'unshareConfirmMessage'
  | 'unshareConfirmConsequences'
  | 'unsharingStatusLabel'
  | 'revokeShareLabel'
  | 'revokeShareLabelWithCount'
  | 'revokeShareConfirmTitle'
  | 'revokeShareConfirmMessage'
  | 'revokeShareConfirmConsequences'
  | 'revokingShareStatusLabel'
  | 'unpublishLabel'
  | 'publishChangeFolderTitle'
  | 'unpublishConfirmTitle'
  | 'unpublishConfirmMessage'
  | 'unpublishSelectFolderMessage'
  | 'unpublishConfirmMessageDirect'
  | 'unpublishSelectFolderMessageDirect'
  | 'unpublishSelectFolderMessageMixed'
  | 'unpublishingDirectStatusLabel'
  | 'unpublishFolderGroupAriaLabel'
  | 'unpublishConfirmConsequences'
  | 'unpublishingStatusLabel'
  | 'repairActionLabel'
  | 'repairConfirmMessage'
  | 'repairForAllUsersConfirmMessage'
  | 'repairingStatusLabel'
  | 'cancelLabel'
  | 'copyLinkLabel'
  | 'linkCopiedLabel'
  | 'copyLinkFailedLabel';

type SkillPanelTextsNotRendered =
  | SkillTabTextsNotRendered
  | SkillCredentialTextsNotRendered
  | ReadonlyActionTextsNotRendered;

interface Props {
  /** Resource URL (`skills/{bucket}/{path}`) of the skill whose details are shown; `null` renders nothing. */
  skillId: string | null;
  /** Called when the panel should close (close button or backdrop click). */
  onClose: () => void;
}

/*
 * `isReadonly` withholds the mutating actions and the favorite star but keeps
 * the primary action and Download, so both get an explicit never-visible rule
 * here — the panel a "View details" action opens shows the skill's
 * information only. The Download rule also guards the `isDownloadPrimary`
 * default that promotes a Skill's Download into the primary slot should this
 * call site ever gain an `onDownload`.
 */
const isNeverVisible = () => false;

/**
 * Chat-route container for the skill details side panel: feeds the skills and
 * favorites contexts plus the server API into the shared details pipeline,
 * and wires i18n texts and the app's file preview into
 * `SkillDetailsSidePanel`. Renders the panel read-only — selecting a skill
 * stays with the favorites rows, the slash menu, and the browse modal,
 * favorite toggling with the favorites rows, and the full action set with the
 * Catalog page's own details panel.
 */
const SkillDetailsPanelContainer: FC<Props> = ({ skillId, onClose }) => {
  const { t } = useTranslation();
  const { skills, sharedWithMe, publicSkills } = useSkills();
  const { favoriteIds } = useFavoriteApplications();
  const { closeCanvas } = useAttachmentCanvas();

  /* Close the preview before paint so it cannot cover the opening details. */
  useLayoutEffect(() => {
    if (skillId != null) closeCanvas();
  }, [skillId, closeCanvas]);

  const folderLabels = useMemo(() => buildDeploymentFolderLabels(t), [t]);
  const skillOverviewLabels = useMemo(() => buildSkillOverviewLabels(t), [t]);

  const {
    detailsPanelItem,
    isDetailsLoading,
    isStarred,
    onLoadSkillDetailsFile,
  } = useSkillDetailsPanelData({
    skills,
    sharedWithMe,
    publicSkills,
    skillId,
    folderLabels,
    skillOverviewLabels,
    favoriteIds,
  });

  const texts = useMemo(
    (): AppFilledLabels<ItemDetailsTexts, SkillPanelTextsNotRendered> => ({
      ariaLabel: t(CatalogI18nKeys.DetailsAriaLabel),
      featuredLabel: t(CatalogI18nKeys.FeaturedLabel),
      emptyTabLabel: t(BasicI18nKeys.Empty),
      tabContentLabel: t(CatalogI18nKeys.DetailsTabContent),
      tabOverviewLabel: t(CatalogI18nKeys.DetailsTabOverview),
      overviewYesLabel: t(CatalogI18nKeys.DetailsOverviewYes),
      overviewNoLabel: t(CatalogI18nKeys.DetailsOverviewNo),
      entityTypeLabels: buildCatalogEntityTypeLabels(t),
      detailsLoadingAriaLabel: t(CatalogI18nKeys.DetailsLoading),
      contentFileSelectorAriaLabel: t(
        CatalogI18nKeys.DetailsContentFileSelectorAriaLabel,
      ),
      contentFileCountLabel: (count) =>
        t(CatalogI18nKeys.DetailsContentFileCount, { count }),
      contentFileLoadingLabel: t(CatalogI18nKeys.DetailsContentFileLoading),
      contentFileErrorLabel: t(CatalogI18nKeys.DetailsContentFileError),
      contentFileUnsupportedLabel: t(
        CatalogI18nKeys.DetailsContentFileUnsupported,
      ),
      closeAriaLabel: t(ButtonsI18nKeys.Close),
      copyCodeAriaLabel: t(ButtonsI18nKeys.Copy),
      copiedCodeStatusLabel: t(ButtonsI18nKeys.Copied),
      downloadCodeAriaLabel: t(ButtonsI18nKeys.Download),
      tableScrollRegionAriaLabel: t(ChatI18nKeys.ScrollableTable),
      mathScrollRegionAriaLabel: t(ChatI18nKeys.ScrollableFormula),
    }),
    [t],
  );

  const renderContentFilePreview = useCallback(
    (fileId: string, fileName: string) => (
      <SkillDetailsFilePreview
        fileId={fileId}
        fileName={fileName}
        onLoadFile={onLoadSkillDetailsFile}
      />
    ),
    [onLoadSkillDetailsFile],
  );

  if (detailsPanelItem == null) return null;

  return (
    <SkillDetailsSidePanel
      item={detailsPanelItem}
      isOpen={skillId != null}
      isStarred={isStarred}
      isDetailsLoading={isDetailsLoading}
      isReadonly
      isPrimaryActionVisible={isNeverVisible}
      isDownloadVisible={isNeverVisible}
      onClose={onClose}
      renderContentFilePreview={renderContentFilePreview}
      texts={texts}
    />
  );
};

export default memo(SkillDetailsPanelContainer);
