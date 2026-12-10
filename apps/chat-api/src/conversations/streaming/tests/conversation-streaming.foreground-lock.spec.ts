import { ConflictException, Logger } from '@nestjs/common';
import type { Request } from 'express';
import { afterEach, describe, expect, it, beforeEach, vi } from 'vitest';
import type { GenerationCredentials } from '../../../auth/credentials/generation-credentials.types';
import { createGenerationCredentialsService } from '../../../auth/credentials/tests/generation-credentials.fixtures';
import type { SessionPayload } from '../../../auth/session/session.types';
import type { DialClientService } from '../../../dial/dial-client.service';
import { ConversationMessageRole } from '../../dto/conversation-message.dto';
import { CompletionMode } from '../../dto/send-completion.dto';
import {
  ConversationGenerationService,
  DEFAULT_GENERATION_FINALIZE_TIMEOUT_MS,
  GenerationCancelReason,
} from '../../generation/conversation-generation.service';
import {
  FOREGROUND_REREAD_INTERVAL_MS,
  buildForegroundStopReleaseMs,
} from '../../generation/foreground-generation';
import { ForegroundStopResult } from '../../generation/foreground-message';
import {
  ForegroundGenerationOutcome,
  foregroundGenerationOutcomesTotal,
} from '../../generation/generation-metrics';
import { ConversationPersistenceService } from '../../persistence/conversation-persistence.service';
import { ConversationStreamingService } from '../conversation-streaming.service';
import {
  createRunStreamCompletion,
  TEST_CONVERSATION,
  makeMockRes,
  textToStream,
  setupStreamingService,
  staticCredentials,
} from './conversation-streaming.fixtures';

vi.mock(
  '../../utils/conversation-view-state.server',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../utils/conversation-view-state.server')
      >();
    return {
      ...actual,
      mergeHtmlTagAnnotationsIntoViewState: vi.fn(
        actual.mergeHtmlTagAnnotationsIntoViewState,
      ),
    };
  },
);

