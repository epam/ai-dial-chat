import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GetUserUsageSessionsQueryDto } from '../dto/get-user-usage-sessions-query.dto';
import { UsageSessionsModelCall } from '../types/usage-sessions-model-call';
import { UsageSessionsSource } from '../types/usage-sessions-source';
import { encodeSessionsCursor } from '../usage-sessions-cursor';

const BUDGET = { costObject: 'engineering', policy: 'policies/company/pro' };
const INSTANCE = { budget: 'engineering/alice' };

const invalidProperties = async (
  plain: Record<string, unknown>,
): Promise<string[]> => {
  const errors = await validate(
    plainToInstance(GetUserUsageSessionsQueryDto, plain),
  );
  return errors.map((error) => error.property);
};

const messagesOf = async (
  plain: Record<string, unknown>,
): Promise<string[]> => {
  const errors = await validate(
    plainToInstance(GetUserUsageSessionsQueryDto, plain),
  );
  return errors.flatMap((error) => Object.values(error.constraints ?? {}));
};

describe('GetUserUsageSessionsQueryDto', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-09T15:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('accepts', () => {
    it.each([
      ['a period alone', { period: 'week' }],
      ['the current date', { date: '2026-12-09' }],
      ['the first day of the previous month', { date: '2026-11-01' }],
      ['a period with both budget parameters', { period: 'month', ...BUDGET }],
      ['a date with both budget parameters', { date: '2026-12-08', ...BUDGET }],
      ['a period with a budget instance', { period: 'month', ...INSTANCE }],
      ['a date with a budget instance', { date: '2026-12-08', ...INSTANCE }],
      [
        'a budget instance of 1024 characters',
        { period: 'month', budget: 'b'.repeat(1024) },
      ],
      ['the smallest limit', { period: 'week', limit: '1' }],
      ['the largest limit', { period: 'week', limit: '200' }],
      ['a sort', { period: 'month', sort: 'spend_desc' }],
      [
        'every paging parameter with a date and a budget',
        { date: '2026-12-08', ...INSTANCE, limit: '50', sort: 'requests_asc' },
      ],
    ])('%s', async (_label, plain) => {
      expect(await invalidProperties(plain)).toEqual([]);
    });
  });

  describe('rejects', () => {
    it.each([
      ['neither period nor date', {}, ['period']],
      [
        'period and date together',
        { period: 'today', date: '2026-12-09' },
        ['date'],
      ],
      ['a date before the previous month', { date: '2026-10-31' }, ['date']],
      ['a future date', { date: '2026-12-10' }, ['date']],
      ['an impossible date', { date: '2026-02-30' }, ['date']],
      ['a date without zero padding', { date: '2026-12-9' }, ['date']],
      ['a date without separators', { date: '20261209' }, ['date']],
      ['a date with a time', { date: '2026-12-09T00:00:00Z' }, ['date']],
      ['a date with a leading space', { date: ' 2026-12-09' }, ['date']],
      ['an empty date', { date: '' }, ['date']],
      ['a repeated date', { date: ['2026-12-08', '2026-12-09'] }, ['date']],
      [
        'a date with a cost object alone',
        { date: '2026-12-08', costObject: 'engineering' },
        ['policy'],
      ],
      ['an empty budget instance', { period: 'week', budget: '' }, ['budget']],
      [
        'an over-long budget instance',
        { period: 'week', budget: 'b'.repeat(1025) },
        ['budget'],
      ],
      [
        'a repeated budget instance',
        { period: 'week', budget: ['eng/a', 'eng/b'] },
        ['budget'],
      ],
      [
        'a budget instance with a cost object and a policy',
        { date: '2026-12-08', ...INSTANCE, ...BUDGET },
        ['budget'],
      ],
      [
        'a budget instance with a policy',
        { period: 'week', ...INSTANCE, policy: 'p' },
        ['costObject', 'budget'],
      ],
      ['a limit of zero', { period: 'week', limit: '0' }, ['limit']],
      [
        'a limit above the largest',
        { period: 'week', limit: '201' },
        ['limit'],
      ],
      ['a fractional limit', { period: 'week', limit: '1.5' }, ['limit']],
      [
        'a limit that is not a number',
        { period: 'week', limit: 'abc' },
        ['limit'],
      ],
      ['an empty limit', { period: 'week', limit: '' }, ['limit']],
      ['a negative limit', { period: 'week', limit: '-5' }, ['limit']],
      ['a repeated limit', { period: 'week', limit: ['10', '20'] }, ['limit']],
      ['an unknown sort', { period: 'week', sort: 'title_asc' }, ['sort']],
      ['a duration sort', { period: 'week', sort: 'duration_desc' }, ['sort']],
      ['an empty sort', { period: 'week', sort: '' }, ['sort']],
      [
        'a repeated sort',
        { period: 'week', sort: ['latest_desc', 'spend_desc'] },
        ['sort'],
      ],
    ])('%s', async (_label, plain, properties) => {
      expect(await invalidProperties(plain)).toEqual(properties);
    });
  });

  describe('cursor', () => {
    const cursor = encodeSessionsCursor({
      scope: 'A'.repeat(22),
      to: 1,
      source: UsageSessionsSource.Log,
      tokens: false,
      mcp: false,
      modelCall: UsageSessionsModelCall.Full,
      key: '7',
      id: 'session-a',
    });

    it('accepts a cursor this route encoded, with any sort or limit', async () => {
      expect(
        await invalidProperties({ period: 'week', cursor, limit: '20' }),
      ).toEqual([]);
    });

    it.each([
      ['an empty cursor', ''],
      ['a cursor with other characters', 'abc.def'],
      ['a cursor that does not decode', 'abcdef'],
      ['a cursor over 8192 characters', 'a'.repeat(8193)],
      ['a repeated cursor', [cursor, cursor]],
    ])('rejects %s with one message', async (_label, value) => {
      expect(await messagesOf({ period: 'week', cursor: value })).toEqual([
        'cursor must be a value of nextCursor from this route',
      ]);
    });
  });

  it('reads a limit as a number', () => {
    expect(
      plainToInstance(GetUserUsageSessionsQueryDto, {
        period: 'week',
        limit: '50',
      }).limit,
    ).toBe(50);
  });

  it.each(['0', '201', '1.5', 'abc', '', '-5', ['10', '20']])(
    'answers one message for a limit of %j',
    async (limit) => {
      expect(await messagesOf({ period: 'week', limit })).toEqual([
        'limit must be an integer from 1 to 200',
      ]);
    },
  );

  it('names the range of limit', async () => {
    expect(await messagesOf({ period: 'week', limit: '201' })).toEqual([
      'limit must be an integer from 1 to 200',
    ]);
  });

  it('names the allowed sorts', async () => {
    expect(await messagesOf({ period: 'week', sort: 'duration_desc' })).toEqual(
      [
        'sort must be one of the following values: latest_desc, latest_asc, spend_desc, spend_asc, requests_desc, requests_asc',
      ],
    );
  });

  it('names the bounds when a date is out of range', async () => {
    expect(await messagesOf({ date: '2026-12-10' })).toEqual([
      'date must be a UTC date from 2026-11-01 through 2026-12-09',
    ]);
  });

  it('says date cannot be combined with period', async () => {
    expect(await messagesOf({ period: 'today', date: '2026-12-09' })).toEqual([
      'date cannot be combined with period',
    ]);
  });

  it('moves the earliest date across a year boundary', async () => {
    vi.setSystemTime(new Date('2027-01-01T00:00:00.000Z'));

    expect(await invalidProperties({ date: '2026-12-01' })).toEqual([]);
    expect(await invalidProperties({ date: '2026-11-30' })).toEqual(['date']);
  });
});
