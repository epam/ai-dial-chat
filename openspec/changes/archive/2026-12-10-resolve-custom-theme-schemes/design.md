# Design: resolve-custom-theme-schemes

## Context

See proposal.md (Why, Problem). State on `development` `a52e646d1`:

- `normalizeThemeCatalog` (`apps/chat-api/src/themes/theme-catalog.normalizer.ts`) allowlists theme fields in `normalizeTheme` and images in `IMAGE_KEY_MAP`. `ThemeService.getThemeCatalog` memoises the normalization per cached `themes:config` document in a `WeakMap` (part 1, D3). The legacy passthrough and icon proxy are frozen.
- `CelebrationsUpstreamReader` (`apps/chat-api/src/celebrations/celebrations-upstream.reader.ts`) already implements a bounded, redirect-refusing, hash-checked read, but only under `<THEMES_CONFIG_URL>/celebrations/`. `CelebrationsModule` exports nothing.
- `ThemeProvider` stores `currentThemeId` and `selectedThemeId` in state, computes the logo in `applyResolvedTheme`, and exposes image file names that four consumers pass to `getIconPath`. `useFavicon` takes a file name.
- `CelebrationHost` computes `toCelebrationColorScheme(currentTheme)`. `useCelebrationPacks` keys its request on the plan only and reads `catalog.defaults[eventId]`. `CelebrationCatalogDto.packs` lists every published `packId`, `version` and `eventId`.
- The published Themes `static/config.json` (`4c67fc8`) serves `dark` and `light` with 210 colour tokens each, all hex or `rgba()`, and none of the S5 fields.
- `theme-init.js` and the `themeColors` cache are S5.3 territory and stay unchanged.

## Goals / Non-Goals

**Goals:** one owner of the selected ID, resolved ID and scheme; no module outside `ThemeContext` and the pure resolution helpers derives a scheme from an ID; branding bytes reach the browser without C2 paths; one browser validator that S6.1 can reuse.

**Non-Goals:** changing the `themeColors` cache or first paint (S5.3); a new React context; runtime contrast enforcement; a BFF dependency between themes and celebrations.

## Decisions

### D1. The normalizer grows one validator per field, in dependency order

`normalizeThemeCatalog` keeps its shape and adds validators, run in this order because later ones reference earlier results:

1. `schemaVersion` — absent: legacy; `1`: supported; anything else: skip steps 3–6 and log a warning.
2. Themes as today, plus `colorScheme` (string enum `ThemeColorScheme`), and colours through the character allowlist `^[#A-Za-z0-9 ,.%()/+-]{1,128}$` with no `url(`.
3. `assets`: ID pattern and hash suffix, `mediaType` in `{ image/svg+xml, image/png }`, `bytes` 1–102,400, `sha256`, and a safe relative `path`.
4. Per theme `branding` (needs 3) and `celebrationPacks` (shape only).
5. `defaultThemeId` and `systemThemeIds` (need the final theme list and its schemes).
6. `revision`.

The success result gains an internal `assetPaths: ReadonlyMap<string, string>` next to `catalog` and `dropped`. It lives in `types/theme-catalog.ts`, never on a DTO, so paths stay server-side (C2 rule) while the asset route can still resolve them from the same memoised normalization. Each dropped entry adds a value-free label (`themes[2].branding.logoAssetId: unknown asset`) to `dropped`, which is logged once per document as today.

- *Why a character allowlist and not a colour grammar*: the BFF only has to stop a value from breaking out of a `--token: value` declaration or loading a URL. Real colour support differs per browser (`oklch`, `color-mix`), and the browser validator (D5) decides that. The published palettes pass unchanged (verified on `4c67fc8`).
- *Alternative*: class-validator on a C1 class. Rejected for the same reason as part 1 D3: per-entry recovery.

DTO additions go into `dto/theme-catalog.dto.ts`: `ThemeCatalogSystemThemeIdsDto`, `ThemeCatalogAssetDto`, `ThemeCatalogBrandingDto`, `ThemeCatalogPackRefDto`, and the optional fields. Maps use `type: 'object', additionalProperties: { $ref: getSchemaPath(...) }` with `@ApiExtraModels`, as `CelebrationCatalogDto.defaults` does. `ThemeColorScheme` is declared with `enum` and `enumName` so the client gets a named enum.

### D2. Branding bytes through `GET /api/v1/themes/assets/{assetId}`

