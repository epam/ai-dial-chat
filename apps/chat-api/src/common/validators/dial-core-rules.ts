/*
 * What DIAL Core itself refuses in a path element: control characters, `/`,
 * `{`, `}` and `"` (`ResourceDescriptorFactory.INVALID_FILE_NAME_CHARS` in
 * `ai-dial-core`), plus dot segments. Core leaves `: ; , = & @ + $ ! ' ( ) *`
 * literal, so a canonical id or a folder name may carry them.
 *
 * These helpers are shared by the validators for REFERENCES to resources that
 * already exist (`IsDialResourceId`, `IsDialCorePath`). A name this
 * application writes is held to a stricter rule (`IsDialEntityName`,
 * `IsValidFilePath`). `\` is refused here although Core would accept it.
 */
const FORBIDDEN_NAME_CHARS = /[\\{}"]/;
const MAX_CONTROL_CHAR_CODE = 0x1f;
const ASCII_PERCENT_ESCAPE = /%[0-7][0-9A-Fa-f]/g;

/**
 * Returns `true` when `value` contains a control character.
 * @param value - text to scan
 */
export const hasControlChar = (value: string): boolean => {
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) <= MAX_CONTROL_CHAR_CODE) return true;
  }
  return false;
};

/**
 * Returns `true` when `value` contains a character DIAL Core refuses in a
 * path element, or `\`.
 * @param value - text to scan
 */
export const hasForbiddenNameChar = (value: string): boolean =>
  FORBIDDEN_NAME_CHARS.test(value) || hasControlChar(value);

/**
 * Returns `true` for a `.` or `..` segment.
 * @param segment - one path segment
 */
export const isDotSegment = (segment: string): boolean =>
  segment === '.' || segment === '..';

/**
 * Decodes one percent-encoded segment. `decodeURIComponent` throws on any
 * invalid UTF-8 byte (e.g. `%FF`), and falling back to the raw segment would
 * hide an encoded `{`, newline or `/` next to it. On failure only the ASCII
 * escapes are decoded, in a single pass, so they are still checked; bytes
 * `%80`-`%FF` stay as written.
 * @param segment - raw path segment
 */
export const decodeSegment = (segment: string): string => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment.replace(ASCII_PERCENT_ESCAPE, (escape) =>
      String.fromCharCode(parseInt(escape.slice(1), 16)),
    );
  }
};

/**
 * Returns `true` when any segment of `value`, once decoded and split on `/`
 * again, is a dot segment. Splitting again catches `..%2Fx` and `%2e%2e`.
 * @param value - `/`-separated path or id
 */
export const hasDotSegment = (value: string): boolean =>
  value
    .split('/')
    .some((segment) => decodeSegment(segment).split('/').some(isDotSegment));
