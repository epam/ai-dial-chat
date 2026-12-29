## 1. Rename the content setting and enforce shell image restrictions

Risk-first slicing. Deliver the browser restriction first, then close preview and frontend paths independently. Use extensionless relative TypeScript imports and retain bundler resolution. Each Verification subsection covers every task in that slice. Run `npm run test:file -- <path>` for each listed Vitest file and `npm run verify:changed` once per completed slice. For BFF slices follow `apps/chat-api/AGENTS.md` §12 including Nx test, lint and startup build checks.

- [x] 1.1 Replace `MARKDOWN_IMAGE_ALLOWED_ORIGINS` with `CONTENT_IMAGE_ALLOWED_ORIGINS` in `apps/chat-api/src/config/env/server.env.ts` and `apps/chat-api/src/bootstrap.ts`. Add server-only `UI_IMAGE_ALLOWED_ORIGINS` using the same validation. Check both image lists for valid syntax and URL parsing including port bounds before normalization. Leave iframe, overlay and PDF configuration unchanged. Update the environment snapshot. Map only the content list through `content.allowedImageOrigins` in `apps/chat-api/src/app-config/config-registry/config-registry.constants.ts` and `apps/chat-api/src/app-config/client-config.mapper.ts`. Retain local-only security classification. Never merge legacy values.
- [x] 1.2 Update Swagger on `ClientConfigDto` in `apps/chat-api/src/app-config/dto/client-config-response.dto.ts` to describe `CONTENT_IMAGE_ALLOWED_ORIGINS` and its scope while keeping the optional v1 property `markdownImageAllowedOrigins`. Keep operationId `getClientConfig` and existing request and response wrappers.
- [x] 1.3 Run `npm run openapi` to regenerate the OpenAPI document and SDK under `libs/chat-api-client`. Check the generated diff for description changes only, with unchanged operation and response shapes. Do not edit generated files by hand.
- [x] 1.4 Keep the normal generated method in `apps/chat/src/server-api/app-config.api.ts`. Map v1 `markdownImageAllowedOrigins` to `contentImageAllowedOrigins` in the app only. Update defaults and field validation in `apps/chat/src/context/AppConfigContext.tsx` and consumption in `apps/chat/src/context/MarkdownImagePolicyHost.tsx`. Update policy comments, mocks and fixtures across chat and chat-api. Reject the entire list on any invalid shape or entry, including a path that URL normalization would otherwise discard. Preserve last accepted values on a failed background refresh.
- [x] 1.5 In `apps/chat-api/src/bootstrap.ts`, `apps/chat-api/src/config/csp.ts` and `apps/chat-api/src/app/static-assets.ts`, pass the deduplicated union to the shell and remove blanket HTTPS in both headers. Keep other directives unchanged.
- [x] 1.6 Add unit tests for origin validation and policy construction. Exercise actual shell, deep link, overlay, legacy and report-only response headers with Supertest, including an empty configuration, overlapping lists, wildcard entries and unrelated directives.
- [x] 1.7 Cover the migration in registry fixtures, mapper tests and Supertest for `GET /api/v1/client-config?appId=ai-dial-chat`. Assert the existing v1 field delivers only content origins, with no UI field or managed override. Cover old-only, mixed, invalid and missing settings, first-load errors, old BFF responses, refresh failures and successful revocation.

### Verification

- `npm run openapi:check`, `npm exec nx build chat-api-client` and `npm exec nx lint chat-api-client`
- `apps/chat-api/src/app-config/tests/app-config.controller.spec.ts`
- `apps/chat-api/src/app-config/tests/app-config.service.client-config.spec.ts`
- `apps/chat-api/src/app-config/tests/client-config.mapper.spec.ts`
- `apps/chat-api/src/app-config/tests/config-registry/config-registry.constants.spec.ts`
- `apps/chat-api/src/app-config/tests/config-registry/env-config.provider.spec.ts`
- `apps/chat-api/src/app-config/tests/config-registry/env-resolution-characterization.spec.ts`
- `apps/chat/src/context/tests/AppConfigContext.spec.tsx`
- `apps/chat/src/context/tests/MarkdownImagePolicyHost.spec.tsx`

- `apps/chat-api/src/config/tests/validation.spec.ts`
- `apps/chat-api/src/config/tests/environment-composition.spec.ts`
- `apps/chat-api/src/config/tests/csp.spec.ts`
- `apps/chat-api/src/app/tests/static-assets.spec.ts`

