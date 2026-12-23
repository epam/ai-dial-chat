import { execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { preparePublishPackageJson } from '../../../../tools/publish-lib-package-json.mjs';

const libRoot = resolve(import.meta.dirname, '../..');
const distDir = resolve(libRoot, 'dist');
const temporaryRoot = mkdtempSync(join(tmpdir(), 'attachment-canvas-pack-'));
const stagingDir = join(temporaryRoot, 'package');
const rawSource = readFileSync(resolve(libRoot, 'package.json'), 'utf-8');
const workspacePackageNames = new Set([
  '@epam/ai-dial-chat-shared',
  '@epam/ai-dial-sidebar',
]);

cpSync(distDir, stagingDir, { recursive: true });
writeFileSync(
  resolve(stagingDir, 'package.json'),
  JSON.stringify(
    preparePublishPackageJson(JSON.parse(rawSource), {
      version: '0.0.0-test.0',
      projectRoot: 'libs/attachment-canvas',
      isWorkspaceLib: (name) => workspacePackageNames.has(name),
      rawSource,
    }),
    null,
    2,
  ) + '\n',
);

const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const packOutput = execFileSync(
  npmCommand,
  ['pack', '--dry-run', '--json', '--ignore-scripts'],
  {
    cwd: stagingDir,
    encoding: 'utf-8',
    shell: process.platform === 'win32',
  },
);
const [artifact] = JSON.parse(packOutput);

afterAll(() => {
  rmSync(temporaryRoot, { recursive: true, force: true });
});

describe('publish-ready package artifact size', () => {
  it('stays within the OOXML-free compressed size budget', () => {
    /*
     * Raised from 75_000: the inline HTML widget's `loadKey` prop and its README rows
     * (Issue #9984); measured at 75,439.
     * Raised from 76_000: the full-width toggle, its labels and props, and the README's
     * full-width section (Issue #10139); measured at 76,141.
     */
    expect(artifact.size).toBeLessThanOrEqual(76_500);
  });

  it('stays within the OOXML-free unpacked size budget', () => {
    /*
     * Raised from 231_000: the lazy resolveSourceText "View source" fetch (#9099) added ~100 bytes.
     * Raised from 231_500: the srcdoc host-document postMessage flow (#9193) added ~2.4 KB.
     * Raised from 234_000: visualizer SEND_MESSAGE support added ~2 KB, mostly the
     * README's `onVisualizerSendMessage` section (+1.2 KB); measured at 235,399.
     * Raised from 236_000: translated code-block, formula and table labels threaded to
     * both markdown renderers plus their README rows added ~2.4 KB; measured at 237,788.
     * Raised from 238_500: the Tailwind v4 utilities appended to dist/index.css carry
     * `@property` registrations, the `@layer properties` fallback and Tailwind's license
     * banner (+1 KB over the v3 output); measured at 239,292.
     * Raised from 240_000: `@epam/ai-dial-react-pdf-highlighter` 0.3.0-dev.3 ships a larger
     * stylesheet, inlined into dist/PdfContent.css via pdf-vendor.css; measured at 241,076.
     * Raised from 242_000: provider-scoped useLatestCanvasRequest, its declaration
     * and README add ~1.35 KB; measured at 242,426.
     * Raised from 243_000: the `xlsxFormulaValueClassName` typography field, its README row and the kit
     * `dial-code-text`/`LiveRegion` adoption; measured at 243,014.
     * Raised from 244_000: every hardcoded canvas color moved onto an `AttachmentCanvasColors` field
     * (`headerBorder`, `focusOutline`, `codeBackground`, `mcpAppLoadingBackground`, `mcpAppStatusText`)
     * plus their README paragraph; measured at 244,617.
     * Raised from 245_500: hardcoded typography moved onto props (`codeClassName`,
     * `jsonCollapsedClassName`, `errorMessageClassName`, `CodeContent`/`PdfContent`/
     * `LazyContentBoundary` class props) plus their README lines; measured at 246,709.
     * Raised from 247_500: Retry for a failed file load (`onRetry`, `retryCanvas`,
     * `loadErrorRetryLabel`) plus its README paragraph; measured at 248,632.
     * Raised from 249_500: always-mounted `LiveRegion`s for load failures (LazyContentBoundary split
     * into a region-owning wrapper and an inner error catcher, PdfContent, MCP App, visualizer and
     * OOXML overlays); measured at 249,691.
     * Raised from 250_500: the translatable `loadingLabel` threaded to every canvas `Spinner`
     * plus its README lines; measured at 250,527.
     * Raised from 251_500: `@epam/pdf-highlighter-kit` 0.0.21 (required by
     * `@epam/ai-dial-react-pdf-highlighter` 0.3.1) ships a ~3.1 KB larger
     * pdf-highlight-viewer.css, inlined into dist/PdfContent.css; measured at 253,637.
     * Raised from 254_500: the live `mcpAppHostContext` prop threaded through the container,
     * panel, body and MCP App renderer, plus its README paragraph; measured at 255,672.
     * Raised from 256_500: `AttachmentCanvasBody` loads `McpAppCanvasRenderer` lazily behind a
     * `LazyContentBoundary` with retry, plus its README paragraph; measured at 256,958 before
     * the README paragraph.
     * Raised from 258_000: the `./mcp-app-renderer` subpath entry (its dist chunk, declaration
     * and `exports` row) plus its README section; measured at 258,291.
     * Raised from 259_000: the `PdfLoadingSkeleton` chunk, its constants and README text;
     * measured at 259,605.
     * Raised from 260_000: the `getLoadingContentType` routing helper and the README context
     * paragraph; measured at 260,621.
     * Raised from 261_000: the body's loading skeleton (`CanvasLoadingSkeleton`, one
     * `useSkeletonTiming` spanning the PDF stages, the boundary's external pending state) and
     * its README paragraph; measured at 264,978.
     * Raised from 266_000: PDF import and worker failures announced from the body's
     * always-mounted region, the skeleton kind held until the placeholder leaves, and
     * their README lines; measured at 266,272.
     * Raised from 267_000: `HtmlInlinePreview` with its `useHtmlPreviewFrame` and
     * `useLoadedHtml` hooks, the HTML-preview size constants, their declarations and the
     * README sections (inline HTML widgets, Issue #9984); measured at 281,293.
     * Raised from 282_000: the `loadKey` prop and the README's stylesheet and field notes
     * for the same widget; measured at 282,485.
     * Raised from 283_000: the full-width toggle, its labels and props, and the README's
     * full-width section (Issue #10139); measured at 285,046.
     */
    expect(artifact.unpackedSize).toBeLessThanOrEqual(285_500);
  });

  it('contains no private OOXML renderer or worker chunks', () => {
    const privateOoxmlFiles = artifact.files
      .map(({ path }) => path)
      .filter((path) =>
        /(?:^|\/)(?:docx|xlsx|pptx|render-worker-host|renderer-module-contract|bounded-raw-part-cache)-[\w-]+\.js$/.test(
          path,
        ),
      );

    expect(privateOoxmlFiles).toEqual([]);
  });
});
