import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import { DialAnalyticsClientService } from '../../dial/dial-analytics-client.service';
import {
  gateAnalyticsCalls,
  type ReleaseOrder,
} from '../../dial/tests/analytics-call-gate';
import { trackAnalyticsCalls } from '../../dial/tests/analytics-call-tracking';
import {
  type FakeAnalyticsServer,
  type FakeResponse,
  type RecordedRequest,
  startFakeAnalytics,
} from '../../dial/tests/fake-analytics.server';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { ANALYTICS_REQUEST_CONCURRENCY } from '../usage-analytics';
import { UsageHistoryService } from '../usage-history.service';
import {
  adas,
  adasWithCalls,
  BUDGET,
  BUDGET_INSTANCE,
  executed,
  executedEntities,
  type HourlyAdasScript,
  HOURLY_SCHEMA_PATH,
  hourlyAdas,
  hourlyRootClientSchemaWithout,
  hourlySchemaWithout,
  LOG_SCHEMA_PATH,
  NOW,
  OWN_ROWS,
  type QueryKind,
  queryKind,
  ROOT_QUERIES,
  rows,
  SCHEMA_WITH_ASSIGNMENT,
  SCHEMA_WITH_BUDGET,
  SCHEMA_WITH_ROOT,
  TOKEN,
  TOKEN_COLUMNS,
  type UsageCall,
  withTokenColumns,
} from './usage-history-service.fixtures';

/*
 * The history read from the hourly rollup
 * (openspec/changes/archive/2026-12-16-read-usage-from-hourly-rollup/design.md, D1, D3-D5, D7).
 */
