import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import { DialAnalyticsClientService } from '../../dial/dial-analytics-client.service';
import {
  type FakeAnalyticsServer,
  type FakeResponse,
  type RecordedRequest,
  startFakeAnalytics,
} from '../../dial/tests/fake-analytics.server';
import type { UserUsageHistoryResponseDto } from '../dto/user-usage-history-response.dto';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageHistoryService } from '../usage-history.service';

const TOKEN = 'session-token-for-history';
const NOW = new Date('2026-11-03T10:00:00.000Z');

type QueryKind =
  | 'daily'
  | 'ranking'
  | 'dailyModels'
  | 'unattributed'
  | 'servedBy'
  | 'clients'
  | 'tokens';

/*
 * Tells the fixed query documents apart by their grouping; the per-day query
 * without a root groups like the daily totals and filters on the root.
 */
const queryKind = (body: unknown): QueryKind => {
  const { group_by, filter } = body as { group_by: string[]; filter: unknown };
  const groupBy = group_by.join(',');
  switch (groupBy) {
    case 'usage_day':
      return JSON.stringify(filter).includes('root_deployment')
        ? 'unattributed'
        : 'daily';
    case 'deployment':
    case 'root_deployment':
      return 'ranking';
    case 'usage_day,deployment':
    case 'usage_day,root_deployment':
      return 'dailyModels';
    case 'root_deployment,deployment':
      return 'servedBy';
    case 'usage_client':
      return 'clients';
    case '':
      return 'tokens';
    default:
      throw new Error(`unexpected query ${groupBy}`);
  }
};

const rows = (...values: object[]): FakeResponse => ({
  status: 200,
  body: { rows: values, totalCount: null },
});

const SCHEMA_WITH_CLIENT: FakeResponse = {
  status: 200,
  body: {
    entity: 'dial_usage_log',
    fields: [
      { name: 'deployment' },
      { name: 'usage_client_identity.client_type' },
    ],
  },
};

const SCHEMA_WITH_BUDGET: FakeResponse = {
  status: 200,
  body: {
    entity: 'dial_usage_log',
    fields: [
      { name: 'deployment' },
      { name: 'usage_client_identity.client_type' },
      { name: 'budget_cost_object' },
      { name: 'budget_policy' },
      { name: 'budget_outcome' },
    ],
  },
};

const BUDGET = { costObject: 'engineering', policy: 'policies/company/pro' };

const SCHEMA_WITH_ROOT: FakeResponse = {
  status: 200,
  body: {
    entity: 'dial_usage_log',
    fields: [
      { name: 'deployment' },
      { name: 'root_deployment' },
      { name: 'budget_cost_object' },
      { name: 'budget_policy' },
      { name: 'budget_outcome' },
    ],
  },
};

const SCHEMA_WITHOUT_CLIENT: FakeResponse = {
  status: 200,
  body: { entity: 'dial_usage_log', fields: [{ name: 'deployment' }] },
};

const TOKEN_COLUMNS = [
  'prompt_tokens',
  'cached_prompt_tokens',
  'cache_creation_tokens',
  'event_kind',
  'deployment_price',
];

/* A schema response that also lists the given token columns (all five by default). */
const withTokenColumns = (
  schema: FakeResponse,
  columns: readonly string[] = TOKEN_COLUMNS,
): FakeResponse => ({
  status: 200,
  body: {
    entity: 'dial_usage_log',
    fields: [
      ...(schema.body as { fields: object[] }).fields,
      ...columns.map((name) => ({ name })),
    ],
  },
});

