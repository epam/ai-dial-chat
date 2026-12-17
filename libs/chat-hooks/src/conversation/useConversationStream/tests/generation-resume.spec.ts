import type { Conversation } from '@epam/ai-dial-chat-shared';
import {
  BackgroundGenerationStatus,
  MessageRole,
  StageStatus,
} from '@epam/ai-dial-chat-shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_GENERATION_INTERRUPTED_ERROR_MESSAGE } from '../../create-chat-stream-api';
import type { BufferedGeneration } from '../buffered-generation';
import {
  createResumeIfAwaitingGeneration,
  fetchConversationForRecovery,
  findLiveForegroundMessageIndex,
  findPendingBackgroundMessageIndex,
  isAwaitingGenerationResume,
} from '../generation-resume';
import type { ConversationStreamTransport } from '../useConversationStream';

const makeConversation = (
  overrides: Partial<Conversation> = {},
): Conversation =>
  ({
    id: 'bucket/gpt-4o__Hello',
    folderId: 'bucket',
    name: 'Hello',
    model: { id: 'gpt-4o' },
    prompt: '',
    temperature: 1,
    messages: [
      {
        role: MessageRole.User,
        content: 'Hello',
        timestamp: new Date().toISOString(),
      },
      {
        role: MessageRole.Assistant,
        content: '',
        timestamp: new Date().toISOString(),
      },
    ],
    lastActivityDate: Date.now(),
    updatedAt: Date.now(),
    selectedAddons: [],
    assistantModelId: 'gpt-4o',
    ...overrides,
  }) as Conversation;

describe('isAwaitingGenerationResume', () => {
  it('returns true when the last message is an empty assistant placeholder', () => {
    expect(isAwaitingGenerationResume(makeConversation())).toBe(true);
  });

  it('returns false when the last assistant message has content', () => {
    expect(
      isAwaitingGenerationResume(
        makeConversation({
          messages: [
            {
              role: MessageRole.User,
              content: 'Hello',
              timestamp: new Date().toISOString(),
            },
            {
              role: MessageRole.Assistant,
              content: 'Hi there',
              timestamp: new Date().toISOString(),
            },
          ],
        }),
      ),
    ).toBe(false);
  });

  it('returns false when the placeholder has a streamErrorMessage (empty string — error with no specific text)', () => {
    expect(
      isAwaitingGenerationResume(
        makeConversation({
          messages: [
            {
              role: MessageRole.User,
              content: 'Hello',
              timestamp: new Date().toISOString(),
            },
            {
              role: MessageRole.Assistant,
              content: '',
              timestamp: new Date().toISOString(),
              streamErrorMessage: '',
            },
          ],
        }),
      ),
    ).toBe(false);
  });

  it('returns false when the placeholder has a streamErrorMessage', () => {
    expect(
      isAwaitingGenerationResume(
        makeConversation({
          messages: [
            {
              role: MessageRole.User,
              content: 'Hello',
              timestamp: new Date().toISOString(),
            },
            {
              role: MessageRole.Assistant,
              content: '',
              timestamp: new Date().toISOString(),
              streamErrorMessage: 'Generation failed',
            },
          ],
        }),
      ),
    ).toBe(false);
  });

  it('returns false when the placeholder is flagged wasStoppedByUser', () => {
    expect(
      isAwaitingGenerationResume(
        makeConversation({
          messages: [
            {
              role: MessageRole.User,
              content: 'Hello',
              timestamp: new Date().toISOString(),
            },
            {
              role: MessageRole.Assistant,
              content: '',
              timestamp: new Date().toISOString(),
              wasStoppedByUser: true,
            },
          ],
        }),
      ),
    ).toBe(false);
  });

  it('returns false when the last assistant message has only attachments (image generation produces no text)', () => {
    expect(
      isAwaitingGenerationResume(
        makeConversation({
          messages: [
            {
              role: MessageRole.User,
              content: 'Draw a cat',
              timestamp: new Date().toISOString(),
            },
            {
              role: MessageRole.Assistant,
              content: '',
              timestamp: new Date().toISOString(),
              custom_content: {
                attachments: [
                  { title: 'cat.png', type: 'image/png', url: 'files/cat.png' },
                ],
              },
            },
          ],
        }),
      ),
    ).toBe(false);
  });

  it('returns false when the last assistant message has only stages', () => {
    expect(
      isAwaitingGenerationResume(
        makeConversation({
          messages: [
            {
              role: MessageRole.User,
              content: 'Draw a cat',
              timestamp: new Date().toISOString(),
            },
            {
              role: MessageRole.Assistant,
              content: '',
              timestamp: new Date().toISOString(),
              custom_content: {
                stages: [
                  {
                    index: 0,
                    name: 'Generating image',
                    status: StageStatus.Completed,
                  },
                ],
              },
            },
          ],
        }),
      ),
    ).toBe(false);
  });

  it('returns false when the last assistant message carries a responseId but no text', () => {
    expect(
      isAwaitingGenerationResume(
        makeConversation({
          messages: [
            {
              role: MessageRole.User,
              content: 'Draw a cat',
              timestamp: new Date().toISOString(),
            },
            {
              role: MessageRole.Assistant,
              content: '',
              timestamp: new Date().toISOString(),
              responseId: 'resp-1',
            },
          ],
        }),
      ),
    ).toBe(false);
  });

  it('returns true when the placeholder carries an empty custom_content', () => {
    expect(
      isAwaitingGenerationResume(
        makeConversation({
          messages: [
            {
              role: MessageRole.User,
              content: 'Draw a cat',
              timestamp: new Date().toISOString(),
            },
            {
              role: MessageRole.Assistant,
              content: '',
              timestamp: new Date().toISOString(),
              custom_content: { attachments: [], stages: [] },
            },
          ],
        }),
      ),
    ).toBe(true);
  });

  it('returns false when the last assistant message carries only custom_fields.configuration', () => {
    expect(
      isAwaitingGenerationResume(
        makeConversation({
          messages: [
            {
              role: MessageRole.User,
              content: 'Research this',
              timestamp: new Date().toISOString(),
            },
            {
              role: MessageRole.Assistant,
              content: '',
              timestamp: new Date().toISOString(),
              custom_fields: { configuration: { deep_research: true } },
            },
          ],
        }),
      ),
    ).toBe(false);
  });

  it('returns false when last message is from the user', () => {
    expect(
      isAwaitingGenerationResume(
        makeConversation({
          messages: [
            {
              role: MessageRole.User,
              content: 'Hello',
              timestamp: new Date().toISOString(),
            },
          ],
        }),
      ),
    ).toBe(false);
  });

  it('returns false when there are no messages', () => {
    expect(isAwaitingGenerationResume(makeConversation({ messages: [] }))).toBe(
      false,
    );
  });
});

