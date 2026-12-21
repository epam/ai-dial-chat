import type { AnalyticsComponents } from '@epam/ai-dial-typescript-sdk';
import type {
  UsageHistoryClientEntryDto,
  UsageHistoryDailyEntryDto,
  UsageHistoryModelEntryDto,
  UsageHistoryServedByEntryDto,
  UserUsageHistoryResponseDto,
} from './dto/user-usage-history-response.dto';
import {
  CACHE_CREATION_TOKENS_ALIAS,
  CACHED_TOKENS_ALIAS,
  CLIENT_ALIAS,
  CLIENT_SPLIT_LIMIT,
  COMBINED_PAGE_LIMIT,
  DAILY_TOP_CLIENT_COUNT,
  DAY_ALIAS,
  DEPLOYMENT_FIELD,
  groupField,
  isRootBreakdown,
  LATEST_REQUEST_ALIAS,
  MODEL_RANKING_LIMIT,
  PROMPT_TOKENS_ALIAS,
  REQUESTS_ALIAS,
  ROOT_DEPLOYMENT_FIELD,
  SERVED_BY_LIMIT,
  SPEND_ALIAS,
  TOKEN_TOTALS_LIMIT,
  TOP_MODEL_COUNT,
  UNKNOWN_CLIENT,
  type UsageBudget,
  type UsageSource,
} from './queries/usage-history.queries';
import type { UsageHistorySpan } from './types/usage-history-span';
import { UsageHistoryWindowKind } from './types/usage-history-window-kind';
import type { UsageWindow } from './usage-period';

/** Name of the remainder entry beyond the top deployments. */
export const OTHER_DEPLOYMENT = 'other';
/** Name of the entry for a budget's paid rows without a root (root breakdown only). */
export const UNATTRIBUTED_DEPLOYMENT = 'unattributed';
export { UNKNOWN_CLIENT };
/** Name of the per-day remainder beyond the listed client types. */
export const OTHER_CLIENT = 'other';
export const USAGE_CURRENCY = 'USD';

/** An ADAS response that does not have the shape the fixed queries produce. */
export class UsageHistoryMappingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = UsageHistoryMappingError.name;
  }
}

/*
 * Money is kept as a bigint count of 10^-12 USD, the scale of ADAS'
 * Decimal(38, 12), so sums and remainders are exact; it is rounded once per
 * output value.
 */
const PICOS_PER_MICRO = 1_000_000n;
const MONEY_PATTERN = /^(-?)(\d+)(?:\.(\d+))?$/;
const COUNT_PATTERN = /^\d+$/;
/*
 * ADAS renders `to_string` as ClickHouse `toString`, so the day bucket's text
 * follows the type `toStartOfInterval(…, INTERVAL 1 DAY, 'UTC')` returns:
 * `Date` (`2026-11-02`), `DateTime` (`2026-11-02 00:00:00`) or `DateTime64`
 * (`2026-11-02 00:00:00.000`). All three are midnight of the same date.
 */
const DAY_PATTERN = /^(\d{4}-\d{2}-\d{2})(?: 00:00:00(?:\.0{1,9})?)?$/;
/*
 * The latest request of a day, as ClickHouse `toString` renders the
 * `max(request_time)` aggregate: `DateTime` (`2026-11-03 09:52:17`) or
 * `DateTime64` with 1 to 9 fraction digits (`2026-11-03 09:52:17.204`).
 */
const LATEST_REQUEST_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?$/;

/** Exact spend in picodollars and a request count. */
export interface Usage {
  spend: bigint;
  requests: number;
}

/** An ADAS query response, as the SDK types it (not validated). */
type StructuredQueryResultDto =
  AnalyticsComponents['schemas']['StructuredQueryResultDto'];

export type Row = Record<string, unknown>;

const ZERO: Usage = { spend: 0n, requests: 0 };

const addUsage = (a: Usage, b: Usage): Usage => ({
  spend: a.spend + b.spend,
  requests: a.requests + b.requests,
});

/* Adds `usage` to what `sums` holds for `key`. */
const addTo = (sums: Map<string, Usage>, key: string, usage: Usage): void => {
  sums.set(key, addUsage(sums.get(key) ?? ZERO, usage));
};

const isEmptyUsage = (usage: Usage): boolean =>
  usage.spend === 0n && usage.requests === 0;

/* A later query may see rows ingested after an earlier one; a remainder never goes negative. */
const remainder = (total: Usage, part: Usage): Usage => ({
  spend: total.spend > part.spend ? total.spend - part.spend : 0n,
  requests: Math.max(total.requests - part.requests, 0),
});

const roundHalfAwayFromZero = (value: bigint, step: bigint): bigint => {
  const negative = value < 0n;
  const magnitude = negative ? -value : value;
  let quotient = magnitude / step;
  if ((magnitude % step) * 2n >= step) {
    quotient += 1n;
  }
  return negative ? -quotient : quotient;
};

