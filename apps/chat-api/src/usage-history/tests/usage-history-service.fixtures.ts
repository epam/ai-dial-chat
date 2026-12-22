import type {
  FakeAnalyticsServer,
  FakeResponse,
  RecordedRequest,
} from '../../dial/tests/fake-analytics.server';
import {
  COMBINED_PAGE_LIMIT,
  SESSION_DAY_BOUNDS_LIMIT,
  USAGE_LOG_ENTITY,
  type UsageQuery,
} from '../queries/usage-history.queries';
import { evaluateUsageQuery, type UsageRow } from './usage-query-evaluator';

export const TOKEN = 'session-token-for-history';
export const NOW = new Date('2026-11-03T10:00:00.000Z');

/* The combined documents of the rollup: H1, H2 and H3. */
export type CombinedQueryKind =
  'combinedGroups' | 'combinedClients' | 'combinedModels';

export type QueryKind =
  | CombinedQueryKind
  | 'daily'
  | 'ranking'
  | 'dailyModels'
  | 'unattributed'
  | 'servedBy'
  | 'clients'
  | 'dailyClients'
  | 'tokens';

/*
 * Tells the fixed query documents apart by their grouping; the per-day query
 * without a root groups like the daily totals and filters on the root, and a
 * combined document groups like a separate one but holds no list of names.
 */
export const queryKind = (body: unknown): QueryKind => {
  const { group_by, filter } = body as { group_by: string[]; filter: unknown };
  const groupBy = group_by.join(',');
  const hasNames = JSON.stringify(filter).includes('"op":"in"');
  switch (groupBy) {
    case 'usage_day':
      return JSON.stringify(filter).includes('root_deployment')
        ? 'unattributed'
        : 'daily';
    case 'deployment':
    case 'root_deployment':
      return 'ranking';
    case 'usage_day,deployment':
    case 'usage_day,root_deployment':
      return hasNames ? 'dailyModels' : 'combinedGroups';
    case 'root_deployment,deployment':
      return hasNames ? 'servedBy' : 'combinedModels';
    case 'usage_client':
      return 'clients';
    case 'usage_day,usage_client':
      return hasNames ? 'dailyClients' : 'combinedClients';
    case '':
      return 'tokens';
    default:
      throw new Error(`unexpected query ${groupBy}`);
  }
};

export const rows = (...values: object[]): FakeResponse => ({
  status: 200,
  body: { rows: values, totalCount: null },
});

export const SCHEMA_WITH_CLIENT: FakeResponse = {
  status: 200,
  body: {
    entity: 'dial_usage_log',
    fields: [
      { name: 'deployment' },
      { name: 'usage_client_identity.client_type' },
    ],
  },
};

export const SCHEMA_WITH_BUDGET: FakeResponse = {
  status: 200,
  body: {
    entity: 'dial_usage_log',
    fields: [
      { name: 'deployment' },
      { name: 'usage_client_identity.client_type' },
      { name: 'budget_cost_object' },
      { name: 'budget_policy' },
      { name: 'budget_outcome' },
    ],
  },
};

export const BUDGET = {
  costObject: 'engineering',
  policy: 'policies/company/pro',
};

/* The instance id of an assignment, as `budget` of `GET /user/budgets`. */
export const BUDGET_INSTANCE = { budget: 'engineering/alice' };

/* The usage log of a caller who may read the assignment too. */
export const SCHEMA_WITH_ASSIGNMENT: FakeResponse = {
  status: 200,
  body: {
    entity: 'dial_usage_log',
    fields: [
      { name: 'deployment' },
      { name: 'usage_client_identity.client_type' },
      { name: 'budget_cost_object' },
      { name: 'budget_policy' },
      { name: 'budget_outcome' },
      { name: 'budget_assignment' },
    ],
  },
};

export const SCHEMA_WITH_ROOT: FakeResponse = {
  status: 200,
  body: {
    entity: 'dial_usage_log',
    fields: [
      { name: 'deployment' },
      { name: 'root_deployment' },
      { name: 'budget_cost_object' },
      { name: 'budget_policy' },
      { name: 'budget_outcome' },
    ],
  },
};

export const SCHEMA_WITHOUT_CLIENT: FakeResponse = {
  status: 200,
  body: { entity: 'dial_usage_log', fields: [{ name: 'deployment' }] },
};

