import type {
  ThemeCatalogDto,
  ThemeCatalogThemeDto,
} from '@epam/ai-dial-chat-api-client';
import { ColorScheme } from '@epam/ai-dial-chat-hooks/utils';
import type { SystemThemePair, ThemeBranding } from '../models/theme';
import { getThemeAssetUrl } from '../server-api/themes.api';
import { ThemeId } from '../types/theme-id';
import { getIconMimeType, getIconPath } from './icon-path';
import { composeThemePalette } from './theme-tokens';

const findTheme = (
  catalog: ThemeCatalogDto | null | undefined,
  themeId: string,
): ThemeCatalogThemeDto | undefined =>
  catalog?.themes.find((theme) => theme.id === themeId);

/**
 * Returns the pair of themes `system` follows: the catalog's
 * `systemThemeIds`, else the legacy `light`/`dark` pair when both are served,
 * else `null` (no `system` option).
 */
export const getSystemThemePair = (
  catalog: ThemeCatalogDto | null | undefined,
): SystemThemePair | null => {
  if (!catalog) return null;
  if (catalog.systemThemeIds) return catalog.systemThemeIds;
  return findTheme(catalog, ThemeId.Light) && findTheme(catalog, ThemeId.Dark)
    ? { light: ThemeId.Light, dark: ThemeId.Dark }
    : null;
};

/**
 * Resolves the selected theme ID once the catalog is known: the stored ID
 * when the catalog serves it (or `system` when a system pair exists), else
 * the catalog's `defaultThemeId`, else `light`. Nothing here is written back
 * to storage, so a theme missing from one catalog load keeps the preference.
 */
export const resolveSelectedThemeId = (
  storedThemeId: string | null | undefined,
  catalog: ThemeCatalogDto,
  pair: SystemThemePair | null,
): string => {
  if (storedThemeId === ThemeId.System && pair) return ThemeId.System;
  if (storedThemeId && findTheme(catalog, storedThemeId)) return storedThemeId;
  return catalog.defaultThemeId ?? ThemeId.Light;
};

/** Resolves `system` to the pair member for the OS scheme; any other ID is itself. */
export const resolveThemeId = (
  selectedThemeId: string,
  pair: SystemThemePair | null,
  osScheme: ColorScheme,
): string => {
  if (selectedThemeId !== ThemeId.System || !pair) return selectedThemeId;
  return osScheme === ColorScheme.Dark ? pair.dark : pair.light;
};

/**
 * Returns whether the resolved theme paints light or dark surfaces: its
 * declared `colorScheme`, else `dark` for the ID `dark` or the system pair's
 * dark member, else `light`. The only place the app derives a scheme from an
 * ID; every consumer reads the result from `ThemeContext`.
 */
export const resolveColorScheme = (
  themeId: string,
  catalog: ThemeCatalogDto | null | undefined,
  pair: SystemThemePair | null,
): ColorScheme => {
  const declared = findTheme(catalog, themeId)?.colorScheme;
  if (declared) {
    return declared === ColorScheme.Dark ? ColorScheme.Dark : ColorScheme.Light;
  }
  return themeId === ThemeId.Dark || themeId === pair?.dark
    ? ColorScheme.Dark
    : ColorScheme.Light;
};

/**
 * Returns the theme whose colours sit under the resolved theme's own: the
 * system pair member for the scheme, else the served `light` or `dark` theme
 * matching it. `undefined` when the resolved theme is itself the base or no
 * base is served.
 */
export const resolveBaseTheme = (
  themeId: string,
  scheme: ColorScheme,
  catalog: ThemeCatalogDto | null | undefined,
  pair: SystemThemePair | null,
): ThemeCatalogThemeDto | undefined => {
  let baseId: string;
  if (pair) {
    baseId = scheme === ColorScheme.Dark ? pair.dark : pair.light;
  } else {
    baseId = scheme === ColorScheme.Dark ? ThemeId.Dark : ThemeId.Light;
  }
  return baseId === themeId ? undefined : findTheme(catalog, baseId);
};

/**
 * Returns the palette a theme paints: its scheme's base theme with the
 * theme's own valid colours on top, or `undefined` for an ID the catalog does
 * not serve. Both the live palette and the first-paint cache use it, so the
 * next load paints what this load painted.
 */
export const resolveThemePalette = (
  themeId: string,
  catalog: ThemeCatalogDto | null | undefined,
  pair: SystemThemePair | null,
): Record<string, string> | undefined => {
  const scheme = resolveColorScheme(themeId, catalog, pair);
  return composeThemePalette(
    resolveBaseTheme(themeId, scheme, catalog, pair),
    findTheme(catalog, themeId),
  );
};

const assetUrl = (assetId: string | undefined): string | undefined =>
  assetId ? getThemeAssetUrl(assetId) : undefined;

const iconUrl = (fileName: string | undefined): string | undefined =>
  fileName ? getIconPath(fileName) : undefined;

/**
 * Resolves the branding images of the resolved theme to URLs: the theme's own
 * `branding` asset first, then the catalog's global `images` entry, then
 * nothing. The logo entry follows the scheme with no cross-scheme fallback,
 * because a light logo on a dark header may be invisible; the header already
 * copes with a missing logo.
 */
export const resolveThemeBranding = (
  themeId: string,
  scheme: ColorScheme,
  catalog: ThemeCatalogDto | null | undefined,
): ThemeBranding => {
  if (!catalog) return {};
  const branding = findTheme(catalog, themeId)?.branding;
  const { images, assets } = catalog;

  const logoUrl =
    assetUrl(branding?.logoAssetId) ??
    iconUrl(
      scheme === ColorScheme.Dark ? images.chatLogoDark : images.chatLogoLight,
    );

  const faviconAssetId = branding?.faviconAssetId;
  const faviconUrl = assetUrl(faviconAssetId) ?? iconUrl(images.chatFavicon);
  const faviconType = faviconAssetId
    ? assets?.[faviconAssetId]?.mediaType
    : getIconMimeType(images.chatFavicon);

  const welcomeIconUrl =
    assetUrl(branding?.welcomeIconAssetId) ?? iconUrl(images.chatWelcomeIcon);

  return { logoUrl, faviconUrl, faviconType, welcomeIconUrl };
};
