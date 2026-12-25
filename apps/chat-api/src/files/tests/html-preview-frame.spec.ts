import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import {
  HTML_PREVIEW_FRAME_DOCUMENT,
  HTML_PREVIEW_FRAME_RENDER_MESSAGE,
  HTML_PREVIEW_FRAME_SIZE_MESSAGE,
  HTML_PREVIEW_FRAME_SIZE_SCRIPT,
} from '../html-preview-frame';

/*
 * The message types are duplicated so this Node-only service does not import
 * the browser-facing attachment-canvas package. Importing
 * `@epam/ai-dial-attachment-canvas` here would resolve to its built `dist`, so
 * the comparison would depend on whether the lib happens to be built — read
 * the lib's source constant instead.
 */
const LIB_CONSTANT_PATH = join(
  __dirname,
  '../../../../../libs/attachment-canvas/src/constants/html-preview.ts',
);

const readLibConstant = (name: string): string | undefined => {
  const source = readFileSync(LIB_CONSTANT_PATH, 'utf-8');
  return source.match(
    new RegExp(`export const ${name}\\s*=\\s*'([^']+)'`),
  )?.[1];
};

/** Returns the body of the inline script of the bootstrap document. */
const getBootstrapScript = (): string => {
  const match = HTML_PREVIEW_FRAME_DOCUMENT.match(
    /<body>\s*<script>([\s\S]*)<\/script>\s*<\/body>/,
  );
  if (match == null) throw new Error('bootstrap script not found');
  return match[1];
};

/** Runs the bootstrap script against a fake window and returns what it wrote. */
const runBootstrap = (message: {
  source: 'parent' | 'other';
  data: unknown;
}) => {
  const parent = {};
  const write = vi.fn();
  let listener: ((event: unknown) => void) | undefined;
  const fakeWindow = {
    parent,
    addEventListener: (_type: string, fn: (event: unknown) => void) => {
      listener = fn;
    },
    removeEventListener: vi.fn(),
  };
  runInNewContext(getBootstrapScript(), {
    window: fakeWindow,
    document: { open: vi.fn(), write, close: vi.fn() },
  });
  listener?.({
    source: message.source === 'parent' ? parent : {},
    data: message.data,
  });
  return write;
};

describe('HTML_PREVIEW_FRAME_RENDER_MESSAGE', () => {
  it('matches the constant @epam/ai-dial-attachment-canvas posts', () => {
    expect(readLibConstant('HTML_PREVIEW_FRAME_RENDER_MESSAGE')).toBe(
      HTML_PREVIEW_FRAME_RENDER_MESSAGE,
    );
  });
});

describe('HTML_PREVIEW_FRAME_SIZE_MESSAGE', () => {
  it('matches the constant @epam/ai-dial-attachment-canvas expects', () => {
    expect(readLibConstant('HTML_PREVIEW_FRAME_SIZE_MESSAGE')).toBe(
      HTML_PREVIEW_FRAME_SIZE_MESSAGE,
    );
  });
});

