import { ConflictException, Logger } from '@nestjs/common';
import { DataPointType, MeterProvider } from '@opentelemetry/sdk-metrics';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../../config/environment.config';
import { initializeRuntimeMetrics } from '../../../telemetry/runtime-metrics';
import {
  ConversationGenerationService,
  DEFAULT_GENERATION_FINALIZE_TIMEOUT_MS,
  GenerationCancelReason,
  GenerationStatus,
  type GenerationLease,
} from '../conversation-generation.service';
import { GenerationPreparationStep } from '../generation.types';
import {
  OWNER_KEY,
  OTHER_OWNER_KEY,
  PATH,
  GENERATION_ID,
  TestMetricReader,
  makeConfigService,
  destroyNow,
} from './conversation-generation.fixtures';

describe('registry timing and bookkeeping characterization', () => {
  const STALE_THRESHOLD_MS = 31 * 60 * 1000;
  let service: ConversationGenerationService;

  beforeEach(() => {
    vi.useFakeTimers();
    service = new ConversationGenerationService(makeConfigService());
  });

  afterEach(async () => {
    await destroyNow(service);
    vi.useRealTimers();
  });

  const collectGaugePoints = async (
    reader: TestMetricReader,
  ): Promise<{ state: unknown; value: number }[]> => {
    const { resourceMetrics } = await reader.collect();
    return resourceMetrics.scopeMetrics
      .flatMap((scope) => scope.metrics)
      .filter(
        (metric) => metric.descriptor.name === 'dial.chat.generations.active',
      )
      .filter((metric) => metric.dataPointType === DataPointType.GAUGE)
      .flatMap((metric) => metric.dataPoints)
      .map((point) => ({
        state: point.attributes.state,
        value: point.value as number,
      }));
  };

  it('arms one max-duration timer per admitted registration, none for a rejected one, and no sweep interval', () => {
    expect(vi.getTimerCount()).toBe(0);

    service.register(OWNER_KEY, PATH, GENERATION_ID);
    expect(vi.getTimerCount()).toBe(1);

    expect(() => service.register(OWNER_KEY, PATH, 'gen-2')).toThrow(
      ConflictException,
    );
    expect(vi.getTimerCount()).toBe(1);

    vi.advanceTimersByTime(0);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('mints operation ids from 1 and never consumes one for a rejected registration', () => {
    const first = service.register(OWNER_KEY, PATH, GENERATION_ID);
    expect(first.operationId).toBe(1);

    expect(() => service.register(OWNER_KEY, PATH, 'gen-2')).toThrow(
      ConflictException,
    );
    const next = service.register(OTHER_OWNER_KEY, PATH, 'gen-3');

    expect(next.operationId).toBe(first.operationId + 1);
  });

  it('arms a finalization bound beside the max-duration timer and clears both on completion', () => {
    const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
    expect(vi.getTimerCount()).toBe(1);

    service.beginFinalizing(lease);
    expect(vi.getTimerCount()).toBe(2);

    service.complete(lease);
    expect(vi.getTimerCount()).toBe(0);
  });

  /*
   * Design Open Question OQ1, resolved: a repeated `beginFinalizing` is
   * ignored, so the one bound still runs from the first call — the dispatch
   * of the only terminal write — and is neither doubled nor extended.
   */
  it('ignores a repeated beginFinalizing, keeping one finalization bound measured from the first call', () => {
    const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
    const onTerminal = vi.fn();
    service.attach(OWNER_KEY, PATH)?.emitter.on('terminal', onTerminal);

    service.beginFinalizing(lease);
    vi.advanceTimersByTime(1000);
    service.beginFinalizing(lease);
    /* The max-duration timer plus the first call's finalization bound. */
    expect(vi.getTimerCount()).toBe(2);

    vi.advanceTimersByTime(DEFAULT_GENERATION_FINALIZE_TIMEOUT_MS - 1001);
    expect(onTerminal).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);

    expect(onTerminal).toHaveBeenCalledExactlyOnceWith({ type: 'error' });
    expect(service.attach(OWNER_KEY, PATH)).toBeUndefined();
    expect(() => service.register(OWNER_KEY, PATH, 'gen-2')).toThrow(
      ConflictException,
    );
    expect(vi.getTimerCount()).toBe(0);

    service.complete(lease);
  });

  /*
   * Design Open Question OQ2, resolved: once shutdown released the entry's
   * resources, a worker's `beginFinalizing` during the flush arms no bound, so
   * no timer outlives shutdown, and changes no gauge state.
   */
  it('arms no finalization bound during the shutdown flush, leaving no timer pending after shutdown', async () => {
    const reader = new TestMetricReader();
    const meterProvider = new MeterProvider({ readers: [reader] });
    const stopMetrics = initializeRuntimeMetrics(
      meterProvider.getMeter('test'),
    );
    try {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      const onTerminal = vi.fn();
      service.attach(OWNER_KEY, PATH)?.emitter.on('terminal', onTerminal);

      const destroyed = service.onModuleDestroy();
      await vi.advanceTimersByTimeAsync(0);
      expect(onTerminal).toHaveBeenCalledExactlyOnceWith({ type: 'stopped' });

      /* Only the shutdown flush timer is pending. */
      expect(vi.getTimerCount()).toBe(1);
      const gaugeBefore = await collectGaugePoints(reader);

      service.beginFinalizing(lease);

      expect(vi.getTimerCount()).toBe(1);
      expect(await collectGaugePoints(reader)).toEqual(gaugeBefore);

      service.complete(lease);
      await destroyed;

      expect(vi.getTimerCount()).toBe(0);
      expect(onTerminal).toHaveBeenCalledOnce();
    } finally {
      stopMetrics();
      await meterProvider.shutdown();
    }
  });

  /*
   * Design Open Question OQ3, resolved: shutdown moves an `Active` entry to
   * `CancelRequested`, so no other cancellation can overwrite its reason, but a
   * user Stop inside the flush window still wins: it returns `true` (the
   * endpoint answers 204) and replaces the shutdown reason, so the worker
   * persists a user stop. A second Stop is refused, as outside shutdown.
   */
  it('lets a user Stop during the shutdown flush window replace the shutdown reason', async () => {
    const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);

    const destroyed = service.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(0);
    expect(service.getCancellation(lease)).toEqual({
      requested: true,
      reason: GenerationCancelReason.Shutdown,
    });

    expect(service.abort(OWNER_KEY, PATH, 'another-generation')).toBe(false);
    expect(service.getCancellation(lease)?.reason).toBe(
      GenerationCancelReason.Shutdown,
    );

    expect(service.abort(OWNER_KEY, PATH, GENERATION_ID)).toBe(true);
    expect(service.getCancellation(lease)).toEqual({
      requested: true,
      reason: GenerationCancelReason.UserStop,
    });
    expect(service.getStatus(OWNER_KEY, PATH)).toBe(GenerationStatus.Stopped);
    expect(service.abort(OWNER_KEY, PATH, GENERATION_ID)).toBe(false);

    service.error(lease);
    await destroyed;
  });

  it('still rejects a Stop during the shutdown flush window for an entry already cancelling for another reason', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    try {
      service = new ConversationGenerationService(
        makeConfigService({ MAX_GENERATION_DURATION_MS: 1000 }),
      );
      const expired = service.register(OWNER_KEY, PATH, GENERATION_ID);
      vi.advanceTimersByTime(1000);
      const lockLost = service.register(OTHER_OWNER_KEY, PATH, 'gen-2');
      service.cancel(lockLost, GenerationCancelReason.LockLost);

      const destroyed = service.onModuleDestroy();
      await vi.advanceTimersByTimeAsync(0);

      expect(service.abort(OWNER_KEY, PATH, GENERATION_ID)).toBe(false);
      expect(service.abortByGeneration(PATH, GENERATION_ID)).toBe(false);
      service.requestUserStop(expired);
      expect(service.abort(OTHER_OWNER_KEY, PATH, 'gen-2')).toBe(false);
      service.requestUserStop(lockLost);
      expect(service.getCancellation(expired)?.reason).toBe(
        GenerationCancelReason.MaxDuration,
      );
      expect(service.getCancellation(lockLost)?.reason).toBe(
        GenerationCancelReason.LockLost,
      );

      service.error(expired);
      service.error(lockLost);
      await destroyed;
    } finally {
      warn.mockRestore();
    }
  });

  it('refuses a Stop during the shutdown flush window for an entry that was already finalizing', async () => {
    const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
    service.beginFinalizing(lease);

    const destroyed = service.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(0);

    expect(service.abort(OWNER_KEY, PATH, GENERATION_ID)).toBe(false);
    expect(service.abortByGeneration(PATH, GENERATION_ID)).toBe(false);
    service.requestUserStop(lease);
    expect(service.getCancellation(lease)?.reason).toBe(
      GenerationCancelReason.Shutdown,
    );

    service.complete(lease);
    await destroyed;
  });

  it('keeps an already-recorded user-stop or max-duration reason through shutdown', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    try {
      service = new ConversationGenerationService(
        makeConfigService({ MAX_GENERATION_DURATION_MS: 1000 }),
      );
      const stopped = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.abort(OWNER_KEY, PATH, GENERATION_ID);
      const expired = service.register(OTHER_OWNER_KEY, PATH, 'gen-2');
      vi.advanceTimersByTime(1000);

      const destroyed = service.onModuleDestroy();
      await vi.advanceTimersByTimeAsync(0);

      expect(service.getCancellation(stopped)?.reason).toBe(
        GenerationCancelReason.UserStop,
      );
      expect(service.getCancellation(expired)?.reason).toBe(
        GenerationCancelReason.MaxDuration,
      );

      service.error(stopped);
      service.error(expired);
      await destroyed;
    } finally {
      warn.mockRestore();
    }
  });

  it('ignores a max-duration timer that fires on a user-stopped, unsettled entry', () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    try {
      service = new ConversationGenerationService(
        makeConfigService({ MAX_GENERATION_DURATION_MS: 1000 }),
      );
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.abort(OWNER_KEY, PATH, GENERATION_ID);

      vi.advanceTimersByTime(1000);

      expect(service.getCancellation(lease)?.reason).toBe(
        GenerationCancelReason.UserStop,
      );
      expect(warn).not.toHaveBeenCalled();
      service.error(lease);
    } finally {
      warn.mockRestore();
    }
  });

  it('ignores a max-duration timer that fires on a finalizing entry', () => {
    service = new ConversationGenerationService(
      makeConfigService({ MAX_GENERATION_DURATION_MS: 1000 }),
    );
    const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
    service.beginFinalizing(lease);

    vi.advanceTimersByTime(1000);

    expect(lease.abortController.signal.aborted).toBe(false);
    expect(service.getCancellation(lease)).toEqual({
      requested: false,
      reason: undefined,
    });
    service.complete(lease);
  });

  it.each([
    ['the default maximum', {}, STALE_THRESHOLD_MS],
    [
      'a 45-minute maximum',
      { MAX_GENERATION_DURATION_MS: 45 * 60 * 1000 },
      46 * 60 * 1000,
    ],
  ])(
    'expires a stale entry only once it is strictly older than the threshold for %s',
    (_label, overrides: Partial<EnvironmentVariables>, thresholdMs) => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        service = new ConversationGenerationService(
          makeConfigService(overrides),
        );
        const startedAt = Date.now();
        const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);

        vi.setSystemTime(startedAt + thresholdMs);
        service.register(OTHER_OWNER_KEY, 'another-path', 'gen-2');
        expect(lease.abortController.signal.aborted).toBe(false);
        expect(service.getCancellation(lease)?.requested).toBe(false);

        vi.setSystemTime(startedAt + thresholdMs + 1);
        service.register(OTHER_OWNER_KEY, 'third-path', 'gen-3');
        expect(lease.abortController.signal.aborted).toBe(true);
        expect(service.getCancellation(lease)?.reason).toBe(
          GenerationCancelReason.StaleExpiry,
        );
      } finally {
        warn.mockRestore();
      }
    },
  );

  it('sweeps stale entries before the conflict check, expiring the entry on its own key yet still rejecting', () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    try {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      vi.setSystemTime(Date.now() + STALE_THRESHOLD_MS + 1);

      expect(() => service.register(OWNER_KEY, PATH, 'gen-2')).toThrow(
        ConflictException,
      );
      expect(lease.abortController.signal.aborted).toBe(true);
      expect(service.getCancellation(lease)?.reason).toBe(
        GenerationCancelReason.StaleExpiry,
      );
    } finally {
      warn.mockRestore();
    }
  });

  it('emits the stale, max-duration and abandoned-preparation warnings with the service logger context', () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    try {
      service = new ConversationGenerationService(
        makeConfigService({ MAX_GENERATION_DURATION_MS: 1000 }),
      );
      service.register(OWNER_KEY, PATH, GENERATION_ID);
      vi.advanceTimersByTime(1000);
      const preparing = service.register(OTHER_OWNER_KEY, PATH, 'gen-2');
      service.abandonPreparation(
        preparing,
        GenerationPreparationStep.ConversationRead,
      );
      service.register(OWNER_KEY, 'stale-path', 'gen-3');
      vi.setSystemTime(Date.now() + STALE_THRESHOLD_MS + 1);
      service.register(OTHER_OWNER_KEY, 'another-path', 'gen-4');

      const lines = warn.mock.calls.map(([line]) => String(line));
      expect(lines).toHaveLength(3);
      expect(lines[0]).toContain('MAX_GENERATION_DURATION_MS');
      expect(lines[1]).toContain('GENERATION_PREPARATION_TIMEOUT_MS');
      expect(lines[2]).toContain('Expiring stale generation entry');
      expect(
        warn.mock.contexts.map(
          (logger) => (logger as unknown as { context?: string }).context,
        ),
      ).toEqual([
        ConversationGenerationService.name,
        ConversationGenerationService.name,
        ConversationGenerationService.name,
      ]);
    } finally {
      warn.mockRestore();
    }
  });

  it('resolves shutdown before the flush bound and clears the flush timer when the worker settles inside the window', async () => {
    const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);

    let isDestroyed = false;
    const destroyed = service.onModuleDestroy().then(() => {
      isDestroyed = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(1);

    service.error(lease);
    await vi.advanceTimersByTimeAsync(0);

    expect(isDestroyed).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    await destroyed;
  });

  it('frees the key only after terminal delivery, so a terminal listener that re-registers is rejected', () => {
    const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
    let rejection: unknown;
    service.attach(OWNER_KEY, PATH)?.emitter.on('terminal', () => {
      try {
        service.register(OWNER_KEY, PATH, 'gen-2');
      } catch (error) {
        rejection = error;
      }
    });

    service.complete(lease);

    expect(rejection).toBeInstanceOf(ConflictException);
    expect(() => service.register(OWNER_KEY, PATH, 'gen-2')).not.toThrow();
  });

  it.each([
    [
      'abort',
      GenerationCancelReason.UserStop,
      (generations: ConversationGenerationService) => {
        generations.abort(OWNER_KEY, PATH, GENERATION_ID);
      },
    ],
    [
      'abortByGeneration',
      GenerationCancelReason.UserStop,
      (generations: ConversationGenerationService) => {
        generations.abortByGeneration(PATH, GENERATION_ID);
      },
    ],
    [
      'cancel with LockLost',
      GenerationCancelReason.LockLost,
      (generations: ConversationGenerationService, lease: GenerationLease) => {
        generations.cancel(lease, GenerationCancelReason.LockLost);
      },
    ],
    [
      'the stale sweep',
      GenerationCancelReason.StaleExpiry,
      (generations: ConversationGenerationService) => {
        vi.setSystemTime(Date.now() + STALE_THRESHOLD_MS + 1);
        generations.register(OTHER_OWNER_KEY, 'another-path', 'gen-2');
      },
    ],
    [
      'the max-duration timer',
      GenerationCancelReason.MaxDuration,
      () => {
        vi.advanceTimersByTime(1000);
      },
    ],
  ])(
    'records the reason before an abort listener runs for %s',
    (_label, reason, trigger) => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        service = new ConversationGenerationService(
          makeConfigService({ MAX_GENERATION_DURATION_MS: 1000 }),
        );
        const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
        let seen: unknown;
        lease.abortController.signal.addEventListener('abort', () => {
          seen = service.getCancellation(lease);
        });

        trigger(service, lease);

        expect(seen).toEqual({ requested: true, reason });
      } finally {
        warn.mockRestore();
      }
    },
  );
});