describe('createResumeIfAwaitingGeneration — options', () => {
  const CONVERSATION_ID = 'bucket/gpt-4o__Hello';
  const PATH = 'gpt-4o__Hello';
  const encoder = new TextEncoder();

  /** An SSE stream the test pushes attach events into. */
  const makeEventStream = () => {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({
      start(streamController) {
        controller = streamController;
      },
    });
    return {
      stream,
      emit: (event: unknown) =>
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
        ),
      end: () => controller.close(),
    };
  };

  const makeHarness = (
    transportOverrides: Partial<ConversationStreamTransport> = {},
    depsOverrides: Partial<
      Parameters<typeof createResumeIfAwaitingGeneration>[0]
    > = {},
  ) => {
    const transport: ConversationStreamTransport = {
      streamCompletion: vi.fn(),
      stopCompletion: vi.fn(),
      watchConversation: vi.fn().mockRejectedValue(new Error('no watch')),
      attachToGeneration: vi.fn().mockRejectedValue(new Error('no attach')),
      getConversation: vi.fn().mockResolvedValue(
        makeConversation({
          messages: [
            {
              role: MessageRole.User,
              content: 'Hello',
              timestamp: new Date().toISOString(),
            },
            {
              role: MessageRole.Assistant,
              content: 'Final answer',
              timestamp: new Date().toISOString(),
            },
          ],
        }),
      ),
      ...transportOverrides,
    };
    const bufferedGenerationsRef = {
      current: new Map<string, BufferedGeneration>(),
    };
    const resumingPathsRef = { current: new Set<string>() };
    const conversationRef = { current: null as Conversation | null };
    const resume = createResumeIfAwaitingGeneration({
      transport,
      setConversation: vi.fn(),
      conversationRef,
      resumingPathsRef,
      bufferedGenerationsRef,
      addStreamingPath: vi.fn(),
      removeStreamingPath: vi.fn(),
      isPathDisplayed: () => true,
      ...depsOverrides,
    });
    return { transport, bufferedGenerationsRef, resumingPathsRef, resume };
  };

  const partialMessage = {
    role: MessageRole.Assistant,
    content: 'Partial answer so far',
    timestamp: new Date().toISOString(),
  };

  it('seeds the buffered message with the supplied live partial instead of the stored placeholder', () => {
    const { bufferedGenerationsRef, resume } = makeHarness();

    resume(CONVERSATION_ID, makeConversation(), {
      seedMessage: partialMessage,
    });

    expect(bufferedGenerationsRef.current.get(PATH)?.message).toBe(
      partialMessage,
    );
  });

  it('calls onSettled once after the attach stream reports done and the reload is applied', async () => {
    const events = makeEventStream();
    const { transport, resume } = makeHarness({
      attachToGeneration: vi.fn().mockResolvedValue(events.stream),
    });
    const onSettled = vi.fn();

    resume(CONVERSATION_ID, makeConversation(), { onSettled });
    await vi.waitFor(() =>
      expect(transport.attachToGeneration).toHaveBeenCalled(),
    );
    events.emit({ type: 'snapshot', message: partialMessage });
    expect(onSettled).not.toHaveBeenCalled();
    events.emit({ type: 'done' });

    await vi.waitFor(() => expect(onSettled).toHaveBeenCalledOnce());
    expect(transport.getConversation).toHaveBeenCalledOnce();
  });

  it('calls onSettled once after falling back to a final check when neither attach nor watch is available', async () => {
    const { transport, resume } = makeHarness();
    const onSettled = vi.fn();

    resume(CONVERSATION_ID, makeConversation(), { onSettled });

    await vi.waitFor(() => expect(onSettled).toHaveBeenCalledOnce());
    expect(transport.getConversation).toHaveBeenCalledOnce();
  });

  it('calls onSettled when a newer generation takes over the path mid-attach', async () => {
    const events = makeEventStream();
    const { bufferedGenerationsRef, resume, transport } = makeHarness({
      attachToGeneration: vi.fn().mockResolvedValue(events.stream),
    });
    const onSettled = vi.fn();

    resume(CONVERSATION_ID, makeConversation(), { onSettled });
    await vi.waitFor(() =>
      expect(transport.attachToGeneration).toHaveBeenCalled(),
    );
    bufferedGenerationsRef.current.set(PATH, {
      generationId: 'newer',
      messageIndex: 1,
      message: partialMessage,
    });
    events.emit({ type: 'chunk', chunk: {} });

    await vi.waitFor(() => expect(onSettled).toHaveBeenCalledOnce());
    expect(bufferedGenerationsRef.current.get(PATH)?.generationId).toBe(
      'newer',
    );
  });

  it('queues replayed chunks on the frame scheduler and flushes them when the replay ends', async () => {
    const events = makeEventStream();
    const setConversation = vi.fn();
    const frameScheduler = {
      schedule: vi.fn(),
      flush: vi.fn(),
      cancel: vi.fn(),
      cancelAll: vi.fn(),
    };
    const { transport, bufferedGenerationsRef, resume } = makeHarness(
      { attachToGeneration: vi.fn().mockResolvedValue(events.stream) },
      { setConversation, frameScheduler },
    );
    const onSettled = vi.fn();

    resume(CONVERSATION_ID, makeConversation(), { onSettled });
    await vi.waitFor(() =>
      expect(transport.attachToGeneration).toHaveBeenCalled(),
    );
    const textChunk = (content: string) => ({
      type: 'chunk',
      chunk: {
        id: 'response-1',
        object: 'chat.completion.chunk',
        choices: [{ index: 0, finish_reason: null, delta: { content } }],
      },
    });
    events.emit(textChunk('a'));
    events.emit(textChunk('b'));

    await vi.waitFor(() =>
      expect(frameScheduler.schedule).toHaveBeenCalledTimes(2),
    );
    expect(frameScheduler.schedule).toHaveBeenCalledWith(
      PATH,
      expect.any(Function),
    );
    expect(setConversation).not.toHaveBeenCalled();
    expect(bufferedGenerationsRef.current.get(PATH)?.message.content).toBe(
      'ab',
    );

    events.emit({ type: 'done' });
    await vi.waitFor(() => expect(onSettled).toHaveBeenCalledOnce());
    expect(frameScheduler.flush).toHaveBeenCalledWith(PATH);
  });

  it('calls onSettled immediately when the conversation is not awaiting a generation', () => {
    const { transport, resume } = makeHarness();
    const onSettled = vi.fn();

    resume(
      CONVERSATION_ID,
      makeConversation({
        messages: [
          {
            role: MessageRole.User,
            content: 'Hello',
            timestamp: new Date().toISOString(),
          },
        ],
      }),
      { onSettled },
    );

    expect(onSettled).toHaveBeenCalledOnce();
    expect(transport.attachToGeneration).not.toHaveBeenCalled();
  });

  it('stays a no-op for a path another caller already reserved, unless told to skip the dedupe', async () => {
    const { transport, resumingPathsRef, resume } = makeHarness();
    resumingPathsRef.current.add(PATH);

    resume(CONVERSATION_ID, makeConversation());
    expect(transport.attachToGeneration).not.toHaveBeenCalled();

    resume(CONVERSATION_ID, makeConversation(), { skipDedupe: true });
    await vi.waitFor(() =>
      expect(transport.attachToGeneration).toHaveBeenCalledOnce(),
    );
  });
});

