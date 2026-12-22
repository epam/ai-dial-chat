/**
 * Runs `worker` over every item with at most `concurrency` calls in flight:
 * a new item starts as soon as one settles, in input order. Resolves with the
 * results in input order. The first rejection rejects the whole call and no
 * further item is started; calls already in flight are left to settle.
 * @param items - input items
 * @param concurrency - maximum calls in flight, at least 1
 * @param worker - starts the work for one item
 * @param onStart - called synchronously when an item starts, with the promise of its result
 */
export const mapWithConcurrency = async <T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
  onStart?: (index: number, result: Promise<R>) => void,
): Promise<R[]> => {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  let isFailed = false;

  const runLane = async (): Promise<void> => {
    while (!isFailed && nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      const result = worker(items[index], index);
      onStart?.(index, result);
      try {
        results[index] = await result;
      } catch (error) {
        isFailed = true;
        throw error;
      }
    }
  };

  const laneCount = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(Array.from({ length: laneCount }, runLane));
  return results;
};
