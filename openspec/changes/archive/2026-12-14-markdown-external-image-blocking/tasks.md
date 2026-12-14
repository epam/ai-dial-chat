Slicing strategy: **risk-first, then vertical.** Slice 1 closes F-01 in the shared
renderer on its own (block everything external, no config) and is shippable alone.
Slice 2 adds the server-side allowlist and CSP. Slice 3 connects the allowlist to
the renderer in `apps/chat`. Each slice ends green with `npm run verify:changed`.

## 1. Renderer blocks external images (lib, fail-closed)

- [x] 1.1 Add the image policy context to `libs/chat-shared/src/components/MarkdownImagePolicy/`:
  `markdown-image-policy-context.ts` (`DEFAULT_MARKDOWN_IMAGE_POLICY` with `isExternalImageAllowed: () => false` and
  English `labels.blockedImage` `External image blocked`), `MarkdownImagePolicyProvider.tsx`
  with the interface in `libs/chat-shared/src/models/markdown-image-policy.ts`
  and `libs/chat-shared/src/hooks/useMarkdownImagePolicy.ts` (returns the default outside a provider, does not
  throw; JSDoc explains why). Export all three from `libs/chat-shared/src/index.ts`.
  Verification: `npm run test:file -- libs/chat-shared/src/hooks/tests/useMarkdownImagePolicy.spec.tsx`
  (default without provider; provided value with provider).
- [x] 1.2 In `libs/chat-shared/src/components/MarkdownRenderer/MarkdownRenderer.tsx`,
  extend `composeUrlTransform` per design D1: for `src` on `img`/`source`, resolve
  the final URL against `window.location.href`, keep same-origin, ask the policy for
  cross-origin `http(s)`, otherwise return `''`. Read the policy with
  `useMarkdownImagePolicy` and add it to the `useMemo` deps of `effectiveUrlTransform`.
  Verification: `npm run test:file -- libs/chat-shared/src/components/MarkdownRenderer/tests/MarkdownRenderer.spec.tsx`.
- [x] 1.3 Remove `srcSet` from the sanitize schema (`attributes.source` → `[]`,
  `img` without `srcSet`) in `sanitizeRehypePlugin` (design D2).
  Verification: same spec file.
- [x] 1.4 Add `BlockedMarkdownImage.tsx` (+ `.module.scss`) under
  `libs/chat-shared/src/components/MarkdownRenderer/BlockedMarkdownImage/`: inline span, `IconPhotoOff`
  with `stroke={DIAL_KIT_ICON_STROKE}` and `aria-hidden`, label from the policy,
  `: {alt}` when alt is non-empty; color via new `MarkdownRendererColors.blockedImageText`
  → `--cm-blocked-image-text` (fallback in the `.module.scss`), typography via new
  `MarkdownRendererClassNames.blockedImage` defaulting to `dial-tiny-text`, public
  class `dial-chat-shared-blocked-image` (`CHAT_SHARED_CLASS.blockedImage`). Wire it into the default `img` component in
  `buildMarkdownComponents` for an empty/missing `src`.
  Verification: `npm run test:file -- libs/chat-shared/src/components/MarkdownRenderer/tests/BlockedMarkdownImage.spec.tsx`.
- [x] 1.5 Unit tests in `libs/chat-shared/src/components/MarkdownRenderer/tests/MarkdownRenderer.spec.tsx`
  (queries by role/text; assert on `img` elements and the absence of any `[src]`/`[srcset]`
  pointing off-origin): markdown external image → placeholder with alt text;
  raw HTML `<img>` external → placeholder; `//host` and `/\host` → blocked;
  `<picture><source srcset>` → no `srcset` in the DOM; same-origin relative image
  renders; `files/…` rewritten by a host `urlTransform` renders; provider allowing
  one origin renders it and still blocks another; consumer `components.img`
  override never receives an external `src`; streaming render blocks the same way.
  Update the existing "leaves markdown image src unchanged" case to use a
  same-origin URL.
