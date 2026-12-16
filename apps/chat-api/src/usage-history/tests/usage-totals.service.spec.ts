import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import { DialAnalyticsClientService } from '../../dial/dial-analytics-client.service';
import { trackAnalyticsCalls } from '../../dial/tests/analytics-call-tracking';
import {
  type FakeAnalyticsServer,
  type FakeHandler,
  type FakeResponse,
  type RecordedRequest,
  refusedAnalyticsUrl,
  startFakeAnalytics,
} from '../../dial/tests/fake-analytics.server';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageTotalsService } from '../usage-totals.service';

const TOKEN = 'session-token-for-totals';
const NOW = new Date('2026-10-20T14:05:09.120Z');
const SCHEMA_PATH = '/v1/queries/entities/schema/dial_usage_log';
const HOURLY_SCHEMA_PATH = '/v1/queries/entities/schema/user_usage_hourly';
const QUERY_PATH = '/v1/queries/execute';

const OWN_ROWS =
  '{"op":"eq","args":[{"type":"field","name":"user_hash"},{"type":"param","name":"caller.user_hash"}]}';
const PAID =
  '{"op":"eq","args":[{"type":"field","name":"budget_outcome"},{"type":"value","value_type":"string","value":"paid"}]}';

/* The priced-row conjunct: a paid row counts only with a `deployment_price`. */
const PRICED =
  '{"op":"ne","args":[{"type":"field","name":"deployment_price"},{"type":"value","value_type":"null","value":null}]}';

/* The same conjunct on the rollup: a paid row counts only with a `spend`. */
const HAS_SPEND =
  '{"op":"ne","args":[{"type":"field","name":"spend"},{"type":"value","value_type":"null","value":null}]}';

type Window = 'current' | 'previous';

const SCHEMA_WITH_BUDGETS: FakeResponse = {
  status: 200,
  body: {
    fields: [
      { name: 'deployment' },
      { name: 'budget_cost_object' },
      { name: 'budget_policy' },
      { name: 'budget_outcome' },
      { name: 'deployment_price' },
    ],
  },
};

const schemaOf = (names: readonly string[]): FakeResponse => ({
  status: 200,
  body: { fields: names.map((name) => ({ name })) },
});

const totalsRow = (spend: unknown, requests: unknown): FakeResponse => ({
  status: 200,
  body: { rows: [{ usage_spend: spend, usage_requests: requests }] },
});

const EXAMPLE: Record<Window, FakeResponse> = {
  current: totalsRow('318.000000000000', 412),
  previous: totalsRow('265.000000000000', 377),
};

/*
 * Tells the two documents apart: only the current window ends at the request
 * instant (the faked clock); the previous one ends at or before its start.
 */
const windowOf = (body: unknown): Window =>
  JSON.stringify(body).includes(`"value":"${Date.now()}"`)
    ? 'current'
    : 'previous';

/* The rollup columns of the totals, and the rest of the rollup's schema. */
const HOURLY_SCHEMA: FakeResponse = {
  status: 200,
  body: {
    fields: [
      'user_hash',
      'hour',
      'root_deployment',
      'deployment',
      'client_type',
      'budget_cost_object',
      'budget_policy',
      'budget_outcome',
      'spend',
      'requests',
      'calls',
    ].map((name) => ({ name })),
  },
};

/* No rollup: ADAS has no `user_usage_hourly` for the caller. */
const NO_ROLLUP: FakeResponse = { status: 404 };

interface AdasScript {
  /* The rollup schema read; without the rollup by default (the log path). */
  hourlySchema?: FakeResponse;
  schema?: FakeResponse;
  queries?: Partial<Record<Window, FakeResponse>>;
}

const adas =
  ({
    hourlySchema = NO_ROLLUP,
    schema = SCHEMA_WITH_BUDGETS,
    queries = {},
  }: AdasScript = {}) =>
  (request: RecordedRequest): FakeResponse => {
    if (request.path === HOURLY_SCHEMA_PATH) return hourlySchema;
    if (request.path === SCHEMA_PATH) return schema;
    if (request.path === QUERY_PATH) {
      const window = windowOf(request.body);
      return queries[window] ?? EXAMPLE[window];
    }
    return { status: 404 };
  };

const executed = (server: FakeAnalyticsServer): RecordedRequest[] =>
  server.requests.filter((request) => request.path === QUERY_PATH);

