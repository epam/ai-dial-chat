import type {
  ThemeCatalogDto,
  ThemeCatalogThemeDto,
} from '@epam/ai-dial-chat-api-client';
import {
  applyThemeColors,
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
import { getThemeCatalog } from '../server-api/themes.api';
import { StorageKey } from '../types/storage-key';
import { ThemeId } from '../types/theme-id';
import { getFromLocalStorage, setToLocalStorage } from '../utils/local-storage';
import {
  cacheThemeColors,
  clearPreloadedThemeColors,
  resolveInitialThemeId,
} from '../utils/theme-preload';

interface ThemeContextType {
  currentTheme: string;
  selectedTheme: string;
  currentThemeLogo?: string;
  currentThemeFavicon?: string;
  currentThemeWelcomeIcon?: string;
  themes?: ThemeCatalogThemeDto[];
  setTheme: (themeId: string) => void;
  isLoading: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [config, setConfig] = useState<ThemeCatalogDto | null>(null);
  /*
   * Starts from the stored preference, which `public/theme-init.js` has
   * already painted, so consumers keyed on the theme (celebrations, logo
   * choice) do not render one light frame before the configuration loads.
   */
  const [currentThemeId, setCurrentThemeId] = useState<string>(() =>
    resolveInitialThemeId(
      getFromLocalStorage(StorageKey.Theme),
      getOsPreferredTheme,
    ),
  );
  const [selectedThemeId, setSelectedThemeId] = useState<string>(
    () => getFromLocalStorage(StorageKey.Theme) ?? ThemeId.Light,
  );
  const [currentLogo, setCurrentLogo] = useState<string | undefined>(void 0);
  const [isLoading, setIsLoading] = useState(true);

  const applyResolvedTheme = useCallback(
    (resolvedId: string) => {
      const theme = config?.themes.find((t) => t.id === resolvedId);
      const root = document.documentElement;
      clearPreloadedThemeColors(root);
      applyThemeColors(root, theme?.colors);
      setCurrentThemeId(resolvedId);
      const updatedLogo =
        resolvedId === ThemeId.Dark
          ? config?.images.chatLogoDark
          : config?.images.chatLogoLight;
      setCurrentLogo(updatedLogo);
    },
    [config],
  );

  const updateTheme = useCallback(
    (themeId: string) => {
      if (themeId === ThemeId.System) {
        applyResolvedTheme(getOsPreferredTheme());
      } else {
        applyResolvedTheme(themeId);
      }
    },
    [applyResolvedTheme],
  );

  useEffect(() => {
    if (!config) {
      let cancelled = false;

      const loadThemeConfiguration = async () => {
        setIsLoading(true);

        try {
          const data = await getThemeCatalog();
          if (cancelled) return;
          setConfig(data);
          cacheThemeColors(data.themes);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /*
   * `system` is not a configured theme — it resolves to `light` or `dark` at
   * runtime — so it is only usable when the configuration serves both. A
   * deployment offering, say, `light` plus a custom theme would otherwise
   * apply nothing at all whenever the OS asked for dark. This mirrors
   * `useThemeOptions`, which offers `system` in the picker on the same
   * condition.
   */
  const isSystemAvailable = useMemo(
    () =>
      config?.themes?.some((theme) => theme.id === ThemeId.Light) === true &&
      config?.themes?.some((theme) => theme.id === ThemeId.Dark) === true,
    [config],
  );

  /*
   * A stored id only means something once the configuration is known, since a
   * theme the configuration no longer serves cannot be applied. The stored
   * value is deliberately left in place when it does not match: a theme
   * missing from one load of the configuration should not erase a preference
   * that the next load would honour again.
   *
   * Light is the default for a user who has never chosen, regardless of the
   * order the themes host lists its themes in — configuration order is not a
   * statement about which theme a first-time visitor should get. A deployment
   * that serves no `light` theme therefore renders in the built-in Tailwind
   * light palette until the user picks something, which is what it does today.
   */
  useEffect(() => {
    if (!config) return;

    const storedTheme =
      typeof window !== 'undefined'
        ? getFromLocalStorage(StorageKey.Theme)
        : null;
    const isStoredThemeAvailable =
      storedTheme === ThemeId.System
        ? isSystemAvailable
        : config.themes?.some((theme) => theme.id === storedTheme);
    const resolvedTheme =
      storedTheme && isStoredThemeAvailable ? storedTheme : ThemeId.Light;

    setSelectedThemeId(resolvedTheme);
    updateTheme(resolvedTheme);
  }, [config, isSystemAvailable, updateTheme]);

  /*
   * Subscribe to OS colour-scheme changes only once `system` is the
   * *resolved* selection, not merely the stored one. The effect above admits
   * `system` only where the configuration serves both `light` and `dark`, so
   * keying off `selectedThemeId` means an OS flip can never apply a theme the
   * configuration does not have — which reading localStorage directly did.
   */
  useEffect(() => {
    if (!isSystemAvailable || selectedThemeId !== ThemeId.System) return;

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => applyResolvedTheme(getOsPreferredTheme());
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [applyResolvedTheme, isSystemAvailable, selectedThemeId]);

  const setTheme = useCallback(
    (themeId: string) => {
      setToLocalStorage(StorageKey.Theme, themeId);
      setSelectedThemeId(themeId);
      updateTheme(themeId);
    },
    [updateTheme],
  );

  // Extract favicon URL from theme configuration and apply it
  const faviconUrl = config?.images?.chatFavicon;
  useFavicon(faviconUrl);

  return (
    <ThemeContext.Provider
      value={useMemo(
        () => ({
          currentTheme: currentThemeId,
          selectedTheme: selectedThemeId,
          currentThemeLogo: currentLogo,
          currentThemeFavicon: config?.images?.chatFavicon,
          currentThemeWelcomeIcon: config?.images?.chatWelcomeIcon,
          setTheme,
          themes: config?.themes,
          isLoading,
        }),
        [
          currentThemeId,
          selectedThemeId,
          setTheme,
          config,
          currentLogo,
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
