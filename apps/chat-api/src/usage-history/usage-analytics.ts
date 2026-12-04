import type { AnalyticsComponents } from '@epam/ai-dial-typescript-sdk';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  type Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { getBearerAuthHeaders } from '../common/utils/auth-header';
import type { DialAnalyticsClientService } from '../dial/dial-analytics-client.service';
import {
  handleDialAnalyticsFailure,
  readDialAnalyticsData,
} from '../dial/dial-analytics-result';
import {
  BUDGET_FIELDS,
  CLIENT_TYPE_FIELD,
  ROOT_DEPLOYMENT_FIELD,
  SESSION_FIELDS,
  SESSION_MCP_FIELDS,
  SESSION_TOKEN_FIELDS,
  TOKEN_FIELDS,
  toStructuredQuery,
  USAGE_LOG_ENTITY,
  type UsageQuery,
} from './queries/usage-history.queries';
import { UsageHistoryUnavailableReason } from './types/usage-history-unavailable-reason';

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

export const FORBIDDEN_HINT =
  'check the ADAS identity providers (issuer, jwk-set-uri, audiences) for the BFF sign-in ' +
  'providers and the `*` read grant on dial_usage_log';

export const OWN_ROWS_HINT =
  'every usage query filters on `user_hash = caller.user_hash`, so ADAS rejects it when it is ' +
  'older than 0.24 (no query caller values, ai-dial-analytics#86) or when a column policy hides ' +
  '`user_hash` from the caller; no query is sent without the filter';

/** An identifier for logs: never the token, a body or a row value. */
export const describeError = (error: unknown): string => {
  if (error instanceof HttpException) {
    return `${error.constructor.name} (${error.getStatus()})`;
  }
  return error instanceof Error ? error.name : 'unknown error';
};

export const isRefusal = (error: unknown): boolean =>
  error instanceof UnauthorizedException || error instanceof ForbiddenException;

/**
 * Outcome of schema discovery: whether the client-identity field, the budget
 * columns and the root column are visible, and which of the columns the token
 * totals read are not (empty when all are); `error` is set when the schema
 * read failed.
 */
export interface SchemaDiscovery {
  exposed: boolean;
  budgetColumns: boolean;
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

/** Which optional usage-log columns the caller's schema lists. */
export const discoverUsageSchema = (
  schema: QueryEntitySchemaDto,
): SchemaDiscovery => {
  const names = schemaFieldNames(schema);
  return {
    exposed: names.has(CLIENT_TYPE_FIELD),
    budgetColumns: BUDGET_FIELDS.every((name) => names.has(name)),
    rootColumn: names.has(ROOT_DEPLOYMENT_FIELD),
    missingTokenColumns: TOKEN_FIELDS.filter((name) => !names.has(name)),
  };
};

/**
 * What the sessions route needs from the caller's schema of the usage log:
 * the session columns it cannot answer without, the budget columns, and the
 * columns of the optional per-session token sums and MCP count. Lists are
 * empty when every column is listed.
 */
export interface SessionSchemaDiscovery {
  missingSessionColumns: string[];
  budgetColumns: boolean;
  missingTokenColumns: string[];
  missingMcpColumns: string[];
}

/**
 * Which columns of the sessions route the caller's schema lists. Separate from
 * discoverUsageSchema so the history's discovery stays as it is. See
 * openspec/changes/archive/2026-12-03-add-usage-sessions-api/design.md (D3).
 */
export const discoverSessionSchema = (
  schema: QueryEntitySchemaDto,
): SessionSchemaDiscovery => {
  const names = schemaFieldNames(schema);
  return {
    missingSessionColumns: SESSION_FIELDS.filter((name) => !names.has(name)),
    budgetColumns: BUDGET_FIELDS.every((name) => names.has(name)),
    missingTokenColumns: SESSION_TOKEN_FIELDS.filter(
      (name) => !names.has(name),
    ),
    missingMcpColumns: SESSION_MCP_FIELDS.filter((name) => !names.has(name)),
  };
};

/** The caller's schema of the usage log; throws the shared mapping of any failure. */
export const readUsageSchema = async (
  analytics: DialAnalyticsClientService,
  accessToken: string,
): Promise<QueryEntitySchemaDto> => {
  try {
    return readDialAnalyticsData(
      await analytics.client.getEntitySchema(USAGE_LOG_ENTITY, {
        headers: getBearerAuthHeaders(accessToken),
      }),
    );
  } catch (error) {
    return handleDialAnalyticsFailure(error);
  }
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
  error: unknown,
): UsageHistoryUnavailableReason => {
  logger.warn(
    `${subject} refused: DIAL Analytics answered ${describeError(error)} ` +
      `to the caller's session token, a configuration problem; ${FORBIDDEN_HINT}`,
  );
  return UsageHistoryUnavailableReason.Forbidden;
};

const reportUnavailable = (
  logger: Logger,
  subject: string,
  error: unknown,
): UsageHistoryUnavailableReason => {
  logger.error(
    `${subject} unavailable: DIAL Analytics failed with ${describeError(error)}`,
  );
  return UsageHistoryUnavailableReason.Unavailable;
};

/**
 * A failed schema read: `forbidden` when ADAS refused the token (401/403) or
 * the table (404: ADAS answers the schema read so when the caller lacks the
 * `get` grant on dial_usage_log), otherwise `unavailable`; logs one line.
 * @param subject the log prefix, such as `Usage history (month)`.
 */
export const reportSchemaFailure = (
  logger: Logger,
  subject: string,
  error: unknown,
): UsageHistoryUnavailableReason =>
  isRefusal(error) || error instanceof NotFoundException
    ? reportForbidden(logger, subject, error)
    : reportUnavailable(logger, subject, error);

/**
 * A failed usage query or an unexpected response: `forbidden` for 401/403/404,
 * and for a 400 before ADAS has accepted the own-rows filter (the query
 * documents are fixed, so that 400 means ADAS cannot run the filter, and the
 * query is never retried without it); otherwise `unavailable`, a 400 after
 * acceptance being a BFF defect. Logs one line.
 * @param subject the log prefix, such as `Usage history (month)`.
 * @param ownRowsAccepted whether ADAS has already run a query with the own-rows caller value.
 */
export const reportQueryFailure = (
  logger: Logger,
  subject: string,
  error: unknown,
  ownRowsAccepted: boolean,
): UsageHistoryUnavailableReason => {
  if (isRefusal(error) || error instanceof NotFoundException) {
    return reportForbidden(logger, subject, error);
  }
  if (error instanceof BadRequestException && !ownRowsAccepted) {
    logger.warn(
      `${subject} refused: DIAL Analytics answered ${describeError(error)} ` +
        `to a usage query; ${OWN_ROWS_HINT}`,
    );
    return UsageHistoryUnavailableReason.Forbidden;
  }
  return reportUnavailable(logger, subject, error);
};
