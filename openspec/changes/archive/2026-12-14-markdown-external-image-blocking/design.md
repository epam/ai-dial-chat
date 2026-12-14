## Context

Finding F-01 and the reasoning behind a plain ban are in `proposal.md`. What the
code does today:

- Every markdown surface goes through `MarkdownRenderer`
  (`libs/chat-shared/src/components/MarkdownRenderer/MarkdownRenderer.tsx`):
  `remark-gfm` → `rehypeRaw` (or `rehypeRawAsText`) → on-demand KaTeX →
  `rehypeSanitize` (`defaultSchema` + MathML + `cit`) → `rehypePreserveSpaces` →
  react-markdown's own post step, which runs `urlTransform(url, key, node)` over
  every attribute listed in `html-url-attributes` (`src` on `img`/`source`/…,
  `href`, `cite`, `poster`, …). `composeUrlTransform` is
  `defaultUrlTransform(hostTransform(url))`.
- `defaultUrlTransform` keeps relative URLs and `http`/`https`/`irc(s)`/`mailto`/
  `xmpp`; it treats `//host/x` as relative and keeps it.
- `defaultSchema` allows `picture` and `source[srcSet]`; `srcSet` is not in
  `html-url-attributes`, so it never passes through `urlTransform`.
- Consumers: `AssistantMessageBubble`/`UserMessageBubble` (pass
  `resolveMarkdownUrl` from `ConversationMessageItem`), `StageMarkdownContent`
  (no `urlTransform`), `AttachmentCanvasBody`, `CitationCard`, `SourcesSection`,
  `catalog` `About`/`Card` (`Card` already maps `img` to `null`), `ProjectView`,
  the two scheduled-task sections, `MarkdownWithPlaceholders`, `MDMessageViewer`,
  and `apps/chat`'s `AgentDescription`.
- The app-shell CSP keeps `img-src … https:`, needed by absolute catalog/model
  icons (`resolveCatalogIconUrl` in `apps/chat/src/utils/icon-path.ts`) and an
  external OIDC `picture` (`useUserProfile`).
- `ALLOWED_CONNECT_ORIGINS` is the template for an origin allowlist end to end:
  env validation in `server.env.ts`, registry key, client-config mapper/DTO,
  CSP wiring in `main.ts` → `createHelmetOptions` and `createFrontendMiddleware`
  (`static-assets.ts`), and on the client `usePdfPreviewLoader` +
  `matchesAllowedOrigin`.

## Goals / Non-Goals

**Goals:**
- No markdown surface fetches a cross-origin image unless the deployment lists
  its origin.
- One enforcement point in the shared renderer, impossible to bypass with a
  `components.img` override or raw HTML.
- Allowlist that is off by default and configured exactly like
  `ALLOWED_CONNECT_ORIGINS`.
- No host knowledge inside `libs/chat-shared`.

**Non-Goals:**
- Links, click-to-load, a BFF image proxy, tightening CSP `img-src` (see
  proposal "Alternatives considered").
- Changing which images are DIAL files or how stage markdown resolves `files/…`.

## Decisions

### D1. Enforce inside the URL transform, render the placeholder in `img`

`composeUrlTransform` becomes `composeUrlTransform(hostTransform, isExternalImageAllowed)`
and, for `key === 'src' && node.tagName === 'img'`, runs:

```
url' = defaultUrlTransform(hostTransform?.(url) ?? url)
parsed = try new URL(url', window.location.href) catch → return ''
if parsed.origin === window.location.origin → return url'
if parsed.protocol is http:/https: && isExternalImageAllowed(parsed) → return url'
return ''
```