describe('background generation resume', () => {
  const CONVERSATION_ID = 'bucket/gpt-4o__Hello';
  const PATH = 'gpt-4o__Hello';
  const encoder = new TextEncoder();
  const user = {
    role: MessageRole.User,
    content: 'Hello',
    timestamp: new Date().toISOString(),
  };
  const background = (status: BackgroundGenerationStatus) => ({
    role: MessageRole.Assistant,
    content: '',
    timestamp: new Date().toISOString(),
    responseId: 'dial_r1',
    backgroundGeneration: { generationId: 'gen-1', status, startedAt: 1 },
  });
  const statusMessage = {
    role: MessageRole.Status,
    content: '',
    timestamp: new Date().toISOString(),
  };

  it('treats a pending background message with a responseId as awaiting resume', () => {
    expect(
      isAwaitingGenerationResume(
        makeConversation({
          messages: [user, background(BackgroundGenerationStatus.Pending)],
        }),
      ),
    ).toBe(true);
  });

  it('finds a pending background message even when a status message follows it', () => {
    const conversation = makeConversation({
      messages: [
        user,
        background(BackgroundGenerationStatus.Pending),
        statusMessage,
      ],
    });

    expect(isAwaitingGenerationResume(conversation)).toBe(true);
    expect(findPendingBackgroundMessageIndex(conversation)).toBe(1);
  });

  it.each([
    BackgroundGenerationStatus.Completed,
    BackgroundGenerationStatus.Stopped,
    BackgroundGenerationStatus.Failed,
  ])('does not resume a background message whose status is %s', (status) => {
    expect(
      isAwaitingGenerationResume(
        makeConversation({ messages: [user, background(status)] }),
      ),
    ).toBe(false);
  });

  it('applies replayed chunks at the pending message and leaves the status message after it unchanged', async () => {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({
      start(streamController) {
        controller = streamController;
      },
    });
    const emit = (event: unknown) =>
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
    const conversation = makeConversation({
      messages: [
        user,
        background(BackgroundGenerationStatus.Pending),
        statusMessage,
      ],
    });
    let displayed: Conversation = conversation;
    const setConversation = vi.fn((update: unknown) => {
      displayed =
        typeof update === 'function'
          ? (update as (prev: Conversation) => Conversation)(displayed)
          : (update as Conversation);
    });
    const bufferedGenerationsRef = {
      current: new Map<string, BufferedGeneration>(),
    };
    const resume = createResumeIfAwaitingGeneration({
      transport: {
        streamCompletion: vi.fn(),
        stopCompletion: vi.fn(),
        watchConversation: vi.fn().mockRejectedValue(new Error('no watch')),
        attachToGeneration: vi.fn().mockResolvedValue(stream),
        getConversation: vi.fn().mockReturnValue(new Promise(() => undefined)),
      },
      setConversation: setConversation as never,
      conversationRef: { current: conversation },
      resumingPathsRef: { current: new Set<string>() },
      bufferedGenerationsRef,
      addStreamingPath: vi.fn(),
      removeStreamingPath: vi.fn(),
      isPathDisplayed: () => true,
    });

    resume(CONVERSATION_ID, conversation);
    emit({
      type: 'snapshot',
      message: background(BackgroundGenerationStatus.Pending),
    });
    emit({
      type: 'chunk',
      chunk: { choices: [{ delta: { content: 'Hello' } }] },
    });
    emit({
      type: 'chunk',
      chunk: { choices: [{ delta: { content: ' world' } }] },
    });

    await vi.waitFor(() => {
      expect(displayed.messages[1].content).toBe('Hello world');
    });
    expect(bufferedGenerationsRef.current.get(PATH)?.messageIndex).toBe(1);
    expect(displayed.messages[2]).toEqual(statusMessage);
    expect(displayed.messages).toHaveLength(3);
  });

  it('shows no more replayed text once the user stopped the resumed generation', async () => {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({
      start(streamController) {
        controller = streamController;
      },
    });
    const emit = (event: unknown) =>
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
    const conversation = makeConversation({
      messages: [user, background(BackgroundGenerationStatus.Pending)],
    });
    let displayed: Conversation = conversation;
    const setConversation = vi.fn((update: unknown) => {
      displayed =
        typeof update === 'function'
          ? (update as (prev: Conversation) => Conversation)(displayed)
          : (update as Conversation);
    });
    const stoppedGenerationIdsRef = { current: new Set<string>() };
    const resume = createResumeIfAwaitingGeneration({
      transport: {
        streamCompletion: vi.fn(),
        stopCompletion: vi.fn(),
        watchConversation: vi.fn().mockRejectedValue(new Error('no watch')),
        attachToGeneration: vi.fn().mockResolvedValue(stream),
        getConversation: vi.fn().mockResolvedValue(
          makeConversation({
            messages: [
              user,
              {
                ...background(BackgroundGenerationStatus.Stopped),
                content: 'Hello',
              },
            ],
          }),
        ),
      },
      setConversation: setConversation as never,
      conversationRef: { current: conversation },
      resumingPathsRef: { current: new Set<string>() },
      bufferedGenerationsRef: {
        current: new Map<string, BufferedGeneration>(),
      },
      addStreamingPath: vi.fn(),
      removeStreamingPath: vi.fn(),
      isPathDisplayed: () => true,
      stoppedGenerationIdsRef,
    });

    resume(CONVERSATION_ID, conversation);
    emit({
      type: 'chunk',
      chunk: { choices: [{ delta: { content: 'Hello' } }] },
    });
    await vi.waitFor(() => {
      expect(displayed.messages[1].content).toBe('Hello');
    });
    stoppedGenerationIdsRef.current.add('gen-1');
    emit({
      type: 'chunk',
      chunk: { choices: [{ delta: { content: ' world' } }] },
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(displayed.messages[1].content).toBe('Hello');

    emit({ type: 'stopped' });
    await vi.waitFor(() => {
      expect(stoppedGenerationIdsRef.current.has('gen-1')).toBe(false);
    });
    expect(displayed.messages[1].content).toBe('Hello');
  });
});

describe('createResumeIfAwaitingGeneration — watch fallback', () => {
  const CONVERSATION_ID = 'bucket/gpt-4o__Hello';
  const encoder = new TextEncoder();

  const finishedConversation = () =>
    makeConversation({
      messages: [
        {
          role: MessageRole.User,
          content: 'Hello',
          timestamp: new Date().toISOString(),
        },
        {
          role: MessageRole.Assistant,
          content: 'Final answer',
          timestamp: new Date().toISOString(),
        },
      ],
    });

  /** A watch stream the test pushes resource-update events into; never ends on its own. */
  const makeWatchStream = () => {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({
      start(streamController) {
        controller = streamController;
      },
    });
    return {
      stream,
      emitUpdate: () =>
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ action: 'UPDATE' })}\n\n`),
        ),
    };
  };

  const makeHarness = (
    getConversation: ConversationStreamTransport['getConversation'],
  ) => {
    const watch = makeWatchStream();
    let watchSignal: AbortSignal | undefined;
    const transport: ConversationStreamTransport = {
      streamCompletion: vi.fn(),
      stopCompletion: vi.fn(),
      attachToGeneration: vi.fn().mockRejectedValue(new Error('no attach')),
      watchConversation: vi.fn((_path: string, signal: AbortSignal) => {
        watchSignal = signal;
        return Promise.resolve(watch.stream);
      }),
      getConversation,
    };
    const setConversation = vi.fn();
    const resume = createResumeIfAwaitingGeneration({
      transport,
      setConversation,
      conversationRef: { current: null },
      resumingPathsRef: { current: new Set<string>() },
      bufferedGenerationsRef: {
        current: new Map<string, BufferedGeneration>(),
      },
      addStreamingPath: vi.fn(),
      removeStreamingPath: vi.fn(),
      isPathDisplayed: () => true,
    });
    return {
      transport,
      setConversation,
      resume,
      watch,
      getWatchSignal: () => watchSignal,
    };
  };

  it('finishes as soon as the watch opens when the generation had already finished', async () => {
    const finished = finishedConversation();
    const { resume, setConversation, getWatchSignal } = makeHarness(
      vi.fn().mockResolvedValue(finished),
    );
    const onSettled = vi.fn();

    resume(CONVERSATION_ID, makeConversation(), { onSettled });

    await vi.waitFor(() => expect(onSettled).toHaveBeenCalledOnce());
    expect(setConversation).toHaveBeenCalledWith(finished);
    expect(getWatchSignal()?.aborted).toBe(true);
  });

  it('keeps watching when the generation is still running once the watch opens', async () => {
    const finished = finishedConversation();
    const getConversation = vi
      .fn()
      .mockResolvedValueOnce(makeConversation())
      .mockResolvedValue(finished);
    const { resume, setConversation, watch } = makeHarness(getConversation);
    const onSettled = vi.fn();

    resume(CONVERSATION_ID, makeConversation(), { onSettled });
    await vi.waitFor(() => expect(getConversation).toHaveBeenCalledOnce());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onSettled).not.toHaveBeenCalled();

    watch.emitUpdate();

    await vi.waitFor(() => expect(onSettled).toHaveBeenCalledOnce());
    expect(setConversation).toHaveBeenCalledWith(finished);
  });

  it('keeps watching when the check made once the watch opens fails', async () => {
    const finished = finishedConversation();
    const getConversation = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(finished);
    const { resume, setConversation, watch } = makeHarness(getConversation);
    const onSettled = vi.fn();

    resume(CONVERSATION_ID, makeConversation(), { onSettled });
    await vi.waitFor(() => expect(getConversation).toHaveBeenCalledOnce());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onSettled).not.toHaveBeenCalled();

    watch.emitUpdate();

    await vi.waitFor(() => expect(onSettled).toHaveBeenCalledOnce());
    expect(setConversation).toHaveBeenCalledWith(finished);
  });
});

describe('createResumeIfAwaitingGeneration — live marker expiry', () => {
  const CONVERSATION_ID = 'bucket/gpt-4o__Hello';
  const encoder = new TextEncoder();
  const NOW = Date.UTC(2026, 10, 11, 14, 0, 0);

  const withMarker = (expiresAt: number): Conversation => {
    const conversation = makeConversation();
    conversation.messages[1] = {
      ...conversation.messages[1],
      foregroundGeneration: {
        generationId: 'gen-1',
        startedAt: NOW,
        expiresAt,
      },
    } as Conversation['messages'][number];
    return conversation;
  };

  const settledConversation = (): Conversation =>
    makeConversation({
      messages: [
        {
          role: MessageRole.User,
          content: 'Hello',
          timestamp: new Date().toISOString(),
        },
        {
          role: MessageRole.Assistant,
          content: '',
          streamErrorMessage: '',
          timestamp: new Date().toISOString(),
        },
      ],
    });

  const makeHarness = (
    getConversation: ConversationStreamTransport['getConversation'],
  ) => {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({
      start(streamController) {
        controller = streamController;
      },
    });
    const setConversation = vi.fn();
    const removeStreamingPath = vi.fn();
    const transport: ConversationStreamTransport = {
      streamCompletion: vi.fn(),
      stopCompletion: vi.fn(),
      attachToGeneration: vi.fn().mockRejectedValue(new Error('no attach')),
      watchConversation: vi.fn().mockResolvedValue(stream),
      getConversation,
    };
    const resume = createResumeIfAwaitingGeneration({
      transport,
      setConversation,
      conversationRef: { current: null },
      resumingPathsRef: { current: new Set<string>() },
      bufferedGenerationsRef: {
        current: new Map<string, BufferedGeneration>(),
      },
      addStreamingPath: vi.fn(),
      removeStreamingPath,
      isPathDisplayed: () => true,
    });
    return {
      resume,
      setConversation,
      removeStreamingPath,
      emitUpdate: () =>
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ action: 'UPDATE' })}\n\n`),
        ),
    };
  };

  afterEach(() => {
    vi.useRealTimers();
  });

  it('releases the chat when the marker expires without any update from the watch', async () => {
    vi.useFakeTimers({ now: NOW });
    const settled = settledConversation();
    const getConversation = vi
      .fn()
      .mockResolvedValueOnce(withMarker(NOW + 60_000))
      .mockResolvedValue(settled);
    const { resume, setConversation, removeStreamingPath } =
      makeHarness(getConversation);

    resume(CONVERSATION_ID, withMarker(NOW + 60_000));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(getConversation).toHaveBeenCalledTimes(1);
    expect(removeStreamingPath).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(31_500);

    expect(getConversation).toHaveBeenCalledTimes(2);
    expect(setConversation).toHaveBeenCalledWith(settled);
    expect(removeStreamingPath).toHaveBeenCalledOnce();
  });

  it('follows a shorter expiry that a Stop wrote, instead of waiting for the watch timeout', async () => {
    vi.useFakeTimers({ now: NOW });
    const settled = settledConversation();
    const getConversation = vi
      .fn()
      .mockResolvedValueOnce(withMarker(NOW + 30 * 60_000))
      .mockResolvedValueOnce(withMarker(NOW + 90_000))
      .mockResolvedValue(settled);
    const { resume, setConversation, removeStreamingPath, emitUpdate } =
      makeHarness(getConversation);

    resume(CONVERSATION_ID, withMarker(NOW + 30 * 60_000));
    await vi.advanceTimersByTimeAsync(10_000);
    emitUpdate();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(getConversation).toHaveBeenCalledTimes(2);
    expect(removeStreamingPath).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(81_000);

    expect(getConversation).toHaveBeenCalledTimes(3);
    expect(setConversation).toHaveBeenCalledWith(settled);
    expect(removeStreamingPath).toHaveBeenCalledOnce();
  });

  it('keeps the chat blocked when the marker is still live at the re-read', async () => {
    vi.useFakeTimers({ now: NOW });
    const getConversation = vi
      .fn()
      .mockResolvedValue(withMarker(NOW + 10 * 60_000));
    const { resume, removeStreamingPath } = makeHarness(getConversation);

    resume(CONVERSATION_ID, withMarker(NOW + 10 * 60_000));
    await vi.advanceTimersByTimeAsync(60_000);

    expect(removeStreamingPath).not.toHaveBeenCalled();
  });

  it('releases the chat as interrupted when the marker expired and only an empty placeholder is left', async () => {
    vi.useFakeTimers({ now: NOW });
    const getConversation = vi
      .fn()
      .mockResolvedValueOnce(withMarker(NOW + 60_000))
      .mockResolvedValue(makeConversation());
    const { resume, setConversation, removeStreamingPath } =
      makeHarness(getConversation);

    resume(CONVERSATION_ID, withMarker(NOW + 60_000), {
      shouldMarkOrphanedAsInterrupted: true,
    });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(removeStreamingPath).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(31_500);

    expect(removeStreamingPath).toHaveBeenCalledOnce();
    const update = setConversation.mock.calls.at(-1)?.[0] as (
      prev: Conversation,
    ) => Conversation;
    expect(
      update(makeConversation()).messages[1].streamErrorMessage,
    ).toBeTruthy();
  });

  it('keeps the chat blocked after the marker expired when orphans are not marked as interrupted', async () => {
    vi.useFakeTimers({ now: NOW });
    const getConversation = vi
      .fn()
      .mockResolvedValueOnce(withMarker(NOW + 60_000))
      .mockResolvedValue(makeConversation());
    const { resume, removeStreamingPath } = makeHarness(getConversation);

    resume(CONVERSATION_ID, withMarker(NOW + 60_000));
    await vi.advanceTimersByTimeAsync(62_000);

    expect(removeStreamingPath).not.toHaveBeenCalled();
  });

  it('follows the marker the caller saw when the first re-read of the watch fails', async () => {
    vi.useFakeTimers({ now: NOW });
    const settled = settledConversation();
    const getConversation = vi
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue(settled);
    const { resume, setConversation, removeStreamingPath } =
      makeHarness(getConversation);

    resume(CONVERSATION_ID, withMarker(NOW + 60_000));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(removeStreamingPath).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(31_500);

    expect(getConversation).toHaveBeenCalledTimes(2);
    expect(setConversation).toHaveBeenCalledWith(settled);
    expect(removeStreamingPath).toHaveBeenCalledOnce();
  });

  it('keeps the timer a watch update scheduled while an expiry re-read is in flight', async () => {
    vi.useFakeTimers({ now: NOW });
    const settled = settledConversation();
    let resolveInFlight!: (conversation: Conversation) => void;
    const getConversation = vi
      .fn()
      .mockResolvedValueOnce(withMarker(NOW + 60_000))
      .mockImplementationOnce(
        () =>
          new Promise<Conversation>((resolve) => {
            resolveInFlight = resolve;
          }),
      )
      .mockResolvedValueOnce(withMarker(NOW + 120_000))
      .mockResolvedValue(settled);
    const { resume, setConversation, removeStreamingPath, emitUpdate } =
      makeHarness(getConversation);

    resume(CONVERSATION_ID, withMarker(NOW + 60_000));
    await vi.advanceTimersByTimeAsync(61_500);
    expect(getConversation).toHaveBeenCalledTimes(2);

    emitUpdate();
    await vi.advanceTimersByTimeAsync(10);
    expect(getConversation).toHaveBeenCalledTimes(3);

    resolveInFlight(withMarker(NOW + 60_000));
    await vi.advanceTimersByTimeAsync(10);
    expect(removeStreamingPath).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(61_000);

    expect(getConversation).toHaveBeenCalledTimes(4);
    expect(setConversation).toHaveBeenCalledWith(settled);
    expect(removeStreamingPath).toHaveBeenCalledOnce();
  });

  it('does not re-read on a timer when the placeholder carries no live marker', async () => {
    vi.useFakeTimers({ now: NOW });
    const getConversation = vi.fn().mockResolvedValue(makeConversation());
    const { resume, removeStreamingPath } = makeHarness(getConversation);

    resume(CONVERSATION_ID, makeConversation());
    await vi.advanceTimersByTimeAsync(120_000);

    expect(getConversation).toHaveBeenCalledTimes(1);
    expect(removeStreamingPath).not.toHaveBeenCalled();
  });
});

