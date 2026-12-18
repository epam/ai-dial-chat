import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import {
  buildClientSplitQuery,
  buildDailyClientSplitQuery,
  buildDailyClientsQuery,
  HOURLY_ROOT_CLIENT_SOURCE,
  HOURLY_SOURCE,
  LOG_SOURCE,
  type UsageBudget,
  type UsageQuery,
  type UsageSource,
} from '../queries/usage-history.queries';
import { UsageHistoryBudgetBreakdown } from '../types/usage-history-budget-breakdown';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { resolveUsageWindow } from '../usage-period';

/*
 * The client documents of a history on a rollup that lists `root_client_type`,
 * pinned byte for byte; those without it stay in usage-hourly.queries.golden.json
 * and usage-combined.queries.golden.json
 * (openspec/changes/archive/2026-12-18-read-sessions-from-daily-rollup/design.md, D7).
 */

const NOW = new Date('2026-11-18T14:05:09.120Z');
const MONTH = resolveUsageWindow(UsageHistoryPeriod.Month, NOW);
const CLIENTS = ['chat', "o'brien-cli"];
const BUDGET: UsageBudget = {
  costObject: 'engineering',
  policy: 'policies/company/pro',
  breakdown: UsageHistoryBudgetBreakdown.Model,
};

const documentsOf = (
  source: UsageSource,
  budget?: UsageBudget,
): Record<string, UsageQuery> => ({
  dailyClients: buildDailyClientsQuery(MONTH, budget, source),
  clientSplit: buildClientSplitQuery(MONTH, budget, source),
  dailyClientSplit: buildDailyClientSplitQuery(MONTH, CLIENTS, budget, source),
});

const asText = (documents: Record<string, UsageQuery>) =>
  Object.fromEntries(
    Object.entries(documents).map(([name, query]) => [
      name,
      JSON.stringify(query),
    ]),
  );

const GOLDEN = JSON.parse(
  readFileSync(
    join(__dirname, 'usage-root-client.queries.golden.json'),
    'utf8',
  ),
) as Record<'user' | 'budget', Record<string, string>>;

const SCOPES: ['user' | 'budget', UsageBudget | undefined][] = [
  ['user', undefined],
  ['budget', BUDGET],
];

describe('usage root client queries', () => {
  it.each(SCOPES)(
    'builds the %s-scope client documents byte for byte as the golden file',
    (scope, budget) => {
      expect(asText(documentsOf(HOURLY_ROOT_CLIENT_SOURCE, budget))).toEqual(
        GOLDEN[scope],
      );
    },
  );

  it.each(SCOPES)(
    'differs from the %s-scope client_type documents only in the client field',
    (_scope, budget) => {
      const byOwnClient = asText(documentsOf(HOURLY_SOURCE, budget));
      for (const [name, text] of Object.entries(
        asText(documentsOf(HOURLY_ROOT_CLIENT_SOURCE, budget)),
      )) {
        expect(text).not.toContain('"name":"client_type"');
        expect(text).toBe(
          byOwnClient[name].replaceAll(
            '"name":"client_type"',
            '"name":"root_client_type"',
          ),
        );
      }
    },
  );

  it('reads the same rollup as HOURLY_SOURCE in every other way', () => {
    expect({ ...HOURLY_ROOT_CLIENT_SOURCE, clientField: '' }).toEqual({
      ...HOURLY_SOURCE,
      clientField: '',
    });
    expect(HOURLY_ROOT_CLIENT_SOURCE.clientField).toBe('root_client_type');
  });

  it('refuses the combined client document on the log', () => {
    expect(() =>
      buildDailyClientsQuery(MONTH, undefined, LOG_SOURCE),
    ).toThrow();
  });
});
