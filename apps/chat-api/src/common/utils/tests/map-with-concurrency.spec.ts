import { describe, expect, it, vi } from 'vitest';
import { mapWithConcurrency } from '../map-with-concurrency';

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('mapWithConcurrency', () => {
  it('returns the results in input order', async () => {
    const result = await mapWithConcurrency([30, 10, 20], 3, async (ms) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      return ms * 2;
    });

    expect(result).toEqual([60, 20, 40]);
  });

  it('resolves an empty input without calling the worker', async () => {
    const worker = vi.fn();

    expect(await mapWithConcurrency([], 4, worker)).toEqual([]);
    expect(worker).not.toHaveBeenCalled();
  });

  it('never runs more than the limit at once and starts the next item as soon as one settles', async () => {
    const gates = [0, 1, 2, 3, 4].map(() => deferred<number>());
    let inFlight = 0;
    let maxInFlight = 0;
    const started: number[] = [];

    const done = mapWithConcurrency([0, 1, 2, 3, 4], 2, async (item) => {
      started.push(item);
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      try {
        return await gates[item].promise;
      } finally {
        inFlight -= 1;
      }
    });

    expect(started).toEqual([0, 1]);
    gates[1].resolve(1);
    await Promise.resolve();
    await Promise.resolve();
    expect(started).toEqual([0, 1, 2]);
    gates.forEach((gate, index) => gate.resolve(index));
    await done;

    expect(maxInFlight).toBe(2);
    expect(started).toEqual([0, 1, 2, 3, 4]);
  });

  it('treats a limit below 1 as 1', async () => {
    let inFlight = 0;
    let maxInFlight = 0;

    await mapWithConcurrency([1, 2, 3], 0, async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await Promise.resolve();
      inFlight -= 1;
    });

    expect(maxInFlight).toBe(1);
  });

  it('reports each started item with its result promise', async () => {
    const onStart = vi.fn();

    await mapWithConcurrency(['a', 'b'], 2, async (item) => item, onStart);

    expect(onStart).toHaveBeenCalledTimes(2);
    expect(onStart.mock.calls.map(([index]) => index)).toEqual([0, 1]);
    expect(await onStart.mock.calls[1][1]).toBe('b');
  });

  it('rejects with the first failure and starts no further item', async () => {
    const worker = vi.fn(async (item: number) => {
      if (item === 1) throw new Error('boom');
      await new Promise((resolve) => setTimeout(resolve, 5));
      return item;
    });

    await expect(
      mapWithConcurrency([0, 1, 2, 3, 4], 2, worker),
    ).rejects.toThrow('boom');

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(worker.mock.calls.map(([item]) => item)).toEqual([0, 1]);
  });
});
