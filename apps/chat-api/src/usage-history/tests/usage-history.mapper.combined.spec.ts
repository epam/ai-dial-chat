import { describe, expect, it } from 'vitest';
import {
  HOURLY_SOURCE,
  isRootBreakdown,
  isRootNestedBreakdown,
  type UsageBudget,
} from '../queries/usage-history.queries';
import { UsageHistoryBudgetBreakdown } from '../types/usage-history-budget-breakdown';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import {
  assembleHistory,
  buildAvailableHistory,
  combineDailyClients,
  combineDailyGroups,
  isFullCombinedPage,
  mapClientSplit,
  namesOf,
  parseSpend,
  rankDeployments,
  selectServedModels,
  selectTopClients,
  selectTopDeployments,
  UsageHistoryMappingError,
} from '../usage-history.mapper';
import { resolveUsageWindow } from '../usage-period';

/*
 * The same rollup rows read with the separate queries (Q1-Q6, Q8) and with the
 * combined ones (H1-H3) give the same body
 * (openspec/changes/archive/2026-12-17-reduce-usage-history-queries/design.md, D2, D3).
 */

/* Monday 16th to Thursday 19th. */
const WEEK = resolveUsageWindow(
  UsageHistoryPeriod.Week,
  new Date('2026-11-19T10:00:00.000Z'),
);
const DATES = new Set(WEEK.dates);
const [MONDAY, TUESDAY, WEDNESDAY] = WEEK.dates;

/* One rollup row; a null spend is a row whose calls all lack a price. */
interface RollupRow {
  date: string;
  root: string;
  model: string;
  client: string | null;
  spend: string | null;
  requests: number;
}

const row = (overrides: Partial<RollupRow> = {}): RollupRow => ({
  date: MONDAY,
  root: 'app',
  model: 'gpt-4o',
  client: 'chat',
  spend: '1',
  requests: 1,
  ...overrides,
});

const PICOS = 1_000_000_000_000n;
const toDecimalText = (picos: bigint): string =>
  `${picos / PICOS}.${String(picos % PICOS).padStart(12, '0')}`;

/* `select ..., sum(spend), sum(requests) group by ...`, exact, as ADAS answers it. */
const groupBy = (
  rows: readonly RollupRow[],
  keysOf: (entry: RollupRow) => Record<string, string | null>,
): Record<string, unknown>[] => {
  const groups = new Map<
    string,
    {
      keys: Record<string, string | null>;
      spend: bigint | null;
      requests: number;
    }
  >();
  for (const entry of rows) {
    const keys = keysOf(entry);
    const id = JSON.stringify(keys);
    const group = groups.get(id) ?? { keys, spend: null, requests: 0 };
    if (entry.spend !== null) {
      group.spend = (group.spend ?? 0n) + parseSpend(entry.spend);
    }
    group.requests += entry.requests;
    groups.set(id, group);
  }
  return [...groups.values()].map(({ keys, spend, requests }) => ({
    ...keys,
    usage_spend: spend === null ? null : toDecimalText(spend),
    usage_requests: requests,
  }));
};

const dayOf = ({ date }: RollupRow) => ({ usage_day: `${date} 00:00:00` });
const clientOf = ({ client }: RollupRow) => ({ usage_client: client });
const servedOf = ({ root, model }: RollupRow) => ({
  root_deployment: root,
  deployment: model,
});
const groupOf =
  (budget: UsageBudget | undefined) =>
  (entry: RollupRow): Record<string, string> =>
    isRootBreakdown(budget, HOURLY_SOURCE)
      ? { root_deployment: entry.root }
      : { deployment: entry.model };

