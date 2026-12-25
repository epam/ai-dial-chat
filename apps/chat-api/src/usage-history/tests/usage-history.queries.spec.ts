import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import {
  buildClientSplitQuery,
  buildDailyClientSplitQuery,
  buildDailyTopModelsQuery,
  buildDailyTotalsQuery,
  buildDailyUnattributedQuery,
  buildModelRankingQuery,
  buildPaidSpendTotalsQuery,
  buildServedByQuery,
  buildSessionTotalsQuery,
  buildTokenTotalsQuery,
  BUDGET_FIELDS,
  OWN_ROWS_PREDICATE,
  TOKEN_FIELDS,
  type UsageBudget,
  LOG_SOURCE,
} from '../queries/usage-history.queries';
import { UsageHistoryBudgetBreakdown } from '../types/usage-history-budget-breakdown';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageSessionsModelCall } from '../types/usage-sessions-model-call';
import { resolveUsageComparison, resolveUsageWindow } from '../usage-period';

/* The whole model-call rule, which a schema with every model-call column allows. */
const FULL = UsageSessionsModelCall.Full;

const NOW = new Date('2026-11-18T14:05:09.120Z');
const MONTH = resolveUsageWindow(UsageHistoryPeriod.Month, NOW);
const FROM_MS = String(Date.parse('2026-11-01T00:00:00.000Z'));
const TO_MS = String(NOW.getTime());

const field = (name: string) => ({ type: 'field', name });

const WINDOW_AND_ROOT = [
  {
    op: 'ge',
    args: [
      field('request_time'),
      { type: 'value', value_type: 'timestamp', value: FROM_MS },
    ],
  },
  {
    op: 'lt',
    args: [
      field('request_time'),
      { type: 'value', value_type: 'timestamp', value: TO_MS },
    ],
  },
  {
    op: 'eq',
    args: [field('user_hash'), { type: 'param', name: 'caller.user_hash' }],
  },
  {
    op: 'eq',
    args: [
      field('parent_deployment'),
      { type: 'value', value_type: 'null', value: null },
    ],
  },
];

/* The priced-row conjunct: the price column is not null. */
const pricedRow = (column: string) => ({
  op: 'ne',
  args: [field(column), { type: 'value', value_type: 'null', value: null }],
});

/* The row names the deployment it reached. */
const REACHED_DEPLOYMENT = {
  op: 'ne',
  args: [
    field('deployment'),
    { type: 'value', value_type: 'string', value: '' },
  ],
};

/* The user-scope filter of Q1-Q6 and Q8: root spans that reached a deployment. */
const USER_FILTER = [...WINDOW_AND_ROOT, REACHED_DEPLOYMENT];

const DAY = {
  expr: {
    type: 'fn',
    name: 'to_string',
    args: [
      {
        type: 'fn',
        name: 'date_trunc',
        args: [
          { type: 'value', value_type: 'string', value: 'day' },
          field('request_time'),
        ],
      },
    ],
  },
  as: 'usage_day',
};

const SPEND = {
  expr: {
    type: 'fn',
    name: 'to_string',
    args: [{ type: 'fn', name: 'sum', args: [field('total_price')] }],
  },
  as: 'usage_spend',
};

const SPEND_RANK = {
  expr: { type: 'fn', name: 'sum', args: [field('total_price')] },
  as: 'usage_spend_rank',
};

const REQUESTS = {
  expr: { type: 'fn', name: 'count', args: [] },
  as: 'usage_requests',
};

const LATEST_REQUEST = {
  expr: {
    type: 'fn',
    name: 'to_string',
    args: [{ type: 'fn', name: 'max', args: [field('request_time')] }],
  },
  as: 'usage_latest_request',
};

const BUDGET: UsageBudget = {
  costObject: 'engineering',
  policy: 'policies/company/pro',
  breakdown: UsageHistoryBudgetBreakdown.Model,
};

const ROOT_BUDGET: UsageBudget = {
  ...BUDGET,
  breakdown: UsageHistoryBudgetBreakdown.Root,
};

const ROOT_NESTED_BUDGET: UsageBudget = {
  ...BUDGET,
  breakdown: UsageHistoryBudgetBreakdown.RootNested,
};

/* The ranked client types of the per-day client split examples. */
const TOP_CLIENTS = ['chat', 'unknown', 'claudecode'];

/*
 * The four documents as JSON, captured from the builders before the root
 * breakdown existed: user scope and `model` must stay byte-identical.
 */
const GOLDEN = JSON.parse(
  readFileSync(join(__dirname, 'usage-history.queries.golden.json'), 'utf8'),
) as Record<'user' | 'model', Record<string, string>>;

const goldenDocuments = (budget?: UsageBudget) => ({
  dailyTotals: JSON.stringify(buildDailyTotalsQuery(MONTH, budget, LOG_SOURCE)),
  modelRanking: JSON.stringify(
    buildModelRankingQuery(MONTH, budget, LOG_SOURCE),
  ),
  dailyTopModels: JSON.stringify(
    buildDailyTopModelsQuery(MONTH, ['gpt-4o', "o'brien"], budget, LOG_SOURCE),
  ),
  clientSplit: JSON.stringify(buildClientSplitQuery(MONTH, budget, LOG_SOURCE)),
  tokenTotals: JSON.stringify(buildTokenTotalsQuery(MONTH, budget, LOG_SOURCE)),
  dailyClientSplit: JSON.stringify(
    buildDailyClientSplitQuery(MONTH, TOP_CLIENTS, budget, LOG_SOURCE),
  ),
});