/* The spec's example month: gpt-4o and my-app, used on the 2nd and the 3rd. */
const EXAMPLE_QUERIES: Record<QueryKind, FakeResponse> = {
  daily: rows(
    {
      usage_day: '2026-11-02 00:00:00.000',
      usage_spend: '1.000000000000',
      usage_requests: 30,
      usage_latest_request: '2026-11-02 21:14:03.118',
    },
    {
      usage_day: '2026-11-03 00:00:00.000',
      usage_spend: '0.2345675',
      usage_requests: 12,
      usage_latest_request: '2026-11-03 09:52:17.204',
    },
  ),
  ranking: rows(
    {
      deployment: 'gpt-4o',
      usage_spend: '1.1345675',
      usage_spend_rank: 1.1345675,
      usage_requests: 39,
    },
    {
      deployment: 'my-app',
      usage_spend: '0.1',
      usage_spend_rank: 0.1,
      usage_requests: 3,
    },
  ),
  dailyModels: rows(
    {
      usage_day: '2026-11-02 00:00:00.000',
      deployment: 'gpt-4o',
      usage_spend: '0.9',
      usage_requests: 27,
    },
    {
      usage_day: '2026-11-02 00:00:00.000',
      deployment: 'my-app',
      usage_spend: '0.1',
      usage_requests: 3,
    },
    {
      usage_day: '2026-11-03 00:00:00.000',
      deployment: 'gpt-4o',
      usage_spend: '0.2345675',
      usage_requests: 12,
    },
  ),
  unattributed: rows(),
  servedBy: rows(),
  tokens: rows({
    usage_prompt_tokens: 182400,
    usage_cached_tokens: 121600,
    usage_cache_creation_tokens: 9800,
  }),
  clients: rows(
    {
      usage_client: 'chat',
      usage_spend: '1',
      usage_spend_rank: 1,
      usage_requests: 35,
    },
    {
      usage_client: 'claudecode',
      usage_spend: '0.2345675',
      usage_spend_rank: 0.2345675,
      usage_requests: 7,
    },
  ),
};

/*
 * The spec's root_nested example month, as a root breakdown sees it: alias
 * pro-tier and application my-app, and two calls without a root on the 3rd.
 */
const ROOT_QUERIES: Partial<Record<QueryKind, FakeResponse>> = {
  daily: rows(
    {
      usage_day: '2026-11-02 00:00:00.000',
      usage_spend: '1.0',
      usage_requests: 30,
      usage_latest_request: '2026-11-02 17:30:00.000',
    },
    {
      usage_day: '2026-11-03 00:00:00.000',
      usage_spend: '0.234568',
      usage_requests: 12,
      usage_latest_request: '2026-11-03 09:41:05.000',
    },
  ),
  ranking: rows(
    {
      root_deployment: 'pro-tier',
      usage_spend: '1.1',
      usage_spend_rank: 1.1,
      usage_requests: 37,
    },
    {
      root_deployment: 'my-app',
      usage_spend: '0.1',
      usage_spend_rank: 0.1,
      usage_requests: 3,
    },
    {
      root_deployment: null,
      usage_spend: '0.034568',
      usage_spend_rank: 0.034568,
      usage_requests: 2,
    },
  ),
  dailyModels: rows(
    {
      usage_day: '2026-11-02 00:00:00.000',
      root_deployment: 'pro-tier',
      usage_spend: '0.9',
      usage_requests: 27,
    },
    {
      usage_day: '2026-11-02 00:00:00.000',
      root_deployment: 'my-app',
      usage_spend: '0.1',
      usage_requests: 3,
    },
    {
      usage_day: '2026-11-03 00:00:00.000',
      root_deployment: 'pro-tier',
      usage_spend: '0.2',
      usage_requests: 10,
    },
  ),
  unattributed: rows({
    usage_day: '2026-11-03 00:00:00.000',
    usage_spend: '0.034568',
    usage_requests: 2,
  }),
  servedBy: rows(
    {
      root_deployment: 'pro-tier',
      deployment: 'gpt-4o',
      usage_spend: '0.8',
      usage_spend_rank: 0.8,
      usage_requests: 30,
    },
    {
      root_deployment: 'pro-tier',
      deployment: 'gpt-4o-mini',
      usage_spend: '0.3',
      usage_spend_rank: 0.3,
      usage_requests: 7,
    },
    {
      root_deployment: 'my-app',
      deployment: 'gpt-4o',
      usage_spend: '0.1',
      usage_spend_rank: 0.1,
      usage_requests: 3,
    },
  ),
};