const separate = (rows: readonly RollupRow[], budget?: UsageBudget) => {
  const group = groupOf(budget);
  const ranked = rankDeployments(
    { rows: groupBy(rows, group) },
    budget,
    HOURLY_SOURCE,
  );
  const names = namesOf(selectTopDeployments(ranked, budget, HOURLY_SOURCE));
  const byClient = mapClientSplit({ rows: groupBy(rows, clientOf) });
  const top = selectTopClients(byClient);
  const dayAndGroup = (entry: RollupRow) => ({
    ...dayOf(entry),
    ...group(entry),
  });
  return buildAvailableHistory({
    period: UsageHistoryPeriod.Week,
    window: WEEK,
    budget,
    source: HOURLY_SOURCE,
    dailyTotals: { rows: groupBy(rows, dayOf) },
    ranked,
    dailyTopModels: {
      rows: groupBy(
        rows.filter((entry) => names.has(Object.values(group(entry))[0])),
        dayAndGroup,
      ),
    },
    dailyUnattributed: isRootBreakdown(budget, HOURLY_SOURCE)
      ? {
          rows: groupBy(
            rows.filter(({ root }) => root === ''),
            dayOf,
          ),
        }
      : undefined,
    servedBy: isRootNestedBreakdown(budget, HOURLY_SOURCE)
      ? {
          rows: groupBy(
            rows.filter(({ root }) => names.has(root)),
            servedOf,
          ),
        }
      : undefined,
    clientBreakdown: {
      byClient,
      top,
      dailyClientSplit: {
        rows: groupBy(
          rows.filter(({ client }) => top.listed.includes(client || 'unknown')),
          (entry) => ({ ...dayOf(entry), ...clientOf(entry) }),
        ),
      },
    },
  });
};

const combined = (rows: readonly RollupRow[], budget?: UsageBudget) => {
  const group = groupOf(budget);
  const groups = combineDailyGroups(
    {
      rows: groupBy(rows, (entry) => ({ ...dayOf(entry), ...group(entry) })),
    },
    DATES,
    budget,
    HOURLY_SOURCE,
  );
  return assembleHistory({
    period: UsageHistoryPeriod.Week,
    window: WEEK,
    budget,
    groups,
    servedBy: isRootNestedBreakdown(budget, HOURLY_SOURCE)
      ? selectServedModels(
          { rows: groupBy(rows, servedOf) },
          namesOf(groups.top),
        )
      : undefined,
    clientBreakdown: combineDailyClients(
      {
        rows: groupBy(rows, (entry) => ({
          ...dayOf(entry),
          ...clientOf(entry),
        })),
      },
      DATES,
    ),
  });
};

const { Model, Root, RootNested } = UsageHistoryBudgetBreakdown;
const budgetIn = (breakdown: UsageHistoryBudgetBreakdown): UsageBudget => ({
  costObject: 'engineering',
  policy: 'policies/company/pro',
  breakdown,
});
const SCOPES: [string, UsageBudget | undefined][] = [
  ['the whole history', undefined],
  ['a budget in model', budgetIn(Model)],
  ['a budget in root', budgetIn(Root)],
  ['a budget in root_nested', budgetIn(RootNested)],
];

/* `count` names, each with its own group, model and client, spread over three dates. */
const many = (
  count: number,
  overrides: (index: number) => Partial<RollupRow> = () => ({}),
): RollupRow[] =>
  Array.from({ length: count }, (_value, index) =>
    [MONDAY, TUESDAY, WEDNESDAY].slice(0, 1 + (index % 3)).map((date) =>
      row({
        date,
        root: `root-${index}`,
        model: `model-${index}`,
        client: `client-${index}`,
        spend: `${count - index}.${index}`,
        requests: index + 1,
        ...overrides(index),
      }),
    ),
  ).flat();

/* The name every grouping gives to entry `index`. */
const named = (name: string): Partial<RollupRow> => ({
  root: name,
  model: name,
  client: name,
});

