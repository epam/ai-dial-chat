# Proposal: resolve-custom-theme-schemes

S5 (#9224), part 2. Part 1 (`add-canonical-themes-endpoint`, #10070, archived as `openspec/changes/archive/2026-11-30-add-canonical-themes-endpoint/`) delivered the canonical `GET /api/v1/themes` and moved `ThemeContext` onto it. This change covers #9224 scope items 3–8 and item 4 of the scope moved from S2 (theme pack bindings and the `colorScheme` hand-off). First paint for custom default and system mappings (scope item 9) stays for part 3, `extend-theme-first-paint-for-custom-mappings`.

## Why

A deployment can serve a theme such as `acme-night`, but Chat treats every ID other than `dark` as light. The header shows the light logo, code blocks and editors pick light (or, in two places, dark for every non-`light` ID), celebration variants pick light, and MCP Apps receive `acme-night` where the MCP UI host context allows only `light` or `dark`. Operators also cannot set a default theme, map `System` to their own pair of themes, or give a theme its own logo. The C1 contract (`celebration-pack-contracts`) already defines the fields for all of this, and part 1 drops them on purpose until this change declares and validates them.

## Problem

- The scheme is inferred from the ID in twelve places. `ThemeContext` picks the logo with `resolvedId === ThemeId.Dark` (`apps/chat/src/context/ThemeContext.tsx:69`). `toCelebrationColorScheme` maps only `dark` to Dark (`apps/chat/src/utils/celebration-pack.ts:107`). `app.tsx:209` and `ConversationMessageItem.tsx:377` test `=== ThemeId.Light`, so a light custom theme gets dark code blocks. Six editor pages and `SkillFilePreview` test `=== ThemeId.Dark`. `useMcpAppHostContext` casts the raw ID to `'light' | 'dark'` (`libs/chat-hooks/src/mcp-apps/useMcpAppHostContext/useMcpAppHostContext.ts:174`).
- `System` exists only when the IDs `light` and `dark` exist (`ThemeContext.tsx:129-130`, `useThemeOptions.ts:64-65`). The first-visit default is hard-coded to `light` (`ThemeContext.tsx:159`).
- A custom theme's `colors` are written over the built-in light fallbacks in `tools/tailwind/theme.css`. A sparse dark theme therefore half-applies: every token it omits stays light. Token values are not validated anywhere; the BFF checks only that they are strings (`normalizeColors` in `apps/chat-api/src/themes/theme-catalog.normalizer.ts`).
- Logos, favicon and welcome icon are global `images` entries. A theme cannot carry its own branding, and C2 forbids the upstream paths that the C1 `assets` registry uses.
- `useCelebrationPacks` resolves a pack only from the index default (`apps/chat/src/hooks/celebration/useCelebrationPacks.ts`); the theme binding in the precedence list of `celebration-source-selection` is unimplemented.

## Solution

1. **Catalog metadata (BFF).** `GET /api/v1/themes` gains optional `schemaVersion`, `revision`, `defaultThemeId`, `systemThemeIds`, `assets`, and per theme `colorScheme`, `branding` and `celebrationPacks`. Each is validated in `normalizeThemeCatalog`; an invalid value or reference is dropped and the rest is served. Colour values are checked against a syntax allowlist. A new public `GET /api/v1/themes/assets/{assetId}` serves a registered branding asset after checking its declared size, SHA-256 and media type, so C2 never carries a path. The upstream read and hash check are shared with the celebrations reader through one pure helper.
2. **Selected, resolved and scheme (app).** `ThemeContext` stays the one owner and exposes `selectedTheme`, `currentTheme` (resolved ID) and a new `colorScheme`. Resolution: a stored ID the catalog serves, or `system` when a system pair exists; else a valid `defaultThemeId`; else `light`. The system pair is `systemThemeIds`, or legacy `light` + `dark`. The scheme is the theme's `colorScheme`; without it, `dark` for the ID `dark` or for `systemThemeIds.dark`, otherwise `light`. Every consumer listed above reads `colorScheme` instead of comparing IDs. MCP Apps receive the scheme. ID-keyed iframe protocols (custom viewers, application and custom visualizers, the app editor) keep the resolved ID and also receive `colorScheme`.
3. **Palette and branding (app).** The applied palette is the validated colours of the scheme's base theme (the system-pair member for that scheme) with the resolved theme's validated colours on top. An app-owned validator in `apps/chat/src/utils/theme-tokens.ts` checks names and values (`CSS.supports('color', …)`); S6.1 reuses it for host overrides. `applyThemeColors` still clears only the properties it wrote, and `color-scheme` is set on `<html>`. Logo, favicon and welcome icon resolve per theme: branding asset → scheme-matching `images` entry → none. `ThemeContext` exposes resolved URLs, so consumers stop building icon paths.
4. **Pack bindings (app).** `useCelebrationPacks` takes the resolved theme's `celebrationPacks` and `colorScheme` from `CelebrationHost`. A binding wins over the index default when `GET /api/v1/celebrations` lists that `packId@version` for the same event; otherwise the index default applies. Eligibility gates run first, so no binding can bypass `UI_EVENT=none`, the delivery policy or the host selection.

## What Changes

- **BFF** (`apps/chat-api/src/themes/`): new optional DTO classes and fields, normalizer rows, `ThemeAssetController` route on the existing `themes` v1 path, a new `ThemeAssetService` provider in `ThemesModule`, and a shared bounded, hash-checked upstream read helper in `apps/chat-api/src/common/utils/` that `CelebrationsUpstreamReader` also uses.
- **Generated client**: regenerated; adds `ThemeColorScheme`, the new DTOs and `ThemesApi.getThemeAsset` / `getThemeAssetRaw`.
- **App**: `ThemeContext`, `themes.api.ts` (`getThemeAssetUrl`), new `utils/theme-resolution.ts` and `utils/theme-tokens.ts`, `useThemeOptions`, `useFavicon`, `CelebrationHost`, `useCelebrationPacks`, `celebration-pack.ts`, branding consumers (`Logo`, `SidebarNavigation`, `Login`, `NewConversationComposer`) and every scheme consumer listed in the Problem section.
- **Libs**: `libs/chat-hooks` (`theme-colors.ts` unchanged in behaviour; `useMcpAppHostContext` takes a resolved `colorScheme`; `resolveVisualizerCanvasContent` and the grouped builder take an optional `colorScheme`) and `libs/chat-shared` (`CustomVisualizerDataLayout.colorScheme?`). Both receive resolved values only; no endpoint, storage key or theme ID rule enters a lib.
- **Docs**: `docs/theme-customization.md`, `docs/architecture.md`, `docs/custom-viewers.md`, `apps/chat-api/README.md`, `libs/chat-shared/README.md`, `libs/chat-hooks/README.md`.
- **Themes repository** (not edited by this change): publish `schemaVersion`, `revision`, `defaultThemeId: "light"`, `systemThemeIds` and `colorScheme` in `static/config.json`, and correct the README that calls dark the default.

## Non-goals

- First paint for custom default or system mappings (`theme-init.js`, `theme-preload.ts` cache format): S5.3.
- Host-sent appearance overrides and their protocol field: S6.1. This change only provides the validator.
- Translating custom theme names, custom fonts, user-uploaded themes.
- Changing the legacy `GET /api/themes` or `GET /api/themes/icon`, or `theme.controller.spec.ts`.
- Rejecting a theme at runtime for low contrast. Contrast is checked in tests against published palettes.
- The shared `Theme*` types in `@epam/ai-dial-chat-shared`, which have no app caller.

## Alternatives considered

- **Scheme inference by luminance** of `bg-layer-0`: covers unpublished custom dark themes, but a sparse palette makes it unpredictable. Rejected for an explicit `colorScheme` with an ID-based legacy fallback.
- **Branding through `/api/themes/icon`**: C1 asset paths contain `/`, which the frozen icon allowlist rejects, and C2 forbids paths. Rejected for a versioned asset route keyed by asset ID.
- **Scheme-only branding** (no `assets` in this change): smaller, but leaves #9224's "explicit branding" item half done. Rejected.
- **Binding check in the BFF**: needs a `CelebrationsModule` export and makes `GET /api/v1/themes` depend on the celebration index. Rejected for the app-side check, which already has the index.
- **Index default version wins for the same `packId`**: lets an index rollback reach bound themes, but makes a binding's `version` meaningless and contradicts the C1 precedence. Rejected; recorded as a risk.
- **Validation only in the BFF**: S6.1 would still need a browser validator. Rejected for one app validator plus a BFF syntax allowlist.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `themes-catalog-api`: optional catalog metadata and per-theme fields, their validation, colour-value allowlist, and the branding asset endpoint.
- `themes-module`: the module gains `ThemeAssetController` and `ThemeAssetService`.
- `theme-selection`: selected/resolved/scheme model, resolution order, system pair, palette composition and validation, branding fallbacks, picker order, and scheme consumers.
- `celebration-pack-contracts`: C1 `branding` gains `faviconAssetId` and `welcomeIconAssetId`; mapping rows for the new fields; `defaultThemeId`/`systemThemeIds` are now read.
- `celebration-source-selection`: theme bindings are resolved, and the colour scheme comes from the theme model.
- `mcp-app-trigger`: host context `theme` is the resolved scheme.
- `custom-viewers`: the URL and `SEND_VISUALIZE_DATA` layout carry `colorScheme`.
- `custom-visualizers`: `CustomVisualizerDataLayout` gains optional `colorScheme`.
- `application-visualizers`: the grouped layout carries `colorScheme`.
- `app-editor-flow`: the editor iframe URL carries `colorScheme`.

## Acceptance criteria

- A catalog with `acme-night` (`colorScheme: "dark"`) resolves it as dark everywhere: header logo, code blocks, editors, skill preview, celebration variants, MCP Apps `theme: "dark"`, and `colorScheme: "dark"` to custom viewers, visualizers and the app editor, which still receive `themeId: "acme-night"`.
- A legacy catalog (no new fields) gives byte-identical `themes` and `images` in `GET /api/v1/themes` and the same selection, default and `System` behaviour as before.
- `defaultThemeId`, `systemThemeIds`, branding and binding references to unknown themes, assets or malformed values are dropped, with a value-free warning, and the rest is served.
- A stored ID the catalog stops serving is not overwritten and is restored when the catalog serves it again. A late catalog response after a newer one or after unmount changes nothing.
- A sparse custom dark theme applies the full dark base palette under its own overrides; switching to a theme without a token removes it; an invalid colour value is skipped.
- `GET /api/v1/themes/assets/{assetId}` serves only registered, hash-verified assets, returns `400` for a malformed ID and `404` for an unregistered one without an upstream request.
- With `UI_EVENT=none`, `mode: bundled`, a disabled scene or an unadmitted event, a theme binding causes no celebration request. A registered binding wins over the index default; an unknown pack or version falls back to it. A scheme flip changes `resetKey` and the chosen variant.
- The built-in and published light and dark palettes meet the AAA contrast target for the text pairs listed in the design, or each failing pair is recorded as a Themes follow-up.
- `npm run openapi:check`, `validate:docs`, `validate:specs` and the suites named in the tasks pass; `theme.controller.spec.ts` is unchanged.

## Impact

- **Global provider**: `ThemeContextType` changes. It gains `colorScheme`, and the image fields become resolved URLs (`currentThemeLogoUrl`, `currentThemeFaviconUrl`, `currentThemeFaviconType`, `currentThemeWelcomeIconUrl`). The four consumers of the old file-name fields are updated in the same change. No new context.
- **Shared libs**: additive optional parameters and one optional model field (`colorScheme`); flagged as scope beyond the app.
- **External protocols**: additive only. Viewers, visualizers and the app editor get a new `colorScheme` value next to the unchanged theme ID. MCP Apps get a valid `light`/`dark` value where they previously could get a custom ID.
- **i18n**: no new user-visible strings. **RTL**: none; no new UI, no physical-direction classes. **Feature flags**: none. **Loading skeletons**: none; no new surface renders server data (the logo and favicon slots keep their current empty-until-loaded behaviour).
- **Rollback**: remove the new metadata from `static/config.json`. The catalog then carries none of it, resolution falls back to `light`, the `light`+`dark` system pair and ID-based scheme inference, palettes are the legacy ones, and the stored selection is untouched. Reverting the Chat commit is also safe: the stored value format is unchanged, and the legacy endpoints were never touched.
