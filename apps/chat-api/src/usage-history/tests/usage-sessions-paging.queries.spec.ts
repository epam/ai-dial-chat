import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import {
  buildDailySessionMcpCallsQuery,
  buildDailySessionPageQuery,
  buildSessionMcpCallsQuery,
  buildSessionPageQuery,
  SESSION_PAGE_MAX,
  type UsageBudgetRequest,
  type UsageQuery,
} from '../queries/usage-history.queries';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageSessionsModelCall } from '../types/usage-sessions-model-call';
import { UsageSessionsSort } from '../types/usage-sessions-sort';
import { resolveUsageWindow } from '../usage-period';

/* The whole model-call rule, which a schema with every model-call column allows. */
const FULL = UsageSessionsModelCall.Full;

/*
 * The page documents of the sessions route in every sort and page size, on
 * both sources, pinned byte for byte
 * (openspec/changes/archive/2026-12-22-add-usage-sessions-paging/design.md, D1, D5, D8).
 */

const NOW = new Date('2026-11-18T14:05:09.120Z');
const MONTH = resolveUsageWindow(UsageHistoryPeriod.Month, NOW);
const LIMIT = 50;
/* The last session of a page, with a key of each sort's kind. */
const AFTER_ID = '7c1e9a20-4b3d-4f6e-8a1c-2d5e7f9a0b1c';
const AFTER_KEYS: Record<UsageSessionsSort, string> = {
  [UsageSessionsSort.LatestDesc]: '2026-11-03 09:40:02.731',
  [UsageSessionsSort.LatestAsc]: '2026-11-03 09:40:02.731',
  [UsageSessionsSort.SpendDesc]: '0.084100000000',
  [UsageSessionsSort.SpendAsc]: '0.084100000000',
  [UsageSessionsSort.RequestsDesc]: '6',
  [UsageSessionsSort.RequestsAsc]: '6',
};
const BY_POLICY = { costObject: 'engineering', policy: 'policies/company/pro' };
const INSTANCE = { budget: 'engineering/alice' };

type Source = 'log' | 'rollup';

type Scope = 'user' | 'policy' | 'instance';

const SCOPES: [Scope, UsageBudgetRequest | undefined][] = [
  ['user', undefined],
  ['policy', BY_POLICY],
  ['instance', INSTANCE],
];
const SORTS = Object.values(UsageSessionsSort);

/* The log page with the whole model-call rule, so both sources take the same options. */
const BUILDERS: Record<Source, typeof buildDailySessionPageQuery> = {
  log: (window, budget, options) =>
    buildSessionPageQuery(window, budget, { ...options, modelCall: FULL }),
  rollup: buildDailySessionPageQuery,
};

/** Every page document of one source and scope, by name. */
const pagingDocumentsOf = (
  source: Source,
  budget: UsageBudgetRequest | undefined,
): Record<string, string> => {
  const build = BUILDERS[source];
  const documents: Record<string, UsageQuery> = {
    ...Object.fromEntries(
      SORTS.map((sort) => [
        `page.${sort}`,
        build(MONTH, budget, { tokens: false, sort, limit: LIMIT }),
      ]),
    ),
    [`page.${UsageSessionsSort.SpendDesc}.withTokens`]: build(MONTH, budget, {
      tokens: true,
      sort: UsageSessionsSort.SpendDesc,
      limit: LIMIT,
    }),
    ...Object.fromEntries(
      SORTS.map((sort) => [
        `after.${sort}`,
        build(MONTH, budget, {
          tokens: false,
          sort,
          limit: LIMIT,
          after: { key: AFTER_KEYS[sort], id: AFTER_ID },
        }),
      ]),
    ),
  };
  return Object.fromEntries(
    Object.entries(documents).map(([name, query]) => [
      name,
      JSON.stringify(query),
    ]),
  );
};

const GOLDEN = JSON.parse(
  readFileSync(
    join(__dirname, 'usage-sessions-paging.queries.golden.json'),
    'utf8',
  ),
) as Record<Source, Record<Scope, Record<string, string>>>;

const field = (name: string) => ({ type: 'field', name });
const fn = (name: string, ...args: object[]) => ({ type: 'fn', name, args });

const literal = (value_type: string, value: string) => ({
  type: 'value',
  value_type,
  value,
});

/* The spec's "A later page in the default sort". */
const SPEC_LATER_HAVING = {
  op: 'or',
  args: [
    {
      op: 'lt',
      args: [
        field('usage_latest_request'),
        literal('string', '2026-12-03 09:40:02.731'),
      ],
    },
    {
      op: 'and',
      args: [
        {
          op: 'eq',
          args: [
            field('usage_latest_request'),
            literal('string', '2026-12-03 09:40:02.731'),
          ],
        },
        {
          op: 'gt',
          args: [field('usage_session_id'), literal('string', AFTER_ID)],
        },
      ],
    },
  ],
};

/* The spec's "The spend rank on the log". */
const SPEC_LOG_SPEND_RANK = {
  expr: fn(
    'sum',
    fn(
      'if',
      fn('not_empty', fn('to_string', field('deployment_price'))),
      field('deployment_price'),
      { type: 'value', value_type: 'integer', value: '0' },
    ),
  ),
  as: 'usage_spend_rank',
};

