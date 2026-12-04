/** A parsed DIAL Core `resetsAt`: the instant, and the UTC offset the string was written in. */
export interface ParsedResetsAt {
  /** The instant the window resets. */
  instant: Date;
  /** Offset of the written time from UTC, in minutes (`+01:00` is `60`). */
  offsetMinutes: number;
}

const RESETS_AT_PATTERN =
  /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}:?\d{2})?$/;

/**
 * Parses a DIAL Core `resetsAt` as an instant that keeps its own offset: DIAL Core anchors budget
 * windows to its schedule time zone and writes that zone's offset. A string with no offset is read as UTC.
 * @param resetsAt - the ISO-8601 string DIAL Core sent, if any
 * @returns `undefined` when the value is absent or not a date-time
 */
export const parseResetsAt = (
  resetsAt: string | undefined,
): ParsedResetsAt | undefined => {
  const match = resetsAt ? RESETS_AT_PATTERN.exec(resetsAt.trim()) : null;
  if (!match) return undefined;

  const [, dateTime, zone = 'Z'] = match;
  const instant = new Date(
    zone === 'Z'
      ? `${dateTime}Z`
      : `${dateTime}${zone.replace(/^([+-]\d{2})(\d{2})$/, '$1:$2')}`,
  );
  if (Number.isNaN(instant.getTime())) return undefined;

  if (zone === 'Z') return { instant, offsetMinutes: 0 };
  const sign = zone.startsWith('-') ? -1 : 1;
  const digits = zone.slice(1).replace(':', '');
  return {
    instant,
    offsetMinutes:
      sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2, 4))),
  };
};
