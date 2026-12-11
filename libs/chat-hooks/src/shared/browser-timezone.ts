/**
 * ICU's placeholder for a system zone it cannot map to an IANA name (a Windows
 * zone with no IANA match, a Linux host without `/etc/localtime`). It names no
 * timezone, so it is treated as "not detected".
 */
const UNKNOWN_TIMEZONE = 'Etc/Unknown';

/**
 * Resolves the browser's current IANA timezone for request-scoped downstream
 * context. Detection is best-effort because embedded or restricted runtimes
 * may expose an incomplete `Intl` implementation; an empty value and ICU's
 * `Etc/Unknown` placeholder both resolve to `undefined`.
 */
export const getBrowserTimezone = (): string | undefined => {
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return timezone && timezone !== UNKNOWN_TIMEZONE ? timezone : undefined;
  } catch {
    return undefined;
  }
};
