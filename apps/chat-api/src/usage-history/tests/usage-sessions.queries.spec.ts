import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import {
  buildClientSplitQuery,
  buildDailyTopModelsQuery,
  buildDailyTotalsQuery,
  buildModelRankingQuery,
  buildPaidSpendTotalsQuery,
  buildSessionDailyQuery,
  buildSessionMcpCallsQuery,
  buildSessionPageQuery,
  buildSessionTotalsQuery,
  buildTokenTotalsQuery,
  OWN_ROWS_PREDICATE,
  type UsageBudget,
  type UsageQuery,
} from '../queries/usage-history.queries';
import { UsageHistoryBudgetBreakdown } from '../types/usage-history-budget-breakdown';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { resolveUsageComparison, resolveUsageWindow } from '../usage-period';

const NOW = new Date('2026-11-18T14:05:09.120Z');
const MONTH = resolveUsageWindow(UsageHistoryPeriod.Month, NOW);

const BUDGET: UsageBudget = {
  costObject: 'engineering',
  policy: 'policies/company/pro',
  breakdown: UsageHistoryBudgetBreakdown.Model,
};

const GOLDEN = JSON.parse(
  readFileSync(join(__dirname, 'usage-sessions.queries.golden.json'), 'utf8'),
) as Record<'user' | 'budget', Record<string, string>>;

/* The MCP count takes no budget; the golden file holds it in user scope only. */
const MCP_SESSION_IDS = ['session-a', "o'brien"];

const sessionDocuments = (budget?: UsageBudget) => ({
  sessionPage: JSON.stringify(
    buildSessionPageQuery(MONTH, budget, { tokens: false }),
  ),
  sessionPageWithTokens: JSON.stringify(
    buildSessionPageQuery(MONTH, budget, { tokens: true }),
  ),
  sessionTotals: JSON.stringify(buildSessionTotalsQuery(MONTH, budget)),
  sessionDaily: JSON.stringify(buildSessionDailyQuery(MONTH, budget)),
  ...(budget === undefined && {
    sessionMcpCalls: JSON.stringify(
      buildSessionMcpCallsQuery(MONTH, MCP_SESSION_IDS),
    ),
  }),
});

const SCOPES: [string, UsageBudget | undefined][] = [
  ['user scope', undefined],
  ['budget scope', BUDGET],
];

type Builder = (window: typeof MONTH, budget?: UsageBudget) => UsageQuery;

const BUILDERS: [string, Builder][] = [
  [
    'session page',
    (window, budget) =>
      buildSessionPageQuery(window, budget, { tokens: false }),
  ],
  ['session totals', buildSessionTotalsQuery],
  ['session daily', buildSessionDailyQuery],
];

const field = (name: string) => ({ type: 'field', name });

const PRICED_ROW = {
  op: 'ne',
  args: [
    field('deployment_price'),
    { type: 'value', value_type: 'null', value: null },
  ],
};

const HAS_SESSION_ID = {
  op: 'ne',
  args: [
    field('usage_client_identity.client_session_id'),
    { type: 'value', value_type: 'string', value: '' },
  ],
};

const budgetEquals = (name: string, value: string) => ({
  op: 'eq',
  args: [field(name), { type: 'value', value_type: 'string', value }],
});

const BUDGET_PREDICATES = [
  budgetEquals('budget_cost_object', 'engineering'),
  budgetEquals('budget_policy', 'policies/company/pro'),
  budgetEquals('budget_outcome', 'paid'),
];

