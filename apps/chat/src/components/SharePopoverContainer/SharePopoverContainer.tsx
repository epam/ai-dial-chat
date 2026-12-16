import { ShareLinkAccess, SharePopover } from '@epam/ai-dial-share';
import type { FC } from 'react';
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  PublishI18nKeys,
  ShareI18nKeys,
} from '../../constants/translation-keys';
import { useShareLink } from '../../hooks/sharing/useShareLink';
import {
  formatShareExpiryNote,
  getShareDependencyErrorText,
  hasShareDependencies,
} from '../../utils/share';
import ShareDependenciesSection from '../ShareDependenciesSection/ShareDependenciesSection';

/** Props for `SharePopoverContainer`. */
interface Props {
  /** DIAL Core id of the resource being shared. */
  itemId: string;
  /** Whether the link may grant edit access; otherwise it is view-only and the access control is a static label. */
  canEditAccess: boolean;
  /** Replaces the default deployment-worded view note, e.g. with a project's own wording. */
  visibilityNote?: string;
  /** Replaces the default deployment-worded note shown while edit access is selected. */
  visibilityNoteEdit?: string;
  /** Called when the popover should close. */
  onClose: () => void;
}

/** Stable reference so `SharePopover` (wrapped in `memo`) does not see a new `access` array every render while loading. */
const VIEW_ACCESS: ShareLinkAccess[] = [ShareLinkAccess.View];

/**
 * Wires `useShareLink` to the host-agnostic `SharePopover` from
 * `@epam/ai-dial-share`, resolving all runtime data and i18n strings the lib
 * receives as flat props. For an application it also fills the popover's
 * dependency slot with what the link grants besides the item.
 */
const SharePopoverContainer: FC<Props> = ({
  itemId,
  canEditAccess,
  visibilityNote,
  visibilityNoteEdit,
  onClose,
}) => {
  const { t } = useTranslation();
  const { data, isLoading, error, dependencies, dependencyError, setAccess } =
    useShareLink(itemId);
  const hasDependencies = hasShareDependencies(itemId);

  const dependenciesSlot = useMemo(
    () =>
      hasDependencies ? (
        <ShareDependenciesSection
          dependencies={dependencies}
          isLoading={isLoading}
          entityKey={PublishI18nKeys.DependenciesEntityApplication}
        />
      ) : undefined,
    [hasDependencies, dependencies, isLoading],
  );

  const expiryNote = useMemo(() => formatShareExpiryNote(data, t), [data, t]);
  const errorTitle = useMemo(
    () =>
      getShareDependencyErrorText(
        t,
        PublishI18nKeys.DependenciesEntityApplication,
        dependencyError,
      ) ?? t(ShareI18nKeys.ErrorTitle),
    [dependencyError, t],
  );

  const labels = useMemo(
    () => ({
      title: t(ButtonsI18nKeys.Share),
      qrButtonLabel: t(ShareI18nKeys.QrButtonLabel),
      linkLabel: t(ButtonsI18nKeys.Link),
      anyoneWithLinkTitle: t(ShareI18nKeys.AnyoneWithLinkTitle),
      anyoneWithLinkSubtitle: t(ShareI18nKeys.AnyoneWithLinkSubtitle),
      accessAriaLabel: t(ShareI18nKeys.AccessAriaLabel),
      accessViewLabel: t(BasicI18nKeys.CanView),
      accessEditLabel: t(BasicI18nKeys.CanEdit),
      visibilityNote: visibilityNote ?? t(ShareI18nKeys.VisibilityNote),
      visibilityNoteEdit:
        visibilityNoteEdit ?? t(ShareI18nKeys.VisibilityNoteEdit),
      copyButtonLabel: t(ButtonsI18nKeys.Copy),
      copiedButtonLabel: t(ShareI18nKeys.CopiedButtonLabel),
      linkAriaLabel: t(ShareI18nKeys.LinkAriaLabel),
      expiryNote,
      qrCodeAriaLabel: t(ShareI18nKeys.QrCodeAriaLabel),
      qrCopyButtonLabel: t(ButtonsI18nKeys.Copy),
      qrCopiedButtonLabel: t(ShareI18nKeys.CopiedButtonLabel),
      qrDownloadButtonLabel: t(ButtonsI18nKeys.Download),
      qrDownloadFileName: t(ShareI18nKeys.QrDownloadFileName),
      loadingLabel: t(ShareI18nKeys.LoadingLabel),
      errorTitle,
      dependenciesRegionLabel: t(ShareI18nKeys.DependenciesRegionLabel),
    }),
    [t, visibilityNote, visibilityNoteEdit, expiryNote, errorTitle],
  );

  return (
    <SharePopover
      url={data?.url}
      isLoading={isLoading}
      error={error}
      access={data?.access ?? VIEW_ACCESS}
      canEditAccess={canEditAccess}
      onAccessChange={setAccess}
      onClose={onClose}
      dependenciesSlot={dependenciesSlot}
      labels={labels}
    />
  );
};

export default memo(SharePopoverContainer);