/** Rounds picodollars half away from zero to 6 decimal places. */
export const toRoundedSpend = (picos: bigint): number =>
  Number(roundHalfAwayFromZero(picos, PICOS_PER_MICRO)) / 1_000_000;

/**
 * Parses ADAS' decimal text (or null, a sum over no price) into picodollars.
 * Only text is accepted: the queries select money through `to_string`, so a
 * number here means the response shape changed, and a float would silently
 * bring back the imprecision this parser exists to avoid.
 */
export const parseSpend = (cell: unknown): bigint => {
  if (cell == null) return 0n;
  const match = typeof cell === 'string' ? MONEY_PATTERN.exec(cell) : null;
  if (!match) {
    throw new UsageHistoryMappingError('A spend cell is not a decimal number');
  }
  const [, sign, whole, fraction = ''] = match;
  /* Scale to 18 fraction digits, then round to the 12 ADAS stores. */
  const atom = BigInt(whole + fraction.padEnd(18, '0').slice(0, 18));
  const picos = roundHalfAwayFromZero(atom, 1_000_000n);
  return sign === '-' ? -picos : picos;
};

/** A count cell: a JSON number or digits, a non-negative safe integer. */
export const parseRequests = (cell: unknown): number => {
  const value =
    typeof cell === 'string' && COUNT_PATTERN.test(cell) ? Number(cell) : cell;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new UsageHistoryMappingError('A request-count cell is not a count');
  }
  return value;
};

/** A day-bucket cell, `YYYY-MM-DD` of one of `dates`. */
export const parseDay = (cell: unknown, dates: ReadonlySet<string>): string => {
  const match = typeof cell === 'string' ? DAY_PATTERN.exec(cell) : null;
  if (!match || !dates.has(match[1])) {
    throw new UsageHistoryMappingError('A day cell is outside the window');
  }
  return match[1];
};

/*
 * A `request_time` aggregate as ClickHouse `toString` renders it, and a real
 * time. The fraction is truncated to milliseconds, so the instant never passes
 * the request itself.
 */
export const parseRequestTime = (cell: unknown): Date => {
  const match =
    typeof cell === 'string' ? LATEST_REQUEST_PATTERN.exec(cell) : null;
  if (!match) {
    throw new UsageHistoryMappingError(
      'A latest-request cell is not a timestamp',
    );
  }
  const [, year, month, date, hours, minutes, seconds, fraction = ''] = match;
  const instant = new Date(
    Date.UTC(
      Number(year),
      Number(month) - 1,
      Number(date),
      Number(hours),
      Number(minutes),
      Number(seconds),
      Number(fraction.padEnd(3, '0').slice(0, 3)),
    ),
  );
  if (
    instant.toISOString().slice(0, 19) !==
    `${year}-${month}-${date}T${hours}:${minutes}:${seconds}`
  ) {
    throw new UsageHistoryMappingError(
      'A latest-request cell is not a time of its day',
    );
  }
  return instant;
};

/* A day's latest request: a real time of that day. */
const parseLatestRequest = (cell: unknown, day: string): Date => {
  const instant = parseRequestTime(cell);
  if (instant.toISOString().slice(0, 10) !== day) {
    throw new UsageHistoryMappingError(
      'A latest-request cell is outside its day',
    );
  }
  return instant;
};

/** A non-empty text cell, such as a deployment, root or session id. */
export const parseName = (cell: unknown, what: string): string => {
  if (typeof cell !== 'string' || cell.length === 0) {
    throw new UsageHistoryMappingError(`A ${what} cell is not a name`);
  }
  return cell;
};

/**
 * A client-type cell of the client-identity enrichment: a missing value (null
 * or empty) is `unknown`, anything but text is malformed.
 */
export const parseClientName = (cell: unknown): string => {
  if (cell != null && typeof cell !== 'string') {
    throw new UsageHistoryMappingError('A client cell is not a name');
  }
  return cell ? cell : UNKNOWN_CLIENT;
};

/*
 * A token sum: null (a sum over no counter, which the provider did not
 * report) is zero; otherwise a non-negative safe integer, sent as a JSON
 * number or as digits.
 */
export const parseTokenCount = (cell: unknown): number => {
  if (cell == null) return 0;
  const value =
    typeof cell === 'string' && COUNT_PATTERN.test(cell) ? Number(cell) : cell;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new UsageHistoryMappingError('A token cell is not a count');
  }
  return value;
};

/** One row's spend and request cells; throws UsageHistoryMappingError on a malformed cell. */
export const parseUsage = (row: Row): Usage => ({
  spend: parseSpend(row[SPEND_ALIAS]),
  requests: parseRequests(row[REQUESTS_ALIAS]),
});

/**
 * The `rows` of an ADAS query response. The SDK types the body but does not
 * validate it, so the list and each row are checked; cell values are checked
 * by the parsers that read them.
 */
