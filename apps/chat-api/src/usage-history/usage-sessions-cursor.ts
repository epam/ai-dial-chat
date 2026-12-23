import { createHash } from 'crypto';
import type { UsageBudgetRequest } from './queries/usage-history.queries';
import { UsageSessionsModelCall } from './types/usage-sessions-model-call';
import { UsageSessionsSort } from './types/usage-sessions-sort';
import { UsageSessionsSource } from './types/usage-sessions-source';
import type { UsageSessionsSpan } from './types/usage-sessions-span';
import type { UsageInterval } from './usage-period';

/*
 * The cursor of `GET /user/usage/sessions`: an opaque base64url string of a
 * compact JSON object that names the last listed session, the first page's
 * source, optional fields and window end, and the scope it belongs to. It
 * holds no authority: every value is validated here and reaches ADAS only as
 * a typed literal, and every document keeps the own-rows predicate. It is
 * never logged
 * (openspec/changes/archive/2026-12-22-add-usage-sessions-paging/design.md, D2).
 * A log first page whose model-call rule was narrowed adds `mc`, so its later
 * pages send the same rule; every other cursor has no `mc` and keeps its bytes
 * (openspec/changes/archive/2026-12-22-degrade-sessions-without-model-call-columns/design.md, D3).
 */

/** The message of a cursor that is not a `nextCursor` of this route. */
export const MALFORMED_CURSOR_MESSAGE =
  'cursor must be a value of nextCursor from this route';
/** The message of a cursor of another window, budget or sort. */
export const FOREIGN_CURSOR_MESSAGE =
  'cursor belongs to another window, budget or sort';

/*
 * The length a cursor may have, well inside a request line: the base64url of
 * its UTF-8 JSON. It is the only cap on the session id, which the clients
 * choose: about 6000 bytes of the id's UTF-8 fit (some 6000 ASCII characters,
 * some 2000 CJK ones), fewer where JSON escapes a character.
 */
export const SESSIONS_CURSOR_MAX_LENGTH = 8192;
/** The characters and the length a cursor may have. */
export const SESSIONS_CURSOR_PATTERN = new RegExp(
  `^[A-Za-z0-9_-]{1,${SESSIONS_CURSOR_MAX_LENGTH}}$`,
);

const CURSOR_VERSION = 1;
const SCOPE_HASH_PATTERN = /^[A-Za-z0-9_-]{22}$/;
const KEY_MAX_LENGTH = 64;
const LATEST_KEY_PATTERN =
  /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,9})?$/;
const SPEND_KEY_PATTERN = /^-?\d{1,30}(?:\.\d{1,30})?$/;
const REQUESTS_KEY_PATTERN = /^\d{1,15}$/;
const CURSOR_KEYS = ['h', 'id', 'k', 'mcp', 'src', 'to', 'tok', 'v'];
/* The same keys with the narrowed model-call rule, in sorted order. */
const CURSOR_KEYS_WITH_MODEL_CALL = [
  'h',
  'id',
  'k',
  'mc',
  'mcp',
  'src',
  'to',
  'tok',
  'v',
];
/* The rules `mc` may hold: `full` is never written, so it has one encoding. */
const NARROWED_MODEL_CALLS: readonly unknown[] = [
  UsageSessionsModelCall.PricedOrOutcome,
  UsageSessionsModelCall.Priced,
];

/** A decoded cursor. */
export interface UsageSessionsCursor {
  /** The scope hash of the first page: its span, window start, budget and sort. */
  scope: string;
  /** The first page's window end, epoch milliseconds; every later page reads `[from, to)`. */
  to: number;
  source: UsageSessionsSource;
  /** Whether the first page had the token sums. */
  tokens: boolean;
  /** Whether the first page read the MCP count. */
  mcp: boolean;
  /**
   * The first page's model-call rule on the log; `Full` on the rollup. Only a
   * narrowed rule is written, as `mc`.
   */
  modelCall: UsageSessionsModelCall;
  /** The last listed session's sort key, as ADAS wrote it. */
  key: string;
  /** The last listed session's id. */
  id: string;
}

/** What the scope of a cursor is made of. */
export interface SessionsCursorScope {
  span: UsageSessionsSpan;
  /** The window start of the request. */
  from: Date;
  budget?: UsageBudgetRequest;
  sort: UsageSessionsSort;
}

/*
 * The span and the budget in a fixed key order, so equal scopes hash alike
 * whatever order the request object had.
 */
const canonicalSpan = (span: UsageSessionsSpan): unknown =>
  'date' in span ? { date: span.date } : { period: span.period };

const canonicalBudget = (budget: UsageBudgetRequest | undefined): unknown => {
  if (budget === undefined) return null;
  return 'budget' in budget
    ? { budget: budget.budget }
    : { costObject: budget.costObject, policy: budget.policy };
};

/** The scope hash: the first 16 bytes, base64url, of SHA-256 over the canonical scope. */
export const sessionsCursorScope = ({
  span,
  from,
  budget,
  sort,
}: SessionsCursorScope): string =>
  createHash('sha256')
    .update(
      JSON.stringify([
        canonicalSpan(span),
        from.getTime(),
        canonicalBudget(budget),
        sort,
      ]),
    )
    .digest()
    .subarray(0, 16)
    .toString('base64url');

