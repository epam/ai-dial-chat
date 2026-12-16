import type { ShareDependencies } from '@epam/ai-dial-chat-hooks/sharing';
import {
  PublishDependenciesDensity,
  PublishDependenciesList,
  type PublishDependency,
} from '@epam/ai-dial-publish-panel';
import type { ShareLinkAccess } from '@epam/ai-dial-share';
import {
  LiveRegion,
  LiveRegionElement,
  Notification,
  NotificationType,
  NotificationVariant,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import type { FC } from 'react';
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ShareI18nKeys } from '../../constants/translation-keys';
import type { PublishDependenciesEntityKey } from '../../utils/publish';
import { getShareDependenciesLabels } from '../../utils/share';

/** Props for `ShareDependenciesSection`. */
interface Props {
  /** What the link grants and what it does not; `undefined` until the first answer arrives or when the item has no dependencies in the sharing model. */
  dependencies: ShareDependencies | undefined;
  /** Whether a link is being created; the skeleton is drawn only until the first answer has arrived, so a later request keeps the lists on screen. */
  isLoading: boolean;
  /** The access level the sharer has selected, which the "Included in the link" description follows at once. */
  access: ShareLinkAccess[];
  /** Key of the lowercase noun naming what is being shared, spliced into the descriptions and the notice. */
  entityKey: PublishDependenciesEntityKey;
}

const NO_DEPENDENCIES: PublishDependency[] = [];

/**
 * The dependency block of the share popover: compact "Included in the link" and "Not shared" lists whose rows scroll under a heading that stays, one skeleton for both
 * while the first answer is awaited, and a notice when the dependencies could not be fully read. The notice is announced
 * through an always-mounted live region and drawn as static content. Both lists stay mounted so their announcement
 * regions exist before their text changes.
 */
const ShareDependenciesSection: FC<Props> = ({
  dependencies,
  isLoading,
  access,
  entityKey,
}) => {
  const { t } = useTranslation();
  const isFirstLoad = isLoading && dependencies == null;
  /* Same flag and options as the list's own timing, so the notice waits out the skeleton exactly as the rows do. */
  const { showContent } = useSkeletonTiming(isFirstLoad);
  const isIncomplete = dependencies != null && !dependencies.isComplete;
  const shared = isIncomplete
    ? NO_DEPENDENCIES
    : (dependencies?.shared ?? NO_DEPENDENCIES);
  const notShared = isIncomplete
    ? NO_DEPENDENCIES
    : (dependencies?.notShared ?? NO_DEPENDENCIES);
  const hasUnexpandedApplications =
    !isIncomplete && (dependencies?.hasUnexpandedApplications ?? false);

  const isNoticeShown = isIncomplete && showContent;
  const noticeText = t(ShareI18nKeys.DependenciesIncompleteNotice, {
    entity: t(entityKey),
  });

  const labels = useMemo(
    () =>
      getShareDependenciesLabels(
        t,
        entityKey,
        access,
        hasUnexpandedApplications,
      ),
    [t, entityKey, access, hasUnexpandedApplications],
  );

  return (
    <>
      {/* Mounted with the section, before the notice exists, so the notice is announced once; the visible notice below is static content. */}
      <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
        {isNoticeShown ? noticeText : ''}
      </LiveRegion>
      {isNoticeShown && (
        <Notification
          type={NotificationType.SectionMessage}
          variant={NotificationVariant.Warning}
          role="note"
          message={noticeText}
        />
      )}
      <PublishDependenciesList
        dependencies={shared}
        isLoading={isFirstLoad}
        labels={labels.included}
        density={PublishDependenciesDensity.Compact}
        isListScrollable
      />
      <PublishDependenciesList
        dependencies={notShared}
        labels={labels.notShared}
        density={PublishDependenciesDensity.Compact}
        isListScrollable
      />
    </>
  );
};

export default memo(ShareDependenciesSection);