export const readRows = (body: StructuredQueryResultDto): Row[] => {
  const { rows } = body;
  if (
    !Array.isArray(rows) ||
    !rows.every((row) => row != null && typeof row === 'object')
  ) {
    throw new UsageHistoryMappingError('The query response has no rows');
  }
  return rows;
};

/**
 * Whether the answer to a combined document (H1-H3) fills its page, so rows
 * beyond it may be missing and none of it may be used
 * (openspec/changes/archive/2026-12-17-reduce-usage-history-queries/design.md, D4).
 * An answer without rows is not full: whoever reads it refuses it.
 */
export const isFullCombinedPage = ({
  rows,
}: StructuredQueryResultDto): boolean =>
  Array.isArray(rows) && rows.length >= COMBINED_PAGE_LIMIT;

interface RankedDeployment extends Usage {
  deployment: string;
}

const byUsageThenName = <T extends Usage>(
  nameOf: (entry: T) => string,
): ((a: T, b: T) => number) => {
  return (a, b) => {
    if (a.spend !== b.spend) return a.spend > b.spend ? -1 : 1;
    if (a.requests !== b.requests) return b.requests - a.requests;
    return nameOf(a).localeCompare(nameOf(b));
  };
};

/** Q2 rows, read: the named groups in rank order, and what the page says about the rest. */
export interface DeploymentRanking {
  /** The named deployments (or roots, in a root breakdown), in rank order. */
  named: RankedDeployment[];
  /** Whether a row of the page has no root (a root breakdown only). */
  hasUnrooted: boolean;
  /** Whether the page is full, so a group beyond it may be unseen. */
  isFullPage: boolean;
}

/*
 * Whether a root cell is the group of rows without a root: null on the log, ''
 * on the rollup (design D2). It is the value Q5 compares, so a cell that Q5
 * could not match is malformed, not silently missing from `byModel`.
 */
const isNoRoot = (cell: unknown, source: UsageSource): boolean =>
  cell === source.noRootValue;

/**
 * Q2 rows → the named groups in rank order. In a root breakdown (a budget's,
 * or the whole history's on the rollup) a null root, '' on the rollup, is the
 * group of rows without a root: it is not named, and its figures come from the
 * per-day query without a root. Anywhere else a null name is an unexpected
 * response.
 */
export const rankDeployments = (
  rankingBody: StructuredQueryResultDto,
  budget: UsageBudget | undefined,
  source: UsageSource,
): DeploymentRanking => {
  const rows = readRows(rankingBody);
  const group = groupField(budget, source);
  const acceptsNoRoot = isRootBreakdown(budget, source);
  const named: RankedDeployment[] = [];
  let hasUnrooted = false;
  for (const row of rows) {
    const usage = parseUsage(row);
    if (acceptsNoRoot && isNoRoot(row[group], source)) {
      hasUnrooted = true;
      continue;
    }
    named.push({ deployment: parseName(row[group], group), ...usage });
  }
  return {
    named: named.sort(byUsageThenName((entry) => entry.deployment)),
    hasUnrooted,
    isFullPage: rows.length >= MODEL_RANKING_LIMIT,
  };
};

/*
 * The first ten ranked entries once a real one called `other` is folded into
 * the remainder of that name. The place it frees goes to the next entry only
 * when that one has spend, so a model or client whose calls all failed never
 * stands in for one that was paid for
 * (openspec/changes/archive/2026-12-16-count-failed-usage-requests/design.md, D4).
 */
const topWithoutReserved = <T extends { spend: bigint | number }>(
  ranked: readonly T[],
  nameOf: (entry: T) => string,
  reserved: string,
  count: number,
): T[] =>
  ranked
    .filter(
      (entry, rank) =>
        nameOf(entry) !== reserved && (rank < count || entry.spend > 0),
    )
    .slice(0, count);

/** The named entries of `byModel`, and whether an `other` remainder follows them. */
export interface TopDeployments {
  top: RankedDeployment[];
  hasOther: boolean;
}

/** The deployments or roots `byModel` lists by name. */
export const namesOf = ({ top }: TopDeployments): Set<string> =>
  new Set(top.map((entry) => entry.deployment));

/* The names `byModel` reserves in a root breakdown, never listed as a root. */
const RESERVED_ROOT_NAMES: ReadonlySet<string> = new Set([
  OTHER_DEPLOYMENT,
  UNATTRIBUTED_DEPLOYMENT,
]);

/**
 * The named entries of `byModel`: the top 10, or every one when no remainder
 * exists. In a root breakdown a real root called `other` or `unattributed` is
 * never listed, so it lands in the remainder, which then exists, and both
 * reserved keys always mean the remainder and the rows without a root.
 * Elsewhere a real deployment called `other` is listed by name, unless a
 * remainder exists, which it is then folded into.
 */
