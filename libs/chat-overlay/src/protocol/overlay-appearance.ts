import {
  OverlayAppearanceTokenFamily,
  type OverlayPayloadIssue,
  OverlayPayloadIssueReason,
} from './overlay-protocol';

/** Size limits of one `OverlayAppearance` object. */
export const OVERLAY_APPEARANCE_LIMITS = Object.freeze({
  /** Most entries in `tokens`. */
  maxTokens: 256,
  /** Longest token name, in characters. */
  maxTokenNameLength: 64,
  /** Longest token value, in characters. */
  maxTokenValueLength: 128,
  /** Most entries in `celebrationPacks`. */
  maxPackRefs: 16,
  /** Largest UTF-8 JSON serialization of the whole object, in bytes. */
  maxSerializedBytes: 32768,
  /** Most issues one validation reports. */
  maxIssues: 32,
} as const);

const APPEARANCE_PATH = 'appearance';
const TOKENS_KEY = 'tokens';
const PACKS_KEY = 'celebrationPacks';

/*
 * A family prefix followed by lowercase kebab-case segments. Every name it
 * accepts also passes the embedded app's general theme-token name rule.
 */
const TOKEN_NAME_PATTERN = new RegExp(
  `^(?:${Object.values(OverlayAppearanceTokenFamily).join('|')})[a-z0-9]+(?:-[a-z0-9]+)*$`,
);
/* The chat BFF's catalog-binding grammar for event and pack ids, and strict semver. */
const PACK_ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const PACK_ID_MAX_LENGTH = 64;
const PACK_VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const PACK_REF_KEYS = ['packId', 'version'];
/* A key that may appear in an issue path; any other key is written as its index. */
const SAFE_PATH_KEY = /^[A-Za-z0-9_-]{1,64}$/;

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

const childPath = (parent: string, key: string, index: number): string =>
  SAFE_PATH_KEY.test(key) ? `${parent}.${key}` : `${parent}[${index}]`;

const serializedBytes = (value: unknown): number => {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).length;
  } catch {
    /* Not serializable (a cycle, a BigInt): the entry checks report it. */
    return 0;
  }
};

const isPackId = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length <= PACK_ID_MAX_LENGTH &&
  PACK_ID_PATTERN.test(value);

const isPackRef = (value: unknown): boolean =>
  isPlainObject(value) &&
  Object.keys(value).length === PACK_REF_KEYS.length &&
  PACK_REF_KEYS.every((key) => Object.hasOwn(value, key)) &&
  isPackId(value.packId) &&
  typeof value.version === 'string' &&
  PACK_VERSION_PATTERN.test(value.version);

const isTokenName = (name: string): boolean =>
  name.length <= OVERLAY_APPEARANCE_LIMITS.maxTokenNameLength &&
  TOKEN_NAME_PATTERN.test(name);

const isTokenValue = (value: unknown): boolean =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= OVERLAY_APPEARANCE_LIMITS.maxTokenValueLength;

const validateTokens = (
  tokens: unknown,
  path: string,
  issues: OverlayPayloadIssue[],
): void => {
  if (!isPlainObject(tokens)) {
    issues.push({ path, reason: OverlayPayloadIssueReason.NotAnObject });
    return;
  }
  const entries = Object.entries(tokens);
  if (entries.length > OVERLAY_APPEARANCE_LIMITS.maxTokens) {
    issues.push({ path, reason: OverlayPayloadIssueReason.TooManyEntries });
    return;
  }
  entries.forEach(([name, value], index) => {
    const tokenPath = childPath(path, name, index);
    if (!isTokenName(name)) {
      issues.push({
        path: tokenPath,
        reason: OverlayPayloadIssueReason.TokenNotAllowed,
      });
    } else if (!isTokenValue(value)) {
      issues.push({
        path: tokenPath,
        reason: OverlayPayloadIssueReason.InvalidColor,
      });
    }
  });
};

const validatePackRefs = (
  packs: unknown,
  path: string,
  issues: OverlayPayloadIssue[],
): void => {
  if (!isPlainObject(packs)) {
    issues.push({ path, reason: OverlayPayloadIssueReason.NotAnObject });
    return;
  }
  const entries = Object.entries(packs);
  if (entries.length > OVERLAY_APPEARANCE_LIMITS.maxPackRefs) {
    issues.push({ path, reason: OverlayPayloadIssueReason.TooManyEntries });
    return;
  }
  entries.forEach(([eventId, ref], index) => {
    if (!isPackId(eventId) || !isPackRef(ref)) {
      issues.push({
        path: childPath(path, eventId, index),
        reason: OverlayPayloadIssueReason.InvalidPackRef,
      });
    }
  });
};

/**
 * Returns every way `value` breaks the `OverlayAppearance` shape, families
 * and limits, or `[]` for `null` and a valid object. Colour validity is not
 * checked here; the embedded app decides it.
 */
export const validateOverlayAppearance = (
  value: unknown,
): OverlayPayloadIssue[] => {
  if (value === null) {
    return [];
  }
  if (!isPlainObject(value)) {
    return [
      { path: APPEARANCE_PATH, reason: OverlayPayloadIssueReason.NotAnObject },
    ];
  }
  if (serializedBytes(value) > OVERLAY_APPEARANCE_LIMITS.maxSerializedBytes) {
    return [
      { path: APPEARANCE_PATH, reason: OverlayPayloadIssueReason.TooLarge },
    ];
  }
  const issues: OverlayPayloadIssue[] = [];
  Object.keys(value).forEach((key, index) => {
    const path = childPath(APPEARANCE_PATH, key, index);
    const field = value[key];
    if (key === TOKENS_KEY) {
      if (field !== undefined) validateTokens(field, path, issues);
    } else if (key === PACKS_KEY) {
      if (field !== undefined) validatePackRefs(field, path, issues);
    } else {
      issues.push({ path, reason: OverlayPayloadIssueReason.UnknownField });
    }
  });
  return issues.slice(0, OVERLAY_APPEARANCE_LIMITS.maxIssues);
};
