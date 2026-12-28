import type { Response } from 'express';
import {
  SSE_INIT_PAYLOAD,
  SSE_RELEASE_TIMEOUT_MS,
  SseReleaseOutcome,
  SseDrainResult,
  type SseSink,
  type SseWriteResult,
} from '../../common/utils/sse';
import type { HttpResponse } from '../http-response';
import { toExpress } from './express-bridge';

/**
 * Sends the SSE response headers and the initial `SSE_INIT_PAYLOAD`
 * comment, so every browser — Firefox included — surfaces the stream to the
 * caller immediately instead of waiting for the first real event.
 *
 * Callers that need extra response headers must set them before calling this.
 */
export const startSseResponse = (res: Response): void => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  res.write(SSE_INIT_PAYLOAD);
};

/**
 * Wraps `res.write()` so every SSE handler shares the same backpressure
 * signal instead of four bespoke checks of its boolean return value.
 */
export const writeSseChunk = (
  res: Response,
  chunk: Uint8Array | string,
): SseWriteResult => {
  if (res.writableEnded) {
    return { written: false, needsDrain: false };
  }

  const needsDrain = !res.write(chunk);
  return { written: true, needsDrain };
};

/**
 * Resolves on whichever comes first: the response's `'drain'` event, the
 * given `signal` aborting (connection closed / upstream error), or
 * `timeoutMs` elapsing. Always tears down its own listeners/timer before
 * resolving, on every branch, so a caller can safely call this repeatedly
 * across a long-lived relay loop without leaking listeners.
 */
export const waitForDrain = (
  res: Response,
  signal: AbortSignal,
  timeoutMs: number,
): Promise<SseDrainResult> =>
  new Promise((resolve) => {
    let isSettled = false;

    const cleanup = (): void => {
      clearTimeout(timer);
      res.off('drain', onDrain);
      signal.removeEventListener('abort', onAbort);
    };

    const settle = (result: SseDrainResult): void => {
      if (isSettled) return;
      isSettled = true;
      cleanup();
      resolve(result);
    };

    const onDrain = (): void => settle(SseDrainResult.Drained);
    const onAbort = (): void => settle(SseDrainResult.Aborted);

    const timer = setTimeout(() => settle(SseDrainResult.Timeout), timeoutMs);

    if (signal.aborted) {
      settle(SseDrainResult.Aborted);
      return;
    }

    res.once('drain', onDrain);
    signal.addEventListener('abort', onAbort);
  });

/**
 * Terminates a downstream SSE response this handler still owns: graceful
 * `res.end()` first, and `res.destroy()` only if the response has not
 * reported `'finish'`/`'close'` within `timeoutMs`.
 *
 * No further SSE event is written first — a response reaches here precisely
 * because the peer is not reading, so another frame would only enlarge the
 * queue. Never rejects, so a caller that cannot await it (a synchronous
 * cleanup path) can safely fire and forget.
 *
 * `res.end()` alone does not reclaim what is already queued: on a real
 * `http.ServerResponse` whose peer has stopped reading it sets
 * `writableEnded` but leaves `writableFinished` false and `writableLength`
 * unchanged indefinitely, because `'finish'` only fires once the queue
 * drains. Only `destroy()` releases those bytes, so the bound is what makes
 * termination actually happen.
 */
export const releaseSseResponse = (
  res: Response,
  timeoutMs: number = SSE_RELEASE_TIMEOUT_MS,
): Promise<SseReleaseOutcome> =>
  new Promise((resolve) => {
    if (res.writableFinished || res.destroyed) {
      resolve(SseReleaseOutcome.AlreadyTerminal);
      return;
    }

    let isSettled = false;

    const cleanup = (): void => {
      clearTimeout(timer);
      res.off('finish', onTerminal);
      res.off('close', onTerminal);
    };

    const onTerminal = (): void => {
      if (isSettled) return;
      isSettled = true;
      cleanup();
      resolve(SseReleaseOutcome.Ended);
    };

    /*
     * Settles and detaches its listeners *before* destroying, because
     * `destroy()` emits `'close'` — which would otherwise re-enter
     * `onTerminal` and report a graceful end for a forced one.
     */
    const timer = setTimeout(() => {
      if (isSettled) return;
      isSettled = true;
      cleanup();
      res.destroy();
      resolve(SseReleaseOutcome.Destroyed);
    }, timeoutMs);

    /*
     * Listeners go on before `end()`: a response whose queue is already empty
     * can emit `'finish'` during the `end()` call itself.
     */
    res.once('finish', onTerminal);
    res.once('close', onTerminal);

    if (!res.writableEnded) {
      try {
        res.end();
      } catch {
        /*
         * A response whose peer vanished mid-call can refuse a late `end()`.
         * The bound above still guarantees a terminal state, so there is
         * nothing to do but let it run.
         */
      }
    }
  });

/** The {@link SseSink} over the Express response behind an {@link HttpResponse}. */
export const createSseSink = (httpResponse: HttpResponse): SseSink => {
  const res = toExpress(httpResponse);
  return {
    start: () => startSseResponse(res),
    write: (chunk) => writeSseChunk(res, chunk),
    waitForDrain: (signal, timeoutMs) => waitForDrain(res, signal, timeoutMs),
    onClose: (listener) => {
      res.on('close', listener);
      return () => {
        res.off('close', listener);
      };
    },
    finish: (isInterrupted) => {
      if (isInterrupted) {
        if (!res.destroyed) res.destroy();
      } else if (!res.writableEnded) {
        res.end();
      }
    },
    get headersSent() {
      return res.headersSent;
    },
    get isEnded() {
      return res.writableEnded;
    },
    get isDestroyed() {
      return res.destroyed;
    },
    get bufferedBytes() {
      return res.writableLength;
    },
    release: (timeoutMs) => releaseSseResponse(res, timeoutMs),
  };
};