export const TOKEN_COLUMNS = [
  'prompt_tokens',
  'cached_prompt_tokens',
  'cache_creation_tokens',
  'event_kind',
  'deployment_price',
];

/* A schema response that also lists the given token columns (all five by default). */
export const withTokenColumns = (
  schema: FakeResponse,
  columns: readonly string[] = TOKEN_COLUMNS,
): FakeResponse => ({
  status: 200,
  body: {
    entity: 'dial_usage_log',
    fields: [
      ...(schema.body as { fields: object[] }).fields,
      ...columns.map((name) => ({ name })),
    ],
  },
});

/* The spec's example month: gpt-4o and my-app, used on the 2nd and the 3rd. */
const EXAMPLE_QUERIES: Record<
  Exclude<QueryKind, CombinedQueryKind>,
  FakeResponse
> = {
  daily: rows(
    {
      usage_day: '2026-11-02 00:00:00.000',
      usage_spend: '1.000000000000',
      usage_requests: 30,
      usage_latest_request: '2026-11-02 21:14:03.118',
    },
    {
      usage_day: '2026-11-03 00:00:00.000',
      usage_spend: '0.2345675',
      usage_requests: 12,
      usage_latest_request: '2026-11-03 09:52:17.204',
    },
  ),
  ranking: rows(
    {
      deployment: 'gpt-4o',
      usage_spend: '1.1345675',
      usage_spend_rank: 1.1345675,
      usage_requests: 39,
    },
    {
      deployment: 'my-app',
      usage_spend: '0.1',
      usage_spend_rank: 0.1,
      usage_requests: 3,
    },
  ),
  dailyModels: rows(
    {
      usage_day: '2026-11-02 00:00:00.000',
      deployment: 'gpt-4o',
      usage_spend: '0.9',
      usage_requests: 27,
    },
    {
      usage_day: '2026-11-02 00:00:00.000',
      deployment: 'my-app',
      usage_spend: '0.1',
      usage_requests: 3,
    },
    {
      usage_day: '2026-11-03 00:00:00.000',
      deployment: 'gpt-4o',
      usage_spend: '0.2345675',
      usage_requests: 12,
    },
  ),
  unattributed: rows(),
  servedBy: rows(),
  tokens: rows({
    usage_prompt_tokens: 182400,
    usage_cached_tokens: 121600,
    usage_cache_creation_tokens: 9800,
  }),
  clients: rows(
    {
      usage_client: 'chat',
      usage_spend: '1',
      usage_spend_rank: 1,
      usage_requests: 35,
    },
    {
      usage_client: 'claudecode',
      usage_spend: '0.2345675',
      usage_spend_rank: 0.2345675,
      usage_requests: 7,
    },
  ),
  dailyClients: rows(
    {
      usage_day: '2026-11-02 00:00:00.000',
      usage_client: 'chat',
      usage_spend: '0.9',
      usage_requests: 26,
    },
    {
      usage_day: '2026-11-02 00:00:00.000',
      usage_client: 'claudecode',
      usage_spend: '0.1',
      usage_requests: 4,
    },
    {
      usage_day: '2026-11-03 00:00:00.000',
      usage_client: 'chat',
      usage_spend: '0.1',
      usage_requests: 9,
    },
    {
      usage_day: '2026-11-03 00:00:00.000',
      usage_client: 'claudecode',
      usage_spend: '0.1345675',
      usage_requests: 3,
    },
  ),
};

/*
 * The spec's root_nested example month, as a root breakdown sees it: alias
 * pro-tier and application my-app, and two calls without a root on the 3rd.
 */
