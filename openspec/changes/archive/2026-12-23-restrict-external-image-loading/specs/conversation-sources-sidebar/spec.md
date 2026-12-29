## MODIFIED Requirements

### Requirement: `ConversationSourcesPanel` renders a global empty state or the source sections

The panel SHALL render either a global empty state or the source/task sections described below, split between an app container and a host-agnostic lib component:

- **App container** — `apps/chat/src/components/ConversationSourcesPanel/ConversationSourcesPanel.tsx` default-exports `memo(ConversationSourcesPanelContainer)`, which accepts no props. It obtains `messages` and `conversationModelId` from `useSourcesSidebarData()` and `isOpen`/`handleClose` from `useSourcesSidebar()`, derives `uploaded`, `generated`, and `sources` through `useConversationSources(isOpen ? messages : lastOpenMessages, attachmentDisplayResolvers)`: a closed panel derives from the messages it last showed open (an empty list, the module-level `EMPTY_MESSAGES`, before the first open), so it slides out with its content instead of flashing the empty state, and its input stays stable while it is closed, so the sources are not recomputed until it opens again unless the image policy changes. It reads `useActiveScheduledTask()` for scheduled-task state, builds the scheduled-task History/Details accordions, resolves every label with `t()`, and renders the lib's `ConversationSourcesPanel`.
- **Lib component** — `libs/source-panel/src/components/ConversationSourcesPanel/ConversationSourcesPanel.tsx` (exported as `ConversationSourcesPanel` from `@epam/ai-dial-source-panel`) receives `isOpen`, `onClose`, `uploaded`, `generated`, `sources`, `onAttachmentClick`, `onSourceClick`, `onDownloadAll`, `isMobile`, `defaultWidth`/`minWidth`/`maxWidth`/`onResizeStop`, `labels`, `styles`, `title`, and `additionalSections`, and renders `<SidebarPanel orientation={SidebarOrientation.Right}>`. It owns the search query (reset to `''` when `isOpen` becomes `false`), filtering, the empty/no-results states, and the sections. It has no i18n, routing, or scheduler knowledge.

For blocked images the container SHALL stop before Canvas or download dispatch and exclude the image from download-all. For all other attachments the container SHALL pass an `onAttachmentClick` that calls `openAttachmentCanvas(attachment)` (from `useOpenAttachmentCanvas`) and, when the canvas opens, closes the sidebar via `handleClose()`; when it does not open, it downloads the attachment through `useAttachmentAction({ resolveDownloadUrl: resolveAttachmentDownloadUrl })`. The lib passes this handler to both `FilesSection` instances.

The container SHALL pass the scheduled-task History and Details accordions as `additionalSections` only when the active conversation is a scheduled-task conversation. The lib SHALL treat the panel as globally empty when `uploaded`, `generated`, and `sources` are all empty AND `additionalSections` is not provided, so a scheduled-task conversation is never globally empty.

When the panel is globally empty:

- The body SHALL render `NoDataContent` from `@epam/ai-dial-ui-kit`, centred horizontally and vertically, with `title={labels.noDataLabel}` and `description={labels.noDataDescription}`. The container passes the sidebar-specific i18n keys `sidebar.sources.emptyTitle` ("No files or sources yet") and `sidebar.sources.emptyDescription` ("Files and sources from this chat will appear here."), not the shared `basic.noData`. No `icon` prop is supplied.
- No search input, download-all button, or section headings SHALL be rendered; the header carries only the close button.

When at least one of `uploaded`, `generated`, or `sources` is non-empty:

- A ui-kit `Search` SHALL render above the body inside a `role="search"` wrapper, with `placeholder` and `aria-label` set to `labels.searchPlaceholder` (`basic.searchPlaceholder`) and `clearLabel` set to `labels.searchClearLabel` (`basic.clearSearch`). When only `additionalSections` is present, the search input is not rendered.
- `rightActions` SHALL contain a `GhostIconButton` with `IconDownload` and `aria-label`/tooltip `labels.downloadAllLabel` (`sidebar.sources.downloadAll`) only when `onDownloadAll` is provided. The container passes `onDownloadAll` only when at least one attachment in `uploaded`/`generated` passes `isDownloadableAttachment` and the host download policy; otherwise the button is not rendered (never shown disabled).
- Activating download-all SHALL call `downloadAttachment(attachment, resolveAttachmentDownloadUrl)` (from `@epam/ai-dial-chat-hooks/attachments`) for every downloadable attachment in `uploaded` and `generated`, staggered `150 ms` apart. Only downloadable DIAL files and inline data enter this queue. External references never enter it or affect primary file eligibility. It is unaffected by scheduled-task section content.

