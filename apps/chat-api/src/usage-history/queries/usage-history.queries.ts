import type { AnalyticsComponents } from '@epam/ai-dial-typescript-sdk';
import { UsageHistoryBudgetBreakdown } from '../types/usage-history-budget-breakdown';
import type { UsageInterval } from '../usage-period';

/*
 * The only DIAL Analytics (ADAS) structured queries the usage history and
 * usage totals routes send (POST /v1/queries/execute). Each document is
 * fixed: only the window's epoch-millisecond timestamp literals and, for the
 * per-day model and served-by queries, the deployment or root names ADAS
 * itself returned vary,
 * and for a budget scope its cost object and policy (validated request input,
 * sent only as string literals). The budget's breakdown mode only chooses
 * among the documents: `model` groups by `deployment`, a root breakdown by
 * `root_deployment` (ai-dial-core#2419, ai-dial-analytics#107), and rows
 * without a root are read by their own fixed query, since `in` excludes NULL
 * and the structured `fn` has no `coalesce`.
 * Two mechanisms confine the rows to the caller: the ADAS row policies of the
 * caller's read, and OWN_ROWS_PREDICATE in every filter, a caller value ADAS
 * resolves from the request's own token (ai-dial-analytics#86), so the BFF
 * never sees a user hash. There is no SQL. Aliases carry a `usage_` prefix
 * because ADAS rejects an alias equal to a column name that projects another
 * expression. The documents have local wire types (`UsageQuery`), because the
 * SDK's `StructuredQuery` does not describe ADAS's wire format. See
 * openspec/changes/archive/2026-11-20-add-user-usage-history-api/design.md (D3),
 * openspec/changes/archive/2026-11-20-filter-usage-history-own-rows/design.md (D1),
 * openspec/changes/archive/2026-11-26-integrate-dial-analytics-sdk/design.md (D7)
 * and openspec/changes/archive/2026-12-01-add-usage-history-root-breakdown/design.md (D3, D4).
 * The totals route sends one global aggregate per window over every row a
 * budget paid for (openspec/changes/archive/2026-12-01-add-usage-spend-totals/design.md, D3).
 * The daily totals also carry each day's latest `request_time`, and Q7 sums
 * the prompt tokens of the caller's chat-completion rows at any depth
 * (openspec/changes/archive/2026-12-02-add-usage-history-freshness-and-tokens/design.md, D1, D2).
 * Every document but Q7 counts only rows with a price: the column it sums is
 * compared `ne` with a null literal (`IS NOT NULL`), so a failed or refused
 * call, which DIAL Core logs without a price (ai-dial-core#2320), counts in no
 * figure (openspec/changes/archive/2026-12-03-count-priced-usage-requests/design.md, D1).
 */

/** The ADAS entity every usage query reads. */
export const USAGE_LOG_ENTITY = 'dial_usage_log';

export const DAILY_TOTALS_LIMIT = 31;
export const MODEL_RANKING_LIMIT = 1000;
export const TOP_MODEL_COUNT = 10;
export const DAILY_TOP_MODELS_LIMIT = DAILY_TOTALS_LIMIT * TOP_MODEL_COUNT;
export const CLIENT_SPLIT_LIMIT = 100;
export const DAILY_UNATTRIBUTED_LIMIT = DAILY_TOTALS_LIMIT;
export const SERVED_BY_LIMIT = MODEL_RANKING_LIMIT;
/** A global aggregate answers exactly one row. */
export const PAID_TOTALS_LIMIT = 1;
/** Q7 is a global aggregate too. */
export const TOKEN_TOTALS_LIMIT = 1;

/** Field name of the client type contributed by the `usage_client_identity` enrichment. */
export const CLIENT_TYPE_FIELD = 'usage_client_identity.client_type';

