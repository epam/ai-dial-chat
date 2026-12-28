import http from 'node:http';
import net from 'node:net';
import { Writable } from 'node:stream';
import type { ConfigService } from '@nestjs/config';
import type { Request as ExpressRequest } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthSource } from '../../auth/auth-source.enum';
import { SSE_RELEASE_TIMEOUT_MS } from '../../common/utils/sse';
import type { EnvironmentVariables } from '../../config/environment.config';
import type { HttpResponse } from '../../http';
import { ConversationService } from '../conversation.service';
import type { SendCompletionDto } from '../dto/send-completion.dto';
import type { StopCompletionDto } from '../dto/stop-completion.dto';
import {
  ConversationGenerationService,
  GenerationStatus,
} from '../generation/conversation-generation.service';
import type { StreamCompletionRequest } from '../streaming/stream-completion-request';
import { createConversationGenerationController } from './conversation-controller.fixture';

/*
 * Lifecycle of the downstream completion response itself — distinct from
 * `completions.integration.spec.ts`, which covers the endpoint's request/
 * response contract. Everything here asserts what state `res` is left in
 * after the handler returns, because a detached-but-open response is exactly
 * the defect this suite exists to catch: reaching the end of the generator is
 * not evidence that the HTTP response was released.
 *
 * Real `stream.Writable`s and a real `http.Server` are used deliberately. A
 * hand-rolled fake cannot express the distinction the fix turns on: `end()`
 * marks a stalled response `writableEnded` but leaves its queued bytes in
 * place, and only `destroy()` drops `writableLength` to 0 on a real
 * `ServerResponse`.
 */

const TEST_USER = {
  sid: 'test-sid',
  sub: 'test-sub',
  providerId: 'keycloak',
  at: 'test-access-token',
  bucket: 'test-bucket',
  claims: {},
  csrf: 'test-csrf',
};

const TEST_REQUEST = {
  user: TEST_USER,
  authSource: AuthSource.Cookie,
} as unknown as ExpressRequest;

const VALID_COMPLETION_BODY = {
  generationId: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',
  path: 'test-bucket/gpt-4o__Hello__uuid',
  model: 'gpt-4o',
  mode: 'append',
  message: 'Hello',
} as unknown as SendCompletionDto;

const CHUNK_SIZE = 64 * 1024;
/** 20 * 64 KiB = 1.25 MiB, past `SSE_COMPLETION_MAX_BUFFERED_BYTES`. */
const CHUNKS_PAST_LIMIT = 20;

const makeGenerationService = () => ({
  register: vi.fn().mockReturnValue(new AbortController()),
  abort: vi.fn().mockReturnValue(true),
  hasLocalForegroundGeneration: vi.fn().mockReturnValue(false),
  setBackground: vi.fn(),
  complete: vi.fn(),
  error: vi.fn(),
  getStatus: vi.fn().mockReturnValue(GenerationStatus.Active),
});

/**
 * Stands in for `ConversationStreamingService.streamCompletion`: yields
 * `chunkCount` chunks, then records that it persisted and returned normally.
 * `events` captures ordering so a test can prove persistence settled *before*
 * the response was released — the generator awaits its terminal
 * `saveConversation` before returning, so the controller's cleanup can never
 * precede it.
 */
const makeStreamingService = (
  events: string[],
  chunkCount: number,
  onFirstChunk?: () => void,
) => ({
  markConversationUnviewed: vi.fn().mockResolvedValue(undefined),
  streamCompletion: vi.fn().mockImplementation(async function* (
    ...args: unknown[]
  ) {
    (args[0] as StreamCompletionRequest).onReadyToStream();
    for (let index = 0; index < chunkCount; index += 1) {
      yield Buffer.alloc(CHUNK_SIZE, 'x');
      if (index === 0) onFirstChunk?.();
    }
    events.push('persisted');
  }),
});

