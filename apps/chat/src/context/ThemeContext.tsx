import type {
  ThemeCatalogDto,
  ThemeCatalogThemeDto,
} from '@epam/ai-dial-chat-api-client';
import {
  applyThemeColors,
  ColorScheme,
  getOsPreferredTheme,
} from '@epam/ai-dial-chat-hooks/utils';
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useFavicon } from '../hooks/favicon/useFavicon';
import type {
  PreloadedTheme,
  SystemThemePair,
  ThemeBranding,
} from '../models/theme';
import { getThemeCatalog } from '../server-api/themes.api';
import { StorageKey } from '../types/storage-key';
import { ThemeId } from '../types/theme-id';
import { getFromLocalStorage, setToLocalStorage } from '../utils/local-storage';
import {
  cacheThemePreload,
  clearPreloadedThemeColors,
  readPreloadedTheme,
  resolveInitialThemeId,
} from '../utils/theme-preload';
import {
  getSystemThemePair,
  resolveColorScheme,
  resolveSelectedThemeId,
  resolveThemeBranding,
  resolveThemeId,
  resolveThemePalette,
} from '../utils/theme-resolution';

interface ThemeContextType {
  /** The resolved theme ID: `system` already replaced by a concrete theme. */
  currentTheme: string;
  /** The user's choice, which may be `system`. */
  selectedTheme: string;
  /** Whether the resolved theme paints light or dark surfaces. */
  colorScheme: ColorScheme;
  /** The themes `system` follows, or `null` when the catalog offers no `system`. */
  systemThemePair: SystemThemePair | null;
  /** Header logo URL of the resolved theme. */
  currentThemeLogoUrl?: string;
  /** Favicon URL of the resolved theme; also the Sign In brand icon. */
  currentThemeFaviconUrl?: string;
  /** Media type of the favicon, when known. */
  currentThemeFaviconType?: string;
  /** Welcome icon URL of the resolved theme. */
  currentThemeWelcomeIconUrl?: string;
  themes?: ThemeCatalogThemeDto[];
  setTheme: (themeId: string) => void;
  isLoading: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

/*
 * A stored id only means something once the configuration is known, since a
 * theme the configuration no longer serves cannot be applied. The stored value
 * is read from storage rather than from state, so a choice made while the
 * catalog loaded (an embedding host's `setTheme`) wins over the default. It is
 * deliberately left in place when it does not match: a theme missing from one
 * load of the configuration should not erase a preference that the next load
 * would honour again. Neither the catalog's `defaultThemeId` nor the `light`
 * fallback is ever written to storage.
 */
const resolveStoredSelection = (catalog: ThemeCatalogDto): string =>
  resolveSelectedThemeId(
    typeof window !== 'undefined'
      ? getFromLocalStorage(StorageKey.Theme)
      : null,
    catalog,
    getSystemThemePair(catalog),
  );

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [config, setConfig] = useState<ThemeCatalogDto | null>(null);
  /* The stored value at load, which `public/theme-init.js` resolved. */
  const [storedThemeIdAtLoad] = useState(() =>
    getFromLocalStorage(StorageKey.Theme),
  );
  const [selectedThemeId, setSelectedThemeId] = useState<string>(
    () => storedThemeIdAtLoad ?? ThemeId.Light,
  );
  const [osScheme, setOsScheme] = useState<ColorScheme>(getOsPreferredTheme);
  const [isLoading, setIsLoading] = useState(true);
  /* Read once: the markers are removed when the catalog is applied. */
  const [preloaded, setPreloaded] = useState<PreloadedTheme | null>(() =>
    typeof document === 'undefined'
      ? null
      : readPreloadedTheme(document.documentElement),
  );

  const systemPair = useMemo(() => getSystemThemePair(config), [config]);

  /*
   * Before the configuration loads, the theme and scheme
   * `public/theme-init.js` painted (custom default and system pair included)
   * stand in for the resolved ones, so consumers keyed on the theme
   * (celebrations, logo choice, code blocks) do not render a mismatched frame
   * first. When it painted nothing, or `setTheme` changed the selection, the
   * stored preference and the ID rule stand in instead. Afterwards `system`
   * resolves through the system pair the catalog allows.
   */
  const currentThemeId = useMemo(() => {
    if (config) return resolveThemeId(selectedThemeId, systemPair, osScheme);
    if (preloaded) return preloaded.themeId;
    return resolveInitialThemeId(selectedThemeId, () => osScheme);
  }, [config, preloaded, selectedThemeId, systemPair, osScheme]);
  const colorScheme = useMemo(() => {
    if (!config && preloaded?.colorScheme) return preloaded.colorScheme;
    return resolveColorScheme(currentThemeId, config, systemPair);
  }, [config, preloaded, currentThemeId, systemPair]);

