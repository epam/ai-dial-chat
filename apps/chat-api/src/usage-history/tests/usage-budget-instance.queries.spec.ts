import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import {
  buildClientSplitQuery,
  buildDailyClientSplitQuery,
  buildDailyTopModelsQuery,
  buildDailyTotalsQuery,
  buildDailyUnattributedQuery,
  buildModelRankingQuery,
  buildServedByQuery,
  buildSessionDailyQuery,
  buildSessionDayBoundsQuery,
  buildSessionPageQuery,
  buildSessionTotalsQuery,
  buildTokenTotalsQuery,
  HOURLY_SOURCE,
  isRootBreakdown,
  isRootNestedBreakdown,
  LOG_SOURCE,
  OWN_ROWS_PREDICATE,
  type UsageBudget,
  type UsageQuery,
  type UsageSource,
} from '../queries/usage-history.queries';
import { UsageHistoryBudgetBreakdown } from '../types/usage-history-budget-breakdown';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageSessionsModelCall } from '../types/usage-sessions-model-call';
import { resolveUsageWindow } from '../usage-period';
import { evaluateUsageQuery, type UsageRow } from './usage-query-evaluator';

/* The whole model-call rule, which a schema with every model-call column allows. */
const FULL = UsageSessionsModelCall.Full;

/*
 * The documents of a request that names one budget instance
 * (openspec/changes/archive/2026-12-16-narrow-usage-by-budget-instance/design.md, D2, D7). They
 * have a golden file of their own, so the files that pin every other request's
 * documents stay as they are.
 */

const NOW = new Date('2026-11-18T14:05:09.120Z');
const MONTH = resolveUsageWindow(UsageHistoryPeriod.Month, NOW);
const INSTANCE = 'engineering/alice';
const NAMES = ['gpt-4o', "o'brien"];
const CLIENTS = ['chat', 'unknown', 'claudecode'];

const instanceIn = (
  breakdown: UsageHistoryBudgetBreakdown,
  budget = INSTANCE,
): UsageBudget => ({ budget, breakdown });

/* Every document a history sends for the budget on one source. */
const historyDocuments = (
  budget: UsageBudget,
  source: UsageSource,
): Record<string, UsageQuery> => ({
  dailyTotals: buildDailyTotalsQuery(MONTH, budget, source),
  modelRanking: buildModelRankingQuery(MONTH, budget, source),
  dailyTopModels: buildDailyTopModelsQuery(MONTH, NAMES, budget, source),
  clientSplit: buildClientSplitQuery(MONTH, budget, source),
  tokenTotals: buildTokenTotalsQuery(MONTH, budget, source),
  dailyClientSplit: buildDailyClientSplitQuery(MONTH, CLIENTS, budget, source),
  ...(isRootBreakdown(budget, source)
    ? { dailyUnattributed: buildDailyUnattributedQuery(MONTH, budget, source) }
    : {}),
  ...(isRootNestedBreakdown(budget, source)
    ? { servedBy: buildServedByQuery(MONTH, NAMES, budget, source) }
    : {}),
});

/* Every sessions document that has a budget; the MCP count has none. */
const sessionDocuments = (budget: UsageBudget): Record<string, UsageQuery> => ({
  sessionPage: buildSessionPageQuery(MONTH, budget, {
    modelCall: FULL,
    tokens: false,
  }),
  sessionPageWithTokens: buildSessionPageQuery(MONTH, budget, {
    modelCall: FULL,
    tokens: true,
  }),
  sessionTotals: buildSessionTotalsQuery(MONTH, budget, FULL),
  sessionDaily: buildSessionDailyQuery(MONTH, budget, FULL),
  sessionDayBounds: buildSessionDayBoundsQuery(MONTH, budget, FULL),
});

