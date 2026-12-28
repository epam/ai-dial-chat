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
  refusedAnalyticsUrl,
  startFakeAnalytics,
} from '../../dial/tests/fake-analytics.server';
import type {
  UsageBudgetRequest,
  UsageQuery,
} from '../queries/usage-history.queries';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageSessionsModelCall } from '../types/usage-sessions-model-call';
import { UsageSessionsSort } from '../types/usage-sessions-sort';
import { UsageSessionsSource } from '../types/usage-sessions-source';
import { ANALYTICS_REQUEST_CONCURRENCY } from '../usage-analytics';
import { resolveUsageWindow } from '../usage-period';
import {
  decodeSessionsCursor,
  sessionsCursorScope,
  type UsageSessionsCursor,
} from '../usage-sessions-cursor';
import { UsageSessionsService } from '../usage-sessions.service';

const TOKEN = 'session-token-for-sessions';
const NOW = new Date('2026-12-02T10:00:00.000Z');
const SCHEMA_PATH = '/v1/queries/entities/schema/dial_usage_log';
/* The sessions rollup's schema read, which `adas` answers `404`: the log path. */
const ROLLUP_SCHEMA_PATH = '/v1/queries/entities/schema/user_sessions_daily';
const QUERY_PATH = '/v1/queries/execute';
const SESSION_ID = '2f6d1c3e-8a7b-4c19-9e55-0b1d2a3c4e5f';
const BUDGET = { costObject: 'engineering', policy: 'policies/company/pro' };
const INSTANCE = { budget: 'engineering/alice' };

const OWN_ROWS =
  '{"op":"eq","args":[{"type":"field","name":"user_hash"},{"type":"param","name":"caller.user_hash"}]}';
const PRICED =
  '{"op":"ne","args":[{"type":"field","name":"deployment_price"},{"type":"value","value_type":"null","value":null}]}';

const SESSION_COLUMNS = [
  'usage_client_identity.client_session_id',
  'usage_client_identity.client_session_source',
  'usage_client_identity.client_type',
  'trace_id',
  'deployment_price',
];
const BUDGET_COLUMNS = [
  'budget_cost_object',
  'budget_policy',
  'budget_outcome',
];
/* The columns of the user scope's model-call condition, beside SESSION_COLUMNS. */
const MODEL_CALL_COLUMNS = [
  'event_kind',
  'success',
  'deployment',
  'budget_outcome',
];
const USER_SCOPE_COLUMNS = [...SESSION_COLUMNS, ...MODEL_CALL_COLUMNS];

const schemaOf = (names: readonly string[]): FakeResponse => ({
  status: 200,
  body: { fields: names.map((name) => ({ name })) },
});

const TOKEN_COLUMNS = ['prompt_tokens', 'cached_prompt_tokens', 'event_kind'];

const FULL_SCHEMA = schemaOf([
  ...new Set([
    ...USER_SCOPE_COLUMNS,
    ...BUDGET_COLUMNS,
    ...TOKEN_COLUMNS,
    'mcp_method',
  ]),
]);

/* How often `text` occurs in `line`. */
const occurrences = (line: string, text: string): number =>
  line.split(text).length - 1;

type Doc = 'page' | 'totals' | 'daily' | 'bounds' | 'mcp';

/*
 * Tells the documents apart by their group keys, and the MCP count from the
 * page, which share them, by its count alias.
 */
const docOf = (body: unknown): Doc => {
  const { group_by, select } = body as {
    group_by: string[];
    select: { as: string }[];
  };
  if (select.some((column) => column.as === 'usage_mcp_calls')) return 'mcp';
  if (group_by.join() === 'usage_day,usage_session_id') return 'bounds';
  const [key] = group_by;
  if (key === 'usage_session_id') return 'page';
  if (key === 'usage_has_session') return 'totals';
  return 'daily';
};

const rows = (...values: unknown[]): FakeResponse => ({
  status: 200,
  body: { rows: values },
});

const EXAMPLE: Record<Doc, FakeResponse> = {
  page: rows({
    usage_session_id: SESSION_ID,
    usage_session_source: 'x-claude-code-session-id',
    usage_client: 'claudecode',
    usage_first_request: '2026-12-02 08:11:03.120',
    usage_latest_request: '2026-12-02 09:58:41.007',
    usage_latest_request_rank: '2026-12-02T09:58:41.007Z',
    usage_turns: 27,
    usage_requests: '96',
    usage_spend: '3.912000000000',
    usage_prompt_tokens: 2840000,
    usage_cached_tokens: '2556000',
  }),
  totals: rows(
    {
      usage_has_session: true,
      usage_sessions: 1,
      usage_turns: 27,
      usage_requests: 96,
      usage_spend: '3.912000000000',
    },
    {
      usage_has_session: false,
      usage_sessions: 1,
      usage_turns: 3,
      usage_requests: 6,
      usage_spend: '0.052000000000',
    },
  ),
  daily: rows({ usage_day: '2026-12-02', usage_sessions: 1 }),
  bounds: rows({
    usage_day: '2026-12-02 00:00:00.000',
    usage_session_id: SESSION_ID,
    usage_first_request: '2026-12-02 08:11:03.120',
    usage_latest_request: '2026-12-02 09:58:41.007',
  }),
  mcp: rows({ usage_session_id: SESSION_ID, usage_mcp_calls: 14 }),
};

interface AdasScript {
  schema?: FakeResponse;
  queries?: Partial<Record<Doc, FakeResponse>>;
}

const adas =
  ({ schema = FULL_SCHEMA, queries = {} }: AdasScript = {}) =>
  (request: RecordedRequest): FakeResponse => {
    if (request.path === SCHEMA_PATH) return schema;
    if (request.path === QUERY_PATH) {
      const doc = docOf(request.body);
      return queries[doc] ?? EXAMPLE[doc];
    }
    return { status: 404 };
  };

const executed = (server: FakeAnalyticsServer): RecordedRequest[] =>
  server.requests.filter((request) => request.path === QUERY_PATH);

