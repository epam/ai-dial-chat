import { createServer, get as httpGet } from 'http';
import type { AddressInfo } from 'net';
import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
} from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { context, propagation, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { BasicTracerProvider } from '@opentelemetry/sdk-trace-base';
import { Type } from 'class-transformer';
import { IsString, ValidateNested } from 'class-validator';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  NOT_FOUND_MESSAGE,
  TraceparentErrorFilter,
} from '../../filters/traceparent-error.filter';
import {
  createGlobalValidationPipe,
  UNKNOWN_PROPERTY_MESSAGE,
} from '../global-validation.pipe';

/*
 * Pins the global 400 validation contract end to end: the production pipe
 * factory and `TraceparentErrorFilter` behind a real Express server, with a
 * test-only controller and DTO. Bodies are asserted exactly (`toEqual`), so
 * any change to the shape fails here first.
 */

const TRACEPARENT_PATTERN = /^00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]$/;
const SPAN_HEADER = 'x-test-active-span';

class ValidationProbeChildDto {
  @IsString()
  name!: string;
}

class ValidationProbeDto {
  @IsString()
  name!: string;

  @ValidateNested()
  @Type(() => ValidationProbeChildDto)
  child!: ValidationProbeChildDto;
}

@Controller('validation-probe')
class ValidationProbeController {
  @Post()
  @HttpCode(HttpStatus.OK)
  accept(@Body() body: ValidationProbeDto): { name: string } {
    return { name: body.name };
  }
}

/*
 * Wraps a request in an active span when the test asks for one, the way the
 * OpenTelemetry HTTP instrumentation does in production.
 */
const activeSpanMiddleware = (
  req: Request,
  _res: Response,
  next: NextFunction,
): void => {
  if (req.headers[SPAN_HEADER] == null) {
    next();
    return;
  }
  const span = new BasicTracerProvider()
    .getTracer('global-validation-e2e')
    .startSpan('request');
  context.with(trace.setSpan(context.active(), span), next);
};

describe('global validation error contract (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    context.setGlobalContextManager(
      new AsyncLocalStorageContextManager().enable(),
    );
    propagation.setGlobalPropagator(new W3CTraceContextPropagator());

    const moduleRef = await Test.createTestingModule({
      controllers: [ValidationProbeController],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.use(activeSpanMiddleware);
    app.useGlobalFilters(new TraceparentErrorFilter());
    app.useGlobalPipes(createGlobalValidationPipe());
    await app.init();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
    context.disable();
    propagation.disable();
  });

  const post = (body: object, withSpan = false) => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const req = request(app.getHttpServer()).post('/validation-probe');
    if (withSpan) {
      req.set(SPAN_HEADER, '1');
    }
    return req.send(body);
  };

  it('accepts a valid body', async () => {
    const response = await post({ name: 'a', child: { name: 'b' } });

    expect(response.status).toBe(HttpStatus.OK);
    expect(response.body).toEqual({ name: 'a' });
  });

  it('returns the constraint message for a missing field', async () => {
    const response = await post({ child: { name: 'b' } });

    expect(response.status).toBe(HttpStatus.BAD_REQUEST);
    expect(response.body).toEqual({
      statusCode: 400,
      message: ['name must be a string'],
      error: 'Bad Request',
    });
  });

  it('rejects an unknown property', async () => {
    const response = await post({ name: 'a', child: { name: 'b' }, bogus: 1 });

    expect(response.status).toBe(HttpStatus.BAD_REQUEST);
    expect(response.body).toEqual({
      statusCode: 400,
      message: [UNKNOWN_PROPERTY_MESSAGE],
      error: 'Bad Request',
    });
  });

  it('does not echo an unknown property name', async () => {
    const property = '"><script>alert(1)</script>\u0000';
    const response = await post({
      name: 'a',
      child: { name: 'b' },
      [property]: 1,
    });

    expect(response.status).toBe(HttpStatus.BAD_REQUEST);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.text).not.toContain('script');
    expect(response.body.message).toEqual([UNKNOWN_PROPERTY_MESSAGE]);
  });

  it('does not echo the path of an unmatched route', async () => {
    /* Sent unencoded, as scanners do; supertest would percent-encode it. */
    const server = createServer(app.getHttpAdapter().getInstance()).listen(0);
    const { port } = server.address() as AddressInfo;
    try {
      const response = await new Promise<{
        status?: number;
        type?: string;
        text: string;
      }>((resolve, reject) => {
        httpGet(
          { port, path: '/missing?"><script>alert(1)</script>' },
          (res) => {
            let text = '';
            res.setEncoding('utf8');
            res.on('data', (chunk: string) => (text += chunk));
            res.on('end', () =>
              resolve({
                status: res.statusCode,
                type: res.headers['content-type'],
                text,
              }),
            );
          },
        ).on('error', reject);
      });

      expect(response.status).toBe(HttpStatus.NOT_FOUND);
      expect(response.type).toMatch(/^application\/json/);
      expect(response.text).not.toContain('script');
      expect(JSON.parse(response.text)).toEqual({
        statusCode: 404,
        message: NOT_FOUND_MESSAGE,
        error: 'Not Found',
      });
    } finally {
      server.close();
    }
  });

  it('reports a nested field failure without a property-path prefix', async () => {
    const response = await post({ name: 'a', child: { name: 42 } });

    expect(response.status).toBe(HttpStatus.BAD_REQUEST);
    expect(response.body).toEqual({
      statusCode: 400,
      message: ['name must be a string'],
      error: 'Bad Request',
    });
  });

  it('adds traceparent to the body when a span is active', async () => {
    const response = await post({ child: { name: 'b' } }, true);

    expect(response.status).toBe(HttpStatus.BAD_REQUEST);
    expect(response.body).toEqual({
      statusCode: 400,
      message: ['name must be a string'],
      error: 'Bad Request',
      traceparent: expect.stringMatching(TRACEPARENT_PATTERN),
    });
  });
});
