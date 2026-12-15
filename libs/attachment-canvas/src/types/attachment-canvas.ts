/** The type of content the canvas can display. */
export enum AttachmentContentType {
  PlainText = 'plain_text',
  Image = 'image',
  Audio = 'audio',
  Markdown = 'markdown',
  MarkdownTable = 'markdown_table',
  Json = 'json',
  Pdf = 'pdf',
  Ooxml = 'ooxml',
  Code = 'code',
  Html = 'html',
  Visualizer = 'visualizer',
  GroupedVisualizer = 'grouped_visualizer',
  McpApp = 'mcp_app',
  Unsupported = 'unsupported',
  Error = 'error',
}

/** Supported document formats rendered by the installed `@silurus/ooxml` runtime. */
export enum OoxmlFileType {
  Docx = 'docx',
  Xlsx = 'xlsx',
  Pptx = 'pptx',
  Csv = 'csv',
}

/** Discriminates the Office highlight location descriptors an `OoxmlCanvasContent` can carry. */
export enum OoxmlHighlightKind {
  /** A character range inside a DOCX story, addressed by story name and source-tree path. */
  DocxTextRange = 'docxTextRange',
  /** A character range inside a single PPTX shape on one slide. */
  PptxTextRange = 'pptxTextRange',
  /** A complete DOCX table row identified by its cell text. */
  DocxTableRow = 'docxTableRow',
  /** A complete PPTX table row identified by its cell text on one slide. */
  PptxTableRow = 'pptxTableRow',
  /** One cell, or a contiguous same-row cell range, on a named XLSX sheet. */
  XlsxCellRange = 'xlsxCellRange',
}

/** The kind of failure that produced an `ErrorCanvasContent`. */
export enum AttachmentErrorType {
  /** The file failed to load (network error or a non-`403` non-OK response). */
  LoadFailed = 'load_failed',
  /** The file request failed with HTTP `403` — the user lacks permission to access it. */
  Forbidden = 'forbidden',
}

/**
 * Outcome of one `OoxmlHighlightSurface.navigate` call.
 *
 * Declared here rather than alongside `OoxmlHighlightSurface` in
 * `utils/ooxml-highlight-surfaces.ts` so `OoxmlContent.tsx` can compare
 * against it as a real value without a static import pulling that
 * dynamically-loaded module into the eager entry closure — see
 * `tests/package-boundary/bundle-budgets.spec.ts`.
 */
export enum OoxmlNavigationOutcome {
  /** A scroll (or page/slide/sheet change) was applied for this location. */
  Navigated = 'navigated',
  /** A newer `navigate` call started before this one could apply its scroll, or the surface was disposed meanwhile. */
  Superseded = 'superseded',
  /** The location could not be resolved to a page, slide, sheet, or cell at all. */
  Unresolved = 'unresolved',
}

/** Shape of the placeholder the canvas body draws while its content loads. */
export enum CanvasSkeletonKind {
  /** A document page: a centered title over paragraphs (PDF). */
  Document = 'document',
  /** Lines of text, for text, code, data and document content. */
  Text = 'text',
  /** One block filling the body, for images and visualizers. */
  Media = 'media',
}

/** Outcome of loading the HTML text of an inline HTML preview. */
export enum HtmlLoadStatus {
  /** The text is being loaded. */
  Loading = 'loading',
  /** The text is loaded and ready to render. */
  Ready = 'ready',
  /** The host has no text for the attachment, so it should not be previewed inline. */
  Unavailable = 'unavailable',
  /** Loading the text failed. */
  Error = 'error',
}