export const selectTopDeployments = (
  ranking: Pick<DeploymentRanking, 'named'>,
  budget: UsageBudget | undefined,
  source: UsageSource,
): TopDeployments => {
  const { named } = ranking;
  if (isRootBreakdown(budget, source)) {
    const listable = named.filter(
      (entry) => !RESERVED_ROOT_NAMES.has(entry.deployment),
    );
    return {
      top: listable.slice(0, TOP_MODEL_COUNT),
      hasOther:
        listable.length > TOP_MODEL_COUNT || listable.length < named.length,
    };
  }
  if (named.length <= TOP_MODEL_COUNT) {
    return { top: [...named], hasOther: false };
  }
  return {
    top: topWithoutReserved(
      named,
      (entry) => entry.deployment,
      OTHER_DEPLOYMENT,
      TOP_MODEL_COUNT,
    ),
    hasOther: true,
  };
};

/**
 * Whether the per-day query without a root is needed: in a root breakdown,
 * when the ranking lists a row without a root, or fills its page and so may
 * hide one.
 */
export const needsUnattributedQuery = (
  ranking: DeploymentRanking,
  budget: UsageBudget | undefined,
  source: UsageSource,
): boolean =>
  isRootBreakdown(budget, source) &&
  (ranking.hasUnrooted || ranking.isFullPage);

/** Q7's sums: `prompt` includes `cached` and `cacheCreation` (OpenAI accounting). */
export interface UsageTokens {
  prompt: number;
  cached: number;
  cacheCreation: number;
}

/**
 * Q7 → the window's token sums. The global aggregate answers exactly one row;
 * anything else, or a cell that is not a count, throws UsageHistoryMappingError.
 */
export const mapTokenTotals = (body: StructuredQueryResultDto): UsageTokens => {
  const rows = readRows(body);
  if (rows.length !== TOKEN_TOTALS_LIMIT) {
    throw new UsageHistoryMappingError(
      'The token totals response is not one row',
    );
  }
  const [row] = rows;
  return {
    prompt: parseTokenCount(row[PROMPT_TOKENS_ALIAS]),
    cached: parseTokenCount(row[CACHED_TOKENS_ALIAS]),
    cacheCreation: parseTokenCount(row[CACHE_CREATION_TOKENS_ALIAS]),
  };
};

/** The client split (Q4), already mapped and ranked, and its per-day split (Q8). */
export interface UsageClientBreakdownSources {
  /** Q4 rows, mapped: the top-level `byClient`. */
  byClient: UsageHistoryClientEntryDto[];
  /** The client types Q8 was sent for, chosen from `byClient` by selectTopClients. */
  top: TopClients;
  /** Q8 response; absent only when `top` lists no client type. */
  dailyClientSplit?: StructuredQueryResultDto;
}

export interface UsageHistorySources {
  /** The period or the range of dates the request named; `period` echoes it. */
  period: UsageHistorySpan;
  window: UsageWindow;
  /** The budget every query was narrowed to; absent for the user's whole history. */
  budget?: UsageBudget;
  /** Where every query read its rows. */
  source: UsageSource;
  /** Q1 response. */
  dailyTotals: StructuredQueryResultDto;
  /** Q2 rows, already ranked. */
  ranked: DeploymentRanking;
  /** Q3 response; absent when no deployment or root is listed by name. */
  dailyTopModels?: StructuredQueryResultDto;
  /** Q5 response (root breakdown only); absent when no row can lack a root. */
  dailyUnattributed?: StructuredQueryResultDto;
  /** Q6 response (root_nested only); absent when no root is listed by name. */
  servedBy?: StructuredQueryResultDto;
  /** Q4 and Q8 responses; absent when the enrichment is unavailable or either query failed. */
  clientBreakdown?: UsageClientBreakdownSources;
  /** Q7's sums, already mapped; absent when they were not read. */
  tokens?: UsageTokens;
}

const mapDailyTotals = (
  body: StructuredQueryResultDto,
  dates: ReadonlySet<string>,
): Map<string, Usage> => {
  const byDate = new Map<string, Usage>();
  for (const row of readRows(body)) {
    const date = parseDay(row[DAY_ALIAS], dates);
    byDate.set(date, addUsage(byDate.get(date) ?? ZERO, parseUsage(row)));
  }
  return byDate;
};

/* Q1 rows → the latest counted request of the window, or undefined without rows. */
const latestRequestOf = (
  body: StructuredQueryResultDto,
  dates: ReadonlySet<string>,
): Date | undefined => {
  let latest: Date | undefined;
  for (const row of readRows(body)) {
    const instant = parseLatestRequest(
      row[LATEST_REQUEST_ALIAS],
      parseDay(row[DAY_ALIAS], dates),
    );
    if (latest === undefined || instant > latest) latest = instant;
  }
  return latest;
};

