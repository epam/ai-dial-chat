import type { Request } from 'express';
import { type Mock, vi } from 'vitest';
import type { FeatureFlagsService } from '../../../app-config/feature-flags/feature-flags.service';
import type { GenerationCredentials } from '../../../auth/credentials/generation-credentials.types';
import { createGenerationCredentialsService } from '../../../auth/credentials/tests/generation-credentials.fixtures';
import type { DeploymentsService } from '../../../deployments/deployments.service';
import { DeploymentItemType } from '../../../deployments/dto/deployment-item.dto';
import type { DialClientService } from '../../../dial/dial-client.service';
import type { CompletionMode } from '../../dto/send-completion.dto';
import { BackgroundGenerationService } from '../../generation/background-generation.service';
import { ChatCompletionsAdapter } from '../../generation/chat-completions.adapter';
import {
  ConversationGenerationService,
  type GenerationLease,
} from '../../generation/conversation-generation.service';
import { CoreResponsesClient } from '../../generation/core-responses.client';
import { GenerationApiSelector } from '../../generation/generation-api-selector.service';
import { ResponsesAdapter } from '../../generation/responses.adapter';
import { ConversationTitleCacheService } from '../../listing/conversation-title-cache.service';
import { ConversationPersistenceService } from '../../persistence/conversation-persistence.service';
import { ProjectConversationStore } from '../../persistence/project-conversation.store';
import { ConversationStreamingService } from '../conversation-streaming.service';
import { ForegroundDeferredWrites } from '../foreground-deferred-writes';

export const TEST_CONVERSATION = {
  id: 'test-bucket/gpt-4o__Test__11111111-1111-1111-1111-111111111111',
  folderId: 'test-bucket',
  name: 'Test',
  model: { id: 'gpt-4o' },
  prompt: '',
  temperature: 1,
  messages: [],
  lastActivityDate: 0,
  updatedAt: 0,
  selectedAddons: [],
  assistantModelId: 'gpt-4o',
};

/** The mocked `Response` that `makeMockRes` returns; `getWritten` decodes everything written so far. */
export interface MockResponse {
  setHeader: Mock;
  flushHeaders: Mock;
  write: Mock<(chunk: Uint8Array | string) => void>;
  end: Mock;
  on: Mock;
  off: Mock;
  writableEnded: boolean;
  status: Mock;
  getWritten: () => string;
}

export const makeMockRes = (): MockResponse => {
  const written: Uint8Array[] = [];
  return {
    setHeader: vi.fn(),
    flushHeaders: vi.fn(),
    write: vi.fn((chunk: Uint8Array | string) => {
      if (typeof chunk === 'string') {
        written.push(new TextEncoder().encode(chunk));
      } else {
        written.push(chunk);
      }
    }),
    end: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    writableEnded: false,
    status: vi.fn().mockReturnThis(),
    getWritten: () =>
      new TextDecoder().decode(
        Buffer.concat(written.map((b) => Buffer.from(b))),
      ),
  };
};

/** A header-token style credential source that only ever has `token`. */
export const staticCredentials = (token: string): GenerationCredentials =>
  createGenerationCredentialsService().acquire({
    user: { at: token },
  } as unknown as Request);

/** Streams one completion through the spec's service into `res`; built by `createRunStreamCompletion`. */
export type RunStreamCompletion = (
  conversationPath: string,
  token: string | GenerationCredentials,
  bucket: string,
  generationId: string,
  mode: CompletionMode,
  message: string | undefined,
  messageIndex: number | undefined,
  model: string,
  customContent: unknown,
  sessionId: string,
  res: MockResponse,
  clientChannelId?: string,
  timezone?: string,
  lang?: string,
  jobTitle?: string,
  budget?: string,
) => Promise<void>;

/*
 * Mirrors ConversationGenerationController.streamCompletion: sets SSE headers via the
 * `onReadyToStream` callback at the exact point the service is ready to
 * stream, then writes every yielded chunk to `res` — the same split of
 * responsibility the controller uses in production. `getService` is read on
 * each call, because each spec rebuilds its service in `beforeEach`.
 */
export const createRunStreamCompletion =
  (getService: () => ConversationStreamingService): RunStreamCompletion =>
  async (
    conversationPath,
    token,
    bucket,
    generationId,
    mode,
    message,
    messageIndex,
    model,
    customContent,
    sessionId,
    res,
    clientChannelId,
    timezone,
    lang,
    jobTitle,
    budget,
  ) => {
    const stream = getService().streamCompletion({
      conversationPath,
      credentials: typeof token === 'string' ? staticCredentials(token) : token,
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
      budget,
    });
    for await (const chunk of stream) {
      res.write(chunk);
    }
  };

export const makeLease = (
  abortController = new AbortController(),
): GenerationLease => ({
  abortController,
  operationId: 1,
});

export const textToStream = (chunks: string[]): ReadableStream<Uint8Array> => {
  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
};

/*
 * The SDK mocks below return fixed bodies, often without an ETag header. Storage is
 * consistent and DIAL Core always returns an ETag, so a conditional writer's re-read
 * must see what was written last and every read carries a version: this shim gives
 * the real persistence service that behaviour without rewriting each SDK mock.
 */
