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
import { type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DialAnalyticsClientService } from '../../dial/dial-analytics-client.service';
import {
  type FakeAnalyticsServer,
  type FakeHandler,
  type FakeResponse,
  type RecordedRequest,
  startFakeAnalytics,
} from '../../dial/tests/fake-analytics.server';
import { openApiDocumentOptions } from '../../openapi/openapi.config';
import { UsageHistoryService } from '../usage-history.service';
import { UserUsageHistoryController } from '../user-usage-history.controller';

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

const HISTORY_PATH = '/api/v1/user/usage/history';
const HOURLY_SCHEMA_PATH = '/v1/queries/entities/schema/user_usage_hourly';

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
    controllers: [UserUsageHistoryController],
    providers: [
      DialAnalyticsClientService,
      UsageHistoryService,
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

describe('UserUsageHistoryController (integration)', () => {
  let analytics: FakeAnalyticsServer;
  let app: INestApplication | undefined;

  beforeEach(async () => {
    analytics = await startFakeAnalytics();
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await analytics.close();
    vi.unstubAllEnvs();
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
      ['an extra query parameter', "?period=today&filter=user_hash%3D'x'"],
      ['a cost object without a policy', '?period=today&costObject=eng'],
      ['a policy without a cost object', '?period=today&policy=policies%2Fp'],
      ['an empty cost object', '?period=today&costObject=&policy=policies%2Fp'],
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
    ])('rejects %s with 400 and calls no upstream', async (_label, query) => {
      await request(app?.getHttpServer())
        .get(`${HISTORY_PATH}${query}`)
        .expect(400);

      expect(analytics.requests).toEqual([]);
    });

    describe('of a date range', () => {
      beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-12-03T10:00:00.000Z'));
      });

      afterEach(() => {
        vi.useRealTimers();
      });

      const BUDGETS = [
        '',
        '&costObject=engineering&policy=policies%2Fcompany%2Fpro',
        '&budget=engineering%2Falice',
      ];

      it.each([
        ['with a period', 'period=week&from=2026-11-27&to=2026-12-03'],
        ['with a period and no last date', 'period=week&from=2026-11-27'],
        ['with a period and no first date', 'period=week&to=2026-12-03'],
        ['without a last date', 'from=2026-11-27'],
        ['without a first date', 'to=2026-12-03'],
        ['with a malformed date', 'from=2026-11-27&to=2026-12-3'],
        ['with an impossible date', 'from=2026-02-30&to=2026-12-03'],
        ['with an empty date', 'from=&to=2026-12-03'],
        ['with a repeated date', 'from=2026-11-27&to=2026-12-02&to=2026-12-03'],
        ['with its ends in the wrong order', 'from=2026-12-03&to=2026-12-02'],
        ['that ends after today', 'from=2026-11-28&to=2026-12-04'],
        [
          'that starts before the previous month',
          'from=2026-10-31&to=2026-11-06',
        ],
        ['of 32 dates', 'from=2026-11-01&to=2026-12-02'],
      ])(
        'rejects a range %s with 400 and calls no upstream, with and without a budget',
        async (_label, range) => {
          for (const budget of BUDGETS) {
            await request(app?.getHttpServer())
              .get(`${HISTORY_PATH}?${range}${budget}`)
              .expect(400);
          }

          expect(analytics.requests).toEqual([]);
        },
      );

      it('names the range in the body of a rejected range, and only the budget in that of a rejected budget', async () => {
        const rejectedRange = await request(app?.getHttpServer())
          .get(
            `${HISTORY_PATH}?from=2026-12-03&to=2026-12-02&budget=engineering%2Falice`,
          )
          .expect(400);
        const rejectedBudget = await request(app?.getHttpServer())
          .get(`${HISTORY_PATH}?from=2026-11-27&to=2026-12-03&budget=`)
          .expect(400);

        expect(rejectedRange.body).toEqual({
          statusCode: 400,
          error: 'Bad Request',
          message: ['to must not be before from'],
        });
        expect(rejectedBudget.body).toEqual({
          statusCode: 400,
          error: 'Bad Request',
          message: ['budget should not be empty'],
        });
      });
    });
  });

  it('rejects a request without a session with 401 and calls no upstream', async () => {
    configureAnalytics(analytics.url);
    app = await buildApp({ hasSession: false });

    await request(app.getHttpServer())
      .get(`${HISTORY_PATH}?period=today`)
      .expect(401);

    expect(analytics.requests).toEqual([]);
  });

  it('answers not_configured without any outbound call when ANALYTICS_URL is unset', async () => {
    configureAnalytics(undefined);
    app = await buildApp();

    const response = await request(app.getHttpServer())
      .get(`${HISTORY_PATH}?period=month`)
      .expect(200);

    expect(response.body).toEqual({
      available: false,
      reason: 'not_configured',
    });
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(analytics.requests).toEqual([]);
  });

  describe('with DIAL Analytics configured', () => {
    const ok = (body: unknown): FakeResponse => ({ status: 200, body });

    /*
     * A caller ADAS has no hourly rollup for: the rollup schema read answers
     * 404 and the history reads dial_usage_log, which these cases describe.
     */
    const setLogHandler = (handler: FakeHandler): void =>
      analytics.setHandler((recorded) =>
        recorded.path === HOURLY_SCHEMA_PATH
          ? { status: 404 }
          : handler(recorded),
      );

    /* A minimal caller with one request today on gpt-4o. */
    const adas =
      (overrides: Partial<Record<'execute', FakeResponse>> = {}) =>
      (recorded: RecordedRequest): FakeResponse => {
        if (recorded.path === '/v1/queries/entities/schema/dial_usage_log') {
          return ok({ fields: [{ name: 'deployment' }] });
        }
        if (overrides.execute) return overrides.execute;
        const groupBy = (recorded.body as { group_by: string[] }).group_by;
        const today = new Date().toISOString().slice(0, 10);
        const usage = { usage_spend: '0.25', usage_requests: 2 };
        if (groupBy.join() === 'deployment') {
          return ok({ rows: [{ deployment: 'gpt-4o', ...usage }] });
        }
        return ok({
          rows: [
            {
              usage_day: `${today} 00:00:00.000`,
              ...(groupBy.length === 2
                ? { deployment: 'gpt-4o' }
                : { usage_latest_request: `${today} 00:00:00.000` }),
              ...usage,
            },
          ],
        });
      };

    let logs: ReturnType<typeof vi.spyOn>[];

    beforeEach(async () => {
      logs = (['log', 'debug', 'warn', 'error', 'verbose'] as const).map(
        (level) =>
          vi.spyOn(Logger.prototype, level).mockImplementation(() => undefined),
      );
      configureAnalytics(analytics.url);
      app = await buildApp();
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('forwards the session token as a bearer and returns the available history', async () => {
      setLogHandler(adas());

      const response = await request(app?.getHttpServer())
        .get(`${HISTORY_PATH}?period=today`)
        .expect(200);

      expect(response.headers['cache-control']).toBe('private, no-store');
      expect(response.body).toMatchObject({
        available: true,
        period: { name: 'today' },
        latestRequestAt: `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`,
        currency: 'USD',
        totals: { spend: 0.25, requests: 2 },
        byModel: [{ deployment: 'gpt-4o', spend: 0.25, requests: 2 }],
      });
      expect(response.body).not.toHaveProperty('byClient');
      expect(analytics.requests.length).toBeGreaterThan(0);
      for (const recorded of analytics.requests) {
        expect(recorded.headers.authorization).toBe('Bearer test-access-token');
      }
    });

    it('returns each day split by client type when the client-identity enrichment is exposed', async () => {
      const today = new Date().toISOString().slice(0, 10);
      const usage = { usage_spend: '0.25', usage_requests: 2 };
      setLogHandler((recorded) => {
        if (recorded.path === '/v1/queries/entities/schema/dial_usage_log') {
          return ok({
            fields: [
              { name: 'deployment' },
              { name: 'usage_client_identity.client_type' },
            ],
          });
        }
        const groupBy = (recorded.body as { group_by: string[] }).group_by;
        switch (groupBy.join()) {
          case 'deployment':
            return ok({ rows: [{ deployment: 'gpt-4o', ...usage }] });
          case 'usage_client':
            return ok({ rows: [{ usage_client: 'claudecode', ...usage }] });
          case 'usage_day,usage_client':
            return ok({
              rows: [
                {
                  usage_day: `${today} 00:00:00.000`,
                  usage_client: 'claudecode',
                  ...usage,
                },
              ],
            });
          case 'usage_day,deployment':
            return ok({
              rows: [
                {
                  usage_day: `${today} 00:00:00.000`,
                  deployment: 'gpt-4o',
                  ...usage,
                },
              ],
            });
          default:
            return ok({
              rows: [
                {
                  usage_day: `${today} 00:00:00.000`,
                  usage_latest_request: `${today} 00:00:00.000`,
                  ...usage,
                },
              ],
            });
        }
      });

      const response = await request(app?.getHttpServer())
        .get(`${HISTORY_PATH}?period=today`)
        .expect(200);

      expect(response.body).toMatchObject({
        available: true,
        daily: [
          {
            date: today,
            spend: 0.25,
            byModel: { 'gpt-4o': 0.25 },
            byClient: { claudecode: 0.25 },
          },
        ],
        byClient: [{ client: 'claudecode', spend: 0.25, requests: 2 }],
      });
      const perDayClients = analytics.requests.find(
        (recorded) =>
          recorded.path === '/v1/queries/execute' &&
          (recorded.body as { group_by: string[] }).group_by.join() ===
            'usage_day,usage_client',
      );
      expect(perDayClients?.headers.authorization).toBe(
        'Bearer test-access-token',
      );
      expect(JSON.stringify(perDayClients?.body)).toContain(
        '{"op":"eq","args":[{"type":"field","name":"user_hash"},{"type":"param","name":"caller.user_hash"}]}',
      );
    });

    it('confines every query to the caller own rows without a permissions pre-check', async () => {
      setLogHandler(adas());

      const response = await request(app?.getHttpServer())
        .get(`${HISTORY_PATH}?period=today`)
        .expect(200);

      expect(response.headers['cache-control']).toBe('private, no-store');
      expect(response.body).toMatchObject({
        available: true,
        totals: { spend: 0.25, requests: 2 },
      });
      const executed = analytics.requests.filter(
        (recorded) => recorded.path === '/v1/queries/execute',
      );
      expect(executed.length).toBeGreaterThan(0);
      expect(
        analytics.requests.some((recorded) =>
          recorded.path.startsWith('/v1/tables/'),
        ),
      ).toBe(false);
      for (const recorded of executed) {
        expect(
          (recorded.body as { filter: { args: unknown[] } }).filter.args,
        ).toContainEqual({
          op: 'eq',
          args: [
            { type: 'field', name: 'user_hash' },
            { type: 'param', name: 'caller.user_hash' },
          ],
        });
      }
    });

    /* The minimal caller, with a schema that lists the token columns. */
    const adasWithTokens =
      (tokens: FakeResponse) =>
      (recorded: RecordedRequest): FakeResponse => {
        if (recorded.path === '/v1/queries/entities/schema/dial_usage_log') {
          return ok({
            fields: [
              { name: 'deployment' },
              { name: 'prompt_tokens' },
              { name: 'cached_prompt_tokens' },
              { name: 'cache_creation_tokens' },
              { name: 'event_kind' },
              { name: 'deployment_price' },
            ],
          });
        }
        return (recorded.body as { group_by: string[] }).group_by.length === 0
          ? tokens
          : adas()(recorded);
      };

    const tokenQueries = (): RecordedRequest[] =>
      analytics.requests.filter(
        (recorded) =>
          recorded.path === '/v1/queries/execute' &&
          (recorded.body as { group_by: string[] }).group_by.length === 0,
      );

    it('returns the token totals and the latest counted request', async () => {
      setLogHandler(
        adasWithTokens(
          ok({
            rows: [
              {
                usage_prompt_tokens: 1200,
                usage_cached_tokens: 800,
                usage_cache_creation_tokens: null,
              },
            ],
          }),
        ),
      );

      const response = await request(app?.getHttpServer())
        .get(`${HISTORY_PATH}?period=today`)
        .expect(200);

      expect(response.body).toMatchObject({
        available: true,
        latestRequestAt: `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`,
        totals: { spend: 0.25, requests: 2 },
        tokens: { prompt: 1200, cached: 800, cacheCreation: 0 },
      });
      expect(tokenQueries()).toHaveLength(1);
      const filter = JSON.stringify(
        (tokenQueries()[0].body as { filter: unknown }).filter,
      );
      expect(filter).toContain('"name":"caller.user_hash"');
      expect(filter).toContain(
        '{"op":"ne","args":[{"type":"field","name":"deployment_price"},{"type":"value","value_type":"null","value":null}]}',
      );
      expect(filter).not.toContain('llm_call');
      expect(filter).not.toContain('parent_deployment');
    });

    it('returns the history from the hourly rollup, without latestRequestAt, when the caller can read it', async () => {
      const today = new Date().toISOString().slice(0, 10);
      const usage = { usage_spend: '0.25', usage_requests: 2 };
      analytics.setHandler((recorded) => {
        if (recorded.path === HOURLY_SCHEMA_PATH) {
          return ok({
            fields: [
              'user_hash',
              'hour',
              'root_deployment',
              'deployment',
              'spend',
              'requests',
            ].map((name) => ({ name })),
          });
        }
        const groupBy = (recorded.body as { group_by: string[] }).group_by;
        if (groupBy.join() === 'root_deployment') {
          return ok({ rows: [{ root_deployment: 'my-app', ...usage }] });
        }
        return ok({
          rows: [
            {
              usage_day: `${today} 00:00:00`,
              ...(groupBy.length === 2 ? { root_deployment: 'my-app' } : {}),
              ...usage,
            },
          ],
        });
      });

      const response = await request(app?.getHttpServer())
        .get(`${HISTORY_PATH}?period=today`)
        .expect(200);

      expect(response.headers['cache-control']).toBe('private, no-store');
      expect(response.body).toEqual({
        available: true,
        period: expect.objectContaining({ name: 'today' }),
        currency: 'USD',
        totals: { spend: 0.25, requests: 2 },
        daily: [
          {
            date: today,
            spend: 0.25,
            requests: 2,
            byModel: { 'my-app': 0.25 },
          },
        ],
        byModel: [{ deployment: 'my-app', spend: 0.25, requests: 2 }],
      });
      const queries = analytics.requests.slice(1);
      expect(queries).toHaveLength(3);
      for (const recorded of queries) {
        expect((recorded.body as { entity: string }).entity).toBe(
          'user_usage_hourly',
        );
        expect(JSON.stringify(recorded.body)).toContain(
          '"name":"caller.user_hash"',
        );
      }
    });

    it('omits tokens and sends no token query when the schema hides the token columns', async () => {
      setLogHandler(adas());

      const response = await request(app?.getHttpServer())
        .get(`${HISTORY_PATH}?period=today`)
        .expect(200);

      expect(response.body.available).toBe(true);
      expect(response.body).not.toHaveProperty('tokens');
      expect(tokenQueries()).toEqual([]);
      expect(
        logs[2].mock.calls.some((call: unknown[]) =>
          String(call[0]).includes('tokens omitted'),
        ),
      ).toBe(true);
    });

    it('keeps the history available without tokens when the token query fails', async () => {
      setLogHandler(adasWithTokens({ status: 503 }));

      const response = await request(app?.getHttpServer())
        .get(`${HISTORY_PATH}?period=today`)
        .expect(200);

      expect(response.body).toMatchObject({
        available: true,
        totals: { spend: 0.25, requests: 2 },
      });
      expect(response.body).not.toHaveProperty('tokens');
      expect(tokenQueries()).toHaveLength(1);
    });

    it('narrows the queries to the requested budget and echoes it', async () => {
      const base = adas();
      setLogHandler((recorded) =>
        recorded.path === '/v1/queries/entities/schema/dial_usage_log'
          ? ok({
              fields: [
                { name: 'deployment' },
                { name: 'budget_cost_object' },
                { name: 'budget_policy' },
                { name: 'budget_outcome' },
              ],
            })
          : base(recorded),
      );

      const response = await request(app?.getHttpServer())
        .get(
          `${HISTORY_PATH}?period=today&costObject=engineering&policy=policies%2Fcompany%2Fpro`,
        )
        .expect(200);

      expect(response.body).toMatchObject({
        available: true,
        budget: { costObject: 'engineering', policy: 'policies/company/pro' },
        totals: { spend: 0.25, requests: 2 },
      });
      const executed = analytics.requests.filter(
        (recorded) => recorded.path === '/v1/queries/execute',
      );
      expect(executed.length).toBeGreaterThan(0);
      for (const recorded of executed) {
        expect(JSON.stringify(recorded.body)).toContain(
          '"value":"policies/company/pro"',
        );
      }
    });

    it('narrows the queries to the requested budget instance and echoes it', async () => {
      const base = adas();
      setLogHandler((recorded) =>
        recorded.path === '/v1/queries/entities/schema/dial_usage_log'
          ? ok({
              fields: [
                { name: 'deployment' },
                { name: 'budget_assignment' },
                { name: 'budget_policy' },
                { name: 'budget_outcome' },
              ],
            })
          : base(recorded),
      );

      const response = await request(app?.getHttpServer())
        .get(`${HISTORY_PATH}?period=today&budget=engineering%2Falice`)
        .expect(200);

      expect(response.body).toMatchObject({
        available: true,
        totals: { spend: 0.25, requests: 2 },
      });
      expect(response.body.budget).toEqual({
        budget: 'engineering/alice',
        breakdown: 'model',
      });
      const executed = analytics.requests.filter(
        (recorded) => recorded.path === '/v1/queries/execute',
      );
      expect(executed.length).toBeGreaterThan(0);
      for (const recorded of executed) {
        const literals = JSON.stringify(recorded.body).split(
          '{"type":"value","value_type":"string","value":"engineering/alice"}',
        );
        /* The assignment and the self-applying policy, and nowhere else. */
        expect(literals).toHaveLength(3);
        expect(literals.join('')).not.toContain('engineering/alice');
      }
    });

    describe('for a date range', () => {
      beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-12-03T10:00:00.000Z'));
      });

      afterEach(() => {
        vi.useRealTimers();
      });

      it.each<[string, string, object | undefined]>([
        ['the whole history', '', undefined],
        [
          'a budget by its cost object and policy',
          '&costObject=engineering&policy=policies%2Fcompany%2Fpro',
          {
            costObject: 'engineering',
            policy: 'policies/company/pro',
            breakdown: 'model',
          },
        ],
        [
          'a budget by its instance id',
          '&budget=engineering%2Falice',
          { budget: 'engineering/alice', breakdown: 'model' },
        ],
      ])(
        'reads the range for %s and sends its dates only as the window bounds',
        async (_label, budgetQuery, budget) => {
          const base = adas();
          setLogHandler((recorded) =>
            recorded.path === '/v1/queries/entities/schema/dial_usage_log'
              ? ok({
                  fields: [
                    { name: 'deployment' },
                    { name: 'budget_cost_object' },
                    { name: 'budget_assignment' },
                    { name: 'budget_policy' },
                    { name: 'budget_outcome' },
                  ],
                })
              : base(recorded),
          );

          const response = await request(app?.getHttpServer())
            .get(`${HISTORY_PATH}?from=2026-11-27&to=2026-12-03${budgetQuery}`)
            .expect(200);

          expect(response.headers['cache-control']).toBe('private, no-store');
          expect(response.body).toMatchObject({
            available: true,
            totals: { spend: 0.25, requests: 2 },
          });
          expect(response.body.period).toEqual({
            kind: 'range',
            from: '2026-11-27T00:00:00.000Z',
            to: '2026-12-03T10:00:00.000Z',
          });
          expect(response.body.budget).toEqual(budget);
          expect(
            (response.body.daily as { date: string }[]).map(({ date }) => date),
          ).toEqual([
            '2026-11-27',
            '2026-11-28',
            '2026-11-29',
            '2026-11-30',
            '2026-12-01',
            '2026-12-02',
            '2026-12-03',
          ]);

          const executed = analytics.requests.filter(
            (recorded) => recorded.path === '/v1/queries/execute',
          );
          expect(executed.length).toBeGreaterThan(0);
          for (const recorded of executed) {
            const { filter } = recorded.body as {
              filter: { args: { args: unknown[] }[] };
            };
            expect(filter.args.slice(0, 2).map(({ args }) => args[1])).toEqual([
              {
                type: 'value',
                value_type: 'timestamp',
                value: String(Date.parse('2026-11-27T00:00:00.000Z')),
              },
              {
                type: 'value',
                value_type: 'timestamp',
                value: String(Date.parse('2026-12-03T10:00:00.000Z')),
              },
            ]);
            expect(JSON.stringify(recorded.body)).not.toMatch(
              /2026-11-27|2026-12-03/,
            );
          }
        },
      );
    });

    it('answers budget_unsupported when ADAS has no budget columns', async () => {
      setLogHandler(adas());

      const response = await request(app?.getHttpServer())
        .get(`${HISTORY_PATH}?period=month&costObject=eng&policy=p`)
        .expect(200);

      expect(response.body).toEqual({
        available: false,
        reason: 'budget_unsupported',
      });
    });

    it.each<[string, Partial<Record<'execute', FakeResponse>>, string]>([
      ['ADAS 401', { execute: { status: 401 } }, 'forbidden'],
      ['ADAS 403', { execute: { status: 403 } }, 'forbidden'],
      ['ADAS 404', { execute: { status: 404 } }, 'forbidden'],
      [
        'an ADAS without caller values (400)',
        { execute: { status: 400 } },
        'forbidden',
      ],
      ['ADAS 503', { execute: { status: 503 } }, 'unavailable'],
      ['an ADAS timeout', { execute: { hang: true } }, 'unavailable'],
    ])('answers 200 with reason %s → %s', async (_label, overrides, reason) => {
      setLogHandler(adas(overrides));

      const response = await request(app?.getHttpServer())
        .get(`${HISTORY_PATH}?period=today`)
        .expect(200);

      expect(response.body).toEqual({ available: false, reason });
      expect(response.headers['cache-control']).toBe('private, no-store');
    });

    it('answers a root_nested budget history in the shape OpenAPI documents', async () => {
      await app?.close();
      vi.stubEnv('ANALYTICS_BUDGET_BREAKDOWN', 'root_nested');
      app = await buildApp();
      const today = new Date().toISOString().slice(0, 10);
      const usage = (spend: string, requests: number) => ({
        usage_spend: spend,
        usage_spend_rank: Number(spend),
        usage_requests: requests,
      });
      setLogHandler((recorded) => {
        if (recorded.path === '/v1/queries/entities/schema/dial_usage_log') {
          return ok({
            fields: [
              { name: 'deployment' },
              { name: 'root_deployment' },
              { name: 'budget_cost_object' },
              { name: 'budget_policy' },
              { name: 'budget_outcome' },
            ],
          });
        }
        const { group_by: groupBy, filter } = recorded.body as {
          group_by: string[];
          filter: unknown;
        };
        const day = { usage_day: `${today} 00:00:00.000` };
        switch (groupBy.join()) {
          case 'usage_day':
            return JSON.stringify(filter).includes('root_deployment')
              ? ok({ rows: [{ ...day, ...usage('0.05', 1) }] })
              : ok({
                  rows: [
                    {
                      ...day,
                      ...usage('1.15', 38),
                      usage_latest_request: `${today} 00:00:00.000`,
                    },
                  ],
                });
          case 'root_deployment':
            return ok({
              rows: [
                { root_deployment: 'pro-tier', ...usage('1.1', 37) },
                { root_deployment: null, ...usage('0.05', 1) },
              ],
            });
          case 'usage_day,root_deployment':
            return ok({
              rows: [
                { ...day, root_deployment: 'pro-tier', ...usage('1.1', 37) },
              ],
            });
          case 'root_deployment,deployment':
            return ok({
              rows: [
                {
                  root_deployment: 'pro-tier',
                  deployment: 'gpt-4o',
                  ...usage('0.8', 30),
                },
                {
                  root_deployment: 'pro-tier',
                  deployment: 'gpt-4o-mini',
                  ...usage('0.3', 7),
                },
              ],
            });
          default:
            return { status: 500 };
        }
      });

      const response = await request(app?.getHttpServer())
        .get(
          `${HISTORY_PATH}?period=today&costObject=engineering&policy=policies%2Fcompany%2Fpro`,
        )
        .expect(200);

      expect(response.headers['cache-control']).toBe('private, no-store');
      expect(response.body).toMatchObject({
        available: true,
        budget: {
          costObject: 'engineering',
          policy: 'policies/company/pro',
          breakdown: 'root_nested',
        },
        latestRequestAt: `${today}T00:00:00.000Z`,
        totals: { spend: 1.15, requests: 38 },
        daily: [
          {
            date: today,
            spend: 1.15,
            requests: 38,
            byModel: { 'pro-tier': 1.1, unattributed: 0.05 },
          },
        ],
      });
      expect(response.body.byModel).toEqual([
        {
          deployment: 'pro-tier',
          spend: 1.1,
          requests: 37,
          servedBy: [
            { deployment: 'gpt-4o', spend: 0.8, requests: 30 },
            { deployment: 'gpt-4o-mini', spend: 0.3, requests: 7 },
          ],
        },
        { deployment: 'unattributed', spend: 0.05, requests: 1 },
      ]);

      /* Every key of the body is a documented property of its schema. */
      const document: OpenAPIObject = SwaggerModule.createDocument(
        app as INestApplication,
        { openapi: '3.0.0', info: { title: 'test', version: '1.0.0' } },
        openApiDocumentOptions,
      );
      const schema = (name: string) =>
        document.components?.schemas?.[name] as {
          properties?: Record<string, unknown>;
          required?: string[];
          enum?: string[];
        };
      const expectDocumented = (value: object, name: string) => {
        const { properties = {}, required = [] } = schema(name);
        expect(Object.keys(properties)).toEqual(
          expect.arrayContaining(Object.keys(value)),
        );
        expect(Object.keys(value)).toEqual(expect.arrayContaining(required));
      };
      const body = response.body as {
        budget: { breakdown: string };
        byModel: { servedBy?: object[] }[];
      };
      expectDocumented(body, 'UserUsageHistoryResponseDto');
      expectDocumented(body.budget, 'UsageHistoryBudgetDto');
      for (const entry of body.byModel) {
        expectDocumented(entry, 'UsageHistoryModelEntryDto');
        for (const served of entry.servedBy ?? []) {
          expectDocumented(served, 'UsageHistoryServedByEntryDto');
        }
      }
      expect(schema('UsageHistoryBudgetBreakdown').enum).toContain(
        body.budget.breakdown,
      );
    });

    it('never logs the session token', async () => {
      setLogHandler(adas({ execute: { status: 403 } }));

      await request(app?.getHttpServer())
        .get(`${HISTORY_PATH}?period=week`)
        .expect(200);

      const logged = JSON.stringify(logs.flatMap((spy) => spy.mock.calls));
      expect(logged).toContain('refused');
      expect(logged).not.toContain('test-access-token');
    });
  });
});
