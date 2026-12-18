import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  BadGatewayException,
  INestApplication,
  NotFoundException,
  ServiceUnavailableException,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import type {
  NextFunction,
  Request as ExpressRequest,
  Response as ExpressResponse,
} from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeatureFlagsService } from '../../app-config/feature-flags/feature-flags.service';
import { FEATURE_KEY_METADATA } from '../../app-config/feature-flags/require-feature.decorator';
import { AuthSource } from '../../auth/auth-source.enum';
import { generationCredentialsTestProvider } from '../../auth/credentials/tests/generation-credentials.fixtures';
import type { EnvironmentVariables } from '../../config/environment.config';
import { DeploymentsService } from '../../deployments/deployments.service';
import { DialClientService } from '../../dial/dial-client.service';
import { ConversationReadStateService } from '../../scheduled-task-unread/conversation-read-state.service';
import { ScheduledTaskUnreadService } from '../../scheduled-task-unread/scheduled-task-unread.service';
import { UserConfigService } from '../../user-config/user-config.service';
import { ConversationGenerationController } from '../conversation-generation.controller';
import { ConversationTitlesController } from '../conversation-titles.controller';
import { ConversationController } from '../conversation.controller';
import { ConversationService } from '../conversation.service';
import { BackgroundGenerationService } from '../generation/background-generation.service';
import { ChatCompletionsAdapter } from '../generation/chat-completions.adapter';
import {
  ConversationGenerationService,
  GenerationStatus,
} from '../generation/conversation-generation.service';
import { CoreResponsesClient } from '../generation/core-responses.client';
import { GenerationApiSelector } from '../generation/generation-api-selector.service';
import { ResponsesAdapter } from '../generation/responses.adapter';
import { ConversationLifecycleService } from '../lifecycle/conversation-lifecycle.service';
import { ConversationListingService } from '../listing/conversation-listing.service';
import { ConversationTitleCacheService } from '../listing/conversation-title-cache.service';
import { ConversationTitleStreamService } from '../listing/conversation-title-stream.service';
import { ConversationTitlesService } from '../listing/conversation-titles.service';
import { ConversationNamingService } from '../naming/conversation-naming.service';
import { ConversationPersistenceService } from '../persistence/conversation-persistence.service';
import { ProjectConversationStore } from '../persistence/project-conversation.store';
import { PublishedFolderAttachmentsService } from '../published-folder-attachments.service';
import { ConversationCompletionsResponder } from '../streaming/conversation-completions.responder';
import { ConversationStreamingService } from '../streaming/conversation-streaming.service';
import { ForegroundDeferredWrites } from '../streaming/foreground-deferred-writes';
import type { StreamCompletionRequest } from '../streaming/stream-completion-request';

const TEST_USER = {
  sid: 'test-sid',
  sub: 'test-sub',
  providerId: 'keycloak',
  at: 'test-access-token',
  bucket: 'test-bucket',
  claims: {},
  csrf: 'test-csrf',
};