export const ROOT_QUERIES: Partial<Record<QueryKind, FakeResponse>> = {
  daily: rows(
    {
      usage_day: '2026-11-02 00:00:00.000',
      usage_spend: '1.0',
      usage_requests: 30,
      usage_latest_request: '2026-11-02 17:30:00.000',
    },
    {
      usage_day: '2026-11-03 00:00:00.000',
      usage_spend: '0.234568',
      usage_requests: 12,
      usage_latest_request: '2026-11-03 09:41:05.000',
    },
  ),
  ranking: rows(
    {
      root_deployment: 'pro-tier',
      usage_spend: '1.1',
      usage_spend_rank: 1.1,
      usage_requests: 37,
    },
    {
      root_deployment: 'my-app',
      usage_spend: '0.1',
      usage_spend_rank: 0.1,
      usage_requests: 3,
    },
    {
      root_deployment: null,
      usage_spend: '0.034568',
      usage_spend_rank: 0.034568,
      usage_requests: 2,
    },
  ),
  dailyModels: rows(
    {
      usage_day: '2026-11-02 00:00:00.000',
      root_deployment: 'pro-tier',
      usage_spend: '0.9',
      usage_requests: 27,
    },
    {
      usage_day: '2026-11-02 00:00:00.000',
      root_deployment: 'my-app',
      usage_spend: '0.1',
      usage_requests: 3,
    },
    {
      usage_day: '2026-11-03 00:00:00.000',
      root_deployment: 'pro-tier',
      usage_spend: '0.2',
      usage_requests: 10,
    },
  ),
  unattributed: rows({
    usage_day: '2026-11-03 00:00:00.000',
    usage_spend: '0.034568',
    usage_requests: 2,
  }),
  servedBy: rows(
    {
      root_deployment: 'pro-tier',
      deployment: 'gpt-4o',
      usage_spend: '0.8',
      usage_spend_rank: 0.8,
      usage_requests: 30,
    },
    {
      root_deployment: 'pro-tier',
      deployment: 'gpt-4o-mini',
      usage_spend: '0.3',
      usage_spend_rank: 0.3,
      usage_requests: 7,
    },
    {
      root_deployment: 'my-app',
      deployment: 'gpt-4o',
      usage_spend: '0.1',
      usage_spend_rank: 0.1,
      usage_requests: 3,
    },
  ),
};

/* The spec's root_nested example body for a caller without the client enrichment. */
export const ROOT_NESTED_EXAMPLE = {
  available: true,
  period: {
    name: 'month',
    from: '2026-11-01T00:00:00.000Z',
    to: '2026-11-03T10:00:00.000Z',
  },
  latestRequestAt: '2026-11-03T09:41:05.000Z',
  budget: {
    costObject: 'engineering',
    policy: 'policies/company/pro',
    breakdown: 'root_nested',
  },
  currency: 'USD',
  totals: { spend: 1.234568, requests: 42 },
  daily: [
    { date: '2026-11-01', spend: 0, requests: 0, byModel: {} },
    {
      date: '2026-11-02',
      spend: 1,
      requests: 30,
      byModel: { 'pro-tier': 0.9, 'my-app': 0.1 },
    },
    {
      date: '2026-11-03',
      spend: 0.234568,
      requests: 12,
      byModel: { 'pro-tier': 0.2, unattributed: 0.034568 },
    },
  ],
  byModel: [
    {
      deployment: 'pro-tier',
      spend: 1.1,
      requests: 37,
      servedBy: [
        { deployment: 'gpt-4o', spend: 0.8, requests: 30 },
        { deployment: 'gpt-4o-mini', spend: 0.3, requests: 7 },
      ],
    },
    {
      deployment: 'my-app',
      spend: 0.1,
      requests: 3,
      servedBy: [{ deployment: 'gpt-4o', spend: 0.1, requests: 3 }],
    },
    { deployment: 'unattributed', spend: 0.034568, requests: 2 },
  ],
};

export interface AdasScript {
  schema?: FakeResponse;
  queries?: Partial<Record<QueryKind, FakeResponse>>;
}

export const adas =
  ({ schema = SCHEMA_WITH_CLIENT, queries = {} }: AdasScript = {}): ((
    request: RecordedRequest,
  ) => FakeResponse) =>
  (request: RecordedRequest): FakeResponse => {
    if (request.path === '/v1/queries/entities/schema/dial_usage_log')
      return schema;
    if (request.path === '/v1/queries/execute') {
      const kind = queryKind(request.body);
      const examples: Partial<Record<QueryKind, FakeResponse>> =
        EXAMPLE_QUERIES;
      /* The log is never read with a combined document. */
      return queries[kind] ?? examples[kind] ?? { status: 500 };
    }
    return { status: 404 };
  };

export const executed = (server: FakeAnalyticsServer): QueryKind[] =>
  server.requests
    .filter((request) => request.path === '/v1/queries/execute')
    .map((request) => queryKind(request.body));

