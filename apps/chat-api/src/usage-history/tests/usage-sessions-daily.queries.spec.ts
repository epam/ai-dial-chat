import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import {
  buildDailySessionBoundsQuery,
  buildDailySessionCountsQuery,
  buildDailySessionMcpCallsQuery,
  buildDailySessionPageQuery,
  buildDailySessionTotalsQuery,
  OWN_ROWS_PREDICATE,
  SESSION_MODEL_CALL_FIELDS,
  SESSIONS_DAILY_MCP_FIELDS,
  SESSIONS_DAILY_TOKEN_FIELDS,
  sessionsDailyFields,
  type UsageBudgetRequest,
  type UsageExpr,
  type UsageQuery,
} from '../queries/usage-history.queries';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { resolveUsageDayWindow, resolveUsageWindow } from '../usage-period';

/*
 * The documents of the sessions route on `user_sessions_daily` (R1-R5), pinned
 * byte for byte (openspec/changes/archive/2026-12-18-read-sessions-from-daily-rollup/design.md, D2, D3).
 */

const NOW = new Date('2026-11-18T14:05:09.120Z');
const MONTH = resolveUsageWindow(UsageHistoryPeriod.Month, NOW);
/* The one date `date=2026-11-17` names at NOW. */
const DAY = resolveUsageDayWindow('2026-11-17', NOW);
/* A range of whole days inside MONTH, as the day-bounds planner cuts one. */
const DAY_RANGE = {
  from: new Date('2026-11-05T00:00:00.000Z'),
  to: new Date('2026-11-08T00:00:00.000Z'),
};
const BY_POLICY = { costObject: 'engineering', policy: 'policies/company/pro' };
const INSTANCE = { budget: 'engineering/alice' };
const MCP_SESSION_IDS = ['session-a', "o'brien"];

type Scope = 'user' | 'policy' | 'instance';

const SCOPES: [Scope, UsageBudgetRequest | undefined][] = [
  ['user', undefined],
  ['policy', BY_POLICY],
  ['instance', INSTANCE],
];

const documentsOf = (
  window: typeof MONTH,
  budget: UsageBudgetRequest | undefined,
  withRange: boolean,
): Record<string, UsageQuery> => ({
  sessionPage: buildDailySessionPageQuery(window, budget, { tokens: false }),
  sessionPageWithTokens: buildDailySessionPageQuery(window, budget, {
    tokens: true,
  }),
  sessionTotals: buildDailySessionTotalsQuery(window, budget),
  sessionBounds: buildDailySessionBoundsQuery(window, budget),
  ...(withRange && {
    sessionBoundsRange: buildDailySessionBoundsQuery(DAY_RANGE, budget),
  }),
  sessionCounts: buildDailySessionCountsQuery(window, budget),
  ...(budget === undefined && {
    sessionMcpCalls: buildDailySessionMcpCallsQuery(window, MCP_SESSION_IDS),
  }),
});

const asText = (documents: Record<string, UsageQuery>) =>
  Object.fromEntries(
    Object.entries(documents).map(([name, query]) => [
      name,
      JSON.stringify(query),
    ]),
  );

const GOLDEN = JSON.parse(
  readFileSync(
    join(__dirname, 'usage-sessions-daily.queries.golden.json'),
    'utf8',
  ),
) as Record<'month' | 'day', Record<Scope, Record<string, string>>>;

/* Every field a document names, in its filter and its columns. */
const fieldsOf = (query: UsageQuery): Set<string> => {
  const names = new Set<string>();
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(visit);
    } else if (node !== null && typeof node === 'object') {
      const expr = node as UsageExpr;
      if (expr.type === 'field') names.add(expr.name);
      Object.values(node).forEach(visit);
    }
  };
  visit(query.filter);
  visit(query.select);
  return names;
};

const literal = (instant: Date) => `"${instant.getTime()}"`;

const field = (name: string) => ({ type: 'field', name });
const value = (value_type: string, text: string) => ({
  type: 'value',
  value_type,
  value: text,
});
const fn = (name: string, ...args: object[]) => ({ type: 'fn', name, args });

