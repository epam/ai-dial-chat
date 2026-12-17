import { describe, expect, it } from 'vitest';
import { normalizeThemeCatalog } from '../theme-catalog.normalizer';
import {
  THEME_MAX_ASSETS,
  ThemeCatalogNormalizationFailure,
} from '../types/theme-catalog';
import {
  EXPECTED_EXTENDED_CATALOG,
  EXPECTED_LEGACY_CATALOG,
  EXTENDED_LOGO_ASSET_ID,
  EXTENDED_LOGO_ASSET_PATH,
  EXTENDED_LOGO_SHA256,
  deepFreeze,
  readExtendedThemeConfig,
  readLegacyThemeConfig,
} from './theme-catalog.fixtures';

const theme = (overrides: Record<string, unknown> = {}) => ({
  id: 'light',
  displayName: 'Light',
  colors: {},
  ...overrides,
});

const LOGO_ASSET = {
  path: EXTENDED_LOGO_ASSET_PATH,
  mediaType: 'image/svg+xml',
  bytes: 6287,
  sha256: EXTENDED_LOGO_SHA256,
};

const normalize = (document: unknown) => {
  const result = normalizeThemeCatalog(document);
  if (!result.ok) throw new Error(`unexpected failure: ${result.failure}`);
  return result;
};