/* All the documents of one instance, by the source and breakdown of the golden file. */
const documentsOf = (
  budget = INSTANCE,
): Record<string, Record<string, UsageQuery>> => {
  const { Model, Root, RootNested } = UsageHistoryBudgetBreakdown;
  return {
    logModel: historyDocuments(instanceIn(Model, budget), LOG_SOURCE),
    logRoot: historyDocuments(instanceIn(Root, budget), LOG_SOURCE),
    logRootNested: historyDocuments(instanceIn(RootNested, budget), LOG_SOURCE),
    rollupModel: historyDocuments(instanceIn(Model, budget), HOURLY_SOURCE),
    rollupRoot: historyDocuments(instanceIn(Root, budget), HOURLY_SOURCE),
    rollupRootNested: historyDocuments(
      instanceIn(RootNested, budget),
      HOURLY_SOURCE,
    ),
    sessions: sessionDocuments(instanceIn(Model, budget)),
  };
};

const GOLDEN = JSON.parse(
  readFileSync(
    join(__dirname, 'usage-budget-instance.queries.golden.json'),
    'utf8',
  ),
) as Record<string, Record<string, string>>;

const SETS = Object.keys(documentsOf());

const field = (name: string) => ({ type: 'field', name });
const text = (value: string) => ({
  type: 'value',
  value_type: 'string',
  value,
});
const NULL_LITERAL = { type: 'value', value_type: 'null', value: null };
const eq = (name: string, value: object) => ({
  op: 'eq',
  args: [field(name), value],
});

/* The two conjuncts of the specification, with the source's empty assignment. */
const instanceConjuncts = (noAssignment: object) => [
  {
    op: 'or',
    args: [
      eq('budget_assignment', text(INSTANCE)),
      {
        op: 'and',
        args: [noAssignment, eq('budget_policy', text(INSTANCE))],
      },
    ],
  },
  eq('budget_outcome', text('paid')),
];
const LOG_CONJUNCTS = instanceConjuncts(eq('budget_assignment', NULL_LITERAL));
const ROLLUP_CONJUNCTS = instanceConjuncts({
  op: 'or',
  args: [
    eq('budget_assignment', NULL_LITERAL),
    eq('budget_assignment', text('')),
  ],
});

describe('budget instance documents', () => {
  it.each(SETS)(
    'keeps every %s document byte-identical to the golden file',
    (set) => {
      expect(
        Object.fromEntries(
          Object.entries(documentsOf()[set]).map(([name, query]) => [
            name,
            JSON.stringify(query),
          ]),
        ),
      ).toEqual(GOLDEN[set]);
    },
  );

  it.each(SETS)(
    'puts the instance and the paid outcome right after the own rows in every %s document',
    (set) => {
      const conjuncts = set.startsWith('rollup')
        ? ROLLUP_CONJUNCTS
        : LOG_CONJUNCTS;
      for (const query of Object.values(documentsOf()[set])) {
        expect(query.filter.op).toBe('and');
        expect(query.filter.args[2]).toEqual(OWN_ROWS_PREDICATE);
        expect(query.filter.args.slice(3, 5)).toEqual(conjuncts);
        expect(JSON.stringify(query)).not.toContain('budget_cost_object');
      }
    },
  );

  it.each(SETS)(
    'differs from the %s documents of a budget named by its policy only in those conjuncts',
    (set) => {
      const { Model, Root, RootNested } = UsageHistoryBudgetBreakdown;
      const byPolicy = (breakdown: UsageHistoryBudgetBreakdown) => ({
        costObject: 'engineering',
        policy: 'policies/company/pro',
        breakdown,
      });
      const counterparts: Record<string, Record<string, UsageQuery>> = {
        logModel: historyDocuments(byPolicy(Model), LOG_SOURCE),
        logRoot: historyDocuments(byPolicy(Root), LOG_SOURCE),
        logRootNested: historyDocuments(byPolicy(RootNested), LOG_SOURCE),
        rollupModel: historyDocuments(byPolicy(Model), HOURLY_SOURCE),
        rollupRoot: historyDocuments(byPolicy(Root), HOURLY_SOURCE),
        rollupRootNested: historyDocuments(byPolicy(RootNested), HOURLY_SOURCE),
        sessions: sessionDocuments(byPolicy(Model)),
      };
      const without = (query: UsageQuery, count: number): UsageQuery => ({
        ...query,
        filter: {
          op: 'and',
          args: query.filter.args.filter(
            (_conjunct, index) => index < 3 || index >= 3 + count,
          ),
        },
      });

      for (const [name, query] of Object.entries(documentsOf()[set])) {
        expect(without(query, 2)).toEqual(without(counterparts[set][name], 3));
      }
    },
  );

  it('differs between two instances only in the id literals, a quote included', () => {
    const other = "engineering/o'brien";
    const literal = (id: string) => JSON.stringify(text(id));

    for (const set of SETS) {
      for (const [name, query] of Object.entries(documentsOf(other)[set])) {
        expect(
          JSON.stringify(query).split(literal(other)).join(literal(INSTANCE)),
        ).toBe(JSON.stringify(documentsOf()[set][name]));
      }
    }
  });
});

