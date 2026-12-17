## ADDED Requirements

### Requirement: The canvas can switch to full width on desktop

`AttachmentCanvasProvider` (`libs/attachment-canvas/src/context/AttachmentCanvasContext.tsx`) SHALL own the full-width state: `useAttachmentCanvas()` SHALL expose `isFullWidth` (initially `false`) and a stable `toggleFullWidth()` that flips it. `closeCanvas()` SHALL reset `isFullWidth` to `false`; `openCanvas` and `openCanvasLoading` SHALL leave it unchanged, so replacing the content of an open canvas keeps the mode.

`AttachmentCanvas` SHALL accept optional `isFullWidth` and `onToggleFullWidth` props and SHALL render a header toggle button when `onToggleFullWidth` is supplied, `isMobile` is `false` and `isBoundedOverlay` is `false` — including while content loads. The button SHALL be a kit `GhostIconButton`, the last of the header's content actions and directly before the close button, showing `IconArrowsMaximize` with the `fullWidthLabel` (default `"Expand to full width"`) when not full width and `IconArrowsMinimize` with the `exitFullWidthLabel` (default `"Exit full width"`) when full width; the current label SHALL be both its `aria-label` and its tooltip, it SHALL NOT carry `aria-pressed`, and its icon SHALL carry `stroke={DIAL_KIT_ICON_STROKE}`. While `isFullWidth` is `true` on desktop, the panel SHALL NOT be resizable and SHALL fill the remaining width of its flex row. Leaving full width SHALL restore the width the panel had before, including a width the user dragged. Switching in either direction SHALL NOT remount the panel's content, so an iframe does not reload and a document keeps its position.

`AttachmentCanvasContainer` SHALL forward `isFullWidth` and `toggleFullWidth` from the context only when its `isFullWidthToggleEnabled` prop is `true` (default `false`), so a host that does not opt in shows no toggle.

`apps/chat/src/app/app.tsx` SHALL opt in, fill the labels with `t(AttachmentCanvasI18nKeys.FullWidthLabel)` (`attachmentCanvas.fullWidthLabel`, "Expand to full width") and `t(AttachmentCanvasI18nKeys.ExitFullWidthLabel)` (`attachmentCanvas.exitFullWidthLabel`, "Exit full width"), and, while the canvas is rendered (mounted on a route that allows it: the file manager, a project page, or a conversation with the attachments-manager overlay feature on), open, full width and the viewport is desktop, SHALL hide `<main id="main-content">` with the `hidden` attribute (`display: none`), so the conversation, the `/files` page or the project page is neither visible, focusable nor exposed to assistive tech. The navigation sidebar SHALL stay as the user left it. The hidden content SHALL stay mounted, and a hidden conversation SHALL keep its scroll position: `useConversationScroll` ignores resize observations while its scroller has no layout. If the canvas stops being rendered while full width (for example an overlay host turns the attachments manager off), `<main>` SHALL show again.

The feature SHALL NOT be gated behind `ENABLED_FEATURES`; it follows the canvas's existing rendering rules. RTL: the panel stays physically right-anchored and the maximize/minimize icons SHALL NOT be mirrored. No server-loaded surface is added, so no loading skeleton changes.

#### Scenario: The desktop header offers full width

- **GIVEN** the viewport is desktop and the host passes `isFullWidthToggleEnabled`
- **WHEN** the canvas is open, with content or still loading
- **THEN** the header shows a button labelled "Expand to full width" before the close button, reachable by Tab

#### Scenario: Expanding fills the area beside the navigation sidebar

- **WHEN** the user activates "Expand to full width"
- **THEN** the panel fills the whole width to the inline-end of the navigation sidebar and has no resize handle
- **AND** `<main id="main-content">` is not displayed, so none of its controls is focusable
- **AND** the button now reads "Exit full width" and keeps focus

#### Scenario: Exiting restores the previous width

- **GIVEN** the user dragged the panel to 800 px and then expanded it
- **WHEN** the user activates "Exit full width"
- **THEN** the panel returns to 800 px, is resizable again, and the conversation is shown in the state it was left in

#### Scenario: Switching keeps the content mounted

- **GIVEN** the canvas shows an MCP App, an HTML page or a PDF
- **WHEN** the user expands it to full width and back
- **THEN** the panel's `role="complementary"` element and its content are the same DOM nodes throughout, so nothing reloads

#### Scenario: Closing or navigating leaves full width

- **GIVEN** the canvas is full width
- **WHEN** the user closes the canvas or the `pathname` changes
- **THEN** `closeCanvas()` resets `isFullWidth` to `false`, `<main>` is shown, and the next opening starts in the side-panel layout

#### Scenario: Opening another attachment keeps full width

- **GIVEN** the canvas is full width
- **WHEN** `openCanvasLoading` or `openCanvas` replaces its content
- **THEN** `isFullWidth` stays `true`

#### Scenario: No toggle on phones or the tablet overlay

- **WHEN** the canvas is open with `isMobile` true or `isBoundedOverlay` true
- **THEN** no full-width button is rendered and `<main>` is not hidden by the canvas, even if `isFullWidth` was set on desktop

#### Scenario: Hosts that do not opt in see no toggle

- **WHEN** `AttachmentCanvasContainer` is rendered without `isFullWidthToggleEnabled`
- **THEN** no full-width button is rendered