/* The paid-row predicates of BUDGET, after the window and own-rows conjuncts. */
const budgetEquals = (name: string, value: string) => ({
  op: 'eq',
  args: [field(name), { type: 'value', value_type: 'string', value }],
});

/* The budget-scope filter of Q1-Q6 and Q8: every row the budget paid for. */
const BUDGET_FILTER = [
  ...WINDOW_AND_ROOT.slice(0, 3),
  budgetEquals('budget_cost_object', 'engineering'),
  budgetEquals('budget_policy', 'policies/company/pro'),
  budgetEquals('budget_outcome', 'paid'),
];

const PAID_SPEND = {
  expr: {
    type: 'fn',
    name: 'to_string',
    args: [{ type: 'fn', name: 'sum', args: [field('deployment_price')] }],
  },
  as: 'usage_spend',
};

const PAID_SPEND_RANK = {
  expr: { type: 'fn', name: 'sum', args: [field('deployment_price')] },
  as: 'usage_spend_rank',
};

const ALL_QUERIES = (window = MONTH, budget?: UsageBudget) => [
  buildDailyTotalsQuery(window, budget, LOG_SOURCE),
  buildModelRankingQuery(window, budget, LOG_SOURCE),
  buildDailyTopModelsQuery(window, ['gpt-4o'], budget, LOG_SOURCE),
  buildClientSplitQuery(window, budget, LOG_SOURCE),
  buildDailyClientSplitQuery(window, TOP_CLIENTS, budget, LOG_SOURCE),
];

/* Every `eq`/`ne` that compares `user_hash` with anything, at any depth. */
const userHashComparisons = (node: unknown): unknown[] => {
  if (Array.isArray(node)) return node.flatMap(userHashComparisons);
  if (node == null || typeof node !== 'object') return [];
  const { op, args } = node as { op?: unknown; args?: unknown };
  const isUserHashComparison =
    (op === 'eq' || op === 'ne') &&
    Array.isArray(args) &&
    args.some(
      (arg) =>
        (arg as { type?: unknown; name?: unknown })?.type === 'field' &&
        (arg as { name?: unknown }).name === 'user_hash',
    );
  return [
    ...(isUserHashComparison ? [node] : []),
    ...Object.values(node).flatMap(userHashComparisons),
  ];
};

