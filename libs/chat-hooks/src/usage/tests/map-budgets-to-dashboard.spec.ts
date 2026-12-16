import type {
  BudgetStatsDto,
  UserBudgetDto,
} from '@epam/ai-dial-chat-api-client';
import { formatCost } from '@epam/ai-dial-chat-shared';
import { UsageLimitStatus } from '@epam/ai-dial-usage-dashboard';
import { describe, expect, it, vi } from 'vitest';
import type { FormatResetTime } from '../map-usage-data-to-dashboard';
import {
  BUDGET_DATA_I18N_KEYS,
  USAGE_DATA_I18N_KEYS,
  mapBudgetsToDashboard,
} from '../map-usage-data-to-dashboard';

type Translate = (key: string, options?: Record<string, unknown>) => string;

const t: Translate = (key, params) => {
  switch (key) {
    case USAGE_DATA_I18N_KEYS.todayTitle:
      return 'Today';
    case USAGE_DATA_I18N_KEYS.thisMonthTitle:
      return 'This month';
    case BUDGET_DATA_I18N_KEYS.allModels:
      return 'All models';
    case BUDGET_DATA_I18N_KEYS.coveredModels:
      return `Models: ${params?.models}`;
    default:
      return key;
  }
};

const noReset: FormatResetTime = () => undefined;
const names: Record<string, string> = { 'gpt-4o': 'GPT-4o' };
const resolveModelName = (id: string) => names[id];

const DAY = { total: 10, used: 1, resetsAt: '2026-11-18T00:00:00Z' };
const MONTH = { total: 200, used: 20, resetsAt: '2026-12-01T00:00:00Z' };

const budget = (overrides: Partial<UserBudgetDto> = {}): UserBudgetDto => ({
  budget: 'ORG/org-wide',
  costObject: 'ORG',
  default: false,
  windows: { day: DAY, month: MONTH },
  ...overrides,
});

type Source = { budgets: UserBudgetDto[]; costObject?: string };

const sourceWith = (
  budgets: UserBudgetDto[],
  costObject: string | undefined = 'ORG',
): Source => ({
  budgets,
  ...(costObject == null ? {} : { costObject }),
});

const map = (source: Source | undefined) =>
  mapBudgetsToDashboard(source, t, noReset, resolveModelName);

