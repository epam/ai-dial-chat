import '@fontsource-variable/inter/wght.css';
import '@epam/ai-dial-ui-kit/styles.css';
import './preview.css';
import { ColorScheme } from '@epam/ai-dial-chat-hooks/utils';
import type { Preview } from '@storybook/react-vite';
import {
  Direction,
  loadPreviewFonts,
  loadThemeTokens,
  withDirection,
  withTheme,
} from './decorators';

/* Sizes of the celebrations baseline matrix. Both sit inside the `mobile`
   (max 1279px) and `desktop` (min 1280px) Tailwind breakpoints. */
const VIEWPORTS = {
  mobile: {
    name: 'Mobile',
    styles: { width: '390px', height: '844px' },
    type: 'mobile',
  },
  desktop: {
    name: 'Desktop',
    styles: { width: '1440px', height: '900px' },
    type: 'desktop',
  },
} as const;

const preview: Preview = {
  parameters: {
    layout: 'padded',
    viewport: { options: VIEWPORTS },
  },
  initialGlobals: {
    theme: ColorScheme.Light,
    direction: Direction.Ltr,
  },
  globalTypes: {
    theme: {
      description: 'Colour theme (dark needs VITE_THEME_COLORS_API_URL)',
      toolbar: {
        title: 'Theme',
        icon: 'mirror',
        dynamicTitle: true,
        items: [
          { value: ColorScheme.Light, title: 'Light' },
          { value: ColorScheme.Dark, title: 'Dark' },
        ],
      },
    },
    direction: {
      description: 'Text direction',
      toolbar: {
        title: 'Direction',
        icon: 'transfer',
        dynamicTitle: true,
        items: [
          { value: Direction.Ltr, title: 'LTR' },
          { value: Direction.Rtl, title: 'RTL' },
        ],
      },
    },
  },
  loaders: [loadPreviewFonts, loadThemeTokens],
  decorators: [withTheme, withDirection],
};

export default preview;
