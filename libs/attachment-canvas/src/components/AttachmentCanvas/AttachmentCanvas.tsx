import { buildCssVars, mergeClasses } from '@epam/ai-dial-chat-shared';
import { SidebarOrientation, SidebarPanel } from '@epam/ai-dial-sidebar';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  GhostIconButton,
} from '@epam/ai-dial-ui-kit';
import type { Implementation } from '@modelcontextprotocol/sdk/types.js';
import {
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconCheck,
  IconCode,
  IconCopy,
  IconDownload,
  IconEye,
  IconMarkdown,
  IconRefresh,
} from '@tabler/icons-react';
import {
  type FC,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ATTACHMENT_CANVAS_CLASS } from '../../constants/public-class-names';
import type { AttachmentCanvasProps } from '../../models/attachment-canvas';
import { AttachmentContentType } from '../../types/attachment-canvas';
import { isDownloadable } from '../../utils/download';
import { AttachmentCanvasBody } from '../AttachmentCanvasBody/AttachmentCanvasBody';
import styles from './AttachmentCanvas.module.scss';

const COPY_RESET_MS = 2000;

const AttachmentCanvasBase: FC<AttachmentCanvasProps> = ({
  isOpen,
  isLoading = false,
  loadingContentType,
  onClose,
  onRetry,
  content,
  fileName,
  leftActions,
  labels: {
    ariaLabel,
    closeLabel = 'Close',
    resizeLabel = 'Resize panel',
    fullWidthLabel = 'Expand to full width',
    exitFullWidthLabel = 'Exit full width',
    downloadLabel = 'Download',
    copyTextLabel = 'Copy text',
    copiedTextLabel = 'Copied!',
    copyMarkdownLabel = 'Copy as Markdown',
    copiedMarkdownLabel = 'Copied!',
    copyJsonLabel = 'Copy as JSON',
    copiedJsonLabel = 'Copied!',
    visualizerErrorLabel,
    unsupportedLabel = 'Preview is not supported for this file',
    loadErrorLabel = 'Failed to load file',
    loadErrorRetryLabel = 'Retry',
    forbiddenErrorLabel = "You don't have permission to access this file",
    htmlFrameBlockedLabel = 'This page cannot be displayed in preview',
    htmlOpenInNewTabLabel = 'Open in new tab',
    htmlViewSourceLabel = 'View source',
    htmlViewRenderedLabel = 'View rendered',
    mcpAppReloadLabel = 'Reload',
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
  },
  onDownload,
  onCopyText,
  onCopyMarkdown,
  onCopyJson,
  tableDownloadFilename,
  isMobile = false,
  isBoundedOverlay = false,
  defaultWidth,
  minWidth = 600,
  maxWidth = 1500,
  onResizeStop,
  isFullWidth = false,
  onToggleFullWidth,
  styles: stylesProp,
  codeBlockTheme,
  loadPdf,
  configurePdfWorker,
  onVisualizerSendMessage,
  mcpAppHostContext,
}) => {
  const [isCopiedText, setIsCopiedText] = useState(false);
  const [isCopiedMarkdown, setIsCopiedMarkdown] = useState(false);
  const [isCopiedJson, setIsCopiedJson] = useState(false);
  const [isHtmlSourceView, setIsHtmlSourceView] = useState(false);
  /* Populated once `ui/initialize` completes — see mcp-app-trigger spec.md. */
  const [mcpAppInfo, setMcpAppInfo] = useState<Implementation | undefined>(
    undefined,
  );
  const copyTextResetRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyResetRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyJsonResetRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleCopyText = useCallback(() => {
    onCopyText?.();
    if (copyTextResetRef.current != null) {
      clearTimeout(copyTextResetRef.current);
    }
    setIsCopiedText(true);
    copyTextResetRef.current = setTimeout(
      () => setIsCopiedText(false),
      COPY_RESET_MS,
    );
  }, [onCopyText]);

  const handleCopyMarkdown = useCallback(() => {
    onCopyMarkdown?.();
    if (copyResetRef.current != null) {
      clearTimeout(copyResetRef.current);
    }
    setIsCopiedMarkdown(true);
    copyResetRef.current = setTimeout(
      () => setIsCopiedMarkdown(false),
      COPY_RESET_MS,
    );
  }, [onCopyMarkdown]);

  const handleCopyJson = useCallback(() => {
    onCopyJson?.();
    if (copyJsonResetRef.current != null) {
      clearTimeout(copyJsonResetRef.current);
    }
    setIsCopiedJson(true);
    copyJsonResetRef.current = setTimeout(
      () => setIsCopiedJson(false),
      COPY_RESET_MS,
    );
  }, [onCopyJson]);

  useEffect(() => {
    return () => {
      if (copyTextResetRef.current != null)
        clearTimeout(copyTextResetRef.current);
      if (copyResetRef.current != null) clearTimeout(copyResetRef.current);
      if (copyJsonResetRef.current != null)
        clearTimeout(copyJsonResetRef.current);
    };
  }, []);

  const handleToggleHtmlView = useCallback(() => {
    setIsHtmlSourceView((prev) => !prev);
  }, []);

  useEffect(() => {
    setIsHtmlSourceView(false);
    setMcpAppInfo(undefined);
  }, [content]);

  const { className, panelStyles, ...bodyStylesProp } = stylesProp ?? {};
  const { colors, typography } = bodyStylesProp;

  const panelTitleCssVars = useMemo(
    () =>
      buildCssVars({
        '--ac-mcp-app-divider': colors?.mcpAppDividerColor,
        '--ac-mcp-app-version': colors?.mcpAppVersionColor,
      }),
    [colors?.mcpAppDividerColor, colors?.mcpAppVersionColor],
  );

  const panelTitle =
    content.type === AttachmentContentType.McpApp && mcpAppInfo != null ? (
      <span style={panelTitleCssVars}>
        <span>{fileName}</span>
        <span
          aria-hidden
          className={mergeClasses(
            'mx-1.5 inline-block h-3 w-0 border-s align-middle',
            styles.mcpAppDivider,
          )}
        />
        <span>{mcpAppInfo.name}</span>
        {mcpAppInfo.version && (
          <span
            className={mergeClasses(
              'ms-2',
              typography?.mcpAppVersionClassName ?? 'dial-caption-text',
              styles.mcpAppVersion,
            )}
          >
            {mcpAppInfo.version}
          </span>
        )}
      </span>
    ) : (
      fileName
    );

  const showHtmlToggle =
    !isLoading &&
    content.type === AttachmentContentType.Html &&
    (content.srcdoc != null || content.resolveSourceText != null);

  const showCopyText =
    !isLoading &&
    onCopyText != null &&
    (content.type === AttachmentContentType.PlainText ||
      content.type === AttachmentContentType.Code);
  const showCopyMarkdown =
    !isLoading &&
    onCopyMarkdown != null &&
    content.type === AttachmentContentType.Markdown;
  const showCopyJson =
    !isLoading &&
    onCopyJson != null &&
    content.type === AttachmentContentType.Json;
  const showDownload =
    !isLoading && onDownload != null && isDownloadable(content);
  const showReload =
    !isLoading &&
    content.type === AttachmentContentType.McpApp &&
    content.onReload != null;
  /*
   * Phones already fill the viewport and the tablet overlay spans all but a
   * 32 px gutter, so the toggle is a desktop-only control.
   */
  const canToggleFullWidth = !isMobile && !isBoundedOverlay;
  const showFullWidthToggle = canToggleFullWidth && onToggleFullWidth != null;
  const isEffectivelyFullWidth = canToggleFullWidth && isFullWidth;
  const fullWidthToggleLabel = isEffectivelyFullWidth
    ? exitFullWidthLabel
    : fullWidthLabel;

  return (
    <SidebarPanel
      isOpen={isOpen}
      isBoundedOverlay={isBoundedOverlay}
      orientation={SidebarOrientation.Right}
      title={panelTitle}
      labels={{ ariaLabel, closeLabel, resizeLabel }}
      onClose={onClose}
      resizable={!isMobile || isBoundedOverlay}
      isResizeLocked={isEffectivelyFullWidth}
      defaultWidth={defaultWidth}
      minWidth={minWidth}
      maxWidth={maxWidth}
      onResizeStop={onResizeStop}
      styles={{
        ...panelStyles,
        cssVars: {
          ...buildCssVars({ '--ac-header-border': colors?.headerBorder }),
          ...panelStyles?.cssVars,
        },
        titleClassName: panelStyles?.titleClassName ?? 'dial-h3-text',
        headerClassName: mergeClasses(
          styles.panelHeader,
          panelStyles?.headerClassName,
        ),
        className: mergeClasses(
          !isBoundedOverlay &&
            (isOpen ? 'mobile:w-full mobile:max-w-full' : 'w-0'),
          className,
          panelStyles?.className,
          /*
           * Last, so `shrink` wins over the panel's own `shrink-0` and the
           * panel takes the row's remaining width instead of overflowing it.
           */
          isEffectivelyFullWidth && 'w-full min-w-0 flex-1 shrink',
          ATTACHMENT_CANVAS_CLASS.panel,
        ),
      }}
      leftActions={leftActions}
      rightActions={
        showHtmlToggle ||
        showCopyText ||
        showCopyMarkdown ||
        showCopyJson ||
        showDownload ||
        showReload ||
        showFullWidthToggle ? (
          <>
            {showReload && (
              <GhostIconButton
                icon={
                  <IconRefresh
                    size={DIAL_ICON_SIZE.LG}
                    stroke={DIAL_KIT_ICON_STROKE}
                    aria-hidden
                  />
                }
                aria-label={mcpAppReloadLabel}
                tooltipProps={{ tooltip: mcpAppReloadLabel }}
                onClick={
                  content.type === AttachmentContentType.McpApp
                    ? content.onReload
                    : undefined
                }
              />
            )}
            {showHtmlToggle && (
              <GhostIconButton
                icon={
                  isHtmlSourceView ? (
                    <IconEye
                      size={DIAL_ICON_SIZE.LG}
                      stroke={DIAL_KIT_ICON_STROKE}
                      aria-hidden
                    />
                  ) : (
                    <IconCode
                      size={DIAL_ICON_SIZE.LG}
                      stroke={DIAL_KIT_ICON_STROKE}
                      aria-hidden
                    />
                  )
                }
                aria-label={
                  isHtmlSourceView ? htmlViewRenderedLabel : htmlViewSourceLabel
                }
                aria-pressed={isHtmlSourceView}
                tooltipProps={{
                  tooltip: isHtmlSourceView
                    ? htmlViewRenderedLabel
                    : htmlViewSourceLabel,
                }}
                onClick={handleToggleHtmlView}
              />
            )}
            {showCopyText && (
              <GhostIconButton
                icon={
                  isCopiedText ? (
                    <IconCheck
                      size={DIAL_ICON_SIZE.LG}
                      stroke={DIAL_KIT_ICON_STROKE}
                      aria-hidden
                    />
                  ) : (
                    <IconCopy
                      size={DIAL_ICON_SIZE.LG}
                      stroke={DIAL_KIT_ICON_STROKE}
                      aria-hidden
                    />
                  )
                }
                aria-label={isCopiedText ? copiedTextLabel : copyTextLabel}
                tooltipProps={{
                  tooltip: isCopiedText ? copiedTextLabel : copyTextLabel,
                }}
                onClick={handleCopyText}
              />
            )}
            {showCopyMarkdown && (
              <GhostIconButton
                icon={
                  isCopiedMarkdown ? (
                    <IconCheck
                      size={DIAL_ICON_SIZE.LG}
                      stroke={DIAL_KIT_ICON_STROKE}
                      aria-hidden
                    />
                  ) : (
                    <IconMarkdown
                      size={DIAL_ICON_SIZE.LG}
                      stroke={DIAL_KIT_ICON_STROKE}
                      aria-hidden
                    />
                  )
                }
                aria-label={
                  isCopiedMarkdown ? copiedMarkdownLabel : copyMarkdownLabel
                }
                tooltipProps={{
                  tooltip: isCopiedMarkdown
                    ? copiedMarkdownLabel
                    : copyMarkdownLabel,
                }}
                onClick={handleCopyMarkdown}
              />
            )}
            {showCopyJson && (
              <GhostIconButton
                icon={
                  isCopiedJson ? (
                    <IconCheck
                      size={DIAL_ICON_SIZE.LG}
                      stroke={DIAL_KIT_ICON_STROKE}
                      aria-hidden
                    />
                  ) : (
                    <IconCopy
                      size={DIAL_ICON_SIZE.LG}
                      stroke={DIAL_KIT_ICON_STROKE}
                      aria-hidden
                    />
                  )
                }
                aria-label={isCopiedJson ? copiedJsonLabel : copyJsonLabel}
                tooltipProps={{
                  tooltip: isCopiedJson ? copiedJsonLabel : copyJsonLabel,
                }}
                onClick={handleCopyJson}
              />
            )}
            {showDownload && (
              <GhostIconButton
                icon={
                  <IconDownload
                    size={DIAL_ICON_SIZE.LG}
                    stroke={DIAL_KIT_ICON_STROKE}
                  />
                }
                aria-label={downloadLabel}
                tooltipProps={{ tooltip: downloadLabel }}
                onClick={onDownload}
              />
            )}
            {showFullWidthToggle && (
              <GhostIconButton
                icon={
                  isEffectivelyFullWidth ? (
                    <IconArrowsMinimize
                      size={DIAL_ICON_SIZE.LG}
                      stroke={DIAL_KIT_ICON_STROKE}
                      aria-hidden
                    />
                  ) : (
                    <IconArrowsMaximize
                      size={DIAL_ICON_SIZE.LG}
                      stroke={DIAL_KIT_ICON_STROKE}
                      aria-hidden
                    />
                  )
                }
                aria-label={fullWidthToggleLabel}
                tooltipProps={{ tooltip: fullWidthToggleLabel }}
                onClick={onToggleFullWidth}
              />
            )}
          </>
        ) : null
      }
    >
      <AttachmentCanvasBody
        content={content}
        isLoading={isLoading}
        loadingContentType={loadingContentType}
        fileName={fileName}
        isHtmlSourceView={isHtmlSourceView}
        onAppInfo={
          content.type === AttachmentContentType.McpApp
            ? setMcpAppInfo
            : undefined
        }
        onRetry={onRetry}
        labels={{
          unsupportedLabel,
          loadErrorLabel,
          loadErrorRetryLabel,
          forbiddenErrorLabel,
          visualizerErrorLabel,
          htmlFrameBlockedLabel,
          htmlOpenInNewTabLabel,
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
        styles={bodyStylesProp}
        codeBlockTheme={codeBlockTheme}
        tableDownloadFilename={tableDownloadFilename}
        loadPdf={loadPdf}
        configurePdfWorker={configurePdfWorker}
        onVisualizerSendMessage={onVisualizerSendMessage}
        mcpAppHostContext={mcpAppHostContext}
      />
    </SidebarPanel>
  );
};

/** Sidebar canvas panel for previewing attachment content (text, image, audio, PDF, markdown, JSON). */
export const AttachmentCanvas = memo(AttachmentCanvasBase);
