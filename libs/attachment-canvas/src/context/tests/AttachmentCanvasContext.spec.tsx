import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AttachmentContentType,
  OoxmlFileType,
} from '../../types/attachment-canvas';
import {
  AttachmentCanvasProvider,
  useAttachmentCanvas,
  useLatestCanvasRequest,
} from '../AttachmentCanvasContext';

describe('AttachmentCanvasProvider', () => {
  it('shares ordering within a provider and isolates other providers', () => {
    const view = renderHook(
      () => ({
        source: useLatestCanvasRequest(),
        message: useLatestCanvasRequest(),
      }),
      { wrapper: AttachmentCanvasProvider },
    );
    const utils = renderHook(() => useLatestCanvasRequest(), {
      wrapper: AttachmentCanvasProvider,
    });
    const message = view.result.current.message();
    const independent = utils.result.current();
    expect(message()).toBe(true);
    const source = view.result.current.source();
    expect(message()).toBe(false);
    expect(source()).toBe(true);
    expect(independent()).toBe(true);
    view.unmount();
    expect(source()).toBe(false);
    expect(independent()).toBe(true);
  });

  beforeEach(() => {
    URL.revokeObjectURL = vi.fn();
  });

  const renderCanvas = () =>
    renderHook(() => useAttachmentCanvas(), {
      wrapper: AttachmentCanvasProvider,
    });

  it('starts in the side-panel layout and toggles full width on and off', () => {
    const { result } = renderCanvas();
    expect(result.current.isFullWidth).toBe(false);

    act(() => result.current.toggleFullWidth());
    expect(result.current.isFullWidth).toBe(true);

    act(() => result.current.toggleFullWidth());
    expect(result.current.isFullWidth).toBe(false);
  });

  it('keeps full width when new content opens and leaves it when the canvas closes', () => {
    const { result } = renderCanvas();

    act(() => {
      result.current.openCanvas({
        type: AttachmentContentType.PlainText,
        text: 'first',
      });
      result.current.toggleFullWidth();
    });
    act(() => result.current.openCanvasLoading('second.txt', 'second-id'));
    expect(result.current.isFullWidth).toBe(true);

    act(() =>
      result.current.openCanvas(
        { type: AttachmentContentType.PlainText, text: 'second' },
        'second.txt',
        'second-id',
      ),
    );
    expect(result.current.isFullWidth).toBe(true);

    act(() => result.current.closeCanvas());
    expect(result.current.isFullWidth).toBe(false);
  });

  it('keeps the same full-width toggle across renders', () => {
    const { result, rerender } = renderCanvas();
    const { toggleFullWidth } = result.current;

    act(() => toggleFullWidth());
    rerender();

    expect(result.current.toggleFullWidth).toBe(toggleFullWidth);
  });

  it('tracks the pending type independently of the previous content and clears it after loading', () => {
    const { result } = renderCanvas();

    act(() => {
      result.current.openCanvas({
        type: AttachmentContentType.PlainText,
        text: 'previous file',
      });
      result.current.openCanvasLoading(
        'PDF without an extension',
        'pdf-id',
        AttachmentContentType.Pdf,
      );
    });
    expect(result.current.loadingContentType).toBe(AttachmentContentType.Pdf);
    expect(result.current.content.type).toBe(AttachmentContentType.PlainText);

    act(() => result.current.openCanvasLoading('next.txt'));
    expect(result.current.loadingContentType).toBeUndefined();

    act(() => {
      result.current.openCanvasLoading(
        'report.pdf',
        'pdf-id',
        AttachmentContentType.Pdf,
      );
      result.current.openCanvas({
        type: AttachmentContentType.Pdf,
        url: 'blob:pdf',
      });
    });
    expect(result.current.loadingContentType).toBeUndefined();

    act(() => {
      result.current.openCanvasLoading(
        'report.pdf',
        'pdf-id',
        AttachmentContentType.Pdf,
      );
      result.current.closeCanvas();
    });
    expect(result.current.loadingContentType).toBeUndefined();
  });

  it('keeps the retry of opened content until the canvas closes or reloads', () => {
    const { result } = renderCanvas();
    const onRetry = vi.fn();

    act(() => {
      result.current.openCanvas(
        { type: AttachmentContentType.PlainText, text: '' },
        'a.txt',
        'a',
        onRetry,
      );
    });
    result.current.retryCanvas?.();
    expect(onRetry).toHaveBeenCalledOnce();

    act(() => result.current.openCanvasLoading('a.txt', 'a'));
    expect(result.current.retryCanvas).toBeUndefined();

    act(() => {
      result.current.openCanvas(
        { type: AttachmentContentType.PlainText, text: '' },
        'a.txt',
        'a',
        onRetry,
      );
    });
    act(() => result.current.closeCanvas());
    expect(result.current.retryCanvas).toBeUndefined();
  });

  it('revokes the previous blob object URL when new content replaces it', () => {
    const { result } = renderCanvas();

    act(() => {
      result.current.openCanvas({
        type: AttachmentContentType.Pdf,
        url: 'blob:mock-pdf-url-1',
      });
    });

    act(() => {
      result.current.openCanvas({
        type: AttachmentContentType.Pdf,
        url: 'blob:mock-pdf-url-2',
      });
    });

    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-pdf-url-1');
    expect(URL.revokeObjectURL).not.toHaveBeenCalledWith('blob:mock-pdf-url-2');
  });

  it('revokes the current blob object URL on unmount', () => {
    const { result, unmount } = renderCanvas();

    act(() => {
      result.current.openCanvas({
        type: AttachmentContentType.Image,
        url: 'blob:mock-image-url',
      });
    });

    unmount();

    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-image-url');
  });

  it('does not revoke a remote (non-blob) URL', () => {
    const { result } = renderCanvas();

    act(() => {
      result.current.openCanvas({
        type: AttachmentContentType.Pdf,
        url: 'https://example.com/doc.pdf',
      });
    });

    act(() => {
      result.current.openCanvas({
        type: AttachmentContentType.PlainText,
        text: '',
      });
    });

    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });

  it('revokes the current blob URL when the canvas is closed', () => {
    const { result } = renderCanvas();

    act(() => {
      result.current.openCanvas({
        type: AttachmentContentType.Pdf,
        url: 'blob:mock-close-url',
      });
    });

    act(() => {
      result.current.closeCanvas();
    });

    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-close-url');
  });

  it('revokes an OOXML blob URL when the canvas is closed', () => {
    const { result } = renderCanvas();

    act(() => {
      result.current.openCanvas({
        type: AttachmentContentType.Ooxml,
        url: 'blob:mock-docx-url',
        format: OoxmlFileType.Docx,
      });
    });

    act(() => {
      result.current.closeCanvas();
    });

    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-docx-url');
  });

  it('revokes the previous OOXML blob URL when new content is opened', () => {
    const { result } = renderCanvas();

    act(() => {
      result.current.openCanvas({
        type: AttachmentContentType.Ooxml,
        url: 'blob:mock-replaced-url',
        format: OoxmlFileType.Xlsx,
      });
    });

    act(() => {
      result.current.openCanvas({
        type: AttachmentContentType.PlainText,
        text: 'replacement',
      });
    });

    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-replaced-url');
  });

  it('does not revoke content types with no url (e.g. PlainText)', () => {
    const { result, unmount } = renderCanvas();

    act(() => {
      result.current.openCanvas({
        type: AttachmentContentType.PlainText,
        text: 'hello',
      });
    });

    unmount();

    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });
});
