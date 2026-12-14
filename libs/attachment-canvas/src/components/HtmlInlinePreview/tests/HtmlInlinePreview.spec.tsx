import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  expectDrawnSkeletonLifecycle,
  expectFastLoadWithoutSkeleton,
} from '../../../../../../tools/testing/skeleton.mjs';
import {
  HTML_PREVIEW_FRAME_RENDER_MESSAGE,
  HTML_PREVIEW_FRAME_SIZE_MESSAGE,
} from '../../../constants/html-preview';
import { HtmlLoadStatus } from '../../../types/attachment-canvas';
import { HtmlInlinePreview } from '../HtmlInlinePreview';
import {
  type HtmlInlinePreviewProps,
  type HtmlInlinePreviewViewProps,
  HtmlInlinePreviewView,
} from '../HtmlInlinePreviewView';

const BOOTSTRAP_URL = '/bootstrap/html-preview-frame';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

const defer = <T,>(): Deferred<T> => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const renderPreview = (props: Partial<HtmlInlinePreviewProps> = {}) =>
  render(
    <HtmlInlinePreview
      loadHtml={() => Promise.resolve('<p>hi</p>')}
      bootstrapUrl={BOOTSTRAP_URL}
      onOpenInCanvas={vi.fn()}
      onDownload={vi.fn()}
      {...props}
    />,
  );

const sendFrom = (source: unknown, data: unknown) => {
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', { source: source as Window, data }),
    );
  });
};

