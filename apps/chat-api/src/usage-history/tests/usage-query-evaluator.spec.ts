import { describe, expect, it } from 'vitest';
import type {
  UsageColumn,
  UsageComparison,
  UsageCondition,
  UsageExpr,
  UsageQuery,
} from '../queries/usage-history.queries';
import { evaluateUsageQuery, type UsageRow } from './usage-query-evaluator';

const CALLER = 'caller-hash';

const field = (name: string): UsageExpr => ({ type: 'field', name });
const text = (value: string): UsageExpr => ({
  type: 'value',
  value_type: 'string',
  value,
});
const NULL_LITERAL: UsageExpr = {
  type: 'value',
  value_type: 'null',
  value: null,
};
const fn = (name: string, ...args: UsageExpr[]): UsageExpr => ({
  type: 'fn',
  name,
  args,
});
const COUNT: UsageColumn = { expr: fn('count'), as: 'n' };

const run = (
  rows: readonly UsageRow[],
  {
    filter = [],
    select = [COUNT],
    groupBy = [],
  }: {
    filter?: UsageCondition[];
    select?: UsageColumn[];
    groupBy?: string[];
  },
) =>
  evaluateUsageQuery(
    {
      entity: 'rows',
      mode: 'aggregate',
      filter: { op: 'and', args: filter },
      select,
      group_by: groupBy,
      sort: [],
      page: { type: 'offset', offset: 0, limit: 10 },
    } as UsageQuery,
    rows,
    CALLER,
  );

