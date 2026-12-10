import { ServiceUnavailableException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BackgroundGenerationStatus } from '../../dto/background-generation.dto';
import {
  ConversationMessageRole,
  type ConversationMessageDto,
} from '../../dto/conversation-message.dto';
import {
  ForegroundGenerationOutcome,
  foregroundGenerationOutcomesTotal,
} from '../generation-metrics';
import {
  GEN,
  RESPONSE_ID,
  makeStore,
  makeService,
  pendingMessage,
} from './background-generation.fixtures';

describe('BackgroundGenerationService.saveClientConversation', () => {
  const context = { conversationPath: 'conv', token: 'tok', bucket: 'bucket' };
  const olderAnswer: ConversationMessageDto = {
    role: ConversationMessageRole.Assistant,
    content: 'older',
    timestamp: 't0',
  };
  const runningStored = (): ConversationMessageDto => ({
    ...pendingMessage(),
    responseId: RESPONSE_ID,
  });

  it('saves a rating on an older message and keeps the stored pending message', async () => {
    const store = makeStore([olderAnswer, runningStored()]);
    const { service } = makeService({ store });

    await service.saveClientConversation(context, {
      id: 'bucket/conv',
      messages: [
        { ...olderAnswer, rating: 1 },
        {
          role: ConversationMessageRole.Assistant,
          content: 'Hel',
          timestamp: 't1',
        },
      ],
    } as never);

    expect(store.messages[0]).toMatchObject({ rating: 1 });
    expect(store.messages).toHaveLength(2);
    expect(store.messages[1]).toMatchObject({
      content: '',
      responseId: RESPONSE_ID,
      backgroundGeneration: { status: BackgroundGenerationStatus.Pending },
    });
  });

  it('keeps a rating on the pending message itself but never its answer fields', async () => {
    const store = makeStore([runningStored()]);
    const { service } = makeService({ store });

    await service.saveClientConversation(context, {
      id: 'bucket/conv',
      messages: [
        {
          ...runningStored(),
          content: 'client text',
          rating: -1,
          backgroundGeneration: undefined,
        },
      ],
    } as never);

    expect(store.messages[0]).toMatchObject({
      content: '',
      rating: -1,
      backgroundGeneration: { status: BackgroundGenerationStatus.Pending },
    });
  });

  it('re-inserts the pending message when the body dropped it', async () => {
    const store = makeStore([olderAnswer, runningStored()]);
    const { service } = makeService({ store });

    await service.saveClientConversation(context, {
      id: 'bucket/conv',
      prompt: 'new prompt',
      messages: [olderAnswer],
    } as never);

    expect(store.messages).toHaveLength(2);
    expect(store.messages[1].backgroundGeneration?.generationId).toBe(GEN);
  });

  it('saves a body without a pending message conditionally and strips client-sent markers', async () => {
    const store = makeStore([olderAnswer]);
    const { service } = makeService({ store });

    await service.saveClientConversation(context, {
      id: 'bucket/conv',
      messages: [olderAnswer, pendingMessage('forged')],
    } as never);

    expect(store.mocks.saveConversationIfMatch).toHaveBeenCalledWith(
      'conv',
      'tok',
      'bucket',
      expect.anything(),
      '"v1"',
    );
    expect(store.messages[1].backgroundGeneration?.status).toBe(
      BackgroundGenerationStatus.Failed,
    );
  });

  it('never overwrites a placeholder saved between the read and the write', async () => {
    const store = makeStore([olderAnswer]);
    const { service } = makeService({ store });
    store.mocks.saveConversationIfMatch.mockImplementationOnce(async () => {
      store.setMessages([olderAnswer, runningStored()]);
      return { isSaved: false };
    });

    await service.saveClientConversation(context, {
      id: 'bucket/conv',
      messages: [{ ...olderAnswer, rating: 1 }],
    } as never);

    expect(store.messages).toHaveLength(2);
    expect(store.messages[1].backgroundGeneration?.status).toBe(
      BackgroundGenerationStatus.Pending,
    );
  });

  it('puts back the question and the pending answer that a stale tab does not have', async () => {
    const question: ConversationMessageDto = {
      role: ConversationMessageRole.User,
      content: 'second question',
      timestamp: 't1',
    };
    const store = makeStore([
      { role: ConversationMessageRole.User, content: 'q1', timestamp: 't' },
      olderAnswer,
      question,
      runningStored(),
    ]);
    const { service } = makeService({ store });

    await service.saveClientConversation(context, {
      id: 'bucket/conv',
      messages: [
        { role: ConversationMessageRole.User, content: 'q1', timestamp: 't' },
        { ...olderAnswer, rating: 1 },
      ],
    } as never);

    expect(store.messages.map((message) => message.content)).toEqual([
      'q1',
      'older',
      'second question',
      '',
    ]);
    expect(store.messages[1]).toMatchObject({ rating: 1 });
    expect(store.messages[3].backgroundGeneration?.generationId).toBe(GEN);
  });

  it('keeps the title LLM naming already stored', async () => {
    const store = makeStore([olderAnswer]);
    store.setConversation({ name: 'LLM title', llmNamingDone: true });
    const { service } = makeService({ store });

    await service.saveClientConversation(context, {
      id: 'bucket/conv',
      name: 'stale name',
      messages: [olderAnswer],
    } as never);

    expect(store.conversation).toMatchObject({
      name: 'LLM title',
      llmNamingDone: true,
    });
  });

  it('replaces an old answer a tab still shows where a regenerate is now pending', async () => {
    const store = makeStore([
      { role: ConversationMessageRole.User, content: 'q1', timestamp: 't' },
      runningStored(),
    ]);
    const { service } = makeService({ store });
    const oldAnswer = {
      ...olderAnswer,
      content: 'old answer',
      backgroundGeneration: {
        generationId: 'gen-0',
        status: BackgroundGenerationStatus.Completed,
        startedAt: 1,
      },
    };

    await service.saveClientConversation(context, {
      id: 'bucket/conv',
      messages: [
        { role: ConversationMessageRole.User, content: 'q1', timestamp: 't' },
        { ...oldAnswer, rating: 1 },
      ],
    } as never);

    expect(store.messages).toHaveLength(2);
    expect(store.messages[1]).toMatchObject({
      content: '',
      backgroundGeneration: { generationId: GEN },
    });
    expect((store.messages[1] as { rating?: number }).rating).toBeUndefined();
  });

  it('keeps a finished answer when a tab without the marker saves its copy', async () => {
    const stopped = {
      ...runningStored(),
      content: 'stopped text',
      wasStoppedByUser: true,
      backgroundGeneration: {
        generationId: GEN,
        status: BackgroundGenerationStatus.Stopped,
        startedAt: 1,
      },
    };
    const question = {
      role: ConversationMessageRole.User,
      content: 'q',
      timestamp: 't',
    };
    const store = makeStore([question, stopped]);
    const { service } = makeService({ store });

    await service.saveClientConversation(context, {
      id: 'bucket/conv',
      messages: [
        question,
        {
          role: ConversationMessageRole.Assistant,
          content: 'still streaming tex',
          timestamp: 't1',
          rating: 1,
        },
      ],
    } as never);

    expect(store.messages[1]).toMatchObject({
      content: 'stopped text',
      rating: 1,
      backgroundGeneration: { status: BackgroundGenerationStatus.Stopped },
    });
  });

  it('never moves a finished answer onto another answer after earlier messages were deleted', async () => {
    const finished = {
      ...runningStored(),
      content: 'background answer',
      backgroundGeneration: {
        generationId: GEN,
        status: BackgroundGenerationStatus.Completed,
        startedAt: 1,
      },
    };
    const later = {
      role: ConversationMessageRole.User,
      content: 'u2',
      timestamp: 't2',
    };
    const otherAnswer = {
      role: ConversationMessageRole.Assistant,
      content: 'other model answer',
      timestamp: 't3',
    };
    const store = makeStore([
      { role: ConversationMessageRole.User, content: 'u0', timestamp: 't0' },
      finished,
      later,
      otherAnswer,
    ]);
    const { service } = makeService({ store });

    await service.saveClientConversation(context, {
      id: 'bucket/conv',
      messages: [later, otherAnswer],
    } as never);

    expect(store.messages).toEqual([later, otherAnswer]);
  });

  it('never turns a finished answer back into a failed one from a stale pending copy', async () => {
    const finished = {
      ...runningStored(),
      content: 'Hello world',
      backgroundGeneration: {
        generationId: GEN,
        status: BackgroundGenerationStatus.Completed,
        startedAt: 1,
      },
    };
    const store = makeStore([finished]);
    const { service } = makeService({ store });

    await service.saveClientConversation(context, {
      id: 'bucket/conv',
      messages: [{ ...runningStored(), content: 'Hel', rating: 1 }],
    } as never);

    expect(store.messages[0]).toMatchObject({
      content: 'Hello world',
      rating: 1,
      backgroundGeneration: { status: BackgroundGenerationStatus.Completed },
    });
  });

  it('refuses with 503 and writes nothing when the conversation cannot be read', async () => {
    const store = makeStore([olderAnswer]);
    store.mocks.readConversationWithEtag.mockRejectedValueOnce(
      new Error('storage down'),
    );
    const { service } = makeService({ store });

    await expect(
      service.saveClientConversation(context, { messages: [] } as never),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(store.mocks.saveConversationIfMatch).not.toHaveBeenCalled();
    expect(store.mocks.saveConversation).not.toHaveBeenCalled();
  });

  it('creates a conversation that does not exist yet with the unconditional save', async () => {
    const store = makeStore();
    store.delete();
    const { service } = makeService({ store });

    await service.saveClientConversation(context, {
      id: 'bucket/conv',
      messages: [olderAnswer, pendingMessage('forged')],
    } as never);

    expect(store.mocks.saveConversation).toHaveBeenCalled();
    expect(store.mocks.saveConversationIfMatch).not.toHaveBeenCalled();
    expect(store.messages[1].backgroundGeneration?.status).toBe(
      BackgroundGenerationStatus.Failed,
    );
  });

  it('re-reads and merges again after a concurrent change', async () => {
    const store = makeStore([olderAnswer, runningStored()]);
    store.failures.conflicts = 1;
    const { service } = makeService({ store });

    await service.saveClientConversation(context, {
      id: 'bucket/conv',
      messages: [{ ...olderAnswer, rating: 1 }, runningStored()],
    } as never);

    expect(store.messages[0]).toMatchObject({ rating: 1 });
    expect(store.mocks.saveConversationIfMatch).toHaveBeenCalledTimes(2);
  });

  it('falls back to the unconditional save when conflicts persist and nothing is pending', async () => {
    const store = makeStore([olderAnswer]);
    store.failures.conflicts = 3;
    const { service } = makeService({ store });

    await service.saveClientConversation(context, {
      id: 'bucket/conv',
      messages: [{ ...olderAnswer, rating: 1 }],
    } as never);

    expect(store.mocks.saveConversation).toHaveBeenCalledTimes(1);
    expect(store.messages[0]).toMatchObject({ rating: 1 });
  });

  it('keeps a placeholder written during the last conflict instead of saving over it', async () => {
    const store = makeStore([olderAnswer]);
    store.failures.conflicts = 3;
    const conditionalSave =
      store.mocks.saveConversationIfMatch.getMockImplementation();
    store.mocks.saveConversationIfMatch.mockImplementation(async (...args) => {
      const result = await conditionalSave?.(...args);
      if (store.mocks.saveConversationIfMatch.mock.calls.length === 3) {
        store.setMessages([olderAnswer, runningStored()]);
      }
      return result as never;
    });
    const { service } = makeService({ store });

    await expect(
      service.saveClientConversation(context, {
        id: 'bucket/conv',
        messages: [{ ...olderAnswer, rating: 1 }],
      } as never),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(store.mocks.saveConversation).not.toHaveBeenCalled();
    expect(store.messages[1].backgroundGeneration?.status).toBe(
      BackgroundGenerationStatus.Pending,
    );
  });

  it('fails with 503 when conflicts persist while an answer is pending', async () => {
    const store = makeStore([olderAnswer, runningStored()]);
    store.failures.conflicts = 3;
    const { service } = makeService({ store });

    await expect(
      service.saveClientConversation(context, {
        id: 'bucket/conv',
        messages: [{ ...olderAnswer, rating: 1 }, runningStored()],
      } as never),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(store.mocks.saveConversation).not.toHaveBeenCalled();
  });
});

describe('BackgroundGenerationService.saveClientConversation — settling a foreground generation', () => {
  const context = { conversationPath: 'conv', token: 'tok', bucket: 'bucket' };
  const FG = '4b2c8f1e-7d3a-4c5b-9e2f-0a1b2c3d4e5f';
  const question: ConversationMessageDto = {
    role: ConversationMessageRole.User,
    content: 'q1',
    timestamp: 't0',
  };
  const placeholder = (): ConversationMessageDto => ({
    role: ConversationMessageRole.Assistant,
    content: '',
    timestamp: 't1',
    foregroundGeneration: {
      generationId: FG,
      startedAt: 1,
      expiresAt: Date.now() + 3_600_000,
    },
  });
  const recovered = {
    id: 'bucket/conv',
    messages: [
      question,
      {
        role: ConversationMessageRole.Assistant,
        content: 'Final answer',
        timestamp: 't1',
      },
    ],
  } as never;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('stores the recovered answer over the live marker it settles and counts it', async () => {
    const outcomes = vi.spyOn(foregroundGenerationOutcomesTotal, 'add');
    const store = makeStore([question, placeholder()]);
    const { service } = makeService({ store });

    await service.saveClientConversation(context, recovered, {
      settlesGenerationId: FG,
    });

    expect(store.messages[1]).toEqual({
      role: ConversationMessageRole.Assistant,
      content: 'Final answer',
      timestamp: 't1',
    });
    expect(outcomes).toHaveBeenCalledWith(1, {
      outcome: ForegroundGenerationOutcome.ClientSettled,
    });
  });

  it('keeps the placeholder of a generation this instance still runs', async () => {
    const outcomes = vi.spyOn(foregroundGenerationOutcomesTotal, 'add');
    const store = makeStore([question, placeholder()]);
    const { service, generationService } = makeService({ store });
    vi.mocked(generationService.isForegroundGenerationRunning).mockReturnValue(
      true,
    );

    await service.saveClientConversation(context, recovered, {
      settlesGenerationId: FG,
    });

    expect(
      generationService.isForegroundGenerationRunning,
    ).toHaveBeenCalledWith('bucket/conv', FG);
    expect(store.messages[1]).toMatchObject({
      content: '',
      foregroundGeneration: { generationId: FG },
    });
    expect(outcomes).not.toHaveBeenCalled();
  });

  it('keeps the placeholder for a save without a settlement', async () => {
    const store = makeStore([question, placeholder()]);
    const { service } = makeService({ store });

    await service.saveClientConversation(context, recovered);

    expect(store.messages[1]).toMatchObject({
      content: '',
      foregroundGeneration: { generationId: FG },
    });
  });

  it('keeps an already stored answer over a stale settlement', async () => {
    const outcomes = vi.spyOn(foregroundGenerationOutcomesTotal, 'add');
    const finished: ConversationMessageDto = {
      role: ConversationMessageRole.Assistant,
      content: 'Stored answer',
      timestamp: 't1',
    };
    const store = makeStore([question, finished]);
    const { service } = makeService({ store });

    await service.saveClientConversation(
      context,
      {
        id: 'bucket/conv',
        messages: [question, { ...placeholder(), content: 'Stale text' }],
      } as never,
      { settlesGenerationId: FG },
    );

    expect(store.messages[1]).toEqual(finished);
    expect(outcomes).not.toHaveBeenCalled();
  });
});
