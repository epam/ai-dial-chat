import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import {
  buildClientSplitQuery,
  buildDailyClientsQuery,
  buildDailySessionBoundsQuery,
  buildDailySessionCountsQuery,
  buildDailySessionMcpCallsQuery,
  buildDailySessionPageQuery,
  buildDailySessionTotalsQuery,
  buildDailyGroupsQuery,
  buildDailyTopModelsQuery,
  buildDailyTotalsQuery,
  buildDailyUnattributedQuery,
  buildModelRankingQuery,
  buildPaidSpendTotalsQuery,
  buildServedByQuery,
  buildServedModelsQuery,
  buildSessionDailyQuery,
  buildSessionMcpCallsQuery,
  buildSessionPageQuery,
  buildSessionTotalsQuery,
  buildTokenTotalsQuery,
  HOURLY_ROOT_CLIENT_SOURCE,
  HOURLY_SOURCE,
  isRootBreakdown,
  type UsageBudget,
  type UsageQuery,
  LOG_SOURCE,
} from '../queries/usage-history.queries';
import { UsageHistoryBudgetBreakdown } from '../types/usage-history-budget-breakdown';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageSessionsModelCall } from '../types/usage-sessions-model-call';
import { resolveUsageWindow } from '../usage-period';

/* The whole model-call rule, which a schema with every model-call column allows. */
const FULL = UsageSessionsModelCall.Full;

/*
 * The README's "Columns each feature reads" table is the `columns` allowlist
 * recipe operators copy into the ADAS `*` grant. A column a query names but
 * the table omits makes that feature fail on such a deployment, so the table
 * is checked against the documents the builders produce, in both directions.
 * See openspec/changes/archive/2026-12-04-document-usage-analytics-access/design.md (D6).
 */

const README_PATH = join(__dirname, '../../../README.md');
const TABLE_HEADING = '#### Columns each feature reads';
/*
 * The same recipe for the hourly rollup the history and totals routes read
 * when the caller's schema lists it
 * (openspec/changes/archive/2026-12-16-read-usage-from-hourly-rollup/design.md, D9).
 */
const HOURLY_TABLE_HEADING =
  '#### Columns each feature reads in `user_usage_hourly`';

/*
 * The same recipe for the daily sessions rollup the sessions route reads when
 * the caller's schema lists it
 * (openspec/changes/archive/2026-12-18-read-sessions-from-daily-rollup/design.md, D9).
 */
const SESSIONS_DAILY_TABLE_HEADING =
  '#### Columns each feature reads in `user_sessions_daily`';

/** The first cell of each table row, exactly as the README writes it. */
enum Row {
  Every = 'Every usage query',
  WholeHistory = 'Whole history (`daily`, `byModel`, `totals`)',
  ByClient = '`byClient`',
  Tokens = '`tokens`',
  BudgetModel = 'Budget history, `model`',
  BudgetRoot = 'Budget history, `root`',
  BudgetRootNested = 'Budget history, `root_nested`',
  Totals = 'Totals route',
  Sessions = 'Sessions route',
  SessionsUser = 'Sessions without a budget',
  SessionTokens = 'Sessions `promptTokens`, `cachedPromptTokens`',
  SessionMcp = 'Sessions `mcpCalls`',
  SessionsBudget = 'Sessions with a budget',
  Instance = 'Budget named by `budget`',
}

/** The first cell of each row of the rollup table. */
enum HourlyRow {
  Every = 'Every usage query',
  WholeHistory = 'Whole history (`daily`, `byModel`, `totals`)',
  ByClient = '`byClient`',
  Tokens = '`tokens`',
  BudgetModel = 'Budget history, `model`',
  BudgetRoot = 'Budget history, `root`',
  BudgetRootNested = 'Budget history, `root_nested`',
  Totals = 'Totals route',
  Instance = 'Budget named by `budget`',
}

/** The first cell of each row of the sessions rollup table. */
enum DailyRow {
  Every = 'Every usage query',
  Sessions = 'Sessions route',
  SessionTokens = 'Sessions `promptTokens`, `cachedPromptTokens`',
  SessionMcp = 'Sessions `mcpCalls`',
  SessionsBudget = 'Sessions with a budget',
  Instance = 'Budget named by `budget`',
}

