import { Writable } from 'node:stream';
import { ConfigService } from '@nestjs/config';
import type { Request as ExpressRequest } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthSource } from '../../auth/auth-source.enum';
import type { EnvironmentVariables } from '../../config/environment.config';
import type { HttpResponse } from '../../http';
import type { ConversationService } from '../conversation.service';
import type { SendCompletionDto } from '../dto/send-completion.dto';
import type { StopCompletionDto } from '../dto/stop-completion.dto';
import { ConversationGenerationService } from '../generation/conversation-generation.service';
import {
  setupStreamingService,
  TEST_CONVERSATION,
  type StreamingHarness,
} from '../streaming/tests/conversation-streaming.fixtures';
import { createConversationGenerationController } from './conversation-controller.fixture';

/*
 * What a client disconnect does to a backend-owned generation, proven with the
 * real generation controller, `ConversationCompletionsResponder` and
 * `ConversationStreamingService` over a stubbed DIAL Core that streams several
 * chunks. `completion-response-lifecycle.spec.ts` stubs the streaming service,
 * so it shows only that the responder keeps consuming; this one shows the
 * message is persisted in full and the upstream signal is left alone. Stop is
 * the only cancellation path.
 */

const CONVERSATION_PATH = 'gpt-4o__Test__11111111-1111-1111-1111-111111111111';
const GENERATION_ID = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';

const TEST_REQUEST = {
  user: {
    sid: 'test-sid',
    sub: 'test-sub',
    providerId: 'keycloak',
    at: 'test-access-token',
    bucket: 'test-bucket',
    claims: {},
    csrf: 'test-csrf',
  },
  authSource: AuthSource.Cookie,
} as unknown as ExpressRequest;

const COMPLETION_BODY = {
  generationId: GENERATION_ID,
  path: CONVERSATION_PATH,
  model: 'gpt-4o',
  mode: 'append',
  message: 'Hello',
} as unknown as SendCompletionDto;

const contentChunk = (content: string): string =>
  `data: ${JSON.stringify({
    choices: [{ index: 0, finish_reason: null, delta: { content } }],
  })}\n\n`;

/** An upstream body the test feeds one chunk at a time. */
const createUpstream = () => {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  return {
    body,
    push: (text: string) => controller.enqueue(encoder.encode(text)),
    finish: () => {
      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();
    },
  };
};

