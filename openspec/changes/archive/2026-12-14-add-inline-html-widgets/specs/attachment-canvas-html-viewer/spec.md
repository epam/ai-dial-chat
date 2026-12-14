# Spec Delta

## MODIFIED Requirements

### Requirement: routing update — html/htm attachments route to `Html`

The canvas hook's internal `openFileCanvas` SHALL add a branch before the existing `isTextPreviewable` check — in `libs/attachment-canvas/src/hooks/useOpenAttachmentCanvas/useOpenAttachmentCanvas.ts`:

- If the attachment is an HTML source, call the injected `resolvers.resolveHtmlContent(attachment)` and open the canvas with the result.

An attachment counts as an HTML source when its MIME base type is `text/html` (any parameters, such as `profile=dial-inline`, ignored; see `parseMimeType` in `libs/chat-shared/src/utils/mime-type.ts`) **or** `isHtmlPreviewable(attachment.name)` is `true` **or** `isHtmlPreviewable(getUrlFileName(attachment.url))` is `true`. The MIME check lets an attachment whose title and URL carry no `.html`/`.htm` extension open in the HTML viewer. The URL fallback is required because a cited source's `name` is its citation title, which usually carries no file extension — matching on the name alone routes such a source to the Unsupported branch. The same combined check SHALL gate the Unsupported branch, so the two cannot disagree.

When `resolveHtmlCanvasContent` returns `null`, the fallback SHALL depend on whether the attachment had text to fetch:

- `resolvers.hasTextSource(attachment) === false` — an external HTML URL. Open `HtmlCanvasContent { url }` so the iframe loads it directly, or return `false` when there is no URL either.
- `resolvers.hasTextSource(attachment) === true` — the text was fetched and rejected by the size gate. Open `UnsupportedCanvasContent`; re-opening it as a url-only iframe would render the frame-blocked panel, telling the user the page refused to be framed when it never was.

That predicate is the `hasAttachmentTextSource` helper from `libs/chat-hooks/src/files/attachment-canvas.ts`, injected into the hook as `resolvers.hasTextSource` rather than imported by it.

`isExternalSourcePreviewable`, in `libs/chat-hooks/src/files/source-content.ts` (re-exported from `@epam/ai-dial-chat-hooks`), SHALL return `true` for `html`/`htm` URL extensions (so external HTML source links open in the canvas rather than a new tab).

For external URL sources (an `AttachmentResource` whose URL path ends in `.html` or `.htm`), the canvas SHALL be opened with `HtmlCanvasContent { url }` — no fetch, the iframe loads the URL directly.

**i18n impact:** see "new `AttachmentCanvasLabels` fields" requirement above.

#### Scenario: html attachment with a download URL opens Html content type

- **WHEN** the user clicks a `.html` file attachment that has a DIAL download URL
- **THEN** `openCanvas` is called with `HtmlCanvasContent { url: <download url>, isSameOriginUrl: <real origin comparison>, resolveSourceText: <fn> }`, with no `srcdoc` and no eager text fetch

#### Scenario: htm attachment with no download URL opens Html content type

- **WHEN** the user clicks a `.htm` file attachment with no DIAL download URL (a locally-picked file)
- **THEN** `openCanvas` is called with `HtmlCanvasContent { srcdoc: <file text> }`

#### Scenario: external html URL opens Html content type

- **WHEN** an `AttachmentResource` URL ends with `.html`
- **THEN** `openCanvas` is called with `HtmlCanvasContent { url: <resource url> }`
- **AND** no text fetch is performed

#### Scenario: cited source with an extension-less title opens Html content type

- **WHEN** a cited source's `name` is a title with no file extension and its URL path ends with `.html`
- **THEN** `openCanvas` is called with `HtmlCanvasContent { url: <resource url> }`, not `UnsupportedCanvasContent`

#### Scenario: oversized local html file opens the unsupported panel

- **WHEN** a locally-picked HTML file attachment with no DIAL download URL has text exceeding the srcdoc size gate, so `resolveHtmlCanvasContent` returns `null`
- **THEN** `openCanvas` is called with `UnsupportedCanvasContent`, and the frame-blocked panel is not shown

#### Scenario: text/html attachment with no extension opens Html content type

- **WHEN** the user opens an attachment of type `text/html` titled `report`, whose URL file name has no extension either
- **THEN** `openCanvas` is called with `HtmlCanvasContent`, not `UnsupportedCanvasContent`

#### Scenario: MIME parameters do not change routing

- **WHEN** the user opens an attachment of type `text/html;profile=dial-inline` titled `report`
- **THEN** it routes to `HtmlCanvasContent` exactly as a `text/html` attachment does