/** Whether a key text is a key of the sort: a request time, a decimal or a count. */
export const isSessionsSortKey = (
  sort: UsageSessionsSort,
  key: string,
): boolean => {
  switch (sort) {
    case UsageSessionsSort.LatestDesc:
    case UsageSessionsSort.LatestAsc:
      return LATEST_KEY_PATTERN.test(key);
    case UsageSessionsSort.SpendDesc:
    case UsageSessionsSort.SpendAsc:
      return SPEND_KEY_PATTERN.test(key);
    case UsageSessionsSort.RequestsDesc:
    case UsageSessionsSort.RequestsAsc:
      return REQUESTS_KEY_PATTERN.test(key);
  }
};

/**
 * The cursor as the response's `nextCursor`. Session ids are the clients' own
 * and have no cap, so a caller that emits one checks it with
 * isDecodableSessionsCursor before handing it out.
 */
export const encodeSessionsCursor = (cursor: UsageSessionsCursor): string =>
  Buffer.from(
    JSON.stringify({
      v: CURSOR_VERSION,
      h: cursor.scope,
      to: cursor.to,
      src: cursor.source,
      tok: cursor.tokens,
      mcp: cursor.mcp,
      ...(cursor.modelCall !== UsageSessionsModelCall.Full && {
        mc: cursor.modelCall,
      }),
      k: cursor.key,
      id: cursor.id,
    }),
    'utf8',
  ).toString('base64url');

const isSource = (value: unknown): value is UsageSessionsSource =>
  Object.values<unknown>(UsageSessionsSource).includes(value);

/*
 * The JSON a cursor decodes to, or undefined. Buffer's base64url decoder
 * skips characters it does not know, so the text is checked first and the
 * round trip after.
 */
const parseCursorJson = (text: string): Record<string, unknown> | undefined => {
  if (!SESSIONS_CURSOR_PATTERN.test(text)) return undefined;
  const bytes = Buffer.from(text, 'base64url');
  if (bytes.toString('base64url') !== text) return undefined;
  try {
    const value: unknown = JSON.parse(bytes.toString('utf8'));
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
};

/*
 * The model-call rule `mc` names: `Full` when absent; undefined for any other
 * value, and for `mc` on a rollup cursor, whose documents have no such rule.
 */
const modelCallOf = (
  json: Record<string, unknown>,
  source: UsageSessionsSource,
): UsageSessionsModelCall | undefined => {
  if (!('mc' in json)) return UsageSessionsModelCall.Full;
  return source === UsageSessionsSource.Log &&
    NARROWED_MODEL_CALLS.includes(json.mc)
    ? (json.mc as UsageSessionsModelCall)
    : undefined;
};

/**
 * The cursor a `nextCursor` text names, or undefined for any other text: not
 * base64url, not JSON, another version, a missing or extra key, or a value of
 * the wrong type or size. The key is checked against the sort later, by
 * checkSessionsCursor, because the sort is the request's.
 */
export const decodeSessionsCursor = (
  text: unknown,
): UsageSessionsCursor | undefined => {
  if (typeof text !== 'string') return undefined;
  const json = parseCursorJson(text);
  if (json === undefined) return undefined;
  const { v, h, to, src, tok, mcp, k, id } = json;
  const keys = Object.keys(json).sort().join();
  if (
    (keys !== CURSOR_KEYS.join() &&
      keys !== CURSOR_KEYS_WITH_MODEL_CALL.join()) ||
    v !== CURSOR_VERSION ||
    typeof h !== 'string' ||
    !SCOPE_HASH_PATTERN.test(h) ||
    typeof to !== 'number' ||
    !Number.isSafeInteger(to) ||
    to < 0 ||
    !isSource(src) ||
    typeof tok !== 'boolean' ||
    typeof mcp !== 'boolean' ||
    typeof k !== 'string' ||
    k.length === 0 ||
    k.length > KEY_MAX_LENGTH ||
    typeof id !== 'string' ||
    id.length === 0
  ) {
    return undefined;
  }
  const modelCall = modelCallOf(json, src);
  if (modelCall === undefined) return undefined;
  return {
    scope: h,
    to,
    source: src,
    tokens: tok,
    mcp,
    modelCall,
    key: k,
    id,
  };
};

/**
 * Whether a decoded cursor belongs to the request: the same scope hash, a
 * window end not before the request's window start, and a key of the
 * request's sort. Returns FOREIGN_CURSOR_MESSAGE when it does not. A window
 * end after this replica's clock is not refused: another replica may have
 * stamped it a moment ahead, and the caller clamps it (sessionsCursorWindowEnd).
 */
export const checkSessionsCursor = (
  cursor: UsageSessionsCursor,
  scope: SessionsCursorScope,
  window: UsageInterval,
): string | undefined => {
  if (
    cursor.scope !== sessionsCursorScope(scope) ||
    cursor.to < window.from.getTime() ||
    !isSessionsSortKey(scope.sort, cursor.key)
  ) {
    return FOREIGN_CURSOR_MESSAGE;
  }
  return undefined;
};

/** Whether a cursor this route encoded will be accepted when the client sends it back. */
export const isDecodableSessionsCursor = (text: string): boolean =>
  decodeSessionsCursor(text) !== undefined;

/**
 * The window end a later page reads: the cursor's, or the request's own when
 * the cursor's is later, which a clock a little behind the first page's
 * replica gives. No row exists after the request instant, so the clamp loses
 * none.
 */
export const sessionsCursorWindowEnd = (
  cursor: UsageSessionsCursor,
  window: UsageInterval,
): Date => new Date(Math.min(cursor.to, window.to.getTime()));