/* The own-rows caller value every query filter must carry. */
export const OWN_ROWS =
  '{"op":"eq","args":[{"type":"field","name":"user_hash"},{"type":"param","name":"caller.user_hash"}]}';

/* The priced-row conjunct on a price column; only the token totals carry it. */
export const pricedRow = (column: string): string =>
  `{"op":"ne","args":[{"type":"field","name":"${column}"},{"type":"value","value_type":"null","value":null}]}`;

/* The whole history's conjunct: the row names the deployment it reached. */
export const REACHED_DEPLOYMENT =
  '{"op":"ne","args":[{"type":"field","name":"deployment"},{"type":"value","value_type":"string","value":""}]}';

export const executedFilters = (server: FakeAnalyticsServer): string[] =>
  server.requests
    .filter((request) => request.path === '/v1/queries/execute')
    .map((request) =>
      JSON.stringify((request.body as { filter: unknown }).filter),
    );

/* The rollup schema read: `404` (no rollup for the caller) unless a test lists it. */
export const HOURLY_SCHEMA_PATH =
  '/v1/queries/entities/schema/user_usage_hourly';
export const LOG_SCHEMA_PATH = '/v1/queries/entities/schema/dial_usage_log';

/*
 * Every column of the hourly rollup a history or totals request can read,
 * `budget_assignment` included, which the rollup of ai-dial-analytics#134 has
 * and a table created by hand before it may lack.
 */
export const HOURLY_COLUMNS: readonly string[] = [
  'user_hash',
  'hour',
  'root_deployment',
  'deployment',
  'client_type',
  'budget_cost_object',
  'budget_policy',
  'budget_outcome',
  'budget_assignment',
  'spend',
  'requests',
  'calls',
  'prompt_tokens',
  'cached_prompt_tokens',
  'cache_creation_tokens',
];

/* The caller's schema of the rollup, without the named columns. */
export const hourlySchemaWithout = (...hidden: string[]): FakeResponse => ({
  status: 200,
  body: {
    fields: HOURLY_COLUMNS.filter((name) => !hidden.includes(name)).map(
      (name) => ({ name }),
    ),
  },
});

/*
 * The caller's schema of a rollup imported from ai-dial-analytics#134, which
 * also lists `root_client_type`, without the named columns.
 */
export const hourlyRootClientSchemaWithout = (
  ...hidden: string[]
): FakeResponse => ({
  status: 200,
  body: {
    fields: [...HOURLY_COLUMNS, 'root_client_type']
      .filter((name) => !hidden.includes(name))
      .map((name) => ({ name })),
  },
});

/*
 * Rollup rows of a month: two days without a request time, ranked by root,
 * with an empty root for the rows without one and the rollup's own client
 * types and token sums. The combined and the separate answers hold the same
 * usage.
 */
