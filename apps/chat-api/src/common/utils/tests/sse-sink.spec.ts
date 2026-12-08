import { EventEmitter } from 'node:events';
import type { Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { createSseSink, SSE_INIT_PAYLOAD } from '../sse';

/** A `Response`-shaped emitter that records writes and its terminal calls. */
class FakeResponse extends EventEmitter {
  chunks: string[] = [];
  isWriteAccepted = true;
  writableEnded = false;
  destroyed = false;
  setHeader = vi.fn();
  flushHeaders = vi.fn();
  end = vi.fn(() => {
    this.writableEnded = true;
  });
  destroy = vi.fn(() => {
    this.destroyed = true;
  });

  write(chunk: string): boolean {
    this.chunks.push(chunk);
    return this.isWriteAccepted;
  }
}

const makeSink = (): {
  res: FakeResponse;
  sink: ReturnType<typeof createSseSink>;
} => {
  const res = new FakeResponse();
  return { res, sink: createSseSink(res as unknown as Response) };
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

  it('waits for the drain event', async () => {
    const { res, sink } = makeSink();

    const drained = sink.waitForDrain(new AbortController().signal, 1000);
    res.emit('drain');

    await expect(drained).resolves.toBe('drained');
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
});