const mapDailyTopModels = (
  body: StructuredQueryResultDto,
  dates: ReadonlySet<string>,
  topNames: ReadonlySet<string>,
  group: string,
): Map<string, Map<string, Usage>> => {
  const byDate = new Map<string, Map<string, Usage>>();
  for (const row of readRows(body)) {
    const date = parseDay(row[DAY_ALIAS], dates);
    const deployment = parseName(row[group], group);
    if (!topNames.has(deployment)) {
      throw new UsageHistoryMappingError(
        'A per-day model row names a deployment that was not requested',
      );
    }
    const day = byDate.get(date) ?? new Map<string, Usage>();
    day.set(deployment, addUsage(day.get(deployment) ?? ZERO, parseUsage(row)));
    byDate.set(date, day);
  }
  return byDate;
};

/** Q6 rows, read: the models of each requested root, and whether the page is full. */
export interface ServedByRows {
  byRoot: Map<string, Map<string, Usage>>;
  /** Whether Q6 returned its limit, so its lowest-spend pairs may be cut. */
  isFullPage: boolean;
}

/** Q6 rows → the models of each requested root, with their usage. */
export const mapServedBy = (
  body: StructuredQueryResultDto,
  topNames: ReadonlySet<string>,
): ServedByRows => {
  const rows = readRows(body);
  const byRoot = new Map<string, Map<string, Usage>>();
  for (const row of rows) {
    const root = parseName(row[ROOT_DEPLOYMENT_FIELD], ROOT_DEPLOYMENT_FIELD);
    if (!topNames.has(root)) {
      throw new UsageHistoryMappingError(
        'A served-by row names a root that was not requested',
      );
    }
    const model = parseName(row[DEPLOYMENT_FIELD], DEPLOYMENT_FIELD);
    const models = byRoot.get(root) ?? new Map<string, Usage>();
    models.set(model, addUsage(models.get(model) ?? ZERO, parseUsage(row)));
    byRoot.set(root, models);
  }
  return { byRoot, isFullPage: rows.length >= SERVED_BY_LIMIT };
};

/*
 * A root's `servedBy`: its models by spend, each spend rounded on its own.
 * Below the served-by limit every model of the root is listed. At the limit
 * the page may have cut the lowest-spend pairs, so a final `other` holds what
 * the listed models leave of the root's figures, and a real model called
 * `other` is folded into it. Q6 runs after the ranking, and H3 beside H1, so
 * rows added in between can make the listed models sum slightly above their
 * root, or with H3 slightly below it.
 */
const buildServedBy = (
  root: Usage,
  models: ReadonlyMap<string, Usage> | undefined,
  isFullPage: boolean,
): UsageHistoryServedByEntryDto[] => {
  const listed = [...(models ?? new Map<string, Usage>()).entries()].map(
    ([deployment, usage]) => ({ deployment, ...usage }),
  );
  const rest = isFullPage
    ? remainder(root, listed.reduce(addUsage, ZERO))
    : ZERO;
  const hasRest = !isEmptyUsage(rest);
  const entries = listed
    .filter((entry) => !hasRest || entry.deployment !== OTHER_DEPLOYMENT)
    .sort(byUsageThenName((entry) => entry.deployment))
    .map(({ deployment, spend, requests }) => ({
      deployment,
      spend: toRoundedSpend(spend),
      requests,
    }));
  if (hasRest) {
    const other = listed
      .filter((entry) => entry.deployment === OTHER_DEPLOYMENT)
      .reduce(addUsage, rest);
    entries.push({
      deployment: OTHER_DEPLOYMENT,
      spend: toRoundedSpend(other.spend),
      requests: other.requests,
    });
  }
  return entries;
};

/* The clients in rank order, each spend rounded once. */
const toClientEntries = (
  byClient: ReadonlyMap<string, Usage>,
): UsageHistoryClientEntryDto[] =>
  [...byClient.entries()]
    .map(([client, usage]) => ({ client, ...usage }))
    .sort(byUsageThenName((entry) => entry.client))
    .map(({ client, spend, requests }) => ({
      client,
      spend: toRoundedSpend(spend),
      requests,
    }));

/** Q4 rows → clients by spend, with missing enrichment values merged into `unknown`. */
export const mapClientSplit = (
  body: StructuredQueryResultDto,
): UsageHistoryClientEntryDto[] => {
  const byClient = new Map<string, Usage>();
  for (const row of readRows(body)) {
    const client = parseClientName(row[CLIENT_ALIAS]);
    byClient.set(
      client,
      addUsage(byClient.get(client) ?? ZERO, parseUsage(row)),
    );
  }
  return toClientEntries(byClient);
};

/** The client types the per-day client split lists by name, and whether an `other` remainder follows them. */
export interface TopClients {
  listed: string[];
  hasOther: boolean;
}