/* The spec's root_nested example body for a caller without the client enrichment. */
const ROOT_NESTED_EXAMPLE = {
  available: true,
  period: {
    name: 'month',
    from: '2026-11-01T00:00:00.000Z',
    to: '2026-11-03T10:00:00.000Z',
  },
  latestRequestAt: '2026-11-03T09:41:05.000Z',
  budget: {
    costObject: 'engineering',
    policy: 'policies/company/pro',
    breakdown: 'root_nested',
  },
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
    {
      deployment: 'pro-tier',
      spend: 1.1,
      requests: 37,
      servedBy: [
        { deployment: 'gpt-4o', spend: 0.8, requests: 30 },
        { deployment: 'gpt-4o-mini', spend: 0.3, requests: 7 },
      ],
    },
    {
      deployment: 'my-app',
      spend: 0.1,
      requests: 3,
      servedBy: [{ deployment: 'gpt-4o', spend: 0.1, requests: 3 }],
    },
    { deployment: 'unattributed', spend: 0.034568, requests: 2 },
  ],
};

interface AdasScript {
  schema?: FakeResponse;
  queries?: Partial<Record<QueryKind, FakeResponse>>;
}

const adas =
  ({ schema = SCHEMA_WITH_CLIENT, queries = {} }: AdasScript = {}) =>
  (request: RecordedRequest): FakeResponse => {
    if (request.path === '/v1/queries/entities/schema/dial_usage_log')
      return schema;
    if (request.path === '/v1/queries/execute') {
      const kind = queryKind(request.body);
      return queries[kind] ?? EXAMPLE_QUERIES[kind];
    }
    return { status: 404 };
  };

const executed = (server: FakeAnalyticsServer): QueryKind[] =>
  server.requests
    .filter((request) => request.path === '/v1/queries/execute')
    .map((request) => queryKind(request.body));

/* The own-rows caller value every query filter must carry. */
const OWN_ROWS =
  '{"op":"eq","args":[{"type":"field","name":"user_hash"},{"type":"param","name":"caller.user_hash"}]}';

/* The priced-row conjunct on the price column a query sums. */
const pricedRow = (column: string): string =>
  `{"op":"ne","args":[{"type":"field","name":"${column}"},{"type":"value","value_type":"null","value":null}]}`;

/*
 * Rows ADAS holds for a window in which every counted call failed: DIAL Core
 * logs them without a price (ai-dial-core#2320), so each sum is null.
 */
const UNPRICED_ROWS: Partial<Record<QueryKind, FakeResponse>> = {
  daily: rows({
    usage_day: '2026-11-02 00:00:00.000',
    usage_spend: null,
    usage_requests: 2,
    usage_latest_request: '2026-11-02 08:15:00.000',
  }),
  ranking: rows({
    deployment: 'gpt-4o',
    usage_spend: null,
    usage_spend_rank: null,
    usage_requests: 2,
  }),
  dailyModels: rows({
    usage_day: '2026-11-02 00:00:00.000',
    deployment: 'gpt-4o',
    usage_spend: null,
    usage_requests: 2,
  }),
  clients: rows({
    usage_client: 'chat',
    usage_spend: null,
    usage_spend_rank: null,
    usage_requests: 2,
  }),
};

/*
 * ADAS over those rows: a query whose filter carries the priced-row conjunct
 * on `column` matches none of them; one without it gets them all.
 */
const unpricedAdas =
  (schema: FakeResponse, column: string) =>
  (request: RecordedRequest): FakeResponse => {
    if (request.path === '/v1/queries/entities/schema/dial_usage_log')
      return schema;
    if (request.path === '/v1/queries/execute') {
      const { filter } = request.body as { filter: unknown };
      if (JSON.stringify(filter).includes(pricedRow(column))) return rows();
      return UNPRICED_ROWS[queryKind(request.body)] ?? rows();
    }
    return { status: 404 };
  };

