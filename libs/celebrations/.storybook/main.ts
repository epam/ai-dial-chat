import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { StorybookConfig } from '@storybook/react-vite';
import tailwindcss from '@tailwindcss/vite';
import { defaultClientConditions } from 'vite';

const getAbsolutePath = (value: string): string =>
  dirname(fileURLToPath(import.meta.resolve(`${value}/package.json`)));

/*
 * The library build appends Tailwind utilities to dist/index.css and emits
 * declarations; Storybook compiles its own utilities through preview.css.
 */
const LIBRARY_ONLY_PLUGINS = new Set(['vite:dts', 'lib-tailwind-utilities']);

const config: StorybookConfig = {
  stories: ['../src/**/*.stories.@(ts|tsx)'],
  addons: [],
  framework: {
    name: getAbsolutePath('@storybook/react-vite'),
    options: {
      builder: {
        viteConfigPath: 'vite.config.mts',
      },
    },
  },
  /*
   * The library's own build mode and declaration emit do not belong in a
   * Storybook bundle, which is an application.
   */
  viteFinal: (viteConfig) => ({
    ...viteConfig,
    /*
     * Workspace peers resolve from source, as in the library's tests: a clean
     * checkout has no built dist for them.
     */
    resolve: {
      ...viteConfig.resolve,
      conditions: ['@epam/source', ...defaultClientConditions],
      alias: {
        ...viteConfig.resolve?.alias,
        '@epam/ai-dial-chat-shared': resolve(
          dirname(fileURLToPath(import.meta.url)),
          '../../chat-shared/src/index.ts',
        ),
        /*
         * Story-only: the borrowing scenes measure the real composer and
         * starters (`ConversationInputHostPage`); the library never imports them.
         */
        '@epam/ai-dial-conversation-input': resolve(
          dirname(fileURLToPath(import.meta.url)),
          '../../conversation-input/src/index.ts',
        ),
        '@epam/ai-dial-attachment-input': resolve(
          dirname(fileURLToPath(import.meta.url)),
          '../../attachment-input/src/index.ts',
        ),
        '@epam/ai-dial-starter-buttons': resolve(
          dirname(fileURLToPath(import.meta.url)),
          '../../starter-buttons/src/index.ts',
        ),
      },
    },
    build: { ...viteConfig.build, lib: false },
    plugins: [
      ...(viteConfig.plugins ?? [])
        .flat()
        .filter(
          (plugin) =>
            !(
              plugin &&
              typeof plugin === 'object' &&
              'name' in plugin &&
              LIBRARY_ONLY_PLUGINS.has(plugin.name)
            ),
        ),
      tailwindcss(),
    ],
  }),
};

export default config;
