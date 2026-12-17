import { describe, expect, it } from 'vitest';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import {
  parseUtcDate,
  resolveUsageComparison,
  resolveUsageDateBounds,
  resolveUsageDayWindow,
  resolveUsageRangeWindow,
  resolveUsageWindow,
  USAGE_RANGE_MAX_DATES,
} from '../usage-period';

const resolve = (period: UsageHistoryPeriod, iso: string) => {
  const window = resolveUsageWindow(period, new Date(iso));
  return {
    from: window.from.toISOString(),
    to: window.to.toISOString(),
    dates: window.dates,
  };
};

describe('resolveUsageWindow', () => {
  it('starts a month window on the 1st and ends it at the request instant', () => {
    expect(
      resolve(UsageHistoryPeriod.Month, '2026-11-18T14:05:09.120Z'),
    ).toEqual({
      from: '2026-11-01T00:00:00.000Z',
      to: '2026-11-18T14:05:09.120Z',
      dates: Array.from(
        { length: 18 },
        (_, index) => `2026-11-${String(index + 1).padStart(2, '0')}`,
      ),
    });
  });

  it('starts a week window on the previous Monday when the request is on a Sunday', () => {
    const window = resolve(UsageHistoryPeriod.Week, '2026-11-22T23:59:59.999Z');

    expect(window.from).toBe('2026-11-16T00:00:00.000Z');
    expect(window.dates).toEqual([
      '2026-11-16',
      '2026-11-17',
      '2026-11-18',
      '2026-11-19',
      '2026-11-20',
      '2026-11-21',
      '2026-11-22',
    ]);
  });

  it('starts a week window on the same day when the request is on a Monday', () => {
    expect(
      resolve(UsageHistoryPeriod.Week, '2026-11-16T08:00:00.000Z'),
    ).toEqual({
      from: '2026-11-16T00:00:00.000Z',
      to: '2026-11-16T08:00:00.000Z',
      dates: ['2026-11-16'],
    });
  });

  it('lists one date for a month window on the first day of the month', () => {
    expect(
      resolve(UsageHistoryPeriod.Month, '2026-12-01T09:30:00.000Z'),
    ).toEqual({
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-01T09:30:00.000Z',
      dates: ['2026-12-01'],
    });
  });

  it('starts a today window at midnight UTC', () => {
    expect(
      resolve(UsageHistoryPeriod.Today, '2026-11-18T17:00:00.000Z'),
    ).toEqual({
      from: '2026-11-18T00:00:00.000Z',
      to: '2026-11-18T17:00:00.000Z',
      dates: ['2026-11-18'],
    });
  });

  it.each([
    UsageHistoryPeriod.Today,
    UsageHistoryPeriod.Week,
    UsageHistoryPeriod.Month,
  ])(
    'returns an empty window that still lists the date for a %s request at 00:00 UTC on a Monday the 1st',
    (period) => {
      /* 2026-06-01 is a Monday and the first of its month. */
      expect(resolve(period, '2026-06-01T00:00:00.000Z')).toEqual({
        from: '2026-06-01T00:00:00.000Z',
        to: '2026-06-01T00:00:00.000Z',
        dates: ['2026-06-01'],
      });
    },
  );

  it('returns an empty today window at midnight UTC', () => {
    expect(
      resolve(UsageHistoryPeriod.Today, '2026-11-18T00:00:00.000Z'),
    ).toEqual({
      from: '2026-11-18T00:00:00.000Z',
      to: '2026-11-18T00:00:00.000Z',
      dates: ['2026-11-18'],
    });
  });

  it('keeps the earlier days of a week window when the request is at midnight', () => {
    const window = resolve(UsageHistoryPeriod.Week, '2026-11-18T00:00:00.000Z');

    expect(window.from).toBe('2026-11-16T00:00:00.000Z');
    expect(window.dates).toEqual(['2026-11-16', '2026-11-17', '2026-11-18']);
  });

  it('crosses a month boundary inside a week window', () => {
    const window = resolve(UsageHistoryPeriod.Week, '2026-12-02T10:00:00.000Z');

    expect(window.from).toBe('2026-11-30T00:00:00.000Z');
    expect(window.dates).toEqual(['2026-11-30', '2026-12-01', '2026-12-02']);
  });

  it('lists 31 dates on the last day of a 31-day month', () => {
    const window = resolve(
      UsageHistoryPeriod.Month,
      '2026-12-31T23:59:59.999Z',
    );

    expect(window.dates).toHaveLength(31);
    expect(window.dates[30]).toBe('2026-12-31');
  });

  it('crosses a year boundary inside a week window', () => {
    /* 2027-01-01 is a Friday; its ISO week starts on Monday 2026-12-28. */
    const window = resolve(UsageHistoryPeriod.Week, '2027-01-01T12:00:00.000Z');

    expect(window.from).toBe('2026-12-28T00:00:00.000Z');
    expect(window.dates).toHaveLength(5);
  });
});

