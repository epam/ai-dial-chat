import {
  type CanActivate,
  type INestApplication,
  Logger,
  UnauthorizedException,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DialAnalyticsClientService } from '../../dial/dial-analytics-client.service';
import {
  type FakeAnalyticsServer,
  type FakeResponse,
  type RecordedRequest,
  startFakeAnalytics,
} from '../../dial/tests/fake-analytics.server';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageSessionsModelCall } from '../types/usage-sessions-model-call';
import { UsageSessionsSort } from '../types/usage-sessions-sort';
import { UsageSessionsSource } from '../types/usage-sessions-source';
import {
  encodeSessionsCursor,
  sessionsCursorScope,
  type UsageSessionsCursor,
} from '../usage-sessions-cursor';
import { UsageSessionsService } from '../usage-sessions.service';
import { UserUsageSessionsController } from '../user-usage-sessions.controller';

const TEST_USER = {
  sub: 'user-123',
  at: 'test-access-token',
  bucket: 'test-bucket',
};

/** Stands in for the global session guard rejecting a call with no session. */
class RejectingSessionGuard implements CanActivate {
  canActivate(): boolean {
    throw new UnauthorizedException();
  }
}

const SESSIONS_PATH = '/api/v1/user/usage/sessions';
const SCHEMA_PATH = '/v1/queries/entities/schema/dial_usage_log';
/* The sessions rollup's schema read: `404`, the caller has none. */
const ROLLUP_SCHEMA_PATH = '/v1/queries/entities/schema/user_sessions_daily';
const QUERY_PATH = '/v1/queries/execute';
const BUDGET_QUERY = 'costObject=engineering&policy=policies%2Fcompany%2Fpro';

/*
 * ConfigService reads process.env before its constructor config, so the
 * analytics URL is stubbed in the environment itself, and the timeout is unset
 * there and given to the constructor as the number the validated env yields.
 */
const configureAnalytics = (url: string | undefined): void => {
  vi.stubEnv('ANALYTICS_URL', url ?? '');
  vi.stubEnv('ANALYTICS_TIMEOUT_MS', undefined);
};

const buildApp = async ({
  hasSession = true,
} = {}): Promise<INestApplication> => {
  const module: TestingModule = await Test.createTestingModule({
    controllers: [UserUsageSessionsController],
    providers: [
      DialAnalyticsClientService,
      UsageSessionsService,
      {
        provide: ConfigService,
        useValue: new ConfigService({ ANALYTICS_TIMEOUT_MS: 1000 }),
      },
      ...(hasSession
        ? []
        : [{ provide: APP_GUARD, useClass: RejectingSessionGuard }]),
    ],
  }).compile();

  const app = module.createNestApplication();
  app.use(
    (
      req: Express.Request & { user?: unknown },
      _res: unknown,
      next: () => void,
    ) => {
      req.user = TEST_USER;
      next();
    },
  );
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();
  return app;
};

const ok = (body: unknown): FakeResponse => ({ status: 200, body });

const SCHEMA = ok({
  fields: [
    { name: 'usage_client_identity.client_session_id' },
    { name: 'usage_client_identity.client_session_source' },
    { name: 'usage_client_identity.client_type' },
    { name: 'trace_id' },
    { name: 'deployment_price' },
    { name: 'event_kind' },
    { name: 'success' },
    { name: 'deployment' },
    { name: 'budget_cost_object' },
    { name: 'budget_policy' },
    { name: 'budget_outcome' },
    { name: 'budget_assignment' },
  ],
});

