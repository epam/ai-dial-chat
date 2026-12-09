import {
  ConflictException,
  INestApplication,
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
import { AuthSource } from '../../auth/auth-source.enum';
import { generationCredentialsTestProvider } from '../../auth/credentials/tests/generation-credentials.fixtures';
import type { SessionUser } from '../../auth/session/session.types';
import { ConversationGenerationController } from '../conversation-generation.controller';
import { ConversationService } from '../conversation.service';
import {
  ConversationMessageDto,
  ConversationMessageRole,
} from '../dto/conversation-message.dto';
import {
  GENERATION_SHUTDOWN_FLUSH_MS,
  ConversationGenerationService,
} from '../generation/conversation-generation.service';
import { ConversationCompletionsResponder } from '../streaming/conversation-completions.responder';

const TEST_USER = {
  sid: 'test-sid',
  sub: 'test-sub',
  providerId: 'keycloak',
  at: 'test-access-token',
  bucket: 'test-bucket',
  claims: {},
  csrf: 'test-csrf',
};

/* A bearer caller carries no `sid`/`csrf` — no session is created for one. */
const HEADER_USER: SessionUser = {
  sub: 'header-sub',
  providerId: 'keycloak',
  at: 'header-access-token',
  bucket: 'test-bucket',
  claims: {},
};

const COOKIE_OWNER_KEY = `c:${TEST_USER.sid}`;

const PATH = 'test-bucket/gpt-4o__Hello__uuid';
const GEN_ID = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';

const makeMessage = (content: string): ConversationMessageDto => ({
  role: ConversationMessageRole.Assistant,
  content,
  timestamp: '2026-01-01T00:00:00.000Z',
});

/* Start the HTTP request immediately; Supertest requests are otherwise lazy. */
const startAttachRequest = async (app: INestApplication) =>
  await request(app.getHttpServer())
    .post('/conversations/completions/attach')
    .send({ path: PATH })
    .expect(200);

/* Decodes the `data:` lines of an SSE body, skipping keepalive comments. */
const parseSseEvents = (body: string): Record<string, unknown>[] =>
  body
    .split('\n')
    .filter((line) => line.startsWith('data: '))
    .map((line) => JSON.parse(line.slice('data: '.length)));

const waitForSubscribers = async (
  service: ConversationGenerationService,
  ownerKey: string,
  count = 1,
) => {
  await vi.waitFor(() => {
    const attachment = service.attach(ownerKey, PATH);
    expect(attachment?.emitter.listenerCount('chunk')).toBe(count);
    expect(attachment?.emitter.listenerCount('terminal')).toBe(count);
  });
};

describe('POST /conversations/completions/attach (integration)', () => {
  let app: INestApplication;
  let generationService: ConversationGenerationService;

  beforeEach(async () => {
    const mockService = {
      streamCompletion: vi.fn(),
      resolveBackgroundAttach: vi.fn().mockResolvedValue(null),
      stopBackgroundGeneration: vi.fn().mockResolvedValue('not_background'),
      stopForegroundGeneration: vi.fn().mockResolvedValue('not_found'),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ConversationGenerationController],
      providers: [
        ConversationCompletionsResponder,
        generationCredentialsTestProvider,
        { provide: ConversationService, useValue: mockService },
        { provide: ConfigService, useValue: { get: vi.fn() } },
        ConversationGenerationService,
        { provide: GENERATION_SHUTDOWN_FLUSH_MS, useValue: 0 },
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

    generationService = app.get(ConversationGenerationService);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it('returns 404 when no active generation exists for the given path', async () => {
    await request(app.getHttpServer())
      .post('/conversations/completions/attach')
      .send({ path: PATH })
      .expect(404);
  });

  it('returns 404 when the generation already finished before attach arrives', async () => {
    const lease = generationService.register(COOKIE_OWNER_KEY, PATH, GEN_ID);
    generationService.complete(lease);

    await request(app.getHttpServer())
      .post('/conversations/completions/attach')
      .send({ path: PATH })
      .expect(404);
  });

  it('returns 400 when path contains path traversal characters (..)', async () => {
    await request(app.getHttpServer())
      .post('/conversations/completions/attach')
      .send({ path: 'bucket/../secret' })
      .expect(400);
  });

  it('returns 400 when path contains a backslash', async () => {
    await request(app.getHttpServer())
      .post('/conversations/completions/attach')
      .send({ path: String.raw`bucket\secret` })
      .expect(400);
  });

  it('accepts a path whose title contains an ellipsis (#9600)', async () => {
    await request(app.getHttpServer())
      .post('/conversations/completions/attach')
      .send({ path: 'test-bucket/gpt-4o__Hi... there__uuid' })
      .expect(404);
  });

  it('delivers a snapshot, then live chunks, then a terminal event, in order', async () => {
    const lease = generationService.register(COOKIE_OWNER_KEY, PATH, GEN_ID);
    generationService.seedAssembledMessage(lease, makeMessage(''));

    const reqPromise = startAttachRequest(app);
    await waitForSubscribers(generationService, COOKIE_OWNER_KEY);
    generationService.applyChunk(
      lease,
      { choices: [{ delta: { content: 'Hi' } }] },
      makeMessage('Hi'),
    );
    generationService.complete(lease);

    const res = await reqPromise;

    expect(res.headers['content-type']).toContain('text/event-stream');
    const snapshotIdx = res.text.indexOf('"type":"snapshot"');
    const chunkIdx = res.text.indexOf('"type":"chunk"');
    const doneIdx = res.text.indexOf('"type":"done"');
    expect(snapshotIdx).toBeGreaterThanOrEqual(0);
    expect(chunkIdx).toBeGreaterThan(snapshotIdx);
    expect(doneIdx).toBeGreaterThan(chunkIdx);
    expect(res.text).toContain('"content":"Hi"');
  });

  it('emits a stopped terminal event when the generation was stopped by the user', async () => {
    const lease = generationService.register(COOKIE_OWNER_KEY, PATH, GEN_ID);
    generationService.seedAssembledMessage(lease, makeMessage(''));

    const reqPromise = startAttachRequest(app);
    await waitForSubscribers(generationService, COOKIE_OWNER_KEY);
    generationService.abort(COOKIE_OWNER_KEY, PATH, GEN_ID);
    generationService.error(lease);

    const res = await reqPromise;
    expect(res.text).toContain('"type":"stopped"');
  });

  it('announces the generation id on the snapshot event', async () => {
    const lease = generationService.register(COOKIE_OWNER_KEY, PATH, GEN_ID);
    generationService.seedAssembledMessage(lease, makeMessage(''));

    const reqPromise = startAttachRequest(app);
    await waitForSubscribers(generationService, COOKIE_OWNER_KEY);
    generationService.complete(lease);

    const res = await reqPromise;

    const snapshot = parseSseEvents(res.text).find(
      (event) => event.type === 'snapshot',
    );
    expect(snapshot?.generationId).toBe(GEN_ID);
    expect(snapshot?.message).toMatchObject({ role: 'assistant', content: '' });
  });

  it('lets the announced id stop the generation it was attached to', async () => {
    const lease = generationService.register(COOKIE_OWNER_KEY, PATH, GEN_ID);
    generationService.seedAssembledMessage(lease, makeMessage(''));

    const reqPromise = startAttachRequest(app);
    await waitForSubscribers(generationService, COOKIE_OWNER_KEY);
    await request(app.getHttpServer())
      .post('/conversations/completions/stop')
      .send({ generationId: GEN_ID, path: PATH })
      .expect(204);
    generationService.error(lease);

    const res = await reqPromise;
    const events = parseSseEvents(res.text);
    expect(
      events.find((event) => event.type === 'snapshot')?.generationId,
    ).toBe(GEN_ID);
    expect(events.at(-1)?.type).toBe('stopped');
  });

  it('keeps the message and the chunk events unchanged by the announced id', async () => {
    const lease = generationService.register(COOKIE_OWNER_KEY, PATH, GEN_ID);
    generationService.seedAssembledMessage(lease, makeMessage(''));

    const reqPromise = startAttachRequest(app);
    await waitForSubscribers(generationService, COOKIE_OWNER_KEY);
    generationService.applyChunk(
      lease,
      { choices: [{ delta: { content: 'Hi' } }] },
      makeMessage('Hi'),
    );
    generationService.complete(lease);

    const events = parseSseEvents((await reqPromise).text);

    expect(events.map((event) => event.type)).toEqual([
      'snapshot',
      'chunk',
      'done',
    ]);
    expect(events[1]).toEqual({
      type: 'chunk',
      chunk: { choices: [{ delta: { content: 'Hi' } }] },
    });
  });

  it('supports two concurrent subscribers on the same generation, each with their own snapshot', async () => {
    const lease = generationService.register(COOKIE_OWNER_KEY, PATH, GEN_ID);
    generationService.seedAssembledMessage(lease, makeMessage(''));

    const req1 = startAttachRequest(app);
    const req2 = startAttachRequest(app);
    await waitForSubscribers(generationService, COOKIE_OWNER_KEY, 2);
    generationService.applyChunk(
      lease,
      { choices: [{ delta: { content: 'Hi' } }] },
      makeMessage('Hi'),
    );
    generationService.complete(lease);

    const [res1, res2] = await Promise.all([req1, req2]);

    expect(res1.text).toContain('"content":"Hi"');
    expect(res1.text).toContain('"type":"done"');
    expect(res2.text).toContain('"content":"Hi"');
    expect(res2.text).toContain('"type":"done"');
  });

  it.each([true, false])(
    'reports failed persistence to an attached client even after user stop (%s)',
    async (stopped) => {
      const lease = generationService.register(COOKIE_OWNER_KEY, PATH, GEN_ID);
      generationService.seedAssembledMessage(
        lease,
        makeMessage('Visible answer'),
      );
      const reqPromise = startAttachRequest(app);
      await waitForSubscribers(generationService, COOKIE_OWNER_KEY);
      if (stopped) generationService.abort(COOKIE_OWNER_KEY, PATH, GEN_ID);
      generationService.beginFinalizing(lease);
      generationService.persistenceFailed(lease);
      const res = await reqPromise;
      expect(res.text).toContain('"content":"Visible answer"');
      expect(res.text).toContain('"errorType":"conversation_save_failed"');
      expect(res.text).not.toContain('"type":"done"');
      expect(res.text).not.toContain('"type":"stopped"');
      expect(generationService.attach(COOKIE_OWNER_KEY, PATH)).toBeUndefined();
    },
  );

  it('sends a credentials-rejected save to an attached client with its status and markers', async () => {
    const lease = generationService.register(COOKIE_OWNER_KEY, PATH, GEN_ID);
    generationService.seedAssembledMessage(
      lease,
      makeMessage('Visible answer'),
    );
    const reqPromise = startAttachRequest(app);
    await waitForSubscribers(generationService, COOKIE_OWNER_KEY);
    generationService.beginFinalizing(lease);
    generationService.persistenceFailed(lease, {
      status: 401,
      marker: { streamErrorMessage: '' },
    });
    const res = await reqPromise;

    expect(res.text).toContain('"errorType":"conversation_save_failed"');
    expect(res.text).toContain('"status":401');
    expect(res.text).toContain('"streamErrorMessage":""');
    expect(res.text).not.toContain('Unauthorized');
  });
});

describe('POST /conversations/completions/attach — header-authenticated caller', () => {
  let app: INestApplication;
  let generationService: ConversationGenerationService;
  let principal: SessionUser;
  const HEADER_OWNER_KEY = `h:${HEADER_USER.providerId}:${HEADER_USER.sub}`;

  beforeEach(async () => {
    principal = HEADER_USER;
    const mockService = {
      streamCompletion: vi.fn(),
      resolveBackgroundAttach: vi.fn().mockResolvedValue(null),
      stopBackgroundGeneration: vi.fn().mockResolvedValue('not_background'),
      stopForegroundGeneration: vi.fn().mockResolvedValue('not_found'),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ConversationGenerationController],
      providers: [
        ConversationCompletionsResponder,
        generationCredentialsTestProvider,
        { provide: ConversationService, useValue: mockService },
        { provide: ConfigService, useValue: { get: vi.fn() } },
        ConversationGenerationService,
        { provide: GENERATION_SHUTDOWN_FLUSH_MS, useValue: 0 },
      ],
    }).compile();

    app = module.createNestApplication();
    app.use(
      (req: ExpressRequest, _res: ExpressResponse, next: NextFunction) => {
        req.user = principal;
        req.authSource = AuthSource.Header;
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

    generationService = app.get(ConversationGenerationService);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  /*
   * A non-owning principal gets the same `404` as a path with no generation at
   * all, disclosing nothing about the running one
   * (`generation-principal-ownership`).
   */
  it('returns 404 and opens no stream for a non-owning principal', async () => {
    const lease = generationService.register(HEADER_OWNER_KEY, PATH, GEN_ID);
    generationService.seedAssembledMessage(lease, makeMessage('secret so far'));

    /* Same sub, different provider — a different principal. */
    principal = {
      ...HEADER_USER,
      providerId: 'another-provider',
    };

    const res = await request(app.getHttpServer())
      .post('/conversations/completions/attach')
      .send({ path: PATH })
      .expect(404);

    expect(res.headers['content-type']).not.toContain('text/event-stream');
    expect(res.text).not.toContain('secret so far');
    expect(res.text).not.toContain('snapshot');
  });

  it('replays snapshot, live chunks and one terminal event for the bearer principal', async () => {
    const lease = generationService.register(HEADER_OWNER_KEY, PATH, GEN_ID);
    generationService.seedAssembledMessage(lease, makeMessage(''));

    const reqPromise = startAttachRequest(app);
    await waitForSubscribers(generationService, HEADER_OWNER_KEY);
    generationService.applyChunk(
      lease,
      { choices: [{ delta: { content: 'Hi' } }] },
      makeMessage('Hi'),
    );
    generationService.complete(lease);

    const res = await reqPromise;

    const snapshotIdx = res.text.indexOf('"type":"snapshot"');
    const chunkIdx = res.text.indexOf('"type":"chunk"');
    const doneIdx = res.text.indexOf('"type":"done"');
    expect(snapshotIdx).toBeGreaterThanOrEqual(0);
    expect(chunkIdx).toBeGreaterThan(snapshotIdx);
    expect(doneIdx).toBeGreaterThan(chunkIdx);
  });
});

describe('POST /conversations/completions/attach — retained entry after the finalization bound', () => {
  const FINALIZE_TIMEOUT_MS = 1000;
  const HEADER_OWNER_KEY = `h:${HEADER_USER.providerId}:${HEADER_USER.sub}`;
  let app: INestApplication;
  let generationService: ConversationGenerationService;
  let resolveBackgroundAttach: ReturnType<typeof vi.fn>;
  let principal: SessionUser;
  let authSource: AuthSource;

  beforeEach(async () => {
    principal = TEST_USER;
    authSource = AuthSource.Cookie;
    resolveBackgroundAttach = vi.fn().mockResolvedValue(null);
    const mockService = {
      streamCompletion: vi.fn(),
      resolveBackgroundAttach,
      stopBackgroundGeneration: vi.fn().mockResolvedValue('not_background'),
      stopForegroundGeneration: vi.fn().mockResolvedValue('not_found'),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ConversationGenerationController],
      providers: [
        ConversationCompletionsResponder,
        generationCredentialsTestProvider,
        { provide: ConversationService, useValue: mockService },
        {
          provide: ConfigService,
          useValue: {
            get: vi.fn((key: string) =>
              key === 'GENERATION_FINALIZE_TIMEOUT_MS'
                ? FINALIZE_TIMEOUT_MS
                : undefined,
            ),
          },
        },
        ConversationGenerationService,
        { provide: GENERATION_SHUTDOWN_FLUSH_MS, useValue: 0 },
      ],
    }).compile();

    app = module.createNestApplication();
    app.use(
      (req: ExpressRequest, _res: ExpressResponse, next: NextFunction) => {
        req.user = principal;
        req.authSource = authSource;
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

    generationService = app.get(ConversationGenerationService);
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.clearAllMocks();
    await app.close();
  });

  /*
   * Dispatches the terminal write and lets the finalization bound elapse
   * while that write stays pending, leaving the entry retained with its
   * subscribers released. Only `setTimeout` is faked, and only here, so the
   * HTTP requests that follow run on real timers.
   */
  const retainAfterBound = (ownerKey: string) => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const lease = generationService.register(ownerKey, PATH, GEN_ID);
      generationService.seedAssembledMessage(
        lease,
        makeMessage('partial so far'),
      );
      generationService.beginFinalizing(lease);
      vi.advanceTimersByTime(FINALIZE_TIMEOUT_MS);
      return lease;
    } finally {
      vi.useRealTimers();
    }
  };

  const expectNotFound = async () => {
    const res = await request(app.getHttpServer())
      .post('/conversations/completions/attach')
      .send({ path: PATH })
      .expect(404);
    expect(res.headers['content-type']).not.toContain('text/event-stream');
    expect(res.body.message).toBe(
      'No active generation found for the given path',
    );
    expect(res.text).not.toContain('snapshot');
    expect(res.text).not.toContain('partial so far');
  };

  it('returns 404 with no stream for every attach while the save is pending, without reading the conversation', async () => {
    retainAfterBound(COOKIE_OWNER_KEY);

    await expectNotFound();
    await expectNotFound();

    expect(resolveBackgroundAttach).not.toHaveBeenCalled();
  });

  it('keeps rejecting a new generation until the pending save settles, then admits it', async () => {
    const lease = retainAfterBound(COOKIE_OWNER_KEY);
    await expectNotFound();
    expect(() =>
      generationService.register(COOKIE_OWNER_KEY, PATH, 'gen-2'),
    ).toThrow(ConflictException);

    generationService.complete(lease);

    await expectNotFound();
    expect(() =>
      generationService.register(COOKIE_OWNER_KEY, PATH, 'gen-2'),
    ).not.toThrow();
  });

  it('returns the same 404 to a header-authenticated owner', async () => {
    principal = HEADER_USER;
    authSource = AuthSource.Header;
    retainAfterBound(HEADER_OWNER_KEY);

    await expectNotFound();

    expect(resolveBackgroundAttach).not.toHaveBeenCalled();
  });
});