## 2. Restrict HTML files and widgets

Depends on 1 for the distinction between shell and message sources.

- [x] 2.1 Update `createHtmlPreviewCspHeader` in `apps/chat-api/src/config/csp.ts` to allow only the content list for external images. Deny network stylesheets, fonts, media and scripts. Preserve inline execution, embedded resources, explicit denials, sandbox and overlay ancestors.
- [x] 2.2 Pass content origins and optional validated reporting settings through `apps/chat-api/src/common/utils/html-preview-headers.ts`, `apps/chat-api/src/files/files.controller.ts` and `apps/chat-api/src/projects/projects.controller.ts`. Cover the bootstrap response and both project download forms. Remove stale report-only headers.
- [x] 2.3 Add unit and HTTP regression tests for all preview responses, reporting enabled and absent, UI-only hosts, ordinary non-HTML downloads, separate XML and SVG sandbox headers, HTML disposition, and widget bootstrap behavior.

### Verification

- `apps/chat-api/src/config/tests/csp.spec.ts`
- `apps/chat-api/src/files/tests/files.controller.download.spec.ts`
- `apps/chat-api/src/files/tests/html-preview-frame.spec.ts`
- `apps/chat-api/src/projects/tests/projects.controller.spec.ts`
- `apps/chat/src/components/ConversationView/tests/ConversationMessageItem.inline-html.spec.tsx`

## 3. Block a denied image from DTO to message tile

Depends on 1 for the renamed config. Independent of 2. Test the app decision without relying on headers.

- [x] 3.1 Add the nullable preview decision and optional blocked marker in `libs/chat-shared/src/utils/message-attachment-to-display.ts` and `libs/chat-shared/src/models/chat.ts`. Preserve DTO identity, inline bytes, audio, references and the legacy no-policy behavior.
- [x] 3.2 Create `apps/chat/src/hooks/attachment/useAttachmentDisplayResolvers.ts` using the existing image policy. Adapt `apps/chat/src/utils/attachment-display-resolvers.ts` and `apps/chat/src/hooks/conversation/useMessageAttachments.ts` to validate resolved files and normalized URLs. Recompute on policy change. Require a non-optional chat resolver returning only a string or explicit null. Test invalid and unresolved input, root-relative paths for nested project artifacts, nonempty local files and zero-byte file-manager placeholders.
- [x] 3.3 In `libs/attachment-input/src/utils/attachment.ts` and `libs/attachment-input/src/components/AttachmentCard/TileAttachmentCard.tsx` handle denial before image and file fallback. Thread a blocked label through `libs/attachment-input/src/models/attachment-card.ts` and message label adapters with an English default and `ChatI18nKeys.BlockedExternalImage`. Prevent image creation, preview and download actions on denied tiles. Preserve the separate remove button where supplied and keep the custom card slot contract.
- [x] 3.4 Loading skeleton: image attachment thumbnails. Follow .claude/rules/loading-skeleton.md in `libs/attachment-input/src/components/AttachmentCard/Attachments/Image.tsx`. Preserve the existing `isPreviewLoading` timing, rectangular shimmer and mounted live region with `loadingLabel` defaulting to English and filled from `AttachmentsI18nKeys.ImageLoadingLabel`. Preserve loading → error → empty → content handling for permitted tiles. Denied tiles skip loading. Test `expectDrawnSkeletonLifecycle` and `expectFastLoadWithoutSkeleton` from `tools/testing/skeleton.mjs` in the card suite.
- [x] 3.5 Cover keyboard, screen reader and RTL behavior of the blocked tile. Exercise mobile at 360px and desktop at 1280px in both directions. Use logical alignment, no directional icon or extra tab stop on read-only tiles, and role, label and text queries.
  - Evidence (2026-12-23): `AttachmentCard.blocked.spec.tsx` covers label, no image or URL, no tab stop, ignored callbacks and the RTL render. Browser check of `AttachmentGroup` with a blocked, an allowed image and a PDF tile, rendered from the lib source in Chromium at 360×740 and 1280×800 in `ltr` and `rtl`: the blocked tile sits at the inline-start edge and mirrors in RTL, nothing overflows at 360px, Tab goes from the group's Download all to the next tile's download button with no stop on the blocked tile, its list item exposes "External image blocked", the `IconPhotoOff` glyph is `aria-hidden`, and the page holds no refused URL. The full app could not be started locally (no DIAL Core or identity provider), so this was not repeated inside a conversation.