/* A caller with one Codex session on the Monday of the week. */
const adas = (recorded: RecordedRequest): FakeResponse => {
  if (recorded.path === ROLLUP_SCHEMA_PATH) return { status: 404 };
  if (recorded.path === SCHEMA_PATH) return SCHEMA;
  const groupBy = (recorded.body as { group_by: string[] }).group_by;
  const [group] = groupBy;
  if (groupBy.join() === 'usage_day,usage_session_id') {
    return ok({
      rows: [
        {
          usage_day: '2026-11-30 00:00:00.000',
          usage_session_id: '019ad3c1-7e2f-7b40-9a61-3c5d8e9f0a1b',
          usage_first_request: '2026-11-30 16:20:00.000',
          usage_latest_request: '2026-11-30 16:51:47.250',
        },
      ],
    });
  }
  if (group === 'usage_session_id') {
    return ok({
      rows: [
        {
          usage_session_id: '019ad3c1-7e2f-7b40-9a61-3c5d8e9f0a1b',
          usage_session_source: 'thread-id',
          usage_client: 'codex',
          usage_first_request: '2026-11-30 16:20:00.000',
          usage_latest_request: '2026-11-30 16:51:47.250',
          usage_latest_request_rank: '2026-11-30T16:51:47.250Z',
          usage_turns: 5,
          usage_requests: 7,
          usage_spend: '0.071201000000',
        },
      ],
    });
  }
  if (group === 'usage_has_session') {
    return ok({
      rows: [
        {
          usage_has_session: true,
          usage_sessions: 1,
          usage_turns: 5,
          usage_requests: 7,
          usage_spend: '0.071201000000',
        },
      ],
    });
  }
  return ok({ rows: [{ usage_day: '2026-11-30', usage_sessions: 1 }] });
};

const WEEK_NOW = new Date('2026-12-02T10:00:00.000Z');

/* A cursor text with more JSON keys, as a client could forge one. */
const withJson = (cursor: string, extra: Record<string, unknown>): string =>
  Buffer.from(
    JSON.stringify({
      ...JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')),
      ...extra,
    }),
    'utf8',
  ).toString('base64url');

/* A cursor of a `period=week` page in the default sort, read at WEEK_NOW. */
const weekCursor = (overrides: Partial<UsageSessionsCursor> = {}): string =>
  encodeSessionsCursor({
    scope: sessionsCursorScope({
      span: { period: UsageHistoryPeriod.Week },
      from: new Date('2026-11-30T00:00:00.000Z'),
      sort: UsageSessionsSort.LatestDesc,
    }),
    to: WEEK_NOW.getTime(),
    source: UsageSessionsSource.Log,
    tokens: false,
    mcp: false,
    modelCall: UsageSessionsModelCall.Full,
    key: '2026-12-01 09:00:00.000',
    id: 'previous-session',
    ...overrides,
  });