  useEffect(() => {
    if (!config) {
      let cancelled = false;

      const loadThemeConfiguration = async () => {
        setIsLoading(true);

        try {
          const data = await getThemeCatalog();
          if (cancelled) return;
          /*
           * The selection is resolved in the same update as the catalog, so
           * no render ever pairs the new catalog with a stored id it does not
           * serve (which would clear the painted colours for a frame).
           */
          setSelectedThemeId(resolveStoredSelection(data));
          setOsScheme(getOsPreferredTheme());
          setConfig(data);
          /*
           * The cache records how this catalog resolves every theme, so the
           * next load's first paint matches what this load paints.
           */
          cacheThemePreload(data);
        } catch (err) {
          console.error('Failed to fetch theme configuration:', err);
        } finally {
          if (!cancelled) {
            setIsLoading(false);
          }
        }
      };

      loadThemeConfiguration();

      return () => {
        cancelled = true;
      };
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loads the catalog once on mount; this load is what sets `config`
  }, []);

  /*
   * Subscribe to OS colour-scheme changes only once `system` is the
   * *resolved* selection and the catalog offers a system pair, so an OS flip
   * can never apply a theme the configuration does not have.
   */
  useEffect(() => {
    if (!systemPair || selectedThemeId !== ThemeId.System) return;

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => setOsScheme(getOsPreferredTheme());
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [systemPair, selectedThemeId]);

  /*
   * A custom theme sits on the base theme of its scheme, so a sparse dark
   * theme paints every token the dark base declares instead of falling back
   * to the stylesheet's light values. Invalid tokens are dropped first.
   */
  const palette = useMemo(
    () => resolveThemePalette(currentThemeId, config, systemPair),
    [config, currentThemeId, systemPair],
  );

  const applyResolvedTheme = useCallback(
    (colors: Record<string, string> | undefined, scheme: ColorScheme) => {
      const root = document.documentElement;
      clearPreloadedThemeColors(root);
      applyThemeColors(root, colors);
      root.style.colorScheme = scheme;
    },
    [],
  );

  useEffect(() => {
    if (!config) return;
    applyResolvedTheme(palette, colorScheme);
  }, [config, palette, colorScheme, applyResolvedTheme]);

  /*
   * The raw choice is stored, so a theme one catalog lacks is honoured by the
   * next. Once the catalog is known the selection is resolved the same way as
   * on load: `system` without a pair, or an ID the catalog does not serve,
   * falls back to the default instead of leaking into consumers. A choice
   * other than the value the head script resolved drops the preloaded theme;
   * the same value (an overlay host re-sending its `theme` on every
   * handshake) keeps it, because the script already resolved exactly that.
   */
  const setTheme = useCallback(
    (themeId: string) => {
      setToLocalStorage(StorageKey.Theme, themeId);
      if (themeId !== storedThemeIdAtLoad) setPreloaded(null);
      setSelectedThemeId(
        config ? resolveSelectedThemeId(themeId, config, systemPair) : themeId,
      );
      setOsScheme(getOsPreferredTheme());
    },
    [config, systemPair, storedThemeIdAtLoad],
  );

  const branding = useMemo<ThemeBranding>(
    () => resolveThemeBranding(currentThemeId, colorScheme, config),
    [currentThemeId, colorScheme, config],
  );

  useFavicon(branding.faviconUrl, branding.faviconType);

  return (
    <ThemeContext.Provider
      value={useMemo(
        () => ({
          currentTheme: currentThemeId,
          selectedTheme: selectedThemeId,
          colorScheme,
          systemThemePair: systemPair,
          currentThemeLogoUrl: branding.logoUrl,
          currentThemeFaviconUrl: branding.faviconUrl,
          currentThemeFaviconType: branding.faviconType,
          currentThemeWelcomeIconUrl: branding.welcomeIconUrl,
          setTheme,
          themes: config?.themes,
          isLoading,
        }),
        [
          currentThemeId,
          selectedThemeId,
          colorScheme,
          systemPair,
          setTheme,
          config,
          branding,
          isLoading,
        ],
      )}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = (): ThemeContextType => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
