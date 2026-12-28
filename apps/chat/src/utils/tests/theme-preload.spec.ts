import { readFileSync } from 'fs';
import { join } from 'path';
import type {
  ThemeCatalogDto,
  ThemeCatalogThemeDto,
} from '@epam/ai-dial-chat-api-client';
import { ColorScheme } from '@epam/ai-dial-chat-hooks/utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StorageKey } from '../../types/storage-key';
import { ThemeId } from '../../types/theme-id';
import {
  buildThemePreloadCache,
  clearPreloadedThemeColors,
  readPreloadedTheme,
  resolveInitialThemeId,
  THEME_PRELOAD_ATTRIBUTE,
  THEME_PRELOAD_CACHE_VERSION,
  THEME_PRELOAD_SCHEME_ATTRIBUTE,
  THEME_PRELOAD_THEME_ATTRIBUTE,
} from '../theme-preload';
import {
  getSystemThemePair,
  resolveColorScheme,
  resolveSelectedThemeId,
  resolveThemeId,
  resolveThemePalette,
} from '../theme-resolution';

const PRELOAD_SCRIPT = readFileSync(
  join(__dirname, '../../../public/theme-init.js'),
  'utf-8',
);

const runPreloadScript = () => new Function(PRELOAD_SCRIPT)();

const LIGHT_COLORS = { 'bg-layer-0': '#ffffff', 'text-primary': '#141a23' };
const DARK_COLORS = { 'bg-layer-0': '#000000', 'text-primary': '#f3f4f6' };

const theme = (
  id: string,
  colors: Record<string, string>,
  colorScheme?: ColorScheme,
): ThemeCatalogThemeDto => ({ id, displayName: id, colors, colorScheme });

const LEGACY_CATALOG: ThemeCatalogDto = {
  themes: [theme('light', LIGHT_COLORS), theme('dark', DARK_COLORS)],
  images: {},
};

const ACME_CATALOG: ThemeCatalogDto = {
  defaultThemeId: 'acme-night',
  systemThemeIds: { light: 'acme-day', dark: 'acme-night' },
  themes: [
    theme('acme-day', { 'bg-layer-0': '#fafafa' }, ColorScheme.Light),
    theme('acme-night', { 'bg-layer-0': '#0b0b14' }, ColorScheme.Dark),
  ],
  images: {},
};

const NO_PAIR_CATALOG: ThemeCatalogDto = {
  themes: [
    theme('light', LIGHT_COLORS),
    theme('contoso-night', { 'bg-layer-0': '#101010' }, ColorScheme.Dark),
  ],
  images: {},
};

const NO_LIGHT_CATALOG: ThemeCatalogDto = {
  themes: [theme('acme-night', { 'bg-layer-0': '#0b0b14' }, ColorScheme.Dark)],
  images: {},
};

const SPARSE_CATALOG: ThemeCatalogDto = {
  themes: [
    theme('light', LIGHT_COLORS),
    theme('dark', DARK_COLORS, ColorScheme.Dark),
    theme('acme-night', { 'bg-accent-primary': '#2D6CDF' }, ColorScheme.Dark),
  ],
  images: {},
};

const writeCache = (cache: unknown) =>
  window.localStorage.setItem(StorageKey.ThemeColors, JSON.stringify(cache));

const writeCacheFor = (catalog: ThemeCatalogDto) =>
  writeCache(buildThemePreloadCache(catalog));

const stubPrefersDark = (matches: boolean) =>
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches })),
  );

