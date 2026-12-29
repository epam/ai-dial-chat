import { ValidateBy } from 'class-validator';
import { IFRAME_ORIGIN_PATTERN } from './env-patterns';

/**
 * Split a comma-separated origin setting into trimmed, non-empty entries.
 * An absent or empty value yields an empty list. Entries are not validated
 * here; pair this transform with `IsOriginList`.
 */
export const parseOriginList = (value: unknown): string[] => {
  if (value == null || value === '') return [];
  return String(value)
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
};

/** Check the raw CSP grammar before URL parsing can normalize a path away. */
const isOriginEntry = (entry: unknown): boolean =>
  typeof entry === 'string' &&
  IFRAME_ORIGIN_PATTERN.test(entry) &&
  URL.canParse(entry.replace('*.', ''));

/** Validate every origin, including its host and optional port, at startup. */
export const IsOriginList = () =>
  ValidateBy({
    name: 'isOriginList',
    validator: {
      validate: (value: unknown) =>
        Array.isArray(value) && value.every(isOriginEntry),
      defaultMessage: () =>
        'Each $property entry must be an HTTP(S) origin (scheme://host[:port]) or a single leading-wildcard-label origin with a valid port, without paths, queries, or fragments',
    },
  });
