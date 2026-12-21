import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { skipResponseCompression } from '../../common/utils/compression-passthrough';
import { readableFromWeb } from '../../common/utils/stream';
import type {
  CookieOptions,
  HttpHeaderValue,
  HttpResponse,
} from '../http-response';
import { toExpress } from './express-bridge';

/** `res.setHeader`. */
export const setResponseHeader = (
  res: HttpResponse,
  name: string,
  value: HttpHeaderValue,
): void => {
  toExpress(res).setHeader(name, value as string | number | string[]);
};

/** `res.getHeader`. */
export const getResponseHeader = (
  res: HttpResponse,
  name: string,
): string | number | string[] | undefined => toExpress(res).getHeader(name);

/** `res.removeHeader`. */
export const removeResponseHeader = (res: HttpResponse, name: string): void => {
  toExpress(res).removeHeader(name);
};

/** `res.set(record)`: Express's header setter, including its `Content-Type` charset handling. */
export const setResponseHeaders = (
  res: HttpResponse,
  headers: Readonly<Record<string, HttpHeaderValue>>,
): void => {
  toExpress(res).set(headers as Record<string, string | string[]>);
};

/** `res.statusCode`. */
export const getResponseStatus = (res: HttpResponse): number =>
  toExpress(res).statusCode;

/** `res.status(code)`. */
export const setResponseStatus = (res: HttpResponse, status: number): void => {
  toExpress(res).status(status);
};

/** `res.headersSent`. */
export const isResponseHeadersSent = (res: HttpResponse): boolean =>
  toExpress(res).headersSent;

/** `res.status(status).json(body)`. */
export const sendResponseJson = (
  res: HttpResponse,
  status: number,
  body: unknown,
): void => {
  toExpress(res).status(status).json(body);
};

/** `res.cookie(name, value, options)`: options pass through unchanged. */
export const setResponseCookie = (
  res: HttpResponse,
  name: string,
  value: string,
  options: CookieOptions,
): void => {
  toExpress(res).cookie(name, value, options);
};

/** Expires a cookie: `res.cookie(name, '', { ...options, maxAge: 0 })`. */
export const expireResponseCookie = (
  res: HttpResponse,
  name: string,
  options: CookieOptions,
): void => {
  toExpress(res).cookie(name, '', { ...options, maxAge: 0 });
};

/** `res.redirect`. */
export const redirectResponse = (
  res: HttpResponse,
  url: string,
  status?: number,
): void => {
  if (status === undefined) {
    toExpress(res).redirect(url);
    return;
  }
  toExpress(res).redirect(status, url);
};

/**
 * `res.send` for a complete `Buffer` or `string` body. It is `res.send`
 * itself, which is why `Content-Length`, the default `Content-Type`, `ETag`
 * and `If-None-Match` → `304` behave as they do today.
 */
export const sendResponseBody = (
  res: HttpResponse,
  body: Buffer | string,
): void => {
  toExpress(res).send(body);
};

/**
 * Pipes a streamed DIAL Core body to the response and destroys both ends when
 * the pipe fails. Never rejects.
 *
 * Destroying the source cancels the web body, which closes the DIAL Core
 * connection at once. The body is a proxied file, so it is exempt from
 * response compression even when its upstream `Content-Type` is JSON.
 * Complete bodies go through {@link sendResponseBody} instead: a pipe loses
 * `Content-Length`, `ETag` and `304`.
 */
export const pipeResponseBody = async (
  res: HttpResponse,
  body: ReadableStream | Readable,
  options: { signal?: AbortSignal } = {},
): Promise<void> => {
  const destination = toExpress(res);
  skipResponseCompression(destination);
  const source = body instanceof ReadableStream ? readableFromWeb(body) : body;
  try {
    await pipeline(
      source,
      destination,
      options.signal ? { signal: options.signal } : {},
    );
  } catch {
    source.destroy();
    destination.destroy();
  }
};

/** `res.flushHeaders`. */
export const flushResponseHeaders = (res: HttpResponse): void => {
  toExpress(res).flushHeaders();
};

/** `res.on('close')`; returns the unsubscribe. */
export const onResponseClose = (
  res: HttpResponse,
  listener: () => void,
): (() => void) => {
  const response = toExpress(res);
  response.on('close', listener);
  return () => {
    response.off('close', listener);
  };
};

/** `res.writableEnded`. */
export const isResponseEnded = (res: HttpResponse): boolean =>
  toExpress(res).writableEnded;

/** `res.end`. */
export const endResponse = (res: HttpResponse): void => {
  toExpress(res).end();
};

/** `res.destroy`. */
export const destroyResponse = (res: HttpResponse): void => {
  toExpress(res).destroy();
};