/* A handler of the log path: the rollup schema read answers 404 first. */
const withoutRollup =
  (handler: FakeHandler): FakeHandler =>
  (request) =>
    request.path === HOURLY_SCHEMA_PATH ? NO_ROLLUP : handler(request);

const entityOf = (request: RecordedRequest): unknown =>
  (request.body as { entity?: unknown }).entity;

describe('UsageTotalsService', () => {
  let analytics: FakeAnalyticsServer;
  let analyticsCalls: ReturnType<typeof trackAnalyticsCalls>;
  let service: UsageTotalsService;
  let logs: Record<
    'log' | 'debug' | 'warn' | 'error',
    ReturnType<typeof vi.spyOn>
  >;

  const totals = (period = UsageHistoryPeriod.Month) =>
    service.getUsageTotals(TOKEN, period);

  const logged = (): string =>
    JSON.stringify(Object.values(logs).flatMap((spy) => spy.mock.calls));

  /*
   * ConfigService reads process.env before its constructor config, so the
   * analytics URL is stubbed in the environment.
   */
  const buildService = (): UsageTotalsService =>
    new UsageTotalsService(
      new DialAnalyticsClientService(
        new ConfigService<EnvironmentVariables>({ ANALYTICS_TIMEOUT_MS: 1000 }),
      ),
    );

  beforeEach(async () => {
    analyticsCalls = trackAnalyticsCalls();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    analytics = await startFakeAnalytics(adas());
    vi.stubEnv('ANALYTICS_URL', analytics.url);
    vi.stubEnv('ANALYTICS_TIMEOUT_MS', undefined);
    service = buildService();
    logs = {
      log: vi
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined),
      debug: vi
        .spyOn(Logger.prototype, 'debug')
        .mockImplementation(() => undefined),
      warn: vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined),
      error: vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined),
    };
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

  describe('available totals', () => {
    it('returns the spec example for a month', async () => {
      await expect(totals()).resolves.toEqual({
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
    });

    it('reads both schemas in turn on the log path, then sends both window queries before either is answered', async () => {
      let queriesSeenAtFirstAnswer = 0;
      let release: () => void = () => undefined;
      const bothArrived = new Promise<void>((resolve) => {
        release = resolve;
      });
      analytics.setHandler(
        withoutRollup(async (request) => {
          if (request.path === SCHEMA_PATH) return SCHEMA_WITH_BUDGETS;
          if (executed(analytics).length >= 2) release();
          /* Hold every answer until both queries arrived, or a short fallback. */
          await Promise.race([
            bothArrived,
            new Promise((resolve) => setTimeout(resolve, 300)),
          ]);
          queriesSeenAtFirstAnswer ||= executed(analytics).length;
          return EXAMPLE[windowOf(request.body)];
        }),
      );

      await expect(totals()).resolves.toMatchObject({ available: true });

      expect(analytics.requests.map((request) => request.path)).toEqual([
        HOURLY_SCHEMA_PATH,
        SCHEMA_PATH,
        QUERY_PATH,
        QUERY_PATH,
      ]);
      expect(queriesSeenAtFirstAnswer).toBe(2);
    });

    it('sends the session token on every call and the own-rows and paid predicates in both queries', async () => {
      await totals();

      for (const request of analytics.requests) {
        expect(request.headers.authorization).toBe(`Bearer ${TOKEN}`);
      }
      const filters = executed(analytics).map((request) =>
        JSON.stringify((request.body as { filter: unknown }).filter),
      );
      expect(filters).toHaveLength(2);
      for (const filter of filters) {
        expect(filter).toContain(OWN_ROWS);
        expect(filter).toContain(PAID);
        expect(filter).toContain(PRICED);
        expect(filter.indexOf(PRICED)).toBeGreaterThan(filter.indexOf(PAID));
        expect(filter).not.toContain('budget_cost_object');
        expect(filter).not.toContain('parent_deployment');
      }
      expect(new Set(executed(analytics).map((r) => windowOf(r.body)))).toEqual(
        new Set(['current', 'previous']),
      );
    });

    it('counts only the priced paid rows of both windows', async () => {
      /*
       * Each window holds one priced paid call and paid calls that failed
       * after the budget check, which keep `paid` but have no price: ADAS
       * leaves the failed ones out only under the priced-row conjunct.
       */
      const held: Record<Window, { priced: FakeResponse; all: FakeResponse }> =
        {
          current: {
            priced: totalsRow('0.100000000000', 1),
            all: totalsRow('0.100000000000', 2),
          },
          previous: {
            priced: totalsRow('0.200000000000', 1),
            all: totalsRow('0.200000000000', 4),
          },
        };
      analytics.setHandler(
        withoutRollup((request) => {
          if (request.path === SCHEMA_PATH) return SCHEMA_WITH_BUDGETS;
          const rowsOf = held[windowOf(request.body)];
          return JSON.stringify(request.body).includes(PRICED)
            ? rowsOf.priced
            : rowsOf.all;
        }),
      );

      await expect(totals()).resolves.toMatchObject({
        current: { spend: 0.1, requests: 1 },
        previous: { spend: 0.2, requests: 1 },
      });
    });

    it('answers zero for both windows exactly at the start of a period', async () => {
      vi.setSystemTime(new Date('2026-11-01T00:00:00.000Z'));
      analytics.setHandler(
        withoutRollup((request) =>
          request.path === SCHEMA_PATH
            ? SCHEMA_WITH_BUDGETS
            : totalsRow(null, 0),
        ),
      );

      await expect(totals()).resolves.toMatchObject({
        current: {
          from: '2026-11-01T00:00:00.000Z',
          to: '2026-11-01T00:00:00.000Z',
          spend: 0,
          requests: 0,
        },
        previous: {
          from: '2026-10-01T00:00:00.000Z',
          to: '2026-10-01T00:00:00.000Z',
          spend: 0,
          requests: 0,
        },
      });
    });

    it('queries ADAS again for every request', async () => {
      await totals(UsageHistoryPeriod.Today);
      await totals(UsageHistoryPeriod.Today);

      expect(analytics.requests).toHaveLength(8);
    });

    it('never logs the token or row values', async () => {
      await totals();
      analytics.setHandler(adas({ queries: { previous: { status: 503 } } }));
      await totals();

      expect(logged()).not.toContain(TOKEN);
      expect(logged()).not.toContain('318');
    });
  });

  describe('unavailable states', () => {
    it('logs a refused connection as unreachable, not as a 503 ADAS never sent', async () => {
      vi.stubEnv('ANALYTICS_URL', await refusedAnalyticsUrl());
      service = buildService();

      await expect(totals()).resolves.toEqual({
        available: false,
        reason: 'unavailable',
      });

      expect(logs.error).toHaveBeenCalledWith(
        'Usage totals (month) unavailable: DIAL Analytics was unreachable',
      );
      /* Whole number only: the refused URL's ephemeral port may contain 503 (45503). */
      expect(logged()).not.toMatch(/\b503\b/);
      expect(logged()).not.toContain('Exception');
    });

    it('answers not_configured without any outbound request when ANALYTICS_URL is unset', async () => {
      vi.stubEnv('ANALYTICS_URL', '');
      service = buildService();

      await expect(totals()).resolves.toEqual({
        available: false,
        reason: 'not_configured',
      });
      expect(analytics.requests).toHaveLength(0);
    });

    it('answers budget_unsupported at warn and runs no query without the budget columns', async () => {
      analytics.setHandler(
        adas({
          schema: { status: 200, body: { fields: [{ name: 'deployment' }] } },
        }),
      );

      await expect(totals()).resolves.toEqual({
        available: false,
        reason: 'budget_unsupported',
      });
      expect(executed(analytics)).toHaveLength(0);
      expect(logs.warn).toHaveBeenCalledOnce();
      expect(JSON.stringify(logs.warn.mock.calls)).toContain(
        'ai-dial-core#2308',
      );
    });

    it('answers without budget_policy and budget_cost_object, which the totals never read', async () => {
      analytics.setHandler(
        adas({ schema: schemaOf(['budget_outcome', 'deployment_price']) }),
      );

      await expect(totals()).resolves.toMatchObject({ available: true });
      const filters = executed(analytics).map((request) =>
        JSON.stringify((request.body as { filter: unknown }).filter),
      );
      expect(filters).toHaveLength(2);
      for (const filter of filters) {
        expect(filter).toContain(OWN_ROWS);
      }
      expect(logs.warn).not.toHaveBeenCalled();
    });

    it('answers budget_unsupported and names deployment_price when the schema hides the price', async () => {
      analytics.setHandler(
        adas({
          schema: schemaOf([
            'budget_cost_object',
            'budget_policy',
            'budget_outcome',
          ]),
        }),
      );

      await expect(totals()).resolves.toEqual({
        available: false,
        reason: 'budget_unsupported',
      });
      expect(executed(analytics)).toHaveLength(0);
      expect(logs.warn).toHaveBeenCalledOnce();
      const line = JSON.stringify(logs.warn.mock.calls);
      expect(line).toContain(
        'does not list deployment_price: an ADAS older than 0.23.3',
      );
      expect(line).not.toContain(TOKEN);
    });

    it.each<[string, FakeResponse, string]>([
      ['403', { status: 403 }, 'forbidden'],
      ['401', { status: 401 }, 'forbidden'],
      ['404', { status: 404 }, 'forbidden'],
      ['502', { status: 502 }, 'unavailable'],
    ])(
      'answers a schema read refused with %s as %s and runs no query',
      async (_, schema, reason) => {
        analytics.setHandler(adas({ schema }));

        await expect(totals()).resolves.toEqual({ available: false, reason });
        expect(executed(analytics)).toHaveLength(0);
      },
    );

    it('answers a caller without a read grant (schema 404) with forbidden and the grant hint at warn', async () => {
      analytics.setHandler(adas({ schema: { status: 404 } }));

      await expect(totals()).resolves.toEqual({
        available: false,
        reason: 'forbidden',
      });
      expect(executed(analytics)).toHaveLength(0);
      /* The transport also logs the raw ADAS status at warn. */
      const hinted = logs.warn.mock.calls.filter(([line]: unknown[]) =>
        String(line).includes('read grant on dial_usage_log'),
      );
      expect(hinted).toHaveLength(1);
      expect(logs.error).not.toHaveBeenCalled();
      expect(logged()).not.toContain(TOKEN);
    });

    it.each<[string, Window, FakeResponse, string]>([
      ['401', 'current', { status: 401 }, 'forbidden'],
      ['403', 'previous', { status: 403 }, 'forbidden'],
      ['404', 'current', { status: 404 }, 'forbidden'],
      ['400', 'previous', { status: 400 }, 'forbidden'],
      ['503', 'previous', { status: 503 }, 'unavailable'],
      ['a timeout', 'current', { hang: true }, 'unavailable'],
      ['a malformed cell', 'previous', totalsRow(0.1, 1), 'unavailable'],
      [
        'two rows',
        'current',
        {
          status: 200,
          body: {
            rows: [
              { usage_spend: '1', usage_requests: 1 },
              { usage_spend: '2', usage_requests: 2 },
            ],
          },
        },
        'unavailable',
      ],
    ])(
      'answers %s to the %s window with %s and no partial data',
      async (_, window, response, reason) => {
        analytics.setHandler(adas({ queries: { [window]: response } }));

        await expect(totals()).resolves.toEqual({ available: false, reason });
      },
    );

    it('refuses an ADAS that rejects the own-rows filter, with the hint and no retry', async () => {
      analytics.setHandler(
        adas({
          queries: { current: { status: 400 }, previous: { status: 400 } },
        }),
      );

      await expect(totals()).resolves.toEqual({
        available: false,
        reason: 'forbidden',
      });
      /* The other query may still be in flight; neither window is ever sent twice. */
      const windows = executed(analytics).map((request) =>
        windowOf(request.body),
      );
      expect(new Set(windows).size).toBe(windows.length);
      const warned = JSON.stringify(logs.warn.mock.calls);
      expect(warned).toContain('ai-dial-analytics#86');
      expect(warned).toContain('column policy hides `user_hash`');
      expect(logs.error).not.toHaveBeenCalled();
    });

    it('logs one error line with the period and the ADAS status when a window fails', async () => {
      analytics.setHandler(adas({ queries: { previous: { status: 502 } } }));

      await totals(UsageHistoryPeriod.Week);

      expect(logs.error).toHaveBeenCalledOnce();
      const line = JSON.stringify(logs.error.mock.calls);
      expect(line).toContain('Usage totals (week)');
      expect(line).toContain('502');
    });
  });

  describe('read source', () => {
    it('reads the rollup in three calls and two steps when its schema lists the totals columns', async () => {
      analytics.setHandler(adas({ hourlySchema: HOURLY_SCHEMA }));

      await expect(totals()).resolves.toEqual({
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
      expect(analytics.requests.map((request) => request.path)).toEqual([
        HOURLY_SCHEMA_PATH,
        QUERY_PATH,
        QUERY_PATH,
      ]);
      expect(executed(analytics).map(entityOf)).toEqual([
        'user_usage_hourly',
        'user_usage_hourly',
      ]);
      expect(logs.warn).not.toHaveBeenCalled();
      expect(JSON.stringify(logs.debug.mock.calls)).toContain(
        'Usage totals (month) reads user_usage_hourly',
      );
    });

    it('sums spend and calls over the paid rollup rows, with the own-rows predicate and rows with spend only', async () => {
      analytics.setHandler(adas({ hourlySchema: HOURLY_SCHEMA }));

      await totals();

      for (const request of executed(analytics)) {
        const body = JSON.stringify(request.body);
        expect(body).toContain(OWN_ROWS);
        expect(body).toContain(PAID);
        expect(body).not.toContain(PRICED);
        expect(body).toContain(HAS_SPEND);
        expect(body).toContain(
          '{"expr":{"type":"fn","name":"sum","args":[{"type":"field","name":"calls"}]},"as":"usage_requests"}',
        );
        expect(request.headers.authorization).toBe(`Bearer ${TOKEN}`);
      }
    });

    it('needs neither budget_policy nor budget_cost_object on the rollup', async () => {
      analytics.setHandler(
        adas({
          hourlySchema: schemaOf([
            'user_hash',
            'hour',
            'budget_outcome',
            'spend',
            'calls',
          ]),
        }),
      );

      await expect(totals()).resolves.toMatchObject({ available: true });
      expect(executed(analytics).map(entityOf)).toEqual([
        'user_usage_hourly',
        'user_usage_hourly',
      ]);
    });

    it('keeps the exact end of the previous window while counting its whole last hour', async () => {
      analytics.setHandler(adas({ hourlySchema: HOURLY_SCHEMA }));

      await expect(totals()).resolves.toMatchObject({
        previous: { to: '2026-09-20T14:05:09.120Z' },
      });
      const previous = executed(analytics).find(
        (request) => windowOf(request.body) === 'previous',
      );
      expect(JSON.stringify(previous?.body)).toContain(
        `{"op":"lt","args":[{"type":"field","name":"hour"},{"type":"value","value_type":"timestamp","value":"${Date.parse('2026-09-20T14:05:09.120Z')}"}]}`,
      );
    });

    it('reads the log in four calls and three steps when ADAS has no rollup for the caller', async () => {
      await expect(totals()).resolves.toMatchObject({ available: true });

      expect(analytics.requests.map((request) => request.path)).toEqual([
        HOURLY_SCHEMA_PATH,
        SCHEMA_PATH,
        QUERY_PATH,
        QUERY_PATH,
      ]);
      expect(executed(analytics).map(entityOf)).toEqual([
        'dial_usage_log',
        'dial_usage_log',
      ]);
      expect(logs.warn).not.toHaveBeenCalled();
      expect(JSON.stringify(logs.debug.mock.calls)).toContain(
        'Usage totals (month) reads dial_usage_log: the caller',
      );
    });

    it('reads the log and names the column when the rollup schema hides calls', async () => {
      analytics.setHandler(
        adas({
          hourlySchema: schemaOf([
            'user_hash',
            'hour',
            'budget_outcome',
            'spend',
          ]),
        }),
      );

      await expect(totals()).resolves.toMatchObject({ available: true });
      expect(executed(analytics).map(entityOf)).toEqual([
        'dial_usage_log',
        'dial_usage_log',
      ]);
      expect(logs.warn).toHaveBeenCalledOnce();
      const line = JSON.stringify(logs.warn.mock.calls);
      expect(line).toContain('Usage totals (month) reads dial_usage_log');
      expect(line).toContain('user_usage_hourly does not list calls');
      expect(line).not.toContain(TOKEN);
    });

    it.each<[string, FakeResponse, string]>([
      ['401', { status: 401 }, 'forbidden'],
      ['403', { status: 403 }, 'forbidden'],
      ['503', { status: 503 }, 'unavailable'],
      ['a timeout', { hang: true }, 'unavailable'],
    ])(
      'answers a rollup schema read refused with %s as %s and reads nothing else',
      async (_, hourlySchema, reason) => {
        analytics.setHandler(adas({ hourlySchema }));

        await expect(totals()).resolves.toEqual({ available: false, reason });
        expect(analytics.requests.map((request) => request.path)).toEqual([
          HOURLY_SCHEMA_PATH,
        ]);
      },
    );

    it('logs a failed rollup schema read once, with the period and the outcome', async () => {
      analytics.setHandler(adas({ hourlySchema: { status: 503 } }));

      await totals(UsageHistoryPeriod.Week);

      expect(logs.error).toHaveBeenCalledOnce();
      const line = JSON.stringify(logs.error.mock.calls);
      expect(line).toContain('Usage totals (week)');
      expect(line).toContain('503');
    });
  });
});
