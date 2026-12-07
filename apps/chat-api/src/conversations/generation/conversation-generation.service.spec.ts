import { ConflictException, Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import {
  DataPointType,
  MeterProvider,
  MetricReader,
} from '@opentelemetry/sdk-metrics';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import { initializeRuntimeMetrics } from '../../telemetry/runtime-metrics';
import {
  ConversationMessageDto,
  ConversationMessageRole,
} from '../dto/conversation-message.dto';
import {
  ConversationGenerationService,
  DEFAULT_GENERATION_FINALIZE_TIMEOUT_MS,
  GenerationCancelReason,
  GenerationStatus,
  type GenerationLease,
} from './conversation-generation.service';
import { FOREGROUND_SHUTDOWN_FLUSH_MS } from './foreground-generation';
import { GenerationPreparationStep } from './generation.types';

/*
 * Opaque principal keys, as `resolvePrincipalKey` produces them — the service
 * never parses them, so their shape matters only to show what it is handed.
 */
const OWNER_KEY = 'c:session-1';
const OTHER_OWNER_KEY = 'h:keycloak:subject-2';
const PATH = 'gpt-4o__Test Chat';
const GENERATION_ID = 'gen-1';

class TestMetricReader extends MetricReader {
  protected async onForceFlush(): Promise<void> {
    /* Metrics are collected directly in assertions. */
  }

  protected async onShutdown(): Promise<void> {
    /* This reader owns no resources. */
  }
}

const makeMessage = (content: string): ConversationMessageDto => ({
  role: ConversationMessageRole.Assistant,
  content,
  timestamp: '2026-01-01T00:00:00.000Z',
});

const makeConfigService = (
  overrides: Partial<EnvironmentVariables> = {},
): ConfigService<EnvironmentVariables> =>
  ({
    get: vi.fn((key: keyof EnvironmentVariables) => overrides[key]),
  }) as unknown as ConfigService<EnvironmentVariables>;

/*
 * Shutdown waits up to FOREGROUND_SHUTDOWN_FLUSH_MS for foreground workers to settle
 * their own entries; these entries have no worker, so the bound is run on a fake clock.
 */
const destroyNow = async (
  generations: ConversationGenerationService,
): Promise<void> => {
  const wasFake = vi.isFakeTimers();
  if (!wasFake) vi.useFakeTimers();
  try {
    const destroyed = generations.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(FOREGROUND_SHUTDOWN_FLUSH_MS);
    await destroyed;
  } finally {
    if (!wasFake) vi.useRealTimers();
  }
};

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

  describe('hasLocalForegroundGeneration', () => {
    it('reports a local non-background generation, matching the id when given', () => {
      service.register(OWNER_KEY, PATH, GENERATION_ID);

      expect(service.hasLocalForegroundGeneration(OWNER_KEY, PATH)).toBe(true);
      expect(
        service.hasLocalForegroundGeneration(OWNER_KEY, PATH, GENERATION_ID),
      ).toBe(true);
      expect(
        service.hasLocalForegroundGeneration(OWNER_KEY, PATH, 'other-id'),
      ).toBe(false);
      expect(service.hasLocalForegroundGeneration('other-owner', PATH)).toBe(
        false,
      );
    });

    it('does not report a generation marked as background', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.setBackground(lease, true);

      expect(service.hasLocalForegroundGeneration(OWNER_KEY, PATH)).toBe(false);

      service.setBackground(lease, false);
      expect(service.hasLocalForegroundGeneration(OWNER_KEY, PATH)).toBe(true);
    });
  });

  describe('register', () => {
    it('does not let a stale persistence failure terminate a newer generation', () => {
      const oldLease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.complete(oldLease);
      const newLease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.seedAssembledMessage(newLease, makeMessage('new answer'));
      const attachment = service.attach(OWNER_KEY, PATH);
      const terminal = vi.fn();
      attachment?.emitter.on('terminal', terminal);
      service.persistenceFailed(oldLease);
      expect(terminal).not.toHaveBeenCalled();
      expect(service.attach(OWNER_KEY, PATH)?.assembledMessage.content).toBe(
        'new answer',
      );
    });
    it('returns a lease carrying an AbortController for a new generation', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      expect(lease.abortController).toBeInstanceOf(AbortController);
      expect(service.getStatus(OWNER_KEY, PATH)).toBe(GenerationStatus.Active);
    });

    it('mints a distinct operationId for each registration', () => {
      const first = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.complete(first);
      const second = service.register(OWNER_KEY, PATH, 'gen-2');
      expect(second.operationId).not.toBe(first.operationId);
    });

    it('throws ConflictException when a generation is already active for the same owner+path', () => {
      service.register(OWNER_KEY, PATH, GENERATION_ID);
      expect(() => service.register(OWNER_KEY, PATH, 'gen-2')).toThrow(
        ConflictException,
      );
    });

    it('seeds an empty placeholder assembled message so an immediate attach is safe', () => {
      service.register(OWNER_KEY, PATH, GENERATION_ID);
      const attachment = service.attach(OWNER_KEY, PATH);
      expect(attachment?.assembledMessage.content).toBe('');
      expect(attachment?.assembledMessage.role).toBe(
        ConversationMessageRole.Assistant,
      );
    });
  });

  describe('owner isolation', () => {
    it('keeps two owner keys on the same path in independent entries', () => {
      const first = service.register(OWNER_KEY, PATH, GENERATION_ID);
      const second = service.register(OTHER_OWNER_KEY, PATH, 'gen-2');

      expect(second.operationId).not.toBe(first.operationId);
      expect(service.getStatus(OWNER_KEY, PATH)).toBe(GenerationStatus.Active);
      expect(service.getStatus(OTHER_OWNER_KEY, PATH)).toBe(
        GenerationStatus.Active,
      );

      service.complete(second);

      expect(service.getStatus(OWNER_KEY, PATH)).toBe(GenerationStatus.Active);
      expect(first.abortController.signal.aborted).toBe(false);
    });

    it('returns false and aborts nothing when abort is called under a non-owning key', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);

      expect(service.abort(OTHER_OWNER_KEY, PATH, GENERATION_ID)).toBe(false);
      expect(lease.abortController.signal.aborted).toBe(false);
      expect(service.getStatus(OWNER_KEY, PATH)).toBe(GenerationStatus.Active);
    });

    it('does not expose another owner’s generation to attach', () => {
      service.register(OWNER_KEY, PATH, GENERATION_ID);

      expect(service.attach(OTHER_OWNER_KEY, PATH)).toBeUndefined();
    });
  });

  describe('attach', () => {
    it('returns undefined when no generation is active for the path', () => {
      expect(service.attach(OWNER_KEY, PATH)).toBeUndefined();
    });

    it('returns undefined after the generation has already finished', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.complete(lease);
      expect(service.attach(OWNER_KEY, PATH)).toBeUndefined();
    });

    it('returns the id the active generation was registered with', () => {
      service.register(OWNER_KEY, PATH, GENERATION_ID);

      expect(service.attach(OWNER_KEY, PATH)?.generationId).toBe(GENERATION_ID);
    });

    it('returns the id of the replacing generation after the path is reused', () => {
      const firstLease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.complete(firstLease);
      service.register(OWNER_KEY, PATH, 'gen-2');

      expect(service.attach(OWNER_KEY, PATH)?.generationId).toBe('gen-2');
    });
  });

  describe('seedAssembledMessage / applyChunk', () => {
    it('applyChunk updates the retained snapshot and emits the raw chunk to attached listeners', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.seedAssembledMessage(lease, makeMessage(''));

      const attachment = service.attach(OWNER_KEY, PATH)!;
      const onChunk = vi.fn();
      attachment.emitter.on('chunk', onChunk);

      const rawChunk = { choices: [{ delta: { content: 'Hi' } }] };
      service.applyChunk(lease, rawChunk, makeMessage('Hi'));

      expect(onChunk).toHaveBeenCalledExactlyOnceWith(rawChunk);
      expect(service.attach(OWNER_KEY, PATH)?.assembledMessage.content).toBe(
        'Hi',
      );
    });

    it('ignores seedAssembledMessage/applyChunk for a lease whose entry was replaced', () => {
      const staleLease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.complete(staleLease);
      service.register(OWNER_KEY, PATH, 'gen-2');

      service.seedAssembledMessage(staleLease, makeMessage('stale'));
      service.applyChunk(staleLease, {}, makeMessage('stale'));

      expect(service.attach(OWNER_KEY, PATH)?.assembledMessage.content).toBe(
        '',
      );
    });
  });

  describe('getCancellation / getAssembledMessage', () => {
    it('reports no cancellation and the current message for an untouched lease', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.seedAssembledMessage(lease, makeMessage('hello'));

      expect(service.getCancellation(lease)).toEqual({ requested: false });
      expect(service.getAssembledMessage(lease)?.content).toBe('hello');
    });

    it('reports the cancel reason once abort() runs', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.abort(OWNER_KEY, PATH, GENERATION_ID);

      expect(service.getCancellation(lease)).toEqual({
        requested: true,
        reason: GenerationCancelReason.UserStop,
      });
    });

    it('returns undefined for both once the lease is stale', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.complete(lease);
      service.register(OWNER_KEY, PATH, 'gen-2');

      expect(service.getCancellation(lease)).toBeUndefined();
      expect(service.getAssembledMessage(lease)).toBeUndefined();
    });
  });

  describe('complete', () => {
    it('emits a done terminal event, clears listeners, and removes the registry entry', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      const attachment = service.attach(OWNER_KEY, PATH)!;
      const onTerminal = vi.fn();
      attachment.emitter.on('terminal', onTerminal);

      service.complete(lease);

      expect(onTerminal).toHaveBeenCalledExactlyOnceWith({ type: 'done' });
      expect(attachment.emitter.listenerCount('terminal')).toBe(0);
      expect(service.getStatus(OWNER_KEY, PATH)).toBeUndefined();
    });
  });

  describe('error', () => {
    it('emits an error terminal event carrying the message when no cancellation was requested', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      const attachment = service.attach(OWNER_KEY, PATH)!;
      const onTerminal = vi.fn();
      attachment.emitter.on('terminal', onTerminal);

      service.error(lease, 'boom');

      expect(onTerminal).toHaveBeenCalledExactlyOnceWith({
        type: 'error',
        message: 'boom',
      });
    });

    it('emits a stopped terminal event when abort() ran first', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      const attachment = service.attach(OWNER_KEY, PATH)!;
      const onTerminal = vi.fn();
      attachment.emitter.on('terminal', onTerminal);

      expect(service.abort(OWNER_KEY, PATH, GENERATION_ID)).toBe(true);
      service.error(lease);

      expect(onTerminal).toHaveBeenCalledExactlyOnceWith({ type: 'stopped' });
    });

    it('emits an error, not stopped, for a stale-expiry cancellation', () => {
      vi.useFakeTimers();
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      const attachment = service.attach(OWNER_KEY, PATH)!;
      const onTerminal = vi.fn();
      attachment.emitter.on('terminal', onTerminal);

      vi.setSystemTime(Date.now() + 31 * 60 * 1000 + 1000);
      service.register(OTHER_OWNER_KEY, 'another-path', 'gen-2');

      service.error(lease, '');

      expect(onTerminal).toHaveBeenCalledExactlyOnceWith({
        type: 'error',
        message: '',
      });
      vi.useRealTimers();
    });
  });

  describe('abort', () => {
    it('returns false when no matching active generation exists', () => {
      expect(service.abort(OWNER_KEY, PATH, GENERATION_ID)).toBe(false);
    });

    it('returns false for a generationId that does not match the active one', () => {
      service.register(OWNER_KEY, PATH, GENERATION_ID);
      expect(service.abort(OWNER_KEY, PATH, 'other-gen')).toBe(false);
    });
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

  describe('a present entry is always a conflict', () => {
    it('rejects a new registration while a stopped generation’s partial save is still pending', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.abort(OWNER_KEY, PATH, GENERATION_ID);

      expect(() => service.register(OWNER_KEY, PATH, 'gen-2')).toThrow(
        ConflictException,
      );
      /* The stopped entry keeps its key and its ability to finish its save. */
      expect(service.getStatus(OWNER_KEY, PATH)).toBe(GenerationStatus.Stopped);

      service.error(lease);
      expect(() => service.register(OWNER_KEY, PATH, 'gen-2')).not.toThrow();
    });

    it('rejects a new registration for an entry that is finalizing', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.beginFinalizing(lease);

      expect(() => service.register(OWNER_KEY, PATH, 'gen-2')).toThrow(
        ConflictException,
      );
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

  describe('a throwing terminal listener does not block other listeners or cleanup', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it.each([
      ['complete', (lease: GenerationLease) => service.complete(lease)],
      ['error', (lease: GenerationLease) => service.error(lease, 'boom')],
    ])('for %s', (_label, settle) => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      const attachment = service.attach(OWNER_KEY, PATH)!;
      const subscriberError = new Error('Subscriber failed');
      const throwingSubscriber = vi.fn(() => {
        throw subscriberError;
      });
      const healthySubscriber = vi.fn();
      const disconnectedSubscriber = vi.fn();
      attachment.emitter.on('terminal', throwingSubscriber);
      attachment.emitter.on('terminal', healthySubscriber);
      attachment.emitter.on('terminal', disconnectedSubscriber);
      attachment.emitter.off('terminal', disconnectedSubscriber);
      const logError = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      try {
        expect(() => settle(lease)).not.toThrow();

        expect(throwingSubscriber).toHaveBeenCalledOnce();
        expect(healthySubscriber).toHaveBeenCalledOnce();
        expect(disconnectedSubscriber).not.toHaveBeenCalled();
        expect(logError).toHaveBeenCalledExactlyOnceWith(
          'Failed to notify generation subscriber',
          subscriberError.stack,
        );
        expect(attachment.emitter.eventNames()).toEqual([]);
        expect(service.getStatus(OWNER_KEY, PATH)).toBeUndefined();
        expect(vi.getTimerCount()).toBe(0);
      } finally {
        logError.mockRestore();
      }
    });
  });

  describe('many concurrent attach subscribers', () => {
    it('supports more than the default max-listener count without warning', () => {
      const onWarning = vi.fn();
      process.on('warning', onWarning);
      try {
        const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
        const attachment = service.attach(OWNER_KEY, PATH)!;
        for (let i = 0; i < 20; i += 1) {
          attachment.emitter.on('chunk', vi.fn());
        }
        service.applyChunk(lease, {}, makeMessage(''));
        expect(onWarning).not.toHaveBeenCalled();
      } finally {
        process.off('warning', onWarning);
      }
    });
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

  describe('race matrix — overlapping cleanup paths settle an entry exactly once', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it.each([
      [
        'stop then error',
        (lease: GenerationLease) => {
          service.abort(OWNER_KEY, PATH, GENERATION_ID);
          service.error(lease);
        },
      ],
      [
        'expiry then error',
        (lease: GenerationLease) => {
          vi.setSystemTime(Date.now() + 31 * 60 * 1000 + 1000);
          /* Triggers the sweep; settle it too so it doesn't leak into assertions. */
          const sweepTrigger = service.register(
            OTHER_OWNER_KEY,
            'another-path',
            'gen-x',
          );
          service.complete(sweepTrigger);
          service.error(lease, '');
        },
      ],
      [
        'max-duration timeout then error',
        (lease: GenerationLease) => {
          vi.advanceTimersByTime(1000);
          service.error(lease, '');
        },
      ],
      [
        'complete then repeated complete',
        (lease: GenerationLease) => {
          service.complete(lease);
          service.complete(lease);
        },
      ],
      [
        'error then repeated error',
        (lease: GenerationLease) => {
          service.error(lease, 'boom');
          service.error(lease, 'boom');
        },
      ],
      [
        'shutdown after stop',
        async (_lease: GenerationLease) => {
          service.abort(OWNER_KEY, PATH, GENERATION_ID);
          await destroyNow(service);
        },
      ],
    ])(
      '%s delivers exactly one terminal event and releases once',
      async (_label, run) => {
        service = new ConversationGenerationService(
          makeConfigService({ MAX_GENERATION_DURATION_MS: 1000 }),
        );
        const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
        const attachment = service.attach(OWNER_KEY, PATH)!;
        const onTerminal = vi.fn();
        const disconnected = vi.fn();
        attachment.emitter.on('terminal', onTerminal);
        attachment.emitter.on('terminal', disconnected);
        attachment.emitter.off('terminal', disconnected);

        await run(lease);

        expect(onTerminal).toHaveBeenCalledOnce();
        expect(disconnected).not.toHaveBeenCalled();
        expect(service.getStatus(OWNER_KEY, PATH)).toBeUndefined();
        expect(vi.getTimerCount()).toBe(0);
        await destroyNow(service);
      },
    );

    it('a late callback from a generation whose client generationId was reused by a new one is a no-op', () => {
      const firstLease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      service.complete(firstLease);
      const secondLease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      const attachment = service.attach(OWNER_KEY, PATH)!;
      const onTerminal = vi.fn();
      attachment.emitter.on('terminal', onTerminal);

      /* The old lease's late callbacks must never touch the replacement. */
      service.complete(firstLease);
      service.error(firstLease, 'late');
      service.seedAssembledMessage(firstLease, makeMessage('late'));
      service.applyChunk(firstLease, {}, makeMessage('late'));

      expect(onTerminal).not.toHaveBeenCalled();
      expect(service.getStatus(OWNER_KEY, PATH)).toBe(GenerationStatus.Active);
      expect(service.attach(OWNER_KEY, PATH)?.assembledMessage.content).toBe(
        '',
      );

      service.complete(secondLease);
    });
  });
});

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
