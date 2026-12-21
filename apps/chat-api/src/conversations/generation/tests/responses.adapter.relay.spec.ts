import { Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { SseSink } from '../../../common/utils/sse';
import type { DialClientService } from '../../../dial/dial-client.service';
import { ConversationMessageRole } from '../../dto/conversation-message.dto';
import { generationUnknownEventsTotal } from '../generation-metrics';
import type {
  ResponsesFailedEvent,
  ResponsesTerminalSignal,
} from '../generation.types';
import { ResponsesTerminalState } from '../generation.types';
import { ResponsesAdapter } from '../responses.adapter';
import {
  makeMockRes,
  textToStream,
  makeAdapter,
} from './responses-adapter.fixtures';

describe('generation.types — Responses terminal-state types', () => {
  it('constructs a response.failed event and a terminal signal with the expected shape', () => {
    const failedEvent: ResponsesFailedEvent = {
      type: 'response.failed',
      response: { id: 'resp-1', error: { message: 'boom', code: 'x' } },
    };
    const signal: ResponsesTerminalSignal = {
      state: ResponsesTerminalState.Failed,
      message: 'boom',
    };

    expect(failedEvent.type).toBe('response.failed');
    expect(signal.state).toBe(ResponsesTerminalState.Failed);
  });

  it('exposes the four terminal-state enum members', () => {
    expect(Object.values(ResponsesTerminalState)).toEqual([
      'success',
      'failed',
      'incomplete',
      'stream_error',
    ]);
  });
});

describe('ResponsesAdapter', () => {
  describe('stream pass-through', () => {
    it('relays normalized chunks without assembling the answer or publishing chunks', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      vi.spyOn(mockDialClient.client, 'createResponse').mockResolvedValue({
        response: new Response(
          textToStream([
            'data: {"type":"response.created","response":{"id":"dial_r1","status":"queued"}}\n\n',
            'data: {"type":"response.output_text.delta","delta":"Hel"}\n\n',
            'data: {"type":"response.output_text.delta","delta":"lo"}\n\n',
            'data: {"type":"response.completed","response":{"id":"dial_r1","status":"completed"}}\n\n',
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        ),
      } as never);
      const onChunkApplied = vi.fn();
      const initial = {
        role: ConversationMessageRole.Assistant,
        content: '',
      } as never;

      const iterator = adapter.stream(
        {
          model: 'gpt-4o',
          input: [],
          stream: true,
          store: true,
          background: true,
        },
        'test-token',
        new AbortController().signal,
        initial,
        undefined,
        undefined,
        undefined,
        onChunkApplied,
        { isPassThrough: true },
      );
      const written: string[] = [];
      let next = await iterator.next();
      while (!next.done) {
        written.push(next.value);
        next = await iterator.next();
      }

      expect(written.join('')).toContain('"content":"Hel"');
      expect(written.join('')).toContain('"responseId":"dial_r1"');
      expect(next.value.outcome).toBe('completed');
      expect(next.value.assembledMessage).toBe(initial);
      expect(onChunkApplied).not.toHaveBeenCalled();
    });
  });

  /* The relay writes through an `SseSink`; only `write` is exercised here. */
  const asSink = (res: ReturnType<typeof makeMockRes>): SseSink =>
    ({
      write: (chunk: Uint8Array | string) => {
        res.write(chunk as string);
        return { written: true, needsDrain: false };
      },
    }) as unknown as SseSink;

  describe('relay', () => {
    const relay = async (
      adapter: ResponsesAdapter,
      mockDialClient: DialClientService,
      streamChunks: string[],
      status = 200,
      timezone?: string,
      lang?: string,
      budget?: string,
    ) => {
      vi.spyOn(mockDialClient.client, 'createResponse').mockResolvedValue({
        response: new Response(textToStream(streamChunks), {
          status,
          headers: { 'Content-Type': 'text/event-stream' },
        }),
      } as never);
      const res = makeMockRes();
      const result = await adapter.relay(
        { model: 'gpt-4o', input: [], stream: true, store: false },
        'test-token',
        new AbortController().signal,
        asSink(res),
        { role: ConversationMessageRole.Assistant, content: '' } as never,
        { timezone, lang, budget },
      );
      return { result, res };
    };

    it('forwards X-Timezone to DIAL Core when provided', async () => {
      const { adapter, mockDialClient } = makeAdapter();

      await relay(
        adapter,
        mockDialClient,
        [
          'data: {"type":"response.completed","response":{"status":"completed"}}\n\n',
        ],
        200,
        'Europe/Warsaw',
      );

      expect(mockDialClient.client.createResponse).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({
            'X-Timezone': 'Europe/Warsaw',
          }),
        }),
      );
    });

    it('omits X-Timezone when it is not provided', async () => {
      const { adapter, mockDialClient } = makeAdapter();

      await relay(adapter, mockDialClient, [
        'data: {"type":"response.completed","response":{"status":"completed"}}\n\n',
      ]);

      const request = vi.mocked(mockDialClient.client.createResponse).mock
        .calls[0][0];
      expect(request.headers).not.toHaveProperty('X-Timezone');
    });

    it('forwards X-Lang to DIAL Core when provided', async () => {
      const { adapter, mockDialClient } = makeAdapter();

      await relay(
        adapter,
        mockDialClient,
        [
          'data: {"type":"response.completed","response":{"status":"completed"}}\n\n',
        ],
        200,
        undefined,
        'uk',
      );

      expect(mockDialClient.client.createResponse).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({
            'X-Lang': 'uk',
          }),
        }),
      );
    });

    it('forwards X-DIAL-BUDGET to DIAL Core when a budget is given', async () => {
      const { adapter, mockDialClient } = makeAdapter();

      await relay(
        adapter,
        mockDialClient,
        [
          'data: {"type":"response.completed","response":{"status":"completed"}}\n\n',
        ],
        200,
        undefined,
        undefined,
        'PRJ/team-a',
      );

      expect(mockDialClient.client.createResponse).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({
            'X-DIAL-BUDGET': 'PRJ/team-a',
          }),
        }),
      );
    });

    it('omits X-DIAL-BUDGET when no budget is given', async () => {
      const { adapter, mockDialClient } = makeAdapter();

      await relay(adapter, mockDialClient, [
        'data: {"type":"response.completed","response":{"status":"completed"}}\n\n',
      ]);

      const request = vi.mocked(mockDialClient.client.createResponse).mock
        .calls[0][0];
      expect(request.headers).not.toHaveProperty('X-DIAL-BUDGET');
    });

    it('assembles text deltas into the assistant message and sets responseId on completion', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const { result } = await relay(adapter, mockDialClient, [
        'data: {"type":"response.created","response":{"id":"resp-1"}}\n\n',
        'data: {"type":"response.output_text.delta","delta":"Hello"}\n\n',
        'data: {"type":"response.output_text.delta","delta":" there"}\n\n',
        'data: {"type":"response.completed","response":{"id":"resp-1","status":"completed"}}\n\n',
      ]);

      expect(result.outcome).toBe('completed');
      if (result.outcome === 'completed') {
        expect(result.assembledMessage.content).toBe('Hello there');
        expect(result.assembledMessage.responseId).toBe('resp-1');
      }
    });

    it('preserves partial text and ends in error on response.incomplete', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const { result } = await relay(adapter, mockDialClient, [
        'data: {"type":"response.output_text.delta","delta":"Partial"}\n\n',
        'data: {"type":"response.incomplete","response":{"id":"resp-2"}}\n\n',
      ]);

      expect(result.outcome).toBe('error');
      if (result.outcome === 'error') {
        expect(result.assembledMessage.content).toBe('Partial');
      }
    });

    it('ends the stream via the error path on an in-band error event, without retrying Chat Completions', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const { result } = await relay(adapter, mockDialClient, [
        'data: {"type":"error","error":{"message":"Upstream failed"}}\n\n',
      ]);

      expect(result.outcome).toBe('error');
      if (result.outcome === 'error') {
        expect(result.error).toBeInstanceOf(Error);
        expect((result.error as Error).message).toBe('Upstream failed');
      }
      expect(mockDialClient.client.createResponse).toHaveBeenCalledOnce();
    });

    it('prefers display_message over message on an in-band error event', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const { result } = await relay(adapter, mockDialClient, [
        'data: {"type":"error","error":{"message":"Error code: 429","display_message":"Weekly token limit exceeded"}}\n\n',
      ]);

      expect(result.outcome).toBe('error');
      if (result.outcome === 'error') {
        expect(result.displayMessage).toBe('Weekly token limit exceeded');
      }
    });

    it('skips unknown event types without forwarding them or breaking the stream', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const { result, res } = await relay(adapter, mockDialClient, [
        'data: {"type":"response.some_future_event","payload":"secret"}\n\n',
        'data: {"type":"response.output_text.delta","delta":"Hi"}\n\n',
        'data: {"type":"response.completed","response":{"id":"resp-3","status":"completed"}}\n\n',
      ]);

      expect(result.outcome).toBe('completed');
      if (result.outcome === 'completed') {
        expect(result.assembledMessage.content).toBe('Hi');
      }
      expect(res.getWritten()).not.toContain('secret');
    });

    it('treats a non-"completed" status on response.completed as a non-terminal-success outcome', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const { result } = await relay(adapter, mockDialClient, [
        'data: {"type":"response.completed","response":{"id":"resp-4","status":"failed"}}\n\n',
      ]);

      expect(result.outcome).toBe('error');
    });

    it('returns an error outcome and does not retry Chat Completions when response.failed arrives before any text', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const { result, res } = await relay(adapter, mockDialClient, [
        'data: {"type":"response.failed","response":{"id":"resp-5","error":{"message":"Model overloaded"}}}\n\n',
      ]);

      expect(result.outcome).toBe('error');
      if (result.outcome === 'error') {
        expect((result.error as Error).message).toBe('Model overloaded');
        expect(result.displayMessage).toBe('Model overloaded');
        expect(result.assembledMessage.content).toBe('');
      }
      expect(res.getWritten()).not.toContain('[DONE]');
      expect(mockDialClient.client.createResponse).toHaveBeenCalledOnce();
    });

    it('prefers display_message over message on response.failed', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const { result } = await relay(adapter, mockDialClient, [
        'data: {"type":"response.failed","response":{"id":"resp-9","error":{"message":"Error code: 429","display_message":"Weekly token limit exceeded"}}}\n\n',
      ]);

      expect(result.outcome).toBe('error');
      if (result.outcome === 'error') {
        expect(result.displayMessage).toBe('Weekly token limit exceeded');
      }
    });

    it('exposes no user-facing text when the stream ends without a terminal signal', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const { result } = await relay(adapter, mockDialClient, [
        'data: {"type":"response.output_text.delta","delta":"Partial"}\n\n',
      ]);

      expect(result.outcome).toBe('error');
      if (result.outcome === 'error') {
        expect(result.displayMessage).toBeUndefined();
        expect(result.assembledMessage.content).toBe('Partial');
      }
    });

    it('preserves partial text when response.failed arrives after text deltas', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const { result } = await relay(adapter, mockDialClient, [
        'data: {"type":"response.output_text.delta","delta":"Partial answer"}\n\n',
        'data: {"type":"response.failed","response":{"id":"resp-6","error":{"message":"Timed out"}}}\n\n',
      ]);

      expect(result.outcome).toBe('error');
      if (result.outcome === 'error') {
        expect(result.assembledMessage.content).toBe('Partial answer');
        expect((result.error as Error).message).toBe('Timed out');
      }
    });

    it('extracts a structured response.failed message without logging the event payload', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const debugSpy = vi.spyOn(Logger.prototype, 'debug');
      const { result } = await relay(adapter, mockDialClient, [
        'data: {"type":"response.failed","response":{"id":"resp-7","error":{"message":"Secret prompt leaked here","code":"E1"}}}\n\n',
      ]);

      expect(result.outcome).toBe('error');
      if (result.outcome === 'error') {
        expect((result.error as Error).message).toBe(
          'Secret prompt leaked here',
        );
      }
      for (const call of debugSpy.mock.calls) {
        expect(String(call[0])).not.toContain('Secret prompt leaked here');
      }
      debugSpy.mockRestore();
    });

    it('does not count response.failed as an unknown event', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const addSpy = vi.spyOn(generationUnknownEventsTotal, 'add');
      await relay(adapter, mockDialClient, [
        'data: {"type":"response.failed","response":{"id":"resp-8","error":{"message":"boom"}}}\n\n',
      ]);

      expect(addSpy).not.toHaveBeenCalled();
      addSpy.mockRestore();
    });

    it('returns an error and does not emit downstream [DONE] when the socket closes after deltas without a terminal signal', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const { result, res } = await relay(adapter, mockDialClient, [
        'data: {"type":"response.output_text.delta","delta":"Partial"}\n\n',
      ]);

      expect(result.outcome).toBe('error');
      if (result.outcome === 'error') {
        expect(result.assembledMessage.content).toBe('Partial');
      }
      expect(res.getWritten()).not.toContain('[DONE]');
    });

    it('returns an error with a stable generic message when the socket closes before any event', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const { result } = await relay(adapter, mockDialClient, []);

      expect(result.outcome).toBe('error');
      if (result.outcome === 'error') {
        expect((result.error as Error).message).toBe(
          'Responses generation ended before completion',
        );
      }
    });

    it('completes a Core-shaped stream (event: and data: lines) on response.completed alone, without [DONE]', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const { result, res } = await relay(adapter, mockDialClient, [
        'event: response.created\ndata: {"type":"response.created","response":{"id":"resp-9"}}\n\n',
        'event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"Hi"}\n\n',
        'event: response.completed\ndata: {"type":"response.completed","response":{"id":"resp-9","status":"completed"}}\n\n',
      ]);

      expect(result.outcome).toBe('completed');
      if (result.outcome === 'completed') {
        expect(result.assembledMessage.content).toBe('Hi');
      }
      expect(res.getWritten()).toContain('[DONE]');
    });

    it('still completes a legacy stream that only sends [DONE], with no response.completed', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const { result } = await relay(adapter, mockDialClient, [
        'data: {"type":"response.output_text.delta","delta":"Legacy"}\n\n',
        'data: [DONE]\n\n',
      ]);

      expect(result.outcome).toBe('completed');
      if (result.outcome === 'completed') {
        expect(result.assembledMessage.content).toBe('Legacy');
      }
    });

    it('does not let a trailing [DONE] override an earlier response.failed', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const { result, res } = await relay(adapter, mockDialClient, [
        'data: {"type":"response.failed","response":{"id":"resp-10","error":{"message":"Upstream died"}}}\n\n',
        'data: [DONE]\n\n',
      ]);

      expect(result.outcome).toBe('error');
      if (result.outcome === 'error') {
        expect((result.error as Error).message).toBe('Upstream died');
      }
      expect(res.getWritten()).not.toContain('[DONE]');
    });

    it('returns rejected when DIAL Core responds with a non-ok status', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      vi.spyOn(mockDialClient.client, 'createResponse').mockResolvedValue({
        response: new Response(null, { status: 400 }),
      } as never);
      const res = makeMockRes();

      const result = await adapter.relay(
        { model: 'gpt-4o', input: [], stream: true, store: false },
        'test-token',
        new AbortController().signal,
        asSink(res),
        { role: ConversationMessageRole.Assistant, content: '' } as never,
      );

      expect(result.outcome).toBe('rejected');
    });

    it('extracts the DIAL Core error message from the SDK-parsed error on rejection', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      vi.spyOn(mockDialClient.client, 'createResponse').mockResolvedValue({
        response: new Response(null, { status: 400 }),
        error: { message: 'Invalid model' },
      } as never);
      const res = makeMockRes();

      const result = await adapter.relay(
        { model: 'gpt-4o', input: [], stream: true, store: false },
        'test-token',
        new AbortController().signal,
        asSink(res),
        { role: ConversationMessageRole.Assistant, content: '' } as never,
      );

      expect(result.outcome).toBe('rejected');
      if (result.outcome === 'rejected') {
        expect(result.errorMessage).toBe('Invalid model');
      }
    });

    it('extracts the DIAL Core error message from the raw response body when the SDK did not parse it', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      vi.spyOn(mockDialClient.client, 'createResponse').mockResolvedValue({
        response: new Response(JSON.stringify({ message: 'Quota exceeded' }), {
          status: 429,
        }),
      } as never);
      const res = makeMockRes();

      const result = await adapter.relay(
        { model: 'gpt-4o', input: [], stream: true, store: false },
        'test-token',
        new AbortController().signal,
        asSink(res),
        { role: ConversationMessageRole.Assistant, content: '' } as never,
      );

      expect(result.outcome).toBe('rejected');
      if (result.outcome === 'rejected') {
        expect(result.errorMessage).toBe('Quota exceeded');
      }
    });

    it.each([
      [
        'the SDK-parsed error',
        () => ({
          response: new Response(null, { status: 400 }),
          error: { message: 'Invalid model\r\nFORGED log line' },
        }),
      ],
      [
        'the JSON raw body',
        () => ({
          response: new Response(
            JSON.stringify({ message: 'Invalid model\r\nFORGED log line' }),
            { status: 400 },
          ),
        }),
      ],
    ])(
      'sanitizes the upstream message from %s before logging the rejection',
      async (_label, makeDialResult) => {
        const { adapter, mockDialClient } = makeAdapter();
        vi.spyOn(mockDialClient.client, 'createResponse').mockResolvedValue(
          makeDialResult() as never,
        );
        const errorSpy = vi
          .spyOn(adapter['logger'], 'error')
          .mockImplementation(() => undefined);

        const result = await adapter.relay(
          { model: 'gpt-4o', input: [], stream: true, store: false },
          'test-token',
          new AbortController().signal,
          makeMockRes() as never,
          { role: ConversationMessageRole.Assistant, content: '' } as never,
        );

        expect(result.outcome).toBe('rejected');
        expect(errorSpy).toHaveBeenCalledWith(
          'DIAL Core rejected Responses request — status: 400: Invalid modelFORGED log line',
        );
        expect(JSON.stringify(errorSpy.mock.calls)).not.toMatch(/\\[rn]/);
      },
    );

    it('preserves a non-empty plain-text non-2xx body when the SDK gave no usable message', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      vi.spyOn(mockDialClient.client, 'createResponse').mockResolvedValue({
        response: new Response('Upstream is missing required id', {
          status: 400,
        }),
      } as never);
      const res = makeMockRes();

      const result = await adapter.relay(
        { model: 'gpt-4o', input: [], stream: true, store: false },
        'test-token',
        new AbortController().signal,
        asSink(res),
        { role: ConversationMessageRole.Assistant, content: '' } as never,
      );

      expect(result.outcome).toBe('rejected');
      if (result.outcome === 'rejected') {
        expect(result.errorMessage).toBe('Upstream is missing required id');
      }
    });

    it('keeps the existing generic fallback (empty string) when the non-2xx body is empty', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      vi.spyOn(mockDialClient.client, 'createResponse').mockResolvedValue({
        response: new Response(null, { status: 502 }),
      } as never);
      const res = makeMockRes();

      const result = await adapter.relay(
        { model: 'gpt-4o', input: [], stream: true, store: false },
        'test-token',
        new AbortController().signal,
        asSink(res),
        { role: ConversationMessageRole.Assistant, content: '' } as never,
      );

      expect(result.outcome).toBe('rejected');
      if (result.outcome === 'rejected') {
        expect(result.errorMessage).toBe('');
      }
    });

    it('returns aborted when the signal aborts mid-stream', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      vi.spyOn(mockDialClient.client, 'createResponse').mockImplementation(
        () => {
          const err = new Error('The operation was aborted');
          err.name = 'AbortError';
          return Promise.reject(err);
        },
      );
      const res = makeMockRes();

      const result = await adapter.relay(
        { model: 'gpt-4o', input: [], stream: true, store: false },
        'test-token',
        new AbortController().signal,
        asSink(res),
        { role: ConversationMessageRole.Assistant, content: '' } as never,
      );

      expect(result.outcome).toBe('aborted');
    });

    it('cancels a pending upstream read when the signal aborts during a tool call', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const encoder = new TextEncoder();
      const cancel = vi.fn();
      const pendingToolCallStream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'data: {"type":"response.created","response":{"id":"resp-tool"}}\n\n',
            ),
          );
        },
        cancel,
      });
      vi.spyOn(mockDialClient.client, 'createResponse').mockResolvedValue({
        response: new Response(pendingToolCallStream, { status: 200 }),
      } as never);
      const abortController = new AbortController();
      const res = makeMockRes();

      const relayPromise = adapter.relay(
        { model: 'gpt-4o', input: [], stream: true, store: false },
        'test-token',
        abortController.signal,
        asSink(res),
        { role: ConversationMessageRole.Assistant, content: '' } as never,
      );
      await vi.waitFor(() => expect(res.write).toHaveBeenCalled());

      abortController.abort();

      await expect(relayPromise).resolves.toMatchObject({
        outcome: 'aborted',
      });
      expect(cancel).toHaveBeenCalledTimes(1);
    });

    it('does not forward response.reasoning_text.delta to the browser stream', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const { result, res } = await relay(adapter, mockDialClient, [
        'data: {"type":"response.reasoning_text.delta","item_id":"rs-1","delta":"secret thinking"}\n\n',
        'data: {"type":"response.completed","response":{"id":"resp-r1","status":"completed"}}\n\n',
      ]);

      expect(result.outcome).toBe('completed');
      expect(res.getWritten()).not.toContain('secret thinking');
    });

    it('discards response.reasoning_text.delta — reasoning is not persisted in the assembled message stages', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const { result } = await relay(adapter, mockDialClient, [
        'data: {"type":"response.reasoning_text.delta","item_id":"rs-2","delta":"Thinking step 1."}\n\n',
        'data: {"type":"response.reasoning_text.delta","item_id":"rs-2","delta":" And more."}\n\n',
        'data: {"type":"response.completed","response":{"id":"resp-r2","status":"completed"}}\n\n',
      ]);

      expect(result.outcome).toBe('completed');
      if (result.outcome === 'completed') {
        expect(result.assembledMessage.custom_content?.stages).toBeFalsy();
      }
    });
  });
});