export const DAY_ALIAS = 'usage_day';
export const SPEND_ALIAS = 'usage_spend';
export const REQUESTS_ALIAS = 'usage_requests';
export const CLIENT_ALIAS = 'usage_client';
export const SPEND_RANK_ALIAS = 'usage_spend_rank';
/** The latest `request_time` of a day bucket of the daily totals. */
export const LATEST_REQUEST_ALIAS = 'usage_latest_request';
export const DEPLOYMENT_FIELD = 'deployment';
/**
 * The deployment or route the client called in the request that started the
 * chain, on every row of that request (ai-dial-core#2419); a nullable column
 * from DIAL Analytics 0.25 (ai-dial-analytics#107).
 */
export const ROOT_DEPLOYMENT_FIELD = 'root_deployment';

/*
 * The charged budget DIAL Core writes on model rows (ai-dial-core#2308), as
 * ADAS columns (ai-dial-analytics V18). Application and router rows carry
 * none, and a budget's spend is the sum of `deployment_price` over its rows.
 */
export const BUDGET_COST_OBJECT_FIELD = 'budget_cost_object';
export const BUDGET_POLICY_FIELD = 'budget_policy';
export const BUDGET_OUTCOME_FIELD = 'budget_outcome';
export const BUDGET_FIELDS = [
  BUDGET_COST_OBJECT_FIELD,
  BUDGET_POLICY_FIELD,
  BUDGET_OUTCOME_FIELD,
] as const;
/** The outcome of a call a budget paid for; the other outcomes charge nothing. */
export const PAID_OUTCOME = 'paid';

/*
 * The usage-log columns Q7 reads. DIAL Core accounts prompt tokens the OpenAI
 * way: `prompt_tokens` includes the cache reads (`cached_prompt_tokens`) and
 * writes (`cache_creation_tokens`), both NULL when the provider reported no
 * cache details. ADAS derives `event_kind` from the request URI, so
 * `llm_call` marks every chat-completion row, of a model or an application.
 */
export const PROMPT_TOKENS_FIELD = 'prompt_tokens';
export const CACHED_PROMPT_TOKENS_FIELD = 'cached_prompt_tokens';
export const CACHE_CREATION_TOKENS_FIELD = 'cache_creation_tokens';
export const EVENT_KIND_FIELD = 'event_kind';
export const LLM_CALL_EVENT_KIND = 'llm_call';
export const TOKEN_FIELDS = [
  PROMPT_TOKENS_FIELD,
  CACHED_PROMPT_TOKENS_FIELD,
  CACHE_CREATION_TOKENS_FIELD,
  EVENT_KIND_FIELD,
] as const;

export const PROMPT_TOKENS_ALIAS = 'usage_prompt_tokens';
export const CACHED_TOKENS_ALIAS = 'usage_cached_tokens';
export const CACHE_CREATION_TOKENS_ALIAS = 'usage_cache_creation_tokens';

/** A budget as the request names it: one policy of one cost object. */
export interface UsageBudgetRequest {
  costObject: string;
  policy: string;
}

/** A budget the queries are narrowed to, with the configured breakdown mode. */
export interface UsageBudget extends UsageBudgetRequest {
  breakdown: UsageHistoryBudgetBreakdown;
}

/** Whether the budget's rows are grouped by the root the user called. */
export const isRootBreakdown = (budget?: UsageBudget): boolean =>
  budget !== undefined &&
  budget.breakdown !== UsageHistoryBudgetBreakdown.Model;

/** Whether every named root also lists the models that served it. */
export const isRootNestedBreakdown = (budget?: UsageBudget): boolean =>
  budget?.breakdown === UsageHistoryBudgetBreakdown.RootNested;

/**
 * The field the model ranking and the per-day split group on: the root in a
 * root breakdown, otherwise the deployment.
 */
export const groupField = (budget?: UsageBudget): string =>
  isRootBreakdown(budget) ? ROOT_DEPLOYMENT_FIELD : DEPLOYMENT_FIELD;

type StructuredQuery = AnalyticsComponents['schemas']['StructuredQuery'];

/*
 * The documents as ADAS's Jackson reads them. The SDK types the expression and
 * page discriminators with schema names ('FieldExpr', 'OffsetPage') where ADAS
 * expects 'field', 'fn', 'value', 'param', 'array' and 'offset', gives FnExpr
 * no args and ValueExpr no null value; only the fields that match the wire are
 * taken from StructuredQuery.
 */