export const installStorageConsistency = (
  persistence: ConversationPersistenceService,
): void => {
  let lastWritten: unknown;
  let version = 0;
  const realGetWithVersion =
    persistence.getConversationWithStoredVersion.bind(persistence);
  const realRead = persistence.readConversationWithEtag.bind(persistence);
  const realSaveIfMatch = persistence.saveConversationIfMatch.bind(persistence);
  const realSave = persistence.saveConversation.bind(persistence);
  vi.spyOn(persistence, 'getConversationWithStoredVersion').mockImplementation(
    async (...args) => {
      const result = await realGetWithVersion(...args);
      return {
        ...result,
        stored: { ...result.stored, etag: result.stored.etag ?? '"v0"' },
      };
    },
  );
  vi.spyOn(persistence, 'readConversationWithEtag').mockImplementation(
    async (...args) => {
      if (lastWritten !== undefined) {
        return {
          conversation: structuredClone(lastWritten) as never,
          etag: `"w${version}"`,
        };
      }
      const stored = await realRead(...args);
      return stored && { ...stored, etag: stored.etag ?? '"v0"' };
    },
  );
  vi.spyOn(persistence, 'saveConversationIfMatch').mockImplementation(
    async (...args) => {
      const result = await realSaveIfMatch(...args);
      if (result.isSaved) {
        lastWritten = structuredClone(args[3]);
        version += 1;
      }
      return result;
    },
  );
  vi.spyOn(persistence, 'saveConversation').mockImplementation(
    async (...args) => {
      const result = await realSave(...args);
      lastWritten = structuredClone(args[3]);
      version += 1;
      return result;
    },
  );
};

/** The services the former outer `beforeEach` built; each spec destructures it into its own `let`s. */
export interface StreamingHarness {
  service: ConversationStreamingService;
  chatCompletionsAdapter: ChatCompletionsAdapter;
  mockDialClient: DialClientService;
  mockGenerationService: ConversationGenerationService;
  mockDeploymentsService: DeploymentsService;
  mockFeatureFlagsService: FeatureFlagsService;
  mockConversationNamingService: {
    maybeRenameAfterFirstReply: ReturnType<typeof vi.fn>;
  };
  persistenceService: ConversationPersistenceService;
}

/** Builds `ConversationStreamingService` over mocked DIAL Core, registry, deployments and flags. */
export const setupStreamingService = (
  registry?: ConversationGenerationService,
): StreamingHarness => {
  const mockDialClient = {
    client: {
      createResponse: vi.fn(),
      deleteConversation: vi.fn(),
      getConversation: vi.fn(),
      getConversationMetadata: vi.fn(),
      getSharedResources: vi.fn().mockResolvedValue({ data: undefined }),
      moveResource: vi.fn(),
      saveConversation: vi.fn(),
      sendChatCompletionRequest: vi.fn(),
      subscribeToResources: vi.fn(),
    },
    baseUrl: 'http://localhost:3000',
    dialApiVersion: '2024-10-21',
  } as unknown as DialClientService;
  const mockConversationNamingService = {
    maybeRenameAfterFirstReply: vi.fn(),
  };
  const mockGenerationService =
    registry ??
    ({
      register: vi.fn().mockReturnValue(makeLease()),
      abort: vi.fn().mockReturnValue(true),
      hasLocalForegroundGeneration: vi.fn().mockReturnValue(false),
      setBackground: vi.fn(),
      complete: vi.fn(),
      persistenceFailed: vi.fn(),
      error: vi.fn(),
      beginFinalizing: vi.fn(),
      getCancellation: vi.fn().mockReturnValue({ requested: false }),
      getAssembledMessage: vi.fn(),
      seedAssembledMessage: vi.fn(),
      applyChunk: vi.fn(),
      attach: vi.fn(),
      abandonPreparation: vi.fn(),
      requestUserStop: vi.fn(),
      cancel: vi.fn(),
    } as unknown as ConversationGenerationService);
  const mockDeploymentsService = {
    getDeploymentDetails: vi.fn().mockResolvedValue({
      id: 'gpt-4o',
      type: DeploymentItemType.Model,
      modelDetails: { features: { chatCompletion: true } },
    }),
    getDeploymentInterfaces: vi.fn().mockResolvedValue([]),
    resolveDeploymentItem: vi.fn().mockResolvedValue(null),
  } as unknown as DeploymentsService;
  /*
   * Defaults to enabled so existing Responses-selection tests (which cover
   * resolveGenerationApi's own capability logic, not the feature flag)
   * don't need to know about the flag. Tests covering the flag itself
   * override this per-case.
   */
  const mockFeatureFlagsService = {
    isEnabled: vi.fn().mockResolvedValue(true),
  } as unknown as FeatureFlagsService;
  const persistenceService = new ConversationPersistenceService(
    mockDialClient,
    mockConversationNamingService as never,
    new ConversationTitleCacheService(),
    new ProjectConversationStore(mockDialClient),
  );
  installStorageConsistency(persistenceService);
  const chatCompletionsAdapter = new ChatCompletionsAdapter(mockDialClient);
  const service = new ConversationStreamingService(
    mockDialClient,
    mockGenerationService,
    persistenceService,
    mockDeploymentsService,
    new ResponsesAdapter(mockDialClient),
    chatCompletionsAdapter,
    new GenerationApiSelector(mockDeploymentsService, mockFeatureFlagsService),
    new BackgroundGenerationService(
      persistenceService,
      new ResponsesAdapter(mockDialClient),
      new CoreResponsesClient(mockDialClient),
      mockGenerationService,
    ),
    { get: () => undefined } as never,
    new ForegroundDeferredWrites(persistenceService),
  );
  vi.spyOn(mockDialClient.client, 'saveConversation').mockResolvedValue({
    data: {},
  } as never);
  vi.spyOn(mockDialClient.client, 'getConversation').mockRejectedValue({
    error: { status: 404 },
  } as never);
  return {
    service,
    chatCompletionsAdapter,
    mockDialClient,
    mockGenerationService,
    mockDeploymentsService,
    mockFeatureFlagsService,
    mockConversationNamingService,
    persistenceService,
  };
};
