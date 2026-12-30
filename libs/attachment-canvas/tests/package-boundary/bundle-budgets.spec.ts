import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  collectStaticImportClosure,
  measureFiles,
} from './static-import-closure';

/*
 * Regression budgets for the package's own build output — resolved from the
 * real measurements this change's group 6 recorded (see `design.md`'s Open
 * Questions), not guessed in advance. Each ceiling carries roughly 20-75%
 * headroom over the measured byte count: enough to absorb ordinary code
 * growth in this lib, but tight enough that re-bundling a private copy of an
 * externalized peer (Decision 2's defect) — which adds hundreds of KB, not a
 * few — trips it immediately.
 *
 * The entry closure budget was re-measured for the Office-citation-highlighting
 * change (`openspec/changes/archive/2026-09-10-highlight-office-document-annotations`): highlight
 * state, the overlay JSX, and the two new labels are genuinely eager-path code
 * in `OoxmlContent` (they decide the acquisition branch and render
 * unconditionally on every mount), while the rect-resolution math itself
 * (`ooxml-highlight-geometry.ts`) and the per-format highlight-surface
 * factories (`ooxml-highlight-surfaces.ts`) were moved behind the same dynamic
 * import as the format they serve, keeping them out of this closure.
 *
 * It was re-measured again for the inline-HTML-preview CSP fix (Issue #9193):
 * `HtmlContent` now hands `srcdoc` to a host document over `postMessage` and
 * remounts the frame per content and per "View source" round-trip. That logic
 * runs on every HTML preview mount, so it is eager-path code; the closure grew
 * to 55,239 / 16,093 and both ceilings were reset to ~20% headroom.
 *
 * The gzip ceiling was raised from 19,500 to 20,000 when the canvas body
 * replaced its loading spinner with a timed kit skeleton
 * (`CanvasLoadingSkeleton`): the placeholder is the first thing the body
 * shows, so it is eager-path code; the closure measured 19,511 gzip.
 *
 * Both entry ceilings were raised for the inline HTML widgets change (Issue #9984):
 * `HtmlInlinePreview` (and the `useHtmlPreviewFrame` and `useLoadedHtml` hooks it is
 * built from) is exported from the package root, so its code is part of the static
 * closure. Raw 66,500 -> 69,000 and gzip 20,000 -> 21,000; the closure measured
 * 68,358 / 20,719. The component stays out of `apps/chat`'s first paint, which
 * reaches it only through the lazy message chunk.
 *
 * `dist/index.css` grew from 4,015 to 8,888 bytes when the build started
 * appending the Tailwind utilities this package's components reference
 * (tools/vite-lib-tailwind-utilities.mjs). Those bytes are layout the
 * components always needed; before, a host without its own Tailwind build
 * rendered them unpositioned.
 *
 * Measured on this change's final build (raw / gzip):
 *   entry static JS closure  55,239 / 16,093
 *   dist/index.css             8,888 /  2,784
 *   dist/PdfContent-*.js        7,012 /  2,824
 *   dist/PdfContent.css        16,398 /  4,540
 */

const distDir = resolve(__dirname, '../../dist');

const sizeOf = (fileName: string) => {
  const filePath = resolve(distDir, fileName);
  return {
    raw: statSync(filePath).size,
    gzip: gzipSync(readFileSync(filePath)).length,
  };
};

describe('entry static JavaScript closure size budget', () => {
  const { raw, gzip } = measureFiles(
    collectStaticImportClosure(resolve(distDir, 'index.js')),
  );

  it('stays within the eager-entry raw size budget', () => {
    /*
     * Raised from 69_000: the full-width toggle in the canvas header and its
     * provider state (Issue #10139); measured at 69,286.
     */
    expect(raw).toBeLessThanOrEqual(69_500);
  });

  it('stays within the eager-entry gzip size budget', () => {
    /* Raised from 21_000: the full-width toggle (Issue #10139); measured at 21,045. */
    expect(gzip).toBeLessThanOrEqual(21_200);
  });
});

describe('dist/index.css size budget', () => {
  const { raw, gzip } = sizeOf('index.css');

  it('stays within the base-stylesheet raw size budget', () => {
    expect(raw).toBeLessThanOrEqual(12_000);
  });

  it('stays within the base-stylesheet gzip size budget', () => {
    expect(gzip).toBeLessThanOrEqual(3_600);
  });
});

describe('dist/PdfContent-*.js chunk size budget', () => {
  const pdfChunkFileName = readdirSync(distDir).find((file) =>
    /^PdfContent-.*\.js$/.test(file),
  ) as string;
  const { raw, gzip } = sizeOf(pdfChunkFileName);

  it('stays within the lazy PDF chunk raw size budget', () => {
    expect(raw).toBeLessThanOrEqual(12_000);
  });

  it('stays within the lazy PDF chunk gzip size budget', () => {
    expect(gzip).toBeLessThanOrEqual(5_000);
  });
});

describe('dist/PdfContent.css size budget', () => {
  const { raw, gzip } = sizeOf('PdfContent.css');

  it('stays within the PDF-only stylesheet raw size budget', () => {
    expect(raw).toBeLessThanOrEqual(24_000);
  });

  it('stays within the PDF-only stylesheet gzip size budget', () => {
    expect(gzip).toBeLessThanOrEqual(7_000);
  });
});
