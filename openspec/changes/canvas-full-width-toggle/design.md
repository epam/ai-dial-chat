## Context

The attachment canvas (`libs/attachment-canvas`) is rendered by `apps/chat/src/app/app.tsx`
as a sibling of `<main id="main-content">` inside the layout row
`div.relative.flex.flex-row`, after `SidebarNavigation`. `AttachmentCanvas` draws
itself with `SidebarPanel` from `@epam/ai-dial-sidebar`:

- `SidebarPanel`'s wrapper is `h-full shrink-0 …` plus the canvas class list. The
  canvas adds `mobile:w-full mobile:max-w-full` while open, which already makes
  `SidebarPanel`'s `hasFullWidthClass` check true, so the wrapper carries no inline
  width while open; the desktop width lives on the kit `ConditionalResizableContainer`
  (`width`, `minWidth`, `maxWidth`).
- `ConditionalResizableContainer` with `enabled={false}` renders its children with
  no wrapper and no width (kit docs), so the `<aside>` (`w-full`) takes the
  wrapper's width. Because the wrapper disappears, toggling `enabled` changes
  the element tree above the `<aside>` and React **remounts the whole canvas
  body** — an MCP App or HTML iframe reloads, a PDF or spreadsheet loses its
  position. A probe test confirmed the `<aside>` is a new node after the switch.
- `SidebarPanel` keeps the user's dragged width in `currentWidthRef` /
  `userChosenWidthRef` across re-renders as long as `defaultWidth` does not change.

Open/close state, content, file name and the retry callback are owned by
`AttachmentCanvasProvider` (`libs/attachment-canvas/src/context/AttachmentCanvasContext.tsx`);
every close path (close button, `pathname` change via
`useConversationPanelRouteState`, source-panel exclusion) ends in `closeCanvas()`.

`isMobile` (`useIsMobile`) is true below the desktop breakpoint; `isTablet`
(`useIsTablet`, 768–1279 px) switches the canvas to the bounded overlay
(`isBoundedOverlay`), which already spans the available width minus 32 px.

## Goals / Non-Goals

**Goals:**

- One-click switch between the side-panel layout and a full-width canvas on desktop.
- Full width covers the whole area to the inline-end of the navigation sidebar on
  every route that renders the canvas (conversation, `/files`, project pages).
- The hidden page content is unreachable by keyboard and assistive tech.
- The lib stays host-agnostic; hosts opt in.

**Non-Goals:**

- Persisting the mode; hiding the navigation sidebar; phone/tablet full width;
  keyboard shortcuts; MCP App display-mode changes.

## Decisions

### D1. State lives in `AttachmentCanvasProvider`

Add to `AttachmentCanvasContextValue`:

- `isFullWidth: boolean` — `false` initially.
- `toggleFullWidth: () => void` — stable `useCallback` flipping the flag.

`closeCanvas()` sets `isFullWidth` to `false`; `openCanvas` / `openCanvasLoading`
leave it unchanged, so replacing the content of an already open canvas keeps the
mode. Both fields join the existing memoized context value (add them to the
`useMemo` deps).

*Alternative*: a `useState` in `app.tsx` passed as props — rejected because every
close path would need its own reset, duplicating `closeCanvas()`.

### D2. `AttachmentCanvas` stays controlled; the toggle is opt-in

New optional `AttachmentCanvasProps`:

- `isFullWidth?: boolean` (default `false`)
- `onToggleFullWidth?: () => void`

New `AttachmentCanvasLabels` fields with English defaults:
`fullWidthLabel = 'Expand to full width'`, `exitFullWidthLabel = 'Exit full width'`.

The button renders when `onToggleFullWidth != null && !isMobile && !isBoundedOverlay`
— including while `isLoading`, because it is panel chrome, not content. It is a kit
`GhostIconButton` with `IconArrowsMaximize` / `IconArrowsMinimize`
(`size={DIAL_ICON_SIZE.LG}`, `stroke={DIAL_KIT_ICON_STROKE}`, `aria-hidden`),
`aria-label` and `tooltipProps.tooltip` set to the current label. It is the last
item of `rightActions`, so it sits immediately before `SidebarPanel`'s close
button. The `rightActions` guard grows a `showFullWidthToggle` term.

No `aria-pressed`: the label itself names the action and changes with the state
(a changing label plus `aria-pressed` would announce a contradiction). Focus stays
on the same button element across the toggle because it is the same React node.

*Effective* full width = `isFullWidth && !isMobile && !isBoundedOverlay`. When
effective:

- `resizable` stays as it is and `SidebarPanel` gets the new `isResizeLocked`
  prop (D7) → no resize handle, no pinned width, and no remount.
- The panel class list gains `min-w-0 flex-1 shrink w-full` (after the existing
  classes so `mergeClasses` lets `shrink` win over `shrink-0`) so the wrapper
  fills the remaining row instead of overflowing past the navigation sidebar.

Leaving full width re-enables the resizable container, which reads
`SidebarPanel`'s retained controlled width, so the previous — possibly
dragged — width comes back.

`AttachmentCanvasContainer` gets `isFullWidthToggleEnabled?: boolean` (default
`false`). When `true` it reads `isFullWidth` / `toggleFullWidth` from the context
and forwards them; otherwise it passes neither, so existing hosts see no button.
The container also forwards the two new labels like every other label.

*Why opt-in*: only the host can hide its main content; a host that does not would
get a flex-1 canvas squeezed against its still-visible content.

### D3. The host hides its own main content

`app.tsx` reads `isFullWidth` from `useAttachmentCanvas()` (it already reads
`isOpen` and `closeCanvas`) and derives
`isCanvasFullWidth = isCanvasOpen && isFullWidth && !isMobile` (`isMobile` is
already true on tablet). While `isCanvasFullWidth`:

