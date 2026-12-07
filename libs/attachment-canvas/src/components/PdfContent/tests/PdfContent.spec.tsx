import type { InputHighlightData } from '@epam/pdf-highlighter-kit';
import { fireEvent, render, screen } from '@testing-library/react';
import { act } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PdfContent } from '../PdfContent';

interface DocumentPreviewMockProps {
  onTotalPagesChange: (totalPages: number) => void;
  thumbnailPageNumbers: number[];
  onThumbnailsLoaded: (map: Map<number, string>) => void;
  onViewerReady: (api: { navigateToPage: (page: number) => void }) => void;
  selectedPageNumber?: number;
  loadFileCb: (url: string) => Promise<Blob>;
}

interface PageThumbnailMockProps {
  pageNum: number;
  onSelectPage: (pageNum: number) => void;
  isSelected: boolean;
  isLoading: boolean;
  thumbnailUrl: string | null;
}

interface FabButtonMockProps {
  icon: ReactNode;
  'aria-label': string;
  'aria-expanded'?: boolean;
  'aria-controls'?: string;
}

interface DropdownMockProps {
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  renderOverlay?: () => ReactNode;
  initialFocus?: 0 | -1;
}

interface InputMockProps {
  value: string;
  onChange: (value: string | undefined) => void;
  onBlur?: () => void;
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
  postfix?: string;
  'aria-label'?: string;
}

interface ButtonMockProps {
  label: string;
  'aria-label'?: string;
  onClick?: () => void;
}

const documentPreviewState = vi.hoisted(() => {
  return {
    props: undefined as DocumentPreviewMockProps | undefined,
    dropdownInitialFocus: undefined as 0 | -1 | undefined,
  };
});

vi.mock('@epam/ai-dial-react-pdf-highlighter', () => ({
  DocumentPreview: (props: DocumentPreviewMockProps) => {
    documentPreviewState.props = props;
    return null;
  },
  PageThumbnail: ({
    pageNum,
    onSelectPage,
    isSelected,
    isLoading,
    thumbnailUrl,
  }: PageThumbnailMockProps) => (
    <button aria-pressed={isSelected} onClick={() => onSelectPage(pageNum)}>
      {isLoading ? `loading-${pageNum}` : `page-${pageNum}:${thumbnailUrl}`}
    </button>
  ),
}));

vi.mock('@epam/ai-dial-ui-kit', async () => ({
  ...(await vi
    .importActual<typeof import('@epam/ai-dial-ui-kit')>('@epam/ai-dial-ui-kit')
    .then(
      ({
        LiveRegion,
        LiveRegionElement,
        Skeleton,
        SkeletonShimmer,
        SKELETON_BAR_CLASS_NAME,
        SKELETON_BAR_HEIGHT,
        SkeletonTone,
        SkeletonVariant,
      }) => ({
        LiveRegion,
        LiveRegionElement,
        Skeleton,
        SkeletonShimmer,
        SKELETON_BAR_CLASS_NAME,
        SKELETON_BAR_HEIGHT,
        SkeletonTone,
        SkeletonVariant,
      }),
    )),
  DIAL_ICON_SIZE: { SM: 16, MD: 20, LG: 24 },
  DIAL_KIT_ICON_STROKE: 1.5,
  DropdownOverlayRole: { Menu: 'menu', Dialog: 'dialog', None: 'none' },
  ElementSize: { Small: 'small', Medium: 'medium', Large: 'large' },
  Button: ({ label, 'aria-label': ariaLabel, onClick }: ButtonMockProps) => (
    <button aria-label={ariaLabel} onClick={onClick}>
      {label}
    </button>
  ),
  Spinner: () => <span>spinner</span>,
  FabButton: ({
    icon,
    'aria-label': ariaLabel,
    'aria-expanded': ariaExpanded,
    'aria-controls': ariaControls,
  }: FabButtonMockProps) => (
    <button
      aria-label={ariaLabel}
      aria-expanded={ariaExpanded}
      aria-controls={ariaControls}
    >
      {icon}
    </button>
  ),
  Dropdown: ({
    children,
    open,
    onOpenChange,
    renderOverlay,
    initialFocus,
  }: DropdownMockProps) => {
    documentPreviewState.dropdownInitialFocus = initialFocus;
    return (
      <div>
        <span
          role="button"
          tabIndex={0}
          onClick={() => onOpenChange?.(!open)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') onOpenChange?.(!open);
          }}
        >
          {children}
        </span>
        {open && renderOverlay?.()}
      </div>
    );
  },
  Input: ({
    value,
    onChange,
    onBlur,
    onKeyDown,
    postfix,
    'aria-label': ariaLabel,
  }: InputMockProps) => (
    <label>
      {ariaLabel}
      <input
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
      />
      <span>{postfix}</span>
    </label>
  ),
}));

