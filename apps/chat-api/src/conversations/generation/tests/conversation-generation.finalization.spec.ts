import { ConflictException } from '@nestjs/common';
import { DataPointType, MeterProvider } from '@opentelemetry/sdk-metrics';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initializeRuntimeMetrics } from '../../../telemetry/runtime-metrics';
import {
  ConversationGenerationService,
  GenerationStatus,
  type GenerationLease,
} from '../conversation-generation.service';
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

  describe('finalization bound — subscriber release without ownership release', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('releases subscribers, timer, and tracking on a never-settling write, but retains the registry key', async () => {
      const reader = new TestMetricReader();
      const meterProvider = new MeterProvider({ readers: [reader] });
      const stopMetrics = initializeRuntimeMetrics(
        meterProvider.getMeter('test'),
      );
      const timed = new ConversationGenerationService(
        makeConfigService({ GENERATION_FINALIZE_TIMEOUT_MS: 5000 }),
      );
      const lease = timed.register(OWNER_KEY, PATH, GENERATION_ID);
      const attachment = timed.attach(OWNER_KEY, PATH)!;
      const onTerminal = vi.fn();
      attachment.emitter.on('terminal', onTerminal);

      timed.beginFinalizing(lease);
      vi.advanceTimersByTime(5000);

      expect(onTerminal).toHaveBeenCalledOnce();
      expect(attachment.emitter.eventNames()).toEqual([]);
      expect(vi.getTimerCount()).toBe(0);
      /* Ownership is retained: a new register for this owner+path still 409s. */
      expect(() => timed.register(OWNER_KEY, PATH, 'gen-2')).toThrow(
        ConflictException,
      );

      const { resourceMetrics } = await reader.collect();
      const settling = resourceMetrics.scopeMetrics
        .flatMap((scope) => scope.metrics)
        .find(
          (metric) => metric.descriptor.name === 'dial.chat.generations.active',
        )
        ?.dataPoints.find(
          (point) => point.attributes.state === 'settling',
        )?.value;
      expect(settling).toBe(1);

      /* The real write eventually settles — resolve() calls complete(). */
      timed.complete(lease);
      expect(() => timed.register(OWNER_KEY, PATH, 'gen-2')).not.toThrow();

      await destroyNow(timed);
      stopMetrics();
      await meterProvider.shutdown();
    });

    it('does not cancel or duplicate the write when it later succeeds', async () => {
      const timed = new ConversationGenerationService(
        makeConfigService({ GENERATION_FINALIZE_TIMEOUT_MS: 5000 }),
      );
      const lease = timed.register(OWNER_KEY, PATH, GENERATION_ID);
      timed.beginFinalizing(lease);
      vi.advanceTimersByTime(5000);

      expect(lease.abortController.signal.aborted).toBe(false);
      timed.complete(lease);
      expect(timed.getStatus(OWNER_KEY, PATH)).toBeUndefined();
      await destroyNow(timed);
    });

    it('leaves no finalization timer pending after settlement when beginFinalizing ran twice', async () => {
      const timed = new ConversationGenerationService(
        makeConfigService({ GENERATION_FINALIZE_TIMEOUT_MS: 5000 }),
      );
      const lease = timed.register(OWNER_KEY, PATH, GENERATION_ID);

      timed.beginFinalizing(lease);
      timed.beginFinalizing(lease);
      timed.complete(lease);

      expect(vi.getTimerCount()).toBe(0);
      await destroyNow(timed);
    });
  });

  describe('attach after the finalization bound', () => {
    const FINALIZE_TIMEOUT_MS = 5000;
    let timed: ConversationGenerationService;
    let reader: TestMetricReader;
    let meterProvider: MeterProvider;
    let stopMetrics: () => void;

    beforeEach(() => {
      vi.useFakeTimers();
      reader = new TestMetricReader();
      meterProvider = new MeterProvider({ readers: [reader] });
      stopMetrics = initializeRuntimeMetrics(meterProvider.getMeter('test'));
      timed = new ConversationGenerationService(
        makeConfigService({
          GENERATION_FINALIZE_TIMEOUT_MS: FINALIZE_TIMEOUT_MS,
        }),
      );
    });

    afterEach(async () => {
      await destroyNow(timed);
      stopMetrics();
      await meterProvider.shutdown();
      vi.useRealTimers();
    });

    const collectGenerationCount = async () => {
      const { resourceMetrics } = await reader.collect();
      return resourceMetrics.scopeMetrics
        .flatMap((scope) => scope.metrics)
        .filter(
          (metric) => metric.descriptor.name === 'dial.chat.generations.active',
        )
        .filter((metric) => metric.dataPointType === DataPointType.GAUGE)
        .flatMap((metric) => metric.dataPoints)
        .reduce((sum, point) => sum + point.value, 0);
    };

    /*
     * Stands in for the worker's single terminal save: the write is
     * dispatched (`beginFinalizing`) and stays pending until the test calls
     * `resolveSave`, after which the worker settles its lease.
     */
    const startPendingSave = (lease: GenerationLease) => {
      let resolveSave: () => void = () => undefined;
      const settled = new Promise<void>((resolve) => {
        resolveSave = resolve;
      }).then(() => timed.complete(lease));
      timed.beginFinalizing(lease);
      return { resolveSave, settled };
    };

    const getAttachment = (ownerKey = OWNER_KEY) => {
      const attachment = timed.attach(ownerKey, PATH);
      if (!attachment) {
        throw new Error('Expected an attachment for the registered generation');
      }
      return attachment;
    };

    it('returns the attachment during finalization and delivers one terminal event when the bound elapses', () => {
      const lease = timed.register(OWNER_KEY, PATH, GENERATION_ID);
      startPendingSave(lease);

      const attachment = getAttachment();
      expect(attachment.generationId).toBe(GENERATION_ID);
      const onTerminal = vi.fn();
      attachment.emitter.on('terminal', onTerminal);

      vi.advanceTimersByTime(FINALIZE_TIMEOUT_MS);

      expect(onTerminal).toHaveBeenCalledExactlyOnceWith({ type: 'error' });
      expect(attachment.emitter.eventNames()).toEqual([]);
    });

    it('returns no attachment once the bound released subscribers while the save is pending', async () => {
      const lease = timed.register(OWNER_KEY, PATH, GENERATION_ID);
      const early = getAttachment();
      early.emitter.on('terminal', vi.fn());
      startPendingSave(lease);
      vi.advanceTimersByTime(FINALIZE_TIMEOUT_MS);

      expect(timed.attach(OWNER_KEY, PATH)).toBeUndefined();
      expect(early.emitter.eventNames()).toEqual([]);
      expect(vi.getTimerCount()).toBe(0);
      expect(() => timed.register(OWNER_KEY, PATH, 'gen-2')).toThrow(
        ConflictException,
      );
      expect(await collectGenerationCount()).toBe(1);
    });

    it('returns no attachment for every repeated attach while the save is pending', () => {
      const lease = timed.register(OWNER_KEY, PATH, GENERATION_ID);
      startPendingSave(lease);
      vi.advanceTimersByTime(FINALIZE_TIMEOUT_MS);

      const attempts = [1, 2, 3].map(() => timed.attach(OWNER_KEY, PATH));

      expect(attempts).toEqual([undefined, undefined, undefined]);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('frees the key once the pending save settles, and a late settlement on the old lease cannot touch the replacement', async () => {
      const lease = timed.register(OWNER_KEY, PATH, GENERATION_ID);
      const save = startPendingSave(lease);
      vi.advanceTimersByTime(FINALIZE_TIMEOUT_MS);

      save.resolveSave();
      await save.settled;
      expect(await collectGenerationCount()).toBe(0);

      timed.register(OWNER_KEY, PATH, 'gen-2');
      const replacement = getAttachment();
      const onTerminal = vi.fn();
      replacement.emitter.on('terminal', onTerminal);

      timed.complete(lease);
      timed.error(lease, 'late');
      timed.persistenceFailed(lease);

      expect(onTerminal).not.toHaveBeenCalled();
      expect(timed.attach(OWNER_KEY, PATH)?.generationId).toBe('gen-2');
      expect(timed.getStatus(OWNER_KEY, PATH)).toBe(GenerationStatus.Active);
      expect(await collectGenerationCount()).toBe(1);
    });

    it('keeps the retained entry local and not stoppable', () => {
      const lease = timed.register(OWNER_KEY, PATH, GENERATION_ID);
      startPendingSave(lease);
      vi.advanceTimersByTime(FINALIZE_TIMEOUT_MS);

      expect(timed.hasLocalForegroundGeneration(OWNER_KEY, PATH)).toBe(true);
      expect(timed.abort(OWNER_KEY, PATH, GENERATION_ID)).toBe(false);
      expect(lease.abortController.signal.aborted).toBe(false);
    });

    it('leaves another principal’s generation on the same path attachable and unnotified', () => {
      const lease = timed.register(OWNER_KEY, PATH, GENERATION_ID);
      timed.register(OTHER_OWNER_KEY, PATH, 'gen-other');
      const other = getAttachment(OTHER_OWNER_KEY);
      const onOtherTerminal = vi.fn();
      other.emitter.on('terminal', onOtherTerminal);
      startPendingSave(lease);
      vi.advanceTimersByTime(FINALIZE_TIMEOUT_MS);

      expect(timed.attach(OWNER_KEY, PATH)).toBeUndefined();
      expect(timed.attach(OTHER_OWNER_KEY, PATH)?.generationId).toBe(
        'gen-other',
      );
      expect(onOtherTerminal).not.toHaveBeenCalled();
      expect(other.emitter.listenerCount('terminal')).toBe(1);
    });
  });
});