const CASES: [string, RollupRow[]][] = [
  ['no row at all', []],
  ['more than ten groups and clients', many(13)],
  ['exactly ten', many(10)],
  [
    'exactly ten, one of them named other',
    many(10, (index) => (index === 3 ? named('other') : {})),
  ],
  [
    'more than ten, one of them named other',
    many(12, (index) => (index === 3 ? named('other') : {})),
  ],
  [
    'a group named unattributed beside rows without a root',
    [
      ...many(4, (index) => (index === 1 ? named('unattributed') : {})),
      row({ root: '', spend: '0.7' }),
      row({ root: '', date: TUESDAY, spend: null, requests: 4 }),
    ],
  ],
  [
    'rows without a root beside more than ten roots',
    [...many(12), row({ root: '', model: 'model-2', spend: '50' })],
  ],
  ['only rows without a root', [row({ root: '' })]],
  [
    'equal spend, ordered by requests and then by name',
    many(12, (index) => ({ spend: '2', requests: 5 + (index % 2) })),
  ],
  [
    'groups without spend after the paid ones',
    many(12, (index) => (index > 8 ? { spend: null } : {})),
  ],
  [
    'a paid other, and an eleventh group without spend',
    many(11, (index) => {
      if (index === 2) return named('other');
      return index === 10 ? { spend: null } : {};
    }),
  ],
  [
    'a day with only failed calls',
    [row(), row({ date: TUESDAY, spend: null, requests: 3 })],
  ],
  [
    'sums below a millionth of a dollar',
    many(12, (index) => ({ spend: `0.0000004${index}` })),
  ],
  [
    'sums with twelve digits',
    many(12, (index) => ({ spend: `0.1234565${10 + index}999` })),
  ],
  [
    'clients without a value beside a named one',
    [
      row({ client: '', spend: '3' }),
      row({ client: 'chat' }),
      row({ date: TUESDAY, client: '' }),
    ],
  ],
  [
    'one root served by several models',
    [
      row({ model: 'a', spend: '0.1234564' }),
      row({ model: 'b', spend: '0.1234564' }),
      row({ model: 'other', spend: null, requests: 2 }),
      row({ model: 'c', date: TUESDAY, spend: '9' }),
    ],
  ],
];

