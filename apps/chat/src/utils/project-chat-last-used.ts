const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

const capitalizeLabel = (label: string, locale: string): string =>
  label.replace(/^./u, (firstCharacter) =>
    firstCharacter.toLocaleUpperCase(locale),
  );

/** Formats a chat's last update as a capitalized localized relative time, yesterday, or calendar date. */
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
      return capitalizeLabel(relativeTime.format(-1, 'day'), locale);
    }
    return capitalizeLabel(
      new Intl.DateTimeFormat(locale, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }).format(date),
      locale,
    );
  }

  const elapsed = Math.max(0, now - timestamp);
  if (elapsed < MINUTE_MS)
    return capitalizeLabel(relativeTime.format(0, 'second'), locale);
  if (elapsed < HOUR_MS) {
    return capitalizeLabel(
      relativeTime.format(-Math.floor(elapsed / MINUTE_MS), 'minute'),
      locale,
    );
  }
  return capitalizeLabel(
    relativeTime.format(-Math.floor(elapsed / HOUR_MS), 'hour'),
    locale,
  );
};