export const HOURLY_QUERIES: Record<QueryKind, FakeResponse> = {
  combinedGroups: rows(
    {
      usage_day: '2026-11-02 00:00:00',
      root_deployment: '',
      usage_spend: null,
      usage_requests: 10,
    },
    {
      usage_day: '2026-11-02 00:00:00',
      root_deployment: 'my-app',
      usage_spend: '1.5',
      usage_requests: 20,
    },
    {
      usage_day: '2026-11-03 00:00:00',
      root_deployment: '',
      usage_spend: '0.25',
      usage_requests: 12,
    },
  ),
  combinedClients: rows(
    {
      usage_day: '2026-11-02 00:00:00',
      usage_client: 'chat',
      usage_spend: '1.5',
      usage_requests: 30,
    },
    {
      usage_day: '2026-11-03 00:00:00',
      usage_client: 'chat',
      usage_spend: '0.25',
      usage_requests: 12,
    },
  ),
  combinedModels: rows(),
  daily: rows(
    {
      usage_day: '2026-11-02 00:00:00',
      usage_spend: '1.5',
      usage_requests: 30,
    },
    {
      usage_day: '2026-11-03 00:00:00',
      usage_spend: '0.25',
      usage_requests: 12,
    },
  ),
  ranking: rows(
    {
      root_deployment: 'my-app',
      usage_spend: '1.5',
      usage_spend_rank: 1.5,
      usage_requests: 20,
    },
    {
      root_deployment: '',
      usage_spend: '0.25',
      usage_spend_rank: 0.25,
      usage_requests: 22,
    },
  ),
  dailyModels: rows({
    usage_day: '2026-11-02 00:00:00',
    root_deployment: 'my-app',
    usage_spend: '1.5',
    usage_requests: 20,
  }),
  unattributed: rows(
    {
      usage_day: '2026-11-02 00:00:00',
      usage_spend: null,
      usage_requests: 10,
    },
    {
      usage_day: '2026-11-03 00:00:00',
      usage_spend: '0.25',
      usage_requests: 12,
    },
  ),
  servedBy: rows(),
  tokens: rows({
    usage_prompt_tokens: 7000,
    usage_cached_tokens: 5500,
    usage_cache_creation_tokens: 600,
  }),
  clients: rows({
    usage_client: 'chat',
    usage_spend: '1.75',
    usage_spend_rank: 1.75,
    usage_requests: 42,
  }),
  dailyClients: rows(
    {
      usage_day: '2026-11-02 00:00:00',
      usage_client: 'chat',
      usage_spend: '1.5',
      usage_requests: 30,
    },
    {
      usage_day: '2026-11-03 00:00:00',
      usage_client: 'chat',
      usage_spend: '0.25',
      usage_requests: 12,
    },
  ),
};

export interface HourlyAdasScript {
  hourlySchema?: FakeResponse;
  queries?: Partial<Record<QueryKind, FakeResponse>>;
}

/* ADAS with the hourly rollup for the caller; a log schema read answers 500. */
export const hourlyAdas =
  ({
    hourlySchema = hourlySchemaWithout(),
    queries = {},
  }: HourlyAdasScript = {}): ((request: RecordedRequest) => FakeResponse) =>
  (request: RecordedRequest): FakeResponse => {
    if (request.path === HOURLY_SCHEMA_PATH) return hourlySchema;
    if (request.path === '/v1/queries/execute') {
      const kind = queryKind(request.body);
      return queries[kind] ?? HOURLY_QUERIES[kind];
    }
    return { status: 500 };
  };

const COMBINED_KINDS: readonly QueryKind[] = [
  'combinedGroups',
  'combinedClients',
  'combinedModels',
];

/*
 * A full page of a combined document. Its rows are empty, so a history that
 * read one of them would be unavailable.
 */
const FULL_PAGE = rows(
  ...Array.from({ length: COMBINED_PAGE_LIMIT }, () => ({})),
);

/**
 * The same ADAS, but the combined documents of `kinds` fill their page, so the
 * history has to read that part with the separate documents.
 */
export const withFullPages =
  (
    handler: (request: RecordedRequest) => FakeResponse,
    kinds: readonly QueryKind[] = COMBINED_KINDS,
  ): ((request: RecordedRequest) => FakeResponse) =>
  (request: RecordedRequest): FakeResponse =>
    request.path === '/v1/queries/execute' &&
    kinds.includes(queryKind(request.body))
      ? FULL_PAGE
      : handler(request);

/* The entity of every query sent, in order. */
export const executedEntities = (server: FakeAnalyticsServer): string[] =>
  server.requests
    .filter((request) => request.path === '/v1/queries/execute')
    .map((request) => String((request.body as { entity: unknown }).entity));

/* The user every call belongs to unless it names another one. */
export const CALLER_HASH = 'caller-hash';

/** One call as DIAL Core logs it. A call that failed or was refused has no price. */
export interface UsageCall {
  /** ISO-8601 UTC. */
  time: string;
  deployment: string;
  /** What the user called; the deployment itself unless given, null for a row without a root. */
  root?: string | null;
  /** The deployment that made the call; absent on the user's own call. */
  parent?: string;
  client?: string;
  kind?: string;
  budget?: { costObject: string; policy: string };
  /** The assignment that granted the budget; absent for a self-applying policy. */
  assignment?: string;
  outcome?: 'paid' | 'exhausted' | 'no_budget';
  /** The call's own price. */
  price?: number;
  /** The chain's price on the user's own call; the call's own price unless given. */
  totalPrice?: number;
  promptTokens?: number;
  cachedTokens?: number;
  userHash?: string;
  /** The client's session id from `usage_client_identity`; none when absent. */
  session?: string;
  /** The field the session id was read from. */
  sessionSource?: string;
  /** The conversation id DIAL Core logged, which names the root client of a nested call. */
  chatId?: string;
  trace?: string;
  /** The call failed after DIAL Core accepted it (`success = false`). */
  failed?: boolean;
  /** The MCP JSON-RPC method of an MCP call (`kind: 'mcp'`). */
  mcpMethod?: string;
}

