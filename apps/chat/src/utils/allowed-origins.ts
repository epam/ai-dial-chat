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
