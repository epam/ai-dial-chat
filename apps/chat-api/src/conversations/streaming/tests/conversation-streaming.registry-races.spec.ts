import {
  BadGatewayException,
  ConflictException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { afterEach, describe, expect, it, beforeEach, vi } from 'vitest';
import type { FeatureFlagsService } from '../../../app-config/feature-flags/feature-flags.service';
import { FeatureKey } from '../../../app-config/feature-flags/feature-key.enum';
import type { DeploymentsService } from '../../../deployments/deployments.service';
import { DeploymentItemType } from '../../../deployments/dto/deployment-item.dto';
import type { DialClientService } from '../../../dial/dial-client.service';
import { ConversationMessageRole } from '../../dto/conversation-message.dto';
import { CompletionMode } from '../../dto/send-completion.dto';
import { BackgroundGenerationService } from '../../generation/background-generation.service';
import { ChatCompletionsAdapter } from '../../generation/chat-completions.adapter';
import { ConversationGenerationService } from '../../generation/conversation-generation.service';
import { CoreResponsesClient } from '../../generation/core-responses.client';
import { GenerationApiSelector } from '../../generation/generation-api-selector.service';
import { generationCapabilityResolutionTotal } from '../../generation/generation-metrics';
import { ResponsesAdapter } from '../../generation/responses.adapter';
import { ConversationPersistenceService } from '../../persistence/conversation-persistence.service';
import { ConversationStreamingService } from '../conversation-streaming.service';
import { ForegroundDeferredWrites } from '../foreground-deferred-writes';
import {
  createRunStreamCompletion,
  TEST_CONVERSATION,
  makeMockRes,
  textToStream,
  setupStreamingService,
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
  let mockDeploymentsService: DeploymentsService;
  let mockFeatureFlagsService: FeatureFlagsService;
  let persistenceService: ConversationPersistenceService;

  const runStreamCompletion = createRunStreamCompletion(() => service);

  beforeEach(() => {
    ({
      service,
      mockDialClient,
      mockDeploymentsService,
      mockFeatureFlagsService,
      persistenceService,
    } = setupStreamingService());
  });

  /*
   * Cross-layer coverage against the real `ConversationGenerationService`
   * rather than the mock — the only way to show that a stale cancellation
   * mid-write, and a never-settling terminal write, behave per
   * `generation-registry` end-to-end through `streamCompletion`.
   */
  describe('streamCompletion — cross-layer races against the real registry', () => {
    let realGenerationService: ConversationGenerationService;

    const useRealRegistry = (
      config: Record<string, number> = {},
    ): ConversationGenerationService => {
      const configService = {
        get: (key: string) =>
          config[key] ??
          (key === 'GENERATION_FINALIZE_TIMEOUT_MS' ? 5000 : undefined),
      } as never;
      realGenerationService = new ConversationGenerationService(configService);
      service = new ConversationStreamingService(
        mockDialClient,
        realGenerationService,
        persistenceService,
        mockDeploymentsService,
        new ResponsesAdapter(mockDialClient),
        new ChatCompletionsAdapter(mockDialClient),
        new GenerationApiSelector(
          mockDeploymentsService,
          mockFeatureFlagsService,
        ),
        new BackgroundGenerationService(
          persistenceService,
          new ResponsesAdapter(mockDialClient),
          new CoreResponsesClient(mockDialClient),
          realGenerationService,
        ),
        configService,
        new ForegroundDeferredWrites(persistenceService),
      );
      return realGenerationService;
    };

    beforeEach(() => {
      useRealRegistry();
    });

    afterEach(() => {
      realGenerationService.onModuleDestroy();
    });

    it('a stale-cancelled worker still performs its own terminal save and releases the entry, never orphaning it', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: TEST_CONVERSATION,
      } as never);
      const saveConversationSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);
      vi.spyOn(
        mockDialClient.client,
        'sendChatCompletionRequest',
      ).mockResolvedValue({
        response: new Response(
          textToStream([
            'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n',
            'data: [DONE]\n\n',
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        ),
      } as never);

      const res = makeMockRes();
      await runStreamCompletion(
        'gpt-4o__Test__11111111-1111-1111-1111-111111111111',
        'test-token',
        'test-bucket',
        'test-gen-id',
        CompletionMode.Append,
        'Hello',
        undefined,
        'gpt-4o',
        undefined,
        'test-session-id',
        res as never,
      );

      expect(saveConversationSpy).toHaveBeenCalledTimes(2);
      /* The key is released — a later request for the same owner+path is admitted. */
      expect(() =>
        realGenerationService.register(
          'test-session-id',
          'gpt-4o__Test__11111111-1111-1111-1111-111111111111',
          'another-gen-id',
        ),
      ).not.toThrow();
    });

    it('releases subscribers while retaining ownership when the terminal write never settles', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: TEST_CONVERSATION,
      } as never);
      vi.spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValueOnce({ data: {} } as never) // start-state write
        .mockImplementationOnce(() => new Promise(() => undefined)); // terminal write never settles
      vi.spyOn(
        mockDialClient.client,
        'sendChatCompletionRequest',
      ).mockResolvedValue({
        response: new Response(
          textToStream([
            'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n',
            'data: [DONE]\n\n',
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        ),
      } as never);

      const res = makeMockRes();
      vi.useFakeTimers();
      try {
        /*
         * Deliberately not awaited: the terminal write never settles, so
         * `streamCompletion`'s own generator never returns either — this
         * test asserts the registry's bounded release, not that the bound
         * makes the generator finish.
         */
        void runStreamCompletion(
          'gpt-4o__Test__11111111-1111-1111-1111-111111111111',
          'test-token',
          'test-bucket',
          'test-gen-id',
          CompletionMode.Append,
          'Hello',
          undefined,
          'gpt-4o',
          undefined,
          'test-session-id',
          res as never,
        );
        await vi.waitFor(() => expect(res.write).toHaveBeenCalled(), {
          timeout: 1000,
        });
        await vi.advanceTimersByTimeAsync(5000);
      } finally {
        vi.useRealTimers();
      }

      /*
       * Ownership is retained (not this test's claim that the bound
       * cancelled the remote write — it never resolves): a later request for
       * the same owner+path is still rejected.
       */
      expect(() =>
        realGenerationService.register(
          'test-session-id',
          'gpt-4o__Test__11111111-1111-1111-1111-111111111111',
          'another-gen-id',
        ),
      ).toThrow();
    });

    const PREPARING_PATH = 'gpt-4o__Test__11111111-1111-1111-1111-111111111111';

    const createDeferred = <T>() => {
      let resolve!: (value: T) => void;
      let reject!: (reason: unknown) => void;
      const promise = new Promise<T>((onResolve, onReject) => {
        resolve = onResolve;
        reject = onReject;
      });
      return { promise, resolve, reject };
    };

    /* Only the preparation read is held; the reads behind each save resolve at once. */
    const deferConversationRead = () => {
      const read = createDeferred<unknown>();
      vi.spyOn(mockDialClient.client, 'getConversation')
        .mockResolvedValue({ data: TEST_CONVERSATION } as never)
        .mockImplementationOnce(() => read.promise as never);
      return read;
    };

    const mockCompletedRelay = () =>
      vi
        .spyOn(mockDialClient.client, 'sendChatCompletionRequest')
        .mockResolvedValue({
          response: new Response(
            textToStream([
              'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n',
              'data: [DONE]\n\n',
            ]),
            {
              status: 200,
              headers: { 'Content-Type': 'text/event-stream' },
            },
          ),
        } as never);

    const mockSaves = () =>
      vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);

    const savedMessages = (
      saveSpy: ReturnType<typeof mockSaves>,
      callIndex: number,
    ) =>
      (
        saveSpy.mock.calls[callIndex]?.[2] as unknown as {
          body: { messages: Record<string, unknown>[] };
        }
      ).body.messages;

    const startPreparingStream = (res: ReturnType<typeof makeMockRes>) =>
      runStreamCompletion(
        PREPARING_PATH,
        'test-token',
        'test-bucket',
        'test-gen-id',
        CompletionMode.Append,
        'Hello',
        undefined,
        'gpt-4o',
        undefined,
        'test-session-id',
        res as never,
      );

    describe('while preparation is pending', () => {
      it('persists a stopped partial without calling the model when a user Stop arrives before the conversation read resolves', async () => {
        const read = deferConversationRead();
        const saveSpy = mockSaves();
        const sendSpy = mockCompletedRelay();
        const res = makeMockRes();

        const run = startPreparingStream(res);
        await vi.waitFor(() =>
          expect(mockDialClient.client.getConversation).toHaveBeenCalled(),
        );
        expect(
          realGenerationService.abort(
            'test-session-id',
            PREPARING_PATH,
            'test-gen-id',
          ),
        ).toBe(true);
        read.resolve({ data: TEST_CONVERSATION });
        await run;

        expect(saveSpy).toHaveBeenCalledTimes(2);
        const terminalMessage = savedMessages(saveSpy, 1).at(-1);
        expect(terminalMessage?.wasStoppedByUser).toBe(true);
        expect(terminalMessage?.streamErrorMessage).toBeUndefined();
        expect(res.flushHeaders).toHaveBeenCalledOnce();
        expect(sendSpy).not.toHaveBeenCalled();
        expect(() =>
          realGenerationService.register(
            'test-session-id',
            PREPARING_PATH,
            'another-gen-id',
          ),
        ).not.toThrow();
      });

      it('persists a non-user abort without calling the model when the maximum duration elapses before the conversation read resolves', async () => {
        realGenerationService.onModuleDestroy();
        useRealRegistry({ MAX_GENERATION_DURATION_MS: 1000 });
        const read = deferConversationRead();
        const saveSpy = mockSaves();
        const sendSpy = mockCompletedRelay();
        const res = makeMockRes();

        vi.useFakeTimers();
        try {
          const run = startPreparingStream(res);
          await vi.advanceTimersByTimeAsync(1000);
          expect(mockDialClient.client.getConversation).toHaveBeenCalled();
          read.resolve({ data: TEST_CONVERSATION });
          await run;
        } finally {
          vi.useRealTimers();
        }

        expect(saveSpy).toHaveBeenCalledTimes(2);
        const terminalMessage = savedMessages(saveSpy, 1).at(-1);
        expect(terminalMessage?.streamErrorMessage).toBe('');
        expect(terminalMessage?.wasStoppedByUser).toBeUndefined();
        expect(sendSpy).not.toHaveBeenCalled();
      });

      it('makes no Responses request for a Responses-API generation stopped during preparation', async () => {
        vi.mocked(mockFeatureFlagsService.isEnabled).mockImplementation(
          async (key) => key === FeatureKey.ResponsesApiEnabled,
        );
        vi.mocked(
          mockDeploymentsService.getDeploymentDetails,
        ).mockResolvedValue({
          id: 'gpt-4o',
          type: DeploymentItemType.Model,
          modelDetails: { features: { responsesApi: true } },
        });
        const read = deferConversationRead();
        const saveSpy = mockSaves();
        const createResponseSpy = vi.spyOn(
          mockDialClient.client,
          'createResponse',
        );
        const res = makeMockRes();

        const run = startPreparingStream(res);
        await vi.waitFor(() =>
          expect(mockDialClient.client.getConversation).toHaveBeenCalled(),
        );
        realGenerationService.abort(
          'test-session-id',
          PREPARING_PATH,
          'test-gen-id',
        );
        read.resolve({ data: TEST_CONVERSATION });
        await run;

        expect(createResponseSpy).not.toHaveBeenCalled();
        expect(savedMessages(saveSpy, 1).at(-1)?.wasStoppedByUser).toBe(true);
      });

      it('keeps the entry owned and attachable with the placeholder snapshot', async () => {
        const read = deferConversationRead();
        mockSaves();
        mockCompletedRelay();
        const res = makeMockRes();

        const run = startPreparingStream(res);
        await vi.waitFor(() =>
          expect(mockDialClient.client.getConversation).toHaveBeenCalled(),
        );

        expect(() =>
          realGenerationService.register(
            'test-session-id',
            PREPARING_PATH,
            'another-gen-id',
          ),
        ).toThrow(ConflictException);
        const attachment = realGenerationService.attach(
          'test-session-id',
          PREPARING_PATH,
        );
        expect(attachment?.generationId).toBe('test-gen-id');
        expect(attachment?.assembledMessage).toMatchObject({
          role: ConversationMessageRole.Assistant,
          content: '',
        });

        read.resolve({ data: TEST_CONVERSATION });
        await run;
      });

      it('makes no further write or request after shutdown releases the entry during the conversation read', async () => {
        const read = deferConversationRead();
        const saveSpy = mockSaves();
        const sendSpy = mockCompletedRelay();
        const res = makeMockRes();

        const run = startPreparingStream(res);
        await vi.waitFor(() =>
          expect(mockDialClient.client.getConversation).toHaveBeenCalled(),
        );
        realGenerationService.onModuleDestroy();
        read.resolve({ data: TEST_CONVERSATION });

        await expect(run).rejects.toBeInstanceOf(ServiceUnavailableException);
        expect(saveSpy).not.toHaveBeenCalled();
        expect(sendSpy).not.toHaveBeenCalled();
        expect(res.flushHeaders).not.toHaveBeenCalled();
      });

      it('rethrows the step error when the conversation read rejects after shutdown releases the entry', async () => {
        const read = deferConversationRead();
        const saveSpy = mockSaves();
        const sendSpy = mockCompletedRelay();
        const res = makeMockRes();

        const run = startPreparingStream(res);
        await vi.waitFor(() =>
          expect(mockDialClient.client.getConversation).toHaveBeenCalled(),
        );
        realGenerationService.onModuleDestroy();
        read.reject({ error: { status: 400 } });

        await expect(run).rejects.toBeInstanceOf(BadGatewayException);
        expect(saveSpy).not.toHaveBeenCalled();
        expect(sendSpy).not.toHaveBeenCalled();
        expect(res.flushHeaders).not.toHaveBeenCalled();
      });

      it('makes no upstream request when the start-state save rejects after shutdown releases the entry', async () => {
        vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
          data: TEST_CONVERSATION,
        } as never);
        const save = createDeferred<unknown>();
        const saveSpy = vi
          .spyOn(mockDialClient.client, 'saveConversation')
          .mockResolvedValue({ data: {} } as never)
          .mockImplementationOnce(() => save.promise as never);
        const sendSpy = mockCompletedRelay();
        const res = makeMockRes();

        const run = startPreparingStream(res);
        await vi.waitFor(() => expect(saveSpy).toHaveBeenCalled());
        realGenerationService.onModuleDestroy();
        save.reject(new Error('Core down'));

        await expect(run).rejects.not.toBeInstanceOf(
          ServiceUnavailableException,
        );
        expect(saveSpy).toHaveBeenCalledOnce();
        expect(sendSpy).not.toHaveBeenCalled();
        expect(res.flushHeaders).not.toHaveBeenCalled();
      });

      it('releases the stored marker when shutdown interrupts right after the start-state save', async () => {
        vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
          data: TEST_CONVERSATION,
        } as never);
        const save = createDeferred<unknown>();
        const saveSpy = vi
          .spyOn(mockDialClient.client, 'saveConversation')
          .mockResolvedValue({ data: {} } as never)
          .mockImplementationOnce(() => save.promise as never);
        const sendSpy = mockCompletedRelay();
        const res = makeMockRes();

        const run = startPreparingStream(res);
        await vi.waitFor(() => expect(saveSpy).toHaveBeenCalled());
        void realGenerationService.onModuleDestroy();
        save.resolve({ data: {} });

        await expect(run).rejects.toBeInstanceOf(ServiceUnavailableException);
        expect(saveSpy).toHaveBeenCalledTimes(2);
        expect(
          savedMessages(saveSpy, 0).at(-1)?.foregroundGeneration,
        ).toBeDefined();
        const released = savedMessages(saveSpy, 1).at(-1);
        expect(released).not.toHaveProperty('foregroundGeneration');
        expect(released?.streamErrorMessage).toBe('');
        expect(sendSpy).not.toHaveBeenCalled();
        expect(res.flushHeaders).not.toHaveBeenCalled();
        expect(
          realGenerationService.getStatus('test-session-id', PREPARING_PATH),
        ).toBeUndefined();
      });

      it('persists a stopped partial without calling the model when a user Stop lands in the shutdown flush window', async () => {
        const read = deferConversationRead();
        const saveSpy = mockSaves();
        const sendSpy = mockCompletedRelay();
        const res = makeMockRes();

        const run = startPreparingStream(res);
        await vi.waitFor(() =>
          expect(mockDialClient.client.getConversation).toHaveBeenCalled(),
        );
        const destroyed = realGenerationService.onModuleDestroy();
        expect(
          realGenerationService.abort(
            'test-session-id',
            PREPARING_PATH,
            'test-gen-id',
          ),
        ).toBe(true);
        read.resolve({ data: TEST_CONVERSATION });
        await run;
        await destroyed;

        expect(saveSpy).toHaveBeenCalledTimes(2);
        const terminalMessage = savedMessages(saveSpy, 1).at(-1);
        expect(terminalMessage?.wasStoppedByUser).toBe(true);
        expect(terminalMessage?.streamErrorMessage).toBeUndefined();
        expect(sendSpy).not.toHaveBeenCalled();
      });
    });

    describe('while the model streams during the shutdown flush window', () => {
      /* A model response that stays open, so only an abort ends the relay. */
      const mockOpenRelay = () =>
        vi
          .spyOn(mockDialClient.client, 'sendChatCompletionRequest')
          .mockResolvedValue({
            response: new Response(
              new ReadableStream<Uint8Array>({
                start(controller) {
                  controller.enqueue(
                    new TextEncoder().encode(
                      'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n',
                    ),
                  );
                },
              }),
              {
                status: 200,
                headers: { 'Content-Type': 'text/event-stream' },
              },
            ),
          } as never);

      it.each([
        ['without a Stop', false, { streamErrorMessage: '' }],
        ['with a user Stop', true, { wasStoppedByUser: true }],
      ])(
        'persists the interrupted answer %s',
        async (_label, isStopped, expected) => {
          vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
            data: TEST_CONVERSATION,
          } as never);
          const saveSpy = mockSaves();
          mockOpenRelay();
          const res = makeMockRes();

          const run = startPreparingStream(res);
          await vi.waitFor(() => expect(res.write).toHaveBeenCalled());
          const destroyed = realGenerationService.onModuleDestroy();
          if (isStopped) {
            expect(
              realGenerationService.abort(
                'test-session-id',
                PREPARING_PATH,
                'test-gen-id',
              ),
            ).toBe(true);
          }
          await run;
          await destroyed;

          expect(saveSpy).toHaveBeenCalledTimes(2);
          const terminalMessage = savedMessages(saveSpy, 1).at(-1);
          expect(terminalMessage).toMatchObject({
            content: 'Hel',
            ...expected,
          });
          expect(terminalMessage).not.toHaveProperty(
            isStopped ? 'streamErrorMessage' : 'wasStoppedByUser',
          );
        },
      );
    });

    describe('bounded preparation', () => {
      const PREPARATION_TIMEOUT_MS = 1000;

      beforeEach(() => {
        realGenerationService.onModuleDestroy();
        useRealRegistry({
          GENERATION_PREPARATION_TIMEOUT_MS: PREPARATION_TIMEOUT_MS,
        });
        vi.useFakeTimers();
      });

      afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
      });

      /* Starts a completion whose rejection is captured rather than thrown. */
      const startCapturing = (res: ReturnType<typeof makeMockRes>) =>
        startPreparingStream(res).then(
          () => undefined,
          (err: unknown) => err,
        );

      it('abandons a stalled conversation read with a 503 before the stream opens', async () => {
        deferConversationRead();
        const saveSpy = mockSaves();
        const sendSpy = mockCompletedRelay();
        const res = makeMockRes();

        const outcome = startCapturing(res);
        await vi.advanceTimersByTimeAsync(PREPARATION_TIMEOUT_MS);
        const err = await outcome;

        expect(err).toBeInstanceOf(ServiceUnavailableException);
        expect((err as ServiceUnavailableException).message).toBe(
          'Generation preparation timed out',
        );
        expect(res.flushHeaders).not.toHaveBeenCalled();
        expect(saveSpy).not.toHaveBeenCalled();
        expect(sendSpy).not.toHaveBeenCalled();
      });

      it('releases an attach subscriber with an error terminal event at the deadline', async () => {
        deferConversationRead();
        mockSaves();
        mockCompletedRelay();
        const res = makeMockRes();

        const outcome = startCapturing(res);
        await vi.advanceTimersByTimeAsync(PREPARATION_TIMEOUT_MS / 2);
        const attachment = realGenerationService.attach(
          'test-session-id',
          PREPARING_PATH,
        )!;
        const onTerminal = vi.fn();
        attachment.emitter.on('terminal', onTerminal);
        await vi.advanceTimersByTimeAsync(PREPARATION_TIMEOUT_MS / 2);
        await outcome;

        expect(onTerminal).toHaveBeenCalledOnce();
        expect(onTerminal).toHaveBeenCalledWith({ type: 'error' });
        expect(attachment.emitter.eventNames()).toEqual([]);
        expect(
          realGenerationService.attach('test-session-id', PREPARING_PATH),
        ).toBeUndefined();
      });

      it('makes no start-state save and no upstream request when the abandoned read later resolves', async () => {
        const read = deferConversationRead();
        const saveSpy = mockSaves();
        const sendSpy = mockCompletedRelay();
        const res = makeMockRes();

        const outcome = startCapturing(res);
        await vi.advanceTimersByTimeAsync(PREPARATION_TIMEOUT_MS);
        await outcome;
        read.resolve({ data: TEST_CONVERSATION });
        await vi.advanceTimersByTimeAsync(0);

        expect(saveSpy).not.toHaveBeenCalled();
        expect(sendSpy).not.toHaveBeenCalled();
        expect(res.flushHeaders).not.toHaveBeenCalled();
      });

      it('keeps the key until the abandoned read settles, then admits a new generation', async () => {
        const read = deferConversationRead();
        mockSaves();
        mockCompletedRelay();
        const res = makeMockRes();

        const outcome = startCapturing(res);
        await vi.advanceTimersByTimeAsync(PREPARATION_TIMEOUT_MS);
        await outcome;

        expect(() =>
          realGenerationService.register(
            'test-session-id',
            PREPARING_PATH,
            'another-gen-id',
          ),
        ).toThrow(ConflictException);
        expect(
          realGenerationService.abort(
            'test-session-id',
            PREPARING_PATH,
            'test-gen-id',
          ),
        ).toBe(false);

        read.resolve({ data: TEST_CONVERSATION });
        await vi.advanceTimersByTimeAsync(0);

        const lease = realGenerationService.register(
          'test-session-id',
          PREPARING_PATH,
          'another-gen-id',
        );
        await vi.advanceTimersByTimeAsync(0);
        /* The old lease's single settlement already ran and cannot reach the new entry. */
        expect(realGenerationService.getCancellation(lease)).toEqual({
          requested: false,
        });
        expect(
          realGenerationService.attach('test-session-id', PREPARING_PATH)
            ?.generationId,
        ).toBe('another-gen-id');
      });

      it('observes a late read rejection and releases the key once', async () => {
        const warn = vi
          .spyOn(Logger.prototype, 'warn')
          .mockImplementation(() => undefined);
        const read = deferConversationRead();
        mockSaves();
        mockCompletedRelay();
        const res = makeMockRes();

        const outcome = startCapturing(res);
        await vi.advanceTimersByTimeAsync(PREPARATION_TIMEOUT_MS);
        await outcome;
        read.reject(new Error('late Core failure'));
        await vi.advanceTimersByTimeAsync(0);

        expect(warn).toHaveBeenCalledWith(
          'Abandoned preparation step failed: conversation_read: BadGatewayException: Unexpected response from DIAL Core [status=502]',
        );
        expect(
          warn.mock.calls.flat().every((arg) => typeof arg === 'string'),
        ).toBe(true);
        expect(() =>
          realGenerationService.register(
            'test-session-id',
            PREPARING_PATH,
            'another-gen-id',
          ),
        ).not.toThrow();
      });

      it('proceeds unchanged and clears its timer when the read resolves before the deadline', async () => {
        const read = deferConversationRead();
        const saveSpy = mockSaves();
        mockCompletedRelay();
        const res = makeMockRes();

        const run = startPreparingStream(res);
        await vi.advanceTimersByTimeAsync(PREPARATION_TIMEOUT_MS / 2);
        read.resolve({ data: TEST_CONVERSATION });
        await run;

        expect(saveSpy).toHaveBeenCalledTimes(2);
        expect(res.flushHeaders).toHaveBeenCalledOnce();
        expect(vi.getTimerCount()).toBe(0);
      });

      it('arms one preparation timer, adds no abort-signal listener, and leaves no timer after settlement', async () => {
        const addEventListener = vi.spyOn(
          AbortSignal.prototype,
          'addEventListener',
        );
        const read = deferConversationRead();
        mockSaves();
        mockCompletedRelay();
        const res = makeMockRes();

        const outcome = startCapturing(res);
        await vi.advanceTimersByTimeAsync(PREPARATION_TIMEOUT_MS / 2);
        /* The max-duration timer and the preparation timer. */
        expect(vi.getTimerCount()).toBe(2);
        await vi.advanceTimersByTimeAsync(PREPARATION_TIMEOUT_MS / 2);
        await outcome;
        read.resolve({ data: TEST_CONVERSATION });
        await vi.advanceTimersByTimeAsync(0);

        expect(vi.getTimerCount()).toBe(0);
        expect(addEventListener).not.toHaveBeenCalled();
      });

      it('abandons a stalled hidden-model check before the deployment is resolved, without counting a capability resolution', async () => {
        const addSpy = vi.spyOn(generationCapabilityResolutionTotal, 'add');
        vi.mocked(mockDeploymentsService.resolveDeploymentItem).mockReturnValue(
          new Promise(() => undefined),
        );
        const saveSpy = mockSaves();
        const res = makeMockRes();

        const outcome = startCapturing(res);
        await vi.advanceTimersByTimeAsync(PREPARATION_TIMEOUT_MS);

        expect(await outcome).toBeInstanceOf(ServiceUnavailableException);
        expect(addSpy).not.toHaveBeenCalled();
        expect(
          mockDeploymentsService.getDeploymentDetails,
        ).not.toHaveBeenCalled();
        expect(saveSpy).not.toHaveBeenCalled();
        expect(() =>
          realGenerationService.register(
            'test-session-id',
            PREPARING_PATH,
            'another-gen-id',
          ),
        ).toThrow(ConflictException);
      });

      it('abandons a stalled capability resolution, still counts it as failed, and releases the key once it settles', async () => {
        const addSpy = vi.spyOn(generationCapabilityResolutionTotal, 'add');
        let resolveDetails: (value: unknown) => void = () => undefined;
        vi.mocked(mockDeploymentsService.getDeploymentDetails).mockReturnValue(
          new Promise((resolve) => {
            resolveDetails = resolve;
          }) as never,
        );
        const saveSpy = mockSaves();
        const res = makeMockRes();

        const outcome = startCapturing(res);
        await vi.advanceTimersByTimeAsync(PREPARATION_TIMEOUT_MS);

        expect(await outcome).toBeInstanceOf(ServiceUnavailableException);
        expect(addSpy).toHaveBeenCalledWith(1, { outcome: 'failed' });
        expect(mockDialClient.client.getConversation).not.toHaveBeenCalled();

        resolveDetails({
          id: 'gpt-4o',
          type: DeploymentItemType.Model,
          modelDetails: { features: { chatCompletion: true } },
        });
        await vi.advanceTimersByTimeAsync(0);

        expect(saveSpy).not.toHaveBeenCalled();
        expect(() =>
          realGenerationService.register(
            'test-session-id',
            PREPARING_PATH,
            'another-gen-id',
          ),
        ).not.toThrow();
      });

      describe('start-state save', () => {
        const deferStartStateSave = () => {
          const save = createDeferred<unknown>();
          const saveSpy = vi
            .spyOn(mockDialClient.client, 'saveConversation')
            .mockResolvedValue({ data: {} } as never)
            .mockImplementationOnce(() => save.promise as never);
          return { save, saveSpy };
        };

        beforeEach(() => {
          vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
            data: TEST_CONVERSATION,
          } as never);
        });

        it('abandons a stalled start-state save, keeps the key while the write is pending, and makes no terminal save', async () => {
          const { saveSpy } = deferStartStateSave();
          const sendSpy = mockCompletedRelay();
          const res = makeMockRes();

          const outcome = startCapturing(res);
          await vi.advanceTimersByTimeAsync(PREPARATION_TIMEOUT_MS);

          expect(await outcome).toBeInstanceOf(ServiceUnavailableException);
          expect(saveSpy).toHaveBeenCalledOnce();
          expect(sendSpy).not.toHaveBeenCalled();
          expect(res.flushHeaders).not.toHaveBeenCalled();
          expect(() =>
            realGenerationService.register(
              'test-session-id',
              PREPARING_PATH,
              'another-gen-id',
            ),
          ).toThrow(ConflictException);
        });

        it('releases the marker and then the key once a late start-state save succeeds', async () => {
          const { save, saveSpy } = deferStartStateSave();
          const sendSpy = mockCompletedRelay();
          const res = makeMockRes();

          const outcome = startCapturing(res);
          await vi.advanceTimersByTimeAsync(PREPARATION_TIMEOUT_MS);
          await outcome;
          save.resolve({ data: {} });
          await vi.advanceTimersByTimeAsync(0);

          expect(saveSpy).toHaveBeenCalledTimes(2);
          const released = (
            saveSpy.mock.calls[1][2] as unknown as {
              body: { messages: Record<string, unknown>[] };
            }
          ).body.messages.at(-1);
          expect(released).not.toHaveProperty('foregroundGeneration');
          expect(released?.streamErrorMessage).toBe('');
          expect(sendSpy).not.toHaveBeenCalled();
          expect(() =>
            realGenerationService.register(
              'test-session-id',
              PREPARING_PATH,
              'another-gen-id',
            ),
          ).not.toThrow();
        });

        it('fails before streaming and releases the key when the start-state save rejects before the deadline', async () => {
          vi.spyOn(mockDialClient.client, 'saveConversation')
            .mockResolvedValue({ data: {} } as never)
            .mockRejectedValueOnce(new Error('Core down'));
          const sendSpy = mockCompletedRelay();
          const res = makeMockRes();

          const err = await startCapturing(res);

          expect(err).toBeInstanceOf(Error);
          expect(res.flushHeaders).not.toHaveBeenCalled();
          expect(sendSpy).not.toHaveBeenCalled();
          expect(vi.getTimerCount()).toBe(0);
          expect(() =>
            realGenerationService.register(
              'test-session-id',
              PREPARING_PATH,
              'another-gen-id',
            ),
          ).not.toThrow();
        });
      });
    });
  });
});