- `<main>` gets the `hidden` attribute. Tailwind's preflight turns it into
  `display: none !important`, which beats the element's `flex` class, and it
  removes `<main>` from layout, tab order and the accessibility tree in one step,
  avoiding a zero-width but still-rendered conversation. The attribute (rather
  than the `hidden` utility class) is also what jsdom and Testing Library honour,
  so the app spec can assert it through role queries. The existing
  `inert={isMobile && isNavOpen}` stays as is.
- The sources panel needs nothing: it is already mutually exclusive with the canvas.

`app.tsx` passes `isFullWidthToggleEnabled` to `McpAppCanvasContainer` (which
spreads props into `AttachmentCanvasContainer`) and fills the two labels with
`t(AttachmentCanvasI18nKeys.FullWidthLabel)` / `t(…ExitFullWidthLabel)`.

Hiding `<main>` unmounts nothing — the conversation, its scroll position and an
in-flight stream stay mounted, so exiting full width restores the view as it was.

*Alternative*: `inert` + `w-0` on `<main>` — rejected: `min-w-0 flex-1` content
still lays out and reflows its virtualized lists at zero width; `display: none`
is cheaper and simpler.

### D4. Library isolation

The lib learns no host detail: it exposes a boolean and a callback, and a host
flag that turns the control on. Routes, `<main>`, the navigation sidebar and the
breakpoint policy stay in `app.tsx`. No new dependency (`IconArrowsMaximize` /
`IconArrowsMinimize` come from `@tabler/icons-react`, already a dependency of the
lib). `libs/sidebar` gains one generic prop (D7) and nothing canvas-specific.

### D5. i18n, RTL, theming

- Keys in `apps/chat/src/constants/i18n-keys/attachment-canvas.ts`:
  `FullWidthLabel = 'attachmentCanvas.fullWidthLabel'` ("Expand to full width"),
  `ExitFullWidthLabel = 'attachmentCanvas.exitFullWidthLabel'` ("Exit full width"),
  values in `apps/chat/src/i18n/locales/en.json`.
- RTL: the panel stays physically right-anchored (existing rule); the classes
  added are direction-neutral; the maximize/minimize arrows are symmetric and are
  not mirrored.
- No new colors or typography; the button inherits the header's existing ghost
  button styling.

### D6. Memoisation

`toggleFullWidth` is a `useCallback` with no deps; the context value stays in its
`useMemo`. `AttachmentCanvas` and `AttachmentCanvasContainer` are already
`memo`; the new props are a boolean and a stable callback, so no new object props
are introduced.

### D7. Keep the resizable container mounted (kit + sidebar)

Turning resizing off must not remount the canvas body, so the switch happens in
the kit, not by dropping the wrapper:

- **`@epam/ai-dial-ui-kit`** (separate repo, `c:\projects\ai-dial-ui-kit`):
  `ResizableContainer` gets `disabled?: boolean` — the same `Resizable` stays
  mounted with its handles off and a controlled `100%` width, ignoring
  `minWidth`/`maxWidth`/`width`; re-enabling restores the previous width.
  `ConditionalResizableContainer` gets `keepMounted?: boolean` (default
  `false`, so its current contract is unchanged): while `enabled` is false it
  renders the disabled container instead of dropping it. Additive, not breaking.
- **`libs/sidebar`**: `SidebarPanel` gets `isResizeLocked?: boolean` (default
  `false`). It passes `enabled={resizable && isOpen && !isResizeLocked}` and
  `keepMounted={resizable && isOpen}` to `ConditionalResizableContainer`, so a
  locked open panel keeps its container, has no handle, and fills its wrapper.
  Closing still drops the wrapper exactly as today.
- **`libs/attachment-canvas`**: `AttachmentCanvas` passes
  `isResizeLocked={isEffectivelyFullWidth}` and leaves `resizable` as before.

*Alternatives*: a host-computed pixel width with `minWidth = maxWidth` (no kit
change, but a focusable handle that does nothing stays on screen), or accepting
the remount (loses document state, against the issue's goal). Rejected after
discussion with the user.

The chat side of D7 waits for a kit release that contains the two props; the
chat repo then bumps `@epam/ai-dial-ui-kit` in the root and every lib manifest
that declares it.

## Risks / Trade-offs

- [The wrapper's `shrink-0` beats `shrink` in the merged class list] → assert the
  class order in the `AttachmentCanvas` spec and check the computed width in the
  running app on desktop with the sidebar expanded and collapsed.
- [Toggling full width remounts the canvas body] → resolved by D7; an
  `AttachmentCanvas` test asserts the `<aside>` node survives the switch.
- [The chat change depends on an unreleased kit version] → the lib and app parts
  that do not touch `SidebarPanel` are done; D7's chat part lands after the kit
  release, before this change merges.
- [Resizing the window across the desktop breakpoint while full width] → the
  effective flag is derived from `isMobile`/`isBoundedOverlay`, so below desktop
  the canvas falls back to its phone/tablet layout and `<main>` reappears; back on
  desktop full width resumes. No reset effect needed.
- [Width transition] → with no inline width on the wrapper the switch is instant,
  not animated; acceptable and consistent with `motion-reduce`.
- [MCP App / visualizer iframes resize] → they already handle container resizes
  from drag-resize; no new contract.

## Migration Plan

Additive, no data or API migration. Ship lib and app together (same repo).
Rollback: remove `isFullWidthToggleEnabled` from `app.tsx` to hide the feature,
or revert the commit.

## Open Questions

None blocking. Product may later want the mode remembered for the session; the
context state makes that a small follow-up.
