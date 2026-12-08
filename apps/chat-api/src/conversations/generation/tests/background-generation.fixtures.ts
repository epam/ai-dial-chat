import { vi, type Mock } from 'vitest';
import type { DialClientService } from '../../../dial/dial-client.service';
import { BackgroundGenerationStatus } from '../../dto/background-generation.dto';
import {
  ConversationMessageRole,
  type ConversationMessageDto,
} from '../../dto/conversation-message.dto';
import { CompletionMode } from '../../dto/send-completion.dto';
import {
  runConditionalUpdate,
  type ConversationPersistenceService,
} from '../../persistence/conversation-persistence.service';
import {
  BackgroundGenerationService,
  BackgroundStartResult,
} from '../background-generation.service';
import {
  ConversationGenerationService,
  GenerationCancelReason,
} from '../conversation-generation.service';
import {
  CoreResponseResultKind,
  type CoreResponsesClient,
} from '../core-responses.client';
import { ResponsesAdapter } from '../responses.adapter';

export const GEN = 'gen-1';
export const RESPONSE_ID = 'dial_gpt_r1';

/** What `makeStore` returns: the persistence double, its mocks and the stored conversation. */
export interface BackgroundStore {
  persistence: ConversationPersistenceService;
  mocks: {
    readConversationWithEtag: Mock<
      () => Promise<{
        conversation: Record<string, unknown>;
        etag: string;
      } | null>
    >;
    saveConversationIfMatch: Mock<
      (
        _p: string,
        _t: string,
        _b: string,
        body: never,
        etag: string,
      ) => Promise<{ isSaved: boolean; conversation?: never }>
    >;
    saveConversation: Mock<
      (_p: string, _t: string, _b: string, body: never) => Promise<never>
    >;
    updateConversation: Mock<
      ConversationPersistenceService['updateConversation']
    >;
  };
  failures: { save: number; conflicts: number; failingCalls: Set<number> };
  readonly messages: ConversationMessageDto[];
  setMessages(messages: ConversationMessageDto[]): void;
  setConversation(fields: Record<string, unknown>): void;
  readonly conversation: Record<string, unknown> | null;
  delete(): void;
}

/** A `CoreResponsesClient` whose methods are mocks. */
export type MockCore = CoreResponsesClient &
  Record<string, ReturnType<typeof vi.fn>>;

/** What `makeService` returns: the service under test and the doubles it was built with. */
export interface BackgroundHarness {
  service: BackgroundGenerationService;
  dialClient: DialClientService;
  generationService: ConversationGenerationService;
  core: MockCore;
}

/** The `startAndRelay` arguments `params` builds, plus any overrides. */
export interface BackgroundStartParams {
  [key: string]: unknown;
  lease: { abortController: AbortController; operationId: number };
  conversationPath: string;
  token: string;
  bucket: string;
  generationId: string;
  mode: CompletionMode;
  message: string;
  messageIndex: undefined;
  model: string;
  customContent: undefined;
  temperatureSupported: boolean;
  onReadyToStream: ReturnType<typeof vi.fn>;
}

/** In-memory conversation store with DIAL-Core-like ETag semantics. */
export const makeStore = (
  initialMessages: ConversationMessageDto[] = [],
): BackgroundStore => {
  let version = 1;
  let conversation: Record<string, unknown> | null = {
    id: 'bucket/conv',
    name: 'conv',
    prompt: '',
    messages: initialMessages,
  };
  const failures = { save: 0, conflicts: 0, failingCalls: new Set<number>() };
  let saveCalls = 0;
  const persistence = {
    readConversationWithEtag: vi.fn(async () =>
      conversation
        ? {
            conversation: structuredClone(conversation),
            etag: `"v${version}"`,
          }
        : null,
    ),
    saveConversationIfMatch: vi.fn(
      async (_p: string, _t: string, _b: string, body: never, etag: string) => {
        saveCalls++;
        if (failures.failingCalls.has(saveCalls))
          throw new Error('storage down');
        if (failures.save > 0) {
          failures.save--;
          throw new Error('storage down');
        }
        if (failures.conflicts > 0) {
          failures.conflicts--;
          version++;
          return { isSaved: false };
        }
        if (etag !== `"v${version}"`) return { isSaved: false };
        conversation = structuredClone(body);
        version++;
        return { isSaved: true, conversation: body };
      },
    ),
    saveConversation: vi.fn(
      async (_p: string, _t: string, _b: string, body: never) => {
        conversation = structuredClone(body);
        version++;
        return body;
      },
    ),
    updateConversation: vi.fn(
      (
        ...args: Parameters<
          ConversationPersistenceService['updateConversation']
        >
      ) => runConditionalUpdate(persistence as never, ...args),
    ),
  };
  return {
    persistence: persistence as unknown as ConversationPersistenceService,
    mocks: persistence,
    failures,
    get messages(): ConversationMessageDto[] {
      return (conversation?.messages ?? []) as ConversationMessageDto[];
    },
    setMessages(messages: ConversationMessageDto[]) {
      conversation = { ...conversation, messages };
      version++;
    },
    setConversation(fields: Record<string, unknown>) {
      conversation = { ...conversation, ...fields };
      version++;
    },
    get conversation(): Record<string, unknown> | null {
      return conversation;
    },
    delete() {
      conversation = null;
    },
  };
};