/**
 * A response whose `write` withholds its callback, so writes queue in the
 * internal buffer and `writableLength` climbs exactly as it does for a
 * browser that stopped reading.
 *
 * `resume()` models the peer starting to read again: it stops withholding
 * callbacks *and* releases the ones already held, so the whole backlog
 * drains. Releasing only the held callbacks would not be enough — a
 * `Writable` invokes `_write` for one chunk at a time, so at any moment only
 * a single callback is outstanding no matter how much is queued behind it.
 */
const createStalledResponse = (): {
  res: HttpResponse;
  resume: () => void;
} => {
  const pendingCallbacks: Array<() => void> = [];
  let isStalled = true;
  const writable = new Writable({
    highWaterMark: 1024,
    write(_chunk, _encoding, callback) {
      if (isStalled) {
        pendingCallbacks.push(callback);
        return;
      }
      callback();
    },
  });
  Object.assign(writable, { setHeader: vi.fn(), flushHeaders: vi.fn() });
  return {
    res: writable as unknown as HttpResponse,
    resume: () => {
      isStalled = false;
      pendingCallbacks.splice(0).forEach((callback) => callback());
    },
  };
};

/** Records `end`/`destroy` calls while still invoking the real implementation. */
const spyOnTermination = (res: HttpResponse, events: string[]) => {
  const writable = res as unknown as Writable;
  const originalEnd = writable.end.bind(writable);
  const originalDestroy = writable.destroy.bind(writable);

  const end = vi.spyOn(writable, 'end').mockImplementation(((
    ...args: never[]
  ) => {
    events.push('end');
    return originalEnd(...args);
  }) as never);
  const destroy = vi.spyOn(writable, 'destroy').mockImplementation(((
    ...args: never[]
  ) => {
    events.push('destroy');
    return originalDestroy(...args);
  }) as never);

  return { end, destroy };
};