interface FieldExpr {
  type: 'field';
  name: string;
}

interface FnExpr {
  type: 'fn';
  name: string;
  args: UsageExpr[];
}

interface StringValue {
  type: 'value';
  value_type: 'string';
  value: string;
}

interface TimestampValue {
  type: 'value';
  value_type: 'timestamp';
  value: string;
}

interface NullValue {
  type: 'value';
  value_type: 'null';
  value: null;
}

interface ParamExpr {
  type: 'param';
  name: string;
}

interface ArrayExpr {
  type: 'array';
  items: UsageExpr[];
}

/** An expression of a usage query document. */
export type UsageExpr =
  | FieldExpr
  | FnExpr
  | StringValue
  | TimestampValue
  | NullValue
  | ParamExpr
  | ArrayExpr;

/** One comparison of a usage query filter. */
export interface UsageComparison {
  op: 'eq' | 'ne' | 'ge' | 'lt' | 'in';
  args: UsageExpr[];
}

/** The filter of a usage query: a conjunction of comparisons. */
export interface UsageFilter {
  op: 'and';
  args: UsageComparison[];
}

/** One output column of a usage query. */
export interface UsageColumn {
  expr: UsageExpr;
  as: string;
}

/** The offset page every usage query requests. */
export interface UsageOffsetPage {
  type: 'offset';
  offset: number;
  limit: number;
}

/** A usage query document exactly as it is sent to ADAS. */
export interface UsageQuery extends Required<
  Pick<StructuredQuery, 'entity' | 'mode' | 'group_by' | 'sort'>
> {
  filter: UsageFilter;
  select: UsageColumn[];
  page: UsageOffsetPage;
}

/**
 * Returns the usage query as the SDK's request body type, unchanged. This is
 * the one cast of the chain: the SDK's discriminator types do not describe
 * ADAS's wire format (see the types above).
 */
export const toStructuredQuery = (query: UsageQuery): StructuredQuery =>
  query as unknown as StructuredQuery;

const field = (name: string): FieldExpr => ({ type: 'field', name });

const fn = (name: string, ...args: UsageExpr[]): FnExpr => ({
  type: 'fn',
  name,
  args,
});

const stringValue = (value: string): StringValue => ({
  type: 'value',
  value_type: 'string',
  value,
});

const timestampValue = (instant: Date): TimestampValue => ({
  type: 'value',
  value_type: 'timestamp',
  value: String(instant.getTime()),
});

const nullValue = (): NullValue => ({
  type: 'value',
  value_type: 'null',
  value: null,
});

/* `eq` against a null literal renders `IS NULL` in ADAS. */
const isNull = (name: string): UsageComparison => ({
  op: 'eq',
  args: [field(name), nullValue()],
});

/* `ne` against a null literal renders `IS NOT NULL` in ADAS. */
const isNotNull = (name: string): UsageComparison => ({
  op: 'ne',
  args: [field(name), nullValue()],
});

const ROOT_SPAN_PREDICATE: UsageComparison = isNull('parent_deployment');

/**
 * The caller's own rows: ADAS compares `user_hash` with the hash of whoever
 * runs the query, so a caller whose role reads every row (an administrator)
 * still gets only its own, and a caller without a hash matches no row. A
 * top-level conjunct of every filter, so nothing else in it can widen it.
 */
export const OWN_ROWS_PREDICATE: UsageComparison = {
  op: 'eq',
  args: [field('user_hash'), { type: 'param', name: 'caller.user_hash' }],
};

const equals = (name: string, value: string): UsageComparison => ({
  op: 'eq',
  args: [field(name), stringValue(value)],
});

/*
 * User scope counts each request once, on its root span. Budget scope counts
 * the model rows the budget paid for, wherever they sit in the chain. Both
 * count only rows with a price (countedScope); Q7 reads this scope alone.
 */
