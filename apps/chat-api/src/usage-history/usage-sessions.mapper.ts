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
  SESSION_DAY_BOUNDS_LIMIT,
  SESSION_DAY_BOUNDS_MAX_RANGES,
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
import type { UsageSessionsSpan } from './types/usage-sessions-span';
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
 * Maps the sessions queries (S1-S3, and S5 for the time in sessions) to the response. Money stays an exact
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

/** One date of the daily series: the distinct sessions with a counted row on it. */
export interface SessionDayCount {
  date: string;
  sessions: number;
}

/** S3 rows → one entry per date of the window, ascending, zero-filled. */
export const mapSessionDaily = (
  body: StructuredQueryResultDto,
  window: UsageWindow,
): SessionDayCount[] => {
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

/*
 * The most (day, session) pairs a range is planned with: one below the page,
 * so a full page always means rows arrived after the daily series.
 */
const SESSION_DAY_BOUNDS_RANGE_CAPACITY = SESSION_DAY_BOUNDS_LIMIT - 1;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The S5 reads of one request: the pairs the daily series counts, and their ranges. */
export interface SessionDayBoundsPlan {
  /** The (day, session) pairs of the window: the sum of the daily series. */
  pairs: number;
  /**
   * Consecutive ranges of whole UTC dates, none with more pairs than a page
   * holds; empty without a session, absent when the pairs do not fit in
   * SESSION_DAY_BOUNDS_MAX_RANGES ranges or one date alone fills a page.
   */
  ranges?: UsageWindow[];
}

/* The window of one range of the dates, clipped to the request window. */
const rangeOf = (dates: string[], window: UsageWindow): UsageWindow => {
  const start = Date.parse(`${dates[0]}T00:00:00.000Z`);
  const end = Date.parse(`${dates[dates.length - 1]}T00:00:00.000Z`) + DAY_MS;
  return {
    from: new Date(Math.max(start, window.from.getTime())),
    to: new Date(Math.min(end, window.to.getTime())),
    dates,
  };
};

/**
 * Plans the S5 reads from the daily series: consecutive dates are packed into
 * one range while its pairs stay below a page, from the first date with a
 * session on. Each range is read whole by its own window bounds, never by
 * offset, so rows ingested between two reads cannot move a pair from one
 * read into another
 * (openspec/changes/archive/2026-12-10-add-daily-usage-groups/design.md, D5).
 */
export const planSessionDayBounds = (
  daily: readonly SessionDayCount[],
  window: UsageWindow,
): SessionDayBoundsPlan => {
  const pairs = daily.reduce((total, entry) => total + entry.sessions, 0);
  if (
    daily.some((entry) => entry.sessions > SESSION_DAY_BOUNDS_RANGE_CAPACITY)
  ) {
    return { pairs };
  }
  const groups: string[][] = [];
  let current: string[] = [];
  let currentPairs = 0;
  for (const { date, sessions } of daily) {
    if (current.length === 0 && sessions === 0) continue;
    if (currentPairs + sessions > SESSION_DAY_BOUNDS_RANGE_CAPACITY) {
      groups.push(current);
      current = [];
      currentPairs = 0;
    }
    current.push(date);
    currentPairs += sessions;
  }
  if (current.length > 0) groups.push(current);
  if (groups.length > SESSION_DAY_BOUNDS_MAX_RANGES) return { pairs };
  return { pairs, ranges: groups.map((dates) => rangeOf(dates, window)) };
};

/** One S5 read: the range it covered and ADAS's answer. */
export interface SessionDayBoundsRead {
  range: UsageWindow;
  body: StructuredQueryResultDto;
}

/* The UTC date of an instant, as `YYYY-MM-DD`. */
const utcDateOf = (instant: Date): string => instant.toISOString().slice(0, 10);

/* The (date, session) pairs of the reads, per date: how many and their summed spans. */
interface DayBoundsTotals {
  sessions: number;
  durationMs: number;
}

/*
 * Reads every (date, session) row of the reads with the checks of
 * mapSessionDayBounds; a full page is left to the caller.
 */
const readDayBounds = (
  reads: readonly SessionDayBoundsRead[],
): Map<string, DayBoundsTotals> => {
  const totals = new Map<string, DayBoundsTotals>();
  const seen = new Set<string>();
  for (const { range, body } of reads) {
    const dates = new Set(range.dates);
    for (const row of readRows(body)) {
      const date = parseDay(row[DAY_ALIAS], dates);
      const id = parseName(row[SESSION_ID_ALIAS], 'session id');
      const first = parseWindowInstant(row[FIRST_REQUEST_ALIAS], range);
      const last = parseWindowInstant(row[LATEST_REQUEST_ALIAS], range);
      if (utcDateOf(first) !== date || utcDateOf(last) !== date) {
        throw new UsageHistoryMappingError(
          'A day-bounds instant is not on its own day',
        );
      }
      if (first > last) {
        throw new UsageHistoryMappingError(
          'A day-bounds first request is after its last',
        );
      }
      const key = JSON.stringify([date, id]);
      if (seen.has(key)) {
        throw new UsageHistoryMappingError(
          'A (day, session) pair is listed twice',
        );
      }
      seen.add(key);
      const day = totals.get(date) ?? { sessions: 0, durationMs: 0 };
      totals.set(date, {
        sessions: day.sessions + 1,
        durationMs: day.durationMs + (last.getTime() - first.getTime()),
      });
    }
  }
  return totals;
};

/**
 * S5 reads → the time in sessions of each date: for every (date, session)
 * pair, the milliseconds from its first to its last counted request on that
 * date, summed per date. A full page, a date outside its range, an instant
 * off its row's date or outside the range, a first instant after the last, an
 * empty session id or a pair listed twice is an unexpected response.
 */
export const mapSessionDayBounds = (
  reads: readonly SessionDayBoundsRead[],
): Map<string, number> => {
  for (const { body } of reads) {
    if (readRows(body).length >= SESSION_DAY_BOUNDS_LIMIT) {
      throw new UsageHistoryMappingError(
        'A day-bounds range holds more (day, session) pairs than the daily series counted',
      );
    }
  }
  return new Map(
    [...readDayBounds(reads)].map(([date, { durationMs }]) => [
      date,
      durationMs,
    ]),
  );
};

/** The daily series and the time in sessions per date, from one read of the whole window. */
export interface SessionDays {
  daily: SessionDayCount[];
  durations: Map<string, number>;
}

/**
 * The rollup's (day, session) bounds over the whole window (R3) → the daily
 * series and the time in sessions per date, by the checks of
 * mapSessionDayBounds; undefined when the read filled its page, which is then
 * not used (openspec/changes/archive/2026-12-18-read-sessions-from-daily-rollup/design.md, D3).
 */
export const mapSessionDays = (
  body: StructuredQueryResultDto,
  window: UsageWindow,
): SessionDays | undefined => {
  if (readRows(body).length >= SESSION_DAY_BOUNDS_LIMIT) return undefined;
  const totals = readDayBounds([{ range: window, body }]);
  return {
    daily: window.dates.map((date) => ({
      date,
      sessions: totals.get(date)?.sessions ?? 0,
    })),
    durations: new Map(
      [...totals].map(([date, { durationMs }]) => [date, durationMs]),
    ),
  };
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
  /** The period or the date the request named; `period` echoes it. */
  span: UsageSessionsSpan;
  window: UsageWindow;
  budget?: UsageBudgetRequest;
  page: SessionPage;
  totals: SessionTotals;
  daily: SessionDayCount[];
  /** The time in sessions per date from S5; a date without spans reads zero. */
  durations: ReadonlyMap<string, number>;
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
      ...('date' in sources.span
        ? { date: sources.span.date }
        : { name: sources.span.period }),
      from: window.from.toISOString(),
      to: window.to.toISOString(),
    },
    ...(budget && { budget }),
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
    daily: sources.daily.map(
      ({ date, sessions }): UsageSessionsDailyEntryDto => ({
        date,
        sessions,
        durationMs: sources.durations.get(date) ?? 0,
      }),
    ),
    sessions: page.sessions.map((session) => toSessionEntry(session, mcpCalls)),
    truncated: page.truncated,
  };
};
