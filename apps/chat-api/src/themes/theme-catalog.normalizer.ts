import type {
  ThemeCatalogImagesDto,
  ThemeCatalogThemeDto,
} from './dto/theme-catalog.dto';
import {
  ThemeCatalogNormalizationFailure,
  type ThemeCatalogNormalization,
} from './types/theme-catalog';

/*
 * The `images` allowlist of the C1 → C2 mapping in `celebration-pack-contracts`;
 * theme fields are allowlisted explicitly in `normalizeTheme`. Every key not
 * named in either place (Model Garden and admin images, `topicColors`,
 * `authColors`, new C1 metadata) is dropped. A key Chat starts reading needs
 * a mapping here and a field on the DTO first.
 */
const IMAGE_KEY_MAP: Readonly<Record<string, keyof ThemeCatalogImagesDto>> = {
  'chat-logo-light': 'chatLogoLight',
  'chat-logo-dark': 'chatLogoDark',
  'chat-favicon': 'chatFavicon',
  'chat-welcome-icon': 'chatWelcomeIcon',
  'default-addon': 'defaultAddon',
  'default-model': 'defaultModel',
  favicon: 'favicon',
};

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value != null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;

const normalizeColors = (
  value: unknown,
  label: string,
  dropped: string[],
): Record<string, string> => {
  const colors: Record<string, string> = {};
  if (value == null) return colors;
  if (!isObject(value)) {
    dropped.push(`${label}.colors: not an object`);
    return colors;
  }
  let skipped = 0;
  for (const [token, color] of Object.entries(value)) {
    if (typeof color === 'string') {
      colors[token] = color;
    } else {
      skipped += 1;
    }
  }
  if (skipped > 0) {
    dropped.push(`${label}.colors: ${skipped} non-string value(s)`);
  }
  return colors;
};

const normalizeTheme = (
  value: unknown,
  index: number,
  seenIds: Set<string>,
  dropped: string[],
): ThemeCatalogThemeDto | undefined => {
  const label = `themes[${index}]`;
  if (!isObject(value)) {
    dropped.push(`${label}: not an object`);
    return undefined;
  }
  if (!isNonEmptyString(value.id)) {
    dropped.push(`${label}: missing id`);
    return undefined;
  }
  if (!isNonEmptyString(value.displayName)) {
    dropped.push(`${label}: missing displayName`);
    return undefined;
  }
  if (seenIds.has(value.id)) {
    dropped.push(`${label}: duplicate id`);
    return undefined;
  }
  seenIds.add(value.id);

  const theme: ThemeCatalogThemeDto = {
    id: value.id,
    displayName: value.displayName,
    colors: normalizeColors(value.colors, label, dropped),
  };
  const appLogo = value['app-logo'];
  if (isNonEmptyString(appLogo)) {
    theme.appLogo = appLogo;
  } else if (appLogo !== undefined) {
    dropped.push(`${label}.app-logo: not a string`);
  }
  return theme;
};

const normalizeImages = (
  value: unknown,
  dropped: string[],
): ThemeCatalogImagesDto => {
  const images: ThemeCatalogImagesDto = {};
  if (value == null) return images;
  if (!isObject(value)) {
    dropped.push('images: not an object');
    return images;
  }
  for (const [sourceKey, targetKey] of Object.entries(IMAGE_KEY_MAP)) {
    const image = value[sourceKey];
    if (image === undefined) continue;
    if (isNonEmptyString(image)) {
      images[targetKey] = image;
    } else {
      dropped.push(`images.${sourceKey}: not a string`);
    }
  }
  return images;
};

/**
 * Normalizes the themes host's legacy kebab-case `config.json` into the
 * canonical camelCase catalog. Pure: it never writes to `document`, which the
 * caller may share with the legacy passthrough through the cache.
 *
 * Malformed themes and values are dropped and reported in `dropped` by
 * position and allowlisted key only, never by an upstream string, so the
 * labels are safe to log. Only a non-object root or a non-array `themes`
 * fails the whole document.
 */
export const normalizeThemeCatalog = (
  document: unknown,
): ThemeCatalogNormalization => {
  if (!isObject(document)) {
    return {
      ok: false,
      failure: ThemeCatalogNormalizationFailure.RootNotObject,
    };
  }
  if (!Array.isArray(document.themes)) {
    return {
      ok: false,
      failure: ThemeCatalogNormalizationFailure.ThemesNotArray,
    };
  }

  const dropped: string[] = [];
  const seenIds = new Set<string>();
  const themes: ThemeCatalogThemeDto[] = [];
  document.themes.forEach((value, index) => {
    const theme = normalizeTheme(value, index, seenIds, dropped);
    if (theme) themes.push(theme);
  });

  return {
    ok: true,
    catalog: { themes, images: normalizeImages(document.images, dropped) },
    dropped,
  };
};
