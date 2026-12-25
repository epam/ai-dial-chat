import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import {
  buildClientSplitQuery,
  buildDailyTopModelsQuery,
  buildDailyTotalsQuery,
  buildModelRankingQuery,
  buildPaidSpendTotalsQuery,
  buildDailyClientSplitQuery,
  buildSessionDailyQuery,
  buildSessionDayBoundsQuery,
  buildSessionMcpCallsQuery,
  buildSessionPageQuery,
  buildSessionTotalsQuery,
  buildTokenTotalsQuery,
  OWN_ROWS_PREDICATE,
  type UsageBudget,
  type UsageQuery,
  LOG_SOURCE,
} from '../queries/usage-history.queries';
import { UsageHistoryBudgetBreakdown } from '../types/usage-history-budget-breakdown';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageSessionsModelCall } from '../types/usage-sessions-model-call';
import {
  resolveUsageComparison,
  resolveUsageDayWindow,
  resolveUsageWindow,
} from '../usage-period';

/* The whole model-call rule, which a schema with every model-call column allows. */
const FULL = UsageSessionsModelCall.Full;

const NOW = new Date('2026-11-18T14:05:09.120Z');
const MONTH = resolveUsageWindow(UsageHistoryPeriod.Month, NOW);
/* A range of whole days inside MONTH, as the day-bounds planner cuts one. */
const DAY_RANGE = {
  from: new Date('2026-11-05T00:00:00.000Z'),
  to: new Date('2026-11-08T00:00:00.000Z'),
};

const BUDGET: UsageBudget = {
  costObject: 'engineering',
  policy: 'policies/company/pro',
  breakdown: UsageHistoryBudgetBreakdown.Model,
};

const GOLDEN = JSON.parse(
  readFileSync(join(__dirname, 'usage-sessions.queries.golden.json'), 'utf8'),
) as Record<'user' | 'budget', Record<string, string>> & {
  day: Record<'user' | 'budget', Record<string, string>>;
};

/* The one date `date=2026-11-17` names at NOW: a whole past day inside MONTH. */
const DAY = resolveUsageDayWindow('2026-11-17', NOW);

/* The MCP count takes no budget; the golden file holds it in user scope only. */
const MCP_SESSION_IDS = ['session-a', "o'brien"];

const sessionDocuments = (budget?: UsageBudget) => ({
  sessionPage: JSON.stringify(
    buildSessionPageQuery(MONTH, budget, { modelCall: FULL, tokens: false }),
  ),
  sessionPageWithTokens: JSON.stringify(
    buildSessionPageQuery(MONTH, budget, { modelCall: FULL, tokens: true }),
  ),
  sessionTotals: JSON.stringify(buildSessionTotalsQuery(MONTH, budget, FULL)),
  sessionDaily: JSON.stringify(buildSessionDailyQuery(MONTH, budget, FULL)),
  sessionDayBounds: JSON.stringify(
    buildSessionDayBoundsQuery(MONTH, budget, FULL),
  ),
  sessionDayBoundsRange: JSON.stringify(
    buildSessionDayBoundsQuery(DAY_RANGE, budget, FULL),
  ),
  ...(budget === undefined && {
    sessionMcpCalls: JSON.stringify(
      buildSessionMcpCallsQuery(MONTH, MCP_SESSION_IDS),
    ),
  }),
});

/* The documents of a `date` request: every S query of the route, over DAY. */
const dayDocuments = (budget?: UsageBudget) => ({
  sessionPage: JSON.stringify(
    buildSessionPageQuery(DAY, budget, { modelCall: FULL, tokens: false }),
  ),
  sessionPageWithTokens: JSON.stringify(
    buildSessionPageQuery(DAY, budget, { modelCall: FULL, tokens: true }),
  ),
  sessionTotals: JSON.stringify(buildSessionTotalsQuery(DAY, budget, FULL)),
  sessionDaily: JSON.stringify(buildSessionDailyQuery(DAY, budget, FULL)),
  sessionDayBounds: JSON.stringify(
    buildSessionDayBoundsQuery(DAY, budget, FULL),
  ),
  ...(budget === undefined && {
    sessionMcpCalls: JSON.stringify(
      buildSessionMcpCallsQuery(DAY, MCP_SESSION_IDS),
    ),
  }),
});

/* A timestamp literal of a document, as JSON.stringify writes it. */
const literal = (instant: Date): string => `"${instant.getTime()}"`;

const SCOPES: [string, UsageBudget | undefined][] = [
  ['user scope', undefined],
  ['budget scope', BUDGET],
];