- [x] 3.6 Unit-test all new hooks, utilities and resolver branches, including empty and failed config, policy changes, origin matching, same-origin passthroughs, alternate fields, data and local files. Prove refusal survives both raw fallbacks. Include mixed URL and reference fields, image MIME types displayed as links and reference-only inference.
- [x] 3.7 Update `apps/chat/src/components/ConversationView/message/MessageEditMode.tsx` and `libs/conversation-input/src/components/EditMessageInput/EditMessageInput.tsx` to refresh kept previews without resetting drafts or uploads. Verify the edit fallback, remove, cancel, save and config refresh, including keyboard removal and no policy state in saved DTOs.

### Verification

- `libs/chat-shared/src/utils/tests/message-attachment-to-display.spec.ts`
- `apps/chat/src/utils/tests/attachment-display-resolvers.spec.ts`
- `apps/chat/src/hooks/attachment/tests/useAttachmentDisplayResolvers.spec.ts` (new)
- `apps/chat/src/context/tests/MarkdownImagePolicyHost.spec.tsx`
- `apps/chat/src/utils/tests/markdown-image-policy.spec.ts`
- `libs/attachment-input/src/components/AttachmentCard/tests/AttachmentCard.spec.tsx`
- `libs/attachment-input/src/components/AttachmentCard/tests/AttachmentCard.interaction.spec.tsx`
- `libs/conversation-input/src/components/EditMessageInput/tests/EditMessageInput.spec.tsx`
- `libs/chat-shared/src/components/MarkdownRenderer/tests/MarkdownRenderer.spec.tsx`
- `libs/chat-shared/src/utils/tests/markdown-image-url.spec.ts`

## 4. Carry refusal through secondary surfaces

Depends on 3.

- [x] 4.1 Use the same memoized resolver for nested stages in `apps/chat/src/components/ConversationView/ConversationMessageItem.tsx` and replace the independent resolver in `apps/chat/src/components/ConversationSourcesPanel/ConversationSourcesPanel.tsx`. Guard both file and source clicks before any dispatch, including download and new-tab fallbacks. Filter blocked items before bulk selection in `libs/attachment-input/src/components/AttachmentGroup/AttachmentGroup.tsx`. Guard direct and delayed actions in the app and early-return on explicit refusal in `libs/chat-hooks/src/attachment/useAttachmentAction/useAttachmentAction.ts`. Preserve eligible siblings.
- [x] 4.2 Check eligibility and dispatch for direct markers and citation preview in `apps/chat/src/hooks/conversation/useMessageCitations.tsx` and Canvas dispatch in `apps/chat/src/hooks/attachment/useAttachmentCanvasResolvers.ts`. Ensure `libs/chat-hooks/src/files/attachment-canvas.ts` respects explicit refusal and the app validates final image candidates before use. Prevent stale sources or fallback actions. On revocation guard the current content in `apps/chat/src/components/McpAppCanvasContainer/McpAppCanvasContainer.tsx` before rendering. Suppress retries, queued downloads, header actions and reloading the current Canvas image. Preserve permitted local and DIAL file precedence.
- [x] 4.3 Add unit and component tests for stages, Sources, citations, stale Canvas inputs and mixed download groups. Assert zero requests and no dispatch for a blocked item.
- [x] 4.4 Verify all changed hand-authored libraries receive only typed values, labels and callbacks. Check for accidental API routes, generated clients, application imports, auth, environment, flags, navigation, storage, deployment details, logging, telemetry or SDK setup. Update affected library README contracts, including the responsibility of custom card hosts for rendering refusals.
- [x] 4.5 Wrap the grouped URL resolver in `apps/chat/src/hooks/conversation/useGroupedVisualizer.ts`. Omit blocked images before `SEND_GROUPED_VISUALIZE_DATA` and keep their tiles. Check actual payloads for all-denied and mixed groups, declared and catch-all registry entries, delayed readiness, expansion, revocation and no repeat send during streaming. Preserve the non-image protocol.

### Verification