describe('usage sessions paging queries', () => {
  describe.each(['log', 'rollup'] as const)('on the %s', (source) => {
    const build = BUILDERS[source];

    it.each(SCOPES)(
      'builds the %s-scope page documents byte for byte as the golden file',
      (scope, budget) => {
        expect(pagingDocumentsOf(source, budget)).toEqual(
          GOLDEN[source][scope],
        );
      },
    );

    it.each(SCOPES)(
      'builds the %s-scope default page as before when the sort and size are named as their defaults',
      (_scope, budget) => {
        for (const tokens of [false, true]) {
          expect(
            build(MONTH, budget, {
              tokens,
              sort: UsageSessionsSort.LatestDesc,
              limit: 100,
            }),
          ).toEqual(build(MONTH, budget, { tokens }));
        }
      },
    );

    it.each([
      [UsageSessionsSort.LatestDesc, 'usage_latest_request_rank', 'desc'],
      [UsageSessionsSort.LatestAsc, 'usage_latest_request_rank', 'asc'],
      [UsageSessionsSort.SpendDesc, 'usage_spend_rank', 'desc'],
      [UsageSessionsSort.SpendAsc, 'usage_spend_rank', 'asc'],
      [UsageSessionsSort.RequestsDesc, 'usage_requests', 'desc'],
      [UsageSessionsSort.RequestsAsc, 'usage_requests', 'asc'],
    ])(
      'sorts %s by %s %s, then by the session id ascending, and reads one row over the page',
      (sort, key, dir) => {
        const query = build(MONTH, undefined, {
          tokens: false,
          sort,
          limit: 7,
        });
        expect(query.sort).toEqual([
          { field: key, dir },
          { field: 'usage_session_id', dir: 'asc' },
        ]);
        expect(query.page).toEqual({ type: 'offset', offset: 0, limit: 8 });
        expect(query.select.some(({ as }) => as === 'usage_spend_rank')).toBe(
          key === 'usage_spend_rank',
        );
      },
    );

    it('builds a later page in the default sort as the spec writes it, otherwise as the first page', () => {
      const first = build(MONTH, undefined, { tokens: true });
      const later = build(MONTH, undefined, {
        tokens: true,
        after: { key: '2026-12-03 09:40:02.731', id: AFTER_ID },
      });

      expect(JSON.stringify(later.having)).toBe(
        JSON.stringify(SPEC_LATER_HAVING),
      );
      expect({ ...later, having: undefined }).toEqual(first);
    });

    it.each([
      [
        UsageSessionsSort.SpendAsc,
        'usage_spend_rank',
        'decimal',
        '0.0841',
        'gt',
      ],
      [
        UsageSessionsSort.SpendDesc,
        'usage_spend_rank',
        'decimal',
        '0.0841',
        'lt',
      ],
      [UsageSessionsSort.RequestsAsc, 'usage_requests', 'long', '6', 'gt'],
      [
        UsageSessionsSort.LatestAsc,
        'usage_latest_request',
        'string',
        '2026-12-03 09:40:02.731',
        'gt',
      ],
    ])(
      'keeps the sessions after the cursor in %s: %s %s %s by %s, or equal with a larger id',
      (sort, alias, valueType, key, op) => {
        const query = build(MONTH, undefined, {
          tokens: false,
          sort,
          after: { key, id: 'b' },
        });

        expect(query.having).toEqual({
          op: 'or',
          args: [
            { op, args: [field(alias), literal(valueType, key)] },
            {
              op: 'and',
              args: [
                { op: 'eq', args: [field(alias), literal(valueType, key)] },
                {
                  op: 'gt',
                  args: [field('usage_session_id'), literal('string', 'b')],
                },
              ],
            },
          ],
        });
      },
    );

    it.each([0, SESSION_PAGE_MAX + 1, 1.5])(
      'refuses a page of %s sessions',
      (limit) => {
        expect(() => build(MONTH, undefined, { tokens: false, limit })).toThrow(
          `The session page takes 1 to ${SESSION_PAGE_MAX} sessions, got ${limit}`,
        );
      },
    );
  });

  it('ranks the spend on the log as the spec writes it, an unpriced row as 0', () => {
    const query = buildSessionPageQuery(MONTH, undefined, {
      modelCall: FULL,
      tokens: false,
      sort: UsageSessionsSort.SpendAsc,
    });
    expect(query.select.find(({ as }) => as === 'usage_spend_rank')).toEqual(
      SPEC_LOG_SPEND_RANK,
    );
  });

  it('ranks the spend on the rollup the same way, as its spend is NULL without a priced call', () => {
    const query = buildDailySessionPageQuery(MONTH, undefined, {
      tokens: false,
      sort: UsageSessionsSort.SpendDesc,
    });
    expect(query.select.find(({ as }) => as === 'usage_spend_rank')).toEqual(
      JSON.parse(
        JSON.stringify(SPEC_LOG_SPEND_RANK).replaceAll(
          'deployment_price',
          'spend',
        ),
      ),
    );
  });

  describe.each([
    ['log', buildSessionMcpCallsQuery],
    ['rollup', buildDailySessionMcpCallsQuery],
  ] as const)('the %s MCP count', (_source, buildMcp) => {
    const ids = (count: number) =>
      Array.from({ length: count }, (_value, index) => `s${index}`);

    it('asks for 100 rows by default and for the page size when given', () => {
      expect(buildMcp(MONTH, ids(2)).page.limit).toBe(100);
      expect(buildMcp(MONTH, ids(150), 150).page.limit).toBe(150);
    });

    it('refuses more ids than the page size, or a page size over the largest', () => {
      expect(() => buildMcp(MONTH, ids(101))).toThrow(
        'The MCP call query takes 1 to 100 session ids, got 101',
      );
      expect(() => buildMcp(MONTH, ids(2), SESSION_PAGE_MAX + 1)).toThrow();
    });
  });
});
