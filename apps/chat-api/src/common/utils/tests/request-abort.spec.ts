import { EventEmitter } from 'node:events';
import type { Request, Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDisconnectSignal, runWithDeadline } from '../request-abort';

const makeConnection = (
  flags: { aborted?: boolean; destroyed?: boolean } = {},
) => {
  const req = Object.assign(new EventEmitter(), {
    aborted: flags.aborted ?? false,
  });
  const res = Object.assign(new EventEmitter(), {
    destroyed: flags.destroyed ?? false,
  });
  return { req, res, args: [req, res] as unknown as [Request, Response] };
};

describe('createDisconnectSignal', () => {
  it('stays open while the connection is healthy', () => {
    const { args } = makeConnection();
    expect(createDisconnectSignal(...args).signal.aborted).toBe(false);
  });

  it('aborts when the request is aborted', () => {
    const { req, args } = makeConnection();
    const { signal } = createDisconnectSignal(...args);
    req.emit('aborted');
    expect(signal.aborted).toBe(true);
  });

  it('aborts when the response closes', () => {
    const { res, args } = makeConnection();
    const { signal } = createDisconnectSignal(...args);
    res.emit('close');
    expect(signal.aborted).toBe(true);
  });

  it('is aborted at once for an already aborted request', () => {
    const { args } = makeConnection({ aborted: true });
    expect(createDisconnectSignal(...args).signal.aborted).toBe(true);
  });

  it('is aborted at once for an already destroyed response', () => {
    const { args } = makeConnection({ destroyed: true });
    expect(createDisconnectSignal(...args).signal.aborted).toBe(true);
  });

  it('detaches both listeners on dispose', () => {
    const { req, res, args } = makeConnection();
    const { signal, dispose } = createDisconnectSignal(...args);
    expect(req.listenerCount('aborted')).toBe(1);
    expect(res.listenerCount('close')).toBe(1);
    dispose();
    expect(req.listenerCount('aborted')).toBe(0);
    expect(res.listenerCount('close')).toBe(0);
    res.emit('close');
    expect(signal.aborted).toBe(false);
  });
});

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
