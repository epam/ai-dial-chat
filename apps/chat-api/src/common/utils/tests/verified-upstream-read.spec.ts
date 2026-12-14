import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  readVerifiedUpstream,
  VerifiedReadError,
  VerifiedReadFailure,
} from '../verified-upstream-read';

const URL_UNDER_TEST = new URL('http://themes.test/brands/logo.svg');
const BODY = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');
const SHA256 = createHash('sha256').update(BODY).digest('hex');

const stubFetch = (implementation: typeof fetch) =>
  vi.stubGlobal('fetch', vi.fn(implementation));

const respond = (
  body: ConstructorParameters<typeof Response>[0],
  init: ResponseInit = {},
) => stubFetch(async () => new Response(body, init));

const read = (
  overrides: Partial<Parameters<typeof readVerifiedUpstream>[0]> = {},
) =>
  readVerifiedUpstream({
    url: URL_UNDER_TEST,
    maxBytes: 1024,
    timeoutMs: 1000,
    expected: { bytes: BODY.length, sha256: SHA256 },
    ...overrides,
  });

const expectFailure = async (
  promise: Promise<unknown>,
  failure: VerifiedReadFailure,
  details: object = {},
) => {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(VerifiedReadError);
  expect(error).toMatchObject({ failure, details });
};

describe('readVerifiedUpstream', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('returns the bytes when size and hash match, refusing redirects', async () => {
    respond(BODY);

    const body = await read();

    expect(body.equals(BODY)).toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      URL_UNDER_TEST,
      expect.objectContaining({ redirect: 'manual' }),
    );
  });

  it('returns unverified bytes when nothing is declared', async () => {
    respond('anything');

    await expect(read({ expected: undefined })).resolves.toEqual(
      Buffer.from('anything'),
    );
  });

  it.each([
    ['a missing resource', 404],
    ['a server error', 500],
    ['a redirect', 302],
  ])('reports the status of %s', async (_case, status) => {
    respond(null, { status, headers: { location: 'http://evil.test/' } });

    await expectFailure(read(), VerifiedReadFailure.Status, { status });
  });

  it('reports a body shorter than declared', async () => {
    respond(BODY.subarray(1));

    await expectFailure(read(), VerifiedReadFailure.Size, {
      bytes: BODY.length - 1,
    });
  });

  it('stops reading a body once it exceeds the cap', async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(64));
      },
    });
    respond(stream);

    await expectFailure(read({ maxBytes: 100 }), VerifiedReadFailure.Oversize);
    expect(pulled).toBeLessThan(5);
  });

  it('refuses a declared Content-Length over the cap before reading', async () => {
    respond(BODY, { headers: { 'content-length': '5000' } });

    await expectFailure(read({ maxBytes: 100 }), VerifiedReadFailure.Oversize);
  });

  it('reports a hash mismatch', async () => {
    respond(BODY);

    await expectFailure(
      read({ expected: { bytes: BODY.length, sha256: '0'.repeat(64) } }),
      VerifiedReadFailure.Hash,
    );
  });

  it('reports a timeout when the upstream does not answer in time', async () => {
    vi.useFakeTimers();
    stubFetch(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })),
          );
        }),
    );

    const promise = read();
    const expectation = expectFailure(promise, VerifiedReadFailure.Timeout);
    await vi.advanceTimersByTimeAsync(1000);
    await expectation;
  });

  it('reports an unreachable upstream', async () => {
    stubFetch(async () => {
      throw new TypeError('fetch failed');
    });

    await expectFailure(read(), VerifiedReadFailure.Unreachable);
  });
});
