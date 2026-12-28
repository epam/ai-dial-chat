import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import {
  buildSessionDailyQuery,
  buildSessionDayBoundsQuery,
  buildSessionPageQuery,
  buildSessionTotalsQuery,
  SESSION_MODEL_CALL_FIELDS,
  sessionModelCall,
  type UsageBudget,
  type UsageQuery,
} from '../queries/usage-history.queries';
import { UsageHistoryBudgetBreakdown } from '../types/usage-history-budget-breakdown';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageSessionsModelCall } from '../types/usage-sessions-model-call';
import { UsageSessionsSort } from '../types/usage-sessions-sort';
import { resolveUsageWindow } from '../usage-period';

/* The whole model-call rule, which a schema with every model-call column allows. */
const FULL = UsageSessionsModelCall.Full;

/*
 * The user-scope sessions documents on dial_usage_log for a caller's schema
 * without one of the model-call columns: the model-call `or` narrows to the
 * price or the budget outcome, or to the price alone without
 * `budget_outcome`, and nothing else in the document changes
 * (openspec/changes/archive/2026-12-22-degrade-sessions-without-model-call-columns/design.md, D1, D2, D6).
 */

const NOW = new Date('2026-11-18T14:05:09.120Z');
const MONTH = resolveUsageWindow(UsageHistoryPeriod.Month, NOW);
/* The range of whole days of usage-sessions.queries.spec.ts. */
const DAY_RANGE = {
  from: new Date('2026-11-05T00:00:00.000Z'),
  to: new Date('2026-11-08T00:00:00.000Z'),
};
/* The last session of a first page, as a later page continues after it. */
const AFTER = { key: '2026-11-17 09:40:02.731', id: 'session-a' };

const BUDGET: UsageBudget = {
  costObject: 'engineering',
  policy: 'policies/company/pro',
  breakdown: UsageHistoryBudgetBreakdown.Model,
};

type ModelCallColumn = (typeof SESSION_MODEL_CALL_FIELDS)[number];

type DocumentName =
  | 'sessionPage'
  | 'sessionTotals'
  | 'sessionDaily'
  | 'sessionDayBounds'
  | 'sessionDayBoundsRange';

type Documents = Record<DocumentName, string>;

const GOLDEN = JSON.parse(
  readFileSync(
    join(__dirname, 'usage-sessions-model-call.queries.golden.json'),
    'utf8',
  ),
) as {
  without: Record<ModelCallColumn, Documents>;
  laterPage: Record<string, string>;
};

/* The full-rule documents, as usage-sessions.queries.golden.json holds them. */
const FULL_GOLDEN = JSON.parse(
  readFileSync(join(__dirname, 'usage-sessions.queries.golden.json'), 'utf8'),
) as { user: Record<string, string> };

/* The model-call columns a schema that lists `listed` lacks. */
const missingOf = (listed: readonly string[]): string[] =>
  SESSION_MODEL_CALL_FIELDS.filter((name) => !listed.includes(name));

const without = (hidden: ModelCallColumn): string[] =>
  SESSION_MODEL_CALL_FIELDS.filter((name) => name !== hidden);

/* The user-scope documents a first page sends for a schema that lists `listed`. */
const documentsFor = (listed: readonly string[]): Documents => {
  const modelCall = sessionModelCall(missingOf(listed));
  return {
    sessionPage: JSON.stringify(
      buildSessionPageQuery(MONTH, undefined, { tokens: false, modelCall }),
    ),
    sessionTotals: JSON.stringify(
      buildSessionTotalsQuery(MONTH, undefined, modelCall),
    ),
    sessionDaily: JSON.stringify(
      buildSessionDailyQuery(MONTH, undefined, modelCall),
    ),
    sessionDayBounds: JSON.stringify(
      buildSessionDayBoundsQuery(MONTH, undefined, modelCall),
    ),
    sessionDayBoundsRange: JSON.stringify(
      buildSessionDayBoundsQuery(DAY_RANGE, undefined, modelCall),
    ),
  };
};

const laterPage = (modelCall: UsageSessionsModelCall): string =>
  JSON.stringify(
    buildSessionPageQuery(MONTH, undefined, {
      tokens: false,
      modelCall,
      sort: UsageSessionsSort.LatestDesc,
      after: AFTER,
    }),
  );

/* The scope conjunct: after the two window bounds and the own-rows predicate. */
const SCOPE_INDEX = 3;

const withoutScope = (document: string): unknown => {
  const query = JSON.parse(document) as UsageQuery;
  return {
    ...query,
    filter: {
      ...query.filter,
      args: query.filter.args.filter((_arg, index) => index !== SCOPE_INDEX),
    },
  };
};

