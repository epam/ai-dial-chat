import { MarkdownRenderer } from '@epam/ai-dial-chat-shared';
import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
  SKELETON_REVEAL_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AttachmentCanvasContent } from '../../../models/attachment-canvas';
import {
  AttachmentContentType,
  AttachmentErrorType,
  OoxmlFileType,
} from '../../../types/attachment-canvas';
import { PdfContent } from '../../PdfContent/PdfContent';
import { AttachmentCanvasBody } from '../AttachmentCanvasBody';

vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-chat-shared')>();
  return {
    ...actual,
    MarkdownRenderer: vi.fn(({ content }: { content: string }) => (
      <section aria-label="markdown-renderer">{content}</section>
    )),
  };
});

vi.mock('react-json-view-lite', () => ({
  JsonView: ({
    data,
    style,
  }: {
    data: object;
    style?: { label?: string; clickableLabel?: string };
  }) => (
    <section
      aria-label="json-viewer"
      data-label-class-name={style?.label}
      data-clickable-label-class-name={style?.clickableLabel}
    >
      {JSON.stringify(data)}
    </section>
  ),
  defaultStyles: {},
}));

const visualizerSubscriptions = new Map<string, (payload: unknown) => void>();

vi.mock('@epam/ai-dial-visualizer-connector', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@epam/ai-dial-visualizer-connector')
  >()),
  VisualizerConnector: vi.fn().mockImplementation(function () {
    return {
      ready: vi.fn().mockReturnValue(new Promise(() => undefined)),
      send: vi.fn(),
      destroy: vi.fn(),
      subscribe: (eventType: string, callback: (payload: unknown) => void) => {
        visualizerSubscriptions.set(eventType, callback);
        return vi.fn();
      },
    };
  }),
}));

interface PdfContentMockProps {
  url: string;
  configurePdfWorker?: () => void | Promise<void>;
  selectedPageNumber?: number;
  onLoadError?: (url: string) => void;
  onPendingChange?: (isPending: boolean) => void;
  onPreparationError?: () => void;
}

/*
 * `isPreparing` stands for a host runtime still being prepared: the viewer
 * reports it until a test settles it. `failsToLoad` makes the viewer throw
 * while rendering, which `LazyContentBoundary` catches exactly as it catches
 * a rejected dynamic import.
 */
const pdfMounts = vi.hoisted(() => ({
  onMount: vi.fn(),
  isPreparing: false,
  failsToLoad: false,
}));

vi.mock('../../PdfContent/PdfContent', async () => {
  const { useEffect } = await import('react');
  return {
    PdfContent: vi.fn(({ url, onPendingChange }: PdfContentMockProps) => {
      if (pdfMounts.failsToLoad) throw new Error('PDF viewer chunk failed');
      useEffect(() => {
        pdfMounts.onMount();
      }, []);
      useEffect(() => {
        onPendingChange?.(pdfMounts.isPreparing);
      }, [onPendingChange]);
      return <section aria-label="pdf-content">{url}</section>;
    }),
  };
});

vi.mock('../../OoxmlContent/OoxmlContent', () => ({
  OoxmlContent: ({
    content,
    formulaLabel,
    formulaLabelClassName,
    highlightsLabel,
    highlightNavigatedLabel,
  }: {
    content: { format: string };
    formulaLabel: string;
    formulaLabelClassName: string;
    highlightsLabel?: string;
    highlightNavigatedLabel?: string;
  }) => (
    <section
      aria-label="ooxml-content"
      data-formula-label-class-name={formulaLabelClassName}
      data-highlights-label={highlightsLabel}
      data-highlight-navigated-label={highlightNavigatedLabel}
    >
      {content.format}:{formulaLabel}
    </section>
  ),
}));

const renderBody = (
  content: AttachmentCanvasContent,
  overrides: Partial<Parameters<typeof AttachmentCanvasBody>[0]> = {},
) => render(<AttachmentCanvasBody content={content} {...overrides} />);

