## Context

The same stored response reaches multiple renderers. Markdown checks normalized HTTP(S) URLs against the active app policy. Attachments use a catalog icon resolver, which accepts absolute URLs. The mapper and image tile can each recover the original URL. Sources has its own resolver. Canvas can consume an already resolved preview. HTML file and bootstrap responses replace the shell CSP with a sandbox policy.

## Goals / Non-Goals

Prevent automatic requests to disallowed image origins before the browser receives a URL, and enforce resource limits separately on each BFF document. Preserve legitimate files, local previews, overlay embedding and optional CSP reporting. This change covers chat-owned renderers. It does not attempt to detect prompt injection, inspect model output for secrets, change persisted DTOs, filter all browser navigation or control independent application frames.

## Decisions

### Use one content setting

Rename the environment setting to `CONTENT_IMAGE_ALLOWED_ORIGINS`, the local-only registry key to `content.allowedImageOrigins` and the app context field to `contentImageAllowedOrigins`. The user confirmed the old variable has no adopters. Retire the old environment and registry spellings without aliases. A missing new value means an empty list. Keep the existing Markdown provider and hook names to avoid unrelated library API churn. `UI_IMAGE_ALLOWED_ORIGINS` stays server-only.

Retain the v1 JSON property `ClientConfigDto.markdownImageAllowedOrigins`. Removing it would require a versioned API migration under `apps/chat-api/AGENTS.md` §2. Update its Swagger description and regenerate the SDK with the same response shape. Map the property once in `AppConfigContext` via `HiddenConfigFields`, `AppConfigOverrides` and `toProviderState`. The policy reads only the new app field. The app keeps using the normal method through `apps/chat/src/server-api/app-config.api.ts`. Preserve the existing config cache and background refresh contract. An initial failure or invalid list denies cross-origin message images. An unsuccessful refresh keeps the last accepted policy. On a successful restriction, prevent new loads and retries from existing views, including the open Canvas. Document CSP changes take effect after reloading the document.

### Resolve at display time

Keep `AppConfigContext` and `MarkdownImagePolicyHost` as the sole owners of client configuration and image policy. Add an app hook that consumes `useMarkdownImagePolicy` and memoizes the display resolvers from `apps/chat/src/utils/attachment-display-resolvers.ts`. Use the same result for message mapping, all stage levels and Sources. Refresh mapped attachments when the policy changes. This covers historical data and avoids changing the streaming protocol.

1. Resolve a supported DIAL file or project ID through `resolveAttachmentDownloadUrl`. Reject unsupported folders or malformed IDs. The app checks for a non-empty bucket and path before building download and metadata URLs. Do not send arbitrary attachment strings through the theme icon resolver.
2. Parse the final URL against the document location using browser URL semantics and the existing Markdown checks. Only allow HTTP(S) with a permitted first-party path or matching message origin. Treat invalid input as denied. Use the validated absolute URL for external images. Preserve the existing root-relative BFF paths generated for DIAL and project thumbnails after verifying their resolved URL. Serialize them as absolute URLs for grouped frames. Never trust a same-origin passthrough merely because CSP allows self.
3. Accept local File previews and inline image bytes synthesized by the mapper on their own provenance. A remote DTO cannot supply a trusted blob or data URL by string. A denied URL takes precedence over any alternate field.
4. Constrain the app callback to `string | null` so it cannot return `undefined`. Use an explicit `null` result for denied previews in the optional host resolver. Treat an unresolved result from the chat adapter as a denial too. Carry `isPreviewBlocked` on the display model without copying a source into `previewUrl`. The app always supplies this adapter. Preserve legacy behavior for library consumers without a policy. Keep raw metadata solely for identity and existing data contracts.

Keep the reference MIME type in `DisplayAttachment.referenceContentType` so stage and Sources actions can recheck both URLs independently. A chart may cite an article. Only a reference with no primary URL may inherit the attachment type.

### Make denial terminal

Branch before thumbnail state, lazy loading, preload, image element creation and actions. Render a noninteractive localized label through the existing library labels pattern. Keep a stable tile footprint, logical spacing, theme tokens and no extra tab stop. No new dialog or request. For permitted tiles keep the image load hook, timed skeleton, single loading announcement and existing settled error rendering. A config change can replace the placeholder with a normal loading tile. Unmount stale sources on policy changes. Keep the existing separate remove button in editable trays. The host card slot still passes props through unchanged. Chat uses the built-in tile.

`EditMessageInput` captures `initialAttachments` in state. Derive kept cards from current inputs and user removals so config changes apply during editing, including the Suspense fallback, without resetting text, removals or new uploads. Retain the message's storage contract. Keep UI flags and resolved URLs out of saved DTOs.

Check denial at action dispatch and revalidate the final candidate in the app's Canvas resolver before exposing image content. A refused image must stop even if the generic fallback would open or download it. Include citation preview, nested stages, Sources and bulk downloads. In `ConversationSourcesPanel` stop before `handleSourceClick` can interpret a denied image as an unsupported file. Guard both `isCitationPreviewable` and `handleCitationPreview` in `useMessageCitations`. Keep unrelated explicit citation link navigation and audio/PDF/Office contracts. Hosts supply behavior, labels and resolved values. Libraries never read app config, endpoints, analytics or auth. Follow `.claude/rules/libs.md` and `.claude/rules/libs-manifest.md`.