describe('UsageHistoryService', () => {
  let analytics: FakeAnalyticsServer;
  let analyticsCalls: ReturnType<typeof trackAnalyticsCalls>;
  let service: UsageHistoryService;
  let logs: ReturnType<typeof vi.spyOn>[];

  const history = (period = UsageHistoryPeriod.Month) =>
    service.getUsageHistory(TOKEN, period);

  const budgetHistory = () =>
    service.getUsageHistory(TOKEN, UsageHistoryPeriod.Month, BUDGET);

  /*
   * ConfigService reads process.env before its constructor config, so the
   * analytics URL and the breakdown mode are stubbed in the environment.
   */
  const buildService = (): UsageHistoryService => {
    const config = new ConfigService<EnvironmentVariables>({
      ANALYTICS_TIMEOUT_MS: 1000,
    });
    return new UsageHistoryService(
      new DialAnalyticsClientService(config),
      config,
    );
  };

  /* `logs` spies on log, debug, warn, error and verbose, in that order. */
  const linesAt = (index: number): string =>
    JSON.stringify(logs[index].mock.calls);
  const debugLines = () => linesAt(1);
  /* The warn lines about the choice of source, not about an optional field. */
  const sourceWarnings = (): string[] =>
    logs[2].mock.calls
      .map(([line]: unknown[]) => String(line))
      .filter((line: string) => line.includes(' reads dial_usage_log'));
  const warnSpy = () => logs[2];
  const errorSpy = () => logs[3];

  const paths = (): string[] =>
    analytics.requests.map((request) => request.path);

  beforeEach(async () => {
    analyticsCalls = trackAnalyticsCalls();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    analytics = await startFakeAnalytics(hourlyAdas());
    vi.stubEnv('ANALYTICS_URL', analytics.url);
    vi.stubEnv('ANALYTICS_TIMEOUT_MS', undefined);
    service = buildService();
    logs = (['log', 'debug', 'warn', 'error', 'verbose'] as const).map(
      (level) =>
        vi.spyOn(Logger.prototype, level).mockImplementation(() => undefined),
    );
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await analyticsCalls.settled();
    await analytics.close();
    vi.restoreAllMocks();
  });

  describe('read source', () => {
    it('reads every query from the rollup when its schema lists the columns', async () => {
      await expect(history()).resolves.toMatchObject({ available: true });

      expect(paths()[0]).toBe(HOURLY_SCHEMA_PATH);
      expect(paths()).not.toContain(LOG_SCHEMA_PATH);
      expect(new Set(executedEntities(analytics))).toEqual(
        new Set(['user_usage_hourly']),
      );
      for (const request of analytics.requests) {
        expect(request.headers.authorization).toBe(`Bearer ${TOKEN}`);
      }
      for (const request of analytics.requests.slice(1)) {
        expect(JSON.stringify(request.body)).toContain(OWN_ROWS);
      }
      expect(debugLines()).toContain(
        'Usage history (month) reads user_usage_hourly',
      );
      expect(warnSpy()).not.toHaveBeenCalled();
    });

    it('reads the log as before when ADAS has no rollup for the caller', async () => {
      analytics.setHandler(adas());

      await expect(history()).resolves.toMatchObject({
        available: true,
        latestRequestAt: '2026-11-03T09:52:17.204Z',
      });

      expect(paths().slice(0, 2)).toEqual([
        HOURLY_SCHEMA_PATH,
        LOG_SCHEMA_PATH,
      ]);
      expect(new Set(executedEntities(analytics))).toEqual(
        new Set(['dial_usage_log']),
      );
      expect(debugLines()).toContain(
        'Usage history (month) reads dial_usage_log: the caller',
      );
      expect(sourceWarnings()).toEqual([]);
      expect(linesAt(2)).not.toContain('user_usage_hourly');
    });

    it('reads the log and names the column when the rollup schema hides spend', async () => {
      const log = adas();
      analytics.setHandler((request) =>
        request.path === HOURLY_SCHEMA_PATH
          ? hourlySchemaWithout('spend')
          : log(request),
      );

      await expect(history()).resolves.toMatchObject({ available: true });

      expect(new Set(executedEntities(analytics))).toEqual(
        new Set(['dial_usage_log']),
      );
      expect(sourceWarnings()).toHaveLength(1);
      const [line] = sourceWarnings();
      expect(line).toContain('Usage history (month) reads dial_usage_log');
      expect(line).toContain(
        'user_usage_hourly does not list spend; grant them on user_usage_hourly as on dial_usage_log',
      );
      expect(line).not.toContain(TOKEN);
    });

    it('reads a budget history from the log while the whole history stays on the rollup without budget_policy', async () => {
      const log = adas({ schema: SCHEMA_WITH_BUDGET });
      const withoutPolicy = hourlySchemaWithout('budget_policy');
      analytics.setHandler((request) =>
        request.path === HOURLY_SCHEMA_PATH ? withoutPolicy : log(request),
      );

      await budgetHistory();
      expect(new Set(executedEntities(analytics))).toEqual(
        new Set(['dial_usage_log']),
      );
      expect(linesAt(2)).toContain('does not list budget_policy');

      analytics.setHandler((request) =>
        request.path === HOURLY_SCHEMA_PATH
          ? withoutPolicy
          : hourlyAdas()(request),
      );
      const sentBefore = analytics.requests.length;
      await expect(history()).resolves.toMatchObject({ available: true });
      expect(
        new Set(
          analytics.requests
            .slice(sentBefore)
            .filter((request) => request.path === '/v1/queries/execute')
            .map((request) => (request.body as { entity: string }).entity),
        ),
      ).toEqual(new Set(['user_usage_hourly']));
    });

    /* A row that names both groups: a budget's deployment, the history's root. */
    const NAMED_QUERIES: HourlyAdasScript['queries'] = {
      combinedGroups: rows({
        usage_day: '2026-11-02 00:00:00',
        deployment: 'gpt-4o',
        root_deployment: 'gpt-4o',
        usage_spend: '1.75',
        usage_requests: 42,
      }),
    };

    it('reads a budget instance from the rollup when its schema lists the assignment', async () => {
      analytics.setHandler(hourlyAdas({ queries: NAMED_QUERIES }));

      await expect(
        service.getUsageHistory(
          TOKEN,
          UsageHistoryPeriod.Month,
          BUDGET_INSTANCE,
        ),
      ).resolves.toMatchObject({ available: true, budget: BUDGET_INSTANCE });

      expect(paths()).not.toContain(LOG_SCHEMA_PATH);
      expect(new Set(executedEntities(analytics))).toEqual(
        new Set(['user_usage_hourly']),
      );
    });

    it('reads only a budget instance from the log when the rollup has no assignment', async () => {
      const log = adas({ schema: SCHEMA_WITH_ASSIGNMENT });
      const rollup = hourlyAdas({ queries: NAMED_QUERIES });
      analytics.setHandler((request) => {
        if (request.path === HOURLY_SCHEMA_PATH) {
          return hourlySchemaWithout('budget_assignment');
        }
        const { entity } = (request.body ?? {}) as { entity?: string };
        return entity === 'user_usage_hourly' ? rollup(request) : log(request);
      });

      await expect(history()).resolves.toMatchObject({ available: true });
      await expect(budgetHistory()).resolves.toMatchObject({ available: true });
      expect(paths()).not.toContain(LOG_SCHEMA_PATH);
      expect(new Set(executedEntities(analytics))).toEqual(
        new Set(['user_usage_hourly']),
      );
      expect(warnSpy()).not.toHaveBeenCalled();

      const sentBefore = executedEntities(analytics).length;
      await expect(
        service.getUsageHistory(
          TOKEN,
          UsageHistoryPeriod.Month,
          BUDGET_INSTANCE,
        ),
      ).resolves.toMatchObject({ available: true, budget: BUDGET_INSTANCE });
      expect(new Set(executedEntities(analytics).slice(sentBefore))).toEqual(
        new Set(['dial_usage_log']),
      );
      /* No grant can fix it yet, so it is not a warning. */
      expect(sourceWarnings()).toEqual([]);
      expect(debugLines()).toContain(
        'Usage history (month) reads dial_usage_log',
      );
      expect(debugLines()).toContain(
        'user_usage_hourly does not list budget_assignment',
      );
      /* Granted before the rebuild, the column would hide the older hours. */
      expect(debugLines()).toContain('its past hours are rebuilt');
      expect(debugLines()).not.toContain('as on dial_usage_log');
    });

    it('answers budget_unsupported for an instance when neither the rollup nor the log lists the assignment', async () => {
      const log = adas({ schema: SCHEMA_WITH_BUDGET });
      analytics.setHandler((request) =>
        request.path === HOURLY_SCHEMA_PATH
          ? hourlySchemaWithout('budget_assignment')
          : log(request),
      );

      await expect(
        service.getUsageHistory(
          TOKEN,
          UsageHistoryPeriod.Month,
          BUDGET_INSTANCE,
        ),
      ).resolves.toEqual({ available: false, reason: 'budget_unsupported' });

      expect(paths()).toEqual([HOURLY_SCHEMA_PATH, LOG_SCHEMA_PATH]);
      expect(warnSpy()).toHaveBeenCalledOnce();
      expect(linesAt(2)).toContain(
        'schema of dial_usage_log does not list budget_assignment',
      );
      expect(linesAt(2)).not.toContain(BUDGET_INSTANCE.budget);
    });

    it('warns when a column a grant can fix is hidden too, with the advice for each', async () => {
      const log = adas({ schema: SCHEMA_WITH_ASSIGNMENT });
      analytics.setHandler((request) =>
        request.path === HOURLY_SCHEMA_PATH
          ? hourlySchemaWithout('budget_assignment', 'calls')
          : log(request),
      );

      await service.getUsageHistory(
        TOKEN,
        UsageHistoryPeriod.Month,
        BUDGET_INSTANCE,
      );

      expect(sourceWarnings()).toHaveLength(1);
      expect(sourceWarnings()[0]).toContain(
        'grant calls on user_usage_hourly as on dial_usage_log',
      );
      expect(sourceWarnings()[0]).toContain(
        'grant budget_assignment on user_usage_hourly only once',
      );
    });

    it.each<[string, FakeResponse, string]>([
      ['401', { status: 401 }, 'forbidden'],
      ['403', { status: 403 }, 'forbidden'],
      ['503', { status: 503 }, 'unavailable'],
      ['a timeout', { hang: true }, 'unavailable'],
    ])(
      'answers a rollup schema read refused with %s as %s and sends nothing else',
      async (_, hourlySchema, reason) => {
        analytics.setHandler(hourlyAdas({ hourlySchema }));

        await expect(history()).resolves.toEqual({ available: false, reason });
        expect(paths()).toEqual([HOURLY_SCHEMA_PATH]);
      },
    );

    it.each<[string, HourlyAdasScript]>([
      ['schema read', { hourlySchema: { status: 403 } }],
      ['query', { queries: { combinedGroups: { status: 403 } } }],
    ])(
      'names the rollup, not the log, in the grant hint of a refused %s',
      async (_, script) => {
        analytics.setHandler(hourlyAdas(script));

        await expect(history()).resolves.toEqual({
          available: false,
          reason: 'forbidden',
        });
        expect(linesAt(2)).toContain('read grant on user_usage_hourly');
        expect(linesAt(2)).not.toContain('dial_usage_log');
      },
    );

    it('logs a failed rollup schema read once at error, with the period', async () => {
      analytics.setHandler(hourlyAdas({ hourlySchema: { status: 503 } }));

      await history(UsageHistoryPeriod.Week);

      expect(errorSpy()).toHaveBeenCalledOnce();
      expect(linesAt(3)).toContain('Usage history (week) unavailable');
    });
  });

  describe('rollup figures', () => {
    it('sums spend and top-level requests by root, lists rows without a root as unattributed and has no latest request', async () => {
      const body = await history();

      expect(body).toMatchObject({
        available: true,
        totals: { spend: 1.75, requests: 42 },
        byModel: [
          { deployment: 'my-app', spend: 1.5, requests: 20 },
          { deployment: 'unattributed', spend: 0.25, requests: 22 },
        ],
        tokens: { prompt: 7000, cached: 5500, cacheCreation: 600 },
        byClient: [{ client: 'chat', spend: 1.75, requests: 42 }],
      });
      expect(body).not.toHaveProperty('latestRequestAt');
      expect(body.daily?.find((day) => day.date === '2026-11-02')).toEqual({
        date: '2026-11-02',
        spend: 1.5,
        requests: 30,
        byModel: { 'my-app': 1.5, unattributed: 0 },
        byClient: { chat: 1.5 },
      });
      expect(executed(analytics)).toContain('combinedGroups');
    });

    it('counts the calls a budget paid for in budget scope', async () => {
      analytics.setHandler(
        hourlyAdas({
          queries: {
            combinedGroups: rows(
              {
                usage_day: '2026-11-02 00:00:00',
                deployment: 'gpt-4o',
                usage_spend: '1.5',
                usage_requests: 30,
              },
              {
                usage_day: '2026-11-03 00:00:00',
                deployment: 'gpt-4o',
                usage_spend: '0.25',
                usage_requests: 20,
              },
            ),
          },
        }),
      );

      await expect(budgetHistory()).resolves.toMatchObject({
        available: true,
        byModel: [{ deployment: 'gpt-4o', spend: 1.75, requests: 50 }],
      });
      for (const request of analytics.requests.slice(1)) {
        const text = JSON.stringify(request.body);
        if (queryKind(request.body) === 'tokens') continue;
        expect(text).toContain('"name":"calls"');
        expect(text).not.toContain('"name":"requests"');
        expect(text).toContain('"value":"engineering"');
      }
    });

    it('leaves byClient out without a log line when the rollup schema hides client_type', async () => {
      analytics.setHandler(
        hourlyAdas({ hourlySchema: hourlySchemaWithout('client_type') }),
      );

      const body = await history();

      expect(body).toMatchObject({ available: true });
      expect(body).not.toHaveProperty('byClient');
      expect(executed(analytics)).not.toContain('combinedClients');
      expect(warnSpy()).not.toHaveBeenCalled();
    });

    it('leaves tokens out and names the column when the rollup schema hides a token column', async () => {
      analytics.setHandler(
        hourlyAdas({
          hourlySchema: hourlySchemaWithout('cache_creation_tokens'),
        }),
      );

      const body = await history();

      expect(body).toMatchObject({ available: true });
      expect(body).not.toHaveProperty('tokens');
      expect(executed(analytics)).not.toContain('tokens');
      expect(warnSpy()).toHaveBeenCalledOnce();
      expect(linesAt(2)).toContain(
        'schema of user_usage_hourly does not list cache_creation_tokens',
      );
    });
    /* The client field the combined client document groups by. */
    const clientFieldOfH2 = (): string | undefined => {
      const request = analytics.requests.find(
        (candidate) =>
          candidate.path === '/v1/queries/execute' &&
          queryKind(candidate.body) === 'combinedClients',
      );
      const body = request?.body as
        { select: { expr: { name?: string }; as: string }[] } | undefined;
      return body?.select.find((column) => column.as === 'usage_client')?.expr
        .name;
    };

    it('groups byClient by root_client_type when the rollup schema lists it', async () => {
      analytics.setHandler(
        hourlyAdas({ hourlySchema: hourlyRootClientSchemaWithout() }),
      );

      const body = await history();

      expect(body).toMatchObject({
        available: true,
        byClient: [{ client: 'chat' }],
      });
      expect(clientFieldOfH2()).toBe('root_client_type');
    });

    it('keeps byClient with only the root client column', async () => {
      analytics.setHandler(
        hourlyAdas({
          hourlySchema: hourlyRootClientSchemaWithout('client_type'),
        }),
      );

      const body = await history();

      expect(body).toHaveProperty('byClient');
      expect(clientFieldOfH2()).toBe('root_client_type');
      expect(warnSpy()).not.toHaveBeenCalled();
    });

    it('groups by client_type without the root client column', async () => {
      await history();

      expect(clientFieldOfH2()).toBe('client_type');
    });

    /* A chat request to an application that called a model, which the enrichment labels `claudecode`. */
    const ROOT_CLIENT_CALLS: UsageCall[] = [
      {
        time: '2026-11-02T10:00:00.000Z',
        deployment: 'my-app',
        client: 'chat',
        chatId: 'conversations/c1',
      },
      {
        time: '2026-11-02T10:00:01.000Z',
        deployment: 'gpt-4o',
        root: 'my-app',
        parent: 'my-app',
        client: 'claudecode',
        chatId: 'conversations/c1',
        price: 0.25,
      },
    ];

    it('counts a nested call under the client that started the request', async () => {
      analytics.setHandler(
        adasWithCalls(
          'rollup',
          ROOT_CLIENT_CALLS,
          hourlyRootClientSchemaWithout(),
        ),
      );

      await expect(history()).resolves.toMatchObject({
        available: true,
        byClient: [{ client: 'chat', spend: 0.25, requests: 1 }],
        daily: expect.arrayContaining([
          expect.objectContaining({
            date: '2026-11-02',
            byClient: { chat: 0.25 },
          }),
        ]),
      });
    });

    it("counts a budget's paid nested call under the root client on the rollup and under its own client on the log", async () => {
      const paidCalls = ROOT_CLIENT_CALLS.map((call) =>
        call.parent === undefined
          ? call
          : { ...call, budget: BUDGET, outcome: 'paid' as const },
      );

      analytics.setHandler(
        adasWithCalls('rollup', paidCalls, hourlyRootClientSchemaWithout()),
      );
      const rollup = await budgetHistory();
      analytics.setHandler(adasWithCalls('log', paidCalls));
      const log = await budgetHistory();

      expect(rollup).toMatchObject({
        byClient: [{ client: 'chat', spend: 0.25, requests: 1 }],
      });
      expect(log).toMatchObject({
        byClient: [{ client: 'claudecode', spend: 0.25, requests: 1 }],
      });
    });

    it("counts it under its own row's client without the root client column", async () => {
      analytics.setHandler(adasWithCalls('rollup', ROOT_CLIENT_CALLS));

      const body = await history();

      expect(body.byClient).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ client: 'claudecode', spend: 0.25 }),
          expect.objectContaining({ client: 'chat', spend: 0, requests: 1 }),
        ]),
      );
    });
  });

  describe('call concurrency', () => {
    const DELAY_MS: Partial<Record<QueryKind, number>> = {
      daily: 10,
      ranking: 10,
      clients: 300,
      tokens: 300,
    };

    /*
     * The log in root_nested, as the rollup's combined queries fit the four
     * slots: the daily totals and ranking answer fast while the client split
     * and token totals are still in flight, so the per-day model, without-root
     * and served-by queries become ready at once.
     */
    const rootNestedLog = () =>
      adas({
        schema: withTokenColumns(SCHEMA_WITH_ROOT, [
          'usage_client_identity.client_type',
          ...TOKEN_COLUMNS,
        ]),
        queries: ROOT_QUERIES,
      });

    /* How long a query takes in `slowLog`; a schema read answers at once. */
    const delayOf = (request: RecordedRequest, slowStep3Ms = 50): number =>
      request.path === '/v1/queries/execute'
        ? (DELAY_MS[queryKind(request.body)] ?? slowStep3Ms)
        : 0;

    /* The root_nested log with each query held for its `delayOf`. */
    const slowLog = (slowStep3Ms = 50) => {
      const base = rootNestedLog();
      return async (request: RecordedRequest): Promise<FakeResponse> => {
        const delay = delayOf(request, slowStep3Ms);
        if (delay > 0) {
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
        return base(request);
      };
    };

    /* The held request `slowLog` would answer first. */
    const fastestFirst: ReleaseOrder = (held) => {
      const delays = held.map((request) => delayOf(request));
      return delays.indexOf(Math.min(...delays));
    };

    const useRootNested = () => {
      vi.stubEnv('ANALYTICS_BUDGET_BREAKDOWN', 'root_nested');
      service = buildService();
    };

    it('never has more than four ADAS calls of one request in flight', async () => {
      useRootNested();
      const gate = gateAnalyticsCalls(analyticsCalls, rootNestedLog());
      analytics.setHandler(gate.handler);

      const pending = budgetHistory();
      const inFlight = await gate.drain(pending, fastestFirst);

      await expect(pending).resolves.toMatchObject({
        available: true,
      });
      expect(executed(analytics)).toEqual(
        expect.arrayContaining([
          'dailyModels',
          'unattributed',
          'servedBy',
          'dailyClients',
        ]),
      );
      expect(Math.max(...inFlight)).toBeLessThanOrEqual(
        ANALYTICS_REQUEST_CONCURRENCY,
      );
      expect(inFlight).toContain(ANALYTICS_REQUEST_CONCURRENCY);
    });

    it('does not time a call out while it waits for a slot', async () => {
      useRootNested();
      /*
       * With ANALYTICS_TIMEOUT_MS at 1000, the third step-3 query waits about
       * 600 ms for a slot and then takes 600 ms itself.
       */
      analytics.setHandler(slowLog(600));

      await expect(budgetHistory()).resolves.toMatchObject({
        available: true,
      });
      expect(errorSpy()).not.toHaveBeenCalled();
    });

    it('gives each request its own four slots', async () => {
      const gate = gateAnalyticsCalls(analyticsCalls, rootNestedLog());
      analytics.setHandler(gate.handler);

      const inFlight = await gate.drain(
        Promise.all([history(), history()]),
        fastestFirst,
      );

      expect(Math.max(...inFlight)).toBeGreaterThan(
        ANALYTICS_REQUEST_CONCURRENCY,
      );
    });
  });
});