Blocking returns an empty string, so the element that reaches React has `src=""`
(no request is made for an empty `src`). `classifyMarkdownImageUrl`
(`libs/chat-shared/src/utils/markdown-image-url.ts`) tells the two empty cases
apart: `Blocked` is a fetchable cross-origin `http(s)` URL the policy rejects,
`Unfetchable` is an empty, unparsable or non-`http(s)` URL the browser would
never fetch. The transform records each `Blocked` hast node in a module-level
`WeakSet`; react-markdown passes that same node object to the `img` component,
which renders `BlockedMarkdownImage` only for a recorded node, a plain `<img>`
with no `src` for any other empty `src` (`![x]()`, `<img alt>`, a stripped
`data:` URL — the pre-change behaviour, alt text and no request), and a plain
`<img>` otherwise. So the "External image blocked" label never appears for an
image that was not external. Because the decision is in the transform, a
consumer override (`Card.tsx`'s `img: () => null`, or a future one) only ever
sees a safe `src`.

`source[src]` (also visited by the transform) is handled the same way via the
same tag check widened to `img` and `source`; `source` has no placeholder.
Because the sanitize schema strips every `source` attribute (D2), `source` only
reaches this check with a `src` when a host `rehypePlugins` entry adds one after
sanitizing; it stays in the tag set as defence in depth for that case.

*Alternatives:* (a) a custom rehype plugin after sanitize that rewrites external
`img` nodes into placeholder nodes — sees the URL **before** the host rewrite, so
it would have to duplicate the host's DIAL-id knowledge or trust the host never to
emit a cross-origin URL; rejected. (b) only an `img` component override —
bypassed by any consumer `components.img`; rejected.

`window.location` is browser state, not host integration knowledge, so it is
allowed in the lib. Resolving through `new URL` normalises `//host`, `/\host`,
mixed-case schemes and whitespace the way the browser will.

### D2. Remove `srcSet` from the sanitize schema

`attributes.source` and `attributes.img` in `sanitizeRehypePlugin` omit `srcSet`
(the schema spreads `defaultSchema.attributes`, so `source` is overridden to
`[]`). `picture`/`source` tags stay allowed — they become inert — so existing
content does not lose its inner `img`. A unit test asserts no rendered element
carries `srcset` for the raw-HTML vector.

*Alternative:* add `srcSet` to the transform — it is a comma list of
`url descriptor` pairs; parsing it correctly is more code than dropping it, and
markdown never produces it.

### D3. Policy is a lib-owned context, not a prop

`libs/chat-shared/src/components/MarkdownImagePolicy/` adds
`markdown-image-policy-context.ts` (context and `DEFAULT_MARKDOWN_IMAGE_POLICY`)
and `MarkdownImagePolicyProvider.tsx`; the `MarkdownImagePolicy` interface lives
in `src/models/markdown-image-policy.ts` and the hook in
`src/hooks/useMarkdownImagePolicy.ts`, all re-exported from `src/index.ts`. Precedent:
`UnsavedChangesProvider` in the same lib.

`useMarkdownImagePolicy` **does not throw** outside a provider, unlike the
`useTheme`-style app hooks: the absence of a provider is the secure default
(block everything), and every non-`apps/chat` host of the lib must keep working.

A prop would have to be threaded through ~14 consumers in 8 libs plus their
public props, READMEs and tests, and any consumer that forgot it would silently
diverge from the deployment allowlist. With the context, a forgotten provider
fails closed.

### D4. Host adapter in `apps/chat/src/context/MarkdownImagePolicyHost.tsx`

A small component mounted in `apps/chat/src/AppRoot.tsx` directly inside
`AppConfigProvider` (wrapping `UiFeaturesProvider`), so every route, overlay mode
and portals (attachment canvas, sources sidebar) are covered. It reads
`useAppConfig().config.markdownImageAllowedOrigins`, normalises it with
`normalizeAllowedOrigins` (extracted from `usePdfPreviewLoader` into
`apps/chat/src/utils/allowed-origins.ts`, which `usePdfPreviewLoader` then
imports), and builds:

```ts
const policy = useMemo<MarkdownImagePolicy>(() => ({
  isExternalImageAllowed: (url) => matchesAllowedOrigin(url.origin, origins),
  labels: { blockedImage: t(ChatI18nKeys.BlockedExternalImage) },
}), [origins, t]);
```

The env var name, client-config field, pattern matching and translation all stay
in the app; the lib sees one callback and one string.

### D5. Server: copy the `ALLOWED_CONNECT_ORIGINS` path

Follow `apps/chat-api/AGENTS.md` (env on `EnvironmentVariables`, validated at
boot) — not restated here. Specifics:

- `server.env.ts`: `MARKDOWN_IMAGE_ALLOWED_ORIGINS?: string[] = []` with the same
  `@Transform` and `@Matches(IFRAME_ORIGIN_PATTERN, { each: true })`. Extract the
  shared split/trim transform into a helper in `env-patterns.ts` only if the
  linter flags duplication; otherwise keep the two declarations parallel.
- Registry key `markdown.allowedImageOrigins`, `localOnlyKey(LocalOnlyReason.SecurityPolicy)`;
  fixture in `apps/chat-api/src/app-config/tests/config-registry/env-resolution.fixtures.ts`.
- Mapper → `markdownImageAllowedOrigins`; DTO field with `@ApiPropertyOptional`;
  add to the mapper's always-present defaults next to `allowedConnectOrigins`.
- `csp.ts`: `CspOptions.allowedImageOrigins?: string[]`, appended to `imgSrc`.
  `main.ts` reads the var once and passes it to both `createHelmetOptions` and
  `createFrontendMiddleware`; `static-assets.ts` forwards it like
  `allowedConnectOrigins`. `createHtmlPreviewCspHeader` is untouched.
- `npm run openapi` + regenerate `libs/chat-api-client`; no new endpoint, so no
  authorization change (client-config keeps its current auth).

### D6. Placeholder

`BlockedMarkdownImage` (in `MarkdownRenderer/BlockedMarkdownImage/`) renders
`<span class="dial-chat-shared-blocked-image …">` (`CHAT_SHARED_CLASS.blockedImage`) with `IconPhotoOff` +
`{label}{alt ? `: ${alt}` : ''}`. Color through `--cm-blocked-image-text`
(`MarkdownRendererColors.blockedImageText`, fallback
`var(--text-primary, #161b2d)` in the `.module.scss` — primary rather than
secondary text, because the placeholder is content text and `--text-secondary`
does not reach the AAA 7:1 ratio `a11y.md` requires), typography through
`classNames.blockedImage` defaulting to `dial-tiny-text`. The `dial-*` class goes
into the README class table (`validate:docs` enforces it). Inline element so it
flows inside a paragraph like the image it replaces.

There is no loading, empty or error state: the policy is synchronous. While client
config loads, the allowlist is `[]`, so an allowed external image first shows the
placeholder and swaps to the image once config is ready; acceptable because
client config loads before conversations render in practice.

## Risks / Trade-offs

- [Existing content with legitimate external images (agent descriptions, catalog
  "About", answers from web-search agents) now shows placeholders] → intended by
  the ban; `MARKDOWN_IMAGE_ALLOWED_ORIGINS` is the per-deployment escape hatch;
  call it out in release notes.
- [A host that embeds the libs but never mounts the provider loses all external
  images] → fails closed by design; documented in the `chat-shared` README.
- [An allowlisted origin that reflects query strings (an open CDN, an image
  resizer that fetches arbitrary URLs) re-opens F-01 for that origin] → README
  and `.env.template` warn to list only origins the operator controls; no
  `*` / scheme-only entry is accepted.
- [`src=""` on a custom `img` override could still trigger a request in very old
  browsers] → modern browsers do not fetch an empty `src`; the default component
  never renders an `img` for it.
- [Links remain a click-through leak] → out of scope, tracked separately.

## Migration Plan

1. Ship server + client together (the client works without the new config field:
   `[]` default).
2. Default deployments need nothing. A deployment that needs external images sets
   `MARKDOWN_IMAGE_ALLOWED_ORIGINS` and restarts `chat-api`.
3. Rollback: revert the `libs/chat-shared` commit to restore unfiltered images, or
   — without a revert — list the needed origins.

## Open Questions

- Should stage markdown also get `resolveMarkdownUrl` so `files/…` images in
  stages render through the BFF? Independent of F-01; left out.
- Is a later "click to load" on the placeholder wanted? D1 keeps the original URL
  out of the DOM, so it would need the URL carried separately (a deliberate,
  reviewed change).
