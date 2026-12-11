import type { ThemeCatalogSystemThemeIdsDto } from '@epam/ai-dial-chat-api-client';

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