- `ThemeAssetController` (`theme-asset.controller.ts`): `@Public()`, `@ApiTags('themes')`, `@Controller({ path: 'themes/assets', version: '1' })`, `@Get(':assetId')` with `@Param() GetThemeAssetDto` (`@Matches` on the asset-ID pattern, shared with the normalizer as one constant in `types/theme-catalog.ts`). `@ApiResponse` for 200 (binary, `content` for both media types), 400, 404, 502, 503. Handler name `getThemeAsset`.
- `ThemeAssetService` (`theme-asset.service.ts`): asks `ThemeService` for the memoised normalization (a new public `getThemeCatalogNormalization()`, which `getThemeCatalog()` also uses), looks the ID up in `catalog.assets` and `assetPaths`, and throws `NotFoundException('Theme asset not found')` before any asset request. Otherwise it reads `<THEMES_CONFIG_URL>/<path>` through the shared helper below and caches the verified bytes under `themes:asset:<assetId>`.
- Headers: registered `Content-Type`, `Cache-Control: public, max-age=31536000, immutable` (the ID carries the hash), `X-Content-Type-Options: nosniff`, and `SVG_CONTENT_SECURITY_POLICY` (`apps/chat-api/src/common/utils/svg-content-security-policy.ts`) on every response, the same policy the legacy icon proxy sends for SVG.
- Upstream non-OK for a registered asset maps to `502` (the published catalog is inconsistent), timeout or unreachable to `503`, a failed catalog load to that load's own status.
- *Authorization*: public. The login page shows the favicon before a session exists, and the bytes are the same branding the legacy icon proxy already serves anonymously.
- *Alternative*: an endpoint on `ThemeCatalogController`. Rejected to keep the JSON controller free of `@Res()` and binary handling.

**Shared verified read.** Extract the bounded body read, the byte-count check and the SHA-256 and media-type comparison from `CelebrationsUpstreamReader` into a pure `readVerifiedUpstream({ url, expectation, timeoutMs, signal })` in `apps/chat-api/src/common/utils/verified-upstream-read.ts`. `CelebrationsUpstreamReader.read` keeps its signature and error mapping and delegates to it; its suite is the guard and must pass unedited. `ThemeAssetService` builds the URL with `new URL(path, base + '/')`, asserts it stays under the base directory, and calls the same helper. This avoids both a module edge (rejected by the user) and a second copy of security-relevant code. It touches a celebrations file, which is flagged as scope.

### D3. Generated client and app URL builder

`npm run openapi` adds the DTOs, `ThemeColorScheme` and `ThemesApi.getThemeAsset` / `getThemeAssetRaw`. The app never fetches asset bytes through the client: `<img>`, CSS backgrounds and `<link rel="icon">` need a URL. `apps/chat/src/server-api/themes.api.ts` gains `getThemeAssetUrl(assetId)`, built from a new `ApiEndpoints.THEME_ASSETS = '/api/v1/themes/assets'`, mirroring `getCelebrationAssetUrl`. This is the documented generated-client gap for binary image URLs that celebrations already uses.

### D4. Resolution is pure; `ThemeContext` composes it

New `apps/chat/src/utils/theme-resolution.ts` exports pure functions over `ThemeCatalogDto`:

- `getSystemThemePair(catalog)` → `{ light, dark } | null` (`systemThemeIds`, else the legacy pair when both IDs are served).
- `resolveSelectedThemeId(stored, catalog, pair)` → stored if served or `system` with a pair, else `defaultThemeId`, else `ThemeId.Light`.
- `resolveThemeId(selected, pair, osScheme)`.
- `resolveColorScheme(themeId, catalog, pair)` → declared scheme, else `dark` for `ThemeId.Dark` or `pair.dark`, else `light`. Uses the existing `ColorScheme` enum from `@epam/ai-dial-chat-hooks/utils`; no new enum.
- `resolveBaseTheme(theme, scheme, catalog, pair)` and `resolveThemeBranding(theme, catalog, scheme)` (D6).

`ThemeProvider` keeps `config`, `selectedThemeId` and an `osScheme` state (updated by the existing `matchMedia` subscription, which now subscribes whenever the selection is `system` and a pair exists). `currentTheme`, `colorScheme`, palette and branding are `useMemo` results of those three, so the resolved ID and the scheme can never disagree in a render. Before the catalog arrives, `currentTheme` stays `resolveInitialThemeId(...)` from `theme-preload.ts` and the scheme uses the ID rule; S5.3 makes that cache scheme-aware. One effect applies the palette and `color-scheme` when `config` and the resolved ID are known.

Races: the catalog is requested once per mount behind the existing `cancelled` flag. `setTheme` writes storage before state, and the restore step reads storage when the catalog arrives, so a selection made while loading wins over `defaultThemeId`. No resolved value is ever written to storage.

- *Alternative*: a reducer or a new context for resolution. Rejected: the rules ask for no new context, and pure helpers are easier to cover with `it.each` tables than an effect chain.

### D5. Palette composition and the app-owned validator

New `apps/chat/src/utils/theme-tokens.ts`:

