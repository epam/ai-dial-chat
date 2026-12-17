import type { ThemeCatalogDto } from '../dto/theme-catalog.dto';

/** Why an upstream `config.json` cannot be normalized at all. */
export enum ThemeCatalogNormalizationFailure {
  RootNotObject = 'root-not-object',
  ThemesNotArray = 'themes-not-array',
}

/** Whether a theme paints light or dark surfaces. */
export enum ThemeColorScheme {
  Light = 'light',
  Dark = 'dark',
}

/** Media types a branding asset may declare. */
export enum ThemeAssetMediaType {
  Svg = 'image/svg+xml',
  Png = 'image/png',
}

/** The only catalog `schemaVersion` this BFF understands. */
export const THEME_CATALOG_SCHEMA_VERSION = 1;

/** Catalog `revision`: 1 to 64 characters of `[A-Za-z0-9._-]`. */
export const THEME_CATALOG_REVISION_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

/** Branding asset IDs; each also ends with the first 16 hex characters of its SHA-256. */
export const THEME_ASSET_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,95}$/;
export const THEME_ASSET_ID_HASH_SUFFIX_LENGTH = 16;
export const THEME_ASSET_SHA256_PATTERN = /^[0-9a-f]{64}$/;
export const THEME_ASSET_MAX_BYTES = 100 * 1024;
export const THEME_ASSET_PATH_MAX_LENGTH = 256;
/** One segment of a stored asset path; `.` and `..` are rejected separately. */
export const THEME_ASSET_PATH_SEGMENT_PATTERN = /^[A-Za-z0-9._-]+$/;

/** Event and pack IDs of a celebration binding: lowercase kebab-case. */
export const THEME_PACK_ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
export const THEME_PACK_ID_MAX_LENGTH = 64;
/** Strict semver without pre-release or build metadata. */
export const THEME_PACK_VERSION_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
export const THEME_MAX_PACK_BINDINGS = 16;
/*
 * Registered branding assets. Each verified asset takes one entry of the
 * shared application cache, and the IDs are public, so the registry is
 * bounded: enough for a logo, favicon and welcome icon on several themes.
 */
export const THEME_MAX_ASSETS = 16;

/*
 * Colour values may only use characters colour syntax needs, so a value can
 * never close its `--token: value` declaration or load a resource. Whether a
 * browser supports the colour is decided in the app.
 */
export const THEME_COLOR_VALUE_PATTERN = /^[#A-Za-z0-9 ,.%()/+-]{1,128}$/;
export const THEME_COLOR_VALUE_FORBIDDEN = /url\(/i;
export const THEME_COLOR_VALUE_MAX_LENGTH = 128;

/*
 * The one `url()` a value may hold: a same-origin picture the BFF serves
 * itself, `GET /api/themes/icon` or `GET /api/v1/themes/assets/:assetId`,
 * unquoted or in matching quotes. A theme token such as
 * `page-background-image` paints it under the content area. Any other
 * `url()` stays forbidden, so a theme can never make the browser fetch from
 * another origin.
 */
export const THEME_COLOR_VALUE_OWN_URL =
  /[Uu][Rr][Ll]\((['"]?)\/api\/(?:themes\/icon\?iconName=[A-Za-z0-9_.-]+|v1\/themes\/assets\/[a-z0-9][a-z0-9-]{0,95})\1\)/g;

/**
 * Result of normalizing the legacy `config.json` into the canonical catalog.
 * `dropped` lists value-free labels for every entry that was skipped.
 * `assetPaths` maps each served asset ID to its upstream path; it never
 * leaves the server.
 */
export interface ThemeCatalogNormalizationResult {
  ok: true;
  catalog: ThemeCatalogDto;
  dropped: string[];
  assetPaths: ReadonlyMap<string, string>;
}

export type ThemeCatalogNormalization =
  | ThemeCatalogNormalizationResult
  | { ok: false; failure: ThemeCatalogNormalizationFailure };
