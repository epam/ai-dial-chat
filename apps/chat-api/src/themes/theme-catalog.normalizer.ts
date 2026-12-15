import type {
  ThemeCatalogAssetDto,
  ThemeCatalogBrandingDto,
  ThemeCatalogDto,
  ThemeCatalogImagesDto,
  ThemeCatalogPackRefDto,
  ThemeCatalogSystemThemeIdsDto,
  ThemeCatalogThemeDto,
} from './dto/theme-catalog.dto';
import {
  THEME_ASSET_ID_HASH_SUFFIX_LENGTH,
  THEME_ASSET_ID_PATTERN,
  THEME_ASSET_MAX_BYTES,
  THEME_ASSET_PATH_MAX_LENGTH,
  THEME_ASSET_PATH_SEGMENT_PATTERN,
  THEME_ASSET_SHA256_PATTERN,
  THEME_CATALOG_REVISION_PATTERN,
  THEME_CATALOG_SCHEMA_VERSION,
  THEME_COLOR_VALUE_FORBIDDEN,
  THEME_COLOR_VALUE_MAX_LENGTH,
  THEME_COLOR_VALUE_OWN_URL,
  THEME_COLOR_VALUE_PATTERN,
  THEME_MAX_ASSETS,
  THEME_MAX_PACK_BINDINGS,
  THEME_PACK_ID_MAX_LENGTH,
  THEME_PACK_ID_PATTERN,
  THEME_PACK_VERSION_PATTERN,
  ThemeAssetMediaType,
  ThemeCatalogNormalizationFailure,
  ThemeColorScheme,
  type ThemeCatalogNormalization,
} from './types/theme-catalog';

/*
 * The `images` allowlist of the C1 → C2 mapping in `celebration-pack-contracts`.
 * Theme fields are allowlisted explicitly in `normalizeTheme`, and top-level
 * metadata in `normalizeThemeCatalog`. Every key not named in one of those
 * places (Model Garden and admin images, `topicColors`, `authColors`, unknown
 * fields) is dropped. A key Chat starts reading needs a mapping here and a
 * field on the DTO first.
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

const BRANDING_KEYS: readonly (keyof ThemeCatalogBrandingDto)[] = [
  'logoAssetId',
  'faviconAssetId',
  'welcomeIconAssetId',
];

const COLOR_SCHEMES = new Set<unknown>(Object.values(ThemeColorScheme));
const ASSET_MEDIA_TYPES = new Set<unknown>(Object.values(ThemeAssetMediaType));

const isAssetMediaType = (value: unknown): value is ThemeAssetMediaType =>
  ASSET_MEDIA_TYPES.has(value);

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value != null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;

const isPackId = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= THEME_PACK_ID_MAX_LENGTH &&
  THEME_PACK_ID_PATTERN.test(value);

/*
 * Each allowed same-origin `url()` is swapped for the inert keyword `none`
 * before the character allowlist runs, so its `?`, `=`, `_` and quotes pass
 * only inside that exact shape.
 */
const isColorValue = (value: string): boolean => {
  if (value.length > THEME_COLOR_VALUE_MAX_LENGTH) return false;
  const rest = value.replace(THEME_COLOR_VALUE_OWN_URL, 'none');
  return (
    THEME_COLOR_VALUE_PATTERN.test(rest) &&
    !THEME_COLOR_VALUE_FORBIDDEN.test(rest)
  );
};

const isAssetPath = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= THEME_ASSET_PATH_MAX_LENGTH &&
  value
    .split('/')
    .every(
      (segment) =>
        segment !== '.' &&
        segment !== '..' &&
        THEME_ASSET_PATH_SEGMENT_PATTERN.test(segment),
    );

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
  let nonStrings = 0;
  let invalid = 0;
  for (const [token, color] of Object.entries(value)) {
    if (typeof color !== 'string') {
      nonStrings += 1;
    } else if (!isColorValue(color)) {
      invalid += 1;
    } else {
      colors[token] = color;
    }
  }
  if (nonStrings > 0) {
    dropped.push(`${label}.colors: ${nonStrings} non-string value(s)`);
  }
  if (invalid > 0) {
    dropped.push(`${label}.colors: ${invalid} invalid value(s)`);
  }
  return colors;
};

const normalizeColorScheme = (
  value: unknown,
  label: string,
  dropped: string[],
): ThemeColorScheme | undefined => {
  if (value === undefined) return undefined;
  if (COLOR_SCHEMES.has(value)) return value as ThemeColorScheme;
  dropped.push(`${label}.colorScheme: not light or dark`);
  return undefined;
};