describe('normalizeThemeCatalog', () => {
  it('normalizes the full legacy catalog to the canonical camelCase shape', () => {
    expect(normalize(readLegacyThemeConfig()).catalog).toEqual(
      EXPECTED_LEGACY_CATALOG,
    );
  });

  it.each([
    ['chat-logo-light', 'chatLogoLight'],
    ['chat-logo-dark', 'chatLogoDark'],
    ['chat-favicon', 'chatFavicon'],
    ['chat-welcome-icon', 'chatWelcomeIcon'],
    ['default-addon', 'defaultAddon'],
    ['default-model', 'defaultModel'],
    ['favicon', 'favicon'],
  ])(
    'maps images.%s to images.%s with the value unchanged',
    (source, target) => {
      const { catalog } = normalize({
        themes: [],
        images: { [source]: 'file.svg' },
      });
      expect(catalog.images).toEqual({ [target]: 'file.svg' });
    },
  );

  it('maps themes[].app-logo to appLogo', () => {
    const { catalog } = normalize({
      themes: [theme({ 'app-logo': 'logo.svg' })],
    });
    expect(catalog.themes[0]).toEqual({ ...theme(), appLogo: 'logo.svg' });
    expect(catalog.themes[0]).not.toHaveProperty('app-logo');
  });

  it('keeps color token names unchanged', () => {
    const { catalog } = normalize({
      themes: [theme({ colors: { 'bg-layer-0': '#FCFCFC' } })],
    });
    expect(catalog.themes[0].colors).toEqual({ 'bg-layer-0': '#FCFCFC' });
  });

  it('keeps the upstream theme order', () => {
    const { catalog } = normalize({
      themes: ['dark', 'light', 'acme-night'].map((id) =>
        theme({ id, displayName: id }),
      ),
    });
    expect(catalog.themes.map(({ id }) => id)).toEqual([
      'dark',
      'light',
      'acme-night',
    ]);
  });

  it.each([
    'model-garden-logo-light',
    'model-garden-logo-dark',
    'model-garden-favicon',
    'admin-logo',
    'some-future-key',
  ])('drops images.%s', (key) => {
    const { catalog } = normalize({ themes: [], images: { [key]: 'x.svg' } });
    expect(catalog.images).toEqual({});
  });

  it.each(['topicColors', 'authColors', 'fontFamily'])(
    'drops themes[].%s',
    (key) => {
      const { catalog } = normalize({
        themes: [theme({ [key]: { anything: 'value' } })],
      });
      expect(catalog.themes[0]).toEqual(theme());
    },
  );

  it('drops top-level fields outside the allowlist', () => {
    const { catalog } = normalize({
      themes: [],
      images: {},
      brandPortal: { url: 'https://example.com' },
      topicColors: {},
    });
    expect(Object.keys(catalog)).toEqual(['themes', 'images']);
  });

  it('serves a legacy catalog with no S5 field', () => {
    const { catalog } = normalize(readLegacyThemeConfig());
    expect(Object.keys(catalog).sort()).toEqual(['images', 'themes']);
    catalog.themes.forEach((served) => {
      expect(served).not.toHaveProperty('colorScheme');
      expect(served).not.toHaveProperty('branding');
      expect(served).not.toHaveProperty('celebrationPacks');
    });
  });

  it('normalizes the extended catalog and exposes no upstream path', () => {
    const { catalog, assetPaths } = normalize(readExtendedThemeConfig());
    expect(catalog).toEqual(EXPECTED_EXTENDED_CATALOG);
    expect(JSON.stringify(catalog)).not.toContain('"path"');
    expect(assetPaths.get(EXTENDED_LOGO_ASSET_ID)).toBe(
      EXTENDED_LOGO_ASSET_PATH,
    );
  });

  it('drops every S5 field when the schema version is unsupported', () => {
    const document = { ...readExtendedThemeConfig(), schemaVersion: 2 };
    const { catalog, dropped, assetPaths } = normalize(document);
    expect(Object.keys(catalog).sort()).toEqual(['images', 'themes']);
    expect(catalog.themes[1]).toEqual({
      id: 'acme-night',
      displayName: 'Acme Night',
      colors: { 'bg-layer-0': '#0C101D' },
    });
    expect(assetPaths.size).toBe(0);
    expect(dropped).toContain('schemaVersion: unsupported');
  });

  it.each([
    ['a valid revision', '2026-12-10.1', '2026-12-10.1'],
    ['a slash', 'a/b', undefined],
    ['an empty string', '', undefined],
    ['a number', 7, undefined],
  ])('handles a revision with %s', (_case, revision, expected) => {
    const { catalog } = normalize({ themes: [], revision });
    expect(catalog.revision).toBe(expected);
  });

  it.each([
    ['light', 'light'],
    ['dark', 'dark'],
    ['dim', undefined],
    [1, undefined],
  ])('handles colorScheme %j', (colorScheme, expected) => {
    const { catalog } = normalize({ themes: [theme({ colorScheme })] });
    expect(catalog.themes[0].colorScheme).toBe(expected);
  });

  it.each([
    ['a declaration break', '#000; background: url(https://x.example/a.png)'],
    ['a url()', 'url(https://x.example/a.png)'],
    ['a quote', '"red"'],
    ['a brace', 'red}'],
    ['an over-long value', `#${'0'.repeat(128)}`],
    [
      'a protocol-relative url()',
      'url(//x.example/api/themes/icon?iconName=a.png)',
    ],
    [
      'an own url() with a path after the icon name',
      'url(/api/themes/icon?iconName=a.png/../../x)',
    ],
    [
      'an own url() with a second query parameter',
      'url(/api/themes/icon?iconName=a.png&x=1)',
    ],
    [
      'an own url() with mismatched quotes',
      `url("/api/themes/icon?iconName=a.png')`,
    ],
    [
      'an own url() with a space inside',
      'url( /api/themes/icon?iconName=a.png)',
    ],
    [
      'an own url() and a foreign one',
      'url(/api/themes/icon?iconName=a.png), url(https://x.example/a.png)',
    ],
  ])('drops a colour value with %s', (_case, value) => {
    const { catalog, dropped } = normalize({
      themes: [
        theme({
          colors: {
            'bg-layer-0': value,
            'text-primary': 'rgba(22, 27, 45, 0.8)',
          },
        }),
      ],
    });
    expect(catalog.themes[0].colors).toEqual({
      'text-primary': 'rgba(22, 27, 45, 0.8)',
    });
    expect(dropped).toEqual(['themes[0].colors: 1 invalid value(s)']);
  });

  it.each([
    'color-mix(in oklch, #2D6CDF 80%, white)',
    'hsl(220 60% 40% / 0.5)',
    'transparent',
    'linear-gradient(#E7E2DBCC, #E7E2DBCC), url(/api/themes/icon?iconName=page-background.webp)',
    'url("/api/themes/icon?iconName=page_background.png")',
    "url('/api/v1/themes/assets/acme-bg-3f9a1c2b7d4e5f60')",
  ])('keeps the colour value %s', (value) => {
    const { catalog } = normalize({
      themes: [theme({ colors: { 'bg-accent': value } })],
    });
    expect(catalog.themes[0].colors).toEqual({ 'bg-accent': value });
  });

  it.each([
    ['an ID that does not match the pattern', 'Acme-Logo-3f9a1c2b7d4e5f60', {}],
    ['an ID that does not end with its hash', 'acme-logo', {}],
    [
      'an unsupported media type',
      EXTENDED_LOGO_ASSET_ID,
      { mediaType: 'text/html' },
    ],
    ['zero bytes', EXTENDED_LOGO_ASSET_ID, { bytes: 0 }],
    ['too many bytes', EXTENDED_LOGO_ASSET_ID, { bytes: 102401 }],
    ['fractional bytes', EXTENDED_LOGO_ASSET_ID, { bytes: 1.5 }],
    [
      'an uppercase hash',
      EXTENDED_LOGO_ASSET_ID,
      { sha256: EXTENDED_LOGO_SHA256.toUpperCase() },
    ],
    ['a parent segment', EXTENDED_LOGO_ASSET_ID, { path: '../config.json' }],
    ['an absolute path', EXTENDED_LOGO_ASSET_ID, { path: '/brands/logo.svg' }],
    ['an empty segment', EXTENDED_LOGO_ASSET_ID, { path: 'brands//logo.svg' }],
    [
      'a current-directory segment',
      EXTENDED_LOGO_ASSET_ID,
      { path: 'brands/./logo.svg' },
    ],
    ['a backslash', EXTENDED_LOGO_ASSET_ID, { path: 'brands\\logo.svg' }],
    ['a missing path', EXTENDED_LOGO_ASSET_ID, { path: undefined }],
  ])('drops an asset with %s', (_case, assetId, overrides) => {
    const { catalog, dropped, assetPaths } = normalize({
      themes: [],
      assets: { [assetId]: { ...LOGO_ASSET, ...overrides } },
    });
    expect(catalog).not.toHaveProperty('assets');
    expect(assetPaths.size).toBe(0);
    expect(dropped).toEqual(['assets: 1 invalid asset(s)']);
  });

  it('keeps at most THEME_MAX_ASSETS assets and reports the rest', () => {
    const suffix = EXTENDED_LOGO_ASSET_ID.slice(-16);
    const assets = Object.fromEntries(
      Array.from({ length: THEME_MAX_ASSETS + 2 }, (_, index) => [
        `asset${index}-${suffix}`,
        LOGO_ASSET,
      ]),
    );

    const { catalog, dropped, assetPaths } = normalize({ themes: [], assets });

    expect(Object.keys(catalog.assets ?? {})).toHaveLength(THEME_MAX_ASSETS);
    expect(assetPaths.size).toBe(THEME_MAX_ASSETS);
    expect(catalog.assets).toHaveProperty(`asset0-${suffix}`);
    expect(catalog.assets).not.toHaveProperty(
      `asset${THEME_MAX_ASSETS}-${suffix}`,
    );
    expect(dropped).toEqual(['assets: 2 asset(s) over the limit']);
  });

  it('keeps branding that names registered assets and drops the rest', () => {
    const { catalog, dropped } = normalize({
      themes: [
        theme({
          branding: {
            logoAssetId: EXTENDED_LOGO_ASSET_ID,
            faviconAssetId: 'missing-0000000000000000',
            extra: 'x',
          },
        }),
        theme({
          id: 'dark',
          branding: { logoAssetId: 'missing-0000000000000000' },
        }),
      ],
      assets: { [EXTENDED_LOGO_ASSET_ID]: LOGO_ASSET },
    });
    expect(catalog.themes[0].branding).toEqual({
      logoAssetId: EXTENDED_LOGO_ASSET_ID,
    });
    expect(catalog.themes[1]).not.toHaveProperty('branding');
    expect(dropped).toEqual([
      'themes[0].branding.faviconAssetId: unknown asset',
      'themes[0].branding: 1 unknown key(s)',
      'themes[1].branding.logoAssetId: unknown asset',
    ]);
  });

  it.each([
    [
      'a malformed version',
      { 'new-year': { packId: 'new-year-default', version: '1.5' } },
    ],
    [
      'a pre-release version',
      { 'new-year': { packId: 'new-year-default', version: '1.5.1-rc.1' } },
    ],
    [
      'an uppercase event',
      { 'New-Year': { packId: 'new-year-default', version: '1.5.1' } },
    ],
    ['an uppercase pack', { 'new-year': { packId: 'New', version: '1.5.1' } }],
    [
      'a long pack ID',
      { 'new-year': { packId: `a${'b'.repeat(64)}`, version: '1.5.1' } },
    ],
    ['a non-object reference', { 'new-year': 'new-year-default@1.5.1' }],
  ])('drops a pack binding with %s', (_case, celebrationPacks) => {
    const { catalog, dropped } = normalize({
      themes: [theme({ celebrationPacks })],
    });
    expect(catalog.themes[0]).not.toHaveProperty('celebrationPacks');
    expect(dropped).toEqual([
      'themes[0].celebrationPacks: 1 invalid binding(s)',
    ]);
  });

  it('keeps a binding to a pack the BFF cannot check', () => {
    const { catalog } = normalize({
      themes: [
        theme({
          celebrationPacks: {
            'new-year': { packId: 'acme-new-year', version: '1.0.0' },
          },
        }),
      ],
    });
    expect(catalog.themes[0].celebrationPacks).toEqual({
      'new-year': { packId: 'acme-new-year', version: '1.0.0' },
    });
  });

  it('keeps at most 16 pack bindings', () => {
    const celebrationPacks = Object.fromEntries(
      Array.from({ length: 17 }, (_, index) => [
        `event-${index}`,
        { packId: 'pack', version: '1.0.0' },
      ]),
    );
    const { catalog, dropped } = normalize({
      themes: [theme({ celebrationPacks })],
    });
    expect(Object.keys(catalog.themes[0].celebrationPacks ?? {})).toHaveLength(
      16,
    );
    expect(dropped).toEqual([
      'themes[0].celebrationPacks: 1 invalid binding(s)',
    ]);
  });

  it.each([
    ['a served theme', 'dark', 'dark'],
    ['an unknown theme', 'acme-night', undefined],
    ['a theme that was dropped', 'broken', undefined],
    ['a non-string', 3, undefined],
  ])('handles defaultThemeId naming %s', (_case, defaultThemeId, expected) => {
    const { catalog } = normalize({
      themes: [theme(), theme({ id: 'dark' }), { id: 'broken' }],
      defaultThemeId,
    });
    expect(catalog.defaultThemeId).toBe(expected);
  });

  it.each([
    ['a custom pair', { light: 'acme-day', dark: 'acme-night' }, true],
    ['a half-valid pair', { light: 'acme-day', dark: 'missing' }, false],
    ['the same theme twice', { light: 'acme-day', dark: 'acme-day' }, false],
    [
      'a dark theme in the light slot',
      { light: 'acme-night', dark: 'acme-day' },
      false,
    ],
    ['a non-object', 'acme-day', false],
  ])('handles systemThemeIds with %s', (_case, systemThemeIds, isKept) => {
    const { catalog, dropped } = normalize({
      themes: [
        theme({ id: 'acme-day', colorScheme: 'light' }),
        theme({ id: 'acme-night', colorScheme: 'dark' }),
      ],
      systemThemeIds,
    });
    if (isKept) {
      expect(catalog.systemThemeIds).toEqual(systemThemeIds);
    } else {
      expect(catalog).not.toHaveProperty('systemThemeIds');
      expect(dropped).toEqual(['systemThemeIds: not a valid light/dark pair']);
    }
  });

  it.each([
    [
      'a missing id',
      { displayName: 'No id', colors: {} },
      'themes[1]: missing id',
    ],
    ['an empty id', theme({ id: '' }), 'themes[1]: missing id'],
    [
      'a missing displayName',
      { id: 'dark', colors: {} },
      'themes[1]: missing displayName',
    ],
    ['a non-object entry', 'dark', 'themes[1]: not an object'],
  ])('drops a theme with %s and serves the rest', (_case, broken, label) => {
    const { catalog, dropped } = normalize({ themes: [theme(), broken] });
    expect(catalog.themes).toEqual([theme()]);
    expect(dropped).toEqual([label]);
  });

  it('keeps only the first of two themes with the same id', () => {
    const { catalog, dropped } = normalize({
      themes: [
        theme({ id: 'dark', displayName: 'First' }),
        theme({ id: 'dark', displayName: 'Second' }),
      ],
    });
    expect(catalog.themes).toEqual([
      theme({ id: 'dark', displayName: 'First' }),
    ]);
    expect(dropped).toEqual(['themes[1]: duplicate id']);
  });

  it('drops non-string color values', () => {
    const { catalog, dropped } = normalize({
      themes: [theme({ colors: { 'bg-layer-0': '#FFF', 'text-primary': 12 } })],
    });
    expect(catalog.themes[0].colors).toEqual({ 'bg-layer-0': '#FFF' });
    expect(dropped).toEqual(['themes[0].colors: 1 non-string value(s)']);
  });

  it.each([
    ['not an object', 'red', ['themes[0].colors: not an object']],
    ['missing', undefined, []],
  ])('uses empty colors when colors is %s', (_case, colors, labels) => {
    const { catalog, dropped } = normalize({ themes: [theme({ colors })] });
    expect(catalog.themes[0].colors).toEqual({});
    expect(dropped).toEqual(labels);
  });

  it.each([42, ''])('drops a non-string or empty appLogo (%j)', (appLogo) => {
    const { catalog, dropped } = normalize({
      themes: [theme({ 'app-logo': appLogo })],
    });
    expect(catalog.themes[0]).not.toHaveProperty('appLogo');
    expect(dropped).toEqual(['themes[0].app-logo: not a string']);
  });

  it.each([42, ''])('drops a non-string or empty image value (%j)', (value) => {
    const { catalog, dropped } = normalize({
      themes: [],
      images: { 'chat-favicon': value, favicon: 'favicon.png' },
    });
    expect(catalog.images).toEqual({ favicon: 'favicon.png' });
    expect(dropped).toEqual(['images.chat-favicon: not a string']);
  });

  it.each([
    ['missing', undefined, []],
    ['not an object', ['logo.svg'], ['images: not an object']],
  ])('uses empty images when images is %s', (_case, images, labels) => {
    const { catalog, dropped } = normalize({ themes: [], images });
    expect(catalog.images).toEqual({});
    expect(dropped).toEqual(labels);
  });

  it('serves an empty theme list', () => {
    expect(normalize({ themes: [], images: {} }).catalog).toEqual({
      themes: [],
      images: {},
    });
  });

  it.each([
    ['an array', []],
    ['null', null],
    ['a string', 'config'],
  ])('fails with RootNotObject when the document is %s', (_case, document) => {
    expect(normalizeThemeCatalog(document)).toEqual({
      ok: false,
      failure: ThemeCatalogNormalizationFailure.RootNotObject,
    });
  });

  it.each([
    ['an object', {}],
    ['missing', undefined],
  ])('fails with ThemesNotArray when themes is %s', (_case, themes) => {
    expect(normalizeThemeCatalog({ themes, images: {} })).toEqual({
      ok: false,
      failure: ThemeCatalogNormalizationFailure.ThemesNotArray,
    });
  });

  it.each([
    ['legacy', readLegacyThemeConfig],
    ['extended', readExtendedThemeConfig],
  ])('never writes to its %s input', (_case, read) => {
    const document = read();
    const snapshot = structuredClone(document);
    deepFreeze(document);

    expect(() => normalizeThemeCatalog(document)).not.toThrow();
    expect(document).toEqual(snapshot);
  });

  it('returns objects that do not alias the input', () => {
    const document = readLegacyThemeConfig();
    const { catalog } = normalize(document);
    const [first] = document.themes as { colors: object }[];

    expect(catalog.themes[0].colors).not.toBe(first.colors);
  });

  it('labels dropped entries without upstream values', () => {
    const { dropped } = normalize({
      themes: [
        theme({
          id: 'evil\nid',
          colors: { 'evil\ntoken': 1, other: 'evil;' },
          colorScheme: 'evil',
          branding: { logoAssetId: 'evil', evilKey: 'x' },
          celebrationPacks: { evil: { packId: 'evil', version: 'evil' } },
        }),
        theme({ id: 'evil\nid' }),
      ],
      images: { 'chat-favicon': 1 },
      assets: { evil: { path: 'evil' } },
      defaultThemeId: 'evil',
      systemThemeIds: { light: 'evil', dark: 'evil' },
      revision: 'evil/evil',
    });
    expect(dropped.join(' ')).not.toContain('evil');
  });
});
