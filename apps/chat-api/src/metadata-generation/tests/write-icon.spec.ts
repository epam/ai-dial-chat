import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BucketService } from '../../auth/bucket/bucket.service';
import type { DialClientService } from '../../dial/dial-client.service';
import { IconFileType, writeIcon } from '../icon/write-icon';

describe('writeIcon', () => {
  const uploadFile = vi.fn();
  const getUserBucket = vi.fn();
  const dialClient = { client: { uploadFile } } as unknown as DialClientService;
  const buckets = { getUserBucket } as unknown as BucketService;
  const bytes = new Uint8Array([1, 2, 3]);

  beforeEach(() => {
    uploadFile.mockReset().mockResolvedValue({ response: new Response() });
    getUserBucket.mockReset().mockResolvedValue({ bucket: 'LookedUp' });
  });

  const write = (overrides: Partial<Parameters<typeof writeIcon>[2]> = {}) =>
    writeIcon(dialClient, buckets, {
      token: 'caller-token',
      sessionBucket: 'SessionBucket',
      bytes,
      type: IconFileType.Png,
      signal: new AbortController().signal,
      ...overrides,
    });
  const uploadedPart = () => {
    const body = uploadFile.mock.calls[0][2].body as FormData;
    return body.get('file') as File;
  };

  it('returns a files reference in the session bucket under the generated-icons folder', async () => {
    await expect(write()).resolves.toMatch(
      /^files\/SessionBucket\/uploads\/generated-icons\/[0-9a-f-]{36}\/icon\.png$/,
    );
  });

  it('uploads to the same bucket and path it returns, with the caller token', async () => {
    const url = await write();

    const [bucket, path, options] = uploadFile.mock.calls[0];
    expect(url).toBe(`files/${bucket}/${path}`);
    expect(options.headers).toEqual({ Authorization: 'Bearer caller-token' });
    expect(getUserBucket).not.toHaveBeenCalled();
  });

  it('passes the caller signal to the upload so a deadline or disconnect abandons it', async () => {
    const controller = new AbortController();
    await write({ signal: controller.signal });

    expect(uploadFile.mock.calls[0][2].signal).toBe(controller.signal);
  });

  it.each([
    [IconFileType.Svg, 'svg', 'image/svg+xml'],
    [IconFileType.Png, 'png', 'image/png'],
    [IconFileType.Jpeg, 'jpg', 'image/jpeg'],
  ])(
    'names a %s file icon.%s and sends it as %s',
    async (type, extension, contentType) => {
      const url = await write({ type });

      expect(url.endsWith(`/icon.${extension}`)).toBe(true);
      expect(uploadedPart().type).toBe(contentType);
    },
  );

  it('uploads the exact bytes, also when the icon is SVG text', async () => {
    await write({ bytes: '<svg></svg>', type: IconFileType.Svg });
    expect(await uploadedPart().text()).toBe('<svg></svg>');

    uploadFile.mockClear();
    await write();
    expect(new Uint8Array(await uploadedPart().arrayBuffer())).toEqual(bytes);
  });

  it('sends a multipart form body', async () => {
    await write();
    expect(uploadFile.mock.calls[0][2].body).toBeInstanceOf(FormData);
  });

  it('looks the bucket up when the session holds none', async () => {
    const url = await write({ sessionBucket: '' });

    expect(getUserBucket).toHaveBeenCalledWith('caller-token');
    expect(url.startsWith('files/LookedUp/')).toBe(true);
  });

  it('answers 502 when the bucket cannot be resolved', async () => {
    getUserBucket.mockRejectedValue(new Error('core down'));
    await expect(write({ sessionBucket: '' })).rejects.toMatchObject({
      status: 502,
    });
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('uses a new folder for every call', async () => {
    const first = await write();
    const second = await write();
    expect(first).not.toBe(second);
  });

  it.each([
    ['an error body', { error: { message: 'x' }, response: new Response() }],
    ['a failed status', { response: new Response('', { status: 500 }) }],
  ])('answers 502 for %s', async (_label, result) => {
    uploadFile.mockResolvedValue(result);
    await expect(write()).rejects.toMatchObject({ status: 502 });
  });

  it('answers 502 when the request throws', async () => {
    uploadFile.mockRejectedValue(new Error('network'));
    await expect(write()).rejects.toMatchObject({ status: 502 });
  });
});