describe('evaluateUsageQuery', () => {
  const ROWS: UsageRow[] = [
    { name: 'a', price: 1.5 },
    { name: '', price: null },
    { name: null, price: 2 },
  ];

  it.each<[string, UsageComparison, number]>([
    [
      'eq a null literal as IS NULL',
      { op: 'eq', args: [field('price'), NULL_LITERAL] },
      1,
    ],
    [
      'ne a null literal as IS NOT NULL',
      { op: 'ne', args: [field('price'), NULL_LITERAL] },
      2,
    ],
    [
      'ne a text as false for NULL',
      { op: 'ne', args: [field('name'), text('')] },
      1,
    ],
    [
      'eq a text as false for NULL',
      { op: 'eq', args: [field('name'), text('')] },
      1,
    ],
    [
      'in as false for NULL',
      {
        op: 'in',
        args: [field('name'), { type: 'array', items: [text('a'), text('b')] }],
      },
      1,
    ],
  ])('reads %s', (_label, comparison, count) => {
    expect(run(ROWS, { filter: [comparison] })).toEqual([{ n: count }]);
  });

  describe('nested conditions', () => {
    const is = (name: string, value: string): UsageComparison => ({
      op: 'eq',
      args: [field(name), text(value)],
    });
    const isNull = (name: string): UsageComparison => ({
      op: 'eq',
      args: [field(name), NULL_LITERAL],
    });
    const NESTED_ROWS: UsageRow[] = [
      { id: '1', owner: 'x', group: 'g' },
      { id: '2', owner: null, group: 'x' },
      { id: '3', owner: 'y', group: 'x' },
      { id: '4', owner: null, group: null },
    ];
    const ids = (filter: UsageCondition[]) =>
      run(NESTED_ROWS, {
        filter,
        select: [{ expr: field('id'), as: 'id' }],
        groupBy: ['id'],
      }).map((row) => row.id);

    it('keeps the rows either side of an or matches, NULL matching neither', () => {
      expect(
        ids([{ op: 'or', args: [is('owner', 'x'), is('group', 'x')] }]),
      ).toEqual(['1', '2', '3']);
    });

    it('reads an and inside an or', () => {
      expect(
        ids([
          {
            op: 'or',
            args: [
              is('owner', 'x'),
              { op: 'and', args: [isNull('owner'), is('group', 'x')] },
            ],
          },
        ]),
      ).toEqual(['1', '2']);
    });

    it('still requires every other conjunct beside an or', () => {
      expect(
        ids([
          { op: 'or', args: [is('owner', 'x'), is('group', 'x')] },
          is('id', '2'),
        ]),
      ).toEqual(['2']);
    });
  });

  it('counts distinct values without NULL', () => {
    const distinct: UsageColumn = {
      expr: {
        type: 'fn',
        name: 'count',
        distinct: true,
        args: [field('name')],
      },
      as: 'n',
    };

    expect(
      run([...ROWS, { name: 'a', price: 4 }], { select: [distinct] }),
    ).toEqual([{ n: 2 }]);
    expect(run([], { select: [distinct] })).toEqual([{ n: 0 }]);
  });

  it('skips NULL in sum and max, and gives NULL when no value is left', () => {
    const select: UsageColumn[] = [
      { expr: fn('to_string', fn('sum', field('price'))), as: 'sum' },
      { expr: fn('max', field('price')), as: 'max' },
    ];

    expect(run(ROWS, { select })).toEqual([{ sum: '3.5', max: 2 }]);
    expect(run([ROWS[1]], { select })).toEqual([{ sum: null, max: null }]);
  });

  it('writes a small decimal without an exponent', () => {
    const select: UsageColumn[] = [
      { expr: fn('to_string', fn('sum', field('price'))), as: 'sum' },
    ];

    expect(run([{ price: 4e-7 }], { select })).toEqual([
      { sum: '0.000000400000' },
    ]);
  });

  it('answers one row for a global aggregate over no row, and none for a grouped one', () => {
    expect(run([], {})).toEqual([{ n: 0 }]);
    expect(
      run([], {
        select: [{ expr: field('name'), as: 'name' }, COUNT],
        groupBy: ['name'],
      }),
    ).toEqual([]);
  });

  it('groups by the UTC day of a timestamp and keeps NULL as its own group', () => {
    const select: UsageColumn[] = [
      {
        expr: fn('to_string', fn('date_trunc', text('day'), field('at'))),
        as: 'day',
      },
      { expr: field('name'), as: 'name' },
      COUNT,
    ];
    const at = (time: string) => new Date(`2026-11-02T${time}Z`);

    expect(
      run(
        [
          { at: at('01:00:00'), name: 'a' },
          { at: at('23:00:00'), name: 'a' },
          { at: at('12:00:00'), name: null },
        ],
        { select, groupBy: ['day', 'name'] },
      ),
    ).toEqual([
      { day: '2026-11-02 00:00:00.000', name: 'a', n: 2 },
      { day: '2026-11-02 00:00:00.000', name: null, n: 1 },
    ]);
  });

  it('resolves the caller value and compares it with the rows', () => {
    const own: UsageComparison = {
      op: 'eq',
      args: [field('who'), { type: 'param', name: 'caller.user_hash' }],
    };

    expect(
      run([{ who: CALLER }, { who: 'someone-else' }, { who: null }], {
        filter: [own],
      }),
    ).toEqual([{ n: 1 }]);
  });

  it.each<[string, Parameters<typeof run>[1]]>([
    [
      'operator',
      { filter: [{ op: 'gt' as 'ge', args: [field('price'), text('1')] }] },
    ],
    ['function', { select: [{ expr: fn('lower', field('name')), as: 'x' }] }],
    ['column', { select: [{ expr: fn('sum', field('missing')), as: 'x' }] }],
    [
      'logical operator',
      {
        filter: [
          {
            op: 'not' as 'and',
            args: [{ op: 'eq', args: [field('name'), text('a')] }],
          },
        ],
      },
    ],
    [
      'distinct sum',
      {
        select: [
          {
            expr: {
              type: 'fn',
              name: 'sum',
              distinct: true,
              args: [field('price')],
            },
            as: 'x',
          },
        ],
      },
    ],
  ])('throws on an unknown %s', (_label, parts) => {
    expect(() => run(ROWS, parts)).toThrow();
  });

  describe('booleans and text tests', () => {
    const FALSE: UsageExpr = {
      type: 'value',
      value_type: 'boolean',
      value: 'false',
    };
    const BOOLEAN_ROWS: UsageRow[] = [
      { ok: false, name: 'applications/app' },
      { ok: false, name: 'gpt-4o' },
      { ok: true, name: 'gpt-4o' },
      { ok: null, name: null },
    ];

    it('compares a boolean column with a boolean literal, NULL matching neither', () => {
      expect(
        run(BOOLEAN_ROWS, {
          filter: [{ op: 'eq', args: [field('ok'), FALSE] }],
        }),
      ).toEqual([{ n: 2 }]);
    });

    it('compares starts_with with a boolean literal, NULL text matching neither', () => {
      expect(
        run(BOOLEAN_ROWS, {
          filter: [
            {
              op: 'eq',
              args: [
                fn('starts_with', field('name'), text('applications/')),
                FALSE,
              ],
            },
          ],
        }),
      ).toEqual([{ n: 2 }]);
    });

    it('takes the else branch of if for not_empty of NULL', () => {
      const select: UsageColumn[] = [
        {
          expr: fn(
            'sum',
            fn(
              'if',
              fn('not_empty', fn('to_string', field('price'))),
              field('tokens'),
              { type: 'value', value_type: 'integer', value: '0' },
            ),
          ),
          as: 'tokens',
        },
      ];

      expect(
        run(
          [
            { price: 0.5, tokens: 10 },
            { price: null, tokens: 7 },
          ],
          { select },
        ),
      ).toEqual([{ tokens: 10 }]);
    });
  });

  it('gives the smallest value of min, skipping NULL', () => {
    expect(
      run([{ at: 3 }, { at: null }, { at: 1 }], {
        select: [{ expr: fn('min', field('at')), as: 'min' }],
      }),
    ).toEqual([{ min: 1 }]);
  });

  it('merges array columns into distinct values and counts them', () => {
    const select: UsageColumn[] = [
      {
        expr: fn('array_length', fn('groupUniqArrayArray', field('ids'))),
        as: 'n',
      },
    ];

    expect(
      run([{ ids: ['t1', 't2'] }, { ids: ['t2', 't3'] }, { ids: [] }], {
        select,
      }),
    ).toEqual([{ n: 3 }]);
    expect(run([], { select })).toEqual([{ n: 0 }]);
  });

  it('throws when groupUniqArrayArray is given a text column', () => {
    expect(() =>
      run([{ ids: 't1' }], {
        select: [
          {
            expr: fn('array_length', fn('groupUniqArrayArray', field('ids'))),
            as: 'n',
          },
        ],
      }),
    ).toThrow();
  });

  it('cuts the rows at the page limit', () => {
    const rows = Array.from({ length: 12 }, (_value, index) => ({
      name: `n${index}`,
    }));

    expect(
      run(rows, {
        select: [{ expr: field('name'), as: 'name' }, COUNT],
        groupBy: ['name'],
      }),
    ).toHaveLength(10);
  });
});
