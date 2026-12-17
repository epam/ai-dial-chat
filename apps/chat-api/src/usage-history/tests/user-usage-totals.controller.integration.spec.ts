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
import { UsageTotalsService } from '../usage-totals.service';
import { UserUsageTotalsController } from '../user-usage-totals.controller';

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

const TOTALS_PATH = '/api/v1/user/usage/totals';
const SCHEMA_PATH = '/v1/queries/entities/schema/dial_usage_log';
const HOURLY_SCHEMA_PATH = '/v1/queries/entities/schema/user_usage_hourly';
/* ADAS without the hourly rollup for the caller: the log path. */
const NO_ROLLUP: FakeResponse = { status: 404 };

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
    controllers: [UserUsageTotalsController],
    providers: [
      DialAnalyticsClientService,
      UsageTotalsService,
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

/*
 * A caller whose budgets paid 318 USD (412 calls) so far this period and
 * 265 USD (377 calls) over the same time of the previous one.
 */
const adas = (recorded: RecordedRequest): FakeResponse => {
  if (recorded.path === HOURLY_SCHEMA_PATH) return NO_ROLLUP;
  if (recorded.path === SCHEMA_PATH) {
    return ok({
      fields: [
        { name: 'budget_cost_object' },
        { name: 'budget_policy' },
        { name: 'budget_outcome' },
        { name: 'deployment_price' },
      ],
    });
  }
  const isCurrent = JSON.stringify(recorded.body).includes(
    `"value":"${Date.now()}"`,
  );
  return ok({
    rows: [
      isCurrent
        ? { usage_spend: '318.000000000000', usage_requests: 412 }
        : { usage_spend: '265.000000000000', usage_requests: 377 },
    ],
  });
};

describe('UserUsageTotalsController (integration)', () => {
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
      ['a repeated period', '?period=today&period=week'],
      ['an extra query parameter', '?period=today&from=2026-01-01'],
      [
        'a budget',
        '?period=month&costObject=engineering&policy=policies%2Fcompany%2Fpro',
      ],
      ['a budget instance', '?period=month&budget=engineering%2Falice'],
    ])('rejects %s with 400 and calls no upstream', async (_label, query) => {
      await request(app?.getHttpServer())
        .get(`${TOTALS_PATH}${query}`)
        .expect(400);

      expect(analytics.requests).toEqual([]);
    });
  });

  it('rejects a request without a session with 401 and calls no upstream', async () => {
    configureAnalytics(analytics.url);
    app = await buildApp({ hasSession: false });

    await request(app.getHttpServer())
      .get(`${TOTALS_PATH}?period=month`)
      .expect(401);

    expect(analytics.requests).toEqual([]);
  });

  it('returns both month windows through HTTP with no-store', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-20T14:05:09.120Z'));
    configureAnalytics(analytics.url);
    app = await buildApp();

    const response = await request(app.getHttpServer())
      .get(`${TOTALS_PATH}?period=month`)
      .expect(200);

    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(response.body).toEqual({
      available: true,
      period: 'month',
      currency: 'USD',
      current: {
        from: '2026-10-01T00:00:00.000Z',
        to: '2026-10-20T14:05:09.120Z',
        spend: 318,
        requests: 412,
      },
      previous: {
        from: '2026-09-01T00:00:00.000Z',
        to: '2026-09-20T14:05:09.120Z',
        spend: 265,
        requests: 377,
      },
    });
    expect(analytics.requests.map((recorded) => recorded.path)).toEqual([
      HOURLY_SCHEMA_PATH,
      SCHEMA_PATH,
      '/v1/queries/execute',
      '/v1/queries/execute',
    ]);
    for (const recorded of analytics.requests) {
      expect(recorded.headers.authorization).toBe('Bearer test-access-token');
    }
    const queries = analytics.requests.filter(
      (recorded) => recorded.path === '/v1/queries/execute',
    );
    expect(queries).toHaveLength(2);
    for (const recorded of queries) {
      expect(
        (recorded.body as { filter: { args: unknown[] } }).filter.args.at(-1),
      ).toEqual({
        op: 'eq',
        args: [
          { type: 'field', name: 'budget_outcome' },
          { type: 'value', value_type: 'string', value: 'paid' },
        ],
      });
    }
  });

  it('answers not_configured with no-store and no outbound call when ANALYTICS_URL is unset', async () => {
    configureAnalytics(undefined);
    app = await buildApp();

    const response = await request(app.getHttpServer())
      .get(`${TOTALS_PATH}?period=week`)
      .expect(200);

    expect(response.body).toEqual({
      available: false,
      reason: 'not_configured',
    });
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(analytics.requests).toEqual([]);
  });

  it('answers 200 with the totals when the caller cannot see budget_policy', async () => {
    analytics.setHandler((recorded) =>
      recorded.path === SCHEMA_PATH
        ? ok({
            fields: [{ name: 'budget_outcome' }, { name: 'deployment_price' }],
          })
        : adas(recorded),
    );
    configureAnalytics(analytics.url);
    app = await buildApp();

    const response = await request(app.getHttpServer())
      .get(`${TOTALS_PATH}?period=today`)
      .expect(200);

    expect(response.body).toMatchObject({ available: true, period: 'today' });
    expect(response.headers['cache-control']).toBe('private, no-store');
  });

  it('answers budget_unsupported with no-store when ADAS has no budget columns', async () => {
    analytics.setHandler((recorded) => {
      if (recorded.path === HOURLY_SCHEMA_PATH) return NO_ROLLUP;
      return recorded.path === SCHEMA_PATH
        ? ok({ fields: [{ name: 'deployment' }] })
        : { status: 500 };
    });
    configureAnalytics(analytics.url);
    app = await buildApp();

    const response = await request(app.getHttpServer())
      .get(`${TOTALS_PATH}?period=today`)
      .expect(200);

    expect(response.body).toEqual({
      available: false,
      reason: 'budget_unsupported',
    });
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(analytics.requests.map((recorded) => recorded.path)).toEqual([
      HOURLY_SCHEMA_PATH,
      SCHEMA_PATH,
    ]);
  });

  it('returns the same body from the hourly rollup when the caller can read it', async () => {
    analytics.setHandler((recorded) =>
      recorded.path === HOURLY_SCHEMA_PATH
        ? ok({
            fields: [
              'user_hash',
              'hour',
              'budget_outcome',
              'spend',
              'calls',
            ].map((name) => ({ name })),
          })
        : adas(recorded),
    );
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-20T14:05:09.120Z'));
    configureAnalytics(analytics.url);
    app = await buildApp();

    const response = await request(app.getHttpServer())
      .get(`${TOTALS_PATH}?period=month`)
      .expect(200);

    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(response.body).toEqual({
      available: true,
      period: 'month',
      currency: 'USD',
      current: {
        from: '2026-10-01T00:00:00.000Z',
        to: '2026-10-20T14:05:09.120Z',
        spend: 318,
        requests: 412,
      },
      previous: {
        from: '2026-09-01T00:00:00.000Z',
        to: '2026-09-20T14:05:09.120Z',
        spend: 265,
        requests: 377,
      },
    });
    expect(analytics.requests.map((recorded) => recorded.path)).toEqual([
      HOURLY_SCHEMA_PATH,
      '/v1/queries/execute',
      '/v1/queries/execute',
    ]);
    for (const recorded of analytics.requests.slice(1)) {
      expect((recorded.body as { entity: string }).entity).toBe(
        'user_usage_hourly',
      );
      expect(recorded.headers.authorization).toBe('Bearer test-access-token');
    }
  });
});
