import { copyFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createJiti } from 'jiti';
import { chromium } from 'playwright';
import { build } from 'vite';

const workspace = resolve(import.meta.dirname, '../../..');
const jiti = createJiti(import.meta.url);
export const { createFrontendMiddleware } = jiti(
  '../../chat-api/src/app/static-assets.ts',
);
export const {
  createHelmetOptions,
  createHtmlPreviewCspHeader,
  CspMode,
  CSP_NONCE_PLACEHOLDER,
  mergeImageOrigins,
} = jiti('../../chat-api/src/config/csp.ts');

export const { applyHtmlPreviewCsp } = jiti(
  '../../chat-api/src/common/utils/html-preview-headers.ts',
);

export const {
  HTML_PREVIEW_FRAME_DOCUMENT,
  HTML_PREVIEW_FRAME_RENDER_MESSAGE,
} = jiti('../../chat-api/src/files/html-preview-frame.ts');

export const launchBrowser = (args = []) =>
  chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args,
  });

const scripts = ['theme-init.js', 'boot-prefetch.js'];
export const fixtureHead = scripts
  .map((name) => `<script src="/${name}"></script>`)
  .join('');

export const buildFixture = async (fixture, output, plugins = []) => {
  await mkdir(output, { recursive: true });
  await mkdir(join(fixture, 'public'), { recursive: true });
  for (const script of scripts) {
    await copyFile(
      join(workspace, 'apps/chat/public', script),
      join(fixture, 'public', script),
    );
  }
  await build({
    configFile: join(workspace, 'apps/chat/vite.config.mts'),
    root: fixture,
    plugins,
    logLevel: 'error',
    build: { outDir: output, reportCompressedSize: false },
  });
};
