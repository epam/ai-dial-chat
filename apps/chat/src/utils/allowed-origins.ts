const WILDCARD_ORIGIN_PATTERN = /^https?:\/\/\*\./;

/**
 * Normalizes configured origin allowlist entries (`scheme://host[:port]` or
 * `scheme://*.host[:port]`) to the form `matchesAllowedOrigin` compares
 * against, dropping entries that do not parse.
 */
export const normalizeAllowedOrigins = (origins: readonly string[]): string[] =>
  origins.flatMap((origin) => {
    try {
      /*
       * Some browsers serialize a wildcard hostname's * as %2A. Normalize
       * only the base origin, then restore the pattern for the matcher.
       */
      const isWildcard = WILDCARD_ORIGIN_PATTERN.test(origin);
      const normalized = new URL(
        isWildcard ? origin.replace('://*.', '://') : origin,
      );
      return [
        isWildcard
          ? `${normalized.protocol}//*.${normalized.host}`
          : normalized.origin,
      ];
    } catch {
      return [];
    }
  });

/*
 * One HTTP(S) origin, optionally with a single leading wildcard label and a
 * port; no credentials, path, query or fragment.
 */
const STRICT_ORIGIN_PATTERN =
  /^https?:\/\/(?:\*\.)?[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?)*(?::\d+)?$/;

const isStrictOriginEntry = (entry: unknown): entry is string => {
  if (typeof entry !== 'string' || !STRICT_ORIGIN_PATTERN.test(entry)) {
    return false;
  }
  try {
    /*
     * Port bounds are the URL parser's job; a path never reaches it because
     * the pattern already rejected it, so nothing is discarded silently.
     */
    new URL(entry.replace('://*.', '://'));
    return true;
  } catch {
    return false;
  }
};

/**
 * Validates an origin allowlist received from the server. Returns the list
 * unchanged when it is an array of strict origin entries, and an empty list
 * when the value is missing, is not an array, or holds any invalid entry (a
 * non-string, a path, credentials, a bad port): one bad entry rejects the
 * whole list instead of leaving a partial allowlist.
 */
export const parseAllowedOrigins = (value: unknown): string[] =>
  Array.isArray(value) && value.every(isStrictOriginEntry) ? [...value] : [];
