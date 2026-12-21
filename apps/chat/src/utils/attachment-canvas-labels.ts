import type { AttachmentCanvasBodyLabels } from '@epam/ai-dial-attachment-canvas';
import type { TFunction } from 'i18next';
import {
  AttachmentCanvasI18nKeys,
  AttachmentsI18nKeys,
  ButtonsI18nKeys,
  ChatI18nKeys,
} from '../constants/translation-keys';
import type { AppFilledLabels } from '../types/lib-labels';

/**
 * Builds the translated content-state labels of the attachment canvas body, shared by the canvas panel and the inline skill file preview.
 * @param t - translation function
 */
export const getAttachmentCanvasBodyLabels = (
  t: TFunction,
): AppFilledLabels<AttachmentCanvasBodyLabels> =>
  ({
    unsupportedLabel: t(AttachmentCanvasI18nKeys.UnsupportedLabel),
    loadErrorLabel: t(AttachmentCanvasI18nKeys.LoadErrorLabel),
    loadErrorRetryLabel: t(ButtonsI18nKeys.Retry),
    forbiddenErrorLabel: t(AttachmentCanvasI18nKeys.ForbiddenErrorLabel),
    visualizerErrorLabel: t(AttachmentCanvasI18nKeys.VisualizerLoadErrorLabel),
    htmlFrameBlockedLabel: t(AttachmentCanvasI18nKeys.HtmlFrameBlocked),
    htmlOpenInNewTabLabel: t(AttachmentsI18nKeys.OpenInNewTab),
    pdfThumbnailsLabel: t(AttachmentCanvasI18nKeys.PdfThumbnailsLabel),
    pdfShowThumbnailsLabel: t(AttachmentCanvasI18nKeys.PdfShowThumbnailsLabel),
    pdfHideThumbnailsLabel: t(AttachmentCanvasI18nKeys.PdfHideThumbnailsLabel),
    pdfPageNumberLabel: t(AttachmentCanvasI18nKeys.PdfPageNumberLabel),
    pdfContentLoadingLabel: t(AttachmentCanvasI18nKeys.PdfContentLoadingLabel),
    pdfContentErrorLabel: t(AttachmentCanvasI18nKeys.PdfContentErrorLabel),
    pdfContentRetryLabel: t(ButtonsI18nKeys.Retry),
    xlsxFormulaLabel: t(AttachmentCanvasI18nKeys.XlsxFormulaLabel),
    codeContentLoadingLabel: t(
      AttachmentCanvasI18nKeys.CodeContentLoadingLabel,
    ),
    codeContentErrorLabel: t(AttachmentCanvasI18nKeys.CodeContentErrorLabel),
    codeContentRetryLabel: t(ButtonsI18nKeys.Retry),
    tableCopyLabel: t(ButtonsI18nKeys.Copy),
    tableCopiedLabel: t(ButtonsI18nKeys.Copied),
    tableDownloadCsvLabel: t(ButtonsI18nKeys.DownloadAsCsv),
    codeBlockCopyLabel: t(ButtonsI18nKeys.Copy),
    codeBlockCopiedLabel: t(ButtonsI18nKeys.Copied),
    codeBlockDownloadLabel: t(ButtonsI18nKeys.Download),
    tableScrollRegionAriaLabel: t(ChatI18nKeys.ScrollableTable),
    mathScrollRegionAriaLabel: t(ChatI18nKeys.ScrollableFormula),
    ooxmlHighlightsLabel: t(AttachmentCanvasI18nKeys.OoxmlHighlightsLabel),
    ooxmlHighlightNavigatedLabel: t(
      AttachmentCanvasI18nKeys.OoxmlHighlightNavigatedLabel,
    ),
    loadingLabel: t(AttachmentCanvasI18nKeys.PreviewLoadingLabel),
  }) satisfies AppFilledLabels<AttachmentCanvasBodyLabels>;
