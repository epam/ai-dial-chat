import type { ThemeCatalogSystemThemeIdsDto } from '@epam/ai-dial-chat-api-client';
import type { ColorScheme } from '@epam/ai-dial-chat-hooks/utils';

/**
 * The pair of themes the synthetic `system` option follows: the catalog's
 * `systemThemeIds`, or the legacy `light`/`dark` pair.
 */
export type SystemThemePair = ThemeCatalogSystemThemeIdsDto;

/** Ready-to-use branding URLs of the resolved theme. */
export interface ThemeBranding {
  /** Header logo. */
  logoUrl?: string;
  /** Favicon, also the brand icon on the Sign In page and the navigation slot. */
  faviconUrl?: string;
  /** Media type of the favicon, when known. */
  faviconType?: string;
  /** Icon above the greeting on the empty-chat screen. */
  welcomeIconUrl?: string;
}

/** How one served theme resolves, as the first-paint cache records it. */
export interface ThemePreloadCacheEntry {
  /** The scheme `resolveColorScheme` gives the theme. */
  colorScheme: ColorScheme;
  /** The complete palette `resolveThemePalette` gives the theme. */
  colors: Record<string, string>;
}

/**
 * The first-paint cache under `StorageKey.ThemeColors`, read by
 * `public/theme-init.js` before the bundle loads.
 */
export interface ThemePreloadCache {
  /** Format version; the script ignores any other value. */
  version: number;
  /** The theme a missing or unserved stored value resolves to. */
  fallbackThemeId: string;
  /** The pair `system` follows, or `null` when there is no `system` option. */
  systemThemeIds: SystemThemePair | null;
  /** Every served theme by ID. */
  themes: Record<string, ThemePreloadCacheEntry>;
}

/** The theme `public/theme-init.js` painted, as its `<html>` markers record it. */
export interface PreloadedTheme {
  /** The resolved theme ID. */
  themeId: string;
  /** Its scheme, when the script recorded a valid one. */
  colorScheme?: ColorScheme;
}
