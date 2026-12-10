import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  makeMessage,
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

  describe('a persistence failure sent to attach subscribers', () => {
    it('carries the rejected write status and terminal markers', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      const attachment = service.attach(OWNER_KEY, PATH)!;
      const onTerminal = vi.fn();
      attachment.emitter.on('terminal', onTerminal);

      service.persistenceFailed(lease, {
        status: 401,
        marker: { wasStoppedByUser: true, streamErrorMessage: undefined },
      });

      expect(onTerminal).toHaveBeenCalledWith({
        type: 'error',
        errorType: 'conversation_save_failed',
        message: expect.any(String),
        status: 401,
        wasStoppedByUser: true,
      });
    });

    it('keeps the event unchanged without failure details', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID);
      const attachment = service.attach(OWNER_KEY, PATH)!;
      const onTerminal = vi.fn();
      attachment.emitter.on('terminal', onTerminal);

      service.persistenceFailed(lease);

      expect(onTerminal).toHaveBeenCalledWith({
        type: 'error',
        errorType: 'conversation_save_failed',
        message: expect.any(String),
      });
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
