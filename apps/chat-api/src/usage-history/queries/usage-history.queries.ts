import type { AnalyticsComponents } from '@epam/ai-dial-typescript-sdk';
import { UsageHistoryBudgetBreakdown } from '../types/usage-history-budget-breakdown';
import { UsageSessionsModelCall } from '../types/usage-sessions-model-call';
import { UsageSessionsSort } from '../types/usage-sessions-sort';
import type { UsageInterval } from '../usage-period';

/*
 * The only DIAL Analytics (ADAS) structured queries the usage history and
 * usage totals routes send (POST /v1/queries/execute). Each document is
 * fixed: only the window's epoch-millisecond timestamp literals and, for the
 * per-day model and served-by queries, the deployment or root names ADAS
 * itself returned vary,
 * and for a budget scope its cost object and policy, or its instance id
 * (validated request input, sent only as string literals; an instance's rows:
 * openspec/changes/archive/2026-12-16-narrow-usage-by-budget-instance/design.md,
 * D2). The budget's breakdown mode only chooses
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
 * the prompt tokens of the caller's priced model rows other than embedding
 * calls at any depth, whatever their `event_kind`
 * (openspec/changes/archive/2026-12-02-add-usage-history-freshness-and-tokens/design.md, D1, D2;
 * openspec/changes/archive/2026-12-04-count-history-tokens-of-priced-model-rows/design.md, D1, D2).
 * Q8 splits the top ten client types of Q4 per day, over Q4's rows
 * (openspec/changes/archive/2026-12-10-add-daily-usage-groups/design.md, D1).
 * A failed call is still a request, so a budget's documents and the totals
 * count every row the budget paid for, with or without a price; DIAL Core logs
 * a failed or refused call without one (ai-dial-core#2320), and a refused call
 * has another outcome. Only Q7 tests a
 * price, compared `ne` with a null literal (`IS NOT NULL`). The whole history
 * counts every root call that reached a deployment, whatever its kind
 * (openspec/changes/archive/2026-12-16-count-failed-usage-requests/design.md, D1-D3).
 * S5 reads the first and last request of each session per day, one range of whole days at a time
 * (openspec/changes/archive/2026-12-10-add-daily-usage-groups/design.md, D4).
 * The sessions route sends S1-S3: the caller's sessions of the window (grouped
 * by the `usage_client_identity` session id), the window totals with and
 * without a session id, and the distinct sessions per day, all over the model
 * calls at any depth (the rule of the ADAS sessions rollup, failed and refused
 * calls included, plus every priced row); then S4, the MCP rows of the listed
 * sessions, as MCP rows are no model calls
 * (openspec/changes/archive/2026-12-03-add-usage-sessions-api/design.md, D2;
 * openspec/changes/archive/2026-12-18-read-sessions-from-daily-rollup/design.md, D4).
 * The history and totals documents also read the per-user hourly rollup when
 * the caller's schema lists it: the same documents through HOURLY_SOURCE, with
 * the window on `hour`, `spend` in every scope, and Q7's priced-row conjunct on
 * `spend`
 * (openspec/changes/archive/2026-12-16-read-usage-from-hourly-rollup/design.md, D2-D6).
 * Every measure of the rollup adds up over its keys, so a history reads it with
 * three combined documents: H1 by day and group stands for Q1, Q2, Q3 and Q5, H2
 * by day and client type for Q4 and Q8, and H3 for Q6 without its list of roots.
 * The separate documents answer only for a combined page that is full
 * (openspec/changes/archive/2026-12-17-reduce-usage-history-queries/design.md, D1, D4).
 * The sessions route reads the per-user daily sessions rollup when the
 * caller's schema lists it, with documents of its own (R1-R5): the page, the
 * totals, the (day, session) bounds, which over the whole window also give the
 * daily series, the per-day sessions read only after a full bounds page, and
 * the MCP sum. Each puts the own-rows predicate first
 * (openspec/changes/archive/2026-12-18-read-sessions-from-daily-rollup/design.md, D2, D3).
 * The page (S1, R1) also varies by the request's sort and size: its sort key
 * (the latest request, a numeric spend rank or the call count, then the
 * session id), the spend rank column for a spend sort, `limit + 1` rows,
 * and on a later page a `having` that keeps the sessions after the cursor's
 * key and id; without them it is the document above
 * (openspec/changes/archive/2026-12-22-add-usage-sessions-paging/design.md, D1, D5).
 */

/** The ADAS entity the sessions documents and the log path read. */
export const USAGE_LOG_ENTITY = 'dial_usage_log';

export const DAILY_TOTALS_LIMIT = 31;
export const MODEL_RANKING_LIMIT = 1000;
export const TOP_MODEL_COUNT = 10;
export const DAILY_TOP_MODELS_LIMIT = DAILY_TOTALS_LIMIT * TOP_MODEL_COUNT;
export const CLIENT_SPLIT_LIMIT = 100;
/** Client types the per-day client split (Q8) lists by name; the rest fold into `other`. */
export const DAILY_TOP_CLIENT_COUNT = TOP_MODEL_COUNT;
export const DAILY_CLIENT_SPLIT_LIMIT =
  DAILY_TOTALS_LIMIT * DAILY_TOP_CLIENT_COUNT;
export const DAILY_UNATTRIBUTED_LIMIT = DAILY_TOTALS_LIMIT;
export const SERVED_BY_LIMIT = MODEL_RANKING_LIMIT;
/** The page of a combined rollup document (H1-H3), the most rows ADAS answers; a full one is never used. */
export const COMBINED_PAGE_LIMIT = 1000;
/** A global aggregate answers exactly one row. */
export const PAID_TOTALS_LIMIT = 1;
/** Q7 is a global aggregate too. */
export const TOKEN_TOTALS_LIMIT = 1;

