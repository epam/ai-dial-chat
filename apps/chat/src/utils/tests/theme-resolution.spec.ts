import type {
  ThemeCatalogDto,
  ThemeCatalogThemeDto,
} from '@epam/ai-dial-chat-api-client';
import { ColorScheme } from '@epam/ai-dial-chat-hooks/utils';
import { describe, expect, it } from 'vitest';
import {
  getSystemThemePair,
  resolveBaseTheme,
  resolveColorScheme,
  resolveSelectedThemeId,
  resolveThemeBranding,
  resolveThemeId,
} from '../theme-resolution';

const theme = (
  id: string,
  overrides: Partial<ThemeCatalogThemeDto> = {},
): ThemeCatalogThemeDto => ({ id, displayName: id, colors: {}, ...overrides });

const catalog = (
  themes: ThemeCatalogThemeDto[],
  overrides: Partial<ThemeCatalogDto> = {},
): ThemeCatalogDto => ({ themes, images: {}, ...overrides });

const LEGACY = catalog([theme('light'), theme('dark')]);
const CUSTOM_PAIR = catalog(
  [
    theme('light'),
    theme('acme-day', { colorScheme: 'light' }),
    theme('acme-night', { colorScheme: 'dark' }),
  ],
  { systemThemeIds: { light: 'acme-day', dark: 'acme-night' } },
);
const NO_PAIR = catalog([theme('light'), theme('contoso-night')]);

describe('getSystemThemePair', () => {
  it.each([
    ['no catalog', null, null],
    ['light and dark', LEGACY, { light: 'light', dark: 'dark' }],
    ['systemThemeIds', CUSTOM_PAIR, { light: 'acme-day', dark: 'acme-night' }],
    ['only one of light/dark', NO_PAIR, null],
  ])('returns the pair for %s', (_case, input, expected) => {
    expect(getSystemThemePair(input)).toEqual(expected);
  });
});

describe('resolveSelectedThemeId', () => {
  it.each([
    ['a served stored ID', 'dark', LEGACY, 'dark'],
    ['a stored custom ID', 'acme-night', CUSTOM_PAIR, 'acme-night'],
    ['an unserved stored ID', 'contoso-night', LEGACY, 'light'],
    ['nothing stored', null, LEGACY, 'light'],
    ['system with a legacy pair', 'system', LEGACY, 'system'],
    ['system with a custom pair', 'system', CUSTOM_PAIR, 'system'],
    ['system without a pair', 'system', NO_PAIR, 'light'],
    [
      'nothing stored and a default',
      null,
      catalog([theme('light'), theme('acme-night')], {
        defaultThemeId: 'acme-night',
      }),
      'acme-night',
    ],
    [
      'a stored ID and a default',
      'light',
      catalog([theme('light'), theme('acme-night')], {
        defaultThemeId: 'acme-night',
      }),
      'light',
    ],
    [
      'an unserved stored ID and a default',
      'gone',
      catalog([theme('light'), theme('acme-night')], {
        defaultThemeId: 'acme-night',
      }),
      'acme-night',
    ],
    ['an empty catalog', null, catalog([]), 'light'],
  ])('resolves %s', (_case, stored, input, expected) => {
    expect(
      resolveSelectedThemeId(stored, input, getSystemThemePair(input)),
    ).toBe(expected);
  });
});

describe('resolveThemeId', () => {
  it.each([
    [
      'system, OS dark, legacy pair',
      'system',
      LEGACY,
      ColorScheme.Dark,
      'dark',
    ],
    [
      'system, OS light, legacy pair',
      'system',
      LEGACY,
      ColorScheme.Light,
      'light',
    ],
    [
      'system, OS dark, custom pair',
      'system',
      CUSTOM_PAIR,
      ColorScheme.Dark,
      'acme-night',
    ],
    [
      'system, OS light, custom pair',
      'system',
      CUSTOM_PAIR,
      ColorScheme.Light,
      'acme-day',
    ],
    [
      'a concrete ID',
      'acme-night',
      CUSTOM_PAIR,
      ColorScheme.Light,
      'acme-night',
    ],
  ])('resolves %s', (_case, selected, input, os, expected) => {
    expect(resolveThemeId(selected, getSystemThemePair(input), os)).toBe(
      expected,
    );
  });
});

describe('resolveColorScheme', () => {
  it.each([
    ['an arbitrary dark ID', 'acme-night', CUSTOM_PAIR, ColorScheme.Dark],
    [
      'a declared light custom theme',
      'acme-day',
      CUSTOM_PAIR,
      ColorScheme.Light,
    ],
    ['the legacy dark ID', 'dark', LEGACY, ColorScheme.Dark],
    ['the legacy light ID', 'light', LEGACY, ColorScheme.Light],
    ['an undeclared custom ID', 'contoso-night', NO_PAIR, ColorScheme.Light],
    [
      'the undeclared dark member of a custom pair',
      'acme-night',
      catalog([theme('acme-day'), theme('acme-night')], {
        systemThemeIds: { light: 'acme-day', dark: 'acme-night' },
      }),
      ColorScheme.Dark,
    ],
    [
      'a declared scheme overriding the ID',
      'dark',
      catalog([theme('dark', { colorScheme: 'light' })]),
      ColorScheme.Light,
    ],
    ['no catalog and the ID dark', 'dark', null, ColorScheme.Dark],
    ['no catalog and a custom ID', 'acme-night', null, ColorScheme.Light],
  ])('resolves %s', (_case, themeId, input, expected) => {
    expect(resolveColorScheme(themeId, input, getSystemThemePair(input))).toBe(
      expected,
    );
  });
});

