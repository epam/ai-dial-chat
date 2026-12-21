import { createServer, type Server } from 'node:http';
import { PassThrough, Readable } from 'node:stream';
import express, { type Express, type Response } from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isResponseCompressionSkipped } from '../../../common/utils/compression-passthrough';
import type { HttpResponse } from '../../http-response';
import { toHttpResponse } from '../express-bridge';
import {
  destroyResponse,
  endResponse,
  expireResponseCookie,
  flushResponseHeaders,
  getResponseHeader,
  getResponseStatus,
  isResponseEnded,
  isResponseHeadersSent,
  onResponseClose,
  pipeResponseBody,
  redirectResponse,
  removeResponseHeader,
  sendResponseBody,
  sendResponseJson,
  setResponseCookie,
  setResponseHeader,
  setResponseHeaders,
  setResponseStatus,
} from '../express-response';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

/*
 * A web body that never produces data and errors when the signal aborts —
 * the shape of a DIAL Core fetch body still bound to `AbortSignal.timeout`.
 */
const createAbortableBody = (
  signal: AbortSignal,
  onCancel: () => void = () => undefined,
): ReadableStream<Uint8Array> =>
  new ReadableStream<Uint8Array>({
    start: (controller) => {
      signal.addEventListener('abort', () => controller.error(signal.reason));
    },
    cancel: onCancel,
  });

const createClosedDestination = (): PassThrough => {
  const destination = new PassThrough();
  destination.destroy();
  return destination;
};

const asHttpResponse = (destination: PassThrough): HttpResponse =>
  destination as unknown as HttpResponse;

/* Resolves with the first `uncaughtException` raised, or `null` after a tick. */
const captureUncaught = async (run: () => Promise<void>): Promise<unknown> => {
  const uncaught: unknown[] = [];
  const listeners = process.listeners('uncaughtException');
  process.removeAllListeners('uncaughtException');
  const onUncaught = (error: unknown) => uncaught.push(error);
  process.on('uncaughtException', onUncaught);
  try {
    await run();
    await new Promise((resolve) => setTimeout(resolve, 20));
  } finally {
    process.off('uncaughtException', onUncaught);
    listeners.forEach((listener) => process.on('uncaughtException', listener));
  }
  return uncaught[0] ?? null;
};

/** An app with one route; the handler gets the opaque response. */
const appWith = (
  handler: (res: HttpResponse) => void | Promise<void>,
): Express => {
  const app = express();
  app.get('/', (_req, res: Response) => {
    void handler(toHttpResponse(res));
  });
  return app;
};

