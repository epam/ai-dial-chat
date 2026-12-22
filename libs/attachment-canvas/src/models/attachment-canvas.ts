import type {
  CodeBlockTheme,
  CustomVisualizerDataLayout,
  GroupedAttachmentItem,
} from '@epam/ai-dial-chat-shared';
import type { SidebarPanelStyles } from '@epam/ai-dial-sidebar';
import type { InputHighlightData } from '@epam/pdf-highlighter-kit';
import type { McpUiHostContext } from '@modelcontextprotocol/ext-apps/app-bridge';
import type {
  CallToolResult,
  Implementation,
} from '@modelcontextprotocol/sdk/types.js';
import type { CSSProperties, ReactNode } from 'react';
import {
  AttachmentContentType,
  AttachmentErrorType,
  OoxmlFileType,
  OoxmlHighlightKind,
} from '../types/attachment-canvas';

/** Content payload for plain-text attachments. */
export interface PlainTextCanvasContent {
  /** Discriminates the content type to select the correct renderer. */
  type: AttachmentContentType.PlainText;
  /** The raw text to display. */
  text: string;
}

/** Content payload for image attachments. */
export interface ImageCanvasContent {
  /** Discriminates the content type to select the correct renderer. */
  type: AttachmentContentType.Image;
  /** URL of the image to display (object URL or resolved download URL). */
  url: string;
}

/** Content payload for Markdown file attachments. */
export interface MarkdownCanvasContent {
  /** Discriminates the content type to select the correct renderer. */
  type: AttachmentContentType.Markdown;
  /** Raw Markdown string to render. */
  text: string;
}

/** Content payload for a Markdown table opened standalone (e.g. via a table's "open in canvas" action). */
export interface MarkdownTableCanvasContent {
  /** Discriminates the content type to select the correct renderer. */
  type: AttachmentContentType.MarkdownTable;
  /** The table serialized back to Markdown syntax. */
  text: string;
}

/** Content payload for JSON file attachments. */
export interface JsonCanvasContent {
  /** Discriminates the content type to select the correct renderer. */
  type: AttachmentContentType.Json;
  /** Already-parsed JSON value. The lib never calls JSON.parse. */
  value: unknown;
}

/** Content payload for PDF file attachments. */
export interface PdfCanvasContent {
  /** Discriminates the content type to select the correct renderer. */
  type: AttachmentContentType.Pdf;
  /** Resolved download URL or object URL for the PDF file. */
  url: string;
  /** Highlight regions to render over the PDF pages. */
  highlights?: InputHighlightData[];
  /** ID of the highlight to scroll to and select on initial load. */
  selectedHighlightId?: string;
  /** 1-based page to navigate to on initial load, independent of highlight geometry. */
  page?: number;
}

/** A cited character range inside a DOCX story, addressed by story name and source-tree path. */
export interface OoxmlDocxHighlightLocation {
  /** Discriminates this location within `OoxmlHighlightLocation`. */
  kind: OoxmlHighlightKind.DocxTextRange;
  /** Name of the DOCX story the range lives in, as an opaque string (only `'body'` is confirmed upstream). */
  story: string;
  /** Source-tree element indices identifying the paragraph, matched element-wise. */
  path: number[];
  /** Inclusive start character offset within the story's matched text. */
  start: number;
  /** Exclusive end character offset — the wire's `end`, already exclusive, copied through unchanged. */
  endExclusive: number;
  /** The cited text, compared against the text resolved over `[start, endExclusive)`. */
  text: string;
}

/** A cited character range inside a single shape on one PPTX slide. */
export interface OoxmlPptxHighlightLocation {
  /** Discriminates this location within `OoxmlHighlightLocation`. */
  kind: OoxmlHighlightKind.PptxTextRange;
  /** 1-based slide number. */
  slide: number;
  /** Shape identifier, compared as a string against the run's own `shapeId`. */
  shapeId: string;
  /** Inclusive start character offset within the shape's matched text. */
  start: number;
  /** Exclusive end character offset — the wire's `end`, already exclusive, copied through unchanged. */
  endExclusive: number;
  /** The cited text, compared against the text resolved over `[start, endExclusive)`. */
  text: string;
}

/** A complete table row in the DOCX body, matched by cell text. */
export interface OoxmlDocxTableRowLocation {
  /** Location kind. */
  kind: OoxmlHighlightKind.DocxTableRow;
  /** Plain text of each cell, in column order. */
  cells: string[];
  /** 1-based matching row in document order. */
  occurrence: number;
}

