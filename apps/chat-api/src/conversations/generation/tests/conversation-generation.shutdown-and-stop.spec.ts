import { Logger } from '@nestjs/common';
import { MeterProvider } from '@opentelemetry/sdk-metrics';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initializeRuntimeMetrics } from '../../../telemetry/runtime-metrics';
import {
  ConversationGenerationService,
  GenerationCancelReason,
  GenerationStatus,
  type GenerationLease,
} from '../conversation-generation.service';
import { FOREGROUND_SHUTDOWN_FLUSH_MS } from '../foreground-generation';
import {
  OWNER_KEY,
  OTHER_OWNER_KEY,
  PATH,
  GENERATION_ID,
  TestMetricReader,
  makeConfigService,
  destroyNow,
} from './conversation-generation.fixtures';

describe('ConversationGenerationService', () => {
  let service: ConversationGenerationService;

  beforeEach(() => {
    service = new ConversationGenerationService(makeConfigService());
  });

  afterEach(async () => {
    await destroyNow(service);
  });

  describe('shutdown flush of foreground entries', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('delivers stopped at once and waits for the worker to settle its own entry', async () => {
      vi.useFakeTimers();
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      const onTerminal = vi.fn();
      service.attach(OWNER_KEY, PATH)!.emitter.on('terminal', onTerminal);

      let isDestroyed = false;
      const destroyed = service.onModuleDestroy().then(() => {
        isDestroyed = true;
      });
      await vi.advanceTimersByTimeAsync(0);

      expect(onTerminal).toHaveBeenCalledExactlyOnceWith({ type: 'stopped' });
      expect(service.getCancellation(lease)).toEqual({
        requested: true,
        reason: GenerationCancelReason.Shutdown,
      });
      expect(isDestroyed).toBe(false);

      service.error(lease);
      await destroyed;

      expect(onTerminal).toHaveBeenCalledOnce();
      expect(service.getStatus(OWNER_KEY, PATH)).toBeUndefined();
    });

    it('releases an entry whose worker never settles once the bound elapses', async () => {
      vi.useFakeTimers();
      service.register(OWNER_KEY, PATH, GENERATION_ID);

      let isDestroyed = false;
      const destroyed = service.onModuleDestroy().then(() => {
        isDestroyed = true;
      });
      await vi.advanceTimersByTimeAsync(FOREGROUND_SHUTDOWN_FLUSH_MS - 1);
      expect(isDestroyed).toBe(false);
      expect(service.getStatus(OWNER_KEY, PATH)).toBeDefined();

      await vi.advanceTimersByTimeAsync(1);
      await destroyed;

      expect(service.getStatus(OWNER_KEY, PATH)).toBeUndefined();
      expect(vi.getTimerCount()).toBe(0);
    });

    it.each([
      [
        'abort',
        (generations: ConversationGenerationService) => {
          expect(generations.abort(OWNER_KEY, PATH, GENERATION_ID)).toBe(true);
        },
      ],
      [
        'abortByGeneration',
        (generations: ConversationGenerationService) => {
          expect(generations.abortByGeneration(PATH, GENERATION_ID)).toBe(true);
        },
      ],
      [
        'requestUserStop',
        (
          generations: ConversationGenerationService,
          lease: GenerationLease,
        ) => {
          generations.requestUserStop(lease);
        },
      ],
    ])(
      'records a user stop when %s runs during the flush window',
      async (_label, stop) => {
        vi.useFakeTimers();
        const warn = vi
          .spyOn(Logger.prototype, 'warn')
          .mockImplementation(() => undefined);
        try {
          const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
          const destroyed = service.onModuleDestroy();
          await vi.advanceTimersByTimeAsync(0);

          stop(service, lease);

          expect(service.getCancellation(lease)).toEqual({
            requested: true,
            reason: GenerationCancelReason.UserStop,
          });
          expect(service.getStatus(OWNER_KEY, PATH)).toBe(
            GenerationStatus.Stopped,
          );
          expect(warn).not.toHaveBeenCalled();
          service.error(lease);
          await vi.advanceTimersByTimeAsync(FOREGROUND_SHUTDOWN_FLUSH_MS);
          await destroyed;
        } finally {
          warn.mockRestore();
        }
      },
    );

    it.each([
      [
        'cancel with LockLost',
        (
          generations: ConversationGenerationService,
          lease: GenerationLease,
        ) => {
          generations.cancel(lease, GenerationCancelReason.LockLost);
        },
      ],
      [
        'the stale sweep',
        (generations: ConversationGenerationService) => {
          vi.setSystemTime(Date.now() + 31 * 60 * 1000 + 1);
          generations.register(OTHER_OWNER_KEY, 'another-path', 'gen-2');
        },
      ],
    ])(
      'keeps the shutdown reason when %s runs during the flush window',
      async (_label, trigger) => {
        vi.useFakeTimers();
        const warn = vi
          .spyOn(Logger.prototype, 'warn')
          .mockImplementation(() => undefined);
        try {
          const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
          const destroyed = service.onModuleDestroy();
          await vi.advanceTimersByTimeAsync(0);

          trigger(service, lease);

          expect(service.getCancellation(lease)).toEqual({
            requested: true,
            reason: GenerationCancelReason.Shutdown,
          });
          expect(warn).not.toHaveBeenCalled();
          service.error(lease);
          await vi.advanceTimersByTimeAsync(FOREGROUND_SHUTDOWN_FLUSH_MS);
          await destroyed;
        } finally {
          warn.mockRestore();
        }
      },
    );

    it('reports a foreground entry as cancel_requested on the gauge during the flush window', async () => {
      vi.useFakeTimers();
      const reader = new TestMetricReader();
      const meterProvider = new MeterProvider({ readers: [reader] });
      const stopMetrics = initializeRuntimeMetrics(
        meterProvider.getMeter('test'),
      );
      const readState = async (state: string) => {
        const { resourceMetrics } = await reader.collect();
        return resourceMetrics.scopeMetrics
          .flatMap((scope) => scope.metrics)
          .find(
            (metric) =>
              metric.descriptor.name === 'dial.chat.generations.active',
          )
          ?.dataPoints.find((point) => point.attributes.state === state)?.value;
      };
      const tracked = new ConversationGenerationService(makeConfigService());
      try {
        const lease = tracked.register(OWNER_KEY, PATH, GENERATION_ID);
        const destroyed = tracked.onModuleDestroy();
        await vi.advanceTimersByTimeAsync(0);

        expect(await readState('active')).toBe(0);
        expect(await readState('cancel_requested')).toBe(1);

        /* A user Stop in the window replaces the reason but no gauge state. */
        expect(tracked.abort(OWNER_KEY, PATH, GENERATION_ID)).toBe(true);
        expect(tracked.getCancellation(lease)?.reason).toBe(
          GenerationCancelReason.UserStop,
        );
        expect(await readState('active')).toBe(0);
        expect(await readState('cancel_requested')).toBe(1);

        tracked.error(lease);
        await destroyed;
        expect(await readState('cancel_requested')).toBe(0);
      } finally {
        await destroyNow(tracked);
        stopMetrics();
        await meterProvider.shutdown();
      }
    });

    it('detaches a background entry at once without waiting', async () => {
      vi.useFakeTimers();
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.setBackground(lease, true);

      await service.onModuleDestroy();

      expect(service.getStatus(OWNER_KEY, PATH)).toBeUndefined();
    });
  });

  describe('storage-authorized Stop', () => {
    it("aborts another principal's active foreground entry as a user stop", () => {
      const lease = service.register(
        OWNER_KEY,
        PATH,
        GENERATION_ID,
        `bucket-a/${PATH}`,
      );

      expect(service.abortByGeneration(`bucket-a/${PATH}`, GENERATION_ID)).toBe(
        true,
      );

      expect(lease.abortController.signal.aborted).toBe(true);
      expect(service.getCancellation(lease)).toEqual({
        requested: true,
        reason: GenerationCancelReason.UserStop,
      });
    });

    it("never aborts a same-named conversation in another user's bucket", () => {
      const victim = service.register(
        OWNER_KEY,
        PATH,
        GENERATION_ID,
        `bucket-a/${PATH}`,
      );
      const attacker = service.register(
        OTHER_OWNER_KEY,
        PATH,
        GENERATION_ID,
        `bucket-b/${PATH}`,
      );

      expect(service.abortByGeneration(`bucket-b/${PATH}`, GENERATION_ID)).toBe(
        true,
      );

      expect(victim.abortController.signal.aborted).toBe(false);
      expect(attacker.abortController.signal.aborted).toBe(true);
    });

    it('changes nothing for an unknown id, a background entry or an entry already cancelled', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      expect(service.abortByGeneration(PATH, 'other-gen-id')).toBe(false);
      expect(service.abortByGeneration('other-path', GENERATION_ID)).toBe(
        false,
      );

      service.setBackground(lease, true);
      expect(service.abortByGeneration(PATH, GENERATION_ID)).toBe(false);
      service.setBackground(lease, false);

      service.cancel(lease, GenerationCancelReason.LockLost);
      expect(service.abortByGeneration(PATH, GENERATION_ID)).toBe(false);
      expect(service.getCancellation(lease)?.reason).toBe(
        GenerationCancelReason.LockLost,
      );
    });

    it('records a user stop the worker found stored on its marker', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);

      service.requestUserStop(lease);

      expect(service.getCancellation(lease)?.reason).toBe(
        GenerationCancelReason.UserStop,
      );
      expect(lease.abortController.signal.aborted).toBe(true);
    });
  });
});