describe('createResumeIfAwaitingGeneration — orphaned placeholder', () => {
  const CONVERSATION_ID = 'bucket/gpt-4o__Hello';
  const PATH = 'gpt-4o__Hello';
  const INTERRUPTED = 'Interrupted';
  const encoder = new TextEncoder();

  const makeAnswer = () =>
    makeConversation({
      messages: [
        {
          role: MessageRole.User,
          content: 'Hello',
          timestamp: new Date().toISOString(),
        },
        {
          role: MessageRole.Assistant,
          content: 'Final answer',
          timestamp: new Date().toISOString(),
        },
      ],
    });

  const makeSseStream = () => {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({
      start(streamController) {
        controller = streamController;
      },
    });
    return {
      stream,
      emit: (event: unknown) =>
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
        ),
      end: () => controller.close(),
    };
  };

  const makeHarness = ({
    getConversation = vi.fn().mockResolvedValue(makeConversation()),
    attachToGeneration = vi.fn().mockRejectedValue(new Error('no attach')),
    watchRejects = false,
    deps = {},
  }: {
    getConversation?: ConversationStreamTransport['getConversation'];
    attachToGeneration?: ConversationStreamTransport['attachToGeneration'];
    watchRejects?: boolean;
    deps?: Partial<Parameters<typeof createResumeIfAwaitingGeneration>[0]>;
  } = {}) => {
    const watch = makeSseStream();
    const transport: ConversationStreamTransport = {
      streamCompletion: vi.fn(),
      stopCompletion: vi.fn(),
      saveConversation: vi.fn(),
      attachToGeneration,
      watchConversation: watchRejects
        ? vi.fn().mockRejectedValue(new Error('no watch'))
        : vi.fn().mockResolvedValue(watch.stream),
      getConversation,
    };
    let displayed: Conversation | null = makeConversation();
    const setConversation = vi.fn(
      (
        update:
          | Conversation
          | null
          | ((prev: Conversation | null) => Conversation | null),
      ) => {
        displayed = typeof update === 'function' ? update(displayed) : update;
      },
    );
    const removeStreamingPath = vi.fn();
    const bufferedGenerationsRef = {
      current: new Map<string, BufferedGeneration>(),
    };
    const resumingPathsRef = { current: new Set<string>() };
    const resume = createResumeIfAwaitingGeneration({
      transport,
      setConversation,
      conversationRef: { current: null },
      resumingPathsRef,
      bufferedGenerationsRef,
      addStreamingPath: vi.fn(),
      removeStreamingPath,
      isPathDisplayed: () => true,
      generationInterruptedMessage: INTERRUPTED,
      ...deps,
    });
    return {
      transport,
      resume,
      watch,
      setConversation,
      removeStreamingPath,
      bufferedGenerationsRef,
      resumingPathsRef,
      getDisplayed: () => displayed,
    };
  };

  const flush = () => new Promise((resolve) => setTimeout(resolve, 20));

  it('releases the path and shows the interrupted text when attach is unavailable and the placeholder is still unresolved', async () => {
    const { resume, transport, removeStreamingPath, getDisplayed } =
      makeHarness();

    resume(CONVERSATION_ID, makeConversation(), {
      shouldMarkOrphanedAsInterrupted: true,
    });

    await vi.waitFor(() =>
      expect(removeStreamingPath).toHaveBeenCalledWith(PATH),
    );
    expect(getDisplayed()?.messages[1].streamErrorMessage).toBe(INTERRUPTED);
    expect(transport.saveConversation).not.toHaveBeenCalled();
  });

  it('falls back to the English default text when the host passes none', async () => {
    const { resume, removeStreamingPath, getDisplayed } = makeHarness({
      deps: { generationInterruptedMessage: undefined },
    });

    resume(CONVERSATION_ID, makeConversation(), {
      shouldMarkOrphanedAsInterrupted: true,
    });

    await vi.waitFor(() => expect(removeStreamingPath).toHaveBeenCalled());
    expect(getDisplayed()?.messages[1].streamErrorMessage).toBe(
      DEFAULT_GENERATION_INTERRUPTED_ERROR_MESSAGE,
    );
  });

  it('replaces the interrupted text with the saved answer when it arrives while the watch runs', async () => {
    const getConversation = vi
      .fn()
      .mockResolvedValueOnce(makeConversation())
      .mockResolvedValue(makeAnswer());
    const { resume, watch, removeStreamingPath, getDisplayed } = makeHarness({
      getConversation,
    });

    resume(CONVERSATION_ID, makeConversation(), {
      shouldMarkOrphanedAsInterrupted: true,
    });
    await vi.waitFor(() => expect(removeStreamingPath).toHaveBeenCalled());

    watch.emit({ action: 'UPDATE' });

    await vi.waitFor(() =>
      expect(getDisplayed()?.messages[1].content).toBe('Final answer'),
    );
    expect(getDisplayed()?.messages[1].streamErrorMessage).toBeUndefined();
  });

  it('leaves the displayed state alone once another generation owns the path', async () => {
    const getConversation = vi
      .fn()
      .mockResolvedValueOnce(makeConversation())
      .mockResolvedValue(makeAnswer());
    const {
      resume,
      watch,
      removeStreamingPath,
      bufferedGenerationsRef,
      setConversation,
    } = makeHarness({ getConversation });

    resume(CONVERSATION_ID, makeConversation(), {
      shouldMarkOrphanedAsInterrupted: true,
    });
    await vi.waitFor(() => expect(removeStreamingPath).toHaveBeenCalled());
    bufferedGenerationsRef.current.set(PATH, {
      generationId: 'new-generation',
      messageIndex: 1,
      message: makeConversation().messages[1],
    });
    setConversation.mockClear();

    watch.emit({ action: 'UPDATE' });
    await flush();

    expect(setConversation).not.toHaveBeenCalled();
  });

  it('keeps the interrupted text when the watch ends and the final reload still returns the placeholder', async () => {
    const { resume, watch, removeStreamingPath, getDisplayed } = makeHarness();

    resume(CONVERSATION_ID, makeConversation(), {
      shouldMarkOrphanedAsInterrupted: true,
    });
    await vi.waitFor(() => expect(removeStreamingPath).toHaveBeenCalled());

    watch.end();

    await vi.waitFor(() =>
      expect(removeStreamingPath.mock.calls.length).toBeGreaterThan(1),
    );
    expect(getDisplayed()?.messages[1].streamErrorMessage).toBe(INTERRUPTED);
  });

  it('shows the interrupted text when the watch cannot open and the final reload returns the placeholder', async () => {
    const { resume, removeStreamingPath, getDisplayed } = makeHarness({
      watchRejects: true,
    });

    resume(CONVERSATION_ID, makeConversation(), {
      shouldMarkOrphanedAsInterrupted: true,
    });

    await vi.waitFor(() =>
      expect(removeStreamingPath).toHaveBeenCalledWith(PATH),
    );
    expect(getDisplayed()?.messages[1].streamErrorMessage).toBe(INTERRUPTED);
  });

  it('does not mark a resume that did not opt in', async () => {
    const { resume, removeStreamingPath, getDisplayed, watch } = makeHarness();

    resume(CONVERSATION_ID, makeConversation());
    await flush();

    expect(removeStreamingPath).not.toHaveBeenCalled();
    expect(getDisplayed()?.messages[1].streamErrorMessage).toBeUndefined();
    watch.end();
  });

  it('does not mark a placeholder while attach serves a live generation', async () => {
    const attach = makeSseStream();
    const { resume, removeStreamingPath, getDisplayed } = makeHarness({
      attachToGeneration: vi.fn().mockResolvedValue(attach.stream),
    });

    resume(CONVERSATION_ID, makeConversation(), {
      shouldMarkOrphanedAsInterrupted: true,
    });
    attach.emit({
      type: 'snapshot',
      message: { ...makeConversation().messages[1], content: 'Partial' },
    });
    await flush();

    expect(removeStreamingPath).not.toHaveBeenCalled();
    expect(getDisplayed()?.messages[1].streamErrorMessage).toBeUndefined();
    attach.end();
  });

  it('does not mark a pending background message', async () => {
    const pending = makeConversation({
      messages: [
        {
          role: MessageRole.User,
          content: 'Hello',
          timestamp: new Date().toISOString(),
        },
        {
          role: MessageRole.Assistant,
          content: '',
          timestamp: new Date().toISOString(),
          backgroundGeneration: {
            generationId: 'g1',
            startedAt: 1,
            status: BackgroundGenerationStatus.Pending,
          },
        },
      ],
    });
    const { resume, removeStreamingPath, getDisplayed, watch } = makeHarness({
      getConversation: vi.fn().mockResolvedValue(pending),
    });

    resume(CONVERSATION_ID, pending, { shouldMarkOrphanedAsInterrupted: true });
    await flush();

    expect(removeStreamingPath).not.toHaveBeenCalled();
    expect(getDisplayed()?.messages[1].streamErrorMessage).toBeUndefined();
    watch.end();
  });

  it('keeps the chat blocked when the page holds a partial answer to preserve', async () => {
    const { resume, removeStreamingPath, watch } = makeHarness();

    resume(CONVERSATION_ID, makeConversation(), {
      shouldMarkOrphanedAsInterrupted: true,
      seedMessage: {
        role: MessageRole.Assistant,
        content: 'Partial answer so far',
        timestamp: new Date().toISOString(),
      },
    });
    await flush();

    expect(removeStreamingPath).not.toHaveBeenCalled();
    watch.end();
  });
});

