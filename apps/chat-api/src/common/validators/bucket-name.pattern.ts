/**
 * DIAL Core bucket name.
 * Allows word chars, `.`, and `-`.
 */
export const BUCKET_NAME_PATTERN = /^[\w.-]+$/;

/**
 * A bucket segment as it may stand in a DIAL Core URL: a bucket name, or one
 * whose other characters are percent-encoded (S3-style `My%20Bucket`). The Core
 * SDK interpolates the bucket into the URL without encoding it, so a raw `?`,
 * `#`, `/`, `\`, space or a malformed `%` must never get this far; a valid
 * `%XX` escape cannot change the structure of the request. Encoded dot
 * segments (`.`, `..`, `%2e%2e`) are refused here too, so the parsers do not
 * depend on the id validators having run first.
 */
export const BUCKET_URL_SEGMENT_PATTERN =
  /^(?!(?:\.|%2[eE]){1,2}$)(?:[\w.-]|%[0-9A-Fa-f]{2})+$/;

export const BUCKET_NAME_VALIDATION_MESSAGE =
  '$property must contain only letters, digits, underscores, dots, or hyphens';
