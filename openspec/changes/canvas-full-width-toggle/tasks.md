Slicing strategy: vertical, lib first. Slice 1 makes the toggle work end to end
inside `libs/attachment-canvas` (state → button → container opt-in), slice 2 wires
`apps/chat` (i18n, opt-in, hiding `<main>`), slice 3 closes docs and verification.
Each slice is verifiable on its own; slice 2 depends on slice 1.

## 1. Lib: full-width state and toggle (`libs/attachment-canvas`)

- [x] 1.1 Add `isFullWidth` and `toggleFullWidth` to `AttachmentCanvasContextValue` in `libs/attachment-canvas/src/context/AttachmentCanvasContext.tsx`: `useState(false)`, `toggleFullWidth` as a dep-less `useCallback`, `closeCanvas` resets it, `openCanvas`/`openCanvasLoading` leave it, both fields in the memoized value and its deps; JSDoc each field.
  - Verification: `npm run test:file -- libs/attachment-canvas/src/context/tests/AttachmentCanvasContext.spec.tsx`
- [x] 1.2 Unit tests in `libs/attachment-canvas/src/context/tests/AttachmentCanvasContext.spec.tsx`: starts not full width; toggle flips it twice; `closeCanvas` resets it; `openCanvas`/`openCanvasLoading` keep it; `toggleFullWidth` identity is stable across renders.
  - Verification: same file as 1.1
- [x] 1.3 Add `fullWidthLabel` / `exitFullWidthLabel` to `AttachmentCanvasLabels` and `isFullWidth` / `onToggleFullWidth` to `AttachmentCanvasProps` in `libs/attachment-canvas/src/models/attachment-canvas.ts` (JSDoc with the English defaults).
  - Verification: `npm exec nx typecheck attachment-canvas`
- [x] 1.4 In `libs/attachment-canvas/src/components/AttachmentCanvas/AttachmentCanvas.tsx` render the toggle as the last `rightActions` item when `onToggleFullWidth && !isMobile && !isBoundedOverlay` (also while loading): `GhostIconButton`, `IconArrowsMaximize`/`IconArrowsMinimize` with `DIAL_ICON_SIZE.LG`, `stroke={DIAL_KIT_ICON_STROKE}`, `aria-hidden`; `aria-label` + tooltip = current label, defaults `'Expand to full width'` / `'Exit full width'`; no `aria-pressed`. When effectively full width append `w-full min-w-0 flex-1 shrink` to the panel class list and extend the `rightActions` guard. Resizing is turned off with `isResizeLocked`, not `resizable={false}`, so the panel content stays mounted (see 2a.5).
  - Verification: `npm run test:file -- libs/attachment-canvas/src/components/AttachmentCanvas/tests/AttachmentCanvas.spec.tsx`
- [x] 1.5 Component tests in `libs/attachment-canvas/src/components/AttachmentCanvas/tests/AttachmentCanvas.spec.tsx` (role/label queries): button "Expand to full width" shown on desktop with `onToggleFullWidth`, also when `isLoading`; clicking calls `onToggleFullWidth`; with `isFullWidth` it reads "Exit full width" and the resize separator is gone; absent with `isMobile`, with `isBoundedOverlay`, and without `onToggleFullWidth`; custom labels override defaults; it is ordered before the close button.
  - Verification: same file as 1.4
- [x] 1.6 In `libs/attachment-canvas/src/components/AttachmentCanvasContainer/AttachmentCanvasContainer.tsx` add `isFullWidthToggleEnabled?: boolean` (default `false`, JSDoc stating the host must hide its own main content); when `true` forward `isFullWidth`/`toggleFullWidth` from the context, otherwise forward neither; forward the two labels.
  - Verification: `npm run test:file -- libs/attachment-canvas/src/components/AttachmentCanvasContainer/tests/AttachmentCanvasContainer.spec.tsx`
- [x] 1.7 Container tests in `AttachmentCanvasContainer.spec.tsx`: no toggle without the prop; with the prop, clicking it flips the label and closing the canvas then reopening starts at "Expand to full width".
  - Verification: same file as 1.6
