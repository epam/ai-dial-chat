# @epam/ai-dial-share

## Overview

Provides the `SharePopover` UI component, a scannable `QrCode` view, and the associated share-link types for sharing catalog deployments in AI DIAL Chat. The component is host-agnostic: it receives all runtime data (URL, loading state, error, access levels) via props and calls back via `onAccessChange` and `onClose`. The consuming app is responsible for fetching share-link data, mapping the entity type to `canEditAccess`, and passing translated strings.

## Installation

```json
{
  "dependencies": {
    "@epam/ai-dial-share": "*"
  }
}
```

Import the stylesheet once in the consuming app:

```ts
import '@epam/ai-dial-share/styles.css';
```

## Peer Dependencies

- `react` ^19.2.8
- `@epam/ai-dial-ui-kit`
- `@epam/ai-dial-chat-shared`

## Components

### SharePopover

Share popover with a link body and a QR body, plus per-level access control.
`access` is a list, so a link can grant view and edit at once. `url` is
`undefined` while `isLoading` is `true`. Exported as the module's default and as
a named export.

```tsx
import { SharePopover, ShareLinkAccess } from '@epam/ai-dial-share';

<SharePopover
  url={shareLink?.url}
  isLoading={isLoading}
  error={error}
  access={shareLink?.access ?? [ShareLinkAccess.View]}
  canEditAccess={isEditableEntityType}
  onAccessChange={handleAccessChange}
  onClose={handleClose}
  labels={{ title: 'Share' }}
/>;
```

#### Loading state

While `isLoading` is `true` only the link is a skeleton: the URL in the link
view and the QR code in the QR view, both drawn with the kit's
`SkeletonShimmer` and timed by `useSkeletonTiming`. The header, the access
control, the notes and the actions stay rendered, so the user can change the
access level while a link is created; Copy and the QR actions are disabled
until the link is there, and the trigger shows the level the user picked until
the host passes the new `access`. A link that arrives within the kit's show
delay draws no skeleton. Once a skeleton is drawn, `labels.loadingLabel`
(default `'Creating share link…'`) is announced through a status region the
popover keeps mounted, and the link, its expiry note or the error crossfade in
once loading ends.

The skeleton takes its colours from the kit's `SkeletonTone`. The former
`styles.colors.skeletonColor` field (the `--shp-skeleton-color` custom
property) has been removed; a host that set it can drop it.

#### Dependencies slot

`dependenciesSlot` is an optional `ReactNode` the host places after the expiry
note, for content about what the link grants besides the shared item (the
host decides what it holds; the popover knows nothing about it). It renders in
a flex column capped at `40vh` that never overflows sideways and uses logical
spacing only, so the link and the actions stay at the top and reachable on a
phone. The container is the slot's only scroller: its children keep their
content height (`*:shrink-0`) and scroll together, headings included, so a
host's lists need no scrolling of their own. While the content is taller than
the cap the container becomes a keyboard-focusable `region` named by
`labels.dependenciesRegionLabel` (default `'What the link includes'`), so arrow
keys scroll it; while it fits, or holds only visually hidden live regions, it
has no role, name or tab stop. Overflow is measured with `useIsVerticallyClamped`
from `@epam/ai-dial-chat-shared` (a `ResizeObserver` on the container, which
changes size whenever the content crosses the cap). The lib hardcodes no colour
or typography there: the slot's own content brings its own.

The popover's status region never repeats the slot's text; a slot that updates
over time keeps its own live regions mounted. While the slot holds only
visually hidden live regions, the container adds no empty space below the
expiry note. Omit the prop and nothing is rendered.

```tsx
import { SharePopover, ShareLinkAccess } from '@epam/ai-dial-share';

<SharePopover
  url={shareLink?.url}
  isLoading={isLoading}
  error={error}
  access={shareLink?.access ?? [ShareLinkAccess.View]}
  canEditAccess
  onAccessChange={handleAccessChange}
  onClose={handleClose}
  dependenciesSlot={<IncludedItems items={includedItems} />}
/>;
```

`nestedItemsNote` stays an optional label for hosts that show one static
sentence instead of a slot.

#### QR view actions

