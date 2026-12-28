import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import {
  buildDailyClientsQuery,
  buildDailyGroupsQuery,
  buildServedByQuery,
  buildServedModelsQuery,
  HOURLY_CLIENT_TYPE_FIELD,
  HOURLY_SOURCE,
  HOURLY_TOKEN_FIELDS,
  hourlyHistoryFields,
  isRootNestedBreakdown,
  OWN_ROWS_PREDICATE,
  type UsageBudget,
  type UsageBudgetRequest,
  type UsageQuery,
} from '../queries/usage-history.queries';
import { UsageHistoryBudgetBreakdown } from '../types/usage-history-budget-breakdown';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import {
  resolveUsageRangeWindow,
  resolveUsageWindow,
  type UsageInterval,
} from '../usage-period';

/*
 * The combined documents a history sends to `user_usage_hourly`
 * (openspec/changes/archive/2026-12-17-reduce-usage-history-queries/design.md, D1). They
 * have a golden file of their own, so the files that pin the separate documents
 * do not change.
 */

const NOW = new Date('2026-11-18T14:05:09.120Z');
const MONTH = resolveUsageWindow(UsageHistoryPeriod.Month, NOW);
const RANGE = resolveUsageRangeWindow(
  { from: '2026-10-29', to: '2026-11-04' },
  NOW,
);

const { Model, Root, RootNested } = UsageHistoryBudgetBreakdown;
const POLICY = { costObject: 'engineering', policy: 'policies/company/pro' };
const INSTANCE = { budget: 'engineering/alice' };

const budgetScopes = (
  name: string,
  request: UsageBudgetRequest,
): [string, UsageBudget | undefined][] => [
  [`${name}Model`, { ...request, breakdown: Model }],
  [`${name}Root`, { ...request, breakdown: Root }],
  [`${name}RootNested`, { ...request, breakdown: RootNested }],
];

const SCOPES: [string, UsageBudget | undefined][] = [
  ['user', undefined],
  ...budgetScopes('policy', POLICY),
  ...budgetScopes('instance', INSTANCE),
];

/* Every combined document one scope sends, keyed as in the golden file. */
const documentsOf = (
  window: UsageInterval,
  budget: UsageBudget | undefined,
): Record<string, UsageQuery> => ({
  dailyGroups: buildDailyGroupsQuery(window, budget),
  dailyClients: buildDailyClientsQuery(window, budget, HOURLY_SOURCE),
  ...(isRootNestedBreakdown(budget, HOURLY_SOURCE)
    ? { servedModels: buildServedModelsQuery(window, budget) }
    : {}),
});

const texts = (documents: Record<string, UsageQuery>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(documents).map(([name, query]) => [
      name,
      JSON.stringify(query),
    ]),
  );

const fieldNames = (query: UsageQuery): string[] =>
  [...JSON.stringify(query).matchAll(/"type":"field","name":"([^"]+)"/g)].map(
    ([, name]) => name,
  );

const GOLDEN = JSON.parse(
  readFileSync(join(__dirname, 'usage-combined.queries.golden.json'), 'utf8'),
) as Record<'month' | 'range', Record<string, Record<string, string>>>;

describe('combined rollup documents', () => {
  it.each(SCOPES)(
    'keeps every %s document byte-identical to the golden file, for a month and a range',
    (scope, budget) => {
      expect(texts(documentsOf(MONTH, budget))).toEqual(GOLDEN.month[scope]);
      expect(texts(documentsOf(RANGE, budget))).toEqual(GOLDEN.range[scope]);
    },
  );

  it.each(SCOPES)(
    'changes only the two timestamps of a %s document for a range',
    (_scope, budget) => {
      const month = texts(documentsOf(MONTH, budget));

      for (const [name, text] of Object.entries(
        texts(documentsOf(RANGE, budget)),
      )) {
        expect(text).toBe(
          month[name]
            .replace(`"${MONTH.from.getTime()}"`, '"1793232000000"')
            .replace(`"${MONTH.to.getTime()}"`, '"1793836800000"'),
        );
      }
    },
  );

  it.each(SCOPES)(
    'reads the own rows of one page from the required %s columns, without a list of names',
    (_scope, budget) => {
      const readable = [
        ...hourlyHistoryFields(budget),
        HOURLY_CLIENT_TYPE_FIELD,
      ];

      for (const query of Object.values(documentsOf(MONTH, budget))) {
        expect(query.entity).toBe('user_usage_hourly');
        expect(query.filter.args[2]).toEqual(OWN_ROWS_PREDICATE);
        expect(query.page).toEqual({ type: 'offset', offset: 0, limit: 1000 });
        const names = fieldNames(query);
        for (const name of names) expect(readable).toContain(name);
        for (const token of HOURLY_TOKEN_FIELDS) {
          expect(names).not.toContain(token);
        }
        expect(JSON.stringify(query)).not.toContain('"type":"array"');
      }
    },
  );

  it('names the client type only in the document by day and client', () => {
    const { dailyGroups, dailyClients } = documentsOf(MONTH, undefined);

    expect(fieldNames(dailyGroups)).not.toContain(HOURLY_CLIENT_TYPE_FIELD);
    expect(fieldNames(dailyClients)).toContain(HOURLY_CLIENT_TYPE_FIELD);
  });

  it('asks for the served models as the served-by document does, without its roots', () => {
    const budget: UsageBudget = { ...POLICY, breakdown: RootNested };
    const servedBy = buildServedByQuery(
      MONTH,
      ['gpt-4o'],
      budget,
      HOURLY_SOURCE,
    );

    expect(buildServedModelsQuery(MONTH, budget)).toEqual({
      ...servedBy,
      filter: {
        ...servedBy.filter,
        args: servedBy.filter.args.slice(0, -1),
      },
    });
  });

  it('refuses served models outside root_nested', () => {
    expect(() =>
      buildServedModelsQuery(MONTH, { ...POLICY, breakdown: Root }),
    ).toThrow('root_nested');
  });
});