describe('HtmlInlinePreview — iframe', () => {
  it('renders no iframe until the HTML text is ready', async () => {
    const pending = defer<string | null>();
    renderPreview({ loadHtml: () => pending.promise });

    expect(screen.queryByTitle('HTML content')).toBeNull();

    await act(async () => pending.resolve('<p>hi</p>'));

    expect(await screen.findByTitle('HTML content')).toBeTruthy();
  });

  it('sandboxes the iframe with allow-scripts only and loads the bootstrap URL', async () => {
    renderPreview({ title: 'Report.html' });

    const iframe = await screen.findByTitle('Report.html');

    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts');
    expect(iframe.getAttribute('src')).toBe(BOOTSTRAP_URL);
    expect(iframe.hasAttribute('srcdoc')).toBe(false);
  });

  it('titles the iframe from labels.frameTitle when the attachment has no title', async () => {
    renderPreview({ title: '  ', labels: { frameTitle: 'Widget' } });

    expect(await screen.findByTitle('Widget')).toBeTruthy();
  });

  it('defaults the iframe title to "HTML content"', async () => {
    renderPreview();

    expect(await screen.findByTitle('HTML content')).toBeTruthy();
  });

  it('shows the title in the header', async () => {
    renderPreview({ title: 'Report.html' });

    expect(await screen.findByText('Report.html')).toBeTruthy();
  });

  it('posts the HTML to the iframe once it loads and asks for the size', async () => {
    renderPreview();
    const iframe = await screen.findByTitle('HTML content');
    const postMessage = vi.spyOn(
      (iframe as HTMLIFrameElement).contentWindow as Window,
      'postMessage',
    );

    fireEvent.load(iframe);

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

describe('HtmlInlinePreview — height', () => {
  it('caps the height at half of the viewport by default', async () => {
    renderPreview();

    const iframe = await screen.findByTitle('HTML content');

    expect(iframe.style.maxHeight).toBe('50dvh');
  });

  it('starts at the minimum height', async () => {
    renderPreview({ minHeight: 120, maxHeight: 500 });

    const iframe = await screen.findByTitle('HTML content');

    expect(iframe.style.height).toBe('120px');
  });

  it('follows a size message from its own iframe within the limits, ignoring forged ones', async () => {
    renderPreview({ minHeight: 100, maxHeight: 500 });
    const iframe = (await screen.findByTitle(
      'HTML content',
    )) as HTMLIFrameElement;
    const message = (height: number) => ({
      type: HTML_PREVIEW_FRAME_SIZE_MESSAGE,
      height,
    });

    sendFrom(iframe.contentWindow, message(300));
    expect(iframe.style.height).toBe('300px');

    sendFrom(window, message(450));
    expect(iframe.style.height).toBe('300px');

    sendFrom(iframe.contentWindow, message(99999));
    expect(iframe.style.height).toBe('500px');
  });
});

describe('HtmlInlinePreview — actions', () => {
  it('exposes open-in-canvas and download by name and calls their callbacks', async () => {
    const onOpenInCanvas = vi.fn();
    const onDownload = vi.fn();
    renderPreview({ onOpenInCanvas, onDownload });

    expect(
      screen.getByRole('toolbar', { name: 'HTML content actions' }),
    ).toBeTruthy();
    await userEvent.click(
      screen.getByRole('button', { name: 'Open in canvas' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Download' }));

    expect(onOpenInCanvas).toHaveBeenCalledOnce();
    expect(onDownload).toHaveBeenCalledOnce();
  });

  it('takes the action names and the toolbar name from labels', () => {
    renderPreview({
      labels: {
        actionsLabel: 'Actions X',
        openInCanvasLabel: 'Open X',
        downloadLabel: 'Save X',
      },
    });

    expect(screen.getByRole('toolbar', { name: 'Actions X' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open X' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save X' })).toBeTruthy();
  });
});

describe('HtmlInlinePreview — opened in canvas', () => {
  it('shows the message instead of the iframe and keeps the actions', async () => {
    const { rerender } = renderPreview();
    expect(await screen.findByTitle('HTML content')).toBeTruthy();

    rerender(
      <HtmlInlinePreview
        loadHtml={() => Promise.resolve('<p>hi</p>')}
        bootstrapUrl={BOOTSTRAP_URL}
        onOpenInCanvas={vi.fn()}
        onDownload={vi.fn()}
        isOpenedInCanvas
      />,
    );

    expect(screen.queryByTitle('HTML content')).toBeNull();
    expect(screen.getAllByText('Opened in canvas').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
  });
});

describe('HtmlInlinePreview — load failure', () => {
  it('shows and announces the error and keeps the actions usable', async () => {
    renderPreview({ loadHtml: () => Promise.reject(new Error('boom')) });

    expect(
      await screen.findAllByText('Failed to load HTML content'),
    ).toHaveLength(2);
    expect(screen.getByRole('status').textContent).toBe(
      'Failed to load HTML content',
    );
    expect(screen.queryByTitle('HTML content')).toBeNull();
    expect(screen.getByRole('button', { name: 'Open in canvas' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
  });
});

describe('HtmlInlinePreview — unavailable', () => {
  it('calls onUnavailable once and renders nothing when the text is null', async () => {
    const onUnavailable = vi.fn();
    const { container } = renderPreview({
      loadHtml: () => Promise.resolve(null),
      onUnavailable,
    });

    await act(async () => undefined);

    expect(onUnavailable).toHaveBeenCalledOnce();
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(container.innerHTML).toBe('');
  });
});

describe('HtmlInlinePreview — stale results', () => {
  it('drops a result that arrives after unmount', async () => {
    const pending = defer<string | null>();
    const onUnavailable = vi.fn();
    const { unmount } = renderPreview({
      loadHtml: () => pending.promise,
      onUnavailable,
    });

    unmount();
    await act(async () => pending.resolve(null));

    expect(onUnavailable).not.toHaveBeenCalled();
  });

  it('drops a result of a resolver that was replaced', async () => {
    const first = defer<string | null>();
    const onUnavailable = vi.fn();
    const loadFirst = () => first.promise;
    const loadSecond = () => Promise.resolve('<p>second</p>');
    const { rerender } = renderPreview({ loadHtml: loadFirst, onUnavailable });

    rerender(
      <HtmlInlinePreview
        loadHtml={loadSecond}
        bootstrapUrl={BOOTSTRAP_URL}
        onOpenInCanvas={vi.fn()}
        onDownload={vi.fn()}
        onUnavailable={onUnavailable}
      />,
    );
    expect(await screen.findByTitle('HTML content')).toBeTruthy();
    await act(async () => first.resolve(null));

    expect(onUnavailable).not.toHaveBeenCalled();
    expect(screen.getByTitle('HTML content')).toBeTruthy();
  });

  it('does not call a stable resolver again on re-render', async () => {
    const loadHtml = vi.fn(() => Promise.resolve('<p>hi</p>'));
    const { rerender } = renderPreview({ loadHtml });
    await screen.findByTitle('HTML content');

    rerender(
      <HtmlInlinePreview
        loadHtml={loadHtml}
        bootstrapUrl={BOOTSTRAP_URL}
        onOpenInCanvas={vi.fn()}
        onDownload={vi.fn()}
        title="Other"
      />,
    );

    expect(loadHtml).toHaveBeenCalledOnce();
  });
});

describe('HtmlInlinePreview — loadKey', () => {
  const renderKeyed = (
    loadHtml: HtmlInlinePreviewProps['loadHtml'],
    loadKey?: string,
  ) => (
    <HtmlInlinePreview
      loadHtml={loadHtml}
      loadKey={loadKey}
      bootstrapUrl={BOOTSTRAP_URL}
      onOpenInCanvas={vi.fn()}
      onDownload={vi.fn()}
    />
  );

  it('keeps the loaded frame and does not load again for a new loader with the same key', async () => {
    const first = vi.fn(() => Promise.resolve('<p>one</p>'));
    const second = vi.fn(() => Promise.resolve('<p>two</p>'));
    const { rerender } = render(renderKeyed(first, 'a'));
    const iframe = await screen.findByTitle('HTML content');

    rerender(renderKeyed(second, 'a'));
    await act(async () => undefined);

    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
    expect(screen.getByTitle('HTML content')).toBe(iframe);
  });

  it('loads again, with the latest loader, when the key changes', async () => {
    const first = vi.fn(() => Promise.resolve('<p>one</p>'));
    const second = vi.fn(() => Promise.resolve('<p>two</p>'));
    const { rerender } = render(renderKeyed(first, 'a'));
    await screen.findByTitle('HTML content');

    rerender(renderKeyed(second, 'b'));
    await act(async () => undefined);

    expect(second).toHaveBeenCalledOnce();
  });

  it('loads again when the loader changes and there is no key', async () => {
    const first = vi.fn(() => Promise.resolve('<p>one</p>'));
    const second = vi.fn(() => Promise.resolve('<p>two</p>'));
    const { rerender } = render(renderKeyed(first));
    await screen.findByTitle('HTML content');

    rerender(renderKeyed(second));
    await act(async () => undefined);

    expect(second).toHaveBeenCalledOnce();
  });

  it('drops a result that arrives after the key changed', async () => {
    const stale = defer<string | null>();
    const onUnavailable = vi.fn();
    const { rerender } = render(
      <HtmlInlinePreview
        loadHtml={() => stale.promise}
        loadKey="a"
        bootstrapUrl={BOOTSTRAP_URL}
        onOpenInCanvas={vi.fn()}
        onDownload={vi.fn()}
        onUnavailable={onUnavailable}
      />,
    );

    rerender(
      <HtmlInlinePreview
        loadHtml={() => Promise.resolve('<p>new</p>')}
        loadKey="b"
        bootstrapUrl={BOOTSTRAP_URL}
        onOpenInCanvas={vi.fn()}
        onDownload={vi.fn()}
        onUnavailable={onUnavailable}
      />,
    );
    expect(await screen.findByTitle('HTML content')).toBeTruthy();
    await act(async () => stale.resolve(null));

    expect(onUnavailable).not.toHaveBeenCalled();
    expect(screen.getByTitle('HTML content')).toBeTruthy();
  });
});

describe('HtmlInlinePreview — RTL', () => {
  it('renders its header and actions under dir="rtl" with logical classes only', async () => {
    const { container } = render(
      <div dir="rtl">
        <HtmlInlinePreview
          loadHtml={() => Promise.resolve('<p>hi</p>')}
          bootstrapUrl={BOOTSTRAP_URL}
          onOpenInCanvas={vi.fn()}
          onDownload={vi.fn()}
          title="Rapport"
        />
      </div>,
    );

    expect(await screen.findByTitle('Rapport')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open in canvas' })).toBeTruthy();
    expect(container.innerHTML).not.toMatch(
      /\b(ml|mr|pl|pr|left|right|inset-l|inset-r|text-left|text-right|rounded-l|rounded-r|border-l|border-r)-/,
    );
    expect(container.innerHTML).not.toMatch(/scale-x-\[-1\]/);
  });
});

describe('HtmlInlinePreviewView — loading skeleton', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const viewProps = (
    overrides: Partial<HtmlInlinePreviewViewProps>,
  ): HtmlInlinePreviewViewProps => ({
    status: HtmlLoadStatus.Loading,
    html: undefined,
    bootstrapUrl: BOOTSTRAP_URL,
    onOpenInCanvas: vi.fn(),
    onDownload: vi.fn(),
    ...overrides,
  });
  const loadingView = () => <HtmlInlinePreviewView {...viewProps({})} />;
  const readyView = () => (
    <HtmlInlinePreviewView
      {...viewProps({ status: HtmlLoadStatus.Ready, html: '<p>hi</p>' })}
    />
  );

  it('draws, announces and releases the skeleton on the kit timing', () => {
    vi.useFakeTimers();

    expectDrawnSkeletonLifecycle({
      renderLoading: () => render(loadingView()),
      settle: ({ rerender }) => rerender(readyView()),
      loadingLabel: 'Loading',
      querySettled: () => screen.queryByTitle('HTML content'),
      crossfade: true,
    });
  });

  it('announces a custom loading label', () => {
    vi.useFakeTimers();
    const labels = { loadingLabel: 'Loading widget' };

    expectDrawnSkeletonLifecycle({
      renderLoading: () =>
        render(<HtmlInlinePreviewView {...viewProps({ labels })} />),
      settle: ({ rerender }) =>
        rerender(
          <HtmlInlinePreviewView
            {...viewProps({
              status: HtmlLoadStatus.Ready,
              html: '<p>hi</p>',
              labels,
            })}
          />,
        ),
      loadingLabel: 'Loading widget',
      querySettled: () => screen.queryByTitle('HTML content'),
      crossfade: true,
    });
  });

  it('draws no skeleton for a load that ends inside the delay', () => {
    vi.useFakeTimers();

    expectFastLoadWithoutSkeleton({
      renderLoading: () => render(loadingView()),
      settle: ({ rerender }) => rerender(readyView()),
      loadingLabel: 'Loading',
      querySettled: () => screen.queryByTitle('HTML content'),
    });
  });

  it('keeps the header actions real while the skeleton shows', () => {
    vi.useFakeTimers();
    render(loadingView());

    expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
  });
});
