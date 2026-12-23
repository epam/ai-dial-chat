import { useAttachmentAction } from '@epam/ai-dial-chat-hooks/attachments';
import { attachmentDtosToDisplayAttachments } from '@epam/ai-dial-chat-hooks/file-manager';
import {
  type DisplayAttachment,
  useMarkdownImagePolicy,
} from '@epam/ai-dial-chat-shared';
import {
  getReferenceAttachmentGroups,
  isReferenceOnlyAttachment,
} from '@epam/ai-dial-quotations';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConversationMessageItemProps } from '../../components/ConversationView/ConversationMessageItem';
import {
  AttachmentsI18nKeys,
  ButtonsI18nKeys,
} from '../../constants/translation-keys';
import { isBlockedImageSource } from '../../utils/attachment-display-resolvers';
import { resolveAttachmentDownloadUrl } from '../../utils/dial-file';
import { useAttachmentDisplayResolvers } from '../attachment/useAttachmentDisplayResolvers';

type UseMessageAttachmentsParams = Pick<
  ConversationMessageItemProps,
  'msg' | 'index' | 'onAttachmentClick' | 'selectedAttachmentKey'
>;

/**
 * Attachment handling for one message: the click and download handlers and
 * their labels, the message's reference groups and display-attachment
 * lists, and which of its attachments is open in the canvas (the canvas key
 * is message-scoped, so the `${index}:` prefix is stripped). Reads the i18n
 * context itself.
 */
export const useMessageAttachments = ({
  msg,
  index,
  onAttachmentClick: onAttachmentClickProp,
  selectedAttachmentKey,
}: UseMessageAttachmentsParams) => {
  const { t } = useTranslation();
  const attachmentDisplayResolvers = useAttachmentDisplayResolvers();

  const { handleAttachmentClick: handleDownload } = useAttachmentAction({
    resolveDownloadUrl: resolveAttachmentDownloadUrl,
  });
  const handleIndexedAttachmentClick = useCallback(
    (attachment: DisplayAttachment) =>
      attachment.isPreviewBlocked === true
        ? undefined
        : onAttachmentClickProp?.(attachment, index),
    [onAttachmentClickProp, index],
  );
  const handleAttachmentClick = onAttachmentClickProp
    ? handleIndexedAttachmentClick
    : handleDownload;
  /*
   * A file tile and its corner download button are separate controls, so they
   * need separate names. The tile only downloads when no host click handler
   * is given; otherwise it opens the attachment in the canvas.
   */
  const attachmentClickLabel = onAttachmentClickProp
    ? t(ButtonsI18nKeys.OpenInCanvas)
    : t(AttachmentsI18nKeys.Download);
  const attachmentDownloadLabel = t(AttachmentsI18nKeys.Download);
  const handleDownloadAll = useCallback(
    (attachmentsToDownload: DisplayAttachment[]) => {
      attachmentsToDownload
        .filter((attachment) => attachment.isPreviewBlocked !== true)
        .forEach(handleDownload);
    },
    [handleDownload],
  );

  const { isImageAllowed } = useMarkdownImagePolicy();
  const referenceGroups = useMemo(
    () =>
      getReferenceAttachmentGroups(
        msg.custom_content?.attachments?.filter(
          (dto) =>
            isReferenceOnlyAttachment(dto) &&
            !isBlockedImageSource(dto, isImageAllowed),
        ),
      ),
    [msg.custom_content?.attachments, isImageAllowed],
  );
  const allDisplayAttachments = useMemo(
    () =>
      attachmentDtosToDisplayAttachments(
        msg.custom_content?.attachments,
        attachmentDisplayResolvers,
      ),
    [msg.custom_content?.attachments, attachmentDisplayResolvers],
  );
  const nonReferenceDisplayAttachments = useMemo(
    () =>
      attachmentDtosToDisplayAttachments(
        msg.custom_content?.attachments?.filter(
          (a) => !isReferenceOnlyAttachment(a),
        ),
        attachmentDisplayResolvers,
      ),
    [msg.custom_content?.attachments, attachmentDisplayResolvers],
  );

  const selectedAttachmentKeyPrefix = `${index}:`;
  const selectedAttachmentId = selectedAttachmentKey?.startsWith(
    selectedAttachmentKeyPrefix,
  )
    ? selectedAttachmentKey.slice(selectedAttachmentKeyPrefix.length)
    : undefined;

  return {
    handleAttachmentClick,
    attachmentClickLabel,
    attachmentDownloadLabel,
    handleDownloadAll,
    referenceGroups,
    allDisplayAttachments,
    nonReferenceDisplayAttachments,
    selectedAttachmentId,
  };
};