- `validateThemeColors(colors, sourceLabel)` → a new object with only names matching `^[a-z][a-z0-9-]{0,63}$` and values where `CSS.supports('color', value)` is true. When `CSS.supports` is missing (older engines, some test environments), it falls back to the BFF character allowlist. It warns once per dropped key with the source label and key name.
- `composeThemePalette(base, theme)` → `{ ...validate(base), ...validate(theme) }`, memoised per catalog and resolved ID in `ThemeProvider`.

`ThemeProvider` calls `clearPreloadedThemeColors(root)`, then `applyThemeColors(root, palette)`, then sets `root.style.colorScheme`. `applyThemeColors` in `libs/chat-hooks` is unchanged: it already removes every property it wrote last time, so a token missing from the new palette falls back to the stylesheet. S6.1 composes host overrides on top through the same `validateThemeColors`. The validator stays in the app because overrides arrive through the overlay protocol, which is app integration knowledge (AGENTS.md library isolation).

### D6. Branding resolves to URLs in `ThemeContext`

`resolveThemeBranding` returns `{ logoUrl, faviconUrl, faviconType, welcomeIconUrl }`:

| Slot | 1st | 2nd | 3rd |
| --- | --- | --- | --- |
| logo | `branding.logoAssetId` → `getThemeAssetUrl` | `images.chatLogoDark` (dark) or `chatLogoLight` (light) → `getIconPath` | `undefined` |
| favicon | `branding.faviconAssetId` (type from `assets[id].mediaType`) | `images.chatFavicon` (type from `getIconMimeType`) | `undefined` (document favicon untouched) |
| welcome icon | `branding.welcomeIconAssetId` | `images.chatWelcomeIcon` | `undefined` |

There is no cross-scheme logo fallback: a light-scheme logo on a dark header can be invisible, and the header already handles a missing logo by showing the favicon slot only. `ThemeContextType` replaces `currentThemeLogo`, `currentThemeFavicon` and `currentThemeWelcomeIcon` with `currentThemeLogoUrl`, `currentThemeFaviconUrl`, `currentThemeFaviconType` and `currentThemeWelcomeIconUrl`. `Logo`, `SidebarNavigation`, `Login` and `NewConversationComposer` use them directly. `useFavicon(url, type)` keeps its probe-before-swap behaviour, so a failing asset leaves the previous favicon. `NewConversationComposer` hides the welcome icon on `onError`. The header logo is a CSS background, so a failed load leaves an empty slot with no broken glyph.

### D7. Scheme consumers

Add `apps/chat/src/utils/color-scheme.ts` with `toCodeBlockTheme(scheme)` and `toEditorTheme(scheme)`. `toCelebrationColorScheme` stays in `celebration-pack.ts`, which already imports `@epam/ai-dial-celebrations`, and now takes a scheme, not an ID; moving it would pull the lazy-loaded celebrations lib into every editor page that maps a scheme. Every consumer from the proposal reads `useTheme().colorScheme` through them. A re-grep on `a52e646d1` matches the proposal's list. It adds `useMcpAppHostContext` (the unchecked cast) and confirms that the `'dark'` literal in `libs/chat-hooks/src/shared/theme-colors.ts` is the OS `ColorScheme` enum, which needs no change. `useThemeOptions` keeps its `ThemeId` label map and changes only its pinning and the `System` condition, which now use `getSystemThemePair`. `theme-preload.ts` is S5.3.

### D8. Embedded surfaces get the ID and the scheme

| Surface | Receives today | After |
| --- | --- | --- |
| MCP Apps host context (`useMcpAppHostAdapter` → `useMcpAppHostContext`) | `theme`: raw ID cast to `light`/`dark` | `theme`: `mcpAppTheme ?? colorScheme`. The hook's params gain optional `colorScheme?: ColorScheme`; `theme: string` stays for other hosts and is used only for the `=== 'dark'` fallback |
| Custom viewer (`buildCustomViewerUrl`, `CustomViewerFrame`) | `theme` query, `layout.themeId` | plus `colorScheme` query and `layout.colorScheme` |
| Grouped and canvas visualizers (`useGroupedVisualizer`, `useAttachmentCanvasResolvers` → `resolveGroupedVisualizerCanvasContent`, `resolveVisualizerCanvasContent` in `libs/chat-hooks/src/files/attachment-canvas.ts`) | `layout.themeId` | plus `layout.colorScheme`; both functions gain an optional trailing `colorScheme` parameter |
| App editor (`AppEditorIframe`) | `theme` query | plus `colorScheme` query (`AppsEditorIframeQuery.ColorScheme`) |