describe('bootstrap document', () => {
  it('writes the HTML unchanged when the render message does not ask for a size', () => {
    const write = runBootstrap({
      source: 'parent',
      data: {
        type: HTML_PREVIEW_FRAME_RENDER_MESSAGE,
        html: '<p>hi</p>',
      },
    });

    expect(write).toHaveBeenCalledExactlyOnceWith('<p>hi</p>');
  });

  it('does not treat a truthy non-true reportSize as a request', () => {
    const write = runBootstrap({
      source: 'parent',
      data: {
        type: HTML_PREVIEW_FRAME_RENDER_MESSAGE,
        html: '<p>hi</p>',
        reportSize: 'true',
      },
    });

    expect(write).toHaveBeenCalledExactlyOnceWith('<p>hi</p>');
  });

  it('appends only the fixed measuring script when reportSize is true', () => {
    const write = runBootstrap({
      source: 'parent',
      data: {
        type: HTML_PREVIEW_FRAME_RENDER_MESSAGE,
        html: '<p>hi</p>',
        reportSize: true,
        extra: 'must-not-appear',
        height: 12345,
      },
    });

    expect(write).toHaveBeenCalledExactlyOnceWith(
      `<!doctype html><p>hi</p>${HTML_PREVIEW_FRAME_SIZE_SCRIPT}`,
    );
    expect(write.mock.calls[0][0]).not.toContain('must-not-appear');
    expect(write.mock.calls[0][0]).not.toContain('12345');
  });

  it.each([
    ['a lowercase doctype', '<!doctype html><p>hi</p>'],
    ['an uppercase doctype', '<!DOCTYPE html><p>hi</p>'],
    ['a doctype after leading whitespace', '\n  <!doctype html><p>hi</p>'],
    [
      'a legacy doctype',
      '<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01//EN"><p>hi</p>',
    ],
  ])('keeps %s when the size is requested', (_name, html) => {
    const write = runBootstrap({
      source: 'parent',
      data: { type: HTML_PREVIEW_FRAME_RENDER_MESSAGE, html, reportSize: true },
    });

    expect(write).toHaveBeenCalledExactlyOnceWith(
      `${html}${HTML_PREVIEW_FRAME_SIZE_SCRIPT}`,
    );
  });

  it('puts a doctype in front of a document without one when the size is requested', () => {
    const html = '<html><body>Just one line of text</body></html>';
    const write = runBootstrap({
      source: 'parent',
      data: { type: HTML_PREVIEW_FRAME_RENDER_MESSAGE, html, reportSize: true },
    });

    expect(write).toHaveBeenCalledExactlyOnceWith(
      `<!doctype html>${html}${HTML_PREVIEW_FRAME_SIZE_SCRIPT}`,
    );
  });

  it('leaves a document without a doctype untouched when no size is requested', () => {
    const html = '<html><body>canvas preview</body></html>';
    const write = runBootstrap({
      source: 'parent',
      data: { type: HTML_PREVIEW_FRAME_RENDER_MESSAGE, html },
    });

    expect(write).toHaveBeenCalledExactlyOnceWith(html);
  });

  it('ignores a render message that does not come from the parent window', () => {
    const write = runBootstrap({
      source: 'other',
      data: {
        type: HTML_PREVIEW_FRAME_RENDER_MESSAGE,
        html: '<p>forged</p>',
        reportSize: true,
      },
    });

    expect(write).not.toHaveBeenCalled();
  });

  it('keeps the measuring script from closing the bootstrap script element', () => {
    expect(HTML_PREVIEW_FRAME_DOCUMENT.match(/<\/script>/g) ?? []).toHaveLength(
      1,
    );
  });
});

describe('HTML_PREVIEW_FRAME_SIZE_SCRIPT', () => {
  const runSizeScript = (offsetHeight: number) => {
    const postMessage = vi.fn();
    const frames: (() => void)[] = [];
    let observed: unknown;
    let notify: () => void = () => undefined;
    const documentElement = { offsetHeight };
    const body = HTML_PREVIEW_FRAME_SIZE_SCRIPT.replace(
      /^<script>|<\/script>$/g,
      '',
    );
    runInNewContext(body, {
      window: { parent: { postMessage } },
      document: { documentElement },
      isFinite,
      requestAnimationFrame: (fn: () => void) => frames.push(fn),
      ResizeObserver: class {
        constructor(callback: () => void) {
          notify = callback;
        }
        observe(target: unknown) {
          observed = target;
        }
      },
    });
    return {
      postMessage,
      documentElement,
      notify: () => notify(),
      flushFrame: () => frames.splice(0).forEach((fn) => fn()),
      getObserved: () => observed,
    };
  };

  it('observes the document element', () => {
    const run = runSizeScript(250);

    expect(run.getObserved()).toBe(run.documentElement);
  });

  it('posts the document height to the parent at most once per animation frame', () => {
    const run = runSizeScript(250);

    run.notify();
    run.notify();
    run.notify();
    run.flushFrame();

    expect(run.postMessage).toHaveBeenCalledExactlyOnceWith(
      { type: HTML_PREVIEW_FRAME_SIZE_MESSAGE, height: 250 },
      '*',
    );

    run.notify();
    run.flushFrame();
    expect(run.postMessage).toHaveBeenCalledTimes(2);
  });

  it('posts nothing for a non-finite height', () => {
    const run = runSizeScript(Number.NaN);

    run.notify();
    run.flushFrame();

    expect(run.postMessage).not.toHaveBeenCalled();
  });
});