The body SHALL render, in order: `additionalSections` (History, then Details, when present), then the Uploaded Files `FilesSection`, the Generated Files `FilesSection`, and `SourcesSection`. Each of the three file/source sections renders `null` when its own (filtered) list is empty.

Search SHALL filter `uploaded` and `generated` by attachment `name`, and `sources` by `title`, `url`, or `quote`, all case-insensitively. When the query is non-empty and all three filtered lists are empty, the three sections are replaced by `PanelNoResults` with `labels.noResultsLabel` (i18n key `sidebar.sources.noResultsTitle`, "No files or sources found", not the shared `basic.noResults`) and `labels.noResultsDescription` (i18n key `basic.noResultsDescription`) and a polite `role="status"` region announces the same label. `additionalSections` still render above it and are never filtered.

For both states the container SHALL pass:

- `onClose={handleClose}`.
- `labels.ariaLabel` = `t(SidebarI18nKeys.AriaLabel)` (`sidebar.sources.ariaLabel`) and `labels.closeLabel` = `t(ButtonsI18nKeys.Close)` (`buttons.close`).
- `isMobile` from `useIsMobile()`. On mobile the panel is not resizable and takes `w-full` while open. On desktop it is resizable between `312 px` and `usePanelMaxWidth(MIN_CONTENT_AREA_WIDTH)`, starting from the width stored under `StorageKey.ConversationSourcesWidth` (default `360`), and `onResizeStop` writes the new width back.
- `title` per the "Panel header shows the scheduled task's display name" requirement; it does not depend on the empty/non-empty distinction.

#### Scenario: Global empty state when no files exist and no scheduled task is active

- **WHEN** `uploaded`, `generated`, and `sources` are empty AND the active conversation is not a scheduled-task conversation
- **THEN** the body shows centred `NoDataContent` with the `sidebar.sources.emptyTitle` title ("No files or sources yet"), the `sidebar.sources.emptyDescription` description and the default icon
- **AND** no section heading is rendered
- **AND** no search or download-all button is rendered

#### Scenario: Scheduled-task conversation is never shown the global empty state

- **WHEN** the active conversation is a scheduled-task conversation AND `uploaded`, `generated`, and `sources` are all empty
- **THEN** the panel does not render `NoDataContent`
- **AND** the History and Details sections render with their own loading/empty/error states

#### Scenario: Any derived file or source switches the panel to section content

- **WHEN** at least one item is present in `uploaded`, `generated`, or `sources`
- **THEN** the global empty state is not rendered
- **AND** the search input is rendered
- **AND** each non-empty Uploaded Files, Generated Files, or Sources section is rendered

#### Scenario: Download-all button is shown when a downloadable attachment is present

- **WHEN** at least one attachment in `uploaded` or `generated` passes `isDownloadableAttachment` and the host download policy
- **THEN** the download-all button in `rightActions` is rendered and enabled

#### Scenario: Download-all button is hidden when nothing is downloadable

- **WHEN** `uploaded` and `generated` contain no downloadable attachment (or both lists are empty)
- **THEN** the download-all button is not rendered

#### Scenario: Download-all ignores scheduled-task section content

- **WHEN** the active conversation is a scheduled-task conversation with a populated History section but empty `uploaded`/`generated`
- **THEN** the download-all button is not rendered, and no download related to run history or task details can be triggered

#### Scenario: Activating download-all downloads every downloadable attachment

- **WHEN** the user activates download-all while `uploaded` has one downloadable attachment and `generated` has two
- **THEN** the attachment download is triggered once per downloadable attachment, for all three, `150 ms` apart

#### Scenario: Non-downloadable attachments are skipped by download-all

- **WHEN** the user activates download-all while one attachment in `uploaded` or `generated` is not downloadable
- **THEN** no download is triggered for that attachment
- **AND** downloads are still triggered for the remaining downloadable attachments

#### Scenario: Search filters files by name and sources by title, URL, and quote