const scopePredicates = (budget?: UsageBudget): UsageComparison[] =>
  budget
    ? [
        equals(BUDGET_COST_OBJECT_FIELD, budget.costObject),
        equals(BUDGET_POLICY_FIELD, budget.policy),
        equals(BUDGET_OUTCOME_FIELD, PAID_OUTCOME),
      ]
    : [ROOT_SPAN_PREDICATE];

/*
 * The window bounds, then the caller's own rows, then the scope conjuncts,
 * then any extra conjunct; this order is part of every fixed document.
 */
const windowFilter = (
  window: UsageInterval,
  scope: readonly UsageComparison[],
  ...extra: UsageComparison[]
): UsageFilter => ({
  op: 'and',
  args: [
    { op: 'ge', args: [field('request_time'), timestampValue(window.from)] },
    { op: 'lt', args: [field('request_time'), timestampValue(window.to)] },
    OWN_ROWS_PREDICATE,
    ...scope,
    ...extra,
  ],
});

/*
 * A root span's `total_price` includes the calls it made; a model row's
 * `deployment_price` is what its budget was charged.
 */
const priceColumn = (budget?: UsageBudget): string =>
  budget ? 'deployment_price' : 'total_price';

const priceField = (budget?: UsageBudget): FieldExpr =>
  field(priceColumn(budget));

/*
 * The rows Q1-Q6 count: the scope, then a price on the column they sum. A
 * failed or refused call has none, nor has a call to a model without pricing.
 */
const countedScope = (budget?: UsageBudget): UsageComparison[] => [
  ...scopePredicates(budget),
  isNotNull(priceColumn(budget)),
];

const DAY_SELECT: UsageColumn = {
  expr: fn(
    'to_string',
    fn('date_trunc', stringValue('day'), field('request_time')),
  ),
  as: DAY_ALIAS,
};

/* `to_string` returns the exact decimal text, so money is never a float in transit. */
const spendSelect = (price: FieldExpr): UsageColumn => ({
  expr: fn('to_string', fn('sum', price)),
  as: SPEND_ALIAS,
});

/*
 * Numeric twin of SPEND_SELECT, used only to sort: sorting the decimal text
 * would order "10.5" before "9.1".
 */
const spendRankSelect = (budget?: UsageBudget): UsageColumn => ({
  expr: fn('sum', priceField(budget)),
  as: SPEND_RANK_ALIAS,
});

const REQUESTS_SELECT: UsageColumn = { expr: fn('count'), as: REQUESTS_ALIAS };

/*
 * The text of the latest request of a day, as ClickHouse `toString` renders
 * it, so the cell never depends on how JSON serializes a timestamp.
 */
const LATEST_REQUEST_SELECT: UsageColumn = {
  expr: fn('to_string', fn('max', field('request_time'))),
  as: LATEST_REQUEST_ALIAS,
};

const page = (limit: number): UsageOffsetPage => ({
  type: 'offset',
  offset: 0,
  limit,
});

/** Q1: spend, requests and the latest request per UTC day of the window. */
export const buildDailyTotalsQuery = (
  window: UsageInterval,
  budget?: UsageBudget,
): UsageQuery => ({
  entity: USAGE_LOG_ENTITY,
  mode: 'aggregate',
  filter: windowFilter(window, countedScope(budget)),
  select: [
    DAY_SELECT,
    spendSelect(priceField(budget)),
    REQUESTS_SELECT,
    LATEST_REQUEST_SELECT,
  ],
  group_by: [DAY_ALIAS],
  sort: [{ field: DAY_ALIAS, dir: 'asc' }],
  page: page(DAILY_TOTALS_LIMIT),
});

/*
 * Q2: every group of the window, ranked by spend: the root deployments of the
 * user scope, the models a budget paid for, or the roots of a root breakdown
 * (one of them null for the rows without a root).
 */
