import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DialClientService } from '../../dial/dial-client.service';
import {
  ICON_IMAGE_MAX_BYTES,
  IconImageType,
  parseFileReference,
  readImageAttachment,
} from '../icon/read-image-attachment';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
const GIF = Buffer.from('GIF89a-not-allowed');

const message = (...attachments: unknown[]) => ({
  content: '',
  custom_content: { attachments },
});
const inline = (bytes: Uint8Array, type = 'image/png') => ({
  type,
  data: Buffer.from(bytes).toString('base64'),
});
const fileBody = (bytes: Uint8Array) =>
  new Response(Buffer.from(bytes)) as unknown as Response;

describe('readImageAttachment', () => {
  const downloadFile = vi.fn();
  const dialClient = {
    client: { downloadFile },
  } as unknown as DialClientService;
  const signal = new AbortController().signal;
  const read = (reply: unknown) =>
    readImageAttachment(reply, dialClient, 'caller-token', signal);

  beforeEach(() => {
    downloadFile.mockReset();
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads an inline PNG', async () => {
    const image = await read(message(inline(PNG)));
    expect(image?.type).toBe(IconImageType.Png);
    expect(Buffer.from(image?.bytes ?? [])).toEqual(PNG);
  });

  it('reads an inline JPEG', async () => {
    const image = await read(message(inline(JPEG, 'image/jpeg')));
    expect(image?.type).toBe(IconImageType.Jpeg);
  });

  it('trusts the bytes, not the declared type', async () => {
    expect((await read(message(inline(PNG, 'image/jpeg'))))?.type).toBe(
      IconImageType.Png,
    );
    expect(await read(message(inline(GIF, 'image/png')))).toBeUndefined();
  });

  it('downloads a file reference with the caller token and a signal', async () => {
    downloadFile.mockResolvedValue({ response: fileBody(PNG) });

    const image = await read(
      message({ type: 'image/png', url: 'files/Bucket1/gen/my%20icon.png' }),
    );

    expect(image?.type).toBe(IconImageType.Png);
    expect(downloadFile).toHaveBeenCalledWith(
      'Bucket1',
      'gen/my%20icon.png',
      expect.objectContaining({
        headers: { Authorization: 'Bearer caller-token' },
        signal,
      }),
    );
  });

  it.each([
    'https://example.com/icon.png',
    'http://example.com/icon.png',
    '//example.com/icon.png',
    'data:image/png;base64,AAAA',
    'file:///etc/passwd',
  ])('never fetches the absolute or foreign url %s', async (url) => {
    expect(await read(message({ type: 'image/png', url }))).toBeUndefined();
    expect(downloadFile).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    'files/b/../secret.png',
    'files/b/a/./b.png',
    'files/../b/x.png',
    'files/b/%2e%2e/secret.png',
    'files/b/a%2fb.png',
    'files/b/a%5cb.png',
    'files/b//x.png',
    'files/b/x.png/',
    'files/b',
    'files/',
    'files/b/x.png?download=1',
    'files/b/x.png#frag',
    'files/b/%ZZ.png',
    'files/b/a\\b.png',
    'files/b/a\u0000b.png',
    '/files/b/x.png',
    'public/b/x.png',
    'users/b/x.png',
  ])('downloads nothing for the reference %j', async (url) => {
    expect(await read(message({ type: 'image/png', url }))).toBeUndefined();
    expect(downloadFile).not.toHaveBeenCalled();
  });

  it('treats a failed or empty download as nothing usable', async () => {
    downloadFile.mockResolvedValueOnce({
      error: { message: 'x' },
      response: new Response('', { status: 404 }),
    });
    expect(
      await read(message({ type: 'image/png', url: 'files/b/x.png' })),
    ).toBeUndefined();
    downloadFile.mockRejectedValueOnce(new Error('network'));
    expect(
      await read(message({ type: 'image/png', url: 'files/b/x.png' })),
    ).toBeUndefined();
  });

  it('rejects a download whose bytes are not an image', async () => {
    downloadFile.mockResolvedValue({ response: fileBody(GIF) });
    expect(
      await read(message({ type: 'image/png', url: 'files/b/x.png' })),
    ).toBeUndefined();
  });

  it('rejects an inline image over 1 MB', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(ICON_IMAGE_MAX_BYTES)]);
    expect(await read(message(inline(big)))).toBeUndefined();
  });

  it('accepts an inline image of exactly 1 MB', async () => {
    const exact = Buffer.concat([
      PNG,
      Buffer.alloc(ICON_IMAGE_MAX_BYTES - PNG.length),
    ]);
    expect((await read(message(inline(exact))))?.type).toBe(IconImageType.Png);
  });

  it('rejects a downloaded image over 1 MB', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(ICON_IMAGE_MAX_BYTES)]);
    downloadFile.mockResolvedValue({ response: fileBody(big) });
    expect(
      await read(message({ type: 'image/png', url: 'files/b/x.png' })),
    ).toBeUndefined();
  });

  it('rejects inline data that is not base64', async () => {
    expect(
      await read(message({ type: 'image/png', data: '<svg></svg>' })),
    ).toBeUndefined();
  });

  it('skips an unusable attachment and takes the next usable one', async () => {
    const image = await read(
      message(
        { type: 'text/markdown', data: 'hello' },
        { type: 'image/png', url: 'https://example.com/a.png' },
        inline(JPEG, 'image/jpeg'),
      ),
    );
    expect(image?.type).toBe(IconImageType.Jpeg);
  });

  it('ignores an attachment that holds both data and url', async () => {
    expect(
      await read(
        message({
          type: 'image/png',
          ...inline(PNG),
          url: 'files/b/x.png',
        }),
      ),
    ).toBeUndefined();
    expect(downloadFile).not.toHaveBeenCalled();
  });

  it.each([
    ['no custom content', { content: 'text only' }],
    ['no attachments', { custom_content: {} }],
    [
      'attachments that are not a list',
      { custom_content: { attachments: 'x' } },
    ],
    ['an empty list', message()],
    ['attachment entries that are not objects', message(null, 7, 'x')],
    ['a missing message', undefined],
    ['a message that is not an object', 'hello'],
  ])('finds nothing for %s', async (_label, reply) => {
    expect(await read(reply)).toBeUndefined();
  });

  it('reads at most the first few attachments', async () => {
    const unusable = { type: 'text/plain', data: 'hello' };
    expect(
      await read(message(unusable, unusable, unusable, inline(PNG))),
    ).toBeUndefined();
  });
});

describe('parseFileReference', () => {
  it('returns plain bucket and path segments', () => {
    expect(parseFileReference('files/B/a/b%20c.png')).toEqual({
      bucket: 'B',
      path: 'a/b c.png',
    });
  });
});