describe('usage history queries', () => {
  it('builds the daily totals query', () => {
    expect(buildDailyTotalsQuery(MONTH, undefined, LOG_SOURCE)).toEqual({
      entity: 'dial_usage_log',
      mode: 'aggregate',
      filter: { op: 'and', args: USER_FILTER },
      select: [DAY, SPEND, REQUESTS, LATEST_REQUEST],
      group_by: ['usage_day'],
      sort: [{ field: 'usage_day', dir: 'asc' }],
      page: { type: 'offset', offset: 0, limit: 31 },
    });
  });

  it('builds the model ranking query, sorted by numeric spend', () => {
    expect(buildModelRankingQuery(MONTH, undefined, LOG_SOURCE)).toEqual({
      entity: 'dial_usage_log',
      mode: 'aggregate',
      filter: { op: 'and', args: USER_FILTER },
      select: [
        { expr: field('deployment'), as: 'deployment' },
        SPEND,
        SPEND_RANK,
        REQUESTS,
      ],
      group_by: ['deployment'],
      sort: [
        { field: 'usage_spend_rank', dir: 'desc', nulls: 'last' },
        { field: 'usage_requests', dir: 'desc' },
        { field: 'deployment', dir: 'asc' },
      ],
      page: { type: 'offset', offset: 0, limit: 1000 },
    });
  });

  it('builds the per-day top models query with the ranked names as string literals', () => {
    expect(
      buildDailyTopModelsQuery(
        MONTH,
        ['gpt-4o', "o'brien"],
        undefined,
        LOG_SOURCE,
      ),
    ).toEqual({
      entity: 'dial_usage_log',
      mode: 'aggregate',
      filter: {
        op: 'and',
        args: [
          ...USER_FILTER,
          {
            op: 'in',
            args: [
              field('deployment'),
              {
                type: 'array',
                items: [
                  { type: 'value', value_type: 'string', value: 'gpt-4o' },
                  { type: 'value', value_type: 'string', value: "o'brien" },
                ],
              },
            ],
          },
        ],
      },
      select: [
        DAY,
        { expr: field('deployment'), as: 'deployment' },
        SPEND,
        REQUESTS,
      ],
      group_by: ['usage_day', 'deployment'],
      sort: [
        { field: 'usage_day', dir: 'asc' },
        { field: 'deployment', dir: 'asc' },
      ],
      page: { type: 'offset', offset: 0, limit: 310 },
    });
  });

  it('builds the client split query over the enrichment field', () => {
    expect(buildClientSplitQuery(MONTH, undefined, LOG_SOURCE)).toEqual({
      entity: 'dial_usage_log',
      mode: 'aggregate',
      filter: { op: 'and', args: USER_FILTER },
      select: [
        {
          expr: field('usage_client_identity.client_type'),
          as: 'usage_client',
        },
        SPEND,
        SPEND_RANK,
        REQUESTS,
      ],
      group_by: ['usage_client'],
      sort: [{ field: 'usage_spend_rank', dir: 'desc', nulls: 'last' }],
      page: { type: 'offset', offset: 0, limit: 100 },
    });
  });

  it('builds the per-day client split query with the ranked client types as string literals', () => {
    const stringValue = (value: string) => ({
      type: 'value',
      value_type: 'string',
      value,
    });

    expect(
      buildDailyClientSplitQuery(MONTH, TOP_CLIENTS, undefined, LOG_SOURCE),
    ).toEqual({
      entity: 'dial_usage_log',
      mode: 'aggregate',
      filter: {
        op: 'and',
        args: [
          ...USER_FILTER,
          {
            op: 'in',
            args: [
              field('usage_client_identity.client_type'),
              {
                type: 'array',
                items: [
                  stringValue('chat'),
                  stringValue(''),
                  stringValue('claudecode'),
                ],
              },
            ],
          },
        ],
      },
      select: [
        DAY,
        {
          expr: field('usage_client_identity.client_type'),
          as: 'usage_client',
        },
        SPEND,
        REQUESTS,
      ],
      group_by: ['usage_day', 'usage_client'],
      sort: [
        { field: 'usage_day', dir: 'asc' },
        { field: 'usage_client', dir: 'asc' },
      ],
      page: { type: 'offset', offset: 0, limit: 310 },
    });
  });

  it.each([0, 11])(
    'refuses a per-day client query for %i client types',
    (count) => {
      const clients = Array.from({ length: count }, (_, index) => `c-${index}`);

      expect(() =>
        buildDailyClientSplitQuery(MONTH, clients, undefined, LOG_SOURCE),
      ).toThrow(/1 to 10 client types/);
    },
  );

  it('sends one literal per client type, unknown as the empty value, so a month stays within 310 rows', () => {
    const clients = [
      'unknown',
      ...Array.from({ length: 9 }, (_, index) => `c-${index}`),
    ];
    const [, list] = buildDailyClientSplitQuery(
      MONTH,
      clients,
      undefined,
      LOG_SOURCE,
    ).filter.args.at(-1)!.args as [unknown, { items: { value: string }[] }];

    expect(list.items.map((item) => item.value)).toEqual([
      '',
      ...clients.slice(1),
    ]);
    expect(list.items.length * 31).toBeLessThanOrEqual(
      buildDailyClientSplitQuery(MONTH, clients, undefined, LOG_SOURCE).page
        .limit,
    );
  });

  it('differs between periods only in the timestamp literal values', () => {
    const today = resolveUsageWindow(UsageHistoryPeriod.Today, NOW);
    const stripTimestamps = (query: object) =>
      JSON.stringify(query).replace(
        /"value_type":"timestamp","value":"\d+"/g,
        '"value_type":"timestamp","value":"<ms>"',
      );

    expect(ALL_QUERIES(today).map(stripTimestamps)).toEqual(
      ALL_QUERIES(MONTH).map(stripTimestamps),
    );
    expect(JSON.stringify(ALL_QUERIES(today))).not.toEqual(
      JSON.stringify(ALL_QUERIES(MONTH)),
    );
  });

  it.each([
    ['user scope', undefined],
    ['budget scope', BUDGET],
  ])(
    'confines every query of the %s to the caller own rows with the caller value',
    (_label, budget) => {
      for (const query of ALL_QUERIES(MONTH, budget)) {
        expect(query.filter.op).toBe('and');
        expect(query.filter.args).toContainEqual(OWN_ROWS_PREDICATE);
        expect(userHashComparisons(query)).toEqual([OWN_ROWS_PREDICATE]);
      }
    },
  );

  it('filters the client split on the usage log field, not the enrichment', () => {
    const { filter } = buildClientSplitQuery(MONTH, undefined, LOG_SOURCE);

    expect(filter.args).toContainEqual({
      op: 'eq',
      args: [field('user_hash'), { type: 'param', name: 'caller.user_hash' }],
    });
    expect(JSON.stringify(filter)).not.toContain('usage_client_identity');
  });

  it('holds no user identifier as a literal', () => {
    const serialized = JSON.stringify([
      ...ALL_QUERIES(),
      ...ALL_QUERIES(MONTH, BUDGET),
    ]);

    for (const identifier of ['user_ref', 'user_email', 'jwt_']) {
      expect(serialized).not.toContain(identifier);
    }
  });

  it('builds the budget-scope daily totals query over the paid model rows', () => {
    const budgetEquals = (name: string, value: string) => ({
      op: 'eq',
      args: [field(name), { type: 'value', value_type: 'string', value }],
    });

    expect(buildDailyTotalsQuery(MONTH, BUDGET, LOG_SOURCE)).toEqual({
      entity: 'dial_usage_log',
      mode: 'aggregate',
      filter: {
        op: 'and',
        args: [
          ...WINDOW_AND_ROOT.slice(0, 3),
          budgetEquals('budget_cost_object', 'engineering'),
          budgetEquals('budget_policy', 'policies/company/pro'),
          budgetEquals('budget_outcome', 'paid'),
        ],
      },
      select: [
        DAY,
        {
          expr: {
            type: 'fn',
            name: 'to_string',
            args: [
              { type: 'fn', name: 'sum', args: [field('deployment_price')] },
            ],
          },
          as: 'usage_spend',
        },
        REQUESTS,
        LATEST_REQUEST,
      ],
      group_by: ['usage_day'],
      sort: [{ field: 'usage_day', dir: 'asc' }],
      page: { type: 'offset', offset: 0, limit: 31 },
    });
  });

  describe('breakdown modes', () => {
    it.each([
      ['the user scope', 'user', undefined],
      ['a budget in model mode', 'model', BUDGET],
    ] as const)(
      'keeps every document of %s byte-identical to before the root breakdown',
      (_label, key, budget) => {
        expect(goldenDocuments(budget)).toEqual(GOLDEN[key]);
      },
    );

    it.each([
      ['a budget in root mode', ROOT_BUDGET],
      ['a budget in root_nested mode', ROOT_NESTED_BUDGET],
    ])(
      'sends the per-day client split of %s exactly as in model mode',
      (_label, budget) => {
        expect(
          buildDailyClientSplitQuery(MONTH, TOP_CLIENTS, budget, LOG_SOURCE),
        ).toEqual(
          buildDailyClientSplitQuery(MONTH, TOP_CLIENTS, BUDGET, LOG_SOURCE),
        );
        expect(
          JSON.stringify(
            buildDailyClientSplitQuery(MONTH, TOP_CLIENTS, budget, LOG_SOURCE),
          ),
        ).not.toContain('root_deployment');
      },
    );

    it.each([
      ['a budget in root mode', ROOT_BUDGET],
      ['a budget in root_nested mode', ROOT_NESTED_BUDGET],
    ])(
      'selects the latest request in the daily totals of %s, as in model mode',
      (_label, budget) => {
        expect(buildDailyTotalsQuery(MONTH, budget, LOG_SOURCE)).toEqual(
          buildDailyTotalsQuery(MONTH, BUDGET, LOG_SOURCE),
        );
        expect(
          buildDailyTotalsQuery(MONTH, budget, LOG_SOURCE).select.at(-1),
        ).toEqual(LATEST_REQUEST);
      },
    );

    it('ranks a root breakdown by root_deployment over the paid rows', () => {
      expect(buildModelRankingQuery(MONTH, ROOT_BUDGET, LOG_SOURCE)).toEqual({
        entity: 'dial_usage_log',
        mode: 'aggregate',
        filter: { op: 'and', args: BUDGET_FILTER },
        select: [
          { expr: field('root_deployment'), as: 'root_deployment' },
          PAID_SPEND,
          PAID_SPEND_RANK,
          REQUESTS,
        ],
        group_by: ['root_deployment'],
        sort: [
          { field: 'usage_spend_rank', dir: 'desc', nulls: 'last' },
          { field: 'usage_requests', dir: 'desc' },
          { field: 'root_deployment', dir: 'asc' },
        ],
        page: { type: 'offset', offset: 0, limit: 1000 },
      });
    });

    it('splits the ranked roots per day by root_deployment', () => {
      expect(
        buildDailyTopModelsQuery(
          MONTH,
          ['pro-tier', 'my-app'],
          ROOT_BUDGET,
          LOG_SOURCE,
        ),
      ).toEqual({
        entity: 'dial_usage_log',
        mode: 'aggregate',
        filter: {
          op: 'and',
          args: [
            ...BUDGET_FILTER,
            {
              op: 'in',
              args: [
                field('root_deployment'),
                {
                  type: 'array',
                  items: [
                    { type: 'value', value_type: 'string', value: 'pro-tier' },
                    { type: 'value', value_type: 'string', value: 'my-app' },
                  ],
                },
              ],
            },
          ],
        },
        select: [
          DAY,
          { expr: field('root_deployment'), as: 'root_deployment' },
          PAID_SPEND,
          REQUESTS,
        ],
        group_by: ['usage_day', 'root_deployment'],
        sort: [
          { field: 'usage_day', dir: 'asc' },
          { field: 'root_deployment', dir: 'asc' },
        ],
        page: { type: 'offset', offset: 0, limit: 310 },
      });
    });

    it('reads the rows without a root per day with a null comparison and no name', () => {
      const query = buildDailyUnattributedQuery(MONTH, ROOT_BUDGET, LOG_SOURCE);

      expect(query).toEqual({
        entity: 'dial_usage_log',
        mode: 'aggregate',
        filter: {
          op: 'and',
          args: [
            ...BUDGET_FILTER,
            {
              op: 'eq',
              args: [
                field('root_deployment'),
                { type: 'value', value_type: 'null', value: null },
              ],
            },
          ],
        },
        select: [DAY, PAID_SPEND, REQUESTS],
        group_by: ['usage_day'],
        sort: [{ field: 'usage_day', dir: 'asc' }],
        page: { type: 'offset', offset: 0, limit: 31 },
      });
      expect(JSON.stringify(query.filter)).not.toContain('"type":"fn"');
      expect(JSON.stringify(query)).not.toContain('coalesce');
      expect(JSON.stringify(query)).not.toContain('usage_latest_request');
    });

    it.each([
      ['the user scope', undefined],
      ['a budget in model mode', BUDGET],
    ])('refuses the per-day query without a root for %s', (_label, budget) => {
      expect(() =>
        buildDailyUnattributedQuery(MONTH, budget, LOG_SOURCE),
      ).toThrow(/root breakdown/);
    });

    it('names root_deployment only in the documents of a root breakdown', () => {
      for (const budget of [undefined, BUDGET]) {
        expect(JSON.stringify(ALL_QUERIES(MONTH, budget))).not.toContain(
          'root_deployment',
        );
      }
      for (const budget of [ROOT_BUDGET, ROOT_NESTED_BUDGET]) {
        expect(
          JSON.stringify(buildModelRankingQuery(MONTH, budget, LOG_SOURCE)),
        ).toContain('root_deployment');
        expect(
          JSON.stringify(
            buildDailyTopModelsQuery(MONTH, ['a'], budget, LOG_SOURCE),
          ),
        ).toContain('root_deployment');
      }
    });

    it.each([ROOT_BUDGET, ROOT_NESTED_BUDGET])(
      'keeps the daily totals and client split identical in every budget mode',
      (budget) => {
        expect(
          JSON.stringify(buildDailyTotalsQuery(MONTH, budget, LOG_SOURCE)),
        ).toBe(
          JSON.stringify(buildDailyTotalsQuery(MONTH, BUDGET, LOG_SOURCE)),
        );
        expect(
          JSON.stringify(buildClientSplitQuery(MONTH, budget, LOG_SOURCE)),
        ).toBe(
          JSON.stringify(buildClientSplitQuery(MONTH, BUDGET, LOG_SOURCE)),
        );
      },
    );

    it('reads the models behind the ranked roots, sorted by numeric spend', () => {
      expect(
        buildServedByQuery(
          MONTH,
          ['pro-tier', 'my-app'],
          ROOT_NESTED_BUDGET,
          LOG_SOURCE,
        ),
      ).toEqual({
        entity: 'dial_usage_log',
        mode: 'aggregate',
        filter: {
          op: 'and',
          args: [
            ...BUDGET_FILTER,
            {
              op: 'in',
              args: [
                field('root_deployment'),
                {
                  type: 'array',
                  items: [
                    { type: 'value', value_type: 'string', value: 'pro-tier' },
                    { type: 'value', value_type: 'string', value: 'my-app' },
                  ],
                },
              ],
            },
          ],
        },
        select: [
          { expr: field('root_deployment'), as: 'root_deployment' },
          { expr: field('deployment'), as: 'deployment' },
          PAID_SPEND,
          PAID_SPEND_RANK,
          REQUESTS,
        ],
        group_by: ['root_deployment', 'deployment'],
        sort: [
          { field: 'usage_spend_rank', dir: 'desc', nulls: 'last' },
          { field: 'usage_requests', dir: 'desc' },
          { field: 'root_deployment', dir: 'asc' },
          { field: 'deployment', dir: 'asc' },
        ],
        page: { type: 'offset', offset: 0, limit: 1000 },
      });
    });

    it.each([0, 11])('refuses a served-by query for %i roots', (count) => {
      const roots = Array.from({ length: count }, (_, index) => `r-${index}`);

      expect(() =>
        buildServedByQuery(MONTH, roots, ROOT_NESTED_BUDGET, LOG_SOURCE),
      ).toThrow(/1 to 10 roots/);
    });

    it.each([
      ['the user scope', undefined],
      ['a budget in model mode', BUDGET],
      ['a budget in root mode', ROOT_BUDGET],
    ])('refuses a served-by query for %s', (_label, budget) => {
      expect(() =>
        buildServedByQuery(MONTH, ['a'], budget, LOG_SOURCE),
      ).toThrow(/root_nested/);
    });

    it('confines every root-breakdown document to the caller own rows with no user literal', () => {
      const documents = [
        ...ALL_QUERIES(MONTH, ROOT_BUDGET),
        buildDailyUnattributedQuery(MONTH, ROOT_BUDGET, LOG_SOURCE),
        buildServedByQuery(MONTH, ['pro-tier'], ROOT_NESTED_BUDGET, LOG_SOURCE),
      ];

      for (const query of documents) {
        expect(query.filter.args).toContainEqual(OWN_ROWS_PREDICATE);
        expect(userHashComparisons(query)).toEqual([OWN_ROWS_PREDICATE]);
      }
      for (const identifier of ['user_ref', 'user_email', 'jwt_']) {
        expect(JSON.stringify(documents)).not.toContain(identifier);
      }
    });
  });

  describe('counted rows', () => {
    /* Every Q1-Q6 and Q8 document a scope sends. */
    const countedDocuments = (budget?: UsageBudget) => [
      ...ALL_QUERIES(MONTH, budget),
      ...(budget && budget.breakdown !== UsageHistoryBudgetBreakdown.Model
        ? [buildDailyUnattributedQuery(MONTH, budget, LOG_SOURCE)]
        : []),
      ...(budget?.breakdown === UsageHistoryBudgetBreakdown.RootNested
        ? [buildServedByQuery(MONTH, ['pro-tier'], budget, LOG_SOURCE)]
        : []),
    ];

    it.each([
      ['a budget in model mode', BUDGET],
      ['a budget in root mode', ROOT_BUDGET],
      ['a budget in root_nested mode', ROOT_NESTED_BUDGET],
    ])(
      'counts every row %s paid for, with no test of a price',
      (_label, budget) => {
        for (const query of countedDocuments(budget)) {
          const { args } = query.filter;
          expect(args.slice(0, BUDGET_FILTER.length)).toEqual(BUDGET_FILTER);
          expect(args.length).toBeLessThanOrEqual(BUDGET_FILTER.length + 1);
          expect(args.filter((arg) => arg.op === 'ne')).toEqual([]);
          expect(JSON.stringify(query.select)).toContain(
            '"name":"sum","args":[{"type":"field","name":"deployment_price"}]',
          );
        }
      },
    );

    it('counts every root span that reached a deployment in the user scope, with no test of a price', () => {
      for (const query of countedDocuments()) {
        const { args } = query.filter;
        expect(args.slice(0, USER_FILTER.length)).toEqual(USER_FILTER);
        expect(args.filter((arg) => arg.op === 'ne')).toEqual([
          REACHED_DEPLOYMENT,
        ]);
        expect(JSON.stringify(query.select)).toContain(
          '"name":"sum","args":[{"type":"field","name":"total_price"}]',
        );
      }
    });

    it('puts the in list and the root-null comparison last', () => {
      const extras = [
        buildDailyTopModelsQuery(MONTH, ['gpt-4o'], undefined, LOG_SOURCE),
        buildDailyTopModelsQuery(MONTH, ['pro-tier'], ROOT_BUDGET, LOG_SOURCE),
        buildDailyUnattributedQuery(MONTH, ROOT_BUDGET, LOG_SOURCE),
        buildServedByQuery(MONTH, ['pro-tier'], ROOT_NESTED_BUDGET, LOG_SOURCE),
        buildDailyClientSplitQuery(MONTH, TOP_CLIENTS, undefined, LOG_SOURCE),
        buildDailyClientSplitQuery(MONTH, TOP_CLIENTS, BUDGET, LOG_SOURCE),
      ];

      expect(extras.map((query) => query.filter.args.at(-1)?.op)).toEqual([
        'in',
        'in',
        'eq',
        'in',
        'in',
        'in',
      ]);
      expect(extras[2].filter.args.at(-1)).toEqual({
        op: 'eq',
        args: [
          field('root_deployment'),
          { type: 'value', value_type: 'null', value: null },
        ],
      });
    });

    it.each([
      ['the user scope', undefined],
      ['a budget', BUDGET],
    ])(
      'counts the token totals of %s only over rows with a model price, tested last',
      (_label, budget) => {
        const { args } = buildTokenTotalsQuery(
          MONTH,
          budget,
          LOG_SOURCE,
        ).filter;

        expect(args.filter((arg) => arg.op === 'ne')).toEqual([
          pricedRow('deployment_price'),
        ]);
        expect(args.at(-1)).toEqual(pricedRow('deployment_price'));
        expect(JSON.stringify(args)).not.toContain('total_price');
      },
    );
  });

  it.each([0, 11])(
    'refuses a per-day model query for %i deployments',
    (count) => {
      const names = Array.from({ length: count }, (_, index) => `m-${index}`);

      expect(() =>
        buildDailyTopModelsQuery(MONTH, names, undefined, LOG_SOURCE),
      ).toThrow(/1 to 10 deployments/);
    },
  );
});

