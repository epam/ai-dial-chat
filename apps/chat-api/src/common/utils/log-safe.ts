/** Default length cap for untrusted text written into a log line. */
export const LOG_TEXT_MAX_LENGTH = 200;

const TRUNCATION_MARKER = '…';
const JWT_PATTERN = /eyJ[\w-]*\.[\w-]+\.[\w-]*/g;
const BEARER_PATTERN = /\bBearer\s+\S+/gi;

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

/* Redacts JWT-shaped substrings and `Bearer` credentials, then sanitizes. */
const redactLogText = (value: string): string =>
  sanitizeLogText(
    value
      .slice(0, 4096)
      .replace(JWT_PATTERN, '[redacted-jwt]')
      .replace(BEARER_PATTERN, 'Bearer [redacted]'),
  );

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
  const message = redactLogText(readString(record, 'message') ?? '');

  const details: string[] = [];
  const code = readString(record, 'error');
  if (code) details.push(`error=${sanitizeLogText(code, 64)}`);
  const status = readStatus(record);
  if (status !== undefined) details.push(`status=${status}`);

  const summary = message ? `${name}: ${message}` : name;
  return details.length > 0 ? `${summary} [${details.join(', ')}]` : summary;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A one-line, secret-free summary of an upstream error body — such as DIAL
 * Core's `{ error: { message, type, code } }` — for a log message.
 *
 * A string body is redacted and sanitized like an error message. For an
 * object only a string `message`, a string `type` and a string or numeric
 * `code` are read, from its `error` envelope when it has one and otherwise
 * from the object itself (a string `error` counts as the message), as
 * `message=<text>, type=<t>, code=<c>`; no other
 * field is touched. Pass the result inside the message string, never the body
 * itself.
 */
export const describeUpstreamErrorBodyForLog = (body: unknown): string => {
  if (body == null || body === '') return 'empty body';
  if (typeof body === 'string') return redactLogText(body);
  if (Array.isArray(body)) return 'array body';
  if (!isRecord(body)) return `non-object body ${typeof body}`;

  const source = isRecord(body.error) ? body.error : body;
  /* A bare `{ error: '<text>' }` carries its message in `error` itself. */
  const message = readString(source, 'message') ?? readString(body, 'error');
  const parts: string[] = [];
  if (message) parts.push(`message=${redactLogText(message)}`);
  const type = readString(source, 'type');
  if (type) parts.push(`type=${sanitizeLogText(type, 64)}`);
  const { code } = source;
  if (typeof code === 'string' && code) {
    parts.push(`code=${sanitizeLogText(code, 64)}`);
  } else if (typeof code === 'number') {
    parts.push(`code=${code}`);
  }
  return parts.length > 0 ? parts.join(', ') : 'body without message or code';
};

/**
 * {@link describeErrorForLog} for an `Error`, otherwise
 * {@link describeUpstreamErrorBodyForLog}: for a value that is either a thrown
 * error or the parsed error body an SDK call resolved with (`result.error`).
 */
export const describeUpstreamFailureForLog = (failure: unknown): string =>
  failure instanceof Error
    ? describeErrorForLog(failure)
    : describeUpstreamErrorBodyForLog(failure);