describe('fetchConversationForRecovery — pending results', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const userOnly = () =>
    makeConversation({
      messages: [
        {
          role: MessageRole.User,
          content: 'Hello',
          timestamp: new Date().toISOString(),
        },
      ],
    });
  const isUserLast = (conversation: Conversation) =>
    conversation.messages.at(-1)?.role === MessageRole.User;

  it('retries a pending result on the backoff schedule and returns the first settled one', async () => {
    vi.useFakeTimers();
    const settled = makeConversation();
    const load = vi
      .fn()
      .mockResolvedValueOnce(userOnly())
      .mockResolvedValueOnce(userOnly())
      .mockResolvedValue(settled);

    const result = fetchConversationForRecovery(load, () => false, isUserLast);
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2000);

    await expect(result).resolves.toBe(settled);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('returns null when the result is still pending after the last attempt', async () => {
    vi.useFakeTimers();
    const load = vi.fn().mockResolvedValue(userOnly());

    const result = fetchConversationForRecovery(load, () => false, isUserLast);
    await vi.advanceTimersByTimeAsync(31_000);

    await expect(result).resolves.toBeNull();
    expect(load).toHaveBeenCalledTimes(6);
  });

  it('returns the first result unchanged when no predicate is given', async () => {
    const first = userOnly();
    const load = vi.fn().mockResolvedValue(first);

    await expect(fetchConversationForRecovery(load, () => false)).resolves.toBe(
      first,
    );
    expect(load).toHaveBeenCalledOnce();
  });
});

