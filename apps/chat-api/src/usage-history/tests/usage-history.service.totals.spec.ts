import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import { DialAnalyticsClientService } from '../../dial/dial-analytics-client.service';
import { trackAnalyticsCalls } from '../../dial/tests/analytics-call-tracking';
import {
  type FakeAnalyticsServer,
  type FakeResponse,
  startFakeAnalytics,
} from '../../dial/tests/fake-analytics.server';
import type { UserUsageHistoryResponseDto } from '../dto/user-usage-history-response.dto';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageHistoryService } from '../usage-history.service';
import {
  adas,
  BUDGET,
  executed,
  executedFilters,
  NOW,
  OWN_ROWS,
  pricedRow,
  queryKind,
  rows,
  SCHEMA_WITH_BUDGET,
  SCHEMA_WITH_CLIENT,
  SCHEMA_WITHOUT_CLIENT,
  TOKEN,
  unpricedAdas,
  withTokenColumns,
} from './usage-history-service.fixtures';

describe('UsageHistoryService', () => {
  let analytics: FakeAnalyticsServer;
  let analyticsCalls: ReturnType<typeof trackAnalyticsCalls>;
  let service: UsageHistoryService;
  let logs: ReturnType<typeof vi.spyOn>[];

  const history = (period = UsageHistoryPeriod.Month) =>
    service.getUsageHistory(TOKEN, period);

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

  const logged = (): string =>
    JSON.stringify(logs.flatMap((spy) => spy.mock.calls));

  beforeEach(async () => {
    analyticsCalls = trackAnalyticsCalls();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    analytics = await startFakeAnalytics(adas());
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
    /*
     * A failed request can leave calls in flight, each logging its outcome:
     * let them finish against the fake while this test's spies still hold.
     */
    await analyticsCalls.settled();
    await analytics.close();
    vi.restoreAllMocks();
  });

  describe('priced rows', () => {
    const ZERO_MONTH = {
      available: true,
      period: {
        name: 'month',
        from: '2026-11-01T00:00:00.000Z',
        to: '2026-11-03T10:00:00.000Z',
      },
      currency: 'USD',
      totals: { spend: 0, requests: 0 },
      daily: ['2026-11-01', '2026-11-02', '2026-11-03'].map((date) => ({
        date,
        spend: 0,
        requests: 0,
        byModel: {},
        byClient: {},
      })),
      byModel: [],
      byClient: [],
    };

    it('counts no request, day, group or latest request for root spans that all failed', async () => {
      analytics.setHandler(unpricedAdas(SCHEMA_WITH_CLIENT, 'total_price'));

      const body = await history();

      expect(body).toEqual(ZERO_MONTH);
      expect('latestRequestAt' in body).toBe(false);
      expect(executed(analytics).sort()).toEqual(
        ['clients', 'daily', 'ranking'].sort(),
      );
      for (const filter of executedFilters(analytics)) {
        expect(filter).toContain(pricedRow('total_price'));
      }
    });

    it('counts no request for paid budget rows without a price', async () => {
      analytics.setHandler(
        unpricedAdas(SCHEMA_WITH_BUDGET, 'deployment_price'),
      );

      const body = await service.getUsageHistory(
        TOKEN,
        UsageHistoryPeriod.Month,
        BUDGET,
      );

      expect(body).toEqual({
        ...ZERO_MONTH,
        budget: { ...BUDGET, breakdown: 'model' },
      });
      for (const filter of executedFilters(analytics)) {
        expect(filter).toContain(pricedRow('deployment_price'));
        expect(filter).toContain('"value":"paid"');
      }
    });

    it('keeps the figures of priced paid budget rows', async () => {
      analytics.setHandler(adas({ schema: SCHEMA_WITH_BUDGET }));

      await expect(
        service.getUsageHistory(TOKEN, UsageHistoryPeriod.Month, BUDGET),
      ).resolves.toMatchObject({
        available: true,
        latestRequestAt: '2026-11-03T09:52:17.204Z',
        totals: { spend: 1.234568, requests: 42 },
        byModel: [
          { deployment: 'gpt-4o', spend: 1.134568, requests: 39 },
          { deployment: 'my-app', spend: 0.1, requests: 3 },
        ],
      });
    });
  });

  describe('token totals', () => {
    /* `logs` spies on log, debug, warn, error and verbose, in that order. */
    const warnLines = (): string[] =>
      logs[2].mock.calls.map((call: unknown[]) => String(call[0]));
    const tokenWarnings = (): string[] =>
      warnLines().filter((line) => line.includes('tokens omitted'));
    const tokenBody = (): string =>
      JSON.stringify(
        analytics.requests.find(
          (request) =>
            request.path === '/v1/queries/execute' &&
            queryKind(request.body) === 'tokens',
        )?.body,
      );
    const withoutTokens = ({
      tokens: _tokens,
      ...rest
    }: UserUsageHistoryResponseDto) => rest;

    it('reads the token totals of the caller priced model rows at any depth', async () => {
      analytics.setHandler(
        adas({ schema: withTokenColumns(SCHEMA_WITH_CLIENT) }),
      );

      const body = await history();

      expect(body.tokens).toEqual({
        prompt: 182400,
        cached: 121600,
        cacheCreation: 9800,
      });
      expect(tokenBody()).toContain(OWN_ROWS);
      expect(tokenBody()).toContain(pricedRow('deployment_price'));
      expect(tokenBody()).toContain('"value":"embedding"');
      expect(tokenBody()).not.toContain('llm_call');
      expect(tokenBody()).not.toContain('parent_deployment');
      expect(tokenWarnings()).toEqual([]);
    });

    it('makes exactly eight calls in four steps for a whole history on the log path', async () => {
      analytics.setHandler(
        adas({ schema: withTokenColumns(SCHEMA_WITH_CLIENT) }),
      );

      await history();

      expect(analytics.requests).toHaveLength(8);
      expect(analytics.requests.slice(0, 2).map((r) => r.path)).toEqual([
        '/v1/queries/entities/schema/user_usage_hourly',
        '/v1/queries/entities/schema/dial_usage_log',
      ]);
      const order = executed(analytics);
      expect(order.indexOf('dailyModels')).toBeGreaterThan(
        Math.max(order.indexOf('daily'), order.indexOf('ranking')),
      );
      expect(order.indexOf('dailyClients')).toBeGreaterThan(
        order.indexOf('clients'),
      );
      expect(order.sort()).toEqual(
        [
          'clients',
          'daily',
          'dailyClients',
          'dailyModels',
          'ranking',
          'tokens',
        ].sort(),
      );
    });

    it('narrows the token totals to the priced paid rows of a budget', async () => {
      analytics.setHandler(
        adas({ schema: withTokenColumns(SCHEMA_WITH_BUDGET) }),
      );

      const body = await service.getUsageHistory(
        TOKEN,
        UsageHistoryPeriod.Month,
        { costObject: 'engineering', policy: 'policies/company/pro' },
      );

      expect(body.tokens).toEqual({
        prompt: 182400,
        cached: 121600,
        cacheCreation: 9800,
      });
      expect(tokenBody()).toContain('"value":"engineering"');
      expect(tokenBody()).toContain('"value":"paid"');
      expect(tokenBody()).toContain(pricedRow('deployment_price'));
      expect(tokenBody()).not.toContain('llm_call');
    });

    it('sends no token query and omits tokens when a column is hidden, naming it once', async () => {
      analytics.setHandler(
        adas({
          schema: withTokenColumns(SCHEMA_WITH_CLIENT, [
            'prompt_tokens',
            'cached_prompt_tokens',
            'event_kind',
            'deployment_price',
          ]),
        }),
      );

      const body = await history();

      expect(body.available).toBe(true);
      expect('tokens' in body).toBe(false);
      expect(executed(analytics)).not.toContain('tokens');
      expect(analytics.requests).toHaveLength(7);
      expect(tokenWarnings()).toHaveLength(1);
      expect(tokenWarnings()[0]).toContain('cache_creation_tokens');
      expect(tokenWarnings()[0]).toContain('(month)');

      analytics.setHandler(
        adas({ schema: withTokenColumns(SCHEMA_WITH_CLIENT) }),
      );
      expect(body).toEqual(withoutTokens(await history()));
    });

    it('sends no token query and omits tokens when the model price is hidden without a budget', async () => {
      analytics.setHandler(
        adas({
          schema: withTokenColumns(SCHEMA_WITH_CLIENT, [
            'prompt_tokens',
            'cached_prompt_tokens',
            'cache_creation_tokens',
            'event_kind',
            'total_price',
          ]),
        }),
      );

      const body = await history();

      expect(body.available).toBe(true);
      expect('tokens' in body).toBe(false);
      expect(executed(analytics)).not.toContain('tokens');
      expect(executedFilters(analytics).join()).not.toContain(
        'deployment_price',
      );
      expect(tokenWarnings()).toHaveLength(1);
      expect(tokenWarnings()[0]).toContain('deployment_price');
      expect(tokenWarnings()[0]).toContain('(month)');

      analytics.setHandler(
        adas({ schema: withTokenColumns(SCHEMA_WITH_CLIENT) }),
      );
      expect(body).toEqual(withoutTokens(await history()));
    });

    it.each<[string, FakeResponse]>([
      ['answers 503', { status: 503 }],
      ['answers 400', { status: 400 }],
      ['answers 403', { status: 403 }],
      ['times out', { hang: true }],
      [
        'answers a malformed row',
        rows({
          usage_prompt_tokens: -5,
          usage_cached_tokens: 0,
          usage_cache_creation_tokens: 0,
        }),
      ],
      ['answers two rows', rows({}, {})],
    ])(
      'keeps the rest available and omits tokens when the token query %s',
      async (_label, response) => {
        analytics.setHandler(
          adas({
            schema: withTokenColumns(SCHEMA_WITH_CLIENT),
            queries: { tokens: response },
          }),
        );

        const body = await history();

        expect(body.available).toBe(true);
        expect('tokens' in body).toBe(false);
        expect(body.totals).toEqual({ spend: 1.234568, requests: 42 });
        expect(body.byClient).toHaveLength(2);
        expect(tokenWarnings()).toHaveLength(1);
        expect(logs[3]).not.toHaveBeenCalled();
        expect(logged()).not.toContain(TOKEN);
        expect(logged()).not.toContain('-5');
      },
    );

    it('names the timeout of the token query, not a 503 ADAS never sent', async () => {
      analytics.setHandler(
        adas({
          schema: withTokenColumns(SCHEMA_WITH_CLIENT),
          queries: { tokens: { hang: true } },
        }),
      );

      await history();

      expect(tokenWarnings()).toEqual([
        'Usage history (month): tokens omitted, its query failed: DIAL Analytics timed out',
      ]);
    });

    it('omits tokens and byClient when the schema read fails without a budget', async () => {
      analytics.setHandler(adas({ schema: { status: 503 } }));

      const body = await history();

      expect(body.available).toBe(true);
      expect('tokens' in body).toBe(false);
      expect('byClient' in body).toBe(false);
      expect(executed(analytics)).not.toContain('tokens');
      expect(
        tokenWarnings().filter((line) =>
          line.includes('schema discovery failed'),
        ),
      ).toHaveLength(1);
    });

    /*
     * The token totals of a failed history finish after it returns, so the
     * test awaits them: they must have succeeded, and nothing is left in
     * flight. Without the client enrichment no other optional query runs.
     */
    it('answers unavailable without tokens when a required query fails while the token query succeeds', async () => {
      const tokenTotals = vi.spyOn(
        UsageHistoryService.prototype as unknown as {
          queryTokenTotals: () => Promise<unknown>;
        },
        'queryTokenTotals',
      );
      analytics.setHandler(
        adas({
          schema: withTokenColumns(SCHEMA_WITHOUT_CLIENT),
          queries: { daily: { status: 503 } },
        }),
      );

      await expect(history()).resolves.toEqual({
        available: false,
        reason: 'unavailable',
      });
      await expect(tokenTotals.mock.results[0].value).resolves.toEqual({
        prompt: 182400,
        cached: 121600,
        cacheCreation: 9800,
      });
      expect(executed(analytics)).toContain('tokens');
      expect(tokenWarnings()).toHaveLength(0);
    });
  });
});