describe('theme-init.js', () => {
  const root = document.documentElement;

  /** The custom properties the script wrote, by token name. */
  const paintedColors = (): Record<string, string> =>
    Object.fromEntries(
      (root.getAttribute(THEME_PRELOAD_ATTRIBUTE) ?? '')
        .split(' ')
        .filter(Boolean)
        .map((property) => [
          property.slice(2),
          root.style.getPropertyValue(property),
        ]),
    );

  const expectNothingPainted = () => {
    expect(root.getAttribute('style')).toBeNull();
    expect(root.hasAttribute(THEME_PRELOAD_ATTRIBUTE)).toBe(false);
    expect(root.hasAttribute(THEME_PRELOAD_THEME_ATTRIBUTE)).toBe(false);
    expect(root.hasAttribute(THEME_PRELOAD_SCHEME_ATTRIBUTE)).toBe(false);
  };

  beforeEach(() => {
    window.localStorage.clear();
    root.removeAttribute('style');
    root.removeAttribute(THEME_PRELOAD_ATTRIBUTE);
    root.removeAttribute(THEME_PRELOAD_THEME_ATTRIBUTE);
    root.removeAttribute(THEME_PRELOAD_SCHEME_ATTRIBUTE);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reads the same storage keys, version and markers the app uses', () => {
    expect(PRELOAD_SCRIPT).toContain(`getItem('${StorageKey.Theme}')`);
    expect(PRELOAD_SCRIPT).toContain(`getItem('${StorageKey.ThemeColors}')`);
    expect(PRELOAD_SCRIPT).toContain(
      `cache.version !== ${THEME_PRELOAD_CACHE_VERSION}`,
    );
    expect(PRELOAD_SCRIPT).toContain(`'${THEME_PRELOAD_ATTRIBUTE}'`);
    expect(PRELOAD_SCRIPT).toContain(`'${THEME_PRELOAD_THEME_ATTRIBUTE}'`);
    expect(PRELOAD_SCRIPT).toContain(`'${THEME_PRELOAD_SCHEME_ATTRIBUTE}'`);
  });

  describe('with a version-2 cache', () => {
    it('paints a stored custom theme with its scheme and marks it', () => {
      window.localStorage.setItem(StorageKey.Theme, 'acme-night');
      writeCacheFor(ACME_CATALOG);

      runPreloadScript();

      expect(paintedColors()).toEqual({ 'bg-layer-0': '#0b0b14' });
      expect(root.style.colorScheme).toBe('dark');
      expect(root.getAttribute(THEME_PRELOAD_THEME_ATTRIBUTE)).toBe(
        'acme-night',
      );
      expect(root.getAttribute(THEME_PRELOAD_SCHEME_ATTRIBUTE)).toBe('dark');
    });

    it('paints the custom default when nothing is stored', () => {
      writeCacheFor({ ...ACME_CATALOG, defaultThemeId: 'acme-night' });

      runPreloadScript();

      expect(root.getAttribute(THEME_PRELOAD_THEME_ATTRIBUTE)).toBe(
        'acme-night',
      );
      expect(paintedColors()).toEqual({ 'bg-layer-0': '#0b0b14' });
    });

    it.each([
      [true, 'acme-night', 'dark', '#0b0b14'],
      [false, 'acme-day', 'light', '#fafafa'],
    ])(
      'follows a custom system pair when the OS prefers dark: %s',
      (prefersDark, themeId, scheme, background) => {
        stubPrefersDark(prefersDark);
        window.localStorage.setItem(StorageKey.Theme, ThemeId.System);
        writeCacheFor(ACME_CATALOG);

        runPreloadScript();

        expect(root.getAttribute(THEME_PRELOAD_THEME_ATTRIBUTE)).toBe(themeId);
        expect(root.style.colorScheme).toBe(scheme);
        expect(root.style.getPropertyValue('--bg-layer-0')).toBe(background);
      },
    );

    it('paints the fallback for system when the cache has no pair', () => {
      stubPrefersDark(true);
      window.localStorage.setItem(StorageKey.Theme, ThemeId.System);
      writeCacheFor(NO_PAIR_CATALOG);

      runPreloadScript();

      expect(root.getAttribute(THEME_PRELOAD_THEME_ATTRIBUTE)).toBe('light');
      expect(paintedColors()).toEqual(LIGHT_COLORS);
      expect(root.style.colorScheme).toBe('light');
    });

    it('paints the fallback for a stored theme the cache does not serve', () => {
      window.localStorage.setItem(StorageKey.Theme, 'contoso-night');
      writeCacheFor(ACME_CATALOG);

      runPreloadScript();

      expect(root.getAttribute(THEME_PRELOAD_THEME_ATTRIBUTE)).toBe(
        'acme-night',
      );
    });

    it('paints nothing when the fallback theme is not cached', () => {
      writeCacheFor(NO_LIGHT_CATALOG);

      runPreloadScript();

      expectNothingPainted();
    });

    it('never resolves a stored value through an inherited property', () => {
      window.localStorage.setItem(StorageKey.Theme, 'constructor');
      writeCacheFor(LEGACY_CATALOG);

      runPreloadScript();

      expect(root.getAttribute(THEME_PRELOAD_THEME_ATTRIBUTE)).toBe('light');
    });

    it('writes palette values unchanged', () => {
      const value = 'color-mix(in oklch, #2D6CDF 80%, white)';
      window.localStorage.setItem(StorageKey.Theme, 'acme-night');
      writeCacheFor({
        ...ACME_CATALOG,
        themes: [
          theme('acme-night', { 'bg-accent-primary': value }, ColorScheme.Dark),
        ],
      });

      runPreloadScript();

      expect(root.style.getPropertyValue('--bg-accent-primary')).toBe(value);
    });
  });

  describe('with cache data of any other format', () => {
    it('paints nothing for the unversioned map earlier builds wrote', () => {
      window.localStorage.setItem(StorageKey.Theme, ThemeId.Dark);
      writeCache({ light: LIGHT_COLORS, dark: DARK_COLORS });

      runPreloadScript();

      expectNothingPainted();
    });

    it('paints nothing for an unknown version', () => {
      window.localStorage.setItem(StorageKey.Theme, ThemeId.Dark);
      writeCache({ ...buildThemePreloadCache(LEGACY_CATALOG), version: 3 });

      runPreloadScript();

      expectNothingPainted();
    });

    it('leaves the page untouched when the cache is missing or malformed', () => {
      window.localStorage.setItem(StorageKey.Theme, ThemeId.Dark);
      runPreloadScript();
      window.localStorage.setItem(StorageKey.ThemeColors, '{not json');
      runPreloadScript();

      expectNothingPainted();
    });

    it('throws nothing when storage is blocked', () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('SecurityError');
      });

      expect(runPreloadScript).not.toThrow();
      expectNothingPainted();
    });
  });

  /*
   * The script restates the order of `resolveSelectedThemeId` and
   * `resolveThemeId`; this table fails on any divergence from them.
   */
  describe('parity with post-load resolution', () => {
    const CATALOGS: [string, ThemeCatalogDto][] = [
      ['legacy light and dark', LEGACY_CATALOG],
      ['custom default and pair', ACME_CATALOG],
      ['no system pair', NO_PAIR_CATALOG],
      ['no light and no default', NO_LIGHT_CATALOG],
      ['sparse theme over the dark base', SPARSE_CATALOG],
    ];
    const OS_SCHEMES = [ColorScheme.Light, ColorScheme.Dark];
    const cases = CATALOGS.flatMap(([name, catalog]) => {
      const servedId = catalog.themes[catalog.themes.length - 1].id;
      const storedValues = [null, ThemeId.System, servedId, 'light', 'ghost'];
      return storedValues.flatMap((stored) =>
        OS_SCHEMES.map((os) => [name, stored, os, catalog] as const),
      );
    });

    it.each(cases)(
      '%s, stored %s, OS %s: paints what the catalog applies',
      (_name, stored, os, catalog) => {
        stubPrefersDark(os === ColorScheme.Dark);
        if (stored != null) {
          window.localStorage.setItem(StorageKey.Theme, stored);
        }
        writeCacheFor(catalog);

        runPreloadScript();

        const pair = getSystemThemePair(catalog);
        const themeId = resolveThemeId(
          resolveSelectedThemeId(stored, catalog, pair),
          pair,
          os,
        );
        const palette = resolveThemePalette(themeId, catalog, pair);
        if (palette === undefined) {
          expectNothingPainted();
          return;
        }
        expect(paintedColors()).toEqual(palette);
        expect(root.style.colorScheme).toBe(
          resolveColorScheme(themeId, catalog, pair),
        );
        expect(root.getAttribute(THEME_PRELOAD_THEME_ATTRIBUTE)).toBe(themeId);
      },
    );
  });
});

