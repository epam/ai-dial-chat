/** Default length cap for untrusted text written into a log line. */
export const LOG_TEXT_MAX_LENGTH = 200;

const TRUNCATION_MARKER = '…';
/*
 * A JWT, or what a length cut left of one: the `eyJ` run of a base64url JSON
 * header and up to two more dot-separated segments. The later segments are
 * optional, so a token cut before its payload or signature is still redacted.
 */
const JWT_PATTERN = /eyJ[\w-]*(?:\.[\w-]*){0,2}/g;
const BEARER_PATTERN = /\bBearer\s+\S+/gi;
/* The most characters of an error's message or stack that are read at all. */
const ERROR_TEXT_READ_LIMIT = 4096;

const redactSecrets = (text: string): string =>
  text
    .replace(JWT_PATTERN, '[redacted-jwt]')
    .replace(BEARER_PATTERN, 'Bearer [redacted]');

/*
 * C0 controls (incl. TAB, CR, LF), DEL, C1 controls, the Unicode line and
 * paragraph separators, and the bidirectional embedding/override/isolate
 * marks: anything that can split a log line or make it render differently
 * from what it contains.
 */
const isUnsafeCodePoint = (codePoint: number): boolean =>
  codePoint <= 0x1f ||
  (codePoint >= 0x7f && codePoint <= 0x9f) ||
  codePoint === 0x2028 ||
  codePoint === 0x2029 ||
  (codePoint >= 0x202a && codePoint <= 0x202e) ||
  (codePoint >= 0x2066 && codePoint <= 0x2069);

/**
 * Makes untrusted text safe for a single log line: each run of control,
 * line-separator or bidi-override characters becomes one space, and the
 * result is capped at `maxLength` code points (`…` marks a cut).
 */
export const sanitizeLogText = (
  value: string,
  maxLength: number = LOG_TEXT_MAX_LENGTH,
): string => {
  /* Bound the work on a huge input before walking it code point by code point. */
  const head = value.slice(0, maxLength * 2 + 2);
  let cleaned = '';
  let pendingSpace = false;
  for (const char of head) {
    if (isUnsafeCodePoint(char.codePointAt(0) ?? 0)) {
      pendingSpace = true;
      continue;
    }
    if (pendingSpace) {
      cleaned += ' ';
      pendingSpace = false;
    }
    cleaned += char;
  }
  if (pendingSpace) cleaned += ' ';

  const codePoints = Array.from(cleaned);
  const truncated = codePoints.length > maxLength || head.length < value.length;
  return truncated
    ? `${codePoints.slice(0, maxLength).join('')}${TRUNCATION_MARKER}`
    : cleaned;
};

const readString = (record: Record<string, unknown>, key: string) => {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
};

const readStatus = (record: Record<string, unknown>): number | undefined => {
  if (typeof record.status === 'number') return record.status;
  /* `openid-client` keeps the HTTP response as a non-enumerable `response`. */
  const response = record.response as { statusCode?: unknown } | undefined;
  return typeof response?.statusCode === 'number'
    ? response.statusCode
    : undefined;
};

/**
 * A one-line, secret-free summary of a thrown value, for a log message:
 * `<name>: <message> [error=<code>, status=<n>]`.
 *
 * Only the error's `name`, its `message`, a string `error` code (as an
 * `openid-client` `OPError` carries) and a numeric HTTP status are read; every
 * other property — such as the `jwt` an `RPError` copies onto itself — is
 * never touched. JWT-shaped substrings and `Bearer` credentials in the message
 * are redacted, and every part goes through {@link sanitizeLogText}. Pass the
 * result inside the message string, never the error object itself.
 */
export const describeErrorForLog = (error: unknown): string => {
  if (error == null) return 'unknown error';
  /* A thrown primitive may be anything, so only its type is reported. */
  if (typeof error !== 'object') return `non-error ${typeof error}`;

  const record = error as Record<string, unknown>;
  const name = sanitizeLogText(readString(record, 'name') ?? 'Error', 64);
  const rawMessage = (readString(record, 'message') ?? '').slice(
    0,
    ERROR_TEXT_READ_LIMIT,
  );
  const message = sanitizeLogText(redactSecrets(rawMessage));

  const details: string[] = [];
  const code = readString(record, 'error');
  if (code) details.push(`error=${sanitizeLogText(code, 64)}`);
  const status = readStatus(record);
  if (status !== undefined) details.push(`status=${status}`);

  const summary = message ? `${name}: ${message}` : name;
  return details.length > 0 ? `${summary} [${details.join(', ')}]` : summary;
};

/**
 * The stack of a thrown `Error`, for the stack argument of
 * `Logger.error(message, stack)`: JWT-shaped substrings and `Bearer`
 * credentials redacted, capped at 4096 characters. Line breaks are kept so
 * Nest still prints it as a stack. Only `stack` is read; anything that is not
 * an `Error` with a string stack gives `undefined`.
 */
export const redactStackForLog = (error: unknown): string | undefined => {
  if (!(error instanceof Error) || typeof error.stack !== 'string') {
    return undefined;
  }
  return redactSecrets(error.stack.slice(0, ERROR_TEXT_READ_LIMIT));
};
