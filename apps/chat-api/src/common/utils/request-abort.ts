import { ServiceUnavailableException } from '@nestjs/common';
import { watchRequestClose, type HttpRequest } from '../../http';

/**
 * Runs an upstream call that is abandoned with a 503 when the caller's signal
 * aborts or the deadline passes. The callback receives the signal to forward
 * to the upstream request; it is not called when the signal is already aborted.
 * @param signal - caller's signal, usually the client-disconnect signal
 * @param timeoutMs - deadline in milliseconds
 * @param unavailableMessage - message of the 503 raised on abort or timeout
 * @param run - starts the upstream call with the combined signal
 */
export const runWithDeadline = async <T>(
  signal: AbortSignal,
  timeoutMs: number,
  unavailableMessage: string,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> => {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();
  const timeout = setTimeout(abort, timeoutMs);
  let rejectAborted: (() => void) | undefined;
  try {
    const aborted = new Promise<never>((_resolve, reject) => {
      rejectAborted = () =>
        reject(new ServiceUnavailableException(unavailableMessage));
      controller.signal.addEventListener('abort', rejectAborted, {
        once: true,
      });
      if (controller.signal.aborted) rejectAborted();
    });
    if (controller.signal.aborted) return await aborted;
    return await Promise.race([run(controller.signal), aborted]);
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
    if (rejectAborted)
      controller.signal.removeEventListener('abort', rejectAborted);
  }
};

/**
 * Runs `run` with a signal that aborts when the request closes — whether the
 * response was sent or the connection dropped — and detaches the listener once
 * `run` settles.
 */
export const runUntilRequestClose = async <T>(
  req: HttpRequest,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> => {
  const watch = watchRequestClose(req);
  try {
    return await run(watch.signal);
  } finally {
    watch.dispose();
  }
};
