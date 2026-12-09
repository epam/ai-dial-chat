import { ConflictException, Logger } from '@nestjs/common';
import { DataPointType, MeterProvider } from '@opentelemetry/sdk-metrics';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initializeRuntimeMetrics } from '../../../telemetry/runtime-metrics';
import {
  ConversationGenerationService,
  GenerationCancelReason,
  GenerationStatus,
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

describe('ConversationGenerationService', () => {
  let service: ConversationGenerationService;

  beforeEach(() => {
    service = new ConversationGenerationService(makeConfigService());
  });

  afterEach(async () => {
    await destroyNow(service);
  });

  describe('stale expiry cancels, never removes', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('aborts a stale still-running entry without removing it, clearing its timer, or decrementing tracking', async () => {
      const reader = new TestMetricReader();
      const meterProvider = new MeterProvider({ readers: [reader] });
      const stopMetrics = initializeRuntimeMetrics(
        meterProvider.getMeter('test'),
      );

      const timed = new ConversationGenerationService(
        makeConfigService({ MAX_GENERATION_DURATION_MS: 45 * 60 * 1000 }),
      );
      const lease = timed.register(OWNER_KEY, PATH, GENERATION_ID);

      vi.setSystemTime(Date.now() + 46 * 60 * 1000 + 1000);
      /* A later register() from any principal triggers the sweep. */
      timed.register(OTHER_OWNER_KEY, 'another-path', 'gen-2');

      /* Not removed: still owned, still returns 409 for this owner+path. */
      expect(() => timed.register(OWNER_KEY, PATH, 'gen-3')).toThrow(
        ConflictException,
      );
      /* Cancellation was requested and the AbortController was aborted. */
      expect(lease.abortController.signal.aborted).toBe(true);
      expect(timed.getCancellation(lease)).toEqual({
        requested: true,
        reason: GenerationCancelReason.StaleExpiry,
      });
      /* Not double-counted away: the entry is still retained on the gauge. */
      const { resourceMetrics } = await reader.collect();
      const total = resourceMetrics.scopeMetrics
        .flatMap((scope) => scope.metrics)
        .filter(
          (metric) => metric.descriptor.name === 'dial.chat.generations.active',
        )
        .filter((metric) => metric.dataPointType === DataPointType.GAUGE)
        .flatMap((metric) => metric.dataPoints)
        .reduce((sum, point) => sum + point.value, 0);
      expect(total).toBe(2);

      await destroyNow(timed);
      stopMetrics();
      await meterProvider.shutdown();
    });

    it('does not re-request cancellation for an entry that already has a reason', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.abort(OWNER_KEY, PATH, GENERATION_ID);
      const abortSpy = vi.spyOn(lease.abortController, 'abort');

      vi.setSystemTime(Date.now() + 31 * 60 * 1000 + 1000);
      service.register(OTHER_OWNER_KEY, 'another-path', 'gen-2');

      expect(abortSpy).not.toHaveBeenCalled();
    });

    it('leaves the worker to finalize a stale-cancelled entry, releasing it exactly once', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      vi.setSystemTime(Date.now() + 31 * 60 * 1000 + 1000);
      service.register(OTHER_OWNER_KEY, 'another-path', 'gen-2');

      expect(lease.abortController.signal.aborted).toBe(true);
      service.error(lease, '');

      expect(service.getStatus(OWNER_KEY, PATH)).toBeUndefined();
      /* A later register for the same owner+path now succeeds. */
      expect(() => service.register(OWNER_KEY, PATH, 'gen-3')).not.toThrow();
    });
  });

  describe('max-duration timeout', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    /*
     * No client action — no disconnect, no explicit Stop — is simulated
     * anywhere in this test: the bound fires purely from elapsed time,
     * which is the point. Disconnecting a completion's response no longer
     * has any effect on the generation (see
     * backend-owned-generation-persistence), so this timer is what now
     * bounds a stalled upstream stream that nothing else terminates.
     */
    it('aborts the entry AbortController once MAX_GENERATION_DURATION_MS elapses while still Active', () => {
      service = new ConversationGenerationService(
        makeConfigService({ MAX_GENERATION_DURATION_MS: 1000 }),
      );
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);

      vi.advanceTimersByTime(999);
      expect(lease.abortController.signal.aborted).toBe(false);

      vi.advanceTimersByTime(1);
      expect(lease.abortController.signal.aborted).toBe(true);
      expect(service.getCancellation(lease)).toEqual({
        requested: true,
        reason: GenerationCancelReason.MaxDuration,
      });
    });

    it('falls back to the default duration (30 minutes) when MAX_GENERATION_DURATION_MS is not configured', () => {
      service = new ConversationGenerationService(makeConfigService());
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);

      vi.advanceTimersByTime(30 * 60 * 1000 - 1);
      expect(lease.abortController.signal.aborted).toBe(false);

      vi.advanceTimersByTime(1);
      expect(lease.abortController.signal.aborted).toBe(true);
    });

    it.each([
      ['below the stale threshold', 10 * 60 * 1000],
      ['equal to the stale threshold floor', 30 * 60 * 1000],
      ['above the stale threshold floor', 45 * 60 * 1000],
    ])(
      'still fires when MAX_GENERATION_DURATION_MS is %s',
      (_label, maxDurationMs) => {
        service = new ConversationGenerationService(
          makeConfigService({ MAX_GENERATION_DURATION_MS: maxDurationMs }),
        );
        const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);

        vi.advanceTimersByTime(maxDurationMs - 1);
        expect(lease.abortController.signal.aborted).toBe(false);

        vi.advanceTimersByTime(1);
        expect(lease.abortController.signal.aborted).toBe(true);
        /* The stale sweep must not have pre-empted this timer. */
        expect(service.getCancellation(lease)?.reason).toBe(
          GenerationCancelReason.MaxDuration,
        );
      },
    );

    it('never fires once the generation completes normally', () => {
      service = new ConversationGenerationService(
        makeConfigService({ MAX_GENERATION_DURATION_MS: 1000 }),
      );
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);

      service.complete(lease);
      vi.advanceTimersByTime(1000);

      expect(lease.abortController.signal.aborted).toBe(false);
    });

    it('never fires once the generation errors', () => {
      service = new ConversationGenerationService(
        makeConfigService({ MAX_GENERATION_DURATION_MS: 1000 }),
      );
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);

      service.error(lease, 'boom');
      vi.advanceTimersByTime(1000);

      expect(lease.abortController.signal.aborted).toBe(false);
    });

    it('never fires once the generation is stopped by the user', () => {
      service = new ConversationGenerationService(
        makeConfigService({ MAX_GENERATION_DURATION_MS: 1000 }),
      );
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);

      service.abort(OWNER_KEY, PATH, GENERATION_ID);
      service.error(lease);
      expect(() => vi.advanceTimersByTime(1000)).not.toThrow();
      expect(lease.abortController.signal.aborted).toBe(true);
    });

    it('cannot abort a later generation that reused the same key and client generationId', () => {
      service = new ConversationGenerationService(
        makeConfigService({ MAX_GENERATION_DURATION_MS: 1000 }),
      );
      const firstLease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.complete(firstLease);
      const secondLease = service.register(OWNER_KEY, PATH, GENERATION_ID);

      vi.advanceTimersByTime(1000);

      expect(firstLease.abortController.signal.aborted).toBe(false);
      expect(secondLease.abortController.signal.aborted).toBe(true);
    });
  });

  describe('preparation-phase entries', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('keeps an entry owned and attachable after the maximum duration cancels it before it finalizes', () => {
      vi.useFakeTimers();
      service = new ConversationGenerationService(
        makeConfigService({ MAX_GENERATION_DURATION_MS: 1000 }),
      );
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);

      vi.advanceTimersByTime(1000);
      /* A later registration runs the stale sweep, which only acts on active entries. */
      service.register(OTHER_OWNER_KEY, PATH, 'gen-other');

      expect(service.getCancellation(lease)).toEqual({
        requested: true,
        reason: GenerationCancelReason.MaxDuration,
      });
      expect(() => service.register(OWNER_KEY, PATH, 'gen-2')).toThrow(
        ConflictException,
      );
      expect(service.attach(OWNER_KEY, PATH)?.generationId).toBe(GENERATION_ID);
    });

    it('accepts a Stop once while the entry has not started streaming', () => {
      service.register(OWNER_KEY, PATH, GENERATION_ID);

      expect(service.abort(OWNER_KEY, PATH, GENERATION_ID)).toBe(true);
      expect(service.abort(OWNER_KEY, PATH, GENERATION_ID)).toBe(false);
      expect(service.getStatus(OWNER_KEY, PATH)).toBe(GenerationStatus.Stopped);
    });
  });

  describe('abandoned preparation — subscriber release without ownership release', () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('releases subscribers and keeps the key', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      const attachment = service.attach(OWNER_KEY, PATH)!;
      const onTerminal = vi.fn();
      attachment.emitter.on('terminal', onTerminal);

      service.abandonPreparation(
        lease,
        GenerationPreparationStep.ConversationRead,
      );

      expect(onTerminal).toHaveBeenCalledOnce();
      expect(onTerminal).toHaveBeenCalledWith({ type: 'error' });
      expect(attachment.emitter.eventNames()).toEqual([]);
      expect(() => service.register(OWNER_KEY, PATH, 'gen-2')).toThrow(
        ConflictException,
      );
      expect(service.attach(OWNER_KEY, PATH)).toBeUndefined();
      expect(service.abort(OWNER_KEY, PATH, GENERATION_ID)).toBe(false);
      expect(service.hasLocalForegroundGeneration(OWNER_KEY, PATH)).toBe(true);
    });

    it('delivers stopped after a user Stop', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      const onTerminal = vi.fn();
      service.attach(OWNER_KEY, PATH)!.emitter.on('terminal', onTerminal);
      service.abort(OWNER_KEY, PATH, GENERATION_ID);

      service.abandonPreparation(
        lease,
        GenerationPreparationStep.StartStateSave,
      );

      expect(onTerminal).toHaveBeenCalledWith({ type: 'stopped' });
    });

    it('releases the key and gauge contribution exactly once when the worker later settles', async () => {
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
      const lease = tracked.register(OWNER_KEY, PATH, GENERATION_ID);

      tracked.abandonPreparation(
        lease,
        GenerationPreparationStep.CapabilityResolution,
      );
      expect(await readState('settling')).toBe(1);

      tracked.error(lease);
      tracked.error(lease);

      expect(await readState('settling')).toBe(0);
      expect(() => tracked.register(OWNER_KEY, PATH, 'gen-2')).not.toThrow();

      await destroyNow(tracked);
      stopMetrics();
      await meterProvider.shutdown();
    });

    it('is a no-op for a released or replaced lease', () => {
      const oldLease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.error(oldLease);
      const newLease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      const onTerminal = vi.fn();
      service.attach(OWNER_KEY, PATH)!.emitter.on('terminal', onTerminal);

      service.abandonPreparation(
        oldLease,
        GenerationPreparationStep.ConversationRead,
      );
      service.error(oldLease);

      expect(onTerminal).not.toHaveBeenCalled();
      expect(service.attach(OWNER_KEY, PATH)).toBeDefined();
      expect(service.getCancellation(newLease)).toEqual({ requested: false });
    });

    it('is a no-op once the entry already released its resources', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      const onTerminal = vi.fn();
      service.attach(OWNER_KEY, PATH)!.emitter.on('terminal', onTerminal);

      service.abandonPreparation(
        lease,
        GenerationPreparationStep.ConversationRead,
      );
      service.abandonPreparation(
        lease,
        GenerationPreparationStep.ConversationRead,
      );

      expect(onTerminal).toHaveBeenCalledOnce();
    });

    it('logs the pending step without the owner key', () => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const subject = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';
      const lease = service.register(`h:keycloak:${subject}`, PATH, 'gen-x');

      service.abandonPreparation(
        lease,
        GenerationPreparationStep.StartStateSave,
      );

      expect(warn).toHaveBeenCalledOnce();
      const line = String(warn.mock.calls[0][0]);
      expect(line).toContain('start_state_save');
      expect(line).toContain(PATH);
      expect(line).not.toContain(subject);
    });

    it('leaves no timer armed', () => {
      vi.useFakeTimers();
      const timed = new ConversationGenerationService(makeConfigService());
      const lease = timed.register(OWNER_KEY, PATH, GENERATION_ID);

      timed.abandonPreparation(
        lease,
        GenerationPreparationStep.ConversationRead,
      );
      expect(vi.getTimerCount()).toBe(0);

      timed.error(lease);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('stays settling and arms no bound when the worker begins finalizing afterwards', async () => {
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
      const timed = new ConversationGenerationService(makeConfigService());
      try {
        const lease = timed.register(OWNER_KEY, PATH, GENERATION_ID);
        timed.abandonPreparation(
          lease,
          GenerationPreparationStep.StartStateSave,
        );

        timed.beginFinalizing(lease);

        expect(vi.getTimerCount()).toBe(0);
        expect(await readState('settling')).toBe(1);
        expect(await readState('finalizing')).toBe(0);
      } finally {
        await destroyNow(timed);
        stopMetrics();
        await meterProvider.shutdown();
      }
    });
  });
});
