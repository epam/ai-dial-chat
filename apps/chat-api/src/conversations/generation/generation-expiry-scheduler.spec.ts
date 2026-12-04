import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  deriveStaleThresholdMs,
  GenerationExpiryScheduler,
  STALE_ENTRY_FLOOR_MS,
  STALE_GRACE_MS,
} from './generation-expiry-scheduler';

const MAX_DURATION_MS = 1000;
const FINALIZE_TIMEOUT_MS = 500;
const SHUTDOWN_FLUSH_MS = 200;

const makeScheduler = (): GenerationExpiryScheduler =>
  new GenerationExpiryScheduler({
    maxGenerationDurationMs: MAX_DURATION_MS,
    finalizeTimeoutMs: FINALIZE_TIMEOUT_MS,
    shutdownFlushMs: SHUTDOWN_FLUSH_MS,
  });

describe('GenerationExpiryScheduler', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('deriveStaleThresholdMs', () => {
    it.each([
      ['below the floor', 60_000, STALE_ENTRY_FLOOR_MS + STALE_GRACE_MS],
      [
        'equal to the floor',
        STALE_ENTRY_FLOOR_MS,
        STALE_ENTRY_FLOOR_MS + STALE_GRACE_MS,
      ],
      ['above the floor', 45 * 60 * 1000, 46 * 60 * 1000],
    ])(
      'adds the grace to the larger of the floor and a maximum %s',
      (_label, maxMs, expected) => {
        expect(deriveStaleThresholdMs(maxMs)).toBe(expected);
      },
    );

    it('is the threshold the scheduler exposes', () => {
      expect(makeScheduler().staleThresholdMs).toBe(
        deriveStaleThresholdMs(MAX_DURATION_MS),
      );
    });
  });

  describe('timers', () => {
    it.each([
      ['armMaxDuration', MAX_DURATION_MS],
      ['armFinalizationBound', FINALIZE_TIMEOUT_MS],
    ] as const)(
      '%s fires at its configured delay and not a millisecond earlier',
      (method, delayMs) => {
        vi.useFakeTimers();
        const onElapsed = vi.fn();
        makeScheduler()[method](onElapsed);

        vi.advanceTimersByTime(delayMs - 1);
        expect(onElapsed).not.toHaveBeenCalled();

        vi.advanceTimersByTime(1);
        expect(onElapsed).toHaveBeenCalledOnce();
      },
    );

    it('clearTimers clears both handles', () => {
      vi.useFakeTimers();
      const scheduler = makeScheduler();
      const onElapsed = vi.fn();
      const timers = {
        maxDurationTimer: scheduler.armMaxDuration(onElapsed),
        finalizeTimer: scheduler.armFinalizationBound(onElapsed),
      };
      expect(vi.getTimerCount()).toBe(2);

      scheduler.clearTimers(timers);

      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(MAX_DURATION_MS);
      expect(onElapsed).not.toHaveBeenCalled();
    });

    it('clearTimers tolerates a missing finalization handle', () => {
      vi.useFakeTimers();
      const scheduler = makeScheduler();
      const maxDurationTimer = scheduler.armMaxDuration(vi.fn());

      expect(() => scheduler.clearTimers({ maxDurationTimer })).not.toThrow();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('honours fake timers installed after construction', () => {
      const scheduler = makeScheduler();
      vi.useFakeTimers();
      const onElapsed = vi.fn();

      scheduler.armMaxDuration(onElapsed);
      expect(vi.getTimerCount()).toBe(1);
      vi.advanceTimersByTime(MAX_DURATION_MS);

      expect(onElapsed).toHaveBeenCalledOnce();
    });

    it('keeps every armed timer referenced under real timers', () => {
      const scheduler = makeScheduler();
      const maxDurationTimer = scheduler.armMaxDuration(vi.fn());
      const finalizeTimer = scheduler.armFinalizationBound(vi.fn());
      try {
        expect(maxDurationTimer.hasRef()).toBe(true);
        expect(finalizeTimer.hasRef()).toBe(true);
      } finally {
        scheduler.clearTimers({ maxDurationTimer, finalizeTimer });
      }
    });
  });

  describe('staleCutoff', () => {
    it('follows the system clock', () => {
      vi.useFakeTimers();
      const scheduler = makeScheduler();
      vi.setSystemTime(10_000_000);
      expect(scheduler.staleCutoff()).toBe(
        10_000_000 - scheduler.staleThresholdMs,
      );

      vi.setSystemTime(20_000_000);
      expect(scheduler.staleCutoff()).toBe(
        20_000_000 - scheduler.staleThresholdMs,
      );
    });
  });

  describe('awaitFlush', () => {
    it('resolves once every pending settlement resolves and clears its timer', async () => {
      vi.useFakeTimers();
      let resolveFirst: () => void = () => undefined;
      let resolveSecond: () => void = () => undefined;
      const first = new Promise<void>((resolve) => {
        resolveFirst = resolve;
      });
      const second = new Promise<void>((resolve) => {
        resolveSecond = resolve;
      });
      let isFlushed = false;
      const flushed = makeScheduler()
        .awaitFlush([first, second])
        .then(() => {
          isFlushed = true;
        });

      resolveFirst();
      await vi.advanceTimersByTimeAsync(0);
      expect(isFlushed).toBe(false);

      resolveSecond();
      await vi.advanceTimersByTimeAsync(0);
      expect(isFlushed).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
      await flushed;
    });

    it('resolves at the bound when a settlement never resolves', async () => {
      vi.useFakeTimers();
      let isFlushed = false;
      const flushed = makeScheduler()
        .awaitFlush([new Promise<void>(() => undefined)])
        .then(() => {
          isFlushed = true;
        });

      await vi.advanceTimersByTimeAsync(SHUTDOWN_FLUSH_MS - 1);
      expect(isFlushed).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      expect(isFlushed).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
      await flushed;
    });
  });
});
