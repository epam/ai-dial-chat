import { describe, expect, it } from 'vitest';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageHistoryMappingError } from '../usage-history.mapper';
import { resolveUsageComparison } from '../usage-period';
import { buildAvailableTotals, readPaidTotals } from '../usage-totals.mapper';

const { current, previous } = resolveUsageComparison(
  UsageHistoryPeriod.Month,
  new Date('2026-10-20T14:05:09.120Z'),
);

type Body = Parameters<typeof readPaidTotals>[0];

const totalsBody = (spend: unknown, requests: unknown): Body => ({
  rows: [{ usage_spend: spend, usage_requests: requests }],
});

const build = (currentBody: Body, previousBody: Body = totalsBody('0', 0)) =>
  buildAvailableTotals({
    period: UsageHistoryPeriod.Month,
    current,
    previous,
    currentBody,
    previousBody,
  });

describe('usage totals mapper', () => {
  it('builds both windows with their bounds, rounded spend and paid calls', () => {
    expect(
      build(
        totalsBody('318.000000000000', 412),
        totalsBody('265.000000000000', 377),
      ),
    ).toEqual({
      available: true,
      period: 'month',
      currency: 'USD',
      current: {
        from: '2026-10-01T00:00:00.000Z',
        to: '2026-10-20T14:05:09.120Z',
        spend: 318,
        requests: 412,
      },
      previous: {
        from: '2026-09-01T00:00:00.000Z',
        to: '2026-09-20T14:05:09.120Z',
        spend: 265,
        requests: 377,
      },
    });
  });

  it.each([
    ['0.300000000000', 0.3],
    ['0.123456789012', 0.123457],
    ['0.0000005', 0.000001],
    ['123456789.123456789012', 123456789.123457],
  ])('reads the exact sum %s and rounds it once to %d', (text, expected) => {
    expect(build(totalsBody(text, 1)).current?.spend).toBe(expected);
  });

  it('reads a null sum and a null count as no paid calls', () => {
    expect(build(totalsBody(null, null)).current).toMatchObject({
      spend: 0,
      requests: 0,
    });
  });

  it('rejects a null count beside a spend', () => {
    expect(() => build(totalsBody('1.5', null))).toThrow(
      UsageHistoryMappingError,
    );
  });

  it('reads a null sum and a zero count as no paid calls', () => {
    expect(build(totalsBody(null, 0)).current).toMatchObject({
      spend: 0,
      requests: 0,
    });
  });

  it('accepts a request count sent as a digit string', () => {
    expect(build(totalsBody('1', '7')).current?.requests).toBe(7);
  });

  it('reads a response without a row as no paid calls', () => {
    expect(readPaidTotals({ rows: [] })).toEqual({ spend: 0n, requests: 0 });
  });

  it('rejects more than one row', () => {
    expect(() =>
      readPaidTotals({
        rows: [
          { usage_spend: '1', usage_requests: 1 },
          { usage_spend: '2', usage_requests: 2 },
        ],
      }),
    ).toThrow(UsageHistoryMappingError);
  });

  it.each([
    ['a numeric spend', 0.1, 1],
    ['a non-decimal spend', '1e-7', 1],
    ['a negative count', '1', -1],
    ['a fractional count', '1', 1.5],
  ])('rejects %s in the previous window', (_, spend, requests) => {
    expect(() =>
      build(totalsBody('1', 1), totalsBody(spend, requests)),
    ).toThrow(UsageHistoryMappingError);
  });

  it('rejects a response without rows', () => {
    expect(() => readPaidTotals({ data: [] } as Body)).toThrow(
      UsageHistoryMappingError,
    );
  });
});
