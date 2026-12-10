import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  deriveStaleThresholdMs,
  GenerationExpiryScheduler,
  STALE_ENTRY_FLOOR_MS,
  STALE_GRACE_MS,
  type GenerationTimerSlots,
} from '../generation-expiry-scheduler';

const MAX_DURATION_MS = 1000;
const FINALIZE_TIMEOUT_MS = 500;
const SHUTDOWN_FLUSH_MS = 200;

const makeScheduler = (): GenerationExpiryScheduler =>
  new GenerationExpiryScheduler({
    maxGenerationDurationMs: MAX_DURATION_MS,
    finalizeTimeoutMs: FINALIZE_TIMEOUT_MS,
    shutdownFlushMs: SHUTDOWN_FLUSH_MS,
  });

/* The scheduler reads only the two slots and the released flag of an entry. */
const makeSlots = (resourcesReleased = false): GenerationTimerSlots => ({
  resourcesReleased,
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
    const ARMS = [
      ['armMaxDuration', MAX_DURATION_MS],
      ['armFinalizationBound', FINALIZE_TIMEOUT_MS],
    ] as const;
    const SLOT_OF = {
      armMaxDuration: 'maxDurationTimer',
      armFinalizationBound: 'finalizeTimer',
    } as const;

    it.each(ARMS)(
      '%s fires at its configured delay and not a millisecond earlier',
      (method, delayMs) => {
        vi.useFakeTimers();
        const onElapsed = vi.fn();
        makeScheduler()[method](makeSlots(), onElapsed);

        vi.advanceTimersByTime(delayMs - 1);
        expect(onElapsed).not.toHaveBeenCalled();

        vi.advanceTimersByTime(1);
        expect(onElapsed).toHaveBeenCalledOnce();
      },
    );

    it.each(ARMS)(
      '%s replaces the handle already in its slot, so only the latest timer fires',
      (method, delayMs) => {
        vi.useFakeTimers();
        const scheduler = makeScheduler();
        const slots = makeSlots();
        const first = vi.fn();
        const second = vi.fn();

        scheduler[method](slots, first);
        const firstHandle = slots[SLOT_OF[method]];
        scheduler[method](slots, second);

        expect(vi.getTimerCount()).toBe(1);
        expect(slots[SLOT_OF[method]]).not.toBe(firstHandle);
        vi.advanceTimersByTime(delayMs);
        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledOnce();
      },
    );

    it.each(ARMS)(
      '%s arms nothing once the resources are released',
      (method, delayMs) => {
        vi.useFakeTimers();
        const slots = makeSlots(true);
        const onElapsed = vi.fn();

        makeScheduler()[method](slots, onElapsed);

        expect(vi.getTimerCount()).toBe(0);
        expect(slots[SLOT_OF[method]]).toBeUndefined();
        vi.advanceTimersByTime(delayMs);
        expect(onElapsed).not.toHaveBeenCalled();
      },
    );

    it('clearTimers clears both handles and empties both slots', () => {
      vi.useFakeTimers();
      const scheduler = makeScheduler();
      const slots = makeSlots();
      const onElapsed = vi.fn();
      scheduler.armMaxDuration(slots, onElapsed);
      scheduler.armFinalizationBound(slots, onElapsed);
      expect(vi.getTimerCount()).toBe(2);

      scheduler.clearTimers(slots);

      expect(vi.getTimerCount()).toBe(0);
      expect(slots.maxDurationTimer).toBeUndefined();
      expect(slots.finalizeTimer).toBeUndefined();
      vi.advanceTimersByTime(MAX_DURATION_MS);
      expect(onElapsed).not.toHaveBeenCalled();
    });

    it('clearTimers tolerates an empty finalization slot', () => {
      vi.useFakeTimers();
      const scheduler = makeScheduler();
      const slots = makeSlots();
      scheduler.armMaxDuration(slots, vi.fn());

      expect(() => scheduler.clearTimers(slots)).not.toThrow();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('honours fake timers installed after construction', () => {
      const scheduler = makeScheduler();
      vi.useFakeTimers();
      const onElapsed = vi.fn();

      scheduler.armMaxDuration(makeSlots(), onElapsed);
      expect(vi.getTimerCount()).toBe(1);
      vi.advanceTimersByTime(MAX_DURATION_MS);

      expect(onElapsed).toHaveBeenCalledOnce();
    });

    it('keeps every armed timer referenced under real timers', () => {
      const scheduler = makeScheduler();
      const slots = makeSlots();
      scheduler.armMaxDuration(slots, vi.fn());
      scheduler.armFinalizationBound(slots, vi.fn());
      try {
        expect(slots.maxDurationTimer?.hasRef()).toBe(true);
        expect(slots.finalizeTimer?.hasRef()).toBe(true);
      } finally {
        scheduler.clearTimers(slots);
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
