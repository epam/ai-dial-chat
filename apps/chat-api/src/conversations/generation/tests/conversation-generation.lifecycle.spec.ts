import { ConflictException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConversationMessageRole } from '../../dto/conversation-message.dto';
import {
  ConversationGenerationService,
  GenerationCancelReason,
  GenerationStatus,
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

  describe('isForegroundGenerationRunning', () => {
    const RESOURCE = `bucket-a/${PATH}`;

    it('reports a running generation for its resource and id, whatever the owner', () => {
      service.register(OWNER_KEY, PATH, GENERATION_ID, RESOURCE);

      expect(
        service.isForegroundGenerationRunning(RESOURCE, GENERATION_ID),
      ).toBe(true);
      expect(service.isForegroundGenerationRunning(RESOURCE, 'other-id')).toBe(
        false,
      );
      expect(
        service.isForegroundGenerationRunning(
          `bucket-b/${PATH}`,
          GENERATION_ID,
        ),
      ).toBe(false);
    });

    it('still reports a generation whose cancellation was requested', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID, RESOURCE);
      service.cancel(lease, GenerationCancelReason.UserStop);

      expect(
        service.isForegroundGenerationRunning(RESOURCE, GENERATION_ID),
      ).toBe(true);
    });

    it('stops reporting a generation once its terminal write is dispatched', () => {
      const lease = service.register(OWNER_KEY, PATH, GENERATION_ID, RESOURCE);
      service.beginFinalizing(lease);

      expect(
        service.isForegroundGenerationRunning(RESOURCE, GENERATION_ID),
      ).toBe(false);
    });

    it('does not report a settled or background generation', () => {
      const settled = service.register(
        OWNER_KEY,
        PATH,
        GENERATION_ID,
        RESOURCE,
      );
      service.persistenceFailed(settled);
      const background = service.register(
        OTHER_OWNER_KEY,
        PATH,
        'background-id',
        RESOURCE,
      );
      service.setBackground(background, true);

      expect(
        service.isForegroundGenerationRunning(RESOURCE, GENERATION_ID),
      ).toBe(false);
      expect(
        service.isForegroundGenerationRunning(RESOURCE, 'background-id'),
      ).toBe(false);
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
});
