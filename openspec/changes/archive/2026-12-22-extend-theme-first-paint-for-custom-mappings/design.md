# Design: extend-theme-first-paint-for-custom-mappings

## Context

See proposal.md (Why, Problem). State on `development` `18a8287d8`:

- **Head script.** `apps/chat/public/theme-init.js` is a classic IIFE inside `try`/`catch`. It reads `localStorage` `theme`, which defaults to `light`, and resolves `system` to `dark` or `light` through `prefers-color-scheme`. It reads `themeColors` as a map from ID to palette and writes `--<key>` for every string value. It lists the properties it wrote in `data-theme-preload`.
- **Build and CSP.** `inlinePublicScriptPlugin('theme-init.js')` in `apps/chat/vite.config.mts` inlines the file, without its leading block comment, in place of `<script src="/theme-init.js">` in `apps/chat/index.html`. `collectInlineScriptHashes` in `apps/chat-api/src/app/static-assets.ts` hashes every inline body of the built `index.html` once at startup. The dev server serves the file from `public/`.
- **Writer.** `ThemeContext` calls `cacheThemeColors` with `resolveThemePalette(id, data, pair)` for every served theme, right after `setConfig(data)` in the catalog handler. Its only caller is `ThemeContext`.
- **Before the catalog.** `ThemeContext` uses `resolveInitialThemeId` for `currentTheme`, and `resolveColorScheme(id, null, null)` (the ID rule) for `colorScheme`. `applyResolvedTheme` calls `clearPreloadedThemeColors`, then `applyThemeColors`, then sets `root.style.colorScheme`, and only once `config` is set.
- **Resolution helpers.** `getSystemThemePair`, `resolveSelectedThemeId`, `resolveThemeId`, `resolveColorScheme` and `resolveThemePalette` in `apps/chat/src/utils/theme-resolution.ts` are the post-load rules this design reuses. `resolveSelectedThemeId(undefined, catalog, pair)` returns `catalog.defaultThemeId ?? 'light'`.
- **Browser validator and #10319.** `validateThemeColors` (`apps/chat/src/utils/theme-tokens.ts`) drops every value containing `url(`. Since #10319 the BFF keeps a picture `url()` that chat-api serves, but the browser validator still drops it, so today such a value reaches neither the palette nor the cache (see Open Questions).
- **Themes repository.** `static/config.json` (Themes `development` `3244509`) has none of the S5 metadata, so tests use fixtures.

## Goals / Non-Goals

**Goals:**
- One resolution order for first paint and after load, with the script's copy checked against the helpers by a test, not by review.
- The script stays small, static, dependency-free and safe on any storage content.
- `ThemeContext` reports what was actually painted until the catalog arrives.

**Non-Goals:**
- `useLayoutEffect` for the post-load swap. The one frame between the catalog render and the palette effect is today's behaviour and is out of scope.
- Making the custom viewer, application editor and celebration-pack request stop waiting for the catalog. They still wait, because the catalog can still correct a cached value.

## Decisions

### D1. Version-2 envelope under `themeColors`, built only from the helpers

```jsonc
// localStorage["themeColors"]
{
  "version": 2,
  "fallbackThemeId": "acme-night",                 // resolveSelectedThemeId(undefined, catalog, pair)
  "systemThemeIds": { "light": "acme-day", "dark": "acme-night" }, // getSystemThemePair(catalog), or null
  "themes": {
    "acme-day":   { "colorScheme": "light", "colors": { "bg-layer-0": "#FFFFFF", "…": "…" } },
    "acme-night": { "colorScheme": "dark",  "colors": { "bg-layer-0": "#090D13", "…": "…" } }
  }
}
```

- **Types.** `ThemePreloadCache` and `ThemePreloadCacheEntry` go in `apps/chat/src/models/theme.ts`, next to `SystemThemePair`. `colorScheme` uses the existing `ColorScheme` enum from `@epam/ai-dial-chat-hooks/utils`. `THEME_PRELOAD_CACHE_VERSION = 2` goes in `theme-preload.ts`.
- **Builder.** `buildThemePreloadCache(catalog: ThemeCatalogDto): ThemePreloadCache` in `theme-preload.ts` is pure and only calls the helpers. For every served theme it stores `colorScheme: resolveColorScheme(id, catalog, pair)` and `colors: resolveThemePalette(id, catalog, pair) ?? {}`. It returns values as they are: no value is rewritten, filtered or resolved beyond what `resolveThemePalette` already did.
- **Writer.** `cacheThemePreload(catalog)` replaces `cacheThemeColors`. It stringifies the builder's result through `setToLocalStorage` and swallows quota or blocked-storage errors, as today. `ThemeContext` calls it with `data` in place of the current `map`.
- **Why `fallbackThemeId` and not `defaultThemeId`.** The `light` fallback is a post-load rule. If the cache stored the raw `defaultThemeId`, the script would have to know that rule as well. Precomputing it keeps one rule fewer in the script. When the fallback is not served (no `light`, no default), `themes` has no entry for it, and the script paints nothing, as post-load does.
- **Alternatives.** A new key was rejected by the user: an old entry would reappear after a rollback and a second upgrade. Caching only the resolved ID for the current selection goes stale on a host `setTheme`, and it cannot follow an OS flip.