describe('mapBudgetsToDashboard', () => {
  it('lists only the budgets of the charged cost object, in response order', () => {
    const result = map(
      sourceWith([
        budget({ budget: 'ORG/first' }),
        budget({ budget: 'PRJ/other', costObject: 'PRJ' }),
        budget({ budget: 'ORG/second' }),
      ]),
    );

    expect(result.map((entry) => entry.title)).toEqual([
      'ORG/first',
      'ORG/second',
    ]);
  });

  it('keys a budget with windows by its budget id', () => {
    const result = map(
      sourceWith([budget({ budget: 'ORG/a' }), budget({ budget: 'ORG/b' })]),
    );

    expect(result.map((entry) => entry.id)).toEqual(['ORG/a', 'ORG/b']);
  });

  it('gives a sliced budget one item per slice, in slice order', () => {
    const slice = (name: string, used: number) => ({
      slice: name,
      windows: {
        day: { total: 10, used },
        month: { total: 100, used: used * 2 },
      },
    });
    const result = map(
      sourceWith([
        budget({
          budget: 'ORG/per-model',
          displayName: 'Per model',
          packages: ['*'],
          windows: undefined,
          slices: [slice('gpt-4o', 1), slice('claude', 3)],
        }),
      ]),
    );

    expect(result.map((entry) => entry.id)).toEqual([
      'ORG/per-model\u0000gpt-4o',
      'ORG/per-model\u0000claude',
    ]);
    expect(result.map((entry) => entry.title)).toEqual([
      'Per model',
      'Per model',
    ]);
    expect(result.map((entry) => entry.coverageLabel)).toEqual([
      'All models',
      'All models',
    ]);
    expect(result.map((entry) => entry.cards[0].used)).toEqual([1, 3]);
    expect(result.map((entry) => entry.cards[1].used)).toEqual([2, 6]);
  });

  it('lists no item for a per-object budget without slices, as the usage response did', () => {
    const result = map(
      sourceWith([
        budget({
          budget: 'ORG/per-model',
          per: ['object'],
          windows: undefined,
          slices: [],
        }),
      ]),
    );

    expect(result).toEqual([]);
  });

  it('keeps every item id distinct across plain and sliced budgets', () => {
    const result = map(
      sourceWith([
        budget({ budget: 'ORG/a' }),
        budget({
          budget: 'ORG/b',
          windows: undefined,
          slices: [
            { slice: 'x', windows: { day: DAY, month: MONTH } },
            { slice: 'y', windows: { day: DAY, month: MONTH } },
          ],
        }),
      ]),
    );

    expect(new Set(result.map((entry) => entry.id)).size).toBe(3);
  });

  it('returns an empty list without a cost object', () => {
    expect(map({ budgets: [budget()] })).toEqual([]);
  });

  it('returns an empty list without budgets or a source', () => {
    expect(map({ costObject: 'ORG' } as unknown as Source)).toEqual([]);
    expect(map(undefined)).toEqual([]);
  });

  it('returns an empty list when no budget belongs to the cost object', () => {
    expect(map(sourceWith([budget()], 'PRJ'))).toEqual([]);
  });

  it('titles a budget with its display name', () => {
    const [entry] = map(
      sourceWith([budget({ displayName: 'Organization-wide' })]),
    );

    expect(entry.title).toBe('Organization-wide');
  });

  it('falls back to the budget id for a blank or absent display name', () => {
    const [blank, absent] = map(
      sourceWith([
        budget({ displayName: '  ', budget: 'ORG/team' }),
        budget({ budget: 'ORG/other' }),
      ]),
    );

    expect(blank.title).toBe('ORG/team');
    expect(absent.title).toBe('ORG/other');
  });

  it('builds a Today card and a This month card, in that order', () => {
    const [entry] = map(sourceWith([budget()]));

    expect(entry.cards.map((card) => card.title)).toEqual([
      'Today',
      'This month',
    ]);
  });

  it('renders an unlimited day window as spend only', () => {
    const [entry] = map(
      sourceWith([
        budget({
          windows: {
            day: { total: 9223372036854776000, used: 1.5 },
            month: { total: 200, used: 50 },
          },
        }),
      ]),
    );

    expect(entry.cards[0]).toMatchObject({
      isUnlimited: true,
      status: UsageLimitStatus.Default,
    });
    expect(entry.cards[0]).not.toHaveProperty('totalLabel');
    expect(entry.cards[1]).toMatchObject({
      total: 200,
      totalLabel: formatCost(200),
      usedPercent: 25,
      status: UsageLimitStatus.Default,
    });
    expect(entry.cards[1].remainingLabel).toBeDefined();
  });

  it('keeps an over-budget percent unclamped', () => {
    const [entry] = map(
      sourceWith([
        budget({ windows: { day: DAY, month: { total: 200, used: 210 } } }),
      ]),
    );

    expect(entry.cards[1]).toMatchObject({
      usedPercent: 105,
      status: UsageLimitStatus.LimitReached,
    });
  });

  it('reads a budget that covers every model as All models', () => {
    const [entry] = map(sourceWith([budget({ packages: ['*'] })]));

    expect(entry.coverageLabel).toBe('All models');
  });

  it('lists covered models in their own order, by display name, an unknown term and a @package term as is', () => {
    const [entry] = map(
      sourceWith([
        budget({ packages: ['unknown-model', 'gpt-4o', '@team-pack'] }),
      ]),
    );

    expect(entry.coverageLabel).toBe(
      'Models: unknown-model, GPT-4o, @team-pack',
    );
  });

  it.each([[undefined], [[]]])(
    'omits the coverage line for packages %j',
    (packages) => {
      const [entry] = map(sourceWith([budget({ packages })]));

      expect(entry).not.toHaveProperty('coverageLabel');
    },
  );

  it('passes each window reset time through the host formatter', () => {
    const formatResetTime = vi.fn<FormatResetTime>((resetsAt) =>
      resetsAt == null
        ? undefined
        : {
            resetsAtMs: Date.parse(resetsAt),
            label: `resets ${resetsAt}`,
            isoValue: resetsAt,
            ariaLabel: 'a',
          },
    );

    const [entry] = mapBudgetsToDashboard(
      sourceWith([budget()]),
      t,
      formatResetTime,
      resolveModelName,
    );

    expect(formatResetTime).toHaveBeenCalledWith('2026-11-18T00:00:00Z');
    expect(entry.cards[0].resetIsoValue).toBe('2026-11-18T00:00:00Z');
    expect(entry.cards[1].resetIsoValue).toBe('2026-12-01T00:00:00Z');
  });

  it('returns deep-equal results for the same arguments without changing the input', () => {
    const source = sourceWith([budget({ packages: ['*'] })]);
    const before = structuredClone(source);

    expect(map(source)).toEqual(map(source));
    expect(source).toEqual(before);
  });

  describe('parity with the budgets of the usage response', () => {
    const legacy = (
      policy: string,
      day: { total: number; used: number },
      month: { total: number; used: number },
      overrides: Partial<BudgetStatsDto> = {},
    ): BudgetStatsDto => ({
      costObject: 'ORG',
      policy,
      day,
      month,
      ...overrides,
    });

    const legacyBudgets: BudgetStatsDto[] = [
      legacy(
        'org-wide',
        { total: 10, used: 1 },
        { total: 200, used: 20 },
        {
          displayName: 'Organization-wide',
          object: '*',
        },
      ),
      legacy(
        'other',
        { total: 5, used: 1 },
        { total: 50, used: 2 },
        {
          costObject: 'PRJ',
        },
      ),
      legacy('research', { total: 2 ** 63, used: 3 }, { total: 90, used: 95 }),
    ];

    const equivalent: UserBudgetDto[] = [
      budget({
        budget: 'ORG/org-wide',
        displayName: 'Organization-wide',
        packages: ['*'],
        windows: {
          day: { total: 10, used: 1 },
          month: { total: 200, used: 20 },
        },
      }),
      budget({
        budget: 'PRJ/other',
        costObject: 'PRJ',
        windows: {
          day: { total: 5, used: 1 },
          month: { total: 50, used: 2 },
        },
      }),
      budget({
        budget: 'ORG/research',
        displayName: 'research',
        windows: {
          day: { total: 2 ** 63, used: 3 },
          month: { total: 90, used: 95 },
        },
      }),
    ];

    it('gives the same titles, card figures and order', () => {
      const expected = legacyBudgets
        .filter((entry) => entry.costObject === 'ORG')
        .map((entry) => ({
          title: entry.displayName?.trim() ? entry.displayName : entry.policy,
          figures: [entry.day, entry.month].map((stats) => ({
            used: stats.used,
            isUnlimited: stats.total >= 2 ** 53,
            ...(stats.total >= 2 ** 53 ? {} : { total: stats.total }),
          })),
        }));

      const actual = map(sourceWith(equivalent)).map((entry) => ({
        title: entry.title,
        figures: entry.cards.map((card) => ({
          used: card.used,
          isUnlimited: card.isUnlimited === true,
          ...(card.isUnlimited ? {} : { total: card.total }),
        })),
      }));

      expect(actual).toEqual(expected);
    });
  });
});