/** A complete table row on one PPTX slide, matched by cell text. */
export interface OoxmlPptxTableRowLocation {
  /** Location kind. */
  kind: OoxmlHighlightKind.PptxTableRow;
  /** Plain text of each cell, in column order. */
  cells: string[];
  /** 1-based matching row on the specified slide. */
  occurrence: number;
  /** 1-based slide number. */
  slide: number;
}

/** A 1-based cell address, matching `@silurus/ooxml`'s own `CellAddress`. */
export interface OoxmlCellAddress {
  /** 1-based row number. */
  row: number;
  /** 1-based column number. */
  col: number;
}

/** A cited cell, or contiguous same-row cell range, on a named XLSX sheet. */
export interface OoxmlXlsxHighlightLocation {
  /** Discriminates this location within `OoxmlHighlightLocation`. */
  kind: OoxmlHighlightKind.XlsxCellRange;
  /** Sheet name, matched exactly against the workbook's own sheet names. */
  sheet: string;
  /** First cell of the range. 1-based, passed to the viewer unconverted. */
  start: OoxmlCellAddress;
  /** Last cell of the range, on the same row as `start`. Omitted for a single cell. */
  end?: OoxmlCellAddress;
}

/** A cited location inside an Office document, in document coordinates. */
export type OoxmlHighlightLocation =
  | OoxmlDocxHighlightLocation
  | OoxmlPptxHighlightLocation
  | OoxmlDocxTableRowLocation
  | OoxmlPptxTableRowLocation
  | OoxmlXlsxHighlightLocation;

/** One citation's highlight: the locations it resolved to, under a stable id. */
export interface OoxmlHighlight {
  /** Stable id, used to mark exactly one highlight selected. */
  id: string;
  /** One or more locations — a single citation may carry several selectors. */
  locations: OoxmlHighlightLocation[];
}

/** Content payload for OOXML document and CSV spreadsheet attachments. */
export interface OoxmlCanvasContent {
  /** Discriminates the content type to select the correct renderer. */
  type: AttachmentContentType.Ooxml;
  /** Resolved download URL or object URL for the source file. */
  url: string;
  /** The document format used to select and configure the format-specific renderer. */
  format: OoxmlFileType;
  /** Cited locations to draw over the document. Omitted, never `[]`, when there is nothing to highlight. */
  highlights?: OoxmlHighlight[];
  /** Id of the highlight to navigate to and emphasise. Omitted when the clicked citation resolved to no location. */
  selectedHighlightId?: string;
}

/** Content payload for audio file attachments. */
export interface AudioCanvasContent {
  /** Discriminates the content type to select the correct renderer. */
  type: AttachmentContentType.Audio;
  /** Playback URL — object URL or resolved remote URL. */
  url: string;
  /** MIME type forwarded to the `<audio>` element (e.g. `audio/webm`). */
  mimeType?: string;
}

/** Content payload for syntax-highlighted source-code or text file attachments. */
export interface CodeCanvasContent {
  /** Discriminates the content type to select the correct renderer. */
  type: AttachmentContentType.Code;
  /** The raw source text to display. */
  text: string;
  /** `react-syntax-highlighter` language identifier (e.g. `'typescript'`). `undefined` renders plain monospace. */
  language?: string;
}

/** Content payload for HTML file attachments or external HTML URL sources. */
export interface HtmlCanvasContent {
  /** Discriminates the content type to select the correct renderer. */
  type: AttachmentContentType.Html;
  /** Full HTML text rendered via `srcdoc` in a sandboxed iframe. Populated only when no `url` is available (local, non-downloadable file attachments); when `url` is set, "View source" instead calls `resolveSourceText`. */
  srcdoc?: string;
  /** URL rendered via `src` in a sandboxed iframe when `srcdoc` is absent, or in preference to `srcdoc` when `isSameOriginUrl` is set. Also used as the download-button/"Open in new tab" target. */
  url?: string;
  /** True when `url`'s origin matches the embedding document's own origin. Forces the iframe sandbox to omit `allow-same-origin` — granting it would let a same-origin framed document reach this page's own cookies/storage — and makes `src` take precedence over `srcdoc`; also skips the `contentDocument` block-detection check, since the iframe is intentionally opaque-origin either way. */
  isSameOriginUrl?: boolean;
  /** Lazily fetches the full HTML source text for the "View source" toggle. Used instead of an eagerly-populated `srcdoc` when `url` is set; absent when `srcdoc` is already populated. */
  resolveSourceText?: () => Promise<string>;
  /** Host-served bootstrap document used to render `srcdoc` without inheriting the embedding page's CSP. When set alongside `srcdoc`, the iframe loads this URL via `src` (still `sandbox="allow-scripts"`) and posts `{ type: HTML_PREVIEW_FRAME_RENDER_MESSAGE, html: srcdoc }` to it once loaded, so the HTML renders under that response's own policy. Ignored when `srcdoc` is absent or `isSameOriginUrl` selects `url`. */
  srcdocHostUrl?: string;
}