const toLogRow = (call: UsageCall): UsageRow => ({
  user_hash: call.userHash ?? CALLER_HASH,
  request_time: new Date(call.time),
  parent_deployment: call.parent ?? null,
  deployment: call.deployment,
  root_deployment: call.root === undefined ? call.deployment : call.root,
  'usage_client_identity.client_type': call.client ?? 'chat',
  event_kind: call.kind ?? 'llm_call',
  budget_cost_object: call.budget?.costObject ?? null,
  budget_policy: call.budget?.policy ?? null,
  budget_outcome: call.outcome ?? null,
  budget_assignment: call.assignment ?? null,
  deployment_price: call.price ?? null,
  total_price: call.totalPrice ?? call.price ?? null,
  prompt_tokens: call.promptTokens ?? null,
  cached_prompt_tokens: call.cachedTokens ?? null,
  cache_creation_tokens: null,
  /* A row the enrichment has no value for reads '' through ADAS's join. */
  'usage_client_identity.client_session_id': call.session ?? '',
  'usage_client_identity.client_session_source': call.sessionSource ?? '',
  trace_id: call.trace ?? null,
  success: !call.failed,
  mcp_method: call.mcpMethod ?? null,
});

/* A sum that skips NULL and is NULL over no value, as in SQL. */
const sumOf = (values: readonly (number | undefined)[]): number | null => {
  const known = values.filter((value) => value !== undefined);
  return known.length === 0 ? null : known.reduce((a, b) => a + b, 0);
};

/*
 * The calls as `user_usage_hourly` holds them: one row per user, UTC hour,
 * root, deployment, client and budget, a missing text as ''. This is our model
 * of ADAS's pipeline; its request and call counts were checked against the log
 * on dev (openspec/changes/archive/2026-12-16-count-failed-usage-requests/design.md, D6).
 */
const toHourlyRows = (calls: readonly UsageCall[]): UsageRow[] => {
  const groups = new Map<string, { key: UsageRow; calls: UsageCall[] }>();
  for (const call of calls) {
    const log = toLogRow(call);
    const hour = new Date(call.time);
    hour.setUTCMinutes(0, 0, 0);
    const key: UsageRow = {
      user_hash: log.user_hash,
      hour,
      root_deployment: log.root_deployment ?? '',
      deployment: log.deployment,
      client_type: log['usage_client_identity.client_type'],
      root_client_type: rootClientOf(call),
      budget_cost_object: log.budget_cost_object ?? '',
      budget_policy: log.budget_policy ?? '',
      budget_outcome: log.budget_outcome ?? '',
      budget_assignment: log.budget_assignment ?? '',
    };
    const id = JSON.stringify(key);
    const group = groups.get(id) ?? { key, calls: [] };
    group.calls.push(call);
    groups.set(id, group);
  }
  return [...groups.values()].map(({ key, calls: grouped }) => ({
    ...key,
    spend: sumOf(grouped.map((call) => call.price)),
    requests: grouped.filter((call) => call.parent === undefined).length,
    calls: grouped.length,
    prompt_tokens: sumOf(
      grouped
        .filter((call) => call.kind !== 'embedding')
        .map((call) => call.promptTokens),
    ),
    cached_prompt_tokens: null,
    cache_creation_tokens: null,
  }));
};

/**
 * ADAS holding these calls, for a caller with the hourly rollup or without it
 * (a 404 to its schema read). It runs each query it gets over the calls, so a
 * figure depends on the conditions of the document.
 */