/**
 * The client types Q8 lists by name: every one of `byClient` when there are at
 * most 10, else the first 10 other than the enrichment's own `other`, which
 * then lands in the remainder of that name, as `selectTopDeployments` folds a
 * deployment called `other`.
 */
export const selectTopClients = (
  clients: readonly UsageHistoryClientEntryDto[],
): TopClients => {
  if (clients.length <= DAILY_TOP_CLIENT_COUNT) {
    return { listed: clients.map((entry) => entry.client), hasOther: false };
  }
  return {
    listed: topWithoutReserved(
      clients,
      (entry) => entry.client,
      OTHER_CLIENT,
      DAILY_TOP_CLIENT_COUNT,
    ).map((entry) => entry.client),
    hasOther: true,
  };
};

/**
 * Q8 rows → the usage of each listed client type per date. A row of a client
 * that was not requested, a date outside the window or a malformed cell is an
 * unexpected response; the empty value and the `unknown` label add to `unknown`.
 */
export const mapDailyClientSplit = (
  body: StructuredQueryResultDto,
  dates: ReadonlySet<string>,
  listed: ReadonlySet<string>,
): Map<string, Map<string, Usage>> => {
  const byDate = new Map<string, Map<string, Usage>>();
  for (const row of readRows(body)) {
    const date = parseDay(row[DAY_ALIAS], dates);
    const client = parseClientName(row[CLIENT_ALIAS]);
    if (!listed.has(client)) {
      throw new UsageHistoryMappingError(
        'A per-day client row names a client type that was not requested',
      );
    }
    const day = byDate.get(date) ?? new Map<string, Usage>();
    day.set(client, addUsage(day.get(client) ?? ZERO, parseUsage(row)));
    byDate.set(date, day);
  }
  return byDate;
};

/** The client split of the window and of each of its dates. */
export interface ClientBreakdown {
  byClient: UsageHistoryClientEntryDto[];
  top: TopClients;
  /** The usage of each listed client type per date. */
  byDate: Map<string, Map<string, Usage>>;
}

/* Keeps only the listed names of each date: the rest of a day is its remainder. */
const keepListed = (
  byDate: ReadonlyMap<string, ReadonlyMap<string, Usage>>,
  listed: ReadonlySet<string>,
): Map<string, Map<string, Usage>> =>
  new Map(
    [...byDate].map(([date, day]) => [
      date,
      new Map([...day].filter(([name]) => listed.has(name))),
    ]),
  );

/* Adds `usage` to what `byDate` holds for `name` on `date`. */
const addToDate = (
  byDate: Map<string, Map<string, Usage>>,
  date: string,
  name: string,
  usage: Usage,
): void => {
  const day = byDate.get(date) ?? new Map<string, Usage>();
  addTo(day, name, usage);
  byDate.set(date, day);
};

/**
 * H2 rows → the client split of the window and of each date. `byClient` lists
 * as many client types as Q4's page holds, so the body does not depend on which
 * queries were read. The one exception is a null or literal `unknown` client
 * type, which the recommended catalog never stores: Q8 cannot match it, while
 * here it counts in `unknown` on its date too.
 */
export const combineDailyClients = (
  body: StructuredQueryResultDto,
  dates: ReadonlySet<string>,
): ClientBreakdown => {
  const totals = new Map<string, Usage>();
  const byDate = new Map<string, Map<string, Usage>>();
  for (const row of readRows(body)) {
    const date = parseDay(row[DAY_ALIAS], dates);
    const client = parseClientName(row[CLIENT_ALIAS]);
    const usage = parseUsage(row);
    addTo(totals, client, usage);
    addToDate(byDate, date, client, usage);
  }
  const byClient = toClientEntries(totals).slice(0, CLIENT_SPLIT_LIMIT);
  const top = selectTopClients(byClient);
  return { byClient, top, byDate: keepListed(byDate, new Set(top.listed)) };
};

/** Q4 and Q8 → the client split of the window and of each date. */
export const mapClientBreakdown = (
  { byClient, top, dailyClientSplit }: UsageClientBreakdownSources,
  dates: ReadonlySet<string>,
): ClientBreakdown => {
  if (top.listed.length === 0) {
    return { byClient, top, byDate: new Map() };
  }
  if (dailyClientSplit === undefined) {
    throw new UsageHistoryMappingError(
      'The client split lists client types but its per-day split is missing',
    );
  }
  return {
    byClient,
    top,
    byDate: mapDailyClientSplit(dailyClientSplit, dates, new Set(top.listed)),
  };
};

/*
 * One date's `byClient`: the listed client types with usage that date, then
 * the remainder of the day total as `other` when more types exist.
 */