const waitUntil = async (
  predicate: () => boolean,
  label: string,
): Promise<void> => {
  for (let attempt = 0; attempt < 2000; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error(`waitUntil timed out waiting for: ${label}`);
};

const makeController = (
  streamingService: ReturnType<typeof makeStreamingService>,
  generationService: ReturnType<typeof makeGenerationService>,
) =>
  createConversationGenerationController(
    streamingService as unknown as ConversationService,
    generationService as unknown as ConversationGenerationService,
  );

describe('completion-response-lifecycle', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('streamCompletion — downstream response lifecycle under backpressure', () => {
    it('stops writing, finishes the generation, and destroys the response when it cannot flush within the bound', async () => {
      /*
       * Only `setTimeout` is faked: the release timer must be advanceable
       * without a 15s test, while `setImmediate` stays real so `waitUntil` can
       * still yield to the event loop.
       */
      vi.useFakeTimers({ toFake: ['setTimeout'] });

      const events: string[] = [];
      const { res } = createStalledResponse();
      const termination = spyOnTermination(res, events);
      const generationService = makeGenerationService();
      const streamingService = makeStreamingService(events, CHUNKS_PAST_LIMIT);
      const writeSpy = vi.spyOn(res as unknown as Writable, 'write');

      const handled = makeController(
        streamingService,
        generationService,
      ).streamCompletion(
        TEST_REQUEST,
        res,
        VALID_COMPLETION_BODY,
        undefined,
        undefined,
        undefined,
      );

      await waitUntil(() => events.includes('end'), 'the response to be ended');

      // (a) Writes stopped at the limit instead of buffering every chunk.
      expect(writeSpy.mock.calls.length).toBeLessThan(CHUNKS_PAST_LIMIT + 1);
      const writesAtDetachment = writeSpy.mock.calls.length;

      // (b) Persistence settled before the response was released.
      expect(events.indexOf('persisted')).toBeLessThan(events.indexOf('end'));

      /*
       * Graceful end alone cannot complete — `write` never calls back, so
       * `'finish'` never fires and the bounded fallback must take over.
       */
      expect(termination.destroy).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(SSE_RELEASE_TIMEOUT_MS);
      await handled;

      // (c) The generation was never cancelled on account of the slow client.
      expect(generationService.abort).not.toHaveBeenCalled();
      // (d) The response is terminal, and no chunk was written after detachment.
      expect(termination.destroy).toHaveBeenCalledOnce();
      expect((res as unknown as Writable).writableEnded).toBe(true);
      expect((res as unknown as Writable).destroyed).toBe(true);
      expect(writeSpy.mock.calls.length).toBe(writesAtDetachment);
    });

    it('ends a detached response gracefully, without destroying it, when the client drains in time', async () => {
      const events: string[] = [];
      const { res, resume } = createStalledResponse();
      const termination = spyOnTermination(res, events);
      const generationService = makeGenerationService();
      const streamingService = makeStreamingService(events, CHUNKS_PAST_LIMIT);

      const handled = makeController(
        streamingService,
        generationService,
      ).streamCompletion(
        TEST_REQUEST,
        res,
        VALID_COMPLETION_BODY,
        undefined,
        undefined,
        undefined,
      );

      await waitUntil(() => events.includes('end'), 'the response to be ended');
      /*
       * The peer starts reading again after `end()`, so the queue drains and
       * `'finish'` arrives well inside `SSE_RELEASE_TIMEOUT_MS`.
       */
      resume();
      await handled;

      /*
       * `writableFinished` is what proves the graceful path was taken: a
       * response terminated by the bounded `destroy()` fallback never reaches
       * it. A `destroy` spy would not prove it — Node's own `autoDestroy`
       * destroys the stream after `'finish'` either way.
       */
      expect((res as unknown as Writable).writableFinished).toBe(true);
      expect(termination.end).toHaveBeenCalledOnce();
      expect(generationService.abort).not.toHaveBeenCalled();
    });

    it('never detaches a client whose buffered output stays under the limit, and ends it exactly once', async () => {
      const events: string[] = [];
      const writable = new Writable({
        highWaterMark: 1024,
        write(_chunk, _encoding, callback) {
          // Drains immediately — `writableLength` returns to 0 after each write.
          callback();
        },
      });
      Object.assign(writable, { setHeader: vi.fn(), flushHeaders: vi.fn() });
      const res = writable as unknown as HttpResponse;
      const termination = spyOnTermination(res, events);
      const generationService = makeGenerationService();
      const streamingService = makeStreamingService(events, CHUNKS_PAST_LIMIT);
      const writeSpy = vi.spyOn(writable, 'write');

      await makeController(
        streamingService,
        generationService,
      ).streamCompletion(
        TEST_REQUEST,
        res,
        VALID_COMPLETION_BODY,
        undefined,
        undefined,
        undefined,
      );

      // Every chunk plus the `: init` comment reached the client.
      expect(writeSpy).toHaveBeenCalledTimes(CHUNKS_PAST_LIMIT + 1);
      expect(termination.end).toHaveBeenCalledOnce();
      expect(writable.writableEnded).toBe(true);
    });

    it('leaves a closed response untouched while still draining the generation', async () => {
      const events: string[] = [];
      const { res } = createStalledResponse();
      const termination = spyOnTermination(res, events);
      const generationService = makeGenerationService();
      const emitClose = () => (res as unknown as Writable).emit('close');
      const streamingService = makeStreamingService(
        events,
        CHUNKS_PAST_LIMIT,
        emitClose,
      );
      const writeSpy = vi.spyOn(res as unknown as Writable, 'write');

      await makeController(
        streamingService,
        generationService,
      ).streamCompletion(
        TEST_REQUEST,
        res,
        VALID_COMPLETION_BODY,
        undefined,
        undefined,
        undefined,
      );

      // The generator still ran to its natural end and persisted.
      expect(events).toContain('persisted');
      expect(generationService.abort).not.toHaveBeenCalled();
      // Nothing was written, ended, or destroyed against the closed response.
      expect(writeSpy.mock.calls.length).toBeLessThan(CHUNKS_PAST_LIMIT + 1);
      expect(termination.end).not.toHaveBeenCalled();
      expect(termination.destroy).not.toHaveBeenCalled();
    });
  });

  describe('streamCompletion — client disconnect never cancels the generation', () => {
    it('stops writing on close, consumes the generation to its terminal outcome and never aborts the upstream signal', async () => {
      const events: string[] = [];
      const { res } = createStalledResponse();
      const upstream = new AbortController();
      const generationService = makeGenerationService();
      generationService.register.mockReturnValue(upstream);
      const writeSpy = vi.spyOn(res as unknown as Writable, 'write');
      const emitClose = () => (res as unknown as Writable).emit('close');
      const streamingService = makeStreamingService(
        events,
        CHUNKS_PAST_LIMIT,
        emitClose,
      );

      await makeController(
        streamingService,
        generationService,
      ).streamCompletion(
        TEST_REQUEST,
        res,
        VALID_COMPLETION_BODY,
        undefined,
        undefined,
        undefined,
      );

      const writesAtResolution = writeSpy.mock.calls.length;
      expect(writesAtResolution).toBeLessThan(CHUNKS_PAST_LIMIT + 1);
      /* The generator ran to its terminal save, so the message was persisted. */
      expect(events).toContain('persisted');
      expect(upstream.signal.aborted).toBe(false);
      expect(generationService.abort).not.toHaveBeenCalled();
    });
  });

  describe('attachToGeneration — closing an attach response', () => {
    it('does not start a replay if the subscriber closes while the plan is loading', async () => {
      const { res } = createStalledResponse();
      const response = res as unknown as Writable;
      const write = vi.spyOn(response, 'write');
      const replay = vi.fn();
      async function* events() {
        replay();
        yield { type: 'snapshot' };
      }
      const resolveBackgroundAttach = vi.fn(
        async (
          _path: string,
          _token: string,
          _bucket: string,
          _signal: AbortSignal,
        ) => ({ kind: 'stream', events: events() }),
      );
      const controller = createConversationGenerationController(
        { resolveBackgroundAttach },
        makeGenerationService(),
      );
      const handling = controller.attachToGeneration(TEST_REQUEST, res, {
        path: VALID_COMPLETION_BODY.path,
      });
      const signal = resolveBackgroundAttach.mock.calls[0][3];
      response.emit('close');
      const cancelledBeforePlan = signal.aborted;
      await handling;

      expect(cancelledBeforePlan).toBe(true);
      expect(replay).not.toHaveBeenCalled();
      expect(write).not.toHaveBeenCalled();
      expect(response.listenerCount('close')).toBe(0);
    });

    it('skips the background lookup for an already destroyed response', async () => {
      const { res } = createStalledResponse();
      (res as unknown as Writable).destroy();
      const resolveBackgroundAttach = vi
        .fn()
        .mockResolvedValue({ kind: 'not_found' });
      const controller = createConversationGenerationController(
        { resolveBackgroundAttach },
        makeGenerationService(),
      );
      await controller.attachToGeneration(TEST_REQUEST, res, {
        path: VALID_COMPLETION_BODY.path,
      });
      expect(resolveBackgroundAttach).not.toHaveBeenCalled();
    });

    it('stops forwarding local events without cancelling the original generation', async () => {
      const generationService = new ConversationGenerationService({
        get: () => undefined,
      } as unknown as ConfigService<EnvironmentVariables>);
      const controller = createConversationGenerationController(
        {
          resolveBackgroundAttach: vi.fn().mockResolvedValue(null),
        },
        generationService,
      );
      const lease = generationService.register(
        'c:test-sid',
        'test-bucket/gpt-4o__Hello__uuid',
        VALID_COMPLETION_BODY.generationId,
      );
      generationService.seedAssembledMessage(lease, {
        role: 'assistant',
        content: '',
        timestamp: '2026-01-01T00:00:00.000Z',
      } as never);
      const { res } = createStalledResponse();
      const writeSpy = vi.spyOn(res as unknown as Writable, 'write');

      await controller.attachToGeneration(TEST_REQUEST, res, {
        path: 'test-bucket/gpt-4o__Hello__uuid',
      } as never);
      (res as unknown as Writable).emit('close');
      const writesAtClose = writeSpy.mock.calls.length;
      generationService.applyChunk(
        lease,
        { choices: [{ delta: { content: 'later' } }] },
        {
          role: 'assistant',
          content: 'later',
          timestamp: '2026-01-01T00:00:00.000Z',
        } as never,
      );

      /* Nothing replayed after the close; the generation was not cancelled. */
      expect(writeSpy.mock.calls.length).toBe(writesAtClose);
      expect(lease.abortController.signal.aborted).toBe(false);
      expect(generationService.getAssembledMessage(lease)?.content).toBe(
        'later',
      );
    });
  });

  describe('stopCompletion — explicit Stop', () => {
    const STOP_DTO = {
      generationId: VALID_COMPLETION_BODY.generationId,
      path: 'test-bucket/gpt-4o__Hello__uuid',
    } as unknown as StopCompletionDto;

    const makeStopResponse = () =>
      ({
        status: vi.fn().mockReturnThis(),
        end: vi.fn(),
      }) as unknown as HttpResponse;

    it('cancels a running generation while a client connection is open', async () => {
      const generationService = makeGenerationService();
      generationService.hasLocalForegroundGeneration.mockReturnValue(true);
      const client = createStalledResponse();

      await makeController(
        makeStreamingService([], 0),
        generationService,
      ).stopCompletion(TEST_REQUEST, makeStopResponse(), STOP_DTO);

      expect((client.res as unknown as Writable).destroyed).toBe(false);
      expect(generationService.abort).toHaveBeenCalledOnce();
    });

    it('cancels a running generation when no client connection is open', async () => {
      const generationService = makeGenerationService();
      generationService.hasLocalForegroundGeneration.mockReturnValue(true);

      await makeController(
        makeStreamingService([], 0),
        generationService,
      ).stopCompletion(TEST_REQUEST, makeStopResponse(), STOP_DTO);

      expect(generationService.abort).toHaveBeenCalledOnce();
    });
  });

  describe('streamCompletion — viewed-id removal ordering', () => {
    it('finishes removing the viewed id before the first chunk reaches the client', async () => {
      const order: string[] = [];
      const writable = new Writable({
        write(chunk, _encoding, callback) {
          order.push(String(chunk).startsWith(':') ? 'init' : 'chunk');
          callback();
        },
      });
      Object.assign(writable, { setHeader: vi.fn(), flushHeaders: vi.fn() });
      const streamingService = makeStreamingService([], 2);
      streamingService.markConversationUnviewed.mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        order.push('unviewed');
      });

      await makeController(
        streamingService,
        makeGenerationService(),
      ).streamCompletion(
        TEST_REQUEST,
        writable as unknown as HttpResponse,
        VALID_COMPLETION_BODY,
        undefined,
        undefined,
        undefined,
      );

      expect(order.indexOf('unviewed')).toBeGreaterThan(-1);
      expect(order.indexOf('unviewed')).toBeLessThan(order.indexOf('chunk'));
    });
  });

  describe('streamCompletion — viewed-id removal on a failed start', () => {
    it('finishes removing the viewed id even when the generation fails before its first chunk', async () => {
      const events: string[] = [];
      const writable = new Writable({
        write(_chunk, _encoding, callback) {
          callback();
        },
      });
      Object.assign(writable, { setHeader: vi.fn(), flushHeaders: vi.fn() });
      const streamingService = {
        markConversationUnviewed: vi.fn().mockImplementation(async () => {
          await new Promise((resolve) => setTimeout(resolve, 20));
          events.push('unviewed');
        }),
        streamCompletion: vi.fn().mockImplementation(async function* (
          ...args: unknown[]
        ) {
          (args[0] as StreamCompletionRequest).onReadyToStream();
          throw new Error('upstream failed before the first chunk');

          yield Buffer.alloc(1);
        }),
      };

      await expect(
        makeController(
          streamingService as never,
          makeGenerationService(),
        ).streamCompletion(
          TEST_REQUEST,
          writable as unknown as HttpResponse,
          VALID_COMPLETION_BODY,
          undefined,
          undefined,
          undefined,
        ),
      ).rejects.toThrow('upstream failed');

      /* The client may mark the chat viewed right after the failure; the un-view must already have landed. */
      expect(events).toEqual(['unviewed']);
    });
  });

  describe('streamCompletion — SSE keepalive', () => {
    const KEEPALIVE = ': keepalive\n\n';
    const KEEPALIVE_INTERVAL_MS = 15_000;

    /** A response that drains immediately and records every written payload as text. */
    const createRecordingResponse = () => {
      const written: string[] = [];
      const writable = new Writable({
        write(chunk: Buffer, _encoding, callback) {
          written.push(chunk.toString());
          callback();
        },
      });
      Object.assign(writable, { setHeader: vi.fn(), flushHeaders: vi.fn() });
      return { res: writable as unknown as HttpResponse, written };
    };

    const countKeepalives = (written: string[]) =>
      written.filter((payload) => payload === KEEPALIVE).length;

    /**
     * A generation that opens the stream and then yields each step's chunk
     * only when the test releases it, so a silent upstream phase can be held
     * open while the keepalive interval is advanced.
     */
    const makeControlledStreamingService = (chunks: string[]) => {
      const releases: Array<() => void> = [];
      const service = {
        markConversationUnviewed: vi.fn().mockResolvedValue(undefined),
        streamCompletion: vi.fn().mockImplementation(async function* (
          ...args: unknown[]
        ) {
          (args[0] as StreamCompletionRequest).onReadyToStream();
          for (const chunk of chunks) {
            await new Promise<void>((resolve) => releases.push(resolve));
            yield Buffer.from(chunk);
          }
          await new Promise<void>((resolve) => releases.push(resolve));
        }),
      };
      const releaseNext = async () => {
        await waitUntil(() => releases.length > 0, 'the generator to wait');
        releases.shift()?.();
        await new Promise((resolve) => setImmediate(resolve));
      };
      return { service, releaseNext };
    };

    it('sends a keepalive comment while the generation is silent', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      const { res, written } = createRecordingResponse();
      const { service, releaseNext } = makeControlledStreamingService([
        'data: {"choices":[]}\n\n',
      ]);

      const handled = makeController(
        service as unknown as ReturnType<typeof makeStreamingService>,
        makeGenerationService(),
      ).streamCompletion(
        TEST_REQUEST,
        res,
        VALID_COMPLETION_BODY,
        undefined,
        undefined,
        undefined,
      );

      await releaseNext();
      await vi.advanceTimersByTimeAsync(40_000);
      expect(countKeepalives(written)).toBe(2);

      await releaseNext();
      await handled;
    });

    it('skips a keepalive tick while the last relayed slice ends mid-line', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      const { res, written } = createRecordingResponse();
      const { service, releaseNext } = makeControlledStreamingService([
        'data: {"choices":[{"delta":{"content":"Hel',
        'lo"}}]}\n\n',
      ]);

      const handled = makeController(
        service as unknown as ReturnType<typeof makeStreamingService>,
        makeGenerationService(),
      ).streamCompletion(
        TEST_REQUEST,
        res,
        VALID_COMPLETION_BODY,
        undefined,
        undefined,
        undefined,
      );

      await releaseNext();
      await vi.advanceTimersByTimeAsync(KEEPALIVE_INTERVAL_MS * 2);
      expect(countKeepalives(written)).toBe(0);

      await releaseNext();
      await vi.advanceTimersByTimeAsync(KEEPALIVE_INTERVAL_MS);
      expect(countKeepalives(written)).toBe(1);
      // The comment follows the completed line, never splits it.
      expect(written.slice(-2)).toEqual(['lo"}}]}\n\n', KEEPALIVE]);

      await releaseNext();
      await handled;
    });

    it('writes no keepalive after the client closes the response', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      const { res, written } = createRecordingResponse();
      const { service, releaseNext } = makeControlledStreamingService([
        'data: {"choices":[]}\n\n',
      ]);

      const handled = makeController(
        service as unknown as ReturnType<typeof makeStreamingService>,
        makeGenerationService(),
      ).streamCompletion(
        TEST_REQUEST,
        res,
        VALID_COMPLETION_BODY,
        undefined,
        undefined,
        undefined,
      );

      await releaseNext();
      (res as unknown as Writable).emit('close');
      await vi.advanceTimersByTimeAsync(KEEPALIVE_INTERVAL_MS * 3);
      expect(countKeepalives(written)).toBe(0);

      await releaseNext();
      await handled;
    });

    it('writes no keepalive and keeps the rejection when the generation fails before the stream opens', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      const { res, written } = createRecordingResponse();
      const conflict = new Error('Generation is already active');
      const service = {
        /* Rejects on the first `next()`, before `onReadyToStream` is ever called. */
        markConversationUnviewed: vi.fn().mockResolvedValue(undefined),
        streamCompletion: vi.fn().mockImplementation(() => ({
          [Symbol.asyncIterator]: () => ({
            next: () => Promise.reject(conflict),
          }),
        })),
      };

      await expect(
        makeController(
          service as unknown as ReturnType<typeof makeStreamingService>,
          makeGenerationService(),
        ).streamCompletion(
          TEST_REQUEST,
          res,
          VALID_COMPLETION_BODY,
          undefined,
          undefined,
          undefined,
        ),
      ).rejects.toBe(conflict);
      await vi.advanceTimersByTimeAsync(KEEPALIVE_INTERVAL_MS * 2);

      expect(written).toEqual([]);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('leaves no keepalive timer behind once the generation finishes', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      const { res } = createRecordingResponse();
      const { service, releaseNext } = makeControlledStreamingService([
        'data: {"choices":[]}\n\n',
      ]);

      const handled = makeController(
        service as unknown as ReturnType<typeof makeStreamingService>,
        makeGenerationService(),
      ).streamCompletion(
        TEST_REQUEST,
        res,
        VALID_COMPLETION_BODY,
        undefined,
        undefined,
        undefined,
      );

      await releaseNext();
      expect(vi.getTimerCount()).toBe(1);
      await releaseNext();
      await handled;

      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe('streamCompletion — downstream response lifecycle over real HTTP', () => {
    /*
     * 8 MiB of intent, so that even a socket whose underlying write never
     * completes still crosses the 1 MiB threshold on its own — the queueing
     * this asserts comes from the write below, not from chunk count.
     */
    const REAL_HTTP_CHUNKS = 128;

    const startServer = async (
      handle: (req: http.IncomingMessage, res: http.ServerResponse) => void,
    ): Promise<{ server: http.Server; port: number }> => {
      const server = http.createServer(handle);
      await new Promise<void>((resolve) => server.listen(0, resolve));
      const address = server.address();
      if (address === null || typeof address === 'string') {
        throw new Error('Expected a TCP address');
      }
      return { server, port: address.port };
    };

    /**
     * Makes the response's underlying TCP socket withhold every in-flight
     * write, so `res` never drains regardless of the machine's OS-level
     * socket buffer size.
     *
     * `socket.pause()`-ing the *client* was tried first and is what this
     * replaces: on a real network stack the kernel's receive window can
     * absorb megabytes before the sender ever blocks, so whether the payload
     * below has fully flushed by the time this test samples it is a race
     * against that buffer's size — observed to flip `writableFinished` to
     * `true` early on a CI runner with a larger window than the machine this
     * was authored on.
     *
     * Patching the *internal* `_write` (not the public `write()`) is what
     * keeps `res.writableLength`'s own bookkeeping correct: the public API is
     * where `Writable` increments it, and only the paired `_write` callback
     * decrements it, so withholding that callback reproduces genuine
     * backpressure deterministically. `_destroy` is patched too, to abort any
     * outstanding write with an error before tearing down — mirroring what a
     * real socket handle does on destroy (and is *why* `destroy()` reclaims
     * the buffer on a genuine stalled connection) — because a stand-in `_write`
     * that never calls back has no other way to resolve it.
     */
    const stallSocketWrites = (socket: net.Socket): void => {
      const pendingCallbacks: Array<(err?: Error) => void> = [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (socket as any)._write = (
        _chunk: unknown,
        _encoding: unknown,
        callback: (err?: Error) => void,
      ) => {
        pendingCallbacks.push(callback);
      };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const originalDestroy = (socket as any)._destroy.bind(socket);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (socket as any)._destroy = (
        err: Error | null,
        cb: (err?: Error) => void,
      ) => {
        const stalled = pendingCallbacks.splice(0);
        originalDestroy(err, cb);
        stalled.forEach((callback) => callback(err ?? new Error('destroyed')));
      };
    };

    /** A client that sends the request and is never read by the test. */
    const connectClient = (port: number): net.Socket => {
      const socket = net.connect(port, '127.0.0.1', () => {
        socket.write(
          'POST /api/v1/conversations/completions HTTP/1.1\r\nHost: localhost\r\nContent-Length: 0\r\n\r\n',
        );
      });
      socket.on('error', () => undefined);
      return socket;
    };

    it('releases a real ServerResponse whose underlying socket stopped accepting writes: ended, then destroyed with its buffer reclaimed', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });

      const events: string[] = [];
      const generationService = makeGenerationService();
      const streamingService = makeStreamingService(events, REAL_HTTP_CHUNKS);

      let serverResponse: http.ServerResponse | undefined;
      let handled: Promise<void> | undefined;
      const { server, port } = await startServer((req, res) => {
        stallSocketWrites(req.socket);
        serverResponse = res;
        Object.assign(req, TEST_REQUEST);
        handled = makeController(streamingService, generationService)
          .streamCompletion(
            req as unknown as ExpressRequest,
            res as unknown as HttpResponse,
            VALID_COMPLETION_BODY,
            undefined,
            undefined,
            undefined,
          )
          .catch(() => undefined);
      });
      const socket = connectClient(port);

      try {
        await waitUntil(
          () => serverResponse?.writableEnded === true,
          'the real response to be ended',
        );

        /*
         * The pre-fix fingerprint, verified against this exact setup: `end()`
         * flips `writableEnded` but leaves the queued megabytes in place and
         * `'finish'` never arrives, so the bound is what reclaims them.
         */
        expect(serverResponse?.writableFinished).toBe(false);
        expect(serverResponse?.writableLength).toBeGreaterThan(1024 * 1024);
        expect(serverResponse?.destroyed).toBe(false);

        await vi.advanceTimersByTimeAsync(SSE_RELEASE_TIMEOUT_MS);
        await handled;

        expect(serverResponse?.destroyed).toBe(true);
        /*
         * The bytes still queued for the aborted in-flight write are released
         * as part of destroying the socket, the same as a real stalled
         * connection — not left buffered on an object nothing references
         * anymore.
         */
        expect(serverResponse?.writableLength).toBe(0);
        expect(generationService.abort).not.toHaveBeenCalled();
        expect(events).toContain('persisted');
      } finally {
        socket.destroy();
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });
  });
});
