import {
  buildCssVars,
  DEFAULT_MARKDOWN_CLASS_NAMES,
  MarkdownRenderer,
  mergeClasses,
} from '@epam/ai-dial-chat-shared';
import {
  DIAL_KIT_ICON_STROKE,
  GhostButton,
  LiveRegion,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import { IconAlertTriangle, IconLock } from '@tabler/icons-react';
import {
  type FC,
  lazy,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { defaultStyles, JsonView } from 'react-json-view-lite';
import 'react-json-view-lite/dist/index.css';
import { BODY_CONTAINER_CLASS_NAMES } from '../../constants/canvas-body';
import type { AttachmentCanvasBodyProps } from '../../models/attachment-canvas';
import {
  AttachmentContentType,
  AttachmentErrorType,
  CanvasSkeletonKind,
} from '../../types/attachment-canvas';
import { getCanvasSkeletonKind } from '../../utils/content';
import { CanvasLoadingSkeleton } from '../CanvasLoadingSkeleton/CanvasLoadingSkeleton';
import { CodeContent } from '../CodeContent/CodeContent';
import { HtmlContent } from '../HtmlContent/HtmlContent';
import { LazyContentBoundary } from '../LazyContentBoundary/LazyContentBoundary';
import { OoxmlContent } from '../OoxmlContent/OoxmlContent';
import { VisualizerCanvasRenderer } from '../VisualizerCanvasRenderer/VisualizerCanvasRenderer';
import styles from './AttachmentCanvasBody.module.scss';

/*
 * `PdfContent` pulls in `@epam/ai-dial-react-pdf-highlighter` ->
 * `@epam/pdf-highlighter-kit` -> `pdfjs-dist`, a multi-hundred-KB dependency
 * chain. Loading it through a dynamic import keeps that chain out of the
 * initial bundle — it's only fetched the first time an attachment actually
 * resolves to the PDF content type. Recreated as a factory (not a
 * module-scope constant) so a retry after a rejected import can produce a
 * genuinely new `lazy()` reference — see `LazyContentBoundary`'s `retryKey`
 * doc for why re-mounting the same one wouldn't re-attempt the import.
 */
const createPdfContent = () =>
  lazy(async () => {
    const module = await import('../PdfContent/PdfContent');
    return { default: module.PdfContent };
  });

/*
 * `McpAppCanvasRenderer` pulls in `@mcp-ui/client`, the MCP SDK and its
 * `zod` schemas — the bulk of the canvas's eager JavaScript — although only
 * an MCP App tool result ever renders it. Lazy for the same reason, and with
 * the same retry factory shape, as `createPdfContent`.
 */
const createMcpAppCanvasRenderer = () =>
  lazy(async () => {
    const module = await import('../McpAppCanvasRenderer/McpAppCanvasRenderer');
    return { default: module.McpAppCanvasRenderer };
  });

interface ImageContentProps {
  url: string;
  fileName?: string;
  loadErrorLabel: string;
}

/* Renders an image with inline error handling so the canvas avoids a fetch. */
const ImageContent: FC<ImageContentProps> = ({
  url,
  fileName,
  loadErrorLabel,
}) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [url]);

  if (hasError) {
    return (
      <div className="flex flex-col items-center gap-2">
        <IconAlertTriangle
          size={60}
          stroke={DIAL_KIT_ICON_STROKE}
          className={styles.errorIcon}
        />
        <p className={mergeClasses('text-center', styles.statusLabel)}>
          {loadErrorLabel}
        </p>
      </div>
    );
  }

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <img
      src={url}
      alt={fileName ?? ''}
      className="max-h-full max-w-full object-contain"
      onError={() => setHasError(true)}
    />
  );
};

/*
 * The skeleton keeps the kind, and with it the label, it was drawn with. Once
 * the request ends it can stay for its minimum time, a PDF viewer's stages and
 * the crossfade while `content` already names what arrived (an image, or the
 * error a failed PDF became); switching then would reshape it and announce a
 * second label after loading has ended. The kind follows the request while
 * one runs, and is computed afresh whenever no skeleton is shown.
 */
const useHeldSkeletonKind = (
  kind: CanvasSkeletonKind,
  isPlaceholderShown: boolean,
  isRequestRunning: boolean,
): CanvasSkeletonKind => {
  const [heldKind, setHeldKind] = useState<CanvasSkeletonKind>();

  if (!isPlaceholderShown) {
    if (heldKind != null) setHeldKind(undefined);
    return kind;
  }
  if (isRequestRunning || heldKind == null) {
    if (heldKind !== kind) setHeldKind(kind);
    return kind;
  }
  return heldKind;
};