/** Content payload for a custom-visualizer attachment rendered inside a sandboxed iframe. */
export interface VisualizerCanvasContent {
  /** Discriminates the content type to select the correct renderer. */
  type: AttachmentContentType.Visualizer;
  /** Iframe `src`, resolved from the matching registry entry's `url`. */
  url: string;
  /** The attachment's own MIME type (not the registry entry's raw, possibly comma-separated, `contentType`). */
  mimeType: string;
  /** Opaque attachment payload consumed by the visualizer. */
  data: unknown;
  /** Presentation layout hints (`themeId`, `width`, `height`, `mobileHeight`). */
  layout: CustomVisualizerDataLayout;
  /** postMessage protocol namespace — MUST equal the registry entry's `title`, or the iframe never receives data. */
  visualizerName: string;
  /** Milliseconds to wait for a `send()` request's response before rejecting. From the registry entry; does NOT bound the handshake. */
  requestTimeout?: number;
}

/** Content payload for an application-scoped grouped visualizer: every attachment a message's visualizer claims, rendered together inside one sandboxed iframe. */
export interface GroupedVisualizerCanvasContent {
  /** Discriminates the content type to select the correct renderer. */
  type: AttachmentContentType.GroupedVisualizer;
  /** Iframe `src`, resolved from the matching registry entry's `url`. */
  url: string;
  /** One item per claimed attachment, in the message's attachment order. Each `url` is absolute, resolved by the host. */
  attachments: GroupedAttachmentItem[];
  /** Presentation layout hints (`themeId`, `width`, `height`, `mobileHeight`) shared by every item. */
  layout: CustomVisualizerDataLayout;
  /** postMessage protocol namespace — MUST equal the registry entry's `title`, or the iframe never receives data. */
  visualizerName: string;
  /** Milliseconds to wait for a `send()` request's response before rejecting. From the registry entry; does NOT bound the handshake. */
  requestTimeout?: number;
}

/** Display mode an MCP App can ask the host to switch to via `ui/request-display-mode` — the MCP UI protocol's `inline`/`fullscreen`/`pip` union. */
export type McpAppDisplayMode = NonNullable<McpUiHostContext['displayMode']>;

/** Content payload for an MCP App's `ui://` resource, rendered in a sandboxed iframe via an isolated-origin sandbox proxy. */
export interface McpAppCanvasContent {
  /** Discriminates the content type to select the correct renderer. */
  type: AttachmentContentType.McpApp;
  /** HTML body of the tool's `ui://` resource, fetched by the app layer — never fetched by this lib. */
  html: string;
  /** Isolated-origin URL of the MCP Apps sandbox-proxy page, resolved by the app layer from its own config. */
  sandboxUrl: string;
  /** Arguments of the original tool call that produced this resource, passed to the mounted app so it renders that invocation immediately instead of an empty initial state. */
  toolInput?: Record<string, unknown>;
  /** Result of the original tool call that produced this resource, passed to the mounted app so it renders that invocation immediately instead of an empty initial state. */
  toolResult?: CallToolResult;
  /** UI context delivered to the View during the `ui/initialize` handshake; built by the app layer from the active theme, locale, and CSS design tokens. */
  hostContext?: McpUiHostContext;
  /** Host identity (`name`/`version`) delivered during the `ui/initialize` handshake. Defaults to a generic `'MCP-UI Host'` identity when omitted. */
  hostInfo?: Implementation;
  /** Forwards a `tools/call` request issued by the mounted app to the owning MCP session via the app layer. */
  onToolCall: (name: string, args: unknown) => Promise<CallToolResult>;
  /** Handles the mounted app's `ui/open-link` request. Return `false` when the URL must not be opened — the app then receives an error result. When omitted, the renderer itself opens http(s) URLs in a new browser tab (other schemes are rejected). */
  onOpenLink?: (url: string) => boolean | void;
  /** Handles the mounted app's `ui/request-display-mode` request. Returns the mode actually applied, which may differ from the requested one; returning `undefined` (or omitting the callback) answers the app with the current mode. */
  onRequestDisplayMode?: (mode: McpAppDisplayMode) => McpAppDisplayMode | void;
  /** Re-fetches the resource and re-resolves the tool result from scratch, bypassing any cache the app layer keeps. Shows a reload action in the canvas header when provided; omit to hide it. */
  onReload?: () => void;
}

