import type { AnalyticsComponents } from '@epam/ai-dial-typescript-sdk';
import {
  BadRequestException,
  ForbiddenException,
  type Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { getBearerAuthHeaders } from '../common/utils/auth-header';
import {
  type DialAnalyticsClientService,
  EXPECTED_STATUS_HEADER,
} from '../dial/dial-analytics-client.service';
import { describeDialAnalyticsFailure } from '../dial/dial-analytics-failure';
import {
  handleDialAnalyticsFailure,
  readDialAnalyticsData,
} from '../dial/dial-analytics-result';
import {
  BUDGET_ASSIGNMENT_FIELD,
  budgetFields,
  CLIENT_TYPE_FIELD,
  HOURLY_CLIENT_TYPE_FIELD,
  HOURLY_ROOT_CLIENT_SOURCE,
  HOURLY_SOURCE,
  HOURLY_TOKEN_FIELDS,
  isBudgetInstance,
  LOG_SOURCE,
  ROOT_CLIENT_TYPE_FIELD,
  ROOT_DEPLOYMENT_FIELD,
  SESSION_FIELDS,
  SESSION_MCP_FIELDS,
  SESSION_MODEL_CALL_FIELDS,
  SESSION_TOKEN_FIELDS,
  SESSIONS_DAILY_MCP_FIELDS,
  SESSIONS_DAILY_TOKEN_FIELDS,
  sessionsDailyFields,
  TOKEN_FIELDS,
  TOTALS_FIELDS,
  toStructuredQuery,
  USAGE_HOURLY_ENTITY,
  USAGE_LOG_ENTITY,
  USAGE_SESSIONS_DAILY_ENTITY,
  type UsageBudgetRequest,
  type UsageQuery,
  type UsageSource,
} from './queries/usage-history.queries';
import { UsageHistoryUnavailableReason } from './types/usage-history-unavailable-reason';
import { UsageSessionsSource } from './types/usage-sessions-source';

/*
 * The DIAL Analytics (ADAS) calls and failure mapping that the usage history
 * and the usage totals routes share: the caller's schema of the usage log,
 * one fixed query, and how each failure becomes an unavailable reason and one
 * log line. See openspec/changes/archive/2026-12-01-add-usage-spend-totals/design.md (D4).
 */

export type QueryEntitySchemaDto =
  AnalyticsComponents['schemas']['QueryEntitySchemaDto'];

export type StructuredQueryResultDto =
  AnalyticsComponents['schemas']['StructuredQueryResultDto'];

/** What to check when ADAS refuses a read of `entity`, the table the request reads. */
export const forbiddenHint = (entity: string): string =>
  'check the ADAS identity providers (issuer, jwk-set-uri, audiences) for the BFF sign-in ' +
  `providers and the \`*\` read grant on ${entity}`;

export const OWN_ROWS_HINT =
  'every usage query filters on `user_hash = caller.user_hash`, so ADAS rejects it when it is ' +
  'older than 0.23.3 (no query caller values, ai-dial-analytics#86, #94) or when a column policy ' +
  'hides `user_hash` or another column the query reads from the caller; no query is sent ' +
  'without the filter';

/*
 * Appended to the `budget_unsupported` warn of a budget named by cost object
 * and policy: its filter reads `budget_policy`, which ADAS marks sensitive
 * (Postgres V59), so a caller without the clearance does not see it.
 */
const BUDGET_COLUMNS_HINT =
  'ADAS 0.23.3 or later stores them, and `budget_policy` is sensitive: the `*` grant on ' +
  'dial_usage_log needs the `sensitive` clearance, with a `columns` allowlist that keeps it to ' +
  "`budget_policy` (see the chat-api README, 'Columns each feature reads')";

/* The same for a budget named by its instance id, which also reads `budget_assignment`. */
const BUDGET_INSTANCE_HINT =
  '`budget_assignment` and `budget_policy` are sensitive: the `*` grant on dial_usage_log needs ' +
  'the `sensitive` clearance and both in its `columns` allowlist, once SYNC_SENSITIVE_COLUMNS is ' +
  "known to write them (see the chat-api README, 'Columns each feature reads')";

/**
 * What happened to a DIAL Analytics call, for a log line: the raw ADAS status
 * (`DIAL Analytics answered 503`) or what happened instead (`DIAL Analytics
 * timed out`, `… was unreachable`, `… answered an unreadable body`), never a
 * mapped exception's class or status, the token, a body or a row value. Any
 * other error was thrown here, after ADAS answered (a row this module cannot
 * map), so it is named by its class as a failure to read the answer.
 */
export const describeAnalyticsOutcome = (error: unknown): string =>
  describeDialAnalyticsFailure(error) ??
  `chat-api could not read the DIAL Analytics answer (${error instanceof Error ? error.name : 'non-error value'})`;

export const isRefusal = (error: unknown): boolean =>
  error instanceof UnauthorizedException || error instanceof ForbiddenException;

/**
 * Outcome of schema discovery: whether the client-identity field and the root
 * column are visible, and which of the columns the requested budget and the
 * token totals read are not (empty when all are, or without a budget);
 * `error` is set when the schema read failed.
 */
export interface SchemaDiscovery {
  exposed: boolean;
  missingBudgetColumns: string[];
  rootColumn: boolean;
  missingTokenColumns: string[];
  error?: unknown;
}

/*
 * The field names the caller's schema of the usage log lists. The SDK types
 * the body but does not validate it, so the list and each name are checked.
 */
const schemaFieldNames = (schema: QueryEntitySchemaDto): Set<string> => {
  const names = new Set<string>();
  if (!Array.isArray(schema.fields)) return names;
  for (const entry of schema.fields) {
    const name: unknown = entry?.name;
    if (typeof name === 'string') names.add(name);
  }
  return names;
};

/* The fields of `fields` that `names` does not list, in their order. */
const missingFrom = (
  names: ReadonlySet<string>,
  fields: readonly string[],
): string[] => fields.filter((name) => !names.has(name));

/* The columns of the requested budget `names` does not list; none without a budget. */
const missingBudgetFrom = (
  names: ReadonlySet<string>,
  budget: UsageBudgetRequest | undefined,
): string[] => (budget ? missingFrom(names, budgetFields(budget)) : []);

/**
 * Why the caller's schema of the usage log cannot answer for `budget`, as the
 * rest of a `budget_unsupported` log line. It names columns and the grant,
 * never the requested budget.
 * @param missing the budget's columns the schema does not list.
 */
export const describeMissingBudgetColumns = (
  budget: UsageBudgetRequest,
  missing: readonly string[],
): string =>
  isBudgetInstance(budget)
    ? "the caller's DIAL Analytics schema of dial_usage_log does not list " +
      `${missing.join(', ')}; ${BUDGET_INSTANCE_HINT}`
    : "the caller's DIAL Analytics schema of dial_usage_log has no budget columns " +
      `(ai-dial-analytics V18, ai-dial-core#2308); ${BUDGET_COLUMNS_HINT}`;

/** Which columns of the request the caller's schema of the usage log lists. */
export const discoverUsageSchema = (
  schema: QueryEntitySchemaDto,
  budget?: UsageBudgetRequest,
): SchemaDiscovery => {
  const names = schemaFieldNames(schema);
  return {
    exposed: names.has(CLIENT_TYPE_FIELD),
    missingBudgetColumns: missingBudgetFrom(names, budget),
    rootColumn: names.has(ROOT_DEPLOYMENT_FIELD),
    missingTokenColumns: missingFrom(names, TOKEN_FIELDS),
  };
};

/**
 * What the sessions route needs from the caller's schema of the usage log:
 * the session columns it cannot answer without, the requested budget's, the
 * columns of the user scope's model-call rule it narrows without, and the
 * columns of the optional per-session token sums and MCP count. Lists are
 * empty when every column is listed.
 */
export interface SessionSchemaDiscovery {
  missingSessionColumns: string[];
  missingBudgetColumns: string[];
  /** Always empty with a budget, whose documents do not read them. */
  missingModelCallColumns: string[];
  missingTokenColumns: string[];
  missingMcpColumns: string[];
}

/**
 * Which columns of the sessions route the caller's schema lists. Separate from
 * discoverUsageSchema so the history's discovery stays as it is. See
 * openspec/changes/archive/2026-12-03-add-usage-sessions-api/design.md (D3).
 * Without a budget the columns of the model-call condition are reported apart:
 * each is optional, and without one the condition narrows (sessionModelCall);
 * a budget's documents do not name them
 * (openspec/changes/archive/2026-12-22-degrade-sessions-without-model-call-columns/design.md, D1).
 */
export const discoverSessionSchema = (
  schema: QueryEntitySchemaDto,
  budget?: UsageBudgetRequest,
): SessionSchemaDiscovery => {
  const names = schemaFieldNames(schema);
  return {
    missingSessionColumns: missingFrom(names, SESSION_FIELDS),
    missingBudgetColumns: missingBudgetFrom(names, budget),
    missingModelCallColumns: budget
      ? []
      : missingFrom(names, SESSION_MODEL_CALL_FIELDS),
    missingTokenColumns: missingFrom(names, SESSION_TOKEN_FIELDS),
    missingMcpColumns: missingFrom(names, SESSION_MCP_FIELDS),
  };
};

/**
 * The columns of the totals query (TOTALS_FIELDS) the caller's schema does not
 * list; empty when it lists them all. See
 * openspec/changes/archive/2026-12-04-document-usage-analytics-access/design.md (D4).
 */
export const missingTotalsColumns = (schema: QueryEntitySchemaDto): string[] =>
  missingFrom(schemaFieldNames(schema), TOTALS_FIELDS);

/**
 * What the history and totals routes need from the caller's schema of the
 * hourly rollup: the columns of the request it does not list (the request
 * then reads `dial_usage_log`), and the optional client and token columns.
 * See openspec/changes/archive/2026-12-16-read-usage-from-hourly-rollup/design.md (D1, D8).
 */
export interface HourlySchemaDiscovery {
  missingRequired: string[];
  clientColumn: boolean;
  /** Whether the schema lists `root_client_type`, which the client documents then group by. */
  rootClientColumn: boolean;
  missingTokenColumns: string[];
}

/**
 * Which columns of one request the caller's schema of the hourly rollup lists.
 * @param required the request's required rollup columns (`HOURLY_TOTALS_FIELDS`
 * or `hourlyHistoryFields(budget)`).
 */
export const discoverHourlySchema = (
  schema: QueryEntitySchemaDto,
  required: readonly string[],
): HourlySchemaDiscovery => {
  const names = schemaFieldNames(schema);
  return {
    missingRequired: missingFrom(names, required),
    clientColumn: names.has(HOURLY_CLIENT_TYPE_FIELD),
    rootClientColumn: names.has(ROOT_CLIENT_TYPE_FIELD),
    missingTokenColumns: missingFrom(names, HOURLY_TOKEN_FIELDS),
  };
};

const readEntitySchema = async (
  analytics: DialAnalyticsClientService,
  accessToken: string,
  entity: string,
  expectedStatuses?: string,
): Promise<QueryEntitySchemaDto> => {
  try {
    return readDialAnalyticsData(
      await analytics.client.getEntitySchema(entity, {
        headers: {
          ...getBearerAuthHeaders(accessToken),
          ...(expectedStatuses === undefined
            ? {}
            : { [EXPECTED_STATUS_HEADER]: expectedStatuses }),
        },
      }),
    );
  } catch (error) {
    return handleDialAnalyticsFailure(error);
  }
};

/** The caller's schema of the usage log; throws the shared mapping of any failure. */
export const readUsageSchema = (
  analytics: DialAnalyticsClientService,
  accessToken: string,
): Promise<QueryEntitySchemaDto> =>
  readEntitySchema(analytics, accessToken, USAGE_LOG_ENTITY);

/**
 * The caller's schema of the hourly rollup; throws the shared mapping of any
 * failure, a `NotFoundException` when the catalog has no such entity or the
 * caller has no `get` grant on it. That `404` is a normal answer until an
 * environment imports the catalog, so the transport logs it at `debug` (D11).
 */
export const readHourlySchema = (
  analytics: DialAnalyticsClientService,
  accessToken: string,
): Promise<QueryEntitySchemaDto> =>
  readEntitySchema(analytics, accessToken, USAGE_HOURLY_ENTITY, '404');

/*
 * What to do about required columns the rollup's schema hides. The assignment
 * is apart: hours written before the rollup had it hold none, so granting it
 * before they are rebuilt would drop calls from a history without an error.
 */
const hourlyGrantHint = (missing: readonly string[]): string => {
  const others = missing.filter((name) => name !== BUDGET_ASSIGNMENT_FIELD);
  return [
    ...(others.length > 0
      ? [
          `grant ${others.length === missing.length ? 'them' : others.join(', ')} on ` +
            `${USAGE_HOURLY_ENTITY} as on ${USAGE_LOG_ENTITY} ` +
            "(see the chat-api README, 'Columns each feature reads')",
        ]
      : []),
    ...(others.length < missing.length
      ? [
          `grant ${BUDGET_ASSIGNMENT_FIELD} on ${USAGE_HOURLY_ENTITY} only once the table has it ` +
            '(ai-dial-analytics#134) and its past hours are rebuilt ' +
            "(see the chat-api README, 'ADAS prerequisites', 11)",
        ]
      : []),
  ].join('; ');
};

/** The source one request reads, and the rollup's optional columns when it reads the rollup. */
export interface UsageSourceChoice {
  source: UsageSource;
  /** Set only when `source` is the rollup. */
  hourly?: HourlySchemaDiscovery;
}

/**
 * Chooses the source of one history or totals request from the caller's
 * schema of the hourly rollup: the rollup when it lists every `required`
 * column; `dial_usage_log` when ADAS has no such entity for the caller (`404`)
 * or a required column is hidden (one `warn` naming them, or `debug` when it is
 * only `budget_assignment`). Any other failed
 * schema read is rethrown, for the caller to map with reportSchemaFailure: a
 * refusal is `forbidden`, anything else `unavailable`, and the heavy log scan
 * is never the answer to a failing ADAS. Logs the choice at `debug`. See
 * openspec/changes/archive/2026-12-16-read-usage-from-hourly-rollup/design.md (D1).
 * @param subject the log prefix, such as `Usage history (month)`.
 */
export const chooseUsageSource = async (
  analytics: DialAnalyticsClientService,
  accessToken: string,
  limiter: AnalyticsCallLimiter,
  logger: Logger,
  subject: string,
  required: readonly string[],
): Promise<UsageSourceChoice> => {
  let schema: QueryEntitySchemaDto;
  try {
    schema = await limiter.run(() => readHourlySchema(analytics, accessToken));
  } catch (error) {
    if (!(error instanceof NotFoundException)) throw error;
    logger.debug(
      `${subject} reads ${USAGE_LOG_ENTITY}: the caller's DIAL Analytics catalog has no ${USAGE_HOURLY_ENTITY}`,
    );
    return { source: LOG_SOURCE };
  }
  const hourly = discoverHourlySchema(schema, required);
  if (hourly.missingRequired.length > 0) {
    /* No grant adds the assignment before the rollup has it, so alone it is no warning. */
    const isActionable = hourly.missingRequired.some(
      (name) => name !== BUDGET_ASSIGNMENT_FIELD,
    );
    logger[isActionable ? 'warn' : 'debug'](
      `${subject} reads ${USAGE_LOG_ENTITY}: the caller's DIAL Analytics schema of ` +
        `${USAGE_HOURLY_ENTITY} does not list ${hourly.missingRequired.join(', ')}; ` +
        hourlyGrantHint(hourly.missingRequired),
    );
    return { source: LOG_SOURCE };
  }
  logger.debug(`${subject} reads ${USAGE_HOURLY_ENTITY}`);
  return {
    source: hourly.rootClientColumn ? HOURLY_ROOT_CLIENT_SOURCE : HOURLY_SOURCE,
    hourly,
  };
};

/**
 * The caller's schema of the daily sessions rollup; throws the shared mapping
 * of any failure, a `NotFoundException` when the catalog has no such entity or
 * the caller has no grant on it, which the transport logs at `debug`.
 */
export const readSessionsDailySchema = (
  analytics: DialAnalyticsClientService,
  accessToken: string,
): Promise<QueryEntitySchemaDto> =>
  readEntitySchema(analytics, accessToken, USAGE_SESSIONS_DAILY_ENTITY, '404');

/**
 * What a sessions request needs from the caller's schema of the daily
 * sessions rollup: the required columns it does not list (the request then
 * reads `dial_usage_log`), and the columns of the optional token sums and MCP
 * count. The two last lists have the shape of the log's discovery, so one
 * warn line serves both sources.
 */
export interface SessionsDailySchemaDiscovery {
  missingRequired: string[];
  missingTokenColumns: string[];
  missingMcpColumns: string[];
}

/** Which columns of one sessions request the caller's schema of the rollup lists. */
export const discoverSessionsDailySchema = (
  schema: QueryEntitySchemaDto,
  budget?: UsageBudgetRequest,
): SessionsDailySchemaDiscovery => {
  const names = schemaFieldNames(schema);
  return {
    missingRequired: missingFrom(names, sessionsDailyFields(budget)),
    missingTokenColumns: missingFrom(names, SESSIONS_DAILY_TOKEN_FIELDS),
    missingMcpColumns: missingFrom(names, SESSIONS_DAILY_MCP_FIELDS),
  };
};

/** The table one sessions request reads, and the rollup's optional columns when it reads the rollup. */
export type SessionSourceChoice =
  | { source: UsageSessionsSource.Log }
  | {
      source: UsageSessionsSource.Rollup;
      discovery: SessionsDailySchemaDiscovery;
    };

/**
 * Chooses the source of one sessions request from the caller's schema of the
 * daily sessions rollup: the rollup when it lists every required column;
 * `dial_usage_log` when ADAS has no such entity for the caller (`404`, at
 * `debug`) or a required column is hidden (one `warn` naming them). Any other
 * failed schema read is rethrown, for the caller to map with
 * reportSchemaFailure, so the log scan is never the answer to a failing ADAS.
 * Logs the choice at `debug`. See
 * openspec/changes/archive/2026-12-18-read-sessions-from-daily-rollup/design.md (D1).
 * @param subject the log prefix, such as `Usage sessions (month)`.
 */
export const chooseSessionSource = async (
  analytics: DialAnalyticsClientService,
  accessToken: string,
  limiter: AnalyticsCallLimiter,
  logger: Logger,
  subject: string,
  budget: UsageBudgetRequest | undefined,
): Promise<SessionSourceChoice> => {
  let schema: QueryEntitySchemaDto;
  try {
    schema = await limiter.run(() =>
      readSessionsDailySchema(analytics, accessToken),
    );
  } catch (error) {
    if (!(error instanceof NotFoundException)) throw error;
    logger.debug(
      `${subject} reads ${USAGE_LOG_ENTITY}: the caller's DIAL Analytics catalog has no ${USAGE_SESSIONS_DAILY_ENTITY}`,
    );
    return { source: UsageSessionsSource.Log };
  }
  const discovery = discoverSessionsDailySchema(schema, budget);
  if (discovery.missingRequired.length > 0) {
    logger.warn(
      `${subject} reads ${USAGE_LOG_ENTITY}: the caller's DIAL Analytics schema of ` +
        `${USAGE_SESSIONS_DAILY_ENTITY} does not list ${discovery.missingRequired.join(', ')}; ` +
        `grant them on ${USAGE_SESSIONS_DAILY_ENTITY} as on ${USAGE_LOG_ENTITY} ` +
        "(see the chat-api README, 'Columns each feature reads in `user_sessions_daily`')",
    );
    return { source: UsageSessionsSource.Log };
  }
  logger.debug(`${subject} reads ${USAGE_SESSIONS_DAILY_ENTITY}`);
  return { source: UsageSessionsSource.Rollup, discovery };
};

/** The most ADAS calls one history, totals or sessions request keeps in flight (design D7). */
export const ANALYTICS_REQUEST_CONCURRENCY = 4;

/** Runs one request's ADAS calls, at most `limit` at a time. */
export interface AnalyticsCallLimiter {
  run<T>(call: () => Promise<T>): Promise<T>;
}

/**
 * A first-in, first-out gate for the ADAS calls of one request. A call starts
 * only once it holds a slot, so its `ANALYTICS_TIMEOUT_MS`, armed when the
 * call starts, never counts the wait; the slot passes to the next waiting call
 * however the call ends. See openspec/changes/archive/2026-12-16-read-usage-from-hourly-rollup/design.md (D7).
 */
export const createAnalyticsCallLimiter = (
  limit: number,
): AnalyticsCallLimiter => {
  let active = 0;
  const waiting: (() => void)[] = [];
  const acquire = async (): Promise<void> => {
    if (active < limit) {
      active += 1;
      return;
    }
    /* The releasing call hands its slot over, so `active` stays as it is. */
    await new Promise<void>((resolve) => waiting.push(resolve));
  };
  const release = (): void => {
    const next = waiting.shift();
    if (next) {
      next();
    } else {
      active -= 1;
    }
  };
  return {
    run: async <T>(call: () => Promise<T>): Promise<T> => {
      await acquire();
      try {
        return await call();
      } finally {
        release();
      }
    },
  };
};

/** One fixed usage query as the caller; throws the shared mapping of any failure. */
export const runUsageQuery = async (
  analytics: DialAnalyticsClientService,
  accessToken: string,
  query: UsageQuery,
): Promise<StructuredQueryResultDto> => {
  try {
    return readDialAnalyticsData(
      await analytics.client.executeQuery({
        body: toStructuredQuery(query),
        headers: getBearerAuthHeaders(accessToken),
      }),
    );
  } catch (error) {
    return handleDialAnalyticsFailure(error);
  }
};

const reportForbidden = (
  logger: Logger,
  subject: string,
  entity: string,
  error: unknown,
): UsageHistoryUnavailableReason => {
  logger.warn(
    `${subject} refused: ${describeAnalyticsOutcome(error)} ` +
      `to the caller's session token, a configuration problem; ${forbiddenHint(entity)}`,
  );
  return UsageHistoryUnavailableReason.Forbidden;
};

const reportUnavailable = (
  logger: Logger,
  subject: string,
  error: unknown,
): UsageHistoryUnavailableReason => {
  logger.error(`${subject} unavailable: ${describeAnalyticsOutcome(error)}`);
  return UsageHistoryUnavailableReason.Unavailable;
};

/**
 * A failed schema read: `forbidden` when ADAS refused the token (401/403) or
 * the table (404: ADAS answers the schema read so when the caller lacks the
 * `get` grant on it), otherwise `unavailable`; logs one line.
 * @param subject the log prefix, such as `Usage history (month)`.
 * @param entity the ADAS entity whose schema was read, named in the grant hint.
 */
export const reportSchemaFailure = (
  logger: Logger,
  subject: string,
  entity: string,
  error: unknown,
): UsageHistoryUnavailableReason =>
  isRefusal(error) || error instanceof NotFoundException
    ? reportForbidden(logger, subject, entity, error)
    : reportUnavailable(logger, subject, error);

/**
 * A failed usage query or an unexpected response: `forbidden` for 401/403/404,
 * and for a 400 before ADAS has accepted the own-rows filter (the query
 * documents are fixed, so that 400 means ADAS cannot run the filter, and the
 * query is never retried without it); otherwise `unavailable`, a 400 after
 * acceptance being a BFF defect. Logs one line.
 * @param subject the log prefix, such as `Usage history (month)`.
 * @param entity the ADAS entity the query read, named in the grant hint.
 * @param ownRowsAccepted whether ADAS has already run a query with the own-rows caller value.
 */
export const reportQueryFailure = (
  logger: Logger,
  subject: string,
  entity: string,
  error: unknown,
  ownRowsAccepted: boolean,
): UsageHistoryUnavailableReason => {
  if (isRefusal(error) || error instanceof NotFoundException) {
    return reportForbidden(logger, subject, entity, error);
  }
  if (error instanceof BadRequestException && !ownRowsAccepted) {
    logger.warn(
      `${subject} refused: ${describeAnalyticsOutcome(error)} ` +
        `to a usage query; ${OWN_ROWS_HINT}`,
    );
    return UsageHistoryUnavailableReason.Forbidden;
  }
  return reportUnavailable(logger, subject, error);
};
