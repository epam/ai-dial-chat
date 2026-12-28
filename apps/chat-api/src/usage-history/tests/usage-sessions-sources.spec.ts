import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import { DialAnalyticsClientService } from '../../dial/dial-analytics-client.service';
import { trackAnalyticsCalls } from '../../dial/tests/analytics-call-tracking';
import {
  type FakeAnalyticsServer,
  startFakeAnalytics,
} from '../../dial/tests/fake-analytics.server';
import type { UsageBudgetRequest } from '../queries/usage-history.queries';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageSessionsSort } from '../types/usage-sessions-sort';
import type { UsageSessionsSpan } from '../types/usage-sessions-span';
import {
  decodeSessionsCursor,
  type UsageSessionsCursor,
} from '../usage-sessions-cursor';
import { UsageSessionsService } from '../usage-sessions.service';
import {
  NOW,
  sessionsAdasWithCalls,
  TOKEN,
  type UsageCall,
} from './usage-history-service.fixtures';

/*
 * Which calls a session counts, read through the real service from the same
 * calls held as log rows and as `user_sessions_daily` rows
 * (openspec/changes/archive/2026-12-18-read-sessions-from-daily-rollup/design.md, D4, D5, D8).
 */
describe('usage sessions sources', () => {
  let analytics: FakeAnalyticsServer;
  let analyticsCalls: ReturnType<typeof trackAnalyticsCalls>;

  const service = () =>
    new UsageSessionsService(
      new DialAnalyticsClientService(
        new ConfigService<EnvironmentVariables>({ ANALYTICS_TIMEOUT_MS: 1000 }),
      ),
    );

  const MONTH_SPAN: UsageSessionsSpan = { period: UsageHistoryPeriod.Month };

  const sessionsOf = (
    source: 'rollup' | 'log',
    calls: readonly UsageCall[],
    budget?: UsageBudgetRequest,
    span: UsageSessionsSpan = MONTH_SPAN,
  ) => {
    analytics.setHandler(sessionsAdasWithCalls(source, calls));
    return service().getUsageSessions(TOKEN, span, budget);
  };

  /* The same calls through both sources, the log first. */
  const bothSources = async (
    calls: readonly UsageCall[],
    budget?: UsageBudgetRequest,
    span: UsageSessionsSpan = MONTH_SPAN,
  ) => [
    await sessionsOf('log', calls, budget, span),
    await sessionsOf('rollup', calls, budget, span),
  ];

  /* A priced `gpt-4o` call of session `s1`, one turn of its own. */
  const call = (time: string, changes: Partial<UsageCall> = {}): UsageCall => ({
    time: `2026-11-02T${time}.000Z`,
    deployment: 'gpt-4o',
    price: 0.25,
    session: 's1',
    sessionSource: 'chat_id',
    trace: `t-${time}`,
    ...changes,
  });

  beforeEach(async () => {
    analyticsCalls = trackAnalyticsCalls();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    analytics = await startFakeAnalytics(sessionsAdasWithCalls('log', []));
    vi.stubEnv('ANALYTICS_URL', analytics.url);
    vi.stubEnv('ANALYTICS_TIMEOUT_MS', undefined);
    for (const level of ['log', 'debug', 'warn', 'error'] as const) {
      vi.spyOn(Logger.prototype, level).mockImplementation(() => undefined);
    }
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await analyticsCalls.settled();
    await analytics.close();
    vi.restoreAllMocks();
  });

  describe('on both sources', () => {
    const POLICY = {
      costObject: 'engineering',
      policy: 'policies/company/pro',
    };
    const OTHER = { costObject: 'engineering', policy: 'policies/company/max' };
    const ALICE = 'engineering/alice';
    const SELF_APPLYING = 'policies/company/pro';

    /* One call at a day and time of November 2026. */
    const at = (
      day: number,
      time: string,
      changes: Partial<UsageCall> = {},
    ): UsageCall => ({
      ...call(time, changes),
      time: `2026-11-0${day}T${time}.000Z`,
    });

    /*
     * Calls ADAS 0.24 or later ingested, so every model call is `llm_call`, with
     * each rollup row's first and last call a model call: the two sources then
     * agree on every figure (spec "Same sessions on both sources").
     */
    const CALLS: UsageCall[] = [
      /* Session s1: one turn over two days and two budgets, the assignment's policy changed. */
      at(1, '23:50:00', {
        trace: 't1',
        budget: POLICY,
        assignment: ALICE,
        outcome: 'paid',
      }),
      at(2, '00:10:00', {
        trace: 't1',
        budget: OTHER,
        assignment: ALICE,
        outcome: 'paid',
        price: 0.5,
      }),
      at(2, '00:20:00', { trace: 't2', promptTokens: 1000, cachedTokens: 400 }),
      /* An application's own row between two model calls of its row key. */
      at(2, '00:15:00', {
        trace: 't2',
        deployment: 'applications/my-app',
        price: undefined,
      }),
      at(2, '00:16:00', {
        trace: 't2',
        kind: 'mcp',
        deployment: 'toolset',
        price: undefined,
        mcpMethod: 'tools/call',
      }),
      at(2, '00:17:00', {
        trace: 't2',
        kind: 'mcp',
        deployment: 'toolset',
        price: undefined,
        mcpMethod: 'initialize',
      }),
      /* Session s2: a failed call, a refused call and a self-applying budget. */
      at(2, '09:00:00', {
        session: 's2',
        trace: 't3',
        budget: { costObject: 'engineering', policy: SELF_APPLYING },
        outcome: 'paid',
        price: 0.1,
      }),
      at(2, '09:05:00', {
        session: 's2',
        trace: 't4',
        price: undefined,
        failed: true,
        promptTokens: 300,
      }),
      at(2, '09:10:00', {
        session: 's2',
        trace: 't5',
        price: undefined,
        failed: true,
        budget: POLICY,
        outcome: 'exhausted',
      }),
      /* Session s3: MCP calls only. */
      at(2, '10:00:00', {
        session: 's3',
        kind: 'mcp',
        deployment: 'toolset',
        price: undefined,
        mcpMethod: 'tools/call',
      }),
      /* Calls without a session. */
      at(1, '12:00:00', { session: undefined, trace: 't6', price: 0.03 }),
      at(2, '12:00:00', {
        session: undefined,
        trace: 't7',
        price: undefined,
        failed: true,
      }),
      /* Another caller's session. */
      at(2, '13:00:00', { session: 's9', userHash: 'someone-else' }),
    ];

    it.each<[string, UsageBudgetRequest | undefined]>([
      ['the user', undefined],
      ['a budget named by its policy', POLICY],
      ['a budget whose policy changed, by its instance', { budget: ALICE }],
      [
        'a budget without an assignment, by its instance',
        { budget: SELF_APPLYING },
      ],
    ])('gives equal bodies for %s, for the month', async (_label, budget) => {
      const [log, rollup] = await bothSources(CALLS, budget);

      expect(log.available).toBe(true);
      expect(rollup).toEqual(log);
    });

    it.each(['2026-11-01', '2026-11-02'])(
      'gives equal bodies for the date %s',
      async (date) => {
        const [log, rollup] = await bothSources(CALLS, undefined, { date });

        expect(log.available).toBe(true);
        expect(rollup).toEqual(log);
      },
    );

    it('counts a turn over two days and two budgets once, and lists no session of MCP calls only', async () => {
      const [, rollup] = await bothSources(CALLS);

      expect(rollup).toMatchObject({
        totals: { sessions: 2, turns: 5, requests: 6, spend: 1.1 },
        withoutSession: { requests: 2, spend: 0.03 },
        daily: [
          { date: '2026-11-01', sessions: 1 },
          { date: '2026-11-02', sessions: 2 },
          { date: '2026-11-03', sessions: 0 },
        ],
      });
      expect(rollup.sessions).toEqual([
        expect.objectContaining({
          id: 's2',
          turns: 3,
          requests: 3,
          spend: 0.1,
          promptTokens: 0,
        }),
        expect.objectContaining({
          id: 's1',
          turns: 2,
          requests: 3,
          spend: 1,
          promptTokens: 1000,
          cachedPromptTokens: 400,
          mcpCalls: 1,
        }),
      ]);
    });

    it('narrows a policy budget to its paid calls, its self-applying ones included', async () => {
      const [, rollup] = await bothSources(CALLS, POLICY);

      expect(rollup).toMatchObject({
        totals: { sessions: 2, turns: 2, requests: 2, spend: 0.35 },
        sessions: [
          { id: 's2', requests: 1, mcpCalls: 0 },
          { id: 's1', requests: 1, spend: 0.25, mcpCalls: 1 },
        ],
      });
    });

    describe('where the sources differ on purpose', () => {
      it('widens the times on the rollup by the other calls of a counted row', async () => {
        const calls = [
          at(2, '09:00:00', {
            deployment: 'applications/my-app',
            price: undefined,
          }),
          at(2, '09:00:10', {}),
        ];

        const [log, rollup] = await bothSources(calls);

        expect(log.sessions?.[0].firstRequestAt).toBe(
          '2026-11-02T09:00:10.000Z',
        );
        expect(rollup.sessions?.[0].firstRequestAt).toBe(
          '2026-11-02T09:00:00.000Z',
        );
        expect(rollup.daily?.[1]).toEqual({
          date: '2026-11-02',
          sessions: 1,
          durationMs: 10000,
        });
      });

      it('names a session by the client that started its chain on the rollup', async () => {
        const calls = [
          at(2, '09:00:00', {}),
          at(2, '09:01:00', {
            parent: 'applications/my-app',
            client: 'claudecode',
            chatId: 'conversations/c1',
          }),
        ];

        const [log, rollup] = await bothSources(calls);

        expect(log.sessions?.[0].client).toBe('claudecode');
        expect(rollup.sessions?.[0].client).toBe('chat');
        expect({ ...rollup, sessions: undefined }).toEqual({
          ...log,
          sessions: undefined,
        });
      });

      it('lists on the log only a session of priced Messages calls ingested before they were labelled', async () => {
        const calls = [
          at(2, '09:00:00', {
            kind: '',
            client: 'claudecode',
            sessionSource: 'x-claude-code-session-id',
            price: 0.1,
          }),
        ];

        const [log, rollup] = await bothSources(calls);

        expect(log.sessions?.map((session) => session.id)).toEqual(['s1']);
        expect(rollup.sessions).toEqual([]);
      });

      it("adds such a call's spend on the rollup only when its row has a counted call", async () => {
        const calls = [
          at(2, '09:00:00', { kind: '', price: 0.1, trace: 't1' }),
          at(2, '09:05:00', { trace: 't2' }),
        ];

        const [log, rollup] = await bothSources(calls);

        expect(log.sessions?.[0]).toMatchObject({
          requests: 2,
          turns: 2,
          spend: 0.35,
        });
        expect(rollup.sessions?.[0]).toMatchObject({
          requests: 1,
          turns: 1,
          spend: 0.35,
        });
      });
    });
  });

  describe('on the log', () => {
    it('counts failed and refused model calls as requests and turns, without spend', async () => {
      const result = await sessionsOf('log', [
        call('09:00:00'),
        call('09:05:00', { price: undefined, failed: true }),
        call('09:10:00', {
          price: undefined,
          failed: true,
          budget: { costObject: 'engineering', policy: 'policies/pro' },
          outcome: 'exhausted',
        }),
      ]);

      expect(result).toMatchObject({
        available: true,
        totals: { sessions: 1, turns: 3, requests: 3, spend: 0.25 },
        sessions: [
          {
            id: 's1',
            turns: 3,
            requests: 3,
            spend: 0.25,
            firstRequestAt: '2026-11-02T09:00:00.000Z',
            lastRequestAt: '2026-11-02T09:10:00.000Z',
          },
        ],
      });
    });

    /*
     * An allowlist without a column of the model-call rule narrows the rule:
     * ADAS answers 400 to a query that names a hidden column, so the session
     * figures come only from documents that name none
     * (openspec/changes/archive/2026-12-22-degrade-sessions-without-model-call-columns/design.md, D1).
     */
    it.each<[string, number]>([
      ['event_kind', 2],
      ['success', 2],
      ['deployment', 2],
      ['budget_outcome', 1],
    ])(
      'counts no failed call without a price when the schema hides %s, %i requests in all',
      async (hidden, requests) => {
        analytics.setHandler(
          sessionsAdasWithCalls(
            'log',
            [
              call('09:00:00'),
              call('09:05:00', { price: undefined, failed: true }),
              call('09:10:00', {
                price: undefined,
                failed: true,
                budget: { costObject: 'engineering', policy: 'policies/pro' },
                outcome: 'exhausted',
              }),
            ],
            [hidden],
          ),
        );

        const result = await service().getUsageSessions(TOKEN, MONTH_SPAN);

        expect(result).toMatchObject({
          available: true,
          totals: { sessions: 1, requests, spend: 0.25 },
          sessions: [{ id: 's1', turns: requests, requests, spend: 0.25 }],
        });
      },
    );

    it('counts no row that is not a model call, and lists no session made only of them', async () => {
      const result = await sessionsOf('log', [
        call('09:00:00'),
        call('10:00:00', {
          session: 's2',
          deployment: 'applications/my-app',
          price: undefined,
        }),
        call('10:01:00', {
          session: 's2',
          deployment: 'applications/my-app',
          price: undefined,
          failed: true,
        }),
        call('10:02:00', {
          session: 's2',
          deployment: 'toolset',
          kind: 'mcp',
          mcpMethod: 'tools/call',
          price: undefined,
        }),
        call('10:03:00', {
          session: 's2',
          kind: 'route',
          price: undefined,
        }),
        call('10:04:00', {
          session: 's2',
          kind: 'count_tokens',
          price: undefined,
          failed: true,
        }),
      ]);

      expect(result).toMatchObject({
        available: true,
        totals: { sessions: 1, turns: 1, requests: 1, spend: 0.25 },
        withoutSession: { requests: 0, spend: 0 },
      });
      expect(result.sessions?.map((session) => session.id)).toEqual(['s1']);
    });

    it('adds the tokens of priced calls only, not those a failed call reported', async () => {
      const result = await sessionsOf('log', [
        call('09:00:00', { promptTokens: 1000, cachedTokens: 900 }),
        call('09:05:00', {
          price: undefined,
          failed: true,
          promptTokens: 300,
          cachedTokens: 200,
        }),
        call('09:06:00', {
          kind: 'embedding',
          price: 0.01,
          promptTokens: 5000,
        }),
      ]);

      expect(result.sessions?.[0]).toMatchObject({
        requests: 3,
        promptTokens: 1000,
        cachedPromptTokens: 900,
      });
    });

    it('counts a priced Messages call ingested before ADAS labelled it llm_call', async () => {
      const result = await sessionsOf('log', [
        call('09:00:00', {
          deployment: 'anthropic.claude',
          kind: '',
          client: 'claudecode',
          sessionSource: 'x-claude-code-session-id',
          price: 0.1,
        }),
      ]);

      expect(result).toMatchObject({
        available: true,
        sessions: [{ id: 's1', requests: 1, turns: 1, spend: 0.1 }],
      });
    });

    it('counts every row a budget paid for, failed ones included', async () => {
      const budget = { costObject: 'engineering', policy: 'policies/pro' };
      const paid = { budget, outcome: 'paid' as const };
      const result = await sessionsOf(
        'log',
        [
          call('09:00:00', paid),
          call('09:05:00', { ...paid, price: undefined, failed: true }),
          call('09:10:00'),
        ],
        budget,
      );

      expect(result).toMatchObject({
        available: true,
        totals: { sessions: 1, turns: 2, requests: 2, spend: 0.25 },
      });
    });
  });

  describe('walking the window', () => {
    /* Prices exact in binary, so a sum is the same number on both sources. */
    const PRICES = [0, 0.25, 0.5, 0.125, 0.0625];
    const SESSION_COUNT = 250;

    /*
     * 250 sessions of November 2026 before NOW: pairs share their last call
     * time and their call count, so keys tie across page boundaries, and every
     * eleventh session has only a failed, unpriced call. Ids are scrambled so
     * no sort follows them.
     */
    const idOf = (index: number) =>
      `s-${String((index * 37) % SESSION_COUNT).padStart(3, '0')}`;
    const callsOf = (index: number): UsageCall[] => {
      const pair = Math.floor(index / 2);
      const day = 1 + (pair % 3);
      const minute = (pair * 13) % (9 * 60);
      const count = 1 + (pair % 3);
      const isFailed = index % 11 === 0;
      return Array.from({ length: count }, (_value, call) => {
        const instant = new Date(
          Date.UTC(2026, 10, day, 0, minute, call),
        ).toISOString();
        return {
          time: instant,
          deployment: 'gpt-4o',
          session: idOf(index),
          sessionSource: 'chat_id',
          trace: `${idOf(index)}-t${call}`,
          ...(isFailed
            ? { failed: true }
            : { price: PRICES[index % PRICES.length] }),
        };
      });
    };
    const WALK_CALLS = Array.from({ length: SESSION_COUNT }, (_value, index) =>
      callsOf(index),
    ).flat();

    /* The order every walk must give, computed from the calls themselves. */
    const expectedIds = (sort: UsageSessionsSort): string[] => {
      const sessions = new Map<
        string,
        { latest: string; spend: number; requests: number }
      >();
      for (const { session, time, price } of WALK_CALLS) {
        const id = session ?? '';
        const entry = sessions.get(id) ?? { latest: '', spend: 0, requests: 0 };
        sessions.set(id, {
          latest: time > entry.latest ? time : entry.latest,
          spend: entry.spend + (price ?? 0),
          requests: entry.requests + 1,
        });
      }
      const keyOf = (id: string): string | number => {
        const entry = sessions.get(id);
        if (!entry) throw new Error(`No session ${id}`);
        if (sort.startsWith('latest')) return entry.latest;
        return sort.startsWith('spend') ? entry.spend : entry.requests;
      };
      const isDescending = sort.endsWith('_desc');
      return [...sessions.keys()].sort((a, b) => {
        const [left, right] = [keyOf(a), keyOf(b)];
        if (left !== right) {
          const ascending = left < right ? -1 : 1;
          return isDescending ? -ascending : ascending;
        }
        return a < b ? -1 : 1;
      });
    };

    /* Follows nextCursor from a first page until a page has none. */
    const walk = async (
      source: 'rollup' | 'log',
      sort: UsageSessionsSort,
      limits: readonly number[],
      between?: (pageIndex: number) => void,
      hiddenLogColumns: readonly string[] = [],
    ): Promise<string[][]> => {
      analytics.setHandler(
        sessionsAdasWithCalls(source, WALK_CALLS, hiddenLogColumns),
      );
      const pages: string[][] = [];
      let cursor: UsageSessionsCursor | undefined;
      do {
        const limit = limits[Math.min(pages.length, limits.length - 1)];
        const result = await service().getUsageSessions(
          TOKEN,
          MONTH_SPAN,
          undefined,
          { sort, limit, cursor },
        );
        if (!result.available) throw new Error('A page was unavailable');
        pages.push((result.sessions ?? []).map((session) => session.id));
        cursor = decodeSessionsCursor(result.nextCursor);
        between?.(pages.length);
      } while (cursor && pages.length < 20);
      return pages;
    };

    const SORTS = Object.values(UsageSessionsSort);

    /*
     * A log schema without `success` narrows the rule on every page: ADAS
     * answers 400 to any page that names it, and the sessions of failed calls
     * only are not listed
     * (openspec/changes/archive/2026-12-22-degrade-sessions-without-model-call-columns/design.md, D3).
     */
    it.each(SORTS)(
      'walks the log without success, listing every session with a priced call once and in order, for %s',
      async (sort) => {
        const failedOnly = new Set(
          WALK_CALLS.filter((call) => call.failed).map((call) => call.session),
        );

        const pages = await walk('log', sort, [100], undefined, ['success']);

        expect(pages.length).toBeGreaterThan(1);
        expect(pages.flat()).toEqual(
          expectedIds(sort).filter((id) => !failedOnly.has(id)),
        );
      },
    );

    it('has keys that tie across page boundaries and a session of failed calls only', () => {
      const order = expectedIds(UsageSessionsSort.RequestsDesc);
      expect(new Set(order).size).toBe(SESSION_COUNT);
      expect(WALK_CALLS.filter((call) => call.failed).length).toBeGreaterThan(
        0,
      );
    });

    describe.each(['log', 'rollup'] as const)('on the %s', (source) => {
      it.each(SORTS)(
        'lists every session exactly once and in order, in pages of 100, 100 and 50, for %s',
        async (sort) => {
          const pages = await walk(source, sort, [100]);

          expect(pages.map((page) => page.length)).toEqual([100, 100, 50]);
          expect(pages.flat()).toEqual(expectedIds(sort));
        },
      );

      it('lists every session exactly once when the page size changes during a walk', async () => {
        const pages = await walk(
          source,
          UsageSessionsSort.SpendDesc,
          [37, 200],
        );

        expect(pages.map((page) => page.length)).toEqual([37, 200, 13]);
        expect(pages.flat()).toEqual(expectedIds(UsageSessionsSort.SpendDesc));
      });
    });

    it.each(SORTS)(
      'gives the same pages on both sources for %s',
      async (sort) => {
        expect(await walk('log', sort, [100])).toEqual(
          await walk('rollup', sort, [100]),
        );
      },
    );

    it.each(['log', 'rollup'] as const)(
      'lists every session once on the %s when tied ids order differently in UTF-8 and UTF-16',
      async (source) => {
        /* Four sessions with one last call and one request each: every key ties. */
        const ids = ['c/\u{1F4C1}', 'c/\uFB01', 'c/\u{1F4C2}', 'c/\uFB02'];
        const calls: UsageCall[] = ids.map((id) => ({
          time: '2026-11-02T09:00:00.000Z',
          deployment: 'gpt-4o',
          price: 0.25,
          session: id,
          sessionSource: 'chat_id',
          trace: `${id}-t`,
        }));
        analytics.setHandler(sessionsAdasWithCalls(source, calls));
        const listed: string[] = [];
        let cursor: UsageSessionsCursor | undefined;
        do {
          const result = await service().getUsageSessions(
            TOKEN,
            MONTH_SPAN,
            undefined,
            { sort: UsageSessionsSort.RequestsDesc, limit: 1, cursor },
          );
          listed.push(...(result.sessions ?? []).map((session) => session.id));
          cursor = decodeSessionsCursor(result.nextCursor);
        } while (cursor && listed.length < 10);

        expect(listed).toEqual(
          [...ids].sort((a, b) =>
            Buffer.compare(Buffer.from(a), Buffer.from(b)),
          ),
        );
      },
    );

    describe('while calls arrive', () => {
      it('never lists a session twice in a descending walk on the rollup, and skips one that moved in front', async () => {
        const order = expectedIds(UsageSessionsSort.LatestDesc);
        const moved = order[230];
        const pages = await walk(
          'rollup',
          UsageSessionsSort.LatestDesc,
          [100],
          (pageIndex) => {
            if (pageIndex !== 1) return;
            analytics.setHandler(
              sessionsAdasWithCalls('rollup', [
                ...WALK_CALLS,
                {
                  time: '2026-11-03T09:59:00.000Z',
                  deployment: 'gpt-4o',
                  session: moved,
                  sessionSource: 'chat_id',
                  trace: 'late',
                  price: 0.25,
                },
              ]),
            );
          },
        );
        const listed = pages.flat();

        expect(new Set(listed).size).toBe(listed.length);
        expect(listed).not.toContain(moved);
        expect(listed).toHaveLength(SESSION_COUNT - 1);

        const fresh = await service().getUsageSessions(
          TOKEN,
          MONTH_SPAN,
          undefined,
          { sort: UsageSessionsSort.LatestDesc },
        );
        expect(fresh.sessions?.[0].id).toBe(moved);
      });

      it.each([
        [UsageSessionsSort.LatestAsc, true],
        [UsageSessionsSort.SpendAsc, true],
        [UsageSessionsSort.RequestsDesc, false],
      ])(
        "stays available on the rollup in %s when a session gets a call after the first page's end",
        async (sort, isListed) => {
          const order = expectedIds(sort);
          const moved = order[150];
          const pages = await walk('rollup', sort, [100], (pageIndex) => {
            if (pageIndex !== 1) return;
            vi.setSystemTime(new Date(NOW.getTime() + 5 * 60 * 1000));
            analytics.setHandler(
              sessionsAdasWithCalls('rollup', [
                ...WALK_CALLS,
                {
                  time: new Date(NOW.getTime() + 60 * 1000).toISOString(),
                  deployment: 'gpt-4o',
                  session: moved,
                  sessionSource: 'chat_id',
                  trace: 'after-the-first-page',
                  price: 1,
                },
              ]),
            );
          });
          const listed = pages.flat();

          expect(new Set(listed).size).toBe(listed.length);
          expect(listed.includes(moved)).toBe(isListed);
          expect(listed).toHaveLength(SESSION_COUNT - (isListed ? 0 : 1));
          /* Its key grew, so an ascending walk lists it later than it stood. */
          if (isListed) expect(listed.indexOf(moved)).toBeGreaterThan(150);
        },
      );

      it("counts on the log only the rows before the first page's end", async () => {
        const order = expectedIds(UsageSessionsSort.RequestsDesc);
        const [listed, unlisted] = [order[0], order[240]];
        const later = (session: string, call: number): UsageCall => ({
          time: new Date(NOW.getTime() + call * 1000).toISOString(),
          deployment: 'gpt-4o',
          session,
          sessionSource: 'chat_id',
          trace: `${session}-later-${call}`,
          price: 0.25,
        });
        const pages = await walk(
          'log',
          UsageSessionsSort.RequestsDesc,
          [100],
          (pageIndex) => {
            if (pageIndex !== 1) return;
            vi.setSystemTime(new Date(NOW.getTime() + 5 * 60 * 1000));
            analytics.setHandler(
              sessionsAdasWithCalls('log', [
                ...WALK_CALLS,
                ...[1, 2, 3, 4, 5].flatMap((call) => [
                  later(listed, call),
                  later(unlisted, call),
                ]),
              ]),
            );
          },
        );

        expect(pages.flat()).toEqual(order);
      });
    });
  });
});