describe('usage history mapper — combined rows', () => {
  describe.each(SCOPES)('%s', (_scope, budget) => {
    it.each(CASES)(
      'gives the body of the separate queries for %s',
      (_name, rows) => {
        const body = combined(rows, budget);

        expect(body).toEqual(separate(rows, budget));
        /* The order of entries and keys too. */
        expect(JSON.stringify(body)).toBe(
          JSON.stringify(separate(rows, budget)),
        );
      },
    );
  });

  it('rounds a sum once, not each of its days', () => {
    const history = combined(
      [MONDAY, TUESDAY, WEDNESDAY].map((date) =>
        row({ date, spend: '0.0000004' }),
      ),
    );

    expect(history.byModel).toEqual([
      { deployment: 'app', spend: 0.000001, requests: 3 },
    ]);
    expect(history.daily?.map(({ spend }) => spend)).toEqual([0, 0, 0, 0]);
  });

  it('gives the place of a reserved root name to a root without spend', () => {
    const history = combined([
      ...Array.from({ length: 9 }, (_value, index) =>
        row({ root: `root-${index}`, spend: String(20 - index) }),
      ),
      row({ root: 'other', spend: '5' }),
      row({ root: 'failed', spend: null, requests: 7 }),
    ]);

    expect(history.byModel?.slice(8)).toEqual([
      { deployment: 'root-8', spend: 12, requests: 1 },
      { deployment: 'failed', spend: 0, requests: 7 },
      { deployment: 'other', spend: 5, requests: 1 },
    ]);
  });

  it('gives the place of a paid model named other to no model without spend', () => {
    const history = combined(
      [
        ...Array.from({ length: 9 }, (_value, index) =>
          row({ model: `model-${index}`, spend: String(20 - index) }),
        ),
        row({ model: 'other', spend: '5' }),
        row({ model: 'failed', spend: null, requests: 7 }),
      ],
      budgetIn(Model),
    );

    expect(history.byModel?.slice(8)).toEqual([
      { deployment: 'model-8', spend: 12, requests: 1 },
      { deployment: 'other', spend: 5, requests: 8 },
    ]);
  });

  it('keeps the served models of the listed roots only', () => {
    const history = combined(
      [
        ...many(12),
        row({ root: 'other', model: 'hidden-1', spend: '90' }),
        row({ root: '', model: 'hidden-2', spend: '80' }),
      ],
      budgetIn(RootNested),
    );

    expect(history.byModel).toHaveLength(12);
    expect(history.byModel?.filter(({ servedBy }) => servedBy)).toHaveLength(
      10,
    );
    expect(JSON.stringify(history.byModel)).not.toContain('hidden');
  });

  it('never reads the served models of a root that is not listed', () => {
    const malformed = { deployment: '', usage_spend: 'x', usage_requests: -1 };

    expect(
      selectServedModels(
        {
          rows: [
            { root_deployment: 'unlisted', ...malformed },
            { root_deployment: '', ...malformed },
            { root_deployment: null, ...malformed },
            {
              root_deployment: 'app',
              deployment: 'gpt-4o',
              usage_spend: '1',
              usage_requests: 2,
            },
          ],
        },
        new Set(['app']),
      ).byRoot.get('app')?.size,
    ).toBe(1);
    expect(() =>
      selectServedModels(
        { rows: [{ root_deployment: 'app', ...malformed }] },
        new Set(['app']),
      ),
    ).toThrow(UsageHistoryMappingError);
  });

  it.each([
    ['a date outside the window', { usage_day: '2026-11-15 00:00:00' }],
    ['a spend that is not decimal text', { usage_spend: 1 }],
    ['a count that is not a count', { usage_requests: -1 }],
  ])('refuses %s in either combined answer', (_name, broken) => {
    const cells = {
      usage_day: `${MONDAY} 00:00:00`,
      usage_spend: '1',
      usage_requests: 1,
      ...broken,
    };

    expect(() =>
      combineDailyGroups(
        { rows: [{ ...cells, root_deployment: 'app' }] },
        DATES,
        undefined,
        HOURLY_SOURCE,
      ),
    ).toThrow(UsageHistoryMappingError);
    expect(() =>
      combineDailyClients(
        { rows: [{ ...cells, usage_client: 'chat' }] },
        DATES,
      ),
    ).toThrow(UsageHistoryMappingError);
  });

  it('refuses a model without a name, which only a root may lack', () => {
    const rows = [row({ root: '', model: '' })];

    expect(() => combined(rows, budgetIn(Model))).toThrow(
      UsageHistoryMappingError,
    );
    expect(combined(rows).byModel).toEqual([
      { deployment: 'unattributed', spend: 1, requests: 1 },
    ]);
  });

  it('reads every missing client type as unknown, on the window and on its days', () => {
    const { byClient, daily } = combined([
      row({ client: '' }),
      row({ client: null, spend: '3' }),
    ]);

    expect(byClient).toEqual([{ client: 'unknown', spend: 4, requests: 2 }]);
    expect(daily?.[0].byClient).toEqual({ unknown: 4 });
  });

  it('lists the first 100 client types, as many as the client split does, and counts the rest in other', () => {
    const history = combined(
      Array.from({ length: 101 }, (_value, index) =>
        row({ client: `client-${index}`, spend: String(200 - index) }),
      ),
    );

    expect(history.byClient).toHaveLength(100);
    expect(history.byClient?.at(-1)?.client).toBe('client-99');
    expect(Object.keys(history.daily?.[0].byClient ?? {})).toHaveLength(11);
    /* 200 + 199 + … + 100, without the ten listed. */
    expect(history.daily?.[0].byClient?.['other']).toBe(15150 - 1955);
  });

  it('calls a page full at 1000 rows', () => {
    const page = (length: number) => ({
      rows: Array.from({ length }, () => ({})),
    });

    expect(isFullCombinedPage(page(999))).toBe(false);
    expect(isFullCombinedPage(page(1000))).toBe(true);
  });
});