describe('attach-supplied generation id', () => {
  const CONVERSATION_ID = 'bucket/gpt-4o__Hello';
  const PATH = 'gpt-4o__Hello';
  const ATTACH_ID = 'gen-attach';
  const encoder = new TextEncoder();
  const user = {
    role: MessageRole.User,
    content: 'Hello',
    timestamp: new Date().toISOString(),
  };
  const placeholder = {
    role: MessageRole.Assistant,
    content: '',
    timestamp: new Date().toISOString(),
  };
  const pendingBackground = {
    ...placeholder,
    responseId: 'dial_r1',
    backgroundGeneration: {
      generationId: 'gen-bg',
      status: BackgroundGenerationStatus.Pending,
      startedAt: 1,
    },
  };

  const makeEventStream = () => {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({
      start(streamController) {
        controller = streamController;
      },
    });
    return {
      stream,
      emit: (event: unknown) =>
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
        ),
      end: () => controller.close(),
    };
  };

  const stoppedPartial = makeConversation({
    messages: [
      user,
      { ...placeholder, content: 'Hel', wasStoppedByUser: true },
    ],
  });

  const makeHarness = ({
    conversation = makeConversation({ messages: [user, placeholder] }),
    transportOverrides = {},
    depsOverrides = {},
  }: {
    conversation?: Conversation;
    transportOverrides?: Partial<ConversationStreamTransport>;
    depsOverrides?: Partial<
      Parameters<typeof createResumeIfAwaitingGeneration>[0]
    >;
  } = {}) => {
    const events = makeEventStream();
    let displayed: Conversation = conversation;
    const setConversation = vi.fn((update: unknown) => {
      displayed =
        typeof update === 'function'
          ? (update as (prev: Conversation) => Conversation)(displayed)
          : (update as Conversation);
    });
    const rememberResumedGenerationId = vi.fn();
    const forgetResumedGenerationId = vi.fn();
    const stoppedGenerationIdsRef = { current: new Set<string>() };
    const transport: ConversationStreamTransport = {
      streamCompletion: vi.fn(),
      stopCompletion: vi.fn(),
      watchConversation: vi.fn().mockRejectedValue(new Error('no watch')),
      attachToGeneration: vi.fn().mockResolvedValue(events.stream),
      getConversation: vi.fn().mockResolvedValue(stoppedPartial),
      ...transportOverrides,
    };
    const resume = createResumeIfAwaitingGeneration({
      transport,
      setConversation: setConversation as never,
      conversationRef: { current: conversation },
      resumingPathsRef: { current: new Set<string>() },
      bufferedGenerationsRef: {
        current: new Map<string, BufferedGeneration>(),
      },
      addStreamingPath: vi.fn(),
      removeStreamingPath: vi.fn(),
      isPathDisplayed: () => true,
      stoppedGenerationIdsRef,
      rememberResumedGenerationId,
      forgetResumedGenerationId,
      ...depsOverrides,
    });
    return {
      conversation,
      events,
      transport,
      resume,
      stoppedGenerationIdsRef,
      rememberResumedGenerationId,
      forgetResumedGenerationId,
      getDisplayed: () => displayed,
    };
  };

  const snapshot = (message: unknown = placeholder) => ({
    type: 'snapshot',
    message,
    generationId: ATTACH_ID,
  });

  it('reports the id of a snapshot when the resume asks to track it', async () => {
    const harness = makeHarness();

    harness.resume(CONVERSATION_ID, harness.conversation, {
      trackAttachGenerationId: true,
    });
    harness.events.emit(snapshot());

    await vi.waitFor(() =>
      expect(harness.rememberResumedGenerationId).toHaveBeenCalledWith(
        PATH,
        ATTACH_ID,
      ),
    );
    expect(harness.rememberResumedGenerationId).toHaveBeenCalledOnce();
  });

  it('ignores the id of a snapshot when the resume does not ask to track it', async () => {
    const harness = makeHarness();

    harness.resume(CONVERSATION_ID, harness.conversation);
    harness.events.emit(snapshot());
    harness.events.emit({
      type: 'chunk',
      chunk: { choices: [{ delta: { content: 'Hel' } }] },
    });

    await vi.waitFor(() =>
      expect(harness.getDisplayed().messages[1].content).toBe('Hel'),
    );
    expect(harness.rememberResumedGenerationId).not.toHaveBeenCalled();
  });

  it('does not take the id for a resumed background message, which carries its own', async () => {
    const harness = makeHarness({
      conversation: makeConversation({ messages: [user, pendingBackground] }),
    });

    harness.resume(CONVERSATION_ID, harness.conversation, {
      trackAttachGenerationId: true,
    });
    harness.events.emit(snapshot(pendingBackground));
    harness.events.emit({
      type: 'chunk',
      chunk: { choices: [{ delta: { content: 'Hel' } }] },
    });

    await vi.waitFor(() =>
      expect(harness.getDisplayed().messages[1].content).toBe('Hel'),
    );
    expect(harness.rememberResumedGenerationId).not.toHaveBeenCalled();
  });

  it('forgets the id once when the attach ends with a terminal event', async () => {
    const harness = makeHarness();

    harness.resume(CONVERSATION_ID, harness.conversation, {
      trackAttachGenerationId: true,
    });
    harness.events.emit(snapshot());
    await vi.waitFor(() =>
      expect(harness.rememberResumedGenerationId).toHaveBeenCalled(),
    );
    harness.events.emit({ type: 'stopped' });

    await vi.waitFor(() =>
      expect(harness.forgetResumedGenerationId).toHaveBeenCalledWith(
        PATH,
        ATTACH_ID,
      ),
    );
    expect(harness.forgetResumedGenerationId).toHaveBeenCalledOnce();
  });

  it('forgets the id before falling back to the watch when the attach ends without a terminal event', async () => {
    let forgottenBeforeWatch: number | undefined;
    const harness = makeHarness({
      transportOverrides: {
        watchConversation: vi.fn().mockImplementation(() => {
          forgottenBeforeWatch ??=
            harness.forgetResumedGenerationId.mock.calls.length;
          return Promise.reject(new Error('no watch'));
        }),
      },
    });

    harness.resume(CONVERSATION_ID, harness.conversation, {
      trackAttachGenerationId: true,
    });
    harness.events.emit(snapshot());
    await vi.waitFor(() =>
      expect(harness.rememberResumedGenerationId).toHaveBeenCalled(),
    );
    harness.events.end();

    await vi.waitFor(() =>
      expect(harness.transport.watchConversation).toHaveBeenCalled(),
    );
    expect(forgottenBeforeWatch).toBe(1);
    expect(harness.forgetResumedGenerationId).toHaveBeenCalledOnce();
  });

  it('forgets the id when the final reload after the terminal event fails', async () => {
    const harness = makeHarness({
      transportOverrides: {
        getConversation: vi.fn().mockRejectedValue(new Error('reload failed')),
      },
      depsOverrides: { onReloadError: vi.fn() },
    });

    harness.resume(CONVERSATION_ID, harness.conversation, {
      trackAttachGenerationId: true,
    });
    harness.events.emit(snapshot());
    await vi.waitFor(() =>
      expect(harness.rememberResumedGenerationId).toHaveBeenCalled(),
    );
    harness.events.emit({ type: 'done' });

    await vi.waitFor(() =>
      expect(harness.forgetResumedGenerationId).toHaveBeenCalledWith(
        PATH,
        ATTACH_ID,
      ),
    );
    expect(harness.forgetResumedGenerationId).toHaveBeenCalledOnce();
  });

  it('shows no more replayed text once the user stopped the attach-supplied id', async () => {
    const harness = makeHarness();

    harness.resume(CONVERSATION_ID, harness.conversation, {
      trackAttachGenerationId: true,
    });
    harness.events.emit(snapshot());
    harness.events.emit({
      type: 'chunk',
      chunk: { choices: [{ delta: { content: 'Hel' } }] },
    });
    await vi.waitFor(() =>
      expect(harness.getDisplayed().messages[1].content).toBe('Hel'),
    );
    harness.stoppedGenerationIdsRef.current.add(ATTACH_ID);
    harness.events.emit({
      type: 'chunk',
      chunk: { choices: [{ delta: { content: 'lo' } }] },
    });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(harness.getDisplayed().messages[1].content).toBe('Hel');

    harness.events.emit({ type: 'stopped' });
    await vi.waitFor(() =>
      expect(harness.stoppedGenerationIdsRef.current.has(ATTACH_ID)).toBe(
        false,
      ),
    );
  });
});