`CustomVisualizerDataLayout` in `libs/chat-shared/src/models/custom-visualizer.ts` gains `colorScheme?: VisualizerColorScheme`, a new string enum (`light`, `dark`) in the same file. `chat-shared` cannot import the `chat-hooks` enum, because the dependency runs the other way. The app passes resolved values only. No lib learns how a scheme is derived.

- *Why both*: viewers that already map known IDs keep working byte-for-byte, and viewers that do not know `acme-night` can still pick light or dark. Sending only the scheme would break the first group, and sending only the ID leaves the second group guessing.

### D9. Pack bindings resolve in `useCelebrationPacks`

- `CelebrationHost` finds the resolved theme in `useTheme().themes`, reads `celebrationPacks?.[activeEventId]` only when `activeEventId` is set, and passes `themePackRef` as two primitives (`packId`, `version`) or `null`. It passes `colorScheme` from `toCelebrationColorScheme(useTheme().colorScheme)`.
- `useCelebrationPacks` adds the binding to `requestKey`. After `getCelebrationCatalog`, a new pure `selectCelebrationPackRef(catalog, eventId, binding)` in `apps/chat/src/utils/celebration-pack.ts` returns the binding when `catalog.packs` lists it with the same `eventId`, else `catalog.defaults[eventId]`. If fetching the bound pack fails and the default differs, the hook tries the default once before falling back to bundled.
- Gates are untouched: `resolveCelebrationPackPlan` still returns `null` for `UI_EVENT=none`, `bundled` mode, a disallowed scene or an unadmitted event, so the binding is never read and nothing is requested.
- `resetKey` keeps its parts. `packs.packKey` now reflects a bound pack, and the `colorScheme` part comes from the theme model, so a custom dark theme or an OS flip under `system` changes it. Two themes with the same scheme and binding still differ by the `currentTheme` part, as today.

### D10. AAA contrast check is a test over published palettes

`apps/chat/src/utils/tests/theme-contrast.spec.ts` holds `getContrastRatio(foreground, background)` (WCAG 2.x relative luminance) and `THEME_TEXT_PAIRS`. They live in the spec, not in `src/`, because nothing at runtime uses them and `knip` would report an unused export. The pairs are `text-primary`, `text-secondary` and `text-tertiary` on `bg-layer-base`, `bg-layer-raised` and `bg-layer-sunken`, plus `text-accent`, `text-error`, `text-success`, `text-warning` and `text-info` on `bg-layer-base`, all at 7:1. The implementer adds any further pair found on primary surfaces. The spec runs the pairs over `light` and `dark` palette fixtures copied from Themes `static/config.json` at `4c67fc8`, with an explicit exception list for failing pairs. Each exception is reported to Themes, not fixed in Chat. Runtime rejection is out of scope (proposal, Non-goals).

## Risks / Trade-offs

- [A theme binding pins a version, so an index rollback does not reach bound themes] → Documented in `docs/theme-customization.md`. A pack rollback must also update or remove the binding in `static/config.json`. A broken bound version still falls through to the index default.
- [The colour character allowlist drops a legacy value with other characters (e.g. quotes)] → None in the published catalog. The value-free warning names the token, so operators can find it.
- [Branding assets share the 100-entry application cache] → They are small (≤100 KiB) and few, with one key per asset. Revisit with an `ImmutableResourceStore`-style store if a catalog registers many.
- [Before the catalog arrives, a stored custom dark theme reports `light`] → The custom viewer and application editor iframes and the celebration pack request wait for the catalog, so none of them loads twice; other consumers show `light` until it arrives. S5.3 extends the first-paint cache with the scheme.
- [`ThemeContextType` field rename breaks an out-of-tree consumer] → The context is app-internal. All four consumers and their tests change in the same commit.
- [Extracting the verified read changes a celebrations file] → Behaviour-preserving. `CelebrationsUpstreamReader` tests must pass without edits.
- [`CSS.supports` differences across browsers] → A value a browser rejects falls back to the base theme's value, which is the intended safe failure.

## Migration Plan

1. Merge Chat (one PR). Legacy catalogs behave as before, so it can ship before Themes publishes anything.
2. Themes repository (separate PR, Themes owner, after Chat review): add `schemaVersion: 1`, `revision`, `defaultThemeId: "light"`, `systemThemeIds: { light: "light", dark: "dark" }` and `colorScheme` on both themes to `static/config.json`, and correct the README that calls dark the default. Branding assets and bindings are added per deployment when needed. The BFF drops unknown fields, so publishing first is also safe, but no Chat release reads them until this change ships.
3. Rollback: remove the fields from `static/config.json` (catalog cache TTL 5 minutes), or revert the Chat commit. Stored preferences are never rewritten, so both paths keep the user's selection.

## Open Questions

- The exact AAA exception list depends on measuring the published palettes, which happens during implementation (D10). It changes only the fixture and the report, not the approach.