describe('UserUsageSessionsController (integration)', () => {
  let analytics: FakeAnalyticsServer;
  let app: INestApplication | undefined;

  beforeEach(async () => {
    vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    analytics = await startFakeAnalytics(adas);
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await analytics.close();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe('request validation', () => {
    beforeEach(async () => {
      configureAnalytics(analytics.url);
      app = await buildApp();
    });

    it.each([
      ['a missing period', ''],
      ['an unknown period', '?period=year'],
      ['an empty period', '?period='],
      ['a repeated period', '?period=week&period=month'],
      ['a cost object alone', '?period=today&costObject=engineering'],
      ['a policy alone', '?period=today&policy=policies%2Fcompany%2Fpro'],
      ['an empty cost object', '?period=today&costObject=&policy=p'],
      [
        'an over-long policy',
        `?period=today&costObject=eng&policy=${'p'.repeat(1025)}`,
      ],
      ['a repeated policy', '?period=today&costObject=eng&policy=a&policy=b'],
      ['an empty budget', '?period=today&budget='],
      ['an over-long budget', `?period=today&budget=${'b'.repeat(1025)}`],
      ['a repeated budget', '?period=today&budget=eng%2Fa&budget=eng%2Fb'],
      [
        'a budget with a cost object',
        '?period=today&budget=eng%2Fa&costObject=eng',
      ],
      ['a budget with a policy', '?period=today&budget=eng%2Fa&policy=p'],
      [
        'a budget with a cost object and a policy',
        '?period=today&budget=eng%2Fa&costObject=eng&policy=p',
      ],
      ['a search parameter', '?period=week&search=abc'],
      ['an offset parameter', '?period=week&offset=100'],
      ['a title filter', '?period=week&q=report'],
      ['a limit of zero', '?period=week&limit=0'],
      ['a limit over the largest', '?period=week&limit=201'],
      ['a fractional limit', '?period=week&limit=1.5'],
      ['a limit that is not a number', '?period=week&limit=abc'],
      ['an empty limit', '?period=week&limit='],
      ['a repeated limit', '?period=week&limit=10&limit=20'],
      ['an unknown sort', '?period=week&sort=title_asc'],
      ['a duration sort', '?period=week&sort=duration_desc'],
      ['an empty sort', '?period=week&sort='],
      ['a repeated sort', '?period=week&sort=latest_desc&sort=spend_desc'],
    ])('rejects %s with 400 and calls no upstream', async (_label, query) => {
      await request(app?.getHttpServer())
        .get(`${SESSIONS_PATH}${query}`)
        .expect(400);

      expect(analytics.requests).toEqual([]);
    });

    describe('with a date', () => {
      beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-12-09T15:00:00.000Z'));
      });

      it.each([
        ['a period with a date', '?period=today&date=2026-12-09'],
        ['a future date', '?date=2026-12-10'],
        ['a date before the previous month', '?date=2026-10-31'],
        ['an impossible date', '?date=2026-02-30'],
        ['a malformed date', '?date=2026-12-9'],
        ['a date with a time', '?date=2026-12-09T00:00:00Z'],
        ['an empty date', '?date='],
        ['a repeated date', '?date=2026-12-08&date=2026-12-09'],
        ['a date with a cost object alone', '?date=2026-12-08&costObject=eng'],
        ['a date with an empty budget', '?date=2026-12-08&budget='],
        [
          'a date with a budget, a cost object and a policy',
          '?date=2026-12-08&budget=eng%2Fa&costObject=eng&policy=p',
        ],
      ])('rejects %s with 400 and calls no upstream', async (_label, query) => {
        await request(app?.getHttpServer())
          .get(`${SESSIONS_PATH}${query}`)
          .expect(400);

        expect(analytics.requests).toEqual([]);
      });

      it('answers a rejected date in the validation error shape', async () => {
        const response = await request(app?.getHttpServer())
          .get(`${SESSIONS_PATH}?date=2026-02-30`)
          .expect(400);

        expect(response.body).toEqual({
          statusCode: 400,
          error: 'Bad Request',
          message: [
            'date must be a UTC date from 2026-11-01 through 2026-12-09',
          ],
        });
      });
    });
  });

  it('answers an out-of-range limit in the validation error shape', async () => {
    configureAnalytics(analytics.url);
    app = await buildApp();

    const response = await request(app.getHttpServer())
      .get(`${SESSIONS_PATH}?period=week&limit=500`)
      .expect(400);

    expect(response.body).toEqual({
      statusCode: 400,
      error: 'Bad Request',
      message: ['limit must be an integer from 1 to 200'],
    });
  });

  it('rejects an invalid limit before the configuration check', async () => {
    configureAnalytics(undefined);
    app = await buildApp();

    await request(app.getHttpServer())
      .get(`${SESSIONS_PATH}?period=week&limit=500`)
      .expect(400);
  });

  it('accepts a page size and a sort, and sends the page in them', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T10:00:00.000Z'));
    configureAnalytics(analytics.url);
    app = await buildApp();

    const response = await request(app.getHttpServer())
      .get(`${SESSIONS_PATH}?period=week&limit=50&sort=spend_desc`)
      .expect(200);

    expect(response.body.available).toBe(true);
    const page = analytics.requests.find(
      (recorded) =>
        recorded.path === QUERY_PATH &&
        (recorded.body as { group_by: string[] }).group_by.join() ===
          'usage_session_id' &&
        !JSON.stringify(recorded.body).includes('usage_mcp_calls'),
    );
    expect(page?.body).toMatchObject({
      sort: [
        { field: 'usage_spend_rank', dir: 'desc' },
        { field: 'usage_session_id', dir: 'asc' },
      ],
      page: { type: 'offset', offset: 0, limit: 51 },
    });
  });

  describe('cursor', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(WEEK_NOW);
    });

    it.each([
      ['an empty cursor', ''],
      ['a cursor with other characters', 'abc.def'],
      ['a cursor that does not decode', 'abcdef'],
      ['a cursor over 8192 characters', 'a'.repeat(8193)],
      [
        'a rollup cursor that names a model-call rule',
        withJson(weekCursor({ source: UsageSessionsSource.Rollup }), {
          mc: 'priced',
        }),
      ],
    ])(
      'rejects %s with the malformed-cursor message and calls no upstream',
      async (_label, cursor) => {
        configureAnalytics(analytics.url);
        app = await buildApp();

        const response = await request(app.getHttpServer())
          .get(SESSIONS_PATH)
          .query({ period: 'week', cursor })
          .expect(400);

        expect(response.body).toEqual({
          statusCode: 400,
          error: 'Bad Request',
          message: ['cursor must be a value of nextCursor from this route'],
        });
        expect(analytics.requests).toEqual([]);
      },
    );

    it('rejects a repeated cursor', async () => {
      configureAnalytics(analytics.url);
      app = await buildApp();

      await request(app.getHttpServer())
        .get(
          `${SESSIONS_PATH}?period=week&cursor=${weekCursor()}&cursor=${weekCursor()}`,
        )
        .expect(400);
      expect(analytics.requests).toEqual([]);
    });

    it.each([
      ['another sort', 'period=week&sort=spend_desc'],
      ['another period', 'period=month'],
      ['a date', 'date=2026-12-02'],
      ['a budget', 'period=week&budget=engineering%2Falice'],
      ['a budget named by its policy', `period=week&${BUDGET_QUERY}`],
    ])(
      'rejects a cursor sent with %s in the validation error shape and calls no upstream',
      async (_label, query) => {
        configureAnalytics(analytics.url);
        app = await buildApp();

        const response = await request(app.getHttpServer())
          .get(`${SESSIONS_PATH}?${query}&cursor=${weekCursor()}`)
          .expect(400);

        expect(response.body).toEqual({
          statusCode: 400,
          error: 'Bad Request',
          message: ['cursor belongs to another window, budget or sort'],
        });
        expect(analytics.requests).toEqual([]);
      },
    );

    it('rejects a foreign cursor before the configuration check', async () => {
      configureAnalytics(undefined);
      app = await buildApp();

      await request(app.getHttpServer())
        .get(
          `${SESSIONS_PATH}?period=week&sort=spend_desc&cursor=${weekCursor()}`,
        )
        .expect(400);
    });

    it('returns a later page without the window figures, with no-store, in one call', async () => {
      configureAnalytics(analytics.url);
      app = await buildApp();

      const response = await request(app.getHttpServer())
        .get(`${SESSIONS_PATH}?period=week&limit=2&cursor=${weekCursor()}`)
        .expect(200);

      expect(response.headers['cache-control']).toBe('private, no-store');
      expect(response.body).toEqual({
        available: true,
        period: {
          name: 'week',
          from: '2026-11-30T00:00:00.000Z',
          to: '2026-12-02T10:00:00.000Z',
        },
        currency: 'USD',
        sessions: [
          {
            id: '019ad3c1-7e2f-7b40-9a61-3c5d8e9f0a1b',
            source: 'thread-id',
            client: 'codex',
            firstRequestAt: '2026-11-30T16:20:00.000Z',
            lastRequestAt: '2026-11-30T16:51:47.250Z',
            turns: 5,
            requests: 7,
            spend: 0.071201,
          },
        ],
        truncated: false,
      });
      expect(analytics.requests.map((recorded) => recorded.path)).toEqual([
        QUERY_PATH,
      ]);
    });
  });

  /*
   * A first page whose schema hid `budget_outcome` names the narrowed rule in
   * its cursor, and the later page sends the same rule
   * (openspec/changes/archive/2026-12-22-degrade-sessions-without-model-call-columns/design.md, D3).
   */
  it('sends the narrowed model-call rule of the cursor in a later page, in one call', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(WEEK_NOW);
    configureAnalytics(analytics.url);
    app = await buildApp();

    await request(app.getHttpServer())
      .get(
        `${SESSIONS_PATH}?period=week&cursor=${weekCursor({ modelCall: UsageSessionsModelCall.Priced })}`,
      )
      .expect(200);

    expect(analytics.requests).toHaveLength(1);
    const [page] = analytics.requests;
    const filter = JSON.stringify((page.body as { filter: unknown }).filter);
    expect(filter).toContain(
      '{"op":"eq","args":[{"type":"field","name":"user_hash"},{"type":"param","name":"caller.user_hash"}]},' +
        '{"op":"ne","args":[{"type":"field","name":"deployment_price"},{"type":"value","value_type":"null","value":null}]},',
    );
    for (const column of ['success', 'event_kind', 'budget_outcome']) {
      expect(filter).not.toContain(`"name":"${column}"`);
    }
  });

  it('rejects a request without a session with 401 and calls no upstream', async () => {
    configureAnalytics(analytics.url);
    app = await buildApp({ hasSession: false });

    await request(app.getHttpServer())
      .get(`${SESSIONS_PATH}?period=week`)
      .expect(401);

    expect(analytics.requests).toEqual([]);
  });

  it('returns the week sessions through HTTP with no-store', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T10:00:00.000Z'));
    configureAnalytics(analytics.url);
    app = await buildApp();

    const response = await request(app.getHttpServer())
      .get(`${SESSIONS_PATH}?period=week`)
      .expect(200);

    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(response.body).toEqual({
      available: true,
      period: {
        name: 'week',
        from: '2026-11-30T00:00:00.000Z',
        to: '2026-12-02T10:00:00.000Z',
      },
      currency: 'USD',
      totals: { sessions: 1, turns: 5, requests: 7, spend: 0.071201 },
      withoutSession: { requests: 0, spend: 0 },
      daily: [
        { date: '2026-11-30', sessions: 1, durationMs: 1907250 },
        { date: '2026-12-01', sessions: 0, durationMs: 0 },
        { date: '2026-12-02', sessions: 0, durationMs: 0 },
      ],
      sessions: [
        {
          id: '019ad3c1-7e2f-7b40-9a61-3c5d8e9f0a1b',
          source: 'thread-id',
          client: 'codex',
          firstRequestAt: '2026-11-30T16:20:00.000Z',
          lastRequestAt: '2026-11-30T16:51:47.250Z',
          turns: 5,
          requests: 7,
          spend: 0.071201,
        },
      ],
      truncated: false,
    });
    /* The rollup schema read (404), the log schema read and four queries. */
    expect(analytics.requests).toHaveLength(6);
    for (const recorded of analytics.requests) {
      expect(recorded.headers.authorization).toBe('Bearer test-access-token');
    }
    const bounds = analytics.requests.find(
      (recorded) =>
        recorded.path === QUERY_PATH &&
        (recorded.body as { group_by: string[] }).group_by.join() ===
          'usage_day,usage_session_id',
    );
    expect(JSON.stringify(bounds?.body)).toContain(
      '{"op":"eq","args":[{"type":"field","name":"user_hash"},{"type":"param","name":"caller.user_hash"}]}',
    );
  });

  it('returns the sessions of one past date through HTTP with no-store', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T10:00:00.000Z'));
    configureAnalytics(analytics.url);
    app = await buildApp();

    const response = await request(app.getHttpServer())
      .get(`${SESSIONS_PATH}?date=2026-11-30`)
      .expect(200);

    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(response.body).toMatchObject({
      available: true,
      period: {
        date: '2026-11-30',
        from: '2026-11-30T00:00:00.000Z',
        to: '2026-12-01T00:00:00.000Z',
      },
      totals: { sessions: 1, turns: 5, requests: 7, spend: 0.071201 },
      daily: [{ date: '2026-11-30', sessions: 1, durationMs: 1907250 }],
      truncated: false,
    });
    expect(response.body.period).not.toHaveProperty('name');
    expect(response.body.sessions).toHaveLength(1);
    const queries = analytics.requests.filter(
      (recorded) => recorded.path === QUERY_PATH,
    );
    expect(queries).toHaveLength(4);
    for (const recorded of queries) {
      const body = JSON.stringify(recorded.body);
      expect(body).toContain(
        `"value":"${Date.parse('2026-11-30T00:00:00.000Z')}"`,
      );
      expect(body).toContain(
        `"value":"${Date.parse('2026-12-01T00:00:00.000Z')}"`,
      );
    }
  });

  it('passes the budget of a date request to every query and echoes it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T10:00:00.000Z'));
    configureAnalytics(analytics.url);
    app = await buildApp();

    const response = await request(app.getHttpServer())
      .get(`${SESSIONS_PATH}?date=2026-11-30&${BUDGET_QUERY}`)
      .expect(200);

    expect(response.body.budget).toEqual({
      costObject: 'engineering',
      policy: 'policies/company/pro',
    });
    const queries = analytics.requests.filter(
      (recorded) => recorded.path === QUERY_PATH,
    );
    expect(queries).toHaveLength(4);
    for (const recorded of queries) {
      expect(JSON.stringify(recorded.body)).toContain(
        '"value":"policies/company/pro"',
      );
    }
  });

  it.each(['period=week', 'date=2026-11-30'])(
    'passes the budget instance of a %s request to every query and echoes it',
    async (span) => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-02T10:00:00.000Z'));
      configureAnalytics(analytics.url);
      app = await buildApp();

      const response = await request(app.getHttpServer())
        .get(`${SESSIONS_PATH}?${span}&budget=engineering%2Falice`)
        .expect(200);

      expect(response.body.available).toBe(true);
      expect(response.body.budget).toEqual({ budget: 'engineering/alice' });
      const queries = analytics.requests.filter(
        (recorded) => recorded.path === QUERY_PATH,
      );
      expect(queries).toHaveLength(4);
      for (const recorded of queries) {
        expect(JSON.stringify(recorded.body)).toContain(
          '"value":"engineering/alice"',
        );
      }
    },
  );

  it('passes the budget to every query and echoes it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T10:00:00.000Z'));
    configureAnalytics(analytics.url);
    app = await buildApp();

    const response = await request(app.getHttpServer())
      .get(`${SESSIONS_PATH}?period=week&${BUDGET_QUERY}`)
      .expect(200);

    expect(response.body.budget).toEqual({
      costObject: 'engineering',
      policy: 'policies/company/pro',
    });
    const queries = analytics.requests.filter(
      (recorded) => recorded.path === QUERY_PATH,
    );
    expect(queries).toHaveLength(4);
    for (const recorded of queries) {
      expect(JSON.stringify(recorded.body)).toContain(
        '"value":"policies/company/pro"',
      );
    }
  });

  it('answers not_configured with no-store and no outbound call when ANALYTICS_URL is unset', async () => {
    configureAnalytics(undefined);
    app = await buildApp();

    const response = await request(app.getHttpServer())
      .get(`${SESSIONS_PATH}?period=week`)
      .expect(200);

    expect(response.body).toEqual({
      available: false,
      reason: 'not_configured',
    });
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(analytics.requests).toEqual([]);
  });

  /*
   * An allowlist written before the model-call rule hides `success`: the
   * sessions are still listed, counted by a narrower rule
   * (openspec/changes/archive/2026-12-22-degrade-sessions-without-model-call-columns/design.md, D1).
   */
  it('returns the week sessions when the schema hides success, sending no query that names it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(WEEK_NOW);
    analytics.setHandler((recorded) =>
      recorded.path === SCHEMA_PATH
        ? ok({
            fields: (
              SCHEMA.body as { fields: { name: string }[] }
            ).fields.filter(({ name }) => name !== 'success'),
          })
        : adas(recorded),
    );
    configureAnalytics(analytics.url);
    app = await buildApp();

    const response = await request(app.getHttpServer())
      .get(`${SESSIONS_PATH}?period=week`)
      .expect(200);

    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(response.body).toMatchObject({
      available: true,
      totals: { sessions: 1, turns: 5, requests: 7, spend: 0.071201 },
      sessions: [{ id: '019ad3c1-7e2f-7b40-9a61-3c5d8e9f0a1b' }],
    });
    const queries = analytics.requests.filter(
      (recorded) => recorded.path === QUERY_PATH,
    );
    expect(queries).toHaveLength(4);
    for (const recorded of queries) {
      expect(JSON.stringify(recorded.body)).not.toContain('"name":"success"');
    }
  });

  it('answers sessions_unsupported with no-store when ADAS has no session columns', async () => {
    analytics.setHandler((recorded) => {
      if (recorded.path === ROLLUP_SCHEMA_PATH) return { status: 404 };
      return recorded.path === SCHEMA_PATH
        ? ok({ fields: [{ name: 'deployment' }] })
        : { status: 500 };
    });
    configureAnalytics(analytics.url);
    app = await buildApp();

    const response = await request(app.getHttpServer())
      .get(`${SESSIONS_PATH}?period=today`)
      .expect(200);

    expect(response.body).toEqual({
      available: false,
      reason: 'sessions_unsupported',
    });
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(analytics.requests.map((recorded) => recorded.path)).toEqual([
      ROLLUP_SCHEMA_PATH,
      SCHEMA_PATH,
    ]);
  });
});
