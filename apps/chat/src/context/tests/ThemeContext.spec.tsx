import type { ThemeCatalogDto } from '@epam/ai-dial-chat-api-client';
import * as hooksUtils from '@epam/ai-dial-chat-hooks/utils';
import { act, render, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as useFaviconModule from '../../hooks/favicon/useFavicon';
import * as themesApi from '../../server-api/themes.api';
import { StorageKey } from '../../types/storage-key';
import { getIconPath } from '../../utils/icon-path';
import * as localStorage from '../../utils/local-storage';
import {
  THEME_PRELOAD_ATTRIBUTE,
  THEME_PRELOAD_SCHEME_ATTRIBUTE,
  THEME_PRELOAD_THEME_ATTRIBUTE,
} from '../../utils/theme-preload';
import { ThemeProvider, useTheme } from '../ThemeContext';

// Mock modules
vi.mock('../../server-api/themes.api');
vi.mock('../../utils/local-storage');
vi.mock('@epam/ai-dial-chat-hooks/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-hooks/utils')>()),
  applyThemeColors: vi.fn(),
  getOsPreferredTheme: vi.fn(),
}));
vi.mock('../../hooks/favicon/useFavicon');

describe('ThemeContext', () => {
  const mockGet = vi.mocked(themesApi.getThemeCatalog);
  const mockGetFromLocalStorage = vi.mocked(localStorage.getFromLocalStorage);
  const mockApplyThemeColors = vi.mocked(hooksUtils.applyThemeColors);
  const mockUseFavicon = vi.mocked(useFaviconModule.useFavicon);

  const mockThemeConfig: ThemeCatalogDto = {
    themes: [
      {
        id: 'dark',
        displayName: 'Dark Theme',
        colors: {
          'primary-color': '#000000',
          'secondary-color': '#ffffff',
        },
        appLogo: 'https://example.com/logo-dark.svg',
      },
      {
        id: 'light',
        displayName: 'Light Theme',
        colors: {
          'primary-color': '#ffffff',
          'secondary-color': '#000000',
        },
        appLogo: 'https://example.com/logo-light.svg',
      },
    ],
    images: {
      defaultAddon: 'https://example.com/addon.png',
      defaultModel: 'https://example.com/model.png',
      favicon: 'https://example.com/default-favicon.ico',
      chatLogoDark: 'logo-dark.svg',
      chatLogoLight: 'logo-light.svg',
      chatFavicon: 'https://example.com/chat-favicon.png',
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockGet.mockResolvedValue(mockThemeConfig);
    mockGetFromLocalStorage.mockReturnValue(null);
    mockApplyThemeColors.mockImplementation(() => {
      // Intentionally empty for test mocking
    });
    mockUseFavicon.mockImplementation(() => {
      // Intentionally empty for test mocking
    });
  });

  it('should fetch theme config on mount', async () => {
    renderHook(() => useTheme(), {
      wrapper: ThemeProvider,
    });

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledOnce();
    });
  });

  it('should expose loading state while themes are being fetched', async () => {
    let resolveGet: ((value: ThemeCatalogDto) => void) | undefined;
    mockGet.mockImplementationOnce(
      () =>
        new Promise<ThemeCatalogDto>((resolve) => {
          resolveGet = resolve;
        }),
    );

    const { result } = renderHook(() => useTheme(), {
      wrapper: ThemeProvider,
    });

    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      resolveGet?.(mockThemeConfig);
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
  });

  /*
   * The fixture lists `dark` first on purpose: the default must be light
   * whatever order the themes host uses, so a fixture led by `light` could
   * not tell a correct default from one that just took `themes[0]`.
   */
  it('should apply the light theme when no localStorage value', async () => {
    mockGetFromLocalStorage.mockReturnValue(null);

    const { result } = renderHook(() => useTheme(), {
      wrapper: ThemeProvider,
    });

    await waitFor(() => {
      expect(result.current.currentTheme).toBe('light');
      expect(result.current.themes).toEqual(mockThemeConfig.themes);
    });

    await waitFor(() => {
      expect(mockApplyThemeColors).toHaveBeenCalledWith(
        document.documentElement,
        mockThemeConfig.themes[1].colors,
      );
    });
  });

  it('should read theme from localStorage on initialization', async () => {
    mockGetFromLocalStorage.mockReturnValue('light');

    const { result } = renderHook(() => useTheme(), {
      wrapper: ThemeProvider,
    });

    await waitFor(() => {
      expect(result.current.currentTheme).toBe('light');
    });

    await waitFor(() => {
      expect(mockApplyThemeColors).toHaveBeenCalledWith(
        document.documentElement,
        mockThemeConfig.themes[1].colors,
      );
    });
  });

  it('should update theme when setTheme is called', async () => {
    const { result } = renderHook(() => useTheme(), {
      wrapper: ThemeProvider,
    });

    await waitFor(() => {
      expect(result.current.currentTheme).toBe('light');
      expect(result.current.themes).toEqual(mockThemeConfig.themes);
    });

    // Clear previous calls
    mockApplyThemeColors.mockClear();

    await act(async () => {
      result.current.setTheme('dark');
    });

    await waitFor(() => {
      expect(result.current.currentTheme).toBe('dark');
    });

    expect(mockApplyThemeColors).toHaveBeenCalledWith(
      document.documentElement,
      mockThemeConfig.themes[0].colors,
    );
  });

  it('should update logo when theme changes', async () => {
    const { result } = renderHook(() => useTheme(), {
      wrapper: ThemeProvider,
    });

    await waitFor(() => {
      expect(result.current.currentTheme).toBe('light');
      expect(result.current.currentThemeLogoUrl).toBe(
        getIconPath('logo-light.svg'),
      );
    });

    await act(async () => {
      result.current.setTheme('dark');
    });

    await waitFor(() => {
      expect(result.current.currentTheme).toBe('dark');
      expect(result.current.currentThemeLogoUrl).toBe(
        getIconPath('logo-dark.svg'),
      );
    });
  });

  describe('setTheme after the catalog loads', () => {
    const LIGHT_ONLY: ThemeCatalogDto = {
      ...mockThemeConfig,
      themes: [mockThemeConfig.themes[1]],
    };

    it.each([
      ['system without a system pair', 'system'],
      ['an id the catalog does not serve', 'ghost'],
    ])(
      'resolves %s to the default and stores the raw choice',
      async (_case, choice) => {
        mockGet.mockResolvedValue(LIGHT_ONLY);
        const { result } = renderHook(() => useTheme(), {
          wrapper: ThemeProvider,
        });
        await waitFor(() => {
          expect(result.current.isLoading).toBe(false);
        });

        act(() => {
          result.current.setTheme(choice);
        });

        expect(result.current.currentTheme).toBe('light');
        expect(result.current.selectedTheme).toBe('light');
        expect(localStorage.setToLocalStorage).toHaveBeenCalledWith(
          StorageKey.Theme,
          choice,
        );
      },
    );
  });

  it('should provide themes list from config', async () => {
    const { result } = renderHook(() => useTheme(), {
      wrapper: ThemeProvider,
    });

    await waitFor(() => {
      expect(result.current.themes).toEqual(mockThemeConfig.themes);
    });
  });

  /*
   * The stored preference used to be read only as a truthiness gate, so a user
   * who picked a theme got whatever the configuration listed first on their
   * next load. These cover the resolution order that replaced it.
   */
  describe('restoring the stored preference', () => {
    const customThemeConfig: ThemeCatalogDto = {
      ...mockThemeConfig,
      themes: [
        ...mockThemeConfig.themes,
        {
          id: 'contoso-night',
          displayName: 'Contoso Night',
          colors: { 'primary-color': '#101010' },
          appLogo: 'https://example.com/logo-contoso.svg',
        },
      ],
    };

    it('restores a stored theme that the configuration still contains', async () => {
      mockGetFromLocalStorage.mockReturnValue('dark');

      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      // The stored id is reported before the configuration loads; wait for it.
      await waitFor(() => {
        expect(result.current.themes).toEqual(mockThemeConfig.themes);
        expect(result.current.selectedTheme).toBe('dark');
        expect(result.current.currentTheme).toBe('dark');
      });

      expect(mockApplyThemeColors).toHaveBeenCalledWith(
        document.documentElement,
        mockThemeConfig.themes[0].colors,
      );
    });

    it('restores a stored custom theme id', async () => {
      mockGet.mockResolvedValue(customThemeConfig);
      mockGetFromLocalStorage.mockReturnValue('contoso-night');

      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      await waitFor(() => {
        expect(result.current.themes).toEqual(customThemeConfig.themes);
        expect(result.current.selectedTheme).toBe('contoso-night');
        expect(result.current.currentTheme).toBe('contoso-night');
      });

      /* A custom light theme sits on the light base theme. */
      expect(mockApplyThemeColors).toHaveBeenCalledWith(
        document.documentElement,
        {
          ...customThemeConfig.themes[1].colors,
          ...customThemeConfig.themes[2].colors,
        },
      );
    });

    /*
     * These two wait on `themes` rather than on `currentTheme`. `light` is
     * already the initial state, so waiting for it resolves before the
     * configuration has even loaded and the assertion below runs against a
     * provider that has done nothing yet — which is exactly how this test
     * passed in isolation and failed under a full-suite run.
     */
    it('falls back to light when the stored id is gone', async () => {
      mockGetFromLocalStorage.mockReturnValue('contoso-night');

      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      await waitFor(() => {
        expect(result.current.themes).toEqual(mockThemeConfig.themes);
      });

      expect(result.current.currentTheme).toBe('light');
      expect(mockApplyThemeColors).toHaveBeenCalledWith(
        document.documentElement,
        mockThemeConfig.themes[1].colors,
      );
    });

    it('does not overwrite the stored value when falling back', async () => {
      const mockSetToLocalStorage = vi.mocked(localStorage.setToLocalStorage);
      mockGetFromLocalStorage.mockReturnValue('contoso-night');

      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      await waitFor(() => {
        expect(result.current.themes).toEqual(mockThemeConfig.themes);
      });

      expect(result.current.currentTheme).toBe('light');
      expect(mockSetToLocalStorage).not.toHaveBeenCalledWith(
        StorageKey.Theme,
        expect.anything(),
      );
    });

    it('restores system and resolves it against the OS preference', async () => {
      /*
       * `system` is never an entry in the configuration, so it has to be
       * admitted by id rather than by lookup. Both the resolver and the
       * provider's own OS-change subscription read the media query, so both
       * are stubbed here.
       */
      vi.mocked(hooksUtils.getOsPreferredTheme).mockReturnValue(
        hooksUtils.ColorScheme.Dark,
      );
      vi.stubGlobal(
        'matchMedia',
        vi.fn(() => ({
          matches: true,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        })),
      );
      mockGetFromLocalStorage.mockReturnValue('system');

      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      /*
       * The provider reports the stored theme before the configuration
       * loads, so wait for the configuration too — the OS subscription the
       * stub serves only starts after it.
       */
      await waitFor(() => {
        expect(result.current.themes).toEqual(mockThemeConfig.themes);
        expect(result.current.selectedTheme).toBe('system');
        expect(result.current.currentTheme).toBe('dark');
      });

      vi.unstubAllGlobals();
    });

    /*
     * `system` resolves to `light` or `dark` at runtime, so a configuration
     * missing either one cannot honour it. Admitting it regardless meant the
     * provider applied a theme id that was not in the configuration and fell
     * through to no colours at all.
     */
    it('falls back to light when system is stored but dark is not configured', async () => {
      vi.mocked(hooksUtils.getOsPreferredTheme).mockReturnValue(
        hooksUtils.ColorScheme.Dark,
      );
      mockGet.mockResolvedValue({
        ...mockThemeConfig,
        themes: [
          mockThemeConfig.themes[1],
          {
            id: 'contoso-night',
            displayName: 'Contoso Night',
            colors: { 'primary-color': '#101010' },
          },
        ],
      });
      mockGetFromLocalStorage.mockReturnValue('system');

      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      await waitFor(() => {
        expect(result.current.themes).toHaveLength(2);
      });

      expect(result.current.currentTheme).toBe('light');
      expect(mockApplyThemeColors).toHaveBeenCalledWith(
        document.documentElement,
        mockThemeConfig.themes[1].colors,
      );
    });

    it('applies nothing when the configuration has no themes', async () => {
      mockGet.mockResolvedValue({ ...mockThemeConfig, themes: [] });
      mockGetFromLocalStorage.mockReturnValue(null);

      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(mockApplyThemeColors).toHaveBeenCalledWith(
        document.documentElement,
        undefined,
      );
      expect(result.current.currentTheme).toBe('light');
    });
  });

  /*
   * `public/theme-init.js` paints the stored theme from this cache before the
   * bundle loads, so a reload does not flash the default palette (#5166).
   */
  describe('early paint on the next load', () => {
    it('caches how every configured theme resolves as a version-2 record once the configuration loads', async () => {
      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      await waitFor(() => {
        expect(result.current.themes).toEqual(mockThemeConfig.themes);
      });

      expect(localStorage.setToLocalStorage).toHaveBeenCalledWith(
        StorageKey.ThemeColors,
        JSON.stringify({
          version: 2,
          fallbackThemeId: 'light',
          systemThemeIds: { light: 'light', dark: 'dark' },
          themes: {
            dark: {
              colorScheme: 'dark',
              colors: mockThemeConfig.themes[0].colors,
            },
            light: {
              colorScheme: 'light',
              colors: mockThemeConfig.themes[1].colors,
            },
          },
        }),
      );
    });

    it('writes no first-paint cache when the catalog request fails', async () => {
      mockGet.mockRejectedValue(new Error('503'));
      vi.spyOn(console, 'error').mockImplementation(() => undefined);

      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(localStorage.setToLocalStorage).not.toHaveBeenCalledWith(
        StorageKey.ThemeColors,
        expect.anything(),
      );
    });

    it('reports the stored theme before the configuration loads', () => {
      mockGet.mockReturnValue(new Promise<ThemeCatalogDto>(() => undefined));
      mockGetFromLocalStorage.mockReturnValue('dark');

      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      expect(result.current.currentTheme).toBe('dark');
    });

    it('removes the properties the preload script wrote before applying the fetched theme', async () => {
      const root = document.documentElement;
      root.style.setProperty('--stale-color', '#123456');
      root.setAttribute(THEME_PRELOAD_ATTRIBUTE, '--stale-color');

      renderHook(() => useTheme(), { wrapper: ThemeProvider });

      await waitFor(() => {
        expect(mockApplyThemeColors).toHaveBeenCalled();
      });

      expect(root.style.getPropertyValue('--stale-color')).toBe('');
      expect(root.hasAttribute(THEME_PRELOAD_ATTRIBUTE)).toBe(false);
    });
  });

  /*
   * `public/theme-init.js` marks the theme it painted on `<html>`; until the
   * catalog answers, the context reports that theme rather than guessing.
   */
  describe('the preloaded theme before the catalog', () => {
    const root = document.documentElement;
    const ACME_NIGHT = {
      id: 'acme-night',
      displayName: 'Acme Night',
      colorScheme: 'dark' as const,
      colors: { 'bg-layer-0': '#0b0b14' },
    };
    const ACME_DAY = {
      id: 'acme-day',
      displayName: 'Acme Day',
      colorScheme: 'light' as const,
      colors: { 'bg-layer-0': '#fafafa' },
    };

    /* What the script leaves on `<html>` after painting acme-night. */
    const preloadAcmeNight = () => {
      root.style.setProperty('--bg-layer-0', '#0b0b14');
      root.setAttribute(THEME_PRELOAD_ATTRIBUTE, '--bg-layer-0');
      root.setAttribute(THEME_PRELOAD_THEME_ATTRIBUTE, 'acme-night');
      root.setAttribute(THEME_PRELOAD_SCHEME_ATTRIBUTE, 'dark');
    };

    const cachedRecord = () => {
      const call = vi
        .mocked(localStorage.setToLocalStorage)
        .mock.calls.find(([key]) => key === StorageKey.ThemeColors);
      return call ? JSON.parse(String(call[1])) : undefined;
    };

    const renderTheme = () =>
      renderHook(() => useTheme(), { wrapper: ThemeProvider });

    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
      root.removeAttribute('style');
      root.removeAttribute(THEME_PRELOAD_ATTRIBUTE);
      root.removeAttribute(THEME_PRELOAD_THEME_ATTRIBUTE);
      root.removeAttribute(THEME_PRELOAD_SCHEME_ATTRIBUTE);
    });

    it('reports the theme and scheme a custom system pair painted', () => {
      mockGet.mockReturnValue(new Promise<ThemeCatalogDto>(() => undefined));
      mockGetFromLocalStorage.mockReturnValue('system');
      preloadAcmeNight();

      const { result } = renderTheme();

      expect(result.current.currentTheme).toBe('acme-night');
      expect(result.current.selectedTheme).toBe('system');
      expect(result.current.colorScheme).toBe(hooksUtils.ColorScheme.Dark);
    });

    it('keeps the preloaded theme, its colours and the cache when the catalog request fails', async () => {
      mockGet.mockRejectedValue(new Error('503'));
      mockGetFromLocalStorage.mockReturnValue('system');
      preloadAcmeNight();

      const { result } = renderTheme();

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(result.current.currentTheme).toBe('acme-night');
      expect(result.current.colorScheme).toBe(hooksUtils.ColorScheme.Dark);
      expect(mockApplyThemeColors).not.toHaveBeenCalled();
      expect(root.style.getPropertyValue('--bg-layer-0')).toBe('#0b0b14');
      expect(localStorage.setToLocalStorage).not.toHaveBeenCalled();
    });

    it('applies the default when a refreshed catalog no longer serves the preloaded theme', async () => {
      mockGetFromLocalStorage.mockReturnValue('acme-night');
      preloadAcmeNight();

      const { result } = renderTheme();

      await waitFor(() => {
        expect(result.current.themes).toBeDefined();
      });
      expect(result.current.currentTheme).toBe('light');
      expect(result.current.colorScheme).toBe(hooksUtils.ColorScheme.Light);
      expect(root.style.getPropertyValue('--bg-layer-0')).toBe('');
      expect(root.hasAttribute(THEME_PRELOAD_ATTRIBUTE)).toBe(false);
      expect(root.hasAttribute(THEME_PRELOAD_THEME_ATTRIBUTE)).toBe(false);
      expect(root.hasAttribute(THEME_PRELOAD_SCHEME_ATTRIBUTE)).toBe(false);
      expect(cachedRecord().fallbackThemeId).toBe('light');
      expect(cachedRecord().themes).not.toHaveProperty('acme-night');
      expect(localStorage.setToLocalStorage).not.toHaveBeenCalledWith(
        StorageKey.Theme,
        expect.anything(),
      );
    });

    it('applies and caches a changed catalog default', async () => {
      mockGet.mockResolvedValue({
        ...mockThemeConfig,
        defaultThemeId: 'acme-day',
        themes: [...mockThemeConfig.themes, ACME_DAY, ACME_NIGHT],
      });
      preloadAcmeNight();

      const { result } = renderTheme();

      await waitFor(() => {
        expect(result.current.currentTheme).toBe('acme-day');
      });
      expect(root.style.getPropertyValue('--bg-layer-0')).toBe('');
      expect(mockApplyThemeColors).toHaveBeenLastCalledWith(root, {
        ...mockThemeConfig.themes[1].colors,
        ...ACME_DAY.colors,
      });
      expect(cachedRecord().fallbackThemeId).toBe('acme-day');
    });

    it('keeps the preloaded theme when a host re-sends the stored selection before the catalog', () => {
      mockGet.mockReturnValue(new Promise<ThemeCatalogDto>(() => undefined));
      mockGetFromLocalStorage.mockReturnValue('system');
      preloadAcmeNight();

      const { result } = renderTheme();
      act(() => result.current.setTheme('system'));

      expect(result.current.currentTheme).toBe('acme-night');
      expect(result.current.colorScheme).toBe(hooksUtils.ColorScheme.Dark);
    });

    it('drops the preloaded theme when a host selects one before the catalog', () => {
      mockGet.mockReturnValue(new Promise<ThemeCatalogDto>(() => undefined));
      preloadAcmeNight();

      const { result } = renderTheme();
      act(() => result.current.setTheme('light'));

      expect(result.current.currentTheme).toBe('light');
      expect(result.current.colorScheme).toBe(hooksUtils.ColorScheme.Light);
    });
  });

  it('should throw error when useTheme is used outside ThemeProvider', () => {
    // Suppress console.error for this test
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {
      // Intentionally empty to suppress console output during test
    });

    expect(() => {
      renderHook(() => useTheme());
    }).toThrow('useTheme must be used within a ThemeProvider');

    consoleError.mockRestore();
  });

  it('should handle API fetch failure gracefully', async () => {
    mockGet.mockRejectedValue(new Error('Network error'));

    const { result } = renderHook(() => useTheme(), {
      wrapper: ThemeProvider,
    });

    // Should not crash, but themes will be undefined
    await waitFor(() => {
      expect(result.current.themes).toBeUndefined();
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
  });

  it('should memoize context value to prevent unnecessary rerenders', async () => {
    const TestComponent = () => {
      const theme = useTheme();
      return <div>{theme.currentTheme}</div>;
    };

    const { rerender } = render(
      <ThemeProvider>
        <TestComponent />
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledTimes(1);
    });

    // Rerender shouldn't trigger new fetch
    rerender(
      <ThemeProvider>
        <TestComponent />
      </ThemeProvider>,
    );

    // Still only one fetch
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('should extract favicon URL from theme config', async () => {
    renderHook(() => useTheme(), {
      wrapper: ThemeProvider,
    });

    await waitFor(() => {
      expect(mockUseFavicon).toHaveBeenCalledWith(
        getIconPath('https://example.com/chat-favicon.png'),
        'image/png',
      );
    });
  });

  it('should call useFavicon when theme changes', async () => {
    const { result } = renderHook(() => useTheme(), {
      wrapper: ThemeProvider,
    });

    // Wait for initial theme to load
    await waitFor(() => {
      expect(mockUseFavicon).toHaveBeenCalledWith(
        getIconPath('https://example.com/chat-favicon.png'),
        'image/png',
      );
    });

    // Clear previous calls
    mockUseFavicon.mockClear();

    // Change theme
    await act(async () => {
      result.current.setTheme('dark');
    });

    // Should call useFavicon again
    await waitFor(() => {
      expect(mockUseFavicon).toHaveBeenCalledWith(
        getIconPath('https://example.com/chat-favicon.png'),
        'image/png',
      );
    });
  });

  it('should handle backward compatibility when chatFavicon is missing', async () => {
    const configWithoutFavicon: ThemeCatalogDto = {
      ...mockThemeConfig,
      images: {
        defaultAddon: 'https://example.com/addon.png',
        defaultModel: 'https://example.com/model.png',
        favicon: 'https://example.com/default-favicon.ico',
        chatLogoDark: 'logo-dark.svg',
        chatLogoLight: 'logo-light.svg',
      },
    };

    mockGet.mockResolvedValue(configWithoutFavicon);

    renderHook(() => useTheme(), {
      wrapper: ThemeProvider,
    });

    await waitFor(() => {
      expect(mockUseFavicon).toHaveBeenCalledWith(undefined, undefined);
    });
  });

  describe('canonical catalog', () => {
    it('loads the catalog only through the themes wrapper, never the legacy endpoint', async () => {
      const fetchSpy = vi.fn<typeof fetch>();
      vi.stubGlobal('fetch', fetchSpy);

      renderHook(() => useTheme(), { wrapper: ThemeProvider });

      await waitFor(() => {
        expect(mockGet).toHaveBeenCalledOnce();
      });
      expect(fetchSpy).not.toHaveBeenCalledWith(
        expect.stringMatching(/^\/api\/themes/),
        expect.anything(),
      );
      vi.unstubAllGlobals();
    });

    it('keeps the built-in palette and stops loading when the catalog request fails', async () => {
      mockGet.mockRejectedValue(new Error('503'));

      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(mockApplyThemeColors).not.toHaveBeenCalled();
      expect(result.current.currentThemeFaviconUrl).toBeUndefined();
    });

    it('keeps the stored theme and its ID-rule scheme when the catalog request fails', async () => {
      mockGet.mockRejectedValue(new Error('503'));
      mockGetFromLocalStorage.mockReturnValue('dark');

      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(result.current.currentTheme).toBe('dark');
      expect(result.current.colorScheme).toBe(hooksUtils.ColorScheme.Dark);
      expect(mockApplyThemeColors).not.toHaveBeenCalled();
    });

    it('applies nothing when the catalog resolves after the provider unmounts', async () => {
      let resolveCatalog: ((value: ThemeCatalogDto) => void) | undefined;
      mockGet.mockImplementationOnce(
        () =>
          new Promise<ThemeCatalogDto>((resolve) => {
            resolveCatalog = resolve;
          }),
      );

      const { unmount } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });
      unmount();

      await act(async () => {
        resolveCatalog?.(mockThemeConfig);
      });

      expect(mockApplyThemeColors).not.toHaveBeenCalled();
      expect(localStorage.setToLocalStorage).not.toHaveBeenCalled();
    });

    it('uses the light logo for a custom resolved theme', async () => {
      mockGet.mockResolvedValue({
        ...mockThemeConfig,
        themes: [
          ...mockThemeConfig.themes,
          {
            id: 'contoso-night',
            displayName: 'Contoso Night',
            colors: { 'primary-color': '#101010' },
          },
        ],
      });
      mockGetFromLocalStorage.mockReturnValue('contoso-night');

      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      await waitFor(() => {
        expect(result.current.currentThemeLogoUrl).toBe(
          getIconPath('logo-light.svg'),
        );
      });
      expect(result.current.currentTheme).toBe('contoso-night');
    });

    it('exposes the catalog favicon as currentThemeFaviconUrl', async () => {
      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      await waitFor(() => {
        expect(result.current.currentThemeFaviconUrl).toBe(
          getIconPath('https://example.com/chat-favicon.png'),
        );
      });
    });

    it('exposes the welcome icon from the catalog chatWelcomeIcon', async () => {
      mockGet.mockResolvedValue({
        ...mockThemeConfig,
        images: { ...mockThemeConfig.images, chatWelcomeIcon: 'welcome.svg' },
      });

      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      await waitFor(() => {
        expect(result.current.currentThemeWelcomeIconUrl).toBe(
          getIconPath('welcome.svg'),
        );
      });
    });

    it('reports no welcome icon when the catalog has no chatWelcomeIcon', async () => {
      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(result.current.currentThemeWelcomeIconUrl).toBeUndefined();
    });

    it('reports no favicon when the catalog has no chatFavicon', async () => {
      mockGet.mockResolvedValue({
        ...mockThemeConfig,
        images: { chatLogoLight: 'logo-light.svg' },
      });

      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(result.current.currentThemeFaviconUrl).toBeUndefined();
    });
  });

  describe('resolved theme and colour scheme', () => {
    const mockSetToLocalStorage = vi.mocked(localStorage.setToLocalStorage);
    const theme = (
      id: string,
      colorScheme?: 'light' | 'dark',
    ): ThemeCatalogDto['themes'][number] => ({
      id,
      displayName: id,
      colors: { 'primary-color': `#${id.length}00000` },
      ...(colorScheme ? { colorScheme } : {}),
    });
    const ACME_CATALOG: ThemeCatalogDto = {
      ...mockThemeConfig,
      themes: [
        theme('light', 'light'),
        theme('dark', 'dark'),
        theme('acme-day', 'light'),
        theme('acme-night', 'dark'),
      ],
    };

    /* Storage backed by a map, so `setTheme` is visible to the restore step. */
    const useMapStorage = (initial: Record<string, string> = {}) => {
      const store = new Map(Object.entries(initial));
      mockGetFromLocalStorage.mockImplementation(
        (key?: string) => (key && store.get(key)) ?? null,
      );
      mockSetToLocalStorage.mockImplementation((key: string, value: string) => {
        store.set(key, value);
      });
      return store;
    };

    const renderTheme = () =>
      renderHook(() => useTheme(), { wrapper: ThemeProvider });

    it.each([
      ['an arbitrary dark ID', 'acme-night', 'dark'],
      ['a light custom ID', 'acme-day', 'light'],
      ['the legacy dark ID', 'dark', 'dark'],
    ])('reports the declared scheme of %s', async (_case, stored, expected) => {
      mockGet.mockResolvedValue(ACME_CATALOG);
      mockGetFromLocalStorage.mockReturnValue(stored);

      const { result } = renderTheme();

      await waitFor(() => {
        expect(result.current.themes).toBeDefined();
        expect(result.current.currentTheme).toBe(stored);
        expect(result.current.colorScheme).toBe(expected);
      });
    });

    it.each([
      ['nothing is stored', null, 'acme-night'],
      ['a served theme is stored', 'light', 'light'],
      ['an unserved theme is stored', 'gone', 'acme-night'],
    ])(
      'resolves the catalog default when %s, writing nothing',
      async (_case, stored, expected) => {
        mockGet.mockResolvedValue({
          ...ACME_CATALOG,
          defaultThemeId: 'acme-night',
        });
        mockGetFromLocalStorage.mockReturnValue(stored);

        const { result } = renderTheme();

        await waitFor(() => {
          expect(result.current.themes).toBeDefined();
          expect(result.current.selectedTheme).toBe(expected);
        });
        expect(mockSetToLocalStorage).not.toHaveBeenCalledWith(
          StorageKey.Theme,
          expect.anything(),
        );
      },
    );

    it('never renders the new catalog with a stored id it does not serve', async () => {
      mockGetFromLocalStorage.mockReturnValue('contoso-night');
      const seen: { hasThemes: boolean; currentTheme: string }[] = [];

      const { result } = renderHook(
        () => {
          const value = useTheme();
          seen.push({
            hasThemes: value.themes != null,
            currentTheme: value.currentTheme,
          });
          return value;
        },
        { wrapper: ThemeProvider },
      );

      await waitFor(() => expect(result.current.themes).toBeDefined());
      expect(
        seen.filter(({ hasThemes }) => hasThemes).map((s) => s.currentTheme),
      ).not.toContain('contoso-night');
      expect(mockApplyThemeColors).not.toHaveBeenCalledWith(
        document.documentElement,
        undefined,
      );
    });

    it('keeps a stored theme the catalog drops and restores it on a later load', async () => {
      useMapStorage({ [StorageKey.Theme]: 'acme-night' });
      mockGet.mockResolvedValue(mockThemeConfig);

      const { result: first, unmount } = renderTheme();
      await waitFor(() => {
        expect(first.current.themes).toBeDefined();
        expect(first.current.currentTheme).toBe('light');
      });
      unmount();
      expect(mockSetToLocalStorage).not.toHaveBeenCalledWith(
        StorageKey.Theme,
        expect.anything(),
      );

      mockGet.mockResolvedValue(ACME_CATALOG);
      const { result: second } = renderTheme();
      await waitFor(() => {
        expect(second.current.themes).toBe(ACME_CATALOG.themes);
        expect(second.current.currentTheme).toBe('acme-night');
        expect(second.current.colorScheme).toBe('dark');
      });
    });

    it('follows a custom system pair and its OS flips', async () => {
      let handleChange: (() => void) | undefined;
      vi.stubGlobal(
        'matchMedia',
        vi.fn(() => ({
          matches: true,
          addEventListener: (_event: string, listener: () => void) => {
            handleChange = listener;
          },
          removeEventListener: vi.fn(),
        })),
      );
      vi.mocked(hooksUtils.getOsPreferredTheme).mockReturnValue(
        hooksUtils.ColorScheme.Dark,
      );
      mockGet.mockResolvedValue({
        ...mockThemeConfig,
        themes: [theme('acme-day', 'light'), theme('acme-night', 'dark')],
        systemThemeIds: { light: 'acme-day', dark: 'acme-night' },
      });
      mockGetFromLocalStorage.mockReturnValue('system');

      const { result } = renderTheme();

      await waitFor(() => {
        expect(result.current.selectedTheme).toBe('system');
        expect(result.current.currentTheme).toBe('acme-night');
        expect(result.current.colorScheme).toBe('dark');
        expect(handleChange).toBeDefined();
      });

      vi.mocked(hooksUtils.getOsPreferredTheme).mockReturnValue(
        hooksUtils.ColorScheme.Light,
      );
      act(() => handleChange?.());

      expect(result.current.currentTheme).toBe('acme-day');
      expect(result.current.colorScheme).toBe('light');
      expect(mockApplyThemeColors).toHaveBeenLastCalledWith(
        document.documentElement,
        theme('acme-day').colors,
      );
      vi.unstubAllGlobals();
    });

    it('keeps a choice made while the catalog loads over the catalog default', async () => {
      const store = useMapStorage();
      let resolveCatalog: ((value: ThemeCatalogDto) => void) | undefined;
      mockGet.mockImplementationOnce(
        () =>
          new Promise<ThemeCatalogDto>((resolve) => {
            resolveCatalog = resolve;
          }),
      );

      const { result } = renderTheme();
      act(() => result.current.setTheme('dark'));
      await act(async () => {
        resolveCatalog?.({ ...ACME_CATALOG, defaultThemeId: 'acme-night' });
      });

      await waitFor(() => {
        expect(result.current.themes).toBeDefined();
        expect(result.current.currentTheme).toBe('dark');
      });
      expect(store.get(StorageKey.Theme)).toBe('dark');
    });

    it('still restores a custom theme after its metadata is removed', async () => {
      mockGet.mockResolvedValue({
        ...mockThemeConfig,
        themes: [...mockThemeConfig.themes, theme('acme-night')],
      });
      mockGetFromLocalStorage.mockReturnValue('acme-night');

      const { result } = renderTheme();

      await waitFor(() => {
        expect(result.current.themes).toBeDefined();
        expect(result.current.currentTheme).toBe('acme-night');
      });
      expect(result.current.colorScheme).toBe('light');
    });
  });

  describe('palette, scheme and branding', () => {
    const ASSET_ID = 'acme-logo-3f9a1c2b7d4e5f60';
    const DARK_BASE = {
      id: 'dark',
      displayName: 'Dark',
      colorScheme: 'dark' as const,
      colors: { 'bg-layer-0': '#090D13', 'text-primary': '#F3F4F6' },
    };
    const renderTheme = () =>
      renderHook(() => useTheme(), { wrapper: ThemeProvider });

    beforeEach(() => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      vi.mocked(themesApi.getThemeAssetUrl).mockImplementation(
        (assetId) => `/api/v1/themes/assets/${assetId}`,
      );
    });

    it('lays a sparse dark theme over the dark base and marks the page dark', async () => {
      mockGet.mockResolvedValue({
        ...mockThemeConfig,
        themes: [
          mockThemeConfig.themes[1],
          DARK_BASE,
          {
            id: 'acme-night',
            displayName: 'Acme Night',
            colorScheme: 'dark',
            colors: {
              'bg-accent-primary': '#2D6CDF',
              'text-primary': '#000; background: red',
            },
          },
        ],
      });
      mockGetFromLocalStorage.mockReturnValue('acme-night');

      const { result } = renderTheme();

      await waitFor(() => {
        expect(result.current.currentTheme).toBe('acme-night');
        expect(mockApplyThemeColors).toHaveBeenLastCalledWith(
          document.documentElement,
          {
            'bg-layer-0': '#090D13',
            'text-primary': '#F3F4F6',
            'bg-accent-primary': '#2D6CDF',
          },
        );
      });
      expect(document.documentElement.style.colorScheme).toBe('dark');
    });

    it('caches the composed palette of a sparse theme for the next first paint', async () => {
      mockGet.mockResolvedValue({
        ...mockThemeConfig,
        themes: [
          mockThemeConfig.themes[1],
          DARK_BASE,
          {
            id: 'acme-night',
            displayName: 'Acme Night',
            colorScheme: 'dark',
            colors: {
              'bg-accent-primary': '#2D6CDF',
              'text-primary': '#000; background: red',
            },
          },
        ],
      });

      const { result } = renderTheme();

      await waitFor(() => {
        expect(result.current.themes).toHaveLength(3);
      });
      const cacheCall = vi
        .mocked(localStorage.setToLocalStorage)
        .mock.calls.find(([key]) => key === StorageKey.ThemeColors);
      expect(JSON.parse(String(cacheCall?.[1])).themes['acme-night']).toEqual({
        colorScheme: 'dark',
        colors: {
          'bg-layer-0': '#090D13',
          'text-primary': '#F3F4F6',
          'bg-accent-primary': '#2D6CDF',
        },
      });
    });

    it('sets a light colour scheme on the page for a light theme', async () => {
      const { result } = renderTheme();

      await waitFor(() => {
        expect(result.current.themes).toBeDefined();
        expect(document.documentElement.style.colorScheme).toBe('light');
      });
    });

    it.each([
      [
        'branding beats the global images',
        { branding: { logoAssetId: ASSET_ID } },
        { chatLogoDark: 'logo-dark.svg' },
        `/api/v1/themes/assets/${ASSET_ID}`,
      ],
      [
        'a dark custom theme gets the dark logo',
        {},
        { chatLogoDark: 'logo-dark.svg', chatLogoLight: 'logo-light.svg' },
        getIconPath('logo-dark.svg'),
      ],
      [
        'a dark scheme without a dark logo gets none',
        {},
        { chatLogoLight: 'logo-light.svg' },
        undefined,
      ],
    ])('resolves the logo when %s', async (_case, extra, images, expected) => {
      mockGet.mockResolvedValue({
        themes: [
          {
            id: 'acme-night',
            displayName: 'Acme Night',
            colorScheme: 'dark',
            colors: {},
            ...extra,
          },
        ],
        images,
        assets: {
          [ASSET_ID]: {
            mediaType: 'image/svg+xml',
            bytes: 10,
            sha256: 'a'.repeat(64),
          },
        },
      });
      mockGetFromLocalStorage.mockReturnValue('acme-night');

      const { result } = renderTheme();

      await waitFor(() => {
        expect(result.current.currentTheme).toBe('acme-night');
        expect(result.current.themes).toBeDefined();
      });
      expect(result.current.currentThemeLogoUrl).toBe(expected);
    });
  });
});
