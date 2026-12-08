import { vi } from 'vitest';
import { handleDialSdkError } from '../../../common/dial/dial-error.mapper';
import type { DialClientService } from '../../../dial/dial-client.service';
import type { ConversationResponseDto } from '../../../openapi/openapi-response.dto';
import { ConversationTitleCacheService } from '../../listing/conversation-title-cache.service';
import { ConversationPersistenceService } from '../../persistence/conversation-persistence.service';
import { ProjectConversationStore } from '../../persistence/project-conversation.store';
import { ConversationLifecycleService } from '../conversation-lifecycle.service';

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ISO_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;
export const TEST_CONVERSATION: ConversationResponseDto = {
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

/** The services the former outer `beforeEach` built; each spec destructures the ones it reads into its own `let`s. */
export interface LifecycleHarness {
  service: ConversationLifecycleService;
  mockDialClient: DialClientService;
  mockUserConfigService: {
    getPinnedIds: ReturnType<typeof vi.fn>;
    updatePin: ReturnType<typeof vi.fn>;
  };
  mockConversationNamingService: {
    maybeRenameAfterFirstReply: ReturnType<typeof vi.fn>;
  };
  persistenceService: ConversationPersistenceService;
  mockDeploymentsService: {
    resolveDeploymentItem: ReturnType<typeof vi.fn>;
  };
  mockPublishedFolderAttachments: {
    resolve: ReturnType<typeof vi.fn>;
  };
  mockReadStateService: {
    getReadBefore: ReturnType<typeof vi.fn>;
    addViewed: ReturnType<typeof vi.fn>;
  };
}

/** Builds `ConversationLifecycleService` over a mocked DIAL Core client, user config, deployments and read state. */
export const setupLifecycleService = (): LifecycleHarness => {
  const mockDialClient = {
    client: {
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
  const mockUserConfigService = {
    getPinnedIds: vi.fn().mockResolvedValue([]),
    updatePin: vi.fn().mockResolvedValue(undefined),
  };
  const mockConversationNamingService = {
    maybeRenameAfterFirstReply: vi.fn(),
  };
  const persistenceService = new ConversationPersistenceService(
    mockDialClient,
    mockConversationNamingService as never,
    new ConversationTitleCacheService(),
    new ProjectConversationStore(mockDialClient),
  );
  const mockDeploymentsService = {
    resolveDeploymentItem: vi.fn().mockResolvedValue(null),
  };
  const mockPublishedFolderAttachments = {
    resolve: vi.fn(async (conversation: unknown) => conversation),
  };
  const mockReadStateService = {
    getReadBefore: vi.fn().mockResolvedValue(null),
    addViewed: vi.fn().mockResolvedValue(undefined),
  };
  const service = new ConversationLifecycleService(
    mockDialClient,
    mockUserConfigService as never,
    persistenceService,
    mockDeploymentsService as never,
    mockPublishedFolderAttachments as never,
    new ConversationTitleCacheService(),
    mockReadStateService as never,
  );
  vi.mocked(handleDialSdkError).mockReset();
  vi.spyOn(mockDialClient.client, 'saveConversation').mockResolvedValue({
    data: {},
  } as never);
  vi.spyOn(mockDialClient.client, 'getConversation').mockRejectedValue({
    error: { status: 404 },
  } as never);
  /*
   * Default: no path collision on duplicate (metadata lookup returns 404).
   * Individual duplicateConversation tests override this when needed.
   */
  vi.spyOn(mockDialClient.client, 'getConversationMetadata').mockResolvedValue({
    data: null,
    error: { status: 404 },
    response: new Response(null, { status: 404 }),
  } as never);
  return {
    service,
    mockDialClient,
    mockUserConfigService,
    mockConversationNamingService,
    persistenceService,
    mockDeploymentsService,
    mockPublishedFolderAttachments,
    mockReadStateService,
  };
};
