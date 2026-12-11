import { ColorScheme } from '@epam/ai-dial-chat-hooks/utils';
import {
  CodeBlockTheme,
  VisualizerColorScheme,
} from '@epam/ai-dial-chat-shared';
import { EditorThemes } from '@epam/ai-dial-ui-kit';

/*
 * Maps the resolved theme's colour scheme (`useTheme().colorScheme`) onto the
 * light/dark variants of the components that only know two looks. No module
 * derives a scheme from a theme ID; it reads it from `ThemeContext` and maps
 * it here.
 */

/** Syntax-highlighting theme of code blocks for the scheme. */
export const toCodeBlockTheme = (scheme: ColorScheme): CodeBlockTheme =>
  scheme === ColorScheme.Dark ? CodeBlockTheme.Dark : CodeBlockTheme.Light;

/** Editor (Monaco) theme for the scheme. */
export const toEditorTheme = (scheme: ColorScheme): EditorThemes =>
  scheme === ColorScheme.Dark ? EditorThemes.dark : EditorThemes.light;

/** Scheme sent to custom viewers, visualizers and the app editor. */
export const toVisualizerColorScheme = (
  scheme: ColorScheme,
): VisualizerColorScheme =>
  scheme === ColorScheme.Dark
    ? VisualizerColorScheme.Dark
    : VisualizerColorScheme.Light;
