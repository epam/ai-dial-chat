# @epam/ai-dial-attachment-input

File attachment components with upload validation, progress tracking, clipboard paste, and drag-and-drop support.

## Overview

`@epam/ai-dial-attachment-input` provides everything needed to let users attach files to a conversation message and to display the attachments a message already carries. It covers the full lifecycle of an upload: MIME type and size validation before the file is sent, an `AttachmentCard` that shows per-file name, progress, error state, and removal or retry actions, an `AttachmentTray` that groups multiple cards in the input area, an `AttachmentGroup` that renders a sent message's images and file rows with a "download all" action, a drag-and-drop overlay for dropping files anywhere on the input zone, and a clipboard-paste hook for pasting images or long text directly from the clipboard. Use this library rather than building file handling from scratch whenever you need a production-quality attachment UX that enforces rate limits, shows meaningful error states, and lazily loads image previews only when they scroll into view.

Like every lib in this workspace, it holds no i18n, no transport, and no state of its own — user-visible strings arrive through `labels` props with English defaults, and the host supplies the attachment data and the callbacks that act on it.

## Installation

```json
{
  "dependencies": {
    "@epam/ai-dial-attachment-input": "*"
  }
}
```

Import the stylesheet once in the consuming app:

```ts
import '@epam/ai-dial-attachment-input/styles.css';
```

## Peer Dependencies

- `react`
- `@epam/ai-dial-chat-shared`
- `@epam/ai-dial-ui-kit`

## Components

### AttachmentCard

Displays a single attachment with its name, status, and actions. Every callback receives the attachment `id`. Passing `searchQuery` highlights matches in the file name.

Each action the card renders — download, retry, open-in-new-tab, remove — gets its own accessible name from `labels`, so pass every label whose action the card can show. They are laid out as one row in the tile's corner. The download button on both image and file tiles is named by `labels.downloadLabel` (default `'Download attachment'`), never by `clickLabel`, so a tile that is both clickable and downloadable exposes two distinctly named buttons.

The tile gets its own full-size `<button>`, laid under the corner actions rather than wrapping them, only when activating it does something: `onExpand` on a pasted-text card (named by `labels.expandLabel`, default `'Expand pasted text'`, and taking precedence over `onClick`), otherwise `onClick` (named by `labels.clickLabel`, default `'Open attachment'` on image tiles and `'Download attachment'` on file, link and pasted-text tiles). Click, `Enter` and `Space` run the same action. With neither handler — or while an image tile is still loading — no tile button is rendered.

```tsx
import { AttachmentCard } from '@epam/ai-dial-attachment-input';

<AttachmentCard
  attachment={attachment}
  searchQuery={searchQuery}
  onRemove={handleRemove}
  onRetry={handleRetry}
  onDownload={handleDownload}
  isSelected={attachment.id === selectedAttachmentId}
  labels={{
    removeLabel: 'Remove attachment',
    retryLabel: 'Retry upload',
    genericErrorLabel: 'Upload failed',
    openInNewTabLabel: 'Open in new tab',
    downloadLabel: 'Download attachment',
    uploadingLabel: 'Uploading',
    loadingLabel: 'Loading image',
  }}
/>;
```

An image tile is its own load: while its preview loads the tile shows one kit
`SkeletonShimmer` timed by `useSkeletonTiming`, so a cached or fast preview
never flashes it, and a drawn one crossfades into the image. Once the skeleton
is drawn, `labels.loadingLabel` (default `'Loading image'`) is announced. While
the file uploads, the upload spinner is the one moving indicator and the
skeleton holds still. A preview that fails to load shows a crossed-out photo
icon (coloured by `styles.colors.placeholderIcon`) instead of the skeleton.
`AttachmentTray` forwards `labels.loadingLabel` to its tiles. A list that
renders many tiles can announce their loading once instead: pass
`onPreviewSkeletonChange` to each `AttachmentCard` (the tile then announces
nothing itself) and announce from one always-mounted region while
`usePreviewSkeletonAnnouncement` reports a drawn skeleton. `AttachmentGroup`
does this with its `labels.loadingLabel`, so a message with several images is
announced once.

### AttachmentTray

Renders the list of in-progress attachments above the composer.

