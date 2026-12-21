import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { NextFunction, Response } from 'express';
import request from 'supertest';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from 'vitest';
import type { FeatureFlagsService } from '../../app-config/feature-flags/feature-flags.service';
import { AuthSource } from '../../auth/auth-source.enum';
import { GenerationCredentialsService } from '../../auth/credentials/generation-credentials.service';
import { ProviderRegistryService } from '../../auth/providers/provider-registry.service';
import { RefreshService } from '../../auth/refresh/refresh.service';
import type { SessionPayload } from '../../auth/session/session.types';
import type { EnvironmentVariables } from '../../config/environment.config';
import type { DeploymentsService } from '../../deployments/deployments.service';
import { DialClientService } from '../../dial/dial-client.service';
import type { HttpRequest } from '../../http';
import type { ConversationResponseDto } from '../../openapi/openapi-response.dto';
import { ConversationGenerationController } from '../conversation-generation.controller';
import { ConversationController } from '../conversation.controller';
import { ConversationService } from '../conversation.service';
import { BackgroundGenerationService } from '../generation/background-generation.service';
import { ChatCompletionsAdapter } from '../generation/chat-completions.adapter';
import {
  ConversationGenerationService,
  type GenerationTerminalEvent,
} from '../generation/conversation-generation.service';
import { CoreResponsesClient } from '../generation/core-responses.client';
import { GenerationApiSelector } from '../generation/generation-api-selector.service';
import {
  ForegroundGenerationOutcome,
  foregroundGenerationOutcomesTotal,
} from '../generation/generation-metrics';
import { ResponsesAdapter } from '../generation/responses.adapter';
import { ConversationTitleCacheService } from '../listing/conversation-title-cache.service';
import { ConversationPersistenceService } from '../persistence/conversation-persistence.service';
import { ProjectConversationStore } from '../persistence/project-conversation.store';
import { ConversationCompletionsResponder } from '../streaming/conversation-completions.responder';
import { ConversationStreamingService } from '../streaming/conversation-streaming.service';
import { ForegroundDeferredWrites } from '../streaming/foreground-deferred-writes';

/*
 * Actual loopback HTTP, installed SDK, persistence, relay and Nest controller.
 * Only identity/deployment discovery and the external Core server are fixtures.
 * The synthetic Core clock can cross token expiry during the open stream;
 * no production credential, IdP or storage is contacted.
 */