/* The spec's "The rollup page document", for its week window. */
const SPEC_PAGE = {
  entity: 'user_sessions_daily',
  mode: 'aggregate',
  filter: {
    op: 'and',
    args: [
      {
        op: 'eq',
        args: [field('user_hash'), { type: 'param', name: 'caller.user_hash' }],
      },
      {
        op: 'ge',
        args: [field('day'), value('timestamp', '1795996800000')],
      },
      {
        op: 'lt',
        args: [field('day'), value('timestamp', '1796205600000')],
      },
      { op: 'ne', args: [field('model_calls'), value('integer', '0')] },
      { op: 'ne', args: [field('client_session_id'), value('string', '')] },
    ],
  },
  select: [
    { expr: field('client_session_id'), as: 'usage_session_id' },
    {
      expr: fn('max', field('client_session_source')),
      as: 'usage_session_source',
    },
    { expr: fn('max', field('root_client_type')), as: 'usage_client' },
    {
      expr: fn('to_string', fn('min', field('first_request_at'))),
      as: 'usage_first_request',
    },
    {
      expr: fn('to_string', fn('max', field('last_request_at'))),
      as: 'usage_latest_request',
    },
    {
      expr: fn('max', field('last_request_at')),
      as: 'usage_latest_request_rank',
    },
    {
      expr: fn('array_length', fn('groupUniqArrayArray', field('trace_ids'))),
      as: 'usage_turns',
    },
    { expr: fn('sum', field('model_calls')), as: 'usage_requests' },
    {
      expr: fn('to_string', fn('sum', field('spend'))),
      as: 'usage_spend',
    },
  ],
  group_by: ['usage_session_id'],
  sort: [
    { field: 'usage_latest_request_rank', dir: 'desc' },
    { field: 'usage_session_id', dir: 'asc' },
  ],
  page: { type: 'offset', offset: 0, limit: 101 },
};

/* Columns of `dial_usage_log` and its enrichment that no rollup document may name. */
const LOG_COLUMNS = [
  'request_time',
  'deployment_price',
  'trace_id',
  'event_kind',
  'mcp_method',
  'parent_deployment',
  'success',
];

