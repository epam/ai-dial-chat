import type {
  UsageSessionEntryDto,
  UsageSessionsDailyEntryDto,
  UserUsageSessionsResponseDto,
} from './dto/user-usage-sessions-response.dto';
import {
  CACHED_TOKENS_ALIAS,
  CLIENT_ALIAS,
  DAY_ALIAS,
  FIRST_REQUEST_ALIAS,
  HAS_SESSION_ALIAS,
  LATEST_REQUEST_ALIAS,
  MCP_CALLS_ALIAS,
  PROMPT_TOKENS_ALIAS,
  SESSION_DAILY_LIMIT,
  SESSION_ID_ALIAS,
  SESSION_MCP_LIMIT,
  SESSION_PAGE_LIMIT,
  SESSION_PAGE_SIZE,
  SESSION_SOURCE_ALIAS,
  SESSION_TOTALS_LIMIT,
  SESSIONS_ALIAS,
  TURNS_ALIAS,
  type UsageBudgetRequest,
} from './queries/usage-history.queries';
import type { UsageHistoryPeriod } from './types/usage-history-period';
import type { StructuredQueryResultDto } from './usage-analytics';
import {
  parseClientName,
  parseDay,
  parseName,
  parseRequests,
  parseRequestTime,
  parseTokenCount,
  parseUsage,
  readRows,
  type Row,
  toRoundedSpend,
  type Usage,
  USAGE_CURRENCY,
  UsageHistoryMappingError,
} from './usage-history.mapper';
import type { UsageInterval, UsageWindow } from './usage-period';

/*
 * Maps the sessions queries (S1-S3) to the response. Money stays an exact
 * picodollar bigint until each value is rounded once. Cross-query figures are
 * not reconciled: the queries run at slightly different instants. See
 * openspec/changes/archive/2026-12-03-add-usage-sessions-api/design.md (D5, D8).
 */

/** One session of the page, exact until the response is built. */
export interface SessionRow {
  id: string;
  source: string;
  client: string;
  firstRequestAt: Date;
  lastRequestAt: Date;
  turns: number;
  requests: number;
  spend: bigint;
  /** Present only when S1 was sent with the token sums. */
  promptTokens?: number;
  cachedPromptTokens?: number;
}

/** S1, read: at most a page of sessions, latest first, and whether more exist. */
export interface SessionPage {
  sessions: SessionRow[];
  truncated: boolean;
}

/** S2, read: the totals of every session, and the counted rows without a session id. */
export interface SessionTotals {
  sessions: number;
  turns: number;
  usage: Usage;
  withoutSession: Usage;
}

const ZERO: Usage = { spend: 0n, requests: 0 };

const parseWindowInstant = (cell: unknown, window: UsageInterval): Date => {
  const instant = parseRequestTime(cell);
  if (instant < window.from || instant >= window.to) {
    throw new UsageHistoryMappingError(
      'A request-time cell is outside the window',
    );
  }
  return instant;
};

const parseSessionRow = (
  row: Row,
  window: UsageInterval,
  hasTokens: boolean,
): SessionRow => {
  const firstRequestAt = parseWindowInstant(row[FIRST_REQUEST_ALIAS], window);
  const lastRequestAt = parseWindowInstant(row[LATEST_REQUEST_ALIAS], window);
  if (firstRequestAt > lastRequestAt) {
    throw new UsageHistoryMappingError(
      'A session ends before its first request',
    );
  }
  return {
    id: parseName(row[SESSION_ID_ALIAS], 'session id'),
    source: parseName(row[SESSION_SOURCE_ALIAS], 'session source'),
    client: parseClientName(row[CLIENT_ALIAS]),
    firstRequestAt,
    lastRequestAt,
    turns: parseRequests(row[TURNS_ALIAS]),
    ...parseUsage(row),
    ...(hasTokens && {
      promptTokens: parseTokenCount(row[PROMPT_TOKENS_ALIAS]),
      cachedPromptTokens: parseTokenCount(row[CACHED_TOKENS_ALIAS]),
    }),
  };
};

/* Latest first, then by id in code-unit order, as ADAS sorts the page. */
const byLatestThenId = (a: SessionRow, b: SessionRow): number => {
  const latest = b.lastRequestAt.getTime() - a.lastRequestAt.getTime();
  if (latest !== 0) return latest;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
};

/**
 * S1 rows → the page. ADAS sends one row more than the page to say that more
 * sessions exist; the rows are re-sorted defensively before the page is cut.
 * @param hasTokens whether S1 was sent with the token sums; a NULL sum is 0.
 */
export const mapSessionPage = (
  body: StructuredQueryResultDto,
  window: UsageInterval,
  hasTokens: boolean,
): SessionPage => {
  const rows = readRows(body);
  if (rows.length > SESSION_PAGE_LIMIT) {
    throw new UsageHistoryMappingError(
      'The session page returned more rows than it asked for',
    );
  }
  const ids = new Set<string>();
  const sessions = rows.map((row) => {
    const session = parseSessionRow(row, window, hasTokens);
    if (ids.has(session.id)) {
      throw new UsageHistoryMappingError('A session id is listed twice');
    }
    ids.add(session.id);
    return session;
  });
  return {
    sessions: sessions.sort(byLatestThenId).slice(0, SESSION_PAGE_SIZE),
    truncated: rows.length > SESSION_PAGE_SIZE,
  };
};

/*
 * The group key of S2, `not_empty(session id)`: ClickHouse `notEmpty` returns
 * UInt8 and ADAS types it boolean, so both renderings are read.
 */