/* The spec's "The session page document", for its week window. */
const SPEC_SESSION_PAGE = {
  entity: 'dial_usage_log',
  mode: 'aggregate',
  filter: {
    op: 'and',
    args: [
      {
        op: 'ge',
        args: [
          field('request_time'),
          { type: 'value', value_type: 'timestamp', value: '1795996800000' },
        ],
      },
      {
        op: 'lt',
        args: [
          field('request_time'),
          { type: 'value', value_type: 'timestamp', value: '1796205600000' },
        ],
      },
      {
        op: 'eq',
        args: [field('user_hash'), { type: 'param', name: 'caller.user_hash' }],
      },
      PRICED_ROW,
      HAS_SESSION_ID,
    ],
  },
  select: [
    {
      expr: field('usage_client_identity.client_session_id'),
      as: 'usage_session_id',
    },
    {
      expr: {
        type: 'fn',
        name: 'max',
        args: [field('usage_client_identity.client_session_source')],
      },
      as: 'usage_session_source',
    },
    {
      expr: {
        type: 'fn',
        name: 'max',
        args: [field('usage_client_identity.client_type')],
      },
      as: 'usage_client',
    },
    {
      expr: {
        type: 'fn',
        name: 'to_string',
        args: [{ type: 'fn', name: 'min', args: [field('request_time')] }],
      },
      as: 'usage_first_request',
    },
    {
      expr: {
        type: 'fn',
        name: 'to_string',
        args: [{ type: 'fn', name: 'max', args: [field('request_time')] }],
      },
      as: 'usage_latest_request',
    },
    {
      expr: { type: 'fn', name: 'max', args: [field('request_time')] },
      as: 'usage_latest_request_rank',
    },
    {
      expr: {
        type: 'fn',
        name: 'count',
        distinct: true,
        args: [field('trace_id')],
      },
      as: 'usage_turns',
    },
    { expr: { type: 'fn', name: 'count', args: [] }, as: 'usage_requests' },
    {
      expr: {
        type: 'fn',
        name: 'to_string',
        args: [{ type: 'fn', name: 'sum', args: [field('deployment_price')] }],
      },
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

/* Column names a sessions document must never read: personal data or payloads. */
const SENSITIVE_NAMES = [
  'user_email',
  'user_display_name',
  'jwt_display_name',
  'jwt_preferred_username',
  'user_ref',
  'user_refs',
  'jwt_user_id',
  'dial_usage_log_payload',
  'request_body',
  'response_body',
];

describe('usage sessions queries', () => {
  it.each([
    ['user', undefined],
    ['budget', BUDGET],
  ] as const)(
    'builds the %s-scope documents byte for byte as the golden file',
    (key, budget) => {
      expect(sessionDocuments(budget)).toEqual(GOLDEN[key]);
    },
  );

  it('builds the session page document of the specification', () => {
    const week = resolveUsageWindow(
      UsageHistoryPeriod.Week,
      new Date('2026-12-02T10:00:00.000Z'),
    );
    expect(buildSessionPageQuery(week, undefined, { tokens: false })).toEqual(
      SPEC_SESSION_PAGE,
    );
  });

  describe.each(SCOPES)('in %s', (_label, budget) => {
    const scope = budget ? BUDGET_PREDICATES : [];

    it.each(BUILDERS)(
      'puts the own-rows predicate right after the window bounds of the %s',
      (_name, build) => {
        const { args } = build(MONTH, budget).filter;
        expect(args[2]).toEqual(OWN_ROWS_PREDICATE);
        expect(args.slice(3, 3 + scope.length)).toEqual(scope);
        expect(args[3 + scope.length]).toEqual(PRICED_ROW);
      },
    );

    it('ends the page and daily filters with the non-empty session id', () => {
      for (const query of [
        buildSessionPageQuery(MONTH, budget, { tokens: false }),
        buildSessionDailyQuery(MONTH, budget),
      ]) {
        expect(query.filter.args).toHaveLength(5 + scope.length);
        expect(query.filter.args.at(-1)).toEqual(HAS_SESSION_ID);
      }
    });

    it('keeps the totals filter free of the session-id comparison', () => {
      const { args } = buildSessionTotalsQuery(MONTH, budget).filter;
      expect(args).toHaveLength(4 + scope.length);
      expect(args).not.toContainEqual(HAS_SESSION_ID);
    });

    it.each(BUILDERS)(
      'has no root-span predicate in the %s',
      (_name, build) => {
        expect(JSON.stringify(build(MONTH, budget))).not.toContain(
          'parent_deployment',
        );
      },
    );

    it.each(BUILDERS)(
      'holds no user identifier or sensitive column in the %s',
      (_name, build) => {
        const text = JSON.stringify(build(MONTH, budget));
        for (const name of SENSITIVE_NAMES) {
          expect(text).not.toContain(name);
        }
        /* The only user condition is the own-rows caller value. */
        expect(text.match(/user_hash/g)).toHaveLength(2);
        expect(text).toContain(JSON.stringify(OWN_ROWS_PREDICATE));
      },
    );

    it.each(BUILDERS)(
      'differs only in the timestamp literals between periods in the %s',
      (_name, build) => {
        const today = resolveUsageWindow(UsageHistoryPeriod.Today, NOW);
        const strip = (query: UsageQuery) =>
          JSON.stringify(query).replace(/"value":"\d+"/g, '"value":"T"');
        expect(build(MONTH, budget)).not.toEqual(build(today, budget));
        expect(strip(build(MONTH, budget))).toBe(strip(build(today, budget)));
      },
    );
  });

  describe.each(SCOPES)('the page with tokens in %s', (_label, budget) => {
    const tokenSum = (column: string, as: string) => ({
      expr: {
        type: 'fn',
        name: 'sum',
        args: [
          {
            type: 'fn',
            name: 'if',
            args: [
              {
                type: 'fn',
                name: 'equals',
                args: [
                  field('event_kind'),
                  { type: 'value', value_type: 'string', value: 'embedding' },
                ],
              },
              { type: 'value', value_type: 'integer', value: '0' },
              field(column),
            ],
          },
        ],
      },
      as,
    });

    it('is the page without tokens plus exactly the two token sums', () => {
      const plain = buildSessionPageQuery(MONTH, budget, { tokens: false });
      const withTokens = buildSessionPageQuery(MONTH, budget, {
        tokens: true,
      });
      expect(withTokens).toEqual({
        ...plain,
        select: [
          ...plain.select,
          tokenSum('prompt_tokens', 'usage_prompt_tokens'),
          tokenSum('cached_prompt_tokens', 'usage_cached_tokens'),
        ],
      });
    });

    it('names no token column without tokens', () => {
      const text = JSON.stringify(
        buildSessionPageQuery(MONTH, budget, { tokens: false }),
      );
      for (const name of [
        'prompt_tokens',
        'cached_prompt_tokens',
        'event_kind',
      ]) {
        expect(text).not.toContain(name);
      }
    });
  });

  it('groups the totals by whether a row has a session id, at most two rows', () => {
    const query = buildSessionTotalsQuery(MONTH);
    expect(query.select[0]).toEqual({
      expr: {
        type: 'fn',
        name: 'not_empty',
        args: [field('usage_client_identity.client_session_id')],
      },
      as: 'usage_has_session',
    });
    expect(query.group_by).toEqual(['usage_has_session']);
    expect(query.page.limit).toBe(2);
  });

  it('counts the distinct sessions of each day, at most 31 rows', () => {
    const query = buildSessionDailyQuery(MONTH);
    expect(query.select[1]).toEqual({
      expr: {
        type: 'fn',
        name: 'count',
        distinct: true,
        args: [field('usage_client_identity.client_session_id')],
      },
      as: 'usage_sessions',
    });
    expect(query.group_by).toEqual(['usage_day']);
    expect(query.page.limit).toBe(31);
  });

  describe('the MCP call count', () => {
    it('filters on the bounds, the own-rows predicate, tool calls and the listed ids only', () => {
      const { args } = buildSessionMcpCallsQuery(MONTH, MCP_SESSION_IDS).filter;
      expect(args).toHaveLength(6);
      expect(args[2]).toEqual(OWN_ROWS_PREDICATE);
      expect(args[3]).toEqual(budgetEquals('event_kind', 'mcp'));
      /* Only tool calls: not initialize, tools/list or notifications. */
      expect(args[4]).toEqual(budgetEquals('mcp_method', 'tools/call'));
      expect(args[5]).toEqual({
        op: 'in',
        args: [
          field('usage_client_identity.client_session_id'),
          {
            type: 'array',
            items: MCP_SESSION_IDS.map((value) => ({
              type: 'value',
              value_type: 'string',
              value,
            })),
          },
        ],
      });
      const text = JSON.stringify(args);
      expect(text).not.toContain('deployment_price');
      expect(text).not.toContain('budget_');
    });

    it('counts rows per session, at most one row per listed session', () => {
      const query = buildSessionMcpCallsQuery(MONTH, MCP_SESSION_IDS);
      expect(query.select).toEqual([
        {
          expr: field('usage_client_identity.client_session_id'),
          as: 'usage_session_id',
        },
        {
          expr: { type: 'fn', name: 'count', args: [] },
          as: 'usage_mcp_calls',
        },
      ]);
      expect(query.group_by).toEqual(['usage_session_id']);
      expect(query.page.limit).toBe(100);
    });

    it.each([0, 101])('throws for %i session ids', (count) => {
      const ids = Array.from({ length: count }, (_, index) => `s${index}`);
      expect(() => buildSessionMcpCallsQuery(MONTH, ids)).toThrow(
        /1 to 100 session ids/,
      );
    });

    it('accepts a full page of 100 ids', () => {
      const ids = Array.from({ length: 100 }, (_, index) => `s${index}`);
      expect(() => buildSessionMcpCallsQuery(MONTH, ids)).not.toThrow();
    });
  });

  it('adds no distinct key to any history or totals document', () => {
    const { current } = resolveUsageComparison(UsageHistoryPeriod.Month, NOW);
    for (const budget of [undefined, BUDGET]) {
      const documents = [
        buildDailyTotalsQuery(MONTH, budget),
        buildModelRankingQuery(MONTH, budget),
        buildDailyTopModelsQuery(MONTH, ['gpt-4o'], budget),
        buildClientSplitQuery(MONTH, budget),
        buildTokenTotalsQuery(MONTH, budget),
        buildPaidSpendTotalsQuery(current),
      ];
      for (const document of documents) {
        expect(JSON.stringify(document)).not.toContain('distinct');
      }
    }
  });
});
