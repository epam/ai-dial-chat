import type { ThemeCatalogDto } from '@epam/ai-dial-chat-api-client';
import { ColorScheme } from '@epam/ai-dial-chat-hooks/utils';
import type {
  PreloadedTheme,
  ThemePreloadCache,
  ThemePreloadCacheEntry,
} from '../models/theme';
import { StorageKey } from '../types/storage-key';
import { ThemeId } from '../types/theme-id';
import { setToLocalStorage } from './local-storage';
import {
  getSystemThemePair,
  resolveColorScheme,
  resolveSelectedThemeId,
  resolveThemePalette,
} from './theme-resolution';

/**
 * Attribute `public/theme-init.js` sets on `<html>`: a space-separated list
 * of the custom properties it wrote from the cached theme colours.
 */
export const THEME_PRELOAD_ATTRIBUTE = 'data-theme-preload';

/** Attribute `public/theme-init.js` sets on `<html>` to the theme ID it painted. */
export const THEME_PRELOAD_THEME_ATTRIBUTE = 'data-theme-preload-theme';

/** Attribute `public/theme-init.js` sets on `<html>` to the scheme it painted. */
export const THEME_PRELOAD_SCHEME_ATTRIBUTE = 'data-theme-preload-scheme';

/**
 * The only first-paint cache format `public/theme-init.js` reads. Data of any
 * other format is ignored and replaced by the next successful catalog load.
 */
export const THEME_PRELOAD_CACHE_VERSION = 2;

/**
 * Records how every served theme resolves, using only the post-load rules in
 * `theme-resolution.ts`: the theme an unserved or missing stored value falls
 * back to, the system pair, and each theme's scheme and composed palette.
 * `public/theme-init.js` mirrors `resolveSelectedThemeId` and
 * `resolveThemeId` over this record, so the next load paints what this load
 * painted, and reads every scheme and palette rather than deriving one.
 * Values are kept as `resolveThemePalette` returns them.
 */
export const buildThemePreloadCache = (
  catalog: ThemeCatalogDto,
): ThemePreloadCache => {
  const pair = getSystemThemePair(catalog);
  const themes: Record<string, ThemePreloadCacheEntry> = {};
  catalog.themes.forEach(({ id }) => {
    themes[id] = {
      colorScheme: resolveColorScheme(id, catalog, pair),
      colors: resolveThemePalette(id, catalog, pair) ?? {},
    };
  });
  return {
    version: THEME_PRELOAD_CACHE_VERSION,
    fallbackThemeId: resolveSelectedThemeId(undefined, catalog, pair),
    systemThemeIds: pair,
    themes,
  };
};

/**
 * Replaces the first-paint cache with the record of this catalog, so
 * `public/theme-init.js` can paint the stored theme on the next load before
 * `/api/v1/themes` answers. Every theme is kept, not just the selected one:
 * `system` resolves only when the script runs, against that load's OS scheme.
 */
export const cacheThemePreload = (catalog: ThemeCatalogDto): void => {
  try {
    setToLocalStorage(
      StorageKey.ThemeColors,
      JSON.stringify(buildThemePreloadCache(catalog)),
    );
  } catch {
    /* Quota or blocked storage only costs the next load its early paint. */
  }
};

/**
 * Removes the properties `public/theme-init.js` wrote, and its theme and
 * scheme markers. `applyThemeColors` removes only the properties it wrote
 * itself, so without this a key the cached theme had and the fetched one
 * lacks would stay on the page.
 */
export const clearPreloadedThemeColors = (root: HTMLElement): void => {
  root.removeAttribute(THEME_PRELOAD_THEME_ATTRIBUTE);
  root.removeAttribute(THEME_PRELOAD_SCHEME_ATTRIBUTE);
  const properties = root.getAttribute(THEME_PRELOAD_ATTRIBUTE);
  if (properties == null) return;
  properties
    .split(' ')
    .filter(Boolean)
    .forEach((property) => root.style.removeProperty(property));
  root.removeAttribute(THEME_PRELOAD_ATTRIBUTE);
};

const isColorScheme = (value: string | null): value is ColorScheme =>
  value === ColorScheme.Light || value === ColorScheme.Dark;

/**
 * Returns the theme `public/theme-init.js` painted, from its `<html>`
 * markers, or `null` when it painted none. The scheme is kept only when it
 * is a `ColorScheme` value. Reading the markers rather than the cache keeps
 * one copy of the script's resolution order, and reports only what was
 * actually painted.
 */
export const readPreloadedTheme = (
  root: HTMLElement,
): PreloadedTheme | null => {
  const themeId = root.getAttribute(THEME_PRELOAD_THEME_ATTRIBUTE);
  if (!themeId) return null;
  const scheme = root.getAttribute(THEME_PRELOAD_SCHEME_ATTRIBUTE);
  return isColorScheme(scheme) ? { themeId, colorScheme: scheme } : { themeId };
};

/**
 * The theme to report before the configuration loads when
 * `public/theme-init.js` painted nothing, or after `setTheme` changed the
 * selection: the stored id, with `system` resolved against the OS. The
 * configuration effect corrects it once it knows which themes exist.
 */
export const resolveInitialThemeId = (
  storedThemeId: string | null | undefined,
  getOsTheme: () => string,
): string => {
  if (!storedThemeId) return ThemeId.Light;
  if (storedThemeId === ThemeId.System) return getOsTheme();
  return storedThemeId;
};