const scopeOf = (document: string): unknown =>
  (JSON.parse(document) as UsageQuery).filter.args[SCOPE_INDEX];

const PRICED = {
  op: 'ne',
  args: [
    { type: 'field', name: 'deployment_price' },
    { type: 'value', value_type: 'null', value: null },
  ],
};
const PRICED_OR_OUTCOME = {
  op: 'or',
  args: [
    PRICED,
    {
      op: 'ne',
      args: [
        { type: 'field', name: 'budget_outcome' },
        { type: 'value', value_type: 'string', value: '' },
      ],
    },
  ],
};

const names = (document: string, column: string): boolean =>
  document.includes(`"name":"${column}"`);

describe('sessionModelCall', () => {
  it('keeps the whole rule when no model-call column is missing', () => {
    expect(sessionModelCall([])).toBe(UsageSessionsModelCall.Full);
  });

  it.each(['event_kind', 'success', 'deployment'])(
    'counts the price or the budget outcome without %s',
    (column) => {
      expect(sessionModelCall([column])).toBe(
        UsageSessionsModelCall.PricedOrOutcome,
      );
    },
  );

  it('counts the price alone whenever budget_outcome is missing', () => {
    expect(sessionModelCall(['budget_outcome'])).toBe(
      UsageSessionsModelCall.Priced,
    );
    expect(sessionModelCall([...SESSION_MODEL_CALL_FIELDS])).toBe(
      UsageSessionsModelCall.Priced,
    );
  });
});

describe('usage sessions model-call queries', () => {
  it('builds the documents of the full rule byte for byte as usage-sessions.queries.golden.json', () => {
    const full = documentsFor(SESSION_MODEL_CALL_FIELDS);
    for (const [name, document] of Object.entries(full)) {
      expect(document).toBe(FULL_GOLDEN.user[name]);
    }
  });

  it.each(SESSION_MODEL_CALL_FIELDS)(
    'builds the documents of a schema without %s byte for byte as the golden file',
    (hidden) => {
      expect(documentsFor(without(hidden))).toEqual(GOLDEN.without[hidden]);
    },
  );

  it.each([
    UsageSessionsModelCall.PricedOrOutcome,
    UsageSessionsModelCall.Priced,
  ])(
    'builds the later page of the %s rule byte for byte as the golden file',
    (modelCall) => {
      expect(laterPage(modelCall)).toBe(GOLDEN.laterPage[modelCall]);
    },
  );

  it.each(SESSION_MODEL_CALL_FIELDS)(
    'changes only the scope conjunct of each document without %s',
    (hidden) => {
      const full = documentsFor(SESSION_MODEL_CALL_FIELDS);
      const reduced = documentsFor(without(hidden));
      const scope = hidden === 'budget_outcome' ? PRICED : PRICED_OR_OUTCOME;
      for (const name of Object.keys(full) as DocumentName[]) {
        expect(withoutScope(reduced[name])).toEqual(withoutScope(full[name]));
        expect(scopeOf(reduced[name])).toEqual(scope);
      }
    },
  );

  it.each(SESSION_MODEL_CALL_FIELDS)(
    'names no hidden column in the documents of a first or later page without %s',
    (hidden) => {
      const listed = without(hidden);
      const documents = [
        ...Object.values(documentsFor(listed)),
        laterPage(sessionModelCall(missingOf(listed))),
      ];
      for (const document of documents) {
        expect(names(document, hidden)).toBe(false);
      }
    },
  );

  it('names none of event_kind, success and deployment once budget_outcome is missing too', () => {
    for (const document of Object.values(documentsFor([]))) {
      for (const column of SESSION_MODEL_CALL_FIELDS) {
        expect(names(document, column)).toBe(false);
      }
    }
  });

  it.each([
    UsageSessionsModelCall.PricedOrOutcome,
    UsageSessionsModelCall.Priced,
  ])('ignores the %s rule in budget scope', (modelCall) => {
    expect(
      buildSessionPageQuery(MONTH, BUDGET, { tokens: false, modelCall }),
    ).toEqual(
      buildSessionPageQuery(MONTH, BUDGET, { modelCall: FULL, tokens: false }),
    );
    expect(buildSessionTotalsQuery(MONTH, BUDGET, modelCall)).toEqual(
      buildSessionTotalsQuery(MONTH, BUDGET, FULL),
    );
    expect(buildSessionDailyQuery(MONTH, BUDGET, modelCall)).toEqual(
      buildSessionDailyQuery(MONTH, BUDGET, FULL),
    );
    expect(buildSessionDayBoundsQuery(DAY_RANGE, BUDGET, modelCall)).toEqual(
      buildSessionDayBoundsQuery(DAY_RANGE, BUDGET, FULL),
    );
  });
});
