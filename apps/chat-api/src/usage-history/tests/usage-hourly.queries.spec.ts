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
  buildTokenTotalsQuery,
  HOURLY_SOURCE,
  isRootBreakdown,
  isRootNestedBreakdown,
  OWN_ROWS_PREDICATE,
  type UsageBudget,
  type UsageQuery,
} from '../queries/usage-history.queries';
import { UsageHistoryBudgetBreakdown } from '../types/usage-history-budget-breakdown';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { resolveUsageComparison, resolveUsageWindow } from '../usage-period';

/*
 * The documents the history and totals routes send to `user_usage_hourly`
 * (openspec/changes/archive/2026-12-16-read-usage-from-hourly-rollup/design.md D2). The
 * `dial_usage_log` documents are pinned by usage-history.queries.golden.json.
 */

const NOW = new Date('2026-11-18T14:05:09.120Z');

const GOLDEN = JSON.parse(
  readFileSync(join(__dirname, 'usage-hourly.queries.golden.json'), 'utf8'),
) as Record<string, Record<string, string>>;

/* Columns only `dial_usage_log` has: no rollup document may name them. */
const LOG_ONLY_FIELDS = [
  'request_time',
  'parent_deployment',
  'total_price',
  'deployment_price',
  'event_kind',
];

/* Every field name a document reads, in any expression. */
const fieldNames = (query: UsageQuery): string[] =>
  [...JSON.stringify(query).matchAll(/"type":"field","name":"([^"]+)"/g)].map(
    ([, name]) => name,
  );

/* The priced-row conjunct of the token totals: some call of the row has a price. */
const HAS_SPEND = {
  op: 'ne',
  args: [
    { type: 'field', name: 'spend' },
    { type: 'value', value_type: 'null', value: null },
  ],
};

/* The whole history's conjunct: the row names a deployment. */
const NAMES_DEPLOYMENT = {
  op: 'ne',
  args: [
    { type: 'field', name: 'deployment' },
    { type: 'value', value_type: 'string', value: '' },
  ],
};

const expectRollupOnly = (query: UsageQuery): void => {
  expect(query.entity).toBe('user_usage_hourly');
  const names = fieldNames(query);
  for (const name of LOG_ONLY_FIELDS) expect(names).not.toContain(name);
  expect(
    names.filter((name) => name.startsWith('usage_client_identity.')),
  ).toEqual([]);
};

describe('rollup totals document (T1)', () => {
  const { current, previous } = resolveUsageComparison(
    UsageHistoryPeriod.Month,
    NOW,
  );

  it('keeps both windows byte-identical to the golden file', () => {
    expect({
      current: JSON.stringify(
        buildPaidSpendTotalsQuery(current, HOURLY_SOURCE),
      ),
      previous: JSON.stringify(
        buildPaidSpendTotalsQuery(previous, HOURLY_SOURCE),
      ),
    }).toEqual(GOLDEN.totals);
  });

  it('sends the documented example document', () => {
    const october = resolveUsageComparison(
      UsageHistoryPeriod.Month,
      new Date('2026-10-20T14:05:09.120Z'),
    ).current;

    expect(
      JSON.parse(
        JSON.stringify(buildPaidSpendTotalsQuery(october, HOURLY_SOURCE)),
      ),
    ).toEqual({
      entity: 'user_usage_hourly',
      mode: 'aggregate',
      filter: {
        op: 'and',
        args: [
          {
            op: 'ge',
            args: [
              { type: 'field', name: 'hour' },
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
              { type: 'field', name: 'hour' },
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
                args: [{ type: 'field', name: 'spend' }],
              },
            ],
          },
          as: 'usage_spend',
        },
        {
          expr: {
            type: 'fn',
            name: 'sum',
            args: [{ type: 'field', name: 'calls' }],
          },
          as: 'usage_requests',
        },
      ],
      group_by: [],
      sort: [],
      page: { type: 'offset', offset: 0, limit: 1 },
    });
  });

  it('filters on the paid outcome alone, after the own rows', () => {
    const { args } = buildPaidSpendTotalsQuery(current, HOURLY_SOURCE).filter;

    expect(args[2]).toEqual(OWN_ROWS_PREDICATE);
    expect(args).toHaveLength(4);
    expect(args[3]).toEqual({
      op: 'eq',
      args: [
        { type: 'field', name: 'budget_outcome' },
        { type: 'value', value_type: 'string', value: 'paid' },
      ],
    });
  });

  it('names no column only the usage log has', () => {
    expectRollupOnly(buildPaidSpendTotalsQuery(current, HOURLY_SOURCE));
  });
});

