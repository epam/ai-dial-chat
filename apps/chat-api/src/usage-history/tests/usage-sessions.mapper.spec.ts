import { describe, expect, it } from 'vitest';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageSessionsSort } from '../types/usage-sessions-sort';
import { UsageHistoryMappingError } from '../usage-history.mapper';
import { resolveUsageDayWindow, resolveUsageWindow } from '../usage-period';
import {
  buildAvailableSessions,
  buildLaterSessionsPage,
  mapMcpCalls,
  mapSessionDaily,
  mapSessionDayBounds,
  mapSessionDays,
  mapSessionPage,
  mapSessionTotals,
  planSessionDayBounds,
  sessionSortKey,
} from '../usage-sessions.mapper';

const WEEK = resolveUsageWindow(
  UsageHistoryPeriod.Week,
  new Date('2026-12-02T10:00:00.000Z'),
);

type Cells = Record<string, unknown>;

const sessionRow = (overrides: Cells = {}): Cells => ({
  usage_session_id: 'session-a',
  usage_session_source: 'chat_id',
  usage_client: 'chat',
  usage_first_request: '2026-12-02 08:00:00.123',
  usage_latest_request: '2026-12-02 08:30:00.456',
  usage_latest_request_rank: '2026-12-02T08:30:00.456Z',
  usage_turns: 2,
  usage_requests: 5,
  usage_spend: '0.500000000000',
  ...overrides,
});

const body = (rows: unknown[]) => ({ rows }) as never;

/* N sessions, one minute apart, the latest first, with zero-padded ids. */
const sessionRows = (count: number): Cells[] =>
  Array.from({ length: count }, (_, index) => {
    const minute = String(59 - (index % 60)).padStart(2, '0');
    const hour = String(9 - Math.floor(index / 60)).padStart(2, '0');
    return sessionRow({
      usage_session_id: `session-${String(index).padStart(3, '0')}`,
      usage_first_request: `2026-12-01 ${hour}:${minute}:00.000`,
      usage_latest_request: `2026-12-01 ${hour}:${minute}:00.000`,
    });
  });

