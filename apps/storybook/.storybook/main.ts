import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { StorybookConfig } from '@storybook/react-vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defaultClientConditions, mergeConfig } from 'vite';
import { getLibraryStoryEntries } from './stories.mjs';

const getAbsolutePath = (value: string): string =>
  dirname(fileURLToPath(import.meta.resolve(`${value}/package.json`)));

const nodeModulesDirectory = fileURLToPath(
  new URL('../../../node_modules', import.meta.url),
);
const libsDirectory = fileURLToPath(new URL('../../../libs', import.meta.url));

const config: StorybookConfig = {
  stories: getLibraryStoryEntries(libsDirectory, '../../../libs'),
  addons: [],
  framework: getAbsolutePath('@storybook/react-vite'),
  /* No `viteConfigPath` and no workspace aliases: workspace packages resolve to their
     `src` through the `@epam/source` export condition each library declares,
     so a clean checkout needs no built `dist`. */
  viteFinal: (viteConfig) =>
    mergeConfig(viteConfig, {
      resolve: {
        conditions: ['@epam/source', ...defaultClientConditions],
        /* Third-party stylesheets the PDF viewer imports by a subpath their
           packages do not list in `exports`; `apps/chat` and the
           attachment-canvas build carry the same two aliases. */
        alias: {
          '@epam/ai-dial-react-pdf-highlighter/styles.css': resolve(
            nodeModulesDirectory,
            '@epam/ai-dial-react-pdf-highlighter/dist/index.css',
          ),
          '@epam/pdf-highlighter-kit/dist/pdf-highlight-viewer.css': resolve(
            nodeModulesDirectory,
            '@epam/pdf-highlighter-kit/dist/pdf-highlight-viewer.css',
          ),
        },
      },
      plugins: [react(), tailwindcss()],
    }),
};

export default config;
