import { describe, expect, it } from 'vitest';
import { normalizeThemeCatalog } from '../theme-catalog.normalizer';
import { ThemeCatalogNormalizationFailure } from '../types/theme-catalog';
import {
  EXPECTED_LEGACY_CATALOG,
  deepFreeze,
  readLegacyThemeConfig,
} from './theme-catalog.fixtures';

const theme = (overrides: Record<string, unknown> = {}) => ({
  id: 'light',
  displayName: 'Light',
  colors: {},
  ...overrides,
});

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

  it.each(['topicColors', 'authColors', 'colorScheme', 'branding'])(
    'drops themes[].%s',
    (key) => {
      const { catalog } = normalize({
        themes: [theme({ [key]: { anything: 'value' } })],
      });
      expect(catalog.themes[0]).toEqual(theme());
    },
  );

  it('drops every top-level field except themes and images', () => {
    const { catalog } = normalize({
      themes: [],
      images: {},
      schemaVersion: 1,
      revision: '2026-10-01.1',
      defaultThemeId: 'light',
      systemThemeIds: { light: 'light', dark: 'dark' },
      assets: {},
    });
    expect(Object.keys(catalog)).toEqual(['themes', 'images']);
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

  it('never writes to its input', () => {
    const document = readLegacyThemeConfig();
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
        theme({ id: 'evil\nid', colors: { 'evil\ntoken': 1 } }),
        theme({ id: 'evil\nid' }),
      ],
      images: { 'chat-favicon': 1 },
    });
    expect(dropped.join(' ')).not.toContain('evil');
  });
});
