import {
  AttachmentType,
  RequestStatus,
  type DisplayAttachment,
} from '@epam/ai-dial-chat-shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearAttachmentCache,
  resolveInlineHtmlWidgetText,
  type AttachmentCanvasUrlResolvers,
} from '../attachment-canvas';

/* Same reason as `attachment-canvas.spec.ts`: the real module pulls in the PDF viewer's compiled dist. */
vi.mock('@epam/ai-dial-attachment-canvas', () => ({
  AttachmentContentType: { Error: 'error' },
  AttachmentErrorType: { Forbidden: 'forbidden', LoadFailed: 'load_failed' },
  OoxmlFileType: {},
  OoxmlHighlightKind: {},
  getOoxmlFileType: () => undefined,
}));

const toDownloadUrl = (url: string): string | undefined =>
  url.startsWith('files/bucket/')
    ? `/download?path=${url.slice('files/bucket/'.length)}`
    : undefined;

const resolvers: AttachmentCanvasUrlResolvers = {
  resolveDialFileDownloadUrl: toDownloadUrl,
  resolveDialFileMetadataUrl: (url) =>
    url.startsWith('files/bucket/')
      ? `/metadata?path=${url.slice('files/bucket/'.length)}`
      : undefined,
  resolveDialUrl: (attachment) =>
    attachment.url != null ? toDownloadUrl(attachment.url) : undefined,
};

const makeWidget = (overrides: Partial<DisplayAttachment>): DisplayAttachment =>
  ({
    id: 'widget',
    name: 'widget',
    contentType: 'text/html;profile=dial-inline',
    type: AttachmentType.File,
    status: RequestStatus.Idle,
    ...overrides,
  }) as DisplayAttachment;

const stubFetch = (
  handler: (url: string) => Promise<unknown>,
  metadata: { etag?: string; contentLength?: number } = { etag: 'v1' },
) => {
  const fetchMock = vi.fn((url: string) => {
    if (url.startsWith('/metadata')) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve(metadata),
      });
    }
    return handler(url);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

const countContentFetches = (fetchMock: ReturnType<typeof vi.fn>): number =>
  fetchMock.mock.calls.filter(([url]) =>
    (url as string).startsWith('/download'),
  ).length;

