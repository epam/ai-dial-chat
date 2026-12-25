import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import { DialAnalyticsClientService } from '../../dial/dial-analytics-client.service';
import { gateAnalyticsCalls } from '../../dial/tests/analytics-call-gate';
import { trackAnalyticsCalls } from '../../dial/tests/analytics-call-tracking';
import {
  type FakeAnalyticsServer,
  type FakeResponse,
  type RecordedRequest,
  startFakeAnalytics,
} from '../../dial/tests/fake-analytics.server';
import type { UsageQuery } from '../queries/usage-history.queries';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageSessionsSort } from '../types/usage-sessions-sort';
import { ANALYTICS_REQUEST_CONCURRENCY } from '../usage-analytics';
import { decodeSessionsCursor } from '../usage-sessions-cursor';
import {
  type UsageSessionsPaging,
  UsageSessionsService,
} from '../usage-sessions.service';
import {
  LOG_SCHEMA_PATH,
  NOW,
  sessionsAdasWithCalls,
  SESSIONS_DAILY_SCHEMA_PATH,
  sessionsDailySchemaWithout,
  TOKEN,
  type UsageCall,
  withFullSessionBounds,
} from './usage-history-service.fixtures';

/*
 * The sessions route on `user_sessions_daily`: the choice of the source, the
 * calls and their order, and the failure reasons
 * (openspec/changes/archive/2026-12-18-read-sessions-from-daily-rollup/design.md, D1, D3, D6).
 */

type RollupDoc = 'page' | 'totals' | 'bounds' | 'daily' | 'mcp';

const QUERY_PATH = '/v1/queries/execute';

/* Tells the rollup documents apart by their groups and the MCP sum by its alias. */
const rollupDocOf = (body: unknown): RollupDoc => {
  const { group_by, select } = body as UsageQuery;
  if (select.some((column) => column.as === 'usage_mcp_calls')) return 'mcp';
  switch (group_by.join()) {
    case 'usage_session_id':
      return 'page';
    case 'usage_has_session':
      return 'totals';
    case 'usage_day,usage_session_id':
      return 'bounds';
    default:
      return 'daily';
  }
};

/* Two sessions on two days, one with MCP tool calls. */
const CALLS: UsageCall[] = [
  {
    time: '2026-11-01T09:00:00.000Z',
    deployment: 'gpt-4o',
    price: 0.25,
    session: 'a',
    sessionSource: 'chat_id',
    trace: 't1',
    promptTokens: 100,
  },
  {
    time: '2026-11-02T09:30:00.000Z',
    deployment: 'gpt-4o',
    price: 0.5,
    session: 'b',
    sessionSource: 'chat_id',
    trace: 't2',
  },
  {
    time: '2026-11-02T09:31:00.000Z',
    deployment: 'toolset',
    kind: 'mcp',
    mcpMethod: 'tools/call',
    session: 'b',
  },
];

