# Tasks

Slicing strategy: risk-first, then vertical. Slices 1–3 land the pieces that
change existing behavior or carry the security weight (MIME parsing, the shared
frame, the size channel), each proven on its own before the widget is built on
them. Slices 4–6 add the widget end to end: lib component, flag, app wiring.
Every task that touches `libs/*` keeps host knowledge out of the lib: no `/api`
path, no generated client or `server-api` import, no app context, no feature
flag, no i18n; strings, URLs and actions arrive as props.

## 1. MIME types with parameters

- [x] 1.1 Add `parseMimeType(value)` (`{ baseType, params }`, lower-cased, whitespace- and quote-tolerant) and `isInlineHtmlWidgetMime(type)` to `libs/chat-shared/src/utils/mime-type.ts`, export them from the package root, and add a `MIMEType`-based constant for the `dial-inline` profile in `libs/chat-shared/src/types/mime-type.ts`. Verification: `npm run test:file -- libs/chat-shared/src/utils/tests/mime-type.spec.ts` covers every scenario of "The `dial-inline` profile marks an inline HTML widget".
- [x] 1.2 Compare base types through `parseMimeType` in `getAttachmentTypeFromMime` (`libs/chat-shared/src/utils/mime-type.ts`), `findVisualizerForMime` (`libs/attachment-canvas/src/utils/visualizer.ts`) and the `MIME_TYPE_RESOLVERS` lookup in `libs/attachment-canvas/src/hooks/useOpenAttachmentCanvas/useOpenAttachmentCanvas.ts`. Verification: existing suites for those three pass unchanged, plus a new case each for a type with `;charset=utf-8`.
- [x] 1.3 Route an attachment whose base type is `text/html` to the HTML viewer in `useOpenAttachmentCanvas` (and the matching Unsupported gate), per the modified "routing update" requirement. Verification: `npm run test:file -- libs/attachment-canvas/src/hooks/useOpenAttachmentCanvas/tests/useOpenAttachmentCanvas.spec.ts` with the two new scenarios.
- [x] 1.4 Update `libs/chat-shared/README.md` (new exports) and `libs/attachment-canvas/README.md` (routing by MIME type), then run `npm run verify:changed`.

## 2. Shared inline frame (no visible change)

- [x] 2.1 Add `InlinePreviewFrame` under `libs/chat-shared/src/components/InlinePreviewFrame/` with `InlinePreviewFrameProps`, `InlinePreviewFrameLabels`, `InlinePreviewFrameColors` (`--ipf-*` variables read in its `.module.scss` with the same token fallbacks the two current frames use) and `*ClassName` typography props defaulted to kit classes confirmed with `getEntityDetails("typography")`; export it and its types from `libs/chat-shared/src/index.ts` (it lives in `chat-shared`, not `attachment-canvas`, so `mcp-apps` can import it without a static import of a package it also lazy-loads; see design D5). Verification: `npm run test:file -- libs/chat-shared/src/components/InlinePreviewFrame/tests/InlinePreviewFrame.spec.tsx` covers title/no title, actions toolbar name, content, opened-in-canvas, error, and that the live region is mounted before its text.
- [x] 2.2 Rebuild `InlineGroupedVisualizer` on `InlinePreviewFrame`, keeping its props, `dial-*` class names and `--igv-*` variables. Verification: `npm run test:file -- libs/attachment-canvas/src/components/InlineGroupedVisualizer/tests/InlineGroupedVisualizer.spec.tsx` passes with no test edits.
- [x] 2.3 Rebuild `McpAppInlinePreview` (`libs/mcp-apps/src/components/McpAppInlinePreview/McpAppInlinePreview.tsx`) on `InlinePreviewFrame`, keeping its props, `MCP_APPS_CLASS` names, `--mcpapp-*` variables, spinner and lazy renderer subpath. Verification: `npm run test:file -- libs/mcp-apps/src/components/McpAppInlinePreview/tests/McpAppInlinePreview.spec.tsx` passes with no test edits.
- [ ] 2.4 Confirm the root barrel's static graph did not grow: build `chat`, run `node scripts/measure-initial-bundle.mjs` before and after, and compare the `vendor` and `app-shell` totals.
- [x] 2.5 Document `InlinePreviewFrame` (props, colors, class table) in `libs/chat-shared/README.md`, mention the shared frame in `docs/mcp-apps.md` ("Rendering: inline preview first, canvas on demand") and in `docs/architecture.md`; run `npm run validate:docs` and `npm run verify:changed`.