export const adasWithCalls = (
  source: 'rollup' | 'log',
  calls: readonly UsageCall[],
  hourlySchema: FakeResponse = hourlySchemaWithout(),
): ((request: RecordedRequest) => FakeResponse) => {
  const logRows = calls.map(toLogRow);
  const hourlyRows = toHourlyRows(calls);
  const logSchema: FakeResponse = {
    status: 200,
    body: {
      fields: Object.keys(
        toLogRow({ time: NOW.toISOString(), deployment: 'any' }),
      ).map((name) => ({ name })),
    },
  };
  return (request: RecordedRequest): FakeResponse => {
    switch (request.path) {
      case HOURLY_SCHEMA_PATH:
        return source === 'rollup' ? hourlySchema : { status: 404 };
      case LOG_SCHEMA_PATH:
        return source === 'log' ? logSchema : { status: 500 };
      case '/v1/queries/execute': {
        const query = request.body as UsageQuery;
        return rows(
          ...evaluateUsageQuery(
            query,
            query.entity === 'user_usage_hourly' ? hourlyRows : logRows,
            CALLER_HASH,
          ),
        );
      }
      default:
        return { status: 404 };
    }
  };
};

/* The sessions rollup schema read: `404` (no rollup for the caller) unless a test lists it. */
export const SESSIONS_DAILY_SCHEMA_PATH =
  '/v1/queries/entities/schema/user_sessions_daily';

const MODEL_CALL_KINDS: readonly string[] = ['llm_call', 'embedding'];

/*
 * Whether the sessions rollup counts a call among `model_calls` and
 * `trace_ids`: it has a budget outcome, or it is a chat-completions, Messages,
 * Responses or embedding call that has a price or failed outside an
 * application (epam/ai-dial-analytics#134).
 */
const isRollupModelCall = (call: UsageCall): boolean =>
  call.outcome !== undefined ||
  (MODEL_CALL_KINDS.includes(call.kind ?? 'llm_call') &&
    (call.price !== undefined ||
      (call.failed === true && !call.deployment.startsWith('applications/'))));

/* The client that started the chain, as the sessions rollup names it. */
const rootClientOf = (call: UsageCall): string => {
  const own = call.client ?? 'chat';
  if (call.parent === undefined) return own;
  if (call.chatId?.includes('/.scheduler/')) return 'scheduler';
  return call.chatId ? 'chat' : own;
};

const instantOf = (
  calls: readonly UsageCall[],
  pick: (a: number, b: number) => number,
): Date | null => {
  const times = calls
    .filter((call) => call.kind !== 'mcp')
    .map((call) => Date.parse(call.time));
  return times.length === 0
    ? null
    : new Date(times.reduce((a, b) => pick(a, b)));
};

/*
 * The calls as `user_sessions_daily` holds them: one row per user, UTC day,
 * session, budget, session source and root client, a missing text as ''. This
 * is our model of the `user_sessions_rollup` pipeline of
 * epam/ai-dial-analytics#134, not the pipeline
 * (openspec/changes/archive/2026-12-18-read-sessions-from-daily-rollup/design.md, D8).
 */
export const toSessionsDailyRows = (
  calls: readonly UsageCall[],
): UsageRow[] => {
  const groups = new Map<string, { key: UsageRow; calls: UsageCall[] }>();
  for (const call of calls) {
    const day = new Date(call.time);
    day.setUTCHours(0, 0, 0, 0);
    const key: UsageRow = {
      user_hash: call.userHash ?? CALLER_HASH,
      day,
      client_session_id: call.session ?? '',
      budget_cost_object: call.budget?.costObject ?? '',
      budget_policy: call.budget?.policy ?? '',
      budget_assignment: call.assignment ?? '',
      budget_outcome: call.outcome ?? '',
      client_session_source: call.sessionSource ?? '',
      root_client_type: rootClientOf(call),
    };
    const id = JSON.stringify(key);
    const group = groups.get(id) ?? { key, calls: [] };
    group.calls.push(call);
    groups.set(id, group);
  }
  return [...groups.values()].map(({ key, calls: grouped }) => {
    const modelCalls = grouped.filter(isRollupModelCall);
    const pricedTokens = (pick: (call: UsageCall) => number | undefined) =>
      sumOf(
        grouped
          .filter(
            (call) => call.price !== undefined && call.kind !== 'embedding',
          )
          .map(pick),
      );
    const traces = [
      ...new Set(
        modelCalls.flatMap((call) => (call.trace ? [call.trace] : [])),
      ),
    ].sort();
    return {
      ...key,
      first_request_at: instantOf(grouped, Math.min),
      last_request_at: instantOf(grouped, Math.max),
      spend: sumOf(grouped.map((call) => call.price)),
      model_calls: modelCalls.length,
      prompt_tokens: pricedTokens((call) => call.promptTokens),
      cached_prompt_tokens: pricedTokens((call) => call.cachedTokens),
      turns: traces.length,
      trace_ids: traces,
      mcp_tool_calls: grouped.filter((call) => call.mcpMethod === 'tools/call')
        .length,
    };
  });
};