export const buildModelRankingQuery = (
  window: UsageInterval,
  budget?: UsageBudget,
): UsageQuery => {
  const group = groupField(budget);
  return {
    entity: USAGE_LOG_ENTITY,
    mode: 'aggregate',
    filter: windowFilter(window, countedScope(budget)),
    select: [
      { expr: field(group), as: group },
      spendSelect(priceField(budget)),
      spendRankSelect(budget),
      REQUESTS_SELECT,
    ],
    group_by: [group],
    sort: [
      { field: SPEND_RANK_ALIAS, dir: 'desc', nulls: 'last' },
      { field: REQUESTS_ALIAS, dir: 'desc' },
      { field: group, dir: 'asc' },
    ],
    page: page(MODEL_RANKING_LIMIT),
  };
};

/** Q3: spend and requests per UTC day for the already-ranked top groups. */
export const buildDailyTopModelsQuery = (
  window: UsageInterval,
  deployments: readonly string[],
  budget?: UsageBudget,
): UsageQuery => {
  if (deployments.length === 0 || deployments.length > TOP_MODEL_COUNT) {
    throw new Error(
      `The per-day model query takes 1 to ${TOP_MODEL_COUNT} deployments, got ${deployments.length}`,
    );
  }
  const group = groupField(budget);
  return {
    entity: USAGE_LOG_ENTITY,
    mode: 'aggregate',
    filter: windowFilter(window, countedScope(budget), {
      op: 'in',
      args: [
        field(group),
        { type: 'array', items: deployments.map(stringValue) },
      ],
    }),
    select: [
      DAY_SELECT,
      { expr: field(group), as: group },
      spendSelect(priceField(budget)),
      REQUESTS_SELECT,
    ],
    group_by: [DAY_ALIAS, group],
    sort: [
      { field: DAY_ALIAS, dir: 'asc' },
      { field: group, dir: 'asc' },
    ],
    page: page(DAILY_TOP_MODELS_LIMIT),
  };
};

/*
 * Q5, root breakdown only: spend and requests per UTC day of the budget's
 * paid rows without a root, which Q3's `in` cannot match.
 */
export const buildDailyUnattributedQuery = (
  window: UsageInterval,
  budget: UsageBudget | undefined,
): UsageQuery => {
  if (!isRootBreakdown(budget)) {
    throw new Error(
      'The per-day query without a root takes a budget in a root breakdown',
    );
  }
  return {
    entity: USAGE_LOG_ENTITY,
    mode: 'aggregate',
    filter: windowFilter(
      window,
      countedScope(budget),
      isNull(ROOT_DEPLOYMENT_FIELD),
    ),
    select: [DAY_SELECT, spendSelect(priceField(budget)), REQUESTS_SELECT],
    group_by: [DAY_ALIAS],
    sort: [{ field: DAY_ALIAS, dir: 'asc' }],
    page: page(DAILY_UNATTRIBUTED_LIMIT),
  };
};

/** Q4: spend and requests per client type from the client-identity enrichment. */
export const buildClientSplitQuery = (
  window: UsageInterval,
  budget?: UsageBudget,
): UsageQuery => ({
  entity: USAGE_LOG_ENTITY,
  mode: 'aggregate',
  filter: windowFilter(window, countedScope(budget)),
  select: [
    { expr: field(CLIENT_TYPE_FIELD), as: CLIENT_ALIAS },
    spendSelect(priceField(budget)),
    spendRankSelect(budget),
    REQUESTS_SELECT,
  ],
  group_by: [CLIENT_ALIAS],
  sort: [{ field: SPEND_RANK_ALIAS, dir: 'desc', nulls: 'last' }],
  page: page(CLIENT_SPLIT_LIMIT),
});

/*
 * Q6, root_nested only: spend and requests of every model that served one of
 * the already-ranked top roots, highest spend first, so a full page cuts the
 * lowest-spend (root, model) pairs.
 */
