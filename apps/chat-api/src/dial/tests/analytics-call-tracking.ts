import type { DIAL_ANALYTICS_SDK } from '@epam/ai-dial-typescript-sdk';
import { vi } from 'vitest';
import { DialAnalyticsClientService } from '../dial-analytics-client.service';

/** The DIAL Analytics SDK calls of one test, as `trackAnalyticsCalls` records them. */
export interface AnalyticsCallTracker {
  /** Resolves once every call has settled and no new call follows. */
  settled: () => Promise<void>;
  /** How many calls have started and not settled yet. */
  unsettled: () => number;
}

/**
 * Records every DIAL Analytics SDK call the code under test starts, so a test
 * can wait for the calls a failed request left in flight: each one logs its
 * own outcome when it settles. A settled SDK call is followed by plain
 * promise steps up to the next call, so `settled` checks for new calls only
 * after those steps have run. Restored by `vi.restoreAllMocks()`.
 */
export const trackAnalyticsCalls = (): AnalyticsCallTracker => {
  const calls: Promise<unknown>[] = [];
  let settledCalls = 0;
  /* Waits for one call and counts it; its failure stays with the caller. */
  const settle = async (call: Promise<unknown>): Promise<void> => {
    try {
      await call;
    } catch {
      /* The code under test handles the rejection. */
    }
    settledCalls += 1;
  };
  const readClient = Object.getOwnPropertyDescriptor(
    DialAnalyticsClientService.prototype,
    'client',
  )?.get;
  if (readClient === undefined) {
    throw new Error('DialAnalyticsClientService has no client getter');
  }
  const track = (sdk: DIAL_ANALYTICS_SDK): DIAL_ANALYTICS_SDK =>
    new Proxy(sdk, {
      get: (target, key, receiver) => {
        const value: unknown = Reflect.get(target, key, receiver);
        if (typeof value !== 'function') return value;
        return (...args: unknown[]) => {
          const call: unknown = value.apply(target, args);
          if (call instanceof Promise) calls.push(settle(call));
          return call;
        };
      },
    });
  vi.spyOn(
    DialAnalyticsClientService.prototype,
    'client',
    'get',
  ).mockImplementation(function (this: DialAnalyticsClientService) {
    return track(readClient.call(this) as DIAL_ANALYTICS_SDK);
  });
  return {
    settled: async () => {
      let seen: number;
      do {
        seen = calls.length;
        await Promise.all(calls);
        await new Promise((resolve) => setImmediate(resolve));
      } while (calls.length > seen);
    },
    unsettled: () => calls.length - settledCalls,
  };
};
