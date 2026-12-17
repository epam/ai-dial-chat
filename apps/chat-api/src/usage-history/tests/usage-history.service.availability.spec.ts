import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import { DialAnalyticsClientService } from '../../dial/dial-analytics-client.service';
import { trackAnalyticsCalls } from '../../dial/tests/analytics-call-tracking';
import {
  type FakeAnalyticsServer,
  type FakeResponse,
  refusedAnalyticsUrl,
  startFakeAnalytics,
} from '../../dial/tests/fake-analytics.server';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageHistoryService } from '../usage-history.service';
import {
  adas,
  executed,
  executedFilters,
  NOW,
  OWN_ROWS,
  pricedRow,
  type QueryKind,
  queryKind,
  REACHED_DEPLOYMENT,
  rows,
  SCHEMA_WITH_CLIENT,
  SCHEMA_WITHOUT_CLIENT,
  TOKEN,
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

  describe('access', () => {
    it('sends every query with the own-rows filter and no permissions pre-check', async () => {
      await expect(history()).resolves.toMatchObject({
        available: true,
        totals: { spend: 1.234568, requests: 42 },
      });

      expect(
        analytics.requests.some((request) =>
          request.path.startsWith('/v1/tables/'),
        ),
      ).toBe(false);
      expect(executed(analytics).sort()).toEqual(
        ['clients', 'daily', 'dailyClients', 'dailyModels', 'ranking'].sort(),
      );
      for (const filter of executedFilters(analytics)) {
        expect(filter).toContain(OWN_ROWS);
      }
      expect(logged()).not.toContain(TOKEN);
    });

    it.each([401, 403, 404])(
      'answers forbidden when ADAS answers the required queries %i',
      async (status) => {
        analytics.setHandler(
          adas({ queries: { daily: { status }, ranking: { status } } }),
        );

        await expect(history()).resolves.toEqual({
          available: false,
          reason: 'forbidden',
        });
        expect(executed(analytics)).not.toContain('dailyModels');
        expect(logged()).toContain('configuration problem');
        expect(logged()).not.toContain(TOKEN);
      },
    );
  });

  describe('available history', () => {
    it('returns the spec example for a month', async () => {
      await expect(history()).resolves.toEqual({
        available: true,
        period: {
          name: 'month',
          from: '2026-11-01T00:00:00.000Z',
          to: '2026-11-03T10:00:00.000Z',
        },
        latestRequestAt: '2026-11-03T09:52:17.204Z',
        currency: 'USD',
        totals: { spend: 1.234568, requests: 42 },
        daily: [
          {
            date: '2026-11-01',
            spend: 0,
            requests: 0,
            byModel: {},
            byClient: {},
          },
          {
            date: '2026-11-02',
            spend: 1,
            requests: 30,
            byModel: { 'gpt-4o': 0.9, 'my-app': 0.1 },
            byClient: { chat: 0.9, claudecode: 0.1 },
          },
          {
            date: '2026-11-03',
            spend: 0.234568,
            requests: 12,
            byModel: { 'gpt-4o': 0.234568 },
            byClient: { chat: 0.1, claudecode: 0.134568 },
          },
        ],
        byModel: [
          { deployment: 'gpt-4o', spend: 1.134568, requests: 39 },
          { deployment: 'my-app', spend: 0.1, requests: 3 },
        ],
        byClient: [
          { client: 'chat', spend: 1, requests: 35 },
          { client: 'claudecode', spend: 0.234568, requests: 7 },
        ],
      });
    });

    it('sends the session token on every call and queries only root spans of the window', async () => {
      await history();

      /* The rollup schema read (404 here), then the log path. */
      expect(analytics.requests).toHaveLength(7);
      for (const request of analytics.requests) {
        expect(request.headers.authorization).toBe(`Bearer ${TOKEN}`);
      }
      const filters = analytics.requests
        .filter((request) => request.path === '/v1/queries/execute')
        .map((request) =>
          JSON.stringify((request.body as { filter: unknown }).filter),
        );
      for (const filter of filters) {
        expect(filter).toContain(
          '{"op":"eq","args":[{"type":"field","name":"parent_deployment"},{"type":"value","value_type":"null","value":null}]}',
        );
        expect(filter).toContain(REACHED_DEPLOYMENT);
        expect(filter).not.toContain(pricedRow('total_price'));
        expect(filter).toContain(
          `"value":"${Date.parse('2026-11-01T00:00:00.000Z')}"`,
        );
        expect(filter).toContain(`"value":"${NOW.getTime()}"`);
        expect(filter).toContain(OWN_ROWS);
      }
      expect(
        new Set(analytics.requests.map((r) => `${r.method} ${r.path}`)).size,
      ).toBe(3);
    });

    it('asks the per-day query only for the ranked deployments', async () => {
      await history();

      const perDay = analytics.requests.find(
        (request) =>
          request.path === '/v1/queries/execute' &&
          queryKind(request.body) === 'dailyModels',
      );
      expect(JSON.stringify(perDay?.body)).toContain(
        '"items":[{"type":"value","value_type":"string","value":"gpt-4o"},{"type":"value","value_type":"string","value":"my-app"}]',
      );
    });

    it('skips the per-day query when there is no usage', async () => {
      analytics.setHandler(
        adas({
          queries: { daily: rows(), ranking: rows(), clients: rows() },
        }),
      );

      const result = await history(UsageHistoryPeriod.Today);

      expect(result).toMatchObject({
        available: true,
        totals: { spend: 0, requests: 0 },
        daily: [{ date: '2026-11-03', spend: 0, requests: 0, byModel: {} }],
        byModel: [],
        byClient: [],
      });
      expect(executed(analytics).sort()).toEqual([
        'clients',
        'daily',
        'ranking',
      ]);
    });

    it('answers zero totals and zero-filled days when ADAS returns no own rows', async () => {
      analytics.setHandler(
        adas({
          queries: { daily: rows(), ranking: rows(), clients: rows() },
        }),
      );

      await expect(history()).resolves.toMatchObject({
        available: true,
        totals: { spend: 0, requests: 0 },
        daily: [
          { date: '2026-11-01', spend: 0, requests: 0, byModel: {} },
          { date: '2026-11-02', spend: 0, requests: 0, byModel: {} },
          { date: '2026-11-03', spend: 0, requests: 0, byModel: {} },
        ],
        byModel: [],
      });
    });

    it('queries ADAS again for every request', async () => {
      await expect(history()).resolves.toMatchObject({ available: true });
      const first = analytics.requests.length;
      await expect(history()).resolves.toMatchObject({ available: true });

      expect(analytics.requests.length).toBe(first * 2);
    });

    it('never logs the token or row values', async () => {
      await history();

      expect(logged()).not.toContain(TOKEN);
      expect(logged()).not.toContain('gpt-4o');
    });
  });

  describe('unavailable states', () => {
    it.each<[string, QueryKind, FakeResponse, string]>([
      ['daily totals answer 503', 'daily', { status: 503 }, 'unavailable'],
      ['the ranking times out', 'ranking', { hang: true }, 'unavailable'],
      [
        'the per-day query answers 401',
        'dailyModels',
        { status: 401 },
        'forbidden',
      ],
      ['the ranking answers 403', 'ranking', { status: 403 }, 'forbidden'],
      [
        'the ranking exceeds the query budget (422)',
        'ranking',
        { status: 422 },
        'unavailable',
      ],
      ['daily totals answer 400', 'daily', { status: 400 }, 'forbidden'],
      ['the ranking answers 400', 'ranking', { status: 400 }, 'forbidden'],
      [
        'the per-day query answers 400 after the own-rows filter was accepted',
        'dailyModels',
        { status: 400 },
        'unavailable',
      ],
      [
        'the per-day query answers 429',
        'dailyModels',
        { status: 429 },
        'unavailable',
      ],
      [
        'daily totals are malformed',
        'daily',
        rows({ usage_day: 'yesterday', usage_spend: '1', usage_requests: 1 }),
        'unavailable',
      ],
      [
        'the latest request of a day is malformed',
        'daily',
        rows({
          usage_day: '2026-11-03 00:00:00.000',
          usage_spend: '1',
          usage_requests: 1,
          usage_latest_request: '2026-11-02 23:59:59.999',
        }),
        'unavailable',
      ],
    ])(
      'answers %s with %s and no partial data',
      async (_label, kind, response, reason) => {
        analytics.setHandler(adas({ queries: { [kind]: response } }));

        await expect(history()).resolves.toEqual({ available: false, reason });
        expect(logged()).not.toContain(TOKEN);
      },
    );

    it('logs a refused connection as unreachable, not as a 503 ADAS never sent', async () => {
      vi.stubEnv('ANALYTICS_URL', await refusedAnalyticsUrl());
      service = buildService();

      await expect(history()).resolves.toEqual({
        available: false,
        reason: 'unavailable',
      });

      /* `logs` spies on log, debug, warn, error and verbose, in that order. */
      expect(logs[3]).toHaveBeenCalledWith(
        'Usage history (month) unavailable: DIAL Analytics was unreachable',
      );
      /* Whole number only: the refused URL's ephemeral port may contain 503 (45503). */
      expect(logged()).not.toMatch(/\b503\b/);
      expect(logged()).not.toContain('Exception');
    });

    it('logs the raw status of an ADAS 503, not the mapped 502', async () => {
      analytics.setHandler(adas({ queries: { daily: { status: 503 } } }));

      await history();

      expect(logs[3]).toHaveBeenCalledWith(
        'Usage history (month) unavailable: DIAL Analytics answered 503',
      );
      expect(logged()).not.toContain('BadGatewayException');
    });

    it('logs a malformed latest request at error, without the cell value', async () => {
      analytics.setHandler(
        adas({
          queries: {
            daily: rows({
              usage_day: '2026-11-03 00:00:00.000',
              usage_spend: '1',
              usage_requests: 1,
              usage_latest_request: 'not-a-time',
            }),
          },
        }),
      );

      await expect(history()).resolves.toEqual({
        available: false,
        reason: 'unavailable',
      });
      expect(logs[3]).toHaveBeenCalledOnce();
      expect(logged()).not.toContain('not-a-time');
    });

    it('makes one request per query, without retries', async () => {
      analytics.setHandler(adas({ queries: { daily: { status: 503 } } }));

      await history();

      const kinds = executed(analytics);
      expect(kinds.filter((kind) => kind === 'daily')).toHaveLength(1);
      expect(analytics.requests.length).toBeLessThanOrEqual(5);
    });

    it('refuses an ADAS that rejects the own-rows filter and never sends a query without it', async () => {
      const rejected: FakeResponse = { status: 400 };
      analytics.setHandler(
        adas({
          queries: {
            daily: rejected,
            ranking: rejected,
            dailyModels: rejected,
            clients: rejected,
          },
        }),
      );

      await expect(history()).resolves.toEqual({
        available: false,
        reason: 'forbidden',
      });
      const kinds = executed(analytics);
      expect(new Set(kinds).size).toBe(kinds.length);
      for (const filter of executedFilters(analytics)) {
        expect(filter).toContain(OWN_ROWS);
      }
      const warned = JSON.stringify(logs[2].mock.calls);
      expect(warned).toContain('ai-dial-analytics#86');
      expect(warned).toContain('column policy hides `user_hash`');
      expect(logged()).not.toContain(TOKEN);
    });

    it('logs a refused token at warn with a configuration hint', async () => {
      analytics.setHandler(adas({ queries: { daily: { status: 401 } } }));

      await history();

      const warn = logs[2];
      expect(JSON.stringify(warn.mock.calls)).toContain(
        'configuration problem',
      );
    });
  });

  describe('client breakdown', () => {
    it('starts the required queries without waiting for a slow schema discovery', async () => {
      let coreStartedFirst = false;
      const base = adas();
      analytics.setHandler(async (recorded) => {
        if (recorded.path !== '/v1/queries/entities/schema/dial_usage_log') {
          return base(recorded);
        }
        /* Answer discovery only once both required queries have arrived (or give up). */
        for (let waited = 0; waited < 800; waited += 20) {
          const kinds = executed(analytics);
          if (kinds.includes('daily') && kinds.includes('ranking')) {
            coreStartedFirst = true;
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        return SCHEMA_WITH_CLIENT;
      });

      const result = await history();

      expect(coreStartedFirst).toBe(true);
      expect(result).toMatchObject({
        available: true,
        byClient: [
          { client: 'chat', spend: 1, requests: 35 },
          { client: 'claudecode', spend: 0.234568, requests: 7 },
        ],
      });
    });

    it('omits byClient and skips its query when the enrichment field is absent', async () => {
      analytics.setHandler(adas({ schema: SCHEMA_WITHOUT_CLIENT }));

      const result = await history();

      expect(result.available).toBe(true);
      expect('byClient' in result).toBe(false);
      expect(executed(analytics)).not.toContain('clients');
    });

    it('omits byClient when schema discovery fails, keeping the rest', async () => {
      analytics.setHandler(adas({ schema: { status: 500 } }));

      const result = await history();

      expect(result).toMatchObject({
        available: true,
        totals: { requests: 42 },
      });
      expect('byClient' in result).toBe(false);
      expect(logged()).toContain('client breakdown omitted');
    });

    it('omits byClient when the client query fails, keeping the rest', async () => {
      analytics.setHandler(adas({ queries: { clients: { status: 400 } } }));

      const result = await history();

      expect(result).toMatchObject({
        available: true,
        totals: { requests: 42 },
      });
      expect('byClient' in result).toBe(false);
      expect(result.daily?.some((entry) => 'byClient' in entry)).toBe(false);
      expect(executed(analytics)).not.toContain('dailyClients');
      expect(logged()).toContain('client breakdown omitted');
    });

    it('sends the per-day client split after the client split, for the listed client types only', async () => {
      await history();

      const kinds = executed(analytics);
      expect(kinds.indexOf('dailyClients')).toBeGreaterThan(
        kinds.indexOf('clients'),
      );
      const perDay = analytics.requests.find(
        (request) =>
          request.path === '/v1/queries/execute' &&
          queryKind(request.body) === 'dailyClients',
      );
      expect(JSON.stringify(perDay?.body)).toContain(
        '"items":[{"type":"value","value_type":"string","value":"chat"},{"type":"value","value_type":"string","value":"claudecode"}]',
      );
      expect(perDay?.headers.authorization).toBe(`Bearer ${TOKEN}`);
      expect(JSON.stringify(perDay?.body)).toContain(OWN_ROWS);
    });

    it.each([
      ['503', { status: 503 } as FakeResponse],
      ['400', { status: 400 } as FakeResponse],
    ])(
      'omits byClient from the body and every day when the per-day client query answers %s',
      async (_label, response) => {
        analytics.setHandler(adas({ queries: { dailyClients: response } }));

        const result = await history();

        expect(result).toMatchObject({
          available: true,
          totals: { requests: 42 },
        });
        expect('byClient' in result).toBe(false);
        expect(result.daily?.some((entry) => 'byClient' in entry)).toBe(false);
        const warnings = logged();
        expect(warnings).toContain(
          'client breakdown omitted, its per-day query failed',
        );
      },
    );

    it('omits byClient when the per-day client query times out', async () => {
      const base = adas();
      analytics.setHandler(async (recorded) => {
        if (
          recorded.path === '/v1/queries/execute' &&
          queryKind(recorded.body) === 'dailyClients'
        ) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
        }
        return base(recorded);
      });

      const result = await history();

      expect(result.available).toBe(true);
      expect('byClient' in result).toBe(false);
      expect(logged()).toContain(
        'client breakdown omitted, its per-day query failed',
      );
    });

    it('asks the per-day client split for the ten top-ranked client types only, never the enrichment own other', async () => {
      const names = [
        'c-01',
        'c-02',
        'other',
        'c-03',
        'c-04',
        'c-05',
        'c-06',
        'c-07',
        'c-08',
        'c-09',
        'c-10',
        'c-11',
      ];
      analytics.setHandler(
        adas({
          queries: {
            clients: rows(
              ...names.map((client, index) => ({
                usage_client: client,
                usage_spend: String(12 - index),
                usage_spend_rank: 12 - index,
                usage_requests: 1,
              })),
            ),
            dailyClients: rows(),
          },
        }),
      );

      await expect(history()).resolves.toMatchObject({ available: true });

      const perDay = analytics.requests.find(
        (request) =>
          request.path === '/v1/queries/execute' &&
          queryKind(request.body) === 'dailyClients',
      );
      const { filter } = perDay?.body as {
        filter: { args: { args: [unknown, { items: { value: string }[] }] }[] };
      };
      const [, list] = filter.args[filter.args.length - 1].args;
      expect(list.items.map((item) => item.value)).toEqual(
        names.filter((client) => client !== 'other').slice(0, 10),
      );
    });

    it('sends no per-day client query when the client split lists no client', async () => {
      analytics.setHandler(adas({ queries: { clients: rows() } }));

      const result = await history();

      expect(result.byClient).toEqual([]);
      expect(result.daily?.map((entry) => entry.byClient)).toEqual([
        {},
        {},
        {},
      ]);
      expect(executed(analytics)).not.toContain('dailyClients');
    });

    it('answers unavailable for a malformed per-day client row', async () => {
      analytics.setHandler(
        adas({
          queries: {
            dailyClients: rows({
              usage_day: '2026-11-02 00:00:00.000',
              usage_client: 'codex',
              usage_spend: '1',
              usage_requests: 1,
            }),
          },
        }),
      );

      await expect(history()).resolves.toEqual({
        available: false,
        reason: 'unavailable',
      });
    });

    it('answers unavailable for a malformed client split row and sends no per-day client query', async () => {
      analytics.setHandler(
        adas({
          queries: {
            clients: rows({
              usage_client: 42,
              usage_spend: '1',
              usage_spend_rank: 1,
              usage_requests: 1,
            }),
          },
        }),
      );

      await expect(history()).resolves.toEqual({
        available: false,
        reason: 'unavailable',
      });
      expect(executed(analytics)).not.toContain('dailyClients');
    });
  });
});
