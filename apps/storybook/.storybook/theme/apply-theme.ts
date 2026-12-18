import { applyThemeColors, ColorScheme } from '@epam/ai-dial-chat-hooks/utils';
import type { ThemeTokens } from './load-dark-theme';

/**
 * Applies a theme to the preview iframe's `<html>`, the element
 * `ThemeProvider` writes to in the application, so portal content (popups,
 * tooltips, menus) is themed too. `dark` writes the fetched tokens; without
 * them, or for `light`, the fallbacks inside `tools/tailwind/theme.css` apply.
 */
export const applyStorybookTheme = (
  root: HTMLElement,
  scheme: ColorScheme,
  darkTokens: ThemeTokens | null,
): void => {
  applyThemeColors(
    root,
    scheme === ColorScheme.Dark ? (darkTokens ?? undefined) : undefined,
  );
  root.style.colorScheme = scheme;
};
