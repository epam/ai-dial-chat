import type { HttpRequest } from '../http-request';
import type { HttpResponse } from '../http-response';
import { toExpress, toNodeRequest } from './express-bridge';

/** An abort signal tied to a connection event, with its listener cleanup. */
export interface DisconnectWatch {
  signal: AbortSignal;
  /** Detaches the listeners; call it in a `finally` block. */
  dispose(): void;
}

/**
 * Aborts when the client disconnects before the response is sent: request
 * `'aborted'` or response `'close'`. Already aborted for a request that was
 * aborted or a response that was destroyed before this call.
 */
export const watchResponseDisconnect = (
  req: HttpRequest,
  res: HttpResponse,
): DisconnectWatch => {
  const request = toNodeRequest(req);
  const response = toExpress(res);
  const controller = new AbortController();
  const abort = () => controller.abort();
  request.once('aborted', abort);
  response.once('close', abort);
  if (request.aborted || response.destroyed) abort();
  return {
    signal: controller.signal,
    dispose: () => {
      request.off('aborted', abort);
      response.off('close', abort);
    },
  };
};

/** Aborts when the connection closes before the whole request body has arrived. */
export const watchIncompleteRequestBody = (
  req: HttpRequest,
): DisconnectWatch => {
  const request = toNodeRequest(req);
  const controller = new AbortController();
  const onClose = (): void => {
    if (!request.complete) {
      controller.abort();
    }
  };
  request.on('close', onClose);
  return {
    signal: controller.signal,
    dispose: () => request.off('close', onClose),
  };
};

/** Aborts when the request closes, whether or not its body was complete. */
export const watchRequestClose = (req: HttpRequest): DisconnectWatch => {
  const request = toNodeRequest(req);
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  request.on('close', abort);
  return {
    signal: controller.signal,
    dispose: () => request.off('close', abort),
  };
};

/**
 * Answers a request whose body was not read to the end without pulling the
 * rest of it: `Connection: close` stops Node from keeping the socket for the
 * next request, and destroying the request once the response is flushed
 * stops it from draining a body that may be hundreds of megabytes.
 */
export const closeConnectionAfterResponse = (
  req: HttpRequest,
  res: HttpResponse,
): void => {
  const request = toNodeRequest(req);
  const response = toExpress(res);
  if (request.complete || request.destroyed || response.headersSent) {
    return;
  }
  response.setHeader('Connection', 'close');
  response.once('finish', () => request.destroy());
};