const AttachmentCanvasBodyBase: FC<AttachmentCanvasBodyProps> = ({
  content,
  isLoading = false,
  loadingContentType,
  fileName,
  isHtmlSourceView = false,
  labels: {
    unsupportedLabel = 'Preview is not supported for this file',
    loadErrorLabel = 'Failed to load file',
    loadErrorRetryLabel = 'Retry',
    forbiddenErrorLabel = "You don't have permission to access this file",
    visualizerErrorLabel,
    htmlFrameBlockedLabel = 'This page cannot be displayed in preview',
    htmlOpenInNewTabLabel = 'Open in new tab',
    pdfThumbnailsLabel,
    pdfShowThumbnailsLabel,
    pdfHideThumbnailsLabel,
    pdfPageNumberLabel,
    pdfContentLoadingLabel = 'Loading PDF',
    pdfContentErrorLabel = 'Failed to load content',
    pdfContentRetryLabel,
    xlsxFormulaLabel = 'Formula',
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
    loadingLabel = 'Loading preview',
  } = {},
  styles: stylesProp,
  codeBlockTheme,
  tableDownloadFilename,
  loadPdf,
  hidePdfToolbar = false,
  configurePdfWorker,
  onAppInfo,
  onRetry,
  onVisualizerSendMessage,
  mcpAppHostContext,
}) => {
  const {
    colors,
    typography,
    bodyClassName,
    cssVars: extraCssVars,
  } = stylesProp ?? {};

  /*
   * Recreating `PdfContent` (not reusing the module-scope `lazy()`) on every
   * retry is what makes the retry control genuinely re-attempt the dynamic
   * import — see `createPdfContent`'s doc.
   */
  const [pdfRetryKey, setPdfRetryKey] = useState(0);
  const PdfContent = useMemo(createPdfContent, [pdfRetryKey]);
  const handleRetryPdf = useCallback(() => {
    setPdfRetryKey((key) => key + 1);
  }, []);

  const [mcpAppRetryKey, setMcpAppRetryKey] = useState(0);
  const McpAppCanvasRenderer = useMemo(createMcpAppCanvasRenderer, [
    mcpAppRetryKey,
  ]);
  const handleRetryMcpApp = useCallback(() => {
    setMcpAppRetryKey((key) => key + 1);
  }, []);

  /*
   * `DocumentPreview` only re-fetches when its URL changes, so reopening a PDF
   * whose load failed (e.g. a citation for the document the Sources panel just
   * failed to preview) would leave the stale error on screen. Every open
   * replaces `content`, so a new object for the failed URL remounts the viewer.
   */
  const failedPdfUrlRef = useRef<string | undefined>(undefined);
  const [pdfReloadKey, setPdfReloadKey] = useState(0);
  const handlePdfLoadError = useCallback((url: string) => {
    failedPdfUrlRef.current = url;
  }, []);
  useEffect(() => {
    const failedUrl = failedPdfUrlRef.current;
    if (failedUrl == null) return;
    failedPdfUrlRef.current = undefined;
    if (content.type === AttachmentContentType.Pdf && content.url === failedUrl)
      setPdfReloadKey((key) => key + 1);
  }, [content]);

  /*
   * A PDF takes three waits: the content request (`isLoading`), the viewer's
   * dynamic import and the host's runtime preparation. One skeleton and one
   * timing span all three, so the shimmer does not restart between them. The
   * viewer is pending until `PdfContent` reports its runtime settled, or
   * the import fails, for the mount the key names.
   */
  const pdfViewerKey =
    !isLoading && content.type === AttachmentContentType.Pdf
      ? `${content.url}#${pdfReloadKey}#${pdfRetryKey}`
      : undefined;
  const [settledPdfViewerKey, setSettledPdfViewerKey] = useState<string>();
  /*
   * The viewer stays under the hidden wrapper until the skeleton leaves, so a
   * failed import or runtime preparation is announced from the body's own
   * region, not from one inside the viewer (see the region below).
   */
  const [failedPdfViewerKey, setFailedPdfViewerKey] = useState<string>();
  /* What a viewer reported says nothing about the next one, even when a file reopened later yields the same key. */
  const [reportedPdfViewerKey, setReportedPdfViewerKey] =
    useState(pdfViewerKey);
  if (reportedPdfViewerKey !== pdfViewerKey) {
    setReportedPdfViewerKey(pdfViewerKey);
    setSettledPdfViewerKey(undefined);
    setFailedPdfViewerKey(undefined);
  }
  const isPdfViewerPending =
    pdfViewerKey != null && settledPdfViewerKey !== pdfViewerKey;
  const hasPdfViewerFailed =
    pdfViewerKey != null && failedPdfViewerKey === pdfViewerKey;
  const handlePdfPendingChange = useCallback(
    (isPending: boolean) => {
      setSettledPdfViewerKey(isPending ? undefined : pdfViewerKey);
      /* A retried runtime preparation reports itself pending again. */
      if (isPending) setFailedPdfViewerKey(undefined);
    },
    [pdfViewerKey],
  );
  const handlePdfViewerError = useCallback(() => {
    setSettledPdfViewerKey(pdfViewerKey);
    setFailedPdfViewerKey(pdfViewerKey);
  }, [pdfViewerKey]);

  /*
   * A `fontClassName` replaces the individual typography fields, so their vars
   * are skipped entirely when one is supplied.
   */
  const hasFontClassName = typography?.fontClassName != null;

  const cssVars = useMemo(
    () => ({
      ...buildCssVars({
        '--ac-text': colors?.text,
        '--ac-status-text': colors?.statusText,
        '--ac-error-icon': colors?.errorIcon,
        '--ac-open-in-new-tab-text': colors?.openInNewTabText,
        '--ac-json-border': colors?.jsonBorder,
        '--ac-json-bg': colors?.jsonBackground,
        '--ac-json-label': colors?.jsonLabel,
        '--ac-json-clickable-label': colors?.jsonClickableLabel,
        '--ac-json-punctuation': colors?.jsonPunctuation,
        '--ac-json-string': colors?.jsonString,
        '--ac-json-number': colors?.jsonNumber,
        '--ac-json-boolean': colors?.jsonBoolean,
        '--ac-json-null': colors?.jsonNull,
        '--ac-json-toggle-icon': colors?.jsonToggleIcon,
        '--ac-json-toggle-icon-hover': colors?.jsonToggleIconHover,
        '--ac-ooxml-bg': colors?.ooxmlBackground,
        '--ac-ooxml-formula-border': colors?.ooxmlFormulaBorder,
        '--ac-ooxml-formula-bg': colors?.ooxmlFormulaBackground,
        '--ac-ooxml-formula-text': colors?.ooxmlFormulaText,
        '--ac-ooxml-highlight-border': colors?.ooxmlHighlightBorder,
        '--ac-ooxml-highlight-bg': colors?.ooxmlHighlightBackground,
        '--ac-json-collapsed-text': colors?.jsonCollapsedText,
        '--ac-json-collapsed-bg': colors?.jsonCollapsedBackground,
        '--ac-focus-outline': colors?.focusOutline,
        '--ac-code-bg': colors?.codeBackground,
        '--ac-mcp-app-loading-bg': colors?.mcpAppLoadingBackground,
        '--ac-mcp-app-status-text': colors?.mcpAppStatusText,
        '--ac-font-family': hasFontClassName
          ? undefined
          : typography?.fontFamily,
        '--ac-font-size': hasFontClassName ? undefined : typography?.fontSize,
        '--ac-font-weight': hasFontClassName
          ? undefined
          : typography?.fontWeight,
        '--ac-line-height': hasFontClassName
          ? undefined
          : typography?.lineHeight,
        '--ac-letter-spacing': hasFontClassName
          ? undefined
          : typography?.letterSpacing,
      }),
      ...extraCssVars,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- every value read here comes from `stylesProp`
    [stylesProp],
  );

  const bodyContainerClassName = BODY_CONTAINER_CLASS_NAMES[content.type];

  /* Scoped to MCP App content so a theme change does not rebuild the body of any other content type. */
  const activeMcpAppHostContext =
    content.type === AttachmentContentType.McpApp
      ? mcpAppHostContext
      : undefined;

  const renderedContent = useMemo(() => {
    switch (content.type) {
      case AttachmentContentType.PlainText:
        return (
          <pre
            className={mergeClasses(
              'wrap-break-word whitespace-pre-wrap',
              styles.body,
              typography?.fontClassName,
            )}
          >
            {content.text}
          </pre>
        );
      case AttachmentContentType.Image:
        return (
          <ImageContent
            url={content.url}
            fileName={fileName}
            loadErrorLabel={loadErrorLabel}
          />
        );
      case AttachmentContentType.Audio:
        return (
          <audio
            controls
            controlsList="nodownload"
            src={content.url}
            aria-label={fileName ?? 'Audio attachment'}
            className="w-full max-w-sm"
            preload="metadata"
          >
            {content.mimeType && (
              <source src={content.url} type={content.mimeType} />
            )}
          </audio>
        );
      case AttachmentContentType.Markdown:
        return (
          <div className="p-4">
            <MarkdownRenderer
              content={content.text}
              isStreaming={false}
              codeBlockTheme={codeBlockTheme}
              codeBlockCopyLabel={codeBlockCopyLabel}
              codeBlockCopiedLabel={codeBlockCopiedLabel}
              codeBlockDownloadLabel={codeBlockDownloadLabel}
              tableScrollRegionAriaLabel={tableScrollRegionAriaLabel}
              mathScrollRegionAriaLabel={mathScrollRegionAriaLabel}
              classNames={DEFAULT_MARKDOWN_CLASS_NAMES}
            />
          </div>
        );
      case AttachmentContentType.MarkdownTable:
        return (
          <MarkdownRenderer
            content={content.text}
            isStreaming={false}
            codeBlockTheme={codeBlockTheme}
            codeBlockCopyLabel={codeBlockCopyLabel}
            codeBlockCopiedLabel={codeBlockCopiedLabel}
            codeBlockDownloadLabel={codeBlockDownloadLabel}
            tableScrollRegionAriaLabel={tableScrollRegionAriaLabel}
            mathScrollRegionAriaLabel={mathScrollRegionAriaLabel}
            containerClassName="flex h-full min-h-0 flex-col"
            classNames={{
              ...DEFAULT_MARKDOWN_CLASS_NAMES,
              tableWrapper: 'my-0 max-h-full',
              tableScrollContainer: 'max-h-full',
            }}
            tableActionLabels={{
              copyLabel: tableCopyLabel,
              copiedLabel: tableCopiedLabel,
              downloadCsvLabel: tableDownloadCsvLabel,
            }}
            tableDownloadFilename={tableDownloadFilename}
          />
        );
      case AttachmentContentType.Json: {
        // A host `jsonClassName` alone also reaches the keys, which then inherit it.
        const jsonLabelTypography =
          typography?.jsonLabelClassName ??
          (typography?.jsonClassName ? undefined : 'dial-code-semi-text');
        return (
          <div dir="ltr" className="h-full overflow-auto">
            <div
              className={mergeClasses(
                'm-3 overflow-auto rounded-md border',
                styles.jsonWrapper,
              )}
            >
              <JsonView
                data={content.value as object}
                style={{
                  container: mergeClasses(
                    'whitespace-pre-wrap wrap-break-word p-2',
                    typography?.jsonClassName ?? 'dial-code-text',
                  ),
                  basicChildStyle: defaultStyles.basicChildStyle,
                  childFieldsContainer: 'm-0 ps-3',
                  label: mergeClasses(
                    'me-1',
                    jsonLabelTypography,
                    styles.jsonLabel,
                  ),
                  clickableLabel: mergeClasses(
                    'me-1 cursor-pointer hover:underline',
                    jsonLabelTypography,
                    styles.jsonClickableLabel,
                  ),
                  nullValue: mergeClasses('italic', styles.jsonNullValue),
                  undefinedValue: mergeClasses('italic', styles.jsonNullValue),
                  stringValue: styles.jsonStringValue,
                  booleanValue: styles.jsonBooleanValue,
                  numberValue: styles.jsonNumberValue,
                  otherValue: mergeClasses('italic', styles.jsonNullValue),
                  punctuation: mergeClasses('me-1', styles.jsonPunctuation),
                  collapseIcon: mergeClasses(
                    'me-1 cursor-pointer select-none transition-colors',
                    styles.jsonCollapseIcon,
                  ),
                  expandIcon: mergeClasses(
                    'me-1 cursor-pointer select-none transition-colors',
                    styles.jsonExpandIcon,
                  ),
                  collapsedContent: mergeClasses(
                    typography?.jsonCollapsedClassName ?? 'dial-caption-text',
                    'me-1 cursor-pointer rounded px-1',
                    styles.jsonCollapsedContent,
                  ),
                }}
              />
            </div>
          </div>
        );
      }
      case AttachmentContentType.Code:
        return (
          <CodeContent
            content={content}
            codeBlockTheme={codeBlockTheme}
            codeClassName={typography?.codeClassName}
            errorLabelClassName={typography?.errorMessageClassName}
            labels={{
              loadingLabel: codeContentLoadingLabel,
              errorLabel: codeContentErrorLabel,
              retryLabel: codeContentRetryLabel,
            }}
          />
        );
      case AttachmentContentType.Html:
        return (
          <HtmlContent
            content={content}
            labels={{
              htmlFrameBlockedLabel,
              htmlOpenInNewTabLabel,
              loadingLabel,
            }}
            isSourceView={isHtmlSourceView}
            title={fileName}
            codeBlockTheme={codeBlockTheme}
            codeClassName={typography?.codeClassName}
          />
        );
      case AttachmentContentType.Pdf:
        return (
          <LazyContentBoundary
            key={`${content.url}#${pdfReloadKey}`}
            retryKey={pdfRetryKey}
            onRetry={handleRetryPdf}
            hasExternalStatus
            onError={handlePdfViewerError}
            errorLabelClassName={typography?.errorMessageClassName}
            labels={{
              errorLabel: pdfContentErrorLabel,
              retryLabel: pdfContentRetryLabel,
            }}
          >
            <PdfContent
              fileName={fileName}
              url={content.url}
              highlights={content.highlights ?? []}
              selectedHighlightId={content.selectedHighlightId}
              selectedPageNumber={content.page}
              loadPdf={loadPdf}
              onLoadError={handlePdfLoadError}
              onPendingChange={handlePdfPendingChange}
              onPreparationError={handlePdfViewerError}
              hideHeader={hidePdfToolbar}
              configurePdfWorker={configurePdfWorker}
              errorLabelClassName={typography?.errorMessageClassName}
              labels={{
                thumbnailsLabel: pdfThumbnailsLabel,
                showThumbnailsLabel: pdfShowThumbnailsLabel,
                hideThumbnailsLabel: pdfHideThumbnailsLabel,
                pageNumberLabel: pdfPageNumberLabel,
                errorLabel: pdfContentErrorLabel,
                retryLabel: pdfContentRetryLabel,
              }}
            />
          </LazyContentBoundary>
        );
      case AttachmentContentType.Ooxml:
        return (
          <OoxmlContent
            content={content}
            fileName={fileName}
            loadErrorLabel={loadErrorLabel}
            formulaLabel={xlsxFormulaLabel}
            formulaLabelClassName={
              typography?.xlsxFormulaLabelClassName ?? 'dial-italic-text'
            }
            formulaValueClassName={
              typography?.xlsxFormulaValueClassName ?? 'dial-code-text'
            }
            highlightsLabel={ooxmlHighlightsLabel}
            highlightNavigatedLabel={ooxmlHighlightNavigatedLabel}
            loadingLabel={loadingLabel}
          />
        );
      case AttachmentContentType.Visualizer:
      case AttachmentContentType.GroupedVisualizer:
        return (
          <VisualizerCanvasRenderer
            content={content}
            errorLabel={visualizerErrorLabel}
            onSendMessage={onVisualizerSendMessage}
          />
        );
      case AttachmentContentType.McpApp:
        return (
          <LazyContentBoundary
            retryKey={mcpAppRetryKey}
            onRetry={handleRetryMcpApp}
            errorLabelClassName={typography?.errorMessageClassName}
            labels={{
              loadingLabel,
              errorLabel: loadErrorLabel,
              retryLabel: loadErrorRetryLabel,
            }}
          >
            <McpAppCanvasRenderer
              content={content}
              loadingLabel={loadingLabel}
              onAppInfo={onAppInfo}
              hostContext={activeMcpAppHostContext}
            />
          </LazyContentBoundary>
        );
      case AttachmentContentType.Unsupported:
        return (
          <p className={mergeClasses('text-center', styles.statusLabel)}>
            {unsupportedLabel}
          </p>
        );
      case AttachmentContentType.Error: {
        const isForbidden = content.errorType === AttachmentErrorType.Forbidden;
        return (
          <div className="flex flex-col items-center gap-2">
            {isForbidden ? (
              <IconLock
                size={60}
                stroke={DIAL_KIT_ICON_STROKE}
                className={styles.errorIcon}
              />
            ) : (
              <IconAlertTriangle
                size={60}
                stroke={DIAL_KIT_ICON_STROKE}
                className={styles.errorIcon}
              />
            )}
            <p className={mergeClasses('text-center', styles.statusLabel)}>
              {isForbidden ? forbiddenErrorLabel : loadErrorLabel}
            </p>
            {!isForbidden && onRetry != null && (
              <GhostButton label={loadErrorRetryLabel} onClick={onRetry} />
            )}
          </div>
        );
      }
    }
  }, [
    content,
    typography?.fontClassName,
    typography?.jsonClassName,
    typography?.jsonLabelClassName,
    typography?.xlsxFormulaLabelClassName,
    typography?.xlsxFormulaValueClassName,
    typography?.codeClassName,
    typography?.jsonCollapsedClassName,
    typography?.errorMessageClassName,
    fileName,
    codeBlockTheme,
    unsupportedLabel,
    loadErrorLabel,
    loadErrorRetryLabel,
    forbiddenErrorLabel,
    visualizerErrorLabel,
    onVisualizerSendMessage,
    htmlFrameBlockedLabel,
    htmlOpenInNewTabLabel,
    isHtmlSourceView,
    tableDownloadFilename,
    loadPdf,
    hidePdfToolbar,
    configurePdfWorker,
    onAppInfo,
    activeMcpAppHostContext,
    onRetry,
    pdfThumbnailsLabel,
    pdfShowThumbnailsLabel,
    pdfHideThumbnailsLabel,
    pdfPageNumberLabel,
    pdfContentErrorLabel,
    pdfContentRetryLabel,
    xlsxFormulaLabel,
    codeContentLoadingLabel,
    codeContentErrorLabel,
    codeContentRetryLabel,
    PdfContent,
    McpAppCanvasRenderer,
    mcpAppRetryKey,
    handleRetryMcpApp,
    pdfRetryKey,
    handleRetryPdf,
    pdfReloadKey,
    handlePdfLoadError,
    handlePdfPendingChange,
    handlePdfViewerError,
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
  ]);

  const {
    showSkeleton,
    showPlaceholder,
    placeholderClassName,
    showContent,
    contentClassName,
  } = useSkeletonTiming(isLoading || isPdfViewerPending, { crossfade: true });
  /* While the request runs, `content` is still the previous attachment, so the shape comes from the type being loaded. */
  const skeletonKind = useHeldSkeletonKind(
    getCanvasSkeletonKind(isLoading ? loadingContentType : content.type),
    showPlaceholder,
    isLoading,
  );
  /* A PDF viewer has to mount to load and prepare, so it renders, hidden, under its skeleton. */
  const isContentMounted = !isLoading && (showContent || pdfViewerKey != null);
  const skeletonLabel =
    skeletonKind === CanvasSkeletonKind.Document
      ? pdfContentLoadingLabel
      : loadingLabel;
  let announcement = '';
  if (hasPdfViewerFailed) {
    announcement = pdfContentErrorLabel;
  } else if (showSkeleton) {
    announcement = skeletonLabel;
  }

  return (
    /*
     * The slot that holds the skeleton and the content: padding-free, so the
     * leaving skeleton lies exactly over the content. Every renderer reads
     * `--ac-*` vars (status, error, JSON, code, MCP App), and `buildCssVars`
     * drops unset fields, so the slot carries them for all types.
     */
    <div style={cssVars} className="relative h-full">
      {showPlaceholder && (
        <CanvasLoadingSkeleton
          kind={skeletonKind}
          className={mergeClasses('absolute inset-0', placeholderClassName)}
        />
      )}
      {isContentMounted && (
        <div
          className={mergeClasses(
            bodyContainerClassName,
            bodyClassName,
            showContent ? contentClassName : 'invisible',
          )}
        >
          {renderedContent}
        </div>
      )}
      {/*
       * Mounted with the body, before its text, and outside the hidden
       * wrapper: the loading label is set only once the skeleton is drawn, so
       * a fast load announces nothing, and a failed PDF viewer is announced
       * as it fails, while the retry state still waits under the skeleton.
       */}
      <LiveRegion visuallyHidden>{announcement}</LiveRegion>
    </div>
  );
};

/** Content-only renderer for attachment previews (text, image, audio, PDF, markdown, JSON, code, HTML, visualizer). Shared by the sidebar `AttachmentCanvas` and any host that mounts the preview inline elsewhere. */
export const AttachmentCanvasBody = memo(AttachmentCanvasBodyBase);