describe('live foreground marker', () => {
  const CONVERSATION_ID = 'bucket/gpt-4o__Hello';
  const PATH = 'gpt-4o__Hello';
  const MARKER_ID = '9d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6';
  const INTERRUPTED = 'Interrupted';
  const user = {
    role: MessageRole.User,
    content: 'Hello',
    timestamp: new Date().toISOString(),
  };
  const marked = (expiresAt: number) => ({
    role: MessageRole.Assistant,
    content: '',
    timestamp: new Date().toISOString(),
    foregroundGeneration: { generationId: MARKER_ID, startedAt: 1, expiresAt },
  });
  const status = {
    role: MessageRole.Status,
    content: '',
    timestamp: new Date().toISOString(),
  };
  const live = () =>
    makeConversation({ messages: [user, marked(Date.now() + 60_000)] });
  const answered = () =>
    makeConversation({
      messages: [
        user,
        {
          role: MessageRole.Assistant,
          content: 'Final answer',
          timestamp: new Date().toISOString(),
        },
      ],
    });

  describe('detection', () => {
    it('finds the live marker at any position', () => {
      const conversation = makeConversation({
        messages: [user, marked(Date.now() + 60_000), status],
      } as never);

      expect(findLiveForegroundMessageIndex(conversation)).toBe(1);
      expect(isAwaitingGenerationResume(conversation)).toBe(true);
    });

    it('ignores an expired marker, leaving the placeholder rule to decide', () => {
      const conversation = makeConversation({
        messages: [user, marked(Date.now() - 1), status],
      } as never);

      expect(findLiveForegroundMessageIndex(conversation)).toBe(-1);
      expect(isAwaitingGenerationResume(conversation)).toBe(false);
    });
  });

  const makeHarness = (
    getConversation: ConversationStreamTransport['getConversation'],
  ) => {
    let displayed: Conversation | null = live();
    const setConversation = vi.fn((update: unknown) => {
      displayed =
        typeof update === 'function'
          ? (update as (prev: Conversation | null) => Conversation | null)(
              displayed,
            )
          : (update as Conversation);
    });
    const removeStreamingPath = vi.fn();
    const rememberResumedGenerationId = vi.fn();
    const forgetResumedGenerationId = vi.fn();
    const transport: ConversationStreamTransport = {
      streamCompletion: vi.fn(),
      stopCompletion: vi.fn(),
      attachToGeneration: vi.fn().mockRejectedValue(new Error('404')),
      watchConversation: vi.fn().mockRejectedValue(new Error('no watch')),
      getConversation,
    };
    const resume = createResumeIfAwaitingGeneration({
      transport,
      setConversation: setConversation as never,
      conversationRef: { current: null },
      resumingPathsRef: { current: new Set<string>() },
      bufferedGenerationsRef: {
        current: new Map<string, BufferedGeneration>(),
      },
      addStreamingPath: vi.fn(),
      removeStreamingPath,
      isPathDisplayed: () => true,
      generationInterruptedMessage: INTERRUPTED,
      rememberResumedGenerationId,
      forgetResumedGenerationId,
      stoppedGenerationIdsRef: { current: new Set<string>() },
    });
    return {
      resume,
      removeStreamingPath,
      rememberResumedGenerationId,
      forgetResumedGenerationId,
      getDisplayed: () => displayed,
    };
  };

  it('never shows another participant’s running answer as interrupted', async () => {
    const harness = makeHarness(vi.fn().mockResolvedValue(live()));

    harness.resume(CONVERSATION_ID, live(), {
      shouldMarkOrphanedAsInterrupted: true,
      trackAttachGenerationId: true,
    });

    await vi.waitFor(() =>
      expect(harness.removeStreamingPath).toHaveBeenCalledWith(PATH),
    );
    expect(
      harness.getDisplayed()?.messages[1].streamErrorMessage,
    ).toBeUndefined();
  });

  it('shows the saved answer once the marker is gone', async () => {
    const harness = makeHarness(vi.fn().mockResolvedValue(answered()));

    harness.resume(CONVERSATION_ID, live(), {
      shouldMarkOrphanedAsInterrupted: true,
    });

    await vi.waitFor(() =>
      expect(harness.getDisplayed()?.messages[1].content).toBe('Final answer'),
    );
    expect(
      harness.getDisplayed()?.messages[1].streamErrorMessage,
    ).toBeUndefined();
  });

  it('offers Stop with the marker’s id and drops it once the resume settles', async () => {
    const harness = makeHarness(vi.fn().mockResolvedValue(answered()));

    harness.resume(CONVERSATION_ID, live(), { trackAttachGenerationId: true });

    expect(harness.rememberResumedGenerationId).toHaveBeenCalledWith(
      PATH,
      MARKER_ID,
    );
    await vi.waitFor(() =>
      expect(harness.forgetResumedGenerationId).toHaveBeenCalledWith(
        PATH,
        MARKER_ID,
      ),
    );
  });

  it('keeps Stop hidden during a conflict handover, which does not track ids', () => {
    const harness = makeHarness(vi.fn().mockResolvedValue(live()));

    harness.resume(CONVERSATION_ID, live());

    expect(harness.rememberResumedGenerationId).not.toHaveBeenCalled();
  });
});