While a file's upload is in flight its tile carries `aria-busy` and renders an
indeterminate `role="progressbar"` named by `labels.uploadingLabel` (default
`'Uploading'`), so the state is reachable without sight of the spinner. Pass a
translated string.

```tsx
import { AttachmentTray } from '@epam/ai-dial-attachment-input';

<AttachmentTray
  attachments={attachments}
  onRemove={handleRemove}
  onRetry={handleRetry}
  onExpand={handleExpandPastedText}
  onAttachmentClick={handleOpenInCanvas}
/>;
```

`labels` names the tray region (`ariaLabel`, default `'Attached files'`); every
other field is a card text forwarded to each tile as is — the remove, retry,
expand and click names, `uploadingLabel`, `loadingLabel`, `openInNewTabLabel`,
the type names (`promptLabel`, `pastedLabel`, `imageLabel`), `blockedImageLabel` (default `'External image blocked'`, shown on a refused image) and the error
titles a failed tile announces (`genericErrorLabel`, `errorReasonLabels`).
Pass every one translated; an omitted field shows its English default.

`styles.className` lands on the tray row and `styles.card` carries an
`AttachmentCardStyles` through to every tile, so a host sizes or restyles the
tiles through the tray it already renders instead of a descendant selector on
`dial-ai-attachment-tile`:

```tsx
<AttachmentTray
  attachments={attachments}
  onRemove={handleRemove}
  styles={{
    className: 'gap-3',
    card: {
      className: 'size-[120px]',
      typography: { metaClassName: 'dial-tiny-text' },
      colors: { border: 'var(--stroke-tertiary)' },
    },
  }}
/>
```

### AttachmentGroup

Renders a sent message's attachments — image tiles plus file rows — with a header action that downloads everything downloadable at once. Collapses beyond `ATTACHMENT_COLLAPSE_THRESHOLD` items. Tiles are buttons only when `onAttachmentClick` is given, and each file tile's own download button renders only when `onDownloadAll` is given — pass `undefined`, not a no-op wrapper, to keep the group inert. `labels.clickLabel` names the tiles and `labels.downloadLabel` names their download buttons (both default to `'Download attachment'`); when the tile opens a preview instead of downloading, pass a different `clickLabel` so the two controls do not share a name. `isAttachmentDownloadable` lets the host rule an attachment out (e.g. a folder, which has no download): returning `false` drops that tile's download button and leaves it out of "download all", which itself hides when nothing is left to download.

```tsx
import {
  AttachmentGroup,
  ATTACHMENT_COLLAPSE_THRESHOLD,
} from '@epam/ai-dial-attachment-input';

<AttachmentGroup
  attachments={message.attachments}
  onAttachmentClick={handleOpenInCanvas}
  onDownloadAll={handleDownloadAll}
  isAttachmentDownloadable={(attachment) => !attachment.url?.endsWith('/')}
  selectedAttachmentId={selectedAttachmentId}
  labels={{ clickLabel: 'Open in canvas', downloadLabel: 'Download file' }}
/>;
```

Besides the tile names, `labels` carries the group's own texts — `ariaLabel`
(default `'Attachments'`), `downloadAllLabel` (`'Download all'`) and
`getHeaderLabel(count)` (English `'N attachment(s)'`; pass a plural-aware
formatter) — and forwards the type names and the error titles
(`genericErrorLabel`, `errorReasonLabels`) to every tile.

`styles.listClassName` is merged after the list's default layout classes (a wrapping flex row, or the fixed 5-column grid at the threshold), so a host can pick its own columns, e.g. `'grid grid-cols-3'`. Pair it with `styles.className` to lift the group's default `max-w-*` cap.

### AttachmentCardProvider

Replaces the card that every `AttachmentCard` below it renders. `AttachmentTray`, `AttachmentGroup` and the sibling libs that show attachments (`projects`, `source-panel`, `conversation-stages`) all render `AttachmentCard`, so one provider restyles all of them without those libs knowing. The host's `component` receives the same props as `AttachmentCard` and owns every state, action and accessible name of the card. Without a provider, or below one with no `component`, the built-in square tile renders.

Every package that renders an `AttachmentCard` must resolve this package to the same installed copy as the host, or the provider does not reach them.