describe('rollup history documents (Q1-Q8)', () => {
  const MONTH = resolveUsageWindow(UsageHistoryPeriod.Month, NOW);
  const budgetIn = (breakdown: UsageHistoryBudgetBreakdown): UsageBudget => ({
    costObject: 'engineering',
    policy: 'policies/company/pro',
    breakdown,
  });
  const SCOPES: [string, UsageBudget | undefined][] = [
    ['user', undefined],
    ['model', budgetIn(UsageHistoryBudgetBreakdown.Model)],
    ['root', budgetIn(UsageHistoryBudgetBreakdown.Root)],
    ['rootNested', budgetIn(UsageHistoryBudgetBreakdown.RootNested)],
  ];
  const NAMES = ['gpt-4o', "o'brien"];

  /* Every document one scope sends on the rollup, keyed as in the golden file. */
  const documentsOf = (budget?: UsageBudget): Record<string, UsageQuery> => ({
    dailyTotals: buildDailyTotalsQuery(MONTH, budget, HOURLY_SOURCE),
    modelRanking: buildModelRankingQuery(MONTH, budget, HOURLY_SOURCE),
    dailyTopModels: buildDailyTopModelsQuery(
      MONTH,
      NAMES,
      budget,
      HOURLY_SOURCE,
    ),
    clientSplit: buildClientSplitQuery(MONTH, budget, HOURLY_SOURCE),
    tokenTotals: buildTokenTotalsQuery(MONTH, budget, HOURLY_SOURCE),
    dailyClientSplit: buildDailyClientSplitQuery(
      MONTH,
      ['chat', 'unknown', 'claudecode'],
      budget,
      HOURLY_SOURCE,
    ),
    ...(isRootBreakdown(budget, HOURLY_SOURCE)
      ? {
          dailyUnattributed: buildDailyUnattributedQuery(
            MONTH,
            budget,
            HOURLY_SOURCE,
          ),
        }
      : {}),
    ...(isRootNestedBreakdown(budget, HOURLY_SOURCE)
      ? { servedBy: buildServedByQuery(MONTH, NAMES, budget, HOURLY_SOURCE) }
      : {}),
  });

  const select = (query: UsageQuery, alias: string): unknown =>
    query.select.find((column) => column.as === alias)?.expr;

  it.each(SCOPES)(
    'keeps every %s document byte-identical to the golden file',
    (key, budget) => {
      expect(
        Object.fromEntries(
          Object.entries(documentsOf(budget)).map(([name, query]) => [
            name,
            JSON.stringify(query),
          ]),
        ),
      ).toEqual(GOLDEN[key]);
    },
  );

  it.each(SCOPES)(
    'names no column only the usage log has in any %s document',
    (_key, budget) => {
      for (const query of Object.values(documentsOf(budget))) {
        expectRollupOnly(query);
        expect(query.filter.args[2]).toEqual(OWN_ROWS_PREDICATE);
      }
    },
  );

  it('groups the whole history by root and reads its rows without a root as empty', () => {
    const { modelRanking, dailyUnattributed } = documentsOf();

    expect(modelRanking.group_by).toEqual(['root_deployment']);
    expect(dailyUnattributed.filter.args.at(-1)).toEqual({
      op: 'eq',
      args: [
        { type: 'field', name: 'root_deployment' },
        { type: 'value', value_type: 'string', value: '' },
      ],
    });
  });

  it('sums top-level requests in user scope and calls in budget scope', () => {
    const sumOf = (name: string) => ({
      type: 'fn',
      name: 'sum',
      args: [{ type: 'field', name }],
    });

    expect(select(documentsOf().dailyTotals, 'usage_requests')).toEqual(
      sumOf('requests'),
    );
    expect(
      select(
        documentsOf(budgetIn(UsageHistoryBudgetBreakdown.Model)).dailyTotals,
        'usage_requests',
      ),
    ).toEqual(sumOf('calls'));
  });

  it.each(SCOPES.filter(([, budget]) => budget))(
    'tests spend only in the token totals of %s, so a failed paid call counts',
    (_key, budget) => {
      const { tokenTotals, ...counted } = documentsOf(budget);

      expect(tokenTotals.filter.args[6]).toEqual(HAS_SPEND);
      for (const query of Object.values(counted)) {
        expect(query.filter.args).not.toContainEqual(HAS_SPEND);
      }
    },
  );

  it('tests spend in the whole history only for the token totals, so an unpriced application root keeps its request', () => {
    const { tokenTotals, ...counted } = documentsOf();

    expect(tokenTotals.filter.args[3]).toEqual(HAS_SPEND);
    for (const query of Object.values(counted)) {
      expect(query.filter.args).not.toContainEqual(HAS_SPEND);
    }
  });

  it('leaves requests that reached no deployment out of the whole history, after the own rows', () => {
    const { tokenTotals, ...counted } = documentsOf();

    for (const query of Object.values(counted)) {
      expect(query.filter.args[3]).toEqual(NAMES_DEPLOYMENT);
    }
    expect(tokenTotals.filter.args).not.toContainEqual(NAMES_DEPLOYMENT);
  });

  it('selects no latest request in the daily totals', () => {
    expect(documentsOf().dailyTotals.select.map((column) => column.as)).toEqual(
      ['usage_day', 'usage_spend', 'usage_requests'],
    );
  });

  it('sums the three token columns as they are, with no embedding test', () => {
    expect(documentsOf().tokenTotals.select).toEqual(
      [
        ['prompt_tokens', 'usage_prompt_tokens'],
        ['cached_prompt_tokens', 'usage_cached_tokens'],
        ['cache_creation_tokens', 'usage_cache_creation_tokens'],
      ].map(([name, as]) => ({
        expr: { type: 'fn', name: 'sum', args: [{ type: 'field', name }] },
        as,
      })),
    );
  });
});
