import { describe, expect, it } from 'vitest';
import {
  HOURLY_SOURCE,
  type UsageBudget,
  type UsageSource,
  LOG_SOURCE,
} from '../queries/usage-history.queries';
import { UsageHistoryBudgetBreakdown } from '../types/usage-history-budget-breakdown';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import {
  buildAvailableHistory,
  mapClientSplit,
  mapTokenTotals,
  needsUnattributedQuery,
  parseSpend,
  rankDeployments,
  selectTopClients,
  toRoundedSpend,
  UsageHistoryMappingError,
} from '../usage-history.mapper';
import { resolveUsageWindow, type UsageWindow } from '../usage-period';

const WEEK = resolveUsageWindow(
  UsageHistoryPeriod.Week,
  new Date('2026-11-19T10:00:00.000Z'),
); /* Monday 16th → Thursday 19th */

const day = (date: string) => `${date} 00:00:00.000`;

/* A daily totals row; its latest request defaults to noon of its day. */
const dailyRow = (
  date: string,
  spend: string | null,
  requests: number,
  latest = `${date} 12:00:00.000`,
) => ({
  usage_day: day(date),
  usage_spend: spend,
  usage_requests: requests,
  usage_latest_request: latest,
});

const modelRow = (
  deployment: string,
  spend: string | null,
  requests: number,
) => ({
  deployment,
  usage_spend: spend,
  usage_spend_rank: spend === null ? null : Number(spend),
  usage_requests: requests,
});

const dailyModelRow = (
  date: string,
  deployment: string,
  spend: string | null,
  requests: number,
) => ({
  usage_day: day(date),
  deployment,
  usage_spend: spend,
  usage_requests: requests,
});

/* A ranking or per-day row of a root breakdown; `null` is the group without a root. */
const rootRow = (root: string | null, spend: string, requests: number) => ({
  root_deployment: root,
  usage_spend: spend,
  usage_spend_rank: Number(spend),
  usage_requests: requests,
});

const dailyRootRow = (
  date: string,
  root: string | null,
  spend: string,
  requests: number,
) => ({
  usage_day: day(date),
  root_deployment: root,
  usage_spend: spend,
  usage_requests: requests,
});

const servedRow = (
  root: string,
  model: string,
  spend: string,
  requests: number,
) => ({
  root_deployment: root,
  deployment: model,
  usage_spend: spend,
  usage_spend_rank: Number(spend),
  usage_requests: requests,
});

const clientRow = (client: string | null, spend: string, requests: number) => ({
  usage_client: client,
  usage_spend: spend,
  usage_spend_rank: Number(spend),
  usage_requests: requests,
});

const dailyClientRow = (
  date: string,
  client: string | null,
  spend: string,
  requests: number,
) => ({
  usage_day: day(date),
  usage_client: client,
  usage_spend: spend,
  usage_requests: requests,
});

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

type Rows = Record<string, unknown>[];

/* The client breakdown as the service hands it over: Q4 mapped and ranked once. */
const clientBreakdownOf = (
  clients: Rows | undefined,
  dailyClients: Rows | undefined,
) => {
  if (clients === undefined) return undefined;
  const byClient = mapClientSplit({ rows: clients });
  return {
    byClient,
    top: selectTopClients(byClient),
    dailyClientSplit:
      dailyClients === undefined ? undefined : { rows: dailyClients },
  };
};

const build = ({
  window = WEEK,
  budget,
  source = LOG_SOURCE,
  daily = [] as Rows,
  models = [] as Rows,
  dailyModels,
  dailyUnattributed,
  servedBy,
  clients,
  dailyClients,
  tokens,
}: {
  window?: UsageWindow;
  budget?: UsageBudget;
  source?: UsageSource;
  daily?: Rows;
  models?: Rows;
  dailyModels?: Rows;
  dailyUnattributed?: Rows;
  servedBy?: Rows;
  clients?: Rows;
  dailyClients?: Rows;
  tokens?: Parameters<typeof buildAvailableHistory>[0]['tokens'];
}) =>
  buildAvailableHistory({
    period: UsageHistoryPeriod.Week,
    window,
    budget,
    source,
    dailyTotals: { rows: daily },
    ranked: rankDeployments({ rows: models }, budget, source),
    dailyTopModels:
      dailyModels === undefined ? undefined : { rows: dailyModels },
    dailyUnattributed:
      dailyUnattributed === undefined ? undefined : { rows: dailyUnattributed },
    servedBy: servedBy === undefined ? undefined : { rows: servedBy },
    clientBreakdown: clientBreakdownOf(clients, dailyClients),
    tokens,
  });

