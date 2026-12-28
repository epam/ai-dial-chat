import { Writable } from 'node:stream';
import type { Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { SSE_INIT_PAYLOAD, SseDrainResult } from '../../../common/utils/sse';
import { toHttpResponse } from '../express-bridge';
import {
  releaseSseResponse,
  startSseResponse,
  waitForDrain,
  writeSseChunk,
  createSseSink,
} from '../express-sse-sink';
import { FakeHttpResponse } from './fake-http-response';

/**
 * A real Node `Writable` with a tiny `highWaterMark` and a `write` that
 * withholds its callback until `flush()` is called, so `write()` genuinely
 * returns `false` and a later `'drain'` genuinely fires — not a mocked
 * boolean.
 */
const createStalledWritable = (): {
  writable: Writable;
  flush: () => void;
} => {
  const pendingCallbacks: Array<() => void> = [];
  const writable = new Writable({
    highWaterMark: 1,
    write(_chunk, _encoding, callback) {
      pendingCallbacks.push(callback);
    },
  });
  return {
    writable,
    flush: () => {
      const callbacks = pendingCallbacks.splice(0);
      callbacks.forEach((callback) => callback());
    },
  };
};

const createResponse = () => {
  const calls: string[] = [];
  const res = {
    setHeader: vi.fn((name: string, value: string) => {
      calls.push(`setHeader:${name}=${value}`);
    }),
    flushHeaders: vi.fn(() => {
      calls.push('flushHeaders');
    }),
    write: vi.fn((chunk: string) => {
      calls.push(`write:${chunk}`);
      return true;
    }),
  };
  return { res: res as unknown as Response, calls };
};

describe('startSseResponse', () => {
  it('sets the event-stream headers, flushes them, then writes the init comment', () => {
    const { res, calls } = createResponse();

    startSseResponse(res);

    expect(calls).toEqual([
      'setHeader:Content-Type=text/event-stream',
      'setHeader:Cache-Control=no-cache',
      'setHeader:Connection=keep-alive',
      'flushHeaders',
      `write:${SSE_INIT_PAYLOAD}`,
    ]);
  });

  it('exposes an init payload that SSE readers treat as a comment', () => {
    expect(SSE_INIT_PAYLOAD.startsWith(':')).toBe(true);
    expect(SSE_INIT_PAYLOAD.endsWith('\n\n')).toBe(true);
    expect(SSE_INIT_PAYLOAD).not.toContain('data:');
  });
});

describe('writeSseChunk', () => {
  it('reports needsDrain: true when the underlying Writable returns false', () => {
    const { writable } = createStalledWritable();
    const res = writable as unknown as Response;

    const first = writeSseChunk(res, 'a'.repeat(10));

    expect(first.written).toBe(true);
    expect(first.needsDrain).toBe(true);
  });

  it('reports needsDrain: false when the Writable accepts the chunk immediately', () => {
    const writable = new Writable({
      write(_chunk, _encoding, callback) {
        callback();
      },
    });
    const res = writable as unknown as Response;

    const result = writeSseChunk(res, 'small');

    expect(result.written).toBe(true);
    expect(result.needsDrain).toBe(false);
  });

  it('reports written: false without writing when the response already ended', async () => {
    const writable = new Writable({
      write(_chunk, _encoding, callback) {
        callback();
      },
    });
    const res = writable as unknown as Response;
    writable.end();
    await new Promise((resolve) => writable.once('finish', resolve));

    const result = writeSseChunk(res, 'chunk');

    expect(result).toEqual({ written: false, needsDrain: false });
  });
});

describe('waitForDrain', () => {
  it('resolves "drained" on a real drain event', async () => {
    const { writable, flush } = createStalledWritable();
    const res = writable as unknown as Response;
    writeSseChunk(res, 'a'.repeat(10));

    const pending = waitForDrain(res, new AbortController().signal, 1000);
    flush();

    await expect(pending).resolves.toBe(SseDrainResult.Drained);
  });

  it('resolves "aborted" when the signal fires before drain or timeout', async () => {
    const { writable } = createStalledWritable();
    const res = writable as unknown as Response;
    writeSseChunk(res, 'a'.repeat(10));

    const controller = new AbortController();
    const pending = waitForDrain(res, controller.signal, 1000);
    controller.abort();

    await expect(pending).resolves.toBe(SseDrainResult.Aborted);
  });

  it('resolves "timeout" when neither drain nor abort happens in time', async () => {
    const { writable } = createStalledWritable();
    const res = writable as unknown as Response;
    writeSseChunk(res, 'a'.repeat(10));

    const result = await waitForDrain(res, new AbortController().signal, 10);

    expect(result).toBe(SseDrainResult.Timeout);
  });

  it('removes its drain/abort/timer listeners once settled', async () => {
    const { writable, flush } = createStalledWritable();
    const res = writable as unknown as Response;
    writeSseChunk(res, 'a'.repeat(10));

    const controller = new AbortController();
    const pending = waitForDrain(res, controller.signal, 1000);
    flush();
    await pending;

    expect(writable.listenerCount('drain')).toBe(0);
  });
});

describe('releaseSseResponse', () => {
  const RELEASE_TIMEOUT_MS = 20;

  it('leaves an already-terminal response untouched', async () => {
    const writable = new Writable({
      write(_chunk, _encoding, callback) {
        callback();
      },
    });
    writable.end();
    await new Promise((resolve) => writable.once('finish', resolve));
    const end = vi.spyOn(writable, 'end');
    const destroy = vi.spyOn(writable, 'destroy');

    const result = await releaseSseResponse(
      writable as unknown as Response,
      RELEASE_TIMEOUT_MS,
    );

    expect(result).toBe('already-terminal');
    expect(end).not.toHaveBeenCalled();
    expect(destroy).not.toHaveBeenCalled();
  });

  it('ends the response and resolves "ended" when it flushes within the bound', async () => {
    const { writable, flush } = createStalledWritable();
    const res = writable as unknown as Response;
    writeSseChunk(res, 'a'.repeat(10));

    const pending = releaseSseResponse(res, 1000);
    flush();

    /*
     * The resolved outcome is the assertion that the graceful path was taken.
     * A `destroy` spy is not: Node's own `autoDestroy` destroys a stream
     * after `'finish'`, so the call happens either way.
     */
    await expect(pending).resolves.toBe('ended');
    expect(writable.writableFinished).toBe(true);
  });

  it('destroys the response only after the bound elapses without a flush', async () => {
    const { writable } = createStalledWritable();
    const res = writable as unknown as Response;
    writeSseChunk(res, 'a'.repeat(10));

    const result = await releaseSseResponse(res, RELEASE_TIMEOUT_MS);

    expect(result).toBe('destroyed');
    /*
     * `end()` alone could not finish: the queued chunk never drained, which
     * is exactly why the fallback exists rather than trusting `end()`.
     */
    expect(writable.writableEnded).toBe(true);
    expect(writable.destroyed).toBe(true);
  });

  it('resolves "ended" when the connection closes mid-wait', async () => {
    const { writable } = createStalledWritable();
    const res = writable as unknown as Response;
    writeSseChunk(res, 'a'.repeat(10));
    const destroy = vi.spyOn(writable, 'destroy');

    const pending = releaseSseResponse(res, 1000);
    writable.emit('close');

    await expect(pending).resolves.toBe('ended');
    expect(destroy).not.toHaveBeenCalled();
    expect(writable.destroyed).toBe(false);
  });

  it('removes its finish/close listeners and timer on every branch', async () => {
    const drained = createStalledWritable();
    const drainedRes = drained.writable as unknown as Response;
    writeSseChunk(drainedRes, 'a'.repeat(10));
    const pending = releaseSseResponse(drainedRes, 1000);
    drained.flush();
    await pending;

    expect(drained.writable.listenerCount('finish')).toBe(0);
    expect(drained.writable.listenerCount('close')).toBe(0);

    const stalled = createStalledWritable();
    const stalledRes = stalled.writable as unknown as Response;
    writeSseChunk(stalledRes, 'a'.repeat(10));
    await releaseSseResponse(stalledRes, RELEASE_TIMEOUT_MS);

    expect(stalled.writable.listenerCount('finish')).toBe(0);
    expect(stalled.writable.listenerCount('close')).toBe(0);
  });

  it('is safe to call twice', async () => {
    const { writable, flush } = createStalledWritable();
    const res = writable as unknown as Response;
    writeSseChunk(res, 'a'.repeat(10));

    const first = releaseSseResponse(res, 1000);
    flush();
    await expect(first).resolves.toBe('ended');

    await expect(releaseSseResponse(res, 1000)).resolves.toBe(
      'already-terminal',
    );
  });
});

const makeSink = (): {
  res: FakeHttpResponse;
  sink: ReturnType<typeof createSseSink>;
} => {
  const res = new FakeHttpResponse();
  return { res, sink: createSseSink(res.asHttpResponse()) };
};

describe('createSseSink', () => {
  it('starts the stream with the SSE headers and the init comment', () => {
    const { res, sink } = makeSink();

    sink.start();

    expect(res.setHeader).toHaveBeenCalledWith(
      'Content-Type',
      'text/event-stream',
    );
    expect(res.flushHeaders).toHaveBeenCalledOnce();
    expect(res.chunks).toEqual([SSE_INIT_PAYLOAD]);
  });

  it('reports a write that needs a drain, and no write once the response ended', () => {
    const { res, sink } = makeSink();

    res.isWriteAccepted = false;
    expect(sink.write('data: 1\n\n')).toEqual({
      written: true,
      needsDrain: true,
    });

    res.writableEnded = true;
    expect(sink.write('data: 2\n\n')).toEqual({
      written: false,
      needsDrain: false,
    });
    expect(res.chunks).toEqual(['data: 1\n\n']);
  });

  it('lets a write error propagate', () => {
    const { res, sink } = makeSink();
    res.write = () => {
      throw new Error('socket gone');
    };

    expect(() => sink.write('x')).toThrow('socket gone');
  });

  it('waits for the drain event', async () => {
    const { res, sink } = makeSink();

    const drained = sink.waitForDrain(new AbortController().signal, 1000);
    res.emit('drain');

    await expect(drained).resolves.toBe(SseDrainResult.Drained);
  });

  it('calls the close listener until it is unsubscribed', () => {
    const { res, sink } = makeSink();
    const listener = vi.fn();

    const stopWatching = sink.onClose(listener);
    res.emit('close');
    stopWatching();
    res.emit('close');

    expect(listener).toHaveBeenCalledOnce();
  });

  it('ends a finished stream and destroys an interrupted one, once', () => {
    const finished = makeSink();
    finished.sink.finish(false);
    finished.sink.finish(false);
    expect(finished.res.end).toHaveBeenCalledOnce();
    expect(finished.res.destroy).not.toHaveBeenCalled();

    const interrupted = makeSink();
    interrupted.sink.finish(true);
    interrupted.sink.finish(true);
    expect(interrupted.res.destroy).toHaveBeenCalledOnce();
    expect(interrupted.res.end).not.toHaveBeenCalled();
  });

  it('reads headersSent, isEnded, isDestroyed and bufferedBytes live from the response', () => {
    const { res, sink } = makeSink();
    expect([
      sink.headersSent,
      sink.isEnded,
      sink.isDestroyed,
      sink.bufferedBytes,
    ]).toEqual([false, false, false, 0]);

    res.headersSent = true;
    res.writableEnded = true;
    res.destroyed = true;
    res.writableLength = 1024;

    expect([
      sink.headersSent,
      sink.isEnded,
      sink.isDestroyed,
      sink.bufferedBytes,
    ]).toEqual([true, true, true, 1024]);
  });

  it('releases through the bounded end-then-destroy path', async () => {
    const { res, sink } = makeSink();

    const outcome = sink.release(10);

    await expect(outcome).resolves.toBe('destroyed');
    expect(res.end).toHaveBeenCalledOnce();
    expect(res.destroy).toHaveBeenCalledOnce();
  });

  it('releases an already finished response without touching it', async () => {
    const { res, sink } = makeSink();
    res.writableFinished = true;

    await expect(sink.release(10)).resolves.toBe('already-terminal');
    expect(res.end).not.toHaveBeenCalled();
  });

  it('is the sink of the response behind toHttpResponse', () => {
    const res = new FakeHttpResponse();

    const sink = createSseSink(toHttpResponse(res as never));
    sink.start();

    expect(res.flushHeaders).toHaveBeenCalledOnce();
  });
});