describe('attach persistence failure recovery', () => {
  const CONVERSATION_ID = 'bucket/gpt-4o__Hello';
  const PATH = 'gpt-4o__Hello';
  const ATTACH_ID = 'cfeaf733-4ecd-4898-ad3b-d6835c0b5fc8';
  const WARNING = 'The response could not be saved.';
  const encoder = new TextEncoder();
  const user = {
    role: MessageRole.User,
    content: 'Hello',
    timestamp: new Date().toISOString(),
  };
  const placeholder = {
    role: MessageRole.Assistant,
    content: '',
    timestamp: new Date().toISOString(),
  };
  const storedPlaceholder = () =>
    makeConversation({ messages: [user, placeholder] });

  const makeHarness = (
    transportOverrides: Partial<ConversationStreamTransport> = {},
  ) => {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({
      start(streamController) {
        controller = streamController;
      },
    });
    const emit = (event: unknown) =>
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
    const conversation = storedPlaceholder();
    let displayed: Conversation = conversation;
    const setConversation = vi.fn((update: unknown) => {
      displayed =
        typeof update === 'function'
          ? (update as (prev: Conversation) => Conversation)(displayed)
          : (update as Conversation);
    });
    const bufferedGenerationsRef = {
      current: new Map<string, BufferedGeneration>(),
    };
    const removeStreamingPath = vi.fn();
    const transport: ConversationStreamTransport = {
      streamCompletion: vi.fn(),
      stopCompletion: vi.fn(),
      watchConversation: vi.fn().mockRejectedValue(new Error('no watch')),
      attachToGeneration: vi.fn().mockResolvedValue(stream),
      getConversation: vi.fn().mockResolvedValue(storedPlaceholder()),
      ...transportOverrides,
    };
    const resume = createResumeIfAwaitingGeneration({
      transport,
      setConversation: setConversation as never,
      conversationRef: { current: conversation },
      resumingPathsRef: { current: new Set<string>() },
      bufferedGenerationsRef,
      addStreamingPath: vi.fn(),
      removeStreamingPath,
      isPathDisplayed: () => true,
      generationPersistenceErrorMessage: WARNING,
    });
    return {
      conversation,
      emit,
      transport,
      resume,
      bufferedGenerationsRef,
      removeStreamingPath,
      getDisplayed: () => displayed,
    };
  };

  const streamAnswer = (
    harness: ReturnType<typeof makeHarness>,
    hasSnapshotId = true,
  ) => {
    harness.resume(CONVERSATION_ID, harness.conversation);
    harness.emit({
      type: 'snapshot',
      message: placeholder,
      ...(hasSnapshotId ? { generationId: ATTACH_ID } : {}),
    });
    harness.emit({
      type: 'chunk',
      chunk: { choices: [{ delta: { content: 'Final answer' } }] },
    });
  };
  const saveFailed = (extra: Record<string, unknown> = {}) => ({
    type: 'error',
    errorType: 'conversation_save_failed',
    message: 'The response could not be saved.',
    ...extra,
  });

  it('saves the replayed answer once with its generation id and shows no warning', async () => {
    const saved = makeConversation({
      messages: [user, { ...placeholder, content: 'Final answer' }],
    });
    const saveConversation = vi.fn().mockResolvedValue(saved);
    const harness = makeHarness({ saveConversation });

    streamAnswer(harness);
    harness.emit(saveFailed({ status: 401 }));

    await vi.waitFor(() => expect(harness.getDisplayed()).toEqual(saved));
    expect(harness.transport.getConversation).toHaveBeenCalledWith(
      CONVERSATION_ID,
    );
    expect(saveConversation).toHaveBeenCalledOnce();
    expect(saveConversation).toHaveBeenCalledWith(
      PATH,
      expect.objectContaining({
        messages: [
          expect.objectContaining({ content: 'Hello' }),
          expect.objectContaining({ content: 'Final answer' }),
        ],
      }),
      { settlesGenerationId: ATTACH_ID },
    );
    expect(harness.bufferedGenerationsRef.current.has(PATH)).toBe(false);
    expect(harness.removeStreamingPath).toHaveBeenCalledWith(PATH);
  });

  it('shows the stored answer without saving or warning when the backend stored it first', async () => {
    const stored = makeConversation({
      messages: [user, { ...placeholder, content: 'Final answer' }],
    });
    const saveConversation = vi.fn();
    const harness = makeHarness({ saveConversation });

    streamAnswer(harness);
    vi.mocked(harness.transport.getConversation).mockResolvedValue(stored);
    harness.emit(saveFailed({ status: 401 }));

    await vi.waitFor(() => expect(harness.getDisplayed()).toEqual(stored));
    expect(saveConversation).not.toHaveBeenCalled();
    expect(harness.getDisplayed().messages[1].streamErrorMessage).toBe(
      undefined,
    );
    expect(harness.bufferedGenerationsRef.current.has(PATH)).toBe(false);
  });

  it('stores a stopped answer with the marker the rejected save carried', async () => {
    const saveConversation = vi
      .fn()
      .mockImplementation(async (_path, conversation) => conversation);
    const harness = makeHarness({ saveConversation });

    streamAnswer(harness);
    harness.emit(saveFailed({ status: 401, wasStoppedByUser: true }));

    await vi.waitFor(() => expect(saveConversation).toHaveBeenCalledOnce());
    const [, body] = saveConversation.mock.calls[0];
    expect(body.messages[1]).toMatchObject({
      content: 'Final answer',
      wasStoppedByUser: true,
    });
  });

  it('shows the warning when the recovery save fails, and saves only once', async () => {
    const saveConversation = vi.fn().mockRejectedValue(new Error('offline'));
    const harness = makeHarness({ saveConversation });

    streamAnswer(harness);
    harness.emit(saveFailed({ status: 401 }));

    await vi.waitFor(() =>
      expect(harness.getDisplayed().messages[1]).toMatchObject({
        content: 'Final answer',
        streamErrorMessage: WARNING,
      }),
    );
    expect(saveConversation).toHaveBeenCalledOnce();
  });

  it.each([
    ['another status', { status: 502 }, true],
    ['no status', {}, true],
    ['a snapshot without a generation id', { status: 401 }, false],
  ])(
    'keeps the warning without saving for %s',
    async (_label, extra, hasSnapshotId) => {
      const saveConversation = vi.fn();
      const harness = makeHarness({ saveConversation });

      streamAnswer(harness, hasSnapshotId);
      harness.emit(saveFailed(extra));

      await vi.waitFor(() =>
        expect(harness.getDisplayed().messages[1]).toMatchObject({
          content: 'Final answer',
          streamErrorMessage: WARNING,
        }),
      );
      expect(saveConversation).not.toHaveBeenCalled();
    },
  );

  it('changes nothing when a newer generation took the buffer while the save ran', async () => {
    let resolveSave!: (conversation: Conversation) => void;
    const saveConversation = vi.fn(
      () =>
        new Promise<Conversation>((resolve) => {
          resolveSave = resolve;
        }),
    );
    const harness = makeHarness({ saveConversation });

    streamAnswer(harness);
    harness.emit(saveFailed({ status: 401 }));
    await vi.waitFor(() => expect(saveConversation).toHaveBeenCalledOnce());
    const newer: BufferedGeneration = {
      generationId: 'newer',
      messageIndex: 1,
      message: { ...placeholder, content: 'Newer' },
    };
    harness.bufferedGenerationsRef.current.set(PATH, newer);
    const displayedBefore = harness.getDisplayed();

    resolveSave(
      makeConversation({
        messages: [user, { ...placeholder, content: 'Final answer' }],
      }),
    );
    await Promise.resolve();
    await Promise.resolve();

    expect(harness.getDisplayed()).toBe(displayedBefore);
    expect(harness.bufferedGenerationsRef.current.get(PATH)).toBe(newer);
  });
});