describe('resolveUsageComparison', () => {
  const compare = (period: UsageHistoryPeriod, iso: string) => {
    const { current, previous } = resolveUsageComparison(period, new Date(iso));
    return {
      current: [current.from.toISOString(), current.to.toISOString()],
      previous: [previous.from.toISOString(), previous.to.toISOString()],
    };
  };

  it('compares the month so far with the same elapsed time of the previous month', () => {
    expect(
      compare(UsageHistoryPeriod.Month, '2026-10-20T14:05:09.120Z'),
    ).toEqual({
      current: ['2026-10-01T00:00:00.000Z', '2026-10-20T14:05:09.120Z'],
      previous: ['2026-09-01T00:00:00.000Z', '2026-09-20T14:05:09.120Z'],
    });
  });

  it.each([
    [
      'a 28-day February',
      '2027-03-31T10:00:00.000Z',
      '2027-02-01',
      '2027-03-01',
    ],
    [
      'a 29-day February',
      '2028-03-31T10:00:00.000Z',
      '2028-02-01',
      '2028-03-01',
    ],
    [
      'a 30-day September',
      '2026-10-31T12:00:00.000Z',
      '2026-09-01',
      '2026-10-01',
    ],
  ])(
    'cuts the previous month at its end on the 31st after %s',
    (_, now, from, to) => {
      expect(compare(UsageHistoryPeriod.Month, now).previous).toEqual([
        `${from}T00:00:00.000Z`,
        `${to}T00:00:00.000Z`,
      ]);
    },
  );

  it('does not cut the previous month while it still has the elapsed time', () => {
    expect(
      compare(UsageHistoryPeriod.Month, '2028-03-29T10:00:00.000Z').previous,
    ).toEqual(['2028-02-01T00:00:00.000Z', '2028-02-29T10:00:00.000Z']);
    expect(
      compare(UsageHistoryPeriod.Month, '2026-11-30T12:00:00.000Z').previous,
    ).toEqual(['2026-10-01T00:00:00.000Z', '2026-10-30T12:00:00.000Z']);
  });

  it('compares January with December of the previous year', () => {
    expect(
      compare(UsageHistoryPeriod.Month, '2026-01-15T00:00:00.000Z').previous,
    ).toEqual(['2025-12-01T00:00:00.000Z', '2025-12-15T00:00:00.000Z']);
  });

  it('compares a week across a month boundary with the previous ISO week to the same weekday and time', () => {
    expect(
      compare(UsageHistoryPeriod.Week, '2026-12-02T10:00:00.000Z'),
    ).toEqual({
      current: ['2026-11-30T00:00:00.000Z', '2026-12-02T10:00:00.000Z'],
      previous: ['2026-11-23T00:00:00.000Z', '2026-11-25T10:00:00.000Z'],
    });
  });

  it('compares today with yesterday to the same time', () => {
    expect(
      compare(UsageHistoryPeriod.Today, '2026-10-20T14:05:09.120Z'),
    ).toEqual({
      current: ['2026-10-20T00:00:00.000Z', '2026-10-20T14:05:09.120Z'],
      previous: ['2026-10-19T00:00:00.000Z', '2026-10-19T14:05:09.120Z'],
    });
  });

  it.each([
    [
      UsageHistoryPeriod.Month,
      '2026-11-01T00:00:00.000Z',
      '2026-10-01T00:00:00.000Z',
    ],
    [
      UsageHistoryPeriod.Week,
      '2026-11-30T00:00:00.000Z',
      '2026-11-23T00:00:00.000Z',
    ],
    [
      UsageHistoryPeriod.Today,
      '2026-11-18T00:00:00.000Z',
      '2026-11-17T00:00:00.000Z',
    ],
  ])(
    'returns two empty windows exactly at the start of a %s',
    (period, now, previousStart) => {
      expect(compare(period, now)).toEqual({
        current: [now, now],
        previous: [previousStart, previousStart],
      });
    },
  );

  it('keeps the current window equal to resolveUsageWindow', () => {
    const now = new Date('2026-10-20T14:05:09.120Z');
    expect(
      resolveUsageComparison(UsageHistoryPeriod.Week, now).current,
    ).toEqual(resolveUsageWindow(UsageHistoryPeriod.Week, now));
  });
});