/** Content payload for attachments whose format cannot be previewed. */
export interface UnsupportedCanvasContent {
  /** Discriminates the content type to select the correct renderer. */
  type: AttachmentContentType.Unsupported;
  /** Remote URL used to download the file even though it cannot be previewed. */
  url?: string;
}

/** Content payload for attachments whose file failed to load or that the user cannot access. */
export interface ErrorCanvasContent {
  /** Discriminates the content type to select the correct renderer. */
  type: AttachmentContentType.Error;
  /** The kind of failure that occurred. */
  errorType: AttachmentErrorType;
  /** Remote URL of the file, if known. Ignored for download purposes when `errorType` is `Forbidden`. */
  url?: string;
  /** Overrides the default `loadErrorLabel`/`forbiddenErrorLabel` message, for callers whose failed content isn't a generic "file" (e.g. an MCP App). */
  label?: string;
}

/** The content payload passed to AttachmentCanvas. */
export type AttachmentCanvasContent =
  | PlainTextCanvasContent
  | ImageCanvasContent
  | AudioCanvasContent
  | MarkdownCanvasContent
  | MarkdownTableCanvasContent
  | JsonCanvasContent
  | PdfCanvasContent
  | OoxmlCanvasContent
  | CodeCanvasContent
  | HtmlCanvasContent
  | VisualizerCanvasContent
  | GroupedVisualizerCanvasContent
  | McpAppCanvasContent
  | UnsupportedCanvasContent
  | ErrorCanvasContent;

/** Themeable color overrides for the AttachmentCanvas content body. */
export interface AttachmentCanvasColors {
  /** Primary text color for the content body. */
  text?: string;
  /** Status/summary line, lazy-load retry message and MCP App error detail text color. Defaults to `--text-secondary`. */
  statusText?: string;
  /** Error icon color, including the MCP App load-error icon. Defaults to `--text-error`. */
  errorIcon?: string;
  /** "Open in new tab" link color in the blocked-iframe panel. Defaults to `--text-accent`. */
  openInNewTabText?: string;
  /** Border color of the JSON viewer wrapper. Defaults to `--stroke-secondary`. */
  jsonBorder?: string;
  /** Background color of the JSON viewer wrapper. Defaults to `--bg-layer-base`. */
  jsonBackground?: string;
  /** JSON key/label color. Defaults to `--text-primary`. */
  jsonLabel?: string;
  /** JSON expandable key/label color. Defaults to `--text-primary`. */
  jsonClickableLabel?: string;
  /** JSON punctuation (braces, commas, colons) color. Defaults to `--text-secondary`. */
  jsonPunctuation?: string;
  /** JSON string-literal color. Defaults to `--text-success`. */
  jsonString?: string;
  /** JSON number-literal color. Defaults to `--text-accent`. */
  jsonNumber?: string;
  /** JSON boolean-literal color. Defaults to `--text-warning`. */
  jsonBoolean?: string;
  /** JSON `null`-literal color. Defaults to `--text-secondary`. */
  jsonNull?: string;
  /** Expand/collapse triangle color. Defaults to `--text-secondary`. */
  jsonToggleIcon?: string;
  /** Expand/collapse triangle color on hover. Defaults to `--text-primary`. */
  jsonToggleIconHover?: string;
  /** Background color of the OOXML/CSV viewer surface and its loading/error overlay. Defaults to `--bg-layer-raised`. */
  ooxmlBackground?: string;
  /** Border color of the XLSX formula panel and value field. Defaults to `--stroke-secondary`. */
  ooxmlFormulaBorder?: string;
  /** Background color of the XLSX formula value field. Defaults to `--bg-layer-base`. */
  ooxmlFormulaBackground?: string;
  /** Text color of the XLSX formula panel. Defaults to `--text-primary`. */
  ooxmlFormulaText?: string;
  /** Border color of a cited-location highlight rectangle. Defaults to `--stroke-accent`. */
  ooxmlHighlightBorder?: string;
  /** Fill color of a cited-location highlight rectangle. Defaults to `transparent`, so the cited text keeps its own contrast. */
  ooxmlHighlightBackground?: string;
  /** Text color of the collapsed-content ellipsis. Defaults to `--text-secondary`. */
  jsonCollapsedText?: string;
  /** Background color of the collapsed-content ellipsis. Defaults to `--bg-layer-raised`. */
  jsonCollapsedBackground?: string;
  /** Divider color between the file name and the MCP App name in the panel title. Defaults to `--text-secondary`. */
  mcpAppDividerColor?: string;
  /** MCP App version text color in the panel title. Defaults to `--text-secondary`. */
  mcpAppVersionColor?: string;
  /** Panel header border color when a host adds a border through `panelStyles.headerClassName`. Defaults to `--stroke-tertiary`. */
  headerBorder?: string;
  /** Focus outline color of the XLSX formula value field. Defaults to `--stroke-focus`. */
  focusOutline?: string;
  /** Background color of the code viewer. Defaults to `--bg-layer-raised`, or `--bg-layer-base` on a light syntax theme. */
  codeBackground?: string;
  /** Background color of the overlay shown while an MCP App loads. Defaults to `--bg-layer-sunken`. */
  mcpAppLoadingBackground?: string;
  /** Text color of the MCP App loading and error message. Defaults to `--text-primary`. */
  mcpAppStatusText?: string;
}

