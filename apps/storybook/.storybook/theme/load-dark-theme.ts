/** Name of the environment variable that points at a themes service. */
export const THEME_COLORS_URL_VARIABLE = 'VITE_THEME_COLORS_API_URL';

/** Colour tokens of one theme: token name (without `--`) to CSS value. */
export type ThemeTokens = Readonly<Record<string, string>>;

interface ThemeListing {
  id?: string;
  displayName?: string;
  colors?: ThemeTokens;
}

const DARK_THEME_NAME = 'dark';

const toThemeList = (payload: unknown): ThemeListing[] => {
  if (Array.isArray(payload)) return payload as ThemeListing[];

  if (payload && typeof payload === 'object' && 'themes' in payload) {
    const { themes } = payload as { themes?: unknown };
    return Array.isArray(themes) ? (themes as ThemeListing[]) : [];
  }

  return [];
};

const isNamed = (
  theme: ThemeListing,
  name: string,
  key: 'id' | 'displayName',
) => theme[key]?.toLowerCase() === name;

/** Picks the `dark` theme by `id`, then by `displayName`, as the kit's own Storybook does. */
const findDarkTheme = (themes: ThemeListing[]): ThemeListing | undefined =>
  themes.find((theme) => isNamed(theme, DARK_THEME_NAME, 'id')) ??
  themes.find((theme) => isNamed(theme, DARK_THEME_NAME, 'displayName'));

const warnLightFallback = (reason: string): void => {
  console.warn(
    `Storybook dark theme is unavailable (${reason}); stories stay light. ` +
      `Set ${THEME_COLORS_URL_VARIABLE} in apps/storybook/.env.local, see apps/storybook/README.md.`,
  );
};

const fetchDarkTheme = async (url: string): Promise<ThemeTokens | null> => {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      warnLightFallback(`the request returned ${response.status}`);
      return null;
    }

    const colors = findDarkTheme(toThemeList(await response.json()))?.colors;
    if (!colors) {
      warnLightFallback(
        'the response has no "dark" theme; the URL must serve the themes ' +
          'catalog, for example https://<themes-host>/config.json',
      );
      return null;
    }

    return colors;
  } catch (error) {
    warnLightFallback(
      error instanceof Error ? error.message : 'the request failed',
    );
    return null;
  }
};

let cached: Promise<ThemeTokens | null> | undefined;

/**
 * Loads the dark palette from the themes service once per session. Resolves to
 * `null` (after one `console.warn`) when the URL is unset, the request fails
 * or the response has no `dark` theme, so the story keeps the light tokens.
 */
export const loadDarkTheme = (
  url: string | undefined = import.meta.env[THEME_COLORS_URL_VARIABLE],
): Promise<ThemeTokens | null> => {
  cached ??= url
    ? fetchDarkTheme(url)
    : Promise.resolve().then(() => {
        warnLightFallback(`${THEME_COLORS_URL_VARIABLE} is not set`);
        return null;
      });

  return cached;
};

/** Forgets the cached request; for tests. */
export const resetDarkThemeCache = (): void => {
  cached = undefined;
};
