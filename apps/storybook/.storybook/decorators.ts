import { ColorScheme } from '@epam/ai-dial-chat-hooks/utils';
import type { Decorator, Loader } from '@storybook/react-vite';
import { applyStorybookTheme } from './theme/apply-theme';
import { loadDarkTheme, type ThemeTokens } from './theme/load-dark-theme';

/** Text direction of the preview, set on `<html>` the way `apps/chat` does. */
export enum Direction {
  Ltr = 'ltr',
  Rtl = 'rtl',
}

/** Language written next to the direction. Libraries never read it; RTL needs a matching one. */
const DIRECTION_LANGUAGE: Record<Direction, string> = {
  [Direction.Ltr]: 'en',
  [Direction.Rtl]: 'ar',
};

const DARK_TOKENS_KEY = 'darkTokens';

/** Fetches the dark palette (once) when the `dark` theme is selected. */
export const loadThemeTokens: Loader = async ({ globals }) =>
  globals['theme'] === ColorScheme.Dark
    ? { [DARK_TOKENS_KEY]: await loadDarkTheme() }
    : {};

export const withTheme: Decorator = (Story, context) => {
  const scheme =
    context.globals['theme'] === ColorScheme.Dark
      ? ColorScheme.Dark
      : ColorScheme.Light;
  const darkTokens = (context.loaded[DARK_TOKENS_KEY] ??
    null) as ThemeTokens | null;

  applyStorybookTheme(document.documentElement, scheme, darkTokens);
  return Story();
};

export const withDirection: Decorator = (Story, context) => {
  const direction =
    context.globals['direction'] === Direction.Rtl
      ? Direction.Rtl
      : Direction.Ltr;

  document.documentElement.dir = direction;
  document.documentElement.lang = DIRECTION_LANGUAGE[direction];
  return Story();
};
