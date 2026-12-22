import {
  copyToClipboard,
  type CodeBlockTheme,
} from '@epam/ai-dial-chat-shared';
import type { McpUiHostContext } from '@modelcontextprotocol/ext-apps/app-bridge';
import { memo, useCallback, type FC, type ReactNode } from 'react';
import { useAttachmentCanvas } from '../../context/AttachmentCanvasContext';
import type {
  AttachmentCanvasLabels,
  CodeCanvasContent,
  JsonCanvasContent,
  MarkdownCanvasContent,
  PlainTextCanvasContent,
} from '../../models/attachment-canvas';
import { AttachmentContentType } from '../../types/attachment-canvas';
import { downloadAttachmentContent } from '../../utils/download';
import { AttachmentCanvas } from '../AttachmentCanvas/AttachmentCanvas';

/** Props for the AttachmentCanvasContainer component. */
export interface AttachmentCanvasContainerProps {
  /** User-visible strings. All fields have English defaults. */
  labels?: AttachmentCanvasLabels;
  /** Host-supplied controls rendered in the header before the title. */
  leftActions?: ReactNode;
  /** Whether the viewport is in mobile breakpoint — disables drag-to-resize. Defaults to `false`. */
  isMobile?: boolean;
  /** Opt into the bounded inline-end overlay while keeping legacy layout defaults. */
  isBoundedOverlay?: boolean;
  /** Initial panel width in pixels. When omitted, SidebarPanel uses its own default. */
  defaultWidth?: number;
  /** Minimum panel width in pixels (desktop resize). Defaults to the panel's own minimum (600). */
  minWidth?: number;
  /** Maximum panel width in pixels. Constrains drag-to-resize so the chat area is never fully hidden. */
  maxWidth?: number;
  /**
   * Shows the desktop full-width toggle, driven by the context's `isFullWidth`
   * and `toggleFullWidth`. Opt in only when the host hides its own main content
   * while `isFullWidth` is `true`; the panel then fills the rest of its flex
   * row. Defaults to `false`.
   */
  isFullWidthToggleEnabled?: boolean;
  /** Syntax highlight color theme forwarded to MarkdownRenderer code blocks. */
  codeBlockTheme?: CodeBlockTheme;
  /** Filename used when downloading a `MarkdownTable`'s content as CSV. Defaults to `'table.csv'`. */
  tableDownloadFilename?: string;
  /** Host-owned PDF loader. When omitted, the viewer fetches the URL with browser defaults. */
  loadPdf?: (url: string) => Promise<Blob>;
  /**
   * Configures `pdfjs-dist`'s worker (`GlobalWorkerOptions.workerSrc`) for the
   * host app. Called once, the first time a PDF attachment is opened, and
   * awaited before the viewer mounts. Concurrent PDF opens share one
   * in-flight call; a successful call is memoized so later opens never
   * repeat it. A rejected call is not cached — the next PDF open (or a
   * subsequent retry) invokes it again. When omitted,
   * `@epam/pdf-highlighter-kit`'s own CDN-hosted worker fallback is used
   * instead, so PDF rendering still works, just without the host's own
   * bundled worker asset.
   */
  configurePdfWorker?: () => void | Promise<void>;
  /** Called with the message text when a `Visualizer` or `GroupedVisualizer` iframe posts `SEND_MESSAGE`. Forwarded to `VisualizerCanvasRenderer` as `onSendMessage`; when omitted, those messages are ignored. */
  onVisualizerSendMessage?: (content: string) => void;
  /** Live host context for a mounted MCP App; replaces the `hostContext` captured when the canvas opened so theme and locale changes reach the app. */
  mcpAppHostContext?: McpUiHostContext;
}