const dailyClientsOf = (
  breakdown: ClientBreakdown,
  date: string,
  dayTotal: Usage,
): Record<string, number> => {
  const dayClients = breakdown.byDate.get(date) ?? new Map<string, Usage>();
  const byClientOfDay: Record<string, number> = {};
  for (const client of breakdown.top.listed) {
    const usage = dayClients.get(client);
    if (usage && !isEmptyUsage(usage)) {
      byClientOfDay[client] = toRoundedSpend(usage.spend);
    }
  }
  if (breakdown.top.hasOther) {
    const other = remainder(
      dayTotal,
      [...dayClients.values()].reduce(addUsage, ZERO),
    );
    if (!isEmptyUsage(other)) {
      byClientOfDay[OTHER_CLIENT] = toRoundedSpend(other.spend);
    }
  }
  return byClientOfDay;
};

/** The rows by day and group of one history, whichever queries supplied them. */
export interface GroupFigures {
  dailyTotals: Map<string, Usage>;
  top: TopDeployments;
  /** The usage of each listed deployment or root per date. */
  dailyTopModels: Map<string, Map<string, Usage>>;
  /** The rows without a root per date (a root breakdown only). */
  dailyUnattributed: Map<string, Usage>;
}

/** Q1, Q2, Q3 and Q5 → the rows by day and group. */
export const mapSeparateGroups = (
  {
    dailyTotals,
    ranked,
    dailyTopModels,
    dailyUnattributed,
  }: Pick<
    UsageHistorySources,
    'dailyTotals' | 'ranked' | 'dailyTopModels' | 'dailyUnattributed'
  >,
  dates: ReadonlySet<string>,
  budget: UsageBudget | undefined,
  source: UsageSource,
): GroupFigures => {
  const top = selectTopDeployments(ranked, budget, source);
  return {
    dailyTotals: mapDailyTotals(dailyTotals, dates),
    top,
    dailyTopModels:
      dailyTopModels === undefined
        ? new Map<string, Map<string, Usage>>()
        : mapDailyTopModels(
            dailyTopModels,
            dates,
            namesOf(top),
            groupField(budget, source),
          ),
    /* Its own query, so rows without a root never count in `other`. */
    dailyUnattributed:
      dailyUnattributed === undefined
        ? new Map<string, Usage>()
        : mapDailyTotals(dailyUnattributed, dates),
  };
};

/**
 * H1 rows → the same figures: the daily totals, the ranking, the listed groups
 * per date and the rows without a root are all sums of its (day, group) rows,
 * ranked and folded by the rules of the separate queries
 * (openspec/changes/archive/2026-12-17-reduce-usage-history-queries/design.md, D2, D3).
 */
export const combineDailyGroups = (
  body: StructuredQueryResultDto,
  dates: ReadonlySet<string>,
  budget: UsageBudget | undefined,
  source: UsageSource,
): GroupFigures => {
  const group = groupField(budget, source);
  const acceptsNoRoot = isRootBreakdown(budget, source);
  const dailyTotals = new Map<string, Usage>();
  const dailyUnattributed = new Map<string, Usage>();
  const totals = new Map<string, Usage>();
  const byDate = new Map<string, Map<string, Usage>>();
  for (const row of readRows(body)) {
    const date = parseDay(row[DAY_ALIAS], dates);
    const usage = parseUsage(row);
    addTo(dailyTotals, date, usage);
    if (acceptsNoRoot && isNoRoot(row[group], source)) {
      addTo(dailyUnattributed, date, usage);
      continue;
    }
    const name = parseName(row[group], group);
    addTo(totals, name, usage);
    addToDate(byDate, date, name, usage);
  }
  const top = selectTopDeployments(
    {
      named: [...totals]
        .map(([deployment, usage]) => ({ deployment, ...usage }))
        .sort(byUsageThenName((entry) => entry.deployment)),
    },
    budget,
    source,
  );
  return {
    dailyTotals,
    top,
    dailyTopModels: keepListed(byDate, namesOf(top)),
    dailyUnattributed,
  };
};

/**
 * H3 rows → the models of each listed root. The rows of every other root are
 * left out before they are read, so they can never fail the history.
 */
export const selectServedModels = (
  body: StructuredQueryResultDto,
  topNames: ReadonlySet<string>,
): ServedByRows => {
  const rows = readRows(body).filter((row) => {
    const root = row[ROOT_DEPLOYMENT_FIELD];
    return typeof root === 'string' && topNames.has(root);
  });
  return mapServedBy({ ...body, rows }, topNames);
};

/** What the body of one history is built from. */
interface HistoryFigures {
  /** The period or the range of dates the request named; `period` echoes it. */
  period: UsageHistorySpan;
  window: UsageWindow;
  /** The budget every query was narrowed to; absent for the user's whole history. */
  budget?: UsageBudget;
  groups: GroupFigures;
  /** The models of each listed root (root_nested only). */
  servedBy?: ServedByRows;
  /** Absent when the client types were not read. */
  clientBreakdown?: ClientBreakdown;
  /** The latest counted request; absent on the rollup and without rows. */
  latestRequest?: Date;
  /** Q7's sums, already mapped; absent when they were not read. */
  tokens?: UsageTokens;
}

