import { HtmlInlinePreview } from '@epam/ai-dial-attachment-canvas';
import { downloadAttachment } from '@epam/ai-dial-chat-hooks/attachments';
import { resolveInlineHtmlWidgetText } from '@epam/ai-dial-chat-hooks/file-manager-canvas';
import type { DisplayAttachment } from '@epam/ai-dial-chat-shared';
import { FC, memo, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AttachmentCanvasI18nKeys,
  BasicI18nKeys,
  ButtonsI18nKeys,
} from '../../../constants/translation-keys';
import { attachmentCanvasUrlResolvers } from '../../../utils/attachment-display-resolvers';
import {
  DIAL_HTML_PREVIEW_FRAME_URL,
  resolveAttachmentDownloadUrl,
} from '../../../utils/dial-file';

interface Props {
  /** The inline HTML widget attachment this preview renders. */
  widget: DisplayAttachment;
  /** Index of the message the widget belongs to, the scope of its canvas key. */
  index: number;
  /** Message-scoped key of the attachment open in the canvas, if any. */
  selectedAttachmentKey?: string;
  /** Opens an attachment in the canvas, the same handler a tray tile uses. */
  onOpenInCanvas: (attachment: DisplayAttachment) => void;
  /** Called with the widget's id when it cannot render, so the attachment goes back to the tray. */
  onUnavailable: (attachmentId: string) => void;
}

/**
 * The inline preview of one HTML widget attachment of an assistant message:
 * fills the library component with translated labels, the bootstrap URL, the
 * cached text resolver, and the existing canvas and download actions.
 * Presentational and private to `ConversationMessageItem`.
 */
const MessageHtmlInlinePreview: FC<Props> = ({
  widget,
  index,
  selectedAttachmentKey,
  onOpenInCanvas,
  onUnavailable,
}) => {
  const { t } = useTranslation();

  const labels = useMemo(
    () => ({
      actionsLabel: t(AttachmentCanvasI18nKeys.InlineHtmlActionsLabel),
      openInCanvasLabel: t(ButtonsI18nKeys.OpenInCanvas),
      downloadLabel: t(ButtonsI18nKeys.Download),
      frameTitle: t(AttachmentCanvasI18nKeys.InlineHtmlFrameTitle),
      loadErrorLabel: t(AttachmentCanvasI18nKeys.InlineHtmlLoadErrorLabel),
      loadingLabel: t(BasicI18nKeys.Loading),
      openedInCanvasLabel: t(AttachmentCanvasI18nKeys.OpenedInCanvasLabel),
    }),
    [t],
  );

  const loadHtml = useCallback(
    () => resolveInlineHtmlWidgetText(widget, attachmentCanvasUrlResolvers),
    [widget],
  );
  const handleOpenInCanvas = useCallback(
    () => onOpenInCanvas(widget),
    [onOpenInCanvas, widget],
  );
  const handleDownload = useCallback(() => {
    downloadAttachment(widget, resolveAttachmentDownloadUrl);
  }, [widget]);
  const handleUnavailable = useCallback(
    () => onUnavailable(widget.id),
    [onUnavailable, widget.id],
  );

  return (
    <HtmlInlinePreview
      title={widget.name}
      loadHtml={loadHtml}
      bootstrapUrl={DIAL_HTML_PREVIEW_FRAME_URL}
      onOpenInCanvas={handleOpenInCanvas}
      onDownload={handleDownload}
      onUnavailable={handleUnavailable}
      isOpenedInCanvas={selectedAttachmentKey === `${index}:${widget.id}`}
      labels={labels}
    />
  );
};

export default memo(MessageHtmlInlinePreview);
