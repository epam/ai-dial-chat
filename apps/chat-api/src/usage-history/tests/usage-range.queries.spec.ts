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
  buildServedByQuery,
  buildTokenTotalsQuery,
  DAILY_TOTALS_LIMIT,
  HOURLY_SOURCE,
  isRootBreakdown,
  isRootNestedBreakdown,
  LOG_SOURCE,
  OWN_ROWS_PREDICATE,
  type UsageBudget,
  type UsageBudgetRequest,
  type UsageQuery,
  type UsageSource,
} from '../queries/usage-history.queries';
import { UsageHistoryBudgetBreakdown } from '../types/usage-history-budget-breakdown';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import {
  resolveUsageRangeWindow,
  resolveUsageWindow,
  USAGE_RANGE_MAX_DATES,
  type UsageInterval,
} from '../usage-period';

/*
 * The documents of a date range
 * (openspec/changes/archive/2026-12-17-add-usage-history-range/design.md, D6). They
 * have a golden file of their own, so the files that pin the documents of a
 * period stay as they are.
 */

const NOW = new Date('2026-11-18T14:05:09.120Z');
const MONTH = resolveUsageWindow(UsageHistoryPeriod.Month, NOW);
const RANGE = resolveUsageRangeWindow(
  { from: '2026-10-29', to: '2026-11-04' },
  NOW,
);
const NAMES = ['gpt-4o', "o'brien"];
const CLIENTS = ['chat', 'unknown', 'claudecode'];

const INSTANCE = { budget: 'engineering/alice' };
const POLICY = { costObject: 'engineering', policy: 'policies/company/pro' };

/* Every document a history sends in one scope on one source. */
const documentsOf = (
  window: UsageInterval,
  budget: UsageBudget | undefined,
  source: UsageSource,
): Record<string, UsageQuery> => ({
  dailyTotals: buildDailyTotalsQuery(window, budget, source),
  modelRanking: buildModelRankingQuery(window, budget, source),
  dailyTopModels: buildDailyTopModelsQuery(window, NAMES, budget, source),
  clientSplit: buildClientSplitQuery(window, budget, source),
  tokenTotals: buildTokenTotalsQuery(window, budget, source),
  dailyClientSplit: buildDailyClientSplitQuery(window, CLIENTS, budget, source),
  ...(isRootBreakdown(budget, source)
    ? { dailyUnattributed: buildDailyUnattributedQuery(window, budget, source) }
    : {}),
  ...(isRootNestedBreakdown(budget, source)
    ? { servedBy: buildServedByQuery(window, NAMES, budget, source) }
    : {}),
});

const SOURCES: [string, UsageSource][] = [
  ['log', LOG_SOURCE],
  ['rollup', HOURLY_SOURCE],
];

const { Model, Root, RootNested } = UsageHistoryBudgetBreakdown;
const budgetScopes = (
  name: string,
  request: UsageBudgetRequest,
): [string, UsageBudget | undefined][] =>
  [Model, Root, RootNested].map((breakdown) => [
    `${name} in ${breakdown}`,
    { ...request, breakdown },
  ]);

/* Every scope and breakdown mode, on both sources. */
const CASES = SOURCES.flatMap(([sourceName, source]) =>
  (
    [
      ['the whole history', undefined],
      ...budgetScopes('a budget by its policy', POLICY),
      ...budgetScopes('a budget by its instance id', INSTANCE),
    ] as [string, UsageBudget | undefined][]
  ).map(([scope, budget]) => ({ sourceName, source, scope, budget })),
);

const GOLDEN = JSON.parse(
  readFileSync(join(__dirname, 'usage-range.queries.golden.json'), 'utf8'),
) as Record<string, Record<string, string>>;

describe('date range documents', () => {
  it.each([
    ['logUser', undefined, LOG_SOURCE],
    ['rollupUser', undefined, HOURLY_SOURCE],
    ['logRootNested', { ...INSTANCE, breakdown: RootNested }, LOG_SOURCE],
    ['rollupRootNested', { ...INSTANCE, breakdown: RootNested }, HOURLY_SOURCE],
  ])(
    'keeps every %s document byte-identical to the golden file',
    (set, budget, source) => {
      const documents = documentsOf(RANGE, budget, source);

      expect(
        Object.fromEntries(
          Object.keys(GOLDEN[set]).map((name) => [
            name,
            JSON.stringify(documents[name]),
          ]),
        ),
      ).toEqual(GOLDEN[set]);
    },
  );

  it('pins a document of every query', () => {
    expect(
      new Set(
        Object.entries(GOLDEN).flatMap(([set, documents]) =>
          set === '_comment' ? [] : Object.keys(documents),
        ),
      ),
    ).toEqual(
      new Set(
        Object.keys(
          documentsOf(
            RANGE,
            { ...INSTANCE, breakdown: RootNested },
            LOG_SOURCE,
          ),
        ),
      ),
    );
  });

  it.each(CASES)(
    'differs from the month documents of $scope on the $sourceName only in the two timestamps',
    ({ budget, source }) => {
      const month = documentsOf(MONTH, budget, source);

      for (const [name, query] of Object.entries(
        documentsOf(RANGE, budget, source),
      )) {
        expect(JSON.stringify(query)).toBe(
          JSON.stringify(month[name])
            .replace(`"${MONTH.from.getTime()}"`, '"1793232000000"')
            .replace(`"${MONTH.to.getTime()}"`, '"1793836800000"'),
        );
      }
    },
  );

  it.each(CASES)(
    'puts the own rows right after the window bounds for $scope on the $sourceName',
    ({ budget, source }) => {
      for (const { filter } of Object.values(
        documentsOf(RANGE, budget, source),
      )) {
        expect(filter.op).toBe('and');
        expect(filter.args.slice(0, 2)).toMatchObject([
          { op: 'ge', args: [{ name: source.timeField }, {}] },
          { op: 'lt', args: [{ name: source.timeField }, {}] },
        ]);
        expect(filter.args[2]).toEqual(OWN_ROWS_PREDICATE);
      }
    },
  );

  it('holds no more dates than the daily page has rows', () => {
    expect(USAGE_RANGE_MAX_DATES).toBe(DAILY_TOTALS_LIMIT);
  });
});