describe('buildThemePreloadCache', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  it('records a legacy catalog with the built-in rules', () => {
    expect(buildThemePreloadCache(LEGACY_CATALOG)).toEqual({
      version: THEME_PRELOAD_CACHE_VERSION,
      fallbackThemeId: 'light',
      systemThemeIds: { light: 'light', dark: 'dark' },
      themes: {
        light: { colorScheme: ColorScheme.Light, colors: LIGHT_COLORS },
        dark: { colorScheme: ColorScheme.Dark, colors: DARK_COLORS },
      },
    });
  });

  it('records the custom default, pair and declared schemes', () => {
    const cache = buildThemePreloadCache(ACME_CATALOG);

    expect(cache.fallbackThemeId).toBe('acme-night');
    expect(cache.systemThemeIds).toEqual({
      light: 'acme-day',
      dark: 'acme-night',
    });
    expect(cache.themes['acme-day'].colorScheme).toBe(ColorScheme.Light);
    expect(cache.themes['acme-night'].colorScheme).toBe(ColorScheme.Dark);
  });

  it('records no pair when the catalog offers no system option', () => {
    expect(buildThemePreloadCache(NO_PAIR_CATALOG).systemThemeIds).toBeNull();
  });

  it('records the composed palette of a sparse theme', () => {
    expect(buildThemePreloadCache(SPARSE_CATALOG).themes['acme-night']).toEqual(
      {
        colorScheme: ColorScheme.Dark,
        colors: { ...DARK_COLORS, 'bg-accent-primary': '#2D6CDF' },
      },
    );
  });

  it('keeps palette values byte for byte', () => {
    const value = 'color-mix(in oklch, #2D6CDF 80%, white)';
    const cache = buildThemePreloadCache({
      themes: [theme('acme', { 'bg-accent-primary': value })],
      images: {},
    });

    expect(cache.themes.acme.colors['bg-accent-primary']).toBe(value);
  });
});

