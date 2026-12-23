## Why

The attachment canvas opens at about half of the room the navigation sidebar
leaves and can be dragged no wider than `usePanelMaxWidth()`, which always keeps
400 px of chat area (`MIN_CONTENT_AREA_WIDTH` in
`apps/chat/src/constants/layout.ts:2`). Reading or reviewing a long document,
a wide spreadsheet or a PDF in that space is cramped, and there is no way to
give the document the whole screen. Issue
[#10139](https://github.com/epam/ai-dial-chat/issues/10139) asks for a button
that switches the panel to full width.

## What Changes

- **Problem**: the canvas cannot take more than the width that leaves 400 px of
  chat area; users who work on a document in the canvas have no full-width mode.
- **Solution**:
  - `AttachmentCanvas` (`libs/attachment-canvas`) gets a header toggle button,
    placed after the content actions and before the close button: **Expand to
    full width** (`IconArrowsMaximize`) / **Exit full width**
    (`IconArrowsMinimize`). It is shown on desktop only — on phones the panel
    already fills the viewport, and on tablets the bounded overlay already
    spans the available width minus 32 px.
  - In full width the panel fills the whole area to the inline-end of the
    navigation sidebar: the conversation (or the `/files` grid, or the project
    page) is hidden and made unreachable to keyboard and assistive tech,
    drag-to-resize is off, and the navigation sidebar stays where it is.
  - Full width is canvas state: `AttachmentCanvasProvider` owns `isFullWidth`
    and `toggleFullWidth()`, and `closeCanvas()` resets it, so a route change or
    the close button always returns to the side-panel layout. Opening another
    attachment while the canvas is already open keeps full width.
  - `AttachmentCanvasContainer` shows the toggle only when the host opts in with
    a new `isFullWidthToggleEnabled` prop (default `false`), because only the
    host can hide its own main content. `apps/chat` opts in and hides `<main>`
    while the canvas is full width.
  - Two new labels: `fullWidthLabel` / `exitFullWidthLabel` on
    `AttachmentCanvasLabels`, filled by the app from
    `AttachmentCanvasI18nKeys.FullWidthLabel` / `ExitFullWidthLabel`.
- **Alternatives considered**:
  1. *State in `apps/chat` only* (a `useState` in `app.tsx` passed down as
     props) — rejected: the app would also have to reset it on every close path
     (close button, pathname change, panel exclusion), duplicating
     `closeCanvas()`; the canvas context already owns open/close state.
  2. *Raise `maxWidth` so drag-resize can reach the edge* — rejected: a drag is
     not a one-click mode, the conversation would stay mounted at near-zero
     width, and the 400 px floor exists to keep the chat usable.
  3. *Browser Fullscreen API on the panel* — rejected: it also hides the
     navigation sidebar and browser chrome, exits on Escape outside our
     control, and behaves inconsistently with the sandboxed iframes the canvas
     hosts (HTML, visualizers, MCP Apps).
  4. **Picked**: canvas-context state + host-hidden main content (above).
- **Non-goals**:
  - Persisting full width across sessions or canvas openings (panel width is
    not persisted today either).
  - Hiding or collapsing the navigation sidebar.
  - A full-width mode on phones or the tablet bounded overlay.
  - A keyboard shortcut; the header button is reachable by Tab.
  - Changing MCP App display modes (`useMcpAppHostAdapter('fullscreen')` is
    unrelated and unchanged).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `canvas`: adds a requirement for the desktop full-width toggle — the button,
  its labels and accessibility, what the panel and the host's main content do
  in full width, and when full width resets.

## Acceptance criteria

- On desktop the canvas header shows **Expand to full width** whenever the
  panel is open (also while content loads); activating it makes the panel fill
  everything to the inline-end of the navigation sidebar, and the button then
  reads **Exit full width** and restores the previous width.
- While full width, the conversation / `/files` / project page is not rendered
  visibly, is not reachable by Tab and is not exposed to assistive tech; the
  resize handle is gone.
- Closing the canvas, or any `pathname` change, leaves full width; the next
  opening starts in the side-panel layout.
- The toggle is absent on phones and on the tablet bounded overlay, and absent
  for hosts that do not pass `isFullWidthToggleEnabled`.
- Works in RTL (panel stays physically right-anchored; the maximize/minimize
  icons are not mirrored), and both labels are translated.
- `npm run validate:docs`, lib and app tests and lint pass.

## Impact

- **Shared lib touched (scope flag)**: `libs/attachment-canvas` — context
  (`AttachmentCanvasContext.tsx`), `AttachmentCanvas`, `AttachmentCanvasContainer`,
  the labels/props models and `README.md`. The change is additive and
  host-agnostic: the lib knows nothing of routes, `<main>` or the navigation
  sidebar; the host decides to opt in and hides its own content using the
  `isFullWidth` value the context exposes.
- **Cross-repo (scope flag)**: turning resizing off through the kit's
  `ConditionalResizableContainer` drops its wrapper and remounts the canvas body
  (iframes reload, PDF/XLSX lose position). The fix adds `disabled` to
  `ResizableContainer` and `keepMounted` to `ConditionalResizableContainer` in
  `@epam/ai-dial-ui-kit`, and `isResizeLocked` to `SidebarPanel` in
  `libs/sidebar` (design D7). This change cannot merge before that kit release.
- `apps/chat`: `apps/chat/src/app/app.tsx` (opt in, hide `<main>`),
  `apps/chat/src/constants/i18n-keys/attachment-canvas.ts`,
  `apps/chat/src/i18n/locales/en.json`.
- **i18n**: two new user-visible strings — "Expand to full width", "Exit full width".
- **Loading skeletons**: none — no new server-loaded surface; the existing
  canvas skeleton keeps working at any width.
- **Feature flags**: not gated by `ENABLED_FEATURES`; follows the existing
  canvas rendering rules (`OverlayFeature.AttachmentsManager` on conversation
  routes).
- **Backward compatibility / rollback**: non-breaking. New props and context
  fields are optional/additive; hosts that do not opt in see no change.
  Reverting the change (or removing `isFullWidthToggleEnabled` from `app.tsx`)
  restores today's behaviour.
- **Closest existing patterns**: the canvas context's open/close state
  (`libs/attachment-canvas/src/context/AttachmentCanvasContext.tsx:129`,
  `closeCanvas`) and the header icon buttons in
  `libs/attachment-canvas/src/components/AttachmentCanvas/AttachmentCanvas.tsx:273`
  (`rightActions`); `IconArrowsMaximize` is already used by
  `HtmlInlinePreviewView` and `InlineGroupedVisualizer` in the same lib.
