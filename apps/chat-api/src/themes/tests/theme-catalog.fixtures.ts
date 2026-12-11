import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const readFixture = (name: string): Record<string, unknown> =>
  JSON.parse(readFileSync(join(__dirname, 'fixtures', name), 'utf8')) as Record<
    string,
    unknown
  >;

/**
 * A legacy `config.json` carrying every allowlisted key plus keys the
 * canonical catalog drops (Model Garden and admin images, `topicColors`,
 * `authColors`) and none of the S5 metadata. Read fresh on every call so
 * tests can freeze or mutate their copy.
 */
export const readLegacyThemeConfig = (): Record<string, unknown> =>
  readFixture('theme-config.legacy.json');

/**
 * An S5 catalog: schema version, revision, default and system theme IDs, a
 * custom dark theme with branding and a pack binding, two registered assets,
 * and keys the catalog drops.
 */
export const readExtendedThemeConfig = (): Record<string, unknown> =>
  readFixture('theme-config.extended.json');

/** Upstream path of the extended fixture's logo asset. */
export const EXTENDED_LOGO_ASSET_ID = 'acme-logo-3f9a1c2b7d4e5f60';
export const EXTENDED_LOGO_ASSET_PATH =
  'brands/acme/1.0.0/logo.3f9a1c2b7d4e5f60.svg';
export const EXTENDED_LOGO_SHA256 =
  '3f9a1c2b7d4e5f60a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718';
export const EXTENDED_FAVICON_SHA256 =
  '0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e';

/** The catalog the legacy fixture normalizes to. */
export const EXPECTED_LEGACY_CATALOG = {
  themes: [
    {
      id: 'light',
      displayName: 'Light',
      colors: { 'bg-layer-0': '#FCFCFC', 'text-primary': '#141A23' },
    },
    {
      id: 'dark',
      displayName: 'Dark',
      colors: { 'bg-layer-0': '#090D13', 'text-primary': '#F3F4F6' },
      appLogo: 'logo-dark.svg',
    },
  ],
  images: {
    chatLogoLight: 'chat-logo-light.svg',
    chatLogoDark: 'chat-logo-dark.svg',
    chatFavicon: 'chat-favicon.png',
    defaultAddon: 'default-addon.svg',
    defaultModel: 'default-model.svg',
    favicon: 'favicon.png',
  },
};

/** The catalog the extended fixture normalizes to; no `path` anywhere. */
export const EXPECTED_EXTENDED_CATALOG = {
  schemaVersion: 1,
  revision: '2026-12-10.1',
  defaultThemeId: 'light',
  systemThemeIds: { light: 'light', dark: 'acme-night' },
  themes: [
    {
      id: 'light',
      displayName: 'Light',
      colors: { 'bg-layer-0': '#FCFCFC' },
      colorScheme: 'light',
    },
    {
      id: 'acme-night',
      displayName: 'Acme Night',
      colors: { 'bg-layer-0': '#0C101D' },
      colorScheme: 'dark',
      branding: {
        logoAssetId: EXTENDED_LOGO_ASSET_ID,
        faviconAssetId: 'acme-favicon-0b1c2d3e4f5a6b7c',
      },
      celebrationPacks: {
        'new-year': { packId: 'new-year-default', version: '1.5.1' },
      },
    },
  ],
  images: { chatLogoLight: 'chat-logo-light.svg' },
  assets: {
    [EXTENDED_LOGO_ASSET_ID]: {
      mediaType: 'image/svg+xml',
      bytes: 6287,
      sha256: EXTENDED_LOGO_SHA256,
    },
    'acme-favicon-0b1c2d3e4f5a6b7c': {
      mediaType: 'image/png',
      bytes: 1520,
      sha256: EXTENDED_FAVICON_SHA256,
    },
  },
};

export const deepFreeze = <T>(value: T): T => {
  if (typeof value === 'object' && value != null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};