- [x] 1.8 Architecture guard: confirm the lib diff adds no routes, `<main>`/`document` queries, app contexts, env, feature flags, storage or analytics — only a boolean, a callback, labels and an opt-in prop. `libs/sidebar` gains one narrow prop, `SidebarPanel` `isResizeLocked` (task 2a.4), because `resizable={false}` remounted the panel content; no CSS overrides.
- [x] 1.9 Update `libs/attachment-canvas/README.md`: `AttachmentCanvas` props (`isFullWidth`, `onToggleFullWidth`, the two labels with defaults), `AttachmentCanvasContainer` (`isFullWidthToggleEnabled` and the host's duty to hide its main content), and the `AttachmentCanvasProvider / useAttachmentCanvas` section (`isFullWidth`, `toggleFullWidth`, reset by `closeCanvas`).
  - Verification: `npm run validate:docs`
- [ ] 1.10 Slice check: `npm run verify:changed`

## 2. App: wire the toggle (`apps/chat`)

- [x] 2.1 i18n: add `FullWidthLabel = 'attachmentCanvas.fullWidthLabel'` and `ExitFullWidthLabel = 'attachmentCanvas.exitFullWidthLabel'` to `apps/chat/src/constants/i18n-keys/attachment-canvas.ts`, and `"fullWidthLabel": "Expand to full width"`, `"exitFullWidthLabel": "Exit full width"` under `attachmentCanvas` in `apps/chat/src/i18n/locales/en.json`.
  - Verification: `npm run test:file -- apps/chat/src/app/tests/app.spec.tsx`
- [x] 2.2 In `apps/chat/src/app/app.tsx` read `isFullWidth` from `useAttachmentCanvas()`, derive `isCanvasFullWidth = isCanvasOpen && isFullWidth && !isMobile`, set the `hidden` attribute on `<main id="main-content">` while it is true (keep the existing `inert` logic), pass `isFullWidthToggleEnabled` and the two `t()` labels to `McpAppCanvasContainer`.
  - Verification: `npm run test:file -- apps/chat/src/app/tests/app.spec.tsx`
- [x] 2.3 Tests in `apps/chat/src/app/tests/app.spec.tsx` (the canvas is mocked, so each test re-renders after changing the canvas context state rather than clicking the lib's button, which `AttachmentCanvas.spec.tsx` and `AttachmentCanvasContainer.spec.tsx` cover): the toggle is offered; Expand hides the main landmark and Exit shows the same `<main>` element again; closing a full-width canvas shows the same `<main>`; turning the attachments manager off in full width unmounts the canvas and shows `<main>`; on a mobile viewport `<main>` stays visible.
  - Verification: same file as 2.2
- [x] 2.3a Keep the conversation position across Expand → Exit: `useConversationScroll` (`libs/chat-hooks/src/conversation/useConversationScroll/useConversationScroll.ts`) skips its `ResizeObserver` callback while the scroller has no layout (`clientHeight === 0`), so the zero-size boxes of a hidden `<main>` are not read as "at the bottom". Regression test in `libs/chat-hooks/src/conversation/useConversationScroll/tests/useConversationScroll.spec.tsx` (hide, show, no scroll); it fails without the guard.
  - Verification: `npx vitest run --config libs/chat-hooks/vite.config.mts libs/chat-hooks/src/conversation/useConversationScroll/tests/useConversationScroll.spec.tsx`
- [x] 2.3b `apps/chat/src/app/app.tsx`: one `isCanvasRendered` boolean (mounted, and the route allows the canvas) drives both the canvas render and `isCanvasFullWidth`, so `<main>` is never hidden while no canvas, and so no Exit button, is rendered.
  - Verification: same file as 2.2
- [x] 2.4 RTL: confirm the added classes are direction-neutral (`min-w-0 flex-1 shrink w-full`, the `hidden` attribute), the maximize/minimize icons are not mirrored, and the panel stays physically right-anchored under `dir="rtl"`; add an RTL case to `AttachmentCanvas.spec.tsx` asserting the toggle renders and the icon has no `rtl:scale-x-[-1]`.
  - Verification: `npm run test:file -- libs/attachment-canvas/src/components/AttachmentCanvas/tests/AttachmentCanvas.spec.tsx`
- [ ] 2.5 Layout check in the running app (the `run` skill / Playwright) at 1440 px with the navigation sidebar expanded and collapsed, on a conversation, `/files` and a project page: the full-width panel ends at the viewport edge with no horizontal scrollbar, starts at the sidebar edge, and exiting restores a dragged width.
- [ ] 2.6 Slice check: `npm run verify:changed`

## 2a. Keep the canvas body mounted across the switch (design D7)

- [x] 2a.1 Kit (`epam/ai-dial-ui-kit`, branch `feat/resizable-container-keep-mounted`, commit `8405d498`): `ResizableContainer` `disabled` (handles off, controlled 100% width, same element tree) and `ConditionalResizableContainer` `keepMounted` (default `false`), with specs and a `KeepMounted` story.
  - Verification: `npx vitest run src/components/ResizableContainer`, `npm run typecheck`, `npx eslint src/components/ResizableContainer --max-warnings 0` in the kit repo
- [x] 2a.2 Kit: release a 0.17.x version that contains both props (owner: kit maintainers). #1072 merged to `development` as `eeb6742e` and shipped only in `0.18.0-dev.24`; 0.18 cannot be used yet because `@epam/ai-dial-react-file-manager` (up to `0.6.0-dev.12`) imports `FlexibleActionsDirection`, which 0.18 removed. Backport to `release-0.17`: https://github.com/epam/ai-dial-ui-kit/pull/1073 — merged and released as `0.17.9`.
- [x] 2a.3 Bump `@epam/ai-dial-ui-kit` to that 0.17.x release in the root `package.json` and every `libs/*/package.json` that declares it; run `npm run docs:install-matrix` and commit the regenerated doc. Bumped to `^0.17.9`; the install matrix carries no kit version and stays unchanged.
  - Verification: `npm run validate:docs`
- [x] 2a.4 `libs/sidebar/src/components/SidebarPanel/SidebarPanel.tsx` + `libs/sidebar/src/models/panel-props.ts`: add `isResizeLocked?: boolean` (default `false`, JSDoc); pass `enabled={resizable && isOpen && !isResizeLocked}` and `keepMounted={resizable && isOpen}` to `ConditionalResizableContainer`. Tests in `libs/sidebar/src/components/SidebarPanel/tests/SidebarPanel.spec.tsx`: a locked open panel has no resize separator and keeps its `complementary` node when `isResizeLocked` flips; README entry in `libs/sidebar/README.md`.
  - Verification: `npm run test:file -- libs/sidebar/src/components/SidebarPanel/tests/SidebarPanel.spec.tsx`, `npm run validate:docs`
- [x] 2a.5 `AttachmentCanvas`: pass `isResizeLocked={isEffectivelyFullWidth}` and restore `resizable={!isMobile || isBoundedOverlay}`; add a test that the `complementary` node is the same element before and after `isFullWidth` flips; update the README "Full width" note.
  - Verification: `npm run test:file -- libs/attachment-canvas/src/components/AttachmentCanvas/tests/AttachmentCanvas.spec.tsx`

## 3. Docs and close-out

- [x] 3.1 Leave the main `openspec/specs/canvas/spec.md` to archive (the delta carries the requirement); the `project-context-file-preview` delta modifies "The canvas is mounted and laid out on every project page" with the full-width exception, because full width hides the project page and its Details cards; confirm `docs/` has no canvas-width description that becomes wrong (search `docs/` for "canvas" width/resize text) and update it in the same commit if found.
  - Verification: `npm run validate:docs` and `npm run validate:specs`
- [ ] 3.2 Final verification: `npm run verify:full`