describe('usage history mapper', () => {
  describe('money', () => {
    it.each([
      ['0.123456789012', 0.123457],
      ['0.0000005', 0.000001],
      ['0.0000004999', 0],
      ['-0.0000005', -0.000001],
      ['12', 12],
      ['1.5', 1.5],
    ])('rounds %s half away from zero to %d', (text, expected) => {
      expect(toRoundedSpend(parseSpend(text))).toBe(expected);
    });

    it('reads a null sum as zero', () => {
      expect(parseSpend(null)).toBe(0n);
    });

    it('sums exactly where floating point would drift', () => {
      const tenths = Array.from({ length: 10 }, () => parseSpend('0.1'));

      expect(toRoundedSpend(tenths.reduce((a, b) => a + b, 0n))).toBe(1);
      expect(toRoundedSpend(parseSpend('0.1') + parseSpend('0.2'))).toBe(0.3);
    });

    it.each(['1e-7', 'abc', '', '1.2.3', true, 0.1, 12])(
      'rejects the malformed spend cell %j',
      (cell) => {
        expect(() => parseSpend(cell)).toThrow(UsageHistoryMappingError);
      },
    );
  });

  describe('daily series', () => {
    it('zero-fills every date of the window in ascending order', () => {
      const history = build({
        daily: [dailyRow('2026-11-17', '0.5', 2)],
        models: [modelRow('gpt-4o', '0.5', 2)],
        dailyModels: [dailyModelRow('2026-11-17', 'gpt-4o', '0.5', 2)],
      });

      expect(history.daily).toEqual([
        { date: '2026-11-16', spend: 0, requests: 0, byModel: {} },
        {
          date: '2026-11-17',
          spend: 0.5,
          requests: 2,
          byModel: { 'gpt-4o': 0.5 },
        },
        { date: '2026-11-18', spend: 0, requests: 0, byModel: {} },
        { date: '2026-11-19', spend: 0, requests: 0, byModel: {} },
      ]);
    });

    it('returns zeros, no models and no client key for empty usage', () => {
      const history = build({});

      expect(history).toEqual({
        available: true,
        period: {
          name: 'week',
          from: '2026-11-16T00:00:00.000Z',
          to: '2026-11-19T10:00:00.000Z',
        },
        currency: 'USD',
        totals: { spend: 0, requests: 0 },
        daily: WEEK.dates.map((date) => ({
          date,
          spend: 0,
          requests: 0,
          byModel: {},
        })),
        byModel: [],
      });
      expect('byClient' in history).toBe(false);
    });

    it('keeps a deployment with requests but no price on that date', () => {
      const history = build({
        daily: [dailyRow('2026-11-16', null, 3)],
        models: [modelRow('mcp-toolset', null, 3)],
        dailyModels: [dailyModelRow('2026-11-16', 'mcp-toolset', null, 3)],
      });

      expect(history.totals).toEqual({ spend: 0, requests: 3 });
      expect(history.daily?.[0].byModel).toEqual({ 'mcp-toolset': 0 });
    });

    it.each([
      ['a day outside the window', [dailyRow('2026-11-30', '1', 1)]],
      [
        'a day that is not midnight',
        [
          {
            usage_day: '2026-11-16 12:00:00.000',
            usage_spend: '1',
            usage_requests: 1,
            usage_latest_request: '2026-11-16 12:00:00.000',
          },
        ],
      ],
      [
        'a negative count',
        [
          {
            usage_day: day('2026-11-16'),
            usage_spend: '1',
            usage_requests: -1,
            usage_latest_request: '2026-11-16 12:00:00.000',
          },
        ],
      ],
      [
        'a non-numeric spend',
        [
          {
            usage_day: day('2026-11-16'),
            usage_spend: 'n/a',
            usage_requests: 1,
            usage_latest_request: '2026-11-16 12:00:00.000',
          },
        ],
      ],
    ])('rejects %s', (_label, rows) => {
      expect(() => build({ daily: rows })).toThrow(UsageHistoryMappingError);
    });

    it('rejects a response without rows', () => {
      expect(() =>
        buildAvailableHistory({
          period: UsageHistoryPeriod.Week,
          window: WEEK,
          /* A body of the wrong shape, as an untyped ADAS answer may be. */
          dailyTotals: { data: [] } as Parameters<
            typeof buildAvailableHistory
          >[0]['dailyTotals'],
          ranked: rankDeployments({ rows: [] }, undefined, LOG_SOURCE),
          source: LOG_SOURCE,
        }),
      ).toThrow(UsageHistoryMappingError);
    });

    it.each(['2026-11-16', '2026-11-16 00:00:00', '2026-11-16 00:00:00.000'])(
      'reads the day bucket rendered as %j',
      (bucket) => {
        const history = build({
          daily: [
            {
              usage_day: bucket,
              usage_spend: '1',
              usage_requests: 1,
              usage_latest_request: '2026-11-16 08:00:00.000',
            },
          ],
        });

        expect(history.daily?.[0]).toMatchObject({
          date: '2026-11-16',
          spend: 1,
          requests: 1,
        });
      },
    );

    it('accepts a request count sent as a digit string', () => {
      const history = build({
        daily: [dailyRow('2026-11-16', '1', '7' as unknown as number)],
      });

      expect(history.totals?.requests).toBe(7);
    });
  });

  describe('latest counted request', () => {
    it('takes the latest request across the days of the window', () => {
      const history = build({
        daily: [
          dailyRow('2026-11-16', '1', 1, '2026-11-16 18:20:01.500'),
          dailyRow('2026-11-18', '1', 1, '2026-11-18 09:52:17.204'),
          dailyRow('2026-11-17', '1', 1, '2026-11-17 23:59:59.999'),
        ],
      });

      expect(history.latestRequestAt).toBe('2026-11-18T09:52:17.204Z');
    });

    it('has no latestRequestAt key for an empty window', () => {
      expect('latestRequestAt' in build({})).toBe(false);
    });

    it('places latestRequestAt right after the period', () => {
      const history = build({ daily: [dailyRow('2026-11-16', '1', 1)] });

      expect(Object.keys(history).slice(0, 3)).toEqual([
        'available',
        'period',
        'latestRequestAt',
      ]);
    });

    it.each([
      ['2026-11-18 09:52:17', '2026-11-18T09:52:17.000Z'],
      ['2026-11-18 09:52:17.2', '2026-11-18T09:52:17.200Z'],
      ['2026-11-18 09:52:17.204', '2026-11-18T09:52:17.204Z'],
      ['2026-11-18 09:52:17.204999', '2026-11-18T09:52:17.204Z'],
      ['2026-11-18 09:52:17.204999999', '2026-11-18T09:52:17.204Z'],
    ])('reads the latest request rendered as %j', (cell, expected) => {
      const history = build({
        daily: [dailyRow('2026-11-18', '1', 1, cell)],
      });

      expect(history.latestRequestAt).toBe(expected);
    });

    it.each([
      ['null', null],
      ['a number', 1795010709120],
      ['an ISO string', '2026-11-18T09:52:17.204Z'],
      ['text', 'yesterday'],
      ['an impossible time', '2026-11-18 25:00:00.000'],
      ['an impossible minute', '2026-11-18 09:61:00.000'],
      ['another date than its day', '2026-11-17 09:52:17.204'],
      ['ten fraction digits', '2026-11-18 09:52:17.2049999999'],
    ])('rejects a latest-request cell that is %s', (_label, cell) => {
      expect(() =>
        build({
          daily: [
            {
              usage_day: day('2026-11-18'),
              usage_spend: '1',
              usage_requests: 1,
              usage_latest_request: cell,
            },
          ],
        }),
      ).toThrow(UsageHistoryMappingError);
    });

    it('rejects a daily totals row without the latest-request cell', () => {
      expect(() =>
        build({
          daily: [
            {
              usage_day: day('2026-11-18'),
              usage_spend: '1',
              usage_requests: 1,
            },
          ],
        }),
      ).toThrow(UsageHistoryMappingError);
    });

    it('maps the per-day rows without a root, which have no latest-request cell', () => {
      const history = build({
        budget: ROOT_BUDGET,
        daily: [dailyRow('2026-11-16', '2', 2, '2026-11-16 07:00:00.000')],
        dailyUnattributed: [
          { usage_day: day('2026-11-16'), usage_spend: '2', usage_requests: 2 },
        ],
      });

      expect(history.latestRequestAt).toBe('2026-11-16T07:00:00.000Z');
      expect(history.byModel).toEqual([
        { deployment: 'unattributed', spend: 2, requests: 2 },
      ]);
    });
  });

  describe('token totals', () => {
    const tokenRow = (prompt: unknown, cached: unknown, creation: unknown) => ({
      usage_prompt_tokens: prompt,
      usage_cached_tokens: cached,
      usage_cache_creation_tokens: creation,
    });

    it('reads the three sums of the single row', () => {
      expect(mapTokenTotals({ rows: [tokenRow(1200, 800, 100)] })).toEqual({
        prompt: 1200,
        cached: 800,
        cacheCreation: 100,
      });
    });

    it('reads null cache counters as zero', () => {
      expect(mapTokenTotals({ rows: [tokenRow(800, null, null)] })).toEqual({
        prompt: 800,
        cached: 0,
        cacheCreation: 0,
      });
    });

    it('reads a row of null sums, a window without rows, as zeros', () => {
      expect(mapTokenTotals({ rows: [tokenRow(null, null, null)] })).toEqual({
        prompt: 0,
        cached: 0,
        cacheCreation: 0,
      });
    });

    it('accepts sums sent as digit strings', () => {
      expect(mapTokenTotals({ rows: [tokenRow('1200', '0', '7')] })).toEqual({
        prompt: 1200,
        cached: 0,
        cacheCreation: 7,
      });
    });

    it.each([
      ['a negative sum', [tokenRow(-5, 0, 0)]],
      ['a fraction', [tokenRow(12.5, 0, 0)]],
      ['text', [tokenRow('abc', 0, 0)]],
      ['an unsafe integer', [tokenRow(2 ** 53, 0, 0)]],
      ['a boolean', [tokenRow(1, true, 0)]],
      ['no row', []],
      ['two rows', [tokenRow(1, 0, 0), tokenRow(2, 0, 0)]],
    ])('rejects %s', (_label, rows) => {
      expect(() => mapTokenTotals({ rows })).toThrow(UsageHistoryMappingError);
    });

    it('places tokens right after totals when they were read', () => {
      const history = build({
        daily: [dailyRow('2026-11-16', '1', 1)],
        tokens: { prompt: 1200, cached: 800, cacheCreation: 100 },
      });

      expect(history.tokens).toEqual({
        prompt: 1200,
        cached: 800,
        cacheCreation: 100,
      });
      const keys = Object.keys(history);
      expect(keys.indexOf('tokens')).toBe(keys.indexOf('totals') + 1);
    });

    it('has no tokens key when they were not read', () => {
      expect('tokens' in build({})).toBe(false);
    });
  });

  describe('model breakdown', () => {
    const twelveModels = Array.from({ length: 12 }, (_, index) =>
      modelRow(
        `model-${String(index).padStart(2, '0')}`,
        String(12 - index),
        1,
      ),
    );
    /* model-00 spends 12, …, model-11 spends 1: 78 in total over 12 requests. */
    const twelveDaily = [dailyRow('2026-11-16', '78', 12)];

    it('lists at most ten deployments then other with the remainder', () => {
      const history = build({
        daily: twelveDaily,
        models: twelveModels,
        dailyModels: twelveModels
          .slice(0, 10)
          .map((row) =>
            dailyModelRow('2026-11-16', row.deployment, row.usage_spend, 1),
          ),
      });

      expect(history.byModel).toHaveLength(11);
      expect(history.byModel?.slice(0, 2)).toEqual([
        { deployment: 'model-00', spend: 12, requests: 1 },
        { deployment: 'model-01', spend: 11, requests: 1 },
      ]);
      expect(history.byModel?.[10]).toEqual({
        deployment: 'other',
        spend: 3,
        requests: 2,
      });
      expect(Object.keys(history.daily?.[0].byModel ?? {})).toEqual([
        ...twelveModels.slice(0, 10).map((row) => row.deployment),
        'other',
      ]);
      expect(history.daily?.[0].byModel.other).toBe(3);
    });

    it('has no other entry for exactly ten deployments', () => {
      const ten = twelveModels.slice(0, 10);
      const history = build({
        daily: [dailyRow('2026-11-16', '75', 10)],
        models: ten,
        dailyModels: ten.map((row) =>
          dailyModelRow('2026-11-16', row.deployment, row.usage_spend, 1),
        ),
      });

      expect(history.byModel).toHaveLength(10);
      expect(history.byModel?.map((entry) => entry.deployment)).not.toContain(
        'other',
      );
    });

    it('shows only other on a day used only by lower-ranked deployments', () => {
      const history = build({
        daily: [...twelveDaily, dailyRow('2026-11-18', '0.25', 2)],
        models: twelveModels,
        dailyModels: [],
      });

      expect(history.daily?.[2]).toEqual({
        date: '2026-11-18',
        spend: 0.25,
        requests: 2,
        byModel: { other: 0.25 },
      });
    });

    it('breaks spend ties by requests, then by name', () => {
      const ranked = rankDeployments(
        {
          rows: [
            modelRow('b', '1', 1),
            modelRow('a', '1', 1),
            modelRow('c', '1', 5),
            modelRow('d', '2', 1),
          ],
        },
        undefined,
        LOG_SOURCE,
      );

      expect(ranked.named.map((entry) => entry.deployment)).toEqual([
        'd',
        'c',
        'a',
        'b',
      ]);
    });

    it('lists a real deployment named other by name when there is no remainder', () => {
      const history = build({
        daily: [dailyRow('2026-11-16', '1', 1)],
        models: [modelRow('other', '1', 1)],
        dailyModels: [dailyModelRow('2026-11-16', 'other', '1', 1)],
      });

      expect(history.byModel).toEqual([
        { deployment: 'other', spend: 1, requests: 1 },
      ]);
    });

    it('folds a real deployment named other into the remainder', () => {
      const models = [
        modelRow('other', '100', 1),
        ...twelveModels.slice(0, 10),
      ];
      const history = build({
        daily: [dailyRow('2026-11-16', '175', 11)],
        models,
      });

      const names = history.byModel?.map((entry) => entry.deployment) ?? [];
      expect(names.filter((name) => name === 'other')).toHaveLength(1);
      expect(names.at(-1)).toBe('other');
      expect(history.byModel?.at(-1)).toEqual({
        deployment: 'other',
        spend: 100,
        requests: 1,
      });
    });

    it('rejects a per-day row for a deployment that was not requested', () => {
      expect(() =>
        build({
          daily: [dailyRow('2026-11-16', '1', 1)],
          models: [modelRow('gpt-4o', '1', 1)],
          dailyModels: [dailyModelRow('2026-11-16', 'claude', '1', 1)],
        }),
      ).toThrow(UsageHistoryMappingError);
    });

    it('never reports a negative remainder when a later query saw more rows', () => {
      const history = build({
        daily: [dailyRow('2026-11-16', '10', 10)],
        models: twelveModels,
      });

      expect(history.byModel?.at(-1)).toEqual({
        deployment: 'other',
        spend: 0,
        requests: 0,
      });
    });
  });

  describe('client breakdown', () => {
    it('merges missing enrichment values into unknown and sorts by spend', () => {
      expect(
        mapClientSplit({
          rows: [
            { usage_client: 'chat', usage_spend: '1', usage_requests: 3 },
            { usage_client: null, usage_spend: '0.5', usage_requests: 1 },
            { usage_client: '', usage_spend: '0.75', usage_requests: 2 },
            { usage_client: 'claudecode', usage_spend: '2', usage_requests: 1 },
          ],
        }),
      ).toEqual([
        { client: 'claudecode', spend: 2, requests: 1 },
        { client: 'unknown', spend: 1.25, requests: 3 },
        { client: 'chat', spend: 1, requests: 3 },
      ]);
    });

    it('adds byClient only when the client split was queried', () => {
      const history = build({
        clients: [
          { usage_client: 'chat', usage_spend: '0', usage_requests: 0 },
        ],
        dailyClients: [],
      });

      expect(history.byClient).toEqual([
        { client: 'chat', spend: 0, requests: 0 },
      ]);
    });

    it('rejects a client cell that is not a string', () => {
      expect(() =>
        mapClientSplit({
          rows: [{ usage_client: 42, usage_spend: '1', usage_requests: 1 }],
        }),
      ).toThrow(UsageHistoryMappingError);
    });
  });

  describe('daily client split', () => {
    const TWELVE_CLIENTS = [
      'c-01',
      'c-02',
      'other',
      'c-03',
      'c-04',
      'c-05',
      'c-06',
      'c-07',
      'c-08',
      'c-09',
      'c-10',
      'c-11',
    ];
    /* Spend 12, 11, … 1 in that order, so the order above is the ranking. */
    const twelveClientRows = TWELVE_CLIENTS.map((client, index) =>
      clientRow(client, String(12 - index), 1),
    );

    it('splits each day by the listed clients and leaves a day without usage empty', () => {
      const history = build({
        daily: [
          dailyRow('2026-11-17', '1', 30),
          dailyRow('2026-11-18', '0.234568', 12),
        ],
        clients: [
          clientRow('chat', '1', 35),
          clientRow('claudecode', '0.234568', 7),
        ],
        dailyClients: [
          dailyClientRow('2026-11-17', 'chat', '0.9', 26),
          dailyClientRow('2026-11-17', 'claudecode', '0.1', 4),
          dailyClientRow('2026-11-18', 'chat', '0.1', 9),
          dailyClientRow('2026-11-18', 'claudecode', '0.134568', 3),
        ],
      });

      expect(history.daily?.map((entry) => entry.byClient)).toEqual([
        {},
        { chat: 0.9, claudecode: 0.1 },
        { chat: 0.1, claudecode: 0.134568 },
        {},
      ]);
      for (const entry of history.daily ?? []) {
        const sum = Object.values(entry.byClient ?? {}).reduce(
          (total, spend) => total + spend,
          0,
        );
        expect(sum).toBeCloseTo(entry.spend, 6);
      }
    });

    it('omits a client with no spend and no requests that day, and keeps one with requests', () => {
      const history = build({
        daily: [dailyRow('2026-11-17', '0', 2)],
        clients: [clientRow('chat', '0', 0), clientRow('claudecode', '0', 2)],
        dailyClients: [
          dailyClientRow('2026-11-17', 'chat', '0', 0),
          dailyClientRow('2026-11-17', 'claudecode', '0', 2),
        ],
      });

      expect(history.daily?.[1].byClient).toEqual({ claudecode: 0 });
    });

    it('lists the enrichment own other label by name when ten or fewer clients have usage', () => {
      const history = build({
        daily: [dailyRow('2026-11-17', '3', 3)],
        clients: [clientRow('chat', '2', 2), clientRow('other', '1', 1)],
        dailyClients: [
          dailyClientRow('2026-11-17', 'chat', '2', 2),
          dailyClientRow('2026-11-17', 'other', '1', 1),
        ],
      });

      expect(history.daily?.[1].byClient).toEqual({ chat: 2, other: 1 });
    });

    it('folds every client beyond the ten listed, the enrichment own other included, into other', () => {
      const listed = TWELVE_CLIENTS.filter((client) => client !== 'other');
      const history = build({
        daily: [
          dailyRow('2026-11-17', '12', 12),
          dailyRow('2026-11-18', '0.5', 1),
        ],
        clients: twelveClientRows,
        dailyClients: listed
          .slice(0, 10)
          .map((client) => dailyClientRow('2026-11-17', client, '1', 1)),
      });

      expect(selectTopClients(history.byClient ?? [])).toEqual({
        listed: listed.slice(0, 10),
        hasOther: true,
      });
      expect(Object.keys(history.daily?.[1].byClient ?? {})).toEqual([
        ...listed.slice(0, 10),
        'other',
      ]);
      expect(history.daily?.[1].byClient?.['other']).toBe(2);
      expect(history.daily?.[2].byClient).toEqual({ other: 0.5 });
    });

    it('reads unknown per day from the rows without an enrichment value', () => {
      const history = build({
        daily: [dailyRow('2026-11-17', '3', 3)],
        clients: [clientRow('chat', '1', 1), clientRow('', '2', 2)],
        dailyClients: [
          dailyClientRow('2026-11-17', 'chat', '1', 1),
          dailyClientRow('2026-11-17', '', '2', 2),
        ],
      });

      expect(history.byClient).toEqual([
        { client: 'unknown', spend: 2, requests: 2 },
        { client: 'chat', spend: 1, requests: 1 },
      ]);
      expect(history.daily?.[1].byClient).toEqual({ unknown: 2, chat: 1 });
    });

    it('never reports a negative other when the per-day split saw later rows than the day total', () => {
      const history = build({
        daily: [dailyRow('2026-11-17', '1', 2)],
        clients: twelveClientRows,
        dailyClients: [dailyClientRow('2026-11-17', 'c-01', '1.5', 5)],
      });

      expect(history.daily?.[1].byClient).toEqual({ 'c-01': 1.5 });
    });

    it('leaves byClient out of every day when the client breakdown was not read', () => {
      const history = build({ daily: [dailyRow('2026-11-17', '1', 1)] });

      expect(history.byClient).toBeUndefined();
      for (const entry of history.daily ?? []) {
        expect(entry).not.toHaveProperty('byClient');
      }
    });

    it.each([
      [
        'a client that was not requested',
        dailyClientRow('2026-11-17', 'codex', '1', 1),
      ],
      [
        'a day outside the window',
        dailyClientRow('2026-11-21', 'chat', '1', 1),
      ],
      ['a malformed spend cell', dailyClientRow('2026-11-17', 'chat', 'x', 1)],
      [
        'a client cell that is not a name',
        { ...dailyClientRow('2026-11-17', 'chat', '1', 1), usage_client: 7 },
      ],
    ])('rejects a per-day client row with %s', (_label, row) => {
      expect(() =>
        build({
          daily: [dailyRow('2026-11-17', '1', 1)],
          clients: [clientRow('chat', '1', 1)],
          dailyClients: [row],
        }),
      ).toThrow(UsageHistoryMappingError);
    });

    it('rejects a client split that lists clients without its per-day split', () => {
      expect(() => build({ clients: [clientRow('chat', '1', 1)] })).toThrow(
        UsageHistoryMappingError,
      );
    });
  });

  describe('rollup source', () => {
    /* A rollup daily totals row: the rollup has no request times. */
    const rollupDailyRow = (date: string, spend: string, requests: number) => ({
      usage_day: `${date} 00:00:00`,
      usage_spend: spend,
      usage_requests: requests,
    });

    it('groups the whole history by root and lists its rows without a root as unattributed', () => {
      const history = build({
        source: HOURLY_SOURCE,
        daily: [rollupDailyRow('2026-11-16', '3.5', 7)],
        models: [rootRow('my-app', '3', 2), rootRow('', '0.5', 5)],
        dailyModels: [dailyRootRow('2026-11-16', 'my-app', '3', 2)],
        dailyUnattributed: [rollupDailyRow('2026-11-16', '0.5', 5)],
      });

      expect(history.byModel).toEqual([
        { deployment: 'my-app', spend: 3, requests: 2 },
        { deployment: 'unattributed', spend: 0.5, requests: 5 },
      ]);
      expect(history.daily?.[0].byModel).toEqual({
        'my-app': 3,
        unattributed: 0.5,
      });
    });

    it('folds a real root named other into the remainder of the whole history', () => {
      const history = build({
        source: HOURLY_SOURCE,
        daily: [rollupDailyRow('2026-11-16', '3', 2)],
        models: [rootRow('other', '2', 1), rootRow('my-app', '1', 1)],
        dailyModels: [dailyRootRow('2026-11-16', 'my-app', '1', 1)],
      });

      expect(history.byModel).toEqual([
        { deployment: 'my-app', spend: 1, requests: 1 },
        { deployment: 'other', spend: 2, requests: 1 },
      ]);
    });

    it('asks for the rows without a root of the whole history only on the rollup', () => {
      const models = { rows: [rootRow('my-app', '1', 1), rootRow('', '1', 1)] };

      expect(
        needsUnattributedQuery(
          rankDeployments(models, undefined, HOURLY_SOURCE),
          undefined,
          HOURLY_SOURCE,
        ),
      ).toBe(true);
      expect(
        needsUnattributedQuery(
          rankDeployments(
            { rows: [modelRow('gpt-4o', '1', 1)] },
            undefined,
            LOG_SOURCE,
          ),
          undefined,
          LOG_SOURCE,
        ),
      ).toBe(false);
    });

    it('refuses a null root on the rollup, which the per-day query without a root cannot match', () => {
      expect(() =>
        rankDeployments(
          { rows: [rootRow(null, '1', 1)] },
          undefined,
          HOURLY_SOURCE,
        ),
      ).toThrow(UsageHistoryMappingError);
    });

    it('has no latest request on the rollup', () => {
      const history = build({
        source: HOURLY_SOURCE,
        daily: [rollupDailyRow('2026-11-16', '1', 1)],
        models: [rootRow('my-app', '1', 1)],
        dailyModels: [dailyRootRow('2026-11-16', 'my-app', '1', 1)],
      });

      expect(history).not.toHaveProperty('latestRequestAt');
      expect(history.totals).toEqual({ spend: 1, requests: 1 });
    });
  });

  describe('root breakdown', () => {
    const twelveRoots = Array.from({ length: 12 }, (_, index) =>
      rootRow(`root-${String(index).padStart(2, '0')}`, String(12 - index), 1),
    );
    const names = (history: ReturnType<typeof build>) =>
      history.byModel?.map((entry) => entry.deployment) ?? [];

    it('lists the top ten roots, then other, then unattributed, summing to the totals', () => {
      const history = build({
        budget: ROOT_BUDGET,
        daily: [dailyRow('2026-11-16', '83', 14)],
        models: [...twelveRoots, rootRow(null, '5', 2)],
        dailyModels: twelveRoots
          .slice(0, 10)
          .map((row) =>
            dailyRootRow('2026-11-16', row.root_deployment, row.usage_spend, 1),
          ),
        dailyUnattributed: [dailyRow('2026-11-16', '5', 2)],
      });

      expect(names(history)).toEqual([
        ...twelveRoots.slice(0, 10).map((row) => row.root_deployment),
        'other',
        'unattributed',
      ]);
      expect(history.byModel?.slice(-2)).toEqual([
        { deployment: 'other', spend: 3, requests: 2 },
        { deployment: 'unattributed', spend: 5, requests: 2 },
      ]);
      expect(
        history.byModel?.reduce((sum, entry) => sum + entry.spend, 0),
      ).toBe(history.totals?.spend);
      expect(Object.keys(history.daily?.[0].byModel ?? {})).toEqual(
        names(history),
      );
      expect(history.daily?.[0].byModel).toMatchObject({
        other: 3,
        unattributed: 5,
      });
    });

    it('lists only unattributed when no paid row has a root', () => {
      const history = build({
        budget: ROOT_BUDGET,
        daily: [
          dailyRow('2026-11-16', '1.5', 2),
          dailyRow('2026-11-18', '1', 1),
        ],
        models: [rootRow(null, '2.5', 3)],
        dailyUnattributed: [
          dailyRow('2026-11-16', '1.5', 2),
          dailyRow('2026-11-18', '1', 1),
        ],
      });

      expect(history.byModel).toEqual([
        { deployment: 'unattributed', spend: 2.5, requests: 3 },
      ]);
      expect(history.daily?.map((entry) => entry.byModel)).toEqual([
        { unattributed: 1.5 },
        {},
        { unattributed: 1 },
        {},
      ]);
    });

    it('takes unattributed from its own query, not from the ranking row', () => {
      const history = build({
        budget: ROOT_BUDGET,
        daily: [dailyRow('2026-11-16', '7', 3)],
        models: [rootRow('pro-tier', '5', 1), rootRow(null, '1', 1)],
        dailyModels: [dailyRootRow('2026-11-16', 'pro-tier', '5', 1)],
        dailyUnattributed: [dailyRow('2026-11-16', '2', 2)],
      });

      expect(history.byModel?.at(-1)).toEqual({
        deployment: 'unattributed',
        spend: 2,
        requests: 2,
      });
    });

    it('counts a real root named unattributed in other', () => {
      const history = build({
        budget: ROOT_BUDGET,
        daily: [dailyRow('2026-11-16', '6', 3)],
        models: [rootRow('pro-tier', '5', 2), rootRow('unattributed', '1', 1)],
        dailyModels: [dailyRootRow('2026-11-16', 'pro-tier', '5', 2)],
      });

      expect(history.byModel).toEqual([
        { deployment: 'pro-tier', spend: 5, requests: 2 },
        { deployment: 'other', spend: 1, requests: 1 },
      ]);
      expect(history.daily?.[0].byModel).toEqual({ 'pro-tier': 5, other: 1 });
    });

    it('splits a day into other and unattributed when no root is listed by name', () => {
      const history = build({
        budget: ROOT_BUDGET,
        daily: [dailyRow('2026-11-16', '3', 3)],
        models: [rootRow('unattributed', '1', 1), rootRow(null, '2', 2)],
        dailyUnattributed: [dailyRow('2026-11-16', '2', 2)],
      });

      expect(history.byModel).toEqual([
        { deployment: 'other', spend: 1, requests: 1 },
        { deployment: 'unattributed', spend: 2, requests: 2 },
      ]);
      expect(history.daily?.[0].byModel).toEqual({ other: 1, unattributed: 2 });
    });

    it('folds a real root named other into the remainder a real unattributed root creates', () => {
      const history = build({
        budget: ROOT_BUDGET,
        daily: [dailyRow('2026-11-16', '8', 3)],
        models: [
          rootRow('pro-tier', '5', 1),
          rootRow('other', '2', 1),
          rootRow('unattributed', '1', 1),
        ],
        dailyModels: [dailyRootRow('2026-11-16', 'pro-tier', '5', 1)],
      });

      expect(history.byModel).toEqual([
        { deployment: 'pro-tier', spend: 5, requests: 1 },
        { deployment: 'other', spend: 3, requests: 2 },
      ]);
    });

    it('never lists a real root named other, even with no other remainder', () => {
      const history = build({
        budget: ROOT_BUDGET,
        daily: [dailyRow('2026-11-16', '14', 3)],
        models: [rootRow('other', '9', 2), rootRow('pro-tier', '5', 1)],
        dailyModels: [dailyRootRow('2026-11-16', 'pro-tier', '5', 1)],
      });

      expect(history.byModel).toEqual([
        { deployment: 'pro-tier', spend: 5, requests: 1 },
        { deployment: 'other', spend: 9, requests: 2 },
      ]);
      expect(history.daily?.[0].byModel).toEqual({ 'pro-tier': 5, other: 9 });
    });

    it('accepts a null group only in a root breakdown', () => {
      const nullDeployment = {
        rows: [{ ...modelRow('x', '1', 1), deployment: null }],
      };

      expect(() =>
        rankDeployments(nullDeployment, undefined, LOG_SOURCE),
      ).toThrow(UsageHistoryMappingError);
      expect(() => rankDeployments(nullDeployment, BUDGET, LOG_SOURCE)).toThrow(
        UsageHistoryMappingError,
      );
      expect(
        rankDeployments(
          { rows: [rootRow(null, '1', 1)] },
          ROOT_BUDGET,
          LOG_SOURCE,
        ),
      ).toEqual({ named: [], hasUnrooted: true, isFullPage: false });
    });

    it.each([42, '', undefined])('rejects a root cell of %j', (cell) => {
      expect(() =>
        rankDeployments(
          { rows: [{ ...rootRow('x', '1', 1), root_deployment: cell }] },
          ROOT_BUDGET,
          LOG_SOURCE,
        ),
      ).toThrow(UsageHistoryMappingError);
    });

    it('rejects a per-day row without a root, which the per-day split never requests', () => {
      expect(() =>
        build({
          budget: ROOT_BUDGET,
          daily: [dailyRow('2026-11-16', '1', 1)],
          models: [rootRow('pro-tier', '1', 1)],
          dailyModels: [dailyRootRow('2026-11-16', null, '1', 1)],
        }),
      ).toThrow(UsageHistoryMappingError);
    });

    it('asks for the rows without a root only when the ranking shows one or fills its page', () => {
      const ranking = (rows: Rows) =>
        rankDeployments({ rows }, ROOT_BUDGET, LOG_SOURCE);
      const fullPage = Array.from({ length: 1000 }, (_, index) =>
        rootRow(`root-${index}`, '1', 1),
      );

      expect(
        needsUnattributedQuery(
          ranking([rootRow('a', '1', 1)]),
          ROOT_BUDGET,
          LOG_SOURCE,
        ),
      ).toBe(false);
      expect(
        needsUnattributedQuery(
          ranking([rootRow(null, '1', 1)]),
          ROOT_BUDGET,
          LOG_SOURCE,
        ),
      ).toBe(true);
      expect(
        needsUnattributedQuery(ranking(fullPage), ROOT_BUDGET, LOG_SOURCE),
      ).toBe(true);
      expect(
        needsUnattributedQuery(
          rankDeployments(
            { rows: [modelRow('a', '1', 1)] },
            BUDGET,
            LOG_SOURCE,
          ),
          BUDGET,
          LOG_SOURCE,
        ),
      ).toBe(false);
    });
  });

  describe('models that served a root', () => {
    /* One root `pro-tier` with the given figures and the given served-by rows. */
    const nested = (spend: string, requests: number, served: Rows) =>
      build({
        budget: ROOT_NESTED_BUDGET,
        daily: [dailyRow('2026-11-16', spend, requests)],
        models: [rootRow('pro-tier', spend, requests)],
        dailyModels: [dailyRootRow('2026-11-16', 'pro-tier', spend, requests)],
        servedBy: served,
      }).byModel?.[0].servedBy;

    it('lists the models behind an alias with their spend and calls', () => {
      expect(
        nested('1.1', 37, [
          servedRow('pro-tier', 'gpt-4o', '0.8', 30),
          servedRow('pro-tier', 'gpt-4o-mini', '0.3', 7),
        ]),
      ).toEqual([
        { deployment: 'gpt-4o', spend: 0.8, requests: 30 },
        { deployment: 'gpt-4o-mini', spend: 0.3, requests: 7 },
      ]);
    });

    it('orders the models by spend, then requests, then name', () => {
      const served = nested('5', 8, [
        servedRow('pro-tier', 'b', '1', 1),
        servedRow('pro-tier', 'a', '1', 1),
        servedRow('pro-tier', 'c', '1', 5),
        servedRow('pro-tier', 'd', '2', 1),
      ]);

      expect(served?.map((entry) => entry.deployment)).toEqual([
        'd',
        'c',
        'a',
        'b',
      ]);
    });

    it('adds no remainder when the models sum exactly to the root', () => {
      expect(
        nested('0.3', 3, [
          servedRow('pro-tier', 'gpt-4o', '0.1', 1),
          servedRow('pro-tier', 'gpt-4o-mini', '0.2', 2),
        ]),
      ).toEqual([
        { deployment: 'gpt-4o-mini', spend: 0.2, requests: 2 },
        { deployment: 'gpt-4o', spend: 0.1, requests: 1 },
      ]);
    });

    it('rounds each served spend on its own', () => {
      const history = build({
        budget: ROOT_NESTED_BUDGET,
        daily: [dailyRow('2026-11-16', '0.2469128', 2)],
        models: [rootRow('pro-tier', '0.2469128', 2)],
        servedBy: [
          servedRow('pro-tier', 'm1', '0.1234564', 1),
          servedRow('pro-tier', 'm2', '0.1234564', 1),
        ],
      });

      expect(history.byModel?.[0]).toEqual({
        deployment: 'pro-tier',
        spend: 0.246913,
        requests: 2,
        servedBy: [
          { deployment: 'm1', spend: 0.123456, requests: 1 },
          { deployment: 'm2', spend: 0.123456, requests: 1 },
        ],
      });
    });

    /* Pads the served-by rows to their limit with zero-usage models of `pro-tier`. */
    const fullPage = (rows: Rows): Rows => [
      ...rows,
      ...Array.from({ length: 1000 - rows.length }, (_, index) =>
        servedRow('pro-tier', `pad-${String(index).padStart(3, '0')}`, '0', 0),
      ),
    ];
    const withoutPads = (served: ReturnType<typeof nested>) =>
      served?.filter((entry) => !entry.deployment.startsWith('pad-'));

    it('ends with other holding the difference when the page cut the lowest pairs', () => {
      const served = nested(
        '5',
        5,
        fullPage([servedRow('pro-tier', 'gpt-4o', '3', 3)]),
      );

      expect(served).toHaveLength(1001);
      expect(withoutPads(served)).toEqual([
        { deployment: 'gpt-4o', spend: 3, requests: 3 },
        { deployment: 'other', spend: 2, requests: 2 },
      ]);
    });

    it('folds a real model named other into that remainder', () => {
      expect(
        withoutPads(
          nested(
            '5',
            5,
            fullPage([
              servedRow('pro-tier', 'gpt-4o', '3', 3),
              servedRow('pro-tier', 'other', '1', 1),
            ]),
          ),
        ),
      ).toEqual([
        { deployment: 'gpt-4o', spend: 3, requests: 3 },
        { deployment: 'other', spend: 2, requests: 2 },
      ]);
    });

    it.each([
      ['below', '3', 3],
      ['above (calls ingested after the ranking)', '1.3', 7],
    ])(
      'adds no other below the limit when the models sum %s the root',
      (_label, spend, requests) => {
        expect(
          nested('1', 5, [servedRow('pro-tier', 'gpt-4o', spend, requests)]),
        ).toEqual([{ deployment: 'gpt-4o', spend: Number(spend), requests }]);
      },
    );

    it('lists a real model named other by name when nothing was cut', () => {
      expect(
        nested('4', 4, [
          servedRow('pro-tier', 'gpt-4o', '3', 3),
          servedRow('pro-tier', 'other', '1', 1),
        ]),
      ).toEqual([
        { deployment: 'gpt-4o', spend: 3, requests: 3 },
        { deployment: 'other', spend: 1, requests: 1 },
      ]);
    });

    it('gives servedBy to every named root and never to other or unattributed', () => {
      const roots = Array.from({ length: 11 }, (_, index) =>
        rootRow(
          `root-${String(index).padStart(2, '0')}`,
          String(11 - index),
          1,
        ),
      );
      const history = build({
        budget: ROOT_NESTED_BUDGET,
        daily: [dailyRow('2026-11-16', '67', 12)],
        models: [...roots, rootRow(null, '1', 1)],
        dailyUnattributed: [dailyRow('2026-11-16', '1', 1)],
        servedBy: roots
          .slice(0, 10)
          .map((row) =>
            servedRow(
              row.root_deployment as string,
              'gpt-4o',
              row.usage_spend,
              1,
            ),
          ),
      });

      const entries = history.byModel ?? [];
      expect(
        entries.slice(0, 10).every((entry) => entry.servedBy?.length === 1),
      ).toBe(true);
      expect(entries.slice(-2)).toEqual([
        { deployment: 'other', spend: 1, requests: 1 },
        { deployment: 'unattributed', spend: 1, requests: 1 },
      ]);
    });

    it('gives no servedBy to a real root named other, which counts in the remainder', () => {
      const history = build({
        budget: ROOT_NESTED_BUDGET,
        daily: [dailyRow('2026-11-16', '14', 3)],
        models: [rootRow('other', '9', 2), rootRow('pro-tier', '5', 1)],
        dailyModels: [dailyRootRow('2026-11-16', 'pro-tier', '5', 1)],
        servedBy: [servedRow('pro-tier', 'gpt-4o', '5', 1)],
      });

      expect(history.byModel).toEqual([
        {
          deployment: 'pro-tier',
          spend: 5,
          requests: 1,
          servedBy: [{ deployment: 'gpt-4o', spend: 5, requests: 1 }],
        },
        { deployment: 'other', spend: 9, requests: 2 },
      ]);
    });

    it('has no servedBy in root mode', () => {
      const history = build({
        budget: ROOT_BUDGET,
        daily: [dailyRow('2026-11-16', '1', 1)],
        models: [rootRow('pro-tier', '1', 1)],
        dailyModels: [dailyRootRow('2026-11-16', 'pro-tier', '1', 1)],
      });

      expect(history.byModel).toEqual([
        { deployment: 'pro-tier', spend: 1, requests: 1 },
      ]);
    });

    it.each([
      ['a root that was not requested', servedRow('my-app', 'gpt-4o', '1', 1)],
      ['an empty model', servedRow('pro-tier', '', '1', 1)],
    ])('rejects a served-by row naming %s', (_label, row) => {
      expect(() => nested('1', 1, [row])).toThrow(UsageHistoryMappingError);
    });
  });

  describe('entries without spend', () => {
    /*
     * A group whose calls all failed, or have no pricing, is a row whose sum
     * is null: its calls count, and it comes after every group with spend.
     */
    const withoutSpend = <T extends object>(row: T) => ({
      ...row,
      usage_spend: null,
      ...('usage_spend_rank' in row ? { usage_spend_rank: null } : {}),
    });

    it('lists a model and a client with only failed calls after those with spend', () => {
      const history = build({
        daily: [dailyRow('2026-11-17', '0.1', 6)],
        models: [
          withoutSpend(modelRow('claude', '0', 5)),
          modelRow('gpt-4o', '0.1', 1),
        ],
        dailyModels: [dailyModelRow('2026-11-17', 'gpt-4o', '0.1', 1)],
        clients: [
          withoutSpend(clientRow('dialcli', '0', 5)),
          clientRow('chat', '0.1', 1),
        ],
        dailyClients: [dailyClientRow('2026-11-17', 'chat', '0.1', 1)],
      });

      expect(history.byModel).toEqual([
        { deployment: 'gpt-4o', spend: 0.1, requests: 1 },
        { deployment: 'claude', spend: 0, requests: 5 },
      ]);
      expect(history.byClient).toEqual([
        { client: 'chat', spend: 0.1, requests: 1 },
        { client: 'dialcli', spend: 0, requests: 5 },
      ]);
    });

    it('never takes a top 10 place from a model with spend', () => {
      const paid = Array.from({ length: 10 }, (_, index) =>
        modelRow(`paid-${index}`, '0.01', 1),
      );

      const { byModel } = build({
        daily: [dailyRow('2026-11-17', '0.1', 510)],
        models: [withoutSpend(modelRow('a-failing', '0', 500)), ...paid],
        dailyModels: [],
      });

      expect(byModel).toHaveLength(11);
      expect(byModel?.slice(0, 10).map((entry) => entry.deployment)).toEqual(
        paid.map((row) => row.deployment),
      );
      expect(byModel?.at(-1)).toEqual({
        deployment: 'other',
        spend: 0,
        requests: 500,
      });
    });

    it.each([
      [
        'folds it and names nobody in its place when the 11th has no spend',
        null,
        9,
      ],
      ['names the 11th in its place when that one has spend', '0.001', 10],
    ])(
      'with a real paid model and client called other: %s',
      (_label, spend, listed) => {
        const names = [
          'other',
          ...Array.from({ length: 9 }, (_, i) => `paid-${i}`),
        ];
        const { byModel } = build({
          daily: [dailyRow('2026-11-17', '1', 13)],
          models: [
            ...names.map((name) => modelRow(name, '0.1', 1)),
            { ...modelRow('last', '0', 3), usage_spend: spend },
          ],
          dailyModels: [],
        });
        const clients = selectTopClients(
          mapClientSplit({
            rows: [
              ...names.map((name) => clientRow(name, '0.1', 1)),
              { ...clientRow('last', '0', 3), usage_spend: spend },
            ],
          }),
        );

        const named = byModel?.slice(0, -1).map((entry) => entry.deployment);
        expect(named).toHaveLength(listed);
        expect(named?.includes('last')).toBe(spend !== null);
        expect(byModel?.at(-1)?.deployment).toBe('other');
        expect(clients.listed).toHaveLength(listed);
        expect(clients.listed.includes('last')).toBe(spend !== null);
        expect(clients.hasOther).toBe(true);
      },
    );

    it('orders entries without spend by requests, then by name', () => {
      expect(
        build({
          daily: [dailyRow('2026-11-17', '0.1', 12)],
          models: [
            withoutSpend(modelRow('model-c', '0', 2)),
            withoutSpend(modelRow('model-a', '0', 2)),
            withoutSpend(modelRow('model-b', '0', 7)),
            modelRow('gpt-4o', '0.1', 1),
          ],
          dailyModels: [],
        }).byModel?.map((entry) => entry.deployment),
      ).toEqual(['gpt-4o', 'model-b', 'model-a', 'model-c']);
    });

    it('lists a served-by model with only failed calls last', () => {
      expect(
        build({
          budget: ROOT_NESTED_BUDGET,
          daily: [dailyRow('2026-11-17', '0.8', 33)],
          models: [rootRow('pro-tier', '0.8', 33)],
          dailyModels: [dailyRootRow('2026-11-17', 'pro-tier', '0.8', 33)],
          servedBy: [
            withoutSpend(servedRow('pro-tier', 'gpt-4o-mini', '0', 3)),
            servedRow('pro-tier', 'gpt-4o', '0.8', 30),
          ],
        }).byModel,
      ).toEqual([
        {
          deployment: 'pro-tier',
          spend: 0.8,
          requests: 33,
          servedBy: [
            { deployment: 'gpt-4o', spend: 0.8, requests: 30 },
            { deployment: 'gpt-4o-mini', spend: 0, requests: 3 },
          ],
        },
      ]);
    });

    it('keeps the requests and the keys of a day with only failed calls', () => {
      const history = build({
        daily: [
          withoutSpend(
            dailyRow('2026-11-18', '0', 2, '2026-11-18 09:30:00.000'),
          ),
        ],
        models: [withoutSpend(modelRow('gpt-4o', '0', 2))],
        dailyModels: [
          withoutSpend(dailyModelRow('2026-11-18', 'gpt-4o', '0', 2)),
        ],
        clients: [withoutSpend(clientRow('chat', '0', 2))],
        dailyClients: [
          withoutSpend(dailyClientRow('2026-11-18', 'chat', '0', 2)),
        ],
      });

      expect(history.totals).toEqual({ spend: 0, requests: 2 });
      expect(history.daily?.[2]).toEqual({
        date: '2026-11-18',
        spend: 0,
        requests: 2,
        byModel: { 'gpt-4o': 0 },
        byClient: { chat: 0 },
      });
      expect(history.latestRequestAt).toBe('2026-11-18T09:30:00.000Z');
    });
  });

  describe('budget echo', () => {
    it('echoes the budget with its breakdown mode', () => {
      expect(build({ budget: BUDGET }).budget).toEqual({
        costObject: 'engineering',
        policy: 'policies/company/pro',
        breakdown: 'model',
      });
    });

    it('has no budget for the user scope', () => {
      expect('budget' in build({})).toBe(false);
    });
  });
});
