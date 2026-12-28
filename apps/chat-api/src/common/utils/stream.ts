import { Readable } from 'node:stream';
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web';

/**
 * `Readable.fromWeb()` for a DIAL Core response body, with a permanent
 * `'error'` listener.
 *
 * DIAL Core streaming calls pass an `AbortSignal.timeout(...)` that stays
 * bound to the response body after the headers arrive. A consumer that fails
 * without destroying the `Readable` leaves it alive — `pipeline()` does this
 * when the destination is already destroyed (it rejects with
 * `ERR_STREAM_UNABLE_TO_PIPE` and never touches the source). The timeout
 * later errors that abandoned `Readable`, and Node throws an `'error'` event
 * that has no listener, which kills the process.
 *
 * `pipeline()`, `finished()` and other consumers still see the error through
 * their own listeners; this one only keeps a late error from becoming
 * uncaught. It does not release the upstream connection — the caller must
 * still destroy the `Readable` on failure, as `pipeResponseBody` (`http/`) does.
 */
export const readableFromWeb = (stream: ReadableStream): Readable => {
  const readable = Readable.fromWeb(
    stream as NodeWebReadableStream<Uint8Array>,
  );
  readable.on('error', () => undefined);
  return readable;
};
