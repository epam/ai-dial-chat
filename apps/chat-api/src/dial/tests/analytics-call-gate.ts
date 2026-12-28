import type { AnalyticsCallTracker } from './analytics-call-tracking';
import type { FakeHandler, RecordedRequest } from './fake-analytics.server';

/** Picks, by its index, which held request the gate releases next. */
export type ReleaseOrder = (held: readonly RecordedRequest[]) => number;

/** The order the requests reached the fake. */
export const inArrivalOrder: ReleaseOrder = () => 0;

/** Holds the fake's answers until the test lets them go, one at a time. */
export interface AnalyticsCallGate {
  /** The fake's handler: holds each request, then answers it with `answer`. */
  handler: FakeHandler;
  /**
   * Releases the held requests one at a time until `work` settles, and
   * returns how many were held at each release.
   */
  drain: (work: Promise<unknown>, order?: ReleaseOrder) => Promise<number[]>;
}

/**
 * Counts the ADAS calls a request keeps in flight without a timer. The fake
 * holds every request it receives. The gate releases one only when no call
 * is on its way to the fake or back: each started SDK call is either held or
 * settled, and the promise steps after the last settled call have run. Then
 * the code under test can start no other call, so the held requests are all
 * the calls in flight, however slowly the machine runs.
 */
export const gateAnalyticsCalls = (
  calls: AnalyticsCallTracker,
  answer: FakeHandler,
): AnalyticsCallGate => {
  const held: { request: RecordedRequest; release: () => void }[] = [];
  return {
    handler: async (request) => {
      await new Promise<void>((release) => held.push({ request, release }));
      return answer(request);
    },
    drain: async (work, order = inArrivalOrder) => {
      let isDone = false;
      const watch = async (): Promise<void> => {
        try {
          await work;
        } catch {
          /* The test awaits `work` itself and sees the failure there. */
        }
        isDone = true;
      };
      void watch();
      const inFlight: number[] = [];
      while (!isDone || held.length > 0) {
        /* A macrotask: every promise step queued before it has run. */
        await new Promise((resolve) => setImmediate(resolve));
        const isQuiet = calls.unsettled() <= held.length;
        if (isQuiet && held.length > 0) {
          inFlight.push(held.length);
          const [next] = held.splice(
            order(held.map(({ request }) => request)),
            1,
          );
          next.release();
        }
      }
      return inFlight;
    },
  };
};