/** Builds the `available: true` response from the figures of one history. */
export const assembleHistory = ({
  period,
  window,
  budget,
  groups,
  servedBy,
  clientBreakdown,
  latestRequest,
  tokens,
}: HistoryFigures): UserUsageHistoryResponseDto => {
  const { dailyTotals, dailyTopModels, dailyUnattributed } = groups;
  const { top, hasOther } = groups.top;
  const totals = [...dailyTotals.values()].reduce(addUsage, ZERO);
  const unattributed = [...dailyUnattributed.values()].reduce(addUsage, ZERO);

  const byModel: UsageHistoryModelEntryDto[] = top.map((entry) => ({
    deployment: entry.deployment,
    spend: toRoundedSpend(entry.spend),
    requests: entry.requests,
    ...(servedBy === undefined
      ? {}
      : {
          servedBy: buildServedBy(
            entry,
            servedBy.byRoot.get(entry.deployment),
            servedBy.isFullPage,
          ),
        }),
  }));
  if (hasOther) {
    const other = remainder(
      totals,
      addUsage(top.reduce(addUsage, ZERO), unattributed),
    );
    byModel.push({
      deployment: OTHER_DEPLOYMENT,
      spend: toRoundedSpend(other.spend),
      requests: other.requests,
    });
  }
  if (!isEmptyUsage(unattributed)) {
    byModel.push({
      deployment: UNATTRIBUTED_DEPLOYMENT,
      spend: toRoundedSpend(unattributed.spend),
      requests: unattributed.requests,
    });
  }

  const daily: UsageHistoryDailyEntryDto[] = window.dates.map((date) => {
    const dayTotal = dailyTotals.get(date) ?? ZERO;
    const dayModels = dailyTopModels.get(date) ?? new Map<string, Usage>();
    const dayUnattributed = dailyUnattributed.get(date) ?? ZERO;
    const byModelOfDay: Record<string, number> = {};
    for (const entry of top) {
      const usage = dayModels.get(entry.deployment);
      if (usage && !isEmptyUsage(usage)) {
        byModelOfDay[entry.deployment] = toRoundedSpend(usage.spend);
      }
    }
    if (hasOther) {
      const other = remainder(
        dayTotal,
        addUsage(
          [...dayModels.values()].reduce(addUsage, ZERO),
          dayUnattributed,
        ),
      );
      if (!isEmptyUsage(other)) {
        byModelOfDay[OTHER_DEPLOYMENT] = toRoundedSpend(other.spend);
      }
    }
    if (!isEmptyUsage(dayUnattributed)) {
      byModelOfDay[UNATTRIBUTED_DEPLOYMENT] = toRoundedSpend(
        dayUnattributed.spend,
      );
    }
    return {
      date,
      spend: toRoundedSpend(dayTotal.spend),
      requests: dayTotal.requests,
      byModel: byModelOfDay,
      ...(clientBreakdown === undefined
        ? {}
        : { byClient: dailyClientsOf(clientBreakdown, date, dayTotal) }),
    };
  });

  return {
    available: true,
    period: {
      ...(typeof period === 'string'
        ? { name: period }
        : { kind: UsageHistoryWindowKind.Range }),
      from: window.from.toISOString(),
      to: window.to.toISOString(),
    },
    ...(latestRequest === undefined
      ? {}
      : { latestRequestAt: latestRequest.toISOString() }),
    ...(budget === undefined
      ? {}
      : {
          /* The values the request named, with the configured breakdown. */
          budget,
        }),
    currency: USAGE_CURRENCY,
    totals: { spend: toRoundedSpend(totals.spend), requests: totals.requests },
    ...(tokens === undefined ? {} : { tokens: { ...tokens } }),
    daily,
    byModel,
    ...(clientBreakdown === undefined
      ? {}
      : { byClient: clientBreakdown.byClient }),
  };
};

/** Builds the `available: true` response from the answers to the separate queries. */
export const buildAvailableHistory = (
  sources: UsageHistorySources,
): UserUsageHistoryResponseDto => {
  const { period, window, budget, source, tokens } = sources;
  const dates = new Set(window.dates);
  const groups = mapSeparateGroups(sources, dates, budget, source);
  return assembleHistory({
    period,
    window,
    budget,
    groups,
    /* The rollup has no request times, so its body has no latest request (D5). */
    latestRequest: source.hasLatestRequest
      ? latestRequestOf(sources.dailyTotals, dates)
      : undefined,
    clientBreakdown:
      sources.clientBreakdown === undefined
        ? undefined
        : mapClientBreakdown(sources.clientBreakdown, dates),
    servedBy:
      sources.servedBy === undefined
        ? undefined
        : mapServedBy(sources.servedBy, namesOf(groups.top)),
    tokens,
  });
};
