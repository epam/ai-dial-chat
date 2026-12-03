import { describe, expect, it } from 'vitest';
import { projectMonthSpend } from '../project-month-spend';

const window = (resetsAt: string | undefined, used = 420, total = 500) => ({
  used,
  total,
  resetsAt,
});

describe('projectMonthSpend', () => {
  it('projects mid-month spend: $420 over 25 of 30 days is $504', () => {
    expect(
      projectMonthSpend(
        window('2026-12-01T00:00:00Z'),
        new Date('2026-11-26T00:00:00Z'),
      ),
    ).toBeCloseTo(504);
  });

  it('shows nothing before 24 hours of the window have elapsed', () => {
    const resetsAt = '2026-12-01T00:00:00Z';

    expect(
      projectMonthSpend(window(resetsAt), new Date('2026-11-01T00:00:00Z')),
    ).toBeUndefined();
    expect(
      projectMonthSpend(window(resetsAt), new Date('2026-11-01T23:59:59Z')),
    ).toBeUndefined();
    expect(
      projectMonthSpend(window(resetsAt), new Date('2026-11-02T00:00:00Z')),
    ).toBeCloseTo(420 * 30);
  });

  it('shows nothing for an unlimited window', () => {
    expect(
      projectMonthSpend(
        window('2026-12-01T00:00:00Z', 420, 2 ** 53),
        new Date('2026-11-26T00:00:00Z'),
      ),
    ).toBeUndefined();
  });

  it.each([undefined, '', 'tomorrow', '2026-13-45T00:00:00Z'])(
    'shows nothing when resetsAt is %j',
    (resetsAt) => {
      expect(
        projectMonthSpend(window(resetsAt), new Date('2026-11-26T00:00:00Z')),
      ).toBeUndefined();
    },
  );

  it('starts a +01:00 window at its own local midnight', () => {
    /* Dec 1 00:00+01:00 ends the window; it started Nov 1 00:00+01:00 (Oct 31 23:00Z), 30 days long. */
    expect(
      projectMonthSpend(
        window('2026-12-01T00:00:00+01:00'),
        new Date('2026-11-25T23:00:00Z'),
      ),
    ).toBeCloseTo(504);
  });

  it('reads a -05:00 offset the same way', () => {
    expect(
      projectMonthSpend(
        window('2026-12-01T00:00:00-05:00'),
        new Date('2026-11-26T05:00:00Z'),
      ),
    ).toBeCloseTo(504);
  });

  it('keeps the window one calendar month long across a 28-day month', () => {
    /* Mar 1 to Feb 1 is 28 days in 2027: 14 elapsed days project to twice the spend. */
    expect(
      projectMonthSpend(
        window('2027-03-01T00:00:00Z', 100),
        new Date('2027-02-15T00:00:00Z'),
      ),
    ).toBeCloseTo(200);
  });

  it('clamps the start day to the end of a shorter previous month', () => {
    /* Ends Mar 31 12:00; February has 28 days, so the window starts Feb 28 12:00 and is 31 days long. */
    expect(
      projectMonthSpend(
        window('2027-03-31T12:00:00Z', 100),
        new Date('2027-03-14T12:00:00Z'),
      ),
    ).toBeCloseTo((100 * 31) / 14);
  });

  it('projects no more than the spend once the window has ended', () => {
    expect(
      projectMonthSpend(
        window('2026-12-01T00:00:00Z'),
        new Date('2026-12-05T00:00:00Z'),
      ),
    ).toBeCloseTo(420);
  });

  it('treats negative spend as zero', () => {
    expect(
      projectMonthSpend(
        window('2026-12-01T00:00:00Z', -5),
        new Date('2026-11-26T00:00:00Z'),
      ),
    ).toBe(0);
  });
});