/** Context-connected container that renders `AttachmentCanvas` with download support. */
export const AttachmentCanvasContainer: FC<AttachmentCanvasContainerProps> =
  memo(
    ({
      labels,
      leftActions,
      isMobile = false,
      isBoundedOverlay = false,
      defaultWidth,
      minWidth,
      maxWidth,
      isFullWidthToggleEnabled = false,
      codeBlockTheme,
      tableDownloadFilename,
      loadPdf,
      configurePdfWorker,
      onVisualizerSendMessage,
      mcpAppHostContext,
    }) => {
      const {
        ariaLabel = 'Attachment preview',
        closeLabel = 'Close',
        fullWidthLabel,
        exitFullWidthLabel,
        downloadLabel = 'Download',
        unsupportedLabel = 'Preview is not supported for this file',
        loadErrorLabel = 'Failed to load file',
        loadErrorRetryLabel,
        forbiddenErrorLabel = "You don't have permission to access this file",
        copyTextLabel,
        copiedTextLabel,
        copyMarkdownLabel,
        copiedMarkdownLabel,
        copyJsonLabel,
        copiedJsonLabel,
        htmlFrameBlockedLabel,
        htmlOpenInNewTabLabel,
        htmlViewSourceLabel,
        htmlViewRenderedLabel,
        pdfThumbnailsLabel,
        pdfShowThumbnailsLabel,
        pdfHideThumbnailsLabel,
        pdfPageNumberLabel,
        pdfContentLoadingLabel,
        pdfContentErrorLabel,
        pdfContentRetryLabel,
        xlsxFormulaLabel,
        codeContentLoadingLabel,
        codeContentErrorLabel,
        codeContentRetryLabel,
        tableCopyLabel,
        tableCopiedLabel,
        tableDownloadCsvLabel,
        codeBlockCopyLabel,
        codeBlockCopiedLabel,
        codeBlockDownloadLabel,
        tableScrollRegionAriaLabel,
        mathScrollRegionAriaLabel,
        ooxmlHighlightsLabel,
        ooxmlHighlightNavigatedLabel,
        loadingLabel,
      } = labels ?? {};

      const {
        isOpen,
        isLoading,
        loadingContentType,
        content,
        fileName,
        closeCanvas,
        retryCanvas,
        isFullWidth,
        toggleFullWidth,
      } = useAttachmentCanvas();

      const handleDownload = useCallback(() => {
        downloadAttachmentContent(content, fileName);
      }, [content, fileName]);

      const handleCopyText = useCallback(() => {
        if (content.type === AttachmentContentType.PlainText) {
          void copyToClipboard((content as PlainTextCanvasContent).text);
        } else if (content.type === AttachmentContentType.Code) {
          void copyToClipboard((content as CodeCanvasContent).text);
        }
      }, [content]);

      const handleCopyMarkdown = useCallback(() => {
        if (content.type === AttachmentContentType.Markdown) {
          void copyToClipboard((content as MarkdownCanvasContent).text);
        }
      }, [content]);

      const handleCopyJson = useCallback(() => {
        if (content.type === AttachmentContentType.Json) {
          void copyToClipboard(
            JSON.stringify((content as JsonCanvasContent).value, null, 2),
          );
        }
      }, [content]);

      return (
        <AttachmentCanvas
          isOpen={isOpen}
          isLoading={isLoading}
          loadingContentType={loadingContentType}
          onClose={closeCanvas}
          onRetry={retryCanvas}
          content={content}
          fileName={fileName}
          leftActions={leftActions}
          labels={{
            ariaLabel,
            closeLabel,
            fullWidthLabel,
            exitFullWidthLabel,
            downloadLabel,
            copyTextLabel,
            copiedTextLabel,
            copyMarkdownLabel,
            copiedMarkdownLabel,
            copyJsonLabel,
            copiedJsonLabel,
            unsupportedLabel,
            loadErrorLabel,
            loadErrorRetryLabel,
            forbiddenErrorLabel,
            htmlFrameBlockedLabel,
            htmlOpenInNewTabLabel,
            htmlViewSourceLabel,
            htmlViewRenderedLabel,
            pdfThumbnailsLabel,
            pdfShowThumbnailsLabel,
            pdfHideThumbnailsLabel,
            pdfPageNumberLabel,
            pdfContentLoadingLabel,
            pdfContentErrorLabel,
            pdfContentRetryLabel,
            xlsxFormulaLabel,
            codeContentLoadingLabel,
            codeContentErrorLabel,
            codeContentRetryLabel,
            tableCopyLabel,
            tableCopiedLabel,
            tableDownloadCsvLabel,
            codeBlockCopyLabel,
            codeBlockCopiedLabel,
            codeBlockDownloadLabel,
            tableScrollRegionAriaLabel,
            mathScrollRegionAriaLabel,
            ooxmlHighlightsLabel,
            ooxmlHighlightNavigatedLabel,
            loadingLabel,
          }}
          onDownload={handleDownload}
          onCopyText={
            content.type === AttachmentContentType.PlainText ||
            content.type === AttachmentContentType.Code
              ? handleCopyText
              : undefined
          }
          onCopyMarkdown={
            content.type === AttachmentContentType.Markdown
              ? handleCopyMarkdown
              : undefined
          }
          onCopyJson={
            content.type === AttachmentContentType.Json
              ? handleCopyJson
              : undefined
          }
          tableDownloadFilename={tableDownloadFilename}
          isMobile={isMobile}
          isBoundedOverlay={isBoundedOverlay}
          defaultWidth={defaultWidth}
          minWidth={minWidth}
          maxWidth={maxWidth}
          isFullWidth={isFullWidthToggleEnabled && isFullWidth}
          onToggleFullWidth={
            isFullWidthToggleEnabled ? toggleFullWidth : undefined
          }
          codeBlockTheme={codeBlockTheme}
          configurePdfWorker={configurePdfWorker}
          loadPdf={loadPdf}
          onVisualizerSendMessage={onVisualizerSendMessage}
          mcpAppHostContext={mcpAppHostContext}
        />
      );
    },
  );
