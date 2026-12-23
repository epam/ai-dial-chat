## MODIFIED Requirements

### Requirement: Markdown image origins extend img-src

The configured `MARKDOWN_IMAGE_ALLOWED_ORIGINS` entries SHALL be appended to
`img-src 'self' data: blob: https:` in the app-shell policy built by
`createHelmetOptions` (`apps/chat-api/src/config/csp.ts`), in both the enforced
policy and, when present, the report-only candidate, for chat HTML (including
embedded chat and deep links) and enabled overlay sandbox HTML — the same pages
`ALLOWED_CONNECT_ORIGINS` reaches through `apps/chat-api/src/app/static-assets.ts`.
They SHALL NOT be added to any other directive, and SHALL NOT be added to the
sandboxed HTML-preview policy (`createHtmlPreviewCspHeader`). With no origins
configured the directive SHALL be unchanged.

The `https:` source stays in `img-src` because existing non-markdown images
(absolute catalog and model `icon_url` values, an external OIDC `picture` claim)
depend on it; markdown images are restricted by the renderer, not by CSP.
`CSP_IMG_SRC_ALLOW_HTTPS=false` (default `true`; unset or empty keeps the
default, any value other than `true` or `false` fails validation at boot) SHALL
remove that `https:` source from the app-shell `img-src` of every HTML policy
(enforced and report-only, chat and overlay sandbox) and of the global Helmet
policy, for deployments that show no image from another origin; the configured
`MARKDOWN_IMAGE_ALLOWED_ORIGINS` entries SHALL stay. Listing
the origins keeps the allowlist correct if `https:` is removed later and admits an
`http:` origin an operator explicitly lists.

#### Scenario: No image origins configured
- **WHEN** `MARKDOWN_IMAGE_ALLOWED_ORIGINS` is unset
- **THEN** `img-src` is exactly `'self' data: blob: https:`

#### Scenario: Image origins configured
- **WHEN** `MARKDOWN_IMAGE_ALLOWED_ORIGINS=https://img.example.com,https://*.cdn.example.com` and `CSP_MODE=enforce`
- **THEN** the chat HTML `img-src` is `'self' data: blob: https: https://img.example.com https://*.cdn.example.com`
- **AND** neither origin appears in `connect-src`, `script-src`, `frame-src` or `frame-ancestors`

#### Scenario: Report-only rollout
- **WHEN** image origins are configured and `CSP_MODE=report-only`
- **THEN** both the enforced and the report-only HTML policies list them in `img-src`

#### Scenario: Bare https: removed
- **WHEN** `CSP_IMG_SRC_ALLOW_HTTPS=false`, `MARKDOWN_IMAGE_ALLOWED_ORIGINS=https://img.example.com` and `CSP_MODE=report-only`
- **THEN** the enforced and the report-only HTML policies have `img-src 'self' data: blob: https://img.example.com`
