import {
  BadGatewayException,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { context, propagation, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { TracerProvider } from '@opentelemetry/sdk-trace';
import type { Request, Response } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  NOT_FOUND_MESSAGE,
  TraceparentErrorFilter,
} from '../traceparent-error.filter';

const createHost = (
  response: Response,
  request: Partial<Request> = { method: 'GET', originalUrl: '/' },
): ArgumentsHost =>
  ({
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => request,
    }),
  }) as unknown as ArgumentsHost;

const createResponse = (headersSent = false): Response => {
  const res = {
    headersSent,
    status: vi.fn(),
    set: vi.fn(),
    send: vi.fn(),
  } as unknown as Response;
  vi.mocked(res.status).mockReturnValue(res);
  vi.mocked(res.set).mockReturnValue(res);
  return res;
};

/* The filter sends the body as an HTML-safe JSON string. */
const sentBody = (response: Response): Record<string, unknown> =>
  JSON.parse(vi.mocked(response.send).mock.calls[0][0] as string) as Record<
    string,
    unknown
  >;

describe('TraceparentErrorFilter', () => {
  const filter = new TraceparentErrorFilter();

  /*
   * Mirrors traceparent.middleware.spec.ts: a fresh test process has neither a real context
   * manager nor a propagator registered by default, so `context.with(...)`/`propagation.inject`
   * need the same globals `otel-sdk.ts` registers in production.
   */
  beforeAll(() => {
    context.setGlobalContextManager(
      new AsyncLocalStorageContextManager().enable(),
    );
    propagation.setGlobalPropagator(new W3CTraceContextPropagator());
  });

  afterAll(() => {
    context.disable();
    propagation.disable();
  });

  const withActiveSpan = (fn: () => void): void => {
    const tracerProvider = new TracerProvider();
    const tracer = tracerProvider.getTracer('test');
    const span = tracer.startSpan('test-span');
    context.with(trace.setSpan(context.active(), span), fn);
    span.end();
  };

  it('adds traceparent to a mapped HttpException body when a valid span is active', () => {
    const response = createResponse();

    withActiveSpan(() => {
      filter.catch(
        new NotFoundException('Resource not found'),
        createHost(response),
      );
    });

    expect(response.status).toHaveBeenCalledWith(HttpStatus.NOT_FOUND);
    const body = sentBody(response);
    expect(body.statusCode).toBe(HttpStatus.NOT_FOUND);
    expect(body.message).toBe('Resource not found');
    expect(body.traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]$/);
  });

  it('keeps the mapped status/message for DIAL Core-mapped errors and adds traceparent', () => {
    const response = createResponse();

    withActiveSpan(() => {
      filter.catch(
        new BadGatewayException('DIAL Core returned a server error'),
        createHost(response),
      );
    });

    expect(response.status).toHaveBeenCalledWith(HttpStatus.BAD_GATEWAY);
    const body = sentBody(response);
    expect(body.message).toBe('DIAL Core returned a server error');
    expect(body.traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]$/);
  });

  it('maps an unmapped error to a generic 500 body and adds traceparent', () => {
    const response = createResponse();

    withActiveSpan(() => {
      filter.catch(new Error('boom'), createHost(response));
    });

    expect(response.status).toHaveBeenCalledWith(
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
    const body = sentBody(response);
    expect(body.statusCode).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(body.message).toBe('Internal server error');
    expect(body.traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]$/);
  });

  it('logs a summary and the stack trace for an unmapped exception (replacing Nest default filter behavior)', () => {
    const response = createResponse();
    const loggerSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    const error = new Error('boom');
    filter.catch(error, createHost(response));

    expect(loggerSpy).toHaveBeenCalledExactlyOnceWith(
      'Unhandled exception: Error: boom',
      error.stack,
    );
    loggerSpy.mockRestore();
  });

  it('redacts a token in the message and stack of an unmapped exception', () => {
    const response = createResponse();
    const loggerSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    filter.catch(
      new Error('rejected Authorization: Bearer secret-token'),
      createHost(response),
    );

    const [message, stack] = loggerSpy.mock.calls[0] as [string, string];
    expect(message).toBe(
      'Unhandled exception: Error: rejected Authorization: Bearer [redacted]',
    );
    expect(stack).toMatch(
      /^Error: rejected Authorization: Bearer \[redacted\]\n\s+at /,
    );
    expect(`${message}${stack}`).not.toContain('secret-token');
    loggerSpy.mockRestore();
  });

  it('logs a thrown non-Error value as a summary, never the value itself', () => {
    const response = createResponse();
    const loggerSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const thrown = {
      error: { message: 'upstream failed' },
      headers: { authorization: 'Bearer secret-token' },
    };

    filter.catch(thrown, createHost(response));

    expect(loggerSpy).toHaveBeenCalledExactlyOnceWith(
      'Unhandled non-error exception: message=upstream failed',
    );
    loggerSpy.mockRestore();
  });

  it('does not log an HttpException (already surfaced via its own status/message)', () => {
    const response = createResponse();
    const loggerSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    filter.catch(
      new NotFoundException('Resource not found'),
      createHost(response),
    );

    expect(loggerSpy).not.toHaveBeenCalled();
    loggerSpy.mockRestore();
  });

  it('adds no traceparent property when no valid span is active', () => {
    const response = createResponse();

    filter.catch(
      new HttpException('Bad request', HttpStatus.BAD_REQUEST),
      createHost(response),
    );

    const body = sentBody(response);
    expect(body).not.toHaveProperty('traceparent');
  });

  it("replaces Nest's unmatched-route message, which echoes the path", () => {
    const response = createResponse();
    const originalUrl = '/api?"><script>alert(1)</script>';

    filter.catch(
      new NotFoundException(`Cannot GET ${originalUrl}`),
      createHost(response, { method: 'GET', originalUrl }),
    );

    expect(sentBody(response).message).toBe(NOT_FOUND_MESSAGE);
  });

  it('keeps the message of a 404 a handler throws', () => {
    const response = createResponse();

    filter.catch(
      new NotFoundException('Cannot GET /other'),
      createHost(response, { method: 'GET', originalUrl: '/api/v1/missing' }),
    );

    expect(sentBody(response).message).toBe('Cannot GET /other');
  });

  it('escapes markup that a message carries, keeping the parsed text', () => {
    const response = createResponse();
    const message = 'Unknown provider: <b>&</b>';

    filter.catch(new NotFoundException(message), createHost(response));

    const raw = vi.mocked(response.send).mock.calls[0][0] as string;
    expect(raw).not.toMatch(/[<>&]/);
    expect(raw).toContain('\\u003cb\\u003e\\u0026');
    expect(sentBody(response).message).toBe(message);
  });

  it('does not attempt to write a response once headers have already been sent', () => {
    const response = createResponse(true);

    withActiveSpan(() => {
      filter.catch(new NotFoundException(), createHost(response));
    });

    expect(response.status).not.toHaveBeenCalled();
    expect(response.send).not.toHaveBeenCalled();
  });
});
