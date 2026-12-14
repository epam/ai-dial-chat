# citation-card Specification

## Purpose

The citation card popover that shows source details, with preview, navigation, and download actions.

## Requirements

---

### Requirement: `CitationCard` renders source details in a positioned popover

`CitationDropdown` SHALL render the `CitationCard` panel inside a controlled 2.0 `Dropdown` overlay (`trigger={[]}`, `placement="bottom-end"`, `renderOverlay`) anchored to the `CitationMarker` trigger. It SHALL NOT use a `Tooltip` or `InteractiveTooltip`: both render nothing on a touch-only (`hover: none`) or mobile device, which leaves the card unreachable by tap. The card SHALL open from a tap on mobile and a click on desktop. The panel has:

**Header** (horizontal flex, space-between):
- Left: optional `headerIcon` + header text (`EllipsisTooltip` for truncation). For a previewable file (`onPreview` provided and the active source is not `text/html`/`application/xhtml+xml`, compared by base type so MIME parameters are ignored) the header text is the file extension from `getSourceFileExtension`, and when no `headerIcon` is supplied the UI kit's `FileIcon` for that extension is shown; otherwise the header text is `group.sourceName`.
- Right: switcher control (hidden when the group has one annotation, otherwise shows `labels.formatSwitcherText(current, total)` with looping previous/next `GhostIconButton`s at `ElementSize.Small`)

**Body**:
- Subheader: `body.title` (omitted when absent), `dial-body-semi-text` by default
- Description: `body.quote` (optional) rendered through `MarkdownRenderer`, `dial-small-text` by default, coloured by the `--cc-quote-text` CSS variable (fallback `--text-secondary`)

**Footer** (buttons fit content, start-aligned):
- "Preview" button (`PrimaryButton`, `ElementSize.Small`) — rendered only when the `onPreview` prop is provided.
- Second button (`PrimaryButton`, `ElementSize.Small`), rendered for a web link always and for a previewable file only while `isDownloadEnabled` (default `true`):
  - When `onPreview` is provided: label depends on the active annotation's source type — `text/html` or `application/xhtml+xml` → `labels.openInBrowser`; all other types → `labels.download`.
  - When `onPreview` is **not** provided: label is always `labels.openInBrowser`, regardless of source content type — a group with no preview capability is by definition an external reference, never a local download.

Panel styling: `w-[400px] max-w-full` (so the card fits a viewport narrower than 400px), `rounded-lg`, `p-4`, `shadow-lg`, with the background from the `.card` module class (`--cc-card-bg`, fallback `--bg-layer-raised`); the card has no border.

The component SHALL accept:
```ts
interface CitationCardProps {
  group: AnnotationGroup;
  activeIndex: number;
  onIndexChange: (index: number) => void;
  onPreview?: (annotation: Annotation) => void;
  onOpenInBrowser: (annotation: Annotation) => void;
  isDownloadEnabled?: boolean;
  headerIcon?: ReactNode;
  labels: CitationCardLabels;
  typography?: CitationCardTypography;
  colors?: CitationCardColors;
}
```

#### Scenario: Tapping a marker on a touch-only device opens the card

- **WHEN** the device reports `hover: none` (e.g. iPhone 16, 393×852, touch) and the user taps a citation marker
- **THEN** the citation card (`role="dialog"`) opens, as a click does on desktop

