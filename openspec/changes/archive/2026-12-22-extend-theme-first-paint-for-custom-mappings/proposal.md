# Proposal: extend-theme-first-paint-for-custom-mappings

S5 (#9224), part 3. It covers scope item 9: first paint for a custom default and a custom system mapping. Part 1 (`add-canonical-themes-endpoint`, #10070, archived as `openspec/changes/archive/2026-11-30-add-canonical-themes-endpoint/`) added `GET /api/v1/themes`. Part 2 (`resolve-custom-theme-schemes`, #10265, archived as `openspec/changes/archive/2026-12-10-resolve-custom-theme-schemes/`) added the selected ID, the resolved ID and the scheme, `defaultThemeId`, `systemThemeIds`, and the composed palette in the first-paint cache. It left the cache format and `public/theme-init.js` unchanged on purpose (its design, "Non-Goals" and D4).

## Why

Since part 2, Chat resolves a custom default and a custom system pair once the catalog arrives. The script that paints before the bundle still knows only stored IDs and the built-in `light`/`dark` pair. A user on `system` with `systemThemeIds: { light: "acme-day", dark: "acme-night" }`, or a first-time user on a deployment with `defaultThemeId: "acme-night"`, sees a wrong palette, or the built-in light one, on every reload until `/api/v1/themes` answers. The page then repaints. Part 2 is on `release-1.4` since `1.4.7`, so deployments can already publish these mappings.

## Problem

Observed on `development` `18a8287d8`:

- `theme-init.js` falls back to `light` when nothing is stored (`apps/chat/public/theme-init.js:23`). It also resolves `system` only to the IDs `dark` and `light` (`apps/chat/public/theme-init.js:25`). Post-load resolution instead uses `defaultThemeId` and `systemThemeIds` (`resolveSelectedThemeId`, `resolveThemeId` in `apps/chat/src/utils/theme-resolution.ts:39` and `:50`).
- The cache (`themeColors`, written by `cacheThemeColors` at `apps/chat/src/utils/theme-preload.ts:20` from `ThemeContext.tsx:132`) is an unversioned map from theme ID to palette. It carries no default, no system pair and no scheme, so the head script cannot resolve either mapping and cannot set `color-scheme`.
- Before the catalog arrives, `ThemeContext` reports the stored ID with `system` resolved to `light`/`dark` (`resolveInitialThemeId`, `ThemeContext.tsx:103`). It derives the scheme from that ID (`ThemeContext.tsx:107`). A stored custom dark theme therefore reports `light` until the catalog loads. Part 2 recorded this as a risk for this change.
- A cache written before `1.4.7` holds raw colours for custom themes, and a newer one holds the composed palette. The two cannot be told apart.
- Themes `static/config.json` (Themes `development` `3244509`, 2026-12-21) still serves only `themes` and `images`, with no `defaultThemeId`, `systemThemeIds` or `colorScheme`. Custom mappings can only be tested with fixtures.

## Solution

1. **Versioned cache under the same key.** `themeColors` holds `{ version: 2, fallbackThemeId, systemThemeIds, themes: { <id>: { colorScheme, colors } } }`. Every field is computed in `theme-preload.ts` with the part-2 helpers:
   - `fallbackThemeId`: what `resolveSelectedThemeId` returns for a value the catalog does not serve, which is `defaultThemeId`, else `light`;
   - `systemThemeIds`: `getSystemThemePair`, or `null`;
   - `colorScheme`: `resolveColorScheme`;
   - `colors`: the complete palette from `resolveThemePalette`, stored exactly as returned.

   `cacheThemeColors` becomes `cacheThemePreload(catalog)` over a pure builder, so the app no longer maps the catalog itself.
2. **Pre-bundle algorithm.** `theme-init.js` reads only version 2. It resolves the stored value in the same order as post-load: `system` with a cached pair goes to the pair member for `prefers-color-scheme`; a cached theme ID goes to itself; anything else, including nothing stored, goes to `fallbackThemeId`. It writes that theme's colours as today and sets `color-scheme`. It also records the resolved ID and scheme on `<html>`. It stays a static file in `apps/chat/public`, inlined at build time and allowed by its SHA-256 hash.
3. **Reconciliation.** Before the catalog arrives, `ThemeContext` reports the preloaded ID and scheme, so consumers see what was painted. Once the catalog arrives, resolution and the cache come from the same response in the same handler. `clearPreloadedThemeColors` removes every preloaded property and marker before the fetched palette is applied, and the cache is rewritten only from a successful response. When a refresh removes the cached theme, the default is applied, the stale properties are removed, and the next cache has no entry for it. The stored preference is still never rewritten.
4. **Older data is discarded.** An unversioned map, or any version other than 2, paints nothing. That one reload starts in the built-in palette, and the app overwrites the key with version 2 once the catalog loads. An older build reading a version-2 entry finds no theme ID at its top level and also paints nothing, so a rollback is safe.
5. **Parity test.** One table runs `theme-init.js` and the post-load helpers over the same fixture catalogs, stored values and OS schemes, and asserts the same palette and scheme. The script restates the order, and this test keeps the two from drifting.

## What Changes

- `apps/chat/public/theme-init.js`: reads the version-2 envelope, resolves default and system mappings, sets `color-scheme`, and writes the preload markers.
- `apps/chat/src/utils/theme-preload.ts`: `buildThemePreloadCache`, `cacheThemePreload` (replaces `cacheThemeColors`), `readPreloadedTheme`, the marker attribute constants and the version constant; `clearPreloadedThemeColors` also removes the markers.
- `apps/chat/src/models/theme.ts`: `ThemePreloadCache`, `ThemePreloadCacheEntry`, `PreloadedTheme`.
- `apps/chat/src/types/storage-key.ts`: the `ThemeColors` doc comment only; the key stays `themeColors`.
- `apps/chat/src/context/ThemeContext.tsx`: calls `cacheThemePreload(data)`, and before the catalog arrives uses the preloaded ID and scheme.
- Tests: `apps/chat/src/utils/tests/theme-preload.spec.ts` and `apps/chat/src/context/tests/ThemeContext.spec.tsx`.
- Docs: `docs/theme-customization.md` ("First paint on reload"). `.claude/rules/bundle-performance.md` stays as is: the head-script contract (static file, inlined, allowed by hash, nothing built from runtime values) does not change.

## Non-goals

- Branding images (logo, favicon, welcome icon) before the catalog arrives.
- Changing the BFF, the catalog DTOs, the browser token validator (`apps/chat/src/utils/theme-tokens.ts`) or the Themes repository.
- Prefetching `/api/v1/themes` from the head (`boot-prefetch.js`).
- Invalidating the cache by catalog `revision`. A theme whose colours changed still shows its previous colours until the catalog answers, as today.
- Migrating unversioned cache entries (decided: discard).

## Alternatives considered

- **Keep the map and teach the script only `light`/`dark` (baseline).** This does nothing for scope item 9. Rejected.
- **Cache only the resolved ID for the stored value at write time.** This goes stale when the selection changes before the next load (a host `setTheme`, another tab). It also cannot follow an OS flip, because both pair members are needed. Rejected for caching the resolution inputs.
- **Inject `defaultThemeId` and the pair into `index.html` when the page is served.** That builds an inline script from runtime values, which the CSP-hash contract forbids. Rejected.
- **A new key `themePreload`.** After a rollback and a second upgrade, an old entry from the previous upgrade would still be painted. Rejected (user decision: same key, `version: 2`).
- **Migrate the unversioned map.** Raw (pre-`1.4.7`) and composed palettes cannot be told apart, so a sparse custom theme could paint wrong colours. Rejected (user decision: discard).
- **Have `ThemeContext` parse the cache itself before the catalog.** That would be a second implementation of the pre-bundle resolution. Rejected for reading what the script recorded on `<html>`.

## Rollback and compatibility

The change is not breaking for users. A revert restores the previous script and the previous writer, and a version-2 entry left in storage then paints nothing until the old app overwrites it. The first reload after upgrading starts in the built-in palette once per device. No stored preference is touched in either direction. No API, DTO or environment variable changes.

## Scope flags

- `ThemeContext` is a global provider. Its context shape and memoisation do not change, and no new context is added.
- No library under `libs/*` changes. `applyThemeColors` and `getOsPreferredTheme` in `libs/chat-hooks` are used as they are.
- i18n: no new user-visible strings. No new UI surface, so no loading skeleton.
- Head script: it grows by a few hundred bytes; implementation measures the size before and after. Its hash changes, and chat-api recomputes the hash from the built `index.html`.

## Acceptance criteria

- With a version-2 cache, the head script paints the right palette and `color-scheme` for: a stored custom theme; nothing stored with a custom `defaultThemeId`; `system` with a custom pair under both OS schemes; and a stored ID the cached catalog does not serve.
- An unversioned or unknown-version cache paints nothing and throws nothing. The next successful catalog load writes version 2.
- The parity table passes: for every fixture, the head script's palette and scheme equal the post-load resolution.
- Before the catalog arrives, `ThemeContext` reports the preloaded ID and scheme. After a failed catalog request it keeps them.
- A catalog refresh that removes the cached theme applies the default, leaves no preloaded property behind, writes a cache without that theme, and leaves `StorageKey.Theme` unchanged.
- The `theme-preload` and `ThemeContext` suites pass. A `chat` build inlines the script, and the hash of the inline script in the built `index.html` matches the `script-src` hash chat-api serves. The head-script and entry sizes before and after are reported.
- The `theme-selection` spec and `docs/theme-customization.md` describe the new cache and algorithm. `npm run validate:docs` passes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `theme-selection`:
  - new requirement for painting the stored theme before the bundle loads (cache format, version, algorithm, older data, reconciliation);
  - modified restore requirement: pre-catalog `currentTheme`, and the catalog-failure scenario;
  - modified colour-scheme requirement: pre-catalog scheme;
  - modified base-palette requirement: what the cache stores.

## Impact

- Code: `apps/chat/public/theme-init.js`, `apps/chat/src/utils/theme-preload.ts`, `apps/chat/src/models/theme.ts`, `apps/chat/src/types/storage-key.ts`, `apps/chat/src/context/ThemeContext.tsx`, and their tests.
- Build and CSP: the inline script's hash changes. Nothing to configure, because `collectInlineScriptHashes` (`apps/chat-api/src/app/static-assets.ts`) hashes the built file at startup.
- Docs: `docs/theme-customization.md`. `docs/architecture.md` does not change, because no structure changes.
- Users: one reload per device starts in the built-in palette after upgrading.
