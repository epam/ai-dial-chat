import { ConflictException, Logger } from '@nestjs/common';
import { DataPointType, MeterProvider } from '@opentelemetry/sdk-metrics';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initializeRuntimeMetrics } from '../../../telemetry/runtime-metrics';
import {
  ConversationGenerationService,
  GenerationStatus,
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

  describe('log redaction', () => {
    const SUBJECT = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';
    const HEADER_OWNER_KEY = `h:keycloak:${SUBJECT}`;

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    /*
     * Under header authentication the owner half of a registry key is the
     * caller's OIDC subject, so the key must never be logged verbatim
     * (`generation-principal-ownership`).
     */
    it('identifies an expired stale entry by path and digest, never by owner key or subject', () => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);

      service.register(HEADER_OWNER_KEY, PATH, GENERATION_ID);
      vi.setSystemTime(Date.now() + 31 * 60 * 1000 + 1000);
      /* Any register() sweeps stale entries before doing its own work. */
      service.register(OTHER_OWNER_KEY, 'another-path', 'gen-2');

      expect(warn).toHaveBeenCalledOnce();
      const line = String(warn.mock.calls[0][0]);
      expect(line).toContain('Expiring stale generation entry');
      expect(line).toContain(PATH);
      expect(line).not.toContain(SUBJECT);
      expect(line).not.toContain(HEADER_OWNER_KEY);
      expect(line).not.toContain(`${HEADER_OWNER_KEY}::${PATH}`);
      expect(line).toMatch(/owner=[0-9a-f]{12}\b/);

      warn.mockRestore();
    });

    it('identifies a max-duration abort the same way', async () => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const timed = new ConversationGenerationService(
        makeConfigService({ MAX_GENERATION_DURATION_MS: 1000 }),
      );

      timed.register(HEADER_OWNER_KEY, PATH, GENERATION_ID);
      vi.advanceTimersByTime(1001);

      expect(warn).toHaveBeenCalledOnce();
      const line = String(warn.mock.calls[0][0]);
      expect(line).toContain('MAX_GENERATION_DURATION_MS');
      expect(line).toContain(PATH);
      expect(line).not.toContain(SUBJECT);
      expect(line).not.toContain(HEADER_OWNER_KEY);
      expect(line).toMatch(/owner=[0-9a-f]{12}\b/);

      await destroyNow(timed);
      warn.mockRestore();
    });
  });

  describe('generation memory diagnostics', () => {
    let reader: TestMetricReader;
    let meterProvider: MeterProvider;
    let stopMetrics: () => void;

    beforeEach(() => {
      vi.useFakeTimers();
      reader = new TestMetricReader();
      meterProvider = new MeterProvider({ readers: [reader] });
      stopMetrics = initializeRuntimeMetrics(meterProvider.getMeter('test'));
    });

    afterEach(async () => {
      await destroyNow(service);
      stopMetrics();
      await meterProvider.shutdown();
      vi.useRealTimers();
    });

    const collectGenerationCount = async () => {
      const { resourceMetrics } = await reader.collect();
      const dataPoints = resourceMetrics.scopeMetrics.flatMap((scope) =>
        scope.metrics
          .filter(
            (metric) =>
              metric.descriptor.name === 'dial.chat.generations.active',
          )
          .filter((metric) => metric.dataPointType === DataPointType.GAUGE)
          .flatMap((metric) => metric.dataPoints),
      );
      expect(dataPoints.length).toBeGreaterThan(0);
      return dataPoints.reduce(
        (sum, point) => sum + (point.value as number),
        0,
      );
    };

    const getAttachment = (ownerKey = OWNER_KEY) => {
      const attachment = service.attach(ownerKey, PATH);
      if (!attachment) {
        throw new Error('Expected an attachment for the registered generation');
      }
      return attachment;
    };

    it('counts concurrent retained generations until each completes or errors', async () => {
      expect(await collectGenerationCount()).toBe(0);

      const first = service.register(OWNER_KEY, PATH, GENERATION_ID);
      const second = service.register(OTHER_OWNER_KEY, PATH, 'gen-2');
      expect(await collectGenerationCount()).toBe(2);

      service.complete(first);
      expect(await collectGenerationCount()).toBe(1);

      service.error(second, 'upstream failed');
      expect(await collectGenerationCount()).toBe(0);
    });

    it('does not count conflicting registrations or finish a stale lease', async () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      expect(() => service.register(OWNER_KEY, PATH, 'gen-2')).toThrow(
        ConflictException,
      );
      service.complete(lease);
      /* The lease is now stale; re-settling it is a no-op. */
      service.complete(lease);
      service.error(lease);

      expect(await collectGenerationCount()).toBe(0);
    });

    it('keeps a stopped generation counted while final persistence is pending', async () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.abort(OWNER_KEY, PATH, GENERATION_ID);

      expect(await collectGenerationCount()).toBe(1);
      service.error(lease);
      expect(await collectGenerationCount()).toBe(0);
    });

    it('keeps a timed-out generation counted until it leaves the registry', async () => {
      service = new ConversationGenerationService(
        makeConfigService({ MAX_GENERATION_DURATION_MS: 1000 }),
      );
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      vi.advanceTimersByTime(1000);

      expect(lease.abortController.signal.aborted).toBe(true);
      expect(await collectGenerationCount()).toBe(1);
      service.error(lease);
      expect(await collectGenerationCount()).toBe(0);
    });

    it('does not depend on whether a browser remains attached', async () => {
      service.register(OWNER_KEY, PATH, GENERATION_ID);
      const attachment = getAttachment();
      const onChunk = vi.fn();
      attachment.emitter.on('chunk', onChunk);
      attachment.emitter.off('chunk', onChunk);

      expect(await collectGenerationCount()).toBe(1);
    });

    it('keeps a stale entry counted while its worker is still finalizing', async () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      vi.setSystemTime(Date.now() + 31 * 60 * 1000 + 1000);

      /* register() for a different owner sweeps but must not remove the entry. */
      service.register(OTHER_OWNER_KEY, 'another-path', 'gen-2');

      expect(service.getStatus(OWNER_KEY, PATH)).toBe(GenerationStatus.Active);
      expect(await collectGenerationCount()).toBe(2);
      service.error(lease, '');
      expect(await collectGenerationCount()).toBe(1);
    });

    it('rejects a registration attempt while a stopped generation’s save is pending, keeping one entry', async () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.abort(OWNER_KEY, PATH, GENERATION_ID);
      expect(() => service.register(OWNER_KEY, PATH, 'gen-2')).toThrow(
        ConflictException,
      );

      expect(await collectGenerationCount()).toBe(1);
      service.error(lease);
      expect(await collectGenerationCount()).toBe(0);
    });

    it('releases retained generations, timers, and listeners on module shutdown', async () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      const secondLease = service.register(OTHER_OWNER_KEY, PATH, 'gen-2');
      service.abort(OTHER_OWNER_KEY, PATH, 'gen-2');
      const attachment = getAttachment();
      /*
       * Subscribers are notified while the key is still owned, but an attach
       * from inside that notification is refused: its listener would be
       * dropped by the same release without ever receiving a terminal event.
       */
      const onTerminal = vi.fn(() => ({
        isOwned: service.hasLocalForegroundGeneration(OWNER_KEY, PATH),
        attachment: service.attach(OWNER_KEY, PATH),
      }));
      const secondOnTerminal = vi.fn();
      attachment.emitter.on('chunk', vi.fn());
      attachment.emitter.on('terminal', onTerminal);
      getAttachment(OTHER_OWNER_KEY).emitter.on('terminal', secondOnTerminal);

      await destroyNow(service);
      await destroyNow(service);

      expect(lease.abortController.signal.aborted).toBe(true);
      expect(secondLease.abortController.signal.aborted).toBe(true);
      expect(onTerminal).toHaveBeenCalledExactlyOnceWith({ type: 'stopped' });
      expect(onTerminal.mock.results[0].value).toEqual({
        isOwned: true,
        attachment: undefined,
      });
      expect(secondOnTerminal).toHaveBeenCalledExactlyOnceWith({
        type: 'stopped',
      });
      expect(service.attach(OWNER_KEY, PATH)).toBeUndefined();
      expect(service.attach(OTHER_OWNER_KEY, PATH)).toBeUndefined();
      expect(attachment.emitter.eventNames()).toEqual([]);
      expect(vi.getTimerCount()).toBe(0);
      expect(await collectGenerationCount()).toBe(0);
    });

    it('notifies and cleans up every shutdown attachment even when one subscriber throws', async () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      const secondLease = service.register(OTHER_OWNER_KEY, PATH, 'gen-2');
      const attachment = getAttachment();
      const secondAttachment = getAttachment(OTHER_OWNER_KEY);
      const subscriberError = new Error('Subscriber failed');
      const throwingSubscriber = vi.fn(() => {
        throw subscriberError;
      });
      const healthySubscriber = vi.fn(() =>
        attachment.emitter.listeners('terminal').includes(throwingSubscriber),
      );
      const otherGenerationSubscriber = vi.fn();
      attachment.emitter.once('terminal', throwingSubscriber);
      attachment.emitter.once('terminal', healthySubscriber);
      secondAttachment.emitter.on('terminal', otherGenerationSubscriber);
      const logError = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => {
          /* Assert the failure is logged without emitting expected test noise. */
        });

      try {
        await expect(destroyNow(service)).resolves.toBeUndefined();
        await destroyNow(service);

        expect(throwingSubscriber).toHaveBeenCalledExactlyOnceWith({
          type: 'stopped',
        });
        expect(healthySubscriber).toHaveBeenCalledExactlyOnceWith({
          type: 'stopped',
        });
        expect(healthySubscriber.mock.results[0].value).toBe(false);
        expect(otherGenerationSubscriber).toHaveBeenCalledExactlyOnceWith({
          type: 'stopped',
        });
        expect(logError).toHaveBeenCalledExactlyOnceWith(
          'Failed to notify generation subscriber',
          subscriberError.stack,
        );
        expect(lease.abortController.signal.aborted).toBe(true);
        expect(secondLease.abortController.signal.aborted).toBe(true);
        expect(attachment.emitter.eventNames()).toEqual([]);
        expect(secondAttachment.emitter.eventNames()).toEqual([]);
        expect(service.attach(OWNER_KEY, PATH)).toBeUndefined();
        expect(service.attach(OTHER_OWNER_KEY, PATH)).toBeUndefined();
        expect(vi.getTimerCount()).toBe(0);
        expect(await collectGenerationCount()).toBe(0);
      } finally {
        logError.mockRestore();
      }
    });
  });
});
