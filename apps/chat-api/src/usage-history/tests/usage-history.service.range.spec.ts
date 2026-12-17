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
import type { UserUsageHistoryResponseDto } from '../dto/user-usage-history-response.dto';
import {
  OWN_ROWS_PREDICATE,
  type UsageBudgetRequest,
  type UsageQuery,
} from '../queries/usage-history.queries';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import type { UsageHistorySpan } from '../types/usage-history-span';
import { UsageHistoryService } from '../usage-history.service';
import {
  adasWithCalls,
  BUDGET,
  BUDGET_INSTANCE,
  executedEntities,
  NOW,
  TOKEN,
  type UsageCall,
} from './usage-history-service.fixtures';

/* The seven dates that end on the date of NOW, and a range that ended before it. */
const LAST_SEVEN = { from: '2026-10-28', to: '2026-11-03' };
const PAST = { from: '2026-10-10', to: '2026-10-12' };

describe('UsageHistoryService', () => {
  let analytics: FakeAnalyticsServer;
  let analyticsCalls: ReturnType<typeof trackAnalyticsCalls>;
  let service: UsageHistoryService;
  let logs: ReturnType<typeof vi.spyOn>[];

  const history = (
    span: UsageHistorySpan,
    budget?: UsageBudgetRequest,
  ): Promise<UserUsageHistoryResponseDto> =>
    service.getUsageHistory(TOKEN, span, budget);

  const executedQueries = (): UsageQuery[] =>
    analytics.requests
      .filter((request) => request.path === '/v1/queries/execute')
      .map((request) => request.body as UsageQuery);

  const logged = (): string =>
    JSON.stringify(logs.flatMap((spy) => spy.mock.calls));

  beforeEach(async () => {
    analyticsCalls = trackAnalyticsCalls();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    analytics = await startFakeAnalytics();
    vi.stubEnv('ANALYTICS_URL', analytics.url);
    vi.stubEnv('ANALYTICS_TIMEOUT_MS', undefined);
    const config = new ConfigService<EnvironmentVariables>({
      ANALYTICS_TIMEOUT_MS: 1000,
    });
    service = new UsageHistoryService(
      new DialAnalyticsClientService(config),
      config,
    );
    logs = (['log', 'debug', 'warn', 'error', 'verbose'] as const).map(
      (level) =>
        vi.spyOn(Logger.prototype, level).mockImplementation(() => undefined),
    );
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await analyticsCalls.settled();
    await analytics.close();
    vi.restoreAllMocks();
  });

  describe('date range', () => {
    const call = (time: string, more: Partial<UsageCall> = {}): UsageCall => ({
      time,
      deployment: 'gpt-4o',
      price: 0.25,
      promptTokens: 100,
      ...more,
    });

    describe.each([
      ['rollup', 'user_usage_hourly'],
      ['log', 'dial_usage_log'],
    ] as const)('read from the %s', (source, entity) => {
      const hold = (...calls: UsageCall[]) =>
        analytics.setHandler(adasWithCalls(source, calls));

      it('counts the calls from the first midnight to the one after the last date', async () => {
        hold(
          call('2026-10-09T23:59:59.999Z', { price: 10 }),
          call('2026-10-10T00:00:00.000Z', { price: 0.5 }),
          call('2026-10-12T23:59:59.999Z', { price: 0.25 }),
          call('2026-10-13T00:00:00.000Z', { price: 20 }),
        );

        const body = await history(PAST);

        expect(body).toMatchObject({
          available: true,
          totals: { spend: 0.75, requests: 2 },
          tokens: { prompt: 200 },
          byModel: [{ deployment: 'gpt-4o', spend: 0.75, requests: 2 }],
          byClient: [{ client: 'chat', spend: 0.75, requests: 2 }],
        });
        expect(body.period).toEqual({
          kind: 'range',
          from: '2026-10-10T00:00:00.000Z',
          to: '2026-10-13T00:00:00.000Z',
        });
        expect(body.daily).toEqual([
          {
            date: '2026-10-10',
            spend: 0.5,
            requests: 1,
            byModel: { 'gpt-4o': 0.5 },
            byClient: { chat: 0.5 },
          },
          {
            date: '2026-10-11',
            spend: 0,
            requests: 0,
            byModel: {},
            byClient: {},
          },
          {
            date: '2026-10-12',
            spend: 0.25,
            requests: 1,
            byModel: { 'gpt-4o': 0.25 },
            byClient: { chat: 0.25 },
          },
        ]);
        expect(new Set(executedEntities(analytics))).toEqual(new Set([entity]));
      });

      it('lists the last seven dates across a month end, up to the request time', async () => {
        hold(
          call('2026-10-27T12:00:00.000Z'),
          call('2026-10-28T12:00:00.000Z'),
          call('2026-10-31T12:00:00.000Z', { deployment: 'my-app' }),
          call('2026-11-03T09:00:00.000Z'),
        );

        const body = await history(LAST_SEVEN);

        expect(body.period).toEqual({
          kind: 'range',
          from: '2026-10-28T00:00:00.000Z',
          to: NOW.toISOString(),
        });
        expect(
          body.daily?.map(({ date, requests }) => [date, requests]),
        ).toEqual([
          ['2026-10-28', 1],
          ['2026-10-29', 0],
          ['2026-10-30', 0],
          ['2026-10-31', 1],
          ['2026-11-01', 0],
          ['2026-11-02', 0],
          ['2026-11-03', 1],
        ]);
        expect(body.totals).toEqual({ spend: 0.75, requests: 3 });
      });

      it('equals the today history when both ends are the current date', async () => {
        hold(
          call('2026-11-02T23:00:00.000Z'),
          call('2026-11-03T08:00:00.000Z'),
        );

        const { period: range, ...figures } = await history({
          from: '2026-11-03',
          to: '2026-11-03',
        });
        const { period: today, ...expected } = await history(
          UsageHistoryPeriod.Today,
        );

        expect(figures).toEqual(expected);
        expect(range).toEqual({
          kind: 'range',
          from: today?.from,
          to: today?.to,
        });
        expect(today).toEqual({
          name: 'today',
          from: '2026-11-03T00:00:00.000Z',
          to: NOW.toISOString(),
        });
      });

      it.each<[string, UsageBudgetRequest, number]>([
        ['its cost object and policy', BUDGET, 3],
        ['its instance id', BUDGET_INSTANCE, 2],
      ])(
        'narrows the range to a budget named by %s',
        async (_label, budget, requests) => {
          const paid = { budget: BUDGET, outcome: 'paid' as const };
          const assignment = BUDGET_INSTANCE.budget;
          hold(
            call('2026-10-27T12:00:00.000Z', { ...paid, assignment }),
            call('2026-10-29T12:00:00.000Z', { ...paid, assignment }),
            call('2026-11-02T12:00:00.000Z', { ...paid, assignment }),
            call('2026-11-02T13:00:00.000Z', {
              ...paid,
              assignment: 'engineering/bob',
            }),
            call('2026-11-02T14:00:00.000Z'),
          );

          const body = await history(LAST_SEVEN, budget);

          expect(body).toMatchObject({
            available: true,
            period: { kind: 'range' },
            budget: { ...budget, breakdown: 'model' },
            totals: { spend: requests * 0.25, requests },
          });
        },
      );

      it('sends every query with the bounds of the range and then the own rows', async () => {
        hold(call('2026-10-11T12:00:00.000Z'));

        await history(PAST);

        const timestamp = (iso: string) => ({
          type: 'value',
          value_type: 'timestamp',
          value: String(Date.parse(iso)),
        });
        const queries = executedQueries();
        expect(queries.length).toBeGreaterThan(0);
        for (const { filter } of queries) {
          expect(filter.args.slice(0, 3)).toMatchObject([
            { op: 'ge', args: [{}, timestamp('2026-10-10T00:00:00.000Z')] },
            { op: 'lt', args: [{}, timestamp('2026-10-13T00:00:00.000Z')] },
            OWN_ROWS_PREDICATE,
          ]);
        }
      });

      it('cuts no per-day page of the longest range, with more names than it lists', async () => {
        const days = 31;
        const names = 12;
        vi.setSystemTime(new Date('2026-12-03T10:00:00.000Z'));
        hold(
          ...Array.from({ length: days * names }, (_value, index) => {
            const name = index % names;
            const day = Math.floor(index / names);
            return call(
              new Date(Date.UTC(2026, 10, 1 + day, 12)).toISOString(),
              {
                deployment: `model-${name}`,
                client: `client-${name}`,
                /* The two cheapest of each day fold into `other`: 1 + 2. */
                price: name + 1,
              },
            );
          }),
        );

        const body = await history({ from: '2026-11-01', to: '2026-12-01' });

        expect(body.totals).toEqual({
          spend: days * 78,
          requests: days * names,
        });
        expect(body.daily).toHaveLength(days);
        for (const day of body.daily ?? []) {
          expect(day).toMatchObject({ spend: 78, requests: names });
          expect(Object.keys(day.byModel)).toHaveLength(11);
          expect(day.byModel['other']).toBe(3);
          expect(Object.keys(day.byClient ?? {})).toHaveLength(11);
          expect(day.byClient?.['other']).toBe(3);
        }
      });

      it('makes as many calls as a month does for the same usage', async () => {
        hold(call('2026-11-02T12:00:00.000Z'));

        await history(UsageHistoryPeriod.Month);
        const paths = analytics.requests.map(({ path }) => path).sort();
        await history(LAST_SEVEN);

        expect(
          analytics.requests
            .slice(paths.length)
            .map(({ path }) => path)
            .sort(),
        ).toEqual(paths);
      });

      it('reports the latest request only where the source keeps request times', async () => {
        hold(
          call('2026-10-10T08:00:00.000Z'),
          call('2026-10-12T21:15:30.500Z'),
          call('2026-11-02T12:00:00.000Z'),
        );

        expect((await history(PAST)).latestRequestAt).toBe(
          source === 'log' ? '2026-10-12T21:15:30.500Z' : undefined,
        );
      });

      it('names both dates, and never the token, when a query fails', async () => {
        const answer = adasWithCalls(source, []);
        analytics.setHandler((request) =>
          request.path === '/v1/queries/execute'
            ? { status: 502 }
            : answer(request),
        );

        await expect(history(LAST_SEVEN)).resolves.toEqual({
          available: false,
          reason: 'unavailable',
        });

        const errors = vi.mocked(Logger.prototype.error).mock.calls;
        expect(errors).toHaveLength(1);
        expect(String(errors[0][0])).toContain(
          'Usage history (2026-10-28..2026-11-03) unavailable',
        );
        expect(String(errors[0][0])).toContain('502');
        expect(logged()).not.toContain(TOKEN);
      });
    });
  });
});
