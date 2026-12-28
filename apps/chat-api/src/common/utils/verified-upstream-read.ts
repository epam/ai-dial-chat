import { createHash } from 'node:crypto';

/** Why `readVerifiedUpstream` refused a resource. */
export enum VerifiedReadFailure {
  /** The upstream answered a non-2xx status, including a refused redirect. */
  Status = 'status',
  /** The body, or its declared `Content-Length`, exceeds the byte cap. */
  Oversize = 'oversize',
  /** The body length differs from the declared byte count. */
  Size = 'size',
  /** The body hash differs from the declared SHA-256. */
  Hash = 'hash',
  /** The upstream did not answer within the timeout. */
  Timeout = 'timeout',
  /** The upstream could not be reached. */
  Unreachable = 'unreachable',
}

/**
 * A refused read. `status` is set for `Status`, `bytes` for `Size`; neither
 * carries upstream content, so callers may log them.
 */
export class VerifiedReadError extends Error {
  constructor(
    readonly failure: VerifiedReadFailure,
    readonly details: { status?: number; bytes?: number } = {},
  ) {
    super(`Verified upstream read failed: ${failure}`);
    this.name = 'VerifiedReadError';
  }
}

/** What a published resource declares about its own bytes. */
export interface VerifiedReadExpectation {
  /** Exact byte length. */
  bytes: number;
  /** Lowercase hex SHA-256 of the exact bytes. */
  sha256: string;
}

export interface VerifiedReadRequest {
  /** Absolute upstream URL; the caller has already confined it to its directory. */
  url: URL;
  /** Byte cap; reading stops as soon as it is exceeded. */
  maxBytes: number;
  /** Timeout for the whole read, in milliseconds. */
  timeoutMs: number;
  /** Declared size and hash, verified before the bytes are returned. */
  expected?: VerifiedReadExpectation;
}

const readBounded = async (
  response: Response,
  maxBytes: number,
): Promise<Buffer> => {
  const declaredLength = Number(response.headers.get('content-length'));
  if (declaredLength > maxBytes) {
    await response.body?.cancel();
    throw new VerifiedReadError(VerifiedReadFailure.Oversize);
  }
  if (!response.body) return Buffer.alloc(0);

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new VerifiedReadError(VerifiedReadFailure.Oversize);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, total);
};

const verify = (body: Buffer, expected?: VerifiedReadExpectation): void => {
  if (!expected) return;
  if (body.length !== expected.bytes) {
    throw new VerifiedReadError(VerifiedReadFailure.Size, {
      bytes: body.length,
    });
  }
  const sha256 = createHash('sha256').update(body).digest('hex');
  if (sha256 !== expected.sha256) {
    throw new VerifiedReadError(VerifiedReadFailure.Hash);
  }
};

/**
 * Reads one static upstream resource with the guarantees published hashed
 * resources need: redirects are refused, time and bytes are bounded, and the
 * declared size and SHA-256 are verified before the bytes are returned.
 * Failures are typed, so each caller maps them to its own HTTP errors and
 * log lines.
 *
 * @throws {VerifiedReadError} For every refused read
 */
export const readVerifiedUpstream = async ({
  url,
  maxBytes,
  timeoutMs,
  expected,
}: VerifiedReadRequest): Promise<Buffer> => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    /*
     * `manual` instead of `error`: a refused redirect is then a 3xx status,
     * which callers report as a bad upstream, rather than a TypeError that
     * looks like an outage.
     */
    const response = await fetch(url, {
      redirect: 'manual',
      signal: controller.signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new VerifiedReadError(VerifiedReadFailure.Status, {
        status: response.status,
      });
    }
    const body = await readBounded(response, maxBytes);
    verify(body, expected);
    return body;
  } catch (error) {
    if (error instanceof VerifiedReadError) throw error;
    throw new VerifiedReadError(
      controller.signal.aborted
        ? VerifiedReadFailure.Timeout
        : VerifiedReadFailure.Unreachable,
    );
  } finally {
    clearTimeout(timeoutId);
  }
};
