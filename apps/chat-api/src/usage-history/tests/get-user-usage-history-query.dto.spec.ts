import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GetUserUsageHistoryQueryDto } from '../dto/get-user-usage-history-query.dto';

const errorsOf = (plain: Record<string, unknown>) =>
  validate(plainToInstance(GetUserUsageHistoryQueryDto, plain));

const invalidProperties = async (
  plain: Record<string, unknown>,
): Promise<string[]> => (await errorsOf(plain)).map(({ property }) => property);

const messagesOf = async (plain: Record<string, unknown>): Promise<string[]> =>
  (await errorsOf(plain)).flatMap(({ constraints }) =>
    Object.values(constraints ?? {}),
  );

/* The last seven dates at the frozen instant. */
const WEEK = { from: '2026-11-27', to: '2026-12-03' };

/* Forms that are not a `YYYY-MM-DD` calendar date; a repeated one is an array. */
const MALFORMED: [string, unknown][] = [
  ['without zero padding', '2026-12-3'],
  ['without separators', '20261203'],
  ['with a time', '2026-12-03T00:00:00Z'],
  ['with a leading space', ' 2026-12-03'],
  ['of 30 February', '2026-02-30'],
  ['of a 13th month', '2026-13-01'],
  ['that is empty', ''],
  ['given twice', ['2026-12-02', '2026-12-03']],
];

describe('GetUserUsageHistoryQueryDto', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-03T10:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe.each<[string, Record<string, string>]>([
    ['without a budget', {}],
    [
      'with a cost object and a policy',
      { costObject: 'engineering', policy: 'policies/company/pro' },
    ],
    ['with a budget instance', { budget: 'engineering/alice' }],
  ])('%s', (_scope, budget) => {
    it.each<[string, Record<string, unknown>]>([
      ['today', { period: 'today' }],
      ['week', { period: 'week' }],
      ['month', { period: 'month' }],
      ['the last seven dates', WEEK],
      ['the current date alone', { from: '2026-12-03', to: '2026-12-03' }],
      ['a past range', { from: '2026-11-10', to: '2026-11-12' }],
      ['the earliest first date', { from: '2026-11-01', to: '2026-11-07' }],
      ['31 dates', { from: '2026-11-01', to: '2026-12-01' }],
    ])('accepts %s', async (_label, plain) => {
      expect(await invalidProperties({ ...plain, ...budget })).toEqual([]);
    });

    it.each<[string, Record<string, unknown>, string[]]>([
      ['neither a period nor a range', {}, ['period']],
      ['an unknown period', { period: 'year' }, ['period']],
      ['a range with a period', { period: 'week', ...WEEK }, ['from', 'to']],
      [
        'a first date with a period',
        { period: 'week', from: WEEK.from },
        ['from', 'to'],
      ],
      [
        'a last date with a period',
        { period: 'week', to: WEEK.to },
        ['from', 'to'],
      ],
      ['a first date alone', { from: WEEK.from }, ['to']],
      ['a last date alone', { to: WEEK.to }, ['from']],
      [
        'the ends in the wrong order',
        { from: '2026-12-03', to: '2026-12-02' },
        ['to'],
      ],
      [
        'a last date after the current one',
        { from: '2026-11-28', to: '2026-12-04' },
        ['to'],
      ],
      [
        'a first date before the previous month',
        { from: '2026-10-31', to: '2026-11-06' },
        ['from'],
      ],
      ['32 dates', { from: '2026-11-01', to: '2026-12-02' }, ['to']],
    ])('rejects %s', async (_label, plain, properties) => {
      expect(await invalidProperties({ ...plain, ...budget })).toEqual(
        properties,
      );
    });

    it.each(MALFORMED)('rejects a first date %s', async (_label, from) => {
      expect(await invalidProperties({ ...WEEK, from, ...budget })).toEqual([
        'from',
      ]);
    });

    it.each(MALFORMED)('rejects a last date %s', async (_label, to) => {
      expect(await invalidProperties({ ...WEEK, to, ...budget })).toEqual([
        'to',
      ]);
    });
  });

  it('still validates the budget of a range', async () => {
    expect(
      await invalidProperties({ ...WEEK, costObject: 'engineering' }),
    ).toEqual(['policy']);
    expect(await invalidProperties({ ...WEEK, budget: '' })).toEqual([
      'budget',
    ]);
  });

  it.each<[string, Record<string, unknown>, string[]]>([
    [
      'the ends in the wrong order',
      { from: '2026-12-03', to: '2026-12-02' },
      ['to must not be before from'],
    ],
    [
      'a range that is too long',
      { from: '2026-11-01', to: '2026-12-02' },
      ['from and to must span at most 31 dates'],
    ],
    [
      'a date out of bounds',
      { from: '2026-11-28', to: '2026-12-04' },
      ['to must be a UTC date from 2026-11-01 through 2026-12-03'],
    ],
    [
      'a range with a period',
      { period: 'week', ...WEEK },
      [
        'from cannot be combined with period',
        'to cannot be combined with period',
      ],
    ],
    [
      'an impossible first date, with nothing about the range',
      { from: '2026-02-30', to: '2026-12-03' },
      ['from must be a UTC date from 2026-11-01 through 2026-12-03'],
    ],
  ])('explains %s', async (_label, plain, messages) => {
    expect(await messagesOf(plain)).toEqual(messages);
  });

  it('moves the earliest first date across a year boundary', async () => {
    vi.setSystemTime(new Date('2027-01-01T00:00:00.000Z'));

    expect(
      await invalidProperties({ from: '2026-12-01', to: '2026-12-31' }),
    ).toEqual([]);
    expect(
      await invalidProperties({ from: '2026-11-30', to: '2026-12-06' }),
    ).toEqual(['from']);
  });
});