## 3. Size channel in the HTML-preview bootstrap

- [x] 3.1 Add `HTML_PREVIEW_FRAME_SIZE_MESSAGE = 'dial-html-preview:size'` next to `HTML_PREVIEW_FRAME_RENDER_MESSAGE` in `libs/attachment-canvas/src/constants/html-preview.ts`, and teach `HTML_PREVIEW_FRAME_DOCUMENT` (`apps/chat-api/src/files/html-preview-frame.ts`) to append, when the render message carries `reportSize: true`, a `ResizeObserver` script that posts the document height to its parent at most once per animation frame. The CSP and headers of `GET /api/v1/files/html-preview-frame` stay unchanged. Verification: `npm run test:file -- apps/chat-api/src/files/tests/html-preview-frame.spec.ts` checks both constants stay in sync and that the script is appended only when asked.
- [x] 3.2 Extract the bootstrap handshake from `HtmlContent` into `useHtmlPreviewFrame` (`libs/attachment-canvas/src/hooks/useHtmlPreviewFrame/useHtmlPreviewFrame.ts`): post the render message on load, and, when asked, accept size messages only from the iframe's own `contentWindow` with a finite positive height, clamped by caller-given limits. `HtmlContent` uses it with no behavior change. Verification: `npm run test:file -- libs/attachment-canvas/src/hooks/useHtmlPreviewFrame/tests/useHtmlPreviewFrame.spec.ts` (forged-source message ignored, non-numeric ignored, clamping both ends, listener removed on unmount) and the existing `HtmlContent` suite passes unchanged.
- [x] 3.3 Update `apps/chat-api/README.md` (bootstrap page section) and run `npm run verify:changed`.

## 4. `HtmlInlinePreview` component

- [x] 4.1 Add `HtmlInlinePreview` under `libs/attachment-canvas/src/components/HtmlInlinePreview/`: `InlinePreviewFrame` + an iframe with `sandbox="allow-scripts"` only, loading the host-given bootstrap URL, fed by `loadHtml`, sized by `useHtmlPreviewFrame` between `minHeight` (default `100`) and `maxHeight` (default `'60dvh'`), with Open in canvas / Download actions from `onOpenInCanvas` / `onDownload`, `isOpenedInCanvas`, `onUnavailable` when `loadHtml` resolves `null`, and `HtmlInlinePreviewLabels` with English defaults. Export it and its types. Verification: `npm run test:file -- libs/attachment-canvas/src/components/HtmlInlinePreview/tests/HtmlInlinePreview.spec.tsx` asserts the sandbox attribute is exactly `allow-scripts`, the iframe title fallback, both actions by role and name, the opened-in-canvas body, the error state, `onUnavailable`, and that the body stays at `minHeight` when no size message arrives.
- [x] 4.2 Loading skeleton: HTML inline widget body. Follow the `loading-skeleton` skill. `HtmlInlinePreview` owns one loading source (`loadHtml`), timed with `useSkeletonTiming`; `loadingLabel` on `HtmlInlinePreviewLabels` (English default `'Loading'`) goes to the frame's live region and to `SkeletonShimmer` only while `showSkeleton` is `true`; the header stays real; one shimmer at the minimum body height, reusing a kit skeleton composition; order loading → error → content. Verification: the same spec file uses `expectDrawnSkeletonLifecycle` and `expectFastLoadWithoutSkeleton` from `tools/testing/skeleton.mjs`.
- [x] 4.3 RTL: the frame and widget use logical classes and properties only, and neither action icon is mirrored. Verification: an RTL render case in `HtmlInlinePreview.spec.tsx` (under `dir="rtl"`) and `npm exec nx lint attachment-canvas`.
- [x] 4.4 Document `HtmlInlinePreview` in `libs/attachment-canvas/README.md` (props, labels, colors, sandbox and CSP expectations), then run `npm run validate:docs` and `npm run verify:changed`.

## 5. Feature flag

