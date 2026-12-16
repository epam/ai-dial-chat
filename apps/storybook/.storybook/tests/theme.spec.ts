import { ColorScheme } from '@epam/ai-dial-chat-hooks/utils';
import type { Decorator, StoryContext } from '@storybook/react-vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Direction,
  loadPreviewFonts,
  loadThemeTokens,
  withDirection,
  withTheme,
} from '../decorators';
import { applyStorybookTheme } from '../theme/apply-theme';
import {
  loadDarkTheme,
  resetDarkThemeCache,
  THEME_COLORS_URL_VARIABLE,
} from '../theme/load-dark-theme';

const URL = 'https://themes.example.test/themes';
const DARK_COLORS = { 'bg-layer-3': '#111111', 'text-primary': '#eeeeee' };

const respondWith = (body: unknown, init?: { ok?: boolean; status?: number }) =>
  vi.fn().mockResolvedValue({
    ok: init?.ok ?? true,
    status: init?.status ?? 200,
    json: () => Promise.resolve(body),
  });

describe('loadDarkTheme', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    resetDarkThemeCache();
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reads a bare array and matches by id', async () => {
    vi.stubGlobal(
      'fetch',
      respondWith([
        { id: 'light', colors: { a: '1' } },
        { id: 'dark', colors: DARK_COLORS },
      ]),
    );

    await expect(loadDarkTheme(URL)).resolves.toEqual(DARK_COLORS);
    expect(warn).not.toHaveBeenCalled();
  });

  it('reads { themes } and matches by displayName, case-insensitively', async () => {
    vi.stubGlobal(
      'fetch',
      respondWith({ themes: [{ displayName: 'Dark', colors: DARK_COLORS }] }),
    );

    await expect(loadDarkTheme(URL)).resolves.toEqual(DARK_COLORS);
  });

  it('warns once and resolves null when there is no dark theme', async () => {
    vi.stubGlobal('fetch', respondWith([{ id: 'light', colors: {} }]));

    await expect(loadDarkTheme(URL)).resolves.toBeNull();
    await expect(loadDarkTheme(URL)).resolves.toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('makes no request and warns once when the URL is unset', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(loadDarkTheme('')).resolves.toBeNull();
    await expect(loadDarkTheme('')).resolves.toBeNull();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain(THEME_COLORS_URL_VARIABLE);
  });

  it('warns once and keeps light when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));

    await expect(loadDarkTheme(URL)).resolves.toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('offline');
  });

  it('warns when the service answers with an error status', async () => {
    vi.stubGlobal('fetch', respondWith({}, { ok: false, status: 503 }));

    await expect(loadDarkTheme(URL)).resolves.toBeNull();
    expect(warn.mock.calls[0][0]).toContain('503');
  });

  it('requests the service once for many stories', async () => {
    const fetchMock = respondWith([{ id: 'dark', colors: DARK_COLORS }]);
    vi.stubGlobal('fetch', fetchMock);

    await Promise.all([loadDarkTheme(URL), loadDarkTheme(URL)]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('applyStorybookTheme', () => {
  afterEach(() => {
    applyStorybookTheme(document.documentElement, ColorScheme.Light, null);
    document.documentElement.removeAttribute('style');
  });

  it('writes the dark tokens and removes them again for light', () => {
    const root = document.documentElement;

    applyStorybookTheme(root, ColorScheme.Dark, DARK_COLORS);
    expect(root.style.getPropertyValue('--bg-layer-3')).toBe('#111111');
    expect(root.style.colorScheme).toBe('dark');

    applyStorybookTheme(root, ColorScheme.Light, DARK_COLORS);
    expect(root.style.getPropertyValue('--bg-layer-3')).toBe('');
    expect(root.style.getPropertyValue('--text-primary')).toBe('');
    expect(root.style.colorScheme).toBe('light');
  });

  it('only sets color-scheme when dark has no tokens', () => {
    const root = document.documentElement;

    applyStorybookTheme(root, ColorScheme.Dark, null);

    expect(root.style.colorScheme).toBe('dark');
    expect(root.style.getPropertyValue('--bg-layer-3')).toBe('');
  });
});

describe('decorators', () => {
  const story = (() => null) as unknown as Parameters<Decorator>[0];
  const contextOf = (
    globals: Record<string, string>,
    loaded: Record<string, unknown> = {},
  ) => ({ globals, loaded }) as unknown as StoryContext;

  afterEach(() => {
    document.documentElement.removeAttribute('style');
    document.documentElement.removeAttribute('dir');
    document.documentElement.removeAttribute('lang');
  });

  it('withDirection sets dir and lang on <html>', () => {
    withDirection(story, contextOf({ direction: Direction.Rtl }));
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');

    withDirection(story, contextOf({ direction: Direction.Ltr }));
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.documentElement.lang).toBe('en');
  });

  it('withTheme applies the loaded dark tokens', () => {
    withTheme(
      story,
      contextOf({ theme: ColorScheme.Dark }, { darkTokens: DARK_COLORS }),
    );
    expect(
      document.documentElement.style.getPropertyValue('--bg-layer-3'),
    ).toBe('#111111');

    withTheme(story, contextOf({ theme: ColorScheme.Light }));
    expect(
      document.documentElement.style.getPropertyValue('--bg-layer-3'),
    ).toBe('');
  });

  it('loadPreviewFonts resolves once the preview font and the document fonts are ready', async () => {
    const load = vi.fn().mockResolvedValue([]);
    const fonts = { load, ready: Promise.resolve() };
    vi.stubGlobal(
      'document',
      Object.assign(Object.create(document), { fonts }),
    );

    await expect(loadPreviewFonts(contextOf({}))).resolves.toEqual({});

    expect(load).toHaveBeenCalledWith('1em "Inter Variable"');
    vi.unstubAllGlobals();
  });

  it('loadPreviewFonts does nothing when the FontFaceSet API is missing', async () => {
    await expect(loadPreviewFonts(contextOf({}))).resolves.toEqual({});
  });

  it('loadThemeTokens requests the palette only for dark', async () => {
    resetDarkThemeCache();
    const fetchMock = respondWith([{ id: 'dark', colors: DARK_COLORS }]);
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv(THEME_COLORS_URL_VARIABLE, URL);

    const light = await loadThemeTokens(
      contextOf({ theme: ColorScheme.Light }),
    );
    expect(light).toEqual({});
    expect(fetchMock).not.toHaveBeenCalled();

    const dark = await loadThemeTokens(contextOf({ theme: ColorScheme.Dark }));
    expect(dark).toEqual({ darkTokens: DARK_COLORS });

    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    resetDarkThemeCache();
  });
});