The QR body shows **Copy** and **Download** buttons under the code:

- **Copy** writes the QR code to the clipboard as a PNG image. When the browser
  cannot put an image on the clipboard (no `ClipboardItem`, or the write is
  refused), it copies the share URL as text instead. Either way the button
  briefly reads "Copied" and a polite live region announces it.
- **Download** saves the QR code as a PNG file.

Both images are dark on white with a quiet-zone margin, whatever the active
theme, so they stay scannable. They are rasterized from the rendered SVG
through a `data:` image, so the host's Content Security Policy must allow
`data:` in `img-src`; otherwise Copy falls back to the URL text and Download
does nothing.

Override the strings through `labels` — all four are optional:

```tsx
<SharePopover
  {...props}
  labels={{
    qrCopyButtonLabel: 'Copy', // default
    qrCopiedButtonLabel: 'Copied', // default
    qrDownloadButtonLabel: 'Download', // default
    qrDownloadFileName: 'share-qr-code.png', // default
  }}
/>
```

### QrCode

QR rendering of the share link, scannable to open it on another device. Used by
`SharePopover`'s QR body, and exported for hosts that need it standalone. The
standalone component renders the code only — the Copy and Download actions
belong to `SharePopover`. Pass the optional `svgRef` to receive the rendered
`<svg>` element.

The QR renderer (`react-qr-code`) loads through a dynamic import when
`QrCode` first mounts, so it stays out of a host's initial bundle. The labelled
frame renders immediately at its final size; `svgRef.current` stays `null` until
the code has rendered, and the frame stays empty if the import fails.

```tsx
import { QrCode } from '@epam/ai-dial-share';
import { useRef } from 'react';

const svgRef = useRef<SVGSVGElement>(null);

<QrCode
  value={shareLink.url}
  labels={{ ariaLabel: 'Share link QR code' }}
  svgRef={svgRef}
/>;
```

## Enums

```tsx
import { ShareLinkAccess, SharePopoverView } from '@epam/ai-dial-share';

ShareLinkAccess.View; // 'view'
ShareLinkAccess.Edit; // 'edit'

SharePopoverView.Link; // 'link' — the copyable-link body
SharePopoverView.Qr; // 'qr' — the QR-code body
```

## Types

```tsx
import type {
  SharePopoverProps,
  SharePopoverLabels,
  SharePopoverStyles,
  SharePopoverColors,
  SharePopoverTypography,
  QrCodeProps,
  QrCodeLabels,
  QrCodeStyles,
  QrCodeColors,
  ShareLinkData,
} from '@epam/ai-dial-share';
```

`ShareLinkData` — `{ url: string; expiresInDays?: number; expiresInHours?: number; access: ShareLinkAccess[] }` —
is the shape the host's share-link seam returns; the popover takes its fields as
individual props rather than the object. Both expiry values are rounded up, so a
link that lives less than a day has `expiresInDays: 1` — use `expiresInHours`
to word that case in hours. Both are absent when the host cannot determine the
link's expiry — leave `expiryNote` `undefined` in that case and the popover
renders no note.

## Public class names

A host embedding this package cannot style it through its CSS-module locals —
they are hashed at build time — nor through DOM order or ARIA attributes, which
are structure and accessibility contracts rather than styling ones. Selected
elements therefore carry a stable public class.

| Key       | Class                | Element                                                                    |
| --------- | -------------------- | -------------------------------------------------------------------------- |
| `popover` | `dial-share-popover` | The popover's `role="dialog"` root, which carries the themed CSS variables |

```tsx
import { SHARE_CLASS } from '@epam/ai-dial-share';

SHARE_CLASS.popover; // 'dial-share-popover'
```

The popover's `aria-label` is its localisable title, so it was never usable as
a selector — this class replaces it.

The classes carry no declarations of their own: nothing in `styles.css`
selects on them, so they change nothing until a host writes a rule. Renaming
one, or moving it to a different element, is a breaking change. The convention
is in [`openspec/lib-styling-guide.md`](../../openspec/lib-styling-guide.md).

Write host overrides with CSS logical properties (`margin-inline-start`,
`inset-inline-end`) so they keep working under `dir="rtl"`.
