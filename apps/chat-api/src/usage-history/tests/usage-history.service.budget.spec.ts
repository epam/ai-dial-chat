import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import { DialAnalyticsClientService } from '../../dial/dial-analytics-client.service';
import { trackAnalyticsCalls } from '../../dial/tests/analytics-call-tracking';
import {
  type FakeAnalyticsServer,
  startFakeAnalytics,
} from '../../dial/tests/fake-analytics.server';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageHistoryService } from '../usage-history.service';
import {
  adas,
  BUDGET,
  BUDGET_INSTANCE,
  executed,
  NOW,
  OWN_ROWS,
  pricedRow,
  queryKind,
  ROOT_NESTED_EXAMPLE,
  ROOT_QUERIES,
  rows,
  SCHEMA_WITH_ASSIGNMENT,
  SCHEMA_WITH_BUDGET,
  SCHEMA_WITH_CLIENT,
  SCHEMA_WITH_ROOT,
  TOKEN,
  TOKEN_COLUMNS,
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

  describe('budget scope', () => {
    const budgetHistory = () =>
      service.getUsageHistory(TOKEN, UsageHistoryPeriod.Month, BUDGET);

    const filters = (): string[] =>
      analytics.requests
        .filter((request) => request.path === '/v1/queries/execute')
        .map((request) =>
          JSON.stringify((request.body as { filter: unknown }).filter),
        );

    const selects = (): string[] =>
      analytics.requests
        .filter((request) => request.path === '/v1/queries/execute')
        .map((request) =>
          JSON.stringify((request.body as { select: unknown }).select),
        );

    it('narrows every query to the paid model calls of the budget and echoes it', async () => {
      analytics.setHandler(adas({ schema: SCHEMA_WITH_BUDGET }));

      await expect(budgetHistory()).resolves.toMatchObject({
        available: true,
        budget: BUDGET,
        totals: { spend: 1.234568, requests: 42 },
        byClient: [
          { client: 'chat', spend: 1, requests: 35 },
          { client: 'claudecode', spend: 0.234568, requests: 7 },
        ],
      });
      expect(executed(analytics).sort()).toEqual(
        ['clients', 'daily', 'dailyClients', 'dailyModels', 'ranking'].sort(),
      );
      for (const filter of filters()) {
        expect(filter).toContain(
          '{"op":"eq","args":[{"type":"field","name":"budget_cost_object"},{"type":"value","value_type":"string","value":"engineering"}]}',
        );
        expect(filter).toContain(
          '{"op":"eq","args":[{"type":"field","name":"budget_policy"},{"type":"value","value_type":"string","value":"policies/company/pro"}]}',
        );
        expect(filter).toContain(
          '{"op":"eq","args":[{"type":"field","name":"budget_outcome"},{"type":"value","value_type":"string","value":"paid"}]}',
        );
        expect(filter).not.toContain(pricedRow('deployment_price'));
        expect(filter).not.toContain('parent_deployment');
        expect(filter).toContain(OWN_ROWS);
      }
      for (const select of selects()) {
        expect(select).toContain('"name":"deployment_price"');
        expect(select).not.toContain('total_price');
      }
    });

    it('answers budget_unsupported and runs no query without the budget columns', async () => {
      analytics.setHandler(adas({ schema: SCHEMA_WITH_CLIENT }));

      await expect(budgetHistory()).resolves.toEqual({
        available: false,
        reason: 'budget_unsupported',
      });
      expect(executed(analytics)).toEqual([]);
      expect(logged()).toContain('no budget columns');
      expect(logged()).toContain('`sensitive` clearance');
    });

    describe('named by its instance id', () => {
      const instanceHistory = () =>
        service.getUsageHistory(
          TOKEN,
          UsageHistoryPeriod.Month,
          BUDGET_INSTANCE,
        );
      const warnings = (): string[] =>
        logs[2].mock.calls.map(([line]: unknown[]) => String(line));

      it('narrows every query to the instance and echoes only the id', async () => {
        analytics.setHandler(adas({ schema: SCHEMA_WITH_ASSIGNMENT }));

        const result = await instanceHistory();

        expect(result.available).toBe(true);
        expect(result.budget).toEqual({
          budget: 'engineering/alice',
          breakdown: 'model',
        });
        expect(filters().length).toBeGreaterThan(0);
        for (const filter of filters()) {
          expect(filter).toContain(
            '{"op":"eq","args":[{"type":"field","name":"budget_assignment"},{"type":"value","value_type":"string","value":"engineering/alice"}]}',
          );
          expect(filter).toContain(OWN_ROWS);
          expect(filter).not.toContain('budget_cost_object');
        }
      });

      it('answers budget_unsupported, names the column and runs no query when the log hides the assignment and there is no rollup', async () => {
        analytics.setHandler(adas({ schema: SCHEMA_WITH_BUDGET }));

        await expect(instanceHistory()).resolves.toEqual({
          available: false,
          reason: 'budget_unsupported',
        });
        expect(executed(analytics)).toEqual([]);
        expect(warnings()).toHaveLength(1);
        expect(warnings()[0]).toContain('Usage history (month)');
        expect(warnings()[0]).toContain('does not list budget_assignment;');
        expect(warnings()[0]).toContain('`*` grant on dial_usage_log');
        expect(logged()).not.toContain('engineering/alice');

        await expect(budgetHistory()).resolves.toMatchObject({
          available: true,
          budget: BUDGET,
        });
      });

      it('does not need the cost object column', async () => {
        const { fields } = SCHEMA_WITH_ASSIGNMENT.body as {
          fields: { name: string }[];
        };
        analytics.setHandler(
          adas({
            schema: {
              status: 200,
              body: {
                fields: fields.filter(
                  ({ name }) => name !== 'budget_cost_object',
                ),
              },
            },
          }),
        );

        await expect(instanceHistory()).resolves.toMatchObject({
          available: true,
        });
      });
    });

    it.each([
      [403, 'forbidden'],
      [404, 'forbidden'],
      [502, 'unavailable'],
    ])(
      'answers %s schema reads with %s and runs no query',
      async (status, reason) => {
        analytics.setHandler(adas({ schema: { status } }));

        await expect(budgetHistory()).resolves.toEqual({
          available: false,
          reason,
        });
        expect(executed(analytics)).toEqual([]);
      },
    );

    it('echoes the model breakdown when ANALYTICS_BUDGET_BREAKDOWN is unset', async () => {
      analytics.setHandler(adas({ schema: SCHEMA_WITH_BUDGET }));

      await expect(budgetHistory()).resolves.toMatchObject({
        available: true,
        budget: { ...BUDGET, breakdown: 'model' },
      });
      for (const request of analytics.requests) {
        expect(JSON.stringify(request.body ?? null)).not.toContain(
          'root_deployment',
        );
      }
    });

    it('does not echo a budget for the user scope', async () => {
      analytics.setHandler(adas({ schema: SCHEMA_WITH_BUDGET }));

      const result = await history();

      expect(result.available).toBe(true);
      expect('budget' in result).toBe(false);
      for (const filter of filters()) {
        expect(filter).toContain('parent_deployment');
        expect(filter).not.toContain('budget_');
      }
    });
  });

  describe('budget breakdown modes', () => {
    const useMode = (mode: string) => {
      vi.stubEnv('ANALYTICS_BUDGET_BREAKDOWN', mode);
      service = buildService();
    };

    const budgetHistory = () =>
      service.getUsageHistory(TOKEN, UsageHistoryPeriod.Month, BUDGET);

    const bodies = (): string[] =>
      analytics.requests
        .filter((request) => request.path === '/v1/queries/execute')
        .map((request) => JSON.stringify(request.body));

    /* `logs` spies on log, debug, warn, error and verbose, in that order. */
    const warnSpy = () => logs[2];
    const errorSpy = () => logs[3];

    it('groups a budget by the root the user called in root mode', async () => {
      useMode('root');
      analytics.setHandler(
        adas({ schema: SCHEMA_WITH_ROOT, queries: ROOT_QUERIES }),
      );

      await expect(budgetHistory()).resolves.toEqual({
        available: true,
        period: {
          name: 'month',
          from: '2026-11-01T00:00:00.000Z',
          to: '2026-11-03T10:00:00.000Z',
        },
        latestRequestAt: '2026-11-03T09:41:05.000Z',
        budget: { ...BUDGET, breakdown: 'root' },
        currency: 'USD',
        totals: { spend: 1.234568, requests: 42 },
        daily: [
          { date: '2026-11-01', spend: 0, requests: 0, byModel: {} },
          {
            date: '2026-11-02',
            spend: 1,
            requests: 30,
            byModel: { 'pro-tier': 0.9, 'my-app': 0.1 },
          },
          {
            date: '2026-11-03',
            spend: 0.234568,
            requests: 12,
            byModel: { 'pro-tier': 0.2, unattributed: 0.034568 },
          },
        ],
        byModel: [
          { deployment: 'pro-tier', spend: 1.1, requests: 37 },
          { deployment: 'my-app', spend: 0.1, requests: 3 },
          { deployment: 'unattributed', spend: 0.034568, requests: 2 },
        ],
      });
      expect(executed(analytics).sort()).toEqual(
        ['daily', 'dailyModels', 'ranking', 'unattributed'].sort(),
      );
      for (const body of bodies()) {
        expect(body).toContain(OWN_ROWS);
      }
      expect(logged()).not.toContain(TOKEN);
    });

    it.each(['model', 'root', 'root_nested'])(
      'keeps the whole history on root spans in %s mode',
      async (mode) => {
        useMode(mode);
        analytics.setHandler(adas({ schema: SCHEMA_WITH_ROOT }));

        const result = await history();

        expect(result.available).toBe(true);
        expect('budget' in result).toBe(false);
        expect(result.byModel?.some((entry) => 'servedBy' in entry)).toBe(
          false,
        );
        for (const body of bodies()) {
          expect(body).toContain('parent_deployment');
          expect(body).not.toContain('root_deployment');
        }
      },
    );

    it('sends no query naming root_deployment for a budget in model mode', async () => {
      useMode('model');
      analytics.setHandler(adas({ schema: SCHEMA_WITH_ROOT }));

      await expect(budgetHistory()).resolves.toMatchObject({
        available: true,
        budget: { breakdown: 'model' },
      });
      for (const body of bodies()) {
        expect(body).not.toContain('root_deployment');
      }
    });

    it.each(['root', 'root_nested'])(
      'answers unavailable with one warning and no query when the schema lacks root_deployment in %s mode',
      async (mode) => {
        useMode(mode);
        analytics.setHandler(adas({ schema: SCHEMA_WITH_BUDGET }));

        await expect(budgetHistory()).resolves.toEqual({
          available: false,
          reason: 'unavailable',
        });
        expect(executed(analytics)).toEqual([]);
        expect(warnSpy()).toHaveBeenCalledOnce();
        const warning = JSON.stringify(warnSpy().mock.calls);
        expect(warning).toContain('root_deployment');
        expect(warning).toContain('ADAS 0.24');
        expect(warning).toContain(`ANALYTICS_BUDGET_BREAKDOWN=${mode}`);
        expect(errorSpy()).not.toHaveBeenCalled();
        expect(logged()).not.toContain(TOKEN);
      },
    );

    it('reports missing budget columns before the root column', async () => {
      useMode('root');
      analytics.setHandler(adas({ schema: SCHEMA_WITH_CLIENT }));

      await expect(budgetHistory()).resolves.toEqual({
        available: false,
        reason: 'budget_unsupported',
      });
      expect(executed(analytics)).toEqual([]);
    });

    it.each([
      [403, 'forbidden'],
      [404, 'forbidden'],
      [502, 'unavailable'],
    ])(
      'answers a %i schema read with %s in root mode and runs no query',
      async (status, reason) => {
        useMode('root');
        analytics.setHandler(adas({ schema: { status } }));

        await expect(budgetHistory()).resolves.toEqual({
          available: false,
          reason,
        });
        expect(executed(analytics)).toEqual([]);
      },
    );

    it('keeps the whole history available without the root column in root mode', async () => {
      useMode('root');
      analytics.setHandler(adas({ schema: SCHEMA_WITH_BUDGET }));

      await expect(history()).resolves.toMatchObject({
        available: true,
        totals: { spend: 1.234568, requests: 42 },
      });
    });

    it('skips the query for rows without a root when every ranked row has one', async () => {
      useMode('root');
      analytics.setHandler(
        adas({
          schema: SCHEMA_WITH_ROOT,
          queries: {
            ...ROOT_QUERIES,
            ranking: rows(
              {
                root_deployment: 'pro-tier',
                usage_spend: '1.2',
                usage_spend_rank: 1.2,
                usage_requests: 39,
              },
              {
                root_deployment: 'my-app',
                usage_spend: '0.034568',
                usage_spend_rank: 0.034568,
                usage_requests: 3,
              },
            ),
            dailyModels: rows(),
          },
        }),
      );

      const result = await budgetHistory();

      expect(executed(analytics)).not.toContain('unattributed');
      expect(result.byModel?.map((entry) => entry.deployment)).toEqual([
        'pro-tier',
        'my-app',
      ]);
    });

    it('reads the rows without a root when the ranking fills its page', async () => {
      useMode('root');
      const fullPage = Array.from({ length: 1000 }, (_, index) => ({
        root_deployment: `root-${String(index).padStart(4, '0')}`,
        usage_spend: '0.000001',
        usage_spend_rank: 0.000001,
        usage_requests: 1,
      }));
      analytics.setHandler(
        adas({
          schema: SCHEMA_WITH_ROOT,
          queries: {
            ...ROOT_QUERIES,
            ranking: rows(...fullPage),
            dailyModels: rows(),
          },
        }),
      );

      const result = await budgetHistory();

      expect(executed(analytics)).toContain('unattributed');
      expect(result.byModel?.at(-1)).toEqual({
        deployment: 'unattributed',
        spend: 0.034568,
        requests: 2,
      });
    });

    it('lists the models behind each named root in root_nested mode', async () => {
      useMode('root_nested');
      analytics.setHandler(
        adas({ schema: SCHEMA_WITH_ROOT, queries: ROOT_QUERIES }),
      );

      await expect(budgetHistory()).resolves.toEqual(ROOT_NESTED_EXAMPLE);
      for (const body of bodies()) {
        expect(body).toContain(OWN_ROWS);
      }
    });

    it.each(['root', 'root_nested'] as const)(
      'sends the per-day client split of %s mode exactly as in model mode',
      async (mode) => {
        const dailyClientsBody = (): string =>
          JSON.stringify(
            analytics.requests.find(
              (request) =>
                request.path === '/v1/queries/execute' &&
                queryKind(request.body) === 'dailyClients',
            )?.body,
          );
        analytics.setHandler(adas({ schema: SCHEMA_WITH_BUDGET }));
        await budgetHistory();
        const modelBody = dailyClientsBody();
        analytics.requests.length = 0;

        useMode(mode);
        analytics.setHandler(
          adas({
            schema: withTokenColumns(SCHEMA_WITH_ROOT, [
              'usage_client_identity.client_type',
            ]),
            queries: ROOT_QUERIES,
          }),
        );
        const body = await budgetHistory();

        expect(dailyClientsBody()).toBe(modelBody);
        expect(modelBody).not.toContain('root_deployment');
        expect(body.daily?.[2].byClient).toEqual({
          chat: 0.1,
          claudecode: 0.134568,
        });
      },
    );

    it('makes at most ten calls in four steps in root_nested mode on the log path', async () => {
      useMode('root_nested');
      analytics.setHandler(
        adas({
          schema: withTokenColumns(SCHEMA_WITH_ROOT, [
            'usage_client_identity.client_type',
            ...TOKEN_COLUMNS,
          ]),
          queries: ROOT_QUERIES,
        }),
      );

      await budgetHistory();

      expect(analytics.requests).toHaveLength(10);
      expect(analytics.requests.slice(0, 2).map((r) => r.path)).toEqual([
        '/v1/queries/entities/schema/user_usage_hourly',
        '/v1/queries/entities/schema/dial_usage_log',
      ]);
      const order = executed(analytics);
      const lastOfStep2 = Math.max(
        order.indexOf('daily'),
        order.indexOf('ranking'),
      );
      for (const kind of ['dailyModels', 'unattributed', 'servedBy'] as const) {
        expect(order.indexOf(kind)).toBeGreaterThan(lastOfStep2);
      }
      expect(order.indexOf('dailyClients')).toBeGreaterThan(
        order.indexOf('clients'),
      );
      expect(order).toContain('tokens');
    });

    it('makes at most nine calls in four steps in root mode on the log path', async () => {
      useMode('root');
      analytics.setHandler(
        adas({
          schema: withTokenColumns(SCHEMA_WITH_ROOT, [
            'usage_client_identity.client_type',
            ...TOKEN_COLUMNS,
          ]),
          queries: ROOT_QUERIES,
        }),
      );

      await budgetHistory();

      expect(analytics.requests).toHaveLength(9);
      const order = executed(analytics);
      const lastOfStep2 = Math.max(
        order.indexOf('daily'),
        order.indexOf('ranking'),
      );
      for (const kind of ['dailyModels', 'unattributed'] as const) {
        expect(order.indexOf(kind)).toBeGreaterThan(lastOfStep2);
      }
      expect(order).toEqual(
        expect.arrayContaining(['clients', 'dailyClients', 'tokens']),
      );
    });

    it.each([503, 400])(
      'answers unavailable at error and returns no partial byModel when the served-by query answers %i',
      async (status) => {
        useMode('root_nested');
        analytics.setHandler(
          adas({
            schema: SCHEMA_WITH_ROOT,
            queries: { ...ROOT_QUERIES, servedBy: { status } },
          }),
        );

        await expect(budgetHistory()).resolves.toEqual({
          available: false,
          reason: 'unavailable',
        });
        expect(errorSpy()).toHaveBeenCalled();
      },
    );

    it('answers forbidden when the served-by query is refused', async () => {
      useMode('root_nested');
      analytics.setHandler(
        adas({
          schema: SCHEMA_WITH_ROOT,
          queries: { ...ROOT_QUERIES, servedBy: { status: 403 } },
        }),
      );

      await expect(budgetHistory()).resolves.toEqual({
        available: false,
        reason: 'forbidden',
      });
    });

    it('skips the served-by and per-day split when no root is listed by name', async () => {
      useMode('root_nested');
      analytics.setHandler(
        adas({
          schema: SCHEMA_WITH_ROOT,
          queries: {
            ...ROOT_QUERIES,
            ranking: rows({
              root_deployment: null,
              usage_spend: '1.234568',
              usage_spend_rank: 1.234568,
              usage_requests: 42,
            }),
          },
        }),
      );

      await budgetHistory();

      expect(executed(analytics)).not.toContain('servedBy');
      expect(executed(analytics)).not.toContain('dailyModels');
      expect(executed(analytics)).toContain('unattributed');
    });

    it.each([
      [403, 'forbidden'],
      [404, 'forbidden'],
      [502, 'unavailable'],
    ])(
      'answers a %i schema read with %s in root_nested mode and runs no query',
      async (status, reason) => {
        useMode('root_nested');
        analytics.setHandler(adas({ schema: { status } }));

        await expect(budgetHistory()).resolves.toEqual({
          available: false,
          reason,
        });
        expect(executed(analytics)).toEqual([]);
      },
    );

    it('answers unavailable at error when the query for rows without a root fails', async () => {
      useMode('root');
      analytics.setHandler(
        adas({
          schema: SCHEMA_WITH_ROOT,
          queries: { ...ROOT_QUERIES, unattributed: { status: 400 } },
        }),
      );

      await expect(budgetHistory()).resolves.toEqual({
        available: false,
        reason: 'unavailable',
      });
      expect(errorSpy()).toHaveBeenCalled();
    });
  });
});
