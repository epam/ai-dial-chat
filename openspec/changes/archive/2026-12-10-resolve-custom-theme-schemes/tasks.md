# Tasks

Slicing strategy: **contract-first, then vertical**. Group 1 fixes the C2 contract (DTOs, normalizer, OpenAPI). Group 2 adds the branding asset route through the BFF and the client. Groups 3–5 are app slices: the selected/resolved/scheme model with its consumers, then palette and branding, then the embedded surfaces. Group 6 adds pack bindings and the `colorScheme` hand-off. Each group lands its own tests and docs. Group 7 holds integration checks only. The user chose one change in one PR.

Backend tests live under `apps/chat-api/src/themes/tests/`. Where a suite already uses `it.each`, new cases are rows. Frontend tests stay in their existing `tests/` folders. Relative imports are extensionless. Use the `lean-verification` skill for every verification command. Known baseline failures not caused by this change (part 1 tasks 2.8 and 4.3): order-dependent `chat-api:test` failures in the `app-config`/`config` suites, and `ETARGET` for `@epam/ai-dial-react-pdf-highlighter@0.4.0` in `attachment-canvas-consumer-fixture:pack-lib`. Task 0.1 re-checks them on the branch base.

## 0. Baseline

- [x] 0.1 On the branch base, run `npm exec nx test chat-api` and `npm exec nx run attachment-canvas-consumer-fixture:pack-lib` once and record which failures already exist. **Verification:** the note under this task lists the failing suites by name, or says there are none.
  - Note (2026-12-10, base `a52e646d1`): `chat-api:test` fails 216 tests in 12 suites, all under `src/app-config/tests/`: `app-config.controller`, `app-config.service.{catalog-permissions,client-config-caching,client-config,flags,managed,served-applications}`, `config-registry/composite-config.provider`, `feature-flags/feature-guard-module`, `managed-runtime/{managed-debug-logs,managed-runtime.service,shadow-comparison}`. `attachment-canvas-consumer-fixture:pack-lib` no longer fails on `ETARGET`; it fails earlier, in `@epam/ai-dial-attachment-canvas:typecheck` (`crossfade` not in `UseSkeletonTimingOptions`, `SKELETON_REVEAL_DURATION_MS` not exported by the installed ui-kit), which points at a local `node_modules`/ui-kit version mismatch, not at this change.

## 1. C2 contract: catalog metadata (backend, slice 1)