The Canvas resolver runs at open time only. Guard the current content at the app's Canvas container as well. Suppress stale rendering, retry and header download on revocation. Check delayed Sources downloads at execution time. Ignore stale callbacks even if they captured a previously valid policy. Already dispatched requests cannot be recalled.

### Filter the grouped visualizer payload

`useGroupedVisualizer` passes `resolveAbsoluteDialUrl` to `resolveGroupedVisualizerCanvasContent`. This resolver accepts absolute external URLs. The chat must withhold refused image URLs before sending data to a separate frame. Check both the blocked marker and the final outgoing URL, including image MIME types represented as links. Return `undefined` for denied items and use the existing unresolved-item tray fallback. Preserve order and the single send per mounted frame. Invalidate outdated payloads before a delayed handshake, expansion or remount. Close or rebuild affected frames on revocation without resending on ordinary stream appends. This controls what the chat sends. A separate viewer still owns its own network policy and any data already received.

### Enforce per document

Follow `apps/chat-api/AGENTS.md` §§7, 9 and 11. Reuse origin validation and parse configuration at boot. Keep UI origins server-only. Validate the entire list before normalization. The shared origin regex alone accepts out-of-range ports, and normalizing arbitrary strings to origins can discard a path. Apply the stricter checks only to the two image settings. Preserve the existing operation and keep both settings outside managed configuration. No new cache, endpoint or authorization change.

| Resource | Enforced source list |
| --- | --- |
| Chat shell and overlay images | `'self' data: blob:` plus deduplicated content and UI origins |
| HTML preview images | `data: blob:` plus content origins only |
| Preview fonts and media | `data:` for fonts, `data: blob:` for media |
| Preview styles and scripts | Existing inline permissions only |

For the shell, pass the union through bootstrap and static asset handling, including the enforced compatibility header alongside the report-only candidate. Keep connect, frame and script policies independent. For preview documents, construct one policy from the original content list, iframe ancestors and optional reporting URL. Apply it consistently to file and project downloads and the in-memory bootstrap. Use a restrictive default source, omit blanket self access to BFF routes from preview subresources, retain the sandbox, explicit denials and inline execution required by self-contained reports. Preserve the overlay ancestor chain. Keep the stricter active XML sandbox and its header removal intact for SVG, XHTML and other XML types. Keep preview enforcement independent of client config readiness and widget enablement.

Use the validated `CSP_REPORT_URI` on both document types. Keep both reporting mechanisms on the shell. Send sandboxed HTML reports directly with `report-uri` alone. In Chrome 159 the opaque preview delivered no report with `report-to` present in a direct document or iframe. Removing that directive delivered the matching `img-src` report while retaining the sandbox. No in-app collector. Avoid logging URL data or emitting per-image telemetry, consistent with the existing Markdown observability requirement. Browser reports may include sensitive document URLs. Use a trusted collector with restricted access and retention. A refusal before DOM creation does not generate a CSP violation.

## Risks / Trade-offs

- A CSP source is trusted for the document. UI origins widen the shell's browser permissions, even though the app denies them for message URLs. Redirects between CSP-permitted origins and server-side forwarding cannot be distinguished by this list. Prefer controlled, non-redirecting hosts and first-party assets. Test redirects to a denied origin.
- CSP matches sources using browser rules, including scheme upgrades. Prefer exact HTTPS origins in deployment. Keep the existing stricter app origin and path checks.
- Old HTML reports may depend on external CSS or fonts. Inline the CSS and embed assets. An approved external image host sees the requested URL. Keep the content list empty unless this is acceptable.
- A sandbox limits capabilities, but subresource directives do not establish a general network isolation guarantee for active HTML. Retain the off-by-default widget flag.

## Release evidence

Use an isolated HTTPS destination and a fresh browser context with unique synthetic URLs per case. Prove each destination is reachable with an allowed control, then record zero denied requests after the relevant previews actually mount, scroll into view and settle. Test UI-only and unknown origins separately. Check outgoing frame messages as well as network traffic. Do not retain URL payloads in logs. Verify a sample violation arrives at a local test collector when configured. Real collector operation and review belong to deployment.

## Migration Plan

1. Inventory OIDC pictures, catalog and deployment icons, theme assets, favicons and report dependencies on the target installation. Confirm which are already served by the BFF. Test in staging using controlled hosts.
2. Remove `CSP_IMG_SRC_ALLOW_HTTPS` and move trusted hosts into the content or UI list. The flag introduced for public deployments could override both lists. Only startup validation remembers it. Empty and false values remain compatible, while true and invalid values stop startup with migration instructions.
3. Remove old ENV references and deploy the backend and client together. An older client can still attempt unguarded attachment loads, especially to UI-only hosts. Reload old tabs before relying on the new policy. Configure only audited hosts, restart the BFF and reload documents. Check final headers through the reverse proxy in both modes. Review reports and verify permitted assets.
4. Prefer correcting the relevant origin list or moving assets locally. If rollback is essential, restore the previous paired builds and record the reopened F-01 exposure.

## Open Questions

Actual hostnames, collector ownership and retention are deployment-specific. The default configuration requires none of them.
