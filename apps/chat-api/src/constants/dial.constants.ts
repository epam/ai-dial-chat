/**
 * DIAL Core's empty-folder marker: a zero-byte object that keeps an otherwise
 * empty folder visible in listings, and that listings hide. Equal to
 * `HIDDEN_FILE` in `libs/chat-shared/src/constants/dial.ts`, which
 * `constants/tests/dial-constants-parity.spec.ts` checks.
 */
export const HIDDEN_FILE = '.dial_folder';

/** DIAL Core bucket that holds published (organization-wide) resources. */
export const PUBLIC_BUCKET = 'public';
