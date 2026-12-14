import { ServiceUnavailableException } from '@nestjs/common';
import type { Request, Response } from 'express';

/**
 * Builds a signal that aborts when the client disconnects before the response
 * is sent. Call `dispose` in a `finally` block to detach the listeners.
 * @param req - incoming request
 * @param res - response the handler writes to
 */
export const createDisconnectSignal = (
  req: Request,
  res: Response,
): { signal: AbortSignal; dispose: () => void } => {
  const controller = new AbortController();
  const abort = () => controller.abort();
  req.once('aborted', abort);
  res.once('close', abort);
  if (req.aborted || res.destroyed) abort();
  return {
    signal: controller.signal,
    dispose: () => {
      req.off('aborted', abort);
      res.off('close', abort);
    },
  };
};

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