- [x] 5.1 Add `INLINE_HTML_WIDGETS_ENABLED` to `apps/chat-api/src/config/env/client-ui.env.ts` next to `ALLOW_VISUALIZER_SEND_MESSAGES`, with the same fail-closed transform, add `features.inlineHtmlWidgets` to `config-registry.constants.ts` (client, boolean, default `false`, `localOnlyKey(LocalOnlyReason.SecurityPolicy)`), and update the env snapshot in `apps/chat-api/src/config/tests/environment-composition.spec.ts` and `apps/chat-api/src/app-config/tests/config-registry/env-resolution.fixtures.ts`. Verification: `npm run test:file -- apps/chat-api/src/config/tests/environment-composition.spec.ts` and the env-resolution suite cover unset, `true`, `yes` and `maybe`.
- [x] 5.2 Add the variable to `apps/chat-api/README.md` and `apps/chat-api/.env.template`, then run `npm run validate:docs` and `npm run verify:changed`.

## 6. App wiring

- [ ] 6.1 Add `partitionInlineHtmlWidgets(attachments)` to `libs/chat-hooks` (domain folder `src/files/`, with JSDoc), returning `{ widgets, rest }` in original order and skipping reference-only attachments; export it and update `libs/chat-hooks/README.md`. Verification: `npm run test:file -- libs/chat-hooks/src/files/tests/inline-html-widgets.spec.ts`.
- [ ] 6.2 Add i18n keys `attachmentCanvas.inlineHtmlLoadErrorLabel`, `attachmentCanvas.inlineHtmlActionsLabel` and `attachmentCanvas.inlineHtmlFrameTitle` to `apps/chat/src/i18n/locales/en.json` and `AttachmentCanvasI18nKeys` (`apps/chat/src/constants/i18n-keys/attachment-canvas.ts`). Verification: `npm run validate:specs` passes the cited keys.
- [ ] 6.3 Add `useInlineHtmlWidgets` (`apps/chat/src/hooks/conversation/useInlineHtmlWidgets.ts`): reads `useFeatureFlag('inlineHtmlWidgets')`, skips streaming messages, applies `partitionInlineHtmlWidgets` after the visualizer partition from `useGroupedVisualizer`, and keeps an attachment in the tray after its widget reports `onUnavailable`. Verification: `npm run test:file -- apps/chat/src/hooks/conversation/tests/useInlineHtmlWidgets.spec.ts` covers flag off, streaming, partition order, and the unavailable fallback.
- [ ] 6.4 Add `MessageHtmlInlinePreview` (`apps/chat/src/components/ConversationView/message/MessageHtmlInlinePreview.tsx`, after `MessageMcpAppPreview`): labels via `t()`, `DIAL_HTML_PREVIEW_FRAME_URL`, the cached attachment text resolver, the existing download action (adding `.html` when the title has none) and the existing open-in-canvas handler, all memoized; derive `isOpenedInCanvas` by comparing `selectedAttachmentKey` with the HTML attachment's canvas key (as `isMcpAppOpenedInCanvas` is derived in `ConversationMessageItem`); render it from `ConversationMessageItem` after the MCP preview and pass the remaining attachments to the bubble. Verification: a new `npm run test:file -- apps/chat/src/components/ConversationView/tests/ConversationMessageItem.inline-html.spec.tsx` (modelled on `ConversationMessageItem.visualizers.spec.tsx`) covers widget shown and tile hidden, flag off, two widgets in order, download name, and the opened-in-canvas body when `selectedAttachmentKey` matches.
- [ ] 6.5 Architecture guard: confirm `libs/attachment-canvas`, `libs/mcp-apps`, `libs/chat-shared` and `libs/chat-hooks` contain no `/api/` path, flag name, i18n import or app-context import from this change (grep), and run `npm run validate:lib-duplicates` and `npm run verify:changed`.

## 7. Agent contract and docs

- [ ] 7.1 Write `docs/inline-html-widgets.md` for agent authors (marker, `url` or `data`, 1 MiB limit, isolation rules, height limits, the flag) with a minimal example attachment JSON; link it from `apps/chat-api/README.md` next to `INLINE_HTML_WIDGETS_ENABLED` and from `docs/architecture.md`. Verification: `npm run validate:docs`.

## 8. Integration

- [ ] 8.1 Run `npm run verify:full` once for the whole change, then `npm run validate:specs` and `npm run spec:impact`.