- [x] 1.6 RTL: the placeholder uses only logical spacing (`gap-*`/`ms-*`), the
  icon is not mirrored; add an RTL render case (`dir="rtl"`) to
  `BlockedMarkdownImage.spec.tsx` asserting icon-then-text order follows direction.
- [x] 1.7 Architecture guard: confirm `libs/chat-shared` diff has no `/api` paths,
  env/config reads, origin lists, i18n imports or `apps/chat` imports; only
  `window.location` and the injected callback.
  Verification: `npm exec nx lint @epam/ai-dial-chat-shared`.
- [x] 1.8 Docs: `libs/chat-shared/README.md` — new "Markdown image policy" section
  (provider, hook, fail-closed default, warning that an allowlisted origin must not
  reflect arbitrary URLs), `blockedImageText` in the colors list, `blockedImage` in
  classNames, `dial-chat-shared-blocked-image` in the class table.
  Verification: `npm run validate:docs`.
- [x] 1.9 Slice check: `npm run verify:changed` (covered by the per-file `test:file` runs and the 4.3 full run).

## 2. `MARKDOWN_IMAGE_ALLOWED_ORIGINS` in chat-api

- [x] 2.1 Add `MARKDOWN_IMAGE_ALLOWED_ORIGINS?: string[] = []` to
  `apps/chat-api/src/config/env/server.env.ts`, same `@Transform` and
  `@Matches(IFRAME_ORIGIN_PATTERN, { each: true, message })` as
  `ALLOWED_CONNECT_ORIGINS`; add it to the snapshot in
  `apps/chat-api/src/config/tests/environment-composition.spec.ts`.
  Verification: `npm run test:file -- apps/chat-api/src/config/tests/environment-composition.spec.ts`
  and `npm run test:file -- apps/chat-api/src/config/tests/explicit-environment.spec.ts`
  (add valid / wildcard / invalid path, `*`, `;` cases).
- [x] 2.2 Register `markdown.allowedImageOrigins` in
  `apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`
  (`json`, `client`, default `[]`, `localOnlyKey(LocalOnlyReason.SecurityPolicy)`)
  and its fixture in `apps/chat-api/src/app-config/tests/config-registry/env-resolution.fixtures.ts`.
  Verification: `npm run test:file -- apps/chat-api/src/app-config/tests/config-registry`
  and `npm run test:file -- apps/chat-api/src/app-config/tests/managed-config`
  (key rejected in a managed payload).
- [x] 2.3 Map it to `markdownImageAllowedOrigins` in
  `apps/chat-api/src/app-config/client-config.mapper.ts` (non-array → `[]`, add to
  the always-present defaults) and add `@ApiPropertyOptional({ type: [String] })`
  to `apps/chat-api/src/app-config/dto/client-config-response.dto.ts`.
  Verification: `npm run test:file -- apps/chat-api/src/app-config/tests/client-config.mapper.spec.ts`
  and `npm run test:file -- apps/chat-api/src/app-config/tests/app-config.service.client-config.spec.ts`.
- [x] 2.4 CSP: add `allowedImageOrigins` to `CspOptions` in
  `apps/chat-api/src/config/csp.ts` and append to `imgSrc`; read the env var once in
  `apps/chat-api/src/main.ts` and pass it to `createHelmetOptions` and
  `createFrontendMiddleware`; forward it in `apps/chat-api/src/app/static-assets.ts`
  like `allowedConnectOrigins`. Leave `createHtmlPreviewCspHeader` unchanged.
  Verification: `npm run test:file -- apps/chat-api/src/config/tests/csp.spec.ts`
  and `npm run test:file -- apps/chat-api/src/app/tests/static-assets.spec.ts`
  (unset → unchanged `img-src`; configured → appended in enforced and report-only;
  not in `connect-src`/`frame-src`; preview CSP unchanged).