vi.mock('@tabler/icons-react', () => ({
  IconMenu2: () => <svg />,
  IconX: () => <svg />,
}));

const makeHighlight = (id: string, page: number): InputHighlightData => ({
  id,
  bboxes: [{ page, x1: 0, y1: 0, x2: 1, y2: 1 }],
});

const openThumbnailsPanel = () => {
  fireEvent.click(screen.getByLabelText('Show thumbnails'));
};

const setTotalPages = (totalPages: number) => {
  act(() => {
    documentPreviewState.props?.onTotalPagesChange(totalPages);
  });
};

const getThumbnailPageNumbers = (): number[] => {
  const props = documentPreviewState.props;
  if (!props) throw new Error('DocumentPreview has not rendered yet');
  return props.thumbnailPageNumbers;
};

describe('PdfContent', () => {
  beforeEach(() => {
    documentPreviewState.props = undefined;
    documentPreviewState.dropdownInitialFocus = undefined;
    vi.useFakeTimers();
    // Run rAF callbacks synchronously so a scroll's setScrollTop lands
    // before the test's next assertion, without depending on whether this
    // vitest version's fake-timer clock also drives requestAnimationFrame.
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('renders nothing when url is empty', () => {
    render(<PdfContent url="" highlights={[]} />);
    expect(documentPreviewState.props).toBeUndefined();
    expect(screen.queryByLabelText('Show thumbnails')).toBeNull();
  });

  describe('virtualization', () => {
    it('requests the eager first batch of thumbnails as soon as totalPages resolves', () => {
      render(<PdfContent url="doc.pdf" highlights={[]} />);
      setTotalPages(50);
      expect(getThumbnailPageNumbers()).toEqual(
        Array.from({ length: 15 }, (_, i) => i + 1),
      );
    });

    it('caps the eager batch at totalPages when the document is shorter than the batch size', () => {
      render(<PdfContent url="doc.pdf" highlights={[]} />);
      setTotalPages(5);
      expect(getThumbnailPageNumbers()).toEqual([1, 2, 3, 4, 5]);
    });

    it('renders only the visible window of thumbnails plus spacers, not every page', () => {
      render(<PdfContent url="doc.pdf" highlights={[]} />);
      setTotalPages(50);
      openThumbnailsPanel();

      // itemHeight/panelHeight fall back to 172/400 until measured in jsdom
      // (no real layout), so the initial window covers pages 1-10.
      expect(screen.getByText(/^loading-1$/)).toBeTruthy();
      expect(screen.getByText(/^loading-10$/)).toBeTruthy();
      expect(screen.queryByText(/^loading-11$/)).toBeNull();
      expect(screen.queryByText(/^loading-50$/)).toBeNull();
    });

    it('extends the requested pages to the newly scrolled-to range, debounced, without dropping earlier pages', () => {
      render(<PdfContent url="doc.pdf" highlights={[]} />);
      setTotalPages(50);
      openThumbnailsPanel();

      const panel = screen.getByRole('region', { name: 'Thumbnails' });
      fireEvent.scroll(panel, { target: { scrollTop: 172 * 30 } });

      act(() => {
        vi.runAllTimers();
      });

      const requested = getThumbnailPageNumbers();
      // Original eager batch (1-15) must still be present...
      expect(requested).toEqual(expect.arrayContaining([1, 15]));
      // ...and the newly scrolled-to pages around row 30 must be added too.
      expect(requested).toEqual(expect.arrayContaining([28, 31, 34]));
      expect(requested).toEqual([...requested].sort((a, b) => a - b));
    });

    it('does not change the requested pages when scrolling within an already-requested range', () => {
      render(<PdfContent url="doc.pdf" highlights={[]} />);
      setTotalPages(50);
      openThumbnailsPanel();

      const panel = screen.getByRole('region', { name: 'Thumbnails' });
      fireEvent.scroll(panel, { target: { scrollTop: 5 } });

      act(() => {
        vi.runAllTimers();
      });

      expect(getThumbnailPageNumbers()).toEqual(
        Array.from({ length: 15 }, (_, i) => i + 1),
      );
    });
  });

  describe('scroll-to-selected-page', () => {
    it('does not scroll a closed panel', () => {
      render(
        <PdfContent
          url="doc.pdf"
          highlights={[makeHighlight('h1', 5)]}
          selectedHighlightId="h1"
        />,
      );
      setTotalPages(50);
      expect(screen.queryByRole('region', { name: 'Thumbnails' })).toBeNull();
    });

    it('scrolls the panel to a target computed from (selectedPage - 1) * itemHeight, centered', () => {
      render(
        <PdfContent
          url="doc.pdf"
          highlights={[makeHighlight('h1', 5)]}
          selectedHighlightId="h1"
        />,
      );
      setTotalPages(50);
      openThumbnailsPanel();

      // itemHeight fallback = 172, jsdom clientHeight = 0:
      // top = (5 - 1) * 172 - 0 / 2 + 172 / 2 = 774
      const panel = screen.getByRole('region', { name: 'Thumbnails' });
      expect(panel.scrollTop).toBe(774);
    });

    it('computes an unclamped target when the panel is short relative to the row height', () => {
      render(<PdfContent url="doc.pdf" highlights={[]} />);
      setTotalPages(50);
      openThumbnailsPanel();

      // itemHeight fallback = 172, jsdom clientHeight = 0:
      // top = (1 - 1) * 172 - 0 / 2 + 172 / 2 = 86
      const panel = screen.getByRole('region', { name: 'Thumbnails' });
      expect(panel.scrollTop).toBe(86);
    });

    it('clamps the scroll target to 0 when it would otherwise be negative', () => {
      render(<PdfContent url="doc.pdf" highlights={[]} />);
      setTotalPages(50);
      openThumbnailsPanel();

      fireEvent.click(screen.getByRole('button', { name: /^loading-3$/ }));

      const panel = screen.getByRole('region', { name: 'Thumbnails' });
      Object.defineProperty(panel, 'clientHeight', {
        value: 1000,
        configurable: true,
      });

      fireEvent.click(screen.getByRole('button', { name: /^loading-1$/ }));

      expect(panel.scrollTop).toBe(0);
    });
  });

  describe('selectedPageNumber', () => {
    it('does not reset an explicit page to page 1 when the viewer becomes ready', () => {
      const navigateToPage = vi.fn();
      render(
        <PdfContent url="doc.pdf" highlights={[]} selectedPageNumber={3} />,
      );
      act(() => documentPreviewState.props?.onViewerReady({ navigateToPage }));
      expect(navigateToPage).not.toHaveBeenCalled();
    });
    it('forwards selectedPageNumber to DocumentPreview unchanged', () => {
      render(
        <PdfContent url="doc.pdf" highlights={[]} selectedPageNumber={7} />,
      );
      expect(documentPreviewState.props?.selectedPageNumber).toBe(7);
    });

    it('initialises the page navigator from selectedPageNumber when highlights is empty', () => {
      render(
        <PdfContent url="doc.pdf" highlights={[]} selectedPageNumber={9} />,
      );
      setTotalPages(50);
      openThumbnailsPanel();

      const input = screen.getByLabelText('Page number') as HTMLInputElement;
      expect(input.value).toBe('9');
    });

    it('prefers selectedPageNumber over a highlight with a non-matching, all-zero bounding box', () => {
      render(
        <PdfContent
          url="doc.pdf"
          highlights={[
            {
              id: 'other-highlight',
              bboxes: [{ page: 2, x1: 0, y1: 0, x2: 0, y2: 0 }],
            },
          ]}
          selectedHighlightId="does-not-match"
          selectedPageNumber={6}
        />,
      );
      setTotalPages(50);
      openThumbnailsPanel();

      const input = screen.getByLabelText('Page number') as HTMLInputElement;
      expect(input.value).toBe('6');
    });

    it('moves to the new page when selectedPageNumber changes on an open document', () => {
      const { rerender } = render(
        <PdfContent url="doc.pdf" highlights={[]} selectedPageNumber={3} />,
      );
      setTotalPages(50);

      rerender(
        <PdfContent url="doc.pdf" highlights={[]} selectedPageNumber={8} />,
      );
      openThumbnailsPanel();

      const input = screen.getByLabelText('Page number') as HTMLInputElement;
      expect(input.value).toBe('8');
      expect(documentPreviewState.props?.selectedPageNumber).toBe(8);
    });

    it('falls back to the existing highlight-derived page when selectedPageNumber is absent', () => {
      render(
        <PdfContent
          url="doc.pdf"
          highlights={[makeHighlight('h1', 5)]}
          selectedHighlightId="h1"
        />,
      );
      setTotalPages(50);
      openThumbnailsPanel();

      const input = screen.getByLabelText('Page number') as HTMLInputElement;
      expect(input.value).toBe('5');
      expect(documentPreviewState.props?.selectedPageNumber).toBeUndefined();
    });
  });

  describe('page navigator input', () => {
    it('does not focus the page input when the thumbnails panel opens', () => {
      render(<PdfContent url="doc.pdf" highlights={[]} />);
      setTotalPages(50);

      expect(documentPreviewState.dropdownInitialFocus).toBe(-1);
    });

    it('navigates to a valid committed page number on Enter', () => {
      render(<PdfContent url="doc.pdf" highlights={[]} />);
      setTotalPages(50);
      openThumbnailsPanel();

      const input = screen.getByLabelText('Page number') as HTMLInputElement;
      fireEvent.change(input, { target: { value: '12' } });
      fireEvent.keyDown(input, { key: 'Enter' });

      expect(input.value).toBe('12');
      // Commits the same way a thumbnail click does: scrolls the panel to
      // the newly selected page — top = (12 - 1) * 172 + 172 / 2 = 1978.
      const panel = screen.getByRole('region', { name: 'Thumbnails' });
      expect(panel.scrollTop).toBe(1978);
    });

    it.each([
      [
        'resets to the current page when the committed value is out of range',
        { value: '999' },
      ],
      [
        'resets to the current page when the committed value is empty',
        { value: '' },
      ],
      [
        'resets to the current page when the committed value is not an integer',
        { value: '3.5' },
      ],
    ])('%s', (_name, { value }) => {
      render(<PdfContent url="doc.pdf" highlights={[]} />);
      setTotalPages(50);
      openThumbnailsPanel();

      const input = screen.getByLabelText('Page number') as HTMLInputElement;
      fireEvent.change(input, { target: { value } });
      fireEvent.blur(input);

      expect(input.value).toBe('1');
    });

    it('re-syncs the input value when selectedPage changes from a thumbnail click', () => {
      render(<PdfContent url="doc.pdf" highlights={[]} />);
      setTotalPages(50);
      openThumbnailsPanel();

      fireEvent.click(screen.getByRole('button', { name: /^loading-3$/ }));

      const input = screen.getByLabelText('Page number') as HTMLInputElement;
      expect(input.value).toBe('3');
    });
  });

  describe('configurePdfWorker', () => {
    // `preparationPromise` is module-scoped state; reset the module before
    // each test in this block so none of them inherit an already-resolved
    // (or already-rejected) preparation from an earlier test.
    const importIsolatedPdfContent = async () => {
      vi.resetModules();
      return (await import('../PdfContent')).PdfContent;
    };

    it('renders without error when configurePdfWorker is not provided', () => {
      render(<PdfContent url="doc.pdf" highlights={[]} />);
      expect(documentPreviewState.props).toBeDefined();
    });

    it('mounts the viewer immediately when configurePdfWorker is omitted', () => {
      render(<PdfContent url="doc.pdf" highlights={[]} />);
      expect(documentPreviewState.props).toBeDefined();
    });

    it('waits for configurePdfWorker to resolve before mounting the viewer, reporting the wait to its host', async () => {
      const IsolatedPdfContent = await importIsolatedPdfContent();
      let resolvePreparation: () => void = () => undefined;
      const configurePdfWorker = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolvePreparation = resolve;
          }),
      );
      const onPendingChange = vi.fn();

      render(
        <IsolatedPdfContent
          url="doc.pdf"
          highlights={[]}
          configurePdfWorker={configurePdfWorker}
          onPendingChange={onPendingChange}
        />,
      );
      expect(configurePdfWorker).toHaveBeenCalledOnce();
      expect(documentPreviewState.props).toBeUndefined();
      expect(onPendingChange).toHaveBeenLastCalledWith(true);
      /* The host's skeleton covers this step: no spinner and no busy region of its own. */
      expect(screen.queryByText('spinner')).toBeNull();
      // eslint-disable-next-line testing-library/no-node-access -- a busy container has no role of its own
      expect(document.querySelector('[aria-busy="true"]')).toBeNull();

      await act(async () => {
        resolvePreparation();
      });
      expect(documentPreviewState.props).toBeDefined();
      expect(onPendingChange).toHaveBeenLastCalledWith(false);
    });

    it('reports a failed preparation as no longer pending and as failed, so the host shows the retry state and announces it', async () => {
      const IsolatedPdfContent = await importIsolatedPdfContent();
      const configurePdfWorker = vi
        .fn()
        .mockRejectedValueOnce(new Error('worker setup failed'));
      const onPendingChange = vi.fn();
      const onPreparationError = vi.fn();

      render(
        <IsolatedPdfContent
          url="doc.pdf"
          highlights={[]}
          configurePdfWorker={configurePdfWorker}
          onPendingChange={onPendingChange}
          onPreparationError={onPreparationError}
        />,
      );
      expect(onPreparationError).not.toHaveBeenCalled();

      await act(async () => {
        await Promise.resolve();
      });

      expect(onPendingChange).toHaveBeenLastCalledWith(false);
      expect(onPreparationError).toHaveBeenCalledOnce();
      expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    });

    it('shares one in-flight preparation across two concurrent opens', async () => {
      const IsolatedPdfContent = await importIsolatedPdfContent();
      let resolvePreparation: () => void = () => undefined;
      const configurePdfWorker = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolvePreparation = resolve;
          }),
      );

      render(
        <IsolatedPdfContent
          url="doc.pdf"
          highlights={[]}
          configurePdfWorker={configurePdfWorker}
        />,
      );
      render(
        <IsolatedPdfContent
          url="doc-2.pdf"
          highlights={[]}
          configurePdfWorker={configurePdfWorker}
        />,
      );
      expect(configurePdfWorker).toHaveBeenCalledOnce();

      await act(async () => {
        resolvePreparation();
      });
      expect(configurePdfWorker).toHaveBeenCalledOnce();
    });

    it('reuses an already-resolved preparation for a later open', async () => {
      const IsolatedPdfContent = await importIsolatedPdfContent();
      const configurePdfWorker = vi.fn().mockResolvedValue(undefined);

      const { unmount } = render(
        <IsolatedPdfContent
          url="doc.pdf"
          highlights={[]}
          configurePdfWorker={configurePdfWorker}
        />,
      );
      await act(async () => {
        await Promise.resolve();
      });
      expect(configurePdfWorker).toHaveBeenCalledOnce();
      unmount();

      render(
        <IsolatedPdfContent
          url="doc-2.pdf"
          highlights={[]}
          configurePdfWorker={configurePdfWorker}
        />,
      );
      await act(async () => {
        await Promise.resolve();
      });
      expect(configurePdfWorker).toHaveBeenCalledOnce();
      expect(documentPreviewState.props).toBeDefined();
    });

    it('shows a retryable error, announced by its host alone, and re-invokes configurePdfWorker after a rejection', async () => {
      const IsolatedPdfContent = await importIsolatedPdfContent();
      const configurePdfWorker = vi
        .fn()
        .mockRejectedValueOnce(new Error('worker setup failed'))
        .mockResolvedValueOnce(undefined);
      const onPendingChange = vi.fn();

      render(
        <IsolatedPdfContent
          url="doc.pdf"
          highlights={[]}
          configurePdfWorker={configurePdfWorker}
          onPendingChange={onPendingChange}
          labels={{
            errorLabel: 'Worker setup failed',
            retryLabel: 'Retry worker setup',
          }}
        />,
      );

      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.getByText('Worker setup failed')).toBeTruthy();
      /* It renders under the host's hidden wrapper, so a region of its own would be read late, or twice once it shows. */
      expect(screen.queryAllByRole('status')).toHaveLength(0);
      expect(
        screen.queryByText('Worker setup failed', { ignore: '[aria-hidden]' }),
      ).toBeNull();
      expect(configurePdfWorker).toHaveBeenCalledOnce();
      expect(documentPreviewState.props).toBeUndefined();

      fireEvent.click(
        screen.getByRole('button', { name: 'Retry worker setup' }),
      );
      expect(onPendingChange).toHaveBeenLastCalledWith(true);

      await act(async () => {
        await Promise.resolve();
      });
      expect(documentPreviewState.props).toBeDefined();
      expect(configurePdfWorker).toHaveBeenCalledTimes(2);
    });
  });

  describe('document loading', () => {
    it('reports the URL through onLoadError when loadPdf rejects', async () => {
      const failure = new Error('network');
      const loadPdf = vi.fn().mockRejectedValue(failure);
      const onLoadError = vi.fn();
      render(
        <PdfContent
          url="doc.pdf"
          highlights={[]}
          loadPdf={loadPdf}
          onLoadError={onLoadError}
        />,
      );
      await expect(
        documentPreviewState.props?.loadFileCb('doc.pdf'),
      ).rejects.toBe(failure);
      expect(loadPdf).toHaveBeenCalledWith('doc.pdf');
      expect(onLoadError).toHaveBeenCalledWith('doc.pdf');
    });

    it('does not call onLoadError when loadPdf resolves', async () => {
      const blob = new Blob(['%PDF']);
      const onLoadError = vi.fn();
      render(
        <PdfContent
          url="doc.pdf"
          highlights={[]}
          loadPdf={vi.fn().mockResolvedValue(blob)}
          onLoadError={onLoadError}
        />,
      );
      await expect(
        documentPreviewState.props?.loadFileCb('doc.pdf'),
      ).resolves.toBe(blob);
      expect(onLoadError).not.toHaveBeenCalled();
    });

    it('keeps loadFileCb stable across re-renders so the viewer does not re-fetch', () => {
      const loadPdf = vi.fn();
      const { rerender } = render(
        <PdfContent url="doc.pdf" highlights={[]} loadPdf={loadPdf} />,
      );
      const firstLoader = documentPreviewState.props?.loadFileCb;
      rerender(
        <PdfContent
          url="doc.pdf"
          highlights={[]}
          loadPdf={loadPdf}
          selectedPageNumber={3}
        />,
      );
      expect(documentPreviewState.props?.loadFileCb).toBe(firstLoader);
    });
  });
});