/* Every column of `user_sessions_daily` (epam/ai-dial-analytics#134). */
export const SESSIONS_DAILY_COLUMNS: readonly string[] = Object.keys(
  toSessionsDailyRows([{ time: NOW.toISOString(), deployment: 'any' }])[0],
);

/* The caller's schema of `user_sessions_daily` without the `hidden` columns. */
export const sessionsDailySchemaWithout = (
  ...hidden: string[]
): FakeResponse => ({
  status: 200,
  body: {
    fields: SESSIONS_DAILY_COLUMNS.filter((name) => !hidden.includes(name)).map(
      (name) => ({ name }),
    ),
  },
});

/* Whether a query document names the column anywhere. */
const namesColumn = (query: UsageQuery, column: string): boolean =>
  JSON.stringify(query).includes(
    `"type":"field","name":${JSON.stringify(column)}`,
  );

/**
 * ADAS holding these calls for the sessions route, for a caller with the
 * sessions rollup or without it (a 404 to its schema read). It runs each query
 * it gets over the calls, so a figure depends on the conditions of the
 * document. `hiddenLogColumns` are left out of the log's schema, and a query
 * that names one of them is answered `400`, as ADAS answers a column its
 * `columns` allowlist hides.
 */
export const sessionsAdasWithCalls = (
  source: 'rollup' | 'log',
  calls: readonly UsageCall[],
  hiddenLogColumns: readonly string[] = [],
): ((request: RecordedRequest) => FakeResponse) => {
  const logRows = calls.map(toLogRow);
  const dailyRows = toSessionsDailyRows(calls);
  const logSchema: FakeResponse = {
    status: 200,
    body: {
      fields: Object.keys(
        toLogRow({ time: NOW.toISOString(), deployment: 'any' }),
      )
        .filter((name) => !hiddenLogColumns.includes(name))
        .map((name) => ({ name })),
    },
  };
  return (request: RecordedRequest): FakeResponse => {
    switch (request.path) {
      case SESSIONS_DAILY_SCHEMA_PATH:
        return source === 'rollup'
          ? sessionsDailySchemaWithout()
          : { status: 404 };
      case LOG_SCHEMA_PATH:
        return source === 'log' ? logSchema : { status: 500 };
      case '/v1/queries/execute': {
        const query = request.body as UsageQuery;
        if (
          query.entity === USAGE_LOG_ENTITY &&
          hiddenLogColumns.some((column) => namesColumn(query, column))
        ) {
          return { status: 400 };
        }
        return rows(
          ...evaluateUsageQuery(
            query,
            query.entity === 'user_sessions_daily' ? dailyRows : logRows,
            CALLER_HASH,
          ),
        );
      }
      default:
        return { status: 404 };
    }
  };
};

/**
 * The same ADAS, but the first (day, session) bounds read of the sessions
 * rollup, the one over the whole window, fills its page, so the route has to
 * read the daily series and the planned ranges instead. Its rows are empty, so
 * a response built from them would be unavailable.
 */
export const withFullSessionBounds = (
  handler: (request: RecordedRequest) => FakeResponse,
): ((request: RecordedRequest) => FakeResponse) => {
  let isFirst = true;
  return (request: RecordedRequest): FakeResponse => {
    const body = request.body as Partial<UsageQuery> | undefined;
    if (
      request.path === '/v1/queries/execute' &&
      body?.entity === 'user_sessions_daily' &&
      body.group_by?.join() === 'usage_day,usage_session_id' &&
      isFirst
    ) {
      isFirst = false;
      return rows(
        ...Array.from({ length: SESSION_DAY_BOUNDS_LIMIT }, () => ({})),
      );
    }
    return handler(request);
  };
};