/** Themeable typography overrides for the AttachmentCanvas plain-text content body. */
export interface AttachmentCanvasTypography {
  /** CSS font-family value. */
  fontFamily?: string;
  /** CSS font-size value. */
  fontSize?: string;
  /** CSS font-weight value. */
  fontWeight?: string | number;
  /** CSS line-height value. */
  lineHeight?: string | number;
  /** CSS letter-spacing value. */
  letterSpacing?: string;
  /**
   * A single CSS utility class applied to the content body instead of the
   * individual typography fields above. When set, those fields are ignored.
   */
  fontClassName?: string;
  /** CSS utility class applied to the JSON tree viewer. Defaults to `'dial-code-text'`. */
  jsonClassName?: string;
  /** CSS utility class applied to JSON object keys. Defaults to `'dial-code-semi-text'`; while only `jsonClassName` is set, keys inherit that class instead. */
  jsonLabelClassName?: string;
  /** CSS utility class applied to the decorative XLSX `fx` label. Defaults to `'dial-italic-text'`. */
  xlsxFormulaLabelClassName?: string;
  /** CSS utility class applied to the active XLSX cell content in the formula bar. Defaults to `'dial-code-text'`. */
  xlsxFormulaValueClassName?: string;
  /** CSS utility class applied to the MCP App version text in the panel title. Defaults to `'dial-caption-text'`. */
  mcpAppVersionClassName?: string;
  /** CSS utility class applied to source code (code files and HTML source view). Defaults to `'dial-code-text'`. */
  codeClassName?: string;
  /** CSS utility class applied to a collapsed JSON node's summary. Defaults to `'dial-caption-text'`. */
  jsonCollapsedClassName?: string;
  /** CSS utility class applied to the code/PDF load-error message above Retry. Defaults to `'dial-body-text'`. */
  errorMessageClassName?: string;
}

/** Style override prop for `AttachmentCanvasBody`'s content-rendering area. */
export interface AttachmentCanvasBodyStyles {
  /** Color overrides for the content body, applied as CSS custom properties. */
  colors?: AttachmentCanvasColors;
  /** Typography overrides for the content body. */
  typography?: AttachmentCanvasTypography;
  /** Extra class name(s) merged onto the scrollable content body element. */
  bodyClassName?: string;
  /**
   * Arbitrary CSS custom properties applied inline to the content body.
   * Merged after the typed color/typography vars, so they can override them.
   */
  cssVars?: CSSProperties;
}

/** Combined style override prop for AttachmentCanvas. */
export interface AttachmentCanvasStyles extends AttachmentCanvasBodyStyles {
  /** Extra class name(s) merged onto the panel width wrapper. */
  className?: string;
  /** Style overrides forwarded to the underlying SidebarPanel (panel chrome). */
  panelStyles?: SidebarPanelStyles;
}

