import type { DisplayAttachment } from '@epam/ai-dial-chat-shared';
import {
  AttachmentType,
  RequestStatus,
  messageAttachmentToDisplayAttachment,
} from '@epam/ai-dial-chat-shared';
import { renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  downloadAttachment,
  isDownloadableAttachment,
  useAttachmentAction,
} from '../useAttachmentAction';

const mockOpenCanvas = vi.fn();

/*
 * Mocked without `importOriginal` — the real module transitively pulls in
 * @epam/pdf-highlighter-kit's compiled dist, whose internal relative import
 * doesn't resolve outside a bundler. Only `AttachmentContentType.Pdf` and
 * `useAttachmentCanvas` are actually used by the hook under test.
 */
vi.mock('@epam/ai-dial-attachment-canvas', () => ({
  AttachmentContentType: { Pdf: 'pdf' },
  useAttachmentCanvas: () => ({ openCanvas: mockOpenCanvas }),
}));

/* Mirrors the DIAL Core file-id-to-download-URL convention used in `apps/chat`. */
const resolveDownloadUrl = (fileId: string): string | undefined => {
  const withoutPrefix = fileId.slice('files/'.length);
  const slashIdx = withoutPrefix.indexOf('/');
  if (slashIdx < 0) return undefined;
  const bucket = withoutPrefix.slice(0, slashIdx);
  const path = withoutPrefix.slice(slashIdx + 1);
  return `/api/v1/files/download?bucket=${bucket}&path=${path}`;
};

const makeAttachment = (
  overrides?: Partial<DisplayAttachment>,
): DisplayAttachment => ({
  id: 'att1',
  name: 'file.pdf',
  contentType: 'application/pdf',
  type: AttachmentType.File,
  status: RequestStatus.Idle,
  ...overrides,
});

/*
 * `triggerAnchorDownload` appends its temporary anchor to the document and only
 * removes it on a timer, so with fake timers the anchor is still queryable while
 * the assertions run.
 */
const getDownloadAnchor = (): HTMLAnchorElement | null =>
  screen
    .queryAllByRole<HTMLAnchorElement>('link', { hidden: true })
    .find((anchor) => anchor.hasAttribute('download')) ?? null;

