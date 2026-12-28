import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HttpRequest } from '../../../http';
import { runUntilRequestClose, runWithDeadline } from '../request-abort';

describe('runWithDeadline', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const pending = () => new Promise<never>(() => undefined);

  it('resolves with the result of the call', async () => {
    const run = vi.fn().mockResolvedValue('done');
    await expect(
      runWithDeadline(new AbortController().signal, 1000, 'Unavailable', run),
    ).resolves.toBe('done');
    expect(run).toHaveBeenCalledOnce();
  });

  it('passes the call a signal that is open while it runs', async () => {
    let received: AbortSignal | undefined;
    await runWithDeadline(
      new AbortController().signal,
      1000,
      'Unavailable',
      async (signal) => {
        received = signal;
      },
    );
    expect(received?.aborted).toBe(false);
  });

  it('answers 503 with the given message when the deadline passes', async () => {
    const result = runWithDeadline(
      new AbortController().signal,
      1000,
      'Too slow',
      pending,
    );
    const assertion = expect(result).rejects.toMatchObject({
      status: 503,
      message: 'Too slow',
    });
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it('aborts the signal handed to the call when the deadline passes', async () => {
    let received: AbortSignal | undefined;
    const result = runWithDeadline(
      new AbortController().signal,
      1000,
      'Too slow',
      (signal) => {
        received = signal;
        return pending();
      },
    );
    const assertion = expect(result).rejects.toBeDefined();
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
    expect(received?.aborted).toBe(true);
  });

  it('answers 503 when the caller aborts during the call', async () => {
    const caller = new AbortController();
    const result = runWithDeadline(caller.signal, 1000, 'Gone', pending);
    const assertion = expect(result).rejects.toMatchObject({
      status: 503,
      message: 'Gone',
    });
    caller.abort();
    await assertion;
  });

  it('does not call the function when the caller already aborted', async () => {
    const caller = new AbortController();
    caller.abort();
    const run = vi.fn();
    await expect(
      runWithDeadline(caller.signal, 1000, 'Gone', run),
    ).rejects.toMatchObject({ status: 503, message: 'Gone' });
    expect(run).not.toHaveBeenCalled();
  });

  it('clears its timer after a successful call', async () => {
    await runWithDeadline(
      new AbortController().signal,
      1000,
      'Unavailable',
      async () => 'ok',
    );
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears its timer after a failed call', async () => {
    await expect(
      runWithDeadline(
        new AbortController().signal,
        1000,
        'Unavailable',
        async () => {
          throw new Error('boom');
        },
      ),
    ).rejects.toThrow('boom');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops listening to the caller signal once settled', async () => {
    const caller = new AbortController();
    const run = vi.fn().mockResolvedValue('ok');
    await runWithDeadline(caller.signal, 1000, 'Unavailable', run);
    const removed = vi.spyOn(caller.signal, 'removeEventListener');
    await runWithDeadline(caller.signal, 1000, 'Unavailable', run);
    expect(removed).toHaveBeenCalledWith('abort', expect.any(Function));
    caller.abort();
    await expect(
      runWithDeadline(new AbortController().signal, 1000, 'x', run),
    ).resolves.toBe('ok');
  });
});

describe('runUntilRequestClose', () => {
  /* The Node request behind an `HttpRequest` is an emitter of `'close'`. */
  const makeRequest = () => {
    const emitter = new EventEmitter();
    return { emitter, req: emitter as unknown as HttpRequest };
  };

  it('resolves with the result and passes an open signal', async () => {
    const { req } = makeRequest();
    let received: AbortSignal | undefined;

    await expect(
      runUntilRequestClose(req, async (signal) => {
        received = signal;
        return 'done';
      }),
    ).resolves.toBe('done');
    expect(received?.aborted).toBe(false);
  });

  it('aborts the signal when the request closes while the call runs', async () => {
    const { emitter, req } = makeRequest();
    let received: AbortSignal | undefined;
    let finish: (() => void) | undefined;

    const result = runUntilRequestClose(
      req,
      (signal) =>
        new Promise<void>((resolve) => {
          received = signal;
          finish = resolve;
        }),
    );
    emitter.emit('close');

    expect(received?.aborted).toBe(true);
    finish?.();
    await result;
  });

  it('detaches its close listener once the call resolves', async () => {
    const { emitter, req } = makeRequest();

    await runUntilRequestClose(req, async () => {
      expect(emitter.listenerCount('close')).toBe(1);
    });

    expect(emitter.listenerCount('close')).toBe(0);
  });

  it('detaches its close listener and rethrows when the call rejects', async () => {
    const { emitter, req } = makeRequest();
    const failure = new Error('upstream failed');

    await expect(
      runUntilRequestClose(req, async () => {
        throw failure;
      }),
    ).rejects.toBe(failure);
    expect(emitter.listenerCount('close')).toBe(0);
  });
});