const toPackRef = (value: unknown): ThemeCatalogPackRefDto | undefined => {
  if (!isObject(value)) return undefined;
  const { packId, version } = value;
  if (
    !isPackId(packId) ||
    typeof version !== 'string' ||
    !THEME_PACK_VERSION_PATTERN.test(version)
  ) {
    return undefined;
  }
  return { packId, version };
};

const normalizePackBindings = (
  value: unknown,
  label: string,
  dropped: string[],
): Record<string, ThemeCatalogPackRefDto> | undefined => {
  if (value === undefined) return undefined;
  if (!isObject(value)) {
    dropped.push(`${label}.celebrationPacks: not an object`);
    return undefined;
  }
  const bindings: Record<string, ThemeCatalogPackRefDto> = {};
  let invalid = 0;
  let kept = 0;
  for (const [eventId, ref] of Object.entries(value)) {
    const binding = isPackId(eventId) ? toPackRef(ref) : undefined;
    if (!binding || kept >= THEME_MAX_PACK_BINDINGS) {
      invalid += 1;
      continue;
    }
    bindings[eventId] = binding;
    kept += 1;
  }
  if (invalid > 0) {
    dropped.push(`${label}.celebrationPacks: ${invalid} invalid binding(s)`);
  }
  return kept > 0 ? bindings : undefined;
};

interface NormalizedThemeEntry {
  theme: ThemeCatalogThemeDto;
  /* Resolved once the asset registry is known. */
  branding: unknown;
  label: string;
}

