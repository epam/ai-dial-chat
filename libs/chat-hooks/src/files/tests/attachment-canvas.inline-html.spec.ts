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

const stubFetch = (handler: (url: string) => Promise<unknown>) => {
  const fetchMock = vi.fn((url: string) => {
    if (url.startsWith('/metadata')) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ etag: 'v1' }),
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
});