/** User-visible strings for the `AttachmentCanvas` component. */
export interface AttachmentCanvasLabels {
  /** Accessible label for the panel region. */
  ariaLabel: string;
  /** Accessible label for the close button. Defaults to `'Close'`. */
  closeLabel?: string;
  /** Accessible label for the panel's drag-to-resize handle. Defaults to `'Resize panel'`. */
  resizeLabel?: string;
  /** Label and tooltip of the button that switches the panel to full width. Defaults to `'Expand to full width'`. */
  fullWidthLabel?: string;
  /** Label and tooltip of the button that returns a full-width panel to its side-panel width. Defaults to `'Exit full width'`. */
  exitFullWidthLabel?: string;
  /** Message shown in the canvas body when the content type is `Unsupported`. Defaults to `'Preview is not supported for this file'`. */
  unsupportedLabel?: string;
  /** Message shown in the canvas body when content type is `Error` with `errorType: LoadFailed`. Defaults to `'Failed to load file'`. */
  loadErrorLabel?: string;
  /** Label of the retry action under an `Error` with `errorType: LoadFailed`, shown when `onRetry` is given. Defaults to `'Retry'`. */
  loadErrorRetryLabel?: string;
  /** Message shown in the canvas body when content type is `Error` with `errorType: Forbidden`. Defaults to `"You don't have permission to access this file"`. */
  forbiddenErrorLabel?: string;
  /** Accessible label for the download button. Defaults to `'Download'`. */
  downloadLabel?: string;
  /** Tooltip and accessible label for the copy-text button in its default state. Defaults to `'Copy text'`. */
  copyTextLabel?: string;
  /** Tooltip and accessible label for the copy-text button after a successful copy. Defaults to `'Copied!'`. */
  copiedTextLabel?: string;
  /** Tooltip and accessible label for the copy-as-markdown button in its default state. Defaults to `'Copy as Markdown'`. */
  copyMarkdownLabel?: string;
  /** Tooltip and accessible label for the copy-as-markdown button after a successful copy. Defaults to `'Copied!'`. */
  copiedMarkdownLabel?: string;
  /** Tooltip and accessible label for the copy-JSON button in its default state. Defaults to `'Copy as JSON'`. */
  copyJsonLabel?: string;
  /** Tooltip and accessible label for the copy-JSON button after a successful copy. Defaults to `'Copied!'`. */
  copiedJsonLabel?: string;
  /** Message shown inside the visualizer canvas when the iframe handshake fails. Defaults to `'Failed to load visualizer'`. */
  visualizerErrorLabel?: string;
  /** Message shown when a URL-sourced iframe is blocked by the page's CSP or X-Frame-Options. Defaults to `'This page cannot be displayed in preview'`. */
  htmlFrameBlockedLabel?: string;
  /** Label for the "Open in new tab" fallback link shown alongside `htmlFrameBlockedLabel`. Defaults to `'Open in new tab'`. */
  htmlOpenInNewTabLabel?: string;
  /** Tooltip and `aria-label` for the toggle button when the rendered view is active (clicking switches to source). Defaults to `'View source'`. */
  htmlViewSourceLabel?: string;
  /** Tooltip and `aria-label` for the toggle button when the source view is active (clicking switches back to rendered). Defaults to `'View rendered'`. */
  htmlViewRenderedLabel?: string;
  /** Tooltip and accessible label for the MCP App reload button. Only shown when content type is `McpApp` and `content.onReload` is provided. Defaults to `'Reload'`. */
  mcpAppReloadLabel?: string;
  /** Accessible name for the PDF viewer's floating thumbnails panel region. Defaults to `'Thumbnails'`. */
  pdfThumbnailsLabel?: string;
  /** Accessible label for the FAB button that opens the PDF thumbnails panel. Defaults to `'Show thumbnails'`. */
  pdfShowThumbnailsLabel?: string;
  /** Accessible label for the FAB button that closes the PDF thumbnails panel. Defaults to `'Hide thumbnails'`. */
  pdfHideThumbnailsLabel?: string;
  /** Accessible label for the current-page number input at the top of the PDF thumbnails panel. Defaults to `'Page number'`. */
  pdfPageNumberLabel?: string;
  /** Announced once the PDF skeleton is drawn; one skeleton spans the content request, the viewer's dynamic import and the host's runtime preparation. Defaults to `'Loading PDF'`. */
  pdfContentLoadingLabel?: string;
  /** Message shown and announced when the PDF viewer's dynamic import or its worker preparation fails. Defaults to `'Failed to load content'`. */
  pdfContentErrorLabel?: string;
  /** Label and accessible name for the retry control shown alongside `pdfContentErrorLabel`. Defaults to `'Retry'`. */
  pdfContentRetryLabel?: string;
  /** Accessible label for the active XLSX cell's formula panel. Defaults to `'Formula'`. */
  xlsxFormulaLabel?: string;
  /** Accessible status text announced while the syntax-highlighter engine's dynamic import is loading. Defaults to `'Loading…'`. */
  codeContentLoadingLabel?: string;
  /** Message shown when the syntax-highlighter engine's dynamic import fails to load. Defaults to `'Failed to load content'`. */
  codeContentErrorLabel?: string;
  /** Label and accessible name for the retry control shown alongside `codeContentErrorLabel`. Defaults to `'Retry'`. */
  codeContentRetryLabel?: string;
  /** Label for the copy action on a Markdown table (copies as Markdown format). */
  tableCopyLabel?: string;
  /** Status announced after a Markdown table has been copied. */
  tableCopiedLabel?: string;
  /** Label for downloading a Markdown table as CSV. */
  tableDownloadCsvLabel?: string;
  /** Accessible label for the copy button on fenced code blocks inside `Markdown`/`MarkdownTable` content. Defaults to `'Copy code'`. */
  codeBlockCopyLabel?: string;
  /** Status announced after a fenced code block inside `Markdown`/`MarkdownTable` content has been copied. Defaults to `'Copied!'`. */
  codeBlockCopiedLabel?: string;
  /** Accessible label for the download button on fenced code blocks inside `Markdown`/`MarkdownTable` content. Defaults to `'Download code'`. */
  codeBlockDownloadLabel?: string;
  /** Accessible label for a table's horizontally scrollable region inside `Markdown`/`MarkdownTable` content. Defaults to `'Scrollable table'`. */
  tableScrollRegionAriaLabel?: string;
  /** Accessible label for a block formula's horizontally scrollable region inside `Markdown`/`MarkdownTable` content. Defaults to `'Scrollable formula'`. */
  mathScrollRegionAriaLabel?: string;
  /** Accessible name for the OOXML citation-highlights overlay region. Defaults to `'Cited locations'`. */
  ooxmlHighlightsLabel?: string;
  /** Status announced once navigation to the selected OOXML citation highlight completes. Defaults to `'Scrolled to the cited location'`. */
  ooxmlHighlightNavigatedLabel?: string;
  /** Announced once the content skeleton is drawn for any type but a PDF, and the accessible name of the HTML, OOXML and MCP App loading spinners. Defaults to `'Loading preview'`. */
  loadingLabel?: string;
}