describe('parseUtcDate', () => {
  it('reads a calendar date as its UTC midnight', () => {
    expect(parseUtcDate('2026-12-09')).toBe(
      Date.parse('2026-12-09T00:00:00.000Z'),
    );
  });

  it('accepts the 29th of February in a leap year', () => {
    expect(parseUtcDate('2024-02-29')).toBe(
      Date.parse('2024-02-29T00:00:00.000Z'),
    );
  });

  it.each([
    '2026-02-29',
    '2026-02-30',
    '2026-13-01',
    '2026-00-10',
    '2026-12-00',
    '2026-12-9',
    '20261209',
    '2026-12-09T00:00:00Z',
    ' 2026-12-09',
    '',
  ])('rejects %j', (value) => {
    expect(parseUtcDate(value)).toBeUndefined();
  });
});

describe('resolveUsageDateBounds', () => {
  it.each([
    ['2026-12-09T15:00:00.000Z', '2026-11-01', '2026-12-09'],
    ['2027-01-01T00:00:00.000Z', '2026-12-01', '2027-01-01'],
    ['2026-03-31T23:59:59.999Z', '2026-02-01', '2026-03-31'],
  ])(
    'at %s runs from the 1st of the previous month (%s) through today (%s)',
    (now, earliest, latest) => {
      expect(resolveUsageDateBounds(new Date(now))).toEqual({
        earliest,
        latest,
      });
    },
  );
});

describe('resolveUsageDayWindow', () => {
  const resolveDay = (date: string, iso: string) => {
    const window = resolveUsageDayWindow(date, new Date(iso));
    return {
      from: window.from.toISOString(),
      to: window.to.toISOString(),
      dates: window.dates,
    };
  };

  it('runs a past day from its midnight to the next one and lists that date alone', () => {
    expect(resolveDay('2026-12-01', '2026-12-02T10:00:00.000Z')).toEqual({
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-02T00:00:00.000Z',
      dates: ['2026-12-01'],
    });
  });

  it('ends the current day at the request instant, as the today window does', () => {
    const now = new Date('2026-12-02T10:00:00.000Z');

    expect(resolveUsageDayWindow('2026-12-02', now)).toEqual(
      resolveUsageWindow(UsageHistoryPeriod.Today, now),
    );
  });

  it('returns an empty window that still lists the current date at midnight UTC', () => {
    expect(resolveDay('2026-12-02', '2026-12-02T00:00:00.000Z')).toEqual({
      from: '2026-12-02T00:00:00.000Z',
      to: '2026-12-02T00:00:00.000Z',
      dates: ['2026-12-02'],
    });
  });

  it('keeps a whole past day when the request is later than its next midnight', () => {
    expect(resolveDay('2026-11-01', '2026-12-09T15:00:00.000Z')).toEqual({
      from: '2026-11-01T00:00:00.000Z',
      to: '2026-11-02T00:00:00.000Z',
      dates: ['2026-11-01'],
    });
  });

  it.each(['2026-12-03', '2026-02-30', '2026-12-2'])(
    'throws a RangeError for %j, a future or malformed date',
    (date) => {
      expect(() =>
        resolveUsageDayWindow(date, new Date('2026-12-02T23:59:59.999Z')),
      ).toThrow(RangeError);
    },
  );
});