describe('clearPreloadedThemeColors', () => {
  it('removes every listed property and the attribute', () => {
    const element = document.createElement('div');
    element.style.setProperty('--a', 'red');
    element.style.setProperty('--b', 'blue');
    element.style.setProperty('--kept', 'green');
    element.setAttribute(THEME_PRELOAD_ATTRIBUTE, '--a --b');

    clearPreloadedThemeColors(element);

    expect(element.style.getPropertyValue('--a')).toBe('');
    expect(element.style.getPropertyValue('--b')).toBe('');
    expect(element.style.getPropertyValue('--kept')).toBe('green');
    expect(element.hasAttribute(THEME_PRELOAD_ATTRIBUTE)).toBe(false);
  });

  it('removes the theme and scheme markers', () => {
    const element = document.createElement('div');
    element.setAttribute(THEME_PRELOAD_THEME_ATTRIBUTE, 'acme-night');
    element.setAttribute(THEME_PRELOAD_SCHEME_ATTRIBUTE, 'dark');

    clearPreloadedThemeColors(element);

    expect(element.hasAttribute(THEME_PRELOAD_THEME_ATTRIBUTE)).toBe(false);
    expect(element.hasAttribute(THEME_PRELOAD_SCHEME_ATTRIBUTE)).toBe(false);
  });
});

describe('readPreloadedTheme', () => {
  const markedElement = (themeId?: string, scheme?: string) => {
    const element = document.createElement('div');
    if (themeId) element.setAttribute(THEME_PRELOAD_THEME_ATTRIBUTE, themeId);
    if (scheme) element.setAttribute(THEME_PRELOAD_SCHEME_ATTRIBUTE, scheme);
    return element;
  };

  it('returns the painted theme and scheme', () => {
    expect(readPreloadedTheme(markedElement('acme-night', 'dark'))).toEqual({
      themeId: 'acme-night',
      colorScheme: ColorScheme.Dark,
    });
  });

  it('returns null when nothing was painted', () => {
    expect(readPreloadedTheme(markedElement(undefined, 'dark'))).toBeNull();
  });

  it('drops a scheme that is not a colour scheme', () => {
    expect(readPreloadedTheme(markedElement('acme-night', 'sepia'))).toEqual({
      themeId: 'acme-night',
    });
  });
});

describe('resolveInitialThemeId', () => {
  const getOsTheme = () => ThemeId.Dark;

  it('returns light when nothing is stored', () => {
    expect(resolveInitialThemeId(null, getOsTheme)).toBe(ThemeId.Light);
  });

  it('resolves system against the OS', () => {
    expect(resolveInitialThemeId(ThemeId.System, getOsTheme)).toBe(
      ThemeId.Dark,
    );
  });

  it('returns a stored custom id as is', () => {
    expect(resolveInitialThemeId('contoso-night', getOsTheme)).toBe(
      'contoso-night',
    );
  });
});
