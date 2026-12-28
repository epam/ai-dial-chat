import type { IncomingMessage } from 'node:http';
import type { Request, Response } from 'express';
import type { HttpRequest } from '../http-request';
import type { HttpResponse } from '../http-response';

/*
 * The only casts between the Express objects and the seam types. Not
 * re-exported from `http/index.ts`: domain code never sees an Express object.
 */

/** The Express `Response` behind an opaque {@link HttpResponse}. */
export const toExpress = (res: HttpResponse): Response =>
  res as unknown as Response;

/** The Express `Request` behind an {@link HttpRequest}. */
export const toExpressRequest = (req: HttpRequest): Request =>
  req as unknown as Request;

/** The Node request behind an {@link HttpRequest}, for connection events and its body stream. */
export const toNodeRequest = (req: HttpRequest): IncomingMessage =>
  req as unknown as IncomingMessage;

/** Inverse of {@link toExpress}: hands an Express response to a retyped helper. */
export const toHttpResponse = (res: Response): HttpResponse =>
  res as unknown as HttpResponse;

/** Inverse of {@link toExpressRequest}. */
export const toHttpRequest = (req: Request): HttpRequest => req;