describe('buildTokenTotalsQuery', () => {
  /* sum(if(equals(event_kind, 'embedding'), 0, <counter>)): embedding rows add 0. */
  const nonEmbeddingSum = (column: string, alias: string) => ({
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
    as: alias,
  });

  const TOKEN_SELECT = [
    nonEmbeddingSum('prompt_tokens', 'usage_prompt_tokens'),
    nonEmbeddingSum('cached_prompt_tokens', 'usage_cached_tokens'),
    nonEmbeddingSum('cache_creation_tokens', 'usage_cache_creation_tokens'),
  ];

  it('sums the tokens of the caller priced model rows at any depth, embeddings as zero', () => {
    expect(buildTokenTotalsQuery(MONTH, undefined, LOG_SOURCE)).toEqual({
      entity: 'dial_usage_log',
      mode: 'aggregate',
      filter: {
        op: 'and',
        args: [...WINDOW_AND_ROOT.slice(0, 3), pricedRow('deployment_price')],
      },
      select: TOKEN_SELECT,
      group_by: [],
      sort: [],
      page: { type: 'offset', offset: 0, limit: 1 },
    });
  });

  it('narrows the token sums to the priced paid rows of a budget', () => {
    expect(buildTokenTotalsQuery(MONTH, BUDGET, LOG_SOURCE)).toEqual({
      entity: 'dial_usage_log',
      mode: 'aggregate',
      filter: {
        op: 'and',
        args: [...BUDGET_FILTER, pricedRow('deployment_price')],
      },
      select: TOKEN_SELECT,
      group_by: [],
      sort: [],
      page: { type: 'offset', offset: 0, limit: 1 },
    });
  });

  it('filters on no event kind and has no root-span predicate', () => {
    for (const budget of [undefined, BUDGET]) {
      const { args } = buildTokenTotalsQuery(MONTH, budget, LOG_SOURCE).filter;

      expect(args[2]).toEqual(OWN_ROWS_PREDICATE);
      expect(JSON.stringify(args)).not.toMatch(/event_kind|llm_call/);
      expect(JSON.stringify(args)).not.toContain('parent_deployment');
    }
  });

  it('names only columns the token column check covers', () => {
    /* Every field a document names must be visible, or ADAS answers 400. */
    const fieldNames = (node: unknown): string[] => {
      if (Array.isArray(node)) return node.flatMap(fieldNames);
      if (node === null || typeof node !== 'object') return [];
      const record = node as Record<string, unknown>;
      const own =
        record.type === 'field' && typeof record.name === 'string'
          ? [record.name]
          : [];
      return [...own, ...Object.values(record).flatMap(fieldNames)];
    };
    /* The window and own-rows columns every document names, and the budget columns step 1 checks. */
    const checked = new Set<string>([
      'request_time',
      'user_hash',
      ...BUDGET_FIELDS,
      ...TOKEN_FIELDS,
    ]);

    for (const budget of [undefined, BUDGET]) {
      const names = fieldNames(
        buildTokenTotalsQuery(MONTH, budget, LOG_SOURCE),
      );

      expect(names.length).toBeGreaterThan(0);
      expect(names.filter((name) => !checked.has(name))).toEqual([]);
    }
    expect(
      fieldNames(buildTokenTotalsQuery(MONTH, undefined, LOG_SOURCE)).filter(
        (name) => !['request_time', 'user_hash'].includes(name),
      ),
    ).toEqual(expect.arrayContaining([...TOKEN_FIELDS]));
  });

  it('filters the priced rows among those the sessions totals count', () => {
    const tokens = buildTokenTotalsQuery(MONTH, BUDGET, LOG_SOURCE).filter.args;
    const sessions = buildSessionTotalsQuery(MONTH, BUDGET, FULL).filter.args;
    expect(tokens.slice(0, -1)).toEqual(sessions);
    const priced = tokens.at(-1);
    /* In user scope the price is the first way a session row counts. */
    const [userTokens, userSessions] = [
      buildTokenTotalsQuery(MONTH, undefined, LOG_SOURCE).filter.args,
      buildSessionTotalsQuery(MONTH, undefined, FULL).filter.args,
    ];
    expect(userTokens.slice(0, 3)).toEqual(userSessions.slice(0, 3));
    expect(userTokens[3]).toEqual(priced);
    expect(userSessions[3]).toMatchObject({ op: 'or' });
    expect((userSessions[3] as { args: unknown[] }).args[0]).toEqual(priced);
  });

  it('sends the same document in every breakdown mode', () => {
    for (const budget of [ROOT_BUDGET, ROOT_NESTED_BUDGET]) {
      expect(buildTokenTotalsQuery(MONTH, budget, LOG_SOURCE)).toEqual(
        buildTokenTotalsQuery(MONTH, BUDGET, LOG_SOURCE),
      );
    }
    expect(
      JSON.stringify(buildTokenTotalsQuery(MONTH, ROOT_BUDGET, LOG_SOURCE)),
    ).not.toContain('root_deployment');
  });

  it('differs between periods only in the timestamp literals', () => {
    const today = resolveUsageWindow(UsageHistoryPeriod.Today, NOW);
    const masked = (budget?: UsageBudget) => (window: typeof MONTH) =>
      JSON.stringify(buildTokenTotalsQuery(window, budget, LOG_SOURCE)).replace(
        /"value_type":"timestamp","value":"\d+"/g,
        'TIMESTAMP',
      );

    for (const budget of [undefined, BUDGET]) {
      expect(masked(budget)(today)).toBe(masked(budget)(MONTH));
    }
  });

  it('holds no user identifier as a literal', () => {
    for (const budget of [undefined, BUDGET]) {
      const query = buildTokenTotalsQuery(MONTH, budget, LOG_SOURCE);

      expect(userHashComparisons(query)).toEqual([OWN_ROWS_PREDICATE]);
      expect(JSON.stringify(query)).not.toMatch(/@|user_ref|sub"/);
    }
  });
});

describe('buildPaidSpendTotalsQuery', () => {
  const OCTOBER_20 = new Date('2026-10-20T14:05:09.120Z');
  const { current, previous } = resolveUsageComparison(
    UsageHistoryPeriod.Month,
    OCTOBER_20,
  );

  const totalsDocument = (from: string, to: string) => ({
    entity: 'dial_usage_log',
    mode: 'aggregate',
    filter: {
      op: 'and',
      args: [
        {
          op: 'ge',
          args: [
            field('request_time'),
            {
              type: 'value',
              value_type: 'timestamp',
              value: String(Date.parse(from)),
            },
          ],
        },
        {
          op: 'lt',
          args: [
            field('request_time'),
            {
              type: 'value',
              value_type: 'timestamp',
              value: String(Date.parse(to)),
            },
          ],
        },
        {
          op: 'eq',
          args: [
            field('user_hash'),
            { type: 'param', name: 'caller.user_hash' },
          ],
        },
        {
          op: 'eq',
          args: [
            field('budget_outcome'),
            { type: 'value', value_type: 'string', value: 'paid' },
          ],
        },
      ],
    },
    select: [
      {
        expr: {
          type: 'fn',
          name: 'to_string',
          args: [
            { type: 'fn', name: 'sum', args: [field('deployment_price')] },
          ],
        },
        as: 'usage_spend',
      },
      REQUESTS,
    ],
    group_by: [],
    sort: [],
    page: { type: 'offset', offset: 0, limit: 1 },
  });

  it('sums the deployment price of every budget-paid row of the current window', () => {
    expect(buildPaidSpendTotalsQuery(current, LOG_SOURCE)).toEqual(
      totalsDocument('2026-10-01T00:00:00.000Z', '2026-10-20T14:05:09.120Z'),
    );
  });

  it('sends the same document for the previous window with only its bounds changed', () => {
    expect(buildPaidSpendTotalsQuery(previous, LOG_SOURCE)).toEqual(
      totalsDocument('2026-09-01T00:00:00.000Z', '2026-09-20T14:05:09.120Z'),
    );
  });

  it('counts every paid row, with no test of a price', () => {
    const { args } = buildPaidSpendTotalsQuery(current, LOG_SOURCE).filter;

    expect(args[2]).toEqual(OWN_ROWS_PREDICATE);
    expect(args[3]).toEqual(budgetEquals('budget_outcome', 'paid'));
    expect(args).toHaveLength(4);
  });

  it('sends the documented example document', () => {
    expect(
      JSON.parse(
        JSON.stringify(buildPaidSpendTotalsQuery(current, LOG_SOURCE)),
      ),
    ).toEqual({
      entity: 'dial_usage_log',
      mode: 'aggregate',
      filter: {
        op: 'and',
        args: [
          {
            op: 'ge',
            args: [
              { type: 'field', name: 'request_time' },
              {
                type: 'value',
                value_type: 'timestamp',
                value: '1790812800000',
              },
            ],
          },
          {
            op: 'lt',
            args: [
              { type: 'field', name: 'request_time' },
              {
                type: 'value',
                value_type: 'timestamp',
                value: '1792505109120',
              },
            ],
          },
          {
            op: 'eq',
            args: [
              { type: 'field', name: 'user_hash' },
              { type: 'param', name: 'caller.user_hash' },
            ],
          },
          {
            op: 'eq',
            args: [
              { type: 'field', name: 'budget_outcome' },
              { type: 'value', value_type: 'string', value: 'paid' },
            ],
          },
        ],
      },
      select: [
        {
          expr: {
            type: 'fn',
            name: 'to_string',
            args: [
              {
                type: 'fn',
                name: 'sum',
                args: [{ type: 'field', name: 'deployment_price' }],
              },
            ],
          },
          as: 'usage_spend',
        },
        { expr: { type: 'fn', name: 'count', args: [] }, as: 'usage_requests' },
      ],
      group_by: [],
      sort: [],
      page: { type: 'offset', offset: 0, limit: 1 },
    });
  });

  it('sends the literals of the documented example window', () => {
    const text = JSON.stringify(buildPaidSpendTotalsQuery(current, LOG_SOURCE));
    expect(text).toContain('"value":"1790812800000"');
    expect(text).toContain('"value":"1792505109120"');
  });

  it('names no cost object, policy or root span, and keeps the own-rows predicate', () => {
    const query = buildPaidSpendTotalsQuery(current, LOG_SOURCE);
    const text = JSON.stringify(query);
    expect(query.filter.args).toContainEqual(OWN_ROWS_PREDICATE);
    expect(text).not.toContain('budget_cost_object');
    expect(text).not.toContain('budget_policy');
    expect(text).not.toContain('parent_deployment');
    expect(text).not.toContain('total_price');
    expect(text).not.toContain('root_deployment');
  });

  it('differs between the two windows only in the timestamp literals', () => {
    const strip = (value: unknown): string =>
      JSON.stringify(value).replace(/"value":"\d+"/g, '"value":"<ts>"');
    expect(strip(buildPaidSpendTotalsQuery(previous, LOG_SOURCE))).toBe(
      strip(buildPaidSpendTotalsQuery(current, LOG_SOURCE)),
    );
  });
});
