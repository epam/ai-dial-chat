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
import { UsageHistoryService } from '../usage-history.service';
import { UsageTotalsService } from '../usage-totals.service';
import {
  adasWithCalls,
  BUDGET,
  executedEntities,
  NOW,
  TOKEN,
  type UsageCall,
} from './usage-history-service.fixtures';

/*
 * Which calls count as requests, read through the real services from the same
 * calls held as log rows and as rollup rows
 * (openspec/changes/archive/2026-12-16-count-failed-usage-requests/design.md, D1, D2, D6).
 */
describe.each([
  ['rollup', 'user_usage_hourly'],
  ['log', 'dial_usage_log'],
] as const)('request counts read from the %s', (source, entity) => {
  let analytics: FakeAnalyticsServer;
  let analyticsCalls: ReturnType<typeof trackAnalyticsCalls>;

  const hold = (calls: readonly UsageCall[]) =>
    analytics.setHandler(adasWithCalls(source, calls));

  const services = () => {
    const config = new ConfigService<EnvironmentVariables>({
      ANALYTICS_TIMEOUT_MS: 1000,
    });
    const client = new DialAnalyticsClientService(config);
    return {
      history: new UsageHistoryService(client, config),
      totals: new UsageTotalsService(client),
    };
  };

  const budgetHistory = (budget: UsageBudgetRequest = BUDGET) =>
    services().history.getUsageHistory(TOKEN, UsageHistoryPeriod.Month, budget);
  const history = () =>
    services().history.getUsageHistory(TOKEN, UsageHistoryPeriod.Month);
  const totals = () =>
    services().totals.getUsageTotals(TOKEN, UsageHistoryPeriod.Month);

  /* A `gpt-4o` call BUDGET paid for, priced unless told otherwise. */
  const paid = (time: string, call: Partial<UsageCall> = {}): UsageCall => ({
    time,
    deployment: 'gpt-4o',
    budget: BUDGET,
    outcome: 'paid',
    price: 0.25,
    promptTokens: 1200,
    ...call,
  });
  /*
   * The same call after the budget check passed and the upstream failed. It
   * reports tokens, as a Messages stream that broke half way does.
   */
  const failed = (time: string, call: Partial<UsageCall> = {}): UsageCall =>
    paid(time, { price: undefined, promptTokens: 900, ...call });

  beforeEach(async () => {
    analyticsCalls = trackAnalyticsCalls();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    analytics = await startFakeAnalytics(adasWithCalls(source, []));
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

  describe('budget histories and totals', () => {
    it('counts the priced calls of the caller that the budget paid for', async () => {
      hold([
        paid('2026-11-02T10:15:00.000Z'),
        paid('2026-11-02T12:40:00.000Z', { price: 0.5 }),
        paid('2026-11-02T12:41:00.000Z', { userHash: 'someone-else' }),
        paid('2026-11-02T12:42:00.000Z', {
          budget: { costObject: 'research', policy: 'policies/company/pro' },
        }),
      ]);

      await expect(budgetHistory()).resolves.toMatchObject({
        available: true,
        totals: { spend: 0.75, requests: 2 },
        tokens: { prompt: 2400 },
        byModel: [{ deployment: 'gpt-4o', spend: 0.75, requests: 2 }],
      });
      await expect(totals()).resolves.toMatchObject({
        available: true,
        current: { spend: 1, requests: 3 },
        previous: { spend: 0, requests: 0 },
      });
      expect(new Set(executedEntities(analytics))).toEqual(new Set([entity]));
    });

    it('counts a paid call that failed, without spend or tokens', async () => {
      hold([
        paid('2026-11-02T10:15:00.000Z'),
        failed('2026-11-02T12:40:00.000Z'),
        paid('2026-10-02T10:15:00.000Z', { price: 0.1 }),
        failed('2026-10-02T12:40:00.000Z'),
      ]);

      const body = await budgetHistory();

      expect(body).toMatchObject({
        available: true,
        totals: { spend: 0.25, requests: 2 },
        tokens: { prompt: 1200, cached: 0, cacheCreation: 0 },
        byModel: [{ deployment: 'gpt-4o', spend: 0.25, requests: 2 }],
        byClient: [{ client: 'chat', spend: 0.25, requests: 2 }],
      });
      expect(body.daily?.[1]).toEqual({
        date: '2026-11-02',
        spend: 0.25,
        requests: 2,
        byModel: { 'gpt-4o': 0.25 },
        byClient: { chat: 0.25 },
      });
      await expect(totals()).resolves.toMatchObject({
        available: true,
        current: { spend: 0.25, requests: 2 },
        previous: { spend: 0.1, requests: 2 },
      });
    });

    it.each(['exhausted', 'no_budget'] as const)(
      'leaves out a call refused with %s',
      async (outcome) => {
        hold([
          paid('2026-11-02T10:15:00.000Z'),
          failed('2026-11-02T10:20:00.000Z', {
            deployment: 'claude',
            client: 'dialcli',
            outcome,
          }),
        ]);

        await expect(budgetHistory()).resolves.toMatchObject({
          totals: { spend: 0.25, requests: 1 },
          byModel: [{ deployment: 'gpt-4o', requests: 1 }],
          byClient: [{ client: 'chat', requests: 1 }],
        });
        await expect(totals()).resolves.toMatchObject({
          current: { spend: 0.25, requests: 1 },
        });
      },
    );

    it.each([
      ['the same hour as', '2026-11-02T10:50:00.000Z'],
      ['another hour than', '2026-11-02T12:40:00.000Z'],
    ])(
      'counts a failed call made in %s a priced one the same',
      async (_label, time) => {
        hold([paid('2026-11-02T10:15:00.000Z'), failed(time)]);

        await expect(budgetHistory()).resolves.toMatchObject({
          totals: { spend: 0.25, requests: 2 },
        });
        await expect(totals()).resolves.toMatchObject({
          current: { spend: 0.25, requests: 2 },
        });
      },
    );

    it('adds the tokens of a failed call only where it shares a rollup row with a priced one', async () => {
      hold([
        paid('2026-11-02T10:15:00.000Z'),
        failed('2026-11-02T10:50:00.000Z'),
        failed('2026-11-02T12:40:00.000Z'),
      ]);

      await expect(budgetHistory()).resolves.toMatchObject({
        totals: { spend: 0.25, requests: 3 },
        tokens: { prompt: source === 'rollup' ? 2100 : 1200 },
      });
    });

    it('answers zeros, not unavailable, when no budget paid for a call', async () => {
      hold([failed('2026-11-02T10:15:00.000Z', { outcome: 'no_budget' })]);

      await expect(totals()).resolves.toMatchObject({
        available: true,
        current: { spend: 0, requests: 0 },
        previous: { spend: 0, requests: 0 },
      });
    });

    it('lists a model, a client and a day with only failed calls, without spend', async () => {
      hold([
        paid('2026-11-02T10:15:00.000Z'),
        failed('2026-11-03T08:00:00.000Z', {
          deployment: 'claude',
          client: 'dialcli',
        }),
        failed('2026-11-03T09:00:00.000Z', {
          deployment: 'claude',
          client: 'dialcli',
        }),
      ]);

      const body = await budgetHistory();

      expect(body).toMatchObject({
        totals: { spend: 0.25, requests: 3 },
        byModel: [
          { deployment: 'gpt-4o', spend: 0.25, requests: 1 },
          { deployment: 'claude', spend: 0, requests: 2 },
        ],
        byClient: [
          { client: 'chat', spend: 0.25, requests: 1 },
          { client: 'dialcli', spend: 0, requests: 2 },
        ],
      });
      expect(body.daily?.[2]).toEqual({
        date: '2026-11-03',
        spend: 0,
        requests: 2,
        byModel: { claude: 0 },
        byClient: { dialcli: 0 },
      });
    });

    it('counts failed calls under their root, its models and the rows without a root', async () => {
      vi.stubEnv('ANALYTICS_BUDGET_BREAKDOWN', 'root_nested');
      hold([
        paid('2026-11-02T10:15:00.000Z', { root: 'pro-tier' }),
        failed('2026-11-02T10:16:00.000Z', {
          root: 'pro-tier',
          deployment: 'gpt-4o-mini',
        }),
        failed('2026-11-02T11:00:00.000Z', { root: null }),
      ]);

      const body = await budgetHistory();

      expect(body.byModel).toEqual([
        {
          deployment: 'pro-tier',
          spend: 0.25,
          requests: 2,
          servedBy: [
            { deployment: 'gpt-4o', spend: 0.25, requests: 1 },
            { deployment: 'gpt-4o-mini', spend: 0, requests: 1 },
          ],
        },
        { deployment: 'unattributed', spend: 0, requests: 1 },
      ]);
    });
  });

  /* openspec/changes/archive/2026-12-16-narrow-usage-by-budget-instance/design.md (D2) */
  describe('one budget instance', () => {
    const ALICE = 'engineering/alice';
    const PERSONAL = 'engineering/personal';
    const policyOf = (policy: string) => ({
      costObject: 'engineering',
      policy,
    });

    it('keeps the calls an assignment paid for before its policy changed', async () => {
      hold([
        paid('2026-11-02T10:15:00.000Z', { assignment: ALICE }),
        paid('2026-11-03T09:40:00.000Z', {
          assignment: ALICE,
          budget: policyOf('policies/company/max'),
          price: 0.5,
        }),
      ]);

      const result = await budgetHistory({ budget: ALICE });

      expect(result).toMatchObject({
        available: true,
        budget: { budget: ALICE, breakdown: 'model' },
        totals: { spend: 0.75, requests: 2 },
        tokens: { prompt: 2400 },
      });
      expect(result.daily?.map((day) => day.spend)).toEqual([0, 0.25, 0.5]);
      await expect(
        budgetHistory(policyOf('policies/company/max')),
      ).resolves.toMatchObject({ totals: { spend: 0.5, requests: 1 } });
      expect(new Set(executedEntities(analytics))).toEqual(new Set([entity]));
    });

    it('finds a self-applying policy by its path', async () => {
      hold([
        paid('2026-11-02T10:15:00.000Z', { budget: policyOf(PERSONAL) }),
        paid('2026-11-02T10:16:00.000Z', { assignment: ALICE, price: 1 }),
      ]);

      await expect(budgetHistory({ budget: PERSONAL })).resolves.toMatchObject({
        available: true,
        totals: { spend: 0.25, requests: 1 },
      });
    });

    it('keeps two assignments of one policy apart', async () => {
      hold([
        paid('2026-11-02T10:15:00.000Z', { assignment: ALICE }),
        paid('2026-11-02T10:16:00.000Z', {
          assignment: 'engineering/alice-extra',
          price: 0.5,
        }),
      ]);

      await expect(budgetHistory({ budget: ALICE })).resolves.toMatchObject({
        totals: { spend: 0.25, requests: 1 },
      });
      await expect(budgetHistory()).resolves.toMatchObject({
        totals: { spend: 0.75, requests: 2 },
      });
    });

    it('answers zeros for the path of a policy whose calls an assignment paid for', async () => {
      hold([
        paid('2026-11-02T10:15:00.000Z', {
          assignment: ALICE,
          budget: policyOf('engineering/pro'),
        }),
      ]);

      await expect(
        budgetHistory({ budget: 'engineering/pro' }),
      ).resolves.toMatchObject({
        available: true,
        totals: { spend: 0, requests: 0 },
        byModel: [],
      });
    });

    it('leaves out other budgets of the cost object, refused calls and calls without a budget', async () => {
      hold([
        paid('2026-11-02T10:15:00.000Z', { assignment: ALICE }),
        paid('2026-11-02T10:16:00.000Z', { budget: policyOf(PERSONAL) }),
        paid('2026-11-02T10:17:00.000Z', {
          assignment: ALICE,
          outcome: 'exhausted',
          price: undefined,
        }),
        paid('2026-11-02T10:18:00.000Z', {
          budget: undefined,
          outcome: undefined,
        }),
        paid('2026-11-02T10:19:00.000Z', {
          assignment: ALICE,
          userHash: 'someone-else',
        }),
      ]);

      await expect(budgetHistory({ budget: ALICE })).resolves.toMatchObject({
        totals: { spend: 0.25, requests: 1 },
      });
    });

    it('counts a paid call that failed, without spend', async () => {
      hold([
        paid('2026-11-02T10:15:00.000Z', { assignment: ALICE }),
        failed('2026-11-02T11:15:00.000Z', { assignment: ALICE }),
      ]);

      await expect(budgetHistory({ budget: ALICE })).resolves.toMatchObject({
        totals: { spend: 0.25, requests: 2 },
      });
    });
  });

  describe('the whole history', () => {
    const REQUEST: UsageCall = {
      time: '2026-11-02T10:15:00.000Z',
      deployment: 'gpt-4o',
      price: 0.1,
    };

    it('counts failed, refused and unpriced root calls as requests without spend', async () => {
      hold([
        REQUEST,
        failed('2026-11-02T10:20:00.000Z'),
        failed('2026-11-02T10:30:00.000Z', { outcome: 'exhausted' }),
        failed('2026-11-02T10:40:00.000Z', { outcome: 'no_budget' }),
        {
          time: '2026-11-02T11:00:00.000Z',
          deployment: 'free-model',
        },
      ]);

      const body = await history();

      expect(body).toMatchObject({
        available: true,
        totals: { spend: 0.1, requests: 5 },
        byModel: [
          { deployment: 'gpt-4o', spend: 0.1, requests: 4 },
          { deployment: 'free-model', spend: 0, requests: 1 },
        ],
        byClient: [{ client: 'chat', spend: 0.1, requests: 5 }],
      });
      expect(body.daily?.[1]).toEqual({
        date: '2026-11-02',
        spend: 0.1,
        requests: 5,
        byModel: { 'gpt-4o': 0.1, 'free-model': 0 },
        byClient: { chat: 0.1 },
      });
    });

    it('stays available and leaves out a request that reached no deployment', async () => {
      hold([
        REQUEST,
        { time: '2026-11-02T10:20:00.000Z', deployment: '', root: null },
      ]);

      await expect(history()).resolves.toMatchObject({
        available: true,
        totals: { spend: 0.1, requests: 1 },
        byModel: [{ deployment: 'gpt-4o', spend: 0.1, requests: 1 }],
      });
    });

    it('counts an MCP request to a toolset', async () => {
      hold([
        {
          time: '2026-11-02T10:15:00.000Z',
          deployment: 'my-tools',
          kind: 'mcp',
        },
      ]);

      await expect(history()).resolves.toMatchObject({
        totals: { spend: 0, requests: 1 },
        byModel: [{ deployment: 'my-tools', spend: 0, requests: 1 }],
      });
    });

    it('counts a chain once and each of its paid calls in its budget', async () => {
      const nested = { parent: 'my-app', root: 'my-app' };
      hold([
        {
          time: '2026-11-02T10:00:00.000Z',
          deployment: 'my-app',
          totalPrice: 0.25,
        },
        paid('2026-11-02T10:00:01.000Z', nested),
        failed('2026-11-02T10:00:02.000Z', nested),
        paid('2026-11-02T12:00:00.000Z'),
        failed('2026-11-02T13:00:00.000Z'),
        failed('2026-11-02T14:00:00.000Z', { outcome: 'no_budget' }),
      ]);

      const [whole, budget, paidTotals] = [
        await history(),
        await budgetHistory(),
        await totals(),
      ];

      expect(whole.totals).toEqual({ spend: 0.5, requests: 4 });
      expect(whole.daily?.[1].requests).toBe(4);
      expect(budget.totals).toEqual({ spend: 0.5, requests: 4 });
      expect(budget.daily?.[1].requests).toBe(4);
      expect(paidTotals.current).toMatchObject({ spend: 0.5, requests: 4 });
    });

    it('takes latestRequestAt from the latest request, failed or not, where the source has request times', async () => {
      hold([REQUEST, failed('2026-11-03T09:58:00.000Z')]);

      const body = await history();

      expect(body.latestRequestAt).toBe(
        source === 'log' ? '2026-11-03T09:58:00.000Z' : undefined,
      );
    });
  });
});