const executedFilters = (server: FakeAnalyticsServer): string[] =>
  server.requests
    .filter((request) => request.path === '/v1/queries/execute')
    .map((request) =>
      JSON.stringify((request.body as { filter: unknown }).filter),
    );

describe('UsageHistoryService', () => {
  let analytics: FakeAnalyticsServer;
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
    vi.restoreAllMocks();
    await analytics.close();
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
        ['clients', 'daily', 'dailyModels', 'ranking'].sort(),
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
          { date: '2026-11-01', spend: 0, requests: 0, byModel: {} },
          {
            date: '2026-11-02',
            spend: 1,
            requests: 30,
            byModel: { 'gpt-4o': 0.9, 'my-app': 0.1 },
          },
          {
            date: '2026-11-03',
            spend: 0.234568,
            requests: 12,
            byModel: { 'gpt-4o': 0.234568 },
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

      expect(analytics.requests).toHaveLength(5);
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
        expect(filter).toContain(pricedRow('total_price'));
        expect(filter).toContain(
          `"value":"${Date.parse('2026-11-01T00:00:00.000Z')}"`,
        );
        expect(filter).toContain(`"value":"${NOW.getTime()}"`);
        expect(filter).toContain(OWN_ROWS);
      }
      expect(
        new Set(analytics.requests.map((r) => `${r.method} ${r.path}`)).size,
      ).toBe(2);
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
      expect(logged()).toContain('client breakdown omitted');
    });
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
        ['clients', 'daily', 'dailyModels', 'ranking'].sort(),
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
        expect(filter).toContain(pricedRow('deployment_price'));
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

    it('makes at most eight calls in three steps in root_nested mode', async () => {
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

      expect(analytics.requests).toHaveLength(8);
      expect(analytics.requests[0].path).toBe(
        '/v1/queries/entities/schema/dial_usage_log',
      );
      const order = executed(analytics);
      const lastOfStep2 = Math.max(
        order.indexOf('daily'),
        order.indexOf('ranking'),
      );
      for (const kind of ['dailyModels', 'unattributed', 'servedBy'] as const) {
        expect(order.indexOf(kind)).toBeGreaterThan(lastOfStep2);
      }
      expect(order).toContain('clients');
      expect(order).toContain('tokens');
    });

    it('makes at most seven calls in three steps in root mode', async () => {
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

      expect(analytics.requests).toHaveLength(7);
      const order = executed(analytics);
      const lastOfStep2 = Math.max(
        order.indexOf('daily'),
        order.indexOf('ranking'),
      );
      for (const kind of ['dailyModels', 'unattributed'] as const) {
        expect(order.indexOf(kind)).toBeGreaterThan(lastOfStep2);
      }
      expect(order).toEqual(expect.arrayContaining(['clients', 'tokens']));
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
      daily: [
        { date: '2026-11-01', spend: 0, requests: 0, byModel: {} },
        { date: '2026-11-02', spend: 0, requests: 0, byModel: {} },
        { date: '2026-11-03', spend: 0, requests: 0, byModel: {} },
      ],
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

    it('makes exactly six calls in three steps for a whole history', async () => {
      analytics.setHandler(
        adas({ schema: withTokenColumns(SCHEMA_WITH_CLIENT) }),
      );

      await history();

      expect(analytics.requests).toHaveLength(6);
      expect(analytics.requests[0].path).toBe(
        '/v1/queries/entities/schema/dial_usage_log',
      );
      const order = executed(analytics);
      expect(order.indexOf('dailyModels')).toBeGreaterThan(
        Math.max(order.indexOf('daily'), order.indexOf('ranking')),
      );
      expect(order.sort()).toEqual(
        ['clients', 'daily', 'dailyModels', 'ranking', 'tokens'].sort(),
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
      expect(analytics.requests).toHaveLength(5);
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
