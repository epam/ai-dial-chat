import { describe, expect, it, beforeEach, vi } from 'vitest';
import type { DeploymentsService } from '../../../deployments/deployments.service';
import { DeploymentItemType } from '../../../deployments/dto/deployment-item.dto';
import type { DialClientService } from '../../../dial/dial-client.service';
import { CompletionMode } from '../../dto/send-completion.dto';
import { ChatCompletionsAdapter } from '../../generation/chat-completions.adapter';
import {
  ConversationGenerationService,
  GenerationCancelReason,
  type GenerationLease,
} from '../../generation/conversation-generation.service';
import { GENERATION_PERSISTENCE_ERROR } from '../../generation/persistence-error';
import { ConversationStreamingService } from '../conversation-streaming.service';
import {
  TEST_CONVERSATION,
  makeMockRes,
  makeLease,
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
  let chatCompletionsAdapter: ChatCompletionsAdapter;
  let mockDialClient: DialClientService;
  let mockGenerationService: ConversationGenerationService;
  let mockDeploymentsService: DeploymentsService;

  /*
   * Mirrors ConversationGenerationController.streamCompletion: sets SSE headers via the
   * `onReadyToStream` callback at the exact point the service is ready to
   * stream, then writes every yielded chunk to `res` — the same split of
   * responsibility the controller uses in production.
   */
  const runStreamCompletion = async (
    conversationPath: string,
    token: string,
    bucket: string,
    generationId: string,
    mode: CompletionMode,
    message: string | undefined,
    messageIndex: number | undefined,
    model: string,
    customContent: unknown,
    sessionId: string,
    res: ReturnType<typeof makeMockRes>,
    clientChannelId?: string,
    timezone?: string,
    lang?: string,
    jobTitle?: string,
  ) => {
    const stream = service.streamCompletion({
      conversationPath,
      token,
      bucket,
      generationId,
      mode,
      message,
      messageIndex,
      model,
      customContent: customContent as never,
      ownerKey: sessionId,
      onReadyToStream: () => {
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.flushHeaders();
      },
      sub: 'user1',
      clientChannelId,
      timezone,
      lang,
      jobTitle,
    });
    for await (const chunk of stream) {
      res.write(chunk);
    }
  };

  beforeEach(() => {
    ({
      service,
      chatCompletionsAdapter,
      mockDialClient,
      mockGenerationService,
      mockDeploymentsService,
    } = setupStreamingService());
  });

  describe('streamCompletion', () => {
    it('saves partial message with streamErrorMessage when DIAL Core returns non-ok response', async () => {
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
        response: new Response(null, {
          status: 400,
          statusText: 'Bad Request',
        }),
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

      // Should have saved at start (placeholder) + at error (partial with streamErrorMessage)
      expect(saveConversationSpy).toHaveBeenCalledTimes(2);
      const errorSave = saveConversationSpy.mock.calls[1][2].body as {
        messages: { streamErrorMessage?: string }[];
      };
      const assistantMsg = errorSave.messages.at(-1) as Record<string, unknown>;
      /* 400 response has no JSON body in this mock — streamErrorMessage is '' (error with no specific text) */
      expect(assistantMsg.streamErrorMessage).toBe('');
    });

    it.each([
      [
        'the SDK-parsed error',
        {
          response: new Response(null, { status: 400 }),
          error: { message: 'Invalid model\nFORGED log line\u202E' },
        },
      ],
      [
        'the JSON raw body',
        {
          response: new Response(
            JSON.stringify({ message: 'Invalid model\nFORGED log line\u202E' }),
            { status: 400 },
          ),
        },
      ],
    ])(
      'sanitizes the upstream message from %s before logging the rejection',
      async (_label, dialResult) => {
        vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
          data: TEST_CONVERSATION,
        } as never);
        vi.spyOn(mockDialClient.client, 'saveConversation').mockResolvedValue({
          data: {},
        } as never);
        vi.spyOn(
          mockDialClient.client,
          'sendChatCompletionRequest',
        ).mockResolvedValue(dialResult as never);
        const errorSpy = vi
          .spyOn(chatCompletionsAdapter['logger'], 'error')
          .mockImplementation(() => undefined);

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
          makeMockRes() as never,
        );

        expect(errorSpy).toHaveBeenCalledWith(
          'DIAL Core rejected completion request — model: gpt-4o, status: 400: Invalid modelFORGED log line',
        );
        const logged = JSON.stringify(errorSpy.mock.calls);
        expect(logged).not.toContain('\\n');
        expect(logged).not.toMatch(/[\u202A-\u202E\u2066-\u2069]/u);
      },
    );

    it('saves partial message with streamErrorMessage for an in-band DIAL error chunk (no choices)', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: TEST_CONVERSATION,
      } as never);
      const saveConversationSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);

      const encoder = new TextEncoder();
      const mockStream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'data: {"choices":[{"index":0,"finish_reason":null,"delta":{"role":"assistant"}}]}\n\n',
            ),
          );
          controller.enqueue(
            encoder.encode(
              'data: {"error":{"message":"Failed to connect to upstream server","type":"runtime_error","code":"BAD_GATEWAY","display_message":"Failed to connect to upstream server"}}\n\n',
            ),
          );
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
        },
      });
      vi.spyOn(
        mockDialClient.client,
        'sendChatCompletionRequest',
      ).mockResolvedValue({
        response: new Response(mockStream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        }),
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
      const errorSave = saveConversationSpy.mock.calls[1][2].body as {
        messages: { content?: string; streamErrorMessage?: string }[];
      };
      const assistantMsg = errorSave.messages.at(-1) as Record<string, unknown>;
      expect(assistantMsg.streamErrorMessage).toBe(
        'Failed to connect to upstream server',
      );
      expect(assistantMsg.content).toBe('');
    });

    it('persists no raw error text when the upstream stream is terminated mid-response', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: TEST_CONVERSATION,
      } as never);
      const saveConversationSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);
      const errorSpy = vi.spyOn(service['logger'], 'error');
      const terminated = new TypeError('terminated');

      const encoder = new TextEncoder();
      const mockStream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'data: {"choices":[{"index":0,"finish_reason":null,"delta":{"role":"assistant","content":"Partial"}}]}\n\n',
            ),
          );
        },
        pull(controller) {
          controller.error(terminated);
        },
      });
      vi.spyOn(
        mockDialClient.client,
        'sendChatCompletionRequest',
      ).mockResolvedValue({
        response: new Response(mockStream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        }),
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
      const errorSave = saveConversationSpy.mock.calls[1][2].body as {
        messages: { content?: string; streamErrorMessage?: string }[];
      };
      const assistantMsg = errorSave.messages.at(-1);
      expect(assistantMsg?.streamErrorMessage).toBe('');
      expect(assistantMsg?.content).toBe('Partial');
      expect(JSON.stringify(errorSave)).not.toContain('terminated');
      expect(mockGenerationService.error).toHaveBeenCalledWith(
        expect.anything(),
        '',
      );
      expect(errorSpy).toHaveBeenCalledWith(
        'DIAL Core streamCompletion failed',
        terminated,
      );
    });

    it('writes SSE chunks to res and saves conversation on completion', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: TEST_CONVERSATION,
      } as never);
      const saveConversationSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);
      const firstChunk =
        'data: {"id":"resp-1","choices":[{"delta":{"content":"Hello"}}]}\n\n';
      const doneChunk = 'data: [DONE]\n\n';
      vi.spyOn(
        mockDialClient.client,
        'sendChatCompletionRequest',
      ).mockResolvedValue({
        response: new Response(textToStream([firstChunk, doneChunk]), {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        }),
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

      // Written SSE data should contain our chunks
      const written = res.getWritten();
      expect(written).toContain('Hello');
      // Final save should include assembled content
      expect(saveConversationSpy).toHaveBeenCalledTimes(2);
      const finalSave = saveConversationSpy.mock.calls[1][2].body as {
        messages: { content?: string }[];
      };
      expect(finalSave.messages.at(-1)?.content).toBe('Hello');
    });

    it('finalizes the generation on [DONE] even when the upstream keeps the connection open', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: TEST_CONVERSATION,
      } as never);
      vi.spyOn(mockDialClient.client, 'saveConversation').mockResolvedValue({
        data: {},
      } as never);

      const encoder = new TextEncoder();
      /*
       * Stream that emits content + [DONE] but is intentionally never closed,
       * mimicking a provider that holds the SSE socket open after [DONE].
       */
      const neverClosingStream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'data: {"id":"resp-1","choices":[{"delta":{"content":"Hi"}}]}\n\n',
            ),
          );
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          // no controller.close() — would hang the old "wait for socket close" logic
        },
      });
      vi.spyOn(
        mockDialClient.client,
        'sendChatCompletionRequest',
      ).mockResolvedValue({
        response: new Response(neverClosingStream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        }),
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

      /*
       * The generation is released (complete), not left active — so a
       * subsequent request (e.g. regenerate) would not get a 409.
       */
      expect(mockGenerationService.complete).toHaveBeenCalledOnce();
      expect(mockGenerationService.error).not.toHaveBeenCalled();
    });

    it('stops and saves a pending tool-call stream without waiting for another upstream event', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: TEST_CONVERSATION,
      } as never);
      const saveConversationSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);
      const generationAbortController = new AbortController();
      const lease = makeLease(generationAbortController);
      vi.mocked(mockGenerationService.register).mockReturnValue(lease);
      vi.mocked(mockGenerationService.getCancellation).mockReturnValue({
        requested: true,
        reason: GenerationCancelReason.UserStop,
      });

      const encoder = new TextEncoder();
      const cancel = vi.fn();
      const pendingToolCallStream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'data: {"choices":[{"delta":{"custom_content":{"stages":[{"index":0,"name":"Calling tool","status":"in_progress"}]}}}]}\n\n',
            ),
          );
        },
        cancel,
      });
      vi.spyOn(
        mockDialClient.client,
        'sendChatCompletionRequest',
      ).mockResolvedValue({
        response: new Response(pendingToolCallStream, { status: 200 }),
      } as never);

      const res = makeMockRes();
      const streamPromise = runStreamCompletion(
        'gpt-4o__Test__11111111-1111-1111-1111-111111111111',
        'test-token',
        'test-bucket',
        'test-gen-id',
        CompletionMode.Append,
        'Use a tool',
        undefined,
        'gpt-4o',
        undefined,
        'test-session-id',
        res as never,
      );
      await vi.waitFor(() => expect(res.write).toHaveBeenCalled());

      generationAbortController.abort();
      await streamPromise;

      expect(cancel).toHaveBeenCalledTimes(1);
      expect(saveConversationSpy).toHaveBeenCalledTimes(2);
      const stoppedSave = saveConversationSpy.mock.calls[1][2].body as {
        messages: { wasStoppedByUser?: boolean }[];
      };
      expect(stoppedSave.messages.at(-1)?.wasStoppedByUser).toBe(true);
      expect(mockGenerationService.complete).not.toHaveBeenCalled();
      expect(mockGenerationService.error).toHaveBeenCalledWith(
        lease,
        undefined,
      );
    });

    it('finalizes as an error and releases the registry entry when the consumer is abandoned for a reason other than a relay terminal outcome (defensive backstop)', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: TEST_CONVERSATION,
      } as never);
      const saveConversationSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);
      const generationAbortController = new AbortController();
      const lease = makeLease(generationAbortController);
      vi.mocked(mockGenerationService.register).mockReturnValue(lease);

      const encoder = new TextEncoder();
      const cancel = vi.fn();
      const neverEndingStream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n',
            ),
          );
          // never close — the consumer abandons before any more data arrives
        },
        cancel,
      });
      vi.spyOn(
        mockDialClient.client,
        'sendChatCompletionRequest',
      ).mockResolvedValue({
        response: new Response(neverEndingStream, { status: 200 }),
      } as never);

      const stream = service.streamCompletion({
        conversationPath: 'gpt-4o__Test__11111111-1111-1111-1111-111111111111',
        token: 'test-token',
        bucket: 'test-bucket',
        generationId: 'test-gen-id',
        mode: CompletionMode.Append,
        message: 'Hello',
        model: 'gpt-4o',
        ownerKey: 'test-session-id',
        onReadyToStream: () => undefined,
        sub: 'user1',
      });

      /*
       * `ConversationGenerationController.streamCompletion` no longer abandons its
       * consuming loop merely because the downstream response closed (see
       * backend-owned-generation-persistence) — it keeps calling `.next()`
       * to the generator's natural end regardless of disconnect. This test
       * instead exercises the `finally` block's remaining, genuinely
       * defensive purpose: some other caller (or an unexpected failure)
       * abandons the generator before the relay reaches a terminal
       * outcome. `break` here triggers the JS runtime to call `.return()`
       * on `stream`, the same way any such abandonment would.
       */
      for await (const _chunk of stream) {
        break;
      }

      expect(generationAbortController.signal.aborted).toBe(true);
      expect(mockGenerationService.complete).not.toHaveBeenCalled();
      expect(mockGenerationService.error).toHaveBeenCalledOnce();
      expect(mockGenerationService.error).toHaveBeenCalledWith(lease, '');
      expect(saveConversationSpy).toHaveBeenCalledTimes(2);
      const partialSave = saveConversationSpy.mock.calls[1][2].body as {
        messages: { streamErrorMessage?: string }[];
      };
      expect(partialSave.messages.at(-1)?.streamErrorMessage).toBe('');
    });

    it("reaches Done and finalizes exactly once when the consumer drains to the relay's natural terminal outcome — the same unconditional-drain path the controller now uses after the downstream response has detached (e.g. a client disconnect)", async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: TEST_CONVERSATION,
      } as never);
      vi.spyOn(mockDialClient.client, 'saveConversation').mockResolvedValue({
        data: {},
      } as never);
      vi.spyOn(
        mockDialClient.client,
        'sendChatCompletionRequest',
      ).mockResolvedValue({
        response: new Response(
          textToStream([
            'data: {"id":"resp-1","choices":[{"delta":{"content":"Hello"}}]}\n\n',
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
        res,
      );

      expect(mockGenerationService.complete).toHaveBeenCalledOnce();
      expect(mockGenerationService.error).not.toHaveBeenCalled();
    });

    /*
     * `generation-registry` requires the aborted-outcome classification to
     * read cancellation state through the lease identity, never through
     * whatever entry currently occupies the owner+path key — so a
     * replacement that reused the same client generationId can never fool
     * this read. Keying the mock off lease identity (rather than always
     * answering the same way) proves the service passes the lease through,
     * not just "the current entry".
     */
    it('classifies the aborted outcome by lease identity, not by whatever occupies the registry key', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: TEST_CONVERSATION,
      } as never);
      const saveConversationSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);
      const lease = makeLease();
      vi.mocked(mockGenerationService.register).mockReturnValue(lease);
      vi.mocked(mockGenerationService.getCancellation).mockImplementation(
        (candidate: GenerationLease) =>
          candidate === lease
            ? { requested: true, reason: GenerationCancelReason.UserStop }
            : { requested: false },
      );

      const encoder = new TextEncoder();
      const pendingToolCallStream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'data: {"choices":[{"delta":{"content":"partial"}}]}\n\n',
            ),
          );
        },
      });
      vi.spyOn(
        mockDialClient.client,
        'sendChatCompletionRequest',
      ).mockResolvedValue({
        response: new Response(pendingToolCallStream, { status: 200 }),
      } as never);

      const res = makeMockRes();
      const streamPromise = runStreamCompletion(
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
      await vi.waitFor(() => expect(res.write).toHaveBeenCalled());
      lease.abortController.abort();
      await streamPromise;

      expect(mockGenerationService.getCancellation).toHaveBeenCalledWith(lease);
      const finalSave = saveConversationSpy.mock.calls.at(-1)?.[2].body as {
        messages: { wasStoppedByUser?: boolean }[];
      };
      expect(finalSave.messages.at(-1)?.wasStoppedByUser).toBe(true);
    });

    /*
     * `responses-api-generation` shares this single `finalize` path with
     * Chat Completions (`relayIterator`/`finalize` in `streamCompletion`), so
     * the same lease-scoped classification requirement must hold for a
     * Responses-API generation too.
     */
    it('classifies a stale-cancelled Responses-API generation by lease identity as well', async () => {
      vi.mocked(mockDeploymentsService.getDeploymentDetails).mockResolvedValue({
        id: 'gpt-4o',
        type: DeploymentItemType.Model,
        modelDetails: { features: { responsesApi: true } },
      });
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: TEST_CONVERSATION,
      } as never);
      const saveConversationSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);
      const lease = makeLease();
      vi.mocked(mockGenerationService.register).mockReturnValue(lease);
      vi.mocked(mockGenerationService.getCancellation).mockImplementation(
        (candidate: GenerationLease) =>
          candidate === lease
            ? { requested: true, reason: GenerationCancelReason.StaleExpiry }
            : { requested: false },
      );

      const encoder = new TextEncoder();
      const pendingResponseStream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'data: {"type":"response.output_text.delta","delta":"partial"}\n\n',
            ),
          );
        },
      });
      vi.spyOn(mockDialClient.client, 'createResponse').mockResolvedValue({
        response: new Response(pendingResponseStream, { status: 200 }),
      } as never);

      const res = makeMockRes();
      const streamPromise = runStreamCompletion(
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
      await vi.waitFor(() => expect(res.write).toHaveBeenCalled());
      lease.abortController.abort();
      await streamPromise;

      expect(mockGenerationService.getCancellation).toHaveBeenCalledWith(lease);
      const finalSave = saveConversationSpy.mock.calls.at(-1)?.[2].body as {
        messages: { streamErrorMessage?: string; wasStoppedByUser?: boolean }[];
      };
      /* Stale expiry — a non-user abort, never a user Stop. */
      expect(finalSave.messages.at(-1)?.streamErrorMessage).toBe('');
      expect(finalSave.messages.at(-1)?.wasStoppedByUser).toBeUndefined();
    });

    /*
     * Same requirement for the abandoned-generator `finally` branch: it must
     * fall back to the locally-held `assembledMessage` rather than reading
     * whatever entry currently occupies the key once the lease's own entry
     * has been replaced (`getAssembledMessage` returns `undefined` for a
     * stale lease per `generation-registry`).
     */
    it('falls back to the locally-held assembled message when the lease has been replaced, in the abandoned-generator branch', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: TEST_CONVERSATION,
      } as never);
      const saveConversationSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);
      const lease = makeLease();
      vi.mocked(mockGenerationService.register).mockReturnValue(lease);
      vi.mocked(mockGenerationService.getAssembledMessage).mockReturnValue(
        undefined,
      );

      const encoder = new TextEncoder();
      const neverEndingStream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'data: {"choices":[{"delta":{"content":"locally-held"}}]}\n\n',
            ),
          );
        },
      });
      vi.spyOn(
        mockDialClient.client,
        'sendChatCompletionRequest',
      ).mockResolvedValue({
        response: new Response(neverEndingStream, { status: 200 }),
      } as never);

      const stream = service.streamCompletion({
        conversationPath: 'gpt-4o__Test__11111111-1111-1111-1111-111111111111',
        token: 'test-token',
        bucket: 'test-bucket',
        generationId: 'test-gen-id',
        mode: CompletionMode.Append,
        message: 'Hello',
        model: 'gpt-4o',
        ownerKey: 'test-session-id',
        onReadyToStream: () => undefined,
        sub: 'user1',
      });

      for await (const _chunk of stream) {
        /*
         * Simulates a replacement once streaming has started: this lease's
         * entry no longer resolves. (Released during preparation, the worker
         * would stop before streaming.)
         */
        vi.mocked(mockGenerationService.getCancellation).mockReturnValue(
          undefined,
        );
        break;
      }

      expect(mockGenerationService.getAssembledMessage).toHaveBeenCalledWith(
        lease,
      );
      /*
       * A stale lease resolves no registry state, so the branch falls back
       * to whatever it holds locally rather than throwing or reading a
       * replacement's content — proven by finalize completing at all with a
       * defined body, not by a specific fallback value.
       */
      const finalSave = saveConversationSpy.mock.calls.at(-1)?.[2].body as {
        messages: { content?: string }[];
      };
      expect(finalSave.messages.at(-1)?.content).toBeDefined();
    });

    /*
     * A terminal write dispatched before a cancellation arrives cannot be
     * made harmless by any identity check performed before the `await` — the
     * write is already issued. This constructs a deferred `saveConversation`
     * so the assertion can only pass if the actually-persisted body is the
     * one the dispatched write carried, not a call count that a pre-save
     * check could satisfy by accident.
     */
    it('does not let a cancellation arriving after the terminal write was dispatched change what gets persisted', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: TEST_CONVERSATION,
      } as never);
      let resolveSave: (() => void) | undefined;
      const saveConversationSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockImplementation((...args: unknown[]) => {
          const body = (args[2] as { body: unknown }).body as {
            messages: { role: string; content?: string }[];
          };
          /*
           * Only gate the terminal write — it carries the completed content —
           * not the start-state write, whose assistant placeholder is empty.
           */
          if (body.messages.some((m) => m.role === 'assistant' && m.content)) {
            return new Promise((resolve) => {
              resolveSave = () => resolve({ data: {} } as never);
            });
          }
          return Promise.resolve({ data: {} } as never);
        });
      const lease = makeLease();
      vi.mocked(mockGenerationService.register).mockReturnValue(lease);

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
      const streamPromise = runStreamCompletion(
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

      await vi.waitFor(() =>
        expect(mockGenerationService.beginFinalizing).toHaveBeenCalled(),
      );
      /* Cancellation arrives only after the write was already dispatched. */
      vi.mocked(mockGenerationService.getCancellation).mockReturnValue({
        requested: true,
        reason: GenerationCancelReason.UserStop,
      });
      lease.abortController.abort();
      resolveSave?.();
      await streamPromise;

      expect(saveConversationSpy).toHaveBeenCalledTimes(2);
      const finalSave = saveConversationSpy.mock.calls.at(-1)?.[2].body as {
        messages: { content?: string; wasStoppedByUser?: boolean }[];
      };
      /* The completed content, not a stopped/partial one — one write, one outcome. */
      expect(finalSave.messages.at(-1)?.content).toContain('Hello');
      expect(mockGenerationService.complete).toHaveBeenCalledOnce();
      expect(mockGenerationService.error).not.toHaveBeenCalled();
    });

    it('releases ownership without a second write when the terminal write rejects ambiguously', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: TEST_CONVERSATION,
      } as never);
      const saveConversationSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValueOnce({ data: {} } as never) // start-state write
        .mockRejectedValueOnce(new Error('ambiguous failure')); // terminal write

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
      /* The worker is demonstrably finished, so ownership still releases. */
      expect(mockGenerationService.persistenceFailed).toHaveBeenCalledOnce();
      expect(mockGenerationService.complete).not.toHaveBeenCalled();
      expect(mockGenerationService.error).not.toHaveBeenCalled();
      expect(res.getWritten()).toContain('conversation_save_failed');
    });

    it('reports the 401 status of a terminal write DIAL Core rejected for its credentials', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: TEST_CONVERSATION,
      } as never);
      vi.spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValueOnce({ data: {} } as never) // start-state write
        .mockResolvedValueOnce({
          error: 'Bad Authorization header',
          response: { status: 401 },
        } as never); // terminal write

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

      const errorFrame = res
        .getWritten()
        .split('\n\n')
        .find((frame) => frame.includes('conversation_save_failed'));
      expect(JSON.parse((errorFrame ?? '').replace(/^data: /, ''))).toEqual({
        error: {
          type: 'conversation_save_failed',
          message: GENERATION_PERSISTENCE_ERROR.message,
          status: 401,
        },
      });
      expect(res.getWritten()).not.toContain('Bad Authorization header');
    });

    it('reports the status and terminal markers when the 401 write belonged to an answer that did not complete', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: TEST_CONVERSATION,
      } as never);
      vi.spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValueOnce({ data: {} } as never) // start-state write
        .mockResolvedValueOnce({
          error: 'Bad Authorization header',
          response: { status: 401 },
        } as never); // terminal write of the failed answer

      vi.spyOn(
        mockDialClient.client,
        'sendChatCompletionRequest',
      ).mockResolvedValue({
        response: new Response(
          textToStream([
            'data: {"choices":[{"delta":{"content":"Partial"}}]}\n\n',
            'data: {"error":{"message":"Model failed","type":"runtime_error"}}\n\n',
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

      const errorFrame = res
        .getWritten()
        .split('\n\n')
        .find((frame) => frame.includes('conversation_save_failed'));
      expect(JSON.parse((errorFrame ?? '').replace(/^data: /, ''))).toEqual({
        error: {
          type: 'conversation_save_failed',
          message: GENERATION_PERSISTENCE_ERROR.message,
          status: 401,
          streamErrorMessage: 'Model failed',
        },
      });
    });

    it('reports the stop marker when the rejected write belonged to an answer the user stopped', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: TEST_CONVERSATION,
      } as never);
      vi.spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValueOnce({ data: {} } as never) // start-state write
        .mockResolvedValueOnce({
          error: 'Bad Authorization header',
          response: { status: 401 },
        } as never); // terminal write of the stopped answer
      const generationAbortController = new AbortController();
      vi.mocked(mockGenerationService.register).mockReturnValue(
        makeLease(generationAbortController),
      );
      vi.mocked(mockGenerationService.getCancellation).mockReturnValue({
        requested: true,
        reason: GenerationCancelReason.UserStop,
      });
      const pendingStream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            new TextEncoder().encode(
              'data: {"choices":[{"delta":{"content":"Partial"}}]}\n\n',
            ),
          );
        },
      });
      vi.spyOn(
        mockDialClient.client,
        'sendChatCompletionRequest',
      ).mockResolvedValue({
        response: new Response(pendingStream, { status: 200 }),
      } as never);

      const res = makeMockRes();
      const streamPromise = runStreamCompletion(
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
      await vi.waitFor(() => expect(res.write).toHaveBeenCalled());

      generationAbortController.abort();
      await streamPromise;

      const errorFrame = res
        .getWritten()
        .split('\n\n')
        .find((frame) => frame.includes('conversation_save_failed'));
      expect(
        JSON.parse((errorFrame ?? '').replace(/^data: /, '')).error,
      ).toMatchObject({ status: 401, wasStoppedByUser: true });
    });
  });
});