- **WHEN** the user types into the search input
- **THEN** `uploaded` and `generated` keep only attachments whose `name` contains the query, and `sources` keeps only sources whose `title`, `url`, or `quote` contains it (case-insensitive)
- **AND** `PanelNoResults` is shown only when all three filtered lists are empty
- **AND** the History and Details sections are unaffected by the search query

#### Scenario: Closing the panel clears the search query

- **WHEN** the user has typed a query and the panel closes
- **THEN** the query is reset to an empty string

#### Scenario: Close button closes the sidebar via context

- **WHEN** the user activates the close button
- **THEN** `useSourcesSidebar().isOpen` becomes `false` on the next read
- **AND** the stored sidebar messages are preserved (they are cleared only when the conversation page unmounts), so reopening the sidebar shows the same content

#### Scenario: Non-empty sections render in fixed order for non-task conversations

- **WHEN** the panel is not empty and the active conversation is not a scheduled-task conversation
- **THEN** Uploaded Files appears first, Generated Files second, Sources third

#### Scenario: Section order for scheduled-task conversations places task sections first

- **WHEN** the active conversation is a scheduled-task conversation
- **THEN** History appears first, Details second, Uploaded Files third, Generated Files fourth, Sources fifth

#### Scenario: Panel passes click handler to both file sections

- **WHEN** the panel renders with non-empty `uploaded` and `generated`
- **THEN** both `FilesSection` instances receive the same `onAttachmentClick` handler

#### Scenario: Clicking an attachment card opens it in the canvas or downloads it

- **WHEN** a user clicks an actionable attachment card in the panel
- **THEN** `openAttachmentCanvas` is called with that `DisplayAttachment`
- **AND** if the canvas opens, the sources sidebar closes
- **AND** if it does not open, the attachment is downloaded

#### Scenario: A closed sidebar does not derive sources

- **GIVEN** the sidebar is closed
- **WHEN** `useSourcesSidebarData().messages` changes (for example on a stream chunk)
- **THEN** `useConversationSources` is not recomputed over the new messages

#### Scenario: Opening the sidebar shows current sources

- **GIVEN** the sidebar is closed while messages with attachments have been published
- **WHEN** the user opens the sidebar
- **THEN** the panel renders sections derived from the current messages on that render

#### Scenario: Blocked attachment does not start a fallback
- **WHEN** a refused image appears in Generated or Uploaded files
- **THEN** no Canvas, direct download or bulk download action is dispatched for it

### Requirement: Source link clicks are routed by URL and content type

`ConversationSourcesPanelContainer` SHALL pass `handleSourceClick` as `onSourceClick` to the lib `ConversationSourcesPanel`, which forwards it to `SourcesSection`. `handleSourceClick` SHALL apply the content image policy before dispatching an image source. Denial SHALL end handling without opening Canvas, downloading or opening a new tab. For permitted images and other sources it SHALL route each click as follows:

1. **External non-previewable URL** — if the URL is not a DIAL file ID and does not pass the previewability test (see below), open `window.open(url, '_blank', 'noopener,noreferrer')` immediately and return.
2. **PDF page reference** — if `parsePdfPageReference(url)` (from `@epam/ai-dial-quotations`) returns a non-`null` `page`, build a `DisplayAttachment` with `referenceUrl` set to the full source URL (including the `#page=N` fragment), `url` left undefined, and `contentType` `MIMEType.PDF`, then call `openAttachmentCanvas(attachment)`. `useOpenAttachmentCanvas` routes such an attachment through `resolveReferencePdfContent` (→ `referenceAttachmentToPdfCanvasContent`), so the PDF canvas receives `page` and a `selectedHighlightId` for that page, exactly as an inline reference-link preview does. If the canvas opens (`true`), close the sources sidebar. If it does not open (`false`): for a DIAL file ID, trigger a download of the fragment-free base file (`parsed.baseUrl`); otherwise open `window.open(url, '_blank', 'noopener,noreferrer')` with the original, fragment-bearing URL.
3. **External previewable document or DIAL file** — otherwise, resolve the source's effective content type via `resolveExternalSourceContentType(contentType, url)` (see below), build a `DisplayAttachment` from the `QuotationSource` using that resolved content type, and call `openAttachmentCanvas(attachment)`. If the canvas opens (`true`), close the sources sidebar. When an external image preview cannot open, the action ends without a fallback. For other types, if the canvas does not open (`false`) and the URL is not a DIAL file ID, open `window.open(url, '_blank', 'noopener,noreferrer')`. If the canvas does not open and the URL is a DIAL file ID, trigger a download.