describe('AttachmentCanvasBody', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders PlainText content', () => {
    renderBody({
      type: AttachmentContentType.PlainText,
      text: 'Hello, world!',
    });
    expect(screen.getByText('Hello, world!')).toBeTruthy();
  });

  it('renders an image and falls back to the error state on load failure', () => {
    renderBody(
      { type: AttachmentContentType.Image, url: 'blob:image-url' },
      { fileName: 'photo.png', labels: { loadErrorLabel: 'Broken image' } },
    );
    const img = screen.getByRole('img');
    expect(img.getAttribute('src')).toBe('blob:image-url');
    fireEvent.error(img);
    expect(screen.getByText('Broken image')).toBeTruthy();
  });

  it('renders an audio element with the given mimeType and no native download', () => {
    renderBody(
      {
        type: AttachmentContentType.Audio,
        url: 'blob:audio-url',
        mimeType: 'audio/mpeg',
      },
      { fileName: 'track.mp3' },
    );
    expect(
      screen.getByLabelText('track.mp3').getAttribute('controlsList'),
    ).toBe('nodownload');
  });

  it('renders MarkdownRenderer for Markdown content', () => {
    renderBody({
      type: AttachmentContentType.Markdown,
      text: '# Title',
    });
    expect(
      screen.getByRole('region', { name: 'markdown-renderer' }),
    ).toBeTruthy();
  });

  it('scrolls the body for a Markdown document taller than the panel', () => {
    const { container } = renderBody({
      type: AttachmentContentType.Markdown,
      text: '# Title',
    });

    /*
     * A markdown document flows as tall as its content, so clipping the body
     * would make everything below the fold unreachable.
     */
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- asserting a CSS sizing class on the unlabeled body wrapper, which has no accessible role or text to query
    expect(container.querySelector('.overflow-auto')).toBeTruthy();
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- same unlabeled wrapper; verifying the body itself is not clipped
    expect(container.querySelector('.overflow-hidden')).toBeNull();
  });

  it('keeps padding off the Markdown scroller so a code block header pins to its very top', () => {
    const { container } = renderBody({
      type: AttachmentContentType.Markdown,
      text: '# Title',
    });

    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- the unlabeled scroller; padding on it would offset sticky headers
    const scroller = container.querySelector('.overflow-auto');
    expect(scroller?.className).not.toMatch(/\bp-4\b/);
    expect(scroller?.firstElementChild?.className).toContain('p-4');
  });

  it.each([
    AttachmentContentType.Markdown,
    AttachmentContentType.MarkdownTable,
  ])(
    'forwards code-block, table and formula labels to MarkdownRenderer for %s content',
    (type) => {
      const markdownLabels = {
        codeBlockCopyLabel: 'Kopieren',
        codeBlockCopiedLabel: 'Kopiert!',
        codeBlockDownloadLabel: 'Herunterladen',
        tableScrollRegionAriaLabel: 'Scrollbare Tabelle',
        mathScrollRegionAriaLabel: 'Scrollbare Formel',
      };
      renderBody({ type, text: '# Title' } as AttachmentCanvasContent, {
        labels: markdownLabels,
      });

      expect(vi.mocked(MarkdownRenderer).mock.calls[0]?.[0]).toMatchObject(
        markdownLabels,
      );
    },
  );

  it('clips the body for MarkdownTable content so the table scrolls itself', () => {
    const { container } = renderBody({
      type: AttachmentContentType.MarkdownTable,
      text: '| a |\n| - |\n| 1 |',
    });

    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- asserting a CSS sizing class on the unlabeled body wrapper, which has no accessible role or text to query
    expect(container.querySelector('.overflow-hidden')).toBeTruthy();
  });

  it('renders JsonView for Json content', () => {
    renderBody({
      type: AttachmentContentType.Json,
      value: { key: 'value' },
    });
    expect(screen.getByRole('region', { name: 'json-viewer' })).toBeTruthy();
  });

  it('sets JSON keys in the semibold code step unless the host overrides the viewer typography', () => {
    const content = {
      type: AttachmentContentType.Json as const,
      value: { key: 'value' },
    };
    const view = renderBody(content);
    const viewer = screen.getByRole('region', { name: 'json-viewer' });
    expect(viewer.getAttribute('data-label-class-name')).toContain(
      'dial-code-semi-text',
    );
    expect(viewer.getAttribute('data-clickable-label-class-name')).toContain(
      'dial-code-semi-text',
    );
    expect(viewer.getAttribute('data-label-class-name')).not.toContain(
      'font-semibold',
    );

    view.unmount();
    const { unmount } = renderBody(content, {
      styles: { typography: { jsonClassName: 'dial-tiny-code-text' } },
    });
    expect(
      screen
        .getByRole('region', { name: 'json-viewer' })
        .getAttribute('data-label-class-name'),
    ).not.toContain('dial-code-semi-text');

    unmount();
    renderBody(content, {
      styles: {
        typography: {
          jsonClassName: 'dial-tiny-code-text',
          jsonLabelClassName: 'dial-tiny-code-semi-text',
        },
      },
    });
    expect(
      screen
        .getByRole('region', { name: 'json-viewer' })
        .getAttribute('data-label-class-name'),
    ).toContain('dial-tiny-code-semi-text');
  });

  it('renders plain code content when no language is set', () => {
    renderBody({
      type: AttachmentContentType.Code,
      text: 'console.log(1)',
    });
    expect(screen.getByText('console.log(1)')).toBeTruthy();
  });

  it('renders HtmlContent for Html content via srcdoc', () => {
    renderBody(
      { type: AttachmentContentType.Html, srcdoc: '<p>hello</p>' },
      { fileName: 'page.html' },
    );
    expect(screen.getByTitle('page.html')).toBeTruthy();
  });

  it('renders PdfContent for Pdf content, loaded lazily behind a Suspense boundary', async () => {
    renderBody({
      type: AttachmentContentType.Pdf,
      url: 'blob:pdf-url',
    });
    /*
     * `PdfContent` is behind `lazy()`, so it resolves asynchronously even
     * though the mocked module itself is synchronous — `findByRole` waits
     * for the Suspense fallback to be replaced by the real content.
     */
    expect(
      await screen.findByRole('region', { name: 'pdf-content' }),
    ).toBeTruthy();
  });

  it('never loads the PdfContent module for non-Pdf content', () => {
    renderBody({
      type: AttachmentContentType.PlainText,
      text: 'no pdf here',
    });
    expect(PdfContent).not.toHaveBeenCalled();
  });

  it('forwards configurePdfWorker to PdfContent', async () => {
    const configurePdfWorker = vi.fn();
    renderBody(
      { type: AttachmentContentType.Pdf, url: 'blob:pdf-url' },
      { configurePdfWorker },
    );
    await screen.findByRole('region', { name: 'pdf-content' });
    const [props] = vi.mocked(PdfContent).mock.calls[0];
    expect(props.configurePdfWorker).toBe(configurePdfWorker);
  });

  it('forwards content.page as selectedPageNumber to PdfContent', async () => {
    renderBody({
      type: AttachmentContentType.Pdf,
      url: 'blob:pdf-url',
      page: 7,
    });
    await screen.findByRole('region', { name: 'pdf-content' });
    const [props] = vi.mocked(PdfContent).mock.calls[0];
    expect(props.selectedPageNumber).toBe(7);
  });

  it('leaves selectedPageNumber undefined when content.page is absent', async () => {
    renderBody({
      type: AttachmentContentType.Pdf,
      url: 'blob:pdf-url',
    });
    await screen.findByRole('region', { name: 'pdf-content' });
    const [props] = vi.mocked(PdfContent).mock.calls[0];
    expect(props.selectedPageNumber).toBeUndefined();
  });

  it('remounts PdfContent when the same PDF URL is reopened after its load failed', async () => {
    const { rerender } = renderBody({
      type: AttachmentContentType.Pdf,
      url: 'https://example.com/doc.pdf',
    });
    await screen.findByRole('region', { name: 'pdf-content' });
    expect(pdfMounts.onMount).toHaveBeenCalledOnce();

    const [props] = vi.mocked(PdfContent).mock.calls[0];
    act(() => props.onLoadError?.('https://example.com/doc.pdf'));
    rerender(
      <AttachmentCanvasBody
        content={{
          type: AttachmentContentType.Pdf,
          url: 'https://example.com/doc.pdf',
          page: 3,
        }}
      />,
    );
    await screen.findByRole('region', { name: 'pdf-content' });
    expect(pdfMounts.onMount).toHaveBeenCalledTimes(2);
  });

  it('keeps PdfContent mounted when the same PDF URL is reopened after a successful load', async () => {
    const { rerender } = renderBody({
      type: AttachmentContentType.Pdf,
      url: 'https://example.com/doc.pdf',
    });
    await screen.findByRole('region', { name: 'pdf-content' });
    rerender(
      <AttachmentCanvasBody
        content={{
          type: AttachmentContentType.Pdf,
          url: 'https://example.com/doc.pdf',
          page: 3,
        }}
      />,
    );
    await screen.findByRole('region', { name: 'pdf-content' });
    expect(pdfMounts.onMount).toHaveBeenCalledOnce();
  });

  it('renders OoxmlContent for OOXML content', () => {
    renderBody({
      type: AttachmentContentType.Ooxml,
      url: 'blob:office-url',
      format: OoxmlFileType.Docx,
    });
    expect(screen.getByRole('region', { name: 'ooxml-content' })).toBeTruthy();
  });

  it('forwards ooxmlHighlightsLabel and ooxmlHighlightNavigatedLabel to OoxmlContent', () => {
    renderBody(
      {
        type: AttachmentContentType.Ooxml,
        url: 'blob:office-url',
        format: OoxmlFileType.Docx,
      },
      {
        labels: {
          ooxmlHighlightsLabel: 'Cited locations',
          ooxmlHighlightNavigatedLabel: 'Scrolled to the cited location',
        },
      },
    );

    const region = screen.getByRole('region', { name: 'ooxml-content' });
    expect(region.getAttribute('data-highlights-label')).toBe(
      'Cited locations',
    );
    expect(region.getAttribute('data-highlight-navigated-label')).toBe(
      'Scrolled to the cited location',
    );
  });

  it('leaves the highlight labels undefined on OoxmlContent when omitted, so it falls back to its own defaults', () => {
    renderBody({
      type: AttachmentContentType.Ooxml,
      url: 'blob:office-url',
      format: OoxmlFileType.Docx,
    });

    const region = screen.getByRole('region', { name: 'ooxml-content' });
    expect(region.getAttribute('data-highlights-label')).toBeNull();
    expect(region.getAttribute('data-highlight-navigated-label')).toBeNull();
  });

  it('forwards the XLSX formula label to OoxmlContent', () => {
    renderBody(
      {
        type: AttachmentContentType.Ooxml,
        url: 'blob:office-url',
        format: OoxmlFileType.Xlsx,
      },
      { labels: { xlsxFormulaLabel: 'Cell formula' } },
    );

    expect(screen.getByText('xlsx:Cell formula')).toBeTruthy();
  });

  it('forwards the default and overridden XLSX formula typography', () => {
    const content = {
      type: AttachmentContentType.Ooxml as const,
      url: 'blob:office-url',
      format: OoxmlFileType.Xlsx,
    };
    const view = renderBody(content);
    expect(
      screen
        .getByRole('region', { name: 'ooxml-content' })
        .getAttribute('data-formula-label-class-name'),
    ).toBe('dial-italic-text');

    view.unmount();
    renderBody(content, {
      styles: {
        typography: { xlsxFormulaLabelClassName: 'custom-formula-text' },
      },
    });
    expect(
      screen
        .getByRole('region', { name: 'ooxml-content' })
        .getAttribute('data-formula-label-class-name'),
    ).toBe('custom-formula-text');
  });

  it('exposes the OOXML colors as host-overridable CSS variables', () => {
    const { container } = renderBody(
      {
        type: AttachmentContentType.Ooxml,
        url: 'blob:office-url',
        format: OoxmlFileType.Docx,
      },
      {
        styles: {
          colors: {
            ooxmlBackground: 'rebeccapurple',
            ooxmlFormulaBorder: 'gold',
            ooxmlFormulaBackground: 'navy',
            ooxmlFormulaText: 'white',
          },
        },
      },
    );

    /* Set on the body root and inherited by OoxmlContent through the cascade. */
    // eslint-disable-next-line testing-library/no-node-access -- reading an inline CSS custom property, which has no accessible representation to query
    const root = container.firstElementChild as HTMLElement;
    expect(root.style.getPropertyValue('--ac-ooxml-bg')).toBe('rebeccapurple');
    expect(root.style.getPropertyValue('--ac-ooxml-formula-border')).toBe(
      'gold',
    );
    expect(root.style.getPropertyValue('--ac-ooxml-formula-bg')).toBe('navy');
    expect(root.style.getPropertyValue('--ac-ooxml-formula-text')).toBe(
      'white',
    );
  });

  it('does not add its own scroll container for OOXML content', () => {
    const { container } = renderBody({
      type: AttachmentContentType.Ooxml,
      url: 'blob:office-url',
      format: OoxmlFileType.Docx,
    });

    /*
     * The viewer manages its own scrolling — an outer scroll container would
     * produce nested scrollbars.
     */
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- asserting a CSS sizing class on the unlabeled body wrapper, which has no accessible role or text to query
    expect(container.querySelector('.overflow-hidden')).toBeTruthy();
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- same unlabeled wrapper; verifying the absence of a scroll container
    expect(container.querySelector('.overflow-auto')).toBeNull();
  });

  it('mounts the visualizer renderer for Visualizer content', () => {
    renderBody({
      type: AttachmentContentType.Visualizer,
      url: 'https://viz.example.com',
      mimeType: 'application/x-my-viz',
      data: {},
      layout: { themeId: 'light' },
      visualizerName: 'my-viz',
    });
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
  });

  it.each([
    [
      'Visualizer',
      {
        type: AttachmentContentType.Visualizer,
        url: 'https://viz.example.com',
        mimeType: 'application/x-my-viz',
        data: {},
        layout: { themeId: 'light' },
        visualizerName: 'my-viz',
      },
    ],
    [
      'GroupedVisualizer',
      {
        type: AttachmentContentType.GroupedVisualizer,
        url: 'https://viz.example.com',
        attachments: [],
        layout: { themeId: 'light' },
        visualizerName: 'my-viz',
      },
    ],
  ] as const)(
    'forwards SEND_MESSAGE from %s content to onVisualizerSendMessage',
    (_label, visualizerContent) => {
      visualizerSubscriptions.clear();
      const onVisualizerSendMessage = vi.fn();
      renderBody(visualizerContent as AttachmentCanvasContent, {
        onVisualizerSendMessage,
      });

      act(() => {
        visualizerSubscriptions.get('my-viz/SEND_MESSAGE')?.({
          message: 'Zoom in',
        });
      });

      expect(onVisualizerSendMessage).toHaveBeenCalledWith('Zoom in');
    },
  );

  it('renders the unsupported-format message', () => {
    renderBody(
      { type: AttachmentContentType.Unsupported },
      { labels: { unsupportedLabel: 'Cannot preview this' } },
    );
    expect(screen.getByText('Cannot preview this')).toBeTruthy();
  });

  it('renders the LoadFailed error message', () => {
    renderBody({
      type: AttachmentContentType.Error,
      errorType: AttachmentErrorType.LoadFailed,
    });
    expect(screen.getByText('Failed to load file')).toBeTruthy();
  });

  it('offers Retry under a LoadFailed error when onRetry is given', async () => {
    const onRetry = vi.fn();
    renderBody(
      {
        type: AttachmentContentType.Error,
        errorType: AttachmentErrorType.LoadFailed,
      },
      { onRetry, labels: { loadErrorRetryLabel: 'Try again' } },
    );

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('offers no Retry without onRetry or for a Forbidden error', () => {
    const { unmount } = renderBody({
      type: AttachmentContentType.Error,
      errorType: AttachmentErrorType.LoadFailed,
    });
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    unmount();

    renderBody(
      {
        type: AttachmentContentType.Error,
        errorType: AttachmentErrorType.Forbidden,
      },
      { onRetry: vi.fn() },
    );
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('renders the Forbidden error message', () => {
    renderBody({
      type: AttachmentContentType.Error,
      errorType: AttachmentErrorType.Forbidden,
    });
    expect(
      screen.getByText("You don't have permission to access this file"),
    ).toBeTruthy();
  });
});

describe('AttachmentCanvasBody — loading skeleton', () => {
  const PLAIN: AttachmentCanvasContent = {
    type: AttachmentContentType.PlainText,
    text: 'loaded text',
  };
  const PDF: AttachmentCanvasContent = {
    type: AttachmentContentType.Pdf,
    url: 'blob:resolved-pdf',
  };
  const labels = {
    loadingLabel: 'Loading another file',
    pdfContentLoadingLabel: 'Chargement du PDF…',
  };

  const getBusyRegion = () =>
    // eslint-disable-next-line testing-library/no-node-access -- the skeleton is decorative; its busy container has no role of its own
    document.querySelector('[aria-busy="true"]');
  const getAnnouncements = () =>
    screen.getAllByRole('status').map((region) => region.textContent);
  const advance = (ms: number) =>
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  const settleLazyImports = () =>
    act(async () => {
      await vi.dynamicImportSettled();
    });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    pdfMounts.isPreparing = false;
    pdfMounts.failsToLoad = false;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('draws a skeleton, not a spinner, while any content loads, and announces it only once drawn', () => {
    renderBody(PLAIN, { isLoading: true });

    expect(screen.queryByText('loaded text')).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
    expect(getBusyRegion()).toBeTruthy();
    expect(getAnnouncements()).not.toContain('Loading preview');

    advance(SKELETON_DELAY_MS);

    expect(getAnnouncements()).toContain('Loading preview');
  });

  it('names the announcement with labels.loadingLabel for a non-PDF request, even after a PDF', () => {
    renderBody(PDF, { isLoading: true, labels });
    advance(SKELETON_DELAY_MS);

    expect(getAnnouncements()).toContain('Loading another file');
    expect(getAnnouncements()).not.toContain('Chargement du PDF…');
  });

  it('announces nothing and draws no skeleton for content that arrives within the show delay', () => {
    const { rerender } = renderBody(PLAIN, { isLoading: true, labels });
    advance(SKELETON_DELAY_MS - 1);

    rerender(<AttachmentCanvasBody content={PLAIN} labels={labels} />);

    expect(getBusyRegion()).toBeNull();
    expect(getAnnouncements().every((text) => text === '')).toBe(true);
    expect(screen.getByText('loaded text')).toBeTruthy();
  });

  it('keeps a drawn skeleton for its minimum time, then crossfades the content in', () => {
    const { rerender } = renderBody(PLAIN, { isLoading: true, labels });
    advance(SKELETON_DELAY_MS);
    rerender(<AttachmentCanvasBody content={PLAIN} labels={labels} />);
    advance(SKELETON_MIN_DURATION_MS - 1);

    expect(screen.queryByText('loaded text')).toBeNull();
    expect(getAnnouncements()).toContain('Loading another file');

    advance(1);

    /* The crossfade: the content is in while the leaving skeleton still lies over it. */
    expect(screen.getByText('loaded text')).toBeTruthy();
    expect(getBusyRegion()).toBeTruthy();
    expect(getAnnouncements()).not.toContain('Loading another file');

    advance(SKELETON_REVEAL_DURATION_MS);

    expect(getBusyRegion()).toBeNull();
  });

  it('keeps one PDF skeleton, and one announcement, from the request through the viewer import and runtime preparation', async () => {
    pdfMounts.isPreparing = true;
    const { rerender } = renderBody(PLAIN, { labels });
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');

    rerender(
      <AttachmentCanvasBody
        content={PLAIN}
        isLoading
        loadingContentType={AttachmentContentType.Pdf}
        labels={labels}
      />,
    );
    advance(SKELETON_DELAY_MS);
    const skeleton = getBusyRegion();
    expect(skeleton).toBeTruthy();
    expect(region.textContent).toBe('Chargement du PDF…');

    /* The content arrives; the viewer's chunk and the host's runtime are still on their way. */
    rerender(<AttachmentCanvasBody content={PDF} labels={labels} />);
    await settleLazyImports();
    advance(SKELETON_MIN_DURATION_MS);

    expect(getBusyRegion()).toBe(skeleton);
    expect(region.textContent).toBe('Chargement du PDF…');

    const viewerProps = vi.mocked(PdfContent).mock.lastCall?.[0];
    act(() => viewerProps?.onPendingChange?.(false));
    advance(0);

    expect(screen.getByRole('region', { name: 'pdf-content' })).toBeTruthy();
    expect(getBusyRegion()).toBe(skeleton);
    expect(region.textContent).toBe('');

    advance(SKELETON_REVEAL_DURATION_MS);

    expect(getBusyRegion()).toBeNull();
    expect(screen.getAllByRole('status')).toContain(region);
  });

  it('draws no skeleton for a PDF whose viewer is ready within the show delay', async () => {
    renderBody(PDF, { labels });
    await settleLazyImports();
    advance(SKELETON_DELAY_MS);

    expect(getBusyRegion()).toBeNull();
    expect(getAnnouncements()).not.toContain('Chargement du PDF…');
    expect(screen.getByRole('region', { name: 'pdf-content' })).toBeTruthy();
  });

  it('keeps the kind and label it was drawn with while it is held after the request ends', () => {
    const { rerender } = renderBody(PLAIN, { labels });
    const region = screen.getByRole('status');
    rerender(
      <AttachmentCanvasBody
        content={PLAIN}
        isLoading
        loadingContentType={AttachmentContentType.Pdf}
        labels={labels}
      />,
    );
    advance(SKELETON_DELAY_MS);
    const skeleton = getBusyRegion();
    expect(region.textContent).toBe('Chargement du PDF…');

    /* The request failed: the content is the load error, which would take text lines and `loadingLabel`. */
    rerender(
      <AttachmentCanvasBody
        content={{
          type: AttachmentContentType.Error,
          errorType: AttachmentErrorType.LoadFailed,
        }}
        labels={labels}
      />,
    );
    advance(SKELETON_MIN_DURATION_MS - 1);

    expect(getBusyRegion()).toBe(skeleton);
    expect(region.textContent).toBe('Chargement du PDF…');

    advance(1);

    /* The crossfade still lays the same PDF page over the error, and announces nothing new. */
    expect(screen.getByText('Failed to load file')).toBeTruthy();
    expect(getBusyRegion()).toBe(skeleton);
    expect(getAnnouncements()).not.toContain('Loading another file');

    advance(SKELETON_REVEAL_DURATION_MS);

    expect(getBusyRegion()).toBeNull();
  });

  describe('a failed PDF viewer', () => {
    const failureLabels = {
      ...labels,
      pdfContentErrorLabel: 'Impossible de charger le PDF',
    };
    /*
     * The body hides the pending viewer with `invisible` (visibility:
     * hidden), which takes it out of the accessibility tree; jsdom loads no
     * styles, so the class is the only trace of it.
     */
    const isInHiddenWrapper = (element: Element) =>
      // eslint-disable-next-line testing-library/no-node-access -- see above
      element.closest('.invisible') != null;
    /* The shimmer keeps an empty status region of its own while it is drawn. */
    const getRegionsWithText = (text: string) =>
      screen
        .getAllByRole('status')
        .filter((statusRegion) => statusRegion.textContent === text);

    it('announces a failed viewer import from the body region, mounted outside the hidden viewer before the failure, and only there', async () => {
      /* React reports the error the boundary catches. */
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      pdfMounts.failsToLoad = true;
      const { rerender } = renderBody(PLAIN, { labels: failureLabels });
      const region = screen.getByRole('status');
      rerender(
        <AttachmentCanvasBody
          content={PLAIN}
          isLoading
          loadingContentType={AttachmentContentType.Pdf}
          labels={failureLabels}
        />,
      );
      advance(SKELETON_DELAY_MS);
      expect(region.textContent).toBe('Chargement du PDF…');

      rerender(<AttachmentCanvasBody content={PDF} labels={failureLabels} />);
      await settleLazyImports();

      /* Announced as it fails, while the retry state still waits under the skeleton. */
      expect(getBusyRegion()).toBeTruthy();
      expect(region.textContent).toBe('Impossible de charger le PDF');
      expect(isInHiddenWrapper(region)).toBe(false);
      expect(getRegionsWithText('Impossible de charger le PDF')).toEqual([
        region,
      ]);

      advance(SKELETON_MIN_DURATION_MS);
      advance(SKELETON_REVEAL_DURATION_MS);

      const retry = screen.getByRole('button', { name: 'Retry' });
      expect(isInHiddenWrapper(retry)).toBe(false);
      /* Once the retry state shows, its message is not a second announcer. */
      expect(screen.getAllByRole('status')).toEqual([region]);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(region.textContent).toBe('Impossible de charger le PDF');
      consoleError.mockRestore();
    });

    it('announces a failed runtime preparation from the body region, mounted outside the hidden viewer before the failure, and clears it on retry', async () => {
      pdfMounts.isPreparing = true;
      const { rerender } = renderBody(PLAIN, { labels: failureLabels });
      const region = screen.getByRole('status');
      rerender(<AttachmentCanvasBody content={PDF} labels={failureLabels} />);
      await settleLazyImports();
      advance(SKELETON_DELAY_MS);

      const viewer = screen.getByRole('region', { name: 'pdf-content' });
      expect(isInHiddenWrapper(viewer)).toBe(true);
      expect(isInHiddenWrapper(region)).toBe(false);
      expect(region.textContent).toBe('Chargement du PDF…');

      const viewerProps = vi.mocked(PdfContent).mock.lastCall?.[0];
      act(() => {
        viewerProps?.onPendingChange?.(false);
        viewerProps?.onPreparationError?.();
      });

      expect(region.textContent).toBe('Impossible de charger le PDF');
      expect(getRegionsWithText('Impossible de charger le PDF')).toEqual([
        region,
      ]);

      advance(SKELETON_MIN_DURATION_MS);
      advance(SKELETON_REVEAL_DURATION_MS);

      expect(isInHiddenWrapper(viewer)).toBe(false);
      expect(screen.getAllByRole('status')).toEqual([region]);
      expect(region.textContent).toBe('Impossible de charger le PDF');

      /* A retried preparation reports itself pending again. */
      act(() => viewerProps?.onPendingChange?.(true));

      expect(region.textContent).toBe('');

      advance(SKELETON_DELAY_MS);

      expect(region.textContent).toBe('Chargement du PDF…');
    });
  });
});