describe('express-response operations', () => {
  let server: Server | undefined;

  afterEach(async () => {
    await new Promise((resolve) =>
      server ? server.close(resolve) : resolve(0),
    );
    server = undefined;
  });

  it('sets, reads and removes headers', async () => {
    let seen: unknown;
    const res = await request(
      appWith((response) => {
        setResponseHeader(response, 'X-A', 'a');
        setResponseHeader(response, 'X-B', 'b');
        removeResponseHeader(response, 'X-B');
        seen = getResponseHeader(response, 'X-A');
        sendResponseJson(response, 200, { ok: true });
      }),
    ).get('/');

    expect(seen).toBe('a');
    expect(res.headers['x-a']).toBe('a');
    expect(res.headers['x-b']).toBeUndefined();
  });

  it('sets a record of headers like res.set, adding the Content-Type charset', async () => {
    const res = await request(
      appWith((response) => {
        setResponseHeaders(response, {
          'Content-Type': 'text/html',
          'X-Frame': 'deny',
        });
        sendResponseBody(response, '<p>hi</p>');
      }),
    ).get('/');

    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.headers['x-frame']).toBe('deny');
  });

  it('reads the status, sets it, and reports headersSent', async () => {
    const seen: Record<string, unknown> = {};
    const res = await request(
      appWith((response) => {
        seen.initial = getResponseStatus(response);
        seen.sentBefore = isResponseHeadersSent(response);
        setResponseStatus(response, 202);
        sendResponseBody(response, 'x');
        seen.sentAfter = isResponseHeadersSent(response);
      }),
    ).get('/');

    expect(seen).toEqual({ initial: 200, sentBefore: false, sentAfter: true });
    expect(res.status).toBe(202);
  });

  it('sends JSON with a status', async () => {
    const res = await request(
      appWith((response) => sendResponseJson(response, 418, { a: 1 })),
    ).get('/');

    expect(res.status).toBe(418);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body).toEqual({ a: 1 });
  });

  it('sets a cookie with its options unchanged and expires one', async () => {
    const res = await request(
      appWith((response) => {
        setResponseCookie(response, 'sid', 'v', {
          httpOnly: true,
          path: '/',
          sameSite: 'lax',
          secure: true,
        });
        expireResponseCookie(response, 'old', { path: '/' });
        sendResponseBody(response, 'ok');
      }),
    ).get('/');

    const cookies = res.headers['set-cookie'] as unknown as string[];
    expect(cookies[0]).toBe('sid=v; Path=/; HttpOnly; Secure; SameSite=Lax');
    expect(cookies[1]).toMatch(/^old=; Max-Age=0; Path=\/; Expires=/);
  });

  it('redirects with the default and with an explicit status', async () => {
    const app = express();
    app.get('/a', (_req, res) => redirectResponse(toHttpResponse(res), '/x'));
    app.get('/b', (_req, res) =>
      redirectResponse(toHttpResponse(res), '/y', 301),
    );

    const a = await request(app).get('/a');
    const b = await request(app).get('/b');

    expect([a.status, a.headers.location]).toEqual([302, '/x']);
    expect([b.status, b.headers.location]).toEqual([301, '/y']);
  });

  describe('sendResponseBody', () => {
    const route = appWith((response) => sendResponseBody(response, PNG));

    it('matches res.send: bytes, Content-Length, default Content-Type and ETag', async () => {
      const expected = await request(
        (() => {
          const app = express();
          app.get('/', (_req, res) => {
            res.send(PNG);
          });
          return app;
        })(),
      ).get('/');
      const res = await request(route).get('/');

      expect(res.status).toBe(200);
      expect(res.body).toEqual(PNG);
      expect(res.headers['content-length']).toBe('4');
      expect(res.headers['content-type']).toBe('application/octet-stream');
      expect(res.headers.etag).toBeTruthy();
      expect(res.headers.etag).toBe(expected.headers.etag);
    });

    it('answers If-None-Match with 304', async () => {
      const first = await request(route).get('/');
      const res = await request(route)
        .get('/')
        .set('If-None-Match', first.headers.etag);

      expect(res.status).toBe(304);
      expect(res.text).toBe('');
    });

    it('sends a string body with a text Content-Type', async () => {
      const res = await request(
        appWith((response) => sendResponseBody(response, 'hello')),
      ).get('/');

      expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
      expect(res.text).toBe('hello');
    });
  });

  describe('pipeResponseBody', () => {
    it('streams a web body, marking the response exempt from compression', async () => {
      let isSkipped = false;
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('streamed'));
          controller.close();
        },
      });
      const res = await request(
        appWith(async (response) => {
          await pipeResponseBody(response, body);
          isSkipped = isResponseCompressionSkipped(
            response as unknown as object,
          );
        }),
      ).get('/');

      expect(res.text).toBe('streamed');
      expect(res.headers['content-length']).toBeUndefined();
      expect(isSkipped).toBe(true);
    });

    it('cancels the web body at once when the destination is already closed', async () => {
      const abortController = new AbortController();
      const onCancel = vi.fn();

      await pipeResponseBody(
        asHttpResponse(createClosedDestination()),
        createAbortableBody(abortController.signal, onCancel),
      );

      expect(onCancel).toHaveBeenCalledOnce();
    });

    it('keeps a late abort from crashing after the destination was already closed', async () => {
      const abortController = new AbortController();

      const uncaught = await captureUncaught(async () => {
        await pipeResponseBody(
          asHttpResponse(createClosedDestination()),
          createAbortableBody(abortController.signal),
        );
        abortController.abort(new DOMException('timeout', 'TimeoutError'));
      });

      expect(uncaught).toBeNull();
    });

    it('destroys the destination and resolves when the web body errors', async () => {
      const abortController = new AbortController();
      const sink = new PassThrough();
      sink.resume();

      const piping = pipeResponseBody(
        asHttpResponse(sink),
        createAbortableBody(abortController.signal),
      );
      abortController.abort(new DOMException('timeout', 'TimeoutError'));

      await expect(piping).resolves.toBeUndefined();
      expect(sink.destroyed).toBe(true);
    });

    it('destroys both ends when the pipe fails and never rejects', async () => {
      const source = new Readable({
        read() {
          /* never produces data */
        },
      });
      const destroySource = vi.spyOn(source, 'destroy');
      let destroyed = false;
      const app = express();
      app.get('/', (_req, res) => {
        res.on('close', () => {
          destroyed = res.destroyed;
        });
        void pipeResponseBody(toHttpResponse(res), source);
        setTimeout(() => source.destroy(new Error('boom')), 10);
      });
      server = createServer(app);
      await new Promise<void>((resolve) => server?.listen(0, resolve));
      const port = (server.address() as { port: number }).port;

      await fetch(`http://127.0.0.1:${port}/`).catch(() => undefined);
      await vi.waitFor(() => expect(destroyed).toBe(true));

      expect(destroySource).toHaveBeenCalled();
    });
  });

  it('flushes headers, reports close and end, and ends or destroys', async () => {
    const seen: Record<string, unknown> = {};
    const app = express();
    app.get('/end', (_req, res) => {
      const response = toHttpResponse(res);
      flushResponseHeaders(response);
      seen.sentAfterFlush = isResponseHeadersSent(response);
      seen.endedBefore = isResponseEnded(response);
      endResponse(response);
      seen.endedAfter = isResponseEnded(response);
    });
    const closed = vi.fn();
    app.get('/destroy', (_req, res) => {
      const response = toHttpResponse(res);
      const stop = onResponseClose(response, closed);
      expect(typeof stop).toBe('function');
      destroyResponse(response);
    });

    await request(app).get('/end');
    await request(app)
      .get('/destroy')
      .catch(() => undefined);
    await vi.waitFor(() => expect(closed).toHaveBeenCalledOnce());

    expect(seen).toEqual({
      sentAfterFlush: true,
      endedBefore: false,
      endedAfter: true,
    });
  });
});
