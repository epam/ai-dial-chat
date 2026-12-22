import { EventEmitter } from 'node:events';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type { HttpRequest } from '../../http-request';
import type { HttpResponse } from '../../http-response';
import {
  closeConnectionAfterResponse,
  watchIncompleteRequestBody,
  watchRequestClose,
  watchResponseDisconnect,
} from '../express-connection';
import { FakeHttpResponse } from './fake-http-response';

const makeConnection = (
  flags: {
    aborted?: boolean;
    destroyed?: boolean;
    complete?: boolean;
    reqDestroyed?: boolean;
  } = {},
) => {
  const req = Object.assign(new EventEmitter(), {
    aborted: flags.aborted ?? false,
    complete: flags.complete ?? false,
    destroyed: flags.reqDestroyed ?? false,
    destroy() {
      this.destroyed = true;
    },
  });
  const res = new FakeHttpResponse();
  res.destroyed = flags.destroyed ?? false;
  return {
    req,
    res,
    httpReq: req as unknown as HttpRequest,
    httpRes: res.asHttpResponse() as HttpResponse,
  };
};

describe('watchResponseDisconnect', () => {
  it('stays open while the connection is healthy', () => {
    const { httpReq, httpRes } = makeConnection();
    expect(watchResponseDisconnect(httpReq, httpRes).signal.aborted).toBe(
      false,
    );
  });

  it('aborts when the request is aborted', () => {
    const { req, httpReq, httpRes } = makeConnection();
    const { signal } = watchResponseDisconnect(httpReq, httpRes);
    req.emit('aborted');
    expect(signal.aborted).toBe(true);
  });

  it('aborts when the response closes', () => {
    const { res, httpReq, httpRes } = makeConnection();
    const { signal } = watchResponseDisconnect(httpReq, httpRes);
    res.emit('close');
    expect(signal.aborted).toBe(true);
  });

  it('is aborted at once for an already aborted request', () => {
    const { httpReq, httpRes } = makeConnection({ aborted: true });
    expect(watchResponseDisconnect(httpReq, httpRes).signal.aborted).toBe(true);
  });

  it('is aborted at once for an already destroyed response', () => {
    const { httpReq, httpRes } = makeConnection({ destroyed: true });
    expect(watchResponseDisconnect(httpReq, httpRes).signal.aborted).toBe(true);
  });

  it('detaches both listeners on dispose', () => {
    const { req, res, httpReq, httpRes } = makeConnection();
    const { signal, dispose } = watchResponseDisconnect(httpReq, httpRes);
    expect(req.listenerCount('aborted')).toBe(1);
    expect(res.listenerCount('close')).toBe(1);
    dispose();
    expect(req.listenerCount('aborted')).toBe(0);
    expect(res.listenerCount('close')).toBe(0);
    res.emit('close');
    expect(signal.aborted).toBe(false);
  });
});

describe('watchIncompleteRequestBody', () => {
  it('aborts when the connection closes before the body is complete', () => {
    const { req, httpReq } = makeConnection({ complete: false });
    const { signal } = watchIncompleteRequestBody(httpReq);
    req.emit('close');
    expect(signal.aborted).toBe(true);
  });

  it('does not abort when the body was complete', () => {
    const { req, httpReq } = makeConnection({ complete: true });
    const { signal } = watchIncompleteRequestBody(httpReq);
    req.emit('close');
    expect(signal.aborted).toBe(false);
  });

  it('detaches its listener on dispose', () => {
    const { req, httpReq } = makeConnection();
    watchIncompleteRequestBody(httpReq).dispose();
    expect(req.listenerCount('close')).toBe(0);
  });
});

describe('watchRequestClose', () => {
  it('aborts on close even when the body was complete', () => {
    const { req, httpReq } = makeConnection({ complete: true });
    const { signal } = watchRequestClose(httpReq);
    expect(signal.aborted).toBe(false);
    req.emit('close');
    expect(signal.aborted).toBe(true);
  });

  it('detaches its listener on dispose', () => {
    const { req, httpReq } = makeConnection();
    const { dispose } = watchRequestClose(httpReq);
    expect(req.listenerCount('close')).toBe(1);
    dispose();
    expect(req.listenerCount('close')).toBe(0);
  });
});

describe('closeConnectionAfterResponse', () => {
  it('sets Connection: close and destroys the request once the response finished', () => {
    const { req, res, httpReq, httpRes } = makeConnection();

    closeConnectionAfterResponse(httpReq, httpRes);
    expect(res.headers.get('connection')).toBe('close');
    expect(req.destroyed).toBe(false);
    res.emit('finish');

    expect(req.destroyed).toBe(true);
  });

  it('does nothing for a complete body', () => {
    const { res, httpReq, httpRes } = makeConnection({ complete: true });
    closeConnectionAfterResponse(httpReq, httpRes);
    expect(res.setHeader).not.toHaveBeenCalled();
  });

  it('does nothing once the headers are sent', () => {
    const { res, httpReq, httpRes } = makeConnection();
    res.headersSent = true;
    closeConnectionAfterResponse(httpReq, httpRes);
    expect(res.setHeader).not.toHaveBeenCalled();
  });

  it('does nothing for an already destroyed request', () => {
    const { res, httpReq, httpRes } = makeConnection({ reqDestroyed: true });
    closeConnectionAfterResponse(httpReq, httpRes);
    expect(res.setHeader).not.toHaveBeenCalled();
  });
});

describe('connection watches on a real server', () => {
  let server: Server | undefined;

  afterEach(async () => {
    server?.closeAllConnections();
    await new Promise((resolve) =>
      server ? server.close(resolve) : resolve(0),
    );
    server = undefined;
  });

  it('aborts the incomplete-body watch when the client drops mid-upload', async () => {
    const aborted = new Promise<boolean>((resolve) => {
      server = createServer((req) => {
        const watch = watchIncompleteRequestBody(req as unknown as HttpRequest);
        watch.signal.addEventListener('abort', () => resolve(true));
        req.resume();
      });
    });
    await new Promise<void>((resolve) => server?.listen(0, resolve));
    const { port } = server?.address() as AddressInfo;

    const controller = new AbortController();
    const upload = fetch(`http://127.0.0.1:${port}/`, {
      method: 'POST',
      headers: { 'Content-Length': '1000' },
      body: new ReadableStream({
        start(stream) {
          stream.enqueue(new Uint8Array(10));
        },
      }),
      duplex: 'half',
      signal: controller.signal,
    }).catch(() => undefined);
    setTimeout(() => controller.abort(), 50);
    await upload;

    await expect(aborted).resolves.toBe(true);
  });
});