const parseHasSession = (cell: unknown): boolean => {
  if (cell === true || cell === 1) return true;
  if (cell === false || cell === 0) return false;
  throw new UsageHistoryMappingError('A has-session cell is not a boolean');
};

/**
 * S2 rows → the totals of every session (the `true` row) and of the counted
 * rows without a session id (the `false` row); a missing row is zero. The
 * distinct counts of the `false` row are not read: its empty id would count
 * as one session.
 */
export const mapSessionTotals = (
  body: StructuredQueryResultDto,
): SessionTotals => {
  const rows = readRows(body);
  if (rows.length > SESSION_TOTALS_LIMIT) {
    throw new UsageHistoryMappingError(
      'The session totals returned more than two rows',
    );
  }
  const totals: SessionTotals = {
    sessions: 0,
    turns: 0,
    usage: ZERO,
    withoutSession: ZERO,
  };
  const seen = new Set<boolean>();
  for (const row of rows) {
    const hasSession = parseHasSession(row[HAS_SESSION_ALIAS]);
    if (seen.has(hasSession)) {
      throw new UsageHistoryMappingError(
        'The session totals repeat a group key',
      );
    }
    seen.add(hasSession);
    if (hasSession) {
      totals.sessions = parseRequests(row[SESSIONS_ALIAS]);
      totals.turns = parseRequests(row[TURNS_ALIAS]);
      totals.usage = parseUsage(row);
    } else {
      totals.withoutSession = parseUsage(row);
    }
  }
  return totals;
};

/** S3 rows → one entry per date of the window, ascending, zero-filled. */
export const mapSessionDaily = (
  body: StructuredQueryResultDto,
  window: UsageWindow,
): UsageSessionsDailyEntryDto[] => {
  const rows = readRows(body);
  if (rows.length > SESSION_DAILY_LIMIT) {
    throw new UsageHistoryMappingError(
      'The session daily series returned more rows than it asked for',
    );
  }
  const dates = new Set(window.dates);
  const byDate = new Map<string, number>();
  for (const row of rows) {
    const date = parseDay(row[DAY_ALIAS], dates);
    if (byDate.has(date)) {
      throw new UsageHistoryMappingError('A day is listed twice');
    }
    byDate.set(date, parseRequests(row[SESSIONS_ALIAS]));
  }
  return window.dates.map((date) => ({
    date,
    sessions: byDate.get(date) ?? 0,
  }));
};

/**
 * S4 rows → the MCP tool calls of every listed session; a session without a
 * row made none. A row for a session the page does not list, a session listed
 * twice or a malformed count is an unexpected response.
 */
export const mapMcpCalls = (
  body: StructuredQueryResultDto,
  sessionIds: readonly string[],
): Map<string, number> => {
  const rows = readRows(body);
  if (rows.length > SESSION_MCP_LIMIT) {
    throw new UsageHistoryMappingError(
      'The MCP call count returned more rows than it asked for',
    );
  }
  const calls = new Map(sessionIds.map((id) => [id, 0]));
  const seen = new Set<string>();
  for (const row of rows) {
    const id = parseName(row[SESSION_ID_ALIAS], 'session id');
    if (!calls.has(id) || seen.has(id)) {
      throw new UsageHistoryMappingError(
        'The MCP call count names a session it was not asked for',
      );
    }
    seen.add(id);
    calls.set(id, parseRequests(row[MCP_CALLS_ALIAS]));
  }
  return calls;
};

export interface UsageSessionsSources {
  period: UsageHistoryPeriod;
  window: UsageWindow;
  budget?: UsageBudgetRequest;
  page: SessionPage;
  totals: SessionTotals;
  daily: UsageSessionsDailyEntryDto[];
  /** The MCP tool calls per listed session, when they were read. */
  mcpCalls?: ReadonlyMap<string, number>;
}

const toSessionEntry = (
  session: SessionRow,
  mcpCalls: ReadonlyMap<string, number> | undefined,
): UsageSessionEntryDto => ({
  id: session.id,
  source: session.source,
  client: session.client,
  firstRequestAt: session.firstRequestAt.toISOString(),
  lastRequestAt: session.lastRequestAt.toISOString(),
  turns: session.turns,
  requests: session.requests,
  spend: toRoundedSpend(session.spend),
  ...(session.promptTokens !== undefined && {
    promptTokens: session.promptTokens,
  }),
  ...(session.cachedPromptTokens !== undefined && {
    cachedPromptTokens: session.cachedPromptTokens,
  }),
  ...(mcpCalls && { mcpCalls: mcpCalls.get(session.id) ?? 0 }),
});

/** Builds the `available: true` sessions response from the mapped figures. */
export const buildAvailableSessions = (
  sources: UsageSessionsSources,
): UserUsageSessionsResponseDto => {
  const { window, budget, page, totals, mcpCalls } = sources;
  return {
    available: true,
    period: {
      name: sources.period,
      from: window.from.toISOString(),
      to: window.to.toISOString(),
    },
    ...(budget && {
      budget: { costObject: budget.costObject, policy: budget.policy },
    }),
    currency: USAGE_CURRENCY,
    totals: {
      sessions: totals.sessions,
      turns: totals.turns,
      requests: totals.usage.requests,
      spend: toRoundedSpend(totals.usage.spend),
    },
    withoutSession: {
      requests: totals.withoutSession.requests,
      spend: toRoundedSpend(totals.withoutSession.spend),
    },
    daily: sources.daily,
    sessions: page.sessions.map((session) => toSessionEntry(session, mcpCalls)),
    truncated: page.truncated,
  };
};