### D2. Pre-bundle algorithm

Shape of the script body (comments trimmed):

```js
(() => {
  try {
    const storage = window.localStorage;
    const cache = JSON.parse(storage.getItem('themeColors') || 'null');
    if (!cache || cache.version !== 2) return;
    const themes = cache.themes;
    if (!themes || typeof themes !== 'object') return;
    const has = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(themes, id);

    const stored = storage.getItem('theme');
    const pair = cache.systemThemeIds;
    let themeId = cache.fallbackThemeId;
    if (stored === 'system' && pair && typeof pair === 'object') {
      const prefersDark = typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      themeId = prefersDark ? pair.dark : pair.light;
    } else if (has(stored)) {
      themeId = stored;
    }
    if (!has(themeId)) return;
    const entry = themes[themeId];
    if (!entry || typeof entry.colors !== 'object' || !entry.colors) return;

    const root = document.documentElement;
    /* write colours and data-theme-preload exactly as today */
    root.setAttribute('data-theme-preload-theme', themeId);
    if (entry.colorScheme === 'dark' || entry.colorScheme === 'light') {
      root.style.colorScheme = entry.colorScheme;
      root.setAttribute('data-theme-preload-scheme', entry.colorScheme);
    }
  } catch { /* keep the built-in palette */ }
})();
```

- **Order.** The order mirrors `resolveSelectedThemeId` then `resolveThemeId`: `system` with a pair first, then a served ID, then the fallback. `system` without a pair falls through to the fallback, because no theme is called `system`. Nothing stored (`null`) also goes to the fallback; the old `|| 'light'` default goes away, because `fallbackThemeId` already holds `light` when the catalog names no default.
- **`hasOwnProperty`.** A stored value such as `constructor` or `__proto__` must not reach an inherited property.
- **Markers.** `data-theme-preload` stays the property list. `data-theme-preload-theme` and `data-theme-preload-scheme` are new, and `theme-preload.ts` exports them as `THEME_PRELOAD_THEME_ATTRIBUTE` and `THEME_PRELOAD_SCHEME_ATTRIBUTE`. The existing "reads the same storage keys" test extends to the new literals and to `version !== 2`.
- **`color-scheme`.** It is set through `root.style.colorScheme`, the same property `applyResolvedTheme` sets, so there is nothing to clear: the post-load apply overwrites it, and a failed catalog keeps it.
- **Contract.** The script is still static, inlined and allowed by hash. `.claude/rules/bundle-performance.md` "Synchronous head scripts" holds as written and is not edited. Expected growth is about 400 bytes before minification. The build does not minify `public/` files, which `inlinePublicScript` copies verbatim.
- **Alternative.** Restating `resolveColorScheme` in the script (`colorScheme` absent, then the ID rule) was rejected. The scheme is precomputed per theme, so the script reads it and never derives one.

### D3. `ThemeContext` reports the painted theme until the catalog arrives

- `readPreloadedTheme(root): PreloadedTheme | null` in `theme-preload.ts` reads `data-theme-preload-theme`, plus `data-theme-preload-scheme` when it is a `ColorScheme` value. `PreloadedTheme { themeId: string; colorScheme?: ColorScheme }` goes in `models/theme.ts`.
- `ThemeProvider` keeps `const [preloaded, setPreloaded] = useState(() => (typeof document === 'undefined' ? null : readPreloadedTheme(document.documentElement)))`.
  - `currentThemeId`: `config ? resolveThemeId(…) : preloaded?.themeId ?? resolveInitialThemeId(…)`.
  - `colorScheme`: `!config && preloaded?.colorScheme ? preloaded.colorScheme : resolveColorScheme(currentThemeId, config, systemPair)`, written with `if` blocks, never a nested ternary (`.claude/rules/all-ts.md`).
  - Both stay `useMemo` with `preloaded` in their dependencies.
- `setTheme` calls `setPreloaded(null)`, so a host selection made before the catalog arrives is reported as today (`resolveInitialThemeId`). The context value shape, its `useMemo` and `setTheme`'s `useCallback` do not change.
- `clearPreloadedThemeColors` also removes the two new markers. The provider read them at mount, so removing them changes nothing it reports.
- **Why the DOM and not the cache.** Parsing the cache in TypeScript would be a second implementation of D2's order. The markers also describe what was actually painted: if the script threw, or the dev server ran with no cache, the context falls back to today's behaviour instead of claiming a theme that was never painted.
- **Alternative.** A global such as `window.__dialPreloadedTheme` was rejected: it would add a second channel to the attribute already used for the property list, and a global to type and clean up.

### D4. Reconciliation after the catalog loads

