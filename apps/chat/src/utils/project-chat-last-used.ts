const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

/** Formats a chat's last update as a localized relative time, yesterday, or calendar date. */
export const formatProjectChatLastUsed = (
  timestamp: number | undefined,
  locale: string,
  now = Date.now(),
): string | undefined => {
  if (
    timestamp == null ||
    !Number.isFinite(timestamp) ||
    !Number.isFinite(now)
  ) {
    return undefined;
  }
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return undefined;

  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const relativeTime = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });

  if (timestamp < today.getTime()) {
    if (timestamp >= yesterday.getTime()) {
      return relativeTime.format(-1, 'day');
    }
    return new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  }

  const elapsed = Math.max(0, now - timestamp);
  if (elapsed < MINUTE_MS) return relativeTime.format(0, 'second');
  if (elapsed < HOUR_MS) {
    return relativeTime.format(-Math.floor(elapsed / MINUTE_MS), 'minute');
  }
  return relativeTime.format(-Math.floor(elapsed / HOUR_MS), 'hour');
};