describe('usage sessions rollup queries', () => {
  it.each(SCOPES)(
    'builds the %s-scope documents of the month and of a date byte for byte as the golden file',
    (scope, budget) => {
      expect(asText(documentsOf(MONTH, budget, true))).toEqual(
        GOLDEN.month[scope],
      );
      expect(asText(documentsOf(DAY, budget, false))).toEqual(
        GOLDEN.day[scope],
      );
    },
  );

  it.each(SCOPES)(
    'builds the %s-scope documents of a date as the month documents with only the two timestamp literals replaced',
    (_scope, budget) => {
      const month = asText(documentsOf(MONTH, budget, false));
      for (const [name, document] of Object.entries(
        asText(documentsOf(DAY, budget, false)),
      )) {
        expect(month[name].split(literal(MONTH.from))).toHaveLength(2);
        expect(document).toBe(
          month[name]
            .replace(literal(MONTH.from), literal(DAY.from))
            .replace(literal(MONTH.to), literal(DAY.to)),
        );
      }
    },
  );

  it('builds the rollup page document of the specification', () => {
    const week = resolveUsageWindow(
      UsageHistoryPeriod.Week,
      new Date('2026-12-02T10:00:00.000Z'),
    );
    expect(
      buildDailySessionPageQuery(week, undefined, { tokens: false }),
    ).toEqual(SPEC_PAGE);
  });

  describe.each(SCOPES)('in %s scope', (_scope, budget) => {
    const documents = Object.values(documentsOf(MONTH, budget, true));

    it('puts the own-rows predicate first and the window on day second and third', () => {
      for (const query of documents) {
        expect(query.entity).toBe('user_sessions_daily');
        expect(query.filter.args[0]).toEqual(OWN_ROWS_PREDICATE);
        for (const [index, op] of [
          [1, 'ge'],
          [2, 'lt'],
        ] as const) {
          const comparison = query.filter.args[index] as {
            op: string;
            args: unknown[];
          };
          expect(comparison.op).toBe(op);
          expect(comparison.args[0]).toEqual(field('day'));
        }
      }
    });

    it('names no column of the usage log', () => {
      for (const query of documents) {
        const names = fieldsOf(query);
        for (const column of LOG_COLUMNS) {
          expect(names.has(column)).toBe(false);
        }
        expect([...names].some((name) => name.includes('.'))).toBe(false);
      }
    });

    it('names only the required rollup columns and the optional ones', () => {
      const allowed = new Set([
        ...sessionsDailyFields(budget),
        ...SESSIONS_DAILY_TOKEN_FIELDS,
        ...SESSIONS_DAILY_MCP_FIELDS,
      ]);
      for (const query of documents) {
        expect(
          [...fieldsOf(query)].filter((name) => !allowed.has(name)),
        ).toEqual([]);
      }
    });

    it('names a token column only in the page with tokens', () => {
      const { sessionPageWithTokens, ...others } = documentsOf(
        MONTH,
        budget,
        true,
      );
      expect([...fieldsOf(sessionPageWithTokens)]).toEqual(
        expect.arrayContaining([...SESSIONS_DAILY_TOKEN_FIELDS]),
      );
      for (const query of Object.values(others)) {
        for (const column of SESSIONS_DAILY_TOKEN_FIELDS) {
          expect(fieldsOf(query).has(column)).toBe(false);
        }
      }
    });
  });

  /*
   * The rollup's `model_calls` already applies the model-call rule, so a
   * user-scope read needs none of the log columns of that rule and never
   * narrows it (openspec/changes/archive/2026-12-22-degrade-sessions-without-model-call-columns/design.md, D5).
   */
  it('requires and names no column of the log model-call rule in user scope', () => {
    expect(
      sessionsDailyFields().filter((name) =>
        (SESSION_MODEL_CALL_FIELDS as readonly string[]).includes(name),
      ),
    ).toEqual([]);
    for (const query of Object.values(documentsOf(MONTH, undefined, true))) {
      for (const column of SESSION_MODEL_CALL_FIELDS) {
        expect(fieldsOf(query).has(column)).toBe(false);
      }
    }
  });

  it('narrows a budget instance with an empty assignment and no NULL test', () => {
    const text = JSON.stringify(
      buildDailySessionPageQuery(MONTH, INSTANCE, { tokens: false }),
    );
    expect(text).toContain(
      '{"op":"or","args":[{"op":"eq","args":[{"type":"field","name":"budget_assignment"},{"type":"value","value_type":"string","value":"engineering/alice"}]},{"op":"and","args":[{"op":"eq","args":[{"type":"field","name":"budget_assignment"},{"type":"value","value_type":"string","value":""}]},{"op":"eq","args":[{"type":"field","name":"budget_policy"},{"type":"value","value_type":"string","value":"engineering/alice"}]}]}]}',
    );
    expect(text).not.toContain('"value_type":"null"');
    expect(text).not.toContain('budget_cost_object');
  });

  describe('the MCP sum', () => {
    const query = buildDailySessionMcpCallsQuery(MONTH, MCP_SESSION_IDS);

    it('filters on the own rows, the window, the listed ids and rows with tool calls only', () => {
      expect(query.filter.args).toHaveLength(5);
      expect(query.filter.args[3]).toEqual({
        op: 'in',
        args: [
          field('client_session_id'),
          {
            type: 'array',
            items: MCP_SESSION_IDS.map((id) => value('string', id)),
          },
        ],
      });
      expect(query.filter.args[4]).toEqual({
        op: 'ne',
        args: [field('mcp_tool_calls'), value('integer', '0')],
      });
      expect(JSON.stringify(query)).not.toContain('budget_');
      expect(JSON.stringify(query)).not.toContain('model_calls');
    });

    it('sums the tool calls per session, at most one row per listed session', () => {
      expect(query.select).toEqual([
        { expr: field('client_session_id'), as: 'usage_session_id' },
        { expr: fn('sum', field('mcp_tool_calls')), as: 'usage_mcp_calls' },
      ]);
      expect(query.page.limit).toBe(100);
    });

    it.each([0, 101])('refuses %i session ids', (count) => {
      expect(() =>
        buildDailySessionMcpCallsQuery(
          MONTH,
          Array.from({ length: count }, (_value, index) => `s${index}`),
        ),
      ).toThrow();
    });
  });

  it('reads the (day, session) bounds of a range by its own bounds, at most 1000 rows', () => {
    const range = buildDailySessionBoundsQuery(DAY_RANGE);
    expect(range.page).toEqual({ type: 'offset', offset: 0, limit: 1000 });
    expect(range.group_by).toEqual(['usage_day', 'usage_session_id']);
    expect(JSON.stringify(range)).toContain(literal(DAY_RANGE.from));
    expect(JSON.stringify(range)).toContain(literal(DAY_RANGE.to));
  });
});