A refusal applies to every tile type, including an image presented as a link. When the host sets `attachment.isPreviewBlocked` (the chat app does, through the policy-aware preview resolver), the built-in tile renders a read-only placeholder with `labels.blockedImageLabel`, no image element, no click, download or retry action, and only the separate remove button when `onRemove` is given. A custom `component` receives the same `isPreviewBlocked` flag and must not fall back to `url`, `referenceUrl` or `data` for it. `AttachmentGroup` also leaves a blocked attachment out of "Download all".

```tsx
import {
  AttachmentCardProvider,
  type AttachmentCardProps,
} from '@epam/ai-dial-attachment-input';

const RowCard: FC<AttachmentCardProps> = ({ attachment, onClick }) => (
  <button type="button" onClick={() => onClick?.(attachment.id)}>
    {attachment.name}
  </button>
);

<AttachmentCardProvider component={RowCard}>
  <App />
</AttachmentCardProvider>;
```

### FileDndOverlay

Full-area drag-and-drop overlay. Set `isAttachmentsAllowed={false}` to render the denied state, which suppresses the drop instead of forwarding it.

```tsx
import { FileDndOverlay } from '@epam/ai-dial-attachment-input';

<FileDndOverlay
  isVisible={isDragging}
  isAttachmentsAllowed={isAttachmentsAllowed}
  labels={{ title: 'Drop files to attach' }}
/>;
```

## Hooks

### useClipboardPaste

Returns a `handlePaste` handler for a textarea. Pasted images become image attachments; pasted text longer than `threshold` characters becomes a pasted-text attachment instead of inline input content.

`screenshotName` is a template, not the final name: the paste timestamp is inserted before the extension (`Screenshot 2026-09-14 09-05-03.png`), and a paste carrying several images appends the item's position, so each pasted image is stored under its own name.

```tsx
import { useClipboardPaste } from '@epam/ai-dial-attachment-input';

const { handlePaste } = useClipboardPaste(handleAttachments, 1000, {
  screenshotName: 'Screenshot.png',
  pastedTextName: 'Pasted text',
});

<textarea onPaste={handlePaste} />;
```

### usePreviewSkeletonAnnouncement

Collects the image tiles of one list whose preview skeleton is drawn, so the list announces their loading once.

```tsx
import {
  AttachmentCard,
  usePreviewSkeletonAnnouncement,
} from '@epam/ai-dial-attachment-input';
import { LiveRegion, LiveRegionElement } from '@epam/ai-dial-ui-kit';

const { hasDrawnPreviewSkeleton, handlePreviewSkeletonChange } =
  usePreviewSkeletonAnnouncement();

<>
  <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
    {hasDrawnPreviewSkeleton ? 'Loading image' : ''}
  </LiveRegion>
  {attachments.map((attachment) => (
    <AttachmentCard
      key={attachment.id}
      attachment={attachment}
      onPreviewSkeletonChange={handlePreviewSkeletonChange}
    />
  ))}
</>;
```

### useLazyImageLoad

Defers image loading until the element is visible, and reports the load state so the caller can keep a skeleton up.

```tsx
import {
  useLazyImageLoad,
  LazyImageLoadStatus,
} from '@epam/ai-dial-attachment-input';

const { imageRef, imageLoadStatus } = useLazyImageLoad({
  enabled: isVisible,
  src: previewUrl,
});

<img
  ref={imageRef}
  alt={fileName}
  className={
    imageLoadStatus === LazyImageLoadStatus.Loaded ? 'opacity-100' : 'opacity-0'
  }
/>;
```

`LazyImageLoadStatus` values: `Idle`, `Loading`, `Loaded`, `Error`.

## Utilities

```tsx
import {
  generateAttachmentId,
  getAttachmentCardState,
  getAttachmentIcon,
  getExtFromContentType,
  getNameWithoutExtension,
  mimeTypesToExtensionLabels,
  isMimeTypeAllowed,
  MAX_UPLOADS_PER_MINUTE,
  ATTACHMENT_COLLAPSE_THRESHOLD,
} from '@epam/ai-dial-attachment-input';

// Check if a file type is permitted (an empty allowlist permits nothing).
// Both sides are canonicalized, so a declared 'text/json' permits 'application/json'.
const isAllowed = isMimeTypeAllowed(file.type, allowedMimeTypes);

// Convert MIME types to a human-readable extension label string
const label = mimeTypesToExtensionLabels(['image/png', 'application/pdf']);

// Resolve an extension and a Tabler icon from a content type
const ext = getExtFromContentType(file.type);
const Icon = getAttachmentIcon(file.type);

// Derive everything a card needs to render (visual state, type label, preview)
const cardState = getAttachmentCardState(attachment, typeLabels);
```