describe('useAttachmentAction', () => {
  let anchorClickSpy: ReturnType<typeof vi.spyOn>;
  let windowOpenSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    document.body.innerHTML = '';
    anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    windowOpenSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
  });

  afterEach(() => {
    vi.useRealTimers();
    anchorClickSpy.mockRestore();
    windowOpenSpy.mockRestore();
  });

  it('triggers an anchor download for a DIAL file attachment', () => {
    const { result } = renderHook(() =>
      useAttachmentAction({ resolveDownloadUrl }),
    );
    const attachment = makeAttachment({
      url: 'files/my-bucket/folder/file.pdf',
    });

    result.current.handleAttachmentClick(attachment);

    expect(anchorClickSpy).toHaveBeenCalledOnce();
    expect(getDownloadAnchor()?.href).toContain('/api/v1/files/download');
    expect(getDownloadAnchor()?.download).toBe('file.pdf');
  });

  it('downloads an inline attachment that carries its content in data', () => {
    const { result } = renderHook(() =>
      useAttachmentAction({ resolveDownloadUrl }),
    );
    const attachment = makeAttachment({
      name: 'report.md',
      contentType: 'text/markdown',
      url: undefined,
      data: btoa('# Report'),
    });

    result.current.handleAttachmentClick(attachment);

    expect(anchorClickSpy).toHaveBeenCalledOnce();
    expect(getDownloadAnchor()?.download).toBe('report.md');
  });

  it('is a no-op for an attachment without a DIAL file URL', () => {
    const { result } = renderHook(() =>
      useAttachmentAction({ resolveDownloadUrl }),
    );
    const attachment = makeAttachment({ url: 'https://external.com/file.pdf' });

    result.current.handleAttachmentClick(attachment);

    expect(anchorClickSpy).not.toHaveBeenCalled();
  });

  it('is a no-op for an attachment with no URL', () => {
    const { result } = renderHook(() =>
      useAttachmentAction({ resolveDownloadUrl }),
    );
    const attachment = makeAttachment({ url: undefined });

    result.current.handleAttachmentClick(attachment);

    expect(anchorClickSpy).not.toHaveBeenCalled();
  });

  it('opens the canvas scrolled to the page for a PDF referenceUrl with a page anchor', () => {
    const { result } = renderHook(() =>
      useAttachmentAction({ resolveDownloadUrl }),
    );
    const attachment = makeAttachment({
      url: undefined,
      referenceUrl: 'files/my-bucket/report.pdf#page=5',
    });

    result.current.handleAttachmentClick(attachment);

    expect(mockOpenCanvas).toHaveBeenCalledOnce();
    expect(mockOpenCanvas).toHaveBeenCalledWith(
      expect.objectContaining({ selectedHighlightId: expect.any(String) }),
      attachment.name,
    );
    expect(anchorClickSpy).not.toHaveBeenCalled();
    expect(windowOpenSpy).not.toHaveBeenCalled();
  });

  it('downloads a DIAL-file referenceUrl that is not a PDF', () => {
    const { result } = renderHook(() =>
      useAttachmentAction({ resolveDownloadUrl }),
    );
    const attachment = makeAttachment({
      url: undefined,
      referenceUrl: 'files/my-bucket/notes.md',
    });

    result.current.handleAttachmentClick(attachment);

    expect(mockOpenCanvas).not.toHaveBeenCalled();
    expect(anchorClickSpy).toHaveBeenCalledOnce();
  });

  /*
   * Regression: a project file reference went to `window.open` as a relative
   * URL, and a PDF one reached the canvas unresolved.
   */
  it('downloads a project file referenceUrl through the host resolver', () => {
    const resolveProjectUrl = vi.fn(
      (_fileId: string) => '/api/v1/projects/p/files/notes.md',
    );
    const { result } = renderHook(() =>
      useAttachmentAction({ resolveDownloadUrl: resolveProjectUrl }),
    );

    result.current.handleAttachmentClick(
      makeAttachment({
        url: undefined,
        referenceUrl: 'projects/my-bucket/q4/files/context/notes.md',
      }),
    );

    expect(resolveProjectUrl).toHaveBeenCalledWith(
      'projects/my-bucket/q4/files/context/notes.md',
    );
    expect(anchorClickSpy).toHaveBeenCalledOnce();
    expect(windowOpenSpy).not.toHaveBeenCalled();
  });

  it('opens a project PDF referenceUrl in the canvas at the resolved URL', () => {
    const { result } = renderHook(() =>
      useAttachmentAction({
        resolveDownloadUrl: () => '/api/v1/projects/p/files/handbook.pdf',
      }),
    );

    result.current.handleAttachmentClick(
      makeAttachment({
        url: undefined,
        referenceUrl: 'projects/my-bucket/q4/files/context/handbook.pdf#page=3',
      }),
    );

    expect(mockOpenCanvas).toHaveBeenCalledWith(
      expect.objectContaining({ url: '/api/v1/projects/p/files/handbook.pdf' }),
      expect.any(String),
    );
    expect(windowOpenSpy).not.toHaveBeenCalled();
  });

  it('opens an external referenceUrl in a new tab', () => {
    const { result } = renderHook(() =>
      useAttachmentAction({ resolveDownloadUrl }),
    );
    const attachment = makeAttachment({
      url: undefined,
      referenceUrl: 'https://example.com/source',
    });

    result.current.handleAttachmentClick(attachment);

    expect(mockOpenCanvas).not.toHaveBeenCalled();
    expect(windowOpenSpy).toHaveBeenCalledWith(
      'https://example.com/source',
      '_blank',
      'noopener,noreferrer',
    );
  });

  it('returns a stable callback reference across re-renders', () => {
    const { result, rerender } = renderHook(() =>
      useAttachmentAction({ resolveDownloadUrl }),
    );
    const first = result.current.handleAttachmentClick;
    rerender();
    expect(result.current.handleAttachmentClick).toBe(first);
  });

  describe('downloadAttachment', () => {
    it('triggers an anchor download and returns true for a DIAL file attachment', () => {
      const attachment = makeAttachment({
        url: 'files/my-bucket/folder/file.pdf',
      });

      const result = downloadAttachment(attachment, resolveDownloadUrl);

      expect(result).toBe(true);
      expect(anchorClickSpy).toHaveBeenCalledOnce();
      expect(getDownloadAnchor()?.href).toContain('/api/v1/files/download');
      expect(getDownloadAnchor()?.download).toBe('file.pdf');
    });

    it('triggers a blob download and returns true for an inline data attachment', () => {
      const attachment = makeAttachment({
        name: 'report.md',
        contentType: 'text/markdown',
        url: undefined,
        data: btoa('# Report'),
      });

      const result = downloadAttachment(attachment, resolveDownloadUrl);

      expect(result).toBe(true);
      expect(anchorClickSpy).toHaveBeenCalledOnce();
      expect(getDownloadAnchor()?.download).toBe('report.md');
    });

    it('returns false and does not download for a non-DIAL file URL', () => {
      const attachment = makeAttachment({
        url: 'https://external.com/file.pdf',
      });

      const result = downloadAttachment(attachment, resolveDownloadUrl);

      expect(result).toBe(false);
      expect(anchorClickSpy).not.toHaveBeenCalled();
    });

    it('returns false and does not download for a DIAL folder attachment (#7663)', () => {
      const attachment = makeAttachment({
        name: 'New folder',
        url: 'files/my-bucket/New%20folder/',
      });

      const result = downloadAttachment(attachment, resolveDownloadUrl);

      expect(result).toBe(false);
      expect(anchorClickSpy).not.toHaveBeenCalled();
    });

    it('passes a project file id to the host resolver and downloads its URL', () => {
      const resolveProjectUrl = vi.fn(
        (_fileId: string) => '/api/v1/projects/p/artifacts/report.pdf',
      );
      const attachment = makeAttachment({
        name: 'report.pdf',
        url: 'projects/my-bucket/q4/files/artifacts/report.pdf',
      });

      const result = downloadAttachment(attachment, resolveProjectUrl);

      expect(result).toBe(true);
      expect(resolveProjectUrl).toHaveBeenCalledWith(
        'projects/my-bucket/q4/files/artifacts/report.pdf',
      );
      expect(getDownloadAnchor()?.href).toContain(
        '/api/v1/projects/p/artifacts/report.pdf',
      );
    });

    it('returns false for a project file id the host cannot resolve', () => {
      const attachment = makeAttachment({
        url: 'projects/my-bucket/q4/files/tmp/x.csv',
      });

      const result = downloadAttachment(attachment, () => undefined);

      expect(result).toBe(false);
      expect(anchorClickSpy).not.toHaveBeenCalled();
    });

    it('returns false and does not download for an attachment with no URL', () => {
      const attachment = makeAttachment({ url: undefined });

      const result = downloadAttachment(attachment, resolveDownloadUrl);

      expect(result).toBe(false);
      expect(anchorClickSpy).not.toHaveBeenCalled();
    });
  });

  describe('isDownloadableAttachment', () => {
    it('accepts DIAL-hosted and inline attachments', () => {
      expect(
        isDownloadableAttachment(
          makeAttachment({ url: 'files/my-bucket/file.pdf' }),
        ),
      ).toBe(true);
      expect(
        isDownloadableAttachment(
          makeAttachment({ url: undefined, data: btoa('# Report') }),
        ),
      ).toBe(true);
    });

    it('accepts a project file attachment', () => {
      expect(
        isDownloadableAttachment(
          makeAttachment({
            url: 'projects/my-bucket/q4/files/artifacts/run-1/data.csv',
          }),
        ),
      ).toBe(true);
    });

    it('rejects a DIAL folder attachment (#7663)', () => {
      expect(
        isDownloadableAttachment(
          makeAttachment({ url: 'files/my-bucket/New%20folder/' }),
        ),
      ).toBe(false);
    });

    it('rejects reference-only and external attachments', () => {
      expect(
        isDownloadableAttachment(
          makeAttachment({ url: 'https://external.com/file.pdf' }),
        ),
      ).toBe(false);
      expect(
        isDownloadableAttachment(
          makeAttachment({
            url: undefined,
            referenceUrl: 'https://example.com/source',
          }),
        ),
      ).toBe(false);
    });
  });

  const blocked = messageAttachmentToDisplayAttachment(
    {
      title: 'leak.png',
      type: 'image/png',
      url: 'https://external.example/leak.png',
      data: 'AAAA',
      reference_url: 'https://external.example/ref.png',
    },
    { resolvePreviewUrl: () => null },
  );

  it('keeps a DIAL PDF downloadable when its reference is an external image', () => {
    const pdf = messageAttachmentToDisplayAttachment(
      {
        title: 'report.pdf',
        type: 'application/pdf',
        url: 'files/b/report.pdf',
        reference_url: 'https://example.com/fig.png',
      },
      { resolvePreviewUrl: () => null },
    );
    expect(pdf.isPreviewBlocked).toBeUndefined();
    expect(isDownloadableAttachment(pdf)).toBe(true);
    expect(downloadAttachment(pdf, resolveDownloadUrl)).toBe(true);
    expect(getDownloadAnchor()?.getAttribute('href')).toBe(
      '/api/v1/files/download?bucket=b&path=report.pdf',
    );
  });

  it('does not download, open a canvas or open a tab for a blocked attachment', () => {
    const { result } = renderHook(() =>
      useAttachmentAction({ resolveDownloadUrl }),
    );

    result.current.handleAttachmentClick(blocked);

    expect(getDownloadAnchor()).toBeNull();
    expect(mockOpenCanvas).not.toHaveBeenCalled();
    expect(windowOpenSpy).not.toHaveBeenCalled();
  });

  it('reports a blocked attachment as not downloadable and downloadAttachment declines it', () => {
    expect(isDownloadableAttachment(blocked)).toBe(false);
    expect(downloadAttachment(blocked, resolveDownloadUrl)).toBe(false);
  });
});