export const buildServedByQuery = (
  window: UsageInterval,
  roots: readonly string[],
  budget: UsageBudget | undefined,
): UsageQuery => {
  if (!isRootNestedBreakdown(budget)) {
    throw new Error(
      'The served-by query takes a budget in the root_nested breakdown',
    );
  }
  if (roots.length === 0 || roots.length > TOP_MODEL_COUNT) {
    throw new Error(
      `The served-by query takes 1 to ${TOP_MODEL_COUNT} roots, got ${roots.length}`,
    );
  }
  return {
    entity: USAGE_LOG_ENTITY,
    mode: 'aggregate',
    filter: windowFilter(window, countedScope(budget), {
      op: 'in',
      args: [
        field(ROOT_DEPLOYMENT_FIELD),
        { type: 'array', items: roots.map(stringValue) },
      ],
    }),
    select: [
      { expr: field(ROOT_DEPLOYMENT_FIELD), as: ROOT_DEPLOYMENT_FIELD },
      { expr: field(DEPLOYMENT_FIELD), as: DEPLOYMENT_FIELD },
      spendSelect(priceField(budget)),
      spendRankSelect(budget),
      REQUESTS_SELECT,
    ],
    group_by: [ROOT_DEPLOYMENT_FIELD, DEPLOYMENT_FIELD],
    sort: [
      { field: SPEND_RANK_ALIAS, dir: 'desc', nulls: 'last' },
      { field: REQUESTS_ALIAS, dir: 'desc' },
      { field: ROOT_DEPLOYMENT_FIELD, dir: 'asc' },
      { field: DEPLOYMENT_FIELD, dir: 'asc' },
    ],
    page: page(SERVED_BY_LIMIT),
  };
};

/*
 * The totals scope: every priced model row a budget paid for, whatever its
 * cost object and policy. Core charges each call to one budget, and
 * application and router rows carry no outcome, so every paid call counts
 * once. Core sets `paid` at the budget check, before the upstream call, so a
 * call that fails after it keeps the outcome but has no price: the price test
 * leaves it out.
 */
const PAID_SCOPE: readonly UsageComparison[] = [
  equals(BUDGET_OUTCOME_FIELD, PAID_OUTCOME),
  isNotNull('deployment_price'),
];

/**
 * T1: spend and requests of every priced call any budget paid for in the
 * window, as one global aggregate row (no `group_by`: ADAS then answers one
 * row even when no row matches).
 */
export const buildPaidSpendTotalsQuery = (
  window: UsageInterval,
): UsageQuery => ({
  entity: USAGE_LOG_ENTITY,
  mode: 'aggregate',
  filter: windowFilter(window, PAID_SCOPE),
  select: [spendSelect(field('deployment_price')), REQUESTS_SELECT],
  group_by: [],
  sort: [],
  page: page(PAID_TOTALS_LIMIT),
});

/*
 * Q7's scope: the budget's paid rows, or without a budget every row of the
 * caller at any depth. Unlike the other figures it has no root-span
 * predicate, because an application's root row carries only the tokens the
 * application reports itself, not those of the models it called.
 */
const tokenScope = (budget?: UsageBudget): UsageComparison[] =>
  budget ? scopePredicates(budget) : [];

/**
 * Q7: the window's sums of prompt, cached and cache-creation tokens over the
 * caller's chat-completion rows (`event_kind = 'llm_call'`), as one global
 * aggregate row. The breakdown mode does not change it: it groups nothing.
 */
export const buildTokenTotalsQuery = (
  window: UsageInterval,
  budget?: UsageBudget,
): UsageQuery => ({
  entity: USAGE_LOG_ENTITY,
  mode: 'aggregate',
  filter: windowFilter(
    window,
    tokenScope(budget),
    equals(EVENT_KIND_FIELD, LLM_CALL_EVENT_KIND),
  ),
  select: [
    { expr: fn('sum', field(PROMPT_TOKENS_FIELD)), as: PROMPT_TOKENS_ALIAS },
    {
      expr: fn('sum', field(CACHED_PROMPT_TOKENS_FIELD)),
      as: CACHED_TOKENS_ALIAS,
    },
    {
      expr: fn('sum', field(CACHE_CREATION_TOKENS_FIELD)),
      as: CACHE_CREATION_TOKENS_ALIAS,
    },
  ],
  group_by: [],
  sort: [],
  page: page(TOKEN_TOTALS_LIMIT),
});