## Public class names

Every tray and tile element a host is likely to restyle carries a stable
`dial-ai-*` class in addition to its internal classes. Target those instead of
hashed CSS-module names, DOM order, or ARIA attributes — all three change
without notice. The names are exported so you never hardcode them:

```tsx
import { ATTACHMENT_INPUT_CLASS } from '@epam/ai-dial-attachment-input';

ATTACHMENT_INPUT_CLASS.tile; // 'dial-ai-attachment-tile'
```

| Class                              | Element                                                   |
| ---------------------------------- | --------------------------------------------------------- |
| `dial-ai-attachment-tray`          | The tray's `role="list"` root                             |
| `dial-ai-attachment-tray-item`     | Each `role="listitem"` wrapper in the tray                |
| `dial-ai-attachment-tile`          | The square tile, for both image and non-previewable files |
| `dial-ai-attachment-tile-selected` | The tile when selected, **additive** to the tile class    |
| `dial-ai-attachment-tile-name`     | The tile's filename element                               |
| `dial-ai-attachment-tile-type`     | The tile's type and size row                              |
| `dial-ai-attachment-tile-action`   | Every corner action: download, retry, open-link, remove   |

A selected tile carries both `dial-ai-attachment-tile` and
`dial-ai-attachment-tile-selected`, so one rule can style all tiles and a second
can style the selected case. An empty tray renders nothing at all, so no class
is emitted.

These classes carry no declarations of their own, so they change nothing until
you style them.

### Replacing fragile selectors

| Instead of                                        | Use                                       |
| ------------------------------------------------- | ----------------------------------------- |
| `[role='list'][aria-label='Attached files']`      | `.dial-ai-attachment-tray`                |
| `[role='listitem']`                               | `.dial-ai-attachment-tray-item`           |
| `[class*='_tile_']`                               | `.dial-ai-attachment-tile`                |
| `[class*='_selected_']`                           | `.dial-ai-attachment-tile-selected`       |
| `[class*='_nameText_']` / `[class*='_typeText_']` | `.dial-ai-attachment-tile-name` / `-type` |
| `[class*='_actionButton_']`                       | `.dial-ai-attachment-tile-action`         |

The `aria-label` selector deserves a specific warning: the tray's label is
localisable through `labels.ariaLabel`, so selecting by `'Attached files'`
breaks the moment your app translates it. Never use an ARIA attribute as a
styling hook.

Hover-reveal for the corner actions still comes from the tile's
`group/attachment-tile` and the actions'
`group-hover/attachment-tile:opacity-100` utilities. Those are Tailwind
utilities in this package's JSX, not rules in its stylesheet, so they only
apply when your own Tailwind build scans this package.

### Stability

A `dial-ai-*` class is public API: renaming it, removing it, or moving it to a
different element is a breaking change, announced in the release notes and
recorded here with its replacement. The element itself stays free — its Tailwind
utilities, its CSS-module class, and its position in the DOM may all change.

Your own overrides are responsible for direction: the class names are
direction-agnostic and identical under `dir="rtl"`, so use CSS logical
properties (`margin-inline-start`, `inset-inline-end`) rather than physical ones.

The full convention — naming grammar, why not BEM, and the rules these classes
follow — is in
[`openspec/lib-styling-guide.md`](../../openspec/lib-styling-guide.md).

## Types

Props, labels, colors, typography, and styles interfaces are exported for every
component: `AttachmentCardProps` / `AttachmentCardLabels` /
`AttachmentCardColors` / `AttachmentCardTypography` / `AttachmentCardStyles` /
`AttachmentCardState` / `AttachmentTypeLabels`, `AttachmentTrayProps` /
`AttachmentTrayLabels` / `AttachmentTrayStyles`, `AttachmentGroupProps` and its
label/color/typography/style companions, `FileDndOverlayProps` and its
companions, the `FileAttachment*` row types, and `UseClipboardPasteLabels`.