type Builder = (window: typeof MONTH, budget?: UsageBudget) => UsageQuery;

const BUILDERS: [string, Builder][] = [
  [
    'session page',
    (window, budget) =>
      buildSessionPageQuery(window, budget, { modelCall: FULL, tokens: false }),
  ],
  [
    'session totals',
    (window, budget) => buildSessionTotalsQuery(window, budget, FULL),
  ],
  [
    'session daily',
    (window, budget) => buildSessionDailyQuery(window, budget, FULL),
  ],
  [
    'session day bounds',
    (window, budget) => buildSessionDayBoundsQuery(window, budget, FULL),
  ],
];

const field = (name: string) => ({ type: 'field', name });

const stringValue = (value: string) => ({
  type: 'value',
  value_type: 'string',
  value,
});
const FALSE = { type: 'value', value_type: 'boolean', value: 'false' };

/* The spec's model-call condition of the log's user scope. */
const MODEL_CALL = {
  op: 'or',
  args: [
    {
      op: 'ne',
      args: [
        field('deployment_price'),
        { type: 'value', value_type: 'null', value: null },
      ],
    },
    { op: 'ne', args: [field('budget_outcome'), stringValue('')] },
    {
      op: 'and',
      args: [
        {
          op: 'in',
          args: [
            field('event_kind'),
            {
              type: 'array',
              items: [stringValue('llm_call'), stringValue('embedding')],
            },
          ],
        },
        { op: 'eq', args: [field('success'), FALSE] },
        {
          op: 'eq',
          args: [
            {
              type: 'fn',
              name: 'starts_with',
              args: [field('deployment'), stringValue('applications/')],
            },
            FALSE,
          ],
        },
      ],
    },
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
      MODEL_CALL,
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

  it.each([
    ['user', undefined],
    ['budget', BUDGET],
  ] as const)(
    'builds the %s-scope documents of one date byte for byte as the golden file',
    (key, budget) => {
      expect(dayDocuments(budget)).toEqual(GOLDEN.day[key]);
    },
  );

  it.each([
    ['user', undefined],
    ['budget', BUDGET],
  ] as const)(
    'builds the %s-scope documents of one date as the month documents with only the two timestamp literals replaced',
    (_key, budget) => {
      const month = new Map(Object.entries(sessionDocuments(budget)));
      for (const [name, document] of Object.entries(dayDocuments(budget))) {
        const monthDocument = month.get(name) ?? '';
        expect(monthDocument.split(literal(MONTH.from))).toHaveLength(2);
        expect(monthDocument.split(literal(MONTH.to))).toHaveLength(2);
        expect(document).toBe(
          monthDocument
            .replace(literal(MONTH.from), '"1794873600000"')
            .replace(literal(MONTH.to), '"1794960000000"'),
        );
      }
    },
  );

  it('builds the session page document of the specification', () => {
    const week = resolveUsageWindow(
      UsageHistoryPeriod.Week,
      new Date('2026-12-02T10:00:00.000Z'),
    );
    expect(
      buildSessionPageQuery(week, undefined, {
        modelCall: FULL,
        tokens: false,
      }),
    ).toEqual(SPEC_SESSION_PAGE);
  });

  describe.each(SCOPES)('in %s', (_label, budget) => {
    const scope = budget ? BUDGET_PREDICATES : [MODEL_CALL];

    it.each(BUILDERS)(
      'puts the own-rows predicate right after the window bounds of the %s, then the counted rows',
      (_name, build) => {
        const { args } = build(MONTH, budget).filter;
        expect(args[2]).toEqual(OWN_ROWS_PREDICATE);
        expect(args.slice(3, 3 + scope.length)).toEqual(scope);
      },
    );

    it.each(BUILDERS)(
      'tests the price only inside the model-call condition of the %s',
      (_name, build) => {
        const { args } = build(MONTH, budget).filter;
        const others = budget ? args : args.filter((_, index) => index !== 3);
        expect(JSON.stringify(others)).not.toContain('deployment_price');
      },
    );

    it('ends the page, daily and day-bounds filters with the non-empty session id', () => {
      for (const query of [
        buildSessionPageQuery(MONTH, budget, {
          modelCall: FULL,
          tokens: false,
        }),
        buildSessionDailyQuery(MONTH, budget, FULL),
        buildSessionDayBoundsQuery(MONTH, budget, FULL),
      ]) {
        expect(query.filter.args).toHaveLength(4 + scope.length);
        expect(query.filter.args.at(-1)).toEqual(HAS_SESSION_ID);
      }
    });

    it('keeps the totals filter free of the session-id comparison', () => {
      const { args } = buildSessionTotalsQuery(MONTH, budget, FULL).filter;
      expect(args).toHaveLength(3 + scope.length);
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
              {
                type: 'fn',
                name: 'if',
                args: [
                  {
                    type: 'fn',
                    name: 'not_empty',
                    args: [
                      {
                        type: 'fn',
                        name: 'to_string',
                        args: [field('deployment_price')],
                      },
                    ],
                  },
                  field(column),
                  { type: 'value', value_type: 'integer', value: '0' },
                ],
              },
            ],
          },
        ],
      },
      as,
    });

    it('is the page without tokens plus exactly the two token sums', () => {
      const plain = buildSessionPageQuery(MONTH, budget, {
        modelCall: FULL,
        tokens: false,
      });
      const withTokens = buildSessionPageQuery(MONTH, budget, {
        modelCall: FULL,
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

    it("names no token column without tokens, and event_kind only in the user scope's condition", () => {
      const query = buildSessionPageQuery(MONTH, budget, {
        modelCall: FULL,
        tokens: false,
      });
      const text = JSON.stringify(query);
      for (const name of ['prompt_tokens', 'cached_prompt_tokens']) {
        expect(text).not.toContain(name);
      }
      expect(JSON.stringify(query.select)).not.toContain('event_kind');
      expect(text.includes('event_kind')).toBe(budget === undefined);
    });
  });

  it('groups the totals by whether a row has a session id, at most two rows', () => {
    const query = buildSessionTotalsQuery(MONTH, undefined, FULL);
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
    const query = buildSessionDailyQuery(MONTH, undefined, FULL);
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

  describe('the day bounds', () => {
    it.each(SCOPES)(
      'filters exactly the rows the daily series counts, in %s',
      (_label, budget) => {
        expect(buildSessionDayBoundsQuery(MONTH, budget, FULL).filter).toEqual(
          buildSessionDailyQuery(MONTH, budget, FULL).filter,
        );
      },
    );

    it('selects the day, the session id and the text of its first and last request, grouped and sorted by both', () => {
      const query = buildSessionDayBoundsQuery(MONTH, undefined, FULL);

      expect(query.select).toEqual([
        buildSessionDailyQuery(MONTH, undefined, FULL).select[0],
        {
          expr: field('usage_client_identity.client_session_id'),
          as: 'usage_session_id',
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
      ]);
      expect(query.group_by).toEqual(['usage_day', 'usage_session_id']);
      expect(query.sort).toEqual([
        { field: 'usage_day', dir: 'asc' },
        { field: 'usage_session_id', dir: 'asc' },
      ]);
      expect(query.page).toEqual({ type: 'offset', offset: 0, limit: 1000 });
    });

    it('reads a range of days by its own bounds and differs from the whole window only in the timestamp literals', () => {
      const range = buildSessionDayBoundsQuery(DAY_RANGE, BUDGET, FULL);
      const month = buildSessionDayBoundsQuery(MONTH, BUDGET, FULL);
      const stripTimestamps = (query: object) =>
        JSON.stringify(query).replace(
          /"value_type":"timestamp","value":"\d+"/g,
          '"value_type":"timestamp","value":"<ms>"',
        );

      expect(JSON.stringify(range.filter.args.slice(0, 2))).toContain(
        `"value":"${DAY_RANGE.from.getTime()}"`,
      );
      expect(JSON.stringify(range.filter.args.slice(0, 2))).toContain(
        `"value":"${DAY_RANGE.to.getTime()}"`,
      );
      expect(stripTimestamps(range)).toBe(stripTimestamps(month));
      expect(range.page.offset).toBe(0);
    });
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
        buildDailyTotalsQuery(MONTH, budget, LOG_SOURCE),
        buildModelRankingQuery(MONTH, budget, LOG_SOURCE),
        buildDailyTopModelsQuery(MONTH, ['gpt-4o'], budget, LOG_SOURCE),
        buildClientSplitQuery(MONTH, budget, LOG_SOURCE),
        buildDailyClientSplitQuery(MONTH, ['chat'], budget, LOG_SOURCE),
        buildTokenTotalsQuery(MONTH, budget, LOG_SOURCE),
        buildPaidSpendTotalsQuery(current, LOG_SOURCE),
      ];
      for (const document of documents) {
        expect(JSON.stringify(document)).not.toContain('distinct');
      }
    }
  });
});
