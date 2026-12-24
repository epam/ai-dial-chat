## Why

### Problem

F-01 describes an assistant-controlled image URL carrying conversation content to an external server when the browser displays a reply. Markdown already checks image URLs, but a message attachment can trigger a request without a click, including when a reader opens an old conversation.

## What Changes

### Solution

- **BREAKING** Replace `MARKDOWN_IMAGE_ALLOWED_ORIGINS` with `CONTENT_IMAGE_ALLOWED_ORIGINS` across Markdown, attachments and HTML previews. Use `content.allowedImageOrigins` in the local registry and `contentImageAllowedOrigins` inside the app. Rename the unreleased v1 JSON field `markdownImageAllowedOrigins` to `contentImageAllowedOrigins`. No legacy ENV or field alias.
- **BREAKING** Apply the existing policy in `apps/chat/src/context/MarkdownImagePolicyHost.tsx:24` to message images, including stages, Sources, the message editor, Canvas and image URLs sent to application visualizers. Keep `CONTENT_IMAGE_ALLOWED_ORIGINS` empty by default. Allow supported DIAL files, project files and local previews.
- Give the shared mapper and card an explicit blocked state. Remove the raw URL fallback for refused images in `libs/chat-shared/src/utils/message-attachment-to-display.ts:57` and `libs/attachment-input/src/components/AttachmentCard/Attachments/Image.tsx:73`. Preserve the existing loading skeleton for permitted thumbnails. Show a translated placeholder for denied ones. Keep local removal available in the editor.
- **BREAKING** Remove unrestricted HTTPS from the shell image policy in `apps/chat-api/src/config/csp.ts` in both CSP modes. Retire `CSP_IMG_SRC_ALLOW_HTTPS`; the BFF no longer reads it. Add an empty-by-default, server-only `UI_IMAGE_ALLOWED_ORIGINS` for explicitly trusted UI hosts.
- **BREAKING** Allow external images in HTML files, in-memory previews and inline widgets only from `CONTENT_IMAGE_ALLOWED_ORIGINS`. Block external stylesheets, fonts and media. Extend existing optional CSP reporting to those responses.

### Non-goals

No change to the QuickApps tool, Core interceptors, stored conversations, third-party viewer or MCP sandbox policies, general link navigation, or PDF and Office connection permissions. No URL proxy, reporting collector or production deployment.

### Acceptance criteria

- A controlled denied origin receives zero requests from Markdown, image attachments and HTML preview subresources. Test live and restored messages, including shared and published conversations. Exercise the frontend independently of CSP and verify browser enforcement under both modes.
- UI origins alone cannot authorize an image supplied by a message or HTML preview. The app denies external message images if the first config load fails or the response field is missing. A failed background refresh preserves the last accepted values. A successful revocation blocks further loads from the removed origin. HTML documents use the BFF setting directly. Blocked entries never load, open, download, reach a grouped visualizer or shimmer. A policy refresh preserves the user’s draft and local remove controls.
- Allowed sources still render, including local previews and project artifacts. Permitted thumbnails keep their timed skeleton and accessible loading announcement.
- The BFF rejects malformed origin settings at startup. Preview sandboxing, shell scripts, embedding and other fetch directives keep their existing restrictions. Reporting is optional.

## Capabilities

### New Capabilities

- `message-image-policy` applies a single app decision to every message attachment preview and action.

### Modified Capabilities

- `markdown-external-images` renames the setting and adapts the existing v1 response.
- `application-visualizers` filters image URLs before the host hands data to a frame.
- `edit-message` keeps removal available and applies policy updates to the open editor.
- `file-download` supplies preview settings and preserves the separate XML sandbox.
- `attachment-card-click` makes a policy refusal override click and download callbacks.
- `conversation-sources-sidebar` stops denied previews before browser and download fallbacks.
- `attachment-display-mapping` preserves explicit refusals in the shared mapper.
- `attachment-reference-links` excludes refused image chips while preserving independent article links.
- `attachment-response-display` represents blocked image previews in the display model.
- `chat-hooks-domain-utilities` accepts app-owned, policy-aware preview resolution.
- `conversation-input-attachments` prevents raw URL fallback in a blocked tile.
- `chat-content-security-policy` limits shell and preview resources and covers preview reporting.
- `inline-html-widgets` updates widget isolation and the agent author contract.

## Impact

The app injects decisions through `AttachmentDisplayResolvers` and passes labels into shared libraries. Reuse `chat.blockedExternalImage` and `attachments.imageLoadingLabel`. The `getClientConfig` response renames one unreleased field. No new provider, business endpoint, SDK method, dependency or translation is required.

| Option | Coverage and cost | Compatibility |
| --- | --- | --- |
| Frontend checks only | Small patch, misses separate HTML documents and future unguarded image elements | Preserves all existing UI hosts |
| CSP only | Low runtime cost, cannot distinguish message paths from trusted UI on the same origin | Breaks external assets without an explanatory placeholder |
| Both layers (selected) | More integration tests, local decisions without extra network round trips, browser enforcement for missed image elements | Requires an asset inventory and migration of external HTML resources |

The operator reports no use of the old variable. Update environment templates before rollout. Inventory OIDC pictures, catalog icons and branding. Prefer existing first-party assets. Configure only controlled origins and migrate reports to self-contained resources. Roll back the paired frontend and BFF builds together if necessary. This restores the original exposure. Switching CSP mode alone keeps image enforcement active.