The page-reference branch lives only in the app container. `libs/source-panel` stays unaware of page semantics and passes the `QuotationSource` through unchanged.

Both helpers below are defined in `libs/chat-hooks/src/files/source-content.ts` and imported by the container from `@epam/ai-dial-chat-hooks/file-manager`. The module keeps its own extension and MIME tables (`OOXML_MIME_TYPE_BY_EXTENSION` for `docx`/`xlsx`/`pptx`/`csv`, `TEXT_EXTENSIONS`, `HTML_EXTENSIONS`) aligned with `@epam/ai-dial-attachment-canvas` without importing it.

**Content type resolution** — `resolveExternalSourceContentType(contentType, url)`:

- Normalizes image MIME types by lowercasing and stripping parameters. Approved images receive a policy-resolved `previewUrl` for Canvas.
- Returns `contentType` unchanged if it starts with `'audio/'`, equals `'application/pdf'`, or (ignoring parameters and case) equals one of the canonical DOCX/XLSX/PPTX/CSV MIME types in `OOXML_MIME_TYPE_BY_EXTENSION`.
- Otherwise checks the decoded filename for JPG, JPEG, PNG, GIF, WebP, BMP or SVG and returns the canonical image type when matched, ignoring the query string and fragment.
- Otherwise, extracts the last path segment of `url` (ignoring query string and fragment): if its lowercased extension after the last `.` is `'pdf'`, returns `'application/pdf'`; otherwise, if the extension is `docx`/`xlsx`/`pptx`/`csv`, returns that format's canonical MIME type from `OOXML_MIME_TYPE_BY_EXTENSION`. Either case **overrides** the reported `contentType`.
- Otherwise returns `contentType` unchanged.

This override exists because some web-search grounding APIs (e.g. Google Vertex AI) label every web reference — YouTube, news articles, blog posts, PDFs, Office documents, and CSV files alike — with `content-type: text/markdown` regardless of actual content. Without it, the reported `contentType` would win over a recognized document extension when building the `DisplayAttachment`, routing the canvas into the markdown/text viewer instead of the PDF or `@silurus/ooxml` renderer. The `DisplayAttachment` built in step 3 above uses this resolved content type (not the raw `QuotationSource.contentType`) for both its `contentType` and `type` (`AttachmentType.Image` vs `AttachmentType.File`) fields.

**Previewability test** — `isExternalSourcePreviewable(contentType, url)`, built on `resolveExternalSourceContentType`:

- Resolves the effective content type via `resolveExternalSourceContentType(contentType, url)`. Returns `true` if the resolved type starts with `'image/'`, starts with `'audio/'`, equals `'application/pdf'`, or is one of the canonical DOCX/XLSX/PPTX/CSV MIME types.
- Otherwise, extracts the last path segment of `url` and returns `true` when its lowercased extension is in `TEXT_EXTENSIONS` (e.g. `.md`, `.markdown`, `.json`, `.txt`, `.xml`, `.csv`, `.yaml`, source-code extensions) or `HTML_EXTENSIONS` (`.html`/`.htm`).
- Otherwise returns `false` (including a last path segment with no file extension). A URL that does not parse as absolute is treated as a relative path, with its query and fragment stripped.

Image and audio content types, and an already-correct PDF or OOXML content type, are trusted directly because web-search grounding APIs do not mislabel images/audio (or, for PDF/OOXML, because a citation annotation's own `attachment.type` field — the same authoritative marker `annotationToPdfCanvasContent` trusts — is reliable even when the source's URL carries no matching extension, e.g. an opaque citation/reference id rather than a file name).

#### Scenario: Web-search reference URL without a file extension opens in a new tab

- **GIVEN** a `QuotationSource` with `contentType = 'text/markdown'` and a redirect URL containing no file extension (e.g. `https://vertexaisearch.cloud.google.com/grounding-api-redirect/...`)
- **WHEN** the user clicks the source link
- **THEN** `window.open` is called with the URL, `'_blank'`, and `'noopener,noreferrer'`
- **AND** the canvas is not opened

#### Scenario: External PDF URL opens in the canvas

- **GIVEN** a `QuotationSource` with a URL whose last path segment ends in `.pdf`
- **WHEN** the user clicks the source link
- **THEN** `openAttachmentCanvas` is called with a `DisplayAttachment` built from the source
- **AND** if the canvas opens, the sources sidebar is closed