`CitationDropdown` (the parent that owns the `Dropdown`) SHALL read open/close/index state from `CitationCardContext` rather than accepting `isOpen`, `activeIndex`, `onOpen`, `onClose`, and `onIndexChange` as props. Its own Props interface is:
```ts
interface CitationDropdownProps {
  group: AnnotationGroup;
  onPreview?: (annotation: Annotation) => void;
  isPreviewable?: (annotation: Annotation) => boolean;
  onOpenInBrowser: (annotation: Annotation) => void;
  isDownloadEnabled?: boolean;
  isPreviewOpen?: boolean;
  previewFilesOnMarkerClick?: boolean;
  icon?: ReactNode;
  headerIcon?: ReactNode;
  cardLabels: CitationCardLabels;
  markerLabels: CitationMarkerLabels;
  cardTypography?: CitationCardTypography;
  markerLabelClassName?: string;
}
```
`CitationDropdown` SHALL only invoke `citationCard.closePopup()` on preview (see next requirement) when `onPreview` is provided; when `onPreview` is absent, there is no preview action to wrap. When `isPreviewOpen` is `true` (the host's preview panel is already open), a preview action exists, and the group holds exactly one annotation, a marker click SHALL preview that annotation directly instead of opening the card. A group holding more than one annotation SHALL open the card even while the preview panel is open, so its Previous/Next switcher stays reachable (Issue #9269).

When `previewFilesOnMarkerClick` is `true` (defaults to `false`), a marker click SHALL likewise preview the active annotation directly — calling `onPreview` exactly once and opening no card — whenever a preview action exists for it (`onPreview` is provided and `isPreviewable` does not return `false`), the group holds exactly one annotation, and the annotation is not a web link. An annotation is a web link when its source attachment type is `text/html` or `application/xhtml+xml`; this classification SHALL be the single helper `isWebLinkAnnotation` in `libs/quotations/src/utils/citation-source-kind.ts`, shared with the card's "Open in browser" vs "Download" label so the two cannot disagree. A web-link annotation, one with no preview action, or a group holding more than one annotation SHALL open the card exactly as when the flag is `false` — the card's switcher is the only way to reach a grouped marker's other citations, which may point at different files. The flag is a plain boolean; DIAL-specific previewability stays in the host's `isPreviewable` callback.

When `alwaysShowCard` is `true` (defaults to `false`), a marker click SHALL always open the card, overriding `isPreviewOpen` and `previewFilesOnMarkerClick`, so a single-citation marker offers the same Preview/Download/details card as a multi-citation one; Preview stays available from the card. The chat app SHALL set it from the `always-show-citation-card` UI feature (`OverlayFeature.AlwaysShowCitationCard`), off by default, for inline message citations only.

The chat app SHALL pass `previewFilesOnMarkerClick: true` for inline message citations (`citationCallbacks` in `apps/chat/src/components/ConversationView/ConversationMessageItem.tsx`) and SHALL NOT pass it to the reference-chip `CitationDropdown` row, so reference chips keep opening the card.

`useCitationMarkdownComponents` SHALL accept an optional host-supplied
`isPreviewable(annotation)` callback and forward it to `CitationDropdown`.
The dropdown SHALL evaluate it for the active annotation and omit the card's
`onPreview` when it returns `false`. Omitting the callback preserves existing
preview behavior. The second button's MIME-based label SHALL use the active
annotation's source rather than the first annotation in the group.

The chat app SHALL supply the same external-source preview classification used
by its Sources panel: DIAL file sources retain Preview, supported external files
(including PDF, Office and `.html`/`.htm`) retain Preview, and ordinary external
web pages without a supported file extension show only "Open in browser".
DIAL-specific classification SHALL remain outside `libs/quotations`.

#### Scenario: External web citation has only Open in browser

- **WHEN** an inline citation references `https://data.imf.org/en/datasets/IMF.RES:WEO` with MIME type `text/html`
- **THEN** its card has no Preview action and Open in browser opens the source URL in a new tab, on mobile and desktop

#### Scenario: Switching citations re-evaluates preview availability

- **WHEN** the user switches from a web-page annotation to a PDF annotation within one card
- **THEN** Preview becomes available and the second action is Download
- **AND** switching back restores the single Open in browser action

**i18n keys** (supplied by the chat app through `CitationCardLabels`; the library reads no i18n): `citations.popup.switcher`, `basic.preview`, `citations.popup.openInBrowser`, `buttons.download`, `citations.popup.previousCitation`, `citations.popup.nextCitation`, `citations.marker.ariaLabel` (dialog label), `buttons.showMore`, `buttons.showLess`, and — for the optional `codeBlockCopyLabel` / `codeBlockCopiedLabel` / `codeBlockDownloadLabel` / `tableScrollRegionAriaLabel` / `mathScrollRegionAriaLabel` that name the quote markdown's code-block, table and block-formula controls — `buttons.copy`, `buttons.copied`, `buttons.download`, `chat.scrollableTable`, `chat.scrollableFormula`.
**RTL**: switcher chevron icons SHALL be mirrored with `rtl:scale-x-[-1]`; all layout uses logical flex properties.
**Accessibility**: `role="dialog"`, `aria-modal="true"`, `aria-label` from `labels.ariaLabel` (the app passes `citations.marker.ariaLabel`, "Citation from {{source}}").
**Feature flag**: none.

#### Scenario: Single annotation hides the switcher

- **WHEN** `CitationCard` is rendered with a group containing one annotation
- **THEN** no switcher control is rendered

#### Scenario: Multiple annotations show looping switcher

- **WHEN** `CitationCard` is rendered with a group of three annotations and `activeIndex={2}`
- **THEN** clicking next wraps to index `0`

#### Scenario: Body shows title and quote

- **WHEN** the active annotation has `body.title = "Q3 Revenue"` and `body.quote = "Q3 revenue was $1B"`
- **THEN** the subheader renders "Q3 Revenue" and the description renders "Q3 revenue was $1B"

#### Scenario: Missing quote renders body with title only

- **WHEN** the active annotation has `body.title` but no `body.quote`
- **THEN** only the title is rendered in the body; no empty space for the quote

#### Scenario: "Preview" button triggers onPreview with the active annotation

- **WHEN** `onPreview` is provided and the user clicks the "Preview" button
- **THEN** `onPreview` is called with the current active `Annotation`

#### Scenario: Preview button hidden when onPreview is omitted

- **WHEN** `CitationCard` is rendered without an `onPreview` prop
- **THEN** no "Preview" button is rendered, and the footer shows a single button labelled "Open in browser"

#### Scenario: File citation marker opens the canvas without a card

- **WHEN** `previewFilesOnMarkerClick` is `true`, the canvas is closed, and the user clicks (or taps, or activates with Enter/Space) a marker whose active annotation has an `application/pdf` DIAL-file source
- **THEN** `onPreview` is called once with that annotation, the canvas opens at the cited page with its highlight, and no `role="dialog"` citation card is rendered

#### Scenario: Web-link citation marker still opens the card

- **WHEN** `previewFilesOnMarkerClick` is `true`, the canvas is closed, and the user clicks a marker whose active annotation has a `text/html` source
- **THEN** the citation card opens with the quote and its "Open in browser" action, and `onPreview` is not called

#### Scenario: Non-previewable source still opens the card

- **WHEN** `previewFilesOnMarkerClick` is `true` and `isPreviewable` returns `false` for the active annotation
- **THEN** the marker click opens the citation card

#### Scenario: Multi-citation file marker still opens the card

- **WHEN** `previewFilesOnMarkerClick` is `true` and the marker's group holds two PDF annotations
- **THEN** the marker click opens the citation card with its Previous/Next switcher, and `onPreview` is called only from the card's "Preview" action

#### Scenario: Multi-citation marker opens the card while the preview panel is open

- **WHEN** `isPreviewOpen` is `true` (for example, a document was opened from the Sources panel) and the user clicks a marker whose group holds two annotations, with or without `previewFilesOnMarkerClick`
- **THEN** the citation card opens with its Previous/Next switcher, `onPreview` is not called by the click, and choosing Next then Preview calls `onPreview` once with the second annotation

#### Scenario: alwaysShowCard opens the card for a single citation

- **WHEN** `alwaysShowCard` is `true` and the user clicks a marker holding one PDF annotation, with the canvas open or closed
- **THEN** the citation card opens, `onPreview` is not called by the click, and the card's Preview button calls `onPreview` once

#### Scenario: Flag omitted preserves the card-first behaviour

- **WHEN** `previewFilesOnMarkerClick` is omitted, the canvas is closed, and the user clicks a marker with a PDF source
- **THEN** the citation card opens, as before this change

#### Scenario: Reference chips are unaffected

- **WHEN** the user clicks a reference-only PDF-page chip in the chat app while the canvas is closed
- **THEN** the citation card opens, as before this change

---

### Requirement: `CitationCard` lets the user expand a clamped quote

`CitationCard` SHALL render `body.quote` clamped to six lines by default. When, and only when, the collapsed quote overflows that clamp, it SHALL render a "Show more" toggle (`LinkButton`, `ElementSize.Small`) below the quote. Overflow SHALL be measured from the rendered element (`scrollHeight > clientHeight`) and re-measured on resize while collapsed.

Activating the toggle SHALL lift the clamp and cap the quote at `min(20rem, 50vh)` with vertical scrolling; the expanded quote SHALL be keyboard-focusable (`tabIndex=0`). The toggle's label SHALL switch to "Show less", and activating it again SHALL restore the clamp. Overflow counts only when `scrollHeight` exceeds `clientHeight` by more than 1px.

The toggle SHALL expose `aria-expanded` reflecting the state and `aria-controls` pointing at the quote element. The card SHALL reset to collapsed whenever the active annotation or its quote changes, including navigation through the switcher.

`CitationCardLabels` SHALL include required `showMore` and `showLess` strings. The chat app SHALL supply them from `buttons.showMore` and `buttons.showLess`; the library SHALL NOT read i18n itself.

**State ownership**: the expanded and overflow flags are local `useState` inside `CitationCard`; they are not part of `CitationCardContext`, so expanding a quote never rerenders the markdown tree.
**i18n keys**: `buttons.showMore`, `buttons.showLess` (existing; no new strings).
**RTL**: layout uses logical flex properties only; no directional icon is added.
**Memoisation**: none required.
**Feature flag**: none.
**Telemetry**: none.

#### Scenario: Quote that fits shows no toggle

- **WHEN** the active annotation's quote fits within six lines
- **THEN** no "Show more" toggle is rendered

#### Scenario: Overflowing quote expands into a scrollable region

- **WHEN** the quote overflows six lines and the user activates "Show more"
- **THEN** the clamp is removed, the quote is capped at `min(20rem, 50vh)` and scrolls, the toggle reads "Show less" with `aria-expanded="true"`

#### Scenario: Expanded quote collapses again

- **WHEN** the quote is expanded and the user activates "Show less"
- **THEN** the six-line clamp is restored and the toggle reads "Show more" with `aria-expanded="false"`

#### Scenario: Switching citations resets to collapsed

- **WHEN** the quote is expanded and the user navigates to another annotation with the switcher
- **THEN** the newly shown quote is collapsed

---

### Requirement: Citation popup state managed by `useCitationCard` hook and `CitationCardContext`

`libs/quotations/src/utils/useCitationCard.ts` SHALL export `useCitationCard` that:

- Tracks `openOwnerKey: string | null` — the **rendered marker occurrence** whose popup is open, or `null` when closed. The key space SHALL be occurrence identity, NOT `AnnotationGroup.groupKey` and NOT `sourceUrl`, so that two rendered occurrences resolving to the same group never share open state.
- Tracks `activeIndexByGroup: Record<string, number>` (the current switcher index per `groupKey`). The switcher index SHALL remain keyed by `groupKey`, because the index indexes into `group.annotations`, which is group data.
- Exposes: `openPopup(ownerKey: string)`, `closePopup(ownerKey: string)`, `setActiveIndex(groupKey: string, index: number)`.
- Returns derived state: `isOpen(ownerKey: string): boolean`, `getActiveIndex(groupKey: string): number`.

`openPopup(ownerKey)` SHALL make `ownerKey` the sole owner, replacing any previous owner — activating a second occurrence transfers the open card to it rather than opening a second one.

`closePopup(ownerKey)` SHALL be **owner-scoped**: it clears `openOwnerKey` only when `ownerKey` equals the current owner, and SHALL be a no-op otherwise. A dismissal originating from an occurrence that does not own the popup — an inactive occurrence, or one that owned it before ownership transferred — SHALL NOT close the card that is currently open.

The hook deliberately carries two key spaces. Openness is per occurrence; switcher position is per group. Parameter names SHALL state which space each argument belongs to, and the hook's JSDoc SHALL document the split.

**Memoisation**: exposed callbacks SHALL be wrapped in `useCallback`; the returned object SHALL be wrapped in `useMemo`.

`libs/quotations/src/context/CitationCardContext.tsx` SHALL export:
- `CitationCardProvider` — the React context provider component.
- `useCitationCardContext()` — hook that returns the current `CitationCardHook` value; throws if used outside a provider.
- `CitationCardHook` — the inferred return type of `useCitationCard`.

The consuming app's message-item component SHALL wrap its return value in `<CitationCardProvider value={citationCard}>` so that all `CitationDropdown` instances rendered via `markdownComponents` can access the shared citation state without prop drilling.

`CitationDropdown` SHALL derive a stable per-instance occurrence key with React `useId()` and SHALL use that key — never `group.groupKey` and never `group.sourceUrl` — for `citationCard.isOpen(...)`, `citationCard.openPopup(...)`, and `citationCard.closePopup(...)`. It SHALL continue to use `group.groupKey` for `citationCard.getActiveIndex(...)` and `citationCard.setActiveIndex(...)`, and `group.sourceUrl` where the meaning is "the attachment to preview/download". The occurrence key SHALL NOT be a prop, so a host rendering `CitationDropdown` directly requires no change.

`CitationDropdown` SHALL NOT clone, rebuild, or copy the `AnnotationGroup` it receives, nor the `Annotation` objects inside it. Downstream mappers identify the clicked annotation by reference identity (`annotationToOoxmlCanvasContent` compares `entry === annotation`; `annotationToPdfCanvasContent` resolves its group with `groups.find(g => g.annotations.includes(annotation))`), so occurrence scoping SHALL be achieved without touching citation data.

`useCitationMarkdownComponents` SHALL NOT accept `citationCard` as a parameter; it reads `CitationCardContext` internally via `CitationDropdown`. The `markdownComponents` returned SHALL depend on citation data, `onPreview`, `isPreviewable`, `onOpenInBrowser`, `buildLabels`, and presentation inputs — never on any citation popup state — so that ReactMarkdown never unmounts the paragraph subtree in response to a citation state update, and so each occurrence's `useId` value survives every ordinary rerender.

#### Scenario: Opening a popup sets the open owner

- **WHEN** `openPopup("occ-1")` is called
- **THEN** `isOpen("occ-1")` returns `true`

#### Scenario: Two occurrences of one group have independent open state

- **WHEN** two rendered `CitationDropdown` instances resolve to the same `AnnotationGroup` (identical `groupKey` and `sourceUrl`), and the first occurrence's marker is activated
- **THEN** only the first occurrence's card is open, and the second occurrence's card is not rendered

#### Scenario: Two groups sharing a sourceUrl have independent open state

- **WHEN** two `AnnotationGroup`s share the same `sourceUrl` but have `groupKey` values `"cit:e43864"` and `"cit:e52dc2"`, and one group's marker is activated
- **THEN** only that marker's card is open

#### Scenario: Activating another occurrence transfers the open card

- **WHEN** occurrence A's card is open and occurrence B's marker is activated
- **THEN** `isOpen` returns `true` for B and `false` for A, and exactly one card is rendered

#### Scenario: Closing from the owning occurrence clears the open state

- **WHEN** `closePopup("occ-1")` is called while `"occ-1"` owns the popup
- **THEN** `isOpen` returns `false` for every key

#### Scenario: Closing from a non-owning occurrence is a no-op

- **WHEN** `openPopup("occ-2")` is called while `"occ-1"` owned the popup, and `closePopup("occ-1")` is then called
- **THEN** `isOpen("occ-2")` still returns `true` — the stale occurrence's dismissal does not close the newly opened card

#### Scenario: Index changes are tracked per groupKey

- **WHEN** `setActiveIndex("cit:e43864", 2)` is called
- **THEN** `getActiveIndex` returns `2` for `"cit:e43864"`

#### Scenario: URL-keyed group's groupKey still equals its sourceUrl

- **WHEN** a `text_character_range` `AnnotationGroup` is produced by `groupAnnotationsBySource` with `sourceUrl = "https://files.example.com/report.pdf"`
- **THEN** its `groupKey` also equals `"https://files.example.com/report.pdf"`, preserving prior behavior for that family of groups

#### Scenario: Popup ownership survives an ordinary rerender

- **WHEN** a card is open and the message item rerenders for an unrelated reason
- **THEN** the same occurrence's card remains open, with the same switcher index

---

### Requirement: Citation popup closes only on "Preview"; navigation and download buttons leave it open

`CitationDropdown` SHALL close the popup immediately after forwarding the `onPreview` event, when `onPreview` is provided — by calling `citationCard.closePopup(ownerKey)` from `CitationCardContext` with **its own** occurrence key, so the close cannot dismiss another occurrence's card. No other button in `CitationCard` (Previous, Next, "Open in browser", "Download") SHALL close the popup.

The `CitationCard` component itself only calls the `onPreview` prop when present; closing is the responsibility of `CitationDropdown`.

`CitationDropdown`'s `onOpenChange(false)` handler SHALL likewise close only through its own occurrence key. Because the underlying dropdown's outside-press dismissal is not disabled while it is controlled, a dismissal event can be delivered to an occurrence that does not own the popup; owner-scoped closing SHALL make that a no-op rather than dismissing the active card.

The reason navigation buttons (Prev/Next) must not cause a close: they update `activeIndex` in `useCitationCard`, which previously triggered `markdownComponents` to recompute with new function references, causing ReactMarkdown to unmount and remount the paragraph subtree (including `CitationDropdown` and its tooltip). The context-based architecture prevents this — see the `CitationCardContext` requirement above.

#### Scenario: Popup closes on preview click

- **WHEN** the user clicks the "Preview" button inside the open citation popup
- **THEN** `citationCard.closePopup` is called with that occurrence's own key and the popup is dismissed

#### Scenario: Popup stays open when navigating between annotations

- **WHEN** the user clicks the Previous or Next switcher button inside the open citation popup
- **THEN** `activeIndex` advances (or wraps) and the popup remains open, displaying the new annotation

#### Scenario: File source shows "Download" button

- **WHEN** the source content type is `application/pdf` and `onPreview` is provided
- **THEN** the second footer button is labelled "Download"

#### Scenario: Web link source shows "Open in browser" button

- **WHEN** the source content type is `text/html` and `onPreview` is provided
- **THEN** the second footer button is labelled "Open in browser"

#### Scenario: Popup with no Preview action stays open on its single button click

- **WHEN** `onPreview` is not provided and the user clicks the single "Open in browser" button
- **THEN** the popup remains open (only `onOpenInBrowser` is invoked; `closePopup` is not called)

#### Scenario: A dismissal aimed at a stale occurrence leaves the active card open

- **WHEN** occurrence A's card was open, occurrence B's card is now open, and A's tooltip delivers `onOpenChange(false)`
- **THEN** B's card remains open and its footer buttons remain mounted and clickable

---

### Requirement: "Preview" action opens the cited attachment inline

When the "Preview" button is clicked in `CitationCard`, the app (`handleCitationPreview` in `apps/chat/src/components/ConversationView/ConversationMessageItem.tsx`) SHALL first try to open the annotation in the attachment canvas — `annotationToPdfCanvasContent`, then `annotationToOoxmlCanvasContent`, opened with the attachment title or decoded last URL segment as the file name, all through `resolveAnnotationCanvasContent` from `@epam/ai-dial-chat-hooks` — and only when neither applies invoke the existing attachment-preview flow with the `Annotation.body.source.attachment` converted to a `DisplayAttachment` (`annotationToDisplayAttachment`).

#### Scenario: Preview opens the attachment

- **WHEN** the user clicks "Preview" for an annotation with a PDF source attachment
- **THEN** the attachment preview is triggered (same behavior as clicking an `AttachmentCard`)

---

### Requirement: Second footer button opens the source URL or downloads the file

When the second footer button is clicked, the host's `onOpenInBrowser` callback passed to `useCitationMarkdownComponents` (`handleCitationOpenInBrowser` in `ConversationMessageItem`, which calls `openAnnotationAttachment(attachment, resolveDialFileDownloadUrl)` from `libs/chat-hooks/src/files/annotation.ts`) SHALL, after stripping any `#` fragment from the URL:
- **DIAL file URLs** (`isDialFileId`): resolve the download URL via `resolveDialFileDownloadUrl`, then trigger a browser download through `triggerAnchorDownload` (a programmatic `<a download>` click). The `download` attribute SHALL be set to `attachment.title` if present, otherwise the last path segment of the URL.
- **Web URLs** (all other values): call `window.open(url, '_blank', 'noopener,noreferrer')`.

Clicking this button SHALL NOT close the citation popup.

#### Scenario: DIAL file triggers anchor-download

- **WHEN** the user clicks "Download" for an annotation whose URL starts with `"files/"`
- **THEN** a resolved download URL is fetched and a hidden `<a download>` click is dispatched; `window.open` is NOT called

#### Scenario: Web link calls window.open

- **WHEN** the user clicks "Open in browser" for an annotation whose URL is an `https://` URL
- **THEN** `window.open` is called with the URL, `"_blank"`, and `"noopener,noreferrer"`
