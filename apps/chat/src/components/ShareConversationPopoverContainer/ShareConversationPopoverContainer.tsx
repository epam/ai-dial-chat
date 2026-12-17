import { PublishDependencyType } from '@epam/ai-dial-publish-panel';
import { ShareLinkAccess, SharePopover } from '@epam/ai-dial-share';
import { Checkbox } from '@epam/ai-dial-ui-kit';
import type { FC } from 'react';
import { memo, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  PublishI18nKeys,
  ShareI18nKeys,
} from '../../constants/translation-keys';
import { useShareLink } from '../../hooks/sharing/useShareLink';
import { formatShareExpiryNote } from '../../utils/share';
import ShareDependenciesSection from '../ShareDependenciesSection/ShareDependenciesSection';

/** Props for `ShareConversationPopoverContainer`. */
interface Props {
  /** The conversation's DIAL Core resource path, used as the share `itemId`. */
  conversationPath: string;
  /** Called when the popover should close. */
  onClose: () => void;
}

/** Stable reference so `SharePopover` (wrapped in `memo`) doesn't see a new `access` array every render while loading. */
const DEFAULT_ACCESS: ShareLinkAccess[] = [ShareLinkAccess.View];

/* canEditAccess=false: the access dropdown is never shown, so this is never called. */
const handleAccessChangeNoop = (): void => undefined;

/** Kinds of dependency whose accepted users DIAL Core counts apart from the conversation, so the sharer may leave them out. */
const OPTIONAL_DEPENDENCY_TYPES = new Set<PublishDependencyType>([
  PublishDependencyType.Application,
  PublishDependencyType.Toolset,
  PublishDependencyType.Skill,
]);

/** Progress of the request a change of the dependencies checkbox starts. */
enum ToggleRequest {
  Idle = 'idle',
  Changed = 'changed',
  Loading = 'loading',
}

/**
 * Wires `useShareLink` to the host-agnostic `SharePopover` for a conversation.
 * Conversations are always shared view-only — unlike catalog entities, there
 * is no access-level dropdown here, so `onAccessChange` is a no-op. The
 * dependency slot lists the applications, toolsets, skills and files the link
 * grants with the conversation. Once an answer has listed an application,
 * toolset or skill, the slot offers a checkbox that leaves them out (the files
 * stay); it stays offered for the rest of the popover's life, because the
 * answer without them would otherwise remove the control that asked for it.
 * While the request that a change of that checkbox started is in flight the
 * lists are replaced by the loading skeleton, so the old agents do not stay on
 * screen after the sharer switched them off.
 */
const ShareConversationPopoverContainer: FC<Props> = ({
  conversationPath,
  onClose,
}) => {
  const { t } = useTranslation();
  const [includeDependencies, setIncludeDependencies] = useState(true);
  const [isOptionOffered, setIsOptionOffered] = useState(false);
  const [toggleRequest, setToggleRequest] = useState(ToggleRequest.Idle);
  const [optionPath, setOptionPath] = useState(conversationPath);
  if (optionPath !== conversationPath) {
    setOptionPath(conversationPath);
    setIncludeDependencies(true);
    setIsOptionOffered(false);
    setToggleRequest(ToggleRequest.Idle);
  }
  const { data, isLoading, error, dependencies } = useShareLink(
    conversationPath,
    { includeDependencies },
  );
  /*
   * A change of the checkbox is a request that starts one render after the
   * change (the hook asks from an effect), so the request is tracked in two
   * steps: changed, then seen loading. It ends with the first settled render
   * after that, whether the answer or an error settled it, so no skeleton can
   * outlive its request.
   */
  if (toggleRequest === ToggleRequest.Changed && isLoading) {
    setToggleRequest(ToggleRequest.Loading);
  } else if (toggleRequest === ToggleRequest.Loading && !isLoading) {
    setToggleRequest(ToggleRequest.Idle);
  }
  const isToggleLoading = toggleRequest === ToggleRequest.Loading && isLoading;
  const shownDependencies = isToggleLoading ? undefined : dependencies;
  const hasOptionalDependencies =
    dependencies?.shared.some(({ type }) =>
      OPTIONAL_DEPENDENCY_TYPES.has(type),
    ) ?? false;
  if (hasOptionalDependencies && !isOptionOffered) setIsOptionOffered(true);

  const handleIncludeChange = useCallback((value: boolean) => {
    setIncludeDependencies(value);
    setToggleRequest(ToggleRequest.Changed);
  }, []);
  const includeLabel = t(ShareI18nKeys.IncludeDependenciesLabel);
  const includeHint = t(ShareI18nKeys.IncludeDependenciesHint);

  const dependenciesSlot = useMemo(
    () => (
      <>
        {isOptionOffered && (
          <div className="shrink-0">
            <Checkbox
              labelProps={{ label: includeLabel }}
              caption={includeHint}
              isSelected={includeDependencies}
              onChange={handleIncludeChange}
            />
          </div>
        )}
        <ShareDependenciesSection
          dependencies={shownDependencies}
          isLoading={isLoading}
          entityKey={PublishI18nKeys.DependenciesEntityConversation}
        />
      </>
    ),
    [
      isOptionOffered,
      includeLabel,
      includeHint,
      includeDependencies,
      handleIncludeChange,
      shownDependencies,
      isLoading,
    ],
  );

  const expiryNote = useMemo(() => formatShareExpiryNote(data, t), [data, t]);
  const errorTitle = useMemo(() => t(ShareI18nKeys.ErrorTitle), [t]);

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
      visibilityNote: t(ShareI18nKeys.VisibilityNoteConversation),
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
    [t, expiryNote, errorTitle],
  );

  return (
    <SharePopover
      className="w-full"
      url={data?.url}
      isLoading={isLoading}
      error={error}
      access={data?.access ?? DEFAULT_ACCESS}
      canEditAccess={false}
      onAccessChange={handleAccessChangeNoop}
      onClose={onClose}
      dependenciesSlot={dependenciesSlot}
      labels={labels}
    />
  );
};

export default memo(ShareConversationPopoverContainer);