const createClientResponse = () => {
  const writes: string[] = [];
  const writable = new Writable({
    write(chunk, _encoding, callback) {
      writes.push(Buffer.from(chunk).toString());
      callback();
    },
  });
  Object.assign(writable, { setHeader: vi.fn(), flushHeaders: vi.fn() });
  return { res: writable as unknown as HttpResponse, writable, writes };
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

describe('completion disconnect (real streaming service)', () => {
  let harness: StreamingHarness;
  let registry: ConversationGenerationService;
  let upstreamSignal: AbortSignal | undefined;
  let upstream: ReturnType<typeof createUpstream>;
  let controller: ReturnType<typeof createConversationGenerationController>;

  beforeEach(() => {
    registry = new ConversationGenerationService(
      new ConfigService<EnvironmentVariables>(),
    );
    harness = setupStreamingService(registry);
    upstream = createUpstream();
    vi.spyOn(
      harness.mockDialClient.client,
      'getConversation',
    ).mockResolvedValue({ data: TEST_CONVERSATION } as never);
    vi.spyOn(
      harness.mockDialClient.client,
      'sendChatCompletionRequest',
    ).mockImplementation((async (...args: unknown[]) => {
      upstreamSignal = (args[1] as { signal?: AbortSignal } | undefined)
        ?.signal;
      return {
        response: new Response(upstream.body, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        }),
      };
    }) as never);
    const conversationService = {
      streamCompletion: (request: never) =>
        harness.service.streamCompletion(request),
      markConversationUnviewed: vi.fn().mockResolvedValue(undefined),
      stopBackgroundGeneration: vi.fn().mockResolvedValue('not_background'),
      stopForegroundGeneration: vi.fn().mockResolvedValue('not_found'),
    } as unknown as ConversationService;
    controller = createConversationGenerationController(
      conversationService,
      registry,
    );
    upstreamSignal = undefined;
  });

  afterEach(async () => {
    await registry.onModuleDestroy();
  });

  const expectFinalSave = (content: string): void => {
    const calls = vi.mocked(harness.mockDialClient.client.saveConversation).mock
      .calls;
    expect(calls).toHaveLength(1);
    const body = calls[0][2].body as {
      messages: { role: string; content?: string }[];
    };
    expect(body.messages.at(-1)).toMatchObject({ role: 'assistant', content });
  };

  it('persists the full assistant message and never aborts upstream when the client closes mid-stream', async () => {
    const client = createClientResponse();
    const handled = controller.streamCompletion(
      TEST_REQUEST,
      client.res,
      COMPLETION_BODY,
      undefined,
      undefined,
      undefined,
    );

    await waitUntil(() => upstreamSignal !== undefined, 'the model request');
    upstream.push(contentChunk('one '));
    await waitUntil(
      () => client.writes.some((write) => write.includes('one ')),
      'the first chunk to reach the client',
    );

    /* Exclude the initial generation marker from the terminal write count. */
    vi.mocked(harness.mockDialClient.client.saveConversation).mockClear();
    client.writable.emit('close');
    const writesAtClose = client.writes.length;
    upstream.push(contentChunk('two '));
    upstream.push(contentChunk('three'));
    upstream.finish();
    await handled;

    expect(client.writes.length).toBe(writesAtClose);
    expectFinalSave('one two three');
    expect(upstreamSignal?.aborted).toBe(false);
  });

  it('persists the full answer after an attached subscriber leaves mid-stream', async () => {
    const original = createClientResponse();
    const handled = controller.streamCompletion(
      TEST_REQUEST,
      original.res,
      COMPLETION_BODY,
      undefined,
      undefined,
      undefined,
    );
    await waitUntil(() => upstreamSignal !== undefined, 'the model request');
    upstream.push(contentChunk('one '));
    await waitUntil(
      () => original.writes.some((write) => write.includes('one ')),
      'the first chunk',
    );

    const attached = createClientResponse();
    await controller.attachToGeneration(TEST_REQUEST, attached.res, {
      path: CONVERSATION_PATH,
    });
    expect(attached.writes.some((write) => write.includes('one '))).toBe(true);
    vi.mocked(harness.mockDialClient.client.saveConversation).mockClear();
    attached.writable.emit('close');
    const writesAtClose = attached.writes.length;
    upstream.push(contentChunk('two'));
    upstream.finish();
    await handled;

    expect(attached.writes).toHaveLength(writesAtClose);
    expect(upstreamSignal?.aborted).toBe(false);
    expectFinalSave('one two');
  });

  it('aborts the upstream signal when Stop is called mid-stream', async () => {
    const client = createClientResponse();
    const handled = controller.streamCompletion(
      TEST_REQUEST,
      client.res,
      COMPLETION_BODY,
      undefined,
      undefined,
      undefined,
    );
    await waitUntil(() => upstreamSignal !== undefined, 'the model request');
    upstream.push(contentChunk('one '));
    await waitUntil(
      () => client.writes.some((write) => write.includes('one ')),
      'the first chunk to reach the client',
    );

    const stopRes = { status: vi.fn().mockReturnThis(), end: vi.fn() };
    await controller.stopCompletion(
      TEST_REQUEST,
      stopRes as unknown as HttpResponse,
      {
        generationId: GENERATION_ID,
        path: CONVERSATION_PATH,
      } as StopCompletionDto,
    );

    expect(upstreamSignal?.aborted).toBe(true);
    await handled;
  });
});
