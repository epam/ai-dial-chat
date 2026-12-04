/*
 * DIAL Core reports an unlimited stat with this sentinel as its `total`; it is
 * not a cap, so it never competes for "worst".
 */
const UNLIMITED_TOTAL_SENTINEL = Number.MAX_SAFE_INTEGER;

/**
 * `total` at or above which the usage and package mappers treat a window as unlimited: DIAL Core sends
 * `Long.MAX_VALUE`, which exceeds it.
 */
export const UNLIMITED_TOTAL_THRESHOLD = 2 ** 53;

/** Used percentage at or above which a limited stat is running low; at or above 100 it is reached. */
export const RUNNING_LOW_THRESHOLD_PERCENT = 75;

/** `true` when `total` is a real cap: finite, positive, and below DIAL Core's unlimited sentinel. */
export const isCappedStat = (total: number): boolean =>
  Number.isFinite(total) && total > 0 && total < UNLIMITED_TOTAL_SENTINEL;
