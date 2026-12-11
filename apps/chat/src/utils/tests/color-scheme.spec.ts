import { ColorScheme } from '@epam/ai-dial-chat-hooks/utils';
import {
  CodeBlockTheme,
  VisualizerColorScheme,
} from '@epam/ai-dial-chat-shared';
import { EditorThemes } from '@epam/ai-dial-ui-kit';
import { describe, expect, it } from 'vitest';
import {
  toCodeBlockTheme,
  toEditorTheme,
  toVisualizerColorScheme,
} from '../color-scheme';

describe('color-scheme mappers', () => {
  it.each([
    [
      ColorScheme.Light,
      CodeBlockTheme.Light,
      EditorThemes.light,
      VisualizerColorScheme.Light,
    ],
    [
      ColorScheme.Dark,
      CodeBlockTheme.Dark,
      EditorThemes.dark,
      VisualizerColorScheme.Dark,
    ],
  ])(
    'maps the %s scheme to its code block, editor and visualizer variants',
    (scheme, codeBlock, editor, visualizer) => {
      expect(toCodeBlockTheme(scheme)).toBe(codeBlock);
      expect(toEditorTheme(scheme)).toBe(editor);
      expect(toVisualizerColorScheme(scheme)).toBe(visualizer);
    },
  );
});