- [x] 1.1 In `apps/chat-api/src/themes/types/theme-catalog.ts`, add the string enum `ThemeColorScheme` (`light`, `dark`), the asset-ID and kebab-ID and semver pattern constants, the colour-value character allowlist, and extend the success branch of `ThemeCatalogNormalization` with an internal `assetPaths: ReadonlyMap<string, string>` (design D1). **Verification:** `npm exec nx lint chat-api`.
- [x] 1.2 In `apps/chat-api/src/themes/dto/theme-catalog.dto.ts`, add `ThemeCatalogSystemThemeIdsDto`, `ThemeCatalogAssetDto`, `ThemeCatalogBrandingDto`, `ThemeCatalogPackRefDto` and the optional fields on `ThemeCatalogDto` and `ThemeCatalogThemeDto`, with `@ApiPropertyOptional` examples, `enum`/`enumName` for `ThemeColorScheme`, and `additionalProperties: { $ref: getSchemaPath(...) }` plus `@ApiExtraModels` for the `assets` and `celebrationPacks` maps, as `apps/chat-api/src/celebrations/dto/celebration-catalog.dto.ts` does. No DTO declares `path`. **Verification:** `npm exec nx build chat-api`.
- [x] 1.3 Extend `normalizeThemeCatalog` in `apps/chat-api/src/themes/theme-catalog.normalizer.ts` in the D1 order: `schemaVersion` gate, `colorScheme`, colour allowlist in `normalizeColors`, `assets` with path checks, `branding`, `celebrationPacks`, `defaultThemeId`, `systemThemeIds` (both served, distinct, no contradicting scheme), `revision`. Every drop adds a value-free label to `dropped`. Update the allowlist comment above `IMAGE_KEY_MAP`. **Verification:** task 1.4 passes.
- [x] 1.4 Add rows to `apps/chat-api/src/themes/tests/theme-catalog.normalizer.spec.ts` and a new fixture `apps/chat-api/src/themes/tests/fixtures/theme-config.extended.json` (the spec's extended example with a full hash). Cover:
  - the legacy fixture producing byte-identical `themes` and `images` and no new field
  - the extended example output, with no `path`
  - `schemaVersion: 2` dropping every S5 field
  - invalid `revision` and invalid `colorScheme`
  - colour values with `;`, `url(`, quotes, over-long input, and a kept `color-mix(...)`
  - each asset rule: pattern, hash suffix, media type, bytes, `sha256`, and paths `../x`, `/x`, `a//b`, `a/./b`
  - branding to unknown and partly unknown assets
  - bindings with a bad key, packId or version, and more than 16 entries
  - `defaultThemeId` naming a dropped theme
  - `systemThemeIds` that is half-valid, identical, or contradicts a scheme
  - `dropped` labels containing no upstream value
  - the input still deep-equal to a frozen snapshot

  **Verification:** `npm run test:file -- apps/chat-api/src/themes/tests/theme-catalog.normalizer.spec.ts`.
- [x] 1.5 Add rows to the `getThemeCatalog` block of `apps/chat-api/src/themes/tests/theme.service.spec.ts` (extended document served, one `warn` per document listing the new labels) and to `apps/chat-api/src/themes/tests/theme-catalog.controller.spec.ts` (extended body over HTTP; legacy `GET /api/themes` still deep-equals the extended upstream document, including `path` and unknown fields). Leave `apps/chat-api/src/themes/tests/theme.controller.spec.ts` unchanged. **Verification:** `npm run test:file -- apps/chat-api/src/themes/tests/theme.service.spec.ts`, `npm run test:file -- apps/chat-api/src/themes/tests/theme-catalog.controller.spec.ts`, and `git diff --exit-code apps/chat-api/src/themes/tests/theme.controller.spec.ts apps/chat-api/src/themes/theme.controller.ts`.
- [x] 1.6 Regenerate with `npm run openapi`, then `npm run openapi:check`. Check that `libs/chat-api-client` has `ThemeColorScheme`, the new `ThemeCatalog*Dto` models with no `any`, and no kebab-case or `path` field. Commit the generated files without hand edits. **Verification:** `npm run openapi:check`, `npm exec nx build chat-api-client -- --skip-nx-cache`, `npm exec nx lint chat-api-client`.
- [x] 1.7 Docs for slice 1: in `docs/theme-customization.md`, document `schemaVersion`, `revision`, `defaultThemeId`, `systemThemeIds`, `colorScheme`, `assets`, `branding` and `celebrationPacks` in "Configuration file format" with the validation and drop rules, and replace "Keys are not validated" with the new name and value rules. **Verification:** `npm run validate:docs`.

## 2. Branding asset route (backend, slice 1 continued)

- [x] 2.1 Extract the bounded read, byte-count, SHA-256 and media-type checks from `apps/chat-api/src/celebrations/celebrations-upstream.reader.ts` into a pure `readVerifiedUpstream` in `apps/chat-api/src/common/utils/verified-upstream-read.ts` (design D2). `CelebrationsUpstreamReader.read` keeps its signature, logs and exception mapping and delegates to it. Add `apps/chat-api/src/common/utils/tests/verified-upstream-read.spec.ts` (the folder already holds several specs, so `apps/chat-api/AGENTS.md` puts it under `tests/`) (match, short body, long body cut at declared size + 1, hash mismatch, media-type mismatch, timeout, redirect refused). **Verification:** `npm run test:file -- apps/chat-api/src/common/utils/tests/verified-upstream-read.spec.ts` and `npm run test:file -- apps/chat-api/src/celebrations/tests/celebrations-upstream.reader.spec.ts` with the latter file unmodified.
- [x] 2.2 In `ThemeService`, expose the memoised normalization as `getThemeCatalogNormalization()` and make `getThemeCatalog()` use it. Create `apps/chat-api/src/themes/theme-asset.service.ts` (`ThemeAssetService`, `Logger`, `ConfigService`, shared cache key `themes:asset:<assetId>`). It throws `NotFoundException('Theme asset not found')` for an unregistered ID before any asset request. It builds the URL with `new URL(path, base + '/')` and asserts that it stays under the base, reads through `readVerifiedUpstream` with `THEMES_SERVICE_TIMEOUT_MS`, and maps upstream non-OK and verification failures to `502` and timeout or unreachable to `503`, as design D2 states. **Verification:** task 2.4 passes.
- [x] 2.3 Create `apps/chat-api/src/themes/dto/get-theme-asset.dto.ts` (`@IsString`, `@Matches` with the shared asset-ID pattern, `@ApiProperty`) and `apps/chat-api/src/themes/theme-asset.controller.ts`, following `getCelebrationAsset` in `apps/chat-api/src/celebrations/celebrations.controller.ts`. It has `@Public()`, `@ApiTags('themes')`, `@Controller({ path: 'themes/assets', version: '1' })` and the handler `getThemeAsset`, sends the D2 headers, and declares `@ApiResponse` for 200 (binary `content` for `image/svg+xml` and `image/png`), 400, 404, 502 and 503. Register the controller and `ThemeAssetService` in `apps/chat-api/src/themes/themes.module.ts`, with no `exports` and no `CelebrationsModule` import. **Verification:** task 2.4 passes.
- [x] 2.4 Add `apps/chat-api/src/themes/tests/theme-asset.service.spec.ts` and supertest cases in `apps/chat-api/src/themes/tests/theme-asset.controller.spec.ts` (real `ThemesModule`, URI versioning, mocked `fetch`). Cover:
  - 200 with every D2 header for SVG and for PNG
  - 400 for `..%2Fconfig.json` and an uppercase ID, with no upstream call
  - 404 for an unregistered ID, with no asset request
  - 502 for a hash mismatch, an oversized body, a media-type mismatch and an upstream 404
  - 503 for a timeout
  - one upstream asset request for two calls within the TTL
  - access without a session under the global `SessionGuard`
  - `GET /api/v1/themes/icon` still 404

  **Verification:** `npm run test:file -- apps/chat-api/src/themes/tests/theme-asset.service.spec.ts` and `npm run test:file -- apps/chat-api/src/themes/tests/theme-asset.controller.spec.ts`.
- [x] 2.5 Regenerate with `npm run openapi` and check `ThemesApi.getThemeAsset`/`getThemeAssetRaw`. Add `ApiEndpoints.THEME_ASSETS = '/api/v1/themes/assets'` to `apps/chat/src/server-api/base.ts` and `getThemeAssetUrl(assetId)` to `apps/chat/src/server-api/themes.api.ts`, modelled on `getCelebrationAssetUrl`. Add cases to `apps/chat/src/server-api/tests/themes.api.spec.ts` (encoding, no other module builds the path). **Verification:** `npm run openapi:check`, `npm exec nx build chat-api-client -- --skip-nx-cache`, `npm exec nx lint chat-api-client`, `npm run test:file -- apps/chat/src/server-api/tests/themes.api.spec.ts`.
- [x] 2.6 Docs for slice 2: add `GET /api/v1/themes/assets/{assetId}` to `apps/chat-api/README.md` (endpoint table and errors) and to `docs/architecture.md` (controller and endpoint tables, the `ApiEndpoints` table, the `common/utils` shared read). In `docs/theme-customization.md` "Logos and icons", describe asset-based branding beside the four image fields. **Verification:** `npm run validate:docs`.
- [x] 2.7 Close the backend slices. **Verification:** `npm exec nx test chat-api` (compare with 0.1), `npm exec nx lint chat-api`, `npm exec nx build chat-api`, `npm run verify:changed`.
  - Note (2026-12-10): `nx lint chat-api`, `nx typecheck chat-api` and `nx build chat-api` pass. `nx test chat-api` fails the same 216 tests in the same 12 `app-config` suites as 0.1, and nothing else. `verify:changed` fails only in lib typechecks (`attachment-canvas`, `attachment-input`, `builder-form`, `publish-panel`, `settings-panel`, `share`, `usage-dashboard`, `conversation-panel`) on `crossfade` / `SKELETON_REVEAL_DURATION_MS`. The local `node_modules` holds `@epam/ai-dial-ui-kit` 0.17.3 while `package.json` asks for `^0.17.7`; none of those files is touched by this change.

## 3. Selected, resolved and scheme (app, slice 2)

- [x] 3.1 Create `apps/chat/src/utils/theme-resolution.ts` with `getSystemThemePair`, `resolveSelectedThemeId`, `resolveThemeId`, `resolveColorScheme` and `resolveBaseTheme`, using `ColorScheme` from `@epam/ai-dial-chat-hooks/utils` (design D4). Add `apps/chat/src/utils/tests/theme-resolution.spec.ts` as `it.each` tables. Cover arbitrary dark IDs; stored served, unserved and `system` with and without a pair; `defaultThemeId` set and absent; a custom system pair with and without declared schemes; a declared scheme overriding the ID; and no catalog. **Verification:** `npm run test:file -- apps/chat/src/utils/tests/theme-resolution.spec.ts`.
- [x] 3.2 Rework `apps/chat/src/context/ThemeContext.tsx` (design D4): keep `config`, `selectedThemeId` and `osScheme` in state; derive `currentTheme` and `colorScheme` with `useMemo`; subscribe to `matchMedia` while the selection is `system` and a pair exists; never write a resolved or default ID to storage; keep the `cancelled` flag; add `colorScheme` to `ThemeContextType` and the memoised value. **Verification:** task 3.3 passes.
- [x] 3.3 Add rows to the `it.each` tables in `apps/chat/src/context/tests/ThemeContext.spec.tsx`. Cover:
  - an arbitrary dark ID giving `colorScheme: dark`
  - a missing saved ID kept in storage and restored on a later catalog
  - `defaultThemeId` applied without a storage write; a stored ID beating it
  - a custom system pair with an OS flip
  - `system` without a pair
  - `setTheme` before the catalog resolves beating `defaultThemeId`
  - a late response after unmount
  - the rollback scenario (metadata removed, `acme-night` still restored)

  **Verification:** `npm run test:file -- apps/chat/src/context/tests/ThemeContext.spec.tsx`.
- [x] 3.4 Update `apps/chat/src/hooks/theme/useThemeOptions.ts` to pin the system pair (or `light`/`dark`) first and offer `System` whenever a pair exists, memoised on themes, the pair and `t`. Add rows to `apps/chat/src/hooks/theme/tests/useThemeOptions.spec.ts` for a custom pair and for a catalog with neither. **Verification:** `npm run test:file -- apps/chat/src/hooks/theme/tests/useThemeOptions.spec.ts`.
- [x] 3.5 Create `apps/chat/src/utils/color-scheme.ts` with `toCodeBlockTheme` and `toEditorTheme` (design D7), with `apps/chat/src/utils/tests/color-scheme.spec.ts`. Switch to `useTheme().colorScheme`:
  - code blocks: `apps/chat/src/app/app.tsx`, `apps/chat/src/components/ConversationView/ConversationMessageItem.tsx`
  - `apps/chat/src/components/SkillFilePreview/SkillFilePreview.tsx`
  - editors: `apps/chat/src/pages/PromptEditor/PromptEditor.tsx`, `apps/chat/src/pages/SkillEditor/SkillEditor.tsx`, `apps/chat/src/pages/ScheduledTaskCreatePage/ScheduledTaskCreatePage.tsx`, `apps/chat/src/pages/ScheduledTaskEditPage/ScheduledTaskEditPage.tsx`, `apps/chat/src/pages/ProjectCreatePage/ProjectCreatePage.tsx`, `apps/chat/src/pages/ProjectEditPage/ProjectEditPage.tsx`

  Add `colorScheme` to each `useTheme` mock these suites use, including `apps/chat/src/components/ConversationView/tests/conversation-message-item-mocks.tsx`. **Verification:** `npm run test:file --` for `apps/chat/src/utils/tests/color-scheme.spec.ts`, `apps/chat/src/components/SkillFilePreview/tests/SkillFilePreview.spec.tsx` (new rows: light and dark custom IDs), `apps/chat/src/components/ConversationView/tests/ConversationMessageItem.content.spec.tsx` (new rows: `acme-day` gives light code blocks, `acme-night` dark), `apps/chat/src/app/tests/app.spec.tsx`, and the editor-page suites under `apps/chat/src/pages/{PromptEditor,SkillEditor,ScheduledTaskEditPage,ProjectCreatePage,ProjectEditPage}/tests/`.
- [x] 3.6 Re-grep `ThemeId.Dark`, `ThemeId.Light` and `=== 'dark'` under `apps/chat/src` and `libs/*/src`. Only `theme-resolution.ts`, `useThemeOptions.ts` (labels), `theme-preload.ts` (S5.3) and `ThemeContext.tsx` (initial value) may remain. **Verification:** the grep output, pasted as a note under this task.
  - Note (2026-12-10): the matches are `ThemeContext.tsx` (initial `light` selection), `theme-resolution.ts` (the legacy pair, the `light` fallback and the ID rule), `theme-preload.ts` (S5.3), `useThemeOptions.ts` (labels and the legacy pinned pair), and `celebration-pack.ts` (`toCelebrationColorScheme`), which task 6.1 switches to a scheme. The unchecked cast in `useMcpAppHostContext` does not match the grep and is task 5.1.
- [x] 3.7 Docs for slice 2: in `docs/theme-customization.md`, rewrite "Theme ids and the theme picker" for the resolution order, the system pair, the picker order and the scheme rule. Update the `docs/architecture.md` Theming section for selected, resolved and scheme ownership. **Verification:** `npm run validate:docs`, then `npm run verify:changed`.
  - Note (2026-12-10): `validate:docs` passes. Nx skips `chat:typecheck` because the lib typechecks fail on the stale local ui-kit (see 2.7), so `npx tsc -p apps/chat/tsconfig.spec.json --noEmit` was run instead: none of its errors is in a file this change touches. `test:changed`: `chat` fails 4 tests in `NegativeFeedbackModal.spec.tsx`, `Conversation.spec.tsx` (2) and `UsageTab.spec.tsx`, the same 4 with this change stashed; `chat-api` fails only the 0.1 baseline.

## 4. Palette, validation, branding and fallbacks (app, slice 3)

- [x] 4.1 Create `apps/chat/src/utils/theme-tokens.ts` with `validateThemeColors` and `composeThemePalette` (design D5), with `apps/chat/src/utils/tests/theme-tokens.spec.ts`. Cover: bad names; values `CSS.supports` rejects; the fallback when `CSS.supports` is missing; one warning per dropped key with no value; base plus override precedence. **Verification:** `npm run test:file -- apps/chat/src/utils/tests/theme-tokens.spec.ts`.
- [x] 4.2 In `ThemeContext`, apply `composeThemePalette(base, resolved)` after `clearPreloadedThemeColors`, and set `document.documentElement.style.colorScheme`. Add rows to `apps/chat/src/context/tests/ThemeContext.spec.tsx`: a sparse dark theme over the `dark` base; switching to a theme without a token removes it; an invalid value keeps the base value; `color-scheme` follows the scheme. Add a row to `libs/chat-hooks/src/shared/tests/theme-colors.spec.ts` that applies a full palette and then a sparse one, proving removed overrides are cleared. **Verification:** `npm run test:file -- apps/chat/src/context/tests/ThemeContext.spec.tsx` and `npm run test:file -- libs/chat-hooks/src/shared/tests/theme-colors.spec.ts`.
  - Note (2026-12-10): `theme-colors.spec.ts` already has the full-then-sparse case (`removes keys the next theme does not declare`), so no duplicate row was added; `applyThemeColors` is unchanged.
- [x] 4.3 Add `resolveThemeBranding` to `apps/chat/src/utils/theme-resolution.ts` (design D6 table) with rows in `apps/chat/src/utils/tests/theme-resolution.spec.ts`. In `ThemeContextType`, replace `currentThemeLogo`, `currentThemeFavicon` and `currentThemeWelcomeIcon` with `currentThemeLogoUrl`, `currentThemeFaviconUrl`, `currentThemeFaviconType` and `currentThemeWelcomeIconUrl`. **Verification:** `npm run test:file -- apps/chat/src/utils/tests/theme-resolution.spec.ts`.
- [x] 4.4 Move the branding consumers to the URLs:
  - change `useFavicon` to `(url?, type?)`, keeping the probe-before-swap
  - `apps/chat/src/components/Header/Logo.tsx`
  - `apps/chat/src/components/Navigation/SidebarNavigation.tsx`
  - `apps/chat/src/pages/auth/Login.tsx`
  - `apps/chat/src/components/NewConversationComposer/NewConversationComposer.tsx`, where the welcome icon hides on `onError`

  Update the `useTheme` mocks in `apps/chat/src/pages/ConversationRoute/ConversationRoute.spec.tsx` and `ConversationRoute.integration.spec.tsx`. **Verification:** `npm run test:file --` for:
  - `apps/chat/src/hooks/favicon/useFavicon.spec.ts`: an asset URL with `image/svg+xml`; a failing URL keeps the previous favicon
  - `apps/chat/src/components/Header/tests/Logo.spec.tsx`
  - `apps/chat/src/components/Navigation/tests/SidebarNavigation.spec.tsx`
  - `apps/chat/src/pages/auth/Login.spec.tsx`
  - `apps/chat/src/components/NewConversationComposer/tests/NewConversationComposer.spec.tsx`: a broken icon is not rendered
  - the two `ConversationRoute` suites
- [x] 4.5 Add rows to `apps/chat/src/context/tests/ThemeContext.spec.tsx` for the branding fallbacks: branding beats `images`; a dark custom theme gets `chatLogoDark`; a dark scheme without `chatLogoDark` gets no logo; no favicon leaves the document favicon alone. **Verification:** `npm run test:file -- apps/chat/src/context/tests/ThemeContext.spec.tsx`.
- [x] 4.6 Create `apps/chat/src/utils/tests/theme-contrast.spec.ts` (`getContrastRatio` and `THEME_TEXT_PAIRS` inside the spec, since nothing at runtime uses them) with light and dark fixtures in `apps/chat/src/utils/tests/fixtures/themes-palettes.json`, copied from Themes `static/config.json` at `4c67fc8` (design D10). Record each failing pair with its ratio in the spec's exception table and in a note under this task for the Themes follow-up. **Verification:** `npm run test:file -- apps/chat/src/utils/tests/theme-contrast.spec.ts`.
  - Note (2026-12-10): 18 of 28 checked pairs are below 7:1 in the published palettes; `light` `text-tertiary` is below 4.5:1 too. Dark: `text-secondary`/`bg-layer-sunken` 6.83; `text-tertiary` on base/raised/sunken 5.51/4.86/4.33; `text-accent` and `text-info` 5.79; `text-error` 6.06. Light: `text-secondary` on base/raised/sunken 5.58/5.83/5.29; `text-tertiary` 3.09/3.23/2.93; `text-accent` and `text-info` 6.24; `text-error` 6.03; `text-success` 5.35; `text-warning` 5.31 (all on `bg-layer-base` unless stated). For the Themes follow-up; not fixed in Chat.
- [x] 4.7 Docs for slice 3: in `docs/theme-customization.md`, cover palette composition over the base theme, the browser validator, the replaced "half applies" paragraph, the branding fallback table, the missing logo, favicon and welcome icon behaviour, and the AAA pair list with any recorded exceptions. Update the `docs/architecture.md` Theming diagram (validate → compose → apply). **Verification:** `npm run validate:docs`, then `npm run verify:changed`.

## 5. Embedded surfaces (app and libs, slice 2 continued)

- [x] 5.1 In `libs/chat-hooks/src/mcp-apps/useMcpAppHostContext/useMcpAppHostContext.ts`, add optional `colorScheme?: ColorScheme` to `McpAppHostContextParams`. Set `theme` to `mcpAppTheme ?? colorScheme ?? (theme === ColorScheme.Dark ? Dark : Light)` with no cast. Pass `colorScheme` from `apps/chat/src/hooks/attachment/useMcpAppHostAdapter.ts`. Update the JSDoc and `libs/chat-hooks/README.md`. Architecture guard: the hook still reads no app context, storage or config. **Verification:** `npm run test:file -- libs/chat-hooks/src/mcp-apps/useMcpAppHostContext/tests/useMcpAppHostContext.spec.ts` (new rows: `acme-night` with dark scheme gives `dark`; override wins; no scheme with ID `dark`).
- [x] 5.2 Add the `VisualizerColorScheme` enum and `colorScheme?` to `CustomVisualizerDataLayout` in `libs/chat-shared/src/models/custom-visualizer.ts`, export it, and update `libs/chat-shared/README.md`. Add an optional trailing `colorScheme` to `resolveVisualizerCanvasContent` and `resolveGroupedVisualizerCanvasContent` in `libs/chat-hooks/src/files/attachment-canvas.ts`, and update `libs/chat-hooks/README.md`. Architecture guard: both libs receive the resolved value only, with no theme ID rule, endpoint or context. **Verification:** `npm run test:file -- libs/chat-hooks/src/files/tests/attachment-canvas.spec.ts` (layout includes `colorScheme` when given and omits it otherwise), then `npm run validate:docs`.
- [x] 5.3 Pass `useTheme().colorScheme`:
  - from `apps/chat/src/hooks/conversation/useGroupedVisualizer.ts` and `apps/chat/src/hooks/attachment/useAttachmentCanvasResolvers.ts`
  - into `buildCustomViewerUrl` in `apps/chat/src/utils/custom-viewer.ts`, and as `layout.colorScheme` in `apps/chat/src/components/CustomViewer/CustomViewerFrame.tsx`
  - as `AppsEditorIframeQuery.ColorScheme` in `apps/chat/src/pages/ApplicationEditor/setup/AppEditorIframe.tsx`, with the enum member added in `apps/chat/src/types/apps-editor.ts`

  **Verification:** `npm run test:file --` for:
  - `apps/chat/src/hooks/attachment/tests/useAttachmentCanvasResolvers.spec.ts`
  - `apps/chat/src/utils/tests/custom-viewer.spec.ts`
  - `apps/chat/src/components/CustomViewer/tests/CustomViewerFrame.spec.tsx`: `theme=acme-night`, `colorScheme=dark`, re-send on a scheme change
  - `apps/chat/src/pages/ApplicationEditor/setup/tests/AppEditorIframe.spec.tsx`
  - `apps/chat/src/components/ConversationView/tests/ConversationMessageItem.visualizers.spec.tsx`: the grouped layout carries `colorScheme`
- [x] 5.4 Docs for slice 2 surfaces: add `colorScheme` to the URL table and the `SEND_VISUALIZE_DATA` example in `docs/custom-viewers.md`, and note in `docs/theme-customization.md` what embedded surfaces receive (design D8 table). **Verification:** `npm run validate:docs`, then `npm run verify:changed`.

## 6. Celebration pack bindings and the colorScheme hand-off (app, slice 4)

- [x] 6.1 In `apps/chat/src/utils/celebration-pack.ts`, change `toCelebrationColorScheme` to take a scheme instead of an ID (design D7). Add `selectCelebrationPackRef(catalog, eventId, binding)` (design D9). Add rows to `apps/chat/src/utils/tests/celebration-pack.spec.ts`:
  - a registered binding wins over a different default version
  - an unknown pack, an unlisted version and an `eventId` mismatch fall back to the default
  - no binding and no default gives `null`

  **Verification:** `npm run test:file -- apps/chat/src/utils/tests/celebration-pack.spec.ts`.
- [x] 6.2 In `apps/chat/src/hooks/celebration/useCelebrationPacks.ts`, accept `themePackRef`, add it to `requestKey`, resolve through `selectCelebrationPackRef`, and on a failed bound pack try the differing default once. Update the JSDoc example. Add rows to `apps/chat/src/hooks/celebration/tests/useCelebrationPacks.spec.ts`:
  - a registered binding fetches the bound version
  - an unknown pack requests only the default
  - a bound version answering `502` falls back to the default, then to bundled
  - a binding under `bundled` mode or with no plan makes no request
  - a binding change refetches, and an unchanged binding does not

  **Verification:** `npm run test:file -- apps/chat/src/hooks/celebration/tests/useCelebrationPacks.spec.ts`.
- [x] 6.3 In `apps/chat/src/context/CelebrationHost.tsx`, take `colorScheme` from `useTheme()` through `toCelebrationColorScheme(scheme)`, and pass the resolved theme's `celebrationPacks?.[activeEventId]` as primitives only when `activeEventId` is set. Keep the `resetKey` parts. Add rows to `apps/chat/src/context/tests/CelebrationHost.spec.tsx`:
  - `acme-night` with a dark scheme puts `dark` in `resetKey` and the hook input
  - an OS flip under `system` changes `resetKey`
  - `UI_EVENT=none` with a binding requests nothing
  - switching to a theme with a listed binding changes `resetKey` and the pack key

  **Verification:** `npm run test:file -- apps/chat/src/context/tests/CelebrationHost.spec.tsx`.
- [x] 6.4 Docs for slice 4: in the `docs/architecture.md` "Celebration packs" section, describe binding resolution (index-listed binding, then default) and the scheme source. In `docs/theme-customization.md`, document `celebrationPacks` and the version-pin rollback note (design, Risks). **Verification:** `npm run validate:docs`, then `npm run verify:changed`.

## 7. Integration checks

- [x] 7.1 Backend gate: `npm exec nx test chat-api`, `npm exec nx lint chat-api`, `npm exec nx build chat-api`, `npm run openapi && npm run openapi:check`, `npm exec nx build chat-api-client -- --skip-nx-cache`, `npm exec nx lint chat-api-client`. Compare failures with 0.1 and record any difference. **Verification:** commands pass, or only the 0.1 baseline failures remain.
  - Note (2026-12-10): `nx lint`, `nx build chat-api`, `npm run openapi`, `openapi:check`, and the `chat-api-client` build and lint pass. `nx test chat-api` fails only the 216 baseline tests in the 12 `app-config` suites from 0.1.
- [x] 7.2 Docs and specs gate: `npm run validate:docs`, `npm run validate:specs`, `openspec validate resolve-custom-theme-schemes --strict`. **Verification:** all three pass.
  - Note (2026-12-10): all three pass.
- [x] 7.3 Close the change with exactly one `npm run verify:full`, plus `npm run build:quiet` because the generated client and lib entry points change. Report what was not run (browser, live themes host). Report `format:check` failures in untracked local files without reformatting them. **Verification:** the command output, summarised in a note under this task.
  - Note (2026-12-10): after `npm ci` restored `@epam/ai-dial-ui-kit` 0.17.7 (the stale 0.17.3 had broken the lib typechecks) and with `NX_DAEMON=false` (the daemon had kept the pre-install project graph): `typecheck:full` passes; `nx run-many --targets=lint` passes for every project; `build:quiet` passes. `format:check` fails only on 21 untracked local files (`analytics-sdk-prompts/`, `refactoring*`, `technical-debt-remediation-plan.md`, `docs/{conversation-storage,core-v2,sharing-graph,sharing-service}/`), none of them part of this change and left unformatted on purpose. `test:full` found two regressions of this change, both fixed with a regression test: `ThemeContext` resolved the selection in an effect after the catalog commit, so one render paired the new catalog with an unserved stored id and cleared the painted colours (now resolved in the same update as the catalog); and `useAttachmentCanvasResolvers` rebuilt `resolvers` on every options change, which made the canvas reload in a loop (`SkillDetailsPdfPreview` timed out; now memoised on the scheme only). After the fixes `nx test chat` fails only `NegativeFeedbackModal.spec.tsx`, which fails identically without this change; `chat-api` fails only the 0.1 baseline; `reusable-workflows-consumer-fixture:verify` and `usage-dashboard-consumer-fixture:verify` fail on an npm registry `E404` for the `@tabler/icons-react@3.57.0` tarball (lockfile unchanged). Not run: a browser and a live themes host.

## Workflow follow-up

- Themes repository (Themes owner, separate PR after Chat review; not authorised by this change): add `schemaVersion: 1`, `revision`, `defaultThemeId: "light"`, `systemThemeIds: { "light": "light", "dark": "dark" }` and `colorScheme` on both themes to `static/config.json`, and correct the README that calls dark the default. Add branding assets and bindings per deployment only when needed. It can ship before or after Chat, because the BFF drops unknown fields.
- Report every AAA exception from task 4.6 to the Themes repository.
- #9224 bookkeeping, after merge: this change closes scope items 3–8 (metadata, legacy normalization, selected/resolved/scheme, base palette and overrides, preference and fallback rules, variants and bindings) and the acceptance criteria on arbitrary dark IDs, default and system mappings, sparse changes and refreshes, invalid values and missing branding, `UI_EVENT=none` and host restrictions, and host-independent public models. First paint (scope item 9) and the "reloading paints before the bundle" criterion stay open for S5.3 (`extend-theme-first-paint-for-custom-mappings`).
- Archive with `opsx:archive` after review; the deltas update ten main specs.