- The catalog handler keeps its order: `setSelectedThemeId(resolveStoredSelection(data))`, `setOsScheme`, `setConfig(data)`, then `cacheThemePreload(data)`. The applied theme and the next cache therefore always come from the same response, and a failed request writes nothing.
- The first apply effect after `config` is set runs `clearPreloadedThemeColors` (properties and markers), then `applyThemeColors(palette)`, then `colorScheme`. A cached theme the catalog no longer serves resolves to the default through `resolveStoredSelection`. Its properties are removed, and the rewritten cache has no entry for it. `StorageKey.Theme` is never written by this path.
- A changed default or pair works the same way: the applied value and the cache's `fallbackThemeId` and `systemThemeIds` come from the new catalog.
- If the OS flipped between loads, the script resolves the pair with the OS of this load, and `getOsPreferredTheme()` at catalog time gives the same answer. Nothing contradicts unless the OS flips again within that window, and the existing `matchMedia` subscription handles that once the catalog has loaded.

### D5. Older formats are discarded

`cache.version !== 2` returns before anything is written: the unversioned map, any future version, and anything that is not an object. The next successful catalog load overwrites the key, and nothing migrates. The user chose this, because raw (pre-`1.4.7`) and composed palettes cannot be told apart. The cost is one reload per device in the built-in palette.

On a rollback, the previous script reads `cache[themeId]` on the envelope. Only a stored theme ID equal to an envelope key could match. `themes` holds object values, which that script skips. `systemThemeIds` would write `--light` and `--dark`, which no stylesheet reads. `version` and `fallbackThemeId` are not objects. So nothing visible is painted, and the old app then overwrites the key with its own format.

### D6. Parity table

`apps/chat/src/utils/tests/theme-preload.spec.ts` gains one `describe('theme-init.js parity with post-load resolution')` with `it.each` over:

- **catalogs:**
  - legacy `light` + `dark`;
  - custom default and pair with declared schemes;
  - `light` + `contoso-night` with no pair;
  - a catalog with no `light` and no default;
  - a sparse `acme-night` over a `dark` base;
- **stored values:** `null`, `system`, a served ID, `light`, `ghost`;
- **OS schemes:** light and dark.

For each case it writes `JSON.stringify(buildThemePreloadCache(catalog))`, stubs `matchMedia`, and runs the script source with `new Function`, as the suite already does. It then compares the result with `resolveThemePalette(resolveThemeId(resolveSelectedThemeId(stored, catalog, pair), pair, os), catalog, pair)` and `resolveColorScheme(...)`. It asserts the painted properties equal that palette, or that nothing is written when the palette is `undefined`, and that `root.style.colorScheme` and the markers match.

The same file also covers:
- the old-format, unknown-version, malformed and blocked-storage cases;
- an inherited-key stored value (`constructor`);
- `readPreloadedTheme`;
- `clearPreloadedThemeColors` removing the markers.

`ThemeContext.spec.tsx`:
- updates the two cache-shape tests (version-2 envelope);
- adds four cases: pre-catalog preloaded ID and scheme, catalog failure keeping them, a refresh that removes the cached theme, and `setTheme` dropping the preloaded theme.

### D7. Build, size and CSP verification

- **Before.** Build `chat` from `development`. Record the byte length of the inline `theme-init` body in `apps/chat/dist/index.html`, and the output of `node scripts/measure-initial-bundle.mjs`.
- **After.** Repeat both on the branch.
- **Hash.** Compute `sha256` (base64) of the inline body in the built `index.html`. Compare it with the `script-src` of the `Content-Security-Policy` chat-api sends for `/` while it serves that build.

## Risks / Trade-offs

- [The script's copy of the order drifts from the helpers] → The parity table fails on any divergence. The script comment names the helpers it mirrors.
- [One reload per device in the built-in palette after upgrading] → Accepted (D5). It happens once and is never a wrong palette.
- [Two tabs on different catalog loads overwrite each other's cache] → The last writer wins. Both values come from a catalog within chat-api's 5-minute cache, and the next load in either tab corrects it.
- [The cache grows by about 30 bytes per theme (`colorScheme` and the wrapper)] → Negligible next to about 210 tokens per palette. Quota errors stay swallowed.
- [A theme's colours changed on the themes host] → It shows the previous colours until the catalog answers, as today. Revision-based invalidation is a non-goal.
- [Pre-catalog consumers now see a custom ID or a dark scheme earlier] → That is the point. The custom viewer, application editor and celebration-pack request still wait for the catalog, so none of them loads twice.

## Migration Plan

1. Merge Chat (one PR). There is no Themes or BFF change, and legacy catalogs produce a version-2 cache with the built-in pair and the `light` fallback.
2. Optional backport to `release-1.4`. The format is compatible both ways (D5).
3. Rollback: revert the commit. A version-2 entry paints nothing under the old script until the old app overwrites it. Stored preferences are untouched.

## Open Questions

- #10319 lets the BFF keep picture `url()` values. The browser validator still drops every `url(` value, so those tokens never reach the palette or this cache. This change caches whatever `resolveThemePalette` returns, so a later change to the validator needs nothing here. Whether the validator should admit them is a separate question for the S6.1 or validator owners.
