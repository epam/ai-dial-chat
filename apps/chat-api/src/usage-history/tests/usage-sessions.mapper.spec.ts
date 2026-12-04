import { describe, expect, it } from 'vitest';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageHistoryMappingError } from '../usage-history.mapper';
import { resolveUsageWindow } from '../usage-period';
import {
  buildAvailableSessions,
  mapMcpCalls,
  mapSessionDaily,
  mapSessionPage,
  mapSessionTotals,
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

  describe('buildAvailableSessions', () => {
    it('places the MCP calls of each session only when they were read', () => {
      const page = mapSessionPage(body([sessionRow()]), WEEK, false);
      const sources = {
        period: UsageHistoryPeriod.Week,
        window: WEEK,
        page,
        totals: mapSessionTotals(body([])),
        daily: mapSessionDaily(body([]), WEEK),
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
          period: UsageHistoryPeriod.Week,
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
          { date: '2026-11-30', sessions: 0 },
          { date: '2026-12-01', sessions: 0 },
          { date: '2026-12-02', sessions: 1 },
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

    it('has no budget key without a budget and an empty list without sessions', () => {
      const result = buildAvailableSessions({
        period: UsageHistoryPeriod.Week,
        window: WEEK,
        page: mapSessionPage(body([]), WEEK, false),
        totals: mapSessionTotals(body([])),
        daily: mapSessionDaily(body([]), WEEK),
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