type ColumnTable = Map<string, Set<string>>;

/** One feature: the table rows a deployment lists for it, and the documents it sends. */
interface FeatureCase {
  name: string;
  rows: string[];
  documents: UsageQuery[];
}

const isTableLine = (line: string): boolean => line.trim().startsWith('|');

const isAlignmentRow = (line: string): boolean =>
  /^\|[\s:|-]+\|$/.test(line.trim());

/** Parses the table under a heading: first cell → the backticked names of the second. */
const parseColumnTable = (
  markdown: string,
  tableHeading = TABLE_HEADING,
): ColumnTable => {
  const lines = markdown.split('\n');
  const heading = lines.findIndex((line) => line.trim() === tableHeading);
  if (heading < 0) {
    throw new Error(`README has no "${tableHeading}" heading`);
  }
  const start = lines.findIndex(
    (line, index) => index > heading && isTableLine(line),
  );
  if (start < 0) {
    throw new Error(`No table follows "${tableHeading}"`);
  }
  const table: ColumnTable = new Map();
  for (const line of lines.slice(start + 1)) {
    if (!isTableLine(line)) break;
    if (isAlignmentRow(line)) continue;
    const [feature, columns] = line
      .trim()
      .slice(1, -1)
      .split('|')
      .map((cell) => cell.trim());
    table.set(
      feature,
      new Set([...columns.matchAll(/`([^`]+)`/g)].map((match) => match[1])),
    );
  }
  return table;
};

/** Every column a document names: the `field` expressions, never an alias. */
const fieldsOf = (node: unknown, names = new Set<string>()): Set<string> => {
  if (Array.isArray(node)) {
    for (const item of node) fieldsOf(item, names);
  } else if (node !== null && typeof node === 'object') {
    const record = node as Record<string, unknown>;
    if (record.type === 'field' && typeof record.name === 'string') {
      names.add(record.name);
    }
    for (const value of Object.values(record)) fieldsOf(value, names);
  }
  return names;
};

const NOW = new Date('2026-11-18T14:05:09.120Z');
const MONTH = resolveUsageWindow(UsageHistoryPeriod.Month, NOW);
const TOP_NAMES = ['gpt-4o'];
const SESSION_IDS = ['conversation-1'];

const budgetIn = (breakdown: UsageHistoryBudgetBreakdown): UsageBudget => ({
  costObject: 'engineering',
  policy: 'policies/company/pro',
  breakdown,
});

const MODEL = budgetIn(UsageHistoryBudgetBreakdown.Model);
const ROOT = budgetIn(UsageHistoryBudgetBreakdown.Root);
const ROOT_NESTED = budgetIn(UsageHistoryBudgetBreakdown.RootNested);
/* The same budget named by its instance id. */
const INSTANCE: UsageBudget = {
  budget: 'engineering/alice',
  breakdown: UsageHistoryBudgetBreakdown.Model,
};

/* Q1-Q3, which every history sends in its scope. */
const requiredHistory = (budget?: UsageBudget): UsageQuery[] => [
  buildDailyTotalsQuery(MONTH, budget, LOG_SOURCE),
  buildModelRankingQuery(MONTH, budget, LOG_SOURCE),
  buildDailyTopModelsQuery(MONTH, TOP_NAMES, budget, LOG_SOURCE),
];

/* The budget history's own row for each breakdown mode. */
const BUDGET_ROWS: [UsageBudget, Row][] = [
  [MODEL, Row.BudgetModel],
  [ROOT, Row.BudgetRoot],
  [ROOT_NESTED, Row.BudgetRootNested],
];

const FEATURE_CASES: FeatureCase[] = [
  {
    name: 'whole history',
    rows: [Row.Every, Row.WholeHistory],
    documents: requiredHistory(),
  },
  {
    name: 'whole history byClient',
    rows: [Row.Every, Row.WholeHistory, Row.ByClient],
    documents: [buildClientSplitQuery(MONTH, undefined, LOG_SOURCE)],
  },
  {
    name: 'whole history tokens',
    rows: [Row.Every, Row.WholeHistory, Row.Tokens],
    documents: [buildTokenTotalsQuery(MONTH, undefined, LOG_SOURCE)],
  },
  {
    name: 'budget history, model',
    rows: [Row.Every, Row.BudgetModel],
    documents: requiredHistory(MODEL),
  },
  {
    name: 'budget history, root',
    rows: [Row.Every, Row.BudgetRoot],
    documents: [
      ...requiredHistory(ROOT),
      buildDailyUnattributedQuery(MONTH, ROOT, LOG_SOURCE),
    ],
  },
  {
    name: 'budget history, root_nested',
    rows: [Row.Every, Row.BudgetRootNested],
    documents: [
      ...requiredHistory(ROOT_NESTED),
      buildDailyUnattributedQuery(MONTH, ROOT_NESTED, LOG_SOURCE),
      buildServedByQuery(MONTH, TOP_NAMES, ROOT_NESTED, LOG_SOURCE),
    ],
  },
  ...BUDGET_ROWS.flatMap(([budget, row]): FeatureCase[] => [
    {
      name: `budget history byClient, ${budget.breakdown}`,
      rows: [Row.Every, row, Row.ByClient],
      documents: [buildClientSplitQuery(MONTH, budget, LOG_SOURCE)],
    },
    {
      name: `budget history tokens, ${budget.breakdown}`,
      rows: [Row.Every, row, Row.Tokens],
      documents: [buildTokenTotalsQuery(MONTH, budget, LOG_SOURCE)],
    },
  ]),
  {
    name: 'totals',
    rows: [Row.Every, Row.Totals],
    documents: [buildPaidSpendTotalsQuery(MONTH, LOG_SOURCE)],
  },
  {
    name: 'sessions',
    rows: [Row.Every, Row.Sessions, Row.SessionsUser],
    documents: [
      buildSessionPageQuery(MONTH, undefined, {
        modelCall: FULL,
        tokens: false,
      }),
      buildSessionTotalsQuery(MONTH, undefined, FULL),
      buildSessionDailyQuery(MONTH, undefined, FULL),
    ],
  },
  /*
   * A schema without a model-call column narrows the rule; a schema without
   * `budget_outcome` reads only the session columns
   * (openspec/changes/archive/2026-12-22-degrade-sessions-without-model-call-columns/design.md, D1).
   */
  {
    name: 'sessions with the price or the budget outcome',
    rows: [Row.Every, Row.Sessions, Row.SessionsUser],
    documents: [
      buildSessionPageQuery(MONTH, undefined, {
        tokens: false,
        modelCall: UsageSessionsModelCall.PricedOrOutcome,
      }),
      buildSessionTotalsQuery(
        MONTH,
        undefined,
        UsageSessionsModelCall.PricedOrOutcome,
      ),
      buildSessionDailyQuery(
        MONTH,
        undefined,
        UsageSessionsModelCall.PricedOrOutcome,
      ),
    ],
  },
  {
    name: 'sessions with the price alone',
    rows: [Row.Every, Row.Sessions],
    documents: [
      buildSessionPageQuery(MONTH, undefined, {
        tokens: false,
        modelCall: UsageSessionsModelCall.Priced,
      }),
      buildSessionTotalsQuery(MONTH, undefined, UsageSessionsModelCall.Priced),
      buildSessionDailyQuery(MONTH, undefined, UsageSessionsModelCall.Priced),
    ],
  },
  {
    name: 'sessions token sums',
    rows: [Row.Every, Row.Sessions, Row.SessionsUser, Row.SessionTokens],
    documents: [
      buildSessionPageQuery(MONTH, undefined, {
        modelCall: FULL,
        tokens: true,
      }),
    ],
  },
  {
    name: 'sessions mcpCalls',
    rows: [Row.Every, Row.Sessions, Row.SessionMcp],
    documents: [buildSessionMcpCallsQuery(MONTH, SESSION_IDS)],
  },
  {
    name: 'sessions with a budget',
    rows: [Row.Every, Row.Sessions, Row.SessionsBudget],
    documents: [
      buildSessionPageQuery(MONTH, MODEL, { modelCall: FULL, tokens: false }),
      buildSessionTotalsQuery(MONTH, MODEL, FULL),
      buildSessionDailyQuery(MONTH, MODEL, FULL),
    ],
  },
  {
    name: 'sessions token sums with a budget',
    rows: [Row.Every, Row.Sessions, Row.SessionTokens, Row.SessionsBudget],
    documents: [
      buildSessionPageQuery(MONTH, MODEL, { modelCall: FULL, tokens: true }),
    ],
  },
  {
    name: 'budget history by instance',
    rows: [Row.Every, Row.BudgetModel, Row.Instance],
    documents: requiredHistory(INSTANCE),
  },
  {
    name: 'sessions with a budget by instance',
    rows: [Row.Every, Row.Sessions, Row.SessionsBudget, Row.Instance],
    documents: [
      buildSessionPageQuery(MONTH, INSTANCE, {
        modelCall: FULL,
        tokens: false,
      }),
      buildSessionTotalsQuery(MONTH, INSTANCE, FULL),
      buildSessionDailyQuery(MONTH, INSTANCE, FULL),
    ],
  },
];

/*
 * H1, and Q1-Q3 and, where the rollup groups by root, Q5, which answer for it
 * when its page is full, as a history sends them on the rollup.
 */
const requiredHourlyHistory = (budget?: UsageBudget): UsageQuery[] => [
  buildDailyGroupsQuery(MONTH, budget),
  buildDailyTotalsQuery(MONTH, budget, HOURLY_SOURCE),
  buildModelRankingQuery(MONTH, budget, HOURLY_SOURCE),
  buildDailyTopModelsQuery(MONTH, TOP_NAMES, budget, HOURLY_SOURCE),
  ...(isRootBreakdown(budget, HOURLY_SOURCE)
    ? [buildDailyUnattributedQuery(MONTH, budget, HOURLY_SOURCE)]
    : []),
];

/* The rollup documents of each feature, as the history and totals routes send them. */
const HOURLY_FEATURE_CASES: FeatureCase[] = [
  {
    name: 'whole history on the rollup',
    rows: [HourlyRow.Every, HourlyRow.WholeHistory],
    documents: requiredHourlyHistory(),
  },
  {
    name: 'whole history byClient on the rollup',
    rows: [HourlyRow.Every, HourlyRow.WholeHistory, HourlyRow.ByClient],
    documents: [
      buildDailyClientsQuery(MONTH, undefined, HOURLY_SOURCE),
      buildClientSplitQuery(MONTH, undefined, HOURLY_SOURCE),
    ],
  },
  {
    name: 'whole history byClient by the root client on the rollup',
    rows: [HourlyRow.Every, HourlyRow.WholeHistory, HourlyRow.ByClient],
    documents: [
      buildDailyClientsQuery(MONTH, undefined, HOURLY_ROOT_CLIENT_SOURCE),
      buildClientSplitQuery(MONTH, undefined, HOURLY_ROOT_CLIENT_SOURCE),
    ],
  },
  {
    name: 'whole history tokens on the rollup',
    rows: [HourlyRow.Every, HourlyRow.WholeHistory, HourlyRow.Tokens],
    documents: [buildTokenTotalsQuery(MONTH, undefined, HOURLY_SOURCE)],
  },
  {
    name: 'budget history on the rollup, model',
    rows: [HourlyRow.Every, HourlyRow.BudgetModel],
    documents: requiredHourlyHistory(MODEL),
  },
  {
    name: 'budget history on the rollup, root',
    rows: [HourlyRow.Every, HourlyRow.BudgetRoot],
    documents: requiredHourlyHistory(ROOT),
  },
  {
    name: 'budget history on the rollup, root_nested',
    rows: [HourlyRow.Every, HourlyRow.BudgetRootNested],
    documents: [
      ...requiredHourlyHistory(ROOT_NESTED),
      buildServedModelsQuery(MONTH, ROOT_NESTED),
      buildServedByQuery(MONTH, TOP_NAMES, ROOT_NESTED, HOURLY_SOURCE),
    ],
  },
  {
    name: 'totals on the rollup',
    rows: [HourlyRow.Every, HourlyRow.Totals],
    documents: [buildPaidSpendTotalsQuery(MONTH, HOURLY_SOURCE)],
  },
  {
    name: 'budget history by instance on the rollup',
    rows: [HourlyRow.Every, HourlyRow.BudgetModel, HourlyRow.Instance],
    documents: requiredHourlyHistory(INSTANCE),
  },
];

/**
 * Every disagreement between the table and the documents: a row the test
 * expects but the table lacks (or the reverse), a column a document names
 * that the rows of its feature omit, and a column a row lists that it does
 * not add: no feature using that row reads it without another of the
 * feature's rows already listing it.
 */
/* The rollup documents of each sessions feature, as the route sends them. */
const requiredDailySessions = (budget?: UsageBudget): UsageQuery[] => [
  buildDailySessionPageQuery(MONTH, budget, { tokens: false }),
  buildDailySessionTotalsQuery(MONTH, budget),
  buildDailySessionBoundsQuery(MONTH, budget),
  buildDailySessionCountsQuery(MONTH, budget),
];

const DAILY_FEATURE_CASES: FeatureCase[] = [
  {
    name: 'sessions on the rollup',
    rows: [DailyRow.Every, DailyRow.Sessions],
    documents: requiredDailySessions(),
  },
  {
    name: 'sessions token sums on the rollup',
    rows: [DailyRow.Every, DailyRow.Sessions, DailyRow.SessionTokens],
    documents: [buildDailySessionPageQuery(MONTH, undefined, { tokens: true })],
  },
  {
    name: 'sessions mcpCalls on the rollup',
    rows: [DailyRow.Every, DailyRow.Sessions, DailyRow.SessionMcp],
    documents: [buildDailySessionMcpCallsQuery(MONTH, SESSION_IDS)],
  },
  {
    name: 'sessions with a budget on the rollup',
    rows: [DailyRow.Every, DailyRow.Sessions, DailyRow.SessionsBudget],
    documents: requiredDailySessions(MODEL),
  },
  {
    name: 'sessions token sums with a budget on the rollup',
    rows: [
      DailyRow.Every,
      DailyRow.Sessions,
      DailyRow.SessionTokens,
      DailyRow.SessionsBudget,
    ],
    documents: [buildDailySessionPageQuery(MONTH, MODEL, { tokens: true })],
  },
  {
    name: 'sessions with a budget by instance on the rollup',
    rows: [
      DailyRow.Every,
      DailyRow.Sessions,
      DailyRow.SessionsBudget,
      DailyRow.Instance,
    ],
    documents: requiredDailySessions(INSTANCE),
  },
];

const findDrift = (
  table: ColumnTable,
  cases: FeatureCase[],
  rowNames: readonly string[] = Object.values(Row),
): string[] => {
  const drift: string[] = [];
  const expectedRows = new Set<string>(rowNames);
  for (const row of expectedRows) {
    if (!table.has(row)) drift.push(`the table has no row "${row}"`);
  }
  for (const row of table.keys()) {
    if (!expectedRows.has(row))
      drift.push(`the test has no case for row "${row}"`);
  }

  const addedByRow = new Map<string, Set<string>>();
  for (const { name, rows, documents } of cases) {
    const read = new Set(
      documents.flatMap((document) => [...fieldsOf(document)]),
    );
    const allowed = new Set(rows.flatMap((row) => [...(table.get(row) ?? [])]));
    for (const column of read) {
      if (!allowed.has(column)) {
        drift.push(`${name} reads ${column}, which its rows do not list`);
      }
    }
    /*
     * A row adds a column to this feature only when the feature reads it and
     * none of its other rows lists it, so a column moved to a sibling row
     * cannot be excused by that sibling.
     */
    for (const row of rows) {
      const added = addedByRow.get(row) ?? new Set<string>();
      for (const column of table.get(row) ?? []) {
        const isListedElsewhere = rows.some(
          (other) => other !== row && table.get(other)?.has(column),
        );
        if (read.has(column) && !isListedElsewhere) added.add(column);
      }
      addedByRow.set(row, added);
    }
  }
  for (const [row, columns] of table) {
    for (const column of columns) {
      if (!addedByRow.get(row)?.has(column)) {
        drift.push(
          `row "${row}" lists ${column}, which none of its features read`,
        );
      }
    }
  }
  return [...new Set(drift)];
};

describe('the README column table', () => {
  const table = parseColumnTable(readFileSync(README_PATH, 'utf8'));

  it('lists exactly the columns each feature reads', () => {
    expect(findDrift(table, FEATURE_CASES)).toEqual([]);
  });

  it('reports a column a document reads when its row omits it', () => {
    const narrowed = new Map(table);
    narrowed.set(
      Row.Totals,
      new Set(
        [...(table.get(Row.Totals) ?? [])].filter(
          (c) => c !== 'deployment_price',
        ),
      ),
    );

    expect(findDrift(narrowed, FEATURE_CASES)).toContain(
      'totals reads deployment_price, which its rows do not list',
    );
  });

  it('reports a column a row lists that none of its features read', () => {
    const widened = new Map(table);
    widened.set(
      Row.Totals,
      new Set([...(table.get(Row.Totals) ?? []), 'budget_policy']),
    );

    expect(findDrift(widened, FEATURE_CASES)).toContain(
      'row "Totals route" lists budget_policy, which none of its features read',
    );
  });

  it('reports a column a row lists that only a sibling row adds', () => {
    const misattributed = new Map(table);
    misattributed.set(
      Row.ByClient,
      new Set([...(table.get(Row.ByClient) ?? []), 'deployment_price']),
    );

    expect(findDrift(misattributed, FEATURE_CASES)).toContain(
      'row "`byClient`" lists deployment_price, which none of its features read',
    );
  });

  it('reports a row the table lacks', () => {
    const shortened = new Map(table);
    shortened.delete(Row.SessionMcp);

    expect(findDrift(shortened, FEATURE_CASES)).toContain(
      `the table has no row "${Row.SessionMcp}"`,
    );
  });
});

describe('the README rollup column table', () => {
  const table = parseColumnTable(
    readFileSync(README_PATH, 'utf8'),
    HOURLY_TABLE_HEADING,
  );

  it('lists exactly the rollup columns each feature reads', () => {
    expect(
      findDrift(table, HOURLY_FEATURE_CASES, Object.values(HourlyRow)),
    ).toEqual([]);
  });

  it('reports a rollup column a document reads when its row omits it', () => {
    const narrowed = new Map(table);
    narrowed.set(
      HourlyRow.Totals,
      new Set(
        [...(table.get(HourlyRow.Totals) ?? [])].filter((c) => c !== 'calls'),
      ),
    );

    expect(
      findDrift(narrowed, HOURLY_FEATURE_CASES, Object.values(HourlyRow)),
    ).toContain('totals on the rollup reads calls, which its rows do not list');
  });
});

describe('the README sessions rollup column table', () => {
  const table = parseColumnTable(
    readFileSync(README_PATH, 'utf8'),
    SESSIONS_DAILY_TABLE_HEADING,
  );

  it('lists exactly the rollup columns each sessions feature reads', () => {
    expect(
      findDrift(table, DAILY_FEATURE_CASES, Object.values(DailyRow)),
    ).toEqual([]);
  });

  it('reports a rollup column a sessions document reads when its row omits it', () => {
    const narrowed = new Map(table);
    narrowed.set(
      DailyRow.Sessions,
      new Set(
        [...(table.get(DailyRow.Sessions) ?? [])].filter(
          (c) => c !== 'trace_ids',
        ),
      ),
    );

    expect(
      findDrift(narrowed, DAILY_FEATURE_CASES, Object.values(DailyRow)),
    ).toContain(
      'sessions on the rollup reads trace_ids, which its rows do not list',
    );
  });
});