/** Props for the AttachmentCanvas component. */
export interface AttachmentCanvasProps {
  /** Controls visibility of the side panel. */
  isOpen: boolean;
  /** When `true`, renders a loading placeholder instead of content and hides action buttons. Defaults to `false`. */
  isLoading?: boolean;
  /** Content type being resolved; `Pdf` uses a skeleton while loading. */
  loadingContentType?: AttachmentContentType;
  /** Called when the user activates the built-in close button. */
  onClose: () => void;
  /** Called from the retry action of an `Error` with `errorType: LoadFailed`; the action is hidden when omitted. */
  onRetry?: () => void;
  /** The attachment content to render inside the canvas. */
  content: AttachmentCanvasContent;
  /** File name displayed as the panel title. */
  fileName?: string;
  /** Host-supplied controls rendered in the header before the title. */
  leftActions?: ReactNode;
  /** User-visible strings. */
  labels: AttachmentCanvasLabels;
  /** Called when the user activates the download button. When omitted the download button is hidden. Hidden automatically when content type is `Unsupported`. */
  onDownload?: () => void;
  /** Called when the user activates the copy-text button. When omitted the button is hidden. Only relevant when content type is `PlainText`. */
  onCopyText?: () => void;
  /** Called when the user activates the copy-as-markdown button. When omitted the button is hidden. Only relevant when content type is `Markdown`. */
  onCopyMarkdown?: () => void;
  /** Called when the user activates the copy-JSON button. When omitted the button is hidden. Only relevant when content type is `Json`. */
  onCopyJson?: () => void;
  /** Filename used when downloading a `MarkdownTable`'s content as CSV. Defaults to `'table.csv'`. */
  tableDownloadFilename?: string;
  /** Whether the viewport is in mobile breakpoint — disables drag-to-resize. */
  isMobile?: boolean;
  /** Opt into the bounded inline-end overlay while keeping legacy layout defaults. */
  isBoundedOverlay?: boolean;
  /** Initial panel width in pixels (when resizable). Defaults to `min(maxWidth, 2/3 of viewport width)`. */
  defaultWidth?: number;
  /** Minimum panel width in pixels (when resizable). Defaults to `600`. */
  minWidth?: number;
  /** Maximum panel width in pixels (when resizable). Defaults to `1500`. */
  maxWidth?: number;
  /** Called with the new width in pixels after the user finishes a resize drag. */
  onResizeStop?: (width: number) => void;
  /**
   * Whether the panel fills the remaining width of its flex row instead of its
   * side-panel width. Applies only on desktop — ignored when `isMobile` or
   * `isBoundedOverlay` is set. The host hides its own main content meanwhile.
   * Defaults to `false`.
   */
  isFullWidth?: boolean;
  /** Called when the user activates the full-width toggle. When omitted the toggle is hidden; it is also hidden on mobile and in the bounded overlay. */
  onToggleFullWidth?: () => void;
  /** Style overrides for the content body and the underlying SidebarPanel chrome. */
  styles?: AttachmentCanvasStyles;
  /** Syntax highlight color theme forwarded to MarkdownRenderer code blocks. */
  codeBlockTheme?: CodeBlockTheme;
  /**
   * Fetches a PDF file by URL and returns its bytes as a `Blob`. Used when
   * content type is `Pdf` to load the file before rendering. Defaults to a
   * plain `fetch` if not provided.
   */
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
  /**
   * Live host context for a mounted MCP App. When set it replaces the
   * `McpAppCanvasContent.hostContext` captured when the canvas opened, so
   * a theme or locale change reaches the app without reopening the canvas.
   */
  mcpAppHostContext?: McpUiHostContext;
}