- `apps/chat/src/components/ConversationView/tests/ConversationMessageItem.stages.spec.tsx`
- `apps/chat/src/components/ConversationView/tests/ConversationMessageItem.citation-preview.spec.tsx`
- `apps/chat/src/components/ConversationSourcesPanel/tests/ConversationSourcesPanel.spec.tsx`
- `apps/chat/src/hooks/attachment/tests/useAttachmentCanvasResolvers.spec.ts`
- `libs/chat-hooks/src/files/tests/attachment-canvas.spec.ts`
- `apps/chat/src/components/ConversationView/tests/ConversationMessageItem.visualizers.spec.tsx`
- `apps/chat/src/components/McpAppCanvasContainer/tests/McpAppCanvasContainer.spec.tsx`
- `libs/attachment-input/src/components/AttachmentGroup/tests/AttachmentGroup.spec.tsx`
- `libs/chat-hooks/src/attachment/useAttachmentAction/tests/useAttachmentAction.spec.ts`
- `libs/attachment-canvas/src/components/VisualizerCanvasRenderer/tests/VisualizerCanvasRenderer.spec.tsx`
- `npm run lint:boundaries:test`

## 5. Verify the complete browser behavior and document rollout

Depends on 1–4.

- [x] 5.1 Extend `apps/chat/browser-tests/csp.browser.spec.mjs` with isolated local origins and request counters. Exercise HTTPS via a trusted local fixture so restoring blanket HTTPS fails the test. Verify both modes, denied redirect destinations, approved images, UI-only hosts and HTML files/widgets. Add responsive, CSS and dynamically inserted image cases. Check forbidden stylesheet, font and media requests even on an allowed image host. Count requests received by the destination server, including failed image decodes. Use a fresh context and unique synthetic URLs per case. Prove each destination is reachable with positive controls, scroll lazy content into view and wait for resource settlement. Verify a real shell and preview violation reaches an isolated HTTPS collector when enabled and no report is sent when disabled. Keep report traffic separate from resource counters.
- [x] 5.2 Cover streaming, restored, shared and published messages with the real app rendering path and controlled data. Exercise a permissive test-only document separately to verify frontend rejection independent of CSP. Keep the enforced fixture intact. Include approved DIAL and project images, local previews, avatar and theme assets. Include editing, grouped frame payloads, active revocation and permitted downloads. Verify non-image PDF, Office, audio and HTML preview behavior and preserve the existing widget opt-in.
  - The browser fixture now exercises the real message and editor components with controlled inputs, including the read-only presentation common to shared and published conversations. Component coverage and deployment-only checks are listed in [verification.md](verification.md).
- [x] 5.3 Update `apps/chat-api/.env.template`, `apps/chat-api/README.md`, `apps/chat/README.md`, `docs/architecture.md` and `docs/inline-html-widgets.md`. Document the new ENV and registry names, unchanged v1 field and absence of an ENV alias, host inventory, restricted defaults, separate UI trust, rollout, rollback risks, collector privacy and independent frames. Check affected diagrams. At spec sync, update the stale ENV reference in the Purpose of `openspec/specs/markdown-external-images/spec.md` since requirement deltas do not edit the preamble. Record unrelated findings separately.
- [x] 5.4 Check existing-spec conformance with `node scripts/spec-impact.mjs`. Run the verification commands below and resolve failures within scope. Record the browser, CSP mode, origin settings, allowed and denied counts, frame assertions and remaining deployment checks for F-01 without real chat data.
  - The controlled HTTPS browser run and deployment checks are recorded in [verification.md](verification.md). The impact review includes uncommitted and new files because the default command compares commits.

### Verification

- `npm run test:file -- apps/chat/src/components/ConversationView/tests/ConversationMessageItem.content.spec.tsx`
- `npm exec -- nx run @epam/chat:test-csp-browser`
- `npm run validate:docs` and `npm run validate:specs`
- `openspec validate restrict-external-image-loading --strict`
- Run `npm run verify:full` exactly once at completion.

## 6. Pre-merge review

- [x] 6.1 Preserve the reference MIME type independently of the primary file. Verify stage and Sources actions, including delayed downloads and revoked image references.
- [x] 6.2 Refuse file IDs with an empty bucket before building a BFF URL. Verify image refusal without a raw fallback.
- [x] 6.3 Apply the review revisions recorded in [design.md](design.md) "Revised in review". These supersede 1.2–1.4, 1.7 and 6.1:
  - rename the v1 field to `contentImageAllowedOrigins` and regenerate the SDK;
  - strip all source fields from a refused image in the mapper and drop `referenceContentType`;
  - ignore `CSP_IMG_SRC_ALLOW_HTTPS`;
  - share `IsOriginList` with the iframe and connection lists.