describe('ConversationController (integration)', () => {
  let app: INestApplication;
  let service: {
    createConversation: ReturnType<typeof vi.fn>;
    listConversations: ReturnType<typeof vi.fn>;
    getConversationTitles: ReturnType<typeof vi.fn>;
    renameConversation: ReturnType<typeof vi.fn>;
    generateTitle: ReturnType<typeof vi.fn>;
    deleteConversations: ReturnType<typeof vi.fn>;
    deleteAllConversations: ReturnType<typeof vi.fn>;
    markConversationViewed: ReturnType<typeof vi.fn>;
    resolveBackgroundAttach: ReturnType<typeof vi.fn>;
    stopBackgroundGeneration: ReturnType<typeof vi.fn>;
    stopForegroundGeneration: ReturnType<typeof vi.fn>;
    saveClientConversation: ReturnType<typeof vi.fn>;
    getConversation: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    service = {
      resolveBackgroundAttach: vi.fn().mockResolvedValue(null),
      stopBackgroundGeneration: vi.fn().mockResolvedValue('not_background'),
      stopForegroundGeneration: vi.fn().mockResolvedValue('not_found'),
      createConversation: vi.fn(),
      listConversations: vi.fn(),
      getConversationTitles: vi.fn(),
      renameConversation: vi.fn(),
      generateTitle: vi.fn(),
      deleteConversations: vi.fn(),
      deleteAllConversations: vi.fn(),
      markConversationViewed: vi.fn(),
      saveClientConversation: vi.fn(),
      getConversation: vi.fn(),
    };

    const mockGenerationService = {
      register: vi.fn().mockReturnValue(new AbortController()),
      abort: vi.fn().mockReturnValue(true),
      hasLocalForegroundGeneration: vi.fn().mockReturnValue(false),
      setBackground: vi.fn(),
      complete: vi.fn(),
      error: vi.fn(),
      getStatus: vi.fn().mockReturnValue(GenerationStatus.Active),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [
        ConversationController,
        ConversationGenerationController,
        ConversationTitlesController,
      ],
      providers: [
        ConversationCompletionsResponder,
        generationCredentialsTestProvider,
        { provide: ConversationService, useValue: service },
        {
          provide: ConversationGenerationService,
          useValue: mockGenerationService,
        },
      ],
    }).compile();

    app = module.createNestApplication();
    app.use(
      (req: ExpressRequest, _res: ExpressResponse, next: NextFunction) => {
        req.user = TEST_USER;
        req.authSource = AuthSource.Cookie;
        next();
      },
    );
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    await app.listen(0, '127.0.0.1');
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  /*
   * The controllers over the real conversation services, with only the
   * DIAL Core client left to stub: proves what path DIAL Core receives.
   */
  const createRealServiceApp = async (): Promise<INestApplication> => {
    const configService = {
      get: vi.fn((key: string) => {
        if (key === 'DIAL_CORE_URL') return 'http://localhost:3000';
        if (key === 'DIAL_API_KEY') return 'test-api-key';
        return undefined;
      }),
    };

    const realModule: TestingModule = await Test.createTestingModule({
      controllers: [
        ConversationController,
        ConversationGenerationController,
        ConversationTitlesController,
      ],
      providers: [
        ConversationCompletionsResponder,
        generationCredentialsTestProvider,
        { provide: ConfigService, useValue: configService },
        DialClientService,
        ConversationService,
        ConversationPersistenceService,
        ProjectConversationStore,
        ConversationListingService,
        ConversationTitleCacheService,
        ConversationTitlesService,
        ConversationTitleStreamService,
        ConversationLifecycleService,
        PublishedFolderAttachmentsService,
        { provide: CACHE_MANAGER, useValue: { get: vi.fn(), set: vi.fn() } },
        ConversationStreamingService,
        ForegroundDeferredWrites,
        UserConfigService,
        ScheduledTaskUnreadService,
        ConversationReadStateService,
        ConversationGenerationService,
        ChatCompletionsAdapter,
        GenerationApiSelector,
        ResponsesAdapter,
        CoreResponsesClient,
        BackgroundGenerationService,
        {
          provide: ConversationNamingService,
          useValue: { maybeRenameAfterFirstReply: vi.fn() },
        },
        {
          provide: DeploymentsService,
          useValue: { getDeploymentDetails: vi.fn() },
        },
        {
          provide: FeatureFlagsService,
          useValue: { isEnabled: vi.fn().mockResolvedValue(false) },
        },
      ],
    }).compile();

    const realApp = realModule.createNestApplication();
    realApp.use(
      (req: ExpressRequest, _res: ExpressResponse, next: NextFunction) => {
        req.user = TEST_USER;
        req.authSource = AuthSource.Cookie;
        next();
      },
    );
    realApp.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await realApp.init();
    return realApp;
  };

  describe('POST /conversations/titles', () => {
    const id = 'conversations/test-bucket/gpt-4o__Original';

    it('returns a typed title projection and delegates using the session token', async () => {
      service.getConversationTitles.mockResolvedValue({
        items: [{ id, title: 'Renamed' }],
      });
      await request(app.getHttpServer())
        .post('/conversations/titles')
        .send({ ids: [id] })
        .expect(200, { items: [{ id, title: 'Renamed' }] });
      expect(service.getConversationTitles).toHaveBeenCalledWith(
        [id],
        TEST_USER.at,
        expect.any(AbortSignal),
      );
    });

    it.each([
      {},
      { ids: [] },
      { ids: Array<string>(26).fill(id) },
      { ids: ['conversations/test-bucket/../secret'] },
      { ids: ['conversations/test-bucket/%252e%252e/secret'] },
      { ids: ['conversations/test-bucket/a%2F..%2Fsecret'] },
      { ids: ['conversations/test-bucket/name%0Ainjected'] },
      { ids: ['conversations/test-bucket/name%255Cinjected'] },
      { ids: ['https://example.com/conversations/test-bucket/name'] },
      { ids: [id], extra: true },
    ])('rejects an invalid title request: %j', async (payload) => {
      await request(app.getHttpServer())
        .post('/conversations/titles')
        .send(payload)
        .expect(400);
      expect(service.getConversationTitles).not.toHaveBeenCalled();
    });

    it('accepts encoded deployment slashes and literal percent escapes', async () => {
      const ids = [
        'conversations/public/applications/public/Team%2FApp__0.0.1__hello',
        'conversations/other-bucket/applications/public/sample-agent%255F%255F1.0.0__New%20chat',
      ];
      service.getConversationTitles.mockResolvedValue({ items: [] });
      await request(app.getHttpServer())
        .post('/conversations/titles')
        .send({ ids })
        .expect(200);
      expect(service.getConversationTitles).toHaveBeenCalledWith(
        ids,
        TEST_USER.at,
        expect.any(AbortSignal),
      );
    });

    it('preserves an upstream availability failure', async () => {
      service.getConversationTitles.mockRejectedValue(
        new ServiceUnavailableException(),
      );
      await request(app.getHttpServer())
        .post('/conversations/titles')
        .send({ ids: [id] })
        .expect(503);
    });
  });

  describe('POST /conversations', () => {
    it('returns 201 with the created conversation for a valid body', async () => {
      const conversation = {
        id: '11111111-1111-1111-1111-111111111111',
        messages: [
          {
            id: '22222222-2222-2222-2222-222222222222',
            role: 'user',
            content: 'Hello',
            timestamp: new Date().toISOString(),
          },
        ],
        createdAt: new Date().toISOString(),
      };
      service.createConversation.mockReturnValue(conversation);

      const result = await request(app.getHttpServer())
        .post('/conversations')
        .send({ firstMessage: 'Hello', deploymentId: 'gpt-4o' })
        .expect(201);

      expect(result.body).toEqual(conversation);
      expect(service.createConversation).toHaveBeenCalledWith(
        'Hello',
        TEST_USER.at,
        TEST_USER.bucket,
        'gpt-4o',
        undefined,
      );
    });

    it.each([
      [
        'returns 400 when firstMessage is empty and no attachment is provided',
        { body: { firstMessage: '', deploymentId: 'gpt-4o' } },
      ],
      ['returns 400 when body is empty', { body: {} }],
      [
        'returns 400 when firstMessage exceeds 50000 characters',
        { body: { firstMessage: 'a'.repeat(50001), deploymentId: 'gpt-4o' } },
      ],
      [
        'returns 400 when deploymentId is missing',
        { body: { firstMessage: 'Hello' } },
      ],
      [
        'returns 400 when deploymentId is an empty string',
        { body: { firstMessage: 'Hello', deploymentId: '' } },
      ],
      [
        'returns 400 when deploymentId exceeds 256 characters',
        { body: { firstMessage: 'Hello', deploymentId: 'a'.repeat(257) } },
      ],
      [
        'returns 400 when deploymentId contains disallowed characters',
        { body: { firstMessage: 'Hello', deploymentId: 'bad{id}' } },
      ],
      [
        'returns 400 when deploymentId contains malformed percent-encoding',
        {
          body: {
            firstMessage: 'Hello',
            deploymentId: 'applications/bad%2-id',
          },
        },
      ],
    ])('%s', async (_name, { body }) => {
      await request(app.getHttpServer())
        .post('/conversations')
        .send(body)
        .expect(400);
    });

    it('accepts a percent-encoded deploymentId from the deployments API', async () => {
      const conversation = { id: 'test-bucket/applications/app__Hello' };
      const deploymentId =
        'applications/6LLV3pmfwUbYZj3jFvKWdANHFmWwX3P6eFoFKoxZJVrEW5cQzK965U43R5kWqKCwtd/Untitled%20app%201__0.0.1';
      service.createConversation.mockReturnValue(conversation);

      const result = await request(app.getHttpServer())
        .post('/conversations')
        .send({ firstMessage: 'Hello', deploymentId })
        .expect(201);

      expect(result.body).toEqual(conversation);
      expect(service.createConversation).toHaveBeenCalledWith(
        'Hello',
        TEST_USER.at,
        TEST_USER.bucket,
        deploymentId,
        undefined,
      );
    });

    it('accepts a deploymentId of an agent published into a folder with an ampersand', async () => {
      const conversation = { id: 'test-bucket/applications/app__Hello' };
      const deploymentId = 'applications/public/team/AI & Data/agent__1.0.0';
      service.createConversation.mockReturnValue(conversation);

      await request(app.getHttpServer())
        .post('/conversations')
        .send({ firstMessage: 'Hello', deploymentId })
        .expect(201);

      expect(service.createConversation).toHaveBeenCalledWith(
        'Hello',
        TEST_USER.at,
        TEST_USER.bucket,
        deploymentId,
        undefined,
      );
    });

    it('accepts a deploymentId containing parentheses', async () => {
      const conversation = {
        id: 'test-bucket/gemini-2.5-flash-image_(ek)__Hello',
      };
      const deploymentId = 'gemini-2.5-flash-image_(ek)';
      service.createConversation.mockReturnValue(conversation);

      const result = await request(app.getHttpServer())
        .post('/conversations')
        .send({ firstMessage: 'Hello', deploymentId })
        .expect(201);

      expect(result.body).toEqual(conversation);
      expect(service.createConversation).toHaveBeenCalledWith(
        'Hello',
        TEST_USER.at,
        TEST_USER.bucket,
        deploymentId,
        undefined,
      );
    });

    it('returns 201 with a valid conversation shape from the real service', async () => {
      const realApp = await createRealServiceApp();

      vi.spyOn(
        realApp.get(DialClientService).client,
        'saveConversation',
      ).mockResolvedValue({ data: {} } as never);
      vi.spyOn(
        realApp.get(DialClientService).client,
        'getConversationMetadata',
      ).mockResolvedValue({ data: null, error: { status: 404 } } as never);

      const result = await request(realApp.getHttpServer())
        .post('/conversations')
        .send({
          firstMessage: 'Hello from integration',
          deploymentId: 'gpt-4o',
        })
        .expect(201);

      expect(result.body.id).toMatch(
        /^test-bucket\/gpt-4o__Hello from integration__[0-9a-f-]{36}$/,
      );
      expect(result.body.messages).toHaveLength(1);
      expect(result.body.messages[0].content).toBe('Hello from integration');

      await realApp.close();
    });

    it('returns 201 when valid attachments are provided', async () => {
      const conversation = { id: 'test-id', messages: [] };
      service.createConversation.mockReturnValue(conversation);

      const result = await request(app.getHttpServer())
        .post('/conversations')
        .send({
          firstMessage: 'Here is a file',
          deploymentId: 'gpt-4o',
          custom_content: {
            attachments: [
              {
                type: 'application/pdf',
                title: 'report.pdf',
                data: 'base64data',
              },
            ],
          },
        })
        .expect(201);

      expect(result.body).toEqual(conversation);
      expect(service.createConversation).toHaveBeenCalledWith(
        'Here is a file',
        TEST_USER.at,
        TEST_USER.bucket,
        'gpt-4o',
        {
          attachments: [
            {
              type: 'application/pdf',
              title: 'report.pdf',
              data: 'base64data',
            },
          ],
        },
      );
    });

    it('returns 201 with an empty firstMessage when an attachment is provided', async () => {
      const conversation = { id: 'test-id', messages: [] };
      service.createConversation.mockReturnValue(conversation);

      const result = await request(app.getHttpServer())
        .post('/conversations')
        .send({
          firstMessage: '',
          deploymentId: 'gpt-4o',
          custom_content: {
            attachments: [
              {
                type: 'application/pdf',
                title: 'report.pdf',
                data: 'base64data',
              },
            ],
          },
        })
        .expect(201);

      expect(result.body).toEqual(conversation);
      expect(service.createConversation).toHaveBeenCalledWith(
        '',
        TEST_USER.at,
        TEST_USER.bucket,
        'gpt-4o',
        {
          attachments: [
            {
              type: 'application/pdf',
              title: 'report.pdf',
              data: 'base64data',
            },
          ],
        },
      );
    });

    it('returns 400 when an attachment is missing the required type field', async () => {
      await request(app.getHttpServer())
        .post('/conversations')
        .send({
          firstMessage: 'Hello',
          deploymentId: 'gpt-4o',
          custom_content: { attachments: [{ title: 'file.pdf' }] },
        })
        .expect(400);
    });

    it('returns 400 when an attachment is missing the required title field', async () => {
      await request(app.getHttpServer())
        .post('/conversations')
        .send({
          firstMessage: 'Hello',
          deploymentId: 'gpt-4o',
          custom_content: { attachments: [{ type: 'application/pdf' }] },
        })
        .expect(400);
    });

    it('returns 201 when a valid https url is provided in an attachment', async () => {
      const conversation = { id: 'test-id', messages: [] };
      service.createConversation.mockReturnValue(conversation);

      await request(app.getHttpServer())
        .post('/conversations')
        .send({
          firstMessage: 'Here is a link',
          deploymentId: 'gpt-4o',
          custom_content: {
            attachments: [
              {
                type: 'image/png',
                title: 'screenshot.png',
                url: 'https://files.example.com/screenshot.png',
              },
            ],
          },
        })
        .expect(201);
    });

    it('returns 201 when a DIAL file path is provided in an attachment url', async () => {
      const conversation = { id: 'test-id', messages: [] };
      service.createConversation.mockReturnValue(conversation);

      await request(app.getHttpServer())
        .post('/conversations')
        .send({
          firstMessage: 'Here is a file',
          deploymentId: 'gpt-4o',
          custom_content: {
            attachments: [
              {
                type: 'image/jpeg',
                title: 'IMG_4740 2.jpg',
                url: 'files/6LLV3pmfwUbYZj3jFvKWdANHFmWwX3P6eFoFKoxZJVrEW5cQzK965U43R5kWqKCwtd/uploads/2026-06/IMG_4740%202.jpg',
              },
            ],
          },
        })
        .expect(201);
    });

    it.each([
      'http://169.254.169.254/latest/meta-data/',
      'http://internal.service/secret',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'not-a-url',
      'files/bucket/uploads/2026-06/../secret.txt',
      'files/bucket/uploads/2026-06/secret%2ftoken.txt',
    ])(
      'returns 400 when attachment url is a disallowed value: %s',
      async (badUrl) => {
        await request(app.getHttpServer())
          .post('/conversations')
          .send({
            firstMessage: 'Hello',
            deploymentId: 'gpt-4o',
            custom_content: {
              attachments: [{ type: 'image/png', title: 'x.png', url: badUrl }],
            },
          })
          .expect(400);
      },
    );

    it.each([
      'http://169.254.169.254/latest/meta-data/',
      'file:///etc/passwd',
      'not-a-url',
    ])(
      'returns 400 when attachment reference_url is a disallowed value: %s',
      async (badUrl) => {
        await request(app.getHttpServer())
          .post('/conversations')
          .send({
            firstMessage: 'Hello',
            deploymentId: 'gpt-4o',
            custom_content: {
              attachments: [
                {
                  type: 'image/png',
                  title: 'x.png',
                  data: 'base64data',
                  reference_url: badUrl,
                },
              ],
            },
          })
          .expect(400);
      },
    );
  });

  describe('GET /conversations/list', () => {
    it('returns 200 with items', async () => {
      const response = { items: [], nextToken: undefined };
      service.listConversations.mockReturnValue(response);

      await request(app.getHttpServer()).get('/conversations/list').expect(200);

      expect(service.listConversations).toHaveBeenCalledWith(
        TEST_USER.at,
        TEST_USER.bucket,
        undefined,
        undefined,
      );
    });

    it('forwards limit and nextToken to the service', async () => {
      const response = { items: [], nextToken: undefined };
      service.listConversations.mockReturnValue(response);

      await request(app.getHttpServer())
        .get('/conversations/list?limit=50&nextToken=abc123')
        .expect(200);

      expect(service.listConversations).toHaveBeenCalledWith(
        TEST_USER.at,
        TEST_USER.bucket,
        50,
        'abc123',
      );
    });

    it('accepts a limit of 1000', async () => {
      const response = { items: [], nextToken: undefined };
      service.listConversations.mockReturnValue(response);

      await request(app.getHttpServer())
        .get('/conversations/list?limit=1000')
        .expect(200);

      expect(service.listConversations).toHaveBeenCalledWith(
        TEST_USER.at,
        TEST_USER.bucket,
        1000,
        undefined,
      );
    });

    it('returns 400 when limit exceeds 1000', async () => {
      await request(app.getHttpServer())
        .get('/conversations/list?limit=1001')
        .expect(400);
    });

    it('returns 400 when limit is below 1', async () => {
      await request(app.getHttpServer())
        .get('/conversations/list?limit=0')
        .expect(400);
    });

    it('returns 400 when nextToken exceeds 4096 characters', async () => {
      await request(app.getHttpServer())
        .get(`/conversations/list?nextToken=${'x'.repeat(4097)}`)
        .expect(400);
    });

    it('returns the public-bucket item verbatim for a published conversation, without falling back to the caller bucket', async () => {
      const response = {
        items: [
          {
            id: 'conversations/public/folder/gpt-4o__shared-title',
            title: 'shared-title',
            updatedAt: 2000,
            sharedWithMe: false,
            publishedWithMe: true,
            isPinned: false,
            isReadonly: true,
          },
        ],
        nextToken: undefined,
      };
      service.listConversations.mockReturnValue(response);

      const { body } = await request(app.getHttpServer())
        .get('/conversations/list')
        .expect(200);

      expect(body.items).toHaveLength(1);
      expect(body.items[0].id).toBe(
        'conversations/public/folder/gpt-4o__shared-title',
      );
      expect(
        body.items[0].id.startsWith(`conversations/${TEST_USER.bucket}/`),
      ).toBe(false);
    });

    it('returns isScheduledTask, scheduleId, and runId for a scheduler-created conversation', async () => {
      const response = {
        items: [
          {
            id: 'conversations/test-bucket/.scheduler/sched_abc/gpt-4o__Morning briefing__c7aeee4c-c01f-41f2-b0db-b8a1a39943f5',
            title: 'Morning briefing',
            updatedAt: 2000,
            sharedWithMe: false,
            publishedWithMe: false,
            isPinned: false,
            isReadonly: false,
            isScheduledTask: true,
            scheduleId: 'sched_abc',
            runId: 'c7aeee4c-c01f-41f2-b0db-b8a1a39943f5',
          },
          {
            id: 'conversations/test-bucket/gpt-4o__Regular chat__uuid',
            title: 'Regular chat',
            updatedAt: 1000,
            sharedWithMe: false,
            publishedWithMe: false,
            isPinned: false,
            isReadonly: false,
            isScheduledTask: false,
          },
        ],
        nextToken: undefined,
      };
      service.listConversations.mockReturnValue(response);

      const { body } = await request(app.getHttpServer())
        .get('/conversations/list')
        .expect(200);

      expect(body.items[0]).toMatchObject({
        isScheduledTask: true,
        scheduleId: 'sched_abc',
        runId: 'c7aeee4c-c01f-41f2-b0db-b8a1a39943f5',
      });
      expect(body.items[1].isScheduledTask).toBe(false);
      expect(body.items[1].scheduleId).toBeUndefined();
      expect(body.items[1].runId).toBeUndefined();
    });
  });

  describe('PUT and GET /conversations — nested stages', () => {
    const path = 'test-bucket/nested.json';
    const nestedConversation = (parent: unknown) => ({
      id: path,
      folderId: 'test-bucket',
      name: 'Nested stages',
      model: { id: 'agent' },
      prompt: '',
      temperature: 1,
      messages: [
        {
          role: 'assistant',
          content: 'Result',
          timestamp: '2026-09-30T10:00:00.000Z',
          custom_content: {
            stages: [
              { index: 0, name: 'Plan', status: 'completed' },
              {
                index: 1,
                parent_stage_index: parent,
                name: 'Search',
                status: 'completed',
              },
            ],
          },
        },
      ],
      lastActivityDate: 1790762400000,
      updatedAt: 1790762400000,
      selectedAddons: [],
      assistantModelId: 'agent',
    });

    /* In-memory storage behind the real controller, pipe and serializer. */
    const useInMemoryStorage = () => {
      let stored: unknown;
      service.saveClientConversation.mockImplementation(
        async (_path: string, _at: string, _bucket: string, body: unknown) => {
          stored = body;
          return stored;
        },
      );
      service.getConversation.mockImplementation(async () => stored);
    };

    it('round-trips a zero parent reference through save and get', async () => {
      useInMemoryStorage();
      const conversation = nestedConversation(0);

      const saved = await request(app.getHttpServer())
        .put(`/conversations?path=${encodeURIComponent(path)}`)
        .send({ conversation })
        .expect(200);
      const fetched = await request(app.getHttpServer())
        .get(`/conversations?path=${encodeURIComponent(path)}`)
        .expect(200);

      for (const response of [saved, fetched]) {
        expect(response.body.messages[0].custom_content.stages).toEqual(
          conversation.messages[0].custom_content.stages,
        );
      }
    });

    it('keeps the opaque whole-conversation save policy for stage metadata', async () => {
      useInMemoryStorage();

      const saved = await request(app.getHttpServer())
        .put(`/conversations?path=${encodeURIComponent(path)}`)
        .send({ conversation: nestedConversation(-1) })
        .expect(200);

      expect(
        saved.body.messages[0].custom_content.stages[1].parent_stage_index,
      ).toBe(-1);
    });
  });

  describe('PUT /conversations — settling a generation', () => {
    const path = 'test-bucket/settle.json';
    const conversation = { id: path, name: 'Settle', messages: [] };
    const generationId = 'cfeaf733-4ecd-4898-ad3b-d6835c0b5fc8';

    it('passes settlesGenerationId to the save', async () => {
      service.saveClientConversation.mockResolvedValue(conversation);

      await request(app.getHttpServer())
        .put(`/conversations?path=${encodeURIComponent(path)}`)
        .send({ conversation, settlesGenerationId: generationId })
        .expect(200);

      expect(service.saveClientConversation).toHaveBeenCalledWith(
        path,
        TEST_USER.at,
        TEST_USER.bucket,
        conversation,
        { settlesGenerationId: generationId },
      );
    });

    it('saves without a settlement when the field is absent', async () => {
      service.saveClientConversation.mockResolvedValue(conversation);

      await request(app.getHttpServer())
        .put(`/conversations?path=${encodeURIComponent(path)}`)
        .send({ conversation })
        .expect(200);

      expect(service.saveClientConversation).toHaveBeenCalledWith(
        path,
        TEST_USER.at,
        TEST_USER.bucket,
        conversation,
        { settlesGenerationId: undefined },
      );
    });

    it('rejects a settlesGenerationId that is not a UUID v4 without saving', async () => {
      await request(app.getHttpServer())
        .put(`/conversations?path=${encodeURIComponent(path)}`)
        .send({ conversation, settlesGenerationId: 'not-a-uuid' })
        .expect(400);

      expect(service.saveClientConversation).not.toHaveBeenCalled();
    });
  });

  describe('PATCH /conversations', () => {
    it('returns 200 with the renamed name and the path unchanged', async () => {
      const renamed = { name: 'New Title' };
      service.renameConversation.mockReturnValue(renamed);

      const result = await request(app.getHttpServer())
        .patch('/conversations?path=gpt-4o__Old+Title__uuid')
        .send({ newTitle: 'New Title' })
        .expect(200);

      expect(result.body).toEqual(renamed);
      expect(service.renameConversation).toHaveBeenCalledWith(
        'gpt-4o__Old Title__uuid',
        'New Title',
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });

    it('returns 400 when newTitle is empty', async () => {
      await request(app.getHttpServer())
        .patch('/conversations?path=gpt-4o__Old+Title__uuid')
        .send({ newTitle: '' })
        .expect(400);
    });

    it('returns 400 when newTitle exceeds 255 UTF-8 bytes', async () => {
      await request(app.getHttpServer())
        .patch('/conversations?path=gpt-4o__Old+Title__uuid')
        .send({ newTitle: 'a'.repeat(256) })
        .expect(400);
    });

    it('returns 400 when path query param is missing', async () => {
      await request(app.getHttpServer())
        .patch('/conversations')
        .send({ newTitle: 'New Title' })
        .expect(400);
    });

    it('returns 404 when the conversation does not exist', async () => {
      service.renameConversation.mockRejectedValue(
        new NotFoundException('Conversation not found'),
      );

      await request(app.getHttpServer())
        .patch('/conversations?path=gpt-4o__Missing__uuid')
        .send({ newTitle: 'New Title' })
        .expect(404);
    });
  });

  describe('PATCH /conversations/viewed', () => {
    it('returns 204 and marks the conversation viewed for a valid path', async () => {
      service.markConversationViewed.mockResolvedValue(undefined);

      await request(app.getHttpServer())
        .patch('/conversations/viewed?path=gpt-4o__My+Task__uuid')
        .expect(204);

      expect(service.markConversationViewed).toHaveBeenCalledWith(
        'gpt-4o__My Task__uuid',
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });

    it('returns 204 again when called repeatedly for the same path (idempotent)', async () => {
      service.markConversationViewed.mockResolvedValue(undefined);

      await request(app.getHttpServer())
        .patch('/conversations/viewed?path=gpt-4o__My+Task__uuid')
        .expect(204);
      await request(app.getHttpServer())
        .patch('/conversations/viewed?path=gpt-4o__My+Task__uuid')
        .expect(204);

      expect(service.markConversationViewed).toHaveBeenCalledTimes(2);
    });

    it('returns 400 when path query param is missing', async () => {
      await request(app.getHttpServer())
        .patch('/conversations/viewed')
        .expect(400);
    });
  });

  describe('POST /conversations/generate-title', () => {
    it('returns 200 with the generated name for a valid path', async () => {
      service.generateTitle.mockResolvedValue('Docker networking basics');

      const result = await request(app.getHttpServer())
        .post('/conversations/generate-title?path=gpt-4o__Old+Title__uuid')
        .expect(200);

      expect(result.body).toEqual({ name: 'Docker networking basics' });
      expect(service.generateTitle).toHaveBeenCalledWith(
        'gpt-4o__Old Title__uuid',
        TEST_USER.at,
        TEST_USER.bucket,
        undefined,
      );
    });

    it('forwards a valid X-DIAL-BUDGET header and rejects a malformed one', async () => {
      service.generateTitle.mockResolvedValue('Docker networking basics');

      await request(app.getHttpServer())
        .post('/conversations/generate-title?path=gpt-4o__Old+Title__uuid')
        .set('X-DIAL-BUDGET', 'PRJ/team-a')
        .expect(200);
      expect(service.generateTitle).toHaveBeenCalledWith(
        'gpt-4o__Old Title__uuid',
        TEST_USER.at,
        TEST_USER.bucket,
        'PRJ/team-a',
      );

      service.generateTitle.mockClear();
      await request(app.getHttpServer())
        .post('/conversations/generate-title?path=gpt-4o__Old+Title__uuid')
        .set('X-DIAL-BUDGET', 'a/b/c')
        .expect(400);
      expect(service.generateTitle).not.toHaveBeenCalled();
    });

    it('returns 400 when path query param is missing', async () => {
      await request(app.getHttpServer())
        .post('/conversations/generate-title')
        .expect(400);

      expect(service.generateTitle).not.toHaveBeenCalled();
    });

    it('returns 404 when the conversation does not exist', async () => {
      service.generateTitle.mockRejectedValue(
        new NotFoundException('Conversation not found'),
      );

      await request(app.getHttpServer())
        .post('/conversations/generate-title?path=gpt-4o__Missing__uuid')
        .expect(404);
    });

    it('returns 502 when LLM title generation fails', async () => {
      service.generateTitle.mockRejectedValue(
        new BadGatewayException('LLM title generation failed'),
      );

      await request(app.getHttpServer())
        .post('/conversations/generate-title?path=gpt-4o__Old+Title__uuid')
        .expect(502);
    });

    it('returns 503 when LLM title generation is unavailable', async () => {
      service.generateTitle.mockRejectedValue(
        new ServiceUnavailableException(
          'LLM title generation is not available',
        ),
      );

      await request(app.getHttpServer())
        .post('/conversations/generate-title?path=gpt-4o__Old+Title__uuid')
        .expect(503);
    });
  });

  describe('POST /conversations/deletions', () => {
    const mockResult = {
      requested: 1,
      deleted: 1,
      alreadyAbsent: 0,
      failed: [],
    };

    it('returns 200 with deletion result for a valid body', async () => {
      service.deleteConversations.mockResolvedValue(mockResult);

      const result = await request(app.getHttpServer())
        .post('/conversations/deletions')
        .send({ ids: ['conversations/test-bucket/chat'] })
        .expect(200);

      expect(result.body).toEqual(mockResult);
      expect(service.deleteConversations).toHaveBeenCalledWith(
        ['conversations/test-bucket/chat'],
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });

    it('returns 400 when ids is empty', async () => {
      await request(app.getHttpServer())
        .post('/conversations/deletions')
        .send({ ids: [] })
        .expect(400);
    });

    it('returns 400 when ids has more than 100 items', async () => {
      const ids = Array.from({ length: 101 }, (_, i) => `conv-${i}`);
      await request(app.getHttpServer())
        .post('/conversations/deletions')
        .send({ ids })
        .expect(400);
    });

    it('returns 400 when ids contains a non-string element', async () => {
      await request(app.getHttpServer())
        .post('/conversations/deletions')
        .send({ ids: [123] })
        .expect(400);
    });

    it('returns 400 when body is missing', async () => {
      await request(app.getHttpServer())
        .post('/conversations/deletions')
        .send({})
        .expect(400);
    });
  });

  describe('POST /conversations/deletions/all', () => {
    const mockResult = {
      requested: 5,
      deleted: 5,
      alreadyAbsent: 0,
      failed: [],
    };

    it('returns 200 with deletion result for { confirm: true }', async () => {
      service.deleteAllConversations.mockResolvedValue(mockResult);

      const result = await request(app.getHttpServer())
        .post('/conversations/deletions/all')
        .send({ confirm: true })
        .expect(200);

      expect(result.body).toEqual(mockResult);
      expect(service.deleteAllConversations).toHaveBeenCalledWith(
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });

    it('returns 400 when confirm is false', async () => {
      await request(app.getHttpServer())
        .post('/conversations/deletions/all')
        .send({ confirm: false })
        .expect(400);
    });

    it('returns 400 when confirm is missing', async () => {
      await request(app.getHttpServer())
        .post('/conversations/deletions/all')
        .send({})
        .expect(400);
    });
  });

  describe('POST /conversations/completions', () => {
    it('carries no @RequireFeature/FeatureGuard metadata tied to ResponsesApiEnabled', () => {
      /*
       * The Responses-vs-Chat-Completions selection is an internal routing
       * decision (GenerationApiSelector.select),
       * not a per-route feature gate — a disabled flag must select Chat
       * Completions, never 403 the whole endpoint. Asserted via reflection
       * rather than an HTTP call so it fails fast on either an accidental
       * `@UseGuards(FeatureGuard)` or `@RequireFeature(...)` addition.
       */
      const metadata = Reflect.getMetadata(
        FEATURE_KEY_METADATA,
        ConversationGenerationController.prototype.streamCompletion,
      );
      expect(metadata).toBeUndefined();
    });

    /*
     * `generation-registry`'s admission rule is "a present entry is always a
     * conflict" — including one that is finalizing, not only an active one.
     * Wired against the real registry, not a mock, because the previous
     * behaviour (silently replacing a finalizing entry) is exactly what this
     * change removes.
     */
    it('returns 409 for a same-principal, same-path submit arriving while the prior generation is finalizing, before an SSE 200 opens', async () => {
      const path = 'test-bucket/gpt-4o__Hello__uuid';
      const realGenerationService = new ConversationGenerationService(
        {
          get: () => undefined,
        } as unknown as ConfigService<EnvironmentVariables>,
        0,
      );
      const existingLease = realGenerationService.register(
        `c:${TEST_USER.sid}`,
        path,
        'existing-gen-id',
      );
      realGenerationService.beginFinalizing(existingLease);

      const streamingStub = {
        resolveBackgroundAttach: vi.fn().mockResolvedValue(null),
        stopBackgroundGeneration: vi.fn().mockResolvedValue('not_background'),
        stopForegroundGeneration: vi.fn().mockResolvedValue('not_found'),
        streamCompletion: vi.fn().mockImplementation(async function* ({
          conversationPath: streamPath,
          generationId,
        }: StreamCompletionRequest) {
          /* Mirrors ConversationStreamingService.streamCompletion's first call. */
          realGenerationService.register(
            `c:${TEST_USER.sid}`,
            streamPath,
            generationId,
          );
          yield Buffer.from('data: unused\n\n');
        }),
      };

      const module: TestingModule = await Test.createTestingModule({
        controllers: [
          ConversationController,
          ConversationGenerationController,
          ConversationTitlesController,
        ],
        providers: [
          ConversationCompletionsResponder,
          generationCredentialsTestProvider,
          { provide: ConversationService, useValue: streamingStub },
          {
            provide: ConversationGenerationService,
            useValue: realGenerationService,
          },
        ],
      }).compile();

      const conflictApp = module.createNestApplication();
      conflictApp.use(
        (req: ExpressRequest, _res: ExpressResponse, next: NextFunction) => {
          req.user = TEST_USER;
          req.authSource = AuthSource.Cookie;
          next();
        },
      );
      conflictApp.useGlobalPipes(
        new ValidationPipe({
          whitelist: true,
          forbidNonWhitelisted: true,
          transform: true,
        }),
      );
      await conflictApp.init();
      await conflictApp.listen(0, '127.0.0.1');

      try {
        const res = await request(conflictApp.getHttpServer())
          .post('/conversations/completions')
          .send({
            generationId: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',
            path,
            model: 'gpt-4o',
            mode: 'append',
            message: 'Hello',
          })
          .expect(409);

        expect(res.body.message).toContain('already active');
        expect(res.headers['content-type']).not.toContain('text/event-stream');
      } finally {
        realGenerationService.onModuleDestroy();
        await conflictApp.close();
      }
    });
  });

  describe('real service — plain conversation paths', () => {
    /*
     * The front-end sends a plain path (decoded once from the listed id);
     * DIAL Core must receive it encoded exactly once.
     */
    let realApp: INestApplication;
    let dialClient: DialClientService['client'];
    const storedConversation = {
      id: 'test-bucket/gpt-4o__My chat__r2',
      folderId: 'test-bucket',
      name: 'My chat',
      model: { id: 'gpt-4o' },
      messages: [],
    };

    beforeEach(async () => {
      realApp = await createRealServiceApp();
      dialClient = realApp.get(DialClientService).client;
      vi.spyOn(dialClient, 'getConversation').mockResolvedValue({
        data: storedConversation,
        response: new Response(null, { headers: { etag: '"v1"' } }),
      } as never);
      vi.spyOn(dialClient, 'saveConversation').mockResolvedValue({
        data: {},
        response: new Response(null),
      } as never);
    });

    afterEach(async () => {
      await realApp.close();
    });

    it('reads a title with literal percent escapes at its path encoded once', async () => {
      await request(realApp.getHttpServer())
        .get(
          `/conversations?path=${encodeURIComponent('test-bucket/gpt-4o__50%25 done%2FQ1__r1')}`,
        )
        .expect(200);

      expect(dialClient.getConversation).toHaveBeenCalledWith(
        'test-bucket',
        'gpt-4o__50%2525%20done%252FQ1__r1',
        expect.any(Object),
      );
    });

    it('saves a title with a space at its path encoded once', async () => {
      await request(realApp.getHttpServer())
        .put(`/conversations?path=${encodeURIComponent('gpt-4o__My chat__r2')}`)
        .send({ conversation: storedConversation })
        .expect(200);

      expect(dialClient.saveConversation).toHaveBeenCalledWith(
        'test-bucket',
        'gpt-4o__My%20chat__r2',
        expect.any(Object),
      );
    });

    it('renames a title with a space at its path encoded once', async () => {
      await request(realApp.getHttpServer())
        .patch(
          `/conversations?path=${encodeURIComponent('gpt-4o__My chat__r2')}`,
        )
        .send({ newTitle: 'Renamed' })
        .expect(200);

      expect(dialClient.getConversation).toHaveBeenCalledWith(
        'test-bucket',
        'gpt-4o__My%20chat__r2',
        expect.any(Object),
      );
      expect(dialClient.saveConversation).toHaveBeenCalledWith(
        'test-bucket',
        'gpt-4o__My%20chat__r2',
        expect.any(Object),
      );
    });
  });
});
