import type { UserBudgetWindowStatsDto } from '@epam/ai-dial-chat-api-client';
import { isCappedStat } from '../shared/usage-stat';
import { parseResetsAt } from './parse-resets-at';

const MS_PER_MINUTE = 60_000;
const MIN_ELAPSED_MS = 24 * 60 * MS_PER_MINUTE;

/**
 * Projects a month window's spend to its end: `used × window length / elapsed`. The window ends at
 * `resetsAt` and starts one calendar month earlier, at the same local time and offset, so a window
 * written as `+01:00` starts at its own midnight. When the previous month is shorter, the start day is
 * clamped to its last day.
 * @param window - the month window, with its `resetsAt`
 * @param now - the current time; a parameter so tests need no clock
 * @returns the projected spend, or `undefined` when the window is unlimited, `resetsAt` is absent or
 *   unparseable, or less than 24 hours of the window have elapsed
 */
export const projectMonthSpend = (
  window: Pick<UserBudgetWindowStatsDto, 'total' | 'used' | 'resetsAt'>,
  now: Date,
): number | undefined => {
  if (!isCappedStat(window.total)) return undefined;
  const parsed = parseResetsAt(window.resetsAt);
  if (!parsed) return undefined;

  const end = parsed.instant.getTime();
  const localEnd = new Date(end + parsed.offsetMinutes * MS_PER_MINUTE);
  const previousMonth = new Date(
    Date.UTC(localEnd.getUTCFullYear(), localEnd.getUTCMonth() - 1, 1),
  );
  const daysInPreviousMonth = new Date(
    Date.UTC(
      previousMonth.getUTCFullYear(),
      previousMonth.getUTCMonth() + 1,
      0,
    ),
  ).getUTCDate();
  const localStart = Date.UTC(
    previousMonth.getUTCFullYear(),
    previousMonth.getUTCMonth(),
    Math.min(localEnd.getUTCDate(), daysInPreviousMonth),
    localEnd.getUTCHours(),
    localEnd.getUTCMinutes(),
    localEnd.getUTCSeconds(),
    localEnd.getUTCMilliseconds(),
  );
  const start = localStart - parsed.offsetMinutes * MS_PER_MINUTE;

  const elapsed = Math.min(now.getTime(), end) - start;
  if (elapsed < MIN_ELAPSED_MS) return undefined;

  return (Math.max(window.used, 0) * (end - start)) / elapsed;
};