/** User-visible strings for `AttachmentCanvasBody`'s content states. */
export type AttachmentCanvasBodyLabels = Pick<
  AttachmentCanvasLabels,
  | 'unsupportedLabel'
  | 'loadErrorLabel'
  | 'loadErrorRetryLabel'
  | 'forbiddenErrorLabel'
  | 'visualizerErrorLabel'
  | 'htmlFrameBlockedLabel'
  | 'htmlOpenInNewTabLabel'
  | 'pdfThumbnailsLabel'
  | 'pdfShowThumbnailsLabel'
  | 'pdfHideThumbnailsLabel'
  | 'pdfPageNumberLabel'
  | 'pdfContentLoadingLabel'
  | 'pdfContentErrorLabel'
  | 'pdfContentRetryLabel'
  | 'xlsxFormulaLabel'
  | 'codeContentLoadingLabel'
  | 'codeContentErrorLabel'
  | 'codeContentRetryLabel'
  | 'tableCopyLabel'
  | 'tableCopiedLabel'
  | 'tableDownloadCsvLabel'
  | 'codeBlockCopyLabel'
  | 'codeBlockCopiedLabel'
  | 'codeBlockDownloadLabel'
  | 'tableScrollRegionAriaLabel'
  | 'mathScrollRegionAriaLabel'
  | 'ooxmlHighlightsLabel'
  | 'ooxmlHighlightNavigatedLabel'
  | 'loadingLabel'
>;

/** Props for the `AttachmentCanvasBody` component. */
export interface AttachmentCanvasBodyProps {
  /** The attachment content to render. */
  content: AttachmentCanvasContent;
  /** When `true`, renders a loading skeleton instead of content. Defaults to `false`. */
  isLoading?: boolean;
  /** Content type being resolved; it picks the skeleton's shape (a PDF page, a media block for an image or visualizer, text lines otherwise). */
  loadingContentType?: AttachmentContentType;
  /** File name used for image `alt` text and the audio player's accessible label. */
  fileName?: string;
  /**
   * Whether an `Html` content type renders its raw source instead of the
   * sandboxed rendered view. Ignored for every other content type. Defaults
   * to `false`. The host owns this toggle's state since the corresponding
   * toggle button lives outside this component.
   */
  isHtmlSourceView?: boolean;
  /** User-visible strings for content states (unsupported/error/HTML-blocked messages). */
  labels?: AttachmentCanvasBodyLabels;
  /** Style overrides for the content body. */
  styles?: AttachmentCanvasBodyStyles;
  /** Syntax highlight color theme forwarded to MarkdownRenderer/CodeContent code blocks. */
  codeBlockTheme?: CodeBlockTheme;
  /** Filename used when downloading a `MarkdownTable`'s content as CSV. Defaults to `'table.csv'`. Only relevant when content type is `MarkdownTable`. */
  tableDownloadFilename?: string;
  /** Called from the retry action of an `Error` with `errorType: LoadFailed`; the action is hidden when omitted. */
  onRetry?: () => void;
  /** Called once a mounted `McpApp` completes its `ui/initialize` handshake, with its declared name/version. Only relevant when content type is `McpApp`; omitted when the app didn't declare an `appInfo`. */
  onAppInfo?: (appInfo: Implementation) => void;
  /**
   * Fetches a PDF file by URL and returns its bytes as a `Blob`. Used when
   * content type is `Pdf` to load the file before rendering. Defaults to a
   * plain `fetch` if not provided.
   */
  loadPdf?: (url: string) => Promise<Blob>;
  /**
   * Hides the PDF renderer's own title/zoom toolbar row for `Pdf` content —
   * for hosts that render their own header and don't want it duplicated.
   * Ignored for every other content type. Defaults to `false`.
   */
  hidePdfToolbar?: boolean;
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
  /**
   * Live host context for a mounted MCP App. When set it replaces the
   * `McpAppCanvasContent.hostContext` captured when the canvas opened, so
   * a theme or locale change reaches the app without reopening the canvas.
   */
  mcpAppHostContext?: McpUiHostContext;
}