describe('usage sessions mapper', () => {
  describe('mapSessionPage', () => {
    it('reads the figures of one session', () => {
      expect(mapSessionPage(body([sessionRow()]), WEEK, false)).toEqual({
        sessions: [
          {
            id: 'session-a',
            source: 'chat_id',
            client: 'chat',
            firstRequestAt: new Date('2026-12-02T08:00:00.123Z'),
            lastRequestAt: new Date('2026-12-02T08:30:00.456Z'),
            turns: 2,
            requests: 5,
            spend: 500_000_000_000n,
            latestKey: '2026-12-02 08:30:00.456',
            spendKey: '0.500000000000',
          },
        ],
        truncated: false,
      });
    });

    it('sorts by the latest request descending, then by id ascending', () => {
      const page = mapSessionPage(
        body([
          sessionRow({ usage_session_id: 'b' }),
          sessionRow({
            usage_session_id: 'c',
            usage_latest_request: '2026-12-02 09:00:00.000',
          }),
          sessionRow({ usage_session_id: 'a' }),
        ]),
        WEEK,
        false,
      );
      expect(page.sessions.map((session) => session.id)).toEqual([
        'c',
        'a',
        'b',
      ]);
    });

    it('is not truncated with exactly a page of 100 sessions', () => {
      const page = mapSessionPage(body(sessionRows(100)), WEEK, false);
      expect(page.sessions).toHaveLength(100);
      expect(page.truncated).toBe(false);
    });

    it('keeps 100 sessions and is truncated when ADAS answers 101', () => {
      const page = mapSessionPage(body(sessionRows(101)), WEEK, false);
      expect(page.sessions).toHaveLength(100);
      expect(page.sessions.at(-1)?.id).toBe('session-099');
      expect(page.truncated).toBe(true);
    });

    it('rejects more rows than the page asked for', () => {
      expect(() => mapSessionPage(body(sessionRows(102)), WEEK, false)).toThrow(
        UsageHistoryMappingError,
      );
    });

    describe('in a sort', () => {
      /* Three sessions whose keys disagree between the sorts, two tied on requests. */
      const FIRST = { usage_first_request: '2026-12-01 08:00:00.000' };
      const rows = [
        sessionRow({
          ...FIRST,
          usage_session_id: 'b',
          usage_latest_request: '2026-12-02 09:00:00.000',
          usage_requests: 7,
          usage_spend: '0.2',
        }),
        sessionRow({
          ...FIRST,
          usage_session_id: 'c',
          usage_latest_request: '2026-12-01 09:00:00.000',
          usage_requests: 7,
          usage_spend: '10.5',
        }),
        sessionRow({
          ...FIRST,
          usage_session_id: 'a',
          usage_latest_request: '2026-12-02 08:00:00.000',
          usage_requests: 3,
          usage_spend: '9.1',
        }),
      ];
      const idsIn = (sort: UsageSessionsSort, limit = 100): string[] =>
        mapSessionPage(body(rows), WEEK, false, { sort, limit }).sessions.map(
          (session) => session.id,
        );

      it.each([
        [UsageSessionsSort.LatestDesc, ['b', 'a', 'c']],
        [UsageSessionsSort.LatestAsc, ['c', 'a', 'b']],
        [UsageSessionsSort.SpendDesc, ['c', 'a', 'b']],
        [UsageSessionsSort.SpendAsc, ['b', 'a', 'c']],
        [UsageSessionsSort.RequestsDesc, ['b', 'c', 'a']],
        [UsageSessionsSort.RequestsAsc, ['a', 'b', 'c']],
      ])('orders %s by its key, ties by id ascending', (sort, ids) => {
        expect(idsIn(sort)).toEqual(ids);
      });

      it('breaks ties by the UTF-8 bytes of the id, as ADAS does, before it cuts the page', () => {
        /* In UTF-16 the emoji's surrogate sorts first; in UTF-8 the ligature does. */
        const [emoji, ligature] = ['conv/\u{1F4C1}', 'conv/\uFB01'];
        const page = mapSessionPage(
          body(
            [ligature, emoji].map((id) =>
              sessionRow({ ...FIRST, usage_session_id: id }),
            ),
          ),
          WEEK,
          false,
          { sort: UsageSessionsSort.LatestDesc, limit: 1 },
        );

        expect(page.sessions.map((session) => session.id)).toEqual([ligature]);
        expect(page.truncated).toBe(true);
      });

      it('cuts a smaller page after sorting and says more exist', () => {
        const page = mapSessionPage(body(rows), WEEK, false, {
          sort: UsageSessionsSort.RequestsDesc,
          limit: 2,
        });
        expect(page.sessions.map((session) => session.id)).toEqual(['b', 'c']);
        expect(page.truncated).toBe(true);
      });

      it('rejects more rows than one over the requested size', () => {
        expect(() =>
          mapSessionPage(body(rows), WEEK, false, {
            sort: UsageSessionsSort.LatestDesc,
            limit: 1,
          }),
        ).toThrow(UsageHistoryMappingError);
      });

      it('ranks a session of unpriced calls with spend 0 and keeps 0 as its key', () => {
        const page = mapSessionPage(
          body([
            ...rows,
            sessionRow({ ...FIRST, usage_session_id: 'd', usage_spend: null }),
          ]),
          WEEK,
          false,
          { sort: UsageSessionsSort.SpendAsc, limit: 100 },
        );
        expect(page.sessions[0]).toMatchObject({
          id: 'd',
          spend: 0n,
          spendKey: '0',
        });
      });

      it('orders latest requests within one millisecond by their exact text', () => {
        const page = mapSessionPage(
          body([
            sessionRow({
              usage_session_id: 'a',
              usage_latest_request: '2026-12-02 08:30:00.456100',
            }),
            sessionRow({
              usage_session_id: 'b',
              usage_latest_request: '2026-12-02 08:30:00.456900',
            }),
          ]),
          WEEK,
          false,
          { sort: UsageSessionsSort.LatestDesc, limit: 100 },
        );
        expect(
          page.sessions.map((session) => [session.id, session.latestKey]),
        ).toEqual([
          ['b', '2026-12-02 08:30:00.456900'],
          ['a', '2026-12-02 08:30:00.456100'],
        ]);
      });
    });

    it.each([null, ''])('reads a client cell of %j as unknown', (client) => {
      expect(
        mapSessionPage(
          body([sessionRow({ usage_client: client })]),
          WEEK,
          false,
        ).sessions[0].client,
      ).toBe('unknown');
    });

    it('truncates the request time to milliseconds', () => {
      const [session] = mapSessionPage(
        body([
          sessionRow({ usage_latest_request: '2026-12-02 08:30:00.456789' }),
        ]),
        WEEK,
        false,
      ).sessions;
      expect(session.lastRequestAt.toISOString()).toBe(
        '2026-12-02T08:30:00.456Z',
      );
    });

    it.each([
      ['an empty id', { usage_session_id: '' }],
      ['a numeric id', { usage_session_id: 7 }],
      ['an empty source', { usage_session_source: '' }],
      ['a source that is not text', { usage_session_source: 1 }],
      ['a client that is not text', { usage_client: 3 }],
      ['a first request that is not a timestamp', { usage_first_request: 'x' }],
      [
        'a first request before the window',
        { usage_first_request: '2026-11-29 23:59:59.999' },
      ],
      [
        'a latest request after the window',
        { usage_latest_request: '2026-12-02 10:00:00.000' },
      ],
      [
        'a first request after the latest',
        { usage_first_request: '2026-12-02 08:31:00.000' },
      ],
      ['a negative turn count', { usage_turns: -1 }],
      ['a fractional request count', { usage_requests: 1.5 }],
      ['a spend that is not decimal text', { usage_spend: 0.5 }],
    ])('rejects %s', (_label, cells) => {
      expect(() =>
        mapSessionPage(body([sessionRow(cells as Cells)]), WEEK, false),
      ).toThrow(UsageHistoryMappingError);
    });

    it('reads the token sums only when the page was sent with them', () => {
      const row = sessionRow({
        usage_prompt_tokens: '1000',
        usage_cached_tokens: 900,
      });
      expect(mapSessionPage(body([row]), WEEK, true).sessions[0]).toMatchObject(
        { promptTokens: 1000, cachedPromptTokens: 900 },
      );
      expect(
        mapSessionPage(body([row]), WEEK, false).sessions[0],
      ).not.toHaveProperty('promptTokens');
    });

    it.each([-1, 2.5, 'abc'])('rejects a token sum of %j', (cell) => {
      expect(() =>
        mapSessionPage(
          body([
            sessionRow({ usage_prompt_tokens: cell, usage_cached_tokens: 0 }),
          ]),
          WEEK,
          true,
        ),
      ).toThrow(UsageHistoryMappingError);
    });

    it('rejects a session id listed twice', () => {
      expect(() =>
        mapSessionPage(body([sessionRow(), sessionRow()]), WEEK, false),
      ).toThrow(UsageHistoryMappingError);
    });
  });

  describe('mapSessionTotals', () => {
    const totalsRow = (hasSession: unknown, overrides: Cells = {}): Cells => ({
      usage_has_session: hasSession,
      usage_sessions: 3,
      usage_turns: 41,
      usage_requests: 118,
      usage_spend: '4.183201',
      ...overrides,
    });

    it.each([
      ['booleans', true, false],
      ['0 and 1', 1, 0],
    ])('reads both groups keyed by %s', (_label, yes, no) => {
      expect(
        mapSessionTotals(
          body([
            totalsRow(no, {
              usage_sessions: 1,
              usage_turns: 4,
              usage_requests: 6,
              usage_spend: '0.052',
            }),
            totalsRow(yes),
          ]),
        ),
      ).toEqual({
        sessions: 3,
        turns: 41,
        usage: { spend: 4_183_201_000_000n, requests: 118 },
        withoutSession: { spend: 52_000_000_000n, requests: 6 },
      });
    });

    it('reads missing groups as zero', () => {
      expect(mapSessionTotals(body([]))).toEqual({
        sessions: 0,
        turns: 0,
        usage: { spend: 0n, requests: 0 },
        withoutSession: { spend: 0n, requests: 0 },
      });
    });

    it.each([
      ['an unknown key', [totalsRow('yes')]],
      ['a repeated key', [totalsRow(true), totalsRow(true)]],
      ['three rows', [totalsRow(true), totalsRow(false), totalsRow(0)]],
      ['a malformed session count', [totalsRow(true, { usage_sessions: 'x' })]],
    ])('rejects %s', (_label, rows) => {
      expect(() => mapSessionTotals(body(rows))).toThrow(
        UsageHistoryMappingError,
      );
    });
  });

  describe('mapSessionDaily', () => {
    it('zero-fills every date of the window in order', () => {
      expect(
        mapSessionDaily(
          body([
            { usage_day: '2026-12-02', usage_sessions: 2 },
            { usage_day: '2026-11-30 00:00:00', usage_sessions: 1 },
          ]),
          WEEK,
        ),
      ).toEqual([
        { date: '2026-11-30', sessions: 1 },
        { date: '2026-12-01', sessions: 0 },
        { date: '2026-12-02', sessions: 2 },
      ]);
    });

    it.each([
      [
        'a day outside the window',
        [{ usage_day: '2026-11-29', usage_sessions: 1 }],
      ],
      [
        'a day listed twice',
        [
          { usage_day: '2026-12-01', usage_sessions: 1 },
          { usage_day: '2026-12-01', usage_sessions: 2 },
        ],
      ],
      [
        'a count that is not a count',
        [{ usage_day: '2026-12-01', usage_sessions: -2 }],
      ],
    ])('rejects %s', (_label, rows) => {
      expect(() => mapSessionDaily(body(rows), WEEK)).toThrow(
        UsageHistoryMappingError,
      );
    });
  });

  describe('mapSessionDayBounds', () => {
    const bounds = (
      date: string,
      id: string,
      first: string,
      last: string,
    ): Cells => ({
      usage_day: `${date} 00:00:00.000`,
      usage_session_id: id,
      usage_first_request: `${date} ${first}`,
      usage_latest_request: `${date} ${last}`,
    });

    const read = (rows: unknown[], range = WEEK) => ({
      range,
      body: body(rows),
    });

    it('adds up the first-to-last span of every session of a date', () => {
      const durations = mapSessionDayBounds([
        read([
          bounds('2026-12-01', 'a', '09:00:00.000', '09:30:00.000'),
          bounds('2026-12-01', 'b', '10:00:00.000', '10:20:00.500'),
        ]),
      ]);

      expect(durations).toEqual(new Map([['2026-12-01', 3000500]]));
    });

    it('counts zero for a session with one request on a date', () => {
      expect(
        mapSessionDayBounds([
          read([bounds('2026-12-01', 'a', '09:00:00.000', '09:00:00.000')]),
        ]),
      ).toEqual(new Map([['2026-12-01', 0]]));
    });

    it('counts a session across midnight on both dates, never the gap between them', () => {
      expect(
        mapSessionDayBounds([
          read([
            bounds('2026-12-01', 'a', '23:50:00.000', '23:58:00.000'),
            bounds('2026-12-02', 'a', '00:10:00.000', '00:40:00.000'),
          ]),
        ]),
      ).toEqual(
        new Map([
          ['2026-12-01', 480000],
          ['2026-12-02', 1800000],
        ]),
      );
    });

    it('sums the rows of several ranges', () => {
      const [first, second] =
        planSessionDayBounds(
          [
            { date: '2026-11-30', sessions: 600 },
            { date: '2026-12-01', sessions: 600 },
            { date: '2026-12-02', sessions: 0 },
          ],
          WEEK,
        ).ranges ?? [];

      const durations = mapSessionDayBounds([
        read(
          [bounds('2026-11-30', 'a', '08:00:00.000', '08:00:01.000')],
          first,
        ),
        read(
          [bounds('2026-12-01', 'b', '09:00:00.000', '09:00:02.000')],
          second,
        ),
      ]);

      expect(durations).toEqual(
        new Map([
          ['2026-11-30', 1000],
          ['2026-12-01', 2000],
        ]),
      );
    });

    it('rejects a row of a date outside the range it was read for', () => {
      const [first] =
        planSessionDayBounds(
          [
            { date: '2026-11-30', sessions: 600 },
            { date: '2026-12-01', sessions: 600 },
            { date: '2026-12-02', sessions: 0 },
          ],
          WEEK,
        ).ranges ?? [];

      expect(() =>
        mapSessionDayBounds([
          read(
            [bounds('2026-12-01', 'b', '09:00:00.000', '09:00:02.000')],
            first,
          ),
        ]),
      ).toThrow(UsageHistoryMappingError);
    });

    it.each([
      [
        'a pair listed twice',
        [
          bounds('2026-12-01', 'a', '09:00:00.000', '09:30:00.000'),
          bounds('2026-12-01', 'a', '10:00:00.000', '10:30:00.000'),
        ],
      ],
      [
        'an instant off its row date',
        [
          {
            ...bounds('2026-12-01', 'a', '09:00:00.000', '09:30:00.000'),
            usage_latest_request: '2026-12-02 00:10:00.000',
          },
        ],
      ],
      [
        'a first request after the last',
        [bounds('2026-12-01', 'a', '09:30:00.000', '09:00:00.000')],
      ],
      [
        'an empty session id',
        [bounds('2026-12-01', '', '09:00:00.000', '09:30:00.000')],
      ],
      [
        'a day outside the window',
        [bounds('2026-11-29', 'a', '09:00:00.000', '09:30:00.000')],
      ],
      [
        'an instant that is not a timestamp',
        [
          {
            ...bounds('2026-12-01', 'a', '09:00:00.000', '09:30:00.000'),
            usage_first_request: 'soon',
          },
        ],
      ],
    ])('rejects %s', (_label, rows) => {
      expect(() => mapSessionDayBounds([read(rows)])).toThrow(
        UsageHistoryMappingError,
      );
    });

    it('rejects a full page, which means rows arrived after the daily series', () => {
      const fullPage = Array.from({ length: 1000 }, (_, index) =>
        bounds('2026-11-30', `s-${index}`, '08:00:00.000', '08:00:01.000'),
      );

      expect(() => mapSessionDayBounds([read(fullPage)])).toThrow(
        UsageHistoryMappingError,
      );
    });
  });

  describe('mapSessionDays', () => {
    const bounds = (
      date: string,
      id: string,
      first: string,
      last: string,
    ): Cells => ({
      usage_day: `${date} 00:00:00.000`,
      usage_session_id: id,
      usage_first_request: `${date} ${first}`,
      usage_latest_request: `${date} ${last}`,
    });

    it('counts the sessions of every date, zero-filled, and sums their spans', () => {
      expect(
        mapSessionDays(
          body([
            bounds('2026-11-30', 'a', '09:00:00.000', '09:30:00.000'),
            bounds('2026-11-30', 'b', '10:00:00.000', '10:00:00.500'),
            bounds('2026-12-02', 'a', '08:00:00.000', '08:01:00.000'),
          ]),
          WEEK,
        ),
      ).toEqual({
        daily: [
          { date: '2026-11-30', sessions: 2 },
          { date: '2026-12-01', sessions: 0 },
          { date: '2026-12-02', sessions: 1 },
        ],
        durations: new Map([
          ['2026-11-30', 1800500],
          ['2026-12-02', 60000],
        ]),
      });
    });

    it('counts a session active on two dates on both', () => {
      const days = mapSessionDays(
        body([
          bounds('2026-11-30', 'a', '23:50:00.000', '23:58:00.000'),
          bounds('2026-12-01', 'a', '00:10:00.000', '00:40:00.000'),
        ]),
        WEEK,
      );

      expect(days?.daily.map(({ sessions }) => sessions)).toEqual([1, 1, 0]);
    });

    it('zero-fills a window without a session', () => {
      expect(mapSessionDays(body([]), WEEK)).toEqual({
        daily: WEEK.dates.map((date) => ({ date, sessions: 0 })),
        durations: new Map(),
      });
    });

    it('rejects a malformed row as mapSessionDayBounds does', () => {
      expect(() =>
        mapSessionDays(
          body([
            bounds('2026-12-01', 'a', '09:00:00.000', '09:30:00.000'),
            bounds('2026-12-01', 'a', '10:00:00.000', '10:30:00.000'),
          ]),
          WEEK,
        ),
      ).toThrow(UsageHistoryMappingError);
    });

    it.each([
      [999, true],
      [1000, false],
    ])('maps %i rows: %s', (count, isMapped) => {
      const rows = Array.from({ length: count }, (_, index) =>
        bounds('2026-11-30', `s-${index}`, '08:00:00.000', '08:00:01.000'),
      );

      const days = mapSessionDays(body(rows), WEEK);

      expect(days?.daily[0]).toEqual(
        isMapped ? { date: '2026-11-30', sessions: 999 } : undefined,
      );
    });
  });

  describe('planSessionDayBounds', () => {
    /* Ten dates, 2026-12-01 to 2026-12-10. */
    const TEN_DAYS = resolveUsageWindow(
      UsageHistoryPeriod.Month,
      new Date('2026-12-10T10:00:00.000Z'),
    );

    const countsOf = (window: typeof WEEK, sessions: number[]) =>
      window.dates.map((date, index) => ({
        date,
        sessions: sessions[index] ?? 0,
      }));

    it('plans no range for a window without sessions', () => {
      expect(planSessionDayBounds(countsOf(WEEK, []), WEEK)).toEqual({
        pairs: 0,
        ranges: [],
      });
    });

    it('packs consecutive whole dates while a range stays below a page, clipped to the window', () => {
      expect(planSessionDayBounds(countsOf(WEEK, [600, 600, 1]), WEEK)).toEqual(
        {
          pairs: 1201,
          ranges: [
            {
              from: new Date('2026-11-30T00:00:00.000Z'),
              to: new Date('2026-12-01T00:00:00.000Z'),
              dates: ['2026-11-30'],
            },
            {
              from: new Date('2026-12-01T00:00:00.000Z'),
              to: WEEK.to,
              dates: ['2026-12-01', '2026-12-02'],
            },
          ],
        },
      );
    });

    it('starts at the first date with a session and keeps later empty dates in the last range', () => {
      expect(planSessionDayBounds(countsOf(WEEK, [0, 5, 0]), WEEK)).toEqual({
        pairs: 5,
        ranges: [
          {
            from: new Date('2026-12-01T00:00:00.000Z'),
            to: WEEK.to,
            dates: ['2026-12-01', '2026-12-02'],
          },
        ],
      });
    });

    it('reads a date of 999 pairs as a range of its own', () => {
      expect(
        planSessionDayBounds(countsOf(WEEK, [999, 1, 0]), WEEK).ranges?.map(
          (range) => range.dates,
        ),
      ).toEqual([['2026-11-30'], ['2026-12-01', '2026-12-02']]);
    });

    it('cannot read a date of 1000 pairs', () => {
      expect(planSessionDayBounds(countsOf(WEEK, [1000, 0, 0]), WEEK)).toEqual({
        pairs: 1000,
      });
    });

    it('reads five ranges but not six', () => {
      expect(
        planSessionDayBounds(
          countsOf(TEN_DAYS, [600, 600, 600, 600, 600]),
          TEN_DAYS,
        ).ranges,
      ).toHaveLength(5);
      expect(
        planSessionDayBounds(
          countsOf(TEN_DAYS, [600, 600, 600, 600, 600, 600]),
          TEN_DAYS,
        ),
      ).toEqual({ pairs: 3600 });
    });
  });

  describe('mapMcpCalls', () => {
    it('counts the calls of every listed session, zero for one without a row', () => {
      expect(
        mapMcpCalls(body([{ usage_session_id: 'a', usage_mcp_calls: '14' }]), [
          'a',
          'b',
        ]),
      ).toEqual(
        new Map([
          ['a', 14],
          ['b', 0],
        ]),
      );
    });

    it.each([
      [
        'a session the page does not list',
        [{ usage_session_id: 'c', usage_mcp_calls: 1 }],
      ],
      [
        'a session listed twice',
        [
          { usage_session_id: 'a', usage_mcp_calls: 1 },
          { usage_session_id: 'a', usage_mcp_calls: 2 },
        ],
      ],
      [
        'a count that is not a count',
        [{ usage_session_id: 'a', usage_mcp_calls: -1 }],
      ],
      ['an empty id', [{ usage_session_id: '', usage_mcp_calls: 1 }]],
    ])('rejects %s', (_label, rows) => {
      expect(() => mapMcpCalls(body(rows), ['a', 'b'])).toThrow(
        UsageHistoryMappingError,
      );
    });

    it('rejects more rows than one per listed session', () => {
      const rows = Array.from({ length: 101 }, (_, index) => ({
        usage_session_id: `s${index}`,
        usage_mcp_calls: 1,
      }));
      expect(() => mapMcpCalls(body(rows), ['s0'])).toThrow(
        UsageHistoryMappingError,
      );
    });
  });

  describe('sessionSortKey', () => {
    const [session] = mapSessionPage(
      body([sessionRow({ usage_spend: null })]),
      WEEK,
      false,
    ).sessions;

    it.each([
      [UsageSessionsSort.LatestDesc, '2026-12-02 08:30:00.456'],
      [UsageSessionsSort.LatestAsc, '2026-12-02 08:30:00.456'],
      [UsageSessionsSort.SpendDesc, '0'],
      [UsageSessionsSort.SpendAsc, '0'],
      [UsageSessionsSort.RequestsDesc, '5'],
      [UsageSessionsSort.RequestsAsc, '5'],
    ])('gives the %s key %s', (sort, key) => {
      expect(sessionSortKey(sort, session)).toBe(key);
    });
  });

  describe('buildLaterSessionsPage', () => {
    it('builds a later page without the window figures, with its cursor', () => {
      const page = mapSessionPage(body(sessionRows(3)), WEEK, false, {
        sort: UsageSessionsSort.LatestDesc,
        limit: 2,
      });

      expect(
        buildLaterSessionsPage({
          span: { period: UsageHistoryPeriod.Week },
          window: WEEK,
          budget: { budget: 'engineering/alice' },
          page,
          nextCursor: 'next',
        }),
      ).toEqual({
        available: true,
        period: {
          name: 'week',
          from: '2026-11-30T00:00:00.000Z',
          to: '2026-12-02T10:00:00.000Z',
        },
        budget: { budget: 'engineering/alice' },
        currency: 'USD',
        sessions: [
          expect.objectContaining({ id: 'session-000' }),
          expect.objectContaining({ id: 'session-001' }),
        ],
        truncated: true,
        nextCursor: 'next',
      });
    });

    it('has no cursor on the last page', () => {
      const result = buildLaterSessionsPage({
        span: { date: '2026-12-01' },
        window: WEEK,
        page: { sessions: [], truncated: false },
      });

      expect(result).not.toHaveProperty('nextCursor');
      expect(result).not.toHaveProperty('totals');
      expect(result).toMatchObject({ sessions: [], truncated: false });
    });
  });

  describe('buildAvailableSessions', () => {
    it('adds the cursor of the next page to a first page only when it is given', () => {
      const sources = {
        span: { period: UsageHistoryPeriod.Week },
        window: WEEK,
        page: mapSessionPage(body(sessionRows(101)), WEEK, false),
        totals: mapSessionTotals(body([])),
        daily: mapSessionDaily(body([]), WEEK),
        durations: new Map<string, number>(),
      };

      expect(
        buildAvailableSessions({ ...sources, nextCursor: 'next' }),
      ).toMatchObject({ truncated: true, nextCursor: 'next' });
      expect(buildAvailableSessions(sources)).not.toHaveProperty('nextCursor');
    });

    it('places the MCP calls of each session only when they were read', () => {
      const page = mapSessionPage(body([sessionRow()]), WEEK, false);
      const sources = {
        span: { period: UsageHistoryPeriod.Week },
        window: WEEK,
        page,
        totals: mapSessionTotals(body([])),
        daily: mapSessionDaily(body([]), WEEK),
        durations: new Map<string, number>(),
      };
      expect(
        buildAvailableSessions({
          ...sources,
          mcpCalls: new Map([['session-a', 3]]),
        }).sessions?.[0].mcpCalls,
      ).toBe(3);
      expect(buildAvailableSessions(sources).sessions?.[0]).not.toHaveProperty(
        'mcpCalls',
      );
    });

    it('builds the available body and rounds every spend on its own', () => {
      expect(
        buildAvailableSessions({
          span: { period: UsageHistoryPeriod.Week },
          window: WEEK,
          budget: { costObject: 'engineering', policy: 'policies/company/pro' },
          page: mapSessionPage(
            body([sessionRow({ usage_spend: '0.1234565' })]),
            WEEK,
            false,
          ),
          totals: mapSessionTotals(
            body([
              {
                usage_has_session: true,
                usage_sessions: 1,
                usage_turns: 2,
                usage_requests: 5,
                usage_spend: '0.1234565',
              },
              {
                usage_has_session: false,
                usage_sessions: 1,
                usage_turns: 1,
                usage_requests: 1,
                usage_spend: null,
              },
            ]),
          ),
          daily: mapSessionDaily(
            body([{ usage_day: '2026-12-02', usage_sessions: 1 }]),
            WEEK,
          ),
          durations: new Map([['2026-12-02', 1800333]]),
        }),
      ).toEqual({
        available: true,
        period: {
          name: 'week',
          from: '2026-11-30T00:00:00.000Z',
          to: '2026-12-02T10:00:00.000Z',
        },
        budget: { costObject: 'engineering', policy: 'policies/company/pro' },
        currency: 'USD',
        totals: { sessions: 1, turns: 2, requests: 5, spend: 0.123457 },
        withoutSession: { requests: 1, spend: 0 },
        daily: [
          { date: '2026-11-30', sessions: 0, durationMs: 0 },
          { date: '2026-12-01', sessions: 0, durationMs: 0 },
          { date: '2026-12-02', sessions: 1, durationMs: 1800333 },
        ],
        sessions: [
          {
            id: 'session-a',
            source: 'chat_id',
            client: 'chat',
            firstRequestAt: '2026-12-02T08:00:00.123Z',
            lastRequestAt: '2026-12-02T08:30:00.456Z',
            turns: 2,
            requests: 5,
            spend: 0.123457,
          },
        ],
        truncated: false,
      });
    });

    it('echoes the date, not a period name, for a one-date window', () => {
      const day = resolveUsageDayWindow(
        '2026-12-01',
        new Date('2026-12-02T10:00:00.000Z'),
      );
      const result = buildAvailableSessions({
        span: { date: '2026-12-01' },
        window: day,
        page: mapSessionPage(body([]), day, false),
        totals: mapSessionTotals(body([])),
        daily: mapSessionDaily(body([]), day),
        durations: new Map<string, number>(),
      });
      expect(result.period).toEqual({
        date: '2026-12-01',
        from: '2026-12-01T00:00:00.000Z',
        to: '2026-12-02T00:00:00.000Z',
      });
      expect(result.daily).toEqual([
        { date: '2026-12-01', sessions: 0, durationMs: 0 },
      ]);
    });

    it('has no budget key without a budget and an empty list without sessions', () => {
      const result = buildAvailableSessions({
        span: { period: UsageHistoryPeriod.Week },
        window: WEEK,
        page: mapSessionPage(body([]), WEEK, false),
        totals: mapSessionTotals(body([])),
        daily: mapSessionDaily(body([]), WEEK),
        durations: new Map<string, number>(),
      });
      expect(result).not.toHaveProperty('budget');
      expect(result).toMatchObject({
        totals: { sessions: 0, turns: 0, requests: 0, spend: 0 },
        withoutSession: { requests: 0, spend: 0 },
        sessions: [],
        truncated: false,
      });
      expect(result.daily?.every((entry) => entry.sessions === 0)).toBe(true);
    });
  });
});