describe('ConversationStreamingService', () => {
  let service: ConversationStreamingService;
  let mockDialClient: DialClientService;
  let mockGenerationService: ConversationGenerationService;
  let persistenceService: ConversationPersistenceService;

  const runStreamCompletion = createRunStreamCompletion(() => service);

  beforeEach(() => {
    ({ service, mockDialClient, mockGenerationService, persistenceService } =
      setupStreamingService());
  });

  describe('streamCompletion — foreground generation lock', () => {
    const PATH = 'gpt-4o__Test__11111111-1111-1111-1111-111111111111';
    const GEN = 'test-gen-id';
    const OTHER_GEN = '9d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6';
    const NOW = Date.now();

    interface CoreState {
      body: Record<string, unknown> | undefined;
      version: number;
      beforeSave?: () => void;
      /* Bearer tokens DIAL Core rejects with 401, as it does an expired one. */
      rejectedTokens: Set<string>;
      /* The bearer token of every storage call, in order. */
      tokens: string[];
      /* Runs before a call is rejected with 401. */
      onReject?: () => void;
      /* A status the next conversation write fails with, once. */
      failNextSave?: number;
    }

    const unauthorized = () => ({
      error: { message: 'Unauthorized' },
      response: new Response(null, { status: 401 }),
    });
    const bearerOf = (init: unknown): string =>
      String(
        (init as { headers?: Record<string, string> } | undefined)?.headers
          ?.Authorization ?? '',
      ).replace(/^Bearer /, '');

    /* DIAL Core's compare-and-set: a write with a stale If-Match is a 412. */
    const installCoreStorage = (
      initial: Record<string, unknown>,
    ): CoreState => {
      const state: CoreState = {
        body: structuredClone(initial),
        version: 1,
        rejectedTokens: new Set(),
        tokens: [],
      };
      vi.spyOn(mockDialClient.client, 'getConversation').mockImplementation(
        (async (_bucket: string, _path: string, init: unknown) => {
          const token = bearerOf(init);
          state.tokens.push(token);
          if (state.rejectedTokens.has(token)) {
            state.onReject?.();
            return unauthorized();
          }
          return state.body
            ? {
                data: structuredClone(state.body),
                response: new Response(null, {
                  status: 200,
                  headers: { ETag: `"v${state.version}"` },
                }),
              }
            : {
                error: { message: 'Not found' },
                response: new Response(null, { status: 404 }),
              };
        }) as never,
      );
      vi.spyOn(mockDialClient.client, 'saveConversation').mockImplementation(
        (async (_bucket: string, _path: string, init: never) => {
          const { headers, body } = init as {
            headers: Record<string, string>;
            body: Record<string, unknown>;
          };
          const token = bearerOf(init);
          state.tokens.push(token);
          if (state.rejectedTokens.has(token)) {
            state.onReject?.();
            return unauthorized();
          }
          if (state.failNextSave != null) {
            const failedStatus = state.failNextSave;
            state.failNextSave = undefined;
            return {
              error: { message: 'Storage unavailable' },
              response: new Response(null, { status: failedStatus }),
            };
          }
          const hook = state.beforeSave;
          state.beforeSave = undefined;
          hook?.();
          const ifMatch = headers['If-Match'];
          if (ifMatch != null && ifMatch !== `"v${state.version}"`) {
            return {
              error: { message: 'Precondition failed' },
              response: new Response(null, { status: 412 }),
            };
          }
          state.body = structuredClone(body);
          state.version += 1;
          return {
            data: body,
            response: new Response(null, {
              status: 200,
              headers: { ETag: `"v${state.version}"` },
            }),
          };
        }) as never,
      );
      return state;
    };

    const markedAnswer = (generationId: string, expiresAt: number) => ({
      role: ConversationMessageRole.Assistant,
      content: '',
      timestamp: 't1',
      foregroundGeneration: { generationId, startedAt: NOW, expiresAt },
    });
    const question = {
      role: ConversationMessageRole.User,
      content: 'Earlier question',
      timestamp: 't0',
    };

    const mockRelay = (onSend?: () => void) =>
      vi
        .spyOn(mockDialClient.client, 'sendChatCompletionRequest')
        .mockImplementation((async () => {
          onSend?.();
          return {
            response: new Response(
              textToStream([
                'data: {"id":"resp-1","choices":[{"delta":{"content":"Hello"}}]}\n\n',
                'data: [DONE]\n\n',
              ]),
              {
                status: 200,
                headers: { 'Content-Type': 'text/event-stream' },
              },
            ),
          };
        }) as never);

    const run = (res = makeMockRes()) =>
      runStreamCompletion(
        PATH,
        'test-token',
        'test-bucket',
        GEN,
        CompletionMode.Append,
        'Hello',
        undefined,
        'gpt-4o',
        undefined,
        'test-session-id',
        res as never,
      ).then(
        () => undefined,
        (err: unknown) => err,
      );

    const lastMessage = (state: CoreState) =>
      (state.body?.messages as Record<string, unknown>[]).at(-1);

    beforeEach(() => {
      /* These cases drive DIAL Core's own versioning instead of the shared shim. */
      for (const method of [
        'getConversationWithStoredVersion',
        'readConversationWithEtag',
        'saveConversationIfMatch',
        'saveConversation',
      ] as const) {
        vi.mocked(persistenceService[method]).mockRestore();
      }
    });

    it('refuses a conversation another generation holds, before any write', async () => {
      const state = installCoreStorage({
        ...TEST_CONVERSATION,
        messages: [question, markedAnswer(OTHER_GEN, NOW + 60_000)],
      });
      const sendSpy = mockRelay();
      const res = makeMockRes();

      const err = await run(res);

      expect(err).toBeInstanceOf(ConflictException);
      expect(mockDialClient.client.saveConversation).not.toHaveBeenCalled();
      expect(sendSpy).not.toHaveBeenCalled();
      expect(res.flushHeaders).not.toHaveBeenCalled();
      expect(state.version).toBe(1);
      expect(mockGenerationService.error).toHaveBeenCalledOnce();
    });

    it('refuses the start when another generation stores its marker between the read and the write', async () => {
      const state = installCoreStorage({ ...TEST_CONVERSATION, messages: [] });
      state.beforeSave = () => {
        state.body = {
          ...TEST_CONVERSATION,
          messages: [question, markedAnswer(OTHER_GEN, Date.now() + 60_000)],
        };
        state.version += 1;
      };
      const sendSpy = mockRelay();

      const err = await run();

      expect(err).toBeInstanceOf(ConflictException);
      expect(sendSpy).not.toHaveBeenCalled();
      expect(lastMessage(state)?.foregroundGeneration).toMatchObject({
        generationId: OTHER_GEN,
      });
    });

    it('takes over an expired marker and marks its answer interrupted', async () => {
      const state = installCoreStorage({
        ...TEST_CONVERSATION,
        messages: [question, markedAnswer(OTHER_GEN, NOW - 1)],
      });
      mockRelay();

      expect(await run()).toBeUndefined();

      const messages = state.body?.messages as Record<string, unknown>[];
      expect(messages[1]).not.toHaveProperty('foregroundGeneration');
      expect(messages[1].streamErrorMessage).toBe('');
      expect(messages.at(-1)).toMatchObject({ content: 'Hello' });
      expect(messages.at(-1)).not.toHaveProperty('foregroundGeneration');
    });

    it('stores the marker with the start state and removes it with the final answer', async () => {
      const state = installCoreStorage({ ...TEST_CONVERSATION, messages: [] });
      let startState: Record<string, unknown> | undefined;
      mockRelay(() => {
        startState = lastMessage(state);
      });

      await run();

      expect(startState?.foregroundGeneration).toMatchObject({
        generationId: GEN,
      });
      expect(lastMessage(state)).toMatchObject({ content: 'Hello' });
      expect(lastMessage(state)).not.toHaveProperty('foregroundGeneration');
      expect(mockGenerationService.complete).toHaveBeenCalledOnce();
    });

    it('keeps a rename made while the answer streams', async () => {
      const state = installCoreStorage({ ...TEST_CONVERSATION, messages: [] });
      mockRelay(() => {
        state.body = { ...state.body, name: 'Renamed' };
        state.version += 1;
      });

      await run();

      expect(state.body?.name).toBe('Renamed');
      expect(lastMessage(state)).toMatchObject({ content: 'Hello' });
    });

    it('keeps a customViewState key written while the answer streams', async () => {
      const state = installCoreStorage({ ...TEST_CONVERSATION, messages: [] });
      mockRelay(() => {
        state.body = { ...state.body, customViewState: { layout: 'wide' } };
        state.version += 1;
      });

      await run();

      expect(state.body?.customViewState).toMatchObject({ layout: 'wide' });
    });

    it('does not re-create a conversation deleted while the answer streams', async () => {
      const state = installCoreStorage({ ...TEST_CONVERSATION, messages: [] });
      mockRelay(() => {
        state.body = undefined;
      });
      const res = makeMockRes();

      await run(res);

      expect(state.body).toBeUndefined();
      expect(mockDialClient.client.saveConversation).toHaveBeenCalledOnce();
      const written = res.getWritten();
      expect(written).toContain('conversation_save_failed');
      expect(written).not.toContain('"status"');
      expect(mockGenerationService.persistenceFailed).toHaveBeenCalledOnce();
      expect(mockGenerationService.complete).not.toHaveBeenCalled();
    });

    it('releases a start write that DIAL Core stored although the BFF saw a failure', async () => {
      const state = installCoreStorage({ ...TEST_CONVERSATION, messages: [] });
      const realSave = vi
        .mocked(mockDialClient.client.saveConversation)
        .getMockImplementation() as (...args: never[]) => Promise<unknown>;
      vi.mocked(mockDialClient.client.saveConversation).mockImplementationOnce(
        (async (...args: never[]) => {
          await realSave(...args);
          return {
            error: { message: 'Gateway timeout' },
            response: new Response(null, { status: 504 }),
          };
        }) as never,
      );
      const sendSpy = mockRelay();

      const err = await run();

      expect(err).toBeInstanceOf(Error);
      expect(sendSpy).not.toHaveBeenCalled();
      expect(lastMessage(state)).not.toHaveProperty('foregroundGeneration');
      expect(lastMessage(state)?.streamErrorMessage).toBe('');
    });

    describe('while the answer streams', () => {
      afterEach(() => {
        vi.useRealTimers();
      });

      /* A model response that stays open until the test releases it. */
      const mockHeldRelay = () => {
        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => {
          release = resolve;
        });
        const encoder = new TextEncoder();
        vi.spyOn(
          mockDialClient.client,
          'sendChatCompletionRequest',
        ).mockResolvedValue({
          response: new Response(
            new ReadableStream<Uint8Array>({
              async start(controller) {
                controller.enqueue(
                  encoder.encode(
                    'data: {"id":"resp-1","choices":[{"delta":{"content":"Hel"}}]}\n\n',
                  ),
                );
                await held;
                controller.enqueue(encoder.encode('data: [DONE]\n\n'));
                controller.close();
              },
            }),
            { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
          ),
        } as never);
        return () => release();
      };

      it('stops as a user stop when another writer stored a Stop on the marker', async () => {
        vi.useFakeTimers();
        const state = installCoreStorage({
          ...TEST_CONVERSATION,
          messages: [],
        });
        const release = mockHeldRelay();
        const outcome = run();
        await vi.waitFor(() =>
          expect(
            mockDialClient.client.sendChatCompletionRequest,
          ).toHaveBeenCalled(),
        );
        const message = lastMessage(state) as {
          foregroundGeneration: Record<string, unknown>;
        };
        message.foregroundGeneration.stopRequestedAt = Date.now();
        state.version += 1;

        await vi.advanceTimersByTimeAsync(FOREGROUND_REREAD_INTERVAL_MS);

        expect(mockGenerationService.requestUserStop).toHaveBeenCalledOnce();
        expect(mockGenerationService.cancel).not.toHaveBeenCalled();
        release();
        await outcome;
      });

      it('ends at once when the marker is gone', async () => {
        vi.useFakeTimers();
        const state = installCoreStorage({
          ...TEST_CONVERSATION,
          messages: [],
        });
        const release = mockHeldRelay();
        const outcome = run();
        await vi.waitFor(() =>
          expect(
            mockDialClient.client.sendChatCompletionRequest,
          ).toHaveBeenCalled(),
        );
        state.body = undefined;

        await vi.advanceTimersByTimeAsync(FOREGROUND_REREAD_INTERVAL_MS);

        expect(mockGenerationService.cancel).toHaveBeenCalledWith(
          expect.anything(),
          GenerationCancelReason.LockLost,
        );
        release();
        await outcome;
      });

      it('makes no re-read once the answer is finalized', async () => {
        vi.useFakeTimers();
        installCoreStorage({ ...TEST_CONVERSATION, messages: [] });
        mockRelay();

        await run();
        const reads = vi.mocked(mockDialClient.client.getConversation).mock
          .calls.length;
        await vi.advanceTimersByTimeAsync(3 * FOREGROUND_REREAD_INTERVAL_MS);

        expect(
          vi.mocked(mockDialClient.client.getConversation).mock.calls,
        ).toHaveLength(reads);
        expect(mockGenerationService.requestUserStop).not.toHaveBeenCalled();
      });

      describe('the freshest credential of the session', () => {
        const SID = 'sid-1';
        const nowSeconds = () => Math.floor(Date.now() / 1000);
        const sessionCredentials = () => {
          const credentialsService = createGenerationCredentialsService();
          const req = { user: { at: 'start-token' } } as unknown as Request;
          credentialsService.bind(req, {
            sid: SID,
            at: 'start-token',
            at_exp: nowSeconds() + 60,
          } as SessionPayload);
          return {
            credentialsService,
            credentials: credentialsService.acquire(req),
          };
        };
        const runWith = (
          credentials: GenerationCredentials,
          res = makeMockRes(),
        ) =>
          runStreamCompletion(
            PATH,
            credentials,
            'test-bucket',
            GEN,
            CompletionMode.Append,
            'Hello',
            undefined,
            'gpt-4o',
            undefined,
            'test-session-id',
            res as never,
          ).then(
            () => undefined,
            (err: unknown) => err,
          );

        it('stores the final answer with a token the session refreshed during the stream', async () => {
          const state = installCoreStorage({
            ...TEST_CONVERSATION,
            messages: [],
          });
          const { credentialsService, credentials } = sessionCredentials();
          mockRelay(() => {
            state.rejectedTokens.add('start-token');
            credentialsService.offer(
              `c:${SID}`,
              'fresh-token',
              nowSeconds() + 300,
            );
          });

          await runWith(credentials);

          expect(lastMessage(state)).toMatchObject({ content: 'Hello' });
          expect(lastMessage(state)?.foregroundGeneration).toBeUndefined();
          expect(state.tokens.at(-1)).toBe('fresh-token');
          expect(
            vi.mocked(mockDialClient.client.sendChatCompletionRequest),
          ).toHaveBeenCalledOnce();
          /* The upstream request keeps the start token. */
          expect(
            JSON.stringify(
              vi.mocked(mockDialClient.client.sendChatCompletionRequest).mock
                .calls[0],
            ),
          ).toContain('Bearer start-token');
        });

        it('retries a credentials-rejected terminal write once with a token offered meanwhile', async () => {
          const outcomes = vi.spyOn(foregroundGenerationOutcomesTotal, 'add');
          const state = installCoreStorage({
            ...TEST_CONVERSATION,
            messages: [],
          });
          const { credentialsService, credentials } = sessionCredentials();
          mockRelay(() => {
            state.rejectedTokens.add('start-token');
            state.onReject = () =>
              credentialsService.offer(
                `c:${SID}`,
                'fresh-token',
                nowSeconds() + 300,
              );
          });
          const res = makeMockRes();

          await runWith(credentials, res);

          expect(lastMessage(state)).toMatchObject({ content: 'Hello' });
          expect(res.getWritten()).not.toContain('conversation_save_failed');
          expect(outcomes).toHaveBeenCalledWith(1, {
            outcome: ForegroundGenerationOutcome.TerminalCredentialsRetried,
          });
          outcomes.mockRestore();
        });

        it('makes no second attempt when no fresher token is known', async () => {
          const state = installCoreStorage({
            ...TEST_CONVERSATION,
            messages: [],
          });
          const { credentials } = sessionCredentials();
          let callsBeforeTerminal = 0;
          mockRelay(() => {
            state.rejectedTokens.add('start-token');
            callsBeforeTerminal = state.tokens.length;
          });
          const res = makeMockRes();

          await runWith(credentials, res);

          expect(state.tokens.slice(callsBeforeTerminal)).toEqual([
            'start-token',
          ]);
          expect(res.getWritten()).toContain('conversation_save_failed');
          expect(res.getWritten()).toContain('"status":401');
        });

        it('never retries a terminal write that failed for another reason', async () => {
          const state = installCoreStorage({
            ...TEST_CONVERSATION,
            messages: [],
          });
          const { credentialsService, credentials } = sessionCredentials();
          let callsBeforeTerminal = 0;
          mockRelay(() => {
            credentialsService.offer(
              `c:${SID}`,
              'fresh-token',
              nowSeconds() + 300,
            );
            state.failNextSave = 503;
            callsBeforeTerminal = state.tokens.length;
          });
          const res = makeMockRes();

          await runWith(credentials, res);

          expect(state.tokens.slice(callsBeforeTerminal)).toEqual([
            'fresh-token',
            'fresh-token',
          ]);
          expect(res.getWritten()).toContain('"status":502');
        });

        it('defers a still-rejected terminal write and stores it with the next fresh token', async () => {
          const state = installCoreStorage({
            ...TEST_CONVERSATION,
            messages: [],
          });
          const { credentialsService, credentials } = sessionCredentials();
          mockRelay(() => state.rejectedTokens.add('start-token'));
          const res = makeMockRes();

          await runWith(credentials, res);

          expect(res.getWritten()).toContain('"status":401');
          expect(
            mockGenerationService.persistenceFailed,
          ).toHaveBeenCalledOnce();
          expect(lastMessage(state)?.foregroundGeneration).toBeDefined();

          /* The responder's own handle ends with the request; the deferred write holds its own. */
          credentials.release();
          credentialsService.offer(
            `c:${SID}`,
            'fresh-token',
            nowSeconds() + 300,
          );

          await vi.waitFor(() =>
            expect(lastMessage(state)).toMatchObject({ content: 'Hello' }),
          );
          expect(lastMessage(state)?.foregroundGeneration).toBeUndefined();
          expect(state.tokens.at(-1)).toBe('fresh-token');
        });

        it('does not defer the rejected terminal write of a header-token generation', async () => {
          const outcomes = vi.spyOn(foregroundGenerationOutcomesTotal, 'add');
          const state = installCoreStorage({
            ...TEST_CONVERSATION,
            messages: [],
          });
          mockRelay(() => state.rejectedTokens.add('start-token'));
          const res = makeMockRes();

          await runWith(staticCredentials('start-token'), res);

          expect(res.getWritten()).toContain('"status":401');
          expect(outcomes).not.toHaveBeenCalledWith(1, {
            outcome: ForegroundGenerationOutcome.TerminalDeferred,
          });
          outcomes.mockRestore();
        });

        it('honours a stored Stop after the start token expired', async () => {
          vi.useFakeTimers();
          const state = installCoreStorage({
            ...TEST_CONVERSATION,
            messages: [],
          });
          const { credentialsService, credentials } = sessionCredentials();
          const release = mockHeldRelay();
          const outcome = runWith(credentials);
          await vi.waitFor(() =>
            expect(
              mockDialClient.client.sendChatCompletionRequest,
            ).toHaveBeenCalled(),
          );
          state.rejectedTokens.add('start-token');
          const message = lastMessage(state) as {
            foregroundGeneration: Record<string, unknown>;
          };
          message.foregroundGeneration.stopRequestedAt = Date.now();
          state.version += 1;

          await vi.advanceTimersByTimeAsync(FOREGROUND_REREAD_INTERVAL_MS);
          expect(mockGenerationService.requestUserStop).not.toHaveBeenCalled();

          credentialsService.offer(
            `c:${SID}`,
            'fresh-token',
            nowSeconds() + 300,
          );
          await vi.advanceTimersByTimeAsync(FOREGROUND_REREAD_INTERVAL_MS);

          expect(mockGenerationService.requestUserStop).toHaveBeenCalledOnce();
          release();
          await outcome;
        });
      });
    });

    describe('stopForegroundGeneration', () => {
      const stop = () =>
        service.stopForegroundGeneration(
          PATH,
          'test-token',
          'test-bucket',
          OTHER_GEN,
        );

      it('stores the Stop on a live marker and shortens its expiry', async () => {
        const state = installCoreStorage({
          ...TEST_CONVERSATION,
          messages: [question, markedAnswer(OTHER_GEN, Date.now() + 3_600_000)],
        });

        expect(await stop()).toBe(ForegroundStopResult.Stored);

        const marker = lastMessage(state)?.foregroundGeneration as {
          stopRequestedAt?: number;
          expiresAt: number;
        };
        expect(marker.stopRequestedAt).toBeTypeOf('number');
        expect(marker.expiresAt).toBeLessThanOrEqual(
          (marker.stopRequestedAt as number) +
            buildForegroundStopReleaseMs(
              DEFAULT_GENERATION_FINALIZE_TIMEOUT_MS,
            ),
        );
      });

      it('accepts a repeated Stop without writing again', async () => {
        installCoreStorage({
          ...TEST_CONVERSATION,
          messages: [
            question,
            {
              ...markedAnswer(OTHER_GEN, Date.now() + 60_000),
              foregroundGeneration: {
                generationId: OTHER_GEN,
                startedAt: NOW,
                expiresAt: Date.now() + 60_000,
                stopRequestedAt: Date.now(),
              },
            },
          ],
        });

        expect(await stop()).toBe(ForegroundStopResult.AlreadyRequested);
        expect(mockDialClient.client.saveConversation).not.toHaveBeenCalled();
      });

      it('finds nothing to stop without a live marker carrying the id', async () => {
        installCoreStorage({
          ...TEST_CONVERSATION,
          messages: [question, markedAnswer(OTHER_GEN, NOW - 1)],
        });

        expect(await stop()).toBe(ForegroundStopResult.NotFound);
        expect(mockDialClient.client.saveConversation).not.toHaveBeenCalled();
      });

      it('discloses nothing when the caller may not read the conversation', async () => {
        vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
          error: { message: 'Forbidden' },
          response: new Response(null, { status: 403 }),
        } as never);

        expect(await stop()).toBe(ForegroundStopResult.NotFound);
      });

      it('reports a failure when the Stop cannot be stored', async () => {
        installCoreStorage({
          ...TEST_CONVERSATION,
          messages: [question, markedAnswer(OTHER_GEN, Date.now() + 60_000)],
        });
        vi.mocked(mockDialClient.client.saveConversation).mockResolvedValue({
          error: { message: 'Core down' },
          response: new Response(null, { status: 500 }),
        } as never);

        expect(await stop()).toBe(ForegroundStopResult.Failed);
      });
    });

    describe('stopForegroundGeneration logging', () => {
      const stop = () =>
        service.stopForegroundGeneration(
          PATH,
          'test-token',
          'test-bucket',
          OTHER_GEN,
        );

      it('logs the status and error name when the Stop write throws, never the token or a message', async () => {
        installCoreStorage({
          ...TEST_CONVERSATION,
          messages: [question, markedAnswer(OTHER_GEN, Date.now() + 60_000)],
        });
        vi.mocked(mockDialClient.client.saveConversation).mockResolvedValue({
          error: { message: 'secret upstream text' },
          response: new Response(null, { status: 500 }),
        } as never);
        const warnSpy = vi.spyOn(Logger.prototype, 'warn').mockClear();

        expect(await stop()).toBe(ForegroundStopResult.Failed);

        const lines = warnSpy.mock.calls.map(([message]) => String(message));
        const line = lines.find((message) =>
          message.startsWith('Foreground Stop not stored'),
        );
        expect(line).toContain(`generationId: ${OTHER_GEN}`);
        expect(line).toContain('result: failed');
        expect(line).toMatch(/status: \d+|status: none/);
        expect(line).not.toContain('test-token');
        expect(line).not.toContain('secret upstream text');
      });

      it('stays silent for a plain not_found, the normal answer for a local generation', async () => {
        installCoreStorage({
          ...TEST_CONVERSATION,
          messages: [question, markedAnswer(OTHER_GEN, NOW - 1)],
        });
        const warnSpy = vi.spyOn(Logger.prototype, 'warn').mockClear();

        expect(await stop()).toBe(ForegroundStopResult.NotFound);

        expect(
          warnSpy.mock.calls.some(([message]) =>
            String(message).startsWith('Foreground Stop not stored'),
          ),
        ).toBe(false);
      });

      it('stays silent when the Stop is stored', async () => {
        installCoreStorage({
          ...TEST_CONVERSATION,
          messages: [question, markedAnswer(OTHER_GEN, Date.now() + 60_000)],
        });
        const warnSpy = vi.spyOn(Logger.prototype, 'warn').mockClear();

        expect(await stop()).toBe(ForegroundStopResult.Stored);

        expect(
          warnSpy.mock.calls.some(([message]) =>
            String(message).startsWith('Foreground Stop not stored'),
          ),
        ).toBe(false);
      });
    });

    it('makes no release write when a refused start stored nothing', async () => {
      installCoreStorage({
        ...TEST_CONVERSATION,
        messages: [question, markedAnswer(OTHER_GEN, NOW + 60_000)],
      });
      mockRelay();

      await run();

      expect(mockDialClient.client.saveConversation).not.toHaveBeenCalled();
    });
  });
});
