import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HTML_PREVIEW_FRAME_RENDER_MESSAGE,
  HTML_PREVIEW_FRAME_SIZE_MESSAGE,
} from '../../../constants/html-preview';
import {
  type HtmlPreviewFrameSizeLimits,
  useHtmlPreviewFrame,
} from '../useHtmlPreviewFrame';

const LIMITS: HtmlPreviewFrameSizeLimits = {
  minHeight: 100,
  maxHeight: '60dvh',
};

const makeFrame = () => {
  const postMessage = vi.fn();
  const contentWindow = { postMessage } as unknown as Window;
  const iframe = { contentWindow } as unknown as HTMLIFrameElement;
  return { iframe, contentWindow, postMessage };
};

const setup = (
  sizeLimits?: HtmlPreviewFrameSizeLimits,
  html: string | null = '<p>hi</p>',
) => {
  const frame = makeFrame();
  const iframeRef = { current: frame.iframe };
  const view = renderHook(
    (props: { html: string | null }) =>
      useHtmlPreviewFrame({
        iframeRef,
        html: props.html ?? undefined,
        sizeLimits,
      }),
    { initialProps: { html: html as string | null } },
  );
  return { ...frame, ...view };
};

const sendFrom = (source: unknown, data: unknown) => {
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', { source: source as Window, data }),
    );
  });
};

const sizeMessage = (height: unknown) => ({
  type: HTML_PREVIEW_FRAME_SIZE_MESSAGE,
  height,
});

describe('useHtmlPreviewFrame — render message', () => {
  it('posts the HTML once per frame window, without reportSize by default', () => {
    const { result, postMessage } = setup();

    result.current.postRenderMessage();
    result.current.postRenderMessage();

    expect(postMessage).toHaveBeenCalledOnce();
    expect(postMessage).toHaveBeenCalledWith(
      { type: HTML_PREVIEW_FRAME_RENDER_MESSAGE, html: '<p>hi</p>' },
      '*',
    );
    expect(result.current.frameStyle).toBeUndefined();
  });

  it('posts nothing while there is no HTML', () => {
    const { result, postMessage } = setup(undefined, null);

    result.current.postRenderMessage();

    expect(postMessage).not.toHaveBeenCalled();
  });

  it('asks for the size when limits are given', () => {
    const { result, postMessage } = setup(LIMITS);

    result.current.postRenderMessage();

    expect(postMessage).toHaveBeenCalledWith(
      {
        type: HTML_PREVIEW_FRAME_RENDER_MESSAGE,
        html: '<p>hi</p>',
        reportSize: true,
      },
      '*',
    );
  });
});

describe('useHtmlPreviewFrame — size reporting off', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('adds no message listener', () => {
    const add = vi.spyOn(window, 'addEventListener');

    setup();

    expect(add.mock.calls.filter(([type]) => type === 'message')).toHaveLength(
      0,
    );
  });
});

describe('useHtmlPreviewFrame — size reporting on', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('starts at the minimum height and keeps it when no size message arrives', () => {
    const { result } = setup(LIMITS);

    expect(result.current.frameStyle).toEqual({
      height: 100,
      maxHeight: '60dvh',
    });
  });

  it('applies an accepted height from its own frame', () => {
    const { result, contentWindow } = setup(LIMITS);

    sendFrom(contentWindow, sizeMessage(300.2));

    expect(result.current.frameStyle?.height).toBe(301);
  });

  it('ignores a message from any other window', () => {
    const { result } = setup(LIMITS);

    sendFrom({} as Window, sizeMessage(300));
    sendFrom(window, sizeMessage(300));
    sendFrom(null, sizeMessage(300));

    expect(result.current.frameStyle?.height).toBe(100);
  });

  it.each([
    ['a string', '300'],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['negative infinity', Number.NEGATIVE_INFINITY],
    ['a negative number', -5],
    ['zero', 0],
    ['null', null],
    ['missing', undefined],
  ])('ignores a non-positive-finite height: %s', (_name, height) => {
    const { result, contentWindow } = setup(LIMITS);

    sendFrom(contentWindow, sizeMessage(height));

    expect(result.current.frameStyle?.height).toBe(100);
  });

  it('ignores messages of another type or shape', () => {
    const { result, contentWindow } = setup(LIMITS);

    sendFrom(contentWindow, { type: 'other', height: 300 });
    sendFrom(contentWindow, 'dial-html-preview:size');
    sendFrom(contentWindow, null);

    expect(result.current.frameStyle?.height).toBe(100);
  });

  it('raises a small height to the minimum', () => {
    const { result, contentWindow } = setup(LIMITS);

    sendFrom(contentWindow, sizeMessage(20));

    expect(result.current.frameStyle?.height).toBe(100);
  });

  it('clamps to a numeric maximum', () => {
    const { result, contentWindow } = setup({ minHeight: 100, maxHeight: 500 });

    sendFrom(contentWindow, sizeMessage(99999));

    expect(result.current.frameStyle).toEqual({ height: 500 });
  });

  it('leaves a CSS-length maximum to the browser through maxHeight', () => {
    const { result, contentWindow } = setup(LIMITS);

    sendFrom(contentWindow, sizeMessage(99999));

    expect(result.current.frameStyle).toEqual({
      height: 99999,
      maxHeight: '60dvh',
    });
  });

  it('returns to the minimum when the HTML changes', () => {
    const { result, contentWindow, rerender } = setup(LIMITS);
    sendFrom(contentWindow, sizeMessage(300));
    expect(result.current.frameStyle?.height).toBe(300);

    rerender({ html: '<p>other</p>' });

    expect(result.current.frameStyle?.height).toBe(100);
  });

  it('removes its single listener on unmount', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');

    const { unmount } = setup(LIMITS);
    const added = add.mock.calls.filter(([type]) => type === 'message');
    expect(added).toHaveLength(1);

    unmount();

    const removed = remove.mock.calls.filter(([type]) => type === 'message');
    expect(removed).toHaveLength(1);
    expect(removed[0][1]).toBe(added[0][1]);
  });
});