/** Field name of the client type contributed by the `usage_client_identity` enrichment. */
export const CLIENT_TYPE_FIELD = 'usage_client_identity.client_type';
/** Client name for counted rows the client-identity enrichment has no value for. */
export const UNKNOWN_CLIENT = 'unknown';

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
 * from DIAL Analytics 0.24 (ai-dial-analytics#107).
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
/**
 * The id of the assignment that granted the budget, `<costObject>/<id>`; empty
 * for a self-applying policy, whose instance id is its policy path. Nullable
 * and sensitive in ADAS.
 */
export const BUDGET_ASSIGNMENT_FIELD = 'budget_assignment';

/**
 * The budget columns a request for one budget instance reads. The cost object
 * is not one of them: every instance id starts with it.
 */
const BUDGET_INSTANCE_FIELDS = [
  BUDGET_ASSIGNMENT_FIELD,
  BUDGET_POLICY_FIELD,
  BUDGET_OUTCOME_FIELD,
] as const;

/** The outcome of a call a budget paid for; the other outcomes charge nothing. */
export const PAID_OUTCOME = 'paid';
/**
 * A model row's own price, what its budget was charged. DIAL Core writes it
 * only for a call whose own cost is positive.
 */
export const DEPLOYMENT_PRICE_FIELD = 'deployment_price';

/*
 * The usage-log columns Q7 reads. DIAL Core accounts prompt tokens the OpenAI
 * way: `prompt_tokens` includes the cache reads (`cached_prompt_tokens`) and
 * writes (`cache_creation_tokens`), both NULL when the provider reported no
 * cache details. ADAS derives `event_kind` from the request URI: it marks
 * `/chat/completions` rows `llm_call` but Messages and Responses rows `''`
 * (ai-dial-analytics#12), so Q7 reads it only to leave embedding calls out.
 * It tests `deployment_price`, which no other user-scope document names, so
 * that column is one Q7 needs too.
 */
export const PROMPT_TOKENS_FIELD = 'prompt_tokens';
export const CACHED_PROMPT_TOKENS_FIELD = 'cached_prompt_tokens';
export const CACHE_CREATION_TOKENS_FIELD = 'cache_creation_tokens';
export const EVENT_KIND_FIELD = 'event_kind';
export const TOKEN_FIELDS = [
  PROMPT_TOKENS_FIELD,
  CACHED_PROMPT_TOKENS_FIELD,
  CACHE_CREATION_TOKENS_FIELD,
  EVENT_KIND_FIELD,
  DEPLOYMENT_PRICE_FIELD,
] as const;

export const PROMPT_TOKENS_ALIAS = 'usage_prompt_tokens';
export const CACHED_TOKENS_ALIAS = 'usage_cached_tokens';
export const CACHE_CREATION_TOKENS_ALIAS = 'usage_cache_creation_tokens';

/** A budget named by its policy: one policy of one cost object. */
interface UsageBudgetPolicyRequest {
  costObject: string;
  policy: string;
}

/**
 * A budget named by its instance id, which stays the same when its assignment
 * is pointed at another policy.
 */
interface UsageBudgetInstanceRequest {
  budget: string;
}

/** A budget as the request names it, in exactly one of the two ways. */
export type UsageBudgetRequest =
  UsageBudgetPolicyRequest | UsageBudgetInstanceRequest;

/** A budget the queries are narrowed to, with the configured breakdown mode. */
export type UsageBudget = UsageBudgetRequest & {
  breakdown: UsageHistoryBudgetBreakdown;
};

/**
 * The budget a request's query parameters name, undefined for none. The query
 * DTOs let through `budget` alone or `costObject` with `policy`.
 */
export const toBudgetRequest = ({
  budget,
  costObject,
  policy,
}: {
  budget?: string;
  costObject?: string;
  policy?: string;
}): UsageBudgetRequest | undefined => {
  if (budget !== undefined) return { budget };
  return costObject !== undefined && policy !== undefined
    ? { costObject, policy }
    : undefined;
};

/** Whether the request names the budget by its instance id. */
export const isBudgetInstance = (
  budget: UsageBudgetRequest,
): budget is UsageBudgetInstanceRequest => 'budget' in budget;

/** The budget columns the request's documents name. */
export const budgetFields = (budget: UsageBudgetRequest): readonly string[] =>
  isBudgetInstance(budget) ? BUDGET_INSTANCE_FIELDS : BUDGET_FIELDS;

/**
 * How one request groups its spend: a budget by its breakdown mode, the whole
 * history by the source's own rule (the log's root spans by `deployment`, the
 * rollup by `root_deployment`, with a root mode's rules). See
 * openspec/changes/archive/2026-12-16-read-usage-from-hourly-rollup/design.md (D4).
 */
export const groupingOf = (
  budget: UsageBudget | undefined,
  source: UsageSource,
): UsageHistoryBudgetBreakdown => budget?.breakdown ?? source.userGrouping;

/** Whether the request's rows are grouped by the root the user called. */
export const isRootBreakdown = (
  budget: UsageBudget | undefined,
  source: UsageSource,
): boolean => groupingOf(budget, source) !== UsageHistoryBudgetBreakdown.Model;

/** Whether every named root also lists the models that served it. */
export const isRootNestedBreakdown = (
  budget: UsageBudget | undefined,
  source: UsageSource,
): boolean =>
  groupingOf(budget, source) === UsageHistoryBudgetBreakdown.RootNested;

/*
 * The per-user hourly rollup of the recommended ADAS catalog, filled every 5
 * minutes by its `user_usage_rollup` pipeline: one row per user, UTC hour,
 * root deployment, deployment, client type and budget fields, sorted by
 * `user_hash` first. `spend` is the sum of `deployment_price`, `requests` the
 * top-level requests and `calls` every call at any depth; its token columns
 * leave out embedding calls. The history and totals routes read it when the
 * caller's schema lists the columns of the request
 * (openspec/changes/archive/2026-12-16-read-usage-from-hourly-rollup/design.md, D1, D2).
 */
export const USAGE_HOURLY_ENTITY = 'user_usage_hourly';
export const HOUR_FIELD = 'hour';
export const SPEND_FIELD = 'spend';
/** The rollup's top-level requests: the user scope's request count. */
export const HOURLY_USER_REQUESTS_FIELD = 'requests';
/** The rollup's calls at any depth: the budget scope's and the totals' request count. */
export const HOURLY_PAID_CALLS_FIELD = 'calls';
export const HOURLY_CLIENT_TYPE_FIELD = 'client_type';
/**
 * The client of the request that started the chain, on every row of both
 * rollups of ai-dial-analytics#134: a root call's own client type, `scheduler`
 * or `chat` for a nested call with such a conversation id, else its own.
 */
export const ROOT_CLIENT_TYPE_FIELD = 'root_client_type';
/** The rollup's token columns the token totals sum; without any of them `tokens` is omitted. */
export const HOURLY_TOKEN_FIELDS = [
  PROMPT_TOKENS_FIELD,
  CACHED_PROMPT_TOKENS_FIELD,
  CACHE_CREATION_TOKENS_FIELD,
] as const;

const OWN_ROWS_FIELD = 'user_hash';
const HOURLY_BASE_FIELDS = [OWN_ROWS_FIELD, HOUR_FIELD] as const;

/** The rollup columns the totals route requires; `budget_policy` is not one of them. */
export const HOURLY_TOTALS_FIELDS = [
  ...HOURLY_BASE_FIELDS,
  BUDGET_OUTCOME_FIELD,
  SPEND_FIELD,
  HOURLY_PAID_CALLS_FIELD,
] as const;

/**
 * The rollup columns a history request requires: without any of them it reads
 * `dial_usage_log`. The user scope groups by the root and tests `deployment`
 * (HOURLY_SOURCE); a budget groups by the field of its breakdown mode, both in
 * `root_nested`.
 */
export const hourlyHistoryFields = (budget?: UsageBudget): string[] => {
  if (!budget) {
    return [
      ...HOURLY_BASE_FIELDS,
      ROOT_DEPLOYMENT_FIELD,
      DEPLOYMENT_FIELD,
      SPEND_FIELD,
      HOURLY_USER_REQUESTS_FIELD,
    ];
  }
  const groups = isRootNestedBreakdown(budget, HOURLY_SOURCE)
    ? [ROOT_DEPLOYMENT_FIELD, DEPLOYMENT_FIELD]
    : [groupField(budget, HOURLY_SOURCE)];
  return [
    ...HOURLY_BASE_FIELDS,
    ...budgetFields(budget),
    SPEND_FIELD,
    HOURLY_PAID_CALLS_FIELD,
    ...groups,
  ];
};

/**
 * The field the model ranking and the per-day split group on: the root in a
 * root breakdown, otherwise the deployment.
 */
export const groupField = (
  budget: UsageBudget | undefined,
  source: UsageSource,
): string =>
  isRootBreakdown(budget, source) ? ROOT_DEPLOYMENT_FIELD : DEPLOYMENT_FIELD;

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
  /*
   * Argument-level deduplication (`count(DISTINCT x)`), which ADAS accepts on
   * `count`, `sum` and `avg`. Written only when true, so a document without it
   * is byte-identical to one built before the key existed.
   */
  distinct?: true;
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

interface IntegerValue {
  type: 'value';
  value_type: 'integer';
  value: string;
}

/* A 64-bit integer literal: a later session page's call-count key. */
interface LongValue {
  type: 'value';
  value_type: 'long';
  value: string;
}

/* An exact decimal literal: a later session page's spend key, as ADAS wrote it. */
interface DecimalValue {
  type: 'value';
  value_type: 'decimal';
  value: string;
}

interface NullValue {
  type: 'value';
  value_type: 'null';
  value: null;
}

interface BooleanValue {
  type: 'value';
  value_type: 'boolean';
  value: 'true' | 'false';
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
  | IntegerValue
  | LongValue
  | DecimalValue
  | NullValue
  | BooleanValue
  | ParamExpr
  | ArrayExpr;

/** One comparison of a usage query filter. */
export interface UsageComparison {
  op: 'eq' | 'ne' | 'ge' | 'gt' | 'le' | 'lt' | 'in';
  args: UsageExpr[];
}

/** Conditions joined inside a filter. */
interface UsageLogical {
  op: 'and' | 'or';
  args: UsageCondition[];
}

/** One conjunct of a usage query filter. */
export type UsageCondition = UsageComparison | UsageLogical;

/** The filter of a usage query: a conjunction. */
export interface UsageFilter {
  op: 'and';
  args: UsageCondition[];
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
  /*
   * A condition on the groups, over the select aliases; only a later session
   * page has one, so every other document is byte-identical to one built
   * before the key existed.
   */
  having?: UsageCondition;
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

const integerValue = (value: number): IntegerValue => ({
  type: 'value',
  value_type: 'integer',
  value: String(value),
});

const longValue = (value: string): LongValue => ({
  type: 'value',
  value_type: 'long',
  value,
});

const decimalValue = (value: string): DecimalValue => ({
  type: 'value',
  value_type: 'decimal',
  value,
});

const nullValue = (): NullValue => ({
  type: 'value',
  value_type: 'null',
  value: null,
});

const booleanValue = (value: boolean): BooleanValue => ({
  type: 'value',
  value_type: 'boolean',
  value: value ? 'true' : 'false',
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

/* A text column that holds '' where the row has no value; `ne ''` also drops NULL. */
const isNotEmpty = (name: string): UsageComparison => ({
  op: 'ne',
  args: [field(name), stringValue('')],
});

/*
 * The rows of one budget instance: those its assignment granted, whatever the
 * policy was then, or those of the self-applying policy with that path. The
 * empty-assignment test keeps a policy's path from matching the rows of its
 * assignments. One conjunct among the others, so it never widens the own rows.
 */
const instanceCondition = (
  instance: string,
  noAssignment: UsageCondition,
): UsageLogical => ({
  op: 'or',
  args: [
    equals(BUDGET_ASSIGNMENT_FIELD, instance),
    {
      op: 'and',
      args: [noAssignment, equals(BUDGET_POLICY_FIELD, instance)],
    },
  ],
});

/*
 * User scope counts each request once, on its root span. Budget scope counts
 * the model rows the budget paid for, wherever they sit in the chain, failed
 * ones included (countedScope): DIAL Core sets `paid` at the budget check,
 * before the upstream call, and a refused call has another outcome. Q7 adds a
 * test of the model price (pricedModelScope).
 */
const budgetPredicates = (
  budget: UsageBudgetRequest,
  noAssignment: UsageCondition,
): UsageCondition[] => [
  ...(isBudgetInstance(budget)
    ? [instanceCondition(budget.budget, noAssignment)]
    : [
        equals(BUDGET_COST_OBJECT_FIELD, budget.costObject),
        equals(BUDGET_POLICY_FIELD, budget.policy),
      ]),
  equals(BUDGET_OUTCOME_FIELD, PAID_OUTCOME),
];

/**
 * Where the history and totals documents read their rows, and the parts of a
 * document that differ between the usage log and the hourly rollup. Aliases,
 * scope conjuncts and the own-rows predicate are the same on both. See
 * openspec/changes/archive/2026-12-16-read-usage-from-hourly-rollup/design.md (D2).
 */
export interface UsageSource {
  /** The ADAS entity every document reads. */
  entity: string;
  /** The timestamp field the window bounds compare. */
  timeField: string;
  /**
   * The money column summed over a budget's paid rows. Only the token totals
   * test it for null, the priced-row conjunct (pricedModelScope).
   */
  paidSpendField: string;
  /** The request count of a budget's paid rows. */
  paidRequests: UsageExpr;
  /**
   * The whole history's conjuncts after the own rows: rows that name a
   * deployment, on the log root spans only.
   */
  userScope: readonly UsageComparison[];
  /** The money column the whole history sums. */
  userSpendField: string;
  /** The whole history's request count. */
  userRequests: UsageExpr;
  /** How the whole history groups `byModel` (D4). */
  userGrouping: UsageHistoryBudgetBreakdown;
  /** The value `root_deployment` holds on a row without a root. */
  noRootValue: null | '';
  /** The row was paid by a budget without an assignment. */
  noAssignment: UsageCondition;
  /** The client-type field the client split groups on. */
  clientField: string;
  /** Whether the daily totals carry each day's latest request time. */
  hasLatestRequest: boolean;
  /** Whether a history reads its rows with the combined documents (H1-H3). */
  hasCombinedReads: boolean;
  /** One token sum of the token totals. */
  tokenSum: (column: string, as: string) => UsageColumn;
}

/** Every document as it reads `dial_usage_log`, the call-level usage log. */
export const LOG_SOURCE: UsageSource = {
  entity: USAGE_LOG_ENTITY,
  timeField: 'request_time',
  paidSpendField: DEPLOYMENT_PRICE_FIELD,
  paidRequests: fn('count'),
  /*
   * The rollup's rule, so both sources count the same requests, failed ones
   * included (openspec/changes/archive/2026-12-16-count-failed-usage-requests/design.md, D2). A
   * request that reached no deployment holds '' there, a name the ranking
   * could not list.
   */
  userScope: [ROOT_SPAN_PREDICATE, isNotEmpty(DEPLOYMENT_FIELD)],
  /* A root span's `total_price` includes the calls it made. */
  userSpendField: 'total_price',
  userRequests: fn('count'),
  userGrouping: UsageHistoryBudgetBreakdown.Model,
  noRootValue: null,
  noAssignment: isNull(BUDGET_ASSIGNMENT_FIELD),
  clientField: CLIENT_TYPE_FIELD,
  hasLatestRequest: true,
  hasCombinedReads: false,
  tokenSum: (column, as) => nonEmbeddingTokenSum(column, as),
};

/**
 * Every document as it reads `user_usage_hourly`: `spend` is already the sum
 * of `deployment_price`, and a budget's paid calls at any depth are `calls`.
 */
export const HOURLY_SOURCE: UsageSource = {
  entity: USAGE_HOURLY_ENTITY,
  timeField: HOUR_FIELD,
  paidSpendField: SPEND_FIELD,
  paidRequests: fn('sum', field(HOURLY_PAID_CALLS_FIELD)),
  /*
   * An application's own row has no `spend` but carries the request, so no
   * price is tested. A request that reached no deployment has no `deployment`
   * and is not counted, as on the log.
   */
  userScope: [isNotEmpty(DEPLOYMENT_FIELD)],
  /* The chain's `deployment_price`: `total_price` is often empty on a root. */
  userSpendField: SPEND_FIELD,
  userRequests: fn('sum', field(HOURLY_USER_REQUESTS_FIELD)),
  userGrouping: UsageHistoryBudgetBreakdown.Root,
  /* The rollup stores the null root of the log as '' (seen on dev). */
  noRootValue: '',
  /*
   * The rollup stores a missing assignment as '' (ai-dial-analytics#134); the
   * NULL test stays, so the documents are those a table created by hand before
   * it reads correctly too.
   */
  noAssignment: {
    op: 'or',
    args: [
      isNull(BUDGET_ASSIGNMENT_FIELD),
      equals(BUDGET_ASSIGNMENT_FIELD, ''),
    ],
  },
  clientField: HOURLY_CLIENT_TYPE_FIELD,
  hasLatestRequest: false,
  hasCombinedReads: true,
  /* The rollup's token columns already leave out embedding calls. */
  tokenSum: (column, as) => ({ expr: fn('sum', field(column)), as }),
};

/**
 * The hourly rollup when the caller's schema lists `root_client_type`: the
 * client documents group by the client that started the request, so a nested
 * call counts under its root's client, as on the log. Every other document is
 * HOURLY_SOURCE's. See
 * openspec/changes/archive/2026-12-18-read-sessions-from-daily-rollup/design.md (D7).
 */
export const HOURLY_ROOT_CLIENT_SOURCE: UsageSource = {
  ...HOURLY_SOURCE,
  clientField: ROOT_CLIENT_TYPE_FIELD,
};

/*
 * The window bounds, then the caller's own rows, then the scope conjuncts,
 * then any extra conjunct; this order is part of every fixed document. A
 * rollup window counts every UTC hour that starts inside it (design D6).
 */
const sourceWindowFilter = (
  source: UsageSource,
  window: UsageInterval,
  scope: readonly UsageCondition[],
  ...extra: UsageCondition[]
): UsageFilter => ({
  op: 'and',
  args: [
    { op: 'ge', args: [field(source.timeField), timestampValue(window.from)] },
    { op: 'lt', args: [field(source.timeField), timestampValue(window.to)] },
    OWN_ROWS_PREDICATE,
    ...scope,
    ...extra,
  ],
});

/* The window filter of a document that reads only `dial_usage_log`. */
const windowFilter = (
  window: UsageInterval,
  scope: readonly UsageCondition[],
  ...extra: UsageCondition[]
): UsageFilter => sourceWindowFilter(LOG_SOURCE, window, scope, ...extra);

/*
 * A root span's `total_price` includes the calls it made; a model row's
 * `deployment_price` is what its budget was charged; a rollup row's `spend`
 * is the sum of its calls' `deployment_price`.
 */
const priceField = (
  budget: UsageBudget | undefined,
  source: UsageSource,
): FieldExpr => field(budget ? source.paidSpendField : source.userSpendField);

/*
 * The rows Q1-Q6 and Q8 count. A call without a price (one that failed, or a
 * call to a model without pricing) counts as a request; `sum` skips its NULL,
 * so it adds no spend.
 */
const countedScope = (
  budget: UsageBudget | undefined,
  source: UsageSource,
): UsageCondition[] =>
  budget
    ? budgetPredicates(budget, source.noAssignment)
    : [...source.userScope];

/* The rows without a root: `IS NULL` on the log, `= ''` on the rollup. */
const noRootComparison = (source: UsageSource): UsageComparison =>
  source.noRootValue === null
    ? isNull(ROOT_DEPLOYMENT_FIELD)
    : equals(ROOT_DEPLOYMENT_FIELD, source.noRootValue);

const daySelect = (source: UsageSource): UsageColumn => ({
  expr: fn(
    'to_string',
    fn('date_trunc', stringValue('day'), field(source.timeField)),
  ),
  as: DAY_ALIAS,
});

/* `to_string` returns the exact decimal text, so money is never a float in transit. */
const spendSelect = (price: FieldExpr): UsageColumn => ({
  expr: fn('to_string', fn('sum', price)),
  as: SPEND_ALIAS,
});

/*
 * Numeric twin of SPEND_SELECT, used only to sort: sorting the decimal text
 * would order "10.5" before "9.1".
 */
const spendRankSelect = (
  budget: UsageBudget | undefined,
  source: UsageSource,
): UsageColumn => ({
  expr: fn('sum', priceField(budget, source)),
  as: SPEND_RANK_ALIAS,
});

const requestsSelect = (
  budget: UsageBudget | undefined,
  source: UsageSource,
): UsageColumn => ({
  expr: budget ? source.paidRequests : source.userRequests,
  as: REQUESTS_ALIAS,
});

/* The day bucket and row count of the sessions documents, which read only the log. */
const DAY_SELECT = daySelect(LOG_SOURCE);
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

/**
 * Q1: spend, requests and, on the log, the latest request per UTC day of the
 * window. The rollup has no request times, so it has no latest request (D5).
 */
export const buildDailyTotalsQuery = (
  window: UsageInterval,
  budget: UsageBudget | undefined,
  source: UsageSource,
): UsageQuery => ({
  entity: source.entity,
  mode: 'aggregate',
  filter: sourceWindowFilter(source, window, countedScope(budget, source)),
  select: [
    daySelect(source),
    spendSelect(priceField(budget, source)),
    requestsSelect(budget, source),
    ...(source.hasLatestRequest ? [LATEST_REQUEST_SELECT] : []),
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
  budget: UsageBudget | undefined,
  source: UsageSource,
): UsageQuery => {
  const group = groupField(budget, source);
  return {
    entity: source.entity,
    mode: 'aggregate',
    filter: sourceWindowFilter(source, window, countedScope(budget, source)),
    select: [
      { expr: field(group), as: group },
      spendSelect(priceField(budget, source)),
      spendRankSelect(budget, source),
      requestsSelect(budget, source),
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
  budget: UsageBudget | undefined,
  source: UsageSource,
): UsageQuery => {
  if (deployments.length === 0 || deployments.length > TOP_MODEL_COUNT) {
    throw new Error(
      `The per-day model query takes 1 to ${TOP_MODEL_COUNT} deployments, got ${deployments.length}`,
    );
  }
  const group = groupField(budget, source);
  return {
    entity: source.entity,
    mode: 'aggregate',
    filter: sourceWindowFilter(source, window, countedScope(budget, source), {
      op: 'in',
      args: [
        field(group),
        { type: 'array', items: deployments.map(stringValue) },
      ],
    }),
    select: [
      daySelect(source),
      { expr: field(group), as: group },
      spendSelect(priceField(budget, source)),
      requestsSelect(budget, source),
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
  source: UsageSource,
): UsageQuery => {
  if (!isRootBreakdown(budget, source)) {
    throw new Error(
      'The per-day query without a root takes a request in a root breakdown',
    );
  }
  return {
    entity: source.entity,
    mode: 'aggregate',
    filter: sourceWindowFilter(
      source,
      window,
      countedScope(budget, source),
      noRootComparison(source),
    ),
    select: [
      daySelect(source),
      spendSelect(priceField(budget, source)),
      requestsSelect(budget, source),
    ],
    group_by: [DAY_ALIAS],
    sort: [{ field: DAY_ALIAS, dir: 'asc' }],
    page: page(DAILY_UNATTRIBUTED_LIMIT),
  };
};

/**
 * Q4: spend and requests per client type, from the client-identity enrichment
 * on the log and from the rollup's own `client_type`.
 */
export const buildClientSplitQuery = (
  window: UsageInterval,
  budget: UsageBudget | undefined,
  source: UsageSource,
): UsageQuery => ({
  entity: source.entity,
  mode: 'aggregate',
  filter: sourceWindowFilter(source, window, countedScope(budget, source)),
  select: [
    { expr: field(source.clientField), as: CLIENT_ALIAS },
    spendSelect(priceField(budget, source)),
    spendRankSelect(budget, source),
    requestsSelect(budget, source),
  ],
  group_by: [CLIENT_ALIAS],
  sort: [{ field: SPEND_RANK_ALIAS, dir: 'desc', nulls: 'last' }],
  page: page(CLIENT_SPLIT_LIMIT),
});

/*
 * Q8 reads `unknown` as the '' a row has through the enrichment's LEFT JOIN
 * when it has no value (join_use_nulls = 0). The recommended catalog never
 * labels a client `unknown`, so one literal per listed client keeps Q8 at one
 * group per client and day, within DAILY_CLIENT_SPLIT_LIMIT.
 */
const clientTypeLiteral = (client: string): StringValue =>
  stringValue(client === UNKNOWN_CLIENT ? '' : client);

/**
 * Q8: spend and requests per UTC day for the already-ranked top client types
 * of Q4, which are sent only as string literals, `unknown` as the empty
 * value. `in` never matches NULL, which the enrichment's LEFT JOIN does not
 * produce (design D1 of
 * openspec/changes/archive/2026-12-10-add-daily-usage-groups/design.md).
 */
export const buildDailyClientSplitQuery = (
  window: UsageInterval,
  clients: readonly string[],
  budget: UsageBudget | undefined,
  source: UsageSource,
): UsageQuery => {
  if (clients.length === 0 || clients.length > DAILY_TOP_CLIENT_COUNT) {
    throw new Error(
      `The per-day client query takes 1 to ${DAILY_TOP_CLIENT_COUNT} client types, got ${clients.length}`,
    );
  }
  return {
    entity: source.entity,
    mode: 'aggregate',
    filter: sourceWindowFilter(source, window, countedScope(budget, source), {
      op: 'in',
      args: [
        field(source.clientField),
        { type: 'array', items: clients.map(clientTypeLiteral) },
      ],
    }),
    select: [
      daySelect(source),
      { expr: field(source.clientField), as: CLIENT_ALIAS },
      spendSelect(priceField(budget, source)),
      requestsSelect(budget, source),
    ],
    group_by: [DAY_ALIAS, CLIENT_ALIAS],
    sort: [
      { field: DAY_ALIAS, dir: 'asc' },
      { field: CLIENT_ALIAS, dir: 'asc' },
    ],
    page: page(DAILY_CLIENT_SPLIT_LIMIT),
  };
};

/* Spend and requests by root and model, highest spend first: Q6 and H3. */
const servedByQuery = (
  window: UsageInterval,
  budget: UsageBudget | undefined,
  source: UsageSource,
  limit: number,
  ...extra: UsageCondition[]
): UsageQuery => ({
  entity: source.entity,
  mode: 'aggregate',
  filter: sourceWindowFilter(
    source,
    window,
    countedScope(budget, source),
    ...extra,
  ),
  select: [
    { expr: field(ROOT_DEPLOYMENT_FIELD), as: ROOT_DEPLOYMENT_FIELD },
    { expr: field(DEPLOYMENT_FIELD), as: DEPLOYMENT_FIELD },
    spendSelect(priceField(budget, source)),
    spendRankSelect(budget, source),
    requestsSelect(budget, source),
  ],
  group_by: [ROOT_DEPLOYMENT_FIELD, DEPLOYMENT_FIELD],
  sort: [
    { field: SPEND_RANK_ALIAS, dir: 'desc', nulls: 'last' },
    { field: REQUESTS_ALIAS, dir: 'desc' },
    { field: ROOT_DEPLOYMENT_FIELD, dir: 'asc' },
    { field: DEPLOYMENT_FIELD, dir: 'asc' },
  ],
  page: page(limit),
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
  source: UsageSource,
): UsageQuery => {
  if (!isRootNestedBreakdown(budget, source)) {
    throw new Error(
      'The served-by query takes a budget in the root_nested breakdown',
    );
  }
  if (roots.length === 0 || roots.length > TOP_MODEL_COUNT) {
    throw new Error(
      `The served-by query takes 1 to ${TOP_MODEL_COUNT} roots, got ${roots.length}`,
    );
  }
  return servedByQuery(window, budget, source, SERVED_BY_LIMIT, {
    op: 'in',
    args: [
      field(ROOT_DEPLOYMENT_FIELD),
      { type: 'array', items: roots.map(stringValue) },
    ],
  });
};

/**
 * H1, rollup only: spend and requests per UTC day and group (the root, or the
 * deployment for a budget in `model`). The daily totals, the ranking, the
 * per-day groups and the rows without a root all add up from its rows.
 */
export const buildDailyGroupsQuery = (
  window: UsageInterval,
  budget: UsageBudget | undefined,
): UsageQuery => {
  const source = HOURLY_SOURCE;
  const group = groupField(budget, source);
  return {
    entity: source.entity,
    mode: 'aggregate',
    filter: sourceWindowFilter(source, window, countedScope(budget, source)),
    select: [
      daySelect(source),
      { expr: field(group), as: group },
      spendSelect(priceField(budget, source)),
      requestsSelect(budget, source),
    ],
    group_by: [DAY_ALIAS, group],
    sort: [
      { field: DAY_ALIAS, dir: 'asc' },
      { field: group, dir: 'asc' },
    ],
    page: page(COMBINED_PAGE_LIMIT),
  };
};

/**
 * H2, rollup only: spend and requests per UTC day and client type, from which
 * the client split and its per-day split add up. The source is required, as
 * for Q4 and Q8: it names the client field (`client_type` or
 * `root_client_type`), so a forgotten one cannot silently group by the wrong
 * client.
 */
export const buildDailyClientsQuery = (
  window: UsageInterval,
  budget: UsageBudget | undefined,
  source: UsageSource,
): UsageQuery => {
  if (!source.hasCombinedReads) {
    throw new Error('The combined client document reads only a rollup');
  }
  return {
    entity: source.entity,
    mode: 'aggregate',
    filter: sourceWindowFilter(source, window, countedScope(budget, source)),
    select: [
      daySelect(source),
      { expr: field(source.clientField), as: CLIENT_ALIAS },
      spendSelect(priceField(budget, source)),
      requestsSelect(budget, source),
    ],
    group_by: [DAY_ALIAS, CLIENT_ALIAS],
    sort: [
      { field: DAY_ALIAS, dir: 'asc' },
      { field: CLIENT_ALIAS, dir: 'asc' },
    ],
    page: page(COMBINED_PAGE_LIMIT),
  };
};

/**
 * H3, rollup in root_nested only: Q6 for every root, so it does not wait for
 * the ranking. The mapper keeps the rows of the listed roots.
 */
export const buildServedModelsQuery = (
  window: UsageInterval,
  budget: UsageBudget | undefined,
): UsageQuery => {
  if (!isRootNestedBreakdown(budget, HOURLY_SOURCE)) {
    throw new Error(
      'The served models query takes a budget in the root_nested breakdown',
    );
  }
  return servedByQuery(window, budget, HOURLY_SOURCE, COMBINED_PAGE_LIMIT);
};

/*
 * The totals scope: every model row a budget paid for, whatever its cost
 * object and policy. Core charges each call to one budget, and application and
 * router rows carry no outcome, so every paid call counts once. Core sets
 * `paid` at the budget check, before the upstream call, so a call that fails
 * after it counts too, without spend.
 */
const PAID_SCOPE: readonly UsageComparison[] = [
  equals(BUDGET_OUTCOME_FIELD, PAID_OUTCOME),
];

/*
 * The columns T1 reads beyond the window and own-rows columns, and so the only
 * ones the totals route requires: not `budget_policy`, which ADAS marks
 * sensitive, nor `budget_cost_object`, which T1 never names.
 */
export const TOTALS_FIELDS = [
  BUDGET_OUTCOME_FIELD,
  DEPLOYMENT_PRICE_FIELD,
] as const;

/**
 * T1: spend and requests of every call any budget paid for in the window, as
 * one global aggregate row (no `group_by`: ADAS then answers one row even when
 * no row matches). On the rollup it sums `spend` and `calls` over the paid rows.
 */
export const buildPaidSpendTotalsQuery = (
  window: UsageInterval,
  source: UsageSource,
): UsageQuery => ({
  entity: source.entity,
  mode: 'aggregate',
  filter: sourceWindowFilter(source, window, PAID_SCOPE),
  select: [
    spendSelect(field(source.paidSpendField)),
    { expr: source.paidRequests, as: REQUESTS_ALIAS },
  ],
  group_by: [],
  sort: [],
  page: page(PAID_TOTALS_LIMIT),
});

/*
 * The model calls of Q7: the caller's
 * rows at any depth, in budget scope the budget's paid ones, with a
 * `deployment_price`. Neither scope has the root-span predicate, because an
 * application's root row carries only the tokens the application reports
 * itself, not those of the models it called. Core writes that price only for
 * a call whose own cost is positive, so the conjunct keeps the model calls
 * (chat completions, Messages, Responses, embeddings) and drops application,
 * router, MCP and route rows and failed or refused calls, whatever
 * `event_kind` says (ai-dial-analytics#12). On the rollup the conjunct tests
 * `spend`, which is null on the same rows.
 */
const pricedModelScope = (
  budget: UsageBudgetRequest | undefined,
  source: UsageSource,
): UsageCondition[] => [
  ...(budget ? budgetPredicates(budget, source.noAssignment) : []),
  isNotNull(source.paidSpendField),
];

export const EMBEDDING_EVENT_KIND = 'embedding';

/*
 * A token sum over priced rows other than embedding calls: their prompt tokens
 * can be large and are never cached, so they would sink the cache hit rate.
 * The rows are priced, so application rows and their self-reported usage are
 * not added either. `if` widens the integer `0` against the nullable counter,
 * and `sum` skips NULL (openspec/changes/archive/2026-12-03-add-usage-sessions-api/design.md, D4).
 */
const nonEmbeddingTokenSum = (column: string, as: string): UsageColumn => ({
  expr: fn(
    'sum',
    fn(
      'if',
      fn('equals', field(EVENT_KIND_FIELD), stringValue(EMBEDDING_EVENT_KIND)),
      integerValue(0),
      field(column),
    ),
  ),
  as,
});

/**
 * Q7: the window's sums of prompt, cached and cache-creation tokens over the
 * caller's priced model rows other than embedding calls, as one global
 * aggregate row. Its filter is S2's narrowed to priced rows. The breakdown mode does not change it:
 * it groups nothing.
 */
export const buildTokenTotalsQuery = (
  window: UsageInterval,
  budget: UsageBudget | undefined,
  source: UsageSource,
): UsageQuery => ({
  entity: source.entity,
  mode: 'aggregate',
  filter: sourceWindowFilter(source, window, pricedModelScope(budget, source)),
  select: [
    source.tokenSum(PROMPT_TOKENS_FIELD, PROMPT_TOKENS_ALIAS),
    source.tokenSum(CACHED_PROMPT_TOKENS_FIELD, CACHED_TOKENS_ALIAS),
    source.tokenSum(CACHE_CREATION_TOKENS_FIELD, CACHE_CREATION_TOKENS_ALIAS),
  ],
  group_by: [],
  sort: [],
  page: page(TOKEN_TOTALS_LIMIT),
});

/*
 * The sessions route (S1-S3). The `usage_client_identity` enrichment of the
 * recommended ADAS catalog gives each usage-log row the client's own session
 * id (the chat conversation id, else the Claude Code, Codex or OpenCode
 * session header) and the field it came from, read through dial_usage_log as
 * CLIENT_TYPE_FIELD is. See openspec/changes/archive/2026-12-03-add-usage-sessions-api/design.md (D2).
 */
export const SESSION_ID_FIELD = 'usage_client_identity.client_session_id';
export const SESSION_SOURCE_FIELD =
  'usage_client_identity.client_session_source';
export const TRACE_ID_FIELD = 'trace_id';
/*
 * The columns without which the route answers `sessions_unsupported`. S1-S3
 * all name them, so a `columns` allowlist that hid one would make ADAS answer
 * 400, which the own-rows rule would misread as `forbidden`.
 */
export const SESSION_FIELDS = [
  SESSION_ID_FIELD,
  SESSION_SOURCE_FIELD,
  CLIENT_TYPE_FIELD,
  TRACE_ID_FIELD,
  DEPLOYMENT_PRICE_FIELD,
] as const;

export const SUCCESS_FIELD = 'success';
export const LLM_CALL_EVENT_KIND = 'llm_call';
/* The deployment prefix of an application, whose own failed row is not a model call. */
export const APPLICATION_DEPLOYMENT_PREFIX = 'applications/';
/*
 * The columns the user scope's model-call condition reads on the log, beside
 * SESSION_FIELDS. A budget's documents do not name them: `budget_outcome =
 * 'paid'` already selects the budget's model calls. Each is optional: without
 * one the condition narrows (sessionModelCall).
 */
export const SESSION_MODEL_CALL_FIELDS = [
  EVENT_KIND_FIELD,
  SUCCESS_FIELD,
  DEPLOYMENT_FIELD,
  BUDGET_OUTCOME_FIELD,
] as const;

/**
 * The model-call rule a user-scope log read can send, from the columns of
 * SESSION_MODEL_CALL_FIELDS the caller's schema does not list: the whole rule
 * when it lists them all, the price or the budget outcome when it lists
 * `budget_outcome`, the price alone otherwise (`deployment_price` is a
 * required session column). See
 * openspec/changes/archive/2026-12-22-degrade-sessions-without-model-call-columns/design.md (D1).
 */
export const sessionModelCall = (
  missing: readonly string[],
): UsageSessionsModelCall => {
  if (missing.length === 0) return UsageSessionsModelCall.Full;
  return missing.includes(BUDGET_OUTCOME_FIELD)
    ? UsageSessionsModelCall.Priced
    : UsageSessionsModelCall.PricedOrOutcome;
};

/*
 * The columns the per-session prompt-token sums read; without any of them the
 * page is sent without those sums (design D4).
 */
export const SESSION_TOKEN_FIELDS = [
  PROMPT_TOKENS_FIELD,
  CACHED_PROMPT_TOKENS_FIELD,
  EVENT_KIND_FIELD,
] as const;

/**
 * Sessions listed per response when the request names no `limit`, and the
 * largest `limit`; a page reads one row more to know whether more exist
 * (openspec/changes/archive/2026-12-22-add-usage-sessions-paging/design.md, D5).
 */
export const SESSION_PAGE_SIZE = 100;
export const SESSION_PAGE_MAX = 200;
/** The totals group by whether a row has a session id: at most two rows. */
export const SESSION_TOTALS_LIMIT = 2;
export const SESSION_DAILY_LIMIT = DAILY_TOTALS_LIMIT;
/**
 * S5 reads the (day, session) pairs of one range of whole days per query, in
 * one page of ADAS's row limit; a range is planned below it, so a full page
 * means rows arrived after the daily series. At most five ranges.
 */
export const SESSION_DAY_BOUNDS_LIMIT = 1000;
export const SESSION_DAY_BOUNDS_MAX_RANGES = 5;
export const MCP_EVENT_KIND = 'mcp';
/**
 * The JSON-RPC method ADAS reads from an MCP request body. Only `tools/call`
 * is a tool call: `initialize`, `tools/list`, `ping` and the notifications
 * are hops of their own with `event_kind = 'mcp'`.
 */
export const MCP_METHOD_FIELD = 'mcp_method';
export const MCP_TOOL_CALL_METHOD = 'tools/call';
/** The columns the MCP count filters on; without any of them S4 is not sent. */
export const SESSION_MCP_FIELDS = [EVENT_KIND_FIELD, MCP_METHOD_FIELD] as const;

export const SESSION_ID_ALIAS = 'usage_session_id';
export const SESSION_SOURCE_ALIAS = 'usage_session_source';
export const FIRST_REQUEST_ALIAS = 'usage_first_request';
/** The raw latest `request_time` of a session, used only to sort. */
export const LATEST_REQUEST_RANK_ALIAS = 'usage_latest_request_rank';
export const TURNS_ALIAS = 'usage_turns';
export const SESSIONS_ALIAS = 'usage_sessions';
export const HAS_SESSION_ALIAS = 'usage_has_session';
export const MCP_CALLS_ALIAS = 'usage_mcp_calls';

const countDistinct = (name: string): FnExpr => ({
  type: 'fn',
  name: 'count',
  distinct: true,
  args: [field(name)],
});

/*
 * `ne ''`, not `IS NOT NULL`: a row the enrichment has not reached reads the
 * column's type default ('') through ADAS's LEFT JOIN, so only `ne ''` leaves
 * it out (and the real empty id with it).
 */
const HAS_SESSION_ID: UsageComparison = {
  op: 'ne',
  args: [field(SESSION_ID_FIELD), stringValue('')],
};

const SESSION_SPEND_SELECT = spendSelect(field(DEPLOYMENT_PRICE_FIELD));

/*
 * A model call on the log, by the rule of the ADAS `user_sessions_daily`
 * pipeline's `model_calls`: a call with a budget outcome (paid or refused), or
 * a chat-completions, Messages, Responses or embedding call that has a price
 * or failed outside an application. Every priced row counts too, whatever its
 * `event_kind`, so Messages and Responses rows ingested before ADAS labelled
 * them `llm_call` (ai-dial-analytics#111) count as they did. `ne ''` also drops
 * a NULL outcome. See
 * openspec/changes/archive/2026-12-18-read-sessions-from-daily-rollup/design.md (D4).
 */
const SESSION_MODEL_CALL: UsageCondition = {
  op: 'or',
  args: [
    isNotNull(DEPLOYMENT_PRICE_FIELD),
    isNotEmpty(BUDGET_OUTCOME_FIELD),
    {
      op: 'and',
      args: [
        {
          op: 'in',
          args: [
            field(EVENT_KIND_FIELD),
            {
              type: 'array',
              items: [
                stringValue(LLM_CALL_EVENT_KIND),
                stringValue(EMBEDDING_EVENT_KIND),
              ],
            },
          ],
        },
        { op: 'eq', args: [field(SUCCESS_FIELD), booleanValue(false)] },
        {
          op: 'eq',
          args: [
            fn(
              'starts_with',
              field(DEPLOYMENT_FIELD),
              stringValue(APPLICATION_DEPLOYMENT_PREFIX),
            ),
            booleanValue(false),
          ],
        },
      ],
    },
  ],
};

/* The priced row, the first branch of every model-call rule. */
const SESSION_PRICED: UsageComparison = isNotNull(DEPLOYMENT_PRICE_FIELD);

/*
 * The model-call rule without its failed-call branch, for a schema that does
 * not list a column of that branch: a price or a budget outcome.
 */
const SESSION_PRICED_OR_OUTCOME: UsageCondition = {
  op: 'or',
  args: [SESSION_PRICED, isNotEmpty(BUDGET_OUTCOME_FIELD)],
};

/*
 * The condition of each rule. `Priced` is the bare comparison, the user
 * scope's condition before failed calls were counted.
 */
const SESSION_MODEL_CALL_CONDITIONS: Readonly<
  Record<UsageSessionsModelCall, UsageCondition>
> = {
  [UsageSessionsModelCall.Full]: SESSION_MODEL_CALL,
  [UsageSessionsModelCall.PricedOrOutcome]: SESSION_PRICED_OR_OUTCOME,
  [UsageSessionsModelCall.Priced]: SESSION_PRICED,
};

/*
 * The rows a session counts on the log: the budget's paid rows in budget
 * scope, failed ones included as in the history; otherwise the model calls by
 * the rule the caller's schema allows.
 */
const sessionScope = (
  budget: UsageBudgetRequest | undefined,
  modelCall: UsageSessionsModelCall,
): UsageCondition[] =>
  budget
    ? budgetPredicates(budget, LOG_SOURCE.noAssignment)
    : [SESSION_MODEL_CALL_CONDITIONS[modelCall]];

const SESSION_ID_SELECT: UsageColumn = {
  expr: field(SESSION_ID_FIELD),
  as: SESSION_ID_ALIAS,
};

/*
 * The per-session token sums over the priced calls other than embedding
 * calls, as Q7 and the rollup count them, although a session also counts
 * failed calls: the inner `if` zeroes an unpriced row. The DSL's `if` needs a
 * boolean call as its condition and has no null test, and `to_string` of NULL
 * is NULL, which takes the `else` branch.
 */
const pricedTokenSum = (column: string, as: string): UsageColumn => ({
  expr: fn(
    'sum',
    fn(
      'if',
      fn('equals', field(EVENT_KIND_FIELD), stringValue(EMBEDDING_EVENT_KIND)),
      integerValue(0),
      fn(
        'if',
        fn('not_empty', fn('to_string', field(DEPLOYMENT_PRICE_FIELD))),
        field(column),
        integerValue(0),
      ),
    ),
  ),
  as,
});

const SESSION_TOKEN_SELECT: UsageColumn[] = [
  pricedTokenSum(PROMPT_TOKENS_FIELD, PROMPT_TOKENS_ALIAS),
  pricedTokenSum(CACHED_PROMPT_TOKENS_FIELD, CACHED_TOKENS_ALIAS),
];

/**
 * Which variant of the page (S1, R1) to send: with the token sums only when
 * the schema lists their columns, in the request's sort and size; the
 * defaults give the document of a request without paging parameters
 * (openspec/changes/archive/2026-12-22-add-usage-sessions-paging/design.md, D1, D5).
 */
export interface SessionPageOptions {
  tokens: boolean;
  sort?: UsageSessionsSort;
  /** Sessions per page, 1 to SESSION_PAGE_MAX; one more row is read. */
  limit?: number;
  /** On a later page: the last session of the page before, whose followers are read. */
  after?: SessionPageKey;
}

/**
 * The log page (S1) also takes the user scope's model-call rule the caller's
 * schema allows; a budget's page ignores it, and the rollup page (R1) has none
 * (openspec/changes/archive/2026-12-22-degrade-sessions-without-model-call-columns/design.md, D2).
 */
export interface LogSessionPageOptions extends SessionPageOptions {
  modelCall: UsageSessionsModelCall;
}

/** The last listed session of a page: its sort key as ADAS wrote it, and its id. */
export interface SessionPageKey {
  key: string;
  id: string;
}

interface SessionSortKey {
  /** The select alias the page sorts by. */
  field: string;
  dir: 'asc' | 'desc';
}

/*
 * The sort key of each sort. `latest_*` keeps today's raw rank, `spend_*` the
 * numeric twin of the spend text, `requests_*` the call count.
 */
const SESSION_SORT_KEYS: Readonly<Record<UsageSessionsSort, SessionSortKey>> = {
  [UsageSessionsSort.LatestDesc]: {
    field: LATEST_REQUEST_RANK_ALIAS,
    dir: 'desc',
  },
  [UsageSessionsSort.LatestAsc]: {
    field: LATEST_REQUEST_RANK_ALIAS,
    dir: 'asc',
  },
  [UsageSessionsSort.SpendDesc]: { field: SPEND_RANK_ALIAS, dir: 'desc' },
  [UsageSessionsSort.SpendAsc]: { field: SPEND_RANK_ALIAS, dir: 'asc' },
  [UsageSessionsSort.RequestsDesc]: { field: REQUESTS_ALIAS, dir: 'desc' },
  [UsageSessionsSort.RequestsAsc]: { field: REQUESTS_ALIAS, dir: 'asc' },
};

/** Whether the sort ranks sessions by their spend, so the page needs the spend rank. */
export const isSpendSort = (sort: UsageSessionsSort): boolean =>
  sort === UsageSessionsSort.SpendDesc || sort === UsageSessionsSort.SpendAsc;

/*
 * The alias a later page's `having` compares, and the literal of the key: the
 * text of the latest request (the cursor names it exactly, below a
 * millisecond too), the numeric spend rank against the exact decimal text,
 * and the call count (design D1).
 */
const sessionKeyComparand = (
  sort: UsageSessionsSort,
  key: string,
): { alias: string; literal: UsageExpr } => {
  switch (sort) {
    case UsageSessionsSort.LatestDesc:
    case UsageSessionsSort.LatestAsc:
      return { alias: LATEST_REQUEST_ALIAS, literal: stringValue(key) };
    case UsageSessionsSort.SpendDesc:
    case UsageSessionsSort.SpendAsc:
      return { alias: SPEND_RANK_ALIAS, literal: decimalValue(key) };
    case UsageSessionsSort.RequestsDesc:
    case UsageSessionsSort.RequestsAsc:
      return { alias: REQUESTS_ALIAS, literal: longValue(key) };
  }
};

/*
 * The sessions after `after` in the sort's order: a key beyond its key, or the
 * same key and a larger id, as the id breaks ties ascending in every sort. A
 * keyset, not an offset, so a session moving in front of the cursor never
 * shifts the others (design D1, D3).
 */
const sessionPageHaving = (
  sort: UsageSessionsSort,
  { key, id }: SessionPageKey,
): UsageCondition => {
  const { alias, literal } = sessionKeyComparand(sort, key);
  return {
    op: 'or',
    args: [
      {
        op: SESSION_SORT_KEYS[sort].dir === 'desc' ? 'lt' : 'gt',
        args: [field(alias), literal],
      },
      {
        op: 'and',
        args: [
          { op: 'eq', args: [field(alias), literal] },
          { op: 'gt', args: [field(SESSION_ID_ALIAS), stringValue(id)] },
        ],
      },
    ],
  };
};

/* The key, then the session id ascending in every sort. */
const sessionPageSort = (sort: UsageSessionsSort): UsageQuery['sort'] => [
  SESSION_SORT_KEYS[sort],
  { field: SESSION_ID_ALIAS, dir: 'asc' },
];

/* A page of `limit` sessions and one more row to know whether more exist. */
const sessionPage = (limit: number): UsageOffsetPage => {
  if (!Number.isInteger(limit) || limit < 1 || limit > SESSION_PAGE_MAX) {
    throw new Error(
      `The session page takes 1 to ${SESSION_PAGE_MAX} sessions, got ${limit}`,
    );
  }
  return page(limit + 1);
};

/*
 * A spend rank: the sum of a nullable price column with an unpriced row as 0,
 * so a session of unpriced calls only ranks 0 instead of NULL, which no
 * `having` comparison would keep. `deployment_price` on the log and `spend` on
 * the rollup are both NULL without a price. The DSL has no `coalesce`;
 * `to_string` of NULL is NULL, which takes the `else` branch, as in
 * pricedTokenSum.
 */
const sessionSpendRank = (column: string): UsageColumn => ({
  expr: fn(
    'sum',
    fn(
      'if',
      fn('not_empty', fn('to_string', field(column))),
      field(column),
      integerValue(0),
    ),
  ),
  as: SPEND_RANK_ALIAS,
});

/* The MCP count takes the ids of one page: 1 to `limit`, at most SESSION_PAGE_MAX. */
const checkMcpSessionIds = (
  sessionIds: readonly string[],
  limit: number,
): void => {
  if (limit > SESSION_PAGE_MAX) {
    throw new Error(
      `The MCP call query takes at most ${SESSION_PAGE_MAX} session ids, got a limit of ${limit}`,
    );
  }
  if (sessionIds.length === 0 || sessionIds.length > limit) {
    throw new Error(
      `The MCP call query takes 1 to ${limit} session ids, got ${sessionIds.length}`,
    );
  }
};

/**
 * S1: the caller's sessions of the window in the request's sort, latest first
 * by default. Source and client are the largest values over a session's rows,
 * as the rollup takes them.
 */
export const buildSessionPageQuery = (
  window: UsageInterval,
  budget: UsageBudgetRequest | undefined,
  {
    tokens,
    modelCall,
    sort = UsageSessionsSort.LatestDesc,
    limit = SESSION_PAGE_SIZE,
    after,
  }: LogSessionPageOptions,
): UsageQuery => ({
  entity: USAGE_LOG_ENTITY,
  mode: 'aggregate',
  filter: windowFilter(window, sessionScope(budget, modelCall), HAS_SESSION_ID),
  select: [
    SESSION_ID_SELECT,
    { expr: fn('max', field(SESSION_SOURCE_FIELD)), as: SESSION_SOURCE_ALIAS },
    { expr: fn('max', field(CLIENT_TYPE_FIELD)), as: CLIENT_ALIAS },
    {
      expr: fn('to_string', fn('min', field('request_time'))),
      as: FIRST_REQUEST_ALIAS,
    },
    LATEST_REQUEST_SELECT,
    {
      expr: fn('max', field('request_time')),
      as: LATEST_REQUEST_RANK_ALIAS,
    },
    { expr: countDistinct(TRACE_ID_FIELD), as: TURNS_ALIAS },
    REQUESTS_SELECT,
    SESSION_SPEND_SELECT,
    ...(isSpendSort(sort) ? [sessionSpendRank(DEPLOYMENT_PRICE_FIELD)] : []),
    ...(tokens ? SESSION_TOKEN_SELECT : []),
  ],
  group_by: [SESSION_ID_ALIAS],
  sort: sessionPageSort(sort),
  ...(after && { having: sessionPageHaving(sort, after) }),
  page: sessionPage(limit),
});

/**
 * S2: the window's totals, grouped by whether a row has a session id: the
 * `true` row gives the totals of every session, the `false` row the counted
 * rows without one (including rows the enrichment has not reached yet).
 */
export const buildSessionTotalsQuery = (
  window: UsageInterval,
  budget: UsageBudgetRequest | undefined,
  modelCall: UsageSessionsModelCall,
): UsageQuery => ({
  entity: USAGE_LOG_ENTITY,
  mode: 'aggregate',
  filter: windowFilter(window, sessionScope(budget, modelCall)),
  select: [
    {
      expr: fn('not_empty', field(SESSION_ID_FIELD)),
      as: HAS_SESSION_ALIAS,
    },
    { expr: countDistinct(SESSION_ID_FIELD), as: SESSIONS_ALIAS },
    { expr: countDistinct(TRACE_ID_FIELD), as: TURNS_ALIAS },
    REQUESTS_SELECT,
    SESSION_SPEND_SELECT,
  ],
  group_by: [HAS_SESSION_ALIAS],
  sort: [{ field: HAS_SESSION_ALIAS, dir: 'asc' }],
  page: page(SESSION_TOTALS_LIMIT),
});

/** S3: the distinct sessions with a counted row on each UTC day of the window. */
export const buildSessionDailyQuery = (
  window: UsageInterval,
  budget: UsageBudgetRequest | undefined,
  modelCall: UsageSessionsModelCall,
): UsageQuery => ({
  entity: USAGE_LOG_ENTITY,
  mode: 'aggregate',
  filter: windowFilter(window, sessionScope(budget, modelCall), HAS_SESSION_ID),
  select: [
    DAY_SELECT,
    { expr: countDistinct(SESSION_ID_FIELD), as: SESSIONS_ALIAS },
  ],
  group_by: [DAY_ALIAS],
  sort: [{ field: DAY_ALIAS, dir: 'asc' }],
  page: page(SESSION_DAILY_LIMIT),
});

/**
 * S5: the first and last counted request of each session on each UTC day of
 * one range of whole days, over S3's rows; the mapper sums each day's spans,
 * because ADAS cannot subtract two timestamps and aggregates one level deep.
 * The ranges never overlap and each is read whole, never by offset, so rows
 * ingested between two reads cannot shift a pair from one read into another
 * (openspec/changes/archive/2026-12-10-add-daily-usage-groups/design.md, D4).
 */
export const buildSessionDayBoundsQuery = (
  range: UsageInterval,
  budget: UsageBudgetRequest | undefined,
  modelCall: UsageSessionsModelCall,
): UsageQuery => ({
  entity: USAGE_LOG_ENTITY,
  mode: 'aggregate',
  filter: windowFilter(range, sessionScope(budget, modelCall), HAS_SESSION_ID),
  select: [
    DAY_SELECT,
    SESSION_ID_SELECT,
    {
      expr: fn('to_string', fn('min', field('request_time'))),
      as: FIRST_REQUEST_ALIAS,
    },
    LATEST_REQUEST_SELECT,
  ],
  group_by: [DAY_ALIAS, SESSION_ID_ALIAS],
  sort: [
    { field: DAY_ALIAS, dir: 'asc' },
    { field: SESSION_ID_ALIAS, dir: 'asc' },
  ],
  page: page(SESSION_DAY_BOUNDS_LIMIT),
});

/**
 * S4: the caller's own MCP tool calls (`tools/call`) through DIAL per listed
 * session. MCP rows carry the session id but no price and no budget, so S4
 * has neither conjunct, and in budget scope a session counts tool calls no
 * budget paid for. The ids are the ones S1 returned, sent only as string
 * literals.
 */
export const buildSessionMcpCallsQuery = (
  window: UsageInterval,
  sessionIds: readonly string[],
  limit: number = SESSION_PAGE_SIZE,
): UsageQuery => {
  checkMcpSessionIds(sessionIds, limit);
  return {
    entity: USAGE_LOG_ENTITY,
    mode: 'aggregate',
    filter: windowFilter(
      window,
      [
        equals(EVENT_KIND_FIELD, MCP_EVENT_KIND),
        equals(MCP_METHOD_FIELD, MCP_TOOL_CALL_METHOD),
      ],
      {
        op: 'in',
        args: [
          field(SESSION_ID_FIELD),
          { type: 'array', items: sessionIds.map(stringValue) },
        ],
      },
    ),
    select: [SESSION_ID_SELECT, { expr: fn('count'), as: MCP_CALLS_ALIAS }],
    group_by: [SESSION_ID_ALIAS],
    sort: [{ field: SESSION_ID_ALIAS, dir: 'asc' }],
    page: page(limit),
  };
};

/*
 * The per-user daily sessions rollup of the recommended ADAS catalog
 * (epam/ai-dial-analytics#134), filled every 5 minutes by its
 * `user_sessions_rollup` pipeline: one row per user, UTC day, session, budget,
 * session source and root client, sorted by `user_hash` first, every key
 * column '' where the log has no value. `model_calls` counts a call with a
 * budget outcome, or a chat-completions, Messages, Responses or embedding call
 * that is priced or failed outside an application; `trace_ids` holds the
 * distinct traces of those calls, `first_request_at` and `last_request_at` the
 * first and last call of the row other than MCP calls, and `mcp_tool_calls`
 * its `tools/call` MCP calls. The sessions route reads it when the caller's
 * schema lists the columns of the request, with R1-R5 below
 * (openspec/changes/archive/2026-12-18-read-sessions-from-daily-rollup/design.md, D1-D3).
 */
export const USAGE_SESSIONS_DAILY_ENTITY = 'user_sessions_daily';
export const DAY_FIELD = 'day';
export const DAILY_SESSION_ID_FIELD = 'client_session_id';
export const DAILY_SESSION_SOURCE_FIELD = 'client_session_source';
export const FIRST_REQUEST_AT_FIELD = 'first_request_at';
export const LAST_REQUEST_AT_FIELD = 'last_request_at';
export const MODEL_CALLS_FIELD = 'model_calls';
export const TRACE_IDS_FIELD = 'trace_ids';
export const MCP_TOOL_CALLS_FIELD = 'mcp_tool_calls';

/** The rollup's token columns the page sums; without any of them the page has no token sums. */
export const SESSIONS_DAILY_TOKEN_FIELDS = [
  PROMPT_TOKENS_FIELD,
  CACHED_PROMPT_TOKENS_FIELD,
] as const;
/** The rollup column the MCP sum reads; without it R5 is not sent. */
export const SESSIONS_DAILY_MCP_FIELDS = [MCP_TOOL_CALLS_FIELD] as const;

/**
 * The rollup columns a sessions request requires: without any of them it
 * reads `dial_usage_log`. A budget adds its own columns.
 */
export const sessionsDailyFields = (budget?: UsageBudgetRequest): string[] => [
  OWN_ROWS_FIELD,
  DAY_FIELD,
  DAILY_SESSION_ID_FIELD,
  DAILY_SESSION_SOURCE_FIELD,
  ROOT_CLIENT_TYPE_FIELD,
  FIRST_REQUEST_AT_FIELD,
  LAST_REQUEST_AT_FIELD,
  MODEL_CALLS_FIELD,
  SPEND_FIELD,
  TRACE_IDS_FIELD,
  ...(budget ? budgetFields(budget) : []),
];

/* The rollup's key columns hold '' for a missing value, never NULL. */
const SESSIONS_DAILY_NO_ASSIGNMENT = equals(BUDGET_ASSIGNMENT_FIELD, '');

const SESSIONS_DAILY_HAS_SESSION_ID = isNotEmpty(DAILY_SESSION_ID_FIELD);

/* A row with a model call; a row of MCP calls only has none and no times. */
const SESSIONS_DAILY_HAS_MODEL_CALL: UsageComparison = {
  op: 'ne',
  args: [field(MODEL_CALLS_FIELD), integerValue(0)],
};

/*
 * The own rows first, as the table is sorted by `user_hash` and then `day`,
 * then the window on `day`, then the scope. Every window and planned range
 * starts at a UTC midnight, so `day >= from` is exact, and `day < to` takes the
 * current day's row whole.
 */
const sessionsDailyFilter = (
  window: UsageInterval,
  ...scope: UsageCondition[]
): UsageFilter => ({
  op: 'and',
  args: [
    OWN_ROWS_PREDICATE,
    { op: 'ge', args: [field(DAY_FIELD), timestampValue(window.from)] },
    { op: 'lt', args: [field(DAY_FIELD), timestampValue(window.to)] },
    ...scope,
  ],
});

/* The counted rows of a budget or of the user, with a model call. */
const sessionsDailyScope = (
  budget: UsageBudgetRequest | undefined,
): UsageCondition[] => [
  ...(budget ? budgetPredicates(budget, SESSIONS_DAILY_NO_ASSIGNMENT) : []),
  SESSIONS_DAILY_HAS_MODEL_CALL,
];

const DAILY_SESSION_ID_SELECT: UsageColumn = {
  expr: field(DAILY_SESSION_ID_FIELD),
  as: SESSION_ID_ALIAS,
};

const DAILY_DAY_SELECT: UsageColumn = {
  expr: fn('to_string', field(DAY_FIELD)),
  as: DAY_ALIAS,
};

const DAILY_FIRST_REQUEST_SELECT: UsageColumn = {
  expr: fn('to_string', fn('min', field(FIRST_REQUEST_AT_FIELD))),
  as: FIRST_REQUEST_ALIAS,
};

const DAILY_LATEST_REQUEST_SELECT: UsageColumn = {
  expr: fn('to_string', fn('max', field(LAST_REQUEST_AT_FIELD))),
  as: LATEST_REQUEST_ALIAS,
};

/*
 * A turn can span two days or two budgets, so `turns` is not added over rows:
 * the rows' trace ids are merged first (the catalog's own rule).
 */
const DAILY_TURNS_SELECT: UsageColumn = {
  expr: fn('array_length', fn('groupUniqArrayArray', field(TRACE_IDS_FIELD))),
  as: TURNS_ALIAS,
};

const DAILY_REQUESTS_SELECT: UsageColumn = {
  expr: fn('sum', field(MODEL_CALLS_FIELD)),
  as: REQUESTS_ALIAS,
};

const DAILY_SPEND_SELECT = spendSelect(field(SPEND_FIELD));

/* The rollup's token columns already hold only priced, non-embedding calls. */
const DAILY_TOKEN_SELECT: UsageColumn[] = [
  { expr: fn('sum', field(PROMPT_TOKENS_FIELD)), as: PROMPT_TOKENS_ALIAS },
  {
    expr: fn('sum', field(CACHED_PROMPT_TOKENS_FIELD)),
    as: CACHED_TOKENS_ALIAS,
  },
];

/**
 * R1: the caller's sessions of the window on the rollup, latest first, S1's
 * columns. Source and client are the largest values over a session's rows; the
 * client is the root client, the rollup's only one.
 */
export const buildDailySessionPageQuery = (
  window: UsageInterval,
  budget: UsageBudgetRequest | undefined,
  {
    tokens,
    sort = UsageSessionsSort.LatestDesc,
    limit = SESSION_PAGE_SIZE,
    after,
  }: SessionPageOptions,
): UsageQuery => ({
  entity: USAGE_SESSIONS_DAILY_ENTITY,
  mode: 'aggregate',
  filter: sessionsDailyFilter(
    window,
    ...sessionsDailyScope(budget),
    SESSIONS_DAILY_HAS_SESSION_ID,
  ),
  select: [
    DAILY_SESSION_ID_SELECT,
    {
      expr: fn('max', field(DAILY_SESSION_SOURCE_FIELD)),
      as: SESSION_SOURCE_ALIAS,
    },
    { expr: fn('max', field(ROOT_CLIENT_TYPE_FIELD)), as: CLIENT_ALIAS },
    DAILY_FIRST_REQUEST_SELECT,
    DAILY_LATEST_REQUEST_SELECT,
    {
      expr: fn('max', field(LAST_REQUEST_AT_FIELD)),
      as: LATEST_REQUEST_RANK_ALIAS,
    },
    DAILY_TURNS_SELECT,
    DAILY_REQUESTS_SELECT,
    DAILY_SPEND_SELECT,
    ...(isSpendSort(sort) ? [sessionSpendRank(SPEND_FIELD)] : []),
    ...(tokens ? DAILY_TOKEN_SELECT : []),
  ],
  group_by: [SESSION_ID_ALIAS],
  sort: sessionPageSort(sort),
  ...(after && { having: sessionPageHaving(sort, after) }),
  page: sessionPage(limit),
});

/** R2: S2 on the rollup, the totals with and without a session id. */
export const buildDailySessionTotalsQuery = (
  window: UsageInterval,
  budget?: UsageBudgetRequest,
): UsageQuery => ({
  entity: USAGE_SESSIONS_DAILY_ENTITY,
  mode: 'aggregate',
  filter: sessionsDailyFilter(window, ...sessionsDailyScope(budget)),
  select: [
    {
      expr: fn('not_empty', field(DAILY_SESSION_ID_FIELD)),
      as: HAS_SESSION_ALIAS,
    },
    { expr: countDistinct(DAILY_SESSION_ID_FIELD), as: SESSIONS_ALIAS },
    DAILY_TURNS_SELECT,
    DAILY_REQUESTS_SELECT,
    DAILY_SPEND_SELECT,
  ],
  group_by: [HAS_SESSION_ALIAS],
  sort: [{ field: HAS_SESSION_ALIAS, dir: 'asc' }],
  page: page(SESSION_TOTALS_LIMIT),
});

/**
 * R3: the first and last request of each session on each UTC day of a window
 * or of one planned range, S5's columns. Over the whole window its rows also
 * give the daily series, so S3 is read only when this page is full (design D3).
 */
export const buildDailySessionBoundsQuery = (
  window: UsageInterval,
  budget?: UsageBudgetRequest,
): UsageQuery => ({
  entity: USAGE_SESSIONS_DAILY_ENTITY,
  mode: 'aggregate',
  filter: sessionsDailyFilter(
    window,
    ...sessionsDailyScope(budget),
    SESSIONS_DAILY_HAS_SESSION_ID,
  ),
  select: [
    DAILY_DAY_SELECT,
    DAILY_SESSION_ID_SELECT,
    DAILY_FIRST_REQUEST_SELECT,
    DAILY_LATEST_REQUEST_SELECT,
  ],
  group_by: [DAY_ALIAS, SESSION_ID_ALIAS],
  sort: [
    { field: DAY_ALIAS, dir: 'asc' },
    { field: SESSION_ID_ALIAS, dir: 'asc' },
  ],
  page: page(SESSION_DAY_BOUNDS_LIMIT),
});

/** R4: S3 on the rollup, the distinct sessions of each UTC day; read only after a full R3. */
export const buildDailySessionCountsQuery = (
  window: UsageInterval,
  budget?: UsageBudgetRequest,
): UsageQuery => ({
  entity: USAGE_SESSIONS_DAILY_ENTITY,
  mode: 'aggregate',
  filter: sessionsDailyFilter(
    window,
    ...sessionsDailyScope(budget),
    SESSIONS_DAILY_HAS_SESSION_ID,
  ),
  select: [
    DAILY_DAY_SELECT,
    { expr: countDistinct(DAILY_SESSION_ID_FIELD), as: SESSIONS_ALIAS },
  ],
  group_by: [DAY_ALIAS],
  sort: [{ field: DAY_ALIAS, dir: 'asc' }],
  page: page(SESSION_DAILY_LIMIT),
});

/**
 * R5: S4 on the rollup, the MCP tool calls of the listed sessions. MCP calls
 * carry no budget and are no model calls, so R5 has neither conjunct, and in
 * budget scope a session counts tool calls no budget paid for.
 */
export const buildDailySessionMcpCallsQuery = (
  window: UsageInterval,
  sessionIds: readonly string[],
  limit: number = SESSION_PAGE_SIZE,
): UsageQuery => {
  checkMcpSessionIds(sessionIds, limit);
  return {
    entity: USAGE_SESSIONS_DAILY_ENTITY,
    mode: 'aggregate',
    filter: sessionsDailyFilter(
      window,
      {
        op: 'in',
        args: [
          field(DAILY_SESSION_ID_FIELD),
          { type: 'array', items: sessionIds.map(stringValue) },
        ],
      },
      { op: 'ne', args: [field(MCP_TOOL_CALLS_FIELD), integerValue(0)] },
    ),
    select: [
      DAILY_SESSION_ID_SELECT,
      { expr: fn('sum', field(MCP_TOOL_CALLS_FIELD)), as: MCP_CALLS_ALIAS },
    ],
    group_by: [SESSION_ID_ALIAS],
    sort: [{ field: SESSION_ID_ALIAS, dir: 'asc' }],
    page: page(limit),
  };
};