describe('resolveUsageRangeWindow', () => {
  const resolveRange = (from: string, to: string, iso: string) => {
    const window = resolveUsageRangeWindow({ from, to }, new Date(iso));
    return {
      from: window.from.toISOString(),
      to: window.to.toISOString(),
      dates: window.dates,
    };
  };

  it('ends a past range at the midnight after its last date, which it does not list', () => {
    expect(
      resolveRange('2026-11-10', '2026-11-12', '2026-12-03T10:00:00.000Z'),
    ).toEqual({
      from: '2026-11-10T00:00:00.000Z',
      to: '2026-11-13T00:00:00.000Z',
      dates: ['2026-11-10', '2026-11-11', '2026-11-12'],
    });
  });

  it('ends a range through today at the request instant, across a month end', () => {
    expect(
      resolveRange('2026-11-27', '2026-12-03', '2026-12-03T10:00:00.000Z'),
    ).toEqual({
      from: '2026-11-27T00:00:00.000Z',
      to: '2026-12-03T10:00:00.000Z',
      dates: [
        '2026-11-27',
        '2026-11-28',
        '2026-11-29',
        '2026-11-30',
        '2026-12-01',
        '2026-12-02',
        '2026-12-03',
      ],
    });
  });

  it('crosses a year end', () => {
    expect(
      resolveRange('2026-12-27', '2027-01-02', '2027-01-02T08:00:00.000Z')
        .dates,
    ).toEqual([
      '2026-12-27',
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });

  it('lists the 29th of February in a leap year', () => {
    expect(
      resolveRange('2028-02-25', '2028-03-02', '2028-03-02T08:00:00.000Z')
        .dates,
    ).toEqual([
      '2028-02-25',
      '2028-02-26',
      '2028-02-27',
      '2028-02-28',
      '2028-02-29',
      '2028-03-01',
      '2028-03-02',
    ]);
  });

  it('still lists the current date when the request is at its midnight', () => {
    expect(
      resolveRange('2026-12-01', '2026-12-03', '2026-12-03T00:00:00.000Z'),
    ).toEqual({
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-03T00:00:00.000Z',
      dates: ['2026-12-01', '2026-12-02', '2026-12-03'],
    });
  });

  it('keeps the last date whole when the request is later than its next midnight', () => {
    expect(
      resolveRange('2026-12-01', '2026-12-02', '2026-12-03T00:00:00.001Z').to,
    ).toBe('2026-12-03T00:00:00.000Z');
  });

  it('equals the today window when both ends are the current date', () => {
    const now = new Date('2026-12-03T10:00:00.000Z');

    expect(
      resolveUsageRangeWindow({ from: '2026-12-03', to: '2026-12-03' }, now),
    ).toEqual(resolveUsageWindow(UsageHistoryPeriod.Today, now));
  });

  it('lists every date of the longest range', () => {
    expect(
      resolveRange('2026-11-01', '2026-12-01', '2026-12-03T10:00:00.000Z')
        .dates,
    ).toHaveLength(USAGE_RANGE_MAX_DATES);
  });

  it.each([
    ['a malformed first date', '2026-12-1', '2026-12-03'],
    ['a malformed last date', '2026-12-01', '20261203'],
    ['an impossible date', '2026-02-30', '2026-12-03'],
    ['the ends in the wrong order', '2026-12-03', '2026-12-02'],
    ['a last date after the current one', '2026-12-01', '2026-12-04'],
    ['more dates than a range may hold', '2026-11-01', '2026-12-02'],
  ])('throws a RangeError for %s', (_label, from, to) => {
    expect(() => resolveRange(from, to, '2026-12-03T23:59:59.999Z')).toThrow(
      RangeError,
    );
  });
});