describe('rows of a budget instance', () => {
  const CALLER = 'caller-hash';
  const SELF_APPLYING = 'engineering/personal';

  it.each([
    ['NULL', null],
    ['an empty text', ''],
  ])(
    'counts a self-applying policy on the rollup when its assignment is %s',
    (_label, assignment) => {
      const row = (changes: UsageRow): UsageRow => ({
        user_hash: CALLER,
        hour: new Date('2026-11-02T10:00:00.000Z'),
        budget_assignment: assignment,
        budget_policy: SELF_APPLYING,
        budget_outcome: 'paid',
        spend: 0.25,
        calls: 1,
        ...changes,
      });
      const rows = [
        row({}),
        /* An assignment of the same policy is another budget. */
        row({ budget_assignment: 'engineering/bob', spend: 1 }),
        row({ budget_policy: 'engineering/other', spend: 2 }),
        row({ budget_outcome: 'exhausted', spend: 4 }),
      ];

      expect(
        evaluateUsageQuery(
          buildDailyTotalsQuery(
            MONTH,
            instanceIn(UsageHistoryBudgetBreakdown.Model, SELF_APPLYING),
            HOURLY_SOURCE,
          ),
          rows,
          CALLER,
        ),
      ).toEqual([
        {
          usage_day: '2026-11-02 00:00:00.000',
          usage_spend: '0.25',
          usage_requests: 1,
        },
      ]);
    },
  );

  it('counts the sessions an assignment paid for before and after its policy changed, failed calls included, and no other', () => {
    const row = (session: string, changes: UsageRow = {}): UsageRow => ({
      user_hash: CALLER,
      request_time: new Date('2026-11-02T10:00:00.000Z'),
      'usage_client_identity.client_session_id': session,
      budget_assignment: INSTANCE,
      budget_policy: 'policies/company/pro',
      budget_outcome: 'paid',
      deployment_price: 0.25,
      ...changes,
    });
    const rows = [
      row('a'),
      row('a'),
      row('b', { budget_policy: 'policies/company/max' }),
      row('other-assignment', { budget_assignment: 'engineering/bob' }),
      row('self-applying', {
        budget_assignment: null,
        budget_policy: SELF_APPLYING,
      }),
      row('refused', { budget_outcome: 'exhausted' }),
      row('other-caller', { user_hash: 'someone-else' }),
      row('failed', { deployment_price: null }),
      row(''),
    ];

    expect(
      evaluateUsageQuery(
        buildSessionDailyQuery(MONTH, { budget: INSTANCE }, FULL),
        rows,
        CALLER,
      ),
    ).toEqual([{ usage_day: '2026-11-02 00:00:00.000', usage_sessions: 3 }]);
  });
});