describe('completion persistence over HTTP', () => {
  let app: INestApplication;
  let core: Server;
  let registry: ConversationGenerationService;
  let stored: ConversationResponseDto;
  /* DIAL Core's version of `stored`, returned as its ETag and checked against If-Match. */
  let storedVersion: number;
  let terminalStatus: number;
  let coreTime: number;
  let writes: { body: ConversationResponseDto; authorization?: string }[];
  let terminalEvents: GenerationTerminalEvent[];
  let coreChunks: unknown[];
  let modelCalls: number;
  let holdConversationReads: boolean;
  let holdConversationWrites: boolean;
  let holdModelResponse: boolean;
  let heldRequests: (() => void)[];
  /* The session's current access token, as the cookie strategy would offer it. */
  let sessionToken: string;
  let sessionId: string;
  /* Expiry (Unix seconds) the cookie strategy would report for `sessionToken`, when set. */
  let sessionTokenExp: number | undefined;
  /* Whether the fixture provider declares reusable refresh tokens. */
  let isReusableProvider: boolean;
  let refreshExchange: Mock<
    (session: SessionPayload) => Promise<{
      payload: SessionPayload;
      refreshed: boolean;
    }>
  >;
  /* Lowered only by the bounded-preparation tests, before the app is built. */
  let preparationTimeoutMs = 30_000;
  const tokenExpiresAt = 120;
  const payload = {
    id: 'response-1',
    choices: [
      {
        index: 0,
        delta: {
          content: 'Visible answer',
          custom_content: {
            stages: [
              {
                index: 0,
                name: 'Visible step',
                content: 'Tool output',
                status: 'completed',
              },
            ],
          },
        },
      },
    ],
  };

  beforeEach(async () => {
    terminalStatus = 200;
    storedVersion = 1;
    coreTime = 0;
    writes = [];
    terminalEvents = [];
    coreChunks = [payload];
    modelCalls = 0;
    holdConversationReads = false;
    holdConversationWrites = false;
    holdModelResponse = false;
    heldRequests = [];
    sessionToken = 'expiring-token';
    sessionId = 'test-session';
    sessionTokenExp = undefined;
    isReusableProvider = false;
    refreshExchange = vi.fn(async (session: SessionPayload) => ({
      payload: {
        ...session,
        at: 'renewed-token',
        at_exp: Math.floor(Date.now() / 1000) + 7200,
      },
      refreshed: true,
    }));
    stored = {
      id: 'bucket/test-path',
      folderId: 'bucket',
      name: 'Test',
      model: { id: 'model' },
      assistantModelId: 'model',
      messages: [],
      prompt: '',
      temperature: 1,
      lastActivityDate: 0,
      updatedAt: 0,
      selectedAddons: [],
      llmNamingDone: true,
    };
    core = createServer(async (req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const buffers: Buffer[] = [];
      for await (const chunk of req) buffers.push(Buffer.from(chunk));
      const body = Buffer.concat(buffers).toString();
      if (req.method === 'PUT') {
        writes.push({
          body: JSON.parse(body),
          authorization: req.headers.authorization,
        });
      }
      if (
        url.pathname.includes('/conversations/') &&
        ((req.method === 'GET' && holdConversationReads) ||
          (req.method === 'PUT' && holdConversationWrites))
      ) {
        await new Promise<void>((release) => heldRequests.push(release));
      }
      res.setHeader('Content-Type', 'application/json');
      if (
        req.headers.authorization === 'Bearer expiring-token' &&
        coreTime >= tokenExpiresAt
      ) {
        res
          .writeHead(401)
          .end(JSON.stringify({ error: { message: 'fixture token expired' } }));
        return;
      }
      if (url.pathname.includes('/chat/completions')) {
        modelCalls += 1;
        if (holdModelResponse) {
          await new Promise<void>((release) => heldRequests.push(release));
        }
        const attachment = registry.attach('c:test-session', 'test-path');
        attachment?.emitter.on('terminal', (event: GenerationTerminalEvent) =>
          terminalEvents.push(event),
        );
        res.setHeader('Content-Type', 'text/event-stream');
        for (const chunk of coreChunks) {
          res.write('data: ' + JSON.stringify(chunk) + '\n\n');
        }
        if (terminalStatus === 401) coreTime = tokenExpiresAt;
        res.end('data: [DONE]\n\n');
        return;
      }
      if (url.pathname.includes('/conversations/')) {
        if (req.method === 'GET') {
          res.setHeader('ETag', `"v${storedVersion}"`);
          res.end(JSON.stringify(stored));
          return;
        }
        if (req.method === 'PUT') {
          if (writes.length > 1 && terminalStatus !== 200) {
            res.writeHead(terminalStatus).end(
              JSON.stringify({
                error: { message: 'fixture storage unavailable' },
              }),
            );
            return;
          }
          const ifMatch = req.headers['if-match'];
          if (ifMatch != null && ifMatch !== `"v${storedVersion}"`) {
            res
              .writeHead(412)
              .end(
                JSON.stringify({ error: { message: 'precondition failed' } }),
              );
            return;
          }
          stored = JSON.parse(body) as ConversationResponseDto;
          storedVersion += 1;
          res.setHeader('ETag', `"v${storedVersion}"`);
          res.end(JSON.stringify(stored));
          return;
        }
      }
      res.writeHead(404).end(
        JSON.stringify({
          error: { message: 'Unexpected fixture route: ' + url.pathname },
        }),
      );
    });
    await new Promise<void>((resolve) => core.listen(0, '127.0.0.1', resolve));
    const config = new ConfigService<EnvironmentVariables>({
      DIAL_CORE_URL: `http://127.0.0.1:${(core.address() as AddressInfo).port}`,
      GENERATION_PREPARATION_TIMEOUT_MS: preparationTimeoutMs,
    });
    const dial = new DialClientService(config);
    registry = new ConversationGenerationService(config);
    const persistence = new ConversationPersistenceService(
      dial,
      {
        maybeRenameAfterFirstReply: vi.fn(),
      } as never,
      new ConversationTitleCacheService(),
      new ProjectConversationStore(dial),
    );
    const deployments = {
      resolveDeploymentItem: vi.fn().mockResolvedValue(null),
      getDeploymentDetails: vi.fn().mockResolvedValue({
        modelDetails: { features: { chatCompletion: true } },
      }),
    } as unknown as DeploymentsService;
    const streaming = new ConversationStreamingService(
      dial,
      registry,
      persistence,
      deployments,
      new ResponsesAdapter(dial),
      new ChatCompletionsAdapter(dial),
      new GenerationApiSelector(deployments, {
        isEnabled: vi.fn().mockResolvedValue(false),
      } as unknown as FeatureFlagsService),
      new BackgroundGenerationService(
        persistence,
        new ResponsesAdapter(dial),
        new CoreResponsesClient(dial),
        registry,
      ),
      config,
      new ForegroundDeferredWrites(persistence),
    );
    const module = await Test.createTestingModule({
      controllers: [ConversationController, ConversationGenerationController],
      providers: [
        ConversationCompletionsResponder,
        GenerationCredentialsService,
        {
          provide: RefreshService,
          useValue: {
            refresh: (session: SessionPayload) => refreshExchange(session),
          },
        },
        {
          provide: ProviderRegistryService,
          useValue: {
            getProvider: () => ({
              config: { reusableRefreshToken: isReusableProvider },
            }),
          },
        },
        {
          provide: ConversationService,
          useValue: {
            streamCompletion: streaming.streamCompletion.bind(streaming),
            resolveBackgroundAttach:
              streaming.resolveBackgroundAttach.bind(streaming),
            stopBackgroundGeneration:
              streaming.stopBackgroundGeneration.bind(streaming),
            saveClientConversation:
              streaming.saveClientConversation.bind(streaming),
            markConversationUnviewed: vi.fn().mockResolvedValue(undefined),
          },
        },
        { provide: ConversationGenerationService, useValue: registry },
      ],
    }).compile();
    app = module.createNestApplication();
    const credentials = module.get(GenerationCredentialsService);
    app.use((req: HttpRequest, _res: Response, next: NextFunction) => {
      req.user = {
        sid: sessionId,
        sub: 'user',
        providerId: 'test',
        at: sessionToken,
        bucket: 'bucket',
        claims: {},
        csrf: 'csrf',
      };
      req.authSource = AuthSource.Cookie;
      /* What `CookieSessionStrategy` does for every accepted cookie request. */
      const tokenExp =
        sessionTokenExp ?? (sessionToken === 'expiring-token' ? 100 : 10_000);
      credentials.bind(req, {
        sid: sessionId,
        providerId: 'test',
        at: sessionToken,
        rt: 'refresh-token',
        at_exp: tokenExp,
        session_exp: Math.floor(Date.now() / 1000) + 86_400,
      } as SessionPayload);
      credentials.offer(`c:${sessionId}`, sessionToken, tokenExp);
      next();
    });
    await app.init();
  });

  afterEach(async () => {
    /*
     * Shutdown waits for foreground workers to settle; a request the fixture still holds
     * would keep its worker pending until the flush bound.
     */
    holdConversationReads = false;
    holdConversationWrites = false;
    holdModelResponse = false;
    heldRequests.forEach((release) => release());
    await app?.close();
    if (core) {
      core.closeAllConnections();
      await new Promise<void>((resolve, reject) =>
        core.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });

  const complete = () =>
    request(app.getHttpServer())
      .post('/conversations/completions')
      .send({
        path: 'test-path',
        model: 'model',
        message: 'question',
        mode: 'append',
        generationId: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',
      })
      .expect(200);

  it('stores the answer with the token a later request of the same session refreshed', async () => {
    holdModelResponse = true;
    /* `then` sends the request; supertest is lazy until then. */
    const completion = complete().then((response) => response);
    await vi.waitFor(() => expect(heldRequests).toHaveLength(1));

    /* The tab's own request after a transparent refresh on this instance. */
    sessionToken = 'fresh-token';
    await request(app.getHttpServer()).get('/conversations/not-a-route');
    coreTime = tokenExpiresAt;
    heldRequests.forEach((release) => release());
    const response = await completion;

    expect(response.text).toContain('Visible answer');
    expect(response.text).not.toContain('conversation_save_failed');
    expect(writes.map((write) => write.authorization)).toEqual([
      'Bearer expiring-token',
      'Bearer fresh-token',
    ]);
    expect(stored.messages.at(-1)?.content).toBe('Visible answer');
    expect(stored.messages.at(-1)).not.toHaveProperty('foregroundGeneration');
  });

  it('renews in-stream for an opted-in provider when no other session request arrives', async () => {
    isReusableProvider = true;
    sessionTokenExp = Math.floor(Date.now() / 1000) + 3600;
    holdModelResponse = true;
    const completion = complete().then((response) => response);
    await vi.waitFor(() => expect(heldRequests).toHaveLength(1));
    coreTime = tokenExpiresAt;
    heldRequests.forEach((release) => release());
    const response = await completion;

    expect(response.text).not.toContain('conversation_save_failed');
    expect(refreshExchange).toHaveBeenCalledOnce();
    expect(writes.map((write) => write.authorization)).toEqual([
      'Bearer expiring-token',
      'Bearer renewed-token',
    ]);
    expect(stored.messages.at(-1)?.content).toBe('Visible answer');
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  describe('a terminal write rejected for its credentials', () => {
    /* Streams one answer whose token expires before the terminal write. */
    const completeWithExpiredToken = async () => {
      holdModelResponse = true;
      const completion = complete().then((response) => response);
      await vi.waitFor(() => expect(heldRequests).toHaveLength(1));
      coreTime = tokenExpiresAt;
      holdModelResponse = false;
      heldRequests.forEach((release) => release());
      heldRequests = [];
      return completion;
    };
    const answerOf = () => stored.messages.at(-1);

    it('stores the answer when the session returns, and admits the next message', async () => {
      const response = await completeWithExpiredToken();
      expect(response.text).toContain('"status":401');
      expect(answerOf()?.foregroundGeneration).toBeDefined();

      /* The user reopens the chat: a refreshed request of the same session reaches this instance. */
      sessionToken = 'fresh-token';
      await request(app.getHttpServer()).get('/conversations/not-a-route');

      await vi.waitFor(() =>
        expect(answerOf()?.content).toBe('Visible answer'),
      );
      expect(answerOf()).not.toHaveProperty('foregroundGeneration');
      expect(writes.at(-1)?.authorization).toBe('Bearer fresh-token');
      const terminalWrites = writes.length;

      await request(app.getHttpServer())
        .post('/conversations/completions')
        .send({
          path: 'test-path',
          model: 'model',
          message: 'next question',
          mode: 'append',
          generationId: 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',
        })
        .expect(200);
      expect(writes.length).toBeGreaterThan(terminalWrites);
    });

    it("lets the client's settling save win, after which the deferred write stores nothing", async () => {
      const outcomes = vi.spyOn(foregroundGenerationOutcomesTotal, 'add');
      await completeWithExpiredToken();
      const recovered = {
        ...stored,
        messages: [
          ...stored.messages.slice(0, -1),
          {
            ...answerOf(),
            content: 'Visible answer',
            foregroundGeneration: undefined,
          },
        ],
      };

      /* Another tab of the user, under another session, sends the recovery save. */
      sessionId = 'other-session';
      sessionToken = 'other-token';
      await request(app.getHttpServer())
        .put('/conversations?path=test-path')
        .send({
          conversation: recovered,
          settlesGenerationId: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',
        })
        .expect(200);
      expect(answerOf()?.content).toBe('Visible answer');
      expect(answerOf()).not.toHaveProperty('foregroundGeneration');
      const writesAfterSettlement = writes.length;

      sessionId = 'test-session';
      sessionToken = 'fresh-token';
      await request(app.getHttpServer()).get('/conversations/not-a-route');

      await vi.waitFor(() =>
        expect(outcomes).toHaveBeenCalledWith(1, {
          outcome: ForegroundGenerationOutcome.TerminalDeferredSkipped,
        }),
      );
      expect(writes).toHaveLength(writesAfterSettlement);
      outcomes.mockRestore();
    });
  });

  /*
   * The terminal write re-reads the conversation before writing it, so an expired token
   * is already refused on that read and no second PUT is sent; a storage failure is the
   * PUT's own status.
   */
  it.each([
    [401, 401, 1],
    [503, 502, 2],
  ])(
    'reports HTTP %i on the terminal write after delivering text and stages',
    async (status, reportedStatus, writeCount) => {
      terminalStatus = status;
      const response = await complete();
      expect(response.text).toContain('Visible answer');
      expect(response.text).toContain('Visible step');
      expect(writes).toHaveLength(writeCount);
      expect(writes[0].body.messages.at(-1)?.content).toBe('');
      if (writeCount === 2) {
        expect(writes[1].body.messages.at(-1)?.content).toBe('Visible answer');
        expect(
          writes[1].body.messages.at(-1)?.custom_content?.stages,
        ).toHaveLength(1);
      }
      expect(writes.map((write) => write.authorization)).toEqual(
        Array(writeCount).fill('Bearer expiring-token'),
      );
      expect(stored.messages.at(-1)?.content).toBe('');
      expect(stored.messages.at(-1)?.custom_content?.stages ?? []).toEqual([]);
      expect(registry.attach('c:test-session', 'test-path')).toBeUndefined();
      expect(response.text).toContain('conversation_save_failed');
      expect(response.text).toContain(`"status":${reportedStatus}`);
      expect(response.text).not.toContain('fixture token expired');
      expect(response.text).not.toContain('fixture storage unavailable');
      expect(terminalEvents).toEqual([
        expect.objectContaining({
          type: 'error',
          errorType: 'conversation_save_failed',
        }),
      ]);
    },
  );

  it('persists the complete answer when the terminal write succeeds', async () => {
    const response = await complete();
    expect(stored.messages.at(-1)?.content).toBe('Visible answer');
    expect(stored.messages.at(-1)?.custom_content?.stages).toHaveLength(1);
    expect(response.text).not.toContain('conversation_save_failed');
    expect(writes).toHaveLength(2);
    expect(terminalEvents).toEqual([{ type: 'done' }]);
  });

  it('persists parent references sent only on the opening delta of each sparse child', async () => {
    const stageChunk = (stages: Record<string, unknown>[], content = '') => ({
      id: 'response-1',
      choices: [{ index: 0, delta: { content, custom_content: { stages } } }],
    });
    coreChunks = [
      stageChunk([{ index: 4, name: 'Plan' }], 'Nested answer'),
      stageChunk([
        { index: 7, name: 'Search', parent_stage_index: 4 },
        { index: 9, name: 'Read', parent_stage_index: 4 },
      ]),
      stageChunk([
        { index: 7, content: 'found', status: 'completed' },
        { index: 9, status: 'failed' },
      ]),
      stageChunk([{ index: 4, status: 'completed' }]),
    ];

    const response = await complete();

    expect(response.text).toContain('"parent_stage_index":4');
    expect(terminalEvents).toEqual([{ type: 'done' }]);
    const stages = stored.messages.at(-1)?.custom_content?.stages as
      Record<string, unknown>[] | undefined;
    expect(stages).toEqual([
      { index: 4, name: 'Plan', status: 'completed' },
      {
        index: 7,
        name: 'Search',
        parent_stage_index: 4,
        content: 'found',
        status: 'completed',
      },
      { index: 9, name: 'Read', parent_stage_index: 4, status: 'failed' },
    ]);
  });

  it('leaves no marker in storage when the app shuts down while an answer streams', async () => {
    holdModelResponse = true;
    const completion = complete().then(
      () => undefined,
      () => undefined,
    );
    await vi.waitFor(() => expect(heldRequests).toHaveLength(1));
    expect(stored.messages.at(-1)?.foregroundGeneration).toBeDefined();

    const closing = app.close();
    heldRequests.forEach((release) => release());
    await closing;
    app = undefined as unknown as INestApplication;
    await completion;

    const answer = stored.messages.at(-1);
    expect(answer).not.toHaveProperty('foregroundGeneration');
    expect(answer?.streamErrorMessage).toBe('');
    expect(writes).toHaveLength(2);
  });

  describe('bounded preparation', () => {
    const PREPARATION_TIMEOUT_MS = 300;
    const COMPLETION_BODY = {
      path: 'test-path',
      model: 'model',
      message: 'question',
      mode: 'append',
      generationId: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',
    };

    beforeAll(() => {
      preparationTimeoutMs = PREPARATION_TIMEOUT_MS;
    });

    afterAll(() => {
      preparationTimeoutMs = 30_000;
    });

    const postCompletion = () =>
      request(app.getHttpServer())
        .post('/conversations/completions')
        .send(COMPLETION_BODY);
    /* Supertest sends lazily; awaiting inside an async helper starts the request now. */
    const startCompletion = async () => postCompletion();
    const postStop = () =>
      request(app.getHttpServer())
        .post('/conversations/completions/stop')
        .send({
          generationId: COMPLETION_BODY.generationId,
          path: 'test-path',
        });
    const postAttach = () =>
      request(app.getHttpServer())
        .post('/conversations/completions/attach')
        .send({ path: 'test-path' });
    const waitForHeldRequest = () =>
      vi.waitFor(() => expect(heldRequests).toHaveLength(1));
    const waitForKeyRelease = () =>
      vi.waitFor(() =>
        expect(
          registry.getStatus('c:test-session', 'test-path'),
        ).toBeUndefined(),
      );

    it('responds 503 with no SSE headers when the conversation read stalls', async () => {
      holdConversationReads = true;

      const response = await postCompletion();

      expect(response.status).toBe(503);
      expect(response.headers['content-type']).not.toContain(
        'text/event-stream',
      );
      expect(response.body.message).toBe('Generation preparation timed out');
      expect(writes).toHaveLength(0);
      expect(modelCalls).toBe(0);
    });

    it('ends an attach made during a stalled preparation with an error event and refuses a later attach with 404', async () => {
      holdConversationReads = true;

      const completion = startCompletion();
      await waitForHeldRequest();
      const attach = await postAttach();

      expect(attach.status).toBe(200);
      expect(attach.text).toContain('"type":"snapshot"');
      expect(attach.text).toContain('"type":"error"');
      expect((await completion).status).toBe(503);
      await postAttach().expect(404);
    });

    it('rejects a new completion with 409 until the abandoned read settles, then accepts it', async () => {
      holdConversationReads = true;

      await postCompletion().expect(503);
      await postCompletion().expect(409);

      holdConversationReads = false;
      heldRequests.forEach((release) => release());
      await waitForKeyRelease();

      const response = await postCompletion().expect(200);
      expect(response.text).toContain('Visible answer');
    });

    it('refuses Stop with 404 after preparation was abandoned', async () => {
      holdConversationReads = true;

      await postCompletion().expect(503);

      await postStop().expect(404);
    });

    it('accepts a Stop during preparation, then streams and persists a stopped answer without calling the model', async () => {
      holdConversationReads = true;

      const completion = startCompletion();
      await waitForHeldRequest();
      await postStop().expect(204);
      holdConversationReads = false;
      heldRequests.forEach((release) => release());
      const response = await completion;

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toContain('text/event-stream');
      expect(modelCalls).toBe(0);
      expect(writes).toHaveLength(2);
      /* The stop marker is a stored-message field the response DTO does not declare. */
      const stoppedMessage = writes[1].body.messages.at(-1) as
        Record<string, unknown> | undefined;
      expect(stoppedMessage?.wasStoppedByUser).toBe(true);
      expect(stoppedMessage?.streamErrorMessage).toBeUndefined();
    });

    it('releases the marker of an abandoned start-state save once it lands, with no terminal save', async () => {
      holdConversationWrites = true;

      await postCompletion().expect(503);
      expect(writes).toHaveLength(1);

      holdConversationWrites = false;
      heldRequests.forEach((release) => release());
      await waitForKeyRelease();

      expect(writes).toHaveLength(2);
      expect(
        writes[0].body.messages.at(-1)?.foregroundGeneration,
      ).toMatchObject({
        generationId: COMPLETION_BODY.generationId,
      });
      const released = writes[1].body.messages.at(-1);
      expect(released?.content).toBe('');
      expect(released).not.toHaveProperty('foregroundGeneration');
      expect(released?.streamErrorMessage).toBe('');
      expect(modelCalls).toBe(0);
      await postCompletion().expect(200);
    });
  });
});