describe('UsageSessionsService', () => {
  let analytics: FakeAnalyticsServer;
  let analyticsCalls: ReturnType<typeof trackAnalyticsCalls>;
  let service: UsageSessionsService;
  let logs: Record<
    'log' | 'debug' | 'warn' | 'error',
    ReturnType<typeof vi.spyOn>
  >;

  const sessions = (
    period = UsageHistoryPeriod.Week,
    budget?: UsageBudgetRequest,
  ) => service.getUsageSessions(TOKEN, { period }, budget);

  const sessionsOn = (date: string, budget?: UsageBudgetRequest) =>
    service.getUsageSessions(TOKEN, { date }, budget);

  const logged = (): string =>
    JSON.stringify(Object.values(logs).flatMap((spy) => spy.mock.calls));

  /*
   * ConfigService reads process.env before its constructor config, so the
   * analytics URL is stubbed in the environment.
   */
  const buildService = (): UsageSessionsService =>
    new UsageSessionsService(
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

  describe('available sessions', () => {
    it('returns the sessions, totals and daily series of the window', async () => {
      await expect(sessions()).resolves.toEqual({
        available: true,
        period: {
          name: 'week',
          from: '2026-11-30T00:00:00.000Z',
          to: '2026-12-02T10:00:00.000Z',
        },
        currency: 'USD',
        totals: { sessions: 1, turns: 27, requests: 96, spend: 3.912 },
        withoutSession: { requests: 6, spend: 0.052 },
        daily: [
          { date: '2026-11-30', sessions: 0, durationMs: 0 },
          { date: '2026-12-01', sessions: 0, durationMs: 0 },
          { date: '2026-12-02', sessions: 1, durationMs: 6457887 },
        ],
        sessions: [
          {
            id: SESSION_ID,
            source: 'x-claude-code-session-id',
            client: 'claudecode',
            firstRequestAt: '2026-12-02T08:11:03.120Z',
            lastRequestAt: '2026-12-02T09:58:41.007Z',
            turns: 27,
            requests: 96,
            spend: 3.912,
            promptTokens: 2840000,
            cachedPromptTokens: 2556000,
            mcpCalls: 14,
          },
        ],
        truncated: false,
      });
      expect(logs.warn).not.toHaveBeenCalled();
      expect(logs.error).not.toHaveBeenCalled();
    });

    it('reads the rollup schema and the log schema, sends the three queries before any is answered, then the MCP count and the day bounds', async () => {
      let queriesSeenAtFirstAnswer = 0;
      let release: () => void = () => undefined;
      const allArrived = new Promise<void>((resolve) => {
        release = resolve;
      });
      analytics.setHandler(async (request) => {
        if (request.path === ROLLUP_SCHEMA_PATH) return { status: 404 };
        if (request.path === SCHEMA_PATH) return FULL_SCHEMA;
        if (executed(analytics).length >= 3) release();
        if (['mcp', 'bounds'].includes(docOf(request.body))) {
          return EXAMPLE[docOf(request.body)];
        }
        /* Hold every answer until all three arrived, or a short fallback. */
        await Promise.race([
          allArrived,
          new Promise((resolve) => setTimeout(resolve, 300)),
        ]);
        queriesSeenAtFirstAnswer ||= executed(analytics).length;
        return EXAMPLE[docOf(request.body)];
      });

      await expect(sessions()).resolves.toMatchObject({ available: true });

      expect(analytics.requests.map((request) => request.path)).toEqual([
        ROLLUP_SCHEMA_PATH,
        SCHEMA_PATH,
        QUERY_PATH,
        QUERY_PATH,
        QUERY_PATH,
        QUERY_PATH,
        QUERY_PATH,
      ]);
      expect(queriesSeenAtFirstAnswer).toBe(3);
      const docs = executed(analytics).map((r) => docOf(r.body));
      expect(docs.slice(0, 3).sort()).toEqual(['daily', 'page', 'totals']);
      expect(docs.slice(3).sort()).toEqual(['bounds', 'mcp']);
    });

    it('sends the session token on every call, the own-rows predicate in every query and the model-call condition in every query but the MCP count', async () => {
      await sessions();

      for (const request of analytics.requests) {
        expect(request.headers.authorization).toBe(`Bearer ${TOKEN}`);
      }
      const queries = executed(analytics);
      expect(queries).toHaveLength(5);
      for (const request of queries) {
        const filter = JSON.stringify(
          (request.body as { filter: unknown }).filter,
        );
        expect(filter).toContain(OWN_ROWS);
        expect(filter).not.toContain('parent_deployment');
        /* MCP rows are no model calls; every other document counts those. */
        if (docOf(request.body) === 'mcp') {
          expect(filter).not.toContain('deployment_price');
          expect(filter).not.toContain('budget_outcome');
          expect(filter).toContain('"value":"tools/call"');
          expect(filter).toContain(`"value":"${SESSION_ID}"`);
        } else {
          expect(filter).toContain(`{"op":"or","args":[${PRICED},`);
          expect(filter).toContain('"name":"success"');
        }
      }
    });

    it('narrows every query but the MCP count to the budget instance, and echoes only its id', async () => {
      /* Without the cost object column, which an instance does not read. */
      analytics.setHandler(
        adas({
          schema: schemaOf([
            ...SESSION_COLUMNS,
            'budget_assignment',
            'budget_policy',
            'budget_outcome',
            ...TOKEN_COLUMNS,
            'mcp_method',
          ]),
        }),
      );

      const result = await sessions(UsageHistoryPeriod.Week, INSTANCE);

      expect(result.available).toBe(true);
      expect(result.budget).toEqual(INSTANCE);
      const docs = executed(analytics).map((request) => ({
        doc: docOf(request.body),
        filter: JSON.stringify((request.body as { filter: unknown }).filter),
      }));
      expect(docs.map(({ doc }) => doc).sort()).toEqual([
        'bounds',
        'daily',
        'mcp',
        'page',
        'totals',
      ]);
      for (const { doc, filter } of docs) {
        expect(filter).toContain(OWN_ROWS);
        if (doc === 'mcp') {
          expect(filter).not.toContain('budget_');
        } else {
          expect(filter).toContain(
            '{"op":"eq","args":[{"type":"field","name":"budget_assignment"},{"type":"value","value_type":"string","value":"engineering/alice"}]}',
          );
          expect(filter).not.toContain('deployment_price');
          expect(filter).not.toContain('budget_cost_object');
        }
      }
    });

    it('narrows every query to the budget, and echoes it', async () => {
      await expect(
        sessions(UsageHistoryPeriod.Week, BUDGET),
      ).resolves.toMatchObject({ available: true, budget: BUDGET });

      const queries = executed(analytics);
      const mcp = queries.filter((request) => docOf(request.body) === 'mcp');
      expect(mcp).toHaveLength(1);
      expect(JSON.stringify(mcp[0].body)).not.toContain('budget_');
      for (const request of queries.filter(
        (query) => docOf(query.body) !== 'mcp',
      )) {
        const filter = JSON.stringify(
          (request.body as { filter: unknown }).filter,
        );
        expect(filter).toContain('"value":"engineering"');
        expect(filter).toContain('"value":"policies/company/pro"');
        expect(filter).toContain('"value":"paid"');
        expect(filter).not.toContain('deployment_price');
        expect(filter).not.toContain('parent_deployment');
      }
    });

    it.each(['prompt_tokens', 'cached_prompt_tokens'])(
      'omits the session tokens, names no token column and warns once when the schema hides %s',
      async (hidden) => {
        analytics.setHandler(
          adas({
            schema: schemaOf(
              [...USER_SCOPE_COLUMNS, ...TOKEN_COLUMNS, 'mcp_method'].filter(
                (name) => name !== hidden,
              ),
            ),
          }),
        );

        const result = await sessions();

        expect(result).toMatchObject({ available: true });
        expect(result.sessions?.[0]).not.toHaveProperty('promptTokens');
        expect(result.sessions?.[0]).not.toHaveProperty('cachedPromptTokens');
        const page = executed(analytics).find(
          (request) => docOf(request.body) === 'page',
        );
        expect(JSON.stringify(page?.body)).not.toContain('prompt_tokens');
        expect(logs.warn).toHaveBeenCalledOnce();
        const line = String(logs.warn.mock.calls[0][0]);
        expect(line).toContain('Usage sessions (week)');
        expect(line).toContain('promptTokens, cachedPromptTokens');
        /* A hidden event_kind, which the MCP count reads too, is named once. */
        expect(occurrences(line, hidden)).toBe(1);
      },
    );

    it('sends the token sums in the page when the schema lists their columns', async () => {
      await sessions();

      const page = executed(analytics).find(
        (request) => docOf(request.body) === 'page',
      );
      const aliases = (page?.body as { select: { as: string }[] }).select.map(
        (column) => column.as,
      );
      expect(aliases.slice(-2)).toEqual([
        'usage_prompt_tokens',
        'usage_cached_tokens',
      ]);
    });

    it('reads a null token sum as zero', async () => {
      analytics.setHandler(
        adas({
          queries: {
            page: rows({
              ...(EXAMPLE.page.body as { rows: object[] }).rows[0],
              usage_prompt_tokens: null,
              usage_cached_tokens: null,
            }),
          },
        }),
      );

      await expect(sessions()).resolves.toMatchObject({
        sessions: [{ promptTokens: 0, cachedPromptTokens: 0 }],
      });
    });

    it('answers unavailable for a malformed token sum, since the page is required', async () => {
      analytics.setHandler(
        adas({
          queries: {
            page: rows({
              ...(EXAMPLE.page.body as { rows: object[] }).rows[0],
              usage_prompt_tokens: -5,
            }),
          },
        }),
      );

      await expect(sessions()).resolves.toEqual({
        available: false,
        reason: 'unavailable',
      });
    });

    describe('MCP calls', () => {
      const mcpLines = () =>
        logs.warn.mock.calls.filter(([line]: unknown[]) =>
          String(line).includes('MCP calls omitted'),
        );

      it('sends no MCP count for an empty page', async () => {
        analytics.setHandler(
          adas({ queries: { page: rows(), totals: rows(), daily: rows() } }),
        );

        await sessions();

        expect(executed(analytics).map((r) => docOf(r.body))).not.toContain(
          'mcp',
        );
        expect(analytics.requests).toHaveLength(5);
      });

      it.each<[string, UsageBudgetRequest | undefined]>([
        ['for a budget', BUDGET],
        ['without a budget', undefined],
      ])(
        'sends no MCP count and names event_kind in one warn line without it, %s',
        async (_scope, budget) => {
          analytics.setHandler(
            adas({
              schema: schemaOf([
                ...new Set([
                  ...USER_SCOPE_COLUMNS.filter((name) => name !== 'event_kind'),
                  ...BUDGET_COLUMNS,
                  'prompt_tokens',
                  'cached_prompt_tokens',
                  'mcp_method',
                ]),
              ]),
            }),
          );

          const result = await sessions(UsageHistoryPeriod.Week, budget);

          expect(result.available).toBe(true);
          expect(result.sessions?.[0]).not.toHaveProperty('mcpCalls');
          expect(result.sessions?.[0]).not.toHaveProperty('promptTokens');
          expect(analytics.requests).toHaveLength(6);
          expect(logs.warn).toHaveBeenCalledOnce();
          const line = String(logs.warn.mock.calls[0][0]);
          expect(line).toContain('mcpCalls');
          expect(occurrences(line, 'event_kind')).toBe(1);
          /* Only the user scope reads the model-call rule. */
          expect(line.includes('failed calls without a price')).toBe(
            budget === undefined,
          );
          for (const request of executed(analytics)) {
            expect(JSON.stringify(request.body)).not.toContain(
              '"name":"event_kind"',
            );
          }
        },
      );

      it('sends no MCP count without mcp_method and keeps the tokens', async () => {
        analytics.setHandler(
          adas({
            schema: schemaOf([
              ...new Set([...USER_SCOPE_COLUMNS, ...TOKEN_COLUMNS]),
            ]),
          }),
        );

        const result = await sessions();

        expect(result.sessions?.[0]).toMatchObject({ promptTokens: 2840000 });
        expect(result.sessions?.[0]).not.toHaveProperty('mcpCalls');
        expect(analytics.requests).toHaveLength(6);
        expect(logs.warn).toHaveBeenCalledOnce();
        const line = String(logs.warn.mock.calls[0][0]);
        expect(line).toContain('mcpCalls omitted');
        expect(line).toContain('mcp_method');
        expect(line).not.toContain('promptTokens');
      });

      it('counts the tool calls of a truncated page, exactly its 100 listed sessions', async () => {
        const base = (EXAMPLE.page.body as { rows: Record<string, unknown>[] })
          .rows[0];
        const pageRows = Array.from({ length: 101 }, (_, index) => ({
          ...base,
          usage_session_id: `session-${String(index).padStart(3, '0')}`,
        }));
        analytics.setHandler(
          adas({
            queries: {
              page: rows(...pageRows),
              mcp: rows({
                usage_session_id: 'session-000',
                usage_mcp_calls: 2,
              }),
            },
          }),
        );

        const result = await sessions();

        expect(result.truncated).toBe(true);
        expect(result.sessions).toHaveLength(100);
        expect(result.sessions?.every((s) => s.mcpCalls !== undefined)).toBe(
          true,
        );
        expect(result.sessions?.[0]).toMatchObject({
          id: 'session-000',
          mcpCalls: 2,
        });
        const mcp = executed(analytics).find(
          (request) => docOf(request.body) === 'mcp',
        );
        const ids = JSON.stringify(mcp?.body).match(/"session-\d{3}"/g);
        expect(ids).toHaveLength(100);
        expect(ids).not.toContain('"session-100"');
        expect(mcpLines()).toHaveLength(0);
      });

      it.each<[string, FakeResponse]>([
        ['503', { status: 503 }],
        ['400', { status: 400 }],
        ['403', { status: 403 }],
        ['a timeout', { hang: true }],
        [
          'an unknown session',
          rows({ usage_session_id: 'x', usage_mcp_calls: 1 }),
        ],
        [
          'a malformed count',
          rows({ usage_session_id: SESSION_ID, usage_mcp_calls: 'x' }),
        ],
      ])(
        'keeps the sessions available without mcpCalls when the MCP count answers %s',
        async (_label, response) => {
          analytics.setHandler(adas({ queries: { mcp: response } }));

          const result = await sessions();

          expect(result).toMatchObject({
            available: true,
            totals: { sessions: 1 },
            sessions: [{ id: SESSION_ID, promptTokens: 2840000 }],
          });
          expect(result.sessions?.[0]).not.toHaveProperty('mcpCalls');
          expect(mcpLines()).toHaveLength(1);
          expect(logs.error).not.toHaveBeenCalled();
        },
      );

      it('counts zero for a listed session without MCP rows', async () => {
        analytics.setHandler(adas({ queries: { mcp: rows() } }));

        await expect(sessions()).resolves.toMatchObject({
          sessions: [{ mcpCalls: 0 }],
        });
      });
    });

    it('answers an empty list for a window without sessions', async () => {
      analytics.setHandler(
        adas({ queries: { page: rows(), totals: rows(), daily: rows() } }),
      );

      await expect(sessions()).resolves.toMatchObject({
        available: true,
        totals: { sessions: 0, turns: 0, requests: 0, spend: 0 },
        withoutSession: { requests: 0, spend: 0 },
        sessions: [],
        truncated: false,
      });
    });

    describe('time in sessions', () => {
      const boundsRequests = (): RecordedRequest[] =>
        executed(analytics).filter(
          (request) => docOf(request.body) === 'bounds',
        );

      /* The window bounds of each day-bounds read, as ISO instants, in order. */
      const boundsRanges = (): [string, string][] =>
        boundsRequests()
          .map((request) => {
            const { filter } = request.body as {
              filter: { args: { args: [unknown, { value: string }] }[] };
            };
            return [0, 1].map((index) =>
              new Date(Number(filter.args[index].args[1].value)).toISOString(),
            ) as [string, string];
          })
          .sort(([a], [b]) => a.localeCompare(b));

      /* A week whose three dates hold the given (day, session) pairs. */
      const dailyOf = (...sessions: number[]): FakeResponse =>
        rows(
          ...['2026-11-30', '2026-12-01', '2026-12-02'].map((date, index) => ({
            usage_day: date,
            usage_sessions: sessions[index] ?? 0,
          })),
        );

      it('sends no day-bounds read and reads zero for a window without sessions', async () => {
        analytics.setHandler(
          adas({ queries: { page: rows(), totals: rows(), daily: rows() } }),
        );

        const result = await sessions();

        expect(boundsRequests()).toEqual([]);
        expect(result.daily?.map((entry) => entry.durationMs)).toEqual([
          0, 0, 0,
        ]);
      });

      it('reads an ordinary week in one range, sent beside the MCP count', async () => {
        analytics.setHandler(adas({ queries: { daily: dailyOf(300, 0, 1) } }));

        await expect(sessions()).resolves.toMatchObject({ available: true });

        expect(boundsRanges()).toEqual([
          ['2026-11-30T00:00:00.000Z', '2026-12-02T10:00:00.000Z'],
        ]);
        const docs = executed(analytics).map((r) => docOf(r.body));
        expect(docs.slice(3).sort()).toEqual(['bounds', 'mcp']);
      });

      it('reads a busy week in ranges of whole days that never overlap, each one page at offset 0', async () => {
        const base = adas({ queries: { daily: dailyOf(700, 700, 1) } });
        /* The example pair of 2026-12-02 only for the range that holds that date. */
        analytics.setHandler((request) => {
          if (request.path === QUERY_PATH && docOf(request.body) === 'bounds') {
            const { filter } = request.body as {
              filter: { args: { args: [unknown, { value: string }] }[] };
            };
            const to = Number(filter.args[1].args[1].value);
            if (to <= Date.parse('2026-12-02T00:00:00.000Z')) return rows();
          }
          return base(request);
        });

        await expect(sessions()).resolves.toMatchObject({
          available: true,
          daily: [{}, {}, { durationMs: 6457887 }],
        });

        expect(boundsRanges()).toEqual([
          ['2026-11-30T00:00:00.000Z', '2026-12-01T00:00:00.000Z'],
          ['2026-12-01T00:00:00.000Z', '2026-12-02T10:00:00.000Z'],
        ]);
        for (const request of boundsRequests()) {
          expect((request.body as { page: unknown }).page).toEqual({
            type: 'offset',
            offset: 0,
            limit: 1000,
          });
        }
      });

      it('answers unavailable for a date of 1000 pairs, reads no range and logs the count and the limit', async () => {
        analytics.setHandler(adas({ queries: { daily: dailyOf(1000, 0, 1) } }));

        await expect(sessions()).resolves.toEqual({
          available: false,
          reason: 'unavailable',
        });

        expect(boundsRequests()).toEqual([]);
        expect(executed(analytics).map((r) => docOf(r.body))).not.toContain(
          'mcp',
        );
        expect(logs.error).toHaveBeenCalledOnce();
        const line = String(logs.error.mock.calls[0][0]);
        expect(line).toContain('1001 (day, session) pairs');
        expect(line).toContain('5 ranges');
        expect(line).toContain('1000 pairs');
        expect(line).toContain('(week)');
      });

      it('answers unavailable when a range comes back full', async () => {
        const fullPage = Array.from({ length: 1000 }, (_, index) => ({
          usage_day: '2026-12-02 00:00:00.000',
          usage_session_id: `s-${index}`,
          usage_first_request: '2026-12-02 08:00:00.000',
          usage_latest_request: '2026-12-02 08:00:01.000',
        }));
        analytics.setHandler(adas({ queries: { bounds: rows(...fullPage) } }));

        await expect(sessions()).resolves.toEqual({
          available: false,
          reason: 'unavailable',
        });
      });

      it.each([503, 400])(
        'answers unavailable, never forbidden, when a day-bounds read answers %i',
        async (status) => {
          analytics.setHandler(adas({ queries: { bounds: { status } } }));

          await expect(sessions()).resolves.toEqual({
            available: false,
            reason: 'unavailable',
          });
          expect(logs.error).toHaveBeenCalledOnce();
          expect(String(logs.error.mock.calls[0][0])).toContain('(week)');
        },
      );

      it('keeps the MCP count optional while the day bounds are required', async () => {
        analytics.setHandler(adas({ queries: { mcp: { status: 503 } } }));

        const result = await sessions();

        expect(result).toMatchObject({ available: true });
        expect(result.daily?.[2].durationMs).toBe(6457887);
        expect(result.sessions?.[0]).not.toHaveProperty('mcpCalls');
      });

      it('narrows the day bounds to the budget', async () => {
        await service.getUsageSessions(
          TOKEN,
          { period: UsageHistoryPeriod.Week },
          BUDGET,
        );

        const [bounds] = boundsRequests();
        const filter = JSON.stringify(
          (bounds?.body as { filter: unknown }).filter,
        );
        expect(filter).toContain('"value":"engineering"');
        expect(filter).toContain('"value":"policies/company/pro"');
        expect(filter).toContain('"value":"paid"');
        expect(filter).toContain(OWN_ROWS);
        expect(filter).not.toContain('deployment_price');
      });
    });

    describe('call concurrency', () => {
      /* Five dates of 700 pairs each: five day-bounds ranges beside the MCP count. */
      const busyMonth = () => {
        vi.setSystemTime(new Date('2026-12-05T10:00:00.000Z'));
        const base = adas({
          queries: {
            daily: rows(
              ...[1, 2, 3, 4, 5].map((day) => ({
                usage_day: `2026-12-0${day}`,
                usage_sessions: 700,
              })),
            ),
          },
        });
        return (request: RecordedRequest): FakeResponse => {
          if (request.path !== QUERY_PATH || docOf(request.body) !== 'bounds') {
            return base(request);
          }
          /* The example pair of 2026-12-02 only for the range that holds that date. */
          return JSON.stringify(request.body).includes(
            `"${Date.parse('2026-12-02T00:00:00.000Z')}"`,
          ) &&
            !JSON.stringify(request.body).includes(
              `"${Date.parse('2026-12-01T00:00:00.000Z')}"`,
            )
            ? base(request)
            : rows();
        };
      };

      /* The busy month with each query held: step 3 for `stepThreeMs`, the others 10 ms. */
      const slowBusyMonth = (stepThreeMs = 50) => {
        const answer = busyMonth();
        return async (request: RecordedRequest): Promise<FakeResponse> => {
          if (request.path === QUERY_PATH) {
            const doc = docOf(request.body);
            const isStepThree = doc === 'bounds' || doc === 'mcp';
            await new Promise((resolve) =>
              setTimeout(resolve, isStepThree ? stepThreeMs : 10),
            );
          }
          return answer(request);
        };
      };

      it('never has more than four ADAS calls of one request in flight', async () => {
        const gate = gateAnalyticsCalls(analyticsCalls, busyMonth());
        analytics.setHandler(gate.handler);

        const pending = sessions(UsageHistoryPeriod.Month);
        const inFlight = await gate.drain(pending);
        const result = await pending;

        expect(result).toMatchObject({
          available: true,
          sessions: [{ id: SESSION_ID, mcpCalls: 14 }],
        });
        expect(result.daily?.[1].durationMs).toBe(6457887);
        const docs = executed(analytics).map(({ body }) => docOf(body));
        expect(docs.slice(3).sort()).toEqual([
          'bounds',
          'bounds',
          'bounds',
          'bounds',
          'bounds',
          'mcp',
        ]);
        expect(Math.max(...inFlight)).toBeLessThanOrEqual(
          ANALYTICS_REQUEST_CONCURRENCY,
        );
        expect(inFlight).toContain(ANALYTICS_REQUEST_CONCURRENCY);
      });

      it('does not time a read out while it waits for a slot', async () => {
        /*
         * With ANALYTICS_TIMEOUT_MS at 1000, the last two reads wait 600 ms for
         * a slot and then take 600 ms themselves.
         */
        analytics.setHandler(slowBusyMonth(600));

        await expect(sessions(UsageHistoryPeriod.Month)).resolves.toMatchObject(
          { available: true },
        );
        expect(logs.error).not.toHaveBeenCalled();
      });

      it('gives each request its own four slots', async () => {
        const gate = gateAnalyticsCalls(analyticsCalls, busyMonth());
        analytics.setHandler(gate.handler);

        const inFlight = await gate.drain(
          Promise.all([
            sessions(UsageHistoryPeriod.Month),
            sessions(UsageHistoryPeriod.Month),
          ]),
        );

        expect(Math.max(...inFlight)).toBeGreaterThan(
          ANALYTICS_REQUEST_CONCURRENCY,
        );
      });

      it('passes the slot of a failed read to the next one', async () => {
        const base = slowBusyMonth();
        analytics.setHandler(async (request) => {
          const answer = await base(request);
          return request.path === QUERY_PATH && docOf(request.body) === 'bounds'
            ? { status: 503 }
            : answer;
        });

        await expect(sessions(UsageHistoryPeriod.Month)).resolves.toEqual({
          available: false,
          reason: 'unavailable',
        });
        await vi.waitFor(() => expect(executed(analytics)).toHaveLength(9));
        expect(logs.error).toHaveBeenCalledOnce();
      });
    });

    it('queries ADAS again for every request', async () => {
      await sessions(UsageHistoryPeriod.Today);
      await sessions(UsageHistoryPeriod.Today);

      expect(analytics.requests).toHaveLength(14);
    });

    it('never logs the token, a session id or row values', async () => {
      analytics.setHandler(adas({ queries: { totals: { status: 502 } } }));

      await sessions();

      expect(logged()).not.toContain(TOKEN);
      expect(logged()).not.toContain(SESSION_ID);
    });
  });

  /*
   * A schema without a column of the user scope's model-call rule narrows the
   * rule instead of answering sessions_unsupported
   * (openspec/changes/archive/2026-12-22-degrade-sessions-without-model-call-columns/design.md, D1, D4).
   */
  describe('without a model-call column', () => {
    const PRICED_OR_OUTCOME = `{"op":"or","args":[${PRICED},{"op":"ne","args":[{"type":"field","name":"budget_outcome"},{"type":"value","value_type":"string","value":""}]}]}`;

    /* Every column but `hidden`, the token and MCP columns included. */
    const schemaWithout = (...hidden: string[]): FakeResponse =>
      schemaOf(
        [
          ...new Set([...USER_SCOPE_COLUMNS, ...TOKEN_COLUMNS, 'mcp_method']),
        ].filter((name) => !hidden.includes(name)),
      );

    const ruleLines = () =>
      logs.warn.mock.calls.filter(([line]: unknown[]) =>
        String(line).includes('failed calls without a price'),
      );

    it('lists the sessions without success and logs one warn line naming it', async () => {
      analytics.setHandler(adas({ schema: schemaWithout('success') }));

      const result = await sessions();

      expect(result).toMatchObject({
        available: true,
        sessions: [expect.objectContaining({ id: SESSION_ID })],
      });
      expect(result).not.toHaveProperty('reason');
      expect(logs.warn).toHaveBeenCalledOnce();
      const line = String(logs.warn.mock.calls[0][0]);
      expect(line).toBe(
        "Usage sessions (week): failed calls without a price are not counted, the caller's " +
          'DIAL Analytics schema of dial_usage_log does not list success; add them to the ' +
          'columns allowlist of its `*` grant to read them',
      );
    });

    it.each(['event_kind', 'success', 'deployment'])(
      'counts the price or the budget outcome in every document but the MCP count without %s',
      async (hidden) => {
        analytics.setHandler(adas({ schema: schemaWithout(hidden) }));

        await sessions();

        const queries = executed(analytics);
        expect(queries.map((request) => docOf(request.body)).sort()).toEqual(
          hidden === 'event_kind'
            ? ['bounds', 'daily', 'page', 'totals']
            : ['bounds', 'daily', 'mcp', 'page', 'totals'],
        );
        for (const request of queries) {
          const filter = JSON.stringify(
            (request.body as { filter: unknown }).filter,
          );
          expect(filter).not.toContain(`"name":"${hidden}"`);
          if (docOf(request.body) !== 'mcp') {
            expect(filter).toContain(`${OWN_ROWS},${PRICED_OR_OUTCOME}`);
            expect(filter).not.toContain('"name":"success"');
          }
        }
        expect(ruleLines()).toHaveLength(1);
        expect(String(ruleLines()[0][0])).toContain(`does not list ${hidden}`);
      },
    );

    it('counts the price alone without budget_outcome, and says refused calls are not counted either', async () => {
      analytics.setHandler(adas({ schema: schemaWithout('budget_outcome') }));

      await sessions();

      for (const request of executed(analytics)) {
        if (docOf(request.body) === 'mcp') continue;
        const filter = JSON.stringify(
          (request.body as { filter: unknown }).filter,
        );
        expect(filter).toContain(`${OWN_ROWS},${PRICED}`);
        expect(filter).not.toContain('budget_outcome');
        expect(filter).not.toContain('"name":"success"');
      }
      expect(logs.warn).toHaveBeenCalledOnce();
      const line = String(logs.warn.mock.calls[0][0]);
      expect(line).toContain(
        'failed calls without a price are not counted, nor refused calls',
      );
      expect(line).toContain('does not list budget_outcome');
    });

    it('logs one line for the narrowed rule and the omitted fields, naming event_kind once', async () => {
      analytics.setHandler(
        adas({ schema: schemaWithout('event_kind', 'mcp_method') }),
      );

      const result = await sessions();

      expect(result.available).toBe(true);
      expect(logs.warn).toHaveBeenCalledOnce();
      expect(String(logs.warn.mock.calls[0][0])).toBe(
        'Usage sessions (week): failed calls without a price are not counted; ' +
          "promptTokens, cachedPromptTokens, mcpCalls omitted, the caller's DIAL Analytics " +
          'schema of dial_usage_log does not list event_kind, mcp_method; add them to the ' +
          'columns allowlist of its `*` grant to read them',
      );
    });

    it('still answers sessions_unsupported for a hidden session column, naming only that column', async () => {
      analytics.setHandler(
        adas({ schema: schemaWithout('trace_id', 'success') }),
      );

      await expect(sessions()).resolves.toEqual({
        available: false,
        reason: 'sessions_unsupported',
      });
      expect(executed(analytics)).toHaveLength(0);
      expect(logs.warn).toHaveBeenCalledOnce();
      const line = String(logs.warn.mock.calls[0][0]);
      expect(line).toContain('trace_id');
      expect(line).not.toContain('success');
    });

    it('keeps the documents of a budget and logs no rule line without success', async () => {
      analytics.setHandler(adas());
      await sessions(UsageHistoryPeriod.Week, BUDGET);
      const full = executed(analytics).map((request) => request.body);

      analytics.requests.length = 0;
      logs.warn.mockClear();
      analytics.setHandler(
        adas({
          schema: schemaOf(
            [
              ...new Set([
                ...USER_SCOPE_COLUMNS,
                ...BUDGET_COLUMNS,
                ...TOKEN_COLUMNS,
                'mcp_method',
              ]),
            ].filter((name) => name !== 'success'),
          ),
        }),
      );
      await sessions(UsageHistoryPeriod.Week, BUDGET);

      expect(executed(analytics).map((request) => request.body)).toEqual(full);
      expect(ruleLines()).toHaveLength(0);
    });
  });

  describe('unavailable states', () => {
    it('logs a refused connection as unreachable, not as a 503 ADAS never sent', async () => {
      vi.stubEnv('ANALYTICS_URL', await refusedAnalyticsUrl());
      service = buildService();

      await expect(sessions()).resolves.toEqual({
        available: false,
        reason: 'unavailable',
      });

      expect(logs.error).toHaveBeenCalledWith(
        'Usage sessions (week) unavailable: DIAL Analytics was unreachable',
      );
      /* Whole number only: the refused URL's ephemeral port may contain 503 (45503). */
      expect(logged()).not.toMatch(/\b503\b/);
      expect(logged()).not.toContain('Exception');
    });

    it('answers not_configured without any outbound request when ANALYTICS_URL is unset', async () => {
      vi.stubEnv('ANALYTICS_URL', undefined);
      service = buildService();

      await expect(sessions()).resolves.toEqual({
        available: false,
        reason: 'not_configured',
      });
      expect(analytics.requests).toHaveLength(0);
    });

    it.each(SESSION_COLUMNS)(
      'answers sessions_unsupported at warn and runs no query when the schema hides %s',
      async (hidden) => {
        analytics.setHandler(
          adas({
            schema: schemaOf(
              USER_SCOPE_COLUMNS.filter((name) => name !== hidden),
            ),
          }),
        );

        await expect(sessions()).resolves.toEqual({
          available: false,
          reason: 'sessions_unsupported',
        });
        expect(executed(analytics)).toHaveLength(0);
        expect(logs.warn).toHaveBeenCalledOnce();
        expect(JSON.stringify(logs.warn.mock.calls)).toContain(hidden);
      },
    );

    it('reports the missing session columns before the missing budget columns', async () => {
      analytics.setHandler(adas({ schema: schemaOf(['deployment']) }));

      await expect(sessions(UsageHistoryPeriod.Week, BUDGET)).resolves.toEqual({
        available: false,
        reason: 'sessions_unsupported',
      });
      expect(executed(analytics)).toHaveLength(0);
    });

    it('answers budget_unsupported at warn and runs no query without the budget columns', async () => {
      analytics.setHandler(adas({ schema: schemaOf(SESSION_COLUMNS) }));

      await expect(sessions(UsageHistoryPeriod.Week, BUDGET)).resolves.toEqual({
        available: false,
        reason: 'budget_unsupported',
      });
      expect(executed(analytics)).toHaveLength(0);
      expect(logs.warn).toHaveBeenCalledOnce();
      expect(String(logs.warn.mock.calls[0][0])).toContain(
        '`sensitive` clearance',
      );
    });

    it('answers budget_unsupported for an instance when only the assignment is hidden, after reading only the two schemas', async () => {
      await expect(
        sessions(UsageHistoryPeriod.Week, INSTANCE),
      ).resolves.toEqual({ available: false, reason: 'budget_unsupported' });
      expect(analytics.requests.map((request) => request.path)).toEqual([
        ROLLUP_SCHEMA_PATH,
        SCHEMA_PATH,
      ]);
      expect(logs.warn).toHaveBeenCalledOnce();
      const line = String(logs.warn.mock.calls[0][0]);
      expect(line).toContain('does not list budget_assignment;');
      expect(line).toContain('`*` grant on dial_usage_log');
      expect(line).not.toContain(INSTANCE.budget);

      await expect(
        sessions(UsageHistoryPeriod.Week, BUDGET),
      ).resolves.toMatchObject({ available: true, budget: BUDGET });
    });

    it('reports the missing session columns before the missing assignment', async () => {
      analytics.setHandler(adas({ schema: schemaOf(BUDGET_COLUMNS) }));

      await expect(
        sessions(UsageHistoryPeriod.Week, INSTANCE),
      ).resolves.toEqual({ available: false, reason: 'sessions_unsupported' });
      expect(executed(analytics)).toHaveLength(0);
    });

    it('needs no budget cost object or policy without a budget', async () => {
      analytics.setHandler(adas({ schema: schemaOf(USER_SCOPE_COLUMNS) }));

      await expect(sessions()).resolves.toMatchObject({ available: true });
    });

    it('needs none of the model-call columns but budget_outcome for a budget', async () => {
      analytics.setHandler(
        adas({ schema: schemaOf([...SESSION_COLUMNS, ...BUDGET_COLUMNS]) }),
      );

      await expect(
        sessions(UsageHistoryPeriod.Week, BUDGET),
      ).resolves.toMatchObject({ available: true, budget: BUDGET });
    });

    it.each<[string, FakeResponse, string, 'warn' | 'error']>([
      ['403', { status: 403 }, 'forbidden', 'warn'],
      ['404', { status: 404 }, 'forbidden', 'warn'],
      ['502', { status: 502 }, 'unavailable', 'error'],
    ])(
      'answers a schema read failing with %s with %s and no query',
      async (_, schema, reason, level) => {
        analytics.setHandler(adas({ schema }));

        await expect(sessions()).resolves.toEqual({
          available: false,
          reason,
        });
        expect(executed(analytics)).toHaveLength(0);
        /* The transport also logs the raw status; the route logs once. */
        const own = logs[level].mock.calls.filter(([line]: unknown[]) =>
          String(line).startsWith('Usage sessions (week)'),
        );
        expect(own).toHaveLength(1);
      },
    );

    it.each<[string, Doc, FakeResponse, string]>([
      ['401', 'page', { status: 401 }, 'forbidden'],
      ['403', 'totals', { status: 403 }, 'forbidden'],
      ['404', 'daily', { status: 404 }, 'forbidden'],
      ['400', 'daily', { status: 400 }, 'forbidden'],
      ['503', 'totals', { status: 503 }, 'unavailable'],
      ['a timeout', 'page', { hang: true }, 'unavailable'],
      [
        'a malformed page cell',
        'page',
        rows({ usage_session_id: '', usage_session_source: 'chat_id' }),
        'unavailable',
      ],
      [
        'a malformed totals key',
        'totals',
        rows({ usage_has_session: 'x' }),
        'unavailable',
      ],
    ])(
      'answers %s to the %s query with %s and no partial data',
      async (_, doc, response, reason) => {
        analytics.setHandler(adas({ queries: { [doc]: response } }));

        await expect(sessions()).resolves.toEqual({
          available: false,
          reason,
        });
      },
    );

    it('refuses an ADAS that rejects the own-rows filter, with the hint and no retry', async () => {
      analytics.setHandler(
        adas({
          queries: {
            page: { status: 400 },
            totals: { status: 400 },
            daily: { status: 400 },
          },
        }),
      );

      await expect(sessions()).resolves.toEqual({
        available: false,
        reason: 'forbidden',
      });
      const docs = executed(analytics).map((request) => docOf(request.body));
      expect(new Set(docs).size).toBe(docs.length);
      for (const request of executed(analytics)) {
        expect(JSON.stringify(request.body)).toContain(OWN_ROWS);
      }
      const warned = JSON.stringify(logs.warn.mock.calls);
      expect(warned).toContain('ai-dial-analytics#86');
      expect(warned).toContain('column policy hides `user_hash`');
      expect(logs.error).not.toHaveBeenCalled();
    });

    it('logs one error line with the period and the ADAS status when a query fails', async () => {
      analytics.setHandler(adas({ queries: { page: { status: 502 } } }));

      await sessions(UsageHistoryPeriod.Month);

      expect(logs.error).toHaveBeenCalledOnce();
      const line = JSON.stringify(logs.error.mock.calls);
      expect(line).toContain('Usage sessions (month)');
      expect(line).toContain('502');
    });
  });
  describe('one date', () => {
    const DAY = '2026-12-01';
    const DAY_SESSION = '5b0e7f42-1d3a-4e6b-8c9d-7a2f1e0d3c4b';

    /* The rows ADAS answers for 2026-12-01 alone: two sessions of that date. */
    const DAY_ROWS: Record<Doc, FakeResponse> = {
      page: rows(
        {
          usage_session_id: DAY_SESSION,
          usage_session_source: 'chat_id',
          usage_client: 'chat',
          usage_first_request: '2026-12-01 21:00:00.000',
          usage_latest_request: '2026-12-01 21:30:00.500',
          usage_latest_request_rank: '2026-12-01T21:30:00.500Z',
          usage_turns: 2,
          usage_requests: 3,
          usage_spend: '0.300000000000',
          usage_prompt_tokens: 4000,
          usage_cached_tokens: 1000,
        },
        {
          usage_session_id: SESSION_ID,
          usage_session_source: 'x-claude-code-session-id',
          usage_client: 'claudecode',
          usage_first_request: '2026-12-01 08:00:00.000',
          usage_latest_request: '2026-12-01 08:10:00.000',
          usage_latest_request_rank: '2026-12-01T08:10:00.000Z',
          usage_turns: 1,
          usage_requests: 2,
          usage_spend: '0.020000000000',
          usage_prompt_tokens: 900,
          usage_cached_tokens: 800,
        },
      ),
      totals: rows(
        {
          usage_has_session: true,
          usage_sessions: 2,
          usage_turns: 3,
          usage_requests: 5,
          usage_spend: '0.320000000000',
        },
        {
          usage_has_session: false,
          usage_sessions: 1,
          usage_turns: 1,
          usage_requests: 1,
          usage_spend: '0.010000000000',
        },
      ),
      daily: rows({ usage_day: DAY, usage_sessions: 2 }),
      bounds: rows(
        {
          usage_day: `${DAY} 00:00:00.000`,
          usage_session_id: SESSION_ID,
          usage_first_request: '2026-12-01 08:00:00.000',
          usage_latest_request: '2026-12-01 08:10:00.000',
        },
        {
          usage_day: `${DAY} 00:00:00.000`,
          usage_session_id: DAY_SESSION,
          usage_first_request: '2026-12-01 21:00:00.000',
          usage_latest_request: '2026-12-01 21:30:00.500',
        },
      ),
      mcp: rows(
        { usage_session_id: DAY_SESSION, usage_mcp_calls: 5 },
        { usage_session_id: SESSION_ID, usage_mcp_calls: 0 },
      ),
    };

    const dayAdas = (queries: Partial<Record<Doc, FakeResponse>> = {}) =>
      adas({ queries: { ...DAY_ROWS, ...queries } });

    /* The `[from, to)` bounds of a query document, as ISO instants. */
    const boundsOf = (request: RecordedRequest): [string, string] => {
      const { filter } = request.body as {
        filter: { args: { args: [unknown, { value: string }] }[] };
      };
      return [0, 1].map((index) =>
        new Date(Number(filter.args[index].args[1].value)).toISOString(),
      ) as [string, string];
    };

    it('answers a past date with its sessions, one daily entry and the date echoed', async () => {
      analytics.setHandler(dayAdas());

      await expect(sessionsOn(DAY)).resolves.toEqual({
        available: true,
        period: {
          date: DAY,
          from: '2026-12-01T00:00:00.000Z',
          to: '2026-12-02T00:00:00.000Z',
        },
        currency: 'USD',
        totals: { sessions: 2, turns: 3, requests: 5, spend: 0.32 },
        withoutSession: { requests: 1, spend: 0.01 },
        daily: [{ date: DAY, sessions: 2, durationMs: 2400500 }],
        sessions: [
          {
            id: DAY_SESSION,
            source: 'chat_id',
            client: 'chat',
            firstRequestAt: '2026-12-01T21:00:00.000Z',
            lastRequestAt: '2026-12-01T21:30:00.500Z',
            turns: 2,
            requests: 3,
            spend: 0.3,
            promptTokens: 4000,
            cachedPromptTokens: 1000,
            mcpCalls: 5,
          },
          {
            id: SESSION_ID,
            source: 'x-claude-code-session-id',
            client: 'claudecode',
            firstRequestAt: '2026-12-01T08:00:00.000Z',
            lastRequestAt: '2026-12-01T08:10:00.000Z',
            turns: 1,
            requests: 2,
            spend: 0.02,
            promptTokens: 900,
            cachedPromptTokens: 800,
            mcpCalls: 0,
          },
        ],
        truncated: false,
      });
      expect(logs.warn).not.toHaveBeenCalled();
      expect(logs.error).not.toHaveBeenCalled();
    });

    it('bounds every query by the date, so each figure counts only its rows', async () => {
      analytics.setHandler(dayAdas());

      await sessionsOn(DAY);

      const queries = executed(analytics);
      expect(queries.map((request) => docOf(request.body)).sort()).toEqual([
        'bounds',
        'daily',
        'mcp',
        'page',
        'totals',
      ]);
      for (const request of queries) {
        expect(boundsOf(request)).toEqual([
          '2026-12-01T00:00:00.000Z',
          '2026-12-02T00:00:00.000Z',
        ]);
      }
    });

    it('adds up to the date when the page is not truncated', async () => {
      analytics.setHandler(dayAdas());

      const result = await sessionsOn(DAY);

      const listed = result.sessions ?? [];
      const [entry] = result.daily ?? [];
      expect(result.totals?.sessions).toBe(entry.sessions);
      expect(result.totals?.sessions).toBe(listed.length);
      expect(result.totals?.requests).toBe(
        listed.reduce((sum, session) => sum + session.requests, 0),
      );
      expect(entry.durationMs).toBe(
        listed.reduce(
          (sum, session) =>
            sum +
            Date.parse(session.lastRequestAt) -
            Date.parse(session.firstRequestAt),
          0,
        ),
      );
    });

    it('sends the documents of period=today for the current date', async () => {
      await sessions(UsageHistoryPeriod.Today);
      const today = executed(analytics).map((request) => request.body);
      analytics.requests.length = 0;

      const result = await sessionsOn('2026-12-02');

      expect(executed(analytics).map((request) => request.body)).toEqual(today);
      expect(result.period).toEqual({
        date: '2026-12-02',
        from: '2026-12-02T00:00:00.000Z',
        to: '2026-12-02T10:00:00.000Z',
      });
    });

    it('makes seven ADAS calls in four steps on the log, with one day-bounds read over the whole date', async () => {
      analytics.setHandler(dayAdas());

      await sessionsOn(DAY);

      expect(analytics.requests).toHaveLength(7);
      const bounds = executed(analytics).filter(
        (request) => docOf(request.body) === 'bounds',
      );
      expect(bounds.map(boundsOf)).toEqual([
        ['2026-12-01T00:00:00.000Z', '2026-12-02T00:00:00.000Z'],
      ]);
    });

    it('sends no day-bounds read and no MCP count for a date without sessions', async () => {
      analytics.setHandler(
        dayAdas({
          page: rows(),
          totals: rows(),
          daily: rows(),
        }),
      );

      const result = await sessionsOn(DAY);

      expect(
        executed(analytics)
          .map((r) => docOf(r.body))
          .sort(),
      ).toEqual(['daily', 'page', 'totals']);
      expect(result.daily).toEqual([{ date: DAY, sessions: 0, durationMs: 0 }]);
    });

    it('answers unavailable with one error line for a date with 1000 sessions', async () => {
      analytics.setHandler(
        dayAdas({ daily: rows({ usage_day: DAY, usage_sessions: 1000 }) }),
      );

      await expect(sessionsOn(DAY)).resolves.toEqual({
        available: false,
        reason: 'unavailable',
      });
      expect(executed(analytics).map((r) => docOf(r.body))).not.toContain(
        'bounds',
      );
      expect(logs.error).toHaveBeenCalledOnce();
      expect(JSON.stringify(logs.error.mock.calls)).toContain('1000');
    });

    it('names the date in the error line when a query fails', async () => {
      analytics.setHandler(dayAdas({ page: { status: 502 } }));

      await sessionsOn(DAY);

      expect(logs.error).toHaveBeenCalledOnce();
      const line = JSON.stringify(logs.error.mock.calls);
      expect(line).toContain(`Usage sessions (${DAY})`);
      expect(line).toContain('502');
    });

    it('narrows every priced query of the date to the budget and echoes it', async () => {
      analytics.setHandler(dayAdas());

      const result = await sessionsOn(DAY, BUDGET);

      expect(result.budget).toEqual(BUDGET);
      for (const request of executed(analytics)) {
        const body = JSON.stringify(request.body);
        if (docOf(request.body) === 'mcp') {
          expect(body).not.toContain('budget_');
        } else {
          expect(body).toContain('"engineering"');
          expect(body).toContain('"policies/company/pro"');
        }
      }
    });
  });

  describe('sort and page size', () => {
    const pageOf = (): UsageQuery => {
      const page = executed(analytics).find(
        (request) => docOf(request.body) === 'page',
      );
      if (!page) throw new Error('No page query was sent');
      return page.body as UsageQuery;
    };

    it('sends the page in the requested sort and size, and the MCP count for that size', async () => {
      const result = await service.getUsageSessions(
        TOKEN,
        { period: UsageHistoryPeriod.Month },
        undefined,
        { sort: UsageSessionsSort.SpendDesc, limit: 50 },
      );

      expect(result.available).toBe(true);
      expect(pageOf().sort).toEqual([
        { field: 'usage_spend_rank', dir: 'desc' },
        { field: 'usage_session_id', dir: 'asc' },
      ]);
      expect(pageOf().page).toEqual({ type: 'offset', offset: 0, limit: 51 });
      const mcp = executed(analytics).find(
        (request) => docOf(request.body) === 'mcp',
      );
      expect((mcp?.body as UsageQuery).page.limit).toBe(50);
    });

    it('sends the latest-first page of 100 sessions without paging inputs', async () => {
      await sessions();

      expect(pageOf().sort).toEqual([
        { field: 'usage_latest_request_rank', dir: 'desc' },
        { field: 'usage_session_id', dir: 'asc' },
      ]);
      expect(pageOf().page.limit).toBe(101);
    });
  });

  describe('later pages on the log', () => {
    const WEEK_SPAN = { period: UsageHistoryPeriod.Week };
    /* A first page read a minute before NOW, latest first, with the MCP count. */
    const FIRST_PAGE_END = new Date(NOW.getTime() - 60 * 1000);
    const cursorOf = (
      overrides: Partial<UsageSessionsCursor> = {},
    ): UsageSessionsCursor => ({
      scope: sessionsCursorScope({
        span: WEEK_SPAN,
        from: resolveUsageWindow(UsageHistoryPeriod.Week, NOW).from,
        sort: UsageSessionsSort.LatestDesc,
      }),
      to: FIRST_PAGE_END.getTime(),
      source: UsageSessionsSource.Log,
      tokens: true,
      mcp: true,
      modelCall: UsageSessionsModelCall.Full,
      key: '2026-12-02 09:59:00.000',
      id: 'previous-session',
      ...overrides,
    });
    const laterPage = (cursor = cursorOf(), limit?: number) =>
      service.getUsageSessions(TOKEN, WEEK_SPAN, undefined, {
        cursor,
        limit,
      });
    const docs = () =>
      executed(analytics).map((request) => docOf(request.body));

    /* The example session ends at 09:58:41, before the first page's end. */
    it('reads the page after the cursor and its MCP count, with no schema, totals, daily or bounds read', async () => {
      const result = await laterPage();

      expect(analytics.requests.map((request) => request.path)).toEqual([
        QUERY_PATH,
        QUERY_PATH,
      ]);
      expect(docs()).toEqual(['page', 'mcp']);
      expect(result).toEqual({
        available: true,
        period: {
          name: 'week',
          from: '2026-11-30T00:00:00.000Z',
          to: FIRST_PAGE_END.toISOString(),
        },
        currency: 'USD',
        sessions: [
          expect.objectContaining({
            id: SESSION_ID,
            promptTokens: 2840000,
            mcpCalls: 14,
          }),
        ],
        truncated: false,
      });
    });

    it("sends the keyset and the first page's window end in the page document", async () => {
      await laterPage();

      const page = executed(analytics)[0].body as UsageQuery;
      expect(page.entity).toBe('dial_usage_log');
      expect(JSON.stringify(page.having)).toContain(
        '"value":"2026-12-02 09:59:00.000"',
      );
      expect(JSON.stringify(page.having)).toContain(
        '"value":"previous-session"',
      );
      expect(JSON.stringify(page.filter)).toContain(
        `"value":"${FIRST_PAGE_END.getTime()}"`,
      );
      expect(page.select.some(({ as }) => as === 'usage_prompt_tokens')).toBe(
        true,
      );
    });

    it('makes exactly one call when the first page read no MCP count, and keeps its fields', async () => {
      const result = await laterPage(cursorOf({ mcp: false, tokens: false }));

      expect(docs()).toEqual(['page']);
      expect(result.sessions?.[0]).not.toHaveProperty('mcpCalls');
      expect(result.sessions?.[0]).not.toHaveProperty('promptTokens');
    });

    it('gives the next cursor when more sessions follow, and none on the last page', async () => {
      analytics.setHandler(
        adas({
          queries: {
            page: rows(
              ...['b', 'a'].map((id) => ({
                ...(EXAMPLE.page.body as { rows: object[] }).rows[0],
                usage_session_id: id,
              })),
            ),
            mcp: rows(),
          },
        }),
      );

      const result = await laterPage(cursorOf(), 1);

      expect(result.truncated).toBe(true);
      expect(decodeSessionsCursor(result.nextCursor)).toEqual(
        cursorOf({ key: '2026-12-02 09:58:41.007', id: 'a' }),
      );
    });

    it('reads a 400 to the page as unavailable, not forbidden', async () => {
      analytics.setHandler(adas({ queries: { page: { status: 400 } } }));

      await expect(laterPage()).resolves.toEqual({
        available: false,
        reason: 'unavailable',
      });
      expect(logs.error).toHaveBeenCalledOnce();
      expect(logged()).toContain('(week page)');
    });

    it('reads a 404 to the page as forbidden', async () => {
      analytics.setHandler(adas({ queries: { page: { status: 404 } } }));

      await expect(laterPage()).resolves.toEqual({
        available: false,
        reason: 'forbidden',
      });
    });

    it('drops only the MCP calls when their count fails', async () => {
      analytics.setHandler(adas({ queries: { mcp: { status: 503 } } }));

      const result = await laterPage();

      expect(result.available).toBe(true);
      expect(result.sessions?.[0]).not.toHaveProperty('mcpCalls');
      expect(
        logs.warn.mock.calls.filter(([line]: unknown[]) =>
          String(line).includes('MCP calls omitted'),
        ),
      ).toHaveLength(1);
    });

    it('sends no MCP count after an empty rest of the window', async () => {
      analytics.setHandler(adas({ queries: { page: rows() } }));

      const result = await laterPage();

      expect(docs()).toEqual(['page']);
      expect(result).toMatchObject({ sessions: [], truncated: false });
      expect(result).not.toHaveProperty('nextCursor');
    });

    it('logs one debug line without the cursor, its key or any session id', async () => {
      await laterPage();

      const line = logged();
      expect(line).toContain(
        'dial_usage_log, sorted by latest_desc, 100 per page',
      );
      expect(line).not.toContain('previous-session');
      expect(line).not.toContain('09:59:00');
      expect(line).not.toContain(SESSION_ID);
    });

    it.each<[string, Partial<UsageSessionsCursor>, object]>([
      ['another sort', {}, { sort: UsageSessionsSort.SpendDesc }],
      ['another budget', {}, { budget: { budget: 'engineering/alice' } }],
    ])(
      'refuses a cursor of %s with a 400 before any ADAS call',
      async (_label, cursorChange, requestChange) => {
        const { budget, ...paging } = requestChange as {
          budget?: UsageBudgetRequest;
        };
        await expect(
          service.getUsageSessions(TOKEN, WEEK_SPAN, budget, {
            cursor: cursorOf(cursorChange),
            ...paging,
          }),
        ).rejects.toMatchObject({
          status: 400,
          response: {
            message: ['cursor belongs to another window, budget or sort'],
          },
        });
        expect(analytics.requests).toEqual([]);
      },
    );

    it("reads up to the request instant when the cursor's window end is a little ahead of this clock", async () => {
      const result = await laterPage(cursorOf({ to: NOW.getTime() + 2000 }));

      expect(result.available).toBe(true);
      expect(result.period?.to).toBe(NOW.toISOString());
    });

    it('refuses a foreign cursor before the configuration check', async () => {
      vi.stubEnv('ANALYTICS_URL', '');
      const unconfigured = buildService();

      await expect(
        unconfigured.getUsageSessions(
          TOKEN,
          { period: UsageHistoryPeriod.Month },
          undefined,
          {
            cursor: cursorOf(),
          },
        ),
      ).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('the first page cursor', () => {
    it('names the last listed session, the source and the optional fields when the page is truncated', async () => {
      analytics.setHandler(
        adas({
          queries: {
            page: rows(
              ...['b', 'a'].map((id) => ({
                ...(EXAMPLE.page.body as { rows: object[] }).rows[0],
                usage_session_id: id,
              })),
            ),
          },
        }),
      );

      const result = await service.getUsageSessions(
        TOKEN,
        { period: UsageHistoryPeriod.Week },
        undefined,
        { limit: 1 },
      );

      expect(result.truncated).toBe(true);
      expect(decodeSessionsCursor(result.nextCursor)).toEqual({
        scope: sessionsCursorScope({
          span: { period: UsageHistoryPeriod.Week },
          from: new Date('2026-11-30T00:00:00.000Z'),
          sort: UsageSessionsSort.LatestDesc,
        }),
        to: NOW.getTime(),
        source: UsageSessionsSource.Log,
        tokens: true,
        mcp: true,
        modelCall: UsageSessionsModelCall.Full,
        key: '2026-12-02 09:58:41.007',
        id: 'a',
      });
    });

    it('leaves the cursor out, with one warn naming no id, when the last session id is too long for one', async () => {
      /* Over 6000 bytes of UTF-8: its cursor would pass 8192 characters. */
      const longId = 'x'.repeat(7000);
      analytics.setHandler(
        adas({
          queries: {
            page: rows(
              ...[longId, 'y'].map((id) => ({
                ...(EXAMPLE.page.body as { rows: object[] }).rows[0],
                usage_session_id: id,
              })),
            ),
            mcp: rows(),
          },
        }),
      );

      const result = await service.getUsageSessions(
        TOKEN,
        { period: UsageHistoryPeriod.Week },
        undefined,
        { limit: 1 },
      );

      expect(result.truncated).toBe(true);
      expect(result).not.toHaveProperty('nextCursor');
      const omitted = logs.warn.mock.calls.filter(([line]: unknown[]) =>
        String(line).includes('nextCursor omitted'),
      );
      expect(omitted).toHaveLength(1);
      expect(logged()).not.toContain(longId);
    });

    it('gives no cursor to a page that holds every session', async () => {
      expect(await sessions()).not.toHaveProperty('nextCursor');
    });

    /*
     * The narrowed model-call rule of a log first page travels in its cursor,
     * so a later page, which reads no schema, sends the same rule
     * (openspec/changes/archive/2026-12-22-degrade-sessions-without-model-call-columns/design.md, D3).
     */
    it('names the narrowed model-call rule, and the later page sends it with no schema read and no rule warn', async () => {
      analytics.setHandler(
        adas({
          schema: schemaOf(
            [
              ...new Set([
                ...USER_SCOPE_COLUMNS,
                ...TOKEN_COLUMNS,
                'mcp_method',
              ]),
            ].filter((name) => name !== 'budget_outcome'),
          ),
          queries: {
            page: rows(
              ...['b', 'a'].map((id) => ({
                ...(EXAMPLE.page.body as { rows: object[] }).rows[0],
                usage_session_id: id,
              })),
            ),
            mcp: rows(),
          },
        }),
      );
      const span = { period: UsageHistoryPeriod.Week };

      const first = await service.getUsageSessions(TOKEN, span, undefined, {
        limit: 1,
      });
      const cursor = decodeSessionsCursor(first.nextCursor);

      expect(cursor).toMatchObject({
        source: UsageSessionsSource.Log,
        modelCall: UsageSessionsModelCall.Priced,
      });
      analytics.requests.length = 0;
      logs.warn.mockClear();

      const later = await service.getUsageSessions(TOKEN, span, undefined, {
        limit: 1,
        cursor,
      });

      expect(later.available).toBe(true);
      expect(analytics.requests.map((request) => request.path)).not.toContain(
        SCHEMA_PATH,
      );
      const page = executed(analytics).find(
        (request) => docOf(request.body) === 'page',
      );
      const filter = JSON.stringify((page?.body as { filter: unknown }).filter);
      expect(filter).toContain(`${OWN_ROWS},${PRICED},`);
      expect(filter).not.toContain('budget_outcome');
      expect(filter).not.toContain('"name":"success"');
      expect(logs.warn).not.toHaveBeenCalled();
    });

    it('names no model-call rule in the cursor of a first page with every column', async () => {
      analytics.setHandler(
        adas({
          queries: {
            page: rows(
              ...['b', 'a'].map((id) => ({
                ...(EXAMPLE.page.body as { rows: object[] }).rows[0],
                usage_session_id: id,
              })),
            ),
          },
        }),
      );

      const result = await service.getUsageSessions(
        TOKEN,
        { period: UsageHistoryPeriod.Week },
        undefined,
        { limit: 1 },
      );

      expect(
        JSON.parse(
          Buffer.from(result.nextCursor ?? '', 'base64url').toString('utf8'),
        ),
      ).not.toHaveProperty('mc');
    });
  });
});
