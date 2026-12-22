import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import {
  getRequestOriginalUrl,
  isResponseHeadersSent,
  sendResponseBody,
  setResponseHeaders,
  setResponseStatus,
  type HttpRequest,
  type HttpResponse,
} from '../../http';
import { getActiveTraceparent } from '../../telemetry/traceparent.middleware';
import {
  describeErrorForLog,
  describeUpstreamFailureForLog,
  redactStackForLog,
} from '../utils/log-safe';

/*
 * Global exception filter that appends the active request's `traceparent` to JSON error
 * response bodies, mirroring the value already set on the response header by
 * `traceparentMiddleware`. It delegates entirely to `HttpException`'s own status/body (or a
 * generic 500 body for unmapped errors) instead of rebuilding Nest/DIAL's error-mapping logic,
 * so `statusCode`/`message`/`error`/any domain `code` are never altered — only `traceparent` is
 * added, and only when a valid active span exists and the response hasn't already been sent.
 *
 * Registering this as the global filter replaces Nest's default `BaseExceptionFilter`, which
 * otherwise logs the full exception (message + stack) for every unmapped (non-`HttpException`)
 * error — so unmapped exceptions are logged here too, keeping that diagnostic trail intact.
 */
@Catch()
export class TraceparentErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(TraceparentErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<HttpResponse>();
    const request = ctx.getRequest<HttpRequest | undefined>();

    /*
     * A streaming/SSE response that already started sending data (or any response whose headers
     * are already flushed) can't have its body rewritten — attempting `response.json()` here
     * would throw `ERR_HTTP_HEADERS_SENT`. Leave it untouched, matching
     * `traceparentMiddleware`'s own no-op behavior for responses it can no longer affect.
     */
    if (isResponseHeadersSent(response)) {
      return;
    }

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const body =
      exception instanceof HttpException
        ? exception.getResponse()
        : { statusCode: status, message: 'Internal server error' };

    /*
     * An unmapped exception is usually our own bug: keep its stack, redacted
     * like its message, so it can be located.
     */
    if (!(exception instanceof HttpException)) {
      if (exception instanceof Error) {
        this.logger.error(
          `Unhandled exception: ${describeErrorForLog(exception)}`,
          redactStackForLog(exception),
        );
      } else {
        this.logger.error(
          `Unhandled non-error exception: ${describeUpstreamFailureForLog(exception)}`,
        );
      }
    }

    const responseBody =
      typeof body === 'object' && body !== null
        ? { ...body }
        : { statusCode: status, message: body };

    if (isUnmatchedRouteNotFound(status, responseBody, request)) {
      (responseBody as Record<string, unknown>).message = NOT_FOUND_MESSAGE;
    }

    const traceparent = getActiveTraceparent();

    if (traceparent) {
      (responseBody as Record<string, unknown>).traceparent = traceparent;
    }

    setResponseStatus(response, status);
    setResponseHeaders(response, { 'Content-Type': 'application/json' });
    sendResponseBody(response, toHtmlSafeJson(responseBody));
  }
}

export const NOT_FOUND_MESSAGE = 'Not Found';

/*
 * Nest answers a request no route matches with `Cannot <method> <url>`, the
 * raw path and query included, so the body echoes request input. Only that
 * exact message is replaced; a 404 a handler throws keeps its own message.
 */
const isUnmatchedRouteNotFound = (
  status: number,
  body: object,
  request: HttpRequest | undefined,
): boolean =>
  status === HttpStatus.NOT_FOUND &&
  request != null &&
  'message' in body &&
  body.message === `Cannot ${request.method} ${getRequestOriginalUrl(request)}`;

const HTML_SIGNIFICANT_CHARACTERS = /[<>&]/g;

/*
 * Some error messages still carry request input, for example an id from the
 * path (`Unknown provider: <id>`). Escaping
 * `<`, `>` and `&` as JSON unicode escapes keeps that input from appearing as
 * markup in the raw body (scanners report it as reflected XSS) while the parsed
 * JSON stays exactly the same.
 */
export const toHtmlSafeJson = (value: unknown): string =>
  JSON.stringify(value).replace(
    HTML_SIGNIFICANT_CHARACTERS,
    (character) =>
      `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