export const sse = (events: unknown[]): ReadableStream<Uint8Array> => {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const event of events) {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
        );
      }
      controller.close();
    },
  });
};

export const created = {
  type: 'response.created',
  response: { id: RESPONSE_ID, status: 'queued' },
};
export const delta = (text: string): { type: string; delta: string } => ({
  type: 'response.output_text.delta',
  delta: text,
});
export const completed = {
  type: 'response.completed',
  response: { id: RESPONSE_ID, status: 'completed' },
};

export const makeCore = (
  overrides: Partial<Record<keyof CoreResponsesClient, unknown>> = {},
): MockCore =>
  ({
    retrieveResponse: vi.fn(async () => ({
      kind: CoreResponseResultKind.Ok,
      response: {
        id: RESPONSE_ID,
        status: 'completed',
        output: [{ content: [{ type: 'output_text', text: 'Hello world' }] }],
      },
    })),
    cancelResponse: vi.fn(async () => ({
      kind: CoreResponseResultKind.Ok,
      response: { id: RESPONSE_ID, status: 'cancelled' },
    })),
    deleteResponse: vi.fn(async () => CoreResponseResultKind.Ok),
    replayResponse: vi.fn(),
    ...overrides,
  }) as unknown as CoreResponsesClient &
    Record<string, ReturnType<typeof vi.fn>>;

export const makeService = (options: {
  store: ReturnType<typeof makeStore>;
  events?: unknown[];
  core?: ReturnType<typeof makeCore>;
  cancelReason?: GenerationCancelReason;
}): BackgroundHarness => {
  const dialClient = {
    client: {
      createResponse: vi.fn(async () => ({
        response: new Response(
          sse(
            options.events ?? [
              created,
              delta('Hello'),
              delta(' world'),
              completed,
            ],
          ),
          {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream' },
          },
        ),
      })),
    },
  } as unknown as DialClientService;
  const generationService = {
    complete: vi.fn(),
    beginFinalizing: vi.fn(),
    applyChunk: vi.fn(),
    getCancellation: vi.fn(() =>
      options.cancelReason
        ? { requested: true, reason: options.cancelReason }
        : { requested: false },
    ),
  } as unknown as ConversationGenerationService;
  const core = options.core ?? makeCore();
  const service = new BackgroundGenerationService(
    options.store.persistence,
    new ResponsesAdapter(dialClient),
    core,
    generationService,
  );
  return { service, dialClient, generationService, core };
};

export const params = (
  overrides: Record<string, unknown> = {},
): BackgroundStartParams => ({
  lease: { abortController: new AbortController(), operationId: 1 },
  conversationPath: 'conv',
  token: 'tok',
  bucket: 'bucket',
  generationId: GEN,
  mode: CompletionMode.Append,
  message: 'Hi',
  messageIndex: undefined,
  model: 'gpt-4.1-nano',
  customContent: undefined,
  temperatureSupported: false,
  onReadyToStream: vi.fn(),
  ...overrides,
});

export const drain = async (
  generator: AsyncGenerator<string, BackgroundStartResult, void>,
): Promise<{ chunks: string[]; result: BackgroundStartResult }> => {
  const chunks: string[] = [];
  let next = await generator.next();
  while (!next.done) {
    chunks.push(next.value);
    next = await generator.next();
  }
  return { chunks, result: next.value };
};

export const pendingMessage = (generationId = GEN): ConversationMessageDto => ({
  role: ConversationMessageRole.Assistant,
  content: '',
  timestamp: 't',
  responseId: 'dial_other',
  backgroundGeneration: {
    generationId,
    status: BackgroundGenerationStatus.Pending,
    startedAt: 1,
  },
});