- [x] 2.5 OpenAPI: `npm run openapi`, `npm run openapi:check`, then
  `npm exec nx build chat-api-client` and `npm exec nx lint chat-api-client`.
- [x] 2.6 Docs: `apps/chat-api/.env.template` (commented example next to
  `ALLOWED_CONNECT_ORIGINS`, warning to list only operator-controlled origins),
  `apps/chat-api/README.md` env table, the CSP paragraph in `docs/architecture.md`.
  Verification: `npm run validate:docs`.
- [x] 2.7 Slice check: `npm run verify:changed` (covered by the per-file `test:file` runs and the 4.3 full run).

## 3. apps/chat supplies the allowlist

- [x] 3.1 Extract the origin normalisation from
  `apps/chat/src/hooks/attachment/usePdfPreviewLoader.ts` into
  `normalizeAllowedOrigins` in `apps/chat/src/utils/allowed-origins.ts`; make the
  hook import it with no behaviour change.
  Verification: `npm run test:file -- apps/chat/src/utils/tests/allowed-origins.spec.ts`
  (exact, wildcard, `%2A`, invalid entries dropped) and
  `npm run test:file -- apps/chat/src/hooks/attachment/tests/usePdfPreviewLoader.spec.ts`.
- [x] 3.2 Add `markdownImageAllowedOrigins: string[]` (default `[]`, preserved on
  error like other fields) to `apps/chat/src/context/AppConfigContext.tsx`.
  Verification: `npm run test:file -- apps/chat/src/context/tests/AppConfigContext.spec.tsx`.
- [x] 3.3 i18n: add `BlockedExternalImage = 'chat.blockedExternalImage'` to
  `apps/chat/src/constants/i18n-keys/chat.ts` and
  `"blockedExternalImage": "External image blocked"` under `chat` in
  `apps/chat/src/i18n/locales/en.json`.
- [x] 3.4 Add `apps/chat/src/context/MarkdownImagePolicyHost.tsx` (design D4):
  memoised policy from `useAppConfig()`, `normalizeAllowedOrigins`,
  `matchesAllowedOrigin` and `t(ChatI18nKeys.BlockedExternalImage)`; mount it in
  `apps/chat/src/AppRoot.tsx` directly inside `AppConfigProvider`.
  Verification: `npm run test:file -- apps/chat/src/context/tests/MarkdownImagePolicyHost.spec.tsx`
  (no origins → external image placeholder with translated label; exact origin
  renders; `*.` pattern matches subdomain but not bare host; `http` vs `https`
  mismatch blocked).
- [x] 3.5 Integration test through a real consumer:
  `apps/chat/src/components/ConversationView/tests/ConversationMessageItem.content.spec.tsx`
  — assistant message with an external image shows the placeholder, a `files/…`
  image renders via `/api/v1/files/download`.
- [x] 3.6 Slice check: `npm run verify:changed` (covered by the per-file `test:file` runs and the 4.3 full run).

## 4. Close

- [x] 4.1 `npm run validate:specs` and `npm run validate:docs`.
- [x] 4.2 `npm run build:quiet` (shared lib exports changed). Passed; no new preload or stylesheet in `index.html`.
- [x] 4.3 `npm run verify:full` once. Typecheck and lint pass. `format:check` fails only on two `.github/instructions/*.md` files this change does not touch. In the full test run, the chat-hooks cURL `spawnSync` specs fail on Windows (no chat-hooks diff) and two chat-api timing specs time out under concurrency but pass in isolation.
- [x] 4.4 Review follow-ups: show the placeholder only for a policy-blocked image
  (`classifyMarkdownImageUrl` + blocked-node `WeakSet`, design D1), fix the D6
  color note to `--text-primary`, document why `source` stays in the tag set,
  and export the policy provider/hook/types from `./markdown` too.
  Verification: `npm run test:file -- libs/chat-shared/src/components/MarkdownRenderer/tests/MarkdownRenderer.spec.tsx libs/chat-shared/src/utils/tests/markdown-image-url.spec.ts`.
