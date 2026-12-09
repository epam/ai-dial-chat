import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  BackgroundGenerationDto,
  BackgroundGenerationStatus,
} from '../../dto/background-generation.dto';
import {
  ConversationMessageRole,
  type ConversationMessageDto,
} from '../../dto/conversation-message.dto';
import { BackgroundStartResult } from '../background-generation.service';
import { GenerationCancelReason } from '../conversation-generation.service';
import { CoreResponseResultKind } from '../core-responses.client';
import {
  GEN,
  RESPONSE_ID,
  makeStore,
  sse,
  created,
  delta,
  completed,
  makeCore,
  makeService,
  params,
  drain,
  pendingMessage,
} from './background-generation.fixtures';

describe('BackgroundGenerationService.startAndRelay', () => {
  it('stores a pending placeholder before creating the job and sends a background request', async () => {
    const store = makeStore();
    const { service, dialClient } = makeService({ store });
    let placeholderAtCreate: ConversationMessageDto | undefined;
    vi.mocked(dialClient.client.createResponse).mockImplementationOnce(
      async (init) => {
        placeholderAtCreate = store.messages.at(-1);
        expect(
          (init as unknown as { body: Record<string, unknown> }).body,
        ).toMatchObject({
          store: true,
          background: true,
          stream: true,
        });
        return {
          response: new Response(sse([created, delta('Hello'), completed]), {
            status: 200,
          }),
        } as never;
      },
    );

    await drain(service.startAndRelay(params() as never));

    expect(placeholderAtCreate?.backgroundGeneration).toMatchObject({
      generationId: GEN,
      status: BackgroundGenerationStatus.Pending,
    });
    expect(placeholderAtCreate?.responseId).toBeUndefined();
  });

  it('sends X-DIAL-BUDGET on the job create call when a budget is given', async () => {
    const { service, dialClient } = makeService({ store: makeStore() });

    await drain(
      service.startAndRelay(params({ budget: 'PRJ/team-a' }) as never),
    );

    const [init] = vi.mocked(dialClient.client.createResponse).mock
      .calls[0] as unknown as [{ headers: Record<string, string> }];
    expect(init.headers['X-DIAL-BUDGET']).toBe('PRJ/team-a');
  });

  it('sends no X-DIAL-BUDGET on the job create call without a budget', async () => {
    const { service, dialClient } = makeService({ store: makeStore() });

    await drain(service.startAndRelay(params() as never));

    const [init] = vi.mocked(dialClient.client.createResponse).mock
      .calls[0] as unknown as [{ headers: Record<string, string> }];
    expect(init.headers).not.toHaveProperty('X-DIAL-BUDGET');
  });

  it('saves responseId before relaying the first delta', async () => {
    const store = makeStore();
    const { service } = makeService({ store });
    const generator = service.startAndRelay(params() as never);

    let next = await generator.next();
    while (!next.done && !String(next.value).includes('"content":"Hello"')) {
      next = await generator.next();
    }

    expect(store.messages.at(-1)?.responseId).toBe(RESPONSE_ID);
    expect(store.messages.at(-1)?.backgroundGeneration?.status).toBe(
      BackgroundGenerationStatus.Pending,
    );
    await drain(generator);
  });

  it('finalizes from the retrieved Core response, keeps later messages, and deletes the job', async () => {
    const store = makeStore();
    const { service, core, generationService } = makeService({ store });

    const { result } = await drain(service.startAndRelay(params() as never));

    const answer = store.messages.at(-1);
    expect(result).toBe(BackgroundStartResult.Handled);
    expect(answer).toMatchObject({
      content: 'Hello world',
      responseId: RESPONSE_ID,
      backgroundGeneration: { status: BackgroundGenerationStatus.Completed },
    });
    expect(core.retrieveResponse).toHaveBeenCalledWith(RESPONSE_ID, 'tok');
    expect(core.deleteResponse).toHaveBeenCalledWith(RESPONSE_ID, 'tok');
    expect(generationService.applyChunk).not.toHaveBeenCalled();
    expect(generationService.complete).toHaveBeenCalledOnce();
  });

  it('writes a cancelled job as stopped by the user', async () => {
    const store = makeStore();
    const core = makeCore({
      retrieveResponse: vi.fn(async () => ({
        kind: CoreResponseResultKind.Ok,
        response: { id: RESPONSE_ID, status: 'cancelled', output: [] },
      })),
    });
    const { service } = makeService({
      store,
      core,
      events: [created, delta('Hel'), { type: 'response.incomplete' }],
    });

    await drain(service.startAndRelay(params() as never));

    expect(store.messages.at(-1)).toMatchObject({
      wasStoppedByUser: true,
      backgroundGeneration: { status: BackgroundGenerationStatus.Stopped },
    });
    expect(store.messages.at(-1)).not.toHaveProperty('streamErrorMessage');
  });

  it('writes a failed job with the Core error text', async () => {
    const store = makeStore();
    const core = makeCore({
      retrieveResponse: vi.fn(async () => ({
        kind: CoreResponseResultKind.Ok,
        response: {
          id: RESPONSE_ID,
          status: 'failed',
          output: [],
          error: { message: 'quota exceeded' },
        },
      })),
    });
    const { service } = makeService({
      store,
      core,
      events: [created, { type: 'response.failed', response: {} }],
    });

    await drain(service.startAndRelay(params() as never));

    expect(store.messages.at(-1)).toMatchObject({
      streamErrorMessage: 'quota exceeded',
      backgroundGeneration: { status: BackgroundGenerationStatus.Failed },
    });
  });

  it('leaves the message pending, sends no error envelope, and deletes nothing when the final write keeps failing', async () => {
    const store = makeStore();
    const { service, core } = makeService({ store });
    const generator = service.startAndRelay(params() as never);
    const chunks: string[] = [];
    let next = await generator.next();
    while (!next.done) {
      chunks.push(next.value);
      if (String(next.value).includes('[DONE]')) store.failures.conflicts = 10;
      next = await generator.next();
    }

    expect(store.messages.at(-1)?.backgroundGeneration?.status).toBe(
      BackgroundGenerationStatus.Pending,
    );
    expect(chunks.join('')).not.toContain('conversation_save_failed');
    expect(core.deleteResponse).not.toHaveBeenCalled();
  });

  it('makes no write and no delete when the message was already stopped elsewhere', async () => {
    const store = makeStore();
    const { service, core } = makeService({ store });
    const generator = service.startAndRelay(params() as never);
    let next = await generator.next();
    while (!next.done) {
      if (String(next.value).includes('[DONE]')) {
        const messages = store.messages;
        const last = messages.at(-1) as ConversationMessageDto;
        store.setMessages([
          ...messages.slice(0, -1),
          {
            ...last,
            content: 'partial',
            backgroundGeneration: {
              ...(last.backgroundGeneration as BackgroundGenerationDto),
              status: BackgroundGenerationStatus.Stopped,
            },
          },
        ]);
      }
      next = await generator.next();
    }

    expect(store.messages.at(-1)).toMatchObject({
      content: 'partial',
      backgroundGeneration: { status: BackgroundGenerationStatus.Stopped },
    });
    expect(core.deleteResponse).not.toHaveBeenCalled();
  });

  it('cancels the job and stops relaying when the message was stopped before the responseId save', async () => {
    const store = makeStore();
    const { service, core, dialClient } = makeService({ store });
    vi.mocked(dialClient.client.createResponse).mockImplementationOnce(
      async () => {
        const messages = store.messages;
        const last = messages.at(-1) as ConversationMessageDto;
        store.setMessages([
          ...messages.slice(0, -1),
          {
            ...last,
            backgroundGeneration: {
              ...(last.backgroundGeneration as BackgroundGenerationDto),
              status: BackgroundGenerationStatus.Stopped,
            },
          },
        ]);
        return {
          response: new Response(sse([created, delta('late'), completed]), {
            status: 200,
          }),
        } as never;
      },
    );

    const { chunks } = await drain(service.startAndRelay(params() as never));

    expect(chunks.join('')).not.toContain('late');
    expect(core.cancelResponse).toHaveBeenCalledWith(RESPONSE_ID, 'tok');
    expect(core.retrieveResponse).not.toHaveBeenCalled();
  });

  it('retries a transient responseId save failure and still finalizes', async () => {
    const store = makeStore();
    /* Save call 1 is the placeholder; calls 2 and 3 are the first responseId attempts. */
    store.failures.failingCalls = new Set([2, 3]);
    const { service } = makeService({ store });

    const { chunks } = await drain(service.startAndRelay(params() as never));

    expect(chunks.join('')).toContain('Hello');
    expect(store.messages.at(-1)).toMatchObject({
      responseId: RESPONSE_ID,
      backgroundGeneration: { status: BackgroundGenerationStatus.Completed },
    });
  });

  it('keeps the responseId in the final answer when storing it never succeeded', async () => {
    const store = makeStore();
    /* Save call 1 is the placeholder; calls 2–4 are every responseId attempt. */
    store.failures.failingCalls = new Set([2, 3, 4]);
    const { service, core } = makeService({ store });

    await drain(service.startAndRelay(params() as never));

    expect(store.messages.at(-1)).toMatchObject({
      responseId: RESPONSE_ID,
      backgroundGeneration: { status: BackgroundGenerationStatus.Completed },
    });
    await vi.waitFor(() =>
      expect(core.deleteResponse).toHaveBeenCalledWith(RESPONSE_ID, 'tok'),
    );
  });

  it.each([
    [GenerationCancelReason.MaxDuration],
    [GenerationCancelReason.Shutdown],
  ])(
    'detaches without a write or a cancel when the relay is aborted for %s',
    async (reason) => {
      const store = makeStore();
      const lease = { abortController: new AbortController(), operationId: 1 };
      const { service, core } = makeService({ store, cancelReason: reason });
      const generator = service.startAndRelay(params({ lease }) as never);
      await generator.next();
      lease.abortController.abort();
      await drain(generator);

      expect(store.messages.at(-1)?.backgroundGeneration?.status).toBe(
        BackgroundGenerationStatus.Pending,
      );
      expect(core.cancelResponse).not.toHaveBeenCalled();
      expect(core.retrieveResponse).not.toHaveBeenCalled();
    },
  );

  it('saves a generation stopped through the registry as stopped and cancels its job', async () => {
    const store = makeStore();
    const lease = { abortController: new AbortController(), operationId: 1 };
    const { service, core } = makeService({
      store,
      cancelReason: GenerationCancelReason.UserStop,
    });
    const generator = service.startAndRelay(params({ lease }) as never);
    await generator.next();
    lease.abortController.abort();
    const { result } = await drain(generator);

    expect(result).toBe(BackgroundStartResult.Handled);
    expect(store.messages.at(-1)).toMatchObject({
      wasStoppedByUser: true,
      backgroundGeneration: { status: BackgroundGenerationStatus.Stopped },
    });
    expect(core.cancelResponse).toHaveBeenCalledWith(RESPONSE_ID, 'tok');
  });

  it('writes the placeholder on the version read at request start without reading again', async () => {
    const store = makeStore();
    const { service } = makeService({ store });
    const storedConversation = await store.persistence.readConversationWithEtag(
      'conv',
      'tok',
      'bucket',
    );
    store.mocks.readConversationWithEtag.mockClear();

    await drain(service.startAndRelay(params({ storedConversation }) as never));

    expect(store.mocks.saveConversationIfMatch.mock.calls[0][4]).toBe('"v1"');
    expect(
      store.mocks.readConversationWithEtag.mock.invocationCallOrder[0],
    ).toBeGreaterThan(
      store.mocks.saveConversationIfMatch.mock.invocationCallOrder[0],
    );
  });

  it('rejects a start while the conversation already has a pending background message', async () => {
    const store = makeStore([pendingMessage('gen-0')]);
    const { service, dialClient } = makeService({ store });

    await expect(
      drain(service.startAndRelay(params() as never)),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(dialClient.client.createResponse).not.toHaveBeenCalled();
  });

  it('rejects a start while a foreground generation holds the conversation', async () => {
    const store = makeStore([
      {
        role: ConversationMessageRole.Assistant,
        content: '',
        timestamp: 't',
        foregroundGeneration: {
          generationId: '9d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6',
          startedAt: 1,
          expiresAt: Date.now() + 60_000,
        },
      } as never,
    ]);
    const { service, dialClient } = makeService({ store });

    await expect(
      drain(service.startAndRelay(params() as never)),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(dialClient.client.createResponse).not.toHaveBeenCalled();
    expect(store.mocks.saveConversationIfMatch).not.toHaveBeenCalled();
  });

  it('retries the placeholder after an unrelated concurrent change instead of rejecting', async () => {
    const store = makeStore();
    store.failures.conflicts = 1;
    const { service, dialClient } = makeService({ store });

    await drain(service.startAndRelay(params() as never));

    expect(dialClient.client.createResponse).toHaveBeenCalledOnce();
    expect(
      store.mocks.saveConversationIfMatch.mock.calls.length,
    ).toBeGreaterThanOrEqual(2);
  });

  it('falls back to the stateless path when the placeholder hits a storage error', async () => {
    const store = makeStore();
    store.failures.save = 1;
    const { service, dialClient } = makeService({ store });

    const { result } = await drain(service.startAndRelay(params() as never));

    expect(result).toBe(BackgroundStartResult.Fallback);
    expect(dialClient.client.createResponse).not.toHaveBeenCalled();
  });

  it.each([
    [CoreResponseResultKind.NotFound, false],
    [CoreResponseResultKind.Active, true],
  ])(
    'treats a delete answer %s as delete_failed=%s without changing the message',
    async (kind) => {
      const store = makeStore();
      const core = makeCore({ deleteResponse: vi.fn(async () => kind) });
      const { service } = makeService({ store, core });

      await drain(service.startAndRelay(params() as never));

      expect(store.messages.at(-1)?.backgroundGeneration?.status).toBe(
        BackgroundGenerationStatus.Completed,
      );
    },
  );

  it('preserves custom_fields on the stored message through the terminal write', async () => {
    const customFields = { configuration: { deep_research: false } };
    const store = makeStore([
      {
        role: ConversationMessageRole.User,
        content: 'hi',
        timestamp: 't0',
      },
      {
        role: ConversationMessageRole.Assistant,
        content: '',
        timestamp: 't1',
        custom_fields: customFields,
        backgroundGeneration: {
          generationId: GEN,
          status: BackgroundGenerationStatus.Pending,
          startedAt: 1,
        },
      } as never,
    ]);
    const core = makeCore({
      retrieveResponse: vi.fn(async () => ({
        kind: CoreResponseResultKind.Ok,
        response: {
          id: RESPONSE_ID,
          status: 'failed',
          output: [],
          error: { message: 'quota exceeded' },
        },
      })),
    });
    const { service } = makeService({ store, core });

    /*
     * Drive the terminal write directly against the stored pending message,
     * bypassing savePlaceholder (which would reject the pre-seeded pending one).
     */
    await service.writeTerminal(
      { conversationPath: 'conv', token: 'tok', bucket: 'bucket' },
      GEN,
      (stored) => ({
        content: stored.content ?? '',
        custom_content: stored.custom_content,
        custom_fields: stored.custom_fields,
        responseId: stored.responseId,
        backgroundGeneration: {
          ...(stored.backgroundGeneration as BackgroundGenerationDto),
          status: BackgroundGenerationStatus.Failed,
        },
        streamErrorMessage: 'quota exceeded',
      }),
    );

    expect(store.messages.at(-1)?.custom_fields).toEqual(customFields);
  });
});
