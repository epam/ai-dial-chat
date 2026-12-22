/*
 * Paints the theme the stored preference resolves to before the bundle loads,
 * so a reload shows the user's palette straight away instead of the built-in
 * light one until `/api/v1/themes` answers.
 *
 * This is a classic script kept in `public/`, not part of the bundle, because
 * it has to run before the module bundle is parsed. A production build inlines
 * it into the `index.html` head (`tools/vite/inline-public-script.mjs`), and
 * chat-api allows it by its SHA-256 hash, so first paint does not wait on a
 * request for it; the dev server loads it from `public/`. The build drops this
 * leading comment and keeps everything below byte for byte, so any edit
 * changes the hash, which chat-api recomputes from the built `index.html`.
 *
 * It cannot import anything, so the names it reads are spelled out here:
 * `theme` (`StorageKey.Theme`), `themeColors` (`StorageKey.ThemeColors`), the
 * cache version 2 (`THEME_PRELOAD_CACHE_VERSION`), and the `<html>` markers
 * `data-theme-preload`, `data-theme-preload-theme` and
 * `data-theme-preload-scheme` (`THEME_PRELOAD_ATTRIBUTE`,
 * `THEME_PRELOAD_THEME_ATTRIBUTE`, `THEME_PRELOAD_SCHEME_ATTRIBUTE`), all in
 * `src/utils/theme-preload.ts`. Only a version-2 cache is read; any other
 * content paints nothing until the next catalog load rewrites it.
 *
 * The cache (`buildThemePreloadCache`) already holds every scheme, palette and
 * the fallback the post-load rules compute. This script only mirrors the order
 * of `resolveSelectedThemeId` and `resolveThemeId` in
 * `src/utils/theme-resolution.ts`: `system` with a cached pair, then a cached
 * theme ID, then `fallbackThemeId`. A test runs it against those helpers.
 * `ThemeContext` reports the marked theme until the catalog arrives, and
 * removes every listed property and marker before it applies the catalog.
 */
(() => {
  try {
    const storage = window.localStorage;
    const cache = JSON.parse(storage.getItem('themeColors') || 'null');
    if (!cache || typeof cache !== 'object' || cache.version !== 2) return;
    const themes = cache.themes;
    if (!themes || typeof themes !== 'object') return;
    const isCached = (id) =>
      typeof id === 'string' &&
      Object.prototype.hasOwnProperty.call(themes, id);

    const stored = storage.getItem('theme');
    const pair = cache.systemThemeIds;
    let themeId = cache.fallbackThemeId;
    if (stored === 'system' && pair && typeof pair === 'object') {
      const prefersDark =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      themeId = prefersDark ? pair.dark : pair.light;
    } else if (isCached(stored)) {
      themeId = stored;
    }
    if (!isCached(themeId)) return;
    const entry = themes[themeId];
    const colors = entry && entry.colors;
    if (!colors || typeof colors !== 'object') return;

    const root = document.documentElement;
    const written = [];
    Object.keys(colors).forEach((key) => {
      const value = colors[key];
      if (typeof value !== 'string') return;
      const property = `--${key}`;
      root.style.setProperty(property, value);
      written.push(property);
    });
    if (written.length > 0) {
      root.setAttribute('data-theme-preload', written.join(' '));
    }
    root.setAttribute('data-theme-preload-theme', themeId);
    const scheme = entry.colorScheme;
    if (scheme === 'dark' || scheme === 'light') {
      root.style.colorScheme = scheme;
      root.setAttribute('data-theme-preload-scheme', scheme);
    }
  } catch {
    /* Storage is blocked or the cache is malformed: keep the default palette. */
  }
})();