#### Scenario: DIAL PDF source with a page fragment opens at that page

- **GIVEN** a `QuotationSource` with `url = 'files/bucket/report.pdf#page=81'`
- **WHEN** the user clicks the source link
- **THEN** `openAttachmentCanvas` is called with a `DisplayAttachment` whose `referenceUrl` is `'files/bucket/report.pdf#page=81'`, whose `url` is undefined, and whose `contentType` is `MIMEType.PDF`
- **AND** the canvas opens the PDF at page 81
- **AND** the sources sidebar is closed

#### Scenario: External PDF source with a page fragment opens at that page

- **GIVEN** a `QuotationSource` with `url = 'https://example.com/docs/outlook.pdf#page=12'`
- **WHEN** the user clicks the source link
- **THEN** `openAttachmentCanvas` is called with a `DisplayAttachment` whose `referenceUrl` is the full URL and whose `url` is undefined

#### Scenario: PDF page reference that fails to open falls back without losing the page

- **GIVEN** a `QuotationSource` with a PDF page-reference URL and `openAttachmentCanvas` returning `false`
- **WHEN** the user clicks the source link
- **THEN** for a DIAL file ID the download handler is invoked with an attachment whose `url` is the fragment-free base file ID
- **AND** for an external URL `window.open` is called with the original URL including `#page=N`, `'_blank'`, and `'noopener,noreferrer'`

#### Scenario: PDF URL without a page fragment keeps the existing route

- **GIVEN** a `QuotationSource` with `url = 'files/bucket/report.pdf'` (no `#page=N`)
- **WHEN** the user clicks the source link
- **THEN** `openAttachmentCanvas` is called with a `DisplayAttachment` whose `url` is `'files/bucket/report.pdf'` and which has no `referenceUrl`

#### Scenario: Mislabelled content type is overridden by a .pdf URL extension

- **GIVEN** a `QuotationSource` with `contentType = 'text/markdown'` (mislabelled by a web-search grounding API) and a URL whose last path segment ends in `.pdf`
- **WHEN** the user clicks the source link
- **THEN** `openAttachmentCanvas` is called with a `DisplayAttachment` whose `contentType` is `MIMEType.PDF`, not the source's original `'text/markdown'`
- **AND** the PDF opens in the PDF canvas viewer, not the markdown/text viewer

#### Scenario: PDF content type without a .pdf URL extension still opens in the canvas

- **GIVEN** a `QuotationSource` with `contentType = MIMEType.PDF` and a URL with no recognisable file extension (e.g. an opaque citation/reference id)
- **WHEN** the user clicks the source link
- **THEN** `openAttachmentCanvas` is called with a `DisplayAttachment` whose `contentType` is `MIMEType.PDF`

#### Scenario: External text-previewable URL opens in the canvas

- **GIVEN** a `QuotationSource` with a URL whose last path segment has an extension in `TEXT_EXTENSIONS` (e.g. `.md`, `.markdown`, `.json`, `.txt`, `.csv`, `.xml`)
- **WHEN** the user clicks the source link
- **THEN** `openAttachmentCanvas` is called
- **AND** if the canvas opens, the sources sidebar is closed

#### Scenario: Image source opens in the canvas regardless of URL extension

- **GIVEN** a permitted `QuotationSource` with `contentType = 'image/png'` (or any `image/*` value)
- **WHEN** the user clicks the source link
- **THEN** `openAttachmentCanvas` is called

#### Scenario: Canvas failure on external previewable URL falls back to new tab

- **GIVEN** a `QuotationSource` with a previewable URL extension (e.g. `.pdf`) but where `openAttachmentCanvas` returns `false`
- **WHEN** the user clicks the source link
- **THEN** `window.open` is called with the source URL, `'_blank'`, and `'noopener,noreferrer'`

#### Scenario: Canvas failure on DIAL file falls back to download

- **GIVEN** a `QuotationSource` whose URL is a DIAL file ID and where `openAttachmentCanvas` returns `false`
- **WHEN** the user clicks the source link
- **THEN** the attachment download handler is invoked (not `window.open`)

#### Scenario: Denied image source
- **WHEN** an image source URL fails the app policy
- **THEN** no preview, download or new tab opens even if the image has a document-like filename