describe('UsageSessionsService on the sessions rollup', () => {
  let analytics: FakeAnalyticsServer;
  let analyticsCalls: ReturnType<typeof trackAnalyticsCalls>;
  let logs: Record<
    'log' | 'debug' | 'warn' | 'error',
    ReturnType<typeof vi.spyOn>
  >;

  const sessions = (paging?: UsageSessionsPaging) =>
    new UsageSessionsService(
      new DialAnalyticsClientService(
        new ConfigService<EnvironmentVariables>({ ANALYTICS_TIMEOUT_MS: 1000 }),
      ),
    ).getUsageSessions(
      TOKEN,
      { period: UsageHistoryPeriod.Month },
      undefined,
      paging,
    );

  const rollupAdas = sessionsAdasWithCalls('rollup', CALLS);

  /* The rollup ADAS with the schema read or one document answered otherwise. */
  const answering = (
    overrides: Partial<Record<RollupDoc | 'schema', FakeResponse>>,
    handler: (request: RecordedRequest) => FakeResponse = rollupAdas,
  ) => {
    return (request: RecordedRequest): FakeResponse => {
      if (request.path === SESSIONS_DAILY_SCHEMA_PATH && overrides.schema) {
        return overrides.schema;
      }
      if (request.path === QUERY_PATH) {
        const override = overrides[rollupDocOf(request.body)];
        if (override) return override;
      }
      return handler(request);
    };
  };

  const queries = () =>
    analytics.requests.filter((request) => request.path === QUERY_PATH);
  const docs = () => queries().map((request) => rollupDocOf(request.body));
  const entities = () =>
    queries().map((request) => (request.body as UsageQuery).entity);
  const lines = (level: keyof typeof logs): string[] =>
    logs[level].mock.calls.map(([line]: unknown[]) => String(line));

  beforeEach(async () => {
    analyticsCalls = trackAnalyticsCalls();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    analytics = await startFakeAnalytics(rollupAdas);
    vi.stubEnv('ANALYTICS_URL', analytics.url);
    vi.stubEnv('ANALYTICS_TIMEOUT_MS', undefined);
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
    await analyticsCalls.settled();
    await analytics.close();
    vi.restoreAllMocks();
  });

  describe('the choice of the source', () => {
    it('reads only the rollup when its schema lists the columns, in three steps, and logs the source at debug', async () => {
      await expect(sessions()).resolves.toMatchObject({
        available: true,
        totals: { sessions: 2, requests: 2, spend: 0.75 },
      });

      expect(analytics.requests[0].path).toBe(SESSIONS_DAILY_SCHEMA_PATH);
      expect(
        analytics.requests.some((request) => request.path === LOG_SCHEMA_PATH),
      ).toBe(false);
      expect(new Set(entities())).toEqual(new Set(['user_sessions_daily']));
      expect(docs().slice(0, 3).sort()).toEqual(['bounds', 'page', 'totals']);
      expect(docs().slice(3)).toEqual(['mcp']);
      expect(lines('debug')).toContain(
        'Usage sessions (month) reads user_sessions_daily',
      );
      expect(logs.warn).not.toHaveBeenCalled();
    });

    it('reads the log without a warn line when the caller has no rollup', async () => {
      analytics.setHandler(sessionsAdasWithCalls('log', CALLS));

      await expect(sessions()).resolves.toMatchObject({ available: true });

      expect(analytics.requests.slice(0, 2).map((r) => r.path)).toEqual([
        SESSIONS_DAILY_SCHEMA_PATH,
        LOG_SCHEMA_PATH,
      ]);
      expect(new Set(entities())).toEqual(new Set(['dial_usage_log']));
      expect(logs.warn).not.toHaveBeenCalled();
      expect(logs.error).not.toHaveBeenCalled();
      expect(lines('debug').join()).toContain(
        "reads dial_usage_log: the caller's DIAL Analytics catalog has no user_sessions_daily",
      );
    });

    it('reads the log with one warn line naming a hidden required column', async () => {
      const log = sessionsAdasWithCalls('log', CALLS);
      analytics.setHandler(
        answering(
          { schema: sessionsDailySchemaWithout('trace_ids') },
          (request) =>
            request.path === SESSIONS_DAILY_SCHEMA_PATH
              ? rollupAdas(request)
              : log(request),
        ),
      );

      await expect(sessions()).resolves.toMatchObject({ available: true });

      expect(new Set(entities())).toEqual(new Set(['dial_usage_log']));
      expect(lines('warn')).toHaveLength(1);
      expect(lines('warn')[0]).toContain('Usage sessions (month)');
      expect(lines('warn')[0]).toContain(
        'schema of user_sessions_daily does not list trace_ids',
      );
    });

    it('keeps the rollup without the token sums when a token column is hidden', async () => {
      analytics.setHandler(
        answering({
          schema: sessionsDailySchemaWithout('cached_prompt_tokens'),
        }),
      );

      const result = await sessions();

      expect(result.sessions?.[0]).not.toHaveProperty('promptTokens');
      expect(JSON.stringify(queries()[0].body)).not.toContain('prompt_tokens');
      expect(lines('warn')).toHaveLength(1);
      expect(lines('warn')[0]).toContain(
        'promptTokens, cachedPromptTokens omitted',
      );
      expect(lines('warn')[0]).toContain(
        'schema of user_sessions_daily does not list cached_prompt_tokens',
      );
    });

    it('sends no MCP sum when its column is hidden', async () => {
      analytics.setHandler(
        answering({ schema: sessionsDailySchemaWithout('mcp_tool_calls') }),
      );

      const result = await sessions();

      expect(docs()).not.toContain('mcp');
      expect(result.sessions?.[0]).not.toHaveProperty('mcpCalls');
      expect(lines('warn')[0]).toContain('mcpCalls omitted');
      expect(lines('warn')[0]).toContain('mcp_tool_calls');
    });

    it.each<[string, FakeResponse, string, 'warn' | 'error']>([
      ['401', { status: 401 }, 'forbidden', 'warn'],
      ['403', { status: 403 }, 'forbidden', 'warn'],
      ['503', { status: 503 }, 'unavailable', 'error'],
    ])(
      'answers a rollup schema read failing with %s with %s, and no other call',
      async (_status, schema, reason, level) => {
        analytics.setHandler(answering({ schema }));

        await expect(sessions()).resolves.toEqual({
          available: false,
          reason,
        });
        expect(analytics.requests).toHaveLength(1);
        const own = lines(level).filter((line) =>
          line.startsWith('Usage sessions (month)'),
        );
        expect(own).toHaveLength(1);
        expect(own[0]).not.toContain(TOKEN);
      },
    );
  });

  describe('failures of the rollup queries', () => {
    it.each<RollupDoc>(['page', 'totals', 'bounds'])(
      'answers a 400 to the %s query as forbidden with the own-rows hint',
      async (doc) => {
        analytics.setHandler(answering({ [doc]: { status: 400 } }));

        await expect(sessions()).resolves.toEqual({
          available: false,
          reason: 'forbidden',
        });
        expect(lines('warn').join()).toContain('query caller values');
      },
    );

    it.each<RollupDoc>(['page', 'totals', 'bounds'])(
      'answers a 503 to the %s query as unavailable',
      async (doc) => {
        analytics.setHandler(answering({ [doc]: { status: 503 } }));

        await expect(sessions()).resolves.toEqual({
          available: false,
          reason: 'unavailable',
        });
      },
    );

    it('answers a 400 to the daily series after a full bounds read as unavailable, not forbidden', async () => {
      analytics.setHandler(
        withFullSessionBounds(answering({ daily: { status: 400 } })),
      );

      await expect(sessions()).resolves.toEqual({
        available: false,
        reason: 'unavailable',
      });
    });

    it('answers a 400 to a planned range as unavailable, not forbidden', async () => {
      let isWindowRead = true;
      const full = withFullSessionBounds(rollupAdas);
      analytics.setHandler((request) => {
        if (
          request.path === QUERY_PATH &&
          rollupDocOf(request.body) === 'bounds'
        ) {
          if (isWindowRead) {
            isWindowRead = false;
            return full(request);
          }
          return { status: 400 };
        }
        return rollupAdas(request);
      });

      await expect(sessions()).resolves.toEqual({
        available: false,
        reason: 'unavailable',
      });
    });

    it('omits only mcpCalls when the MCP sum fails', async () => {
      analytics.setHandler(answering({ mcp: { status: 503 } }));

      const result = await sessions();

      expect(result).toMatchObject({ available: true });
      expect(result.sessions?.[0]).not.toHaveProperty('mcpCalls');
      expect(lines('warn').join()).toContain('MCP calls omitted');
    });
  });

  describe('a full (day, session) bounds read', () => {
    it('is not used: the daily series goes beside the MCP sum, then its range, with one log line', async () => {
      const ordinary = await sessions();
      analytics.requests.length = 0;
      analytics.setHandler(withFullSessionBounds(rollupAdas));

      const fallback = await sessions();

      expect(fallback).toEqual(ordinary);
      expect(docs()).toEqual([
        ...docs().slice(0, 3),
        ...docs().slice(3, 5),
        'bounds',
      ]);
      expect(docs().slice(0, 3).sort()).toEqual(['bounds', 'page', 'totals']);
      expect(docs().slice(3, 5).sort()).toEqual(['daily', 'mcp']);
      expect(lines('log').join()).toContain(
        'the (day, session) bounds of the window filled their page of 1000 rows',
      );
    });

    it('keeps at most four calls in flight when five ranges and the MCP sum are ready', async () => {
      /* Late in the month, so the daily series can plan five ranges of 700 pairs. */
      vi.setSystemTime(new Date('2026-11-20T10:00:00.000Z'));
      const BUSY_DAILY = {
        status: 200,
        body: {
          rows: [1, 2, 3, 4, 5].map((day) => ({
            usage_day: `2026-11-0${day} 00:00:00`,
            usage_sessions: 700,
          })),
        },
      };
      const full = withFullSessionBounds(answering({ daily: BUSY_DAILY }));
      const gate = gateAnalyticsCalls(analyticsCalls, (request) => {
        const response = full(request);
        /* The ranges hold no rows: only the number of calls matters here. */
        return request.path === QUERY_PATH &&
          rollupDocOf(request.body) === 'bounds' &&
          docs().filter((doc) => doc === 'bounds').length > 1
          ? { status: 200, body: { rows: [] } }
          : response;
      });
      analytics.setHandler(gate.handler);

      const result = sessions();
      const inFlight = await gate.drain(result);

      await expect(result).resolves.toMatchObject({ available: true });
      expect(docs().filter((doc) => doc === 'bounds')).toHaveLength(6);
      expect(Math.max(...inFlight)).toBeLessThanOrEqual(
        ANALYTICS_REQUEST_CONCURRENCY,
      );
      expect(inFlight).toContain(ANALYTICS_REQUEST_CONCURRENCY);
    });

    it('answers a date with 1000 sessions unavailable after the daily series, with no range read', async () => {
      analytics.setHandler(
        withFullSessionBounds(
          answering({
            daily: {
              status: 200,
              body: {
                rows: [
                  { usage_day: '2026-11-02 00:00:00', usage_sessions: 1000 },
                ],
              },
            },
          }),
        ),
      );

      const result = await new UsageSessionsService(
        new DialAnalyticsClientService(
          new ConfigService<EnvironmentVariables>({
            ANALYTICS_TIMEOUT_MS: 1000,
          }),
        ),
      ).getUsageSessions(TOKEN, { date: '2026-11-02' });

      expect(result).toEqual({ available: false, reason: 'unavailable' });
      expect(docs().filter((doc) => doc === 'bounds')).toHaveLength(1);
      expect(lines('error').join()).toContain('1000 (day, session) pairs');
    });
  });

  describe('sort and page size', () => {
    it('lists the sessions of the month in the requested sort over the whole window', async () => {
      const result = await sessions({ sort: UsageSessionsSort.SpendDesc });

      expect(result.sessions?.map((session) => session.id)).toEqual(['b', 'a']);
      expect(result.truncated).toBe(false);
    });

    it('cuts a smaller page after sorting and still reads the totals of every session', async () => {
      const result = await sessions({
        sort: UsageSessionsSort.LatestAsc,
        limit: 1,
      });

      expect(result.sessions?.map((session) => session.id)).toEqual(['a']);
      expect(result.truncated).toBe(true);
      expect(result.totals?.sessions).toBe(2);
      const mcp = queries().find(
        (request) => rollupDocOf(request.body) === 'mcp',
      );
      expect((mcp?.body as UsageQuery).page.limit).toBe(1);
    });
  });

  describe('later pages', () => {
    it('reads the next page from the rollup alone: the page and its MCP sum, no schema read', async () => {
      const first = await sessions({ limit: 1 });
      const cursor = decodeSessionsCursor(first.nextCursor);
      const before = analytics.requests.length;

      const later = await sessions({ limit: 1, cursor });

      const laterRequests = analytics.requests.slice(before);
      expect(first.sessions?.map((session) => session.id)).toEqual(['b']);
      expect(cursor).toMatchObject({ source: 'rollup', id: 'b', mcp: true });
      expect(laterRequests.map((request) => request.path)).toEqual([
        QUERY_PATH,
        QUERY_PATH,
      ]);
      expect(laterRequests.map((request) => rollupDocOf(request.body))).toEqual(
        ['page', 'mcp'],
      );
      expect(
        laterRequests.map((request) => (request.body as UsageQuery).entity),
      ).toEqual(['user_sessions_daily', 'user_sessions_daily']);
      expect(
        later.sessions?.map((session) => [session.id, session.mcpCalls]),
      ).toEqual([['a', 0]]);
      expect(later.truncated).toBe(false);
      expect(later).not.toHaveProperty('nextCursor');
      expect(later).not.toHaveProperty('totals');
      expect(later).not.toHaveProperty('daily');
    });

    it('keeps the token sums of the first page on the next one', async () => {
      const first = await sessions({ limit: 1 });
      const later = await sessions({
        limit: 1,
        cursor: decodeSessionsCursor(first.nextCursor),
      });

      expect(later.sessions?.[0]).toMatchObject({ id: 'a', promptTokens: 100 });
    });
  });
});
