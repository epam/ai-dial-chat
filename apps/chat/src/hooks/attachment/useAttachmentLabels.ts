import type { AttachmentGroupLabels } from '@epam/ai-dial-attachment-input';
import { AttachmentErrorReason } from '@epam/ai-dial-chat-shared';
import type { InputAttachmentLabels } from '@epam/ai-dial-conversation-input';
import type { TFunction } from 'i18next';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AttachmentsI18nKeys,
  DialFileManagerI18nKeys,
  SidebarI18nKeys,
} from '../../constants/translation-keys';
import type { AppFilledLabels } from '../../types/lib-labels';

/*
 * Each call site already passes these as their own props (`removeLabel`,
 * `attachmentClickLabel`, …), often with a site-specific name such as "Open
 * in canvas", so the shared objects below leave them out rather than
 * overriding them.
 */
type ComposerLabelsPassedSeparately =
  | 'removeLabel'
  | 'retryLabel'
  | 'clickLabel'
  | 'expandLabel'
  | 'uploadingLabel'
  | 'loadingLabel';

type GroupLabelsPassedSeparately =
  | 'clickLabel'
  | 'downloadLabel'
  | 'retryLabel'
  | 'openInNewTabLabel'
  | 'loadingLabel';

const buildSharedAttachmentLabels = (t: TFunction) => ({
  promptLabel: t(AttachmentsI18nKeys.TypePrompt),
  pastedLabel: t(AttachmentsI18nKeys.TypePasted),
  imageLabel: t(AttachmentsI18nKeys.TypeImage),
  genericErrorLabel: t(DialFileManagerI18nKeys.UploadFailed),
  errorReasonLabels: {
    [AttachmentErrorReason.Network]: t(AttachmentsI18nKeys.ErrorReasonNetwork),
    [AttachmentErrorReason.UnsupportedType]: t(
      AttachmentsI18nKeys.ErrorReasonUnsupportedType,
    ),
    [AttachmentErrorReason.FileTooLarge]: t(
      AttachmentsI18nKeys.ErrorReasonFileTooLarge,
    ),
  },
});

/** Translated attachment texts for the composer tray and for a message's attachment group. */
export interface AttachmentLabels {
  /** Pass as `attachmentLabels` to `ConversationInput` / `EditMessageInput`. */
  composerLabels: InputAttachmentLabels;
  /** Pass as `labels.attachmentLabels` to a message bubble. */
  groupLabels: AttachmentGroupLabels;
}

/**
 * Returns the attachment texts the composer and the message bubbles show
 * beyond their per-site labels — region names, type names, error titles,
 * the count header, Download all and pasted file names — so no attachment
 * surface falls back to the libs' English defaults.
 */
export const useAttachmentLabels = (): AttachmentLabels => {
  const { t } = useTranslation();

  return useMemo(() => {
    const shared = buildSharedAttachmentLabels(t);
    return {
      composerLabels: {
        ...shared,
        ariaLabel: t(AttachmentsI18nKeys.TrayAriaLabel),
        openInNewTabLabel: t(AttachmentsI18nKeys.OpenInNewTab),
        screenshotName: t(AttachmentsI18nKeys.ScreenshotName),
        pastedTextName: t(AttachmentsI18nKeys.PastedTextName),
      } satisfies AppFilledLabels<
        InputAttachmentLabels,
        ComposerLabelsPassedSeparately
      >,
      groupLabels: {
        ...shared,
        ariaLabel: t(AttachmentsI18nKeys.GroupAriaLabel),
        downloadAllLabel: t(SidebarI18nKeys.DownloadAll),
        getHeaderLabel: (count: number) =>
          t(AttachmentsI18nKeys.Count, { count }),
      } satisfies AppFilledLabels<
        AttachmentGroupLabels,
        GroupLabelsPassedSeparately
      >,
    };
  }, [t]);
};