describe('resolveBaseTheme', () => {
  it.each([
    [
      'a custom dark theme over the legacy pair',
      'acme-night',
      ColorScheme.Dark,
      catalog([
        theme('light'),
        theme('dark'),
        theme('acme-night', { colorScheme: 'dark' }),
      ]),
      'dark',
    ],
    [
      'a custom dark theme over a custom pair',
      'contoso-night',
      ColorScheme.Dark,
      catalog(
        [theme('acme-day'), theme('acme-night'), theme('contoso-night')],
        {
          systemThemeIds: { light: 'acme-day', dark: 'acme-night' },
        },
      ),
      'acme-night',
    ],
    ['the base theme itself', 'dark', ColorScheme.Dark, LEGACY, undefined],
    [
      'no matching base served',
      'acme-night',
      ColorScheme.Dark,
      catalog([theme('acme-night', { colorScheme: 'dark' })]),
      undefined,
    ],
    [
      'a light custom theme without a pair',
      'contoso-day',
      ColorScheme.Light,
      catalog([theme('light'), theme('contoso-day')]),
      'light',
    ],
  ])('returns the base for %s', (_case, themeId, scheme, input, expected) => {
    expect(
      resolveBaseTheme(themeId, scheme, input, getSystemThemePair(input))?.id,
    ).toBe(expected);
  });
});

describe('resolveThemeBranding', () => {
  const ASSET = 'acme-logo-3f9a1c2b7d4e5f60';
  const FAVICON_ASSET = 'acme-favicon-0b1c2d3e4f5a6b7c';
  const WELCOME_ASSET = 'acme-welcome-8e2d4a6c0f1b3957';
  const IMAGES = {
    chatLogoLight: 'logo-light.svg',
    chatLogoDark: 'logo-dark.svg',
    chatFavicon: 'favicon.png',
    chatWelcomeIcon: 'welcome.svg',
  };
  const ASSETS = {
    [ASSET]: { mediaType: 'image/svg+xml', bytes: 10, sha256: 'a'.repeat(64) },
    [FAVICON_ASSET]: {
      mediaType: 'image/svg+xml',
      bytes: 10,
      sha256: 'b'.repeat(64),
    },
    [WELCOME_ASSET]: {
      mediaType: 'image/png',
      bytes: 10,
      sha256: 'c'.repeat(64),
    },
  } as const;
  const icon = (name: string) => `/api/themes/icon?iconName=${name}`;
  const asset = (id: string) => `/api/v1/themes/assets/${id}`;

  it('uses the theme branding over the global images', () => {
    expect(
      resolveThemeBranding(
        'acme-night',
        ColorScheme.Dark,
        catalog(
          [
            theme('acme-night', {
              colorScheme: 'dark',
              branding: {
                logoAssetId: ASSET,
                faviconAssetId: FAVICON_ASSET,
                welcomeIconAssetId: WELCOME_ASSET,
              },
            }),
          ],
          { images: IMAGES, assets: ASSETS },
        ),
      ),
    ).toEqual({
      logoUrl: asset(ASSET),
      faviconUrl: asset(FAVICON_ASSET),
      faviconType: 'image/svg+xml',
      welcomeIconUrl: asset(WELCOME_ASSET),
    });
  });

  it.each([
    ['a dark scheme', ColorScheme.Dark, icon('logo-dark.svg')],
    ['a light scheme', ColorScheme.Light, icon('logo-light.svg')],
  ])('falls back to the scheme logo for %s', (_case, scheme, expected) => {
    const result = resolveThemeBranding(
      'acme-night',
      scheme,
      catalog([theme('acme-night')], { images: IMAGES }),
    );

    expect(result).toEqual({
      logoUrl: expected,
      faviconUrl: icon('favicon.png'),
      faviconType: 'image/png',
      welcomeIconUrl: icon('welcome.svg'),
    });
  });

  it('shows no logo for a dark scheme without a dark logo', () => {
    expect(
      resolveThemeBranding(
        'acme-night',
        ColorScheme.Dark,
        catalog([theme('acme-night')], {
          images: { chatLogoLight: 'logo-light.svg' },
        }),
      ),
    ).toEqual({
      logoUrl: undefined,
      faviconUrl: undefined,
      faviconType: undefined,
      welcomeIconUrl: undefined,
    });
  });

  it('returns no branding without a catalog', () => {
    expect(resolveThemeBranding('light', ColorScheme.Light, null)).toEqual({});
  });
});
