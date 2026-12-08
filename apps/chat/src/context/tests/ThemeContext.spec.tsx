import type { ThemeCatalogDto } from '@epam/ai-dial-chat-api-client';
import * as hooksUtils from '@epam/ai-dial-chat-hooks/utils';
import { act, render, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as useFaviconModule from '../../hooks/favicon/useFavicon';
import * as themesApi from '../../server-api/themes.api';
import { StorageKey } from '../../types/storage-key';
import * as localStorage from '../../utils/local-storage';
import { THEME_PRELOAD_ATTRIBUTE } from '../../utils/theme-preload';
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
      result.current.setTheme('light');
    });

    await waitFor(() => {
      expect(result.current.currentTheme).toBe('light');
    });

    expect(mockApplyThemeColors).toHaveBeenCalledWith(
      document.documentElement,
      mockThemeConfig.themes[1].colors,
    );
  });

  it('should update logo when theme changes', async () => {
    const { result } = renderHook(() => useTheme(), {
      wrapper: ThemeProvider,
    });

    await waitFor(() => {
      expect(result.current.currentTheme).toBe('light');
      expect(result.current.currentThemeLogo).toBe('logo-light.svg');
    });

    await act(async () => {
      result.current.setTheme('dark');
    });

    await waitFor(() => {
      expect(result.current.currentTheme).toBe('dark');
      expect(result.current.currentThemeLogo).toBe('logo-dark.svg');
    });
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

      expect(mockApplyThemeColors).toHaveBeenCalledWith(
        document.documentElement,
        customThemeConfig.themes[2].colors,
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
    it('caches every configured theme colours by id once the configuration loads', async () => {
      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      await waitFor(() => {
        expect(result.current.themes).toEqual(mockThemeConfig.themes);
      });

      expect(localStorage.setToLocalStorage).toHaveBeenCalledWith(
        StorageKey.ThemeColors,
        JSON.stringify({
          dark: mockThemeConfig.themes[0].colors,
          light: mockThemeConfig.themes[1].colors,
        }),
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
        'https://example.com/chat-favicon.png',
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
        'https://example.com/chat-favicon.png',
      );
    });

    // Clear previous calls
    mockUseFavicon.mockClear();

    // Change theme
    await act(async () => {
      result.current.setTheme('light');
    });

    // Should call useFavicon again
    await waitFor(() => {
      expect(mockUseFavicon).toHaveBeenCalledWith(
        'https://example.com/chat-favicon.png',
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
      expect(mockUseFavicon).toHaveBeenCalledWith(undefined);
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
      expect(result.current.currentThemeFavicon).toBeUndefined();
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
        expect(result.current.currentThemeLogo).toBe('logo-light.svg');
      });
      expect(result.current.currentTheme).toBe('contoso-night');
    });

    it('exposes the catalog favicon as currentThemeFavicon', async () => {
      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      await waitFor(() => {
        expect(result.current.currentThemeFavicon).toBe(
          'https://example.com/chat-favicon.png',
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
        expect(result.current.currentThemeWelcomeIcon).toBe('welcome.svg');
      });
    });

    it('reports no welcome icon when the catalog has no chatWelcomeIcon', async () => {
      const { result } = renderHook(() => useTheme(), {
        wrapper: ThemeProvider,
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(result.current.currentThemeWelcomeIcon).toBeUndefined();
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
      expect(result.current.currentThemeFavicon).toBeUndefined();
    });
  });
});