describe('resolveInlineHtmlWidgetText', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearAttachmentCache();
  });

  it('returns null when the attachment has no text source', async () => {
    const result = await resolveInlineHtmlWidgetText(
      makeWidget({ url: 'https://example.com/page.html' }),
      resolvers,
    );

    expect(result).toBeNull();
  });

  it('decodes inline base64 data into text', async () => {
    const result = await resolveInlineHtmlWidgetText(
      makeWidget({ data: btoa('<p>hi</p>') }),
      resolvers,
    );

    expect(result).toBe('<p>hi</p>');
  });

  it.each(['', '  \n\t '])(
    'returns null for empty or whitespace-only inline data (%j)',
    async (text) => {
      const result = await resolveInlineHtmlWidgetText(
        makeWidget({ data: btoa(text) }),
        resolvers,
      );

      expect(result).toBeNull();
    },
  );

  it('returns null for inline data over the 1 MiB limit', async () => {
    const result = await resolveInlineHtmlWidgetText(
      makeWidget({ data: btoa('a'.repeat(1_048_577)) }),
      resolvers,
    );

    expect(result).toBeNull();
  });

  it('accepts text of exactly 1 MiB', async () => {
    const result = await resolveInlineHtmlWidgetText(
      makeWidget({ data: btoa('a'.repeat(1_048_576)) }),
      resolvers,
    );

    expect(result).toHaveLength(1_048_576);
  });

  it('fetches the text of a DIAL file', async () => {
    stubFetch(() =>
      Promise.resolve({ ok: true, text: () => Promise.resolve('<p>file</p>') }),
    );

    const result = await resolveInlineHtmlWidgetText(
      makeWidget({ url: 'files/bucket/page.html' }),
      resolvers,
    );

    expect(result).toBe('<p>file</p>');
  });

  it('returns null for a fetched text over the limit', async () => {
    stubFetch(() =>
      Promise.resolve({
        ok: true,
        text: () => Promise.resolve('a'.repeat(1_048_577)),
      }),
    );

    const result = await resolveInlineHtmlWidgetText(
      makeWidget({ url: 'files/bucket/big.html' }),
      resolvers,
    );

    expect(result).toBeNull();
  });

  it.each([403, 500])('rejects when the fetch answers %s', async (status) => {
    stubFetch(() => Promise.resolve({ ok: false, status }));

    await expect(
      resolveInlineHtmlWidgetText(
        makeWidget({ url: 'files/bucket/page.html' }),
        resolvers,
      ),
    ).rejects.toThrow(/Failed to load HTML content/);
  });

  it('rejects when the network fails', async () => {
    stubFetch(() => Promise.reject(new TypeError('offline')));

    await expect(
      resolveInlineHtmlWidgetText(
        makeWidget({ url: 'files/bucket/page.html' }),
        resolvers,
      ),
    ).rejects.toThrow(/Failed to load HTML content/);
  });

  it('serves a second request for the same file from the cache', async () => {
    const fetchMock = stubFetch(() =>
      Promise.resolve({ ok: true, text: () => Promise.resolve('<p>c</p>') }),
    );
    const widget = makeWidget({ url: 'files/bucket/cached.html' });

    await resolveInlineHtmlWidgetText(widget, resolvers);
    await resolveInlineHtmlWidgetText(widget, resolvers);

    expect(countContentFetches(fetchMock)).toBe(1);
  });

  describe('download cap', () => {
    const CAP = 3 * 1_048_576;
    const encoder = new TextEncoder();

    /** A response whose body streams `chunks`, with spies on both cancel paths. */
    const streamResponse = (
      chunks: Uint8Array[],
      headers: Record<string, string> = {},
    ) => {
      const queue = [...chunks];
      const readerCancel = vi.fn(() => Promise.resolve());
      const bodyCancel = vi.fn(() => Promise.resolve());
      const response = {
        ok: true,
        headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
        text: vi.fn(() => Promise.resolve('unexpected full read')),
        body: {
          cancel: bodyCancel,
          getReader: () => ({
            read: () => {
              const value = queue.shift();
              return Promise.resolve(
                value == null ? { done: true } : { done: false, value },
              );
            },
            cancel: readerCancel,
          }),
        },
      };
      return { response, readerCancel, bodyCancel };
    };

    it('does not request the content when the metadata reports a size beyond the cap', async () => {
      const fetchMock = stubFetch(() => Promise.reject(new Error('no body')), {
        etag: 'v1',
        contentLength: CAP + 1,
      });

      const result = await resolveInlineHtmlWidgetText(
        makeWidget({ url: 'files/bucket/huge.html' }),
        resolvers,
      );

      expect(result).toBeNull();
      expect(countContentFetches(fetchMock)).toBe(0);
    });

    it('cancels the body unread when Content-Length is beyond the cap', async () => {
      const { response, bodyCancel } = streamResponse([], {
        'content-length': String(CAP + 1),
      });
      stubFetch(() => Promise.resolve(response), { etag: 'v1' });

      const result = await resolveInlineHtmlWidgetText(
        makeWidget({ url: 'files/bucket/declared.html' }),
        resolvers,
      );

      expect(result).toBeNull();
      expect(bodyCancel).toHaveBeenCalledOnce();
      expect(response.text).not.toHaveBeenCalled();
    });

    it('stops reading a stream with no Content-Length once it is beyond the cap', async () => {
      const chunk = new Uint8Array(1_048_576);
      const { response, readerCancel } = streamResponse([
        chunk,
        chunk,
        chunk,
        chunk,
        chunk,
      ]);
      stubFetch(() => Promise.resolve(response), {});

      const result = await resolveInlineHtmlWidgetText(
        makeWidget({ url: 'files/bucket/stream.html' }),
        resolvers,
      );

      expect(result).toBeNull();
      expect(readerCancel).toHaveBeenCalledOnce();
    });

    it('still resolves a file just under the 1 MiB text limit from a stream', async () => {
      const text = 'a'.repeat(1_048_000);
      const { response } = streamResponse(
        [
          encoder.encode(text.slice(0, 500_000)),
          encoder.encode(text.slice(500_000)),
        ],
        { 'content-length': String(text.length) },
      );
      stubFetch(() => Promise.resolve(response), {
        etag: 'v1',
        contentLength: text.length,
      });

      const result = await resolveInlineHtmlWidgetText(
        makeWidget({ url: 'files/bucket/ok.html' }),
        resolvers,
      );

      expect(result).toBe(text);
    });

    it('leaves nothing in the cache after an aborted read', async () => {
      let isHuge = true;
      const huge = streamResponse([
        new Uint8Array(CAP),
        new Uint8Array(CAP),
      ]).response;
      const fetchMock = stubFetch(
        () =>
          Promise.resolve(
            isHuge
              ? huge
              : { ok: true, text: () => Promise.resolve('<p>small</p>') },
          ),
        { etag: 'v1' },
      );
      const widget = makeWidget({ url: 'files/bucket/changing.html' });

      expect(await resolveInlineHtmlWidgetText(widget, resolvers)).toBeNull();
      isHuge = false;
      expect(await resolveInlineHtmlWidgetText(widget, resolvers)).toBe(
        '<p>small</p>',
      );
      expect(countContentFetches(fetchMock)).toBe(2);
    });

    it('caches a complete capped read for the next caller', async () => {
      const fetchMock = stubFetch(() =>
        Promise.resolve({ ok: true, text: () => Promise.resolve('<p>c</p>') }),
      );
      const widget = makeWidget({ url: 'files/bucket/again.html' });

      await resolveInlineHtmlWidgetText(widget, resolvers);
      await resolveInlineHtmlWidgetText(widget, resolvers);

      expect(countContentFetches(fetchMock)).toBe(1);
    });
  });
});
