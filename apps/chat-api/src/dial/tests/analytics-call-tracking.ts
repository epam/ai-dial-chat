import type { DIAL_ANALYTICS_SDK } from '@epam/ai-dial-typescript-sdk';
import { vi } from 'vitest';
import { DialAnalyticsClientService } from '../dial-analytics-client.service';

/**
 * Records every DIAL Analytics SDK call the code under test starts, so a test
 * can wait for the calls a failed request left in flight: each one logs its
 * own outcome when it settles. A settled SDK call is followed by plain
 * promise steps up to the next call, so `settled` checks for new calls only
 * after those steps have run. Restored by `vi.restoreAllMocks()`.
 */
export const trackAnalyticsCalls = (): { settled: () => Promise<void> } => {
  const calls: Promise<unknown>[] = [];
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
          if (call instanceof Promise) calls.push(call.catch(() => undefined));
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
  };
};