const normalizeTheme = (
  value: unknown,
  index: number,
  seenIds: Set<string>,
  dropped: string[],
  isExtended: boolean,
): NormalizedThemeEntry | undefined => {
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
  if (!isExtended) return { theme, branding: undefined, label };

  const colorScheme = normalizeColorScheme(value.colorScheme, label, dropped);
  if (colorScheme) theme.colorScheme = colorScheme;
  const celebrationPacks = normalizePackBindings(
    value.celebrationPacks,
    label,
    dropped,
  );
  if (celebrationPacks) theme.celebrationPacks = celebrationPacks;
  return { theme, branding: value.branding, label };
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

/** The registered asset and its upstream path, or `undefined` when any field is invalid. */
const toAsset = (
  assetId: string,
  value: unknown,
): { asset: ThemeCatalogAssetDto; path: string } | undefined => {
  if (!THEME_ASSET_ID_PATTERN.test(assetId) || !isObject(value)) {
    return undefined;
  }
  const { mediaType, bytes, sha256, path } = value;
  if (
    !isAssetMediaType(mediaType) ||
    typeof bytes !== 'number' ||
    !Number.isInteger(bytes) ||
    bytes < 1 ||
    bytes > THEME_ASSET_MAX_BYTES ||
    typeof sha256 !== 'string' ||
    !THEME_ASSET_SHA256_PATTERN.test(sha256) ||
    !assetId.endsWith(sha256.slice(0, THEME_ASSET_ID_HASH_SUFFIX_LENGTH)) ||
    !isAssetPath(path)
  ) {
    return undefined;
  }
  return { asset: { mediaType, bytes, sha256 }, path };
};

const normalizeAssets = (
  value: unknown,
  dropped: string[],
): {
  assets: Record<string, ThemeCatalogAssetDto>;
  paths: Map<string, string>;
} => {
  const assets: Record<string, ThemeCatalogAssetDto> = {};
  const paths = new Map<string, string>();
  if (value === undefined) return { assets, paths };
  if (!isObject(value)) {
    dropped.push('assets: not an object');
    return { assets, paths };
  }
  let invalid = 0;
  let overLimit = 0;
  for (const [assetId, entry] of Object.entries(value)) {
    const registered = toAsset(assetId, entry);
    if (!registered) {
      invalid += 1;
      continue;
    }
    if (paths.size >= THEME_MAX_ASSETS) {
      overLimit += 1;
      continue;
    }
    assets[assetId] = registered.asset;
    paths.set(assetId, registered.path);
  }
  if (invalid > 0) dropped.push(`assets: ${invalid} invalid asset(s)`);
  if (overLimit > 0) {
    dropped.push(`assets: ${overLimit} asset(s) over the limit`);
  }
  return { assets, paths };
};

const normalizeBranding = (
  value: unknown,
  label: string,
  assets: Readonly<Record<string, ThemeCatalogAssetDto>>,
  dropped: string[],
): ThemeCatalogBrandingDto | undefined => {
  if (value === undefined) return undefined;
  if (!isObject(value)) {
    dropped.push(`${label}.branding: not an object`);
    return undefined;
  }
  const branding: ThemeCatalogBrandingDto = {};
  for (const key of BRANDING_KEYS) {
    const assetId = value[key];
    if (assetId === undefined) continue;
    if (isNonEmptyString(assetId) && Object.hasOwn(assets, assetId)) {
      branding[key] = assetId;
    } else {
      dropped.push(`${label}.branding.${key}: unknown asset`);
    }
  }
  const unknownKeys = Object.keys(value).filter(
    (key) => !(BRANDING_KEYS as readonly string[]).includes(key),
  ).length;
  if (unknownKeys > 0) {
    dropped.push(`${label}.branding: ${unknownKeys} unknown key(s)`);
  }
  return Object.keys(branding).length > 0 ? branding : undefined;
};

const normalizeDefaultThemeId = (
  value: unknown,
  themes: readonly ThemeCatalogThemeDto[],
  dropped: string[],
): string | undefined => {
  if (value === undefined) return undefined;
  if (typeof value === 'string' && themes.some((theme) => theme.id === value)) {
    return value;
  }
  dropped.push('defaultThemeId: not a served theme');
  return undefined;
};

/*
 * Both slots must name served, distinct themes, and neither theme may declare
 * the opposite scheme of its slot; otherwise `System` would contradict itself.
 */
const normalizeSystemThemeIds = (
  value: unknown,
  themes: readonly ThemeCatalogThemeDto[],
  dropped: string[],
): ThemeCatalogSystemThemeIdsDto | undefined => {
  if (value === undefined) return undefined;
  const find = (id: unknown) => themes.find((theme) => theme.id === id);
  const light = isObject(value) ? find(value.light) : undefined;
  const dark = isObject(value) ? find(value.dark) : undefined;
  const isValid =
    light != null &&
    dark != null &&
    light.id !== dark.id &&
    light.colorScheme !== ThemeColorScheme.Dark &&
    dark.colorScheme !== ThemeColorScheme.Light;
  if (!isValid) {
    dropped.push('systemThemeIds: not a valid light/dark pair');
    return undefined;
  }
  return { light: light.id, dark: dark.id };
};

const normalizeRevision = (
  value: unknown,
  dropped: string[],
): string | undefined => {
  if (value === undefined) return undefined;
  if (typeof value === 'string' && THEME_CATALOG_REVISION_PATTERN.test(value)) {
    return value;
  }
  dropped.push('revision: invalid');
  return undefined;
};

/**
 * Normalizes the themes host's legacy kebab-case `config.json` into the
 * canonical camelCase catalog. Pure: it never writes to `document`, which the
 * caller may share with the legacy passthrough through the cache.
 *
 * Validators run in dependency order: themes, then the asset registry, then
 * branding (which references assets), then the default and system theme IDs
 * (which reference the final theme list). An unsupported `schemaVersion`
 * skips every field added after the legacy shape.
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
  const { schemaVersion } = document;
  const isExtended =
    schemaVersion === undefined ||
    schemaVersion === THEME_CATALOG_SCHEMA_VERSION;
  if (!isExtended) dropped.push('schemaVersion: unsupported');

  const seenIds = new Set<string>();
  const entries: NormalizedThemeEntry[] = [];
  document.themes.forEach((value, index) => {
    const entry = normalizeTheme(value, index, seenIds, dropped, isExtended);
    if (entry) entries.push(entry);
  });
  const themes = entries.map(({ theme }) => theme);
  const images = normalizeImages(document.images, dropped);

  if (!isExtended) {
    return {
      ok: true,
      catalog: { themes, images },
      dropped,
      assetPaths: new Map(),
    };
  }

  const { assets, paths } = normalizeAssets(document.assets, dropped);
  entries.forEach(({ theme, branding, label }) => {
    const normalized = normalizeBranding(branding, label, assets, dropped);
    if (normalized) theme.branding = normalized;
  });

  const catalog: ThemeCatalogDto = { themes, images };
  if (schemaVersion === THEME_CATALOG_SCHEMA_VERSION) {
    catalog.schemaVersion = THEME_CATALOG_SCHEMA_VERSION;
  }
  const revision = normalizeRevision(document.revision, dropped);
  if (revision) catalog.revision = revision;
  const defaultThemeId = normalizeDefaultThemeId(
    document.defaultThemeId,
    themes,
    dropped,
  );
  if (defaultThemeId) catalog.defaultThemeId = defaultThemeId;
  const systemThemeIds = normalizeSystemThemeIds(
    document.systemThemeIds,
    themes,
    dropped,
  );
  if (systemThemeIds) catalog.systemThemeIds = systemThemeIds;
  if (paths.size > 0) catalog.assets = assets;

  return { ok: true, catalog, dropped, assetPaths: paths };
};
